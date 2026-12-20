// The two request handlers. All outside access goes through `db` and `fetchImpl`, so tests can replace them.
import {
  billingCurrency, billingPrices, buildIntentionBody, classifyTransaction, isBillingPeriod, isUuid, paymobDefaultBase,
  unifiedCheckoutUrl, verifyPaymobHmac,
} from "./billing.mjs";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const reply = (status, body) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

// POST { farmId, period: "monthly" | "yearly" } with the person's sign-in token.
// Only the farm's owner can start a payment. Returns { checkoutUrl, paymentId }.
export function createCheckoutHandler({ env, db, fetchImpl = fetch }) {
  return async (request) => {
    if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
    if (request.method !== "POST") return reply(405, { error: "method_not_allowed" });

    const token = (request.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    const user = token ? await db.getUser(token) : null;
    if (!user) return reply(401, { error: "not_signed_in" });

    let body;
    try {
      body = await request.json();
    } catch (error) {
      return reply(400, { error: "invalid_request" });
    }
    const { farmId, period } = body || {};
    if (!isUuid(farmId) || !isBillingPeriod(period)) return reply(400, { error: "invalid_request" });
    if (!(await db.isFarmOwner(user.id, farmId))) return reply(403, { error: "owner_only" });

    const farm = await db.getFarm(farmId);
    if (!farm) return reply(404, { error: "farm_not_found" });
    if (farm.plan === "pro" && !farm.plan_expires_at) return reply(409, { error: "already_paid" }); // a plan with no end date

    const missing = ["PAYMOB_SECRET_KEY", "PAYMOB_PUBLIC_KEY", "PAYMOB_INTEGRATION_IDS", "APP_URL", "FUNCTIONS_URL"].filter((name) => !env[name]);
    const integrationIds = String(env.PAYMOB_INTEGRATION_IDS || "").split(",").map((id) => Number(id.trim())).filter((id) => Number.isInteger(id) && id > 0);
    if (missing.length || !integrationIds.length) {
      console.error("Payments are not configured. Missing:", missing.join(", ") || "PAYMOB_INTEGRATION_IDS (numbers)");
      return reply(500, { error: "not_configured" });
    }

    const price = billingPrices[period];
    const payment = await db.insertPayment({ farm_id: farmId, user_id: user.id, period, amount_cents: price.amountCents, currency: billingCurrency });
    const base = env.PAYMOB_BASE_URL || paymobDefaultBase;
    try {
      const response = await fetchImpl(`${base}/v1/intention/`, {
        method: "POST",
        headers: { Authorization: `Token ${env.PAYMOB_SECRET_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify(buildIntentionBody({
          paymentId: payment.id, farm, user, period, integrationIds,
          notificationUrl: `${env.FUNCTIONS_URL.replace(/\/$/, "")}/paymob-webhook`,
          redirectionUrl: `${env.APP_URL.replace(/\/$/, "")}/app.html?payment=return#/billing`,
        })),
      });
      const intention = response.ok ? await response.json() : null;
      if (!intention?.client_secret) throw new Error(`Paymob answered ${response.status}`);
      return reply(200, { checkoutUrl: unifiedCheckoutUrl(base, env.PAYMOB_PUBLIC_KEY, intention.client_secret), paymentId: payment.id });
    } catch (error) {
      console.error("Could not create the Paymob intention.", error);
      await db.markPaymentFailed(payment.id);
      return reply(502, { error: "provider_error" });
    }
  };
}

// Paymob "transaction processed" callback: POST { type: "TRANSACTION", obj: {...} } and ?hmac=...
// It has no sign-in token: the signature is the proof that Paymob sent it.
export function webhookHandler({ env, db }) {
  return async (request) => {
    if (request.method !== "POST") return reply(405, { error: "method_not_allowed" });
    if (!env.PAYMOB_HMAC_SECRET) {
      console.error("PAYMOB_HMAC_SECRET is not set.");
      return reply(500, { error: "not_configured" });
    }
    let payload;
    try {
      payload = await request.json();
    } catch (error) {
      return reply(400, { error: "invalid_request" });
    }
    const obj = payload?.obj;
    if (payload?.type !== "TRANSACTION" || !obj || typeof obj !== "object") return reply(200, { ignored: "not a transaction" });

    const received = new URL(request.url).searchParams.get("hmac") || "";
    if (!(await verifyPaymobHmac(obj, received, env.PAYMOB_HMAC_SECRET))) return reply(401, { error: "bad_signature" });

    const paymentId = obj.order?.merchant_order_id;
    const payment = isUuid(paymentId) ? await db.getPayment(paymentId) : null;
    if (!payment) return reply(200, { ignored: "unknown payment" }); // answered with 200 so Paymob stops retrying

    const outcome = classifyTransaction(obj);
    if (outcome === "paid") {
      if (Number(obj.amount_cents) !== payment.amount_cents || String(obj.currency).toUpperCase() !== payment.currency) {
        console.error("Paid amount does not match the payment", paymentId, obj.amount_cents, obj.currency);
        return reply(400, { error: "amount_mismatch" });
      }
      await db.applyPayment(payment.id, String(obj.id)); // safe to repeat: the database ignores a payment it already applied
      return reply(200, { ok: "paid" });
    }
    if (outcome === "failed") await db.markPaymentFailed(payment.id);
    if (outcome === "reversed") console.error("Payment reversed at Paymob; the plan is not changed automatically.", paymentId);
    return reply(200, { ok: outcome });
  };
}
