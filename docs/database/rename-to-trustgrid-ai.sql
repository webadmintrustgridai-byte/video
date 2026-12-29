-- Optional. Writes the company name in full, TRUSTGRID.AI, in the names of locations and
-- the company, and in each location's safety text.
-- Run it once in the Supabase SQL Editor. Running it again changes nothing.
-- It does not touch logins, email addresses, visitors, passes or link codes.
begin;

update public.manufacturing_facilities set
  name = regexp_replace(name, 'trustgrid(?!\.ai)', 'TRUSTGRID.AI', 'gi'),
  company_name = regexp_replace(company_name, 'trustgrid(?!\.ai)', 'TRUSTGRID.AI', 'gi'),
  description = regexp_replace(description, 'TRUSTGRID(?!\.AI)', 'TRUSTGRID.AI', 'g'),
  address = regexp_replace(address, 'TRUSTGRID(?!\.AI)', 'TRUSTGRID.AI', 'g'),
  locations = regexp_replace(locations::text, 'TRUSTGRID(?!\.AI)', 'TRUSTGRID.AI', 'g')::jsonb,
  rules = case
    when rules -> 'form' ? 'safetyText' then jsonb_set(
      rules,
      '{form,safetyText}',
      to_jsonb(regexp_replace(rules -> 'form' ->> 'safetyText', 'trustgrid(?!\.ai)', 'TRUSTGRID.AI', 'gi')))
    else rules
  end
where concat_ws(' ', name, company_name, description, address, locations::text, rules -> 'form' ->> 'safetyText') ~* 'trustgrid(?!\.ai)';

update public.organizations set
  name = regexp_replace(name, 'trustgrid(?!\.ai)', 'TRUSTGRID.AI', 'gi')
where name ~* 'trustgrid(?!\.ai)';

commit;

select name, company_name from public.manufacturing_facilities order by name;
