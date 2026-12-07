-- Card Crest: an optional "FLASH SALE" badge and ticking countdown on a Flash deals row banner, matching the
-- catalog's own flash deal cards. Run this once in the Supabase SQL editor, after 20_banner_sections.sql. Safe to run again.

alter table public.home_banners add column if not exists badge text not null default '';          -- e.g. "5% cashback"; blank shows no badge
alter table public.home_banners add column if not exists expires_at timestamptz;                   -- when its "ENDS IN" countdown reaches zero; null shows no timer
