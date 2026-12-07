-- Card Crest: let a banner show in the "Flash deals & ending soon" row on Home, not just the top slideshow.
-- Run this once in the Supabase SQL editor, after 14_home_banners.sql. Safe to run again.

alter table public.home_banners add column if not exists section text not null default 'home';

alter table public.home_banners drop constraint if exists home_banners_section_check;
alter table public.home_banners add constraint home_banners_section_check check (section in ('home', 'flash'));

drop index if exists home_banners_sort_idx;
create index if not exists home_banners_sort_idx on public.home_banners(section, active, sort);
