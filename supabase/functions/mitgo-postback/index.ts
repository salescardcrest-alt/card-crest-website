// Card Crest: Mitgo (formerly Admitad) affiliate postback receiver.
//
// What it does: Mitgo calls this URL itself whenever an order's status changes on a store you are an affiliate
// for — there is no fixed delay, it fires as soon as Mitgo's own system reports the event (per their docs, on
// status change or every 2-3 hours). It reads the order amount and status, finds the matching transaction by
// its subid4 (the click reference Card Crest attaches to every outgoing store link — see trackedUrl() in
// js/services/cashbackService.js), and updates it for real, so a shopper's "Not yet known" amount and status
// become a real tracked figure without staff typing anything in by hand.
//
// Limitation: a percentage offer's cashback is recomputed here only if that offer has already been saved at
// least once through Admin (so its rate exists in catalog_items) — a never-touched built-in offer's rate lives
// only in the website's own bundled catalog.json, which this function cannot read. In that case the amount and
// status still update; staff can nudge the "Order value" field in Admin -> Transactions once to recompute the
// cashback correctly (it reads the full merged catalogue, built-in offers included).
//
// Deploy:   supabase functions deploy mitgo-postback --no-verify-jwt
// Secrets:  supabase secrets set MITGO_POSTBACK_SECRET=<a long random string you make up>
//           (SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided to Edge Functions automatically)
// Mitgo:    dashboard -> Tools -> Postback URL -> Add postback URL. Event type: Action. HTTP method: GET.
//           Link (one line, no spaces):
//             https://<project-ref>.supabase.co/functions/v1/mitgo-postback?key=<the same MITGO_POSTBACK_SECRET>
//               &subid4={subid4}&order_id={order_id}&payment_status={payment_status}&order_sum={order_sum}
//           Mitgo has no signature for this direction (publisher postback) — the "key" above is the only guard,
//           so keep it secret and never put it in the website's own code.
//         Then, for every store's tracker link in Admin -> Stores (or Admin -> Catalogue -> Tracker links), make
//         sure the link includes subid4={click} somewhere — that is what carries Card Crest's transaction id out
//         to Mitgo and back again in the postback, e.g. https://ad.admitad.com/g/<campaign>/?subid4={click}
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";

const secret = Deno.env.get("MITGO_POSTBACK_SECRET") ?? "";
const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

// Mitgo's payment_status -> Card Crest's transaction status (js/services/cashbackService.js FLOW)
const STATUS: Record<string, string> = {
  new: "tracked",
  pending: "pending",
  approved: "confirmed",
  declined: "rejected",
};

Deno.serve(async (req) => {
  if (!secret) return new Response("Postback secret is not configured", { status: 500 });

  let params: URLSearchParams;
  if (req.method === "GET") {
    params = new URL(req.url).searchParams;
  } else if (req.method === "POST") {
    const ct = req.headers.get("content-type") || "";
    if (ct.includes("application/json")) {
      const body = await req.json().catch(() => ({} as Record<string, unknown>));
      params = new URLSearchParams(Object.entries(body).map(([k, v]) => [k, String(v ?? "")]));
    } else {
      params = new URLSearchParams(await req.text());
    }
  } else {
    return new Response("Method not allowed", { status: 405 });
  }

  if (!safeEqual(params.get("key") ?? "", secret)) return new Response("Invalid key", { status: 401 });

  const txnId = params.get("subid4") ?? "";
  if (!txnId) return new Response("Missing subid4", { status: 400 });

  const { data: txn, error: findErr } = await sb
    .from("transactions").select("id, offer_id").eq("id", txnId).maybeSingle();
  if (findErr) return new Response(findErr.message, { status: 500 });
  if (!txn) return new Response("No matching transaction for that subid4", { status: 404 });

  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };

  const status = STATUS[(params.get("payment_status") ?? "").toLowerCase()];
  if (status) patch.status = status;

  const orderSum = params.get("order_sum");
  if (orderSum != null && orderSum !== "") {
    const amount = Math.max(0, Number(orderSum) || 0);
    patch.amount = amount;

    // Recompute a percentage offer's cashback from the real amount; a flat-₹ offer's cashback never depended on it.
    const { data: offerRow } = await sb
      .from("catalog_items").select("data").eq("kind", "offer").eq("id", txn.offer_id).maybeSingle();
    const offerData = (offerRow?.data ?? {}) as { cashback?: number; cashbackType?: string };
    if (offerData.cashbackType !== "flat" && typeof offerData.cashback === "number") {
      patch.cashback = Math.round(amount * offerData.cashback / 100);
    }
  }

  const { error: updErr } = await sb.from("transactions").update(patch).eq("id", txnId);
  if (updErr) return new Response(updErr.message, { status: 500 });

  return new Response("ok", { status: 200 });
});
