// Card Crest: INRDeals webhook receiver.
//
// What it does: INRDeals calls this URL itself whenever a click or a sale happens on a tracking link you built
// through them. It finds the matching Card Crest transaction by subid1 (the click reference Card Crest attaches
// to every outgoing store link — see trackedUrl() in js/services/cashbackService.js), then updates its real
// order amount and status — so a shopper's "Not yet known" amount becomes a real tracked figure as soon as
// INRDeals reports it, instead of staff typing it in by hand.
//
// Status values are not officially documented by INRDeals, so this matches on keywords (confirm/approve,
// reject/decline/cancel, pending/hold, click/new/track) rather than an exact list. Anything it does not
// recognise is logged (check with `supabase functions logs inrdeals-postback`) and left alone, rather than
// guessed at — staff can still fix the status by hand in Admin -> Transactions.
//
// Deploy:   supabase functions deploy inrdeals-postback --no-verify-jwt
// Secrets:  supabase secrets set INRDEALS_POSTBACK_SECRET=<a long random string you make up>
//           (SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided to Edge Functions automatically)
// INRDeals: dashboard -> Webhook Settings. Method: GET. Status: Enabled. Webhook URL (one line, no spaces):
//             https://<project-ref>.supabase.co/functions/v1/inrdeals-postback?key=<the same INRDEALS_POSTBACK_SECRET>
//               &subid1={subid1}&sale_amount={sale_amount}&status={status}&order_status={order_status}
//               &inr_event={inr_event}&trans_id={trans_id}&click_id={click_id}
//           INRDeals shows no signature for this — the "key" above is the only guard, so keep it secret and
//           never put it in the website's own code.
//         Then, for every store's tracker link in Admin -> Stores (or Admin -> Catalogue -> Tracker links), add
//         subid1={click} to the INRDeals tracking link — that is what carries Card Crest's transaction id out to
//         INRDeals and back again in this webhook, e.g. https://inrdeals.com/your-link?subid1={click}
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";

const secret = Deno.env.get("INRDEALS_POSTBACK_SECRET") ?? "";
const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

// INRDeals' status text -> Card Crest's transaction status (js/services/cashbackService.js FLOW). Keyword match,
// since INRDeals does not publish an exact list of values — see the header comment.
function mapStatus(raw: string): string | null {
  const s = raw.toLowerCase();
  if (!s) return null;
  if (/confirm|approv/.test(s)) return "confirmed";
  if (/reject|declin|cancel/.test(s)) return "rejected";
  if (/pending|hold/.test(s)) return "pending";
  if (/click|new|track/.test(s)) return "tracked";
  return null;
}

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

  const txnId = params.get("subid1") ?? "";
  console.log("INRDeals webhook:", Object.fromEntries(params));   // visible via `supabase functions logs inrdeals-postback`
  if (!txnId) return new Response("Missing subid1", { status: 400 });

  const { data: txn, error: findErr } = await sb
    .from("transactions").select("id, offer_id, cashback_rate, cashback_type").eq("id", txnId).maybeSingle();
  if (findErr) return new Response(findErr.message, { status: 500 });
  if (!txn) return new Response("No matching transaction for that subid1", { status: 404 });

  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };

  const status = mapStatus(params.get("order_status") || params.get("status") || "");
  if (status) patch.status = status;

  const saleAmount = params.get("sale_amount");
  if (saleAmount != null && saleAmount !== "") {
    const amount = Math.max(0, Number(saleAmount) || 0);
    patch.amount = amount;

    // Recompute cashback from the real amount using the rate locked onto the transaction at activation
    // (js/services/cashbackService.js activate()) — not the offer's rate today, which may since have changed
    // in Admin. A flat-₹ transaction's cashback never depended on the amount, so it is left alone.
    let rate = txn.cashback_rate as number | null, type = txn.cashback_type as string | null;
    if (rate == null) {
      // Older transaction saved before cashback_rate existed: fall back to the offer's rate today, best effort.
      const { data: offerRow } = await sb
        .from("catalog_items").select("data").eq("kind", "offer").eq("id", txn.offer_id).maybeSingle();
      const offerData = (offerRow?.data ?? {}) as { cashback?: number; cashbackType?: string };
      rate = typeof offerData.cashback === "number" ? offerData.cashback : null;
      type = offerData.cashbackType ?? "percent";
    }
    if (type !== "flat" && rate != null) patch.cashback = Math.round(amount * rate / 100);
  }

  const { error: updErr } = await sb.from("transactions").update(patch).eq("id", txnId);
  if (updErr) return new Response(updErr.message, { status: 500 });

  return new Response("ok", { status: 200 });
});
