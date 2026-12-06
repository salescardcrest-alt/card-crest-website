-- Card Crest: the pop-up shown when the app opens, managed by staff from Admin > Popup.
-- Run this once in the Supabase SQL editor (after 02_data_tables.sql, which creates public.is_admin()). It is safe to run again.
--
-- One row (id = 'main') holds the whole pop-up: an optional picture in the public "popups" storage bucket, a title, a
-- message, and where tapping it goes, using the same link convention as home_banners ("store:amazon", "page:coupons"
-- or "https://..."). Everyone can read it; only staff can change it or its picture. The app only shows it when
-- enabled is true, and shows it once each time the app is opened.

create table if not exists public.app_popup (
  id          text primary key default 'main',
  image_path  text not null default '',                 -- path inside the popups bucket, blank for no picture
  title       text not null default '' check (length(title) <= 80),
  body        text not null default '' check (length(body) <= 400),
  link        text not null default '' check (length(link) <= 500),
  enabled     boolean not null default false,
  updated_at  timestamptz not null default now()
);

insert into public.app_popup (id) values ('main') on conflict (id) do nothing;

alter table public.app_popup enable row level security;

drop policy if exists "app_popup: everyone reads" on public.app_popup;
create policy "app_popup: everyone reads" on public.app_popup for select
  using (true);

drop policy if exists "app_popup: staff write" on public.app_popup;
create policy "app_popup: staff write" on public.app_popup for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

grant select on public.app_popup to anon, authenticated;
grant update on public.app_popup to authenticated;

-- The picture: public to read (it shows in the pop-up), only staff can upload or replace it. Up to 3 MB.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('popups', 'popups', true, 3145728, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = true, file_size_limit = 3145728,
  allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

drop policy if exists "popups: staff upload" on storage.objects;
create policy "popups: staff upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'popups' and public.is_admin());

drop policy if exists "popups: staff change" on storage.objects;
create policy "popups: staff change" on storage.objects for update to authenticated
  using (bucket_id = 'popups' and public.is_admin());

drop policy if exists "popups: staff delete" on storage.objects;
create policy "popups: staff delete" on storage.objects for delete to authenticated
  using (bucket_id = 'popups' and public.is_admin());
