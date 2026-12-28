/** Carte « Succès débloqué », posée dans l’écran de résultat. */

import { achievementLogo } from "./achievement-logos.js";

const CONFETTI = ["tassel", "accent", "ok", "bad", "bec"];

export function unlockTitle(count) {
  return count > 1 ? `${count} succès débloqués` : "Succès débloqué";
}

function confetti(h) {
  return h(
    "span",
    { class: "unlock-confetti", "aria-hidden": "true" },
    Array.from({ length: 18 }, (_, i) => {
      const angle = (i / 18) * Math.PI * 2;
      const reach = 0.7 + (i % 3) * 0.15;
      return h("i", {
        class: `unlock-bit unlock-bit--${CONFETTI[i % CONFETTI.length]}`,
        style: `--dx: ${Math.round(Math.cos(angle) * 150 * reach)}px; --dy: ${Math.round(Math.sin(angle) * 60 * reach)}px; --spin: ${(i % 2 ? 1 : -1) * (120 + i * 25)}deg; --delay: ${(i % 4) * 40}ms`,
      });
    }),
  );
}

/** Une seule carte pour tous les succès gagnés pendant la partie. */
export function renderUnlockCard(h, badges, { animate = true } = {}) {
  const list = (badges || []).filter(Boolean);
  if (!list.length) return null;
  const single = list.length === 1;
  const classes = ["unlock-card", single ? "is-single" : "is-group", animate ? "is-fresh" : ""].filter(Boolean).join(" ");
  const star = () => h("span", { class: "unlock-star", "aria-hidden": "true", text: "★" });
  const title = h("p", { class: "unlock-title" }, single ? null : star(), unlockTitle(list.length), star());
  const attrs = { class: classes, role: "status" };
  if (single) {
    return h(
      "section",
      attrs,
      animate ? confetti(h) : null,
      achievementLogo(list[0]),
      h("div", { class: "unlock-copy" }, title, h("span", { class: "unlock-name", text: list[0].label })),
    );
  }
  return h(
    "section",
    attrs,
    animate ? confetti(h) : null,
    title,
    h(
      "ul",
      { class: "unlock-list" },
      list.map((badge, index) =>
        h(
          "li",
          { class: "unlock-item", style: `--unlock-i: ${index}` },
          achievementLogo(badge),
          h("span", { class: "unlock-name", text: badge.label }),
        ),
      ),
    ),
  );
}
