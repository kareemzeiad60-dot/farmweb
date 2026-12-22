const test = require("node:test");
const assert = require("node:assert/strict");
const { openLocal } = require("./helpers/local-app.js");

test("the dashboard has no weather, farm summary or welcome banner, and nothing calls a weather service", { timeout: 60000 }, async () => {
  const asked = [];
  const app = await openLocal({ seed: { crops: [{ id: "c1", name: "Wheat", status: "Planned" }] }, extra: {} });
  try {
    app.window.fetch = (url) => { asked.push(String(url)); return Promise.reject(new Error("offline")); };
    app.window.eval("render()");
    await app.sleep(300);
    for (const selector of [".weather-section", ".overview-section", ".dashboard-welcome", ".stat-card-dashboard"]) {
      assert.equal(app.document.querySelector(selector), null, selector);
    }
    for (const heading of [/Farm summary/, /Income and expenses/, /Task progress/]) assert.match(app.text(), heading);
    assert.equal(app.document.querySelectorAll(".dash-count").length, 5);
    assert.match(app.text(), /Recent records/);
    assert.match(app.text(), /Common tasks/);
    assert.equal(asked.filter((url) => /open-meteo/i.test(url)).length, 0);

    await app.go("#/farm-profile");
    assert.doesNotMatch(app.text(), /weather/i);
    assert.equal(app.document.querySelector("#profile-location").required, false, "the address is optional");
    assert.equal(app.errors.length, 0, app.errors.join("\n"));
  } finally { app.close(); }
});

test("the dashboard shows this month's net, open and overdue tasks, and six months of money", { timeout: 60000 }, async () => {
  const month = new Date().toISOString().slice(0, 7);
  const app = await openLocal({ seed: {
    "financial-records": [{ id: "f1", type: "Income", amount: 1000, date: `${month}-01` }, { id: "f2", type: "Expense", amount: "250", date: `${month}-01` }],
    tasks: [{ id: "t1", title: "Late", status: "In progress", dueDate: "2020-01-01" }, { id: "t2", title: "Done", status: "Complete" }],
  } });
  try {
    const kpis = [...app.document.querySelectorAll(".dash-kpi")].map((item) => item.textContent);
    assert.equal(kpis.length, 4);
    assert.match(kpis[0], /750 EGP/);
    assert.match(kpis[1], /11 overdue/);
    assert.equal(app.document.querySelectorAll(".dash-month").length, 6);
    assert.equal(app.document.querySelectorAll(".dash-progress").length, 3);
    assert.equal(app.errors.length, 0, app.errors.join("\n"));
  } finally { app.close(); }
});
