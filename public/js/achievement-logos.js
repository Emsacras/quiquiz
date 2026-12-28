/** Logos illustrés des succès, dessinés dans la charte « Cahier espiègle ». */

const C = {
  ink: "#1a2744",
  bg: "#e8f1fc",
  paper: "#f7fbff",
  white: "#ffffff",
  muted: "#5a6a86",
  blue: "#2f6fe0",
  sky: "#c5d8f5",
  frame: "#d7e4f7",
  gold: "#f5c542",
  cream: "#fff3d6",
  orange: "#f08a2e",
  brown: "#a65f12",
  green: "#2f9e5c",
  mint: "#d9f5e4",
  red: "#e24b4b",
  pink: "#fde3e3",
};

const TINTS = {
  accent: { back: C.sky, edge: C.blue },
  ok: { back: C.mint, edge: C.green },
  tassel: { back: C.cream, edge: C.gold },
  bec: { back: C.pink, edge: C.orange },
};

const p = (d, fill = "none", extra = "") => `<path d="${d}" fill="${fill}"${extra}/>`;
const c = (x, y, r, fill, extra = "") => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"${extra}/>`;
const e = (x, y, rx, ry, fill, extra = "") => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${fill}"${extra}/>`;
const r = (x, y, w, h, rx, fill, extra = "") =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}"${extra}/>`;
const g = (transform, body) => `<g transform="${transform}">${body}</g>`;
const thin = ' stroke-width="1.6"';
const none = ' stroke="none"';
const dot = (x, y, rad = 1.7) => c(x, y, rad, C.ink, none);

function star(x, y, outer, fill = C.gold, extra = "") {
  const pts = [];
  for (let i = 0; i < 10; i += 1) {
    const rad = i % 2 ? outer * 0.48 : outer;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    pts.push(`${(x + rad * Math.cos(a)).toFixed(1)} ${(y + rad * Math.sin(a)).toFixed(1)}`);
  }
  return p(`M${pts.join("L")}Z`, fill, extra);
}

const sparkle = (x, y, s = 4, fill = C.gold) =>
  p(`M${x} ${y - s}Q${x} ${y} ${x + s} ${y}Q${x} ${y} ${x} ${y + s}Q${x} ${y} ${x - s} ${y}Q${x} ${y} ${x} ${y - s}Z`, fill, thin);

/** Tête de Cui-Cui : oiseau bleu, joues blanches, bec orange et toque. */
function cuiCui(x, y, s = 1, { cap = true } = {}) {
  const head =
    c(0, 2, 13, C.blue) +
    p("M-12 5Q-6 1 0 5Q6 1 12 5Q10 15 0 15Q-10 15-12 5Z", C.white, thin) +
    e(-5, -1, 3.4, 4, C.white, thin) +
    e(5, -1, 3.4, 4, C.white, thin) +
    dot(-4.4, -0.4, 1.9) +
    dot(4.4, -0.4, 1.9) +
    p("M-3.6 3.5Q0 1 3.6 3.5L0 8.5Z", C.orange, thin);
  const hat = cap
    ? p("M-8-9V-14H8V-9Q0-6-8-9Z", C.ink, thin) +
      p("M-15-15L0-21L15-15L0-10Z", C.ink, thin) +
      p("M0-15.5L-12-12V-4", "none", ` stroke="${C.gold}" stroke-width="2.2"`) +
      c(-12, -3.5, 2, C.gold, none)
    : p("M-3-10Q-1-16 3-13Q5-16 6-10", C.blue, thin);
  return g(`translate(${x} ${y}) scale(${s})`, head + hat);
}

function bird(body, belly, wing) {
  return (
    p("M15 36L8 41L11 33Z", wing) +
    p("M28 45V51M35 45V51", "none") +
    e(31, 34, 15, 12, body) +
    p("M24 38Q32 34 44 36Q40 46 31 46Q25 45 24 38Z", belly, thin) +
    c(39, 24, 9, body) +
    p("M47 22L54 25L47 28Z", C.orange) +
    c(41, 22.5, 2.6, C.white, thin) +
    dot(41.6, 22.6, 1.3) +
    p("M20 31Q30 28 34 36Q26 41 18 37Z", wing, thin)
  );
}

const flame = (x, y, s) =>
  g(
    `translate(${x} ${y}) scale(${s})`,
    p("M0-18C4-10 13-6 13 5A13 13 0 0 1-13 5C-13-1-9-4-7-8C-6-4-4-3-3-3C-4-9-2-14 0-18Z", C.orange) +
      p("M0-2C2 3 7 5 7 10A7 7 0 0 1-7 10C-7 6-2 4 0-2Z", C.gold, thin),
  );

const calendar = (x, y, w, h, top) =>
  r(x, y, w, h, 5, C.white) +
  p(`M${x} ${y + 10}V${y + 5}A5 5 0 0 1 ${x + 5} ${y}H${x + w - 5}A5 5 0 0 1 ${x + w} ${y + 5}V${y + 10}Z`, top) +
  p(`M${x + 9} ${y - 3}V${y + 4}M${x + w - 9} ${y - 3}V${y + 4}`);

const leafShape = (fill) =>
  p("M0-14C11-8 11 6 0 14C-11 6-11-8 0-14Z", fill) + p("M0-8V18", "none", thin);

const GLOBAL = {
  first_play: () => cuiCui(28, 35, 1.1) + c(47, 46, 8, C.green) + p("M44.5 42L51 46L44.5 50Z", C.white, thin),
  perfect: () =>
    c(31, 31, 18, C.white) + c(31, 31, 12, C.red) + c(31, 31, 6, C.white) +
    p("M31 31L47 15") + p("M44 12L46 16L50 18L53 14L49 13L48 9Z", C.gold, thin) + dot(31, 31, 2),
  perfect_5: () =>
    p("M22 36L16 53L24 49L28 55L32 38Z", C.green) + p("M40 36L46 53L38 49L34 55L30 38Z", C.green) +
    c(31, 27, 15, C.gold) + c(31, 27, 10.5, C.cream, thin) + p("M26 27L30 31L37 23", "none", ` stroke="${C.green}" stroke-width="3.4"`) +
    sparkle(12, 16, 4) + sparkle(50, 16, 4),
  perfect_25: () =>
    p("M20 18H13Q13 30 23 31M42 18H49Q49 30 39 31", "none", ' stroke-width="3"') +
    p("M19 13H43V24Q43 36 31 37Q19 36 19 24Z", C.gold) +
    r(28, 37, 6, 7, 1, C.orange) + r(21, 44, 20, 7, 2.5, C.blue) + star(31, 23, 6, C.white, thin),
  streak_3: () =>
    calendar(12, 15, 38, 34, C.orange) +
    [20, 31, 42].map((x) => c(x, 37, 4.2, C.gold, thin)).join("") +
    flame(45, 18, 0.55),
  streak_7: () =>
    flame(31, 28, 1.05) +
    [0, 1, 2, 3, 4, 5, 6].map((i) => c(13 + i * 6, 51, 2.4, i % 2 ? C.gold : C.red, ' stroke-width="1.2"')).join(""),
  first_chant: () =>
    p("M14 34V30A17 17 0 0 1 48 30V34", "none", ' stroke-width="5"') +
    p("M14 34V30A17 17 0 0 1 48 30V34", "none", ` stroke="${C.blue}" stroke-width="2"`) +
    r(10, 30, 9, 15, 4, C.orange) + r(43, 30, 9, 15, 4, C.orange) +
    p("M29 43V28L38 26V40") + e(26, 44, 3.6, 3, C.ink) + e(35, 41, 3.6, 3, C.ink),
  first_texte: () =>
    r(12, 16, 30, 34, 4, C.white) +
    p("M18 25H34M18 32H30M18 39H26", "none", ` stroke="${C.blue}" stroke-width="2.2"`) +
    p("M50 10C36 12 28 26 28 40C40 36 50 26 50 10Z", C.orange) +
    p("M45 17L25 45") + p("M25 45L23 50", "none", ' stroke-width="3"'),
  first_paire: () =>
    c(21, 35, 11, C.blue) + c(41, 35, 11, C.blue) + r(26, 24, 10, 9, 2, C.ink) +
    c(21, 35, 6.5, C.white, thin) + c(41, 35, 6.5, C.white, thin) + dot(22, 35, 3) + dot(40, 35, 3) +
    c(23, 34, 1, C.white, none) + c(41, 34, 1, C.white, none) +
    p("M16 18Q21 14 26 18M36 18Q41 14 46 18"),
  first_groupes: () =>
    r(11, 11, 18, 18, 4, C.green) + c(20, 20, 4, C.white, thin) +
    r(33, 11, 18, 18, 4, C.blue) + p("M42 15L47 24H37Z", C.white, thin) +
    r(11, 33, 18, 18, 4, C.orange) + r(16, 38, 8, 8, 1, C.white, thin) +
    g("rotate(12 42 42)", r(34, 34, 16, 16, 4, C.red) + star(42, 42, 5, C.white, ' stroke-width="1.2"')),
  explorer_3: () =>
    c(31, 31, 18, C.gold) + c(31, 31, 13.5, C.white, thin) +
    p("M31 19L35 31H27Z", C.red, thin) + p("M31 43L35 31H27Z", C.blue, thin) + dot(31, 31, 2) +
    p("M31 10V13M31 49V52M10 31H13M49 31H52"),
  explorer_all: () =>
    c(31, 33, 19, C.blue) +
    p("M17 24Q24 20 27 26Q25 33 19 32Q15 29 17 24Z", C.green, thin) +
    p("M36 38Q44 35 46 42Q41 50 35 47Q33 42 36 38Z", C.green, thin) +
    p("M12 33H50M31 14Q22 33 31 52Q40 33 31 14", "none", ` stroke="${C.sky}" stroke-width="1.3"`) +
    star(46, 15, 8, C.gold),
};

const DOMAIN = {
  france: {
    tint: "accent",
    art: () =>
      p("M14 18L28 12L48 20L44 48L18 46Z", C.sky) +
      p("M28 12V32L44 48", "none", thin) +
      c(24, 28, 2.2, C.gold, none) +
      c(36, 36, 2.2, C.red, none),
  },
  "vie-quotidienne": {
    tint: "bec",
    art: () =>
      r(16, 22, 30, 24, 3, C.gold) +
      p("M22 22V16Q31 8 40 16V22", "none", thin) +
      p("M24 34H38", "none", thin),
  },
  arts: {
    tint: "tassel",
    art: () =>
      e(31, 28, 14, 10, C.cream) +
      c(24, 26, 2, C.red, none) + c(31, 22, 2, C.blue, none) + c(38, 27, 2, C.green, none) +
      p("M31 38V48", "none", thin),
  },
  ecritures: {
    tint: "ok",
    art: () =>
      r(14, 16, 34, 28, 3, C.white) +
      p("M20 24H42M20 31H38M20 38H34", "none", thin),
  },
};

const QUIZ = {
  france: {
    tint: "accent",
    art: () =>
      p("M18 46L24 16H40L46 46Z", C.sky) +
      p("M24 28H42", "none", thin) +
      c(33, 22, 3, C.gold) +
      p("M22 46H48", "none", thin),
  },
  "vie-quotidienne": {
    tint: "bec",
    art: () =>
      p("M31 12L50 46H12Z", C.gold) +
      p("M31 22V34", "none", ` stroke="${C.ink}" stroke-width="3"`) +
      c(31, 40, 2, C.ink, none),
  },
  departements: {
    tint: "accent",
    art: () =>
      p("M16 20L28 14L46 20L42 46L20 48Z", C.blue) +
      p("M28 14V34L42 46", "none", thin),
  },
  constellations: {
    tint: "tassel",
    art: () =>
      c(20, 22, 2.2, C.gold, none) + c(34, 18, 2.4, C.white, none) + c(44, 30, 2, C.gold, none) +
      c(28, 36, 2.2, C.white, none) + c(40, 44, 2.4, C.gold, none) +
      p("M20 22L34 18L44 30L40 44L28 36Z", "none", thin),
  },
  "panneaux-routiers": {
    tint: "bec",
    art: () =>
      p("M31 12L52 48H10Z", C.white) +
      p("M31 16L48 46H14Z", "none", ` stroke="${C.red}" stroke-width="3"`) +
      p("M31 26V36", "none", ` stroke="${C.ink}" stroke-width="2.6"`) +
      c(31, 41, 1.8, C.ink, none),
  },
  pictogrammes: {
    tint: "ok",
    art: () =>
      c(31, 31, 16, C.blue) +
      p("M31 20V34", "none", ` stroke="${C.white}" stroke-width="3.2"`) +
      c(31, 40, 2.2, C.white, none),
  },
  "oiseaux-francais": {
    tint: "accent",
    art: () =>
      bird(C.blue, C.gold, C.ink) +
      g("translate(10 10)", r(0, 0, 15, 10, 1.5, C.white, thin) + r(0.8, 0.8, 4.4, 8.4, 0.5, C.blue, none) + r(9.8, 0.8, 4.4, 8.4, 0.5, C.red, none)),
  },
  "oiseaux-royaume-uni": {
    tint: "bec",
    art: () =>
      bird(C.brown, C.orange, C.brown) +
      p("M33 27Q40 31 46 29Q45 38 38 39Q32 35 33 27Z", C.red, thin) +
      g("translate(10 10)", r(0, 0, 15, 10, 1.5, C.blue, thin) + p("M7.5 1V9M1 5H14", "none", ` stroke="${C.white}" stroke-width="3"`) + p("M7.5 1V9M1 5H14", "none", ` stroke="${C.red}" stroke-width="1.4"`)),
  },
  "reptiles-france": {
    tint: "ok",
    art: () =>
      e(19, 42, 4, 5, C.green) + e(38, 42, 4, 5, C.green) +
      c(47, 33, 6.5, C.green) + dot(49.5, 31.5) +
      p("M11 40Q12 18 29 18Q46 18 46 40Z", C.brown) +
      p("M24 25L31 22L37 27L35 35H25L22 30Z", C.gold, thin) +
      p("M11 40H46", "none", ' stroke-width="3"'),
  },
  "poissons-france": {
    tint: "accent",
    art: () =>
      p("M42 31L54 21V41Z", C.orange) +
      p("M10 31Q22 14 44 31Q22 48 10 31Z", C.orange) +
      p("M24 21Q30 12 36 23", C.red) +
      p("M29 23Q25 31 29 39", "none", thin) +
      c(18, 29, 3, C.white, thin) + dot(17.5, 29, 1.4) +
      c(13, 16, 2.5, C.white, thin) + c(18, 11, 1.8, C.white, ' stroke-width="1.2"'),
  },
  "insectes-france": {
    tint: "ok",
    art: () =>
      p("M27 17Q24 11 20 11M35 17Q38 11 42 11") +
      c(31, 21, 8, C.ink) +
      c(31, 35, 15, C.red) +
      p("M31 20V50") +
      dot(24, 30, 3) + dot(38, 30, 3) + dot(23, 40, 2.6) + dot(39, 40, 2.6) +
      c(28, 17, 1.4, C.white, none) + c(34, 17, 1.4, C.white, none),
  },
  "mammiferes-france": {
    tint: "tassel",
    art: () =>
      p("M14 13L26 21H36L48 13L47 33Q44 45 31 50Q18 45 15 33Z", C.orange) +
      p("M17 18L23 22L18 26Z", C.ink, none) + p("M45 18L39 22L44 26Z", C.ink, none) +
      p("M16 35Q25 34 31 41Q37 34 46 35Q43 45 31 50Q19 45 16 35Z", C.white, thin) +
      dot(24, 31, 2.2) + dot(38, 31, 2.2) + e(31, 46, 3, 2.2, C.ink, none),
  },
  "bebes-animaux": {
    tint: "tassel",
    art: () =>
      c(31, 28, 14, C.gold) +
      p("M29 14Q31 8 35 11", "none") +
      dot(26, 25, 2) + dot(36, 25, 2) + p("M28 29H34L31 33Z", C.orange, thin) +
      p("M14 34L20 30L25 36L31 31L37 36L42 30L48 34Q48 52 31 52Q14 52 14 34Z", C.white),
  },
  "traces-animaux": {
    tint: "tassel",
    art: () =>
      p("M31 30C40 30 46 38 44 44C42 50 36 47 31 47C26 47 20 50 18 44C16 38 22 30 31 30Z", C.brown) +
      e(16, 27, 4.5, 5.5, C.brown) + e(25, 18, 4.8, 6, C.brown) + e(37, 18, 4.8, 6, C.brown) + e(46, 27, 4.5, 5.5, C.brown),
  },
  coquillages: {
    tint: "accent",
    art: () =>
      p("M31 48L12 30Q10 14 31 12Q52 14 50 30Z", C.pink) +
      p("M31 47L17 22M31 47L24 15M31 47V13M31 47L38 15M31 47L45 22", "none", ` stroke="${C.orange}" stroke-width="2.2"`) +
      p("M31 48L12 30Q10 14 31 12Q52 14 50 30Z") +
      r(24, 44, 14, 7, 3, C.orange),
  },
  "plantes-france": {
    tint: "ok",
    art: () =>
      p("M31 30V52", "none", ` stroke="${C.green}" stroke-width="3.4"`) +
      p("M31 46Q20 47 18 38Q28 38 31 46Z", C.green, thin) +
      [0, 60, 120, 180, 240, 300].map((a) => g(`rotate(${a} 31 24)`, e(31, 15, 5.5, 6.5, C.red, thin))).join("") +
      c(31, 24, 6, C.gold),
  },
  "arbres-france": {
    tint: "ok",
    art: () =>
      p("M27 36H35V52H27Z", C.brown) +
      p("M16 38C8 36 9 25 16 24C15 14 25 9 31 13C37 9 47 14 46 24C53 25 54 36 46 38Z", C.green) +
      p("M22 22Q25 18 29 19", "none", ` stroke="${C.mint}" stroke-width="2.4"`) +
      c(38, 29, 2.6, C.red, ' stroke-width="1.2"') + c(24, 31, 2.6, C.red, ' stroke-width="1.2"'),
  },
  "feuilles-arbres": {
    tint: "tassel",
    art: () =>
      g("rotate(35 31 31)", p("M31 10C46 18 48 36 31 48C14 36 16 18 31 10Z", C.orange) +
        p("M31 16V55M31 26L38 21M31 33L39 28M31 26L24 21M31 33L23 28", "none", thin)),
  },
  "fruits-legumes": {
    tint: "ok",
    art: () =>
      g("translate(40 30) rotate(30)", p("M0-14Q-6-22-8-18M0-14Q0-24 3-20M0-14Q6-22 8-17", "none", ` stroke="${C.green}" stroke-width="3"`) +
        p("M-7-13Q0-17 7-13L0 20Z", C.orange) + p("M-4-5H1M1 3H4", "none", thin)) +
      p("M24 22Q24 16 28 13") +
      p("M24 25C14 19 8 30 12 40C15 49 20 51 24 48C28 51 33 49 36 40C40 30 34 19 24 25Z", C.red) +
      p("M25 20Q31 14 35 18Q31 23 25 20Z", C.green, thin) +
      p("M16 31Q16 28 19 27", "none", ` stroke="${C.white}" stroke-width="2"`),
  },
  "champignons-france": {
    tint: "ok",
    art: () =>
      p("M25 32H37L39 48Q31 53 23 48Z", C.cream) +
      p("M10 33C10 10 52 10 52 33Z", C.red) +
      c(22, 25, 3.4, C.white, none) + c(33, 20, 3, C.white, none) + c(42, 27, 3, C.white, none) + c(31, 29, 2, C.white, none),
  },
  "pays-monde": {
    tint: "accent",
    art: () =>
      p("M10 17L23 12L39 17L52 12V45L39 50L23 45L10 50Z", C.cream) +
      p("M23 12V45M39 17V50", "none", thin) +
      p("M14 38Q22 30 30 36T46 28", "none", ` stroke="${C.blue}" stroke-width="2" stroke-dasharray="3 3"`) +
      p("M40 36C34 28 32 25 32 21A8 8 0 0 1 48 21C48 25 46 28 40 36Z", C.red) + c(40, 21, 3, C.white, thin),
  },
  "capitales-monde": {
    tint: "accent",
    art: () =>
      r(12, 26, 11, 24, 2, C.blue) + r(39, 22, 11, 28, 2, C.orange) +
      p("M23 50V22Q31 10 39 22V50Z", C.gold) + p("M31 16V9") +
      r(28, 40, 6, 10, 3, C.ink, none) +
      [30, 37, 44].map((y) => r(15.5, y, 4, 3.5, 0.5, C.white, none)).join("") +
      [26, 33, 40].map((y) => r(42.5, y, 4, 3.5, 0.5, C.white, none)).join("") +
      c(31, 28, 3, C.white, thin),
  },
  "drapeaux-monde": {
    tint: "tassel",
    art: () =>
      p("M16 10V52", "none", ' stroke-width="3"') +
      p("M17 13C26 8 33 18 48 12V34C33 40 26 30 17 35Z", C.green) +
      p("M18 14C27 10 34 19 47 14V23C34 28 27 19 18 23Z", C.gold, none) +
      star(32, 24, 5, C.white, thin) +
      p("M17 13C26 8 33 18 48 12V34C33 40 26 30 17 35Z") +
      c(16, 10, 3, C.gold, thin),
  },
  "rochers-mineraux": {
    tint: "bec",
    art: () =>
      p("M20 14H42L52 26L31 51L10 26Z", C.blue) +
      p("M10 26H52M20 14L25 26L31 14L37 26L42 14M25 26L31 51L37 26", "none", thin) +
      p("M21 16L14 24H22Z", C.sky, none) +
      sparkle(49, 13, 4.5),
  },
  nuages: {
    tint: "accent",
    art: () =>
      c(40, 21, 9, C.gold) +
      p("M40 8V10M53 21H51M49 12L48 13M31 12L32 13") +
      p("M17 46A8 8 0 0 1 17 30A12 12 0 0 1 39 28A9 9 0 0 1 46 46Z", C.white) +
      p("M22 39Q25 42 29 41", "none", ` stroke="${C.sky}" stroke-width="2.4"`),
  },
  fossiles: {
    tint: "tassel",
    art: () =>
      c(31, 31, 19, C.orange) +
      p("M31 31A3 3 0 0 1 37 31A6 6 0 0 1 25 31A9 9 0 0 1 43 31A12 12 0 0 1 19 31A15 15 0 0 1 34 16") +
      p("M44 40L48 43M36 46L37 50M24 45L22 49M15 37L12 39", "none", thin),
  },
};

const MIXES = {
  animaux: {
    tint: "tassel",
    art: () =>
      e(22, 17, 4.5, 10, C.white) + e(40, 17, 4.5, 10, C.white) +
      e(22, 17, 1.8, 6, C.pink, none) + e(40, 17, 1.8, 6, C.pink, none) +
      c(31, 35, 15, C.white) + dot(25, 32, 2.2) + dot(37, 32, 2.2) +
      p("M28.5 37H33.5L31 40Z", C.red, thin) + p("M31 40Q28 44 25 42M31 40Q34 44 37 42", "none", thin) +
      c(21, 38, 2.4, C.pink, none) + c(41, 38, 2.4, C.pink, none),
  },
  oiseaux: {
    tint: "accent",
    art: () =>
      p("M12 36Q31 58 50 36Z", C.brown) +
      e(22, 30, 7, 9, C.sky) + e(40, 30, 7, 9, C.cream) + e(31, 27, 7, 9.5, C.white) +
      p("M11 35Q31 42 51 35Q48 51 31 51Q14 51 11 35Z", C.brown) +
      p("M16 41L30 45M32 46L46 41", "none", ` stroke="${C.gold}" stroke-width="1.8"`),
  },
  plantes: {
    tint: "ok",
    art: () =>
      p("M31 34V22") +
      p("M31 26C20 28 13 20 13 12C23 11 31 17 31 26Z", C.green) +
      p("M31 23C34 13 42 10 50 12C49 21 41 26 31 23Z", C.green) +
      p("M18 34H44L40 52H22Z", C.orange) + r(16, 32, 30, 6, 2, C.red),
  },
  "plantes-champignons": {
    tint: "ok",
    art: () =>
      g("translate(40 24) rotate(30) scale(0.95)", leafShape(C.green)) +
      p("M22 34H30L31 49Q26 52 21 49Z", C.cream) +
      p("M10 35C10 17 42 17 42 35Z", C.orange) +
      c(21, 28, 2.6, C.white, none) + c(31, 27, 2.2, C.white, none),
  },
  geographie: {
    tint: "accent",
    art: () =>
      p("M8 46L24 18L34 34L40 25L54 46Z", C.muted) +
      p("M18.5 27.5L24 18L29.5 27L26 25L23 28L21 25Z", C.white, thin) +
      p("M24 18V8") + p("M24 8L33 11L24 14Z", C.red, thin) +
      p("M8 46H54"),
  },
  "sciences-terre": {
    tint: "bec",
    art: () =>
      p("M26 22Q22 14 28 12Q31 7 36 12Q42 13 38 21Z", C.white, thin) +
      p("M9 50L24 24H38L53 50Z", C.brown) +
      p("M24 24H38L42 31L37 29L34 37L30 30L26 34L23 29L20 31Z", C.red, thin),
  },
  biologie: {
    tint: "ok",
    art: () =>
      p("M21 10C21 24 41 24 41 31S21 38 21 52", "none", ' stroke-width="5"') +
      p("M41 10C41 24 21 24 21 31S41 38 41 52", "none", ' stroke-width="5"') +
      p("M21 10C21 24 41 24 41 31S21 38 21 52", "none", ` stroke="${C.blue}" stroke-width="2.4"`) +
      p("M41 10C41 24 21 24 21 31S41 38 41 52", "none", ` stroke="${C.green}" stroke-width="2.4"`) +
      p("M23 13H39M23 49H39M26 19H36M26 43H36", "none", ` stroke="${C.orange}" stroke-width="2.4"`),
  },
  "region-france": {
    tint: "accent",
    art: () =>
      p("M31 8L33 20L37 34L45 52H37Q31 42 25 52H17L25 34L29 20Z", C.blue) +
      p("M24 34H38M27 24H35", "none", ' stroke-width="3"') +
      p("M12 52H50"),
  },
  "region-monde": {
    tint: "accent",
    art: () =>
      p("M10 48Q20 40 26 44", "none", ` stroke="${C.blue}" stroke-width="2.2" stroke-dasharray="2 4"`) +
      p("M52 11L11 28L26 34Z", C.white) +
      p("M52 11L26 34L30 50Z", C.sky) +
      p("M52 11L30 50L46 42Z", C.blue) +
      p("M26 34L30 50L34 41Z", C.orange, thin),
  },
  "region-royaume-uni": {
    tint: "bec",
    art: () =>
      r(22, 20, 18, 32, 2, C.gold) +
      p("M20 20L31 7L42 20Z", C.ink) +
      c(31, 29, 6, C.white, thin) + p("M31 25.5V29L33.5 30.5", "none", thin) +
      p("M27 40V48M35 40V48", "none", thin),
  },
};

const FALLBACK = {
  tint: "accent",
  art: () =>
    r(15, 11, 32, 40, 5, C.white) +
    p("M22 11V51", "none", ` stroke="${C.red}" stroke-width="2"`) +
    p("M28 24Q28 18 34 18Q40 18 40 24Q40 28 34 30V34", "none", ` stroke="${C.blue}" stroke-width="3.4"`) +
    c(34, 41, 2.2, C.blue, none),
};

export function hasAchievementLogo(badge) {
  if (badge.group === "category") return Boolean(QUIZ[badge.categoryId] || MIXES[badge.categoryId]);
  return Boolean(GLOBAL[badge.id]);
}

function sticker(tint, art) {
  const { back, edge } = TINTS[tint] || TINTS.accent;
  return (
    r(5, 5, 56, 56, 15, C.ink, none) +
    r(2, 2, 56, 56, 15, back, ' stroke-width="3"') +
    p("M8 14Q9 9 14 8", "none", ` stroke="${C.white}" stroke-width="2.4"`) +
    p("M52 46Q51 51 46 52", "none", ` stroke="${edge}" stroke-width="2.4"`) +
    g("translate(-1 -1)", art)
  );
}

function medal(tint, art) {
  const { back } = TINTS[tint] || TINTS.accent;
  return (
    p("M18 42L12 59L21 55L26 61L31 46Z", C.green) +
    p("M44 42L50 59L41 55L36 61L31 46Z", C.green) +
    c(33, 30, 26, C.ink, none) +
    c(30, 27, 26, C.gold, ' stroke-width="3"') +
    c(30, 27, 21, back, thin) +
    g("translate(30 27) scale(0.74) translate(-31 -31)", art) +
    c(50, 46, 9, C.green) +
    p("M45.5 46L48.8 49.3L54.5 43", "none", ` stroke="${C.white}" stroke-width="2.8"`)
  );
}

/** Contenu SVG du logo d’un succès. */
export function achievementLogoSvg(badge) {
  let body;
  if (badge.group === "category") {
    const domain = String(badge.id).startsWith("domain_");
    const entry = (domain && DOMAIN[badge.categoryId]) || QUIZ[badge.categoryId] || MIXES[badge.categoryId] || FALLBACK;
    const perfect = String(badge.id).startsWith("cat_perfect:") || String(badge.id).startsWith("domain_perfect:");
    body = perfect ? medal(entry.tint, entry.art()) : sticker(entry.tint, entry.art());
  } else {
    body = sticker(badge.tint, (GLOBAL[badge.id] || FALLBACK.art)());
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none" stroke="${C.ink}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${body}</svg>`;
}

const LOCK_SVG = `<svg class="ach-lock" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="${C.ink}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="10.5" fill="${C.white}"/><path d="M9 11V9a3 3 0 0 1 6 0v2"/><rect x="7.5" y="11" width="9" height="7" rx="1.5" fill="${C.muted}"/></svg>`;

const cache = new Map();

/** Élément du logo, identique dans la notification et dans Mon carnet. */
export function achievementLogo(badge, { locked = false } = {}) {
  const node = document.createElement("span");
  node.className = locked ? "ach-logo is-locked" : "ach-logo";
  node.dataset.ach = badge.id;
  node.setAttribute("aria-hidden", "true");
  if (!cache.has(badge.id)) cache.set(badge.id, achievementLogoSvg(badge));
  node.innerHTML = cache.get(badge.id) + (locked ? LOCK_SVG : "");
  return node;
}
