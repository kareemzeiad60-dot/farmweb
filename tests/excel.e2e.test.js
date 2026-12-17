const test = require("node:test");
const assert = require("node:assert/strict");
const { openApp, FARM } = require("./helpers/fake-app.js");
const { readWorkbook } = require("./helpers/xlsx-read.js");
const { localIsoDate } = require("../src/ui/equipment.js");

const now = "2026-11-16T19:00:12Z";
const plusDays = (days) => {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return localIsoDate(date);
};
const FIELD = "aaaaaaaa-0000-4000-8000-0000000000f1";
const TRACTOR = "aaaaaaaa-0000-4000-8000-000000000001";
const PUMP = "aaaaaaaa-0000-4000-8000-000000000002";
const base = { farm_id: FARM, extra: {}, created_at: now, updated_at: now };
const machine = (id, name, extra) => ({ ...base, id, name, category: "Tractor", make: "", model: "", serial_number: "", purchase_date: null, purchase_cost: null, supplier: "", status: "Active", location: "", hours_meter: null, warranty_expiry: null, warranty_notes: "", notes: "", ...extra });

function sampleTables() {
  return {
    crop_fields: [{ ...base, id: FIELD, name: "North Field", size: 1.2, unit: "Feddan", soil_type: "", notes: "" }],
    crops: [
      { ...base, id: "bbbbbbbb-0000-4000-8000-000000000001", name: "Wheat \u0642\u0645\u062d", variety: "", type: "Cereal", status: "Growing", field_id: FIELD, planted_date: "2026-11-01", harvest_date: null, planting_season_id: null, related_record: "", notes: "=SUM(A1)" },
      { ...base, id: "bbbbbbbb-0000-4000-8000-000000000002", name: "Orphan", variety: "", type: "Cereal", status: "Planned", field_id: null, planted_date: "2026-12-01", harvest_date: null, planting_season_id: null, related_record: "", notes: "" },
    ],
    equipment: [
      machine(TRACTOR, "John Deere 5075E", { make: "John Deere", warranty_expiry: plusDays(20), hours_meter: 1200, purchase_cost: 850000 }),
      machine(PUMP, "Pump", { category: "Irrigation equipment", status: "Under maintenance", warranty_expiry: plusDays(-30) }),
    ],
    equipment_services: [
      { ...base, id: "cccccccc-0000-4000-8000-000000000001", equipment_id: PUMP, service_type: "Repair", status: "Completed", service_date: "2026-09-01", hours_at_service: null, cost: 2400, performed_by: "", next_service_date: plusDays(-5), next_service_hours: null, notes: "" },
    ],
    financial_records: [
      { ...base, id: "dddddddd-0000-4000-8000-000000000001", type: "Income", category: "Sales", date: "2026-10-01", amount: 1500.5, reference: "INV-1", description: "Honey", related_record: "" },
    ],
  };
}

// Empty cells are not written, so match cells to headers by column letter, not by position.
function byHeader(rows, rowIndex) {
  const letter = (cell) => cell.ref.replace(/\d+/g, "");
  const labels = Object.fromEntries(rows[0].map((cell) => [letter(cell), cell.value]));
  return Object.fromEntries(rows[rowIndex].map((cell) => [labels[letter(cell)], cell]));
}

async function download(app, trigger) {
  let captured = null;
  app.window.downloadFile = (blob, name) => { captured = { blob, name }; };
  trigger();
  await app.sleep(600);
  if (!captured) return null;
  const bytes = await new Promise((resolve, reject) => {
    const reader = new app.window.FileReader();
    reader.onload = () => resolve(Buffer.from(reader.result));
    reader.onerror = reject;
    reader.readAsArrayBuffer(captured.blob);
  });
  return { name: captured.name, type: captured.blob.type, book: readWorkbook(bytes) };
}

test("account menu explains each option in plain words", { timeout: 120000 }, async () => {
  const app = await openApp({ tables: sampleTables() });
  const menu = app.document.querySelector("#profile-menu");
  const label = (id) => app.document.querySelector(id).textContent.replace(/\s+/g, " ").trim();
  assert.match(label("#export-excel"), /Export to Excel.*\.xlsx/);
  assert.match(label("#export-data"), /Download a backup.*JSON/);
  assert.match(label("#import-data"), /Restore from a backup/);
  assert.match(label("#import-local-data"), /Move this browser's records to your account.*before signing in/);
  assert.equal(label("#sign-out"), "Sign out");
  assert.doesNotMatch(menu.textContent, /Import JSON data|Export data/, "the confusing old names are gone");
  app.close();
});

test("Export to Excel: one sheet per section with records, names instead of ids", { timeout: 120000 }, async () => {
  const app = await openApp({ tables: sampleTables() });
  const file = await download(app, () => app.document.querySelector("#export-excel").click());
  assert.ok(file, "a file was downloaded");
  assert.match(file.name, /^fieldwise-[a-z0-9-]+-\d{4}-\d{2}-\d{2}\.xlsx$/);
  assert.equal(file.type, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  const { sheetNames, sheets } = file.book;
  assert.deepEqual(sheetNames, ["Summary", "Farm details", "Crop Fields", "Crops", "Equipment", "Service Log", "Income & Expenses", "Finance summary", "Reminders"], "empty sections are left out");

  const summary = sheets.Summary.map((row) => row.map((cell) => cell.value));
  assert.deepEqual(summary.slice(3), [["Section", "Records"], ["Crop Fields", "1"], ["Crops", "2"], ["Equipment", "2"], ["Service Log", "1"], ["Income & Expenses", "1"]]);

  const crops = sheets.Crops;
  const header = crops[0].map((cell) => cell.value);
  assert.ok(header.includes("Field") && header.includes("Planting date") && header[header.length - 2] === "Created" && header[header.length - 1] === "Updated");
  const wheat = byHeader(crops, 1);
  assert.equal(wheat["Crop name"].value, "Wheat \u0642\u0645\u062d");
  assert.equal(wheat.Field.value, "North Field", "relation shows the field name, not its id");
  assert.deepEqual([wheat["Planting date"].style, wheat["Planting date"].value], [2, "46327"], "real Excel date");
  assert.equal(wheat.Notes.value, "=SUM(A1)");
  assert.equal(wheat.Notes.type, "inlineStr", "never a live formula");
  assert.equal(byHeader(crops, 2).Field, undefined, "an empty relation is an empty cell");

  const equipment = sheets.Equipment;
  const eqHeader = equipment[0].map((cell) => cell.value);
  assert.ok(eqHeader.includes("Warranty status") && eqHeader.includes("Next service"));
  const tractor = byHeader(equipment, 1);
  assert.match(tractor["Warranty status"].value, /^Expires in 20 days \(\d{4}-\d{2}-\d{2}\)$/);
  const pump = byHeader(equipment, 2);
  assert.match(pump["Warranty status"].value, /^Expired /);
  assert.match(pump["Next service"].value, /^Overdue \(/);
  assert.deepEqual([tractor["Purchase cost"].style, tractor["Purchase cost"].value], [3, "850000"], "money format");

  assert.equal(byHeader(sheets["Service Log"], 1).Equipment.value, "Pump", "service log shows the machine's name");

  const financeHeader = sheets["Income & Expenses"][0].map((cell) => cell.value);
  assert.ok(financeHeader.some((label) => /^Amount \(.+\)$/.test(label)), "amount column names the currency");
  app.close();
});

test("Export to Excel also holds the farm's details, totals, reminders and counts worked out from other records", { timeout: 120000 }, async () => {
  const app = await openApp({ tables: sampleTables() });
  const file = await download(app, () => app.document.querySelector("#export-excel").click());
  const { sheets } = file.book;
  const details = Object.fromEntries(sheets["Farm details"].slice(1).map((row) => [row[0].value, row[1]?.value]));
  assert.equal(details["Farm name"], "Fake Farm");
  assert.equal(details.Currency, "EGP");
  assert.equal(details["Weekly hours"], "56");
  assert.equal(details["Work hours · Mon"], "8");
  assert.match(details["Active Modules"], /Crops.*Finance/);
  assert.equal(details["Total records"], "7");
  assert.equal(details.Plan, "Paid plan");
  assert.match(details["Exported on"], /^\d{4}-\d{2}-\d{2} \d{2}:\d{2} UTC$/);

  const finance = sheets["Finance summary"].map((row) => row.map((cell) => cell.value));
  assert.deepEqual(finance.slice(3, 6), [["Total income", "1500.5"], ["Total expenses", "0"], ["Net", "1500.5"]]);
  assert.deepEqual(finance[finance.length - 1].slice(0, 3), ["Income", "Sales", "1"]);

  const reminders = sheets.Reminders.map((row) => row.map((cell) => cell.value));
  assert.deepEqual(reminders[0], ["Type", "Name", "Due date", "Status"]);
  assert.ok(reminders.some((row) => row[0] === "Equipment service" && row[1] === "Pump"));

  assert.equal(byHeader(sheets["Crop Fields"], 1).Crops.value, "1", "crops counted per field");
  assert.equal(byHeader(sheets.Equipment, 2)["Service records"].value, "1");
  assert.equal(byHeader(sheets.Equipment, 1)["Service records"].value, "0");
  assert.ok(Object.keys(byHeader(sheets.Equipment, 1)).includes("Total service cost") || sheets.Equipment[0].some((cell) => cell.value === "Total service cost"));
  app.close();
});

test("Export to Excel from a section exports just that section, even when empty", { timeout: 120000 }, async () => {
  const app = await openApp({ tables: sampleTables() });
  await app.go("#/equipment");
  assert.match(app.document.querySelector('[data-action="export-excel"]').textContent, /Export to Excel/);
  const file = await download(app, () => app.document.querySelector('[data-action="export-excel"][data-resource="equipment"]').click());
  assert.match(file.name, /^fieldwise-equipment-\d{4}-\d{2}-\d{2}\.xlsx$/);
  assert.deepEqual(file.book.sheetNames, ["Equipment"]);
  assert.equal(file.book.sheets.Equipment.length, 3);

  await app.go("#/feed-mixtures");
  const empty = await download(app, () => app.document.querySelector('[data-action="export-excel"]').click());
  assert.deepEqual(empty.book.sheetNames, ["Feed Mixtures"]);
  assert.equal(empty.book.sheets["Feed Mixtures"].length, 1, "header row only");
  app.close();
});

test("the sidebar download button exports to Excel too", { timeout: 120000 }, async () => {
  const app = await openApp({ tables: sampleTables() });
  const file = await download(app, () => app.document.querySelector("#sidebar-export").click());
  assert.ok(file && file.name.endsWith(".xlsx"));
  app.close();
});

test("nothing to export: a clear message and no empty file", { timeout: 120000 }, async () => {
  const app = await openApp({ tables: {} });
  const file = await download(app, () => app.document.querySelector("#export-excel").click());
  assert.equal(file, null);
  assert.match(app.toast(), /no records to export/i);
  app.close();
});

test("viewers can export to Excel (it only reads)", { timeout: 120000 }, async () => {
  const app = await openApp({ role: "viewer", tables: sampleTables() });
  const file = await download(app, () => app.document.querySelector("#export-excel").click());
  assert.ok(file && file.book.sheetNames.includes("Equipment"));
  app.close();
});
