-- Enforce the current routes on writes without changing historical attendance responses.
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.wedding_rsvps'::regclass
      and conname = 'wedding_rsvps_active_shuttle_check'
  ) then
    alter table public.wedding_rsvps add constraint wedding_rsvps_active_shuttle_check
      check (shuttle in ('none', 'gyeongju')) not valid;
  end if;
end;
$$;
