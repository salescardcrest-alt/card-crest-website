-- Card Crest: encrypt KYC PII (PAN, UPI, bank account, IFSC) at rest with pgsodium.
--
-- RUN THIS ONCE, on a project that already has a public.mk_kyc TABLE with live rows (i.e. it was
-- deployed before this migration existed). It does the one-time structural change: rename the old
-- table, add the encrypted columns, backfill them from the old plaintext ones, then drop the plaintext
-- columns. After this runs, re-run the (now updated) 05_marketplace.sql — it creates the mk_kyc_key_id(),
-- mk_kyc_decrypt() and the mk_kyc view that every page and function read instead of the raw table.
--
-- Safe to run again: once mk_kyc has already been renamed to mk_kyc_raw, every step below is a no-op.
-- Back up the mk_kyc table first if you want a rollback path — this drops columns, which is not reversible.

create extension if not exists pgsodium;

do $$ begin
  if not exists (select 1 from pgsodium.valid_key where name = 'mk_kyc_pii' and key_type = 'aead-det') then
    perform pgsodium.create_key(key_type := 'aead-det', name := 'mk_kyc_pii');
  end if;
end $$;

do $$
declare kid uuid;
begin
  -- already migrated (mk_kyc_raw exists, or mk_kyc is already a view) -> nothing to do
  if exists (select 1 from pg_class where relname = 'mk_kyc_raw' and relnamespace = 'public'::regnamespace)
     or exists (select 1 from pg_class where relname = 'mk_kyc' and relkind = 'v' and relnamespace = 'public'::regnamespace)
  then
    return;
  end if;

  -- not migrated yet, and no mk_kyc table either (fresh project) -> 05_marketplace.sql will create
  -- mk_kyc_raw directly; nothing for this script to do
  if not exists (select 1 from pg_class where relname = 'mk_kyc' and relkind = 'r' and relnamespace = 'public'::regnamespace) then
    return;
  end if;

  select id into kid from pgsodium.valid_key where name = 'mk_kyc_pii' and key_type = 'aead-det' order by created desc limit 1;

  alter table public.mk_kyc rename to mk_kyc_raw;

  alter table public.mk_kyc_raw
    add column if not exists pan_enc     bytea,
    add column if not exists upi_enc     bytea,
    add column if not exists account_enc bytea,
    add column if not exists ifsc_enc    bytea;

  update public.mk_kyc_raw set
    pan_enc     = pgsodium.crypto_aead_det_encrypt(convert_to(pan, 'utf8'), convert_to(id::text, 'utf8'), kid),
    upi_enc     = case when coalesce(upi, '')     <> '' then pgsodium.crypto_aead_det_encrypt(convert_to(upi, 'utf8'),     convert_to(id::text, 'utf8'), kid) else null end,
    account_enc = case when coalesce(account, '') <> '' then pgsodium.crypto_aead_det_encrypt(convert_to(account, 'utf8'), convert_to(id::text, 'utf8'), kid) else null end,
    ifsc_enc    = case when coalesce(ifsc, '')    <> '' then pgsodium.crypto_aead_det_encrypt(convert_to(ifsc, 'utf8'),    convert_to(id::text, 'utf8'), kid) else null end
  where pan_enc is null;

  alter table public.mk_kyc_raw
    drop column pan,
    drop column upi,
    drop column account,
    drop column ifsc;
end $$;
