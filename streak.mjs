// Génère streak.svg : carte "Current Streak" avec un anneau dont la couleur dépend de la série
// (vert -> rouge foncé sur 9 jours) et des flammes animées autour du cercle.
// Node 20+, aucune dépendance. Aucun token requis (calendrier public du profil).
// Aperçu sans réseau : STREAK_DEMO=5 STREAK_OUT=/chemin/demo.svg node streak.mjs

import { writeFileSync } from "node:fs";

const TOKEN = process.env.GH_STATS_TOKEN;
const LOGIN = process.env.GH_OWNER || "ThomasPixelsOf";
const OUTPUT = process.env.STREAK_OUT || "streak.svg";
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
  const start = await created();
  const now = new Date();
  const today = now.toISOString().slice(0, 10);
  const byDate = new Map();
  for (let y = start.getUTCFullYear(); y <= now.getUTCFullYear(); y++) {
    for (const d of await yearDays(y)) byDate.set(d.date, d.count);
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

// Un anneau avec ses flammes : la couleur et les flammes dépendent du nombre de jours (même règle pour la série en cours et la plus longue).
function ring(cx, n, title, dates, id) {
  const rainbow = n > 9; // au-dessus de 9 jours : arc-en-ciel animé
  const color = n === 0 ? NONE : rainbow ? "#c084fc" : STEPS[Math.min(n, 9) - 1];
  const level = Math.min(n, 10);
  let flames = "";
  if (level > 0) {
    const count = 3 + 2 * level; // plus la série est longue, plus il y a de flammes (5 à 23)
    const scale = 0.55 + 0.07 * level; // et plus elles sont hautes
    const inner = mix(color, 0.55);
    const SPAN = 125; // les flammes couvrent le haut du cercle, de -125 à +125 degrés
    for (let k = 0; k < count; k++) {
      const a = count === 1 ? 0 : -SPAN + (2 * SPAN * k) / (count - 1);
      const noise = 0.75 + 0.25 * Math.abs(Math.sin(k * 2.3 + 1.1)); // hauteurs variées, stables d'un run à l'autre
      const top = 1 - Math.abs(a) / 170; // plus hautes en haut du cercle, plus basses sur les côtés
      const h = 34 * scale * noise * (0.5 + 0.5 * top), w = h * 0.5;
      const path = (hh, ww) =>
        `M0,0 C${-ww},${-hh * 0.35} ${-ww * 0.6},${-hh * 0.72} 0,${-hh} C${ww * 0.6},${-hh * 0.72} ${ww},${-hh * 0.35} 0,0Z`;
      const delay = ((k * 0.37) % 1.1).toFixed(2);
      const hue = Math.round((360 * k) / count);
      const fc = rainbow ? `hsl(${hue} 95% 55%)` : color;
      const fi = rainbow ? `hsl(${hue} 100% 78%)` : inner;
      flames +=
        `<g transform="translate(${cx} ${CY}) rotate(${a})"><g transform="translate(0 ${-(R + 1)})">` +
        `<path class="f" style="animation-delay:-${delay}s" d="${path(h, w)}" fill="${fc}"/>` +
        `<path class="f" style="animation-delay:-${delay}s" d="${path(h * 0.55, w * 0.55)}" fill="${fi}"/>` +
        `</g></g>`;
    }
  }
  return (
    `<defs><radialGradient id="halo${id}"><stop offset="0.55" stop-color="${color}" stop-opacity="0.28"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></radialGradient></defs>` +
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
  .f{transform-box:fill-box;transform-origin:50% 100%;animation:fl 1.1s ease-in-out infinite alternate}
  @keyframes fl{from{transform:scale(1.06,.8)}to{transform:scale(.9,1.1)}}
  .rb{animation:hue 6s linear infinite}
  @keyframes hue{to{filter:hue-rotate(360deg)}}
  @media (prefers-color-scheme: dark){text{fill:#c9d1d9}.m{fill:#8b949e}.s{fill:#c9d1d9}.div{stroke:#30363d}}
</style>
<defs>
  <linearGradient id="rb" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#ff3b30"/><stop offset="0.2" stop-color="#ff9f1a"/><stop offset="0.4" stop-color="#f5d90a"/><stop offset="0.6" stop-color="#3fb950"/><stop offset="0.8" stop-color="#2f9bff"/><stop offset="1" stop-color="#a855f7"/></linearGradient>
  <filter id="soft" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="0.8"/></filter>
</defs>
<line class="div" x1="213" y1="45" x2="213" y2="180"/>
<line class="div" x1="427" y1="45" x2="427" y2="180"/>

<text class="big" x="106" y="80" text-anchor="middle">${data.total}</text>
<text class="lbl" x="106" y="104" text-anchor="middle">Total Contributions</text>
<text class="sub m" x="106" y="123" text-anchor="middle">${fmt(data.since, true)} - Present</text>
<text class="sub m" x="106" y="154" text-anchor="middle">This year · <tspan class="s">${data.year}</tspan></text>
<text class="sub m" x="106" y="174" text-anchor="middle">${data.monthName} · <tspan class="s">${data.month}</tspan></text>

${ring(320, data.cur.len, "Current Streak", data.cur, "c")}
${ring(534, data.best.len, "Longest Streak", data.best, "b")}
</svg>
`;

writeFileSync(OUTPUT, svg);
console.log(`OK : série en cours ${data.cur.len} j, plus longue ${data.best.len} j, total ${data.total} (année ${data.year}, mois ${data.month}) -> ${OUTPUT}`);
