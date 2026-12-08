const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const { JSDOM, ResourceLoader, VirtualConsole } = require("jsdom");

const root = path.join(__dirname, "..");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
// An empty Supabase config switches the app to local mode.
class Loader extends ResourceLoader {
  fetch(url, options) {
    if (url.endsWith("supabase-config.js")) return Promise.resolve(Buffer.from("window.FIELDWISE_SUPABASE_CONFIG = {};"));
    // The page is served from http://localhost so that localStorage works; read its files from disk.
    if (url.startsWith("http://localhost/")) return Promise.resolve(fs.readFileSync(path.join(root, new URL(url).pathname)));
    return Promise.resolve(Buffer.from(""));
  }
}

// Local mode (no Supabase): the app keeps everything in this browser.
async function openLocal(seed) {
  const errors = [];
  const virtualConsole = new VirtualConsole();
  virtualConsole.on("jsdomError", (error) => errors.push(error.message));
  const dom = await JSDOM.fromFile(path.join(root, "app.html"), {
    url: "http://localhost/app.html", runScripts: "dangerously", resources: new Loader(), pretendToBeVisual: true, virtualConsole,
    beforeParse(window) {
      window.fetch = () => Promise.reject(new Error("offline"));
      window.scrollTo = () => {};
      window.confirm = () => true;
      if (seed) window.localStorage.setItem("fieldwise-data-v1", JSON.stringify(seed));
    },
  });
  await sleep(800);
  return { window: dom.window, document: dom.window.document, errors, sleep, close: () => dom.window.close(), text: () => dom.window.document.querySelector("#main-content").textContent.replace(/\s+/g, " ") };
}
const seed = { crops: [{ id: "c1", name: "Wheat", type: "Cereal", status: "Planned" }] };

test("local mode says where the data lives and reminds the user to keep a backup file", { timeout: 60000 }, async () => {
  const app = await openLocal(seed);
  try {
    assert.match(app.document.querySelector("#topbar-context").textContent, /Saved in this browser/);
    assert.match(app.text(), /KEEP A SAFE COPY/);
    assert.match(app.text(), /not downloaded a backup file yet/);

    let captured = null;
    app.window.downloadFile = (blob, name) => { captured = name; };
    app.document.querySelector('[data-action="export-all"]').click();
    await app.sleep(300);
    assert.match(captured, /^fieldwise-backup-.*\.json$/);
    assert.doesNotMatch(app.text(), /KEEP A SAFE COPY/);

    app.window.location.hash = "#/backups";
    await app.sleep(400);
    assert.match(app.text(), /Your records are stored in this browser/);
    assert.doesNotMatch(app.text(), /Latest backup file you downloaded Never/);
    assert.equal(app.errors.length, 0, app.errors.join("\n"));
  } finally { app.close(); }
});

test("\"Remind me later\" hides the reminder, and an empty farm is never nagged", { timeout: 60000 }, async () => {
  const app = await openLocal(seed);
  try {
    app.document.querySelector('[data-action="snooze-backup-reminder"]').click();
    await app.sleep(200);
    assert.doesNotMatch(app.text(), /KEEP A SAFE COPY/);
  } finally { app.close(); }
  const empty = await openLocal(null);
  try { assert.doesNotMatch(empty.text(), /KEEP A SAFE COPY/); } finally { empty.close(); }
});

test("saving a change updates the status in the top bar", { timeout: 60000 }, async () => {
  const app = await openLocal(seed);
  try {
    await app.window.eval('commit({ ...store, crops: [...store.crops, { id: "c2", name: "Corn" }] }, [])');
    assert.match(app.document.querySelector("#topbar-context").textContent, /Saved in this browser · \d/);
    assert.deepEqual(JSON.parse(app.window.localStorage.getItem("fieldwise-data-v1")).crops.map((crop) => crop.id), ["c1", "c2"]);
  } finally { app.close(); }
});
