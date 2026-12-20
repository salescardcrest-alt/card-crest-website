-- Card Crest: only let buyers request a domestic lounge visit at an airport where that lounge can
-- actually be pre-booked online, and give the cardholder the booking page's own link once they accept,
-- so they can go book it themselves before uploading proof.
--
-- booking_url is set only for airports with a real, sourced online booking page for their domestic
-- lounge (Adani OneApp's own airport pages, Plaza Premium's own site, LoungePair's listing, or HOI's
-- lms.hoi.in). Every other domestic airport is left at booking_url = null and is filtered out of the
-- "new request" airport picker in the app and on the website -- not deleted, so past requests at those
-- airports still display fine. Run once in the Supabase SQL editor. Safe to run again.
--
-- lms.hoi.in (run by PAX Innovation ICT Services for GMR's HOI lounge programme) is a single-page app:
-- you pick your airport and lounge inside the site itself, so there is no airport-specific page to link
-- to -- every HOI airport below points at the same lms.hoi.in entry page.

alter table public.mk_airports add column if not exists booking_url text;

-- Vadodara and Navi Mumbai are not in mk_airports yet (supabase/05_marketplace.sql); add them so
-- their booking_url below has an airport row to attach to. Leaves every other airport's row untouched.
insert into public.mk_airports (code, name, terminals) values
  ('BDQ', 'Vadodara', '{"Main":["DOMESTIC"]}'),
  ('NMI', 'Navi Mumbai International', '{"T1":["DOMESTIC","INTERNATIONAL"]}')
on conflict (code) do nothing;

update public.mk_airports set booking_url = case code
  when 'BOM' then 'https://www.adanione.com/csmia-mumbai-airport/lounges'
  when 'AMD' then 'https://www.adanione.com/svpia-ahmedabad-airport/services/lounge'
  when 'JAI' then 'https://www.adanione.com/jaipur-airport/lounges'
  when 'DEL' then 'https://www.plazapremiumlounge.com'
  when 'HYD' then 'https://www.loungepair.com/guides/hyderabad-airport-lounges-guide/'
  when 'GOX' then 'https://lms.hoi.in'
  when 'COK' then 'https://lms.hoi.in'
  when 'IXC' then 'https://lms.hoi.in'
  when 'ATQ' then 'https://lms.hoi.in'
  when 'BDQ' then 'https://lms.hoi.in'
  when 'LKO' then 'https://www.adanione.com/ccsia-lucknow-airport/lounges'
  when 'TRV' then 'https://www.adanione.com/thiruvananthapuram-airport/lounges'
  when 'GAU' then 'https://www.adanione.com/lgbia-guwahati-airport/lounges'
  when 'IXE' then 'https://mangaluru.adaniairports.com/en/airport-services/lounges'
  when 'NMI' then 'https://www.adanione.com/nmia-navi-mumbai-airport/lounges'
  else null
end
where code in ('BOM', 'AMD', 'JAI', 'DEL', 'HYD', 'GOX', 'COK', 'IXC', 'ATQ', 'BDQ', 'LKO', 'TRV', 'GAU', 'IXE', 'NMI');
