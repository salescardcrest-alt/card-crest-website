# Sign-up confirmation email

`confirm-signup.html` is the email new members get to confirm their address. Supabase sends it, so it is set in the dashboard:

1. Supabase → Authentication → Emails (Email Templates) → **Confirm signup**.
2. Subject: `Confirm your email to start with Card Crest`
3. Paste the whole of `confirm-signup.html` into the message body and save.

The picture is `assets/email/confirm-email.gif` on the website, so push the site first.
`{{ .ConfirmationURL }}`, `{{ .SiteURL }}` and `{{ .Data.name }}` are filled in by Supabase.

To send these from support@cardcrest.in instead of Supabase's own address, add the matching Zoho Mail SMTP details under
Authentication → Emails → SMTP Settings (support@cardcrest.in is a Zoho Mail mailbox, not Hostinger — host smtp.zoho.in or
smtp.zoho.com, port 465, the mailbox and its own password).

## Send the confirmation email from support@cardcrest.in

The "From" address of the sign-up email is not in the website code. It is set in Supabase:

1. Supabase → **Authentication** → **Emails** → **SMTP Settings** → turn on **Enable custom SMTP**.
2. Fill in:
   - Sender email: `support@cardcrest.in`
   - Sender name: `Card Crest`
   - Host: `smtp.zoho.in` (use `smtp.zoho.com` instead if the mailbox was created on zoho.com, not zoho.in)
   - Port: `465`
   - Username: `support@cardcrest.in`
   - Password: the mailbox's own password (Zoho Mail → Settings, or an app-specific password if two-factor
     authentication is on for this mailbox — Zoho requires one in that case, not the regular login password)
3. Save, then sign up with a new email address to test it.

The mailbox `support@cardcrest.in` must exist in Zoho Mail. If the mail lands in spam, check that the domain's SPF and
DKIM records for cardcrest.in are on (Zoho Mail Admin Console → Domains → the domain → Email Authentication).
The alert emails (Share & Earn, and the "Raise a ticket" notification) use their own secrets: `SMTP_HOST`, `SMTP_USER`
and `SMTP_PASSWORD` should match these same Zoho details (see MARKETPLACE.md).

# Password reset email

`reset-password.html` is the email someone gets from "Forgot password?" on the sign-in page. Supabase sends it, so it is set in the dashboard, same place as the confirm-signup template:

1. Supabase → Authentication → Emails (Email Templates) → **Reset password**.
2. Subject: `Reset your password`
3. Paste the whole of `reset-password.html` into the message body and save.

**Important — the dashboard's stored template for Reset password previously hardcoded a stale GitHub Pages address
(`https://salescardcrest-alt.github.io/card-crest-website/...`) as the reset link's domain, instead of the live
site. A reset link whose domain does not match the sending domain (cardcrest.in) is a classic signal spam filters
use to silently junk or drop mail, which is the most likely reason reset emails were not arriving even though
sign-up confirmation emails were. `reset-password.html` fixes this by building the link from `{{ .SiteURL }}`
instead, so it always points at whatever Site URL is set in Authentication → URL Configuration (should be
`https://cardcrest.in/`, now that cardcrest.in — not www — is the canonical domain; add both to the Redirect URLs
allow-list on the same settings page so links keep working during the switch).**

The website's own code (`js/services/authService.js`) expects the link in exactly this form —
`{{ .SiteURL }}/?token_hash={{ .TokenHash }}&type=recovery` — so it can exchange the token for a session from any
browser or device, not just the one the request was made from. Do not switch this to `{{ .ConfirmationURL }}`
without also changing that code.
