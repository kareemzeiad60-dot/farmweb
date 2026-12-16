const test = require("node:test");
const assert = require("node:assert/strict");
const { openApp, FARM } = require("./helpers/fake-app.js");

const now = "2026-11-16T19:00:12Z";
const FIELD = "7e97616d-3cf5-487a-bf76-57d01c57f7d8";
const base = { farm_id: FARM, extra: {}, created_at: now, updated_at: now };
const cloudRows = () => ({
  crop_fields: [{ ...base, id: FIELD, name: "North Field", size: 1.2, unit: "Acres", soil_type: "", notes: "" }],
  crops: [{ ...base, id: "5d7492ff-3d07-4d1e-b130-46328f7be173", name: "Tomatoes", variety: "", type: "Vegetable", status: "Growing", field_id: FIELD, planted_date: "2026-11-16", harvest_date: null, planting_season_id: null, related_record: "", notes: "" }],
});
const dataKey = `fieldwise-data-v1:farm:${FARM}`;
const importedKey = `fieldwise-cloud-import-v1:${FARM}`;
const open = (options = {}) => openApp({ plan: "free", localhost: true, tables: cloudRows(), ...options });

test("a free farm copies its account records to the browser once and then saves only in the browser", { timeout: 60000 }, async () => {
  const app = await open();
  try {
    assert.equal(app.window.eval("farmSyncsToCloud()"), false);
    assert.equal(app.window.eval("store.crops.length"), 1);
    assert.match(app.toast(), /copied to this browser/);
    assert.equal(app.window.localStorage.getItem(importedKey), "done");
    assert.equal(JSON.parse(app.window.localStorage.getItem(dataKey)).crops[0].name, "Tomatoes");

    app.calls.length = 0;
    await app.window.eval('commit({ ...store, crops: [...store.crops, { id: "c2", name: "Wheat", type: "Cereal", status: "Planned" }] }, [{ type: "upsert", resourceId: "crops", records: [{ id: "c2" }] }])');
    assert.equal(app.calls.filter((call) => call.op === "upsert" || call.op === "delete" || call.op === "insert").length, 0);
    assert.deepEqual(JSON.parse(app.window.localStorage.getItem(dataKey)).crops.map((crop) => crop.id).slice(-1), ["c2"]);
    assert.match(app.document.querySelector("#topbar-context").textContent, /Saved in this browser/);
    assert.equal(app.errors.length, 0, app.errors.join("\n"));
  } finally { app.close(); }
});

test("the account is not read again once the browser has the records", { timeout: 60000 }, async () => {
  const saved = JSON.stringify({ crops: [{ id: "mine", name: "Only here", type: "Cereal", status: "Planned" }] });
  const app = await open({ storage: { [dataKey]: saved, [importedKey]: "done" } });
  try {
    assert.deepEqual(Array.from(app.window.eval("store.crops.map((crop) => crop.name)")), ["Only here"]);
    assert.equal(app.window.eval("document.querySelector('#toast').textContent").includes("copied"), false);
  } finally { app.close(); }
});

test("a free farm shows what is paid: teams, tasks for people, cloud copies and the move to the account", { timeout: 60000 }, async () => {
  const app = await open();
  try {
    assert.equal(app.document.querySelector("#import-local-data").hidden, true);
    assert.equal(app.document.querySelector('a[href="#/my-tasks"]'), null);
    await app.go("#/users");
    assert.match(app.text(), /Teams are part of the paid plan/);
    await app.go("#/backups");
    await app.sleep(300);
    assert.match(app.text(), /part of the paid plan/);
    assert.match(app.text(), /Free: records stay in this browser/);
    assert.equal(app.document.querySelector('input[name="backup-target"]'), null);
    assert.equal(app.window.eval("backupTarget()"), "browser");
    // a manual backup stays in the browser: nothing goes to farm_backups
    await app.window.eval('saveBackup("manual")');
    assert.equal(app.calls.filter((call) => call.table === "farm_backups").length, 0);
    await app.sleep(300); // let the page finish refreshing before the window closes
  } finally { app.close(); }
});

test("a paid farm still syncs to the account and keeps teams and cloud backups", { timeout: 60000 }, async () => {
  const app = await openApp({ plan: "pro", tables: cloudRows() });
  try {
    assert.equal(app.window.eval("farmSyncsToCloud()"), true);
    assert.equal(app.window.eval("planHas('team') && planHas('cloudBackups')"), true);
    await app.go("#/users");
    await app.sleep(300);
    assert.doesNotMatch(app.text(), /Teams are part of the paid plan|Page not found/);
    assert.match(app.text(), /invit/i);
    assert.match(app.document.querySelector("#topbar-context").textContent, /Synced to your account/);
  } finally { app.close(); }
});

test("a database without the plan column keeps every farm in the cloud, as before", { timeout: 60000 }, async () => {
  const app = await openApp({ tables: cloudRows() });
  try {
    assert.equal(app.window.eval("normalizeFarmPlan({}, false)"), "pro");
    assert.equal(app.window.eval("normalizeFarmPlan({}, true)"), "free");
    assert.equal(app.window.eval('normalizeFarmPlan({ plan: "pro" }, true)'), "pro");
    assert.equal(app.window.eval('normalizeFarmPlan({ plan: "weird" }, true)'), "free");
  } finally { app.close(); }
});
