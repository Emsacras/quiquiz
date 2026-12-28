/**
 * Génère une silhouette SVG fixe par pays de pays-monde.
 *
 * Source : Natural Earth 1:10m (domaine public), https://www.naturalearthdata.com/
 *   - ne_10m_admin_0_countries_fra : pays, point de vue français
 *   - ne_10m_admin_0_map_units : Guyane française, absente du fichier pays
 *
 * Usage :
 *   node scripts/build-country-outlines.mjs [dossier-geojson]
 * Sans dossier, les fichiers sont téléchargés dans le dossier temporaire.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(root, "public/assets/contours");
const INDEX_FILE = path.join(root, "public/js/country-outlines.js");

const NE_COMMIT = "ca96624a56bd078437bca8184e78163e5039ad19";
const NE_BASE = `https://raw.githubusercontent.com/nvkelso/natural-earth-vector/${NE_COMMIT}/geojson`;
const COUNTRIES = "ne_10m_admin_0_countries_fra.geojson";
const MAP_UNITS = "ne_10m_admin_0_map_units.geojson";

const WIDTH = 800;
const HEIGHT = 600;
const PAD = 48;
const FILL = "#1f3f7a";
const BACKGROUND = "#eef3fb";

/** Morceaux séparés dans Natural Earth qui complètent la silhouette. */
const EXTRA_PARTS = {
  CYP: ["ESB", "WSB"],
  FIN: ["ALD"],
  CUB: ["USG"],
};

/** Cadrage manuel [ouest, sud, est, nord] quand la règle générale ne convient pas.
 * Une longitude au-delà de 180 prolonge le cadre après l'antiméridien. */
const FRAMES = {
  USA: [-125, 24, -66, 50],
  FRA: [-6, 41, 10, 52],
  ESP: [-10, 35, 5, 44],
  PRT: [-10, 36, -6, 43],
  NOR: [4, 57, 32, 72],
  NLD: [3, 50, 8, 54],
  NZL: [165, -48, 179, -34],
  ECU: [-82, -6, -75, 2],
  MUS: [57, -21, 58, -19],
  SYC: [55.2, -4.9, 56, -4.1],
  PLW: [134, 6.8, 135, 8.2],
  FJI: [177, -19.5, 182, -16],
  NCL: [163.5, -23, 169, -19.5],
  SLB: [155, -12, 163, -6],
  TON: [-175.5, -21.6, -173.8, -18.5],
  MHL: [165, 4, 173, 12],
  ASM: [-171, -15, -169, -14],
  TWN: [119.3, 21.8, 122.1, 25.4],
  GNQ: [8, 0.5, 12, 4],
  JPN: [128.5, 30, 146, 46],
};

/** Archipels : on garde l'ensemble des îles. */
const ARCHIPELAGOS = new Set([
  "KIR", "MHL", "TUV", "FSM", "COK", "PYF", "TON", "WLF", "CPV", "BHS", "VUT",
  "SLB", "FJI", "COM", "STP", "VCT", "ATG", "KNA", "TTO", "BHR", "MLT", "WSM",
  "ASM", "IDN", "PHL", "NCL", "SYC", "PLW", "GRC",
]);

/** Archipels très dispersés : les îles sont grossies sur place pour rester visibles. */
const SPARSE = new Set([
  "KIR", "MHL", "TUV", "FSM", "COK", "PYF", "TON", "WLF", "ASM", "STP", "SYC", "VCT", "ATG",
]);

const RAD = Math.PI / 180;

function fold(value) {
  return String(value || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function slugify(value) {
  return fold(value).replace(/ /g, "-");
}

async function loadGeojson(dir, name) {
  const file = path.join(dir, name);
  if (!fs.existsSync(file)) {
    fs.mkdirSync(dir, { recursive: true });
    const response = await fetch(`${NE_BASE}/${name}`);
    if (!response.ok) throw new Error(`${name}: HTTP ${response.status}`);
    fs.writeFileSync(file, Buffer.from(await response.arrayBuffer()));
  }
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

function polygonsOf(geometry) {
  if (!geometry) return [];
  return geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
}

function bounds(points) {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const [x, y] of points) {
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 };
}

function union(list) {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const b of list) {
    x0 = Math.min(x0, b.x0);
    y0 = Math.min(y0, b.y0);
    x1 = Math.max(x1, b.x1);
    y1 = Math.max(y1, b.y1);
  }
  return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 };
}

function signedArea(ring) {
  let sum = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    sum += (ring[j][0] + ring[i][0]) * (ring[j][1] - ring[i][1]);
  }
  return sum / 2;
}

function area(ring) {
  return Math.abs(signedArea(ring));
}

function gap(a, b) {
  const dx = Math.max(0, a.x0 - b.x1, b.x0 - a.x1);
  const dy = Math.max(0, a.y0 - b.y1, b.y0 - a.y1);
  return Math.hypot(dx, dy);
}

/** Recolle les pays coupés par l'antiméridien en ouvrant le cercle au plus grand vide. */
function unwrap(polygons) {
  const spans = polygons
    .map((poly) => bounds(poly[0]))
    .map((b) => [b.x0, b.x1])
    .sort((a, b) => a[0] - b[0]);
  const merged = [];
  for (const span of spans) {
    const last = merged[merged.length - 1];
    if (last && span[0] <= last[1]) last[1] = Math.max(last[1], span[1]);
    else merged.push([...span]);
  }
  let widest = merged[0][0] + 360 - merged[merged.length - 1][1];
  let cut = null;
  for (let i = 1; i < merged.length; i += 1) {
    const empty = merged[i][0] - merged[i - 1][1];
    if (empty > widest) {
      widest = empty;
      cut = merged[i][0];
    }
  }
  if (cut === null) return polygons;
  return polygons.map((poly) => {
    if (bounds(poly[0]).x0 >= cut) return poly;
    return poly.map((ring) => ring.map(([x, y]) => [x + 360, y]));
  });
}

/** Projection azimutale équivalente de Lambert, centrée sur le pays. */
function projector(lon0, lat0) {
  const s0 = Math.sin(lat0 * RAD);
  const c0 = Math.cos(lat0 * RAD);
  return ([lon, lat]) => {
    const l = (lon - lon0) * RAD;
    const p = lat * RAD;
    const sp = Math.sin(p);
    const cp = Math.cos(p);
    const cl = Math.cos(l);
    const k = Math.sqrt(2 / Math.max(1e-9, 1 + s0 * sp + c0 * cp * cl));
    return [k * cp * Math.sin(l), -k * (c0 * sp - s0 * cp * cl)];
  };
}

function project(polygons) {
  const all = union(polygons.map((poly) => bounds(poly[0])));
  const toPlane = projector(all.cx, all.cy);
  return polygons.map((poly) => {
    const rings = poly.map((ring) => ring.slice(0, -1).map(toPlane));
    return { rings, box: bounds(rings[0]), area: area(rings[0]) };
  });
}

function inFrame(poly, [w, s, e, n]) {
  const b = bounds(poly[0]);
  const inside = (lon) => lon >= w && lon <= e;
  return (inside(b.cx) || inside(b.cx + 360)) && b.cy >= s && b.cy <= n;
}

/** Garde le bloc principal et ses voisins proches ; écarte les territoires lointains. */
function mainGroup(parts) {
  const sorted = [...parts].sort((a, b) => b.area - a.area);
  const main = sorted[0];
  const size = Math.max(main.box.w, main.box.h);
  const kept = [main];
  const rest = sorted.slice(1);
  let changed = true;
  while (changed) {
    changed = false;
    for (let i = 0; i < rest.length; i += 1) {
      const part = rest[i];
      const share = part.area / main.area;
      const reach = size * (share > 0.05 ? 0.6 : share > 0.005 ? 0.25 : 0.12);
      if (kept.some((other) => gap(part.box, other.box) <= reach)) {
        kept.push(part);
        rest.splice(i, 1);
        i -= 1;
        changed = true;
      }
    }
  }
  return kept;
}

function simplify(points, tolerance) {
  if (points.length < 4) return points;
  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;
  const stack = [[0, points.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    const [ax, ay] = points[a];
    const [bx, by] = points[b];
    const dx = bx - ax;
    const dy = by - ay;
    const len = dx * dx + dy * dy;
    let best = 0;
    let index = -1;
    for (let i = a + 1; i < b; i += 1) {
      const [px, py] = points[i];
      const t = len ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len)) : 0;
      const d = Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
      if (d > best) {
        best = d;
        index = i;
      }
    }
    if (best > tolerance) {
      keep[index] = 1;
      stack.push([a, index], [index, b]);
    }
  }
  return points.filter((_, i) => keep[i]);
}

function simplifyRing(ring, tolerance) {
  // Coupe l'anneau au point le plus éloigné du départ pour garder ses extrémités.
  let far = 0;
  let best = -1;
  for (let i = 1; i < ring.length; i += 1) {
    const d = Math.hypot(ring[i][0] - ring[0][0], ring[i][1] - ring[0][1]);
    if (d > best) {
      best = d;
      far = i;
    }
  }
  const first = simplify(ring.slice(0, far + 1), tolerance);
  const second = simplify([...ring.slice(far), ring[0]], tolerance);
  return [...first.slice(0, -1), ...second.slice(0, -1)];
}

/** Adoucit les contours très grossiers des micro-États. */
function smooth(ring) {
  const out = [];
  for (let i = 0; i < ring.length; i += 1) {
    const [ax, ay] = ring[i];
    const [bx, by] = ring[(i + 1) % ring.length];
    out.push([ax * 0.75 + bx * 0.25, ay * 0.75 + by * 0.25]);
    out.push([ax * 0.25 + bx * 0.75, ay * 0.25 + by * 0.75]);
  }
  return out;
}

function ringPath(ring) {
  const pts = [];
  for (const [x, y] of ring) {
    const p = [Math.round(x), Math.round(y)];
    const last = pts[pts.length - 1];
    if (!last || last[0] !== p[0] || last[1] !== p[1]) pts.push(p);
  }
  if (pts.length > 1 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1]) pts.pop();
  if (pts.length < 3) return "";
  let d = `M${pts[0][0]} ${pts[0][1]}l`;
  const steps = [];
  for (let i = 1; i < pts.length; i += 1) {
    steps.push(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  }
  d += steps.map((v, i) => (i && v >= 0 ? ` ${v}` : `${v}`)).join("");
  return `${d}z`;
}

function hull(points) {
  const pts = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list) => {
    const out = [];
    for (const p of list) {
      while (out.length >= 2 && cross(out[out.length - 2], out[out.length - 1], p) <= 0) out.pop();
      out.push(p);
    }
    out.pop();
    return out;
  };
  return [...half(pts), ...half([...pts].reverse())];
}

function buildSvg(code, source) {
  const frame = FRAMES[code];
  const framed = frame ? source.filter((poly) => inFrame(poly, frame)) : source;
  const polygons = unwrap(framed);
  const archipelago = ARCHIPELAGOS.has(code);
  let parts = project(polygons);
  if (!archipelago && !frame) {
    const kept = new Set(mainGroup(parts));
    const keptPolygons = polygons.filter((_, i) => kept.has(parts[i]));
    parts = project(keptPolygons);
  }

  const total = parts.reduce((sum, part) => sum + part.area, 0);
  if (!archipelago) parts = parts.filter((part) => part.area >= total * 0.0004);

  const extent = union(parts.map((part) => part.box));
  const fit = (box) => Math.min((WIDTH - PAD * 2) / box.w, (HEIGHT - PAD * 2) / box.h);
  const base = fit(extent);
  const largest = Math.max(...parts.map((part) => Math.max(part.box.w, part.box.h) * base));
  // Archipel clairsemé : grossissement commun pour garder les proportions entre îles.
  const sparse = SPARSE.has(code);
  const target = parts.length <= 4 ? 220 : 120;
  const zoom = sparse ? Math.max(1, target / largest) : 1;

  const placed = parts.map((part) => {
    const { cx, cy } = part.box;
    const size = Math.max(part.box.w, part.box.h) * base * zoom;
    const grow = sparse && size < 26 ? zoom * (26 / size) : zoom;
    const rings = part.rings.map((ring) => ring.map(([x, y]) => [cx + (x - cx) * grow, cy + (y - cy) * grow]));
    return { part, rings, box: bounds(rings[0]) };
  });

  const final = union(placed.map((item) => item.box));
  const scale = fit(final);
  const ox = WIDTH / 2 - final.cx * scale;
  const oy = HEIGHT / 2 - final.cy * scale;

  const paths = [];
  for (const { part, rings, box } of placed) {
    const size = Math.max(box.w, box.h) * scale;
    if (size < 3) continue;
    rings.forEach((ring, index) => {
      if (index > 0 && area(part.rings[index]) < part.area * 0.01) return;
      let screen = ring.map(([x, y]) => [x * scale + ox, y * scale + oy]);
      // Atolls en anneau : on remplit l'enveloppe pour qu'ils restent visibles.
      if (sparse && index === 0) {
        const shell = hull(screen);
        if (shell.length >= 3 && area(screen) < area(shell) * 0.5) screen = shell;
      }
      // Même sens pour tous les contours : les morceaux qui se chevauchent se fondent.
      let shaped = (signedArea(screen) > 0) === (index === 0) ? screen : screen.reverse();
      if (shaped.length < 40 && size > 20) shaped = smooth(shaped);
      paths.push(ringPath(simplifyRing(shaped, 0.7)));
    });
  }

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}">` +
    `<rect width="${WIDTH}" height="${HEIGHT}" fill="${BACKGROUND}"/>` +
    `<path fill="${FILL}" stroke="${FILL}" stroke-width="${sparse ? 5 : 1.5}" stroke-linejoin="round" d="${paths.join("")}"/>` +
    `</svg>\n`
  );
}

async function main() {
  const dir = process.argv[2] || path.join(os.tmpdir(), `natural-earth-${NE_COMMIT.slice(0, 8)}`);
  const countries = await loadGeojson(dir, COUNTRIES);
  const units = await loadGeojson(dir, MAP_UNITS);
  const quiz = JSON.parse(fs.readFileSync(path.join(root, "public/data/pays-monde.json"), "utf8"));
  const questions = quiz.groupes.flatMap((group) => group.questions);

  const byCode = new Map(countries.features.map((f) => [f.properties.ADM0_A3, f]));
  const byName = new Map();
  for (const key of ["NAME_EN", "NAME", "ADMIN", "NAME_LONG", "NAME_FR", "NAME_SORT", "NAME_ALT"]) {
    for (const f of countries.features) {
      const name = fold(f.properties[key]);
      if (name && !byName.has(name)) byName.set(name, f.properties.ADM0_A3);
    }
  }
  const guiana = units.features.find((f) => f.properties.GU_A3 === "GUF");
  byCode.set("GUF", guiana);
  byName.set(fold("French Guiana"), "GUF");

  fs.rmSync(OUT_DIR, { recursive: true, force: true });
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const slugs = [];
  const used = new Set();
  for (const question of questions) {
    const code = byName.get(fold(question.nom_scientifique)) || byName.get(fold(question.nom_commun));
    if (!code) throw new Error(`Pays introuvable : ${question.nom_scientifique}`);
    if (used.has(code)) throw new Error(`Pays en double : ${code}`);
    used.add(code);
    const source = [code, ...(EXTRA_PARTS[code] || [])].flatMap((c) => polygonsOf(byCode.get(c).geometry));
    const slug = slugify(question.nom_scientifique);
    fs.writeFileSync(path.join(OUT_DIR, `${slug}.svg`), buildSvg(code, source));
    slugs.push(slug);
  }

  const index = fs.readFileSync(INDEX_FILE, "utf8");
  const list = slugs.sort().map((slug) => `  "${slug}",`).join("\n");
  fs.writeFileSync(INDEX_FILE, index.replace(/new Set\(\[[\s\S]*?\]\)/, `new Set([\n${list}\n])`));
  console.log(`${slugs.length} contours écrits dans ${path.relative(root, OUT_DIR)}`);
}

await main();
