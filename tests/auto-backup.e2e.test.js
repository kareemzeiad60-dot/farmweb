const test = require("node:test");
const assert = require("node:assert/strict");
const { openApp, FARM } = require("./helpers/fake-app.js");

const now = "2026-11-16T19:00:12Z";
const FIELD = "7e97616d-3cf5-487a-bf76-57d01c57f7d8";
const CROP = "5d7492ff-3d07-4d1e-b130-46328f7be173";
const base = { farm_id: FARM, extra: {}, created_at: now, updated_at: now };
const tables = () => ({
  crop_fields: [{ ...base, id: FIELD, name: "North Field", size: 1.2, unit: "Acres", soil_type: "", notes: "" }],
  crops: [{ ...base, id: CROP, name: "Tomatoes", variety: "", type: "Vegetable", status: "Growing", field_id: FIELD, planted_date: "2026-11-16", harvest_date: null, planting_season_id: null, related_record: "", notes: "" }],
});

const rows = async (app) => {
  const list = await app.window.eval("backupRows(backupScope())");
  return Array.from(list).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
};

async function addCrop(app, name) {
  await app.go("#/crops/new");
  const form = app.document.querySelector("form[data-resource='crops']");
  const set = (field, value) => { form.elements[field].value = value; };
  set("name", name); set("type", "Cereal"); set("status", "Planned"); set("field", FIELD); set("plantedDate", "2026-12-01");
  form.requestSubmit();
  await app.sleep(400);
}

test("a copy is kept before the first change and another after changes settle, per farm", { timeout: 60000 }, async () => {
  const app = await openApp({ tables: tables() });
  try {
    app.window.eval("autoBackupQuietMs = 50; autoBackupMinGapMs = 0");
    assert.deepEqual(await rows(app), []);
    await addCrop(app, "Wheat");
    await app.sleep(500);
    const saved = await rows(app);
    assert.deepEqual(saved.map((row) => [row.reason, row.total]), [["opening", 2], ["auto", 3]]);
    assert.equal(saved[0].scope, `farm:${FARM}`);
    assert.equal(saved[1].payload.farm.name, "Fake Farm");
    assert.equal(saved[1].payload.format, "fieldwise-workspace");
    assert.equal(app.errors.length, 0, app.errors.join("\n"));
  } finally { app.close(); }
});

test("the Backups page lists copies and restores one, saving today's data first", { timeout: 60000 }, async () => {
  const app = await openApp({ tables: tables() });
  try {
    app.window.eval("autoBackupQuietMs = 50; autoBackupMinGapMs = 0");
    await addCrop(app, "Wheat");
    await app.sleep(500);
    const auto = (await rows(app)).find((row) => row.reason === "auto");

    // Remove the new crop, then bring it back from the copy.
    const wheat = app.window.eval("store.crops.find((crop) => crop.name === 'Wheat').id");
    app.document.querySelector(`[data-action="delete"][data-id="${wheat}"]`)?.click();
    await app.go("#/crops");
    app.window.eval(`deleteRecord("crops", "${wheat}")`);
    await app.sleep(300);
    assert.equal(app.window.eval("store.crops.some((crop) => crop.name === 'Wheat')"), false);

    await app.go("#/backups");
    await app.sleep(300);
    assert.match(app.text(), /Automatic/);
    assert.match(app.text(), /Before this session's changes/);
    app.document.querySelector(`[data-action="restore-backup"][data-id="${auto.id}"]`).click();
    await app.sleep(600);

    assert.equal(app.window.eval("store.crops.some((crop) => crop.name === 'Wheat')"), true);
    assert.ok(app.calls.some((call) => call.op === "upsert" && call.table === "crops" && call.rows.some((row) => row.id === wheat)));
    assert.ok((await rows(app)).some((row) => row.reason === "before-restore"));
    assert.equal(app.errors.length, 0, app.errors.join("\n"));
  } finally { app.close(); }
});

test("only the newest 10 copies are kept, and the setting can switch automatic copies off", { timeout: 60000 }, async () => {
  const app = await openApp({ tables: tables() });
  try {
    app.window.eval("autoBackupQuietMs = 50; autoBackupMinGapMs = 0");
    for (let index = 0; index < 12; index += 1) await app.window.eval('saveBackup("manual")');
    assert.equal((await rows(app)).length, 10);

    await app.go("#/backups");
    await app.sleep(300);
    const toggle = app.document.querySelector("#auto-backup-toggle");
    assert.equal(toggle.checked, true);
    toggle.checked = false;
    toggle.dispatchEvent(new app.window.Event("change", { bubbles: true }));
    const before = (await rows(app)).length;
    await addCrop(app, "Barley");
    await app.sleep(400);
    assert.equal((await rows(app)).filter((row) => row.reason === "auto" || row.reason === "opening").length, 0);
    assert.equal((await rows(app)).length, before);
  } finally { app.close(); }
});

test("downloads are named after the farm and a viewer cannot restore", { timeout: 60000 }, async () => {
  const app = await openApp({ role: "viewer", tables: tables() });
  try {
    await app.window.eval('saveBackup("manual")');
    await app.go("#/backups");
    await app.sleep(300);
    assert.equal(app.document.querySelector('[data-action="restore-backup"]'), null);
    let captured = null;
    app.window.downloadFile = (blob, name) => { captured = { blob, name }; };
    app.document.querySelector('[data-action="download-backup"]').click();
    await app.sleep(400);
    assert.match(captured.name, /^fieldwise-backup-fake-farm-\d{4}-\d{2}-\d{2}\.json$/);
    const text = await new Promise((resolve) => {
      const reader = new app.window.FileReader();
      reader.onload = () => resolve(reader.result);
      reader.readAsText(captured.blob);
    });
    const parsed = JSON.parse(text);
    assert.equal(parsed.format, "fieldwise-workspace");
    assert.equal(parsed.records.crops.length, 1);
  } finally { app.close(); }
});
