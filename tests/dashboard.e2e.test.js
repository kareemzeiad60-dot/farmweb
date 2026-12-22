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
    assert.match(app.text(), /Recent records/);
    assert.match(app.text(), /Common tasks/);
    assert.equal(asked.filter((url) => /open-meteo/i.test(url)).length, 0);

    await app.go("#/farm-profile");
    assert.doesNotMatch(app.text(), /weather/i);
    assert.equal(app.document.querySelector("#profile-location").required, false, "the address is optional");
    assert.equal(app.errors.length, 0, app.errors.join("\n"));
  } finally { app.close(); }
});
