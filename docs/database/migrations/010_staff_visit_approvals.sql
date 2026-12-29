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
