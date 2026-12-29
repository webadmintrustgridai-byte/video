-- Optional. Writes the company name as ISI in the names of locations and the company, and in each
-- location's safety text. Run it once in the Supabase SQL Editor. Running it again changes nothing.
-- It does not touch logins, email addresses, visitors, passes or link codes.
begin;

update public.manufacturing_facilities set
  name = regexp_replace(name, 'trustgrid(\.ai)?', 'ISI', 'gi'),
  company_name = regexp_replace(company_name, 'trustgrid(\.ai)?', 'ISI', 'gi'),
  description = regexp_replace(description, 'TRUSTGRID(\.AI)?', 'ISI', 'g'),
  address = regexp_replace(address, 'TRUSTGRID(\.AI)?', 'ISI', 'g'),
  locations = regexp_replace(locations::text, 'TRUSTGRID(\.AI)?', 'ISI', 'g')::jsonb,
  rules = case
    when rules -> 'form' ? 'safetyText' then jsonb_set(
      rules,
      '{form,safetyText}',
      to_jsonb(regexp_replace(rules -> 'form' ->> 'safetyText', 'trustgrid(\.ai)?', 'ISI', 'gi')))
    else rules
  end
where concat_ws(' ', name, company_name, description, address, locations::text, rules -> 'form' ->> 'safetyText') ~* 'trustgrid';

update public.organizations set
  name = regexp_replace(name, 'trustgrid(\.ai)?', 'ISI', 'gi')
where name ~* 'trustgrid';

commit;

select name, company_name from public.manufacturing_facilities order by name;
