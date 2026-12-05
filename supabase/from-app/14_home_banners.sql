-- Card Crest: the banner slideshow at the top of Home, managed by staff from Admin > Banners.
-- Run this once in the Supabase SQL editor (after 02_data_tables.sql, which creates public.is_admin()). It is safe to run again.
--
-- Each banner is a picture in the public "banners" storage bucket plus where tapping it goes: a store page ("store:amazon"),
-- a page of the app ("page:coupons") or a web address ("https://..."). Everyone can see active banners; only staff can add,
-- change or remove them, and only staff can upload pictures to the bucket.

create table if not exists public.home_banners (
  id          text primary key,
  image_path  text not null,                       -- path inside the banners bucket
  title       text not null default '' check (length(title) <= 80),
  link        text not null default '' check (length(link) <= 500),
  sort        integer not null default 0,           -- lower shows first
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);
create index if not exists home_banners_sort_idx on public.home_banners(active, sort);

alter table public.home_banners enable row level security;

drop policy if exists "banners: everyone reads active" on public.home_banners;
create policy "banners: everyone reads active" on public.home_banners for select
  using (active or public.is_admin());

drop policy if exists "banners: staff write" on public.home_banners;
create policy "banners: staff write" on public.home_banners for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

grant select on public.home_banners to anon, authenticated;
grant insert, update, delete on public.home_banners to authenticated;

-- The pictures: public to read (they show on Home), only staff can upload or delete. Up to 3 MB each.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('banners', 'banners', true, 3145728, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = true, file_size_limit = 3145728,
  allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

drop policy if exists "banners: staff upload" on storage.objects;
create policy "banners: staff upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'banners' and public.is_admin());

drop policy if exists "banners: staff change" on storage.objects;
create policy "banners: staff change" on storage.objects for update to authenticated
  using (bucket_id = 'banners' and public.is_admin());

drop policy if exists "banners: staff delete" on storage.objects;
create policy "banners: staff delete" on storage.objects for delete to authenticated
  using (bucket_id = 'banners' and public.is_admin());
