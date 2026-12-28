/** Notifications « Succès débloqué » : deux au plus, puis un résumé « +N ». */

import { achievementLogo } from "./achievement-logos.js";

export const MAX_BADGE_TOASTS = 2;
const VISIBLE_MS = 4600;
const OUT_MS = 380;
const MARGIN = 12;
const GAP = 8;
const CONTROLS =
  'button, a[href], input, select, textarea, summary, [role="button"], [role="tab"], [tabindex]:not([tabindex="-1"])';

/** Garde au plus deux notifications et compte le reste. */
export function splitBadgeToasts(badges, shown = 0) {
  const room = Math.max(0, MAX_BADGE_TOASTS - shown);
  return { visible: badges.slice(0, room), hidden: badges.slice(room) };
}

function overlap(a, b) {
  const w = Math.min(a.right, b.right + GAP) - Math.max(a.left, b.left - GAP);
  const h = Math.min(a.bottom, b.bottom + GAP) - Math.max(a.top, b.top - GAP);
  return w > 0 && h > 0 ? w * h : 0;
}

/**
 * Choisit une place qui ne couvre aucun bouton : d’abord en haut, puis ailleurs à l’écran.
 * Renvoie { left, top, clear }.
 */
export function pickToastSpot({ width, height, viewport, controls, columns }) {
  const maxTop = Math.max(MARGIN, viewport.height - height - MARGIN);
  let best = null;
  for (const left of columns) {
    const tops = new Set([MARGIN, maxTop]);
    for (const box of controls) {
      for (const top of [Math.ceil(box.bottom + GAP), Math.floor(box.top - GAP - height)]) {
        if (top >= MARGIN && top <= maxTop) tops.add(top);
      }
    }
    for (const top of [...tops].sort((a, b) => a - b)) {
      const spot = { left, top, right: left + width, bottom: top + height };
      const covered = controls.reduce((sum, box) => sum + overlap(spot, box), 0);
      if (!covered) return { left, top, clear: true };
      if (!best || covered < best.covered) best = { left, top, covered, clear: false };
    }
  }
  return best;
}

const reducedMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

export function createBadgeToasts(h) {
  let host = null;
  let shown = [];
  let hidden = [];
  let timer = 0;
  let frame = 0;
  let observer = null;
  let sizes = null;
  const LISTENERS = ["scroll", "resize", "animationend", "transitionend", "load"];

  function controls() {
    const list = [];
    for (const node of document.querySelectorAll(CONTROLS)) {
      if (host.contains(node)) continue;
      const box = node.getBoundingClientRect();
      if (!box.width || !box.height || box.bottom <= 0 || box.top >= window.innerHeight) continue;
      if (node.checkVisibility && !node.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue;
      list.push(box);
    }
    return list;
  }

  function float() {
    host.classList.remove("is-inline", "is-compact");
    if (host.parentNode !== document.body) document.body.append(host);
  }

  /** Sans place libre à l’écran, les notifications prennent leur propre ligne dans la page. */
  function dock() {
    const view = document.getElementById("view");
    if (!view) return;
    host.classList.remove("is-compact");
    host.classList.add("is-inline");
    host.style.left = "";
    host.style.top = "";
    view.before(host);
  }

  function place(settled = true) {
    frame = 0;
    if (!host?.childElementCount || host.classList.contains("is-inline")) return;
    const viewport = { width: document.documentElement.clientWidth, height: window.innerHeight };
    const boxes = controls();
    host.classList.remove("is-compact");
    const spotFor = (obstacles = boxes) => {
      const width = host.offsetWidth;
      const right = Math.max(MARGIN, viewport.width - width - MARGIN);
      const center = Math.max(MARGIN, Math.round((viewport.width - width) / 2));
      const columns = [...new Set(viewport.width < 760 ? [center, right, MARGIN] : [right, MARGIN, center])];
      return pickToastSpot({ width, height: host.offsetHeight, viewport, controls: obstacles, columns });
    };
    const score = [...document.querySelectorAll(".score-xl, .results-mascot")].map((node) => node.getBoundingClientRect());
    let spot = score.length ? spotFor([...boxes, ...score]) : null;
    if (!spot?.clear) spot = spotFor();
    if (!spot.clear) {
      host.classList.add("is-compact");
      spot = spotFor();
      if (!spot.clear && settled) return dock();
    }
    host.style.left = `${spot.left}px`;
    host.style.top = `${spot.top}px`;
  }

  function schedule(event) {
    if (event?.target instanceof Node && host?.contains(event.target)) return;
    if (!frame) frame = requestAnimationFrame(() => place());
  }

  function clear() {
    clearTimeout(timer);
    cancelAnimationFrame(frame);
    frame = 0;
    observer?.disconnect();
    observer = null;
    sizes?.disconnect();
    sizes = null;
    for (const type of LISTENERS) window.removeEventListener(type, schedule, true);
    if (host) {
      host.replaceChildren();
      float();
    }
    shown = [];
    hidden = [];
  }

  function summary() {
    const count = hidden.length;
    return h(
      "div",
      { class: "badge-toast-more", style: `--toast-i: ${shown.length}` },
      h("strong", { "aria-hidden": "true", text: `+${count}` }),
      h("span", { "aria-hidden": "true", text: count > 1 ? "autres succès" : "autre succès" }),
      h("span", { class: "sr-only", text: `Et aussi : ${hidden.map((badge) => badge.label).join(", ")}` }),
    );
  }

  function show(badges) {
    if (!badges?.length) return;
    if (!host) {
      host = h("div", { id: "achievement-toasts", class: "achievement-toasts", "aria-live": "polite" });
      document.body.append(host);
    }
    if (host.querySelector(".is-out")) clear();
    const known = new Set([...shown, ...hidden].map((badge) => badge.id));
    const fresh = badges.filter((badge) => badge && !known.has(badge.id) && known.add(badge.id));
    if (!fresh.length) return;
    const split = splitBadgeToasts(fresh, shown.length);
    host.querySelector(".badge-toast-more")?.remove();
    for (const badge of split.visible) {
      host.append(
        h(
          "div",
          { class: "badge-toast is-pop", style: `--toast-i: ${shown.length}` },
          h("div", { class: "badge-toast-burst", "aria-hidden": "true" }),
          achievementLogo(badge),
          h(
            "div",
            { class: "badge-toast-copy" },
            h("strong", { text: "Succès débloqué" }),
            h("p", { text: badge.label }),
          ),
        ),
      );
      shown.push(badge);
    }
    hidden.push(...split.hidden);
    if (hidden.length) host.append(summary());

    if (!observer) {
      observer = new MutationObserver((records) => {
        if (records.some((record) => !host.contains(record.target))) schedule();
      });
      observer.observe(document.body, { childList: true, subtree: true });
      sizes = new ResizeObserver(() => schedule());
      for (const node of document.querySelectorAll("#top, #view")) sizes.observe(node);
      for (const type of LISTENERS) window.addEventListener(type, schedule, { capture: true, passive: true });
    }
    place(false);
    schedule();

    clearTimeout(timer);
    timer = setTimeout(() => {
      if (reducedMotion()) return clear();
      for (const node of host.children) node.classList.add("is-out");
      timer = setTimeout(clear, OUT_MS);
    }, VISIBLE_MS);
  }

  return { show };
}
