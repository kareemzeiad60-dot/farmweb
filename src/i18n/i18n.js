// Interface language: English (default) or Arabic with right-to-left layout.
//
// The app is written in English and English text is the key: src/i18n/ar.js maps it to Arabic.
// When Arabic is chosen this file translates the page and everything the app adds to it later
// (text, placeholders, titles, toasts, confirm dialogs) and sets <html lang="ar" dir="rtl">.
// Text with no entry is shown as written, so a missing translation is never blank.

const languageStorageKey = "fieldwise-language-v1";
const arabicLocale = "ar-EG-u-nu-latn"; // Arabic names for months and days, Western digits (as in the form fields)

function detectLanguage() {
  try {
    const saved = localStorage.getItem(languageStorageKey);
    if (saved === "ar" || saved === "en") return saved;
  } catch (error) {
    // storage unavailable: fall through to the browser language
  }
  return String(navigator.language || "").toLowerCase().startsWith("ar") ? "ar" : "en";
}

let currentLanguage = detectLanguage();
const isArabic = () => currentLanguage === "ar";
const uiLocale = () => (isArabic() ? arabicLocale : "en");

// ---- Dictionary lookup ----
const translationAttributes = ["aria-label", "title", "placeholder", "alt"];
let exactTranslations = null;
let lowerTranslations = null; // same keys in lower case: names inside sentences are lower case ("crop fields")
let patternTranslations = null;

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function loadDictionary() {
  if (exactTranslations) return;
  const source = (typeof window !== "undefined" && window.FIELDWISE_AR) || { texts: {}, patterns: [] };
  exactTranslations = new Map();
  lowerTranslations = new Map();
  patternTranslations = [];
  for (const [english, arabic] of Object.entries(source.texts)) {
    if (!english.includes("{}")) {
      exactTranslations.set(english, arabic);
      lowerTranslations.set(english.toLowerCase(), arabic);
      continue;
    }
    const regex = new RegExp(`^${english.split("{}").map(escapeRegExp).join("([\\s\\S]+?)")}$`);
    patternTranslations.push({ weight: english.length, regex, build: (match) => arabic.replace(/\{(\d)(\|bare)?\}/g, (_, index, bare) => {
        const part = translateText(match[Number(index)]);
        return bare && part.startsWith("ال") ? part.slice(2) : part; // "{1|bare}": a name without "ال", as in "أنشئ أول محصول"
      }) });
  }
  for (const [regex, build] of source.patterns) patternTranslations.push({ weight: 1000, regex, build });
  patternTranslations.sort((a, b) => b.weight - a.weight); // the most specific sentence wins
}

// Translates a whole string, or a string made of a known sentence with other text filled in.
// Returns null when there is no translation.
function lookupTranslation(text) {
  loadDictionary();
  if (exactTranslations.has(text)) return exactTranslations.get(text);
  if (lowerTranslations.has(text.toLowerCase())) return lowerTranslations.get(text.toLowerCase());
  for (const { regex, build } of patternTranslations) {
    const match = regex.exec(text);
    if (match) return build(match);
  }
  return null;
}

// Translates `text` when the interface is Arabic. Whitespace around it is kept, and an unknown text is returned as it was.
function translateText(text) {
  if (!isArabic() || typeof text !== "string") return text;
  const trimmed = text.trim();
  if (!trimmed) return text;
  const found = lookupTranslation(trimmed) ?? lookupTranslation(trimmed.replace(/\s+/g, " "));
  if (found === null) return text;
  return text.slice(0, text.indexOf(trimmed)) + found + text.slice(text.indexOf(trimmed) + trimmed.length);
}
const tr = translateText;

// ---- Translating the page ----
const skippedTags = new Set(["SCRIPT", "STYLE", "TEXTAREA", "CODE", "PRE"]);
const writtenValues = new WeakMap(); // what we last wrote into a node, so our own change is not translated again

function translateTextNode(node) {
  const parent = node.parentElement;
  if (!parent || skippedTags.has(parent.tagName) || parent.closest("[translate='no']")) return;
  if (writtenValues.get(node) === node.nodeValue) return;
  const next = translateText(node.nodeValue);
  if (next !== node.nodeValue) {
    node.nodeValue = next;
    writtenValues.set(node, next);
  }
}

function translateAttributes(element) {
  if (element.closest("[translate='no']")) return;
  for (const name of translationAttributes) {
    const value = element.getAttribute(name);
    if (!value) continue;
    const next = translateText(value);
    if (next !== value) element.setAttribute(name, next);
  }
}

function translateTree(root) {
  if (!isArabic() || !root) return;
  if (root.nodeType === Node.TEXT_NODE) {
    translateTextNode(root);
    return;
  }
  if (root.nodeType !== Node.ELEMENT_NODE && root.nodeType !== Node.DOCUMENT_NODE) return;
  if (root.nodeType === Node.ELEMENT_NODE) translateAttributes(root);
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node.nodeType === Node.TEXT_NODE) translateTextNode(node);
    else translateAttributes(node);
  }
}

function applyLanguageToDocument() {
  document.documentElement.lang = currentLanguage;
  document.documentElement.dir = isArabic() ? "rtl" : "ltr";
}

function startTranslating() {
  applyLanguageToDocument();
  if (!isArabic()) return;
  translateTree(document.body);
  document.title = translateText(document.title);
  const observer = new MutationObserver((mutations) => {
    for (const mutation of mutations) {
      if (mutation.type === "childList") mutation.addedNodes.forEach(translateTree);
      else if (mutation.type === "characterData") translateTextNode(mutation.target);
      else if (mutation.type === "attributes") translateAttributes(mutation.target);
    }
    if (document.title && translateText(document.title) !== document.title) document.title = translateText(document.title);
  });
  observer.observe(document.documentElement, {
    childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: translationAttributes,
  });
}

// Browser dialogs are not part of the page, so their text is translated before it is shown.
for (const name of ["confirm", "alert"]) {
  const native = window[name];
  if (typeof native === "function") window[name] = (message, ...rest) => native.call(window, translateText(String(message ?? "")), ...rest);
}

function setLanguage(language) {
  try {
    localStorage.setItem(languageStorageKey, language);
  } catch (error) {
    console.error("Could not save the language.", error);
  }
  window.location.reload();
}

// Arabic counting words: 1 يوم, 2 يومان, 3-10 أيام, 11+ يومًا.
function arabicCount(number, one, two, few, many) {
  if (number === 1) return one;
  if (number === 2) return two;
  if (number >= 3 && number <= 10) return `${number} ${few}`;
  return `${number} ${many}`;
}

applyLanguageToDocument();
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", startTranslating);
else startTranslating();

if (typeof module !== "undefined" && module.exports) {
  module.exports = { translateText, arabicCount };
}
