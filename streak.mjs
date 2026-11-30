// Génère streak.svg : carte "Current Streak" avec un anneau dont la couleur dépend de la série
// (vert -> rouge foncé sur 9 jours) et des flammes animées autour du cercle.
// Node 20+, aucune dépendance. Variable d'environnement : GH_STATS_TOKEN (lecture des contributions).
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

async function gql(query, variables) {
  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: { Authorization: `Bearer ${TOKEN}`, "User-Agent": "profile-streak", "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables }),
  });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} sur graphql`);
  const json = await res.json();
  if (json.errors) throw new Error(`GraphQL : ${JSON.stringify(json.errors).slice(0, 300)}`);
  return json.data;
}

async function loadDays() {
  if (!TOKEN) throw new Error("GH_STATS_TOKEN manquant");
  const q = `query($login:String!,$from:DateTime!,$to:DateTime!){user(login:$login){createdAt
    contributionsCollection(from:$from,to:$to){contributionCalendar{totalContributions
    weeks{contributionDays{date contributionCount}}}}}}`;
  const first = await gql(`query($l:String!){user(login:$l){createdAt}}`, { l: LOGIN });
  const created = new Date(first.user.createdAt);
  const now = new Date();
  const days = [];
  let total = 0;
  for (let y = created.getUTCFullYear(); y <= now.getUTCFullYear(); y++) {
    const from = new Date(Math.max(created.getTime(), Date.UTC(y, 0, 1)));
    const to = new Date(Math.min(now.getTime(), Date.UTC(y, 11, 31, 23, 59, 59)));
    const d = await gql(q, { login: LOGIN, from: from.toISOString(), to: to.toISOString() });
    const cal = d.user.contributionsCollection.contributionCalendar;
    total += cal.totalContributions;
    for (const w of cal.weeks) for (const day of w.contributionDays) days.push({ date: day.date, count: day.contributionCount });
  }
  // une même date peut apparaitre à la jonction de deux années : on garde la plus grande valeur
  const byDate = new Map();
  for (const d of days) byDate.set(d.date, Math.max(byDate.get(d.date) || 0, d.count));
  const sorted = [...byDate].map(([date, count]) => ({ date, count })).sort((a, b) => a.date.localeCompare(b.date));
  return { days: sorted.filter((d) => d.date <= now.toISOString().slice(0, 10)), total, since: created.toISOString().slice(0, 10) };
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

let data;
if (DEMO !== undefined) {
  const n = Number(DEMO);
  data = { total: 734, since: "2025-08-11", cur: { len: n, start: "2026-11-02", end: "2026-11-30" }, best: { len: 12, start: "2026-09-04", end: "2026-09-15" } };
} else {
  const { days, total, since } = await loadDays();
  data = { total, since, ...streaks(days) };
}

// ---- Rendu ----
const mix = (hex, t) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const m = (v) => Math.round(v + (255 - v) * t).toString(16).padStart(2, "0");
  return `#${m(r)}${m(g)}${m(b)}`;
};

const n = data.cur.len;
const rainbow = n > 9; // au-dessus de 9 jours : arc-en-ciel animé
const color = n === 0 ? NONE : rainbow ? "#c084fc" : STEPS[Math.min(n, 9) - 1];
const level = Math.min(n, 10);

const W = 495, H = 195, CX = W / 2, CY = 92, R = 40;
let flames = "";
if (level > 0) {
  const count = 3 + 2 * level; // plus la série est longue, plus il y a de flammes (5 à 21)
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
      `<g transform="translate(${CX} ${CY}) rotate(${a})"><g transform="translate(0 ${-(R + 1)})">` +
      `<path class="f" style="animation-delay:-${delay}s" d="${path(h, w)}" fill="${fc}"/>` +
      `<path class="f" style="animation-delay:-${delay}s" d="${path(h * 0.55, w * 0.55)}" fill="${fi}"/>` +
      `</g></g>`;
  }
}

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="Segoe UI, Ubuntu, Sans-Serif">
<style>
  text{fill:#434d58}
  .m{fill:#6e7781}
  .div{stroke:#d0d7de}
  .big{font-size:28px;font-weight:700}
  .lbl{font-size:14px}
  .sub{font-size:12px}
  .f{transform-box:fill-box;transform-origin:50% 100%;animation:fl 1.1s ease-in-out infinite alternate}
  @keyframes fl{from{transform:scale(1.06,.8)}to{transform:scale(.9,1.1)}}
  .rb{animation:hue 6s linear infinite}
  @keyframes hue{to{filter:hue-rotate(360deg)}}
  @media (prefers-color-scheme: dark){text{fill:#c9d1d9}.m{fill:#8b949e}.div{stroke:#30363d}}
</style>
<defs>
  <linearGradient id="rb" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#ff3b30"/><stop offset="0.2" stop-color="#ff9f1a"/><stop offset="0.4" stop-color="#f5d90a"/><stop offset="0.6" stop-color="#3fb950"/><stop offset="0.8" stop-color="#2f9bff"/><stop offset="1" stop-color="#a855f7"/></linearGradient>
  <radialGradient id="halo"><stop offset="0.55" stop-color="${color}" stop-opacity="0.28"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></radialGradient>
  <filter id="soft" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="0.8"/></filter>
</defs>
<line class="div" x1="165" y1="48" x2="165" y2="148"/>
<line class="div" x1="330" y1="48" x2="330" y2="148"/>

<text class="big" x="82" y="97" text-anchor="middle">${data.total}</text>
<text class="lbl" x="82" y="124" text-anchor="middle">Total Contributions</text>
<text class="sub m" x="82" y="147" text-anchor="middle">${fmt(data.since, true)} - Present</text>

${level > 0 ? `<circle cx="${CX}" cy="${CY}" r="${R + 24}" fill="url(#halo)"/>` : ""}
<g class="${rainbow ? "rb" : ""}"><g filter="url(#soft)">${flames}</g>
<circle cx="${CX}" cy="${CY}" r="${R}" fill="none" stroke="${rainbow ? "url(#rb)" : color}" stroke-width="5"/></g>
<text class="big" x="${CX}" y="${CY + 10}" text-anchor="middle" style="font-size:32px">${n}</text>
<text class="lbl" x="${CX}" y="164" text-anchor="middle" style="font-weight:600;fill:${rainbow ? "url(#rb)" : color}">Current Streak</text>
<text class="sub m" x="${CX}" y="183" text-anchor="middle">${n ? range(data.cur.start, data.cur.end) : "-"}</text>

<text class="big" x="412" y="97" text-anchor="middle">${data.best.len}</text>
<text class="lbl" x="412" y="124" text-anchor="middle">Longest Streak</text>
<text class="sub m" x="412" y="147" text-anchor="middle">${data.best.len ? range(data.best.start, data.best.end) : "-"}</text>
</svg>
`;

writeFileSync(OUTPUT, svg);
console.log(`OK : série en cours ${n} j, plus longue ${data.best.len} j, total ${data.total} -> ${OUTPUT}`);
