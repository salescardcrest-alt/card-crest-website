-- Card Crest: missing cashback claims.
-- Run this once in the Supabase SQL editor (after 02_data_tables.sql, which creates public.is_admin()). It is safe to run again.
--
-- A person files a claim when a purchase did not track: the store, order ID, order date, amount and an optional
-- invoice photo (kept in the private mk-proofs bucket under their own folder). They can read their own claims only and
-- cannot change one after sending it. Staff (profiles.role = 'admin') see every claim and set its status and reply.

create table if not exists public.cashback_claims (
  id           text primary key,
  user_id      uuid not null default auth.uid() references auth.users(id) on delete cascade,
  store_id     text not null,
  order_id     text not null check (length(order_id) between 3 and 60),
  order_date   date not null,
  amount       numeric not null check (amount > 0 and amount <= 1000000),
  note         text check (note is null or length(note) <= 500),
  invoice_path text,
  status       text not null default 'submitted' check (status in ('submitted', 'reviewing', 'approved', 'rejected')),
  reply        text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (user_id, store_id, order_id)
);
create index if not exists cashback_claims_user_idx on public.cashback_claims(user_id, created_at desc);

-- The rules every new claim must meet, checked by the database whatever the app sends.
create or replace function public.cashback_claim_rules()
returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' and not public.is_admin() then
    new.user_id := auth.uid();
    new.status := 'submitted';
    new.reply := null;
    if new.order_date > current_date then raise exception 'The order date cannot be in the future.'; end if;
    if new.order_date < current_date - 120 then raise exception 'Claims can be made up to 120 days after the order.'; end if;
    if new.order_date > current_date - 3 then raise exception 'Wait 72 hours after your order: cashback can take that long to track.'; end if;
    if (select count(*) from public.cashback_claims where user_id = auth.uid() and created_at > now() - interval '1 day') >= 10 then
      raise exception 'You can send up to 10 claims a day.';
    end if;
  end if;
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists cashback_claim_rules on public.cashback_claims;
create trigger cashback_claim_rules before insert or update on public.cashback_claims
  for each row execute function public.cashback_claim_rules();

alter table public.cashback_claims enable row level security;

drop policy if exists "claims: own read" on public.cashback_claims;
create policy "claims: own read" on public.cashback_claims for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

drop policy if exists "claims: own insert" on public.cashback_claims;
create policy "claims: own insert" on public.cashback_claims for insert to authenticated
  with check (user_id = auth.uid());

drop policy if exists "claims: staff update" on public.cashback_claims;
create policy "claims: staff update" on public.cashback_claims for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

revoke all on public.cashback_claims from anon;
grant select, insert on public.cashback_claims to authenticated;
grant update (status, reply, updated_at) on public.cashback_claims to authenticated;
