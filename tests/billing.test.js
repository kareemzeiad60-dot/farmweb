const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const sharedDir = path.join(__dirname, "..", "supabase", "functions", "_shared");
const load = () => Promise.all([import(path.join(sharedDir, "billing.mjs")), import(path.join(sharedDir, "handlers.mjs"))]);

const SECRET = "test-hmac-secret";
const PAYMENT = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
const FARM = "11111111-1111-4111-8111-111111111111";
const USER = { id: "22222222-2222-4222-8222-222222222222", email: "owner@example.com", user_metadata: { full_name: "Mona Salah" } };

// A transaction in the shape of Paymob's "transaction processed" callback
const transaction = (overrides = {}) => ({
  amount_cents: 19900, created_at: "2026-12-20T10:00:00.000000", currency: "EGP", error_occured: false, has_parent_transaction: false,
  id: 555001, integration_id: 4321, is_3d_secure: true, is_auth: false, is_capture: false, is_refunded: false, is_standalone_payment: true,
  is_voided: false, order: { id: 9001, merchant_order_id: PAYMENT }, owner: 77, pending: false,
  source_data: { pan: "2346", sub_type: "MasterCard", type: "card" }, success: true, ...overrides,
});

// The signature written out by hand with Node's own HMAC, so it does not depend on the code under test
const sign = (obj) => crypto.createHmac("sha512", SECRET).update(
  [obj.amount_cents, obj.created_at, obj.currency, obj.error_occured, obj.has_parent_transaction, obj.id, obj.integration_id, obj.is_3d_secure,
    obj.is_auth, obj.is_capture, obj.is_refunded, obj.is_standalone_payment, obj.is_voided, obj.order.id, obj.owner, obj.pending,
    obj.source_data.pan, obj.source_data.sub_type, obj.source_data.type, obj.success].join(""),
).digest("hex");

const webhookRequest = (obj, hmac = sign(obj), type = "TRANSACTION") =>
  new Request(`https://x.supabase.co/functions/v1/paymob-webhook?hmac=${hmac}`, { method: "POST", body: JSON.stringify({ type, obj }) });

function fakeDb(overrides = {}) {
  const log = { applied: [], failed: [], inserted: [] };
  const db = {
    log,
    getUser: async (token) => (token === "good-token" ? USER : null),
    isFarmOwner: async (userId, farmId) => userId === USER.id && farmId === FARM,
    getFarm: async () => ({ id: FARM, name: "Green Valley", plan: "free", plan_expires_at: null }),
    insertPayment: async (row) => { log.inserted.push(row); return { id: PAYMENT }; },
    getPayment: async (id) => (id === PAYMENT ? { id: PAYMENT, farm_id: FARM, status: "pending", amount_cents: 19900, currency: "EGP" } : null),
    markPaymentFailed: async (id) => { log.failed.push(id); },
    applyPayment: async (id, txn) => { log.applied.push([id, txn]); },
    ...overrides,
  };
  return db;
}

const env = {
  PAYMOB_SECRET_KEY: "egy_sk_test_x", PAYMOB_PUBLIC_KEY: "egy_pk_test_x", PAYMOB_HMAC_SECRET: SECRET, PAYMOB_INTEGRATION_IDS: "4321, 4322",
  APP_URL: "https://fieldwise.example", FUNCTIONS_URL: "https://x.supabase.co/functions/v1",
};

test("the prices in the app match the prices the server charges", async () => {
  const [billing] = await load();
  const source = fs.readFileSync(path.join(__dirname, "..", "src", "config", "billing.js"), "utf8");
  const client = new Function(`${source}; return billingPrices;`)();
  for (const period of ["monthly", "yearly"]) {
    assert.equal(client[period].amount * 100, billing.billingPrices[period].amountCents, `${period} price`);
    assert.equal(client[period].months, billing.billingPrices[period].months, `${period} months`);
  }
  assert.equal(billing.billingCurrency, "EGP");
});

test("a Paymob signature is checked over the 20 fields in order, and any change is refused", async () => {
  const [billing] = await load();
  const obj = transaction();
  assert.equal(await billing.verifyPaymobHmac(obj, sign(obj), SECRET), true);
  assert.equal(await billing.verifyPaymobHmac(obj, sign(obj).toUpperCase(), SECRET), true);
  assert.equal(await billing.verifyPaymobHmac(transaction({ amount_cents: 100 }), sign(obj), SECRET), false, "amount changed after signing");
  assert.equal(await billing.verifyPaymobHmac(obj, sign(obj), "other-secret"), false);
  assert.equal(await billing.verifyPaymobHmac(obj, "", SECRET), false);
  assert.equal(await billing.verifyPaymobHmac(obj, sign(obj).slice(0, -2), SECRET), false);
  assert.equal(await billing.verifyPaymobHmac(obj, sign(obj), ""), false, "no secret set");
  assert.match(billing.paymobHmacMessage(obj), /^1990020/);
});

test("transactions are sorted into paid, pending, failed and reversed", async () => {
  const [billing] = await load();
  const kind = (overrides) => billing.classifyTransaction(transaction(overrides));
  assert.equal(kind({}), "paid");
  assert.equal(kind({ success: "true" }), "paid");
  assert.equal(kind({ pending: true, success: false }), "pending");
  assert.equal(kind({ success: false }), "failed");
  assert.equal(kind({ error_occured: true }), "failed");
  assert.equal(kind({ is_auth: true, is_capture: false }), "failed", "an authorisation that was not captured is not paid");
  assert.equal(kind({ is_auth: true, is_capture: true }), "paid");
  assert.equal(kind({ is_refunded: true }), "reversed");
  assert.equal(kind({ is_voided: true }), "reversed");
});

test("create-checkout: only the owner can pay, and the price comes from the server", async () => {
  const [, handlers] = await load();
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url, options, body: JSON.parse(options.body) });
    return new Response(JSON.stringify({ id: "int-1", client_secret: "egy_csk_abc" }), { status: 201 });
  };
  const db = fakeDb();
  const handle = handlers.createCheckoutHandler({ env, db, fetchImpl });
  const ask = (body, token = "good-token") => handle(new Request("https://x/create-checkout", { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(body) }));

  const ok = await ask({ farmId: FARM, period: "yearly", amount: 1 }); // an amount sent by the browser is ignored
  assert.equal(ok.status, 200);
  const result = await ok.json();
  assert.equal(result.paymentId, PAYMENT);
  assert.equal(result.checkoutUrl, "https://accept.paymob.com/unifiedcheckout/?publicKey=egy_pk_test_x&clientSecret=egy_csk_abc");
  assert.deepEqual(db.log.inserted[0], { farm_id: FARM, user_id: USER.id, period: "yearly", amount_cents: 199000, currency: "EGP" });

  const { url, options, body } = calls[0];
  assert.equal(url, "https://accept.paymob.com/v1/intention/");
  assert.equal(options.headers.Authorization, "Token egy_sk_test_x");
  assert.equal(body.amount, 199000);
  assert.equal(body.amount, body.items.reduce((sum, item) => sum + item.amount * item.quantity, 0), "Paymob needs the amount to equal the items");
  assert.equal(body.currency, "EGP");
  assert.deepEqual(body.payment_methods, [4321, 4322]);
  assert.equal(body.special_reference, PAYMENT);
  assert.equal(body.notification_url, "https://x.supabase.co/functions/v1/paymob-webhook");
  assert.equal(body.redirection_url, "https://fieldwise.example/app.html?payment=return#/billing");
  assert.equal(body.billing_data.first_name, "Mona");
  assert.equal(body.billing_data.email, "owner@example.com");

  assert.equal((await ask({ farmId: FARM, period: "monthly" }, "bad-token")).status, 401);
  assert.equal((await ask({ farmId: FARM, period: "weekly" })).status, 400);
  assert.equal((await ask({ farmId: "nope", period: "monthly" })).status, 400);
  const notOwner = handlers.createCheckoutHandler({ env, db: fakeDb({ isFarmOwner: async () => false }), fetchImpl });
  assert.equal((await notOwner(new Request("https://x", { method: "POST", headers: { Authorization: "Bearer good-token" }, body: JSON.stringify({ farmId: FARM, period: "monthly" }) }))).status, 403);
  assert.equal(calls.length, 1, "nothing was sent to Paymob for the refused requests");
});

test("create-checkout: a plan with no end date, missing setup and a Paymob error are handled", async () => {
  const [, handlers] = await load();
  const request = () => new Request("https://x", { method: "POST", headers: { Authorization: "Bearer good-token" }, body: JSON.stringify({ farmId: FARM, period: "monthly" }) });
  const forever = handlers.createCheckoutHandler({ env, db: fakeDb({ getFarm: async () => ({ id: FARM, name: "F", plan: "pro", plan_expires_at: null }) }), fetchImpl: fetch });
  assert.equal((await forever(request())).status, 409);

  const unset = handlers.createCheckoutHandler({ env: { ...env, PAYMOB_SECRET_KEY: "" }, db: fakeDb(), fetchImpl: fetch });
  const response = await unset(request());
  assert.equal(response.status, 500);
  assert.deepEqual(await response.json(), { error: "not_configured" }, "the answer does not say which setting is missing");

  const db = fakeDb();
  const broken = handlers.createCheckoutHandler({ env, db, fetchImpl: async () => new Response("no", { status: 401 }) });
  assert.equal((await broken(request())).status, 502);
  assert.deepEqual(db.log.failed, [PAYMENT], "the payment that could not start is marked failed");
});

test("the webhook marks a payment paid once, and only for a correct signature and amount", async () => {
  const [, handlers] = await load();
  const db = fakeDb();
  const handle = handlers.webhookHandler({ env, db });
  const obj = transaction();

  assert.equal((await handle(webhookRequest(obj))).status, 200);
  assert.deepEqual(db.log.applied, [[PAYMENT, "555001"]]);

  assert.equal((await handle(webhookRequest(obj, "0".repeat(128)))).status, 401, "wrong signature");
  assert.equal((await handle(webhookRequest(obj, sign(obj).replace(/^./, "f")))).status, 401);
  const cheaper = transaction({ amount_cents: 100 });
  assert.equal((await handle(webhookRequest(cheaper))).status, 400, "paid less than the price");
  const dollars = transaction({ currency: "USD" });
  assert.equal((await handle(webhookRequest(dollars))).status, 400, "wrong currency");
  assert.equal(db.log.applied.length, 1, "nothing else was applied");

  const unknown = transaction({ order: { id: 1, merchant_order_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb" } });
  assert.equal((await handle(webhookRequest(unknown))).status, 200, "unknown payments are answered so Paymob stops retrying");
  assert.equal((await handle(webhookRequest(obj, sign(obj), "TOKEN"))).status, 200);
  assert.equal(db.log.applied.length, 1);
  assert.equal((await handle(new Request("https://x", { method: "GET" }))).status, 405);
  assert.equal((await handlers.webhookHandler({ env: { ...env, PAYMOB_HMAC_SECRET: "" }, db })(webhookRequest(obj))).status, 500);
});

test("a failed payment is marked failed and a refund is left for a person", async () => {
  const [, handlers] = await load();
  const db = fakeDb();
  const handle = handlers.webhookHandler({ env, db });
  const failed = transaction({ success: false });
  assert.equal((await handle(webhookRequest(failed))).status, 200);
  assert.deepEqual(db.log.failed, [PAYMENT]);
  const refunded = transaction({ is_refunded: true });
  assert.equal((await handle(webhookRequest(refunded))).status, 200);
  const pending = transaction({ pending: true, success: false });
  assert.equal((await handle(webhookRequest(pending))).status, 200);
  assert.equal(db.log.failed.length, 1);
  assert.equal(db.log.applied.length, 0);
});
