-- ---------------------------------------------------------------------------
-- Read access for the saved item master
--
-- Item Master can now load the real catalogue straight from public.itemmaster.
-- The browser only ever holds the publishable (anon) key, so that key needs a
-- SELECT policy on the table. Nothing else is exposed: writes still require a
-- server-side role, because no INSERT/UPDATE/DELETE policy is created here.
--
-- Run this in the Supabase SQL editor if `itemmaster` exists but returns zero
-- rows in the app.
-- ---------------------------------------------------------------------------

alter table public.itemmaster enable row level security;

drop policy if exists itemmaster_read_all on public.itemmaster;
create policy itemmaster_read_all on public.itemmaster
  for select to anon, authenticated
  using (true);

grant select on public.itemmaster to anon, authenticated;