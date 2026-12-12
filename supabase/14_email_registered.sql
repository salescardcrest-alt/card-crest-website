-- Card Crest — step 14. Run after 13_delete_account.sql, in Supabase → SQL Editor.
-- Safe to re-run.

------------------------------------------------------------
-- Lets the sign-in page ask, before sending a reset link, whether an email
-- address already has a Card Crest account. Returns only true/false — never
-- the account's other details — so it is safe to call without being signed in.
------------------------------------------------------------
create or replace function public.email_registered(p_email text)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where lower(email) = lower(trim(p_email))
  );
$$;

grant execute on function public.email_registered(text) to anon, authenticated;
