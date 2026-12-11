-- Check the published booking switch in the same transaction as an RSVP.
-- Existing bookings can be retried, reduced, or cancelled after sign-ups close.
begin;

create or replace function public.check_wedding_shuttle_registration()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare
  content jsonb;
begin
  if tg_op = 'UPDATE' and old.shuttle = 'gyeongju' and new.guests <= old.guests then
    return null;
  end if;

  select published into content from public.wedding_content
    where id = 'main' and guest_access_open for share;
  if content is null or not coalesce(
    (content #> '{guestFeatures,shuttle,registrationEnabled}') = 'true'::jsonb,
    coalesce(content #> '{guestFeatures,shuttle,enabled}', 'true'::jsonb) = 'true'::jsonb
      and not coalesce((content #> '{design,hiddenSections}') ? 'shuttle', false)
  ) then
    raise sqlstate 'PT409' using message = 'shuttle_registration_closed';
  end if;
  return null;
end;
$$;
revoke all on function public.check_wedding_shuttle_registration() from public, anon, authenticated;

create or replace trigger check_wedding_shuttle_registration
after insert or update of shuttle, guests on public.wedding_rsvps
for each row when (new.shuttle = 'gyeongju')
execute function public.check_wedding_shuttle_registration();

commit;
