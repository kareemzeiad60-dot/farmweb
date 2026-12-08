const test = require("node:test");
const assert = require("node:assert/strict");
const { openApp, FARM, USER } = require("./helpers/fake-app.js");

const now = "2026-11-16T19:00:12Z";
const FIELD = "7e97616d-3cf5-487a-bf76-57d01c57f7d8";
const base = { farm_id: FARM, extra: {}, created_at: now, updated_at: now };
const tables = (extra = {}) => ({
  crop_fields: [{ ...base, id: FIELD, name: "North Field", size: 1.2, unit: "Acres", soil_type: "", notes: "" }],
  ...extra,
});
const fast = (app) => app.window.eval("autoBackupQuietMs = 50; autoBackupMinGapMs = 0");

test("by default copies stay in the browser; choosing the cloud saves them to farm_backups", { timeout: 60000 }, async () => {
  const app = await openApp({ tables: tables() });
  try {
    fast(app);
    await app.window.eval('saveBackup("manual")');
    assert.equal(app.calls.filter((call) => call.op === "insert").length, 0);

    await app.go("#/backups");
    await app.sleep(300);
    assert.match(app.text(), /Where to keep backup copies/);
    const cloud = app.document.querySelector('input[name="backup-target"][value="cloud"]');
    cloud.checked = true;
    cloud.dispatchEvent(new app.window.Event("change", { bubbles: true }));
    await app.sleep(600);

    const inserts = app.calls.filter((call) => call.op === "insert" && call.table === "farm_backups");
    assert.equal(inserts.length, 1);
    const row = inserts[0].rows[0];
    assert.equal(row.farm_id, FARM);
    assert.equal(row.payload.format, "fieldwise-workspace");
    assert.equal(row.payload.records["crop-fields"].length, 1);
    assert.ok(row.total >= 1 && typeof row.digest === "string");
    assert.match(app.text(), /Cloud/);
    assert.equal(app.errors.length, 0, app.errors.join("\n"));
  } finally { app.close(); }
});

test("a cloud copy can be listed, restored and (by a manager) deleted", { timeout: 60000 }, async () => {
  const cloudPayload = {
    format: "fieldwise-workspace", version: 1, exportedAt: now, farm: { id: FARM, name: "Fake Farm" },
    records: { crops: [{ id: "bbbbbbbb-0000-4000-8000-000000000001", name: "Restored Wheat", type: "Cereal", status: "Planned" }] },
  };
  const app = await openApp({ tables: tables({ farm_backups: [{ id: "cloud-1", farm_id: FARM, created_at: now, reason: "manual", total: 1, digest: "x", payload: cloudPayload }] }) });
  try {
    fast(app);
    await app.go("#/backups");
    await app.sleep(400);
    assert.match(app.text(), /Latest copy in the cloud/);
    app.document.querySelector('[data-action="restore-backup"][data-where="cloud"]').click();
    await app.sleep(700);
    assert.ok(app.calls.some((call) => call.op === "upsert" && call.table === "crops" && call.rows.some((row) => row.name === "Restored Wheat")));

    app.document.querySelector('[data-action="delete-backup"][data-where="cloud"]').click();
    await app.sleep(400);
    const removed = app.calls.find((call) => call.op === "delete" && call.table === "farm_backups");
    assert.deepEqual(removed.filters, { id: "cloud-1", farm_id: FARM });
  } finally { app.close(); }
});

test("a viewer sees cloud copies but cannot restore, delete or switch the cloud on", { timeout: 60000 }, async () => {
  const app = await openApp({ role: "viewer", tables: tables({ farm_backups: [{ id: "cloud-1", farm_id: FARM, created_at: now, reason: "manual", total: 1, digest: "x", payload: { format: "fieldwise-workspace", version: 1, records: {} } }] }) });
  try {
    await app.go("#/backups");
    await app.sleep(400);
    assert.ok(app.document.querySelector('[data-action="download-backup"][data-where="cloud"]'));
    assert.equal(app.document.querySelector('[data-action="restore-backup"]'), null);
    assert.equal(app.document.querySelector('[data-action="delete-backup"][data-where="cloud"]'), null);
    assert.equal(app.document.querySelector('input[name="backup-target"][value="cloud"]').disabled, true);
  } finally { app.close(); }
});

test("when migration 006 has not been run the app says so and keeps the browser copy", { timeout: 60000 }, async () => {
  const app = await openApp({ missingTables: ["farm_backups"], tables: tables() });
  try {
    fast(app);
    app.window.eval('setBackupTarget("cloud")');
    await app.window.eval('saveBackup("manual")');
    assert.match(app.toast(), /006_farm_backups\.sql/);
    assert.equal((await app.window.eval("backupRows(backupScope())")).length, 1);
    await app.go("#/backups");
    await app.sleep(400);
    assert.match(app.text(), /006_farm_backups\.sql/);
  } finally { app.close(); }
});

test("local mode points the user to signing in for cloud copies", { timeout: 60000 }, async () => {
  const path = require("node:path"), fs = require("node:fs");
  const { JSDOM, ResourceLoader } = require("jsdom");
  const root = path.join(__dirname, "..");
  class Loader extends ResourceLoader {
    fetch(url) {
      if (url.endsWith("supabase-config.js")) return Promise.resolve(Buffer.from("window.FIELDWISE_SUPABASE_CONFIG = {};"));
      if (url.startsWith("http://localhost/")) return Promise.resolve(fs.readFileSync(path.join(root, new URL(url).pathname)));
      return Promise.resolve(Buffer.from(""));
    }
  }
  const dom = await JSDOM.fromFile(path.join(root, "app.html"), {
    url: "http://localhost/app.html", runScripts: "dangerously", resources: new Loader(), pretendToBeVisual: true,
    beforeParse(window) { window.fetch = () => Promise.reject(new Error("offline")); window.scrollTo = () => {}; },
  });
  try {
    await new Promise((resolve) => setTimeout(resolve, 800));
    dom.window.location.hash = "#/backups";
    await new Promise((resolve) => setTimeout(resolve, 300));
    assert.match(dom.window.document.querySelector("#main-content").textContent, /Sign in to also keep backup copies in the cloud/);
  } finally { dom.window.close(); }
});
