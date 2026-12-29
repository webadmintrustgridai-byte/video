-- Takes out everything seed-demo-data.sql added, and nothing else. Also what was added at the
-- demo sites afterwards (visits, counts, detections), because those sites go away.
-- Audit records stay: the audit log can never be changed.
begin;
create temp table demo_ids on commit drop as
  select id from public.manufacturing_facilities where facility_id like 'DEMO-%' and rules ->> 'tag' = 'DEMO_DATA';
delete from public.app_records r where r.data ->> 'tag' = 'DEMO_DATA' or r.facility_id in (select id from demo_ids);
delete from public.sensor_readings where device_code like 'DEMO-SENSOR-%';
delete from public.notifications where metadata ->> 'tag' = 'DEMO_DATA';
delete from public.visitors v where v.facility_id in (select id from demo_ids);
delete from public.registrations r where r.facility_id in (select id from demo_ids);
delete from public.crowd_zones z where z.facility_id in (select id from demo_ids);
delete from public.manufacturing_facilities f where f.id in (select id from demo_ids);
commit;
