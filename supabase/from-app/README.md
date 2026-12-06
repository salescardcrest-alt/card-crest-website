# Mirrored from the Android app repo

These four files are copied, read-only, from `card-crest-android/supabase/` so the
RLS picture for the shared Supabase project is complete in this repo too.

`11_staff_permissions.sql` in this repo writes staff-section policies against the
tables these files create (`cashback_claims`, `user_reports`, `home_banners`,
`app_popup`), so it needs them to exist, but the website doesn't own them.

The app repo is the source of truth. If you change one there, re-copy it here —
don't edit the copy in this folder directly.
