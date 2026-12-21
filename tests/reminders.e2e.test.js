const test = require("node:test");
const assert = require("node:assert/strict");
const { openLocal } = require("./helpers/local-app.js");

const TODAY = "2026-12-16";
const seed = {
  tasks: [
    { id: "t1", title: "Fix the gate", status: "In progress", dueDate: "2026-12-10" },
    { id: "t2", title: "Order seed", status: "Not started", dueDate: "2026-12-16" },
    { id: "t3", title: "Prune trees", status: "Not started", dueDate: "2026-12-20" },
    { id: "t4", title: "Done already", status: "Complete", dueDate: "2026-12-01" },
    { id: "t5", title: "Far away", status: "Not started", dueDate: "2027-03-01" },
  ],
  equipment: [
    { id: "e1", name: "Tractor A", status: "Active", warrantyExpiry: "2026-12-31" },
    { id: "e2", name: "Pump B", status: "Retired", warrantyExpiry: "2026-12-20" },
  ],
  "equipment-services": [{ id: "s1", equipment: "e1", serviceDate: "2026-12-18", status: "Scheduled" }],
  crops: [
    { id: "c1", name: "Tomatoes", status: "Growing", harvestDate: "2026-12-19" },
    { id: "c2", name: "Wheat", status: "Harvested", harvestDate: "2026-12-17" },
  ],
  "planting-seasons": [{ id: "p1", name: "Winter", startDate: "2026-12-22", endDate: "2027-03-01" }],
};

test("collectReminders lists what is overdue or close, most urgent first", { timeout: 60000 }, async () => {
  const app = await openLocal({ seed });
  try {
    const list = app.window.eval(`collectReminders("${TODAY}", 7).map((item) => [item.kind, item.name, item.days, item.level])`);
    assert.deepEqual(Array.from(list, (item) => Array.from(item)), [
      ["task", "Fix the gate", -6, "overdue"],
      ["task", "Order seed", 0, "today"],
      ["service", "Tractor A", 2, "soon"],
      ["harvest", "Tomatoes", 3, "soon"],
      ["task", "Prune trees", 4, "soon"],
      ["season", "Winter", 6, "soon"],
      ["warranty", "Tractor A", 15, "soon"], // warranties are always watched 60 days ahead; a retired machine is left out
    ]);
    // A shorter look-ahead drops the season but keeps the warranty
    const wide = app.window.eval(`collectReminders("${TODAY}", 3).map((item) => item.kind + ":" + item.name)`);
    assert.ok(Array.from(wide).includes("warranty:Tractor A"));
    assert.ok(!Array.from(wide).includes("season:Winter"));
  } finally { app.close(); }
});

test("the bell shows the count, the page groups the reminders and the look-ahead can be changed", { timeout: 60000 }, async () => {
  const app = await openLocal({ seed });
  try {
    const badge = app.document.querySelector("#reminders-badge");
    assert.equal(badge.hidden, false);
    assert.ok(Number(badge.textContent) >= 1);
    await app.go("#/reminders");
    assert.match(app.text(), /Reminders/);
    assert.match(app.text(), /Fix the gate/);
    assert.match(app.text(), /Overdue by \d+ days/);
    assert.doesNotMatch(app.text(), /Done already/);
    const link = app.document.querySelector(".reminder-item a").getAttribute("href");
    assert.match(link, /^#\/tasks\/edit\/t1$/);

    const select = app.document.querySelector("#reminder-lead");
    const before = app.document.querySelectorAll(".reminder-item").length;
    select.value = "30";
    select.dispatchEvent(new app.window.Event("change", { bubbles: true }));
    await app.sleep(200);
    assert.ok(app.document.querySelectorAll(".reminder-item").length >= before);
    assert.equal(app.window.eval("reminderSettings().leadDays"), 30);
    assert.equal(app.errors.length, 0, app.errors.join("\n"));
  } finally { app.close(); }
});

test("a task reminder can be marked complete and disappears from reminders", { timeout: 60000 }, async () => {
  const app = await openLocal({ seed });
  try {
    await app.go("#/reminders");
    const button = [...app.document.querySelectorAll("[data-action='complete-task']")]
      .find((item) => item.dataset.id === "t1");
    assert.ok(button, "the overdue task reminder has a completion button");
    button.click();
    await app.sleep(300);
    assert.doesNotMatch(app.text(), /Fix the gate/);
    assert.equal(app.document.querySelector("[data-action='complete-task'][data-id='t1']"), null);
  } finally { app.close(); }
});

test("the dashboard has no reminders card; the reminders page has complete and delete actions", { timeout: 60000 }, async () => {
  const app = await openLocal({ seed });
  try {
    assert.equal(app.document.querySelector(".reminders-card"), null, "the dashboard has no reminders card");
    assert.equal(app.document.querySelector("[data-action='complete-task']"), null, "and no reminder buttons");
    assert.ok(app.document.querySelector("#reminders-badge").textContent, "the bell still counts them");

    await app.go("#/reminders");
    const harvestComplete = app.document.querySelector("[data-action='complete-harvest'][data-id='c1']");
    const harvestDelete = app.document.querySelector("[data-action='delete-reminder'][data-resource='crops'][data-id='c1']");
    assert.ok(harvestComplete, "harvest reminder has a mark-complete button");
    assert.ok(harvestDelete, "harvest reminder has a delete button");
  } finally { app.close(); }
});

test("a browser notification is shown once a day when it is switched on", { timeout: 60000 }, async () => {
  const shown = [];
  function FakeNotification(title, options) { shown.push({ title, options }); }
  FakeNotification.permission = "granted";
  FakeNotification.requestPermission = async () => "granted";
  const app = await openLocal({ seed, extra: { Notification: FakeNotification } });
  try {
    app.window.eval("saveReminderSettings({ browser: true })");
    app.window.eval("maybeNotifyReminders(); maybeNotifyReminders();");
    assert.equal(shown.length, 1);
    assert.match(shown[0].options.body, /overdue|due today/);
  } finally { app.close(); }
});

test("an empty farm says it is all caught up and the bell stays hidden", { timeout: 60000 }, async () => {
  const app = await openLocal({});
  try {
    assert.equal(app.document.querySelector("#reminders-badge").hidden, true);
    await app.go("#/reminders");
    assert.match(app.text(), /all caught up/);
  } finally { app.close(); }
});

test("the plan reminder has no delete button, because it is not a record", { timeout: 60000 }, async () => {
  const { openApp, FARM } = require("./helpers/fake-app.js");
  const inDays = (days) => new Date(Date.now() + days * 864e5).toISOString();
  const app = await openApp({ plan: "pro", planExpiresAt: inDays(5), localhost: true, tables: {
    crop_fields: [], crops: [{ farm_id: FARM, extra: {}, created_at: "2026-11-16T19:00:12Z", updated_at: "2026-11-16T19:00:12Z", id: "5d7492ff-3d07-4d1e-b130-46328f7be173", name: "Tomatoes", variety: "", type: "Vegetable", status: "Growing", field_id: null, planted_date: "2026-11-16", harvest_date: inDays(3).slice(0, 10), planting_season_id: null, related_record: "", notes: "" }] } });
  try {
    await app.go("#/reminders");
    await app.sleep(300);
    const items = [...app.document.querySelectorAll(".reminder-item")];
    const plan = items.find((item) => /Paid plan ends/.test(item.textContent));
    const crop = items.find((item) => /Tomatoes/.test(item.textContent));
    assert.ok(plan && crop, "both reminders are listed");
    assert.equal(plan.querySelector(".reminder-delete"), null, "nothing to delete for the plan");
    assert.ok(crop.querySelector(".reminder-delete"), "a crop can still be deleted from its reminder");
    assert.ok(crop.querySelector("[data-action='complete-harvest']"));
  } finally { app.close(); }
});
