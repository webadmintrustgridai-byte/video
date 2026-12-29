-- Made by scripts/build-database-setup.mjs. For a project that is already set up.
-- Paste all of it into the Supabase SQL Editor and press Run. It deletes no records. Safe to run again.

-- >>>>>>>> laptop-photo.sql <<<<<<<<
-- Visitors may add a small photo of their laptop. Run this whole file once in the Supabase SQL Editor.
-- It changes three checks and no records. Safe to run more than once. Not needed after a new setup-all.sql.
begin;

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

commit;

-- >>>>>>>> migrations/008_locations_gates_cameras.sql <<<<<<<<
-- Gatewatch 008: company locations, gates and IP cameras in tables of their own, and the list of
-- alerts sent to Jira and by email. The tables are filled by the database itself whenever a location
-- or camera is saved, so they are only for reading. Safe to run again.

-- 1. Alerts that were sent on. The record is written before sending, so nothing is sent twice.
insert into gatewatch.collections (name, at_location, client_reads, writes)
values ('sent_alerts', true, false, 'guard')
on conflict (name) do update set at_location = excluded.at_location,
  client_reads = excluded.client_reads, writes = excluded.writes;

-- 2. The tables -----------------------------------------------------------------------------------
create table if not exists public.company_locations (
  id uuid primary key references public.manufacturing_facilities(id) on delete cascade,
  location_code text not null,
  company_name text not null default '',
  name text not null,
  address text not null default '',
  city text not null default '',
  state text not null default '',
  country text not null default '',
  latitude double precision,
  longitude double precision,
  -- The corners of the site: [[latitude, longitude], ...]
  perimeter jsonb not null default '[]',
  gates integer not null default 0,
  visitor_gates integer not null default 0,
  areas integer not null default 0,
  status text not null default 'ACTIVE',
  updated_at timestamptz not null default now()
);
create table if not exists public.company_gates (
  location_id uuid not null references public.manufacturing_facilities(id) on delete cascade,
  id text not null,
  name text not null,
  for_visitors boolean not null default false,
  for_vehicles boolean not null default false,
  directions text not null default '',
  latitude double precision,
  longitude double precision,
  updated_at timestamptz not null default now(),
  primary key (location_id, id)
);
create table if not exists public.ip_cameras (
  id text primary key,
  camera_id text not null,
  name text not null default '',
  -- Null until the camera is given a location.
  location_id uuid references public.manufacturing_facilities(id) on delete set null,
  place text not null default '',
  -- CCTV Cameras, Drone Cameras, Mobile Cameras and so on
  kind text not null default '',
  -- Never with a user name or password.
  ip_address text not null default '',
  stream_type text not null default '',
  direction text not null default '',
  resolution text not null default '',
  status text not null default '',
  enabled boolean not null default true,
  updated_at timestamptz not null default now()
);
create index if not exists ip_cameras_location on public.ip_cameras (location_id);

-- 3. Filled from what the apps save ----------------------------------------------------------------
create or replace function gatewatch.fill_location(f public.manufacturing_facilities) returns void
language plpgsql security definer set search_path = '' as $$
declare
  saved_gates jsonb := case when jsonb_typeof(f.rules -> 'gates') = 'array' then f.rules -> 'gates' else '[]' end;
begin
  insert into public.company_locations as l (id, location_code, company_name, name, address, city, state,
    country, latitude, longitude, perimeter, gates, visitor_gates, areas, status, updated_at)
  values (f.id, f.facility_id, coalesce(f.company_name, ''), f.name, coalesce(f.address, ''),
    coalesce(f.city, ''), coalesce(f.state, ''), coalesce(f.country, ''), f.latitude, f.longitude,
    case when jsonb_typeof(f.rules -> 'perimeter') = 'array' then f.rules -> 'perimeter' else '[]' end,
    jsonb_array_length(saved_gates),
    (select count(*) from jsonb_array_elements(saved_gates) g where g -> 'visitors' = 'true'),
    case when jsonb_typeof(f.locations) = 'array' then jsonb_array_length(f.locations) else 0 end,
    coalesce(f.status, 'ACTIVE'), now())
  on conflict (id) do update set location_code = excluded.location_code, company_name = excluded.company_name,
    name = excluded.name, address = excluded.address, city = excluded.city, state = excluded.state,
    country = excluded.country, latitude = excluded.latitude, longitude = excluded.longitude,
    perimeter = excluded.perimeter, gates = excluded.gates, visitor_gates = excluded.visitor_gates,
    areas = excluded.areas, status = excluded.status, updated_at = now();

  delete from public.company_gates g where g.location_id = f.id;
  insert into public.company_gates (location_id, id, name, for_visitors, for_vehicles, directions, latitude, longitude)
  select f.id, g ->> 'id', coalesce(g ->> 'name', ''), g -> 'visitors' = 'true', g -> 'vehicles' = 'true',
    coalesce(g ->> 'directions', ''),
    case when jsonb_typeof(g #> '{position,0}') = 'number' then (g #>> '{position,0}')::double precision end,
    case when jsonb_typeof(g #> '{position,1}') = 'number' then (g #>> '{position,1}')::double precision end
  from jsonb_array_elements(saved_gates) g where coalesce(g ->> 'id', '') <> ''
  on conflict do nothing;
end $$;
create or replace function gatewatch.on_location() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform gatewatch.fill_location(new);
  return null;
end $$;
drop trigger if exists fill_location on public.manufacturing_facilities;
create trigger fill_location after insert or update on public.manufacturing_facilities
  for each row execute function gatewatch.on_location();

create or replace function gatewatch.fill_camera(r public.app_records) returns void
language sql security definer set search_path = '' as $$
  insert into public.ip_cameras (id, camera_id, name, location_id, place, kind, ip_address, stream_type,
    direction, resolution, status, enabled, updated_at)
  values (r.id, coalesce(r.data ->> 'cameraId', r.id), coalesce(r.data ->> 'name', ''), r.facility_id,
    coalesce(r.data ->> 'location', ''), coalesce(r.data ->> 'sourceCategory', ''),
    regexp_replace(coalesce(r.data ->> 'ipAddress', ''), '^.*@', ''), coalesce(r.data ->> 'streamType', ''),
    coalesce(r.data ->> 'direction', ''), coalesce(r.data ->> 'resolution', ''),
    coalesce(r.data ->> 'status', ''), coalesce(r.data -> 'enabled' = 'true', true), now())
  on conflict (id) do update set camera_id = excluded.camera_id, name = excluded.name,
    location_id = excluded.location_id, place = excluded.place, kind = excluded.kind,
    ip_address = excluded.ip_address, stream_type = excluded.stream_type, direction = excluded.direction,
    resolution = excluded.resolution, status = excluded.status, enabled = excluded.enabled, updated_at = now()
$$;
create or replace function gatewatch.on_camera() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    delete from public.ip_cameras c where c.id = old.id;
  else
    perform gatewatch.fill_camera(new);
  end if;
  return null;
end $$;
drop trigger if exists fill_camera on public.app_records;
create trigger fill_camera after insert or update on public.app_records
  for each row when (new.collection = 'cameras') execute function gatewatch.on_camera();
drop trigger if exists remove_camera on public.app_records;
create trigger remove_camera after delete on public.app_records
  for each row when (old.collection = 'cameras') execute function gatewatch.on_camera();

-- 4. Reading: signed-in people, only for the locations they may see. Nobody writes here. -----------
do $$
declare name text;
begin
  foreach name in array array['company_locations', 'company_gates', 'ip_cameras'] loop
    execute format('alter table public.%I enable row level security', name);
    execute format('revoke all on public.%I from anon, authenticated', name);
    execute format('grant select on public.%I to authenticated', name);
  end loop;
end $$;
drop policy if exists "Read own locations" on public.company_locations;
create policy "Read own locations" on public.company_locations for select to authenticated
  using ((select public.is_admin()) or id = any ((select public.my_record_places())::uuid[]));
drop policy if exists "Read own gates" on public.company_gates;
create policy "Read own gates" on public.company_gates for select to authenticated
  using ((select public.is_admin()) or location_id = any ((select public.my_record_places())::uuid[]));
drop policy if exists "Read own cameras" on public.ip_cameras;
create policy "Read own cameras" on public.ip_cameras for select to authenticated
  using ((select public.is_admin()) or (location_id is null and (select public.is_staff()))
    or location_id = any ((select public.my_record_places())::uuid[]));
revoke execute on function gatewatch.fill_location(public.manufacturing_facilities) from public, anon, authenticated;
revoke execute on function gatewatch.fill_camera(public.app_records) from public, anon, authenticated;

-- 5. What is already saved --------------------------------------------------------------------------
do $$
declare
  f public.manufacturing_facilities;
  r public.app_records;
begin
  for f in select * from public.manufacturing_facilities loop perform gatewatch.fill_location(f); end loop;
  for r in select * from public.app_records where collection = 'cameras' loop perform gatewatch.fill_camera(r); end loop;
end $$;

-- >>>>>>>> migrations/009_sensor_messages.sql <<<<<<<<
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

-- >>>>>>>> migrations/010_staff_visit_approvals.sql <<<<<<<<
-- ============================================================================
-- Migration 010: a visit typed in by staff follows the approval rules of the site
--
-- Until now such a visit lost its approval steps, so a walk-in could check in at a site where every
-- visit needs an approval. Now it starts with the steps of the site, and those staff ticked, all of
-- them waiting. Nobody can send a step that is already approved.
-- Needs migrations 000 and 007. Safe to run again.
-- ============================================================================

-- Runs as the person saving, so it can tell a browser from the functions of the visitor app.
create or replace function public.guard_visitor_registration() returns trigger
language plpgsql set search_path = '' as $$
declare
  asked jsonb;
begin
  if current_user in ('anon', 'authenticated') then
    if tg_op = 'INSERT' then
      new.registration_id := null;
      asked := coalesce((select f.rules -> 'approvals' from public.manufacturing_facilities f
        where f.id = new.facility_id), '[]');
      new.extra := (new.extra - 'approvals') || coalesce((
        select jsonb_build_object('approvals', jsonb_agg(jsonb_build_object(
          'step', s.step, 'status', 'waiting', 'by', '', 'at', null, 'note', '') order by s.place))
        from unnest(array['host', 'department', 'security']) with ordinality s (step, place)
        where asked ? s.step or new.extra -> 'approvals' @> jsonb_build_array(jsonb_build_object('step', s.step))
        having count(*) > 0), '{}');
    else
      new.registration_id := old.registration_id;
      new.visitor_type := old.visitor_type;
      new.leave_at := old.leave_at;
      new.parking := old.parking;
    end if;
  end if;
  return new;
end $$;
