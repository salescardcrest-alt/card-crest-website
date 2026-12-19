-- Card Crest: referral anti-farming.
-- Run once in the Supabase SQL editor, after 06_referrals.sql. Safe to re-run.
--
-- The problem: a referral used to pay ₹50 the instant a row landed in auth.users — before email
-- confirmation, before the friend did anything at all. auth.users rows are created by a plain POST to
-- /auth/v1/signup against the public anon key, the same one shipped in the app and the website, so anyone
-- could script unlimited "successful" referrals with throwaway email addresses, with no rate limit in the
-- way (unlike cashback_claims and user_reports, which both already cap how many a person can send per day).
--
-- The fix: a referral now starts PENDING with reward 0 (not counted in anyone's redeemable balance — see
-- check_redemption() in 02_data_tables.sql, which only sums status = 'successful'). It matures to
-- SUCCESSFUL, with the ₹50, only when Supabase's own GoTrue flow sets auth.users.email_confirmed_at — a
-- column no client, including a farming script, can set directly — and only while the referrer is under a
-- rolling 24-hour cap. Over the cap, or if the friend never confirms, the row just stays pending for a
-- staff member to approve by hand from Admin > People (the "Approve reward" action already there read it
-- before this script existed, for exactly this kind of manual review).

alter table public.referrals add column if not exists referred_user_id uuid references auth.users(id) on delete set null;
create index if not exists referrals_referred_user_idx on public.referrals(referred_user_id);

-- No more than 5 successful referrals credited to one referrer in a rolling 24 hours.
create or replace function public.referral_cap_ok(p_referrer uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select (select count(*) from public.referrals where user_id = p_referrer and status = 'successful' and created_at > now() - interval '24 hours') < 5;
$$;
revoke all on function public.referral_cap_ok(uuid) from public, anon;
grant execute on function public.referral_cap_ok(uuid) to authenticated;

-- New member: profile + welcome note, same as before. The referral (if the sign-up carried a code) is
-- recorded pending and unpaid; cc_mature_referral() below pays it once the friend confirms their email.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare ref uuid; fname text;
begin
  insert into public.profiles (id, name, email, mobile)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'name', ''),
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data->>'mobile', '')
  );
  insert into public.notifications (id, user_id, type, title, body)
  values (
    'ntf-' || replace(gen_random_uuid()::text, '-', ''),
    new.id, 'system', 'Welcome to Card Crest',
    'Start by checking which cards you are eligible for.'
  );

  begin   -- a problem with a referral must never stop someone signing up
    ref := public.cc_referrer_for(new.raw_user_meta_data->>'referral_code');
    if ref is not null and ref <> new.id then
      fname := public.cc_short_name(new.raw_user_meta_data->>'name');
      insert into public.referrals (id, user_id, name, status, reward, referred_user_id)
      values ('ref-' || replace(gen_random_uuid()::text, '-', ''), ref, fname, 'pending', 0, new.id);
    end if;
  exception when others then null;
  end;
  return new;
end;
$$;

-- Pay a pending referral once its friend's email is confirmed.
create or replace function public.cc_mature_referral()
returns trigger language plpgsql security definer set search_path = public as $$
declare r public.referrals%rowtype;
begin
  if old.email_confirmed_at is null and new.email_confirmed_at is not null then
    select * into r from public.referrals where referred_user_id = new.id and status = 'pending' order by created_at limit 1;
    if found and public.referral_cap_ok(r.user_id) then
      update public.referrals set status = 'successful', reward = 50 where id = r.id;
      insert into public.notifications (id, user_id, type, title, body)
      values ('ntf-' || replace(gen_random_uuid()::text, '-', ''), r.user_id, 'referral', 'Referral reward credited',
              r.name || ' confirmed their account. ₹50 has been added to your balance.');
    end if;
    -- over the cap, or no matching pending row: leave it as it is for a staff member to review by hand.
  end if;
  return new;
end $$;

drop trigger if exists cc_mature_referral on auth.users;
create trigger cc_mature_referral after update of email_confirmed_at on auth.users
  for each row execute function public.cc_mature_referral();
