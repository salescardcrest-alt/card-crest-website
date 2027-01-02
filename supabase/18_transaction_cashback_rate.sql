-- Card Crest: lock in the cashback rate (and whether it was a % or a flat rupee amount) on every
-- transaction at the moment it is activated, instead of always reading the store's/offer's *current*
-- rate. Without this, a shopper's "This session" panel could show today's rate next to an amount/cashback
-- that were actually computed under a rate set earlier (store/offer cashback rates change over time via
-- Admin), making the numbers look inconsistent or wrong even though each was correct when it was computed.
-- Run once in the Supabase SQL editor. Safe to run again.

alter table public.transactions add column if not exists cashback_rate numeric;
alter table public.transactions add column if not exists cashback_type text not null default 'percent';
