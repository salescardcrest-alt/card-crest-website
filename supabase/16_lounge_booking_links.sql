-- Card Crest: only let buyers request a domestic lounge visit at an airport where that lounge can
-- actually be pre-booked online, and give the cardholder the booking page's own link once they accept,
-- so they can go book it themselves before uploading proof.
--
-- booking_url is set only for airports with a real, sourced online booking page for their domestic
-- lounge (Adani OneApp's own airport pages, Plaza Premium's own site, or LoungePair's listing). Every
-- other domestic airport is left at booking_url = null and is filtered out of the "new request" airport
-- picker in the app and on the website -- not deleted, so past requests at those airports still display
-- fine. Run once in the Supabase SQL editor. Safe to run again.

alter table public.mk_airports add column if not exists booking_url text;

update public.mk_airports set booking_url = case code
  when 'BOM' then 'https://www.adanione.com/csmia-mumbai-airport/lounges'
  when 'AMD' then 'https://www.adanione.com/svpia-ahmedabad-airport/services/lounge'
  when 'JAI' then 'https://www.adanione.com/jaipur-airport/lounges'
  when 'DEL' then 'https://www.plazapremiumlounge.com'
  when 'HYD' then 'https://www.loungepair.com/guides/hyderabad-airport-lounges-guide/'
  else null
end
where code in ('BOM', 'AMD', 'JAI', 'DEL', 'HYD');
