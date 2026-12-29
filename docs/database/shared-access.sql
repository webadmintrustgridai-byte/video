-- Gatewatch: shared records, staff roles and access by location.
-- Run this whole file in the Supabase SQL Editor. Safe to run more than once, on a new or an existing database.

-- 1. Staff -------------------------------------------------------------------------------------
create table if not exists public.user_profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  email text not null unique,
  full_name text not null,
  role text not null default 'security_operator'
    check (role in ('admin', 'security_supervisor', 'security_operator', 'client')),
  badge_number text,
  department text not null default 'Security Operations',
  is_active boolean not null default true,
  last_login_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists user_profiles_user_id_key on public.user_profiles (user_id);
-- A client signs in to the User app and sees only its own locations, never visitors.
alter table public.user_profiles drop constraint if exists user_profiles_role_check;
alter table public.user_profiles add constraint user_profiles_role_check
  check (role in ('admin', 'security_supervisor', 'security_operator', 'client'));

create table if not exists public.manufacturing_facilities (
  id uuid primary key default gen_random_uuid(),
  facility_id text not null unique,
  name text not null,
  company_name text not null,
  category text not null default 'Manufacturing Facility',
  description text not null default '',
  status text not null default 'ACTIVE',
  contact_name text not null default '',
  contact_email text not null default '',
  contact_phone text not null default '',
  country text not null default '',
  state text not null default '',
  city text not null default '',
  address text not null default '',
  latitude double precision,
  longitude double precision,
  location_type text not null default 'Both',
  locations jsonb not null default '[]'::jsonb,
  video_sources jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.manufacturing_facilities add column if not exists visitor_parking integer
  not null default 0 check (visitor_parking between 0 and 500);
create unique index if not exists idx_manufacturing_facilities_name
  on public.manufacturing_facilities (lower(name));

create table if not exists public.user_locations (
  user_id uuid not null references auth.users(id) on delete cascade,
  facility_id uuid not null references public.manufacturing_facilities(id) on delete cascade,
  primary key (user_id, facility_id)
);

-- A new account can sign in but sees nothing until an administrator turns it on.
create or replace function public.create_staff_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.user_profiles (user_id, email, full_name, is_active)
  values (new.id, lower(new.email), split_part(new.email, '@', 1), false)
  -- An old profile with this email is linked, but stays off until an administrator checks it.
  on conflict (email) do update set user_id = new.id, is_active = false
    where user_profiles.user_id is null;
  return new;
end $$;
drop trigger if exists create_staff_profile on auth.users;
create trigger create_staff_profile after insert on auth.users
  for each row execute function public.create_staff_profile();

-- Accounts made before this script get a profile too, also switched off.
insert into public.user_profiles (user_id, email, full_name, is_active)
select u.id, lower(u.email), split_part(u.email, '@', 1), false
from auth.users u
where u.email is not null
  and not exists (select 1 from public.user_profiles p where p.user_id = u.id)
on conflict (email) do update set user_id = excluded.user_id, is_active = false
  where user_profiles.user_id is null;

create or replace function public.get_current_user_role() returns text
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select role from public.user_profiles where user_id = auth.uid() and is_active),
    'anonymous')
$$;
create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.get_current_user_role() in ('admin', 'security_supervisor', 'security_operator')
$$;
create or replace function public.is_supervisor() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.get_current_user_role() in ('admin', 'security_supervisor')
$$;
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.get_current_user_role() = 'admin'
$$;
create or replace function public.can_access_location(location uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_admin() or (public.is_staff() and exists (
    select 1 from public.user_locations l
    where l.user_id = auth.uid() and l.facility_id = location))
$$;

-- The same, but also for clients. Use it only for what a client may read about its own locations.
create or replace function public.can_view_location(location uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.can_access_location(location)
    or (public.get_current_user_role() = 'client' and exists (
      select 1 from public.user_locations l
      where l.user_id = auth.uid() and l.facility_id = location))
$$;

-- People may correct their own name, but not their role.
create or replace function public.update_my_profile(full_name text, badge_number text, department text)
returns void language sql security definer set search_path = '' as $$
  update public.user_profiles p
  set full_name = coalesce(nullif(trim(update_my_profile.full_name), ''), p.full_name),
      badge_number = coalesce(nullif(trim(update_my_profile.badge_number), ''), p.badge_number),
      department = coalesce(nullif(trim(update_my_profile.department), ''), p.department),
      updated_at = now()
  where p.user_id = auth.uid() and p.is_active
$$;
revoke execute on function public.update_my_profile(text, text, text) from public, anon;
grant execute on function public.update_my_profile(text, text, text) to authenticated;

-- 2. Crowd -------------------------------------------------------------------------------------
create table if not exists public.crowd_zones (
  id uuid primary key default gen_random_uuid(),
  facility_id uuid not null references public.manufacturing_facilities(id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 80),
  camera_id text not null default '',
  capacity integer not null check (capacity > 0),
  created_at timestamptz not null default now()
);
create unique index if not exists crowd_zones_name_key
  on public.crowd_zones (facility_id, lower(name));

create table if not exists public.crowd_readings (
  id uuid primary key default gen_random_uuid(),
  zone_id uuid not null references public.crowd_zones(id) on delete cascade,
  people integer not null check (people >= 0),
  counted_at timestamptz not null default now(),
  source text not null default 'manual' check (source in ('manual', 'model')),
  recorded_by uuid default auth.uid()
);
create index if not exists crowd_readings_zone_time
  on public.crowd_readings (zone_id, counted_at desc);

create or replace function public.can_access_zone(zone uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.crowd_zones z
    where z.id = zone and public.can_access_location(z.facility_id))
$$;

create or replace function public.can_view_zone(zone uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.crowd_zones z
    where z.id = zone and public.can_view_location(z.facility_id))
$$;

create or replace function public.guard_crowd_reading() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.role() is null or auth.role() = 'service_role' then return new; end if;
  if new.source <> 'manual' then
    raise exception 'Only the camera counting service can save camera counts';
  end if;
  new.recorded_by := auth.uid();
  -- Administrators may upload older counts from a browser; everyone else counts now.
  if not public.is_admin() then new.counted_at := now(); end if;
  return new;
end $$;
drop trigger if exists guard_crowd_reading on public.crowd_readings;
create trigger guard_crowd_reading before insert on public.crowd_readings
  for each row execute function public.guard_crowd_reading();

-- 3. Visitors and ID checks --------------------------------------------------------------------
create table if not exists public.visitors (
  id uuid primary key default gen_random_uuid(),
  facility_id uuid not null references public.manufacturing_facilities(id) on delete restrict,
  name text not null check (length(trim(name)) between 2 and 80),
  phone text not null check (phone ~ '^[6-9][0-9]{9}$'),
  company text not null default '',
  purpose text not null,
  host text not null,
  vehicle_number text not null default '',
  status text not null default 'expected' check (status in ('expected', 'inside', 'left', 'denied')),
  expected_at timestamptz not null,
  check_in_at timestamptz,
  check_out_at timestamptz,
  denied_reason text not null default '',
  kyc_status text not null default 'not_started'
    check (kyc_status in ('not_started', 'pending', 'id_seen', 'verified', 'rejected')),
  kyc_id_type text,
  -- Four characters at most, so a full ID number can never be stored here.
  kyc_id_last4 text not null default '' check (kyc_id_last4 ~ '^([A-Z0-9]{4})?$'),
  kyc_consent_at timestamptz,
  kyc_reviewed_by text,
  kyc_reviewed_at timestamptz,
  kyc_note text not null default '',
  version integer not null default 1,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  check (kyc_status = 'not_started' or (kyc_consent_at is not null and kyc_id_last4 <> ''))
);
create unique index if not exists visitors_one_open_visit
  on public.visitors (phone) where status in ('expected', 'inside');
-- When they plan to leave, and if they asked for a parking place.
alter table public.visitors add column if not exists leave_at timestamptz;
alter table public.visitors add column if not exists parking boolean not null default false;
-- When they reached the gate, and the parking place they were given at check-in.
alter table public.visitors add column if not exists arrived_at timestamptz;
alter table public.visitors add column if not exists parking_slot integer;
create unique index if not exists visitors_one_per_parking_place
  on public.visitors (facility_id, parking_slot) where status = 'inside';
create index if not exists visitors_facility_time on public.visitors (facility_id, created_at desc);
-- What each site decides for itself, written on the Site Rules screen: hours, approvals, limits.
alter table public.manufacturing_facilities add column if not exists rules jsonb not null default '{}';
-- Approvals, equipment, meals and the other details of a visit.
alter table public.visitors add column if not exists extra jsonb not null default '{}';

-- not_needed, waiting, approved or refused.
create or replace function public.visit_approval(extra jsonb) returns text
language sql immutable set search_path = '' as $$
  select case
    when jsonb_array_length(coalesce(extra -> 'approvals', '[]')) = 0 then 'not_needed'
    when extra -> 'approvals' @> '[{"status": "refused"}]' then 'refused'
    when extra -> 'approvals' @> '[{"status": "waiting"}]' then 'waiting'
    else 'approved' end
$$;

-- The answers given to each approval step, with the officer and the time of this database.
create or replace function public.stamp_approvals(before jsonb, after jsonb, may_decide boolean, me text)
returns jsonb language plpgsql stable set search_path = '' as $$
declare
  old_step jsonb;
  new_step jsonb;
  result jsonb := '[]';
begin
  for old_step in select value from jsonb_array_elements(coalesce(before, '[]')) loop
    select value into new_step from jsonb_array_elements(coalesce(after, '[]'))
      where value ->> 'step' = old_step ->> 'step' limit 1;
    if new_step is null or new_step ->> 'status' = old_step ->> 'status' then
      result := result || jsonb_build_array(old_step);
      continue;
    end if;
    if old_step ->> 'status' <> 'waiting' or new_step ->> 'status' not in ('approved', 'refused') then
      raise exception 'There is nothing to approve';
    end if;
    -- A guard may write down what the host said. The rest needs a supervisor.
    if old_step ->> 'step' <> 'host' and not may_decide then
      raise exception 'Only a supervisor can approve this';
    end if;
    if new_step ->> 'status' = 'refused' and trim(coalesce(new_step ->> 'note', '')) = '' then
      raise exception 'Enter a reason';
    end if;
    result := result || jsonb_build_array(jsonb_build_object('step', old_step ->> 'step',
      'status', new_step ->> 'status', 'by', coalesce(me, ''), 'at', now(),
      'note', left(coalesce(new_step ->> 'note', ''), 200)));
  end loop;
  return result;
end $$;

-- The equipment list after a change by staff. What was declared stays on the list as it was written,
-- each item only moves forward, and only a supervisor may allow or refuse one.
create or replace function public.check_equipment(before jsonb, after jsonb, needs_approval jsonb, may_decide boolean)
returns jsonb language plpgsql stable set search_path = '' as $$
declare
  old_item jsonb;
  item jsonb;
  step text;
  result jsonb := '[]';
begin
  for old_item in select value from jsonb_array_elements(coalesce(before, '[]')) loop
    select value into item from jsonb_array_elements(coalesce(after, '[]'))
      where value ->> 'id' = old_item ->> 'id' limit 1;
    if item is null then raise exception 'Equipment cannot be taken off the list'; end if;
    if item ->> 'clearance' is distinct from old_item ->> 'clearance' then
      if old_item ->> 'clearance' <> 'waiting' or coalesce(item ->> 'clearance', '') not in ('approved', 'refused') then
        raise exception 'There is nothing to approve';
      end if;
      if not may_decide then raise exception 'Only a supervisor can approve this'; end if;
    end if;
    step := (old_item ->> 'status') || '>' || coalesce(item ->> 'status', '');
    if item ->> 'status' is distinct from old_item ->> 'status'
        and step not in ('declared>inside', 'inside>returned', 'inside>missing', 'missing>returned') then
      raise exception 'This item cannot be changed that way';
    end if;
    result := result || jsonb_build_array(old_item || jsonb_build_object('clearance', item -> 'clearance',
      'status', item -> 'status',
      'inAt', case when step = 'declared>inside' then to_jsonb(now()) else old_item -> 'inAt' end,
      'outAt', case when step in ('inside>returned', 'missing>returned') then to_jsonb(now()) else old_item -> 'outAt' end));
  end loop;
  -- Items found at the gate.
  for item in select value from jsonb_array_elements(coalesce(after, '[]')) loop
    continue when exists (select 1 from jsonb_array_elements(coalesce(before, '[]')) o where o.value ->> 'id' = item ->> 'id');
    if coalesce(item ->> 'id', '') = '' or coalesce(item ->> 'kind', '') = ''
        or coalesce(item ->> 'quantity', '') !~ '^[1-9]\d{0,2}$' then
      raise exception 'Enter the kind of equipment and how many';
    end if;
    result := result || jsonb_build_array(jsonb_build_object('id', left(item ->> 'id', 60), 'kind', left(item ->> 'kind', 60),
      'detail', left(coalesce(item ->> 'detail', ''), 120), 'serial', left(coalesce(item ->> 'serial', ''), 60),
      'quantity', (item ->> 'quantity')::integer, 'reason', left(coalesce(item ->> 'reason', ''), 120), 'undeclared', true,
      'clearance', case when coalesce(needs_approval, '[]') ? (item ->> 'kind') then 'waiting' else 'not_needed' end,
      'status', case when item ->> 'status' = 'inside' then 'inside' else 'declared' end,
      'inAt', case when item ->> 'status' = 'inside' then to_jsonb(now()) else 'null' end, 'outAt', null));
  end loop;
  if jsonb_array_length(result) > 40 then raise exception 'Too many items for one visit'; end if;
  return result;
end $$;

-- Why this person may not come in now, or null. The app shows the same reasons.
create or replace function public.gate_block(v public.visitors) returns text
language plpgsql stable security definer set search_path = '' as $$
declare
  rules jsonb;
  law jsonb;
  clock timestamp := now() at time zone 'Asia/Kolkata';
  kind text;
begin
  select f.rules into rules from public.manufacturing_facilities f where f.id = v.facility_id;
  case public.visit_approval(v.extra)
    when 'waiting' then return 'This visit is waiting for approval';
    when 'refused' then return 'This visit was not approved';
    else null;
  end case;
  if v.leave_at is not null and v.leave_at < now() then return 'The pass has expired'; end if;
  if v.extra -> 'equipment' @> '[{"clearance": "waiting"}]' then
    return 'Equipment is waiting for approval';
  end if;
  if rules ->> 'maxInside' is not null then
    -- One at a time, so two gates cannot both let in the last person.
    perform pg_advisory_xact_lock(hashtext('inside-' || v.facility_id));
    if (select count(*) from public.visitors x where x.facility_id = v.facility_id and x.status = 'inside')
        >= (rules ->> 'maxInside')::integer then
      return 'This site is full';
    end if;
  end if;
  law := rules -> 'compliance';
  -- Nothing is enforced until someone confirmed that it is right for this site.
  if coalesce(law ->> 'confirmedBy', '') = '' then return null; end if;
  if law ->> 'minAge' is not null and coalesce(v.extra ->> 'bornOn', '') <> ''
      and extract(year from age(clock::date, (v.extra ->> 'bornOn')::date)) < (law ->> 'minAge')::integer then
    return 'This person is younger than the minimum age of this site';
  end if;
  if v.extra ->> 'category' = 'contractor' then
    for kind in select jsonb_array_elements_text(coalesce(law -> 'contractorPermits', '[]')) loop
      if to_regclass('public.app_records') is null or not exists (select 1 from public.app_records r
          where r.collection = 'safety_permits' and r.facility_id = v.facility_id
            and r.data ->> 'phone' = v.phone and r.data ->> 'kind' = kind
            and coalesce(r.data ->> 'revoked', 'false') <> 'true'
            and to_char(clock, 'YYYY-MM-DD') between r.data ->> 'validFrom' and r.data ->> 'validUntil') then
        return 'No valid ' || lower(kind);
      end if;
    end loop;
    if jsonb_typeof(law -> 'contractorHours') = 'object' and (to_char(clock, 'HH24:MI') < law #>> '{contractorHours,from}'
        or to_char(clock, 'HH24:MI') >= law #>> '{contractorHours,to}') then
      return 'Contractors may not work at this time';
    end if;
  end if;
  return null;
end $$;
revoke execute on function public.gate_block(public.visitors) from public, anon, authenticated;
revoke execute on function public.stamp_approvals(jsonb, jsonb, boolean, text) from public, anon, authenticated;
revoke execute on function public.check_equipment(jsonb, jsonb, jsonb, boolean) from public, anon, authenticated;

-- The same rules as the app, so they still hold if someone bypasses the screens.
create or replace function public.guard_visitor() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  trusted boolean := auth.role() is null or auth.role() = 'service_role';
  listed boolean := false;
  stopped text;
  me text := (select p.full_name from public.user_profiles p where p.user_id = auth.uid());
begin
  if trusted then
    if tg_op = 'UPDATE' then new.version := old.version + 1; end if;
    return new;
  end if;

  if new.kyc_status = 'verified' and (tg_op = 'INSERT' or old.kyc_status <> 'verified') then
    raise exception 'Only the KYC provider can mark a visitor as verified';
  end if;

  if tg_op = 'INSERT' then
    new.created_by := auth.uid();
    new.version := 1;
    if not public.is_admin() then
      new.created_at := now();
      new.arrived_at := null;
      new.parking_slot := null;
      -- Areas come with an approval. A registration brings the ones a supervisor chose.
      if new.registration_id is null and not public.is_supervisor() then new.extra := new.extra - 'zones'; end if;
      if new.status <> 'expected' or new.kyc_status <> 'not_started' then
        raise exception 'A new visitor must start as expected, with no ID check';
      end if;
    end if;
    return new;
  end if;

  if new.id <> old.id or new.facility_id <> old.facility_id or new.phone <> old.phone then
    raise exception 'A visit cannot be moved to another person or location';
  end if;
  new.version := old.version + 1;
  new.created_by := old.created_by;
  new.created_at := old.created_at;
  new.check_in_at := old.check_in_at;
  new.check_out_at := old.check_out_at;
  new.parking_slot := old.parking_slot;
  -- What the person said about themselves stays as they said it. Only they can change it, through
  -- gatewatch_visitor(), which says so for this one change.
  if coalesce(current_setting('gatewatch.own_change', true), '') <> 'on' then
  new.extra := (new.extra - array['category', 'gender', 'bornOn', 'emergencyName', 'emergencyPhone',
      'institution', 'safetyAgreedAt', 'hasPhoto', 'approvals'])
    || (select coalesce(jsonb_object_agg(key, value), '{}') from jsonb_each(old.extra)
      where key in ('category', 'gender', 'bornOn', 'emergencyName', 'emergencyPhone', 'institution',
        'safetyAgreedAt', 'hasPhoto'))
    || case when old.extra ? 'approvals' then jsonb_build_object('approvals', public.stamp_approvals(
        old.extra -> 'approvals', new.extra -> 'approvals', public.is_supervisor(), me)) else '{}' end;
  if new.extra -> 'equipment' is distinct from old.extra -> 'equipment' then
    new.extra := new.extra || jsonb_build_object('equipment', public.check_equipment(
      old.extra -> 'equipment', new.extra -> 'equipment',
      (select f.rules -> 'equipmentApproval' from public.manufacturing_facilities f where f.id = old.facility_id),
      public.is_supervisor()));
  end if;
  if new.extra ? 'ppeSeenBy' and new.extra -> 'ppeSeenBy' is distinct from old.extra -> 'ppeSeenBy' then
    new.extra := new.extra || jsonb_build_object('ppeSeenBy', coalesce(me, 'Staff'));
  end if;
  if new.extra -> 'zones' is distinct from old.extra -> 'zones' and not public.is_supervisor() then
    raise exception 'Only a supervisor can change the areas on a pass';
  end if;
  end if;
  if pg_column_size(new.extra) > 64000 then raise exception 'Too many details for one visit'; end if;
  -- The first press of Arrived counts, with the time of this database.
  new.arrived_at := coalesce(old.arrived_at,
    case when new.arrived_at is not null and old.status = 'expected' then now() end);

  if new.status <> old.status then
    if old.status = 'expected' and new.status = 'inside' then
      if new.kyc_status = 'rejected' then
        raise exception 'The ID was rejected. Check it again before check-in';
      end if;
      if new.vehicle_number <> '' and to_regclass('public.blacklist') is not null then
        select exists (select 1 from public.blacklist b where b.status = 'ACTIVE'
          and regexp_replace(upper(b.normalized_plate), '[^A-Z0-9]', '', 'g')
            = regexp_replace(upper(new.vehicle_number), '[^A-Z0-9]', '', 'g')) into listed;
        if listed then raise exception 'This vehicle is on the watchlist'; end if;
      end if;
      stopped := public.gate_block(new);
      if stopped is not null then raise exception '%', stopped; end if;
      new.check_in_at := now();
      new.arrived_at := coalesce(new.arrived_at, now());
      -- What they declared comes in with them, except what was refused.
      if jsonb_array_length(coalesce(new.extra -> 'equipment', '[]')) > 0 then
        new.extra := jsonb_set(new.extra, '{equipment}', (select jsonb_agg(
            case when value ->> 'status' = 'declared' and value ->> 'clearance' <> 'refused'
              then value || jsonb_build_object('status', 'inside', 'inAt', now()) else value end order by ordinality)
          from jsonb_array_elements(new.extra -> 'equipment') with ordinality));
      end if;
      if new.parking and new.vehicle_number <> '' then
        -- One at a time, so two gates cannot give away the same place.
        perform pg_advisory_xact_lock(hashtext('parking-' || new.facility_id));
        select min(place) into new.parking_slot
        from public.manufacturing_facilities f, generate_series(1, f.visitor_parking) place
        where f.id = new.facility_id and not exists (select 1 from public.visitors v
          where v.facility_id = f.id and v.status = 'inside' and v.parking_slot = place);
      end if;
    elsif old.status = 'inside' and new.status = 'left' then
      new.check_out_at := now();
    elsif old.status = 'expected' and new.status = 'denied' then
      if trim(new.denied_reason) = '' then raise exception 'Enter a reason'; end if;
    else
      raise exception 'A visit cannot go from % to %', old.status, new.status;
    end if;
  end if;

  if old.kyc_status = 'verified' and (new.kyc_status, new.kyc_id_type, new.kyc_id_last4)
      is distinct from (old.kyc_status, old.kyc_id_type, old.kyc_id_last4) then
    raise exception 'A verified ID can only be changed by the KYC provider';
  end if;
  if new.kyc_status <> old.kyc_status then
    if new.kyc_status = 'pending' and old.kyc_status in ('not_started', 'rejected') then
      new.kyc_consent_at := now();
      new.kyc_reviewed_by := null;
      new.kyc_reviewed_at := null;
    elsif new.kyc_status in ('id_seen', 'rejected') and old.kyc_status in ('pending', 'id_seen') then
      if new.kyc_status = 'rejected' and trim(new.kyc_note) = '' then
        raise exception 'Enter a reason';
      end if;
      new.kyc_consent_at := old.kyc_consent_at;
      -- The signed-in officer, whatever name the browser sent.
      new.kyc_reviewed_by := me;
      new.kyc_reviewed_at := now();
    else
      raise exception 'An ID check cannot go from % to %', old.kyc_status, new.kyc_status;
    end if;
  else
    new.kyc_consent_at := old.kyc_consent_at;
    new.kyc_reviewed_by := old.kyc_reviewed_by;
    new.kyc_reviewed_at := old.kyc_reviewed_at;
  end if;
  return new;
end $$;
drop trigger if exists guard_visitor on public.visitors;
create trigger guard_visitor before insert or update on public.visitors
  for each row execute function public.guard_visitor();

-- 4. Who may see and change what ---------------------------------------------------------------
-- Earlier rules allowed everyone, signed in or not (`using (true)` and `or true`). Remove them all.
do $$
declare
  t text;
  p record;
begin
  foreach t in array array[
    'user_profiles', 'user_locations', 'manufacturing_facilities', 'facility_locations',
    'facility_video_sources', 'crowd_zones', 'crowd_readings', 'visitors', 'cameras', 'vehicles',
    'detections', 'visits', 'blacklist', 'security_alerts', 'security_audit_logs', 'barrier_gates',
    'cctv_recordings', 'notifications', 'webhook_endpoints', 'webhook_delivery_logs',
    'system_settings', 'api_rate_limits'
  ] loop
    continue when to_regclass('public.' || t) is null;
    execute format('alter table public.%I enable row level security', t);
    for p in select policyname from pg_policies where schemaname = 'public' and tablename = t loop
      execute format('drop policy %I on public.%I', p.policyname, t);
    end loop;
  end loop;

  -- Working records: signed-in, active staff.
  foreach t in array array['detections', 'visits', 'security_alerts', 'cctv_recordings', 'notifications'] loop
    continue when to_regclass('public.' || t) is null;
    execute format('create policy "Staff read" on public.%I for select to authenticated using (public.is_staff())', t);
    execute format('create policy "Staff add" on public.%I for insert to authenticated with check (public.is_staff())', t);
    execute format('create policy "Staff change" on public.%I for update to authenticated using (public.is_staff()) with check (public.is_staff())', t);
  end loop;
  -- Registers and gates: staff read, supervisors change.
  foreach t in array array['vehicles', 'blacklist', 'barrier_gates'] loop
    continue when to_regclass('public.' || t) is null;
    execute format('create policy "Staff read" on public.%I for select to authenticated using (public.is_staff())', t);
    execute format('create policy "Supervisors manage" on public.%I for all to authenticated using (public.is_supervisor()) with check (public.is_supervisor())', t);
  end loop;
  -- Setup: staff read, administrators change.
  foreach t in array array['cameras', 'system_settings'] loop
    continue when to_regclass('public.' || t) is null;
    execute format('create policy "Staff read" on public.%I for select to authenticated using (public.is_staff())', t);
    execute format('create policy "Admins manage" on public.%I for all to authenticated using (public.is_admin()) with check (public.is_admin())', t);
  end loop;
  -- Webhooks can hold secrets.
  foreach t in array array['webhook_endpoints', 'webhook_delivery_logs'] loop
    continue when to_regclass('public.' || t) is null;
    execute format('create policy "Admins manage" on public.%I for all to authenticated using (public.is_admin()) with check (public.is_admin())', t);
  end loop;
  -- The older copies of a location's zones and cameras follow that location.
  foreach t in array array['facility_locations', 'facility_video_sources'] loop
    continue when to_regclass('public.' || t) is null;
    execute format('create policy "Read own locations" on public.%I for select to authenticated using (public.can_view_location(facility_id))', t);
    execute format('create policy "Admins manage" on public.%I for all to authenticated using (public.is_admin()) with check (public.is_admin())', t);
  end loop;
  if to_regclass('public.security_audit_logs') is not null then
    create policy "Supervisors read" on public.security_audit_logs for select to authenticated using (public.is_supervisor());
    create policy "Staff add" on public.security_audit_logs for insert to authenticated with check (public.is_staff());
  end if;
end $$;

create policy "Own profile or admin" on public.user_profiles for select to authenticated
  using (user_id = auth.uid() or public.is_admin());
create policy "Admins change staff" on public.user_profiles for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy "Own locations or admin" on public.user_locations for select to authenticated
  using (user_id = auth.uid() or public.is_admin());
create policy "Admins assign locations" on public.user_locations for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy "Read own locations" on public.manufacturing_facilities for select to authenticated
  using (public.can_view_location(id));
create policy "Admins manage" on public.manufacturing_facilities for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy "Read own locations" on public.crowd_zones for select to authenticated
  using (public.can_view_location(facility_id));
create policy "Admins manage" on public.crowd_zones for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy "Read own locations" on public.crowd_readings for select to authenticated
  using (public.can_view_zone(zone_id));
create policy "Count at own locations" on public.crowd_readings for insert to authenticated
  with check (public.can_access_zone(zone_id));

create policy "Read own locations" on public.visitors for select to authenticated
  using (public.can_access_location(facility_id));
create policy "Register at own locations" on public.visitors for insert to authenticated
  with check (public.can_access_location(facility_id));
create policy "Change at own locations" on public.visitors for update to authenticated
  using (public.can_access_location(facility_id)) with check (public.can_access_location(facility_id));
create policy "Admins delete" on public.visitors for delete to authenticated using (public.is_admin());

-- 5. Vehicle photos: only staff may upload or list them ----------------------------------------
do $$ begin
  if to_regclass('storage.objects') is not null then
    drop policy if exists "Allow public read on vehicle-snapshots" on storage.objects;
    drop policy if exists "Allow public upload on vehicle-snapshots" on storage.objects;
    drop policy if exists "Staff read vehicle photos" on storage.objects;
    drop policy if exists "Staff add vehicle photos" on storage.objects;
    drop policy if exists "Staff replace vehicle photos" on storage.objects;
    create policy "Staff read vehicle photos" on storage.objects for select to authenticated
      using (bucket_id = 'vehicle-snapshots' and public.is_staff());
    create policy "Staff add vehicle photos" on storage.objects for insert to authenticated
      with check (bucket_id = 'vehicle-snapshots' and public.is_staff());
    create policy "Staff replace vehicle photos" on storage.objects for update to authenticated
      using (bucket_id = 'vehicle-snapshots' and public.is_staff());
  end if;
end $$;

-- 6. Registration before arrival ---------------------------------------------------------------
-- Visitors never sign in. All they can reach is gatewatch_visitor(): add one registration, or read
-- and change their own with its pass number and mobile number. The rest needs gatewatch_staff().
create table if not exists public.registrations (
  id uuid primary key default gen_random_uuid(),
  facility_id uuid not null references public.manufacturing_facilities(id) on delete restrict,
  person_type text not null check (person_type in ('visitor', 'contractor', 'employee')),
  status text not null check (status in ('registered', 'waiting', 'approved', 'refused')),
  pass_number text not null unique,
  phone text not null check (phone ~ '^[6-9][0-9]{9}$'),
  -- What the person entered, checked by gatewatch.details(). `pending` waits for approval.
  details jsonb not null,
  pending jsonb,
  consent_at timestamptz not null default now(),
  review_note text,
  reviewed_by text,
  reviewed_at timestamptz,
  last_seen_at timestamptz,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists registrations_one_per_phone
  on public.registrations (phone) where person_type <> 'visitor' and status <> 'refused';
drop index if exists public.registrations_one_per_vehicle;
create unique index registrations_one_per_vehicle
  on public.registrations ((details ->> 'vehicle_number'))
  where person_type <> 'visitor' and status = 'approved' and details ->> 'vehicle_number' <> '';
-- Photos are apart, so that lists stay quick. Only the functions below can read them.
create table if not exists public.registration_photos (
  registration_id uuid primary key references public.registrations(id) on delete cascade,
  photo text not null check (photo like 'data:image/jpeg;base64,%' and length(photo) < 60000)
);
alter table public.registration_photos enable row level security;
revoke all on public.registration_photos from anon, authenticated;

create table if not exists public.registration_links (
  facility_id uuid primary key references public.manufacturing_facilities(id) on delete cascade,
  code text not null unique
);

alter table public.registrations enable row level security;
alter table public.registration_links enable row level security;
-- Reading is needed for live updates. Every change goes through the functions below.
drop policy if exists "Read own locations" on public.registrations;
create policy "Read own locations" on public.registrations for select to authenticated
  using (public.can_access_location(facility_id));

alter table public.visitors add column if not exists visitor_type text;
alter table public.visitors add column if not exists registration_id uuid
  references public.registrations(id) on delete set null;

-- Runs as the person saving, so it can tell a browser from the functions below.
create or replace function public.guard_visitor_registration() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user in ('anon', 'authenticated') then
    if tg_op = 'INSERT' then
      new.registration_id := null;
      new.extra := new.extra - 'approvals';
    else
      new.registration_id := old.registration_id;
      new.visitor_type := old.visitor_type;
      new.leave_at := old.leave_at;
      new.parking := old.parking;
    end if;
  end if;
  return new;
end $$;
-- An earlier version of this file made visitors wait for the person they are meeting.
drop trigger if exists guard_visitor_approval on public.visitors;
drop function if exists public.guard_visitor_approval();
drop trigger if exists guard_visitor_registration on public.visitors;
create trigger guard_visitor_registration before insert or update on public.visitors
  for each row execute function public.guard_visitor_registration();

-- Helpers live in a schema the website cannot call.
create schema if not exists gatewatch;
revoke all on schema gatewatch from public, anon, authenticated;

create table if not exists gatewatch.tries (
  key text not null,
  until timestamptz not null,
  count integer not null default 1,
  primary key (key, until)
);

create or replace function gatewatch.period_end(seconds integer) returns timestamptz
language sql stable set search_path = '' as $$
  select to_timestamp((floor(extract(epoch from now()) / seconds) + 1) * seconds)
$$;
create or replace function gatewatch.tries_so_far(what text, seconds integer) returns integer
language sql stable set search_path = '' as $$
  select coalesce((select t.count from gatewatch.tries t
    where t.key = what and t.until = gatewatch.period_end(seconds)), 0)
$$;
-- Counts one more try. True once there were too many.
create or replace function gatewatch.tried_too_often(what text, most integer, seconds integer)
returns boolean language plpgsql set search_path = '' as $$
declare tried integer;
begin
  delete from gatewatch.tries where until < now() - interval '1 day';
  insert into gatewatch.tries as t (key, until) values (what, gatewatch.period_end(seconds))
  on conflict (key, until) do update set count = t.count + 1
  returning t.count into tried;
  return tried > most;
end $$;

create or replace function gatewatch.today() returns text
language sql stable set search_path = '' as $$
  select ((now() at time zone 'Asia/Kolkata')::date)::text
$$;
create or replace function gatewatch.plate(typed text) returns text
language sql immutable set search_path = '' as $$
  select regexp_replace(upper(coalesce(typed, '')), '[^A-Z0-9]', '', 'g')
$$;
create or replace function gatewatch.is_day(typed text) returns boolean
language plpgsql stable set search_path = '' as $$
begin
  return typed ~ '^\d{4}-\d{2}-\d{2}$' and (typed::date)::text = typed;
exception when others then return false;
end $$;
create or replace function gatewatch.new_pass() returns text
language plpgsql volatile set search_path = '' as $$
declare
  letters constant text := '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  random bytea := decode(left(gen_random_uuid()::text, 8) || left(gen_random_uuid()::text, 8), 'hex');
  pass text := '';
begin
  for i in 0..7 loop
    pass := pass || substr(letters, get_byte(random, i) % 32 + 1, 1);
  end loop;
  return left(pass, 4) || '-' || right(pass, 4);
end $$;
create or replace function gatewatch.hash(code text) returns text
language sql immutable set search_path = '' as $$
  select encode(sha256(convert_to(code, 'UTF8')), 'hex')
$$;
create or replace function gatewatch.on_watchlist(typed text) returns boolean
language plpgsql stable set search_path = '' as $$
begin
  if gatewatch.plate(typed) = '' or to_regclass('public.blacklist') is null then return false; end if;
  return exists (select 1 from public.blacklist b where b.status = 'ACTIVE'
    and gatewatch.plate(b.normalized_plate) = gatewatch.plate(typed));
end $$;

-- The other details of a visit: only the known fields, each checked.
create or replace function gatewatch.extra(kind text, e jsonb, rules jsonb, visit_type text) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  form jsonb := coalesce(rules -> 'form', '{}');
  d jsonb := jsonb_build_object('category', kind);
  item jsonb;
  items jsonb := '[]';
  meals jsonb := '{}';
  meal text;
  how_many integer;
  field text;
  photos integer := 0;
  shot text;
begin
  if e is null or jsonb_typeof(e) <> 'object' then e := '{}'; end if;
  foreach field in array array['department', 'gender', 'bornOn', 'emergencyName', 'emergencyPhone', 'institution', 'mealAt'] loop
    if trim(coalesce(e ->> field, '')) <> '' then
      d := d || jsonb_build_object(field, left(trim(e ->> field), 80));
    end if;
  end loop;
  if d ->> 'gender' not in ('Female', 'Male', 'Other', 'Prefer not to say') then raise exception 'Choose from the list'; end if;
  if d ? 'bornOn' and (not gatewatch.is_day(d ->> 'bornOn') or d ->> 'bornOn' > gatewatch.today()
      or d ->> 'bornOn' < '1900-01-01') then
    raise exception 'Check the date of birth';
  end if;
  if d ? 'emergencyPhone' then
    d := d || jsonb_build_object('emergencyPhone', regexp_replace(regexp_replace(d ->> 'emergencyPhone', '[\s-]', '', 'g'), '^\+?91(?=\d{10}$)', ''));
    if d ->> 'emergencyPhone' !~ '^[6-9]\d{9}$' then raise exception 'Enter a 10-digit emergency number'; end if;
  end if;
  if d ? 'mealAt' and d ->> 'mealAt' !~ '^([01]\d|2[0-3]):[0-5]\d$' then raise exception 'Check the meal time'; end if;
  if jsonb_typeof(e -> 'meals') = 'object' then
    foreach meal in array array['breakfast', 'lunch', 'dinner', 'refreshments'] loop
      continue when coalesce(e -> 'meals' ->> meal, '') !~ '^\d{1,2}$';
      how_many := (e -> 'meals' ->> meal)::integer;
      if how_many > 20 then raise exception 'Ask for 20 meals at most'; end if;
      if how_many > 0 then meals := meals || jsonb_build_object(meal, how_many); end if;
    end loop;
    if meals <> '{}' then d := d || jsonb_build_object('meals', meals); end if;
  end if;
  if jsonb_typeof(e -> 'equipment') = 'array' then
    if jsonb_array_length(e -> 'equipment') > 20 then raise exception 'List 20 items at most'; end if;
    for item in select value from jsonb_array_elements(e -> 'equipment') loop
      if item ->> 'kind' is null or item ->> 'kind' not in ('Laptop', 'Mobile phone', 'Camera', 'USB / storage device', 'Testing equipment',
          'Maintenance tools', 'Industrial equipment', 'Other materials') then
        raise exception 'Choose the kind of equipment';
      end if;
      if coalesce(item ->> 'quantity', '') !~ '^[1-9]\d{0,2}$' then raise exception 'Enter how many items'; end if;
      -- A small picture of the item, for example of a laptop. At most three for one visit.
      shot := coalesce(item ->> 'photo', '');
      if shot <> '' then
        photos := photos + 1;
        if shot !~ '^data:image/jpeg;base64,[A-Za-z0-9+/=]+$' or length(shot) > 14000 or photos > 3 then
          raise exception 'This picture of the item cannot be used';
        end if;
      end if;
      items := items || jsonb_build_array(case when shot = '' then '{}' else jsonb_build_object('photo', shot) end || jsonb_build_object('id', gen_random_uuid(), 'kind', item ->> 'kind',
        'detail', left(trim(coalesce(item ->> 'detail', '')), 120), 'serial', left(trim(coalesce(item ->> 'serial', '')), 60),
        'quantity', (item ->> 'quantity')::integer, 'reason', left(trim(coalesce(item ->> 'reason', '')), 120),
        'clearance', case when coalesce(rules -> 'equipmentApproval', '[]') ? (item ->> 'kind') then 'waiting' else 'not_needed' end,
        'status', 'declared', 'inAt', null, 'outAt', null));
    end loop;
    if items <> '[]' then d := d || jsonb_build_object('equipment', items); end if;
  end if;

  if form -> 'emergencyContact' = 'true' and not (d ? 'emergencyName' and d ? 'emergencyPhone') then
    raise exception 'Enter an emergency contact';
  end if;
  if form -> 'gender' = 'true' and not d ? 'gender' then raise exception 'Choose a gender, or Prefer not to say'; end if;
  if form -> 'birthDate' = 'true' and not d ? 'bornOn' then raise exception 'Enter the date of birth'; end if;
  if rules #> '{compliance,needsInstitution}' = 'true' and not d ? 'institution'
      and visit_type in ('Student / Institutional Visit', 'Apprentice / Training Visit') then
    raise exception 'Enter the school, college or training body';
  end if;
  if coalesce(form ->> 'safetyText', '') <> '' then
    if e -> 'safety' is distinct from 'true' then raise exception 'Agree to the safety rules first'; end if;
    d := d || jsonb_build_object('safetyAgreedAt', now());
  end if;
  -- A site that does not need these must not keep them.
  if form -> 'gender' is distinct from 'true' then d := d - 'gender'; end if;
  if form -> 'birthDate' is distinct from 'true' then d := d - 'bornOn'; end if;
  return d;
end $$;

-- A visit that still needs answers starts with every step waiting.
create or replace function gatewatch.first_steps(rules jsonb) returns jsonb
language sql stable set search_path = '' as $$
  select case when jsonb_array_length(coalesce(rules -> 'approvals', '[]')) = 0 then '{}' else jsonb_build_object('approvals',
    (select jsonb_agg(jsonb_build_object('step', value, 'status', 'waiting', 'by', '', 'at', null, 'note', ''))
      from jsonb_array_elements_text(rules -> 'approvals'))) end
$$;

-- What the public form may know about a site. Phone numbers of staff are left out.
create or replace function gatewatch.form_of(f public.manufacturing_facilities) returns jsonb
language sql stable set search_path = '' as $$
  select case when f.rules = '{}' then null else jsonb_build_object('form', f.rules -> 'form', 'hours', f.rules -> 'hours',
    'departments', coalesce(f.rules -> 'departments', '[]'),
    'hosts', (select coalesce(jsonb_agg(jsonb_build_object('name', h ->> 'name', 'department', h ->> 'department')), '[]')
      from jsonb_array_elements(coalesce(f.rules -> 'hosts', '[]')) h),
    'needsApproval', jsonb_array_length(coalesce(f.rules -> 'approvals', '[]')) > 0,
    'needsInstitution', coalesce(f.rules #> '{compliance,needsInstitution}', 'false')) end
$$;

create or replace function gatewatch.save_photo(reg uuid, photo jsonb) returns boolean
language plpgsql set search_path = '' as $$
begin
  if photo is null or jsonb_typeof(photo) <> 'string' or photo = '""' then return false; end if;
  if photo #>> '{}' !~ '^data:image/jpeg;base64,[A-Za-z0-9+/=]+$' or length(photo #>> '{}') >= 60000 then
    raise exception 'This photo cannot be used. Choose another one';
  end if;
  insert into public.registration_photos values (reg, photo #>> '{}')
  on conflict (registration_id) do update set photo = excluded.photo;
  return true;
end $$;

-- Takes only the known fields, tidies them, and checks them for this kind of person.
drop function if exists gatewatch.details(text, jsonb);
create or replace function gatewatch.details(kind text, typed jsonb, rules jsonb) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  d jsonb := '{}';
  field text;
  at timestamptz;
  leave timestamptz;
begin
  if kind is null or kind not in ('visitor', 'contractor', 'employee') then
    raise exception 'Choose Visitor, Contractor or Employee';
  end if;
  foreach field in array array['name', 'company', 'department', 'employee_number', 'host', 'purpose',
    'vehicle_number', 'vehicle_type', 'licence_last4', 'licence_valid_until', 'visit_at', 'work_from',
    'work_until', 'visitor_type', 'email', 'leave_at', 'parking', 'id_type'] loop
    d := d || jsonb_build_object(field, left(trim(coalesce(typed ->> field, '')), 120));
  end loop;
  d := d || jsonb_build_object('vehicle_number', gatewatch.plate(d ->> 'vehicle_number'),
    'licence_last4', upper(d ->> 'licence_last4'));

  if length(d ->> 'name') not between 2 and 80 then raise exception 'Enter your name'; end if;
  if kind <> 'employee' then
    if length(d ->> 'host') < 2 then raise exception 'Enter who you are meeting'; end if;
    if length(d ->> 'purpose') < 2 then raise exception 'Enter the purpose'; end if;
  end if;
  if (d ->> 'vehicle_number' <> '' or kind = 'employee') and d ->> 'vehicle_number'
      !~ '^([A-Z]{2}\d{1,2}[A-Z]{0,3}\d{4}|\d{2}BH\d{4}[A-Z]{1,2})$' then
    raise exception 'Check the vehicle number, for example TN 01 AB 1234';
  end if;
  if d ->> 'vehicle_number' = '' then
    d := d || '{"vehicle_type": "", "licence_last4": "", "licence_valid_until": ""}';
  end if;
  if (d ->> 'vehicle_type' <> '' or (kind <> 'visitor' and d ->> 'vehicle_number' <> '')) and d ->> 'vehicle_type' not in ('Car', 'SUV',
      'Truck', 'Bus', 'Motorcycle', 'Van', 'Auto Rickshaw', 'Commercial', 'Ambulance', 'Fire vehicle', 'Other') then
    raise exception 'Choose the vehicle type';
  end if;

  -- An older copy of the app asks contractors for no visit time.
  if kind = 'visitor' or (kind = 'contractor' and d ->> 'visit_at' <> '') then
    if d ->> 'visitor_type' = '' then d := d || '{"visitor_type": "Guest"}'; end if;
    if d ->> 'visitor_type' not in ('Guest', 'Vendor', 'Delivery', 'Interview candidate', 'VIP',
        'Government official', 'Service engineer', 'Business Meeting', 'Personal Visit', 'Industrial Visit',
        'Vendor / Supplier Visit', 'Contractor Visit', 'Maintenance and Service', 'Audit and Inspection',
        'Government Official Visit', 'Student / Institutional Visit', 'Apprentice / Training Visit', 'Interview',
        'Material Delivery', 'Emergency Visit', 'Other') then
      raise exception 'Choose the type of visitor';
    end if;
    begin
      at := (d ->> 'visit_at')::timestamptz;
    exception when others then at := null;
    end;
    if at is null or at < now() - interval '1 hour' or at > now() + interval '90 days' then
      raise exception 'Choose a visit time within the next 90 days';
    end if;
    if jsonb_typeof(rules -> 'hours') = 'object' and d ->> 'visitor_type' <> 'Emergency Visit'
        and (not rules #> '{hours,days}' @> to_jsonb(extract(isodow from at at time zone 'Asia/Kolkata')::integer)
          or to_char(at at time zone 'Asia/Kolkata', 'HH24:MI') < rules #>> '{hours,from}'
          or to_char(at at time zone 'Asia/Kolkata', 'HH24:MI') >= rules #>> '{hours,to}') then
      raise exception 'Visits are possible from % to %. Choose another time', rules #>> '{hours,from}', rules #>> '{hours,to}';
    end if;
    -- These may be missing: an older copy of the visitor app does not ask for them.
    if d ->> 'email' <> '' and d ->> 'email' !~ '^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$' then
      raise exception 'Check the email address';
    end if;
    -- Only the kind of document. Its number is never asked for.
    if d ->> 'id_type' not in ('', 'Aadhaar', 'Driving licence', 'Passport', 'Voter ID', 'PAN card', 'Company ID') then
      raise exception 'Choose the ID you will bring';
    end if;
    if d ->> 'parking' <> 'yes' or d ->> 'vehicle_number' = '' then d := d || '{"parking": ""}'; end if;
    if d ->> 'leave_at' <> '' then
      begin
        leave := (d ->> 'leave_at')::timestamptz;
      exception when others then leave := null;
      end;
      if leave is null or leave <= at then
        raise exception 'The check-out time must be after the check-in time';
      end if;
      if leave > at + interval '30 days' then raise exception 'A visit can be 30 days at most'; end if;
      d := d || jsonb_build_object('leave_at', to_char(leave at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'));
    end if;
    d := d || jsonb_build_object('visit_at', to_char(at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'));
  end if;
  -- An older copy of the app sends none of the other details.
  if kind <> 'employee' and (typed ? 'extra' or rules <> '{}') then
    d := d || jsonb_build_object('extra', gatewatch.extra(kind, typed -> 'extra', rules, d ->> 'visitor_type'));
  end if;
  -- Asked by the new form. An older copy of the app sends no `extra`.
  if kind = 'visitor' and typed ? 'extra' and length(d ->> 'company') < 2 then raise exception 'Enter your company'; end if;
  if kind <> 'employee' and typed ? 'extra' and rules #> '{form,email}' = 'true' and d ->> 'email' = '' then
    raise exception 'Enter your email address';
  end if;
  if kind = 'visitor' then
    return d || '{"department": "", "employee_number": "", "licence_last4": "", "licence_valid_until": "", "work_from": "", "work_until": ""}';
  end if;

  if d ->> 'visit_at' = '' then d := d || '{"email": "", "leave_at": "", "parking": "", "id_type": "", "visitor_type": ""}'; end if;
  -- Four characters exactly, so a full licence number can never be stored.
  if d ->> 'vehicle_number' = '' then null; -- No vehicle, so no driving licence
  elsif d ->> 'licence_last4' !~ '^[A-Z0-9]{4}$' then
    raise exception 'Enter only the last 4 characters of the driving licence';
  elsif not gatewatch.is_day(d ->> 'licence_valid_until') then
    raise exception 'Enter the date your driving licence is valid until';
  end if;
  if d ->> 'licence_valid_until' <> '' and d ->> 'licence_valid_until' < gatewatch.today() then raise exception 'This driving licence has expired'; end if;
  if kind = 'employee' then
    if length(d ->> 'department') < 2 then raise exception 'Enter your department'; end if;
    return d || '{"visitor_type": "", "visit_at": "", "company": "", "host": "", "purpose": "", "work_from": "", "work_until": ""}';
  end if;
  if length(d ->> 'company') < 2 then raise exception 'Enter your company'; end if;
  if not gatewatch.is_day(d ->> 'work_from') or not gatewatch.is_day(d ->> 'work_until') then
    raise exception 'Enter when the work starts and ends';
  end if;
  if d ->> 'work_until' < d ->> 'work_from' or d ->> 'work_until' < gatewatch.today() then
    raise exception 'Check the work dates';
  end if;
  if d ->> 'licence_valid_until' <> '' and d ->> 'licence_valid_until' < d ->> 'work_from' then
    raise exception 'This driving licence expires before the work starts';
  end if;
  return d || '{"department": "", "employee_number": ""}';
end $$;

-- What the person sees of their own registration. Active visits carry live check-in, leave time, and tracked area.
create or replace function gatewatch.own(reg public.registrations) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  base jsonb;
  v public.visitors;
  has_visit boolean := false;
  area_name text := '';
  area_kind text := '';
  visit_status text;
begin
  base := coalesce(reg.pending, reg.details) || jsonb_build_object(
    'person_type', reg.person_type, 'phone', reg.phone, 'pass_number', reg.pass_number,
    'change_waiting', reg.pending is not null, 'note', reg.review_note,
    'site', (select f.name from public.manufacturing_facilities f where f.id = reg.facility_id),
    'form', (select gatewatch.form_of(f) from public.manufacturing_facilities f where f.id = reg.facility_id),
    'photo', (select p.photo from public.registration_photos p where p.registration_id = reg.id));

  select x.* into v
  from public.visitors x
  where (reg.person_type = 'visitor' and x.id = reg.id)
     or (reg.person_type <> 'visitor' and x.registration_id = reg.id and x.status = 'inside')
  order by x.check_in_at desc nulls last, x.created_at desc
  limit 1;
  has_visit := found;

  if not has_visit then
    if reg.person_type <> 'visitor' then
      return base || jsonb_build_object('status', reg.status);
    end if;
    -- The company deleted the visit.
    return base || '{"status": "expired"}'::jsonb;
  end if;

  if v.status = 'inside' and v.check_in_at is not null and to_regclass('public.app_records') is not null then
    execute $q$
      select e.data ->> 'zoneName', e.data ->> 'kind'
      from public.app_records e
      where e.collection = 'access_events'
        and e.data ->> 'visitorId' = $1
        and e.data ->> 'kind' <> 'refused'
        and nullif(e.data ->> 'at', '')::timestamptz >= $2
      order by nullif(e.data ->> 'at', '')::timestamptz desc nulls last
      limit 1
    $q$ into area_name, area_kind using v.id::text, v.check_in_at;
    if coalesce(area_kind, '') <> 'in' then area_name := ''; end if;
  end if;

  visit_status := case
    when v.status <> 'expected' then v.status
    when public.visit_approval(v.extra) = 'waiting' then 'waiting'
    when public.visit_approval(v.extra) = 'refused' then 'refused'
    when coalesce(v.leave_at, v.expected_at + interval '8 hours') < now() then 'expired'
    else 'expected' end;

  return base || jsonb_build_object(
    'extra', v.extra,
    'visit_at', coalesce(
      to_char(v.expected_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
      coalesce(reg.pending, reg.details) ->> 'visit_at',
      ''
    ),
    'leave_at', coalesce(
      to_char(v.leave_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
      coalesce(reg.pending, reg.details) ->> 'leave_at',
      ''
    ),
    'check_in_at', coalesce(
      to_char(v.check_in_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
      ''
    ),
    'check_out_at', coalesce(
      to_char(v.check_out_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
      ''
    ),
    'parking_slot', coalesce(v.parking_slot::text, ''),
    'current_area', coalesce(area_name, ''),
    'status', visit_status
  );
end $$;

-- What staff see.
create or replace function gatewatch.for_staff(reg public.registrations) returns jsonb
language sql stable set search_path = '' as $$
  select reg.details || (to_jsonb(reg) - 'details')
$$;

-- 90 days after they were last used, registrations and the visits made from them are deleted.
-- Visitors that staff entered are not touched.
create or replace function gatewatch.clean_old() returns void
language plpgsql set search_path = '' as $$
declare oldest timestamptz := now() - interval '90 days';
begin
  if gatewatch.tried_too_often('clean', 1, 86400) then return; end if;
  delete from public.visitors v where v.registration_id is not null
    and greatest(v.expected_at, v.leave_at, v.check_in_at, v.check_out_at) < oldest;
  delete from public.registrations r where greatest(r.updated_at, r.reviewed_at, r.last_seen_at,
    nullif(r.details ->> 'visit_at', '')::timestamptz,
    nullif(r.details ->> 'leave_at', '')::timestamptz,
    nullif(r.details ->> 'work_until', '')::timestamptz) < oldest;
  if to_regclass('public.app_records') is not null then
    delete from public.app_records a where a.collection in ('access_events', 'escalations', 'roll_calls')
      and a.updated_at < oldest;
  end if;
end $$;

create or replace function public.gatewatch_visitor(action text, body jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  site public.manufacturing_facilities;
  reg public.registrations;
  person jsonb := coalesce(body -> 'person', '{}');
  kind text := body ->> 'type';
  mobile text;
  pass_key text;
  rate_key text;
  d jsonb;
begin
  if action in ('registrationSite', 'register') then
    select f.* into site from public.registration_links l
      join public.manufacturing_facilities f on f.id = l.facility_id where l.code = body ->> 'link';
    if site.id is null then raise exception 'This link no longer works. Ask the company for a new one'; end if;
    if action = 'registrationSite' then
      return jsonb_build_object('site', site.name, 'id', site.id, 'organization', site.company_name,
        'form', gatewatch.form_of(site), 'itemPhoto', true,
        -- Other sites of the same organization that chose to be on the list.
        'sites', (select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'site', f.name,
            'organization', f.company_name, 'form', gatewatch.form_of(f)) order by f.name), '[]')
          from public.manufacturing_facilities f where f.id <> site.id and f.status = 'ACTIVE'
            and f.company_name = site.company_name and f.rules #> '{form,listed}' = 'true'));
    end if;
    if coalesce(body ->> 'site', site.id::text) <> site.id::text then
      select f.* into site from public.manufacturing_facilities f where f.id::text = body ->> 'site'
        and f.status = 'ACTIVE' and f.company_name = site.company_name and f.rules #> '{form,listed}' = 'true';
      if site.id is null then raise exception 'This site cannot be chosen'; end if;
    end if;

    mobile := regexp_replace(regexp_replace(coalesce(person ->> 'phone', ''), '[\s-]', '', 'g'),
      '^\+?91(?=\d{10}$)', '');
    if mobile !~ '^[6-9]\d{9}$' then raise exception 'Enter a 10-digit mobile number'; end if;
    d := gatewatch.details(kind, person, site.rules);
    if site.rules #> '{form,photo}' = 'true' and coalesce(person ->> 'photo', '') = '' then
      raise exception 'Add a photo';
    end if;
    if (body -> 'consent') is distinct from 'true'::jsonb then
      raise exception 'Tick the box to agree first';
    end if;
    if gatewatch.tried_too_often('reg-all', 200, 3600)
        or gatewatch.tried_too_often('reg-' || mobile, 5, 3600) then
      raise exception 'Too many registrations just now. Try again in an hour';
    end if;

    if kind <> 'visitor' then
      if exists (select 1 from public.registrations r where r.person_type <> 'visitor'
          and r.phone = mobile and r.status <> 'refused') then
        raise exception 'This mobile number is already registered. Use Change my details, or ask the gate for your pass number';
      end if;
      if (select count(*) from public.registrations r
          where r.status = 'waiting' and r.person_type <> 'visitor') >= 300 then
        raise exception 'Too many people are waiting. Ask the company';
      end if;
    end if;
    insert into public.registrations (facility_id, person_type, status, pass_number, phone, details)
    values (site.id, kind, case when kind = 'visitor' then 'registered' else 'waiting' end,
      'GW-' || gatewatch.new_pass(), mobile, d)
    returning * into reg;
    if gatewatch.save_photo(reg.id, person -> 'photo') then
      update public.registrations set details = jsonb_set(details, '{extra}',
        coalesce(details -> 'extra', '{}') || '{"hasPhoto": true}') where id = reg.id returning * into reg;
      d := reg.details;
    end if;
    if kind = 'visitor' then
      -- Someone who never came must not be stopped from registering again.
      update public.visitors set status = 'denied', denied_reason = 'Did not come'
      where phone = mobile and status = 'expected' and registration_id is not null
        and expected_at < now() - interval '1 day';
      insert into public.visitors (id, registration_id, facility_id, name, phone, company, purpose, host,
        vehicle_number, expected_at, visitor_type, leave_at, parking, extra)
      values (reg.id, reg.id, site.id, d ->> 'name', mobile, d ->> 'company', d ->> 'purpose', d ->> 'host',
        d ->> 'vehicle_number', (d ->> 'visit_at')::timestamptz, d ->> 'visitor_type',
        nullif(d ->> 'leave_at', '')::timestamptz, d ->> 'parking' = 'yes',
        coalesce(d -> 'extra', '{}') || gatewatch.first_steps(site.rules));
    end if;
    return gatewatch.own(reg);
  end if;

  if action in ('myRegistration', 'changeMyRegistration') then
    mobile := right(regexp_replace(coalesce(body ->> 'phone', ''), '\D', '', 'g'), 10);
    pass_key := 'GW' || regexp_replace(gatewatch.plate(body ->> 'pass'), '^GW(?=.{8}$)', '');
    rate_key := coalesce(nullif(mobile, ''), nullif(pass_key, 'GW'), 'empty');
    if gatewatch.tries_so_far('pass-' || rate_key, 900) >= 8 or gatewatch.tries_so_far('pass-all', 900) >= 80 then
      raise exception 'Too many wrong tries. Wait 15 minutes';
    end if;
    if length(pass_key) < 6 then
      perform gatewatch.tried_too_often('pass-' || rate_key, 8, 900);
      perform gatewatch.tried_too_often('pass-all', 80, 900);
      return '{"error": "Enter your pass number (for example GW-XXXX-XXXX)"}';
    end if;
    select r.* into reg from public.registrations r
    where gatewatch.plate(r.pass_number) = pass_key
      and (mobile = '' or r.phone = mobile)
    for update;
    if reg.id is null then
      perform gatewatch.tried_too_often('pass-' || rate_key, 8, 900);
      perform gatewatch.tried_too_often('pass-all', 80, 900);
      -- Returned, not raised: raising would also undo the count of wrong tries.
      return case when mobile = ''
        then '{"error": "Pass number not found. Check it and try again"}'
        else '{"error": "The pass number or mobile number is wrong"}' end;
    end if;
    if action = 'myRegistration' then return gatewatch.own(reg); end if;

    if gatewatch.tried_too_often('change-' || reg.id, 10, 3600) then
      raise exception 'Too many changes just now. Try again in an hour';
    end if;
    select f.* into site from public.manufacturing_facilities f where f.id = reg.facility_id;
    d := gatewatch.details(reg.person_type, person, site.rules);
    if gatewatch.save_photo(reg.id, person -> 'photo')
        or exists (select 1 from public.registration_photos p where p.registration_id = reg.id) then
      d := jsonb_set(d, '{extra}', coalesce(d -> 'extra', '{}') || '{"hasPhoto": true}');
    end if;
    if reg.person_type = 'visitor' then
      perform set_config('gatewatch.own_change', 'on', true);
      update public.visitors set name = d ->> 'name', company = d ->> 'company', purpose = d ->> 'purpose',
        host = d ->> 'host', vehicle_number = d ->> 'vehicle_number',
        expected_at = (d ->> 'visit_at')::timestamptz, visitor_type = d ->> 'visitor_type',
        leave_at = nullif(d ->> 'leave_at', '')::timestamptz, parking = d ->> 'parking' = 'yes',
        -- A changed visit is approved again.
        extra = coalesce(d -> 'extra', '{}') || gatewatch.first_steps(site.rules)
      where id = reg.id and status = 'expected';
      if not found then raise exception 'This visit can no longer be changed. Register again'; end if;
      perform set_config('gatewatch.own_change', '', true);
      update public.registrations set details = d, status = 'registered', review_note = null,
        version = version + 1, updated_at = now()
      where id = reg.id returning * into reg;
    else
      -- Approved details stay valid until someone approves the new ones.
      update public.registrations set
        details = case when status = 'approved' then details else d end,
        pending = case when status = 'approved' then d end,
        status = case when status = 'approved' then status else 'waiting' end,
        review_note = null, version = version + 1, updated_at = now()
      where id = reg.id returning * into reg;
    end if;
    return gatewatch.own(reg);
  end if;

  raise exception 'Unknown request';
end $$;

create or replace function public.gatewatch_staff(action text, body jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  reg public.registrations;
  d jsonb;
  other text;
  secret text;
  visit uuid;
  me text := (select p.full_name from public.user_profiles p where p.user_id = auth.uid());
  note text := left(trim(coalesce(body ->> 'note', body ->> 'reason', '')), 200);
  yes boolean := coalesce(body -> 'approve' = 'true'::jsonb or body -> 'enter' = 'true'::jsonb
    or body -> 'on' = 'true'::jsonb, false);
  place uuid;
  day text := gatewatch.today();
begin
  if not coalesce(public.is_admin()
      or (public.is_supervisor()
        and action = 'reviewRegistration')
      or (public.is_staff() and action in ('listRegistrations', 'gateRegistration', 'registrationLinks', 'registrationPhoto')), false) then
    raise exception 'You do not have permission to do this';
  end if;

  if action = 'listRegistrations' then
    perform gatewatch.clean_old();
    return jsonb_build_object(
      'registrations', (select coalesce(jsonb_agg(gatewatch.for_staff(r) order by r.created_at desc), '[]')
        from public.registrations r where public.can_access_location(r.facility_id)),
      -- Approved vehicles are known at every gate.
      'vehicles', (select coalesce(jsonb_agg(jsonb_build_object('id', 'REG-' || r.id,
          'number', r.details ->> 'vehicle_number', 'owner', r.details ->> 'name', 'phone', r.phone,
          'category', case r.person_type when 'employee' then 'Employee' else 'Contractor' end,
          'type', r.details ->> 'vehicle_type',
          'department', coalesce(nullif(r.details ->> 'department', ''), r.details ->> 'company'),
          'registered_on', (r.created_at at time zone 'Asia/Kolkata')::date, 'status', 'Active',
          'created_at', r.created_at, 'updated_at', r.updated_at)), '[]')
        from public.registrations r where r.person_type <> 'visitor' and r.status = 'approved'
          and r.details ->> 'vehicle_number' <> ''));
  end if;

  if action = 'registrationPhoto' then
    return jsonb_build_object('photo', (select p.photo from public.registration_photos p
      join public.registrations r on r.id = p.registration_id
      where r.id = (body ->> 'id')::uuid and public.can_access_location(r.facility_id)));
  end if;

  if action in ('reviewRegistration', 'gateRegistration') then
    select r.* into reg from public.registrations r where r.id = (body ->> 'id')::uuid for update;
    if reg.id is null then raise exception 'This registration no longer exists'; end if;
    if not public.can_access_location(reg.facility_id) then
      raise exception 'You do not have permission to do this';
    end if;
    if reg.version <> (body ->> 'version')::integer then
      raise exception 'This registration was just changed. Check it and try again';
    end if;
  end if;

  if action = 'reviewRegistration' then
    -- Visitors need no approval.
    if reg.person_type = 'visitor' or (reg.status <> 'waiting' and reg.pending is null) then raise exception 'There is nothing to approve'; end if;
    d := coalesce(reg.pending, reg.details);
    if yes then
      if gatewatch.on_watchlist(d ->> 'vehicle_number') then raise exception 'This vehicle is on the watchlist'; end if;
      select r.details ->> 'name' into other from public.registrations r where r.id <> reg.id
        and r.person_type <> 'visitor' and r.status = 'approved'
        and r.details ->> 'vehicle_number' = d ->> 'vehicle_number' and d ->> 'vehicle_number' <> '';
      if jsonb_typeof(body -> 'zones') = 'array' then
        d := jsonb_set(d, '{extra}', coalesce(d -> 'extra', '{}') || jsonb_build_object('zones', body -> 'zones'));
      end if;
      if jsonb_typeof(d #> '{extra,equipment}') = 'array' then
        -- Approving the contractor also approves what they said they bring.
        d := jsonb_set(d, '{extra,equipment}', (select jsonb_agg(case when value ->> 'clearance' = 'waiting'
          then value || '{"clearance": "approved"}' else value end) from jsonb_array_elements(d #> '{extra,equipment}')));
      end if;
      if other is not null then raise exception 'This vehicle is already registered to %', other; end if;
    elsif note = '' then
      raise exception 'Enter a reason';
    end if;
    update public.registrations set
      details = case when yes then d else details end,
      -- Saying no to a change keeps what was approved before.
      status = case when yes then 'approved' when pending is null then 'refused' else status end,
      pending = null, review_note = nullif(note, ''), reviewed_by = me, reviewed_at = now(),
      version = version + 1, updated_at = now()
    where id = reg.id;
    return '{}';
  end if;

  if action = 'gateRegistration' then
    if reg.person_type = 'visitor' then raise exception 'Check visitors in from the visitor list'; end if;
    d := reg.details;
    if yes then
      if reg.status <> 'approved' then raise exception 'This vehicle is not approved yet'; end if;
      if d ->> 'work_from' > day then raise exception 'The work has not started yet'; end if;
      if d ->> 'work_until' <> '' and d ->> 'work_until' < day then raise exception 'The work period has ended'; end if;
      if d ->> 'licence_valid_until' <> '' and d ->> 'licence_valid_until' < day then raise exception 'The driving licence has expired'; end if;
      if (body -> 'licence_seen') is distinct from 'true'::jsonb then raise exception 'Check the driving licence or ID first'; end if;
    elsif note = '' then
      raise exception 'Enter a reason';
    end if;
    insert into public.visitors (registration_id, facility_id, name, phone, company, purpose, host,
      vehicle_number, expected_at, visitor_type, leave_at, extra)
    values (reg.id, reg.facility_id, d ->> 'name', reg.phone,
      coalesce(nullif(d ->> 'company', ''), d ->> 'department'), coalesce(nullif(d ->> 'purpose', ''), 'Work'),
      coalesce(nullif(d ->> 'host', ''), d ->> 'department'), d ->> 'vehicle_number', now(), nullif(d ->> 'visitor_type', ''),
      -- As long as they asked for, counted from now.
      now() + (nullif(d ->> 'leave_at', '')::timestamptz - nullif(d ->> 'visit_at', '')::timestamptz),
      -- A new set of items for each day they come.
      coalesce(d -> 'extra', jsonb_build_object('category', reg.person_type)))
    returning id into visit;
    if yes and d ->> 'licence_last4' = '' then
      -- No vehicle. The ID is written down on the ID check screen, like for a visitor.
      update public.visitors set status = 'inside' where id = visit;
    elsif yes then
      -- guard_visitor checks the watchlist, and records the time and the officer.
      update public.visitors set status = 'inside', kyc_status = 'pending', kyc_id_type = 'Driving licence',
        kyc_id_last4 = d ->> 'licence_last4', kyc_consent_at = now() where id = visit;
      update public.visitors set kyc_status = 'id_seen' where id = visit;
    else
      update public.visitors set status = 'denied', denied_reason = note where id = visit;
    end if;
    update public.registrations set last_seen_at = case when yes then now() else last_seen_at end,
      version = version + 1, updated_at = now() where id = reg.id;
    return '{}';
  end if;

  if action = 'setRegistrationLink' then
    place := (body ->> 'facility_id')::uuid;
    delete from public.registration_links where facility_id = place;
    if yes then
      insert into public.registration_links values (place, gatewatch.new_pass() || gatewatch.new_pass());
    end if;
  elsif action <> 'registrationLinks' then
    raise exception 'Unknown request';
  end if;

  return (select coalesce(jsonb_object_agg(l.facility_id, l.code), '{}')
    from public.registration_links l where public.can_access_location(l.facility_id));
end $$;

revoke execute on function public.gatewatch_visitor(text, jsonb) from public;
revoke execute on function public.gatewatch_staff(text, jsonb) from public, anon;
grant execute on function public.gatewatch_visitor(text, jsonb) to anon, authenticated;
grant execute on function public.gatewatch_staff(text, jsonb) to authenticated;

-- 7. Live updates ------------------------------------------------------------------------------
do $$
declare t text;
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then return; end if;
  foreach t in array array['manufacturing_facilities', 'crowd_zones', 'crowd_readings', 'visitors',
    'registrations'] loop
    if not exists (select 1 from pg_publication_tables
        where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
