-- Einmal im Supabase SQL Editor ausführen.
-- Eine Zeile pro Benutzer mit dem ganzen App-Zustand (Ziele, Tagesprotokoll, eigene Lebensmittel).
create table if not exists public.kt_state (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.kt_state enable row level security;

-- Jede Person sieht und ändert nur ihre eigene Zeile.
drop policy if exists "eigene Daten lesen" on public.kt_state;
drop policy if exists "eigene Daten anlegen" on public.kt_state;
drop policy if exists "eigene Daten ändern" on public.kt_state;
create policy "eigene Daten lesen" on public.kt_state for select to authenticated using ((select auth.uid()) = user_id);
create policy "eigene Daten anlegen" on public.kt_state for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "eigene Daten ändern" on public.kt_state for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

grant select, insert, update on public.kt_state to authenticated;
