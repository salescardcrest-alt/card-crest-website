-- Card Crest — step 17: brand logos uploaded for a store in Admin -> Stores -> Edit.
-- Run in Supabase -> SQL Editor (after 11_staff_permissions.sql). Safe to re-run.
--
-- Everyone can see the logos (the site and app show them). Only staff with the "stores" section
-- (or a main admin) can upload, replace or delete one.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('store-logos', 'store-logos', true, 2097152, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = true, file_size_limit = 2097152,
  allowed_mime_types = array['image/jpeg','image/png','image/webp'];

drop policy if exists "store-logos: public read" on storage.objects;
create policy "store-logos: public read" on storage.objects for select
  using (bucket_id = 'store-logos');

drop policy if exists "store-logos: staff upload by section" on storage.objects;
create policy "store-logos: staff upload by section" on storage.objects for insert to authenticated
  with check (bucket_id = 'store-logos' and public.has_perm('stores'));

drop policy if exists "store-logos: staff change by section" on storage.objects;
create policy "store-logos: staff change by section" on storage.objects for update to authenticated
  using (bucket_id = 'store-logos' and public.has_perm('stores'));

drop policy if exists "store-logos: staff delete by section" on storage.objects;
create policy "store-logos: staff delete by section" on storage.objects for delete to authenticated
  using (bucket_id = 'store-logos' and public.has_perm('stores'));
