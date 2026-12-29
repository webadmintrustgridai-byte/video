-- Gatewatch 009: a sensor, or its gateway, sends its own readings. Each sensor has a secret key. The
-- database keeps only a fingerprint of the key, so the key is shown one time. Safe to run again.

create table if not exists public.sensor_keys (
  device_code text primary key,
  key_hash text not null,
  created_at timestamptz not null default now()
);
-- Nobody reads or writes this table directly. Only the two functions below use it.
alter table public.sensor_keys enable row level security;
revoke all on public.sensor_keys from anon, authenticated;

-- Makes a new key for a registered sensor. The old key stops working.
create or replace function public.make_sensor_key(code text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  fresh text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if not coalesce(public.is_admin(), false) then raise exception 'Only an administrator can do this'; end if;
  if not exists (select 1 from public.app_records r where r.collection = 'sensors'
    and lower(r.data ->> 'deviceId') = lower(trim(code))) then
    raise exception 'This sensor is not registered';
  end if;
  insert into public.sensor_keys (device_code, key_hash)
  values (lower(trim(code)), encode(sha256(convert_to(fresh, 'UTF8')), 'hex'))
  on conflict (device_code) do update set key_hash = excluded.key_hash, created_at = now();
  return fresh;
end $$;
revoke execute on function public.make_sensor_key(text) from public, anon;
grant execute on function public.make_sensor_key(text) to authenticated;

-- The sensor calls this. A wrong key and an unknown sensor get the same answer.
create or replace function public.send_sensor_reading(
  device text, device_key text, value double precision,
  battery integer default null, recorded_at timestamptz default null) returns text
language plpgsql security definer set search_path = '' as $$
declare
  sensor jsonb;
  moment timestamptz := coalesce(send_sensor_reading.recorded_at, now());
begin
  select r.data into sensor from public.app_records r
  join public.sensor_keys k on k.device_code = lower(r.data ->> 'deviceId')
  where r.collection = 'sensors' and k.device_code = lower(trim(device))
    and k.key_hash = encode(sha256(convert_to(coalesce(device_key, ''), 'UTF8')), 'hex')
  limit 1;
  if sensor is null then raise exception 'The sensor or its key is not correct'; end if;
  if coalesce(sensor -> 'enabled', 'true') = 'false' then raise exception 'This sensor is switched off'; end if;
  if send_sensor_reading.value is null or send_sensor_reading.value::text in ('NaN', 'Infinity', '-Infinity') then
    raise exception 'The value must be a number';
  end if;
  if send_sensor_reading.battery not between 0 and 100 then raise exception 'Battery must be 0 to 100'; end if;
  if moment > now() + interval '5 minutes' or moment < now() - interval '1 day' then
    raise exception 'The time of the reading is not correct';
  end if;
  -- One reading in a second is enough. More are left out, so one device cannot fill the table.
  if exists (select 1 from public.sensor_readings s where s.device_code = sensor ->> 'deviceId'
    and s.recorded_at > moment - interval '1 second' and s.recorded_at < moment + interval '1 second') then
    return 'skipped';
  end if;
  insert into public.sensor_readings (device_code, metric_type, value, battery, source, recorded_at)
  values (sensor ->> 'deviceId', coalesce(sensor ->> 'type', 'generic'), send_sensor_reading.value,
    send_sensor_reading.battery, 'gateway', moment)
  on conflict do nothing;
  return 'saved';
end $$;
revoke execute on function public.send_sensor_reading(text, text, double precision, integer, timestamptz) from public;
grant execute on function public.send_sensor_reading(text, text, double precision, integer, timestamptz) to anon, authenticated;
