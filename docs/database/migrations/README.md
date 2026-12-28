# Enterprise Database Migrations (Versioned, Non-Destructive, Lovable-Safe)

> **Lovable Rule (`AGENTS.md`):** `supabase/migrations/` is managed by Lovable. The easy way is [setup-all.sql](../setup-all.sql), which holds everything in the right order: `000`, `shared-access.sql`, then `001` to `006`. Or apply these versioned, idempotent SQL files in strict numerical order via **Lovable** or the **Supabase SQL Editor**. Every file is safe to re-run (`IF NOT EXISTS`, `CREATE OR REPLACE`) and preserves all existing data non-destructively.

## Execution Order

1. `001_enterprise_organizations_hierarchy_and_cameras.sql`
   - Creates `organizations`, fixes the missing `public.cameras` table (resolving the `phase6` migration crash), creates `camera_health_logs`, `buildings`, `zones`, `gates`, `lanes`, `devices`, and `sensor_readings`.
   - Backfills a default organization (`00000000-0000-4000-8000-000000000001`) onto existing `manufacturing_facilities`, `user_profiles`, `barrier_gates`, and `crowd_zones`.
2. `002_unified_master_data_and_vehicle_intelligence.sql`
   - Creates `companies`, `employees`, `contractors`.
   - Extends `vehicles` with the 11-class enterprise taxonomy (`vehicle_class`), `make`, `model`, `registration_source`, `verification_status`, `organization_id`, and tenant-scoped unique normalized plate index.
   - Creates `vehicle_associations` (N:M person/company ↔ vehicle with validity windows and immutable history), `vehicle_access_permissions`, `vehicle_attribute_history`, `vehicle_movement_events` (separating raw `detections` from verified crossings), and extends `visits` (`vehicle_presence_sessions`) with `UNRESOLVED_MISSING_EXIT`, `UNRESOLVED_MISSING_ENTRY`, `ESTIMATED`, and `is_overnight`.
3. `003_visitor_lifecycle_approvals_parking_and_360.sql`
   - Extends `visitors`, creates `visitor_appointments` (13 visit types, group/recurring/multi-day, QR pass expiry/revocation), `approval_steps` (5 configurable tiers), `visitor_sessions` (decoupled from profile), and `parking_slots` + `parking_sessions` (atomic `FOR UPDATE SKIP LOCKED` allocation, decoupled visitor checkout vs vehicle exit).
4. `004_alerts_incidents_cms_media_and_handovers.sql`
   - Creates `access_policies`, `anomaly_rules`, extends `security_alerts` (13 alert classes, 5 severity levels, dedup, false-positive tracking, expected/observed attributes & comparison media), creates `incidents` (8-stage workflow, SLA timers, optimistic `version` lock, closure approval), `incident_evidence`, `cms_media` (SHA-256 hash, retention expiry, `legal_hold`), `shift_handovers`, and `integration_logs`.
5. `005_multi_tenant_rls_hash_audit_dpdp_and_rpcs.sql`
   - Drops the older open rules. Staff see the tables of 001 to 004 only for their own locations; customers see none of them.
   - Makes the photo, recording and evidence buckets private.
   - Links audit log entries together, so a change to an old entry can be found.
   - The purge function can only be run by the database owner. Nothing is deleted by itself.
6. `006_shared_app_records.sql`
   - Creates `app_records`, where the app keeps its shared lists, with version numbers and rules by role and location.
   - Adds saving, deleting and searching functions, evidence rules and live updates.

7. `007_site_safety_and_compliance.sql`
   - Adds area entries, permits, overstay answers, roll calls, ambulances, employee meals and security checks to `app_records`.
   - Security checks can be read only by supervisors and administrators.

`000_base_tables.sql` creates the basic tables on a new project and changes nothing on an older one.
After changing any file, run `node scripts/build-database-setup.mjs` from the main folder.
