-- Card Crest: which cards show in Home's "Recommended for you" slideshow, and in what order, chosen by staff.
-- Run this once in the Supabase SQL editor (after 02_data_tables.sql, which creates public.is_admin()). Safe to run again.
--
-- A row's id is the card's id from the catalog (assets/catalog.json / js/data.js), e.g. "hdfc-infinia-metal" — not a
-- row of its own card data, since cards live in the catalog, not the database. When this table is empty, Home falls
-- back to its own pick: the catalog's popular cards, best rating first.

create table if not exists public.recommended_cards (
  id          text primary key,                  -- a card id from the catalog
  sort        integer not null default 0,         -- lower shows first
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);
create index if not exists recommended_cards_sort_idx on public.recommended_cards(active, sort);

alter table public.recommended_cards enable row level security;

drop policy if exists "recommended_cards: everyone reads active" on public.recommended_cards;
create policy "recommended_cards: everyone reads active" on public.recommended_cards for select
  using (active or public.is_admin());

drop policy if exists "recommended_cards: staff write" on public.recommended_cards;
create policy "recommended_cards: staff write" on public.recommended_cards for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

grant select on public.recommended_cards to anon, authenticated;
grant insert, update, delete on public.recommended_cards to authenticated;
