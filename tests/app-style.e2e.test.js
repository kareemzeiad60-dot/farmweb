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
