-- DEMO_DATA for the audit log. For a TEST database only: audit records can never be changed or
-- deleted, so in the live database these would stay for ever.
insert into public.security_audit_logs (operator_id, operator_name, action, target_type, target_id, summary, details, timestamp)
select 'DEMO', case when mod(g, 2) = 0 then 'Demo Supervisor' else 'Demo Guard' end,
  (array['alert_ack', 'alert_resolve', 'gate_command', 'vehicle_created', 'vehicle_updated'])[1 + mod(g, 5)],
  (array['alert', 'alert', 'gate', 'vehicle', 'vehicle'])[1 + mod(g, 5)],
  (array['DEMO-ALERT-' || (3 + mod(g, 12)), 'DEMO-ALERT-' || (5 + mod(g, 10)), 'DEMO-CHN-BAR-IN', 'DEMO-VEH-' || (1 + mod(g, 20)), 'DEMO-VEH-' || (1 + mod(g, 20))])[1 + mod(g, 5)],
  (array['Saw the watchlist alert', 'Closed the watchlist alert', 'Opened the simulated barrier', 'Added a vehicle', 'Changed a vehicle'])[1 + mod(g, 5)],
  '{"tag": "DEMO_DATA"}', now() - make_interval(hours => 720 - g * 17)
from generate_series(1, 40) g
where not exists (select 1 from public.security_audit_logs where details ->> 'tag' = 'DEMO_DATA');
