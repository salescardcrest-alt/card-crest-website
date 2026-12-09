// Card Crest: notify-ticket
// Emails support@cardcrest.in the moment someone submits "Raise a ticket" on the Help page.
// The ticket itself is already saved in Supabase (public.tickets, written by js/sync.js) and
// shows up in Admin > Support tickets; this just makes sure a person sees it right away too.
//
// How it is triggered: a Supabase Database Webhook on INSERT into public.tickets calls this function.
// Set it up once in the Supabase dashboard: Database > Webhooks > Create a new hook
//   Table: tickets   Events: Insert   Type: HTTP Request   Method: POST
//   URL: https://<project-ref>.functions.supabase.co/notify-ticket
//   HTTP Headers: x-webhook-secret: <same value as the WEBHOOK_SECRET secret below>
//
// Uses the same SMTP secrets as send-alert-email (Supabase dashboard > Edge Functions > Secrets):
//   SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD, WEBHOOK_SECRET
// Plus, optionally:
//   SUPPORT_TO   where the notification goes (default support@cardcrest.in)

import { SMTPClient } from "https://deno.land/x/denomailer@1.6.0/mod.ts";

const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("POST only", { status: 405 });
  if (req.headers.get("x-webhook-secret") !== Deno.env.get("WEBHOOK_SECRET")) return new Response("Unauthorized", { status: 401 });

  const payload = await req.json().catch(() => null);
  const t = payload?.record;
  if (!t) return new Response("ignored", { status: 200 });

  try {
    const to = Deno.env.get("SUPPORT_TO") || "support@cardcrest.in";
    const fromAddr = Deno.env.get("SMTP_USER") || Deno.env.get("GMAIL_USER")!;
    const subject = "New support ticket: " + (t.category || "General") + " — " + (t.name || "a visitor");

    const rows: [string, string][] = [
      ["Reference", String(t.id || "")],
      ["From", String(t.name || "")],
      ["Email", String(t.email || "")],
      ["Category", String(t.category || "")],
      ["Received", String(t.created_at || "")],
    ];
    const text = subject + "\n\n" + rows.map(([k, v]) => k + ": " + v).join("\n") + "\n\nMessage:\n" + String(t.message || "");
    const html = `<!doctype html><html><body style="font-family:Arial,Helvetica,sans-serif;color:#0b1f17">
      <h2 style="margin:0 0 12px">${esc(subject)}</h2>
      <table cellpadding="6">${rows.map(([k, v]) => `<tr><td style="color:#6c7b73">${esc(k)}</td><td><b>${esc(v)}</b></td></tr>`).join("")}</table>
      <p style="margin-top:16px;white-space:pre-wrap">${esc(t.message || "")}</p>
    </body></html>`;

    const host_ = Deno.env.get("SMTP_HOST") || (Deno.env.get("GMAIL_USER") ? "smtp.gmail.com" : "smtp.hostinger.com");
    const port_ = Number(Deno.env.get("SMTP_PORT") || 465);
    const pass_ = Deno.env.get("SMTP_PASSWORD") || Deno.env.get("GMAIL_APP_PASSWORD")!;
    const smtp = new SMTPClient({
      connection: { hostname: host_, port: port_, tls: port_ === 465, auth: { username: fromAddr, password: pass_ } },
    });
    await smtp.send({
      from: `Card Crest <${fromAddr}>`, to, subject, content: text, html,
      replyTo: t.email && /@/.test(t.email) ? t.email : undefined,
    });
    await smtp.close();
    return new Response("sent", { status: 200 });
  } catch (e) {
    console.error("notify-ticket failed", e);
    return new Response("failed", { status: 500 });
  }
});
