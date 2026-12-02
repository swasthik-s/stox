-- Live (Realtime) sync for the item master.
-- Apply once in the Supabase SQL editor (or `supabase db push`).
--
-- The app stays correct without this migration: it also pulls rows where
-- updated_at is newer than the last sync every 60 seconds, and silently
-- reloads every 15 minutes. Realtime simply removes the delay for the rows
-- that change.

-- Full old-row data on UPDATE/DELETE, so the browser can address the row.
alter table public.itemmaster replica identity full;

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'itemmaster'
  ) then
    alter publication supabase_realtime add table public.itemmaster;
  end if;
end
$$;
