-- Gatewatch 007: records for site safety: area entry, permits, ambulances, meals, security checks,
-- answers to overstay alerts and emergency roll calls. They use the shared table made in 006.
-- Site rules, approvals and equipment are in shared-access.sql, with the visits they belong to.
-- Nothing is deleted or renamed. Safe to run again.

-- 1. Some records are only for supervisors and administrators -----------------------------------
alter table gatewatch.collections add column if not exists supervisors_only boolean not null default false;

insert into gatewatch.collections (name, at_location, client_reads, writes, supervisors_only) values
  ('access_events', true, false, 'guard', false),
  ('escalations', true, false, 'guard', false),
  ('roll_calls', true, false, 'guard', false),
  ('ambulance_trips', true, false, 'guard', false),
  ('meal_plans', true, false, 'guard', false),
  ('safety_permits', true, false, 'supervisor', false),
  ('security_checks', true, false, 'supervisor', true)
on conflict (name) do update set at_location = excluded.at_location, client_reads = excluded.client_reads,
  writes = excluded.writes, supervisors_only = excluded.supervisors_only;

create or replace function public.can_read_app_record(kind text, place uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from gatewatch.collections c where c.name = kind and (
    public.is_admin()
    or (public.is_staff() and (not c.supervisors_only or public.is_supervisor())
      and (not c.at_location or place is null or public.can_access_location(place)))
    -- Without a known location a customer sees nothing.
    or (c.client_reads and place is not null and public.can_view_location(place))))
$$;
create or replace function public.my_record_kinds() returns text[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(c.name), '{}') from gatewatch.collections c
  where (public.is_staff() and (not c.supervisors_only or public.is_supervisor()))
    or (c.client_reads and public.get_current_user_role() = 'client')
$$;

-- 2. What happened at an area door stays as it was written --------------------------------------
create or replace function gatewatch.keep_access_events() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.collection = 'access_events' and new.data is distinct from old.data then
    raise exception 'An area entry cannot be changed';
  end if;
  return new;
end $$;
drop trigger if exists keep_access_events on public.app_records;
create trigger keep_access_events before update on public.app_records
  for each row execute function gatewatch.keep_access_events();

-- 3. The names used in the requirements, for reports. They follow the reader's own rights --------
create or replace view public.visitor_visits with (security_invoker = true) as
  select v.id, v.facility_id as site_id, v.registration_id, v.extra ->> 'category' as category,
    v.visitor_type as visit_type, v.name, v.company, v.extra ->> 'department' as department, v.host,
    v.purpose, v.status, public.visit_approval(v.extra) as approval, v.expected_at, v.leave_at,
    v.check_in_at, v.check_out_at, v.vehicle_number
  from public.visitors v;
create or replace view public.visit_approvals with (security_invoker = true) as
  select v.id as visit_id, v.facility_id as site_id, a ->> 'step' as step, a ->> 'status' as status,
    a ->> 'by' as decided_by, (a ->> 'at')::timestamptz as decided_at, a ->> 'note' as note
  from public.visitors v, jsonb_array_elements(coalesce(v.extra -> 'approvals', '[]')) a;
create or replace view public.equipment_declarations with (security_invoker = true) as
  select e ->> 'id' as id, v.id as visit_id, v.facility_id as site_id, e ->> 'kind' as kind,
    e ->> 'detail' as detail, e ->> 'serial' as serial, (e ->> 'quantity')::integer as quantity,
    e ->> 'clearance' as clearance, e ->> 'status' as status, (e ->> 'inAt')::timestamptz as in_at,
    (e ->> 'outAt')::timestamptz as out_at
  from public.visitors v, jsonb_array_elements(coalesce(v.extra -> 'equipment', '[]')) e;
create or replace view public.meal_requests with (security_invoker = true) as
  select v.id as visit_id, v.facility_id as site_id, m.key as meal, m.value::integer as people,
    v.extra ->> 'mealAt' as meal_at, (v.expected_at at time zone 'Asia/Kolkata')::date as day
  from public.visitors v, jsonb_each_text(coalesce(v.extra -> 'meals', '{}')) m;
create or replace view public.site_zones with (security_invoker = true) as
  select z ->> 'id' as id, f.id as site_id, z ->> 'name' as name, z ->> 'status' as status, z -> 'access' as access
  from public.manufacturing_facilities f, jsonb_array_elements(coalesce(f.locations, '[]')) z;
revoke all on public.visitor_visits, public.visit_approvals, public.equipment_declarations,
  public.meal_requests, public.site_zones from anon;
grant select on public.visitor_visits, public.visit_approvals, public.equipment_declarations,
  public.meal_requests, public.site_zones to authenticated;
