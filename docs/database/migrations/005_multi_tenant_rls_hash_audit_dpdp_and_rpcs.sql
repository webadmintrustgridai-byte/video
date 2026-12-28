-- ============================================================================
-- Migration 005: access to the tables of 001-004, tamper-evident audit log,
-- retention function, and live updates. Safe to run more than once.
-- The tables shared-access.sql protects keep the rules it gave them.
-- ============================================================================

-- 1. Audit log: each record carries the hash of the one before it ------------------------------
alter table public.security_audit_logs
  add column if not exists organization_id uuid references public.organizations(id) on delete restrict,
  add column if not exists location_id uuid references public.manufacturing_facilities(id) on delete set null,
  add column if not exists actor_user_id uuid,
  add column if not exists seq bigint generated always as identity,
  add column if not exists previous_hash text,
  add column if not exists record_hash text;
alter table public.security_audit_logs
  alter column organization_id set default '00000000-0000-4000-8000-000000000001';

create or replace function public.compute_audit_log_hash_chain() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- One at a time, or two records would follow the same one.
  perform pg_advisory_xact_lock(hashtext('gatewatch-audit'));
  -- Who and when come from the database, whatever the browser sent.
  if auth.uid() is not null then
    new.actor_user_id := auth.uid();
    new.operator_id := auth.uid()::text;
    new.operator_name := coalesce(
      (select p.full_name from public.user_profiles p where p.user_id = auth.uid()), new.operator_name);
    new.timestamp := now();
  end if;
  new.previous_hash := coalesce(
    (select l.record_hash from public.security_audit_logs l order by l.seq desc limit 1), 'GENESIS');
  new.record_hash := encode(sha256(convert_to(concat_ws('|', new.previous_hash, new.id,
    extract(epoch from new.timestamp), new.operator_id, new.action, new.target_type, new.target_id,
    new.summary, new.details), 'UTF8')), 'hex');
  return new;
end $$;
drop trigger if exists trg_audit_log_hash_chain on public.security_audit_logs;
create trigger trg_audit_log_hash_chain before insert on public.security_audit_logs
  for each row execute function public.compute_audit_log_hash_chain();

-- 2. Who may see and change the tables of 001-004 ---------------------------------------------
-- A customer (role `client`) has no access here; its data comes through app_records (006).
do $$
declare
  t text;
  p record;
begin
  foreach t in array array['organizations', 'sensor_readings', 'buildings', 'zones', 'gates', 'lanes', 'devices', 'camera_health_logs',
    'employees', 'contractors', 'vehicle_access_permissions', 'vehicle_movement_events',
    'visitor_appointments', 'visitor_sessions', 'parking_slots', 'parking_sessions',
    'access_policies', 'anomaly_rules', 'incidents', 'cms_media', 'shift_handovers',
    'cameras', 'companies', 'vehicle_associations', 'vehicle_attribute_history',
    'approval_steps', 'incident_evidence', 'integration_logs'] loop
    execute format('alter table public.%I enable row level security', t);
    for p in select policyname from pg_policies where schemaname = 'public' and tablename = t loop
      execute format('drop policy %I on public.%I', p.policyname, t);
    end loop;
  end loop;

  -- At a location: staff of that location read, its supervisors change.
  foreach t in array array['buildings', 'zones', 'gates', 'lanes', 'devices', 'camera_health_logs',
    'employees', 'contractors', 'vehicle_access_permissions', 'vehicle_movement_events',
    'visitor_appointments', 'visitor_sessions', 'parking_slots', 'parking_sessions',
    'access_policies', 'anomaly_rules', 'incidents', 'cms_media', 'shift_handovers',
    'cameras'] loop
    execute format('create policy "Staff read own locations" on public.%I for select to authenticated
      using (public.is_admin() or (public.is_staff() and (location_id is null or public.can_access_location(location_id))))', t);
    execute format('create policy "Supervisors change own locations" on public.%I for all to authenticated
      using (public.is_admin() or (public.is_supervisor() and location_id is not null and public.can_access_location(location_id)))
      with check (public.is_admin() or (public.is_supervisor() and location_id is not null and public.can_access_location(location_id)))', t);
  end loop;

  -- For every location: staff read, supervisors change.
  foreach t in array array['companies', 'vehicle_associations', 'vehicle_attribute_history'] loop
    execute format('create policy "Staff read" on public.%I for select to authenticated using (public.is_staff())', t);
    execute format('create policy "Supervisors change" on public.%I for all to authenticated
      using (public.is_supervisor()) with check (public.is_supervisor())', t);
  end loop;

  -- These have no location of their own, so only administrators open them directly.
  foreach t in array array['approval_steps', 'incident_evidence', 'integration_logs'] loop
    execute format('create policy "Admins manage" on public.%I for all to authenticated
      using (public.is_admin()) with check (public.is_admin())', t);
  end loop;
end $$;

create policy "Staff read" on public.organizations for select to authenticated using (public.is_staff());
create policy "Admins manage" on public.organizations for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- 3. Photos and recordings are private: the app asks for links that expire ---------------------
do $$ begin
  if to_regclass('storage.buckets') is not null then
    update storage.buckets set public = false where id in ('vehicle-snapshots', 'cctv-recordings', 'evidence');
  end if;
end $$;

-- 5. DPDP Act 2023 Dual-Track Retention Purge (Respects Legal Hold & Active) ---
create or replace function public.run_dpdp_retention_purge() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_deleted_media integer := 0;
  v_deleted_visitors integer := 0;
begin
  -- Never delete media under legal_hold (attached to incidents/investigations)
  delete from public.cms_media
  where legal_hold = false
    and retention_expires_at < now();
  get diagnostics v_deleted_media = row_count;

  -- Never delete active ('inside') visitors or visitors under legal_hold
  delete from public.visitors v
  using public.organizations o
  where v.organization_id = o.id
    and v.legal_hold = false
    and v.status in ('left', 'denied')
    and greatest(v.expected_at, coalesce(v.check_out_at, v.expected_at)) < now() - make_interval(days => o.retention_days_visitors);
  get diagnostics v_deleted_visitors = row_count;

  return jsonb_build_object(
    'purged_media', v_deleted_media,
    'purged_visitors', v_deleted_visitors,
    'executed_at', now()
  );
end $$;

-- Only a scheduled job or the SQL Editor may delete old records or give out parking directly.
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as name from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.proname in ('run_dpdp_retention_purge',
      'allocate_parking_slot', 'enforce_incident_media_legal_hold', 'compute_audit_log_hash_chain') loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.name);
  end loop;
end $$;

-- 7. Realtime Publication Enrollment -------------------------------------------
do $$
declare t text;
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then return; end if;
  foreach t in array array['sensor_readings'] loop
    if to_regclass('public.' || t) is not null and not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
