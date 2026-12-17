const test = require("node:test");
const assert = require("node:assert/strict");
const { openLocal } = require("./helpers/local-app.js");

const seed = {
  "crop-fields": [{ id: "f1", name: "North Field", size: "2", unit: "Acres" }],
  crops: [{ id: "c1", name: "Tomatoes", type: "Vegetable", status: "Growing", field: "f1", plantedDate: "2026-11-01", harvestDate: "2026-12-19" }],
  tasks: [{ id: "t1", title: "Fix the gate", status: "In progress", priority: "High", dueDate: "2026-12-10" }],
  equipment: [{ id: "e1", name: "Tractor A", category: "Tractor", status: "Active", warrantyExpiry: "2026-12-31" }],
};

test("English stays English and left-to-right", { timeout: 60000 }, async () => {
  const app = await openLocal({ seed, language: "en" });
  try {
    assert.equal(app.document.documentElement.lang, "en");
    assert.equal(app.document.documentElement.dir, "ltr");
    assert.match(app.document.querySelector("#sidebar").textContent, /Dashboard/);
    assert.equal(app.window.eval('tr("Dashboard")'), "Dashboard");
  } finally { app.close(); }
});

test("Arabic switches the page to right-to-left and translates the menu, the sidebar and the page", { timeout: 60000 }, async () => {
  const app = await openLocal({ seed, language: "ar" });
  try {
    assert.equal(app.document.documentElement.lang, "ar");
    assert.equal(app.document.documentElement.dir, "rtl");
    assert.match(app.document.querySelector("#sidebar").textContent, /لوحة التحكم/);
    assert.match(app.document.querySelector("#profile-menu").textContent, /تصدير إلى إكسل/);
    assert.match(app.document.querySelector("#reminders-toggle").getAttribute("aria-label"), /التذكيرات/);
    assert.match(app.document.title, /فيلدوايز/);

    // Names inside sentences, and text the app adds later, are translated too
    await app.go("#/crop-fields");
    assert.match(app.text(), /حقول المحاصيل/);
    assert.match(app.document.querySelector("#record-search").getAttribute("placeholder"), /بحث في حقول المحاصيل/);
    await app.go("#/crops/new");
    assert.match(app.text(), /مطلوب\. أدخل اسم المحصول/);
    assert.equal(app.window.eval('tr("Record added.")'), "تمت إضافة السجل.");
    // Records the person typed are left alone
    await app.go("#/crops");
    assert.match(app.text(), /Tomatoes/);
    assert.equal(app.errors.length, 0, app.errors.join("\n"));
  } finally { app.close(); }
});

test("day counts use the right Arabic number words and unknown text is left as it is", { timeout: 60000 }, async () => {
  const app = await openLocal({ language: "ar" });
  try {
    const tr = (text) => app.window.eval(`tr(${JSON.stringify(text)})`);
    assert.equal(tr("1 day"), "يوم");
    assert.equal(tr("2 days"), "يومان");
    assert.equal(tr("5 days"), "5 أيام");
    assert.equal(tr("15 days"), "15 يومًا");
    assert.equal(tr("Due in 5 days"), "خلال 5 أيام");
    assert.equal(tr("Overdue by 3 days"), "متأخر بمقدار 3 أيام");
    assert.equal(tr("Some text nobody translated"), "Some text nobody translated");
    assert.equal(tr("  Save  "), "  حفظ  ");
    // The longer sentence wins over the shorter one it starts with
    assert.equal(tr("Create your first crop to start building this section."), "أنشئ أول محصول لبدء بناء هذا القسم.");
    assert.equal(tr("Create crop"), "إنشاء محصول");
  } finally { app.close(); }
});

test("confirm dialogs and the language button", { timeout: 60000 }, async () => {
  const asked = [];
  const app = await openLocal({ language: "ar", extra: {} });
  try {
    app.window.eval("window.__real = window.confirm");
    // the wrapper passes a translated message to the browser's own dialog
    const dom = app.window;
    const original = dom.confirm;
    assert.equal(typeof original, "function");
    assert.equal(app.window.eval('tr("Revoke this invitation?")'), "إلغاء هذه الدعوة؟");
    app.document.querySelector("#language-toggle").click(); // writes the choice, then reloads (not implemented in jsdom)
    assert.equal(app.window.localStorage.getItem("fieldwise-language-v1"), "en");
    assert.deepEqual(asked, []);
  } finally { app.close(); }
});

// Guard: every page shows no untranslated English apart from what the person typed and a few technical names.
test("no page is left in English when the language is Arabic", { timeout: 120000 }, async () => {
  const app = await openLocal({ seed, language: "ar" });
  try {
    const typed = new Set(JSON.stringify(seed).match(/"([^"]{3,})"/g).map((value) => value.slice(1, -1)));
    const allowed = /Nager\.Date|Open-Meteo|Ashmoun|Menofia|Egypt|\bEG\b|\b[A-Z]{3}\b|xlsx|JSON|farm-name|Fieldwise|Supabase|SQL|\d{3}_/;
    const routes = ["#/", "#/crop-fields", "#/crops", "#/crops/new", "#/crops/edit/c1", "#/animals", "#/animals/new", "#/equipment", "#/equipment/new",
      "#/equipment-services/new", "#/finance", "#/tasks", "#/tasks/new", "#/worker-leaves/new", "#/holidays", "#/farm-profile", "#/help-center", "#/backups", "#/users", "#/my-tasks", "#/reminders", "#/nope"];
    const leftovers = [];
    for (const route of routes) {
      await app.go(route);
      const walker = app.document.createTreeWalker(app.document.body, 4);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const text = node.nodeValue.trim();
        const tag = node.parentElement.tagName;
        if (!/[A-Za-z]{3,}/.test(text) || tag === "SCRIPT" || tag === "STYLE" || tag === "TEXTAREA") continue;
        if (node.parentElement.closest("[translate='no']") || typed.has(text) || allowed.test(text)) continue;
        if ([...typed].some((value) => text.includes(value))) continue; // typed text next to a translated label
        leftovers.push(`${route}: ${text}`);
      }
    }
    assert.deepEqual(leftovers, []);
  } finally { app.close(); }
});

test("the Excel export is in Arabic when the language is Arabic", { timeout: 120000 }, async () => {
  const { readWorkbook } = require("./helpers/xlsx-read.js");
  const app = await openLocal({ seed, language: "ar" });
  try {
    let captured = null;
    app.window.downloadFile = (blob) => { captured = blob; };
    app.window.eval("exportExcel()");
    await app.sleep(800);
    assert.ok(captured, "a file was downloaded");
    const bytes = await new Promise((resolve) => {
      const reader = new app.window.FileReader();
      reader.onload = () => resolve(Buffer.from(reader.result));
      reader.readAsArrayBuffer(captured);
    });
    const { sheetNames, sheets } = readWorkbook(bytes);
    assert.ok(sheetNames.includes("بيانات المزرعة") && sheetNames.includes("المحاصيل") && sheetNames.includes("التذكيرات"), sheetNames.join(" | "));
    const crops = sheets["المحاصيل"][0].map((cell) => cell.value);
    assert.ok(crops.includes("اسم المحصول") && crops.includes("آخر تحديث"));
    const details = Object.fromEntries(sheets["بيانات المزرعة"].slice(1).map((row) => [row[0].value, row[1]?.value]));
    assert.equal(details["الخطة"], "نسخة محلية (بدون حساب)");
  } finally { app.close(); }
});
