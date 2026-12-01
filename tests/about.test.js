const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const { JSDOM } = require("jsdom");

const root = path.join(__dirname, "..");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Loads the page markup and runs about.js with a given config, independent of src/config/site.js.
function loadWithSite(site) {
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  const { window } = new JSDOM(html, { runScripts: "outside-only", url: "file:///index.html" });
  window.FIELDWISE_SITE = site;
  window.eval(fs.readFileSync(path.join(root, "src", "about.js"), "utf8"));
  return window;
}

async function openAbout(site) {
  const dom = await JSDOM.fromFile(path.join(root, "index.html"), {
    runScripts: "dangerously", resources: "usable",
    beforeParse(window) { if (site) window.__site = site; },
  });
  await sleep(400);
  return dom.window;
}

test("about page has every section and working in-page links", async () => {
  const window = await openAbout();
  const { document } = window;
  for (const id of ["about", "plans", "privacy", "terms", "contact"]) {
    assert.ok(document.getElementById(id), `section #${id}`);
    assert.ok(document.querySelector(`.site-nav a[href="#${id}"]`), `nav link to #${id}`);
  }
  assert.ok(document.querySelector('a[href="app.html?mode=signup"]'), "Get started opens the sign-up form");
  assert.ok(document.querySelector('a[href="app.html"]'), "Sign in opens the app");
  assert.ok(fs.existsSync(path.join(root, "app.html")));
  window.close();
});

test("plans, date and year are filled from the site config", () => {
  const window = loadWithSite({
    lastUpdated: "2026-11-28",
    plans: [
      { name: "Free", price: "Free", note: "No payment required", status: "Available now", features: ["A", "B"], cta: { label: "Open Fieldwise", href: "app.html" } },
      { name: "Paid plans", price: "Later", status: "Planned", features: ["C"] },
    ],
  });
  const { document } = window;
  const plans = [...document.querySelectorAll("#plan-grid .plan")];
  assert.equal(plans.length, 2);
  assert.match(plans[0].textContent, /Free/);
  assert.match(plans[0].textContent, /No payment required/);
  assert.equal(plans[0].querySelectorAll("li").length, 2);
  assert.equal(plans[0].querySelector("a").getAttribute("href"), "app.html");
  assert.equal(plans[1].querySelector("a"), null);
  assert.match(document.querySelector('[data-site="lastUpdated"]').textContent, /28 November 2026|November 28, 2026/);
  assert.equal(document.querySelector("#year").textContent, String(new Date().getFullYear()));
  window.close();
});

test("the shipped site config has at least one plan and a valid date", async () => {
  const window = await openAbout();
  const site = window.FIELDWISE_SITE;
  assert.ok(site.plans.length >= 1);
  assert.equal(document_plan_count(window), site.plans.length);
  assert.ok(!Number.isNaN(new Date(`${site.lastUpdated}T00:00:00`).getTime()));
  window.close();
});
function document_plan_count(window) { return window.document.querySelectorAll("#plan-grid .plan").length; }

test("without contact details the page does not show an empty email", () => {
  const window = loadWithSite({ operatorName: "", contactEmail: "", lastUpdated: "2026-11-28", plans: [] });
  const { document } = window;
  assert.equal(document.querySelector("[data-contact-email]").hidden, true);
  assert.equal(document.querySelector("[data-no-contact]").hidden, false);
  assert.equal(document.querySelectorAll('[data-site="operatorName"]')[0].textContent, "the operator of this site");
  window.close();
});

test("operator name and contact email show once configured", async () => {
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  const dom = new JSDOM(html, { runScripts: "outside-only", url: "file:///index.html" });
  const { window } = dom;
  window.FIELDWISE_SITE = { operatorName: "Green Valley Farms", contactEmail: "hello@example.com", lastUpdated: "2026-11-28", plans: [] };
  window.eval(fs.readFileSync(path.join(root, "src", "about.js"), "utf8"));
  const { document } = window;
  assert.equal(document.querySelector('[data-site="operatorName"]').textContent, "Green Valley Farms");
  const link = document.querySelector("#contact-link");
  assert.equal(link.getAttribute("href"), "mailto:hello@example.com");
  assert.equal(document.querySelector("[data-contact-email]").hidden, false);
  window.close();
});

test("privacy policy names every outside service the app really contacts", () => {
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  const sources = fs.readdirSync(path.join(root, "src"), { recursive: true })
    .filter((file) => file.endsWith(".js")).map((file) => fs.readFileSync(path.join(root, "src", file), "utf8")).join("\n")
    + fs.readFileSync(path.join(root, "app.html"), "utf8");
  const hosts = {
    "supabase.co": "Supabase", "open-meteo.com": "Open-Meteo", "date.nager.at": "Nager.Date", "cdn.jsdelivr.net": "jsDelivr",
  };
  for (const [host, name] of Object.entries(hosts)) {
    assert.ok(sources.includes(host), `${host} is used by the app`);
    assert.ok(html.includes(name), `privacy policy mentions ${name}`);
  }
  // Any host the app contacts must be on the list above.
  // XML namespace identifiers inside the .xlsx writer look like URLs but are never requested.
  const namespaceIdentifiers = new Set(["schemas.openxmlformats.org"]);
  const found = new Set([...sources.matchAll(/https?:\/\/([a-z0-9.-]+)/gi)].map((match) => match[1].toLowerCase()).filter((host) => !namespaceIdentifiers.has(host)));
  for (const host of found) {
    assert.ok(Object.keys(hosts).some((known) => host === known || host.endsWith(`.${known}`)), `unlisted external host: ${host}`);
  }
});

test("the app links to the policies", () => {
  const app = fs.readFileSync(path.join(root, "app.html"), "utf8");
  assert.match(app, /href="index\.html#terms"/);
  assert.match(app, /href="index\.html#privacy"/);
  const nav = fs.readFileSync(path.join(root, "src", "ui", "navigation.js"), "utf8");
  assert.match(nav, /href="index\.html"/);
});

test("the policy headings become an 'On this page' menu", async () => {
  const window = await openAbout();
  const { document } = window;
  const headings = document.querySelectorAll("section.doc h3");
  const links = document.querySelectorAll("#toc a");
  assert.equal(headings.length, 20, "10 privacy + 10 terms sections");
  assert.equal(links.length, headings.length);
  assert.equal(document.querySelectorAll("#toc h4").length, 2);
  for (const link of links) assert.ok(document.querySelector(link.getAttribute("href")), `target for ${link.textContent}`);
  assert.equal(new Set([...headings].map((heading) => heading.id)).size, headings.length, "unique heading ids");
  window.close();
});

test("content is visible without scroll observers (old browsers, no animation support)", async () => {
  const window = await openAbout();
  const { document } = window;
  const hidden = [...document.querySelectorAll(".reveal")].filter((element) => !element.classList.contains("in"));
  assert.equal(hidden.length, 0, "every .reveal element is revealed when IntersectionObserver is missing");
  window.close();
});

test("animations are CSS/JS only, respect reduced motion and use no outside hosts", () => {
  const css = fs.readFileSync(path.join(root, "styles", "about.css"), "utf8");
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  assert.match(css, /prefers-reduced-motion: reduce/);
  assert.match(css, /prefers-color-scheme: light/);
  assert.match(css, /\.reveal-fallback/);
  assert.doesNotMatch(css + html, /https?:\/\//, "no external URLs (fonts, scripts, images) in the page");
});

test("the site root is the landing page and the app lives at app.html", () => {
  const landing = fs.readFileSync(path.join(root, "index.html"), "utf8");
  assert.match(landing, /id="about"/);
  assert.doesNotMatch(landing, /id="app-shell"/);
  const app = fs.readFileSync(path.join(root, "app.html"), "utf8");
  assert.match(app, /id="app-shell"/);
  const oldAbout = fs.readFileSync(path.join(root, "about.html"), "utf8");
  assert.match(oldAbout, /url=index\.html/, "old about.html links still work");
});

test("sign-in e-mail links that land on the root are passed to the app", () => {
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  const { window } = new JSDOM(html, { runScripts: "outside-only", url: "https://x.test/" });
  window.FIELDWISE_SITE = { plans: [] };
  window.eval(fs.readFileSync(path.join(root, "src", "about.js"), "utf8"));
  const { callbackTarget } = window.FIELDWISE_LANDING;
  assert.equal(callbackTarget("", "#access_token=abc&refresh_token=r&type=signup"), "app.html#access_token=abc&refresh_token=r&type=signup");
  assert.equal(callbackTarget("?code=123", ""), "app.html?code=123");
  assert.equal(callbackTarget("?token_hash=h&type=invite", ""), "app.html?token_hash=h&type=invite");
  assert.equal(callbackTarget("", "#error=access_denied&error_description=expired"), "app.html#error=access_denied&error_description=expired");
  assert.equal(callbackTarget("", "#privacy"), null);
  assert.equal(callbackTarget("", "#terms-acceptance"), null);
  assert.equal(callbackTarget("?mode=signup", ""), null);
  assert.equal(callbackTarget("", ""), null);
  window.close();
});

test("signed-in visitors see Dashboard buttons, signed-out visitors see Sign in / Get started", () => {
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  const script = fs.readFileSync(path.join(root, "src", "about.js"), "utf8");
  const run = (storage) => {
    const { window } = new JSDOM(html, { runScripts: "outside-only", url: "https://x.test/" });
    window.FIELDWISE_SITE = { plans: [] };
    if (storage) window.localStorage.setItem(storage.key, JSON.stringify(storage.value));
    window.eval(script);
    const visible = (selector) => [...window.document.querySelectorAll(selector)].filter((element) => !element.hidden).length;
    const result = { signedInButtons: visible('[data-auth="in"]'), signedOutButtons: visible('[data-auth="out"]') };
    window.close();
    return result;
  };
  assert.deepEqual(run(null), { signedInButtons: 0, signedOutButtons: 4 });
  assert.deepEqual(run({ key: "sb-abcdefgh-auth-token", value: { access_token: "a", refresh_token: "r", expires_at: 1 } }), { signedInButtons: 2, signedOutButtons: 0 });
  assert.deepEqual(run({ key: "unrelated", value: { refresh_token: "r" } }), { signedInButtons: 0, signedOutButtons: 4 });
});
