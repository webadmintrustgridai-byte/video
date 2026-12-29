-- DEMO_DATA: made-up records for testing and demonstrations. No real person, vehicle or company.
--
-- 10 sites, 30 days of visits, vehicles, alerts and checks, all linked to each other.
-- Safe to run again: every record has a fixed id, so nothing is added twice and nothing that is
-- already there is changed. Every record is marked "tag": "DEMO_DATA", and its id starts with
-- DEMO- or de30da7a-. To take everything out again run remove-demo-data.sql.
--
-- The apps and their server never send a Jira ticket or an email about these records.
-- The audit log can never be deleted (that is its rule), so its samples are in a separate file,
-- seed-demo-audit.sql, for a test database only.
begin;

create or replace function pg_temp.uid(kind int, n int) returns uuid language sql immutable as
  $$ select ('de30da7a-' || lpad(kind::text, 4, '0') || '-4000-8000-' || lpad(n::text, 12, '0'))::uuid $$;
create or replace function pg_temp.iso(t timestamptz) returns text language sql stable as
  $$ select to_char(t at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') $$;
-- A time of day in India, this many days ago.
create or replace function pg_temp.at(days int, clock time) returns timestamptz language sql stable as
  $$ select ((now() at time zone 'Asia/Kolkata')::date - days + clock) at time zone 'Asia/Kolkata' $$;
create or replace function pg_temp.pick(list text[], n int) returns text language sql immutable as
  $$ select list[1 + mod(abs(n), array_length(list, 1))] $$;
create or replace function pg_temp.rec(kind text, record_id text, d jsonb, made timestamptz default now()) returns void
language sql as $$
  insert into public.app_records (collection, id, facility_id, data, updated_by, created_at, updated_at)
  select kind, record_id, case when c.at_location then gatewatch.record_facility(d) end,
    d || '{"tag": "DEMO_DATA"}', null, made, made
  from gatewatch.collections c where c.name = kind
  on conflict do nothing
$$;

-- 1. Sites with buildings, floors, areas, gates and cameras ---------------------------------------
create temp table demo_sites on commit drop as
select row_number() over ()::int as n, *, pg_temp.uid(1, row_number() over ()::int) as id from (values
  ('CHN', 'Chennai Plant', 'Manufacturing Facility', 'Tamil Nadu', 'Chennai', 'Plot 12, Demo Industrial Estate', 12.9716, 80.2210),
  ('CBE', 'Coimbatore Unit', 'Production Unit', 'Tamil Nadu', 'Coimbatore', 'Plot 4, Demo Tech Park', 11.0301, 77.0390),
  ('HYD', 'Hyderabad Warehouse', 'Warehouse', 'Telangana', 'Hyderabad', 'Plot 9, Demo Logistics Park', 17.4501, 78.3810),
  ('BLR', 'Bengaluru Office', 'Office', 'Karnataka', 'Bengaluru', '3 Demo Main Road', 12.9698, 77.7499),
  ('MUM', 'Mumbai Office', 'Office', 'Maharashtra', 'Mumbai', '7 Demo Business Park', 19.1136, 72.8697),
  ('PUN', 'Pune Plant', 'Manufacturing Facility', 'Maharashtra', 'Pune', 'Plot 21, Demo Industrial Area', 18.6298, 73.7997),
  ('DEL', 'Delhi Office', 'Office', 'Delhi', 'New Delhi', '15 Demo Centre', 28.5355, 77.2510),
  ('KOL', 'Kolkata Warehouse', 'Warehouse', 'West Bengal', 'Kolkata', 'Shed 6, Demo Yard', 22.5726, 88.4339),
  ('AMD', 'Ahmedabad Unit', 'Production Unit', 'Gujarat', 'Ahmedabad', 'Plot 33, Demo Estate', 23.0225, 72.5714),
  ('COK', 'Kochi Unit', 'Production Unit', 'Kerala', 'Kochi', 'Plot 8, Demo Port Road', 10.0159, 76.3419)
) as s (code, name, category, state, city, address, lat, lng);

create temp table demo_staff on commit drop as
select row_number() over ()::int as n, *, '90000001' || lpad(row_number() over ()::text, 2, '0') as phone from (values
  ('Kavitha Raman', 1, 'Production', 'Production Manager'), ('Suresh Babu', 1, 'Maintenance', 'Maintenance Lead'),
  ('Anitha Kumar', 1, 'Human Resources', 'HR Manager'), ('Prakash Nair', 1, 'Stores', 'Stores Officer'),
  ('Deepak Menon', 2, 'Production', 'Unit Head'), ('Lakshmi Priya', 2, 'Quality', 'Quality Lead'),
  ('Ravi Teja', 3, 'Stores', 'Warehouse Manager'), ('Swathi Reddy', 3, 'Administration', 'Admin Officer'),
  ('Naveen Gowda', 4, 'Administration', 'Office Manager'), ('Pooja Shetty', 5, 'Administration', 'Office Manager'),
  ('Amit Kulkarni', 6, 'Production', 'Plant Manager'), ('Neha Arora', 7, 'Administration', 'Office Manager'),
  ('Sourav Das', 8, 'Stores', 'Yard Manager'), ('Hetal Patel', 9, 'Production', 'Unit Head'),
  ('Thomas Mathew', 10, 'Production', 'Unit Head')
) as s (name, site, department, job);

insert into public.manufacturing_facilities (id, facility_id, name, company_name, category, description, status,
  contact_name, contact_email, contact_phone, country, state, city, address, latitude, longitude, location_type,
  locations, video_sources, visitor_parking, rules)
select s.id, 'DEMO-' || s.code, s.name, 'ISI Demo Industries', s.category, 'Made-up site for testing. DEMO_DATA', 'ACTIVE',
  (select name from demo_staff e where e.site = s.n order by e.n limit 1), lower(s.code) || '@demo-data.test',
  (select phone from demo_staff e where e.site = s.n order by e.n limit 1), 'India', s.state, s.city, s.address, s.lat, s.lng, 'Both',
  (select jsonb_agg(jsonb_build_object('id', 'DEMO-' || s.code || '-A' || a.n, 'name', a.name, 'locationType', 'Interior',
      'buildingName', a.building, 'floorNumber', a.floor, 'department', a.department, 'area', a.name,
      'internalReference', 'DEMO-' || s.code || '-A' || a.n, 'externalReference', '', 'status', 'ACTIVE',
      'access', jsonb_build_object('open', a.n = 1, 'permits', case when a.n = 4 then '["Security clearance"]'::jsonb else '[]' end,
        'limit', a.most)) order by a.n)
    from (values (1, 'Reception', 'Main Building', 'Ground', 'Administration', 40), (2, 'Work Floor', 'Main Building', 'First', 'Production', 60),
      (3, 'Stores', 'Annexe', 'Ground', 'Stores', 25), (4, 'Server Room', 'Annexe', 'First', 'IT', 4)) a (n, name, building, floor, department, most)
    where a.n <= case when s.n <= 3 then 4 else 2 end),
  (select jsonb_agg(jsonb_build_object('id', 'DEMO-SRC-' || s.code || '-' || c.part, 'sourceId', 'DEMO-SRC-' || s.code || '-' || c.part,
      'cameraId', 'DEMO-' || s.code || '-' || c.part, 'category', c.kind, 'locationId', 'DEMO-' || s.code || '-A' || c.area,
      'sourceLocation', c.place, 'recordingStatus', 'Not Configured', 'monitoringStatus', 'Active'))
    from (values ('IN', 'ANPR Cameras', 1, 'Main Gate, entry'), ('OUT', 'ANPR Cameras', 1, 'Main Gate, exit'),
      ('YARD', 'CCTV Cameras', 3, 'Yard')) c (part, kind, area, place) where c.part <> 'YARD' or s.n <= 3),
  case when s.n <= 3 then 8 else 4 end,
  jsonb_build_object('tag', 'DEMO_DATA',
    'form', jsonb_build_object('email', false, 'photo', false, 'emergencyContact', false, 'gender', false, 'birthDate', false,
      'tea', true, 'meals', true, 'listed', true,
      'safetyText', 'I will follow the site''s safety rules, stay with my host, and go only to the areas on my pass.'),
    'gates', jsonb_build_array(
      jsonb_build_object('id', 'DEMO-' || s.code || '-G1', 'name', 'Main Gate', 'visitors', true, 'vehicles', true,
        'directions', 'Enter from the main road and stop at the security desk.', 'position', jsonb_build_array(s.lat + 0.0008, s.lng + 0.0005)),
      jsonb_build_object('id', 'DEMO-' || s.code || '-G2', 'name', 'Goods Gate', 'visitors', false, 'vehicles', true,
        'directions', 'For deliveries only.', 'position', jsonb_build_array(s.lat - 0.0008, s.lng - 0.0005))),
    'perimeter', jsonb_build_array(jsonb_build_array(s.lat + 0.001, s.lng - 0.001), jsonb_build_array(s.lat + 0.001, s.lng + 0.001),
      jsonb_build_array(s.lat - 0.001, s.lng + 0.001), jsonb_build_array(s.lat - 0.001, s.lng - 0.001)),
    'hours', null, 'departments', '["Administration", "Human Resources", "Production", "Maintenance", "Quality", "Stores"]'::jsonb,
    'hosts', (select jsonb_agg(jsonb_build_object('name', e.name, 'department', e.department, 'phone', e.phone) order by e.n) from demo_staff e where e.site = s.n),
    'approvals', case when s.n <= 3 then '["host", "security"]'::jsonb else '[]' end, 'maxInside', 200,
    'equipmentApproval', '["Camera", "USB / storage device"]'::jsonb,
    'compliance', '{"confirmedBy": "", "confirmedOn": "", "minAge": null, "needsInstitution": false, "contractorPermits": [], "contractorHours": null, "ppe": []}'::jsonb,
    'escalation', '[{"id": "over", "who": "Security officer", "when": "over", "minutes": 0, "at": "", "name": "", "phone": "", "email": ""},
      {"id": "over-30", "who": "Department manager", "when": "over", "minutes": 30, "at": "", "name": "", "phone": "", "email": ""}]'::jsonb,
    'canteen', '{"name": "Site canteen", "phone": "", "email": ""}'::jsonb,
    'assembly', '{"point": "Front lawn", "name": "", "phone": ""}'::jsonb)
from demo_sites s
on conflict do nothing;

select pg_temp.rec('cameras', 'DEMO-' || s.code || '-' || c.part, jsonb_build_object('id', 'DEMO-' || s.code || '-' || c.part,
    'cameraId', 'DEMO-' || s.code || '-' || c.part, 'name', s.name || ' ' || c.label, 'location', s.name || ', ' || c.label, 'zone', c.label,
    'ipAddress', '10.20.' || s.n || '.' || c.host, 'streamType', 'simulated', 'streamUrl', '', 'resolution', '1920x1080', 'fps', 25,
    'direction', c.way, 'status', 'ONLINE', 'enabled', true, 'installationDate', '2026-01-15', 'lastHeartbeat', pg_temp.iso(now()),
    'description', 'Simulated camera for testing', 'sourceCategory', c.kind,
    'createdAt', pg_temp.iso(pg_temp.at(60, '10:00')), 'updatedAt', pg_temp.iso(pg_temp.at(60, '10:00'))))
from demo_sites s, (values ('IN', 'Main Gate Entry', 'Entry', 'ANPR Cameras', 11), ('OUT', 'Main Gate Exit', 'Exit', 'ANPR Cameras', 12),
  ('YARD', 'Yard', 'Bidirectional', 'CCTV Cameras', 13)) c (part, label, way, kind, host)
where c.part <> 'YARD' or s.n <= 3;

select pg_temp.rec('gates', 'DEMO-' || s.code || '-BAR-' || c.part, jsonb_build_object('gateId', 'DEMO-' || s.code || '-BAR-' || c.part,
    'name', s.name || ' ' || c.label, 'cameraId', 'DEMO-' || s.code || '-' || c.part, 'direction', c.way, 'status', 'CLOSED',
    'mode', 'AUTOMATIC', 'isRealHardware', false, 'hardwareConfirmed', false, 'lastAction', 'Simulated barrier for testing',
    'lastActionBy', 'SYSTEM', 'lastActionAt', pg_temp.iso(pg_temp.at(1, '18:00'))))
from demo_sites s, (values ('IN', 'Entry Barrier', 'Entry'), ('OUT', 'Exit Barrier', 'Exit')) c (part, label, way);

-- 2. The company, its layouts, partner companies, employees and contractors -------------------------
select pg_temp.rec('organizations', 'DEMO-ORG', jsonb_build_object('id', 'DEMO-ORG', 'slug', 'isi-demo-industries', 'name', 'ISI Demo Industries',
  'industry', 'Manufacturing', 'headcount', 480, 'status', 'ACTIVE', 'timezone', 'Asia/Kolkata', 'retentionDaysDetections', 30,
  'retentionDaysVisitors', 90, 'retentionDaysAudit', 365,
  'operatingHours', '{"weekdayStart": "06:00", "weekdayEnd": "22:00", "weekendStart": "07:00", "weekendEnd": "18:00", "allow24x7": false}'::jsonb,
  'holidayCalendar', '[{"date": "2027-01-26", "name": "Republic Day"}, {"date": "2027-08-15", "name": "Independence Day"}]'::jsonb,
  'securityContacts', (select jsonb_agg(jsonb_build_object('name', 'Security Desk ' || s.city, 'role', 'Security desk', 'phone', '90000009' || lpad(s.n::text, 2, '0'),
    'email', 'security-' || lower(s.code) || '@demo-data.test', 'facilityId', s.id)) from demo_sites s),
  'emergencyContacts', '[{"name": "Emergency", "service": "Fire, medical, police", "phone": "112"}]'::jsonb,
  'escalationMatrix', '[{"level": 1, "role": "Security supervisor", "contactName": "Shift Supervisor", "phone": "9000000901", "email": "shift@demo-data.test", "escalateAfterMinutes": 10}]'::jsonb,
  -- The layouts are simple drawings.
  'plans', (select jsonb_agg(jsonb_build_object('id', 'DEMO-PLAN-' || s.code, 'facilityId', s.id, 'name', s.name || ' ground floor', 'building', 'Main Building', 'floor', 'Ground',
      'picture', 'data:image/svg+xml;base64,' || replace(encode(convert_to('<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="750" viewBox="0 0 800 500"><rect width="800" height="500" fill="#f8fafc"/><g fill="#e2e8f0" stroke="#475569" stroke-width="4"><rect x="60" y="60" width="300" height="220"/><rect x="400" y="60" width="340" height="220"/><rect x="60" y="320" width="680" height="120"/></g><g font-family="Arial" font-size="26" fill="#334155"><text x="130" y="180">Reception</text><text x="500" y="180">Work Floor</text><text x="330" y="390">Parking</text></g></svg>', 'UTF8'), 'base64'), chr(10), ''),
      'marks', jsonb_build_array(jsonb_build_object('id', 'm1', 'kind', 'gate', 'name', 'Main Gate', 'x', 8, 'y', 90),
        jsonb_build_object('id', 'm2', 'kind', 'camera', 'name', 'DEMO-' || s.code || '-IN', 'x', 12, 'y', 70),
        jsonb_build_object('id', 'm3', 'kind', 'parking', 'name', 'Visitor parking', 'x', 50, 'y', 76)),
      'addedAt', pg_temp.iso(pg_temp.at(40, '11:00')))) from demo_sites s),
  'createdAt', pg_temp.iso(pg_temp.at(60, '09:00')), 'updatedAt', pg_temp.iso(pg_temp.at(40, '11:00'))));

create temp table demo_firms on commit drop as
select row_number() over ()::int as n, * from (values
  ('Bluefin Components', 'vendor'), ('Metro Steel Traders', 'vendor'), ('Sunrise Logistics', 'delivery_partner'), ('Quickship Couriers', 'delivery_partner'),
  ('Apex Electricals', 'contractor'), ('Greenleaf Facility Services', 'contractor'), ('Northstar Consulting', 'client'), ('Vista Auto Parts', 'client'),
  ('Coral Foods Tenant', 'tenant'), ('City Demo Ambulance', 'emergency_service'), ('Orbit Safety Audits', 'vendor'), ('Lotus Engineering College', 'client')
) as f (name, kind);
select pg_temp.rec('companies', 'DEMO-CO-' || f.n, jsonb_build_object('id', 'DEMO-CO-' || f.n, 'organizationId', 'DEMO-ORG', 'name', f.name, 'companyType', f.kind,
    'registrationCode', 'DEMO-REG-' || lpad(f.n::text, 3, '0'), 'contactName', f.name || ' Office', 'contactEmail', 'office' || f.n || '@demo-data.test',
    'contactPhone', '90000008' || lpad(f.n::text, 2, '0'), 'authorizedLocationIds', (select jsonb_agg(s.id) from demo_sites s where s.n <= 3 or mod(s.n, 4) = mod(f.n, 4)),
    'status', 'ACTIVE', 'createdAt', pg_temp.iso(pg_temp.at(50, '10:00')), 'updatedAt', pg_temp.iso(pg_temp.at(50, '10:00'))))
from demo_firms f;

select pg_temp.rec('employees', 'DEMO-EMP-' || e.n, jsonb_build_object('id', 'DEMO-EMP-' || e.n, 'organizationId', 'DEMO-ORG', 'locationId', s.id, 'companyId', null,
    'employeeCode', 'DEMO-' || lpad(e.n::text, 3, '0'), 'fullName', e.name, 'department', e.department, 'designation', e.job, 'managerCode', 'DEMO-001',
    'email', lower(replace(e.name, ' ', '.')) || '@demo-data.test', 'phone', e.phone, 'canApproveVisitors', true, 'status', 'ACTIVE',
    'createdAt', pg_temp.iso(pg_temp.at(50, '10:30')), 'updatedAt', pg_temp.iso(pg_temp.at(50, '10:30'))))
from demo_staff e join demo_sites s on s.n = e.site;

create temp table demo_workers on commit drop as
select row_number() over ()::int as n, *, '90000003' || lpad(row_number() over ()::text, 2, '0') as phone from (values
  ('Murugan Selvam', 5, 1), ('Karthik Raj', 5, 1), ('Joseph Antony', 6, 1), ('Bala Chander', 6, 2), ('Imran Khan', 5, 2),
  ('Ramesh Yadav', 6, 3), ('Vinod Goud', 5, 3), ('Selvi Mani', 6, 1), ('Arjun Pillai', 5, 10), ('Mohan Lal', 6, 7)
) as w (name, firm, site);
select pg_temp.rec('contractors', 'DEMO-CON-' || w.n, jsonb_build_object('id', 'DEMO-CON-' || w.n, 'organizationId', 'DEMO-ORG', 'locationId', s.id, 'companyId', 'DEMO-CO-' || w.firm,
    'companyName', f.name, 'contractorType', 'contractor', 'fullName', w.name, 'phone', w.phone, 'email', '', 'licenceLast4', lpad((1100 + w.n)::text, 4, '0'),
    'licenceValidUntil', to_char(now() + interval '2 years', 'YYYY-MM-DD'), 'validFrom', to_char(now() - interval '40 days', 'YYYY-MM-DD'),
    'validUntil', to_char(now() + interval '60 days', 'YYYY-MM-DD'), 'status', case when w.n = 10 then 'EXPIRED' else 'ACTIVE' end,
    'createdAt', pg_temp.iso(pg_temp.at(40, '10:00')), 'updatedAt', pg_temp.iso(pg_temp.at(40, '10:00'))))
from demo_workers w join demo_sites s on s.n = w.site join demo_firms f on f.n = w.firm;
select pg_temp.rec('safety_permits', 'DEMO-PERMIT-' || w.n, jsonb_build_object('id', 'DEMO-PERMIT-' || w.n, 'facilityId', s.id, 'phone', w.phone, 'name', w.name,
    'kind', pg_temp.pick(array['Work permit', 'Safety induction', 'Contractor licence'], w.n), 'number', 'DEMO-WP-' || lpad(w.n::text, 3, '0'), 'issuedBy', 'Safety Desk',
    'validFrom', to_char(now() - interval '30 days', 'YYYY-MM-DD'), 'validUntil', to_char(now() + case when w.n = 10 then interval '-2 days' else interval '45 days' end, 'YYYY-MM-DD')))
from demo_workers w join demo_sites s on s.n = w.site;

-- 3. Vehicles: employees, contractors, regular visitors and the company -------------------------------
create temp table demo_cars on commit drop as
select row_number() over ()::int as n, x.* from (
  select e.name as owner, e.phone, e.department as part, 'Employee' as category, e.site, 'employee' as subject, 'DEMO-EMP-' || e.n as subject_id,
    'TN 09 ZD ' || (1000 + e.n) as plate, pg_temp.pick(array['Car', 'Motorcycle', 'SUV'], e.n) as kind, pg_temp.pick(array['White', 'Black', 'Silver', 'Blue', 'Red'], e.n) as color from demo_staff e
  union all select w.name, w.phone, f.name, 'Contractor', w.site, 'contractor', 'DEMO-CON-' || w.n, 'TN 22 ZD ' || (2000 + w.n), pg_temp.pick(array['Van', 'Truck'], w.n), 'White'
    from demo_workers w join demo_firms f on f.n = w.firm
  union all select 'ISI Demo Industries', '9000000901', 'Transport', 'Commercial', g, 'company', 'DEMO-ORG', 'TN 01 ZD ' || (3000 + g), pg_temp.pick(array['Van', 'Bus', 'Truck'], g), 'White' from generate_series(1, 3) g
) x;
select pg_temp.rec('vehicles', 'DEMO-VEH-' || c.n, jsonb_build_object('id', 'DEMO-VEH-' || c.n, 'registrationNumber', c.plate, 'normalizedPlate', c.plate, 'ownerName', c.owner,
    'contactNumber', c.phone, 'departmentOrFlat', c.part, 'vehicleType', c.kind, 'vehicleColor', c.color, 'vehicleCategory', c.category, 'registrationDate', to_char(now() - interval '45 days', 'YYYY-MM-DD'),
    'status', 'Active', 'notes', '', 'createdAt', pg_temp.iso(pg_temp.at(45, '10:00')), 'updatedAt', pg_temp.iso(pg_temp.at(45, '10:00')))) from demo_cars c;
select pg_temp.rec('vehicle_associations', 'DEMO-LINK-' || c.n, jsonb_build_object('id', 'DEMO-LINK-' || c.n, 'organizationId', 'DEMO-ORG', 'vehicleId', 'DEMO-VEH-' || c.n, 'normalizedPlate', replace(c.plate, ' ', ''),
    'subjectType', c.subject, 'subjectId', c.subject_id, 'subjectName', c.owner, 'associationRole', case when c.subject = 'company' then 'fleet_custodian' else 'owner' end,
    'validFrom', pg_temp.iso(pg_temp.at(45, '10:00')), 'validUntil', null, 'isActive', true, 'revokedAt', null, 'revokedBy', null, 'changeReason', 'First registration',
    'source', case c.subject when 'employee' then 'employee_master' when 'contractor' then 'contractor_master' else 'company_master' end, 'createdAt', pg_temp.iso(pg_temp.at(45, '10:00')))) from demo_cars c;
select pg_temp.rec('vehicle_permissions', 'DEMO-PERM-' || c.n, jsonb_build_object('id', 'DEMO-PERM-' || c.n, 'organizationId', 'DEMO-ORG', 'vehicleId', 'DEMO-VEH-' || c.n, 'normalizedPlate', replace(c.plate, ' ', ''),
    'locationId', s.id, 'allowedGateIds', '[]'::jsonb, 'allowedDays', '[1, 2, 3, 4, 5, 6]'::jsonb, 'allowedStartTime', '06:00', 'allowedEndTime', '22:00', 'validFrom', pg_temp.iso(pg_temp.at(45, '10:00')),
    'validUntil', null, 'status', 'ACTIVE', 'createdAt', pg_temp.iso(pg_temp.at(45, '10:00')), 'updatedAt', pg_temp.iso(pg_temp.at(45, '10:00')))) from demo_cars c join demo_sites s on s.n = c.site;
select pg_temp.rec('vehicle_meta', replace(c.plate, ' ', ''), jsonb_build_object('id', replace(c.plate, ' ', ''), 'value', jsonb_build_object('vehicleId', 'DEMO-VEH-' || c.n, 'normalizedPlate', replace(c.plate, ' ', ''), 'organizationId', 'DEMO-ORG',
    'vehicleClass', case c.subject when 'employee' then 'Employee' when 'contractor' then 'Contractor' else 'Company-owned' end, 'make', 'Demo', 'model', c.kind,
    'registrationSource', case c.subject when 'employee' then 'employee_master' when 'contractor' then 'contractor_master' else 'company_master' end, 'verificationStatus', 'verified_internal',
    'externalVerificationRef', null, 'externalVerifiedAt', null, 'authorizedLocationIds', jsonb_build_array(s.id), 'accessValidFrom', null, 'accessValidUntil', null, 'vehicleType', c.kind, 'vehicleColor', c.color)))
from demo_cars c join demo_sites s on s.n = c.site;
select pg_temp.rec('vehicle_tags', replace(c.plate, ' ', ''), jsonb_build_object('id', replace(c.plate, ' ', ''), 'value', jsonb_build_array(pg_temp.pick(array['Pool car', 'Night shift', 'Shares a ride'], c.n))))
from demo_cars c where c.n <= 12;

-- 4. Visitors: 30 days, then today -----------------------------------------------------------------------
create temp table demo_people on commit drop as
select row_number() over ()::int as n, *, '90000005' || lpad(row_number() over ()::text, 2, '0') as phone from (values
  ('Arun Prasad', 1, 'Vendor / Supplier Visit', 'Monthly supply review'), ('Divya Krishnan', 7, 'Business Meeting', 'Project meeting'), ('Faisal Ahmed', 3, 'Material Delivery', 'Deliver packed goods'),
  ('Geetha Subramani', 11, 'Audit and Inspection', 'Safety inspection'), ('Harish Varma', 5, 'Maintenance and Service', 'Service the control panel'), ('Indira Devi', 8, 'Business Meeting', 'Price discussion'),
  ('Jayanth Rao', 2, 'Vendor / Supplier Visit', 'Steel samples'), ('Keerthana S', 12, 'Student / Institutional Visit', 'College visit'), ('Lokesh Kumar', 4, 'Material Delivery', 'Documents delivery'),
  ('Meera Joshi', 7, 'Business Meeting', 'Contract signing'), ('Nikhil Bose', 11, 'Audit and Inspection', 'Quality audit'), ('Omkar Desai', 6, 'Contractor Visit', 'Site check before work'),
  ('Padma Iyer', 12, 'Interview', 'Interview for trainee post'), ('Rahul Mehta', 8, 'Industrial Visit', 'Plant visit'), ('Sneha Paul', 1, 'Vendor / Supplier Visit', 'New product samples'),
  ('Tarun Gill', 3, 'Material Delivery', 'Deliver spare parts'), ('Uma Shankar', 5, 'Maintenance and Service', 'Lift service'), ('Varun Sethi', 2, 'Business Meeting', 'Yearly review'),
  ('Yamini R', 12, 'Apprentice / Training Visit', 'Training day'), ('Zubair Ali', 4, 'Material Delivery', 'Courier pick-up'), ('Bhavana Rao', 9, 'Personal Visit', 'Meet a family member'),
  ('Chandru M', 6, 'Contractor Visit', 'Cleaning contract'), ('Elango T', 1, 'Vendor / Supplier Visit', 'Return faulty parts'), ('Gokul Das', 11, 'Government Official Visit', 'Yearly inspection')
) as p (name, firm, kind, purpose);

create temp table demo_visits on commit drop as
with past as (
  select row_number() over (order by d desc, k)::int as n, d, k,
    case when k <= 3 then 1 when k <= 5 then 2 when k <= 7 then 3 else 4 + mod(d, 7) end as site, 1 + mod(d * 5 + k * 7, 24) as who
  from generate_series(1, 30) d, generate_series(1, 8) k
  where extract(isodow from (now() at time zone 'Asia/Kolkata')::date - d) <> 7 or k in (1, 4)
), timed as (
  select *, pg_temp.at(d, '09:00') + make_interval(mins => (k - 1) * 55 + mod(d * 13 + k * 17, 40)) as due from past
), old as (
  select n, d, site, who, due, case when mod(n, 17) = 0 then 'denied' when mod(n, 23) = 0 then 'missed' else 'left' end as state,
    due + make_interval(mins => mod(n * 7, 15) - 3) as came, 3 + mod(n * 5, 13) as waited, 45 + mod(n * 37, 200) as stayed from timed
), today as (
  -- Finished today, inside now, waiting for approval, expected later, and one who should have left yesterday.
  select 1000 + g as n, 0 as d, 1 + mod(g, 3) as site, g as who, now() - make_interval(mins => 60 * g + 90) as due, 'left' as state, now() - make_interval(mins => 60 * g + 85) as came, 6 as waited, 50 + g * 5 as stayed from generate_series(1, 3) g
  union all select 1010 + g, 0, case when g <= 4 then 1 when g <= 6 then 2 else 3 end, 3 + g, now() - make_interval(mins => 25 * g + 20), 'inside', now() - make_interval(mins => 25 * g + 18), 4 + g, null from generate_series(1, 8) g
  union all select 1020 + g, 0, 1 + mod(g, 3), 11 + g, now() + make_interval(mins => 45 * g), 'waiting', null, null, null from generate_series(1, 4) g
  union all select 1030 + g, 0, 1 + mod(g, 3), 15 + g, now() + make_interval(mins => 60 * g), 'expected', null, null, null from generate_series(1, 6) g
  union all select 1041, 1, 1, 23, now() - interval '32 hours', 'overstay', now() - interval '32 hours', 5, null
)
select v.n, v.d, v.due, v.state, v.came, v.waited, v.stayed, s.id as site_id, s.n as site, s.code, s.name as site_name, p.name, p.phone, p.n as who, p.kind, p.purpose, f.name as firm, h.name as host, h.department,
  pg_temp.uid(2, v.n) as id, mod(v.n, 2) = 0 as online,
  case when mod(p.n, 5) in (1, 2, 3) then 'TN 10 ZD ' || (4000 + p.n) else '' end as plate, pg_temp.pick(array['Car', 'SUV', 'Van', 'Motorcycle'], p.n) as car, pg_temp.pick(array['White', 'Grey', 'Blue', 'Red'], p.n) as color,
  case when v.came is not null and v.state <> 'denied' then v.came + make_interval(mins => v.waited) end as checked_in,
  case when v.state = 'left' then v.came + make_interval(mins => v.waited + v.stayed) end as checked_out,
  -- Inside now: each parked car has its own place.
  case when mod(p.n, 5) in (1, 2, 3) and s.n <= 3 then 1 + mod(v.n, 8) end as place
from (select * from old union all select * from today) v
join demo_sites s on s.n = v.site join demo_people p on p.n = v.who join demo_firms f on f.n = p.firm
join lateral (select e.* from demo_staff e where e.site = v.site order by mod(e.n + v.n, 4), e.n limit 1) h on true;

insert into public.registrations (id, facility_id, person_type, status, pass_number, phone, details, consent_at, created_at, updated_at)
select v.id, v.site_id, 'visitor', 'registered', 'GW-DEMO-' || lpad(v.n::text, 4, '0'), v.phone,
  jsonb_build_object('tag', 'DEMO_DATA', 'name', v.name, 'company', v.firm, 'department', '', 'employee_number', '', 'host', v.host, 'purpose', v.purpose,
    'vehicle_number', replace(v.plate, ' ', ''), 'vehicle_type', case when v.plate = '' then '' else v.car end, 'licence_last4', '', 'licence_valid_until', '', 'visit_at', pg_temp.iso(v.due),
    'work_from', '', 'work_until', '', 'visitor_type', v.kind, 'email', '', 'leave_at', '', 'parking', case when v.place is null then '' else 'yes' end, 'id_type', 'Driving licence'),
  v.due - interval '1 day', v.due - interval '1 day', v.due - interval '1 day'
from demo_visits v where v.online
on conflict do nothing;

insert into public.visitors (id, registration_id, facility_id, name, phone, company, purpose, host, vehicle_number, status, expected_at, arrived_at, check_in_at, check_out_at, denied_reason,
  kyc_status, kyc_id_type, kyc_id_last4, kyc_consent_at, kyc_reviewed_by, kyc_reviewed_at, visitor_type, leave_at, parking, parking_slot, extra, created_by, created_at)
select v.id, case when v.online then v.id end, v.site_id, v.name, v.phone, v.firm, v.purpose, v.host, replace(v.plate, ' ', ''),
  case v.state when 'missed' then 'denied' when 'overstay' then 'inside' when 'waiting' then 'expected' else v.state end, v.due, case when v.state <> 'missed' then v.came end,
  case when v.state not in ('missed', 'denied') then v.checked_in end, v.checked_out,
  case v.state when 'denied' then pg_temp.pick(array['The person to meet is away', 'No ID shown', 'The visit was not approved'], v.n) when 'missed' then 'Did not come' else '' end,
  case when v.checked_in is null then 'not_started' else 'id_seen' end, case when v.checked_in is not null then 'Driving licence' end, case when v.checked_in is null then '' else lpad((v.who * 111)::text, 4, '0') end,
  case when v.checked_in is not null then v.came end, case when v.checked_in is not null then 'Demo Guard' end, case when v.checked_in is not null then v.checked_in end,
  v.kind, case when v.state = 'overstay' then now() - interval '26 hours' end, v.place is not null, case when v.state in ('left', 'inside', 'overstay') then v.place end,
  jsonb_build_object('tag', 'DEMO_DATA', 'category', case when v.kind = 'Contractor Visit' then 'contractor' else 'visitor' end, 'department', v.department, 'safetyAgreedAt', pg_temp.iso(v.due - interval '1 day'),
      'gender', pg_temp.pick(array['Female', 'Male', 'Prefer not to say', 'Male', 'Female'], v.who),
      'meals', case when mod(v.n, 3) = 0 then '{"lunch": 1, "refreshments": 1}'::jsonb else '{"refreshments": 1}' end, 'zones', jsonb_build_array(jsonb_build_object('id', 'DEMO-' || v.code || '-A2', 'name', 'Work Floor')))
    || case when mod(v.n, 4) = 0 then jsonb_build_object('equipment', jsonb_build_array(jsonb_build_object('id', 'EQ-' || v.n, 'kind', 'Laptop', 'detail', 'Work laptop', 'serial', 'DEMO-' || v.n, 'quantity', 1, 'reason', 'Work',
        'clearance', 'not_needed', 'status', case when v.checked_out is not null then 'returned' when v.checked_in is not null then 'inside' else 'declared' end,
        'inAt', case when v.checked_in is not null then pg_temp.iso(v.checked_in) end, 'outAt', case when v.checked_out is not null then pg_temp.iso(v.checked_out) end))) else '{}' end
    || case when v.site <= 3 then jsonb_build_object('approvals', (select jsonb_agg(jsonb_build_object('step', a.step,
        'status', case when v.state = 'waiting' and (a.step = 'security' or mod(v.n, 2) = 0) then 'waiting' else 'approved' end,
        'by', case when v.state = 'waiting' and (a.step = 'security' or mod(v.n, 2) = 0) then '' when a.step = 'host' then v.host else 'Demo Supervisor' end,
        'at', case when v.state = 'waiting' and (a.step = 'security' or mod(v.n, 2) = 0) then null else pg_temp.iso(v.due - interval '5 hours') end, 'note', '')) from (values ('host'), ('security')) a (step))) else '{}' end,
  null, v.due - interval '1 day'
from demo_visits v
on conflict do nothing;

-- Contractors and employees who registered themselves.
insert into public.registrations (id, facility_id, person_type, status, pass_number, phone, details, review_note, reviewed_by, reviewed_at, consent_at, created_at, updated_at)
select pg_temp.uid(3, w.n), s.id, case when w.n > 8 then 'employee' else 'contractor' end, case when w.n in (7, 8) then 'waiting' when w.n = 6 then 'refused' else 'approved' end,
  'GW-DEMC-' || lpad(w.n::text, 4, '0'), '90000006' || lpad(w.n::text, 2, '0'),
  jsonb_build_object('tag', 'DEMO_DATA', 'name', w.name || ' (self registered)', 'company', case when w.n > 8 then '' else f.name end, 'department', case when w.n > 8 then 'Production' else '' end, 'employee_number', case when w.n > 8 then 'DEMO-9' || w.n else '' end,
    'host', case when w.n > 8 then '' else 'Suresh Babu' end, 'purpose', case when w.n > 8 then '' else 'Repair work' end, 'vehicle_number', 'TN33ZD' || (5000 + w.n), 'vehicle_type', 'Van', 'licence_last4', lpad((1200 + w.n)::text, 4, '0'),
    'licence_valid_until', to_char(now() + interval '2 years', 'YYYY-MM-DD'), 'visit_at', '', 'work_from', case when w.n > 8 then '' else to_char(now() - interval '10 days', 'YYYY-MM-DD') end,
    'work_until', case when w.n > 8 then '' else to_char(now() + interval '40 days', 'YYYY-MM-DD') end, 'visitor_type', '', 'email', '', 'leave_at', '', 'parking', '', 'id_type', ''),
  case when w.n = 6 then 'Papers are missing' end, case when w.n not in (7, 8) then 'Demo Supervisor' end, case when w.n not in (7, 8) then pg_temp.at(9, '11:00') end, pg_temp.at(10, '10:00'), pg_temp.at(10, '10:00'), pg_temp.at(9, '11:00')
from demo_workers w join demo_sites s on s.n = w.site join demo_firms f on f.n = w.firm
on conflict do nothing;

-- 5. Appointments and parking of the same visitors --------------------------------------------------------
select pg_temp.rec('appointments', v.id::text, jsonb_build_object('id', v.id, 'visitorId', v.id, 'visitorName', v.name, 'phone', v.phone, 'email', '', 'organization', v.firm, 'purpose', v.purpose,
    'hostEmployee', v.host, 'visitingDepartment', v.department, 'locationId', v.site_id, 'locationName', v.site_name, 'appointmentType', case v.kind when 'Interview' then 'interview' when 'Material Delivery' then 'delivery' when 'Contractor Visit' then 'contractor' else 'scheduled' end,
    'groupId', null, 'recurrenceRule', null, 'expectedArrival', pg_temp.iso(v.due), 'expectedDeparture', pg_temp.iso(v.due + interval '4 hours'), 'vehicleNumber', replace(v.plate, ' ', ''), 'parkingRequired', v.place is not null,
    'idProofType', 'Driving licence', 'idVerificationStatus', case when v.checked_in is null then 'pending' else 'id_seen' end, 'emergencyContact', '', 'consentAcknowledged', true, 'consentAt', pg_temp.iso(v.due - interval '1 day'),
    'passCode', case when v.online then 'GW-DEMO-' else 'GW-DEMA-' end || lpad(v.n::text, 4, '0'), 'passExpiresAt', pg_temp.iso(v.due + interval '8 hours'), 'passRevokedAt', null, 'passRevocationReason', null,
    'lifecycleStage', case v.state when 'left' then 'closed' when 'inside' then 'in_progress' when 'overstay' then 'in_progress' when 'waiting' then 'pending_approval' when 'expected' then 'approved' when 'missed' then 'no_show' else 'rejected' end,
    'approvals', (select jsonb_agg(jsonb_build_object('id', 'DEMO-APT-' || v.n || '-' || a.k, 'appointmentId', v.id, 'stageOrder', a.k, 'approvalType', a.step, 'approverName', case when a.step = 'host' then v.host else 'Demo Supervisor' end,
      'status', case when v.state = 'waiting' then 'pending' when v.state = 'denied' and a.k = 2 then 'rejected' else 'approved' end, 'requestedAt', pg_temp.iso(v.due - interval '1 day'), 'decidedAt', case when v.state <> 'waiting' then pg_temp.iso(v.due - interval '5 hours') end,
      'rejectionReason', case when v.state = 'denied' and a.k = 2 then 'Not approved' end, 'notifiedChannels', '["in_app"]'::jsonb)) from (values (1, 'host'), (2, 'security')) a (k, step)),
    'arrivedAt', case when v.state <> 'missed' then pg_temp.iso(v.came) end, 'verifiedAt', pg_temp.iso(v.checked_in), 'checkInAt', pg_temp.iso(v.checked_in), 'checkOutAt', pg_temp.iso(v.checked_out), 'cancelledReason', null, 'rescheduledFromId', null,
    'createdAt', pg_temp.iso(v.due - interval '1 day'), 'updatedAt', pg_temp.iso(coalesce(v.checked_out, v.checked_in, v.due - interval '5 hours')))) from demo_visits v;

select pg_temp.rec('parking_slots', 'SLOT-' || s.id || '-' || p.slot, jsonb_build_object('id', 'SLOT-' || s.id || '-' || p.slot, 'locationId', s.id, 'zoneName', case when p.k <= 8 then 'Visitor Bay A' else 'Executive Reserved' end, 'slotCode', p.code,
    'slotType', case when p.k <= 8 then 'visitor' when p.k = 9 then 'vip' else 'reserved' end, 'status', case when v.n is not null then 'occupied' when p.k = 9 then 'reserved' else 'available' end, 'reservedFor', case when p.k = 9 then 'VIP Guest Bay' end))
from demo_sites s cross join (select k, case when k <= 8 then 'V' || k else 'VIP' || (k - 8) end as slot, case when k <= 8 then 'V-0' || k else 'VIP-0' || (k - 8) end as code from generate_series(1, 10) k) p
left join demo_visits v on v.site = s.n and v.place = p.k and v.state in ('inside', 'overstay') where s.n <= 3;
select pg_temp.rec('parking_sessions', 'DEMO-PARK-' || v.n, jsonb_build_object('id', 'DEMO-PARK-' || v.n, 'locationId', v.site_id, 'slotId', 'SLOT-' || v.site_id || '-V' || v.place, 'slotCode', 'V-0' || v.place, 'normalizedPlate', replace(v.plate, ' ', ''),
    'visitorId', v.id, 'visitorName', v.name, 'allocatedAt', pg_temp.iso(v.checked_in), 'occupiedAt', pg_temp.iso(v.checked_in), 'releasedAt', pg_temp.iso(v.checked_out + interval '6 minutes'),
    'releaseReason', case when v.checked_out is not null then 'vehicle_exit' end, 'isUnauthorized', false)) from demo_visits v where v.place is not null and v.checked_in is not null;

-- 6. Vehicle movements and what the gate cameras read ---------------------------------------------------------
-- A vehicle comes in before its visitor is checked in, and leaves after the check-out: two separate records.
create temp table demo_moves on commit drop as
select row_number() over ()::int as n, x.* from (
  select v.plate, v.name as owner, v.firm as part, 'Visitor' as category, null as vehicle_id, v.car as kind, v.color, v.site, v.came - interval '1 minute' as came, v.checked_out + interval '6 minutes' as went
    from demo_visits v where v.plate <> '' and v.checked_in is not null
  union all
  select c.plate, c.owner, c.part, c.category, 'DEMO-VEH-' || c.n, c.kind, c.color, c.site, pg_temp.at(d, '08:20') + make_interval(mins => mod(c.n * 7 + d * 3, 55)), pg_temp.at(d, '17:10') + make_interval(mins => mod(c.n * 11 + d * 5, 100))
    from demo_cars c, generate_series(1, 30) d where extract(isodow from (now() at time zone 'Asia/Kolkata')::date - d) <> 7 and mod(c.n + d, 3) <> 0
  union all
  -- Today: some employees are still inside.
  select c.plate, c.owner, c.part, c.category, 'DEMO-VEH-' || c.n, c.kind, c.color, c.site, now() - make_interval(mins => 150 + c.n * 9), case when mod(c.n, 3) = 0 then now() - make_interval(mins => 10 + c.n * 3) end from demo_cars c where c.n <= 14
  union all
  -- Vehicles nobody registered.
  select 'KA 05 ZD ' || (6000 + mod(g, 6)), null, null, 'Unregistered', null, 'Car', 'Black', 1 + mod(g, 3), pg_temp.at(2 * g, '14:00') + make_interval(mins => g * 4), pg_temp.at(2 * g, '15:10') + make_interval(mins => g * 6) from generate_series(1, 14) g
) x;
select pg_temp.rec('visits', 'DEMO-MOVE-' || m.n, jsonb_build_object('id', 'DEMO-MOVE-' || m.n, 'plateNumber', m.plate, 'normalizedPlate', m.plate, 'vehicleId', m.vehicle_id, 'vehicleCategory', m.category, 'ownerName', m.owner, 'departmentOrFlat', m.part,
    'vehicleType', m.kind, 'vehicleColor', m.color, 'entryTimestamp', pg_temp.iso(m.came), 'entryCameraId', 'DEMO-' || s.code || '-IN', 'entryCameraName', s.name || ' Main Gate Entry', 'entrySnapshotUrl', '',
    'exitTimestamp', pg_temp.iso(m.went), 'exitCameraId', case when m.went is not null then 'DEMO-' || s.code || '-OUT' end, 'exitCameraName', case when m.went is not null then s.name || ' Main Gate Exit' end, 'exitSnapshotUrl', case when m.went is not null then '' end,
    'durationMinutes', t.mins, 'durationFormatted', case when t.mins >= 60 then (t.mins / 60) || 'h ' || mod(t.mins, 60) || 'm' when t.mins is not null then t.mins || 'm' end, 'status', case when m.went is null then 'ACTIVE' else 'COMPLETED' end,
    'sessionStatus', case when m.went is null then 'ACTIVE' else 'COMPLETED' end, 'parkingCharge', 0, 'isOverstay', coalesce(t.mins > 240 and m.category in ('Visitor', 'Unregistered'), false), 'missingEntry', false, 'missingExit', false, 'barrierAction', 'ALLOWED',
    'notes', '', 'createdAt', pg_temp.iso(m.came), 'updatedAt', pg_temp.iso(coalesce(m.went, m.came))), m.came)
from demo_moves m join demo_sites s on s.n = m.site, lateral (select round(extract(epoch from m.went - m.came) / 60)::int as mins) t;
select pg_temp.rec('detections', 'DEMO-DET-' || m.n || '-' || e.part, jsonb_build_object('id', 'DEMO-DET-' || m.n || '-' || e.part, 'cameraId', 'DEMO-' || s.code || '-' || e.part, 'cameraName', s.name || e.label, 'cameraLocation', s.name || ',' || e.label, 'zone', trim(e.label),
    'plateNumber', m.plate, 'rawOcrText', replace(m.plate, ' ', ''), 'confidence', 84 + mod(m.n, 15), 'confidenceTier', case when 84 + mod(m.n, 15) >= 90 then 'high' else 'medium' end, 'vehicleType', m.kind, 'vehicleColor', m.color, 'vehicleSnapshotUrl', '', 'plateSnapshotUrl', '',
    'detectionTimestamp', pg_temp.iso(e.at), 'verificationStatus', case when 84 + mod(m.n, 15) >= 90 then 'verified' else 'review_recommended' end, 'processingStatus', 'completed', 'source', 'simulated', 'vehicleBBox', '{"x": 0.2, "y": 0.3, "width": 0.5, "height": 0.5}'::jsonb,
    'plateBBox', '{"x": 0.38, "y": 0.66, "width": 0.16, "height": 0.07}'::jsonb, 'formatType', 'standard', 'auditTrail', '[]'::jsonb, 'createdAt', pg_temp.iso(e.at), 'updatedAt', pg_temp.iso(e.at)), e.at)
from demo_moves m join demo_sites s on s.n = m.site cross join lateral (values ('IN', ' Main Gate Entry', m.came), ('OUT', ' Main Gate Exit', m.went)) e (part, label, at) where e.at is not null;

-- 7. Security: watchlist, alerts, incidents, checks ------------------------------------------------------------
select pg_temp.rec('blacklist', 'DEMO-WATCH-' || g, jsonb_build_object('id', 'DEMO-WATCH-' || g, 'vehicleNumber', 'MH 12 ZD ' || (7000 + g), 'normalizedPlate', 'MH 12 ZD ' || (7000 + g), 'reason', pg_temp.pick(array['Left without paying twice', 'False papers shown at the gate', 'Asked not to come back by HR'], g),
    'threatLevel', pg_temp.pick(array['Critical', 'Warning'], g), 'addedBy', 'Demo Supervisor', 'addedDate', to_char(now() - interval '35 days', 'YYYY-MM-DD'), 'status', case when g > 8 then 'RESOLVED' else 'ACTIVE' end, 'supportingEvidence', '',
    'createdAt', pg_temp.iso(pg_temp.at(35, '10:00')), 'updatedAt', pg_temp.iso(pg_temp.at(35, '10:00')))) from generate_series(1, 10) g;

create temp table demo_alarms on commit drop as
select g as n, 1 + mod(g, 3) as site, 'MH 12 ZD ' || (7001 + mod(g, 8)) as plate, case when g = 1 then now() - interval '26 hours' when g = 2 then now() - interval '30 hours' else pg_temp.at(g * 2 - 3, '11:00') + make_interval(mins => g * 17) end as at,
  case when g <= 2 then 'UNACKNOWLEDGED' when g <= 4 then 'ACKNOWLEDGED' else 'RESOLVED' end as state from generate_series(1, 16) g;
select pg_temp.rec('alerts', 'DEMO-ALERT-' || a.n, jsonb_build_object('id', 'DEMO-ALERT-' || a.n, 'vehicleNumber', a.plate, 'threatLevel', pg_temp.pick(array['Critical', 'Warning'], a.n), 'reason', 'Vehicle on the watchlist came to the gate', 'cameraId', 'DEMO-' || s.code || '-IN',
    'cameraName', s.name || ' Main Gate Entry', 'location', s.name || ', Main Gate Entry', 'zone', 'Main Gate Entry', 'detectionTimestamp', pg_temp.iso(a.at), 'snapshotUrl', '', 'status', a.state,
    'acknowledgedBy', case when a.n > 2 then 'Demo Guard' end, 'acknowledgedAt', case when a.n > 2 then pg_temp.iso(a.at + interval '3 minutes') end, 'resolvedBy', case when a.n > 4 then 'Demo Supervisor' end,
    'resolvedAt', case when a.n > 4 then pg_temp.iso(a.at + interval '25 minutes') end, 'resolutionNotes', case when a.n > 4 then 'Entry refused, the driver left' end, 'barrierActionTaken', 'HELD_CLOSED', 'createdAt', pg_temp.iso(a.at)), a.at) from demo_alarms a join demo_sites s on s.n = a.site;
select pg_temp.rec('detections', 'DEMO-DET-A' || a.n, jsonb_build_object('id', 'DEMO-DET-A' || a.n, 'cameraId', 'DEMO-' || s.code || '-IN', 'cameraName', s.name || ' Main Gate Entry', 'cameraLocation', s.name || ', Main Gate Entry', 'zone', 'Main Gate Entry', 'plateNumber', a.plate,
    'rawOcrText', replace(a.plate, ' ', ''), 'confidence', 95, 'confidenceTier', 'high', 'vehicleType', 'Car', 'vehicleColor', 'Black', 'vehicleSnapshotUrl', '', 'plateSnapshotUrl', '', 'detectionTimestamp', pg_temp.iso(a.at), 'verificationStatus', 'verified', 'processingStatus', 'completed',
    'source', 'simulated', 'vehicleBBox', '{"x": 0.2, "y": 0.3, "width": 0.5, "height": 0.5}'::jsonb, 'plateBBox', '{"x": 0.38, "y": 0.66, "width": 0.16, "height": 0.07}'::jsonb, 'formatType', 'standard', 'auditTrail', '[]'::jsonb, 'createdAt', pg_temp.iso(a.at), 'updatedAt', pg_temp.iso(a.at)), a.at)
from demo_alarms a join demo_sites s on s.n = a.site;
select pg_temp.rec('sent_alerts', 'DEMO-ALERT-' || a.n, jsonb_build_object('id', 'DEMO-ALERT-' || a.n, 'kind', 'watchlist', 'title', 'Watchlist vehicle ' || a.plate, 'text', 'Vehicle on the watchlist came to the gate', 'place', s.name, 'facilityId', s.id, 'at', pg_temp.iso(a.at),
    'state', case when a.n = 9 then 'failed' else 'sent' end, 'sentAt', pg_temp.iso(a.at + interval '20 seconds'), 'sentBy', 'Demo Guard', 'ticket', case when a.n = 9 then '' else 'DEMO-' || a.n end, 'ticketUrl', '', 'mailedTo', 0,
    'problem', case when a.n = 9 then 'Jira does not answer. Check the site address' else '' end), a.at) from demo_alarms a join demo_sites s on s.n = a.site where a.n > 2;
insert into public.notifications (id, title, message, category, channel, is_read, status, resolved_by, resolved_at, resolution_notes, metadata, created_at)
select pg_temp.uid(4, a.n), 'Watchlist vehicle ' || a.plate, 'Stopped at ' || s.name || ', Main Gate Entry. The barrier stayed closed.', pg_temp.pick(array['Critical', 'Warning'], a.n), 'in_app', a.n > 2, a.state,
  case when a.n > 4 then 'Demo Supervisor' end, case when a.n > 4 then a.at + interval '25 minutes' end, case when a.n > 4 then 'Entry refused, the driver left' end,
  jsonb_build_object('tag', 'DEMO_DATA', 'plateNumber', a.plate, 'cameraId', 'DEMO-' || s.code || '-IN', 'location', s.name), a.at from demo_alarms a join demo_sites s on s.n = a.site on conflict do nothing;

select pg_temp.rec('incidents', 'DEMO-INC-' || g, jsonb_build_object('id', 'DEMO-INC-' || g, 'facilityId', s.id, 'classification', k.grp, 'category', k.cat, 'severity', k.sev, 'vehicleNumber', case when g <= 6 then 'KA 05 ZD ' || (6000 + mod(g, 6)) else '' end, 'gateId', 'DEMO-' || s.code || '-BAR-IN',
    'gateName', s.name || ' Entry Barrier', 'cameraId', 'DEMO-' || s.code || '-IN', 'cameraName', s.name || ' Main Gate Entry', 'location', s.name, 'zone', 'Main Gate Entry', 'timestamp', pg_temp.iso(pg_temp.at(g * 2, '13:30')), 'assignedUser', 'Demo Supervisor',
    'status', case when g = 1 then 'Open' when g = 2 then 'In Progress' else 'Resolved' end, 'title', k.cat, 'description', k.what, 'sourceKind', 'custom') || case when g > 2 then jsonb_build_object('resolutionNotes', 'Checked and closed', 'resolvedAt', pg_temp.iso(pg_temp.at(g * 2, '15:00'))) else '{}' end)
from generate_series(1, 12) g join demo_sites s on s.n = 1 + mod(g, 3)
join (values (0, 'Security Incidents', 'Tailgating', 'High', 'A second vehicle followed the first one in'), (1, 'Operational Incidents', 'Gate Congestion', 'Medium', 'Six vehicles were waiting at the gate'), (2, 'Vehicle Incidents', 'Wrong Gate Usage', 'Low', 'A truck came to the visitor gate'),
  (3, 'Compliance Incidents', 'Expired Permit', 'Medium', 'The work permit had ended')) k (i, grp, cat, sev, what) on k.i = mod(g, 4);
select pg_temp.rec('incident_cases', 'DEMO-CASE-' || g, jsonb_build_object('id', 'DEMO-CASE-' || g, 'incidentCode', 'DEMO-CASE-' || lpad(g::text, 3, '0'), 'category', k.cat, 'title', k.what, 'description', k.what, 'locationId', s.id, 'locationName', s.name, 'severity', k.sev, 'stage', k.stage,
    'assignedOfficer', 'Demo Guard', 'vehiclePlate', case when mod(g, 2) = 0 then 'KA 05 ZD ' || (6000 + mod(g, 6)) end, 'visitorName', null, 'sourceAlertId', null, 'evidenceMediaIds', jsonb_build_array('DEMO-MEDIA-' || g), 'slaAckDueAt', pg_temp.iso(t.at + interval '15 minutes'), 'slaResolveDueAt', pg_temp.iso(t.at + interval '4 hours'),
    'acknowledgedAt', pg_temp.iso(t.at + interval '6 minutes'), 'actionsTaken', '["Spoke to the driver"]'::jsonb, 'remarks', '', 'resolvedBy', case when k.stage in ('resolved', 'closed') then 'Demo Supervisor' end, 'resolvedAt', case when k.stage in ('resolved', 'closed') then pg_temp.iso(t.at + interval '2 hours') end,
    'closureApprovedBy', case when k.stage = 'closed' then 'Demo Admin' end, 'closureApprovedAt', case when k.stage = 'closed' then pg_temp.iso(t.at + interval '5 hours') end, 'version', 1,
    'auditTrail', jsonb_build_array(jsonb_build_object('timestamp', pg_temp.iso(t.at), 'actor', 'Demo Guard', 'fromStage', 'alert_generated', 'toStage', 'created', 'action', 'Case opened', 'remarks', '')), 'createdAt', pg_temp.iso(t.at), 'updatedAt', pg_temp.iso(t.at + interval '2 hours')))
from generate_series(1, 10) g join demo_sites s on s.n = 1 + mod(g, 3), lateral (select pg_temp.at(g * 2 + 1, '12:00') as at) t,
lateral (select pg_temp.pick(array['Unauthorized Entry', 'Tailgating', 'Overstay'], g) as cat, pg_temp.pick(array['Vehicle came in behind another one', 'Parked longer than allowed', 'Came to the wrong gate'], g) as what, pg_temp.pick(array['High', 'Medium', 'Low'], g) as sev, case when g = 1 then 'investigating' when g = 2 then 'assigned' when g <= 5 then 'resolved' else 'closed' end as stage) k;
select pg_temp.rec('mismatch_alerts', 'DEMO-MIS-' || g, jsonb_build_object('id', 'DEMO-MIS-' || g, 'dedupKey', 'DEMO-MIS-' || g, 'alertType', k.kind, 'severity', 'Medium', 'status', case when g <= 3 then 'open' else 'closed' end, 'occurrenceCount', 1, 'plateNumber', c.plate, 'locationId', s.id, 'locationName', s.name,
    'cameraId', 'DEMO-' || s.code || '-IN', 'cameraName', s.name || ' Main Gate Entry', 'timestamp', pg_temp.iso(pg_temp.at(g * 2, '09:10')), 'lastSeenAt', pg_temp.iso(pg_temp.at(g * 2, '09:10')), 'title', k.title, 'description', k.title, 'expectedAttributes', jsonb_build_object('vehicleColor', c.color, 'vehicleType', c.kind),
    'observedAttributes', jsonb_build_object('vehicleColor', 'Green', 'vehicleType', c.kind), 'previousImageUrl', null, 'currentImageUrl', null, 'plateCropUrl', null, 'confidence', 88, 'recommendedAction', 'Look at the vehicle and ask the driver', 'verificationNotice', 'A camera reading can be wrong. A person must check it.',
    'acknowledgedBy', null, 'acknowledgedAt', null, 'assignedTo', null, 'falsePositiveReason', null, 'falsePositiveNotes', null, 'linkedIncidentId', null))
from generate_series(1, 10) g join demo_cars c on c.n = g join demo_sites s on s.n = c.site, lateral (select pg_temp.pick(array['vehicle_color_mismatch', 'after_hours_entry', 'schedule_deviation'], g) as kind, pg_temp.pick(array['Another colour than in the list', 'Came after working hours', 'Came on another day than usual'], g) as title) k;
select pg_temp.rec('incident_overrides', 'DEMO-ALERT-' || a.n, jsonb_build_object('id', 'DEMO-ALERT-' || a.n, 'value', jsonb_build_object('status', 'Resolved', 'assignedUser', 'Demo Supervisor', 'resolutionNotes', 'Entry refused, the driver left', 'cameraId', 'DEMO-' || s.code || '-IN')))
from demo_alarms a join demo_sites s on s.n = a.site where a.n between 5 and 14;
select pg_temp.rec('policies', 'DEMO-POL-' || g, jsonb_build_object('id', 'DEMO-POL-' || g, 'section', pg_temp.pick(array['Security Rules', 'Incident Rules', 'Operational Policies', 'Compliance Policies'], g), 'subCategory', 'Gate',
    'name', p.name, 'description', p.name || '. Made up for testing.', 'priority', pg_temp.pick(array['High', 'Medium', 'Low'], g), 'owner', 'Demo Supervisor', 'lastUpdated', pg_temp.iso(pg_temp.at(20, '10:00')), 'status', case when g = 10 then 'Draft' else 'Active' end))
from generate_series(1, 10) g, lateral (select pg_temp.pick(array['See an ID before check-in', 'Stop watchlist vehicles', 'Write down every refused entry', 'Two people at the night gate', 'Check returned equipment', 'Keep the fire lane free', 'Hold a roll call drill each month', 'Close open cases in a week', 'Check permits each morning', 'New parking rule'], g - 1) as name) p;
select pg_temp.rec('anomaly_rules', 'DEMO-RULE-' || g, jsonb_build_object('id', 'DEMO-RULE-' || g, 'ruleCode', 'DEMO_RULE_' || g, 'name', 'Demo rule ' || g || ': ' || k.name, 'alertType', k.kind, 'enabled', false, 'severity', 'Low', 'appliesToClasses', '[]'::jsonb, 'locationIds', '[]'::jsonb, 'minAnprConfidence', 80, 'minAttributeConfidence', 75))
from generate_series(1, 10) g, lateral (select pg_temp.pick(array['after_hours_entry', 'vehicle_color_mismatch', 'excessive_parking_duration'], g) as kind, pg_temp.pick(array['after hours', 'other colour', 'parked too long'], g) as name) k;

-- 8. Inside the site: areas, crowd counts, checks, meals, emergencies, handovers ------------------------------------
select pg_temp.rec('access_events', 'DEMO-AREA-' || v.n || '-' || e.k, jsonb_build_object('id', 'DEMO-AREA-' || v.n || '-' || e.k, 'facilityId', v.site_id, 'visitorId', v.id, 'visitorName', v.name, 'zoneId', 'DEMO-' || v.code || '-A' || e.area, 'zoneName', e.name, 'kind', e.kind,
    'at', pg_temp.iso(e.at), 'by', 'Demo Guard', 'reason', case when e.kind = 'refused' then 'No clearance for this area' else '' end), e.at)
from demo_visits v cross join lateral (values (1, 1, 'Reception', 'in', v.checked_in + interval '1 minute'), (2, 1, 'Reception', 'out', v.checked_in + interval '8 minutes'), (3, 2, 'Work Floor', 'in', v.checked_in + interval '10 minutes'),
  (4, 2, 'Work Floor', 'out', v.checked_out - interval '5 minutes'), (5, 4, 'Server Room', 'refused', case when mod(v.n, 19) = 0 and v.site <= 3 then v.checked_in + interval '20 minutes' end)) e (k, area, name, kind, at)
where e.at is not null and e.at <= now();

insert into public.crowd_zones (id, facility_id, name, camera_id, capacity)
select pg_temp.uid(5, s.n * 10 + z.k), s.id, z.name, case when s.n <= 3 then 'DEMO-' || s.code || '-YARD' else '' end, z.most from demo_sites s, (values (1, 'Reception', 40), (2, 'Canteen', 120), (3, 'Work Floor', 80)) z (k, name, most) where z.k = 1 or s.n <= 3 on conflict do nothing;
insert into public.crowd_readings (id, zone_id, people, counted_at, source, recorded_by)
select pg_temp.uid(6, (s.n * 10 + z.k) * 10000 + d * 100 + h), pg_temp.uid(5, s.n * 10 + z.k), greatest(0, round(z.most * (case h when 8 then .2 when 10 then .5 when 12 then .85 when 14 then .6 when 16 then .45 else .15 end) * (.75 + mod(d * 7 + h + s.n, 9) / 20.0)
    * case when extract(isodow from (now() at time zone 'Asia/Kolkata')::date - d) = 7 then .2 else 1 end))::int, pg_temp.at(d, make_time(h, 5, 0)), 'manual', null
from demo_sites s, (values (1, 40), (2, 120), (3, 80)) z (k, most), generate_series(0, 30) d, unnest(array[8, 10, 12, 14, 16, 18]) h where (z.k = 1 or s.n <= 3) and pg_temp.at(d, make_time(h, 5, 0)) <= now() on conflict do nothing;

select pg_temp.rec('security_checks', 'DEMO-CHECK-' || v.n, jsonb_build_object('id', 'DEMO-CHECK-' || v.n, 'facilityId', v.site_id, 'visitorId', v.id, 'visitorName', v.name, 'kind', pg_temp.pick(array['Government ID check', 'Company access restriction'], v.n), 'reason', 'Usual check for this area', 'basis', 'Site rule', 'askedBy', 'Demo Supervisor',
    'askedAt', pg_temp.iso(v.came), 'reference', 'DEMO-REF-' || v.n, 'result', case when mod(v.n, 40) = 0 then 'no_answer' else 'clear' end, 'answeredBy', 'Demo Admin', 'answeredAt', pg_temp.iso(v.came + interval '40 minutes'), 'note', '')) from demo_visits v where v.state = 'left' and mod(v.n, 14) = 0;
select pg_temp.rec('escalations', 'DEMO-ESC-' || v.n, jsonb_build_object('id', 'DEMO-ESC-' || v.n, 'facilityId', v.site_id, 'visitorId', v.id, 'visitorName', v.name, 'who', 'Security officer', 'dueAt', pg_temp.iso(v.checked_out - interval '15 minutes'), 'sent', '[]'::jsonb, 'acknowledgedBy', 'Demo Guard',
    'acknowledgedAt', pg_temp.iso(v.checked_out - interval '12 minutes'), 'closedBy', 'Demo Guard', 'closedAt', pg_temp.iso(v.checked_out), 'note', 'The visitor left')) from demo_visits v where v.state = 'left' and mod(v.n, 15) = 0;
select pg_temp.rec('ambulance_trips', 'DEMO-TRIP-' || g, jsonb_build_object('id', 'DEMO-TRIP-' || g, 'facilityId', s.id, 'kind', case when mod(g, 4) = 0 then 'Fire vehicle' else 'Ambulance' end, 'vehicleNumber', 'TN 01 ZD ' || (8000 + g), 'provider', 'City Demo Ambulance', 'place', 'Main Building', 'calledAt', pg_temp.iso(t.at),
    'arrivedAt', pg_temp.iso(t.at + make_interval(mins => 7 + g)), 'leftAt', pg_temp.iso(t.at + make_interval(mins => 40 + g)), 'cancelledAt', null, 'by', 'Demo Guard', 'source', 'guard')) from generate_series(1, 10) g join demo_sites s on s.n = 1 + mod(g, 3), lateral (select pg_temp.at(g * 2 + 1, '10:30') as at) t;
select pg_temp.rec('meal_plans', 'DEMO-MEAL-' || s.n || '-' || d, jsonb_build_object('id', 'DEMO-MEAL-' || s.n || '-' || d, 'facilityId', s.id, 'day', to_char(now() at time zone 'Asia/Kolkata' - make_interval(days => d), 'YYYY-MM-DD'), 'employees', jsonb_build_object('lunch', 60 + mod(d * 7 + s.n, 25), 'refreshments', 80 + mod(d * 3, 20)),
    'sentAt', pg_temp.iso(pg_temp.at(d, '09:45')), 'sentBy', 'Demo Supervisor')) from demo_sites s, generate_series(1, 30) d where s.n <= 3 and extract(isodow from (now() at time zone 'Asia/Kolkata')::date - d) <> 7;
select pg_temp.rec('roll_calls', 'DEMO-ROLL-' || g, jsonb_build_object('id', 'DEMO-ROLL-' || g, 'facilityId', s.id, 'reason', 'Monthly fire drill', 'isDrill', true, 'startedAt', pg_temp.iso(t.at), 'startedBy', 'Demo Supervisor',
    'people', coalesce((select jsonb_agg(jsonb_build_object('id', v.id, 'name', v.name, 'host', v.host, 'phone', v.phone, 'lastSeen', 'Work Floor', 'safeAt', pg_temp.iso(t.at + interval '6 minutes'), 'safeBy', 'Demo Guard')) from demo_visits v where v.site = s.n and v.checked_in < t.at and v.checked_out > t.at), '[]'), 'closedAt', pg_temp.iso(t.at + interval '12 minutes'), 'closedBy', 'Demo Supervisor', 'note', 'Everyone was safe'))
from generate_series(1, 10) g join demo_sites s on s.n = 1 + mod(g, 3), lateral (select pg_temp.at(g * 3 - 1, '11:15') as at) t;
select pg_temp.rec('handovers', 'DEMO-SHIFT-' || g, jsonb_build_object('id', 'DEMO-SHIFT-' || g, 'locationId', s.id, 'locationName', s.name, 'outgoingOfficer', 'Demo Guard', 'incomingOfficer', 'Demo Guard Two', 'timestamp', pg_temp.iso(pg_temp.at(g, '14:00')), 'vehiclesInside', 6 + mod(g, 5), 'visitorsInside', 2 + mod(g, 4), 'offlineCameras', 0,
    'openAlerts', mod(g, 2), 'notes', 'Keys and radio handed over', 'acknowledgedAt', pg_temp.iso(pg_temp.at(g, '14:05')))) from generate_series(1, 12) g join demo_sites s on s.n = 1 + mod(g, 3);

-- 9. Sensors, other systems, files ----------------------------------------------------------------------------------
select pg_temp.rec('sensors', 'DEMO-SEN-' || g, jsonb_build_object('id', 'DEMO-SEN-' || g, 'deviceId', 'DEMO-SENSOR-' || lpad(g::text, 2, '0'), 'name', s.name || ' ' || k.label, 'type', k.kind, 'facilityId', s.id, 'cameraId', '', 'warnAt', k.warn, 'criticalAt', k.crit, 'enabled', true, 'createdAt', pg_temp.iso(pg_temp.at(30, '10:00'))))
from generate_series(1, 10) g join demo_sites s on s.n = 1 + mod(g, 3) join (values (0, 'temperature', 'store temperature', 45, 60), (1, 'vibration', 'gate vibration', 6, 10), (2, 'smoke', 'smoke', 20, 50), (3, 'gas', 'gas', 25, 50)) k (i, kind, label, warn, crit) on k.i = mod(g, 4);
insert into public.sensor_readings (device_code, metric_type, value, battery, source, recorded_at)
select 'DEMO-SENSOR-' || lpad(g::text, 2, '0'), 'demo', case mod(g, 4) when 0 then 28 + mod(h * 3 + g, 9) when 1 then 1 + mod(h + g, 3) else 2 + mod(h + g, 5) end, 80 - g, 'manual_test', date_trunc('hour', now()) - make_interval(hours => h)
from generate_series(1, 10) g, generate_series(0, 23) h on conflict do nothing;
select pg_temp.rec('sensor_events', 'DEMO-SENEV-' || g, jsonb_build_object('id', 'DEMO-SENEV-' || g, 'sensorId', 'DEMO-SEN-' || g, 'facilityId', s.id, 'level', case when mod(g, 5) = 0 then 'critical' else 'warning' end, 'value', case mod(g, 4) when 0 then 48 when 1 then 7 else 30 end, 'at', pg_temp.iso(pg_temp.at(g * 2, '15:20')), 'source', 'manual_test'))
from generate_series(1, 10) g join demo_sites s on s.n = 1 + mod(g, 3);
select pg_temp.rec('devices', 'DEMO-DEV-' || d.n, jsonb_build_object('id', 'DEMO-DEV-' || d.n, 'deviceCode', 'DEMO-DEV-' || lpad(d.n::text, 2, '0'), 'name', d.name, 'deviceType', d.kind, 'location', s.name, 'protocol', d.way, 'connectivityStatus', d.state, 'lastHeartbeat', case when d.state <> 'unconfigured' then pg_temp.iso(now() - make_interval(mins => d.n * 4)) end,
    'eventType', d.event, 'address', '', 'facilityId', s.id, 'zoneId', 'DEMO-' || s.code || '-A1') || case when d.state = 'offline' then jsonb_build_object('lastError', 'No answer at the last test', 'lastTestAt', pg_temp.iso(now() - interval '20 minutes')) else '{}' end)
from (values (1, 'RFID reader, Chennai', 'rfid_reader', 'REST', 'simulated_test', 'tag_read', 1), (2, 'Door access, Chennai', 'access_control', 'REST', 'simulated_test', 'door_open', 1), (3, 'Parking system, Chennai', 'parking_system', 'REST', 'offline', 'parking_status', 1), (4, 'Company database (test)', 'directory_sync', 'REST', 'simulated_test', 'employee_sync', 1),
  (5, 'CMS (test)', 'cms_connector', 'REST', 'unconfigured', 'media', 1), (6, 'QR scanner, Coimbatore', 'qr_scanner', 'Browser', 'simulated_test', 'visitor_pass_scan', 2), (7, 'Drone, Coimbatore', 'drone_feed', 'RTSP', 'unconfigured', 'live_aerial_video', 2), (8, 'Phone camera, Hyderabad', 'mobile_camera', 'WebRTC', 'simulated_test', 'video', 3),
  (9, 'Door access, Hyderabad', 'access_control', 'REST', 'offline', 'door_open', 3), (10, 'Payroll (test)', 'third_party_api', 'REST', 'unconfigured', 'attendance', 3)) d (n, name, kind, way, state, event, site) join demo_sites s on s.n = d.site;
-- Small drawings instead of camera pictures.
select pg_temp.rec('captures', 'DEMO-CAP-' || g, jsonb_build_object('id', 'DEMO-CAP-' || g, 'mediaType', 'image', 'sourceType', 'mobile_camera', 'title', 'Demo picture ' || g, 'mediaUrl', p.url, 'thumbnailUrl', p.url, 'mimeType', 'image/svg+xml', 'vehicleNumber', 'KA 05 ZD ' || (6000 + mod(g, 6)), 'normalizedPlate', 'KA 05 ZD ' || (6000 + mod(g, 6)),
    'gateId', 'DEMO-' || s.code || '-BAR-IN', 'gateName', s.name || ' Entry Barrier', 'cameraId', 'DEMO-' || s.code || '-IN', 'cameraName', s.name || ' Main Gate Entry', 'incidentId', 'DEMO-INC-' || g, 'incidentCategory', pg_temp.pick(array['Vehicle Entry', 'Security Incident', 'Unauthorized Vehicle'], g), 'location', s.name, 'capturedAt', pg_temp.iso(t.at),
    'dateStr', to_char(t.at at time zone 'Asia/Kolkata', 'YYYY-MM-DD'), 'timeStr', to_char(t.at at time zone 'Asia/Kolkata', 'HH24:MI:SS'), 'notes', 'Made up for testing', 'incidentRemarks', '', 'operatorName', 'Demo Guard', 'syncStatus', 'SYNCED', 'syncedAt', pg_temp.iso(t.at)))
from generate_series(1, 10) g join demo_sites s on s.n = 1 + mod(g, 3), lateral (select pg_temp.at(g * 2, '13:32') as at) t,
lateral (select 'data:image/svg+xml;base64,' || replace(encode(convert_to('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 180"><rect width="320" height="180" fill="#334155"/><rect x="90" y="60" width="140" height="60" rx="12" fill="#cbd5e1"/><text x="160" y="150" font-family="Arial" font-size="18" fill="#fff" text-anchor="middle">DEMO ' || g || '</text></svg>', 'UTF8'), 'base64'), chr(10), '') as url) p;
select pg_temp.rec('evidence', 'DEMO-MEDIA-' || g, jsonb_build_object('id', 'DEMO-MEDIA-' || g, 'organizationId', 'DEMO-ORG', 'locationId', s.id, 'eventId', null, 'incidentId', 'DEMO-CASE-' || g, 'vehicleId', null, 'plateNumber', 'KA 05 ZD ' || (6000 + mod(g, 6)), 'cameraId', 'DEMO-' || s.code || '-IN', 'capturedAt', pg_temp.iso(pg_temp.at(g * 2 + 1, '12:01')), 'mediaType', 'incident_evidence',
    'storageProvider', 'supabase_private', 'storageRef', 'demo/media-' || g || '.jpg', 'mimeType', 'image/jpeg', 'fileSizeBytes', 24000 + g, 'sha256Hash', encode(sha256(convert_to('DEMO' || g, 'UTF8')), 'hex'), 'retentionExpiresAt', pg_temp.iso(now() + interval '60 days'), 'legalHold', false, 'bookmarks', '[]'::jsonb, 'createdBy', 'Demo Guard', 'createdAt', pg_temp.iso(pg_temp.at(g * 2 + 1, '12:01'))))
from generate_series(1, 10) g join demo_sites s on s.n = 1 + mod(g, 3);

commit;

select collection as "Records", count(*) as "Samples" from public.app_records where data ->> 'tag' = 'DEMO_DATA' group by 1
union all select 'sites', count(*) from public.manufacturing_facilities where facility_id like 'DEMO-%'
union all select 'visitors', count(*) from public.visitors where extra ->> 'tag' = 'DEMO_DATA'
union all select 'registrations', count(*) from public.registrations where details ->> 'tag' = 'DEMO_DATA'
union all select 'crowd counts', count(*) from public.crowd_readings where id::text like 'de30da7a-%'
union all select 'notifications', count(*) from public.notifications where metadata ->> 'tag' = 'DEMO_DATA'
order by 1;
