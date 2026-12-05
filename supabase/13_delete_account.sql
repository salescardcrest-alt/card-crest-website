-- Card Crest: let a member delete their own account and data from Profile and settings.
-- Run this once in the Supabase SQL editor (after 02_data_tables.sql and 05_marketplace.sql). Safe to run again.
--
-- The actual deletion goes through the card-crest-android repo's supabase/functions/delete-account Edge
-- Function (shared by the app and the website, since they share this one Supabase project): it asks GoTrue
-- who the caller's access token belongs to, then deletes that auth.users row through GoTrue's admin API —
-- the properly-supported way to remove a Supabase Auth user, rather than a raw SQL delete here. Every table
-- cascades on that (profile, transactions, applications, redemptions, referrals, notifications, saved cards,
-- favourites, staff permissions, KYC, marketplace cards, payouts, trust history, gift card orders) — EXCEPT a
-- handful of marketplace rows that record a deal between TWO members (a chat message, an uploaded proof, a
-- rating, a resolved dispute, a request itself). Deleting your account must not also erase the other
-- person's side of that history, so those columns are switched below to ON DELETE SET NULL: the row
-- survives, with your identity on it blanked out, same as "[deleted user]" on most platforms. Before this
-- file, those columns had no ON DELETE action at all, which would have made the Edge Function's deletion
-- simply fail in the database for anyone who had ever used Share & Earn.
--
-- check_account_deletable() is this file's own piece: the Edge Function calls it (with the member's own
-- access token, so auth.uid() resolves correctly) before the destructive step, and it raises a clear reason
-- to refuse while the member has an open Share & Earn request, a payout being processed, or an unredeemed
-- reward balance — so nothing of real value is lost silently.

alter table public.mk_requests alter column buyer_id drop not null;
alter table public.mk_requests drop constraint if exists mk_requests_buyer_id_fkey;
alter table public.mk_requests add constraint mk_requests_buyer_id_fkey foreign key (buyer_id) references auth.users(id) on delete set null;
alter table public.mk_requests drop constraint if exists mk_requests_cardholder_id_fkey;
alter table public.mk_requests add constraint mk_requests_cardholder_id_fkey foreign key (cardholder_id) references auth.users(id) on delete set null;

alter table public.mk_proofs alter column uploader_id drop not null;
alter table public.mk_proofs drop constraint if exists mk_proofs_uploader_id_fkey;
alter table public.mk_proofs add constraint mk_proofs_uploader_id_fkey foreign key (uploader_id) references auth.users(id) on delete set null;

alter table public.mk_messages alter column sender_id drop not null;
alter table public.mk_messages drop constraint if exists mk_messages_sender_id_fkey;
alter table public.mk_messages add constraint mk_messages_sender_id_fkey foreign key (sender_id) references auth.users(id) on delete set null;

alter table public.mk_disputes alter column raised_by drop not null;
alter table public.mk_disputes drop constraint if exists mk_disputes_raised_by_fkey;
alter table public.mk_disputes add constraint mk_disputes_raised_by_fkey foreign key (raised_by) references auth.users(id) on delete set null;
alter table public.mk_disputes drop constraint if exists mk_disputes_resolved_by_fkey;
alter table public.mk_disputes add constraint mk_disputes_resolved_by_fkey foreign key (resolved_by) references auth.users(id) on delete set null;

alter table public.mk_ratings alter column rater_id drop not null;
alter table public.mk_ratings drop constraint if exists mk_ratings_rater_id_fkey;
alter table public.mk_ratings add constraint mk_ratings_rater_id_fkey foreign key (rater_id) references auth.users(id) on delete set null;
alter table public.mk_ratings alter column ratee_id drop not null;
alter table public.mk_ratings drop constraint if exists mk_ratings_ratee_id_fkey;
alter table public.mk_ratings add constraint mk_ratings_ratee_id_fkey foreign key (ratee_id) references auth.users(id) on delete set null;

-- a payout request belongs only to the one member (no counterparty), so it is deleted along with everything
-- else of theirs, the same as redemptions already are
alter table public.mk_payouts drop constraint if exists mk_payouts_user_id_fkey;
alter table public.mk_payouts add constraint mk_payouts_user_id_fkey foreign key (user_id) references auth.users(id) on delete cascade;

-- an earlier version of this file created delete_my_account(), which deleted the row itself via raw SQL;
-- the Edge Function approach above replaced it, so drop it if it's still there from that earlier run
drop function if exists public.delete_my_account();

create or replace function public.check_account_deletable()
returns jsonb language plpgsql security definer set search_path = public as $$
declare u uuid := auth.uid(); bal numeric;
begin
  if u is null then raise exception 'Sign in first.'; end if;

  if exists (select 1 from public.mk_requests where (buyer_id = u or cardholder_id = u)
             and status in ('CREATED','PAID','ACCEPTED','FULFILLED','CONFIRMED','DISPUTED')) then
    raise exception 'You have an open Share & Earn request. Wait for it to finish, or cancel it, before deleting your account.';
  end if;
  if exists (select 1 from public.mk_payouts where user_id = u and status = 'REQUESTED') then
    raise exception 'You have a payout being processed. Wait for it to finish before deleting your account.';
  end if;

  select
      coalesce((select sum(cashback) from public.transactions where user_id = u and status = 'confirmed'), 0)
    + coalesce((select sum(reward)   from public.referrals    where user_id = u and status = 'successful'), 0)
    - coalesce((select sum(amount)   from public.redemptions  where user_id = u and status <> 'rejected'), 0)
  into bal;
  if bal >= 250 then raise exception 'You have an unredeemed reward balance of %. Redeem it before deleting your account.', public.mk_money(bal); end if;

  if coalesce((select sum(credit - debit) from public.mk_ledger where account = 'holder:' || u::text), 0) > 0 then
    raise exception 'You have a Share & Earn wallet balance. Request a payout before deleting your account.';
  end if;

  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.check_account_deletable() from public, anon, authenticated;
grant execute on function public.check_account_deletable() to authenticated;
