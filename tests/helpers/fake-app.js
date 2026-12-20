// Opens the real app in jsdom against a fake Supabase client backed by in-memory tables.
const path = require("node:path");
const fs = require("node:fs");
const { JSDOM, ResourceLoader, VirtualConsole } = require("jsdom");

const root = path.join(__dirname, "..", "..");
const FARM = "11111111-1111-4111-8111-111111111111";
const USER = "22222222-2222-4222-8222-222222222222";
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

class Loader extends ResourceLoader {
  fetch(url, options) {
    // With localhost: true the page is served from http://localhost so that localStorage works.
    if (url.startsWith("http://localhost/")) return Promise.resolve(fs.readFileSync(path.join(root, new URL(url).pathname)));
    return url.startsWith("http") ? Promise.resolve(Buffer.from("")) : super.fetch(url, options);
  }
}

// tables: { tableName: rows[] }. missingTables: names that answer like a table that does not exist.
// plan: "pro" (records in the account, the default here) or "free" (records stay in the browser). storage: localStorage items to start with.
async function openApp({ role = "owner", tables = {}, missingTables = [], plan = "pro", planExpiresAt = null, localhost = false, search = "", storage = {}, checkout = async () => ({ data: { checkoutUrl: "https://pay.test/checkout" }, error: null }) } = {}) {
  const calls = [];
  const now = "2026-11-16T19:00:12Z";
  const data = {
    farm_profiles: [{ id: USER, farm_id: FARM, farm_name: "Fake Farm" }],
    farms: [{ id: FARM, name: "Fake Farm", country_code: "EG", country_name: "Egypt", region_code: "EG-GH", region_name: "x", location_name: "x", latitude: 30.7, longitude: 31, created_by: USER, created_at: now, plan, plan_expires_at: planExpiresAt }],
    farm_members: [{ role }],
    ...tables,
  };
  const missing = (table) => ({ code: "PGRST205", message: `Could not find the table 'public.${table}' in the schema cache` });

  const client = {
    auth: {
      onAuthStateChange() {},
      getSession: async () => ({ data: { session: { user: { id: USER, email: "me@x.test", user_metadata: {} } } }, error: null }),
      signOut: async () => ({ error: null }),
    },
    // checkout: what create-checkout answers ({ data, error }); set per test through the checkout option
    functions: { invoke: async (name, options) => { calls.push({ op: "invoke", name, body: options?.body }); return checkout(name, options); } },
    rpc: async (name, args) => { calls.push({ op: "rpc", name, args }); return { data: name === "my_pending_invitations" ? [] : null, error: null }; },
    from(table) {
      const query = { filters: {}, mode: "select" };
      const builder = {
        select() { return builder; }, order() { return builder; }, range() { return builder; }, limit() { return builder; },
        eq(column, value) { query.filters[column] = value; return builder; },
        maybeSingle() {
          const rows = (data[table] || []).filter((row) => Object.entries(query.filters).every(([key, value]) => !(key in row) || row[key] === value));
          return Promise.resolve({ data: rows[0] || null, error: null });
        },
        single() { return builder.maybeSingle(); },
        upsert(rows, options) {
          calls.push({ op: "upsert", table, rows: [].concat(rows), options });
          return Promise.resolve({ error: missingTables.includes(table) ? missing(table) : null });
        },
        insert(rows) {
          calls.push({ op: "insert", table, rows: [].concat(rows) });
          if (missingTables.includes(table)) return Promise.resolve({ error: missing(table) });
          data[table] = [...(data[table] || []), ...[].concat(rows).map((row) => ({ id: `${table}-${(data[table] || []).length + 1}`, created_at: new Date().toISOString(), ...row }))];
          return Promise.resolve({ error: null });
        },
        delete() { query.mode = "delete"; return builder; },
        then(resolve, reject) {
          if (missingTables.includes(table)) return Promise.resolve({ data: null, error: missing(table) }).then(resolve, reject);
          if (query.mode === "delete") {
            calls.push({ op: "delete", table, filters: { ...query.filters } });
            return Promise.resolve({ error: null }).then(resolve, reject);
          }
          calls.push({ op: "select", table });
          const rows = (data[table] || []).filter((row) => Object.entries(query.filters).every(([key, value]) => !(key in row) || row[key] === value));
          return Promise.resolve({ data: rows, error: null }).then(resolve, reject);
        },
      };
      return builder;
    },
  };

  const errors = [];
  const virtualConsole = new VirtualConsole();
  virtualConsole.on("jsdomError", (error) => errors.push(error.message));
  const dom = await JSDOM.fromFile(path.join(root, "app.html"), {
    runScripts: "dangerously", resources: new Loader(), pretendToBeVisual: true, virtualConsole,
    ...(localhost ? { url: `http://localhost/app.html${search}` } : {}),
    beforeParse(window) {
      for (const [key, value] of Object.entries(storage)) window.localStorage.setItem(key, value);
      window.supabase = { createClient: () => client };
      window.fetch = () => Promise.reject(new Error("offline"));
      window.scrollTo = () => {};
      window.confirm = () => true;
    },
  });
  await sleep(1200);
  const { window } = dom;
  return {
    window, document: window.document, calls, errors,
    go: async (hash) => { window.location.hash = hash; await sleep(250); },
    text: () => window.document.querySelector("#main-content").textContent.replace(/\s+/g, " "),
    toast: () => window.document.querySelector("#toast").textContent,
    close: () => window.close(),
    sleep,
  };
}

module.exports = { openApp, FARM, USER, sleep };
