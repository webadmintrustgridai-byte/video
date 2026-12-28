-- Changes TRUSTGRID to ISI in the names that are kept in the database.
-- Run it once in the Supabase SQL Editor. Running it again changes nothing.
-- It does not touch logins, passes, link codes or the activity log.
begin;

update public.manufacturing_facilities set
  name = replace(replace(name, 'TRUSTGRID.AI', 'ISI'), 'TRUSTGRID', 'ISI'),
  company_name = replace(replace(company_name, 'TRUSTGRID.AI', 'ISI'), 'TRUSTGRID', 'ISI'),
  description = replace(replace(description, 'TRUSTGRID.AI', 'ISI'), 'TRUSTGRID', 'ISI'),
  address = replace(replace(address, 'TRUSTGRID.AI', 'ISI'), 'TRUSTGRID', 'ISI'),
  locations = replace(replace(locations::text, 'TRUSTGRID.AI', 'ISI'), 'TRUSTGRID', 'ISI')::jsonb,
  rules = replace(replace(rules::text, 'TRUSTGRID.AI', 'ISI'), 'TRUSTGRID', 'ISI')::jsonb
where concat(name, company_name, description, address, locations::text, rules::text) like '%TRUSTGRID%';

update public.organizations set name = regexp_replace(name, 'trustgrid(\.ai)?', 'ISI', 'gi')
where name ~* 'trustgrid';

-- Only the made-up addresses of the demo visitors.
update public.visitors set email = replace(email, '@demo.trustgrid.ai', '@demo.isi.example')
where email like '%@demo.trustgrid.ai';

commit;

select name, company_name from public.manufacturing_facilities order by name;
