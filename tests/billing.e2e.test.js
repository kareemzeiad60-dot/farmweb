const test = require("node:test");
const assert = require("node:assert/strict");
const { openApp, FARM, USER } = require("./helpers/fake-app.js");

const now = "2026-11-16T19:00:12Z";
const FIELD = "7e97616d-3cf5-487a-bf76-57d01c57f7d8";
const base = { farm_id: FARM, extra: {}, created_at: now, updated_at: now };
const cloudRows = () => ({
  crop_fields: [{ ...base, id: FIELD, name: "North Field", size: 1.2, unit: "Acres", soil_type: "", notes: "" }],
  crops: [{ ...base, id: "5d7492ff-3d07-4d1e-b130-46328f7be173", name: "Tomatoes", variety: "", type: "Vegetable", status: "Growing", field_id: FIELD, planted_date: "2026-11-16", harvest_date: null, planting_season_id: null, related_record: "", notes: "" }],
});
const inDays = (days) => new Date(Date.now() + days * 864e5).toISOString();
const dataKey = `fieldwise-data-v1:farm:${FARM}`;
const farmRow = (plan, expires = null) => ({ id: FARM, name: "Fake Farm", country_code: "EG", country_name: "Egypt", region_code: "EG-GH", region_name: "x", location_name: "x", latitude: 30.7, longitude: 31, created_by: USER, created_at: now, plan, plan_expires_at: expires });

test("a free farm's owner sees the prices and starts a payment on the server", { timeout: 60000 }, async () => {
  const app = await openApp({ plan: "free", localhost: true, tables: cloudRows() });
  try {
    let opened = null;
    app.window.openCheckout = (url) => { opened = url; };
    await app.go("#/billing");
    await app.sleep(300);
    assert.match(app.text(), /Free plan/);
    assert.match(app.text(), /199 EGP/);
    assert.match(app.text(), /1,990 EGP/);
    assert.match(app.text(), /Save 398 EGP/);
    app.document.querySelector('[data-action="pay-plan"][data-period="yearly"]').click();
    await app.sleep(300);
    const call = app.calls.find((item) => item.op === "invoke");
    assert.equal(call.name, "create-checkout");
    assert.deepEqual(JSON.parse(JSON.stringify(call.body)), { farmId: FARM, period: "yearly" }, "no amount is sent: the server decides the price");
    assert.equal(opened, "https://pay.test/checkout");
    assert.equal(app.errors.length, 0, app.errors.join("\n"));
  } finally { app.close(); }
});

test("only the owner can pay, and a server answer is shown as a plain message", { timeout: 60000 }, async () => {
  const viewer = await openApp({ plan: "free", localhost: true, role: "viewer", tables: cloudRows() });
  try {
    await viewer.go("#/billing");
    assert.equal(viewer.document.querySelector('[data-action="pay-plan"]').disabled, true);
    assert.match(viewer.text(), /Only the farm owner can pay/);
  } finally { viewer.close(); }

  const failing = await openApp({ plan: "free", localhost: true, tables: cloudRows(), checkout: async () => ({ data: null, error: { context: { json: async () => ({ error: "not_configured" }) } } }) });
  try {
    await failing.go("#/billing");
    failing.document.querySelector('[data-action="pay-plan"][data-period="monthly"]').click();
    await failing.sleep(300);
    assert.match(failing.toast(), /Payments are not set up yet/);
  } finally { failing.close(); }
});

test("a paid period shows its end date, keeps the browser copy current and warns before it ends", { timeout: 60000 }, async () => {
  const app = await openApp({ plan: "pro", planExpiresAt: inDays(5), localhost: true, tables: cloudRows() });
  try {
    assert.equal(app.window.eval("farmSyncsToCloud()"), true);
    assert.equal(JSON.parse(app.window.localStorage.getItem(dataKey)).crops.length, 1, "the records are also kept in the browser");
    await app.window.eval('commit({ ...store, crops: [...store.crops, { id: "c2", name: "Wheat", type: "Cereal", status: "Planned" }] }, [])');
    assert.equal(JSON.parse(app.window.localStorage.getItem(dataKey)).crops.length, 2, "and kept up to date");
    await app.go("#/billing");
    await app.sleep(300);
    assert.match(app.text(), /Paid plan/);
    assert.match(app.text(), /Your paid plan runs until/);
    assert.match(app.text(), /do not renew by themselves/);
    assert.match(app.text(), /Add 1 month/);
    await app.go("#/reminders");
    assert.match(app.text(), /Paid plan ends/);
  } finally { app.close(); }
});

test("a paid period that has ended makes the farm free again, from the browser copy", { timeout: 60000 }, async () => {
  const saved = JSON.stringify({ crops: [{ id: "latest", name: "Last saved here", type: "Cereal", status: "Planned" }] });
  const app = await openApp({ plan: "pro", planExpiresAt: inDays(-2), localhost: true, tables: cloudRows(), storage: { [dataKey]: saved } });
  try {
    assert.equal(app.window.eval("farmSyncsToCloud()"), false);
    assert.deepEqual(Array.from(app.window.eval("store.crops.map((crop) => crop.name)")), ["Last saved here"]);
    await app.go("#/billing");
    assert.match(app.text(), /Your paid plan ended on/);
    assert.match(app.document.querySelector("#topbar-context").textContent, /Saved in this browser/);
  } finally { app.close(); }
});

test("a pro farm without an end date never expires, and the plan rules are exact", { timeout: 60000 }, async () => {
  const app = await openApp({ plan: "pro", planExpiresAt: null, localhost: true, tables: cloudRows() });
  try {
    const plan = (farm, exists = true) => app.window.eval(`normalizeFarmPlan(${JSON.stringify(farm)}, ${exists})`);
    assert.equal(plan({ plan: "pro", plan_expires_at: null }), "pro");
    assert.equal(plan({ plan: "pro", plan_expires_at: inDays(1) }), "pro");
    assert.equal(plan({ plan: "pro", plan_expires_at: inDays(-1) }), "free");
    assert.equal(plan({ plan: "free", plan_expires_at: inDays(30) }), "free");
    assert.equal(plan({}, false), "pro");
    await app.go("#/billing");
    assert.match(app.text(), /no end date/);
    assert.equal(app.document.querySelector('[data-action="pay-plan"]').disabled, true, "nothing to pay for");
  } finally { app.close(); }
});

test("when the farm becomes paid its records load from the account and the browser's own records can be uploaded", { timeout: 60000 }, async () => {
  const row = farmRow("free");
  const app = await openApp({ plan: "free", localhost: true, tables: { ...cloudRows(), farms: [row] } });
  try {
    await app.window.eval('commit({ ...store, crops: [...store.crops, { id: "cccccccc-0000-4000-8000-000000000002", name: "Browser Barley", type: "Cereal", status: "Planned" }] }, [])');
    assert.equal(app.calls.filter((call) => call.op === "upsert").length, 0, "free: nothing goes to the account");

    app.window.confirm = () => true; // the person agrees to upload
    row.plan = "pro";
    row.plan_expires_at = inDays(30); // what the payment webhook does
    assert.equal(await app.window.eval("refreshFarmPlan()"), true);
    await app.sleep(500);
    assert.equal(app.window.eval("farmSyncsToCloud()"), true);
    const upload = app.calls.find((call) => call.op === "upsert" && call.table === "crops");
    assert.ok(upload.rows.some((item) => item.id === "cccccccc-0000-4000-8000-000000000002"), "the browser's record was uploaded after the person agreed");
    assert.equal(app.window.eval("store.crops.some((crop) => crop.id === 'cccccccc-0000-4000-8000-000000000002')"), true);
    assert.equal(await app.window.eval("refreshFarmPlan()"), false, "nothing changed the second time");
  } finally { app.close(); }
});

test("coming back from Paymob waits for the confirmation and cleans the address", { timeout: 60000 }, async () => {
  const row = farmRow("free");
  const app = await openApp({ plan: "free", localhost: true, search: "?payment=return#/billing", tables: { ...cloudRows(), farms: [row] } });
  try {
    assert.equal(app.window.location.search, "", "the payment mark is removed from the address");
    assert.match(app.text(), /Checking your payment/);
    row.plan = "pro";
    row.plan_expires_at = inDays(30);
    await app.sleep(2600);
    assert.equal(app.window.eval("farmSyncsToCloud()"), true);
    assert.doesNotMatch(app.text(), /Checking your payment/);
    assert.match(app.text(), /Your paid plan runs until/);
    assert.equal(app.errors.length, 0, app.errors.join("\n"));
  } finally { app.close(); }
});

test("the plan and billing page is fully Arabic when the language is Arabic", { timeout: 60000 }, async () => {
  const farm = farmRow("pro", inDays(5));
  const app = await openApp({ plan: "pro", planExpiresAt: inDays(5), localhost: true, tables: { ...cloudRows(), farms: [farm], farm_payments: [
    { id: "p1", farm_id: FARM, period: "monthly", amount_cents: 19900, currency: "EGP", status: "paid", created_at: now, paid_at: now },
    { id: "p2", farm_id: FARM, period: "yearly", amount_cents: 199000, currency: "EGP", status: "failed", created_at: now, paid_at: null }] },
    storage: { "fieldwise-language-v1": "ar" } });
  try {
    await app.go("#/billing");
    await app.sleep(400);
    const leftovers = [];
    const walker = app.document.createTreeWalker(app.document.querySelector("#main-content"), 4);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = node.nodeValue.trim();
      if (/[A-Za-z]{3,}/.test(text) && !/Paymob|EGP|Fake Farm/.test(text)) leftovers.push(text);
    }
    assert.deepEqual(leftovers, []);
    assert.match(app.text(), /الخطة المدفوعة/);
    assert.match(app.text(), /مدفوع/);
    await app.go("#/reminders");
    assert.match(app.text(), /انتهاء الخطة المدفوعة/);
  } finally { app.close(); }
});
