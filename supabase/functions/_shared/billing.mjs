// Billing logic shared by the two Edge Functions. Plain JavaScript with no Deno or Supabase calls,
// so it also runs under Node in tests/billing.test.js.

// Prices in piastres (1 EGP = 100). The browser shows the same prices from src/config/billing.js:
// tests/billing.test.js fails if the two differ. The amount charged is always taken from here, never from the browser.
export const billingCurrency = "EGP";
export const billingPrices = {
  monthly: { amountCents: 19900, months: 1 },
  yearly: { amountCents: 199000, months: 12 },
};

export const paymobDefaultBase = "https://accept.paymob.com";

export function isBillingPeriod(period) {
  return Object.prototype.hasOwnProperty.call(billingPrices, period);
}

export function isUuid(value) {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

// ---- Paymob "Transaction processed" callback signature ----
// HMAC-SHA512 (hex) over these 20 fields of `obj`, joined with no separator, in this order, with the
// HMAC secret from the Paymob dashboard. Paymob sends the result in the `hmac` query parameter.
const hmacFields = [
  ["amount_cents"], ["created_at"], ["currency"], ["error_occured"], ["has_parent_transaction"], ["id"], ["integration_id"],
  ["is_3d_secure"], ["is_auth"], ["is_capture"], ["is_refunded"], ["is_standalone_payment"], ["is_voided"], ["order", "id"],
  ["owner"], ["pending"], ["source_data", "pan"], ["source_data", "sub_type"], ["source_data", "type"], ["success"],
];

export function paymobHmacMessage(obj) {
  return hmacFields.map((path) => {
    let value = obj;
    for (const key of path) value = value?.[key];
    return value === undefined || value === null ? "" : String(value);
  }).join("");
}

export async function hmacSha512Hex(message, secret) {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-512" }, false, ["sign"]);
  const signature = new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(message)));
  return Array.from(signature, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function verifyPaymobHmac(obj, received, secret) {
  if (!obj || typeof received !== "string" || !secret) return false;
  const expected = await hmacSha512Hex(paymobHmacMessage(obj), secret);
  const given = received.toLowerCase();
  if (given.length !== expected.length) return false;
  let difference = 0; // compare every character so the time does not show where they differ
  for (let index = 0; index < expected.length; index += 1) difference |= expected.charCodeAt(index) ^ given.charCodeAt(index);
  return difference === 0;
}

const isTrue = (value) => value === true || value === "true";

// "paid" | "pending" | "failed" | "reversed"
export function classifyTransaction(obj) {
  if (isTrue(obj.is_refunded) || isTrue(obj.is_voided)) return "reversed";
  if (isTrue(obj.pending)) return "pending";
  const captured = !isTrue(obj.is_auth) || isTrue(obj.is_capture); // an authorisation that was not captured is not money
  if (isTrue(obj.success) && !isTrue(obj.error_occured) && captured) return "paid";
  return "failed";
}

// ---- Paymob "create intention" request ----
export function buildIntentionBody({ paymentId, farm, user, period, integrationIds, notificationUrl, redirectionUrl }) {
  const price = billingPrices[period];
  const name = String(user.user_metadata?.full_name || user.user_metadata?.name || "").trim();
  const [firstName, ...rest] = name ? name.split(/\s+/) : ["Fieldwise"];
  return {
    amount: price.amountCents,
    currency: billingCurrency,
    payment_methods: integrationIds,
    items: [{
      name: `Fieldwise paid plan (${period})`,
      amount: price.amountCents,
      description: `${price.months === 12 ? "12 months" : "1 month"} for ${String(farm.name || "farm").slice(0, 60)}`,
      quantity: 1,
    }],
    billing_data: {
      first_name: firstName, last_name: rest.join(" ") || "NA", email: user.email || "NA", phone_number: user.phone || "NA",
      country: "EG", city: "NA", street: "NA", building: "NA", floor: "NA", apartment: "NA",
    },
    special_reference: paymentId, // comes back as order.merchant_order_id in the callback
    notification_url: notificationUrl,
    redirection_url: redirectionUrl,
    extras: { farm_id: farm.id, period },
  };
}

export function unifiedCheckoutUrl(base, publicKey, clientSecret) {
  return `${base}/unifiedcheckout/?publicKey=${encodeURIComponent(publicKey)}&clientSecret=${encodeURIComponent(clientSecret)}`;
}
