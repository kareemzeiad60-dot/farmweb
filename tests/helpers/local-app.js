// Opens app.html in local mode (no Supabase) served from http://localhost so that localStorage works.
const path = require("node:path");
const fs = require("node:fs");
const { JSDOM, ResourceLoader, VirtualConsole } = require("jsdom");

const root = path.join(__dirname, "..", "..");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

class Loader extends ResourceLoader {
  fetch(url) {
    if (url.endsWith("supabase-config.js")) return Promise.resolve(Buffer.from("window.FIELDWISE_SUPABASE_CONFIG = {};"));
    if (url.startsWith("http://localhost/")) return Promise.resolve(fs.readFileSync(path.join(root, new URL(url).pathname)));
    return Promise.resolve(Buffer.from(""));
  }
}

// options: seed (records), language ("ar" | "en"), hash, language of the browser
async function openLocal({ seed = null, language = "en", hash = "", extra = {} } = {}) {
  const errors = [];
  const virtualConsole = new VirtualConsole();
  virtualConsole.on("jsdomError", (error) => errors.push(error.message));
  const dom = await JSDOM.fromFile(path.join(root, "app.html"), {
    url: `http://localhost/app.html${hash}`, runScripts: "dangerously", resources: new Loader(), pretendToBeVisual: true, virtualConsole,
    beforeParse(window) {
      window.fetch = () => Promise.reject(new Error("offline"));
      window.scrollTo = () => {};
      window.confirm = () => true;
      window.localStorage.setItem("fieldwise-language-v1", language);
      if (seed) window.localStorage.setItem("fieldwise-data-v1", JSON.stringify(seed));
      Object.assign(window, extra);
    },
  });
  await sleep(800);
  const { window } = dom;
  return {
    window, document: window.document, errors, sleep, close: () => window.close(),
    text: () => window.document.querySelector("#main-content").textContent.replace(/\s+/g, " "),
    go: async (target) => { window.location.hash = target; await sleep(350); },
  };
}

module.exports = { openLocal };
