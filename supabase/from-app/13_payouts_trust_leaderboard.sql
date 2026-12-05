-- Card Crest: gift card payout bonus, verified cardholders, reporting a user, two-step sign-in and the monthly leaderboard.
-- Run this once in the Supabase SQL editor (after 02_data_tables.sql and 05_marketplace.sql). It is safe to run again.

------------------------------------------------------------
-- 1. Gift card payouts earn a bonus, set by the database (never by the app)
------------------------------------------------------------
alter table public.redemptions add column if not exists bonus numeric not null default 0;

-- The bonus for taking a brand gift card instead of UPI or a bank transfer. Change the 5 here to change it.
create or replace function public.redemption_bonus_pct(p_method text)
returns numeric language sql immutable as $$
  select case when p_method in ('Amazon Pay gift card', 'Flipkart gift card') then 5 else 0 end::numeric
$$;

create or replace function public.redemption_set_bonus()
returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' or new.method is distinct from old.method or new.amount is distinct from old.amount then
    new.bonus := round(new.amount * public.redemption_bonus_pct(new.method) / 100);
  end if;
  return new;
end $$;

drop trigger if exists redemption_set_bonus on public.redemptions;
create trigger redemption_set_bonus before insert or update on public.redemptions
  for each row execute function public.redemption_set_bonus();

------------------------------------------------------------
-- 11. Verified cardholder: KYC approved and 5 or more completed tasks. Only the yes/no answer is shared.
------------------------------------------------------------
create or replace function public.mk_holder_verified(p_user uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'verified', coalesce((select status = 'APPROVED' from public.mk_kyc where user_id = p_user), false)
                and coalesce((select jobs_done >= 5 from public.mk_member where user_id = p_user), false),
    'jobs', coalesce((select jobs_done from public.mk_member where user_id = p_user), 0),
    'kyc', coalesce((select status = 'APPROVED' from public.mk_kyc where user_id = p_user), false)
  )
$$;
revoke all on function public.mk_holder_verified(uuid) from public, anon;
grant execute on function public.mk_holder_verified(uuid) to authenticated;

------------------------------------------------------------
-- 12. Report a user
------------------------------------------------------------
create table if not exists public.user_reports (
  id          text primary key,
  reporter    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  reported    uuid not null references auth.users(id) on delete cascade,
  request_id  text,
  reason      text not null check (length(reason) between 2 and 60),
  details     text not null default '' check (length(details) <= 1000),
  status      text not null default 'open' check (status in ('open', 'reviewing', 'closed')),
  staff_note  text,
  created_at  timestamptz not null default now()
);
create index if not exists user_reports_status_idx on public.user_reports(status, created_at desc);

create or replace function public.user_report_rules()
returns trigger language plpgsql as $$
begin
  if not public.is_admin() then
    new.reporter := auth.uid();
    new.status := 'open';
    new.staff_note := null;
    if new.reported = auth.uid() then raise exception 'You cannot report yourself.'; end if;
    if (select count(*) from public.user_reports where reporter = auth.uid() and created_at > now() - interval '1 day') >= 5 then
      raise exception 'You can send up to 5 reports a day.';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists user_report_rules on public.user_reports;
create trigger user_report_rules before insert on public.user_reports for each row execute function public.user_report_rules();

alter table public.user_reports enable row level security;
drop policy if exists "reports: own or staff read" on public.user_reports;
create policy "reports: own or staff read" on public.user_reports for select to authenticated using (reporter = auth.uid() or public.is_admin());
drop policy if exists "reports: insert own" on public.user_reports;
create policy "reports: insert own" on public.user_reports for insert to authenticated with check (reporter = auth.uid());
drop policy if exists "reports: staff update" on public.user_reports;
create policy "reports: staff update" on public.user_reports for update to authenticated using (public.is_admin()) with check (public.is_admin());
revoke all on public.user_reports from anon;
grant select, insert on public.user_reports to authenticated;
grant update (status, staff_note) on public.user_reports to authenticated;

------------------------------------------------------------
-- 13. Two-step sign-in (opt-in) and 15. leaderboard (opt-in): two switches on the profile
------------------------------------------------------------
alter table public.profiles add column if not exists two_step boolean not null default false;
alter table public.profiles add column if not exists leaderboard boolean not null default false;

------------------------------------------------------------
-- 15. Monthly leaderboard: cashback, referral rewards and Share & Earn earnings this month (India time).
-- Only people who switched it on are listed, by first name and last initial. Everyone also gets their own rank.
------------------------------------------------------------
create or replace function public.leaderboard_month()
returns jsonb language sql stable security definer set search_path = public as $$
  with month_start as (
    select (date_trunc('month', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata') as t
  ),
  totals as (
    select u, sum(v) as total from (
      select user_id as u, cashback as v from public.transactions, month_start
        where created_at >= month_start.t and status in ('tracked', 'pending', 'confirmed')
      union all
      select user_id, reward from public.referrals, month_start
        where created_at >= month_start.t and status = 'successful'
      union all
      select substring(account from 8)::uuid, credit from public.mk_ledger, month_start
        where at >= month_start.t and kind = 'CARDHOLDER_EARNING' and account like 'holder:%'
    ) x group by u
  ),
  ranked as (
    select t.u, t.total, rank() over (order by t.total desc) as pos,
           p.leaderboard as listed,
           trim(split_part(p.name, ' ', 1) || ' ' || left(nullif(split_part(p.name, ' ', 2), ''), 1)
                || case when split_part(p.name, ' ', 2) <> '' then '.' else '' end) as shown
    from totals t join public.profiles p on p.id = t.u
    where t.total > 0
  )
  select jsonb_build_object(
    'top', coalesce((select jsonb_agg(jsonb_build_object('rank', pos, 'name', coalesce(nullif(shown, ''), 'Member'), 'total', round(total), 'me', u = auth.uid()) order by pos)
                     from (select * from ranked where listed order by pos limit 10) l), '[]'::jsonb),
    'me', (select jsonb_build_object('rank', pos, 'total', round(total), 'listed', listed) from ranked where u = auth.uid()),
    'people', (select count(*) from ranked)
  )
$$;
revoke all on function public.leaderboard_month() from public, anon;
grant execute on function public.leaderboard_month() to authenticated;
