const test = require("node:test");
const assert = require("node:assert/strict");
const { openLocal } = require("./helpers/local-app.js");

const tasks = Array.from({ length: 250 }, (_, index) => ({
  id: `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`, title: `Task number ${index}`, status: "Not started", priority: "Normal", dueDate: "2026-12-30",
}));
const rows = (app) => app.document.querySelectorAll("tbody tr").length;

test("a long list shows 100 rows at a time, and searching or sorting starts again from the top", { timeout: 60000 }, async () => {
  const app = await openLocal({ seed: { tasks }, hash: "#/tasks" });
  try {
    assert.equal(rows(app), 100);
    assert.match(app.text(), /Showing 100 of 250/);
    app.document.querySelector('[data-action="show-more-records"]').click();
    await app.sleep(200);
    assert.equal(rows(app), 200);
    app.document.querySelector('[data-action="show-more-records"]').click();
    await app.sleep(200);
    assert.equal(rows(app), 250);
    assert.equal(app.document.querySelector('[data-action="show-more-records"]'), null, "nothing left to show");

    const search = app.document.querySelector("#record-search");
    search.value = "number 24";
    search.dispatchEvent(new app.window.Event("input", { bubbles: true }));
    await app.sleep(200);
    assert.equal(rows(app), 11, "Task number 24 and 240-249");
    assert.doesNotMatch(app.text(), /Showing/);
    const cleared = app.document.querySelector("#record-search"); // the list was redrawn, so this is a new input
    cleared.value = "";
    cleared.dispatchEvent(new app.window.Event("input", { bubbles: true }));
    await app.sleep(200);
    assert.equal(rows(app), 100, "back to the first 100");
    assert.equal(app.errors.length, 0, app.errors.join("\n"));
  } finally { app.close(); }
});

test("sorting a list uses its defaults and never crashes on missing list state", { timeout: 60000 }, async () => {
  const numbered = Array.from({ length: 12 }, (_, index) => ({
    id: `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
    title: `Task number ${String(index + 1).padStart(2, "0")}`,
    status: "Not started",
    priority: "Normal",
  }));
  const app = await openLocal({ seed: { tasks: numbered.reverse() }, hash: "#/tasks" });
  try {
    const names = [...app.document.querySelectorAll("tbody tr td:first-child")].map((cell) => cell.textContent.trim());
    assert.deepEqual(names, Array.from({ length: 12 }, (_, index) => `Task number ${String(index + 1).padStart(2, "0")}`));
    app.document.querySelector('[data-sort="title"]').click();
    await app.sleep(200);
    assert.equal(app.errors.length, 0, app.errors.join("\n"));
  } finally { app.close(); }
});

test("tasks show a completion action in the list", { timeout: 60000 }, async () => {
  const task = { id: "task-1", title: "Inspect the barn", status: "In progress", priority: "High", dueDate: "2026-12-30" };
  const app = await openLocal({ seed: { tasks: [task] }, hash: "#/tasks" });
  try {
    const button = app.document.querySelector('[data-action="complete-task"][data-id="task-1"]');
    assert.ok(button, "the task row has a completion button");
    button.click();
    await app.sleep(300);
    assert.match(app.text(), /Complete/);
    assert.equal(app.document.querySelector('[data-action="complete-task"][data-id="task-1"]'), null);
  } finally { app.close(); }
});

test("a short list has no \"show more\" and the Arabic wording works", { timeout: 60000 }, async () => {
  const short = await openLocal({ seed: { tasks: tasks.slice(0, 30) }, hash: "#/tasks" });
  try {
    assert.equal(rows(short), 30);
    assert.equal(short.document.querySelector('[data-action="show-more-records"]'), null);
  } finally { short.close(); }
  const arabic = await openLocal({ seed: { tasks }, hash: "#/tasks", language: "ar" });
  try {
    assert.match(arabic.text(), /عرض 100 من 250/);
    assert.match(arabic.document.querySelector('[data-action="show-more-records"]').textContent, /عرض 100 أخرى/);
  } finally { arabic.close(); }
});

test("the green line follows the chosen summary card, in every list", { timeout: 60000 }, async () => {
  const app = await openLocal({ seed: { tasks: tasks.slice(0, 3) }, hash: "#/tasks" });
  try {
    const selected = () => Array.from(app.document.querySelectorAll(".record-stat-card.is-selected"), (card) => card.dataset.statusGroup);
    for (const route of ["#/tasks", "#/crops", "#/equipment", "#/animals"]) {
      await app.go(route);
      assert.deepEqual(selected(), ["all"], route);
      app.document.querySelector('[data-status-group="attention"]').click();
      await app.sleep(150);
      assert.deepEqual(selected(), ["attention"], route);
      assert.equal(app.document.querySelector(".record-stat-card.is-highlighted"), null);
    }
  } finally { app.close(); }
});
