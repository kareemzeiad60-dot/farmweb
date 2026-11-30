const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { openApp } = require("./helpers/fake-app.js");

const root = path.join(__dirname, "..");

test("the app loads the Vercel-style layer after app.css and tailwind.css", () => {
  const html = fs.readFileSync(path.join(root, "app.html"), "utf8");
  const order = ["styles/app.css", "styles/tailwind.css", "styles/vercel.css"].map((file) => html.indexOf(`href="${file}"`));
  assert.ok(order.every((position) => position > -1), "all three stylesheets are linked");
  assert.deepEqual([...order].sort((a, b) => a - b), order, "vercel.css comes last so it can override");
});

test("the style layer respects reduced motion and uses no outside hosts", () => {
  const css = fs.readFileSync(path.join(root, "styles", "vercel.css"), "utf8");
  assert.match(css, /prefers-reduced-motion: reduce/);
  assert.doesNotMatch(css, /https?:\/\//, "no external fonts or images");
  assert.doesNotMatch(css, /@import/);
});

test("the page entrance animation plays on route changes, not on data refreshes", { timeout: 120000 }, async () => {
  const app = await openApp({ tables: { crops: [] } });
  const main = app.document.querySelector("#main-content");
  await app.go("#/crops");
  assert.ok(main.classList.contains("page-enter"), "route change adds page-enter");

  main.classList.remove("page-enter");
  app.window.eval("render()"); // same route again, like a weather refresh or a data load
  assert.ok(!main.classList.contains("page-enter"), "re-render of the same route does not replay the animation");

  await app.go("#/equipment");
  assert.ok(main.classList.contains("page-enter"), "next route plays it again");
  app.close();
});

test("count-up: stat numbers get an animation overlay but keep their real text", { timeout: 120000 }, async () => {
  const app = await openApp({ tables: { crops: [], farm_workers: [] } });
  // jsdom has no CSS.registerProperty, so the animation is off by default and the page is plain text.
  await app.go("#/crops");
  await app.go("#/");
  assert.equal(app.document.querySelectorAll(".vc-count").length, 0, "off where CSS cannot animate the counter");

  // Pretend the browser supports it.
  app.window.CSS = { registerProperty() {} };
  const before = [...app.document.querySelectorAll(".stat-card-dashboard .stat-value")].map((element) => element.textContent.trim());
  await app.go("#/crops");
  await app.go("#/");
  const animated = [...app.document.querySelectorAll(".vc-count")];
  assert.ok(animated.length >= 6, `dashboard stat numbers are animated (${animated.length})`);
  for (const element of animated) {
    assert.match(element.textContent.trim(), /^\d+$/);
    assert.equal(element.style.getPropertyValue("--vc-to"), element.textContent.trim(), "animation ends on the real number");
  }
  const after = [...app.document.querySelectorAll(".stat-card-dashboard .stat-value")].map((element) => element.textContent.trim());
  assert.deepEqual(after, before, "the numbers in the page text never change");

  // Same route again (a data refresh): no replay.
  app.document.querySelectorAll(".vc-count").forEach((element) => element.classList.remove("vc-count"));
  app.window.eval("render()");
  assert.equal(app.document.querySelectorAll(".vc-count").length, 0);

  // List summary cards count up too.
  await app.go("#/equipment");
  assert.ok(app.document.querySelectorAll(".record-stat-copy strong.vc-count").length >= 3);
  app.close();
});

test("count-up is skipped for reduced motion and for formatted values", () => {
  const source = fs.readFileSync(path.join(root, "src", "ui", "count-up.js"), "utf8");
  const run = ({ reduce, html }) => {
    const { JSDOM } = require("jsdom");
    const { window } = new JSDOM(`<div id="c">${html}</div>`, { runScripts: "outside-only" });
    window.CSS = { registerProperty() {} };
    window.matchMedia = () => ({ matches: reduce });
    window.eval(`${source}; window.animateCounts = animateCounts;`);
    window.animateCounts(window.document.getElementById("c"));
    const count = window.document.querySelectorAll(".vc-count").length;
    window.close();
    return count;
  };
  const cards = '<div class="stat-card-dashboard"><strong class="stat-value">12</strong></div><div class="stat-card-dashboard"><strong class="stat-value">1,250.50 EGP</strong></div><div class="stat-card-dashboard"><strong class="stat-value">0</strong></div>';
  assert.equal(run({ reduce: false, html: cards }), 2, "integers only (12 and 0)");
  assert.equal(run({ reduce: true, html: cards }), 0, "nothing when reduced motion is requested");
});

test("the count-up CSS falls back to the plain number", () => {
  const css = fs.readFileSync(path.join(root, "styles", "vercel.css"), "utf8");
  assert.match(css, /@property --vc-num/);
  assert.match(css, /--vc-num: var\(--vc-to/, "resting value is the real number, so a failed animation still shows it");
  assert.match(css, /@keyframes vc-count \{ from \{ --vc-num: 0; \} \}/, "only the start is animated");
  assert.match(css, /\.vc-count::after \{ content: none; \}/, "overlay removed for reduced motion");
});
