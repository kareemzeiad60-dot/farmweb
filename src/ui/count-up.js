// Count-up for stat numbers (dashboard cards and list summary cards).
// The real number always stays in the page text (for screen readers, search and tests); a CSS counter
// draws the 0 -> N animation on top of it. Only used where CSS can animate a registered custom
// property, and never when the visitor asked for reduced motion.

function countUpSupported() {
  if (typeof CSS === "undefined" || typeof CSS.registerProperty !== "function") return false;
  return !(typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
}

function animateCounts(container) {
  if (!countUpSupported()) return;
  container.querySelectorAll(".stat-card-dashboard .stat-value, .record-stat-copy strong").forEach((element, index) => {
    const text = element.textContent.trim();
    if (!/^\d{1,9}$/.test(text)) return; // skip money, dates and anything formatted
    element.style.setProperty("--vc-to", text);
    element.style.setProperty("--vc-count-delay", `${140 + index * 70}ms`);
    element.classList.add("vc-count");
  });
}
