// Landing page (index.html) behaviour: forwards sign-in e-mail links to the app, shows the right
// buttons for visitors who are / are not signed in, fills the page from src/config/site.js, builds the
// "On this page" menu and runs the scroll animations. Degrades to a plain static page if anything fails.
(function () {
  "use strict";

  const doc = document;
  const root = doc.documentElement;
  const site = window.FIELDWISE_SITE || {};

  // E-mail confirmation and invitation links open the site root. Hand them to the app untouched.
  const callbackPattern = /access_token=|refresh_token=|token_hash=|[?&#]code=|[?&#]error(_description)?=|type=(signup|invite|recovery|magiclink|email_change)/;
  const callbackTarget = (search, hash) => (callbackPattern.test(`${search}${hash}`) ? `app.html${search}${hash}` : null);
  window.FIELDWISE_LANDING = { callbackTarget };
  const target = callbackTarget(window.location.search, window.location.hash);
  if (target) {
    window.location.replace(target);
    return;
  }

  // Signed-in visitors (a saved Supabase session in this browser) get a Dashboard button.
  const hasStoredSession = () => {
    try {
      for (let index = 0; index < window.localStorage.length; index += 1) {
        const key = window.localStorage.key(index);
        if (!/^sb-.+-auth-token$/.test(key)) continue;
        const session = JSON.parse(window.localStorage.getItem(key));
        if (session && (session.refresh_token || (session.expires_at && session.expires_at * 1000 > Date.now()))) return true;
      }
    } catch (error) { /* storage unavailable: treat as signed out */ }
    return false;
  };
  const signedIn = hasStoredSession();
  doc.querySelectorAll('[data-auth="in"]').forEach((element) => { element.hidden = !signedIn; });
  doc.querySelectorAll('[data-auth="out"]').forEach((element) => { element.hidden = signedIn; });
  if (signedIn && site.autoOpenAppWhenSignedIn) {
    window.location.replace("app.html");
    return;
  }
  const reduceMotion = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const canObserve = "IntersectionObserver" in window;
  const raf = typeof window.requestAnimationFrame === "function"
    ? window.requestAnimationFrame.bind(window)
    : (callback) => setTimeout(() => callback(Date.now()), 16);
  const setText = (selector, value) => doc.querySelectorAll(selector).forEach((element) => { element.textContent = value; });

  // ---- content from site.js
  if (site.operatorName) setText('[data-site="operatorName"]', site.operatorName);

  const updated = new Date(`${site.lastUpdated}T00:00:00`);
  if (site.lastUpdated && !Number.isNaN(updated.getTime())) {
    setText('[data-site="lastUpdated"]', new Intl.DateTimeFormat("en", { day: "numeric", month: "long", year: "numeric" }).format(updated));
  }
  setText("#year", String(new Date().getFullYear()));

  if (site.contactEmail) {
    const link = doc.querySelector("#contact-link");
    link.href = `mailto:${site.contactEmail}`;
    link.textContent = site.contactEmail;
    doc.querySelector("[data-contact-email]").hidden = false;
    doc.querySelector("[data-no-contact]").hidden = true;
  }

  const grid = doc.querySelector("#plan-grid");
  for (const plan of site.plans || []) {
    const card = doc.createElement("article");
    card.className = "card plan reveal";
    const add = (tag, className, content) => {
      const element = doc.createElement(tag);
      if (className) element.className = className;
      element.textContent = content;
      card.appendChild(element);
    };
    add("span", "badge", plan.status || "");
    add("h3", "", plan.name);
    add("p", "price", plan.price);
    if (plan.note) add("p", "plan-note", plan.note);
    const list = doc.createElement("ul");
    for (const feature of plan.features || []) {
      const item = doc.createElement("li");
      item.textContent = feature;
      list.appendChild(item);
    }
    card.appendChild(list);
    if (plan.cta) {
      const cta = doc.createElement("a");
      cta.className = "btn";
      cta.href = plan.cta.href;
      cta.textContent = plan.cta.label;
      card.appendChild(cta);
    }
    grid.appendChild(card);
  }

  // ---- "On this page" menu from the policy headings
  const toc = doc.querySelector("#toc");
  const tocLinks = [];
  if (toc) {
    for (const section of doc.querySelectorAll("section.doc")) {
      const heading = doc.createElement("h4");
      heading.textContent = section.querySelector("h2").textContent;
      toc.appendChild(heading);
      section.querySelectorAll("h3").forEach((h3) => {
        const label = h3.textContent.replace(/^\d+\.\s*/, "");
        h3.id = `${section.id}-${label.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}`;
        const link = doc.createElement("a");
        link.href = `#${h3.id}`;
        link.textContent = label;
        toc.appendChild(link);
        tocLinks.push({ link, target: h3 });
      });
    }
  }

  // ---- animations
  window.clearTimeout(window.__revealFallback);
  const header = doc.querySelector("#site-header");
  const progress = doc.querySelector("#progress");
  const reveal = (element) => element.classList.add("in");

  // Stagger siblings inside [data-stagger] containers.
  doc.querySelectorAll("[data-stagger]").forEach((group) => {
    Array.from(group.children).filter((child) => child.classList.contains("reveal"))
      .forEach((child, index) => child.style.setProperty("--d", `${index * 70}ms`));
  });

  const countUp = (element) => {
    const target = Number(element.dataset.count);
    if (!Number.isFinite(target) || reduceMotion) return;
    const start = Date.now();
    const step = () => {
      const now = Date.now();
      const progressValue = Math.min((now - start) / 1100, 1);
      element.textContent = String(Math.round(target * (1 - Math.pow(1 - progressValue, 3))));
      if (progressValue < 1) raf(step);
    };
    element.textContent = "0";
    raf(step);
  };

  const revealItems = doc.querySelectorAll(".reveal");
  if (!canObserve || reduceMotion) {
    revealItems.forEach(reveal);
  } else {
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        reveal(entry.target);
        entry.target.querySelectorAll("[data-count]").forEach(countUp);
        observer.unobserve(entry.target);
      }
    }, { threshold: 0.12, rootMargin: "0px 0px -6% 0px" });
    revealItems.forEach((element) => observer.observe(element));

    // Highlight the current heading in the "On this page" menu.
    if (tocLinks.length) {
      const visible = new Set();
      const spy = new IntersectionObserver((entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) visible.add(entry.target); else visible.delete(entry.target);
        }
        const current = tocLinks.find((item) => visible.has(item.target));
        if (current) tocLinks.forEach((item) => item.link.classList.toggle("active", item === current));
      }, { rootMargin: "-15% 0px -70% 0px" });
      tocLinks.forEach((item) => spy.observe(item.target));
    }
  }

  // Cards: light follows the pointer.
  doc.querySelectorAll(".spot").forEach((card) => {
    card.addEventListener("pointermove", (event) => {
      const box = card.getBoundingClientRect();
      card.style.setProperty("--mx", `${event.clientX - box.left}px`);
      card.style.setProperty("--my", `${event.clientY - box.top}px`);
    });
  });

  // Header gets a blurred background after scrolling; thin progress bar at the top.
  let ticking = false;
  const onScroll = () => {
    if (ticking) return;
    ticking = true;
    raf(() => {
      ticking = false;
      const max = root.scrollHeight - window.innerHeight;
      if (header) header.classList.toggle("scrolled", window.scrollY > 8);
      if (progress) progress.style.setProperty("--p", max > 0 ? String(Math.min(window.scrollY / max, 1)) : "0");
    });
  };
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();
})();
