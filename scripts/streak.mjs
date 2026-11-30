// Génère assets/streak.svg : carte "Current Streak" avec un anneau dont la couleur dépend de la série
// (vert -> rouge foncé sur 9 jours) et des flammes animées autour du cercle.
// Node 20+, aucune dépendance. Aucun token requis (calendrier public du profil).
// Aperçu sans réseau : STREAK_DEMO=5 STREAK_OUT=/chemin/demo.svg node streak.mjs

import { writeFileSync } from "node:fs";

const TOKEN = process.env.GH_STATS_TOKEN;
const LOGIN = process.env.GH_OWNER || "ThomasPixelsOf";
const OUTPUT = process.env.STREAK_OUT || "assets/streak.svg";
const DEMO = process.env.STREAK_DEMO; // série simulée, pour tester le rendu

// Couleur de l'anneau selon le nombre de jours de série. A partir de 9 jours : même couleur, flammes au maximum.
const STEPS = [
  "#3fb950", // 1 vert
  "#1f8a3b", // 2 vert foncé
  "#f5d90a", // 3 jaune
  "#d4a800", // 4 jaune foncé
  "#ff9f1a", // 5 orange
  "#f06a00", // 6 orange foncé
  "#ff3b30", // 7 rouge
  "#c1121f", // 8 rouge foncé
  "#c1121f", // 9+ rouge foncé, flammes maximales
];
const NONE = "#6e7781"; // aucune série en cours

// ---- Données ----
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const fmt = (iso, withYear = false) => {
  const [y, m, d] = iso.split("-").map(Number);
  return `${MONTHS[m - 1]} ${d}${withYear ? `, ${y}` : ""}`;
};
const range = (a, b) => (a === b ? fmt(a) : `${fmt(a)} - ${fmt(b)}`);

// Source des données : le calendrier PUBLIC du profil (github.com/users/<login>/contributions), celui que tout le monde voit.
// Il inclut les contributions privées (si l'option du profil est activée), contrairement à l'API avec un token limité.
async function retry(fn, tries = 3) {
  let last;
  for (let i = 1; i <= tries; i++) {
    try {
      return await fn();
    } catch (e) {
      last = e;
      if (i < tries) await new Promise((r) => setTimeout(r, 2000 * i)); // nouvel essai après 2 s, puis 4 s
    }
  }
  throw last;
}

async function created() {
  const headers = { "User-Agent": "profile-streak", ...(TOKEN ? { Authorization: `Bearer ${TOKEN}` } : {}) };
  const res = await fetch(`https://api.github.com/users/${LOGIN}`, { headers });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} sur /users/${LOGIN}`);
  return new Date((await res.json()).created_at);
}

async function yearDays(year) {
  const res = await fetch(`https://github.com/users/${LOGIN}/contributions?from=${year}-01-01&to=${year}-12-31`, {
    headers: { "User-Agent": "profile-streak" },
  });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} sur le calendrier ${year}`);
  const html = await res.text();
  const dateOf = new Map();
  for (const m of html.matchAll(/data-date="(\d{4}-\d{2}-\d{2})"[^>]*?id="(contribution-day-component-[\d-]+)"/g)) dateOf.set(m[2], m[1]);
  const out = [];
  for (const m of html.matchAll(/<tool-tip[^>]*?for="(contribution-day-component-[\d-]+)"[^>]*>\s*([^<]*?)\s*<\/tool-tip>/g)) {
    const date = dateOf.get(m[1]);
    if (!date) continue;
    const num = /^([\d,]+) contribution/.exec(m[2]);
    out.push({ date, count: num ? Number(num[1].replace(/,/g, "")) : 0 });
  }
  if (!out.length) throw new Error(`calendrier ${year} illisible : le format de la page GitHub a peut-etre change`);
  return out;
}

async function loadDays() {
  const start = await retry(created);
  const now = new Date();
  const today = now.toISOString().slice(0, 10);
  const byDate = new Map();
  for (let y = start.getUTCFullYear(); y <= now.getUTCFullYear(); y++) {
    for (const d of await retry(() => yearDays(y))) byDate.set(d.date, d.count);
  }
  const days = [...byDate]
    .map(([date, count]) => ({ date, count }))
    .filter((d) => d.date <= today && d.date >= start.toISOString().slice(0, 10))
    .sort((a, b) => a.date.localeCompare(b.date));
  const total = days.reduce((a, d) => a + d.count, 0);
  return { days, total, since: start.toISOString().slice(0, 10) };
}

function streaks(days) {
  // plus longue série
  let best = { len: 0, start: "", end: "" }, run = null;
  for (const d of days) {
    if (d.count > 0) {
      run = run ? { ...run, len: run.len + 1, end: d.date } : { len: 1, start: d.date, end: d.date };
      if (run.len > best.len) best = run;
    } else run = null;
  }
  // série en cours : si aujourd'hui n'a pas encore de contribution, la série d'hier n'est pas perdue
  let i = days.length - 1;
  if (i >= 0 && days[i].count === 0) i--;
  let cur = { len: 0, start: "", end: "" };
  for (; i >= 0 && days[i].count > 0; i--) {
    cur = { len: cur.len + 1, start: days[i].date, end: cur.end || days[i].date };
  }
  return { cur, best };
}

const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
let data;
if (DEMO !== undefined) {
  const n = Number(DEMO);
  const bestLen = process.env.STREAK_DEMO_BEST !== undefined ? Number(process.env.STREAK_DEMO_BEST) : 12;
  data = {
    total: 734, since: "2025-08-11", year: 700, month: 89, monthName: "November",
    cur: { len: n, start: "2026-11-02", end: "2026-11-30" },
    best: { len: bestLen, start: "2026-09-04", end: "2026-09-15" },
  };
} else {
  const { days, total, since } = await loadDays();
  const now = new Date();
  const ym = now.toISOString().slice(0, 7);
  const y = now.toISOString().slice(0, 4);
  const sum = (prefix) => days.filter((d) => d.date.startsWith(prefix)).reduce((a, d) => a + d.count, 0);
  data = { total, since, year: sum(y), month: sum(ym), monthName: MONTH_NAMES[now.getUTCMonth()], ...streaks(days) };
}

// ---- Rendu ----
const mix = (hex, t) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const m = (v) => Math.round(v + (255 - v) * t).toString(16).padStart(2, "0");
  return `#${m(r)}${m(g)}${m(b)}`;
};

const W = 640, H = 215, CY = 100, R = 40;

// Flamme UNIFIEE : une seule couronne de feu autour de l'anneau, faite de langues effilées aux flancs creux qui se penchent,
// vacillent et dansent autour du cercle (une vague de hauteur fait le tour). 3 couches (base, milieu, coeur chaud) à des vitesses
// différentes. Plus la série est longue, plus la flamme est haute, dense et vive. Animation SMIL (8 formes en boucle).
const FLAME_FRAMES = 8;
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function flameFrames(T, seed) {
  const rand = rng(seed);
  return Array.from({ length: FLAME_FRAMES }, () =>
    Array.from({ length: T }, () => ({ h: 0.45 + 0.55 * rand(), lean: rand() - 0.5 }))
  );
}
function flameD(cx, level, ampScale, hole, T, fr, f) {
  const amp = Math.min(50, 14 + 4 * level) * ampScale; // hauteur maximale (50 : limite de la carte)
  const half = Math.PI / T; // demi-largeur angulaire d'une langue
  const wb = R * half * 0.85; // demi-largeur de la base d'une langue
  const q = (x, y) => `${x.toFixed(1)},${y.toFixed(1)}`;
  let d = "";
  for (let i = 0; i < T; i++) {
    const th = -Math.PI / 2 + (2 * Math.PI * i) / T; // langue 0 en haut
    const up = 0.5 + 0.5 * Math.cos(th + Math.PI / 2); // 1 en haut, 0 en bas
    // le feu MONTE : la direction de la langue est surtout vers le haut, un peu vers l'extérieur sur les côtés
    const ar = 0.3 + 0.7 * Math.pow(1 - up, 2); // part de direction radiale (1 = vers l'extérieur)
    let ux = ar * Math.cos(th), uy = ar * Math.sin(th) - (1 - ar);
    const un = Math.hypot(ux, uy);
    ux /= un; uy /= un;
    const vx = -uy, vy = ux; // perpendiculaire (largeur de la langue)
    const bx = cx + (R + 1) * Math.cos(th), by = CY + (R + 1) * Math.sin(th); // pied de la langue sur l'anneau
    const wave = 0.7 + 0.3 * Math.cos((2 * Math.PI * f) / FLAME_FRAMES - (4 * Math.PI * i) / T); // la hauteur "fait le tour"
    const h = amp * (0.15 + 0.85 * Math.pow(up, 1.2)) * fr[i].h * wave + 3;
    const lean = fr[i].lean * wb * 1.1; // la pointe se penche à gauche ou à droite
    const tx = bx + ux * h + vx * lean, ty = by + uy * h + vy * lean; // pointe
    const blx = bx - vx * wb, bly = by - vy * wb, brx = bx + vx * wb, bry = by + vy * wb; // pied gauche / droit
    // flancs creux : les points de contrôle sont près de l'axe, donc la langue s'effile vers la pointe
    const clx = bx - vx * wb * 0.2 + ux * h * 0.5 + vx * lean * 0.5, cly = by - vy * wb * 0.2 + uy * h * 0.5 + vy * lean * 0.5;
    const crx = bx + vx * wb * 0.2 + ux * h * 0.5 + vx * lean * 0.5, cry = by + vy * wb * 0.2 + uy * h * 0.5 + vy * lean * 0.5;
    d += `${i === 0 ? "M" : "L"}${q(blx, bly)}Q${q(clx, cly)} ${q(tx, ty)}Q${q(crx, cry)} ${q(brx, bry)}`;
  }
  return `${d}ZM${(cx - hole).toFixed(1)},${CY}a${hole},${hole} 0 1,0 ${2 * hole},0a${hole},${hole} 0 1,0 ${-2 * hole},0Z`;
}
const flameLayer = (cx, level, ampScale, hole, fill, opacity, seed, speed) => {
  const T = 11 + level; // 12 à 21 langues
  const ds = flameFrames(T, seed).map((fr, f) => flameD(cx, level, ampScale, hole, T, fr, f));
  const keyTimes = Array.from({ length: FLAME_FRAMES + 1 }, (_, i) => (i / FLAME_FRAMES).toFixed(3)).join(";");
  const keySplines = Array.from({ length: FLAME_FRAMES }, () => "0.4 0 0.6 1").join(";");
  const dur = ((2.2 - 0.09 * level) / speed).toFixed(2); // plus la série est longue, plus ça bouge vite
  return `<path fill-rule="evenodd" fill="${fill}" opacity="${opacity}" d="${ds[0]}"><animate attributeName="d" dur="${dur}s" repeatCount="indefinite" calcMode="spline" keyTimes="${keyTimes}" keySplines="${keySplines}" values="${[...ds, ds[0]].join(";")}"/></path>`;
};

// Série à 0 : le feu est éteint. 3 filets de fumée bien répartis sur le haut du cercle et 2 étincelles qui s'essoufflent.
function smokeFx(cx) {
  const onRing = (dx) => CY - Math.sqrt(R * R - dx * dx) - 1; // y du haut de l'anneau à cette abscisse
  const wisps = [[-26, 0, -7], [0, 1.9, 5], [26, 3.4, 8]]
    .map(([dx, delay, drift]) => `<circle class="sm" style="--dx:${drift}px;animation-delay:-${delay}s" cx="${cx + dx}" cy="${onRing(dx)}" r="5" fill="#8b949e"/>`)
    .join("");
  const sparks = [[-14, 1.1, -3], [15, 2.4, 4]]
    .map(([dx, delay, drift]) => `<circle class="sk" style="--dx:${drift}px;animation-delay:-${delay}s" cx="${cx + dx}" cy="${onRing(dx)}" r="1.5" fill="#ff9f1a"/>`)
    .join("");
  return `<g filter="url(#smk)">${wisps}</g>${sparks}`;
}

// Un anneau avec sa flamme : la couleur et la taille de la flamme dépendent du nombre de jours (même règle pour la série en cours et la plus longue).
function ring(cx, n, title, dates, id) {
  const rainbow = n > 9; // au-dessus de 9 jours : arc-en-ciel animé
  const color = n === 0 ? NONE : rainbow ? "#c084fc" : STEPS[Math.min(n, 9) - 1];
  const level = Math.min(n, 10);
  const amp = Math.min(50, 14 + 4 * level);
  let flames = "";
  let defs = `<radialGradient id="halo${id}"><stop offset="0.55" stop-color="${color}" stop-opacity="0.28"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></radialGradient>`;
  if (level > 0) {
    defs += `<radialGradient id="fg${id}" gradientUnits="userSpaceOnUse" cx="${cx}" cy="${CY}" r="${(R + 2 + amp).toFixed(1)}"><stop offset="${(R / (R + 2 + amp)).toFixed(2)}" stop-color="${color}"/><stop offset="0.55" stop-color="${color}"/><stop offset="1" stop-color="${mix(color, 0.6)}" stop-opacity="0.35"/></radialGradient>`;
    flames =
      flameLayer(cx, level, 1, R - 1, rainbow ? "url(#rb)" : `url(#fg${id})`, 0.95, 11, 1) +
      flameLayer(cx, level, 0.72, R - 1, rainbow ? "#ffe9a8" : mix(color, 0.35), 0.92, 19, 1.35) +
      flameLayer(cx, level, 0.42, R - 1, rainbow ? "#ffffff" : mix(color, 0.8), 0.95, 29, 1.9);
  }
  return (
    `<defs>${defs}</defs>` +
    (n === 0 ? smokeFx(cx) : "") +
    (level > 0 ? `<circle cx="${cx}" cy="${CY}" r="${R + 24}" fill="url(#halo${id})"/>` : "") +
    `<g class="${rainbow ? "rb" : ""}"><g filter="url(#soft)">${flames}</g>` +
    `<circle cx="${cx}" cy="${CY}" r="${R}" fill="none" stroke="${rainbow ? "url(#rb)" : color}" stroke-width="5"/></g>` +
    `<text class="big" x="${cx}" y="${CY + 10}" text-anchor="middle" style="font-size:32px">${n}</text>` +
    `<text class="lbl" x="${cx}" y="173" text-anchor="middle" style="font-weight:600;fill:${rainbow ? "url(#rb)" : color}">${title}</text>` +
    `<text class="sub m" x="${cx}" y="192" text-anchor="middle">${n ? range(dates.start, dates.end) : "-"}</text>`
  );
}

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="Segoe UI, Ubuntu, Sans-Serif">
<style>
  text{fill:#434d58}
  .m{fill:#6e7781}
  .s{fill:#434d58;font-weight:700}
  .div{stroke:#d0d7de}
  .big{font-size:28px;font-weight:700}
  .lbl{font-size:14px}
  .sub{font-size:12px}
  .sm{transform-box:fill-box;transform-origin:center;animation:sm 3.6s ease-out infinite}
  @keyframes sm{0%{opacity:0;transform:translate(0,0) scale(.5)}25%{opacity:.26}100%{opacity:0;transform:translate(var(--dx),-48px) scale(2.6)}}
  .sk{animation:sk 2.6s ease-out infinite}
  @keyframes sk{0%{opacity:0;transform:translate(0,0)}12%{opacity:.9}100%{opacity:0;transform:translate(var(--dx),-32px) scale(.3)}}
  .rb{animation:hue 6s linear infinite}
  @keyframes hue{to{filter:hue-rotate(360deg)}}
  @media (prefers-color-scheme: dark){text{fill:#c9d1d9}.m{fill:#8b949e}.s{fill:#c9d1d9}.div{stroke:#30363d}}
</style>
<defs>
  <linearGradient id="rb" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#ff3b30"/><stop offset="0.2" stop-color="#ff9f1a"/><stop offset="0.4" stop-color="#f5d90a"/><stop offset="0.6" stop-color="#3fb950"/><stop offset="0.8" stop-color="#2f9bff"/><stop offset="1" stop-color="#a855f7"/></linearGradient>
  <filter id="smk" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2.2"/></filter>
  <filter id="soft" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="0.8"/></filter>
</defs>
<line class="div" x1="213" y1="45" x2="213" y2="180"/>
<line class="div" x1="427" y1="45" x2="427" y2="180"/>

<text class="big" x="106" y="80" text-anchor="middle">${data.total}</text>
<text class="lbl" x="106" y="104" text-anchor="middle">Total Contributions</text>
<text class="sub m" x="106" y="123" text-anchor="middle">${fmt(data.since, true)} - Present</text>
<text class="sub m" x="106" y="154" text-anchor="middle">This year · <tspan class="s">${data.year}</tspan></text>
<text class="sub m" x="106" y="174" text-anchor="middle">This month · <tspan class="s">${data.month}</tspan></text>

${ring(320, data.cur.len, "Current Streak", data.cur, "c")}
${ring(534, data.best.len, "Longest Streak", data.best, "b")}
</svg>
`;

writeFileSync(OUTPUT, svg);
console.log(`OK : série en cours ${data.cur.len} j, plus longue ${data.best.len} j, total ${data.total} (année ${data.year}, mois ${data.month}) -> ${OUTPUT}`);
