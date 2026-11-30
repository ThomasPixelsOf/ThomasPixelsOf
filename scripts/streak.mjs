// Generates assets/streak.svg: "Current Streak" card with a ring whose color depends on the streak
// (green -> dark red over 9 days) and animated flames around the circle.
// Node 20+, no dependencies. No token required (public profile calendar).
// Offline preview: STREAK_DEMO=5 STREAK_OUT=/path/demo.svg node streak.mjs

import { writeFileSync } from "node:fs";

const TOKEN = process.env.GH_STATS_TOKEN;
const LOGIN = process.env.GH_OWNER || "ThomasPixelsOf";
const OUTPUT = process.env.STREAK_OUT || "assets/streak.svg";
const DEMO = process.env.STREAK_DEMO; // simulated streak, to test the rendering

// Ring color according to the number of streak days: green (1), yellow (2-3), orange (4), dark orange (5), orange-red (6), red (7),
// dark red (8), blue (9), purple (10), white-grey (11), then the metals silver (12), gold (13), platinum (14), diamond (15)
// and the animated rainbow from day 16. Flames are at their maximum from day 9 on.
const STEPS = [
  "#3fb950", // 1 green
  "#f5d90a", // 2 yellow
  "#d4a800", // 3 dark yellow
  "#ff9f1a", // 4 orange
  "#f06a00", // 5 dark orange
  "#f9500f", // 6 orange-red
  "#ff3b30", // 7 red
  "#c1121f", // 8 dark red
  "#2f81f7", // 9 blue
  "#9333ea", // 10 purple
  "#cdd2d8", // 11 white-grey: the same flame with all the saturation removed
];
// Days 12-15: metals in order of rarity. Each one has a base color, a light and a dark tone (shiny gradient),
// a flame tint and the shape of its particles.
const METALS = {
  12: { base: "#b4bdc9", light: "#eef2f7", dark: "#7b8794", flame: "#9ea8b6", shape: "flake" }, // silver
  13: { base: "#e4b21c", light: "#fff0a0", dark: "#9a6a00", flame: "#f2c230", shape: "flake" }, // gold
  14: { base: "#cfe4f6", light: "#ffffff", dark: "#8fb0cf", flame: "#c4dcf0", shape: "diamond" }, // platinum
  15: { base: "#5ad7ff", light: "#e6fbff", dark: "#1f86c9", flame: "#7fe0ff", shape: "sparkle" }, // diamond
};
const NONE = "#6e7781"; // no current streak

// ---- Data ----
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const fmt = (iso, withYear = false) => {
  const [y, m, d] = iso.split("-").map(Number);
  return `${MONTHS[m - 1]} ${d}${withYear ? `, ${y}` : ""}`;
};
const range = (a, b) => (a === b ? fmt(a) : `${fmt(a)} - ${fmt(b)}`);

// Data source: the PUBLIC profile calendar (github.com/users/<login>/contributions), the one everybody sees.
// It includes private contributions (if the profile option is enabled), unlike the API with a limited token.
async function retry(fn, tries = 3) {
  let last;
  for (let i = 1; i <= tries; i++) {
    try {
      return await fn();
    } catch (e) {
      last = e;
      if (i < tries) await new Promise((r) => setTimeout(r, 2000 * i)); // retry after 2 s, then 4 s
    }
  }
  throw last;
}

async function created() {
  const headers = { "User-Agent": "profile-streak", ...(TOKEN ? { Authorization: `Bearer ${TOKEN}` } : {}) };
  const res = await fetch(`https://api.github.com/users/${LOGIN}`, { headers });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} on /users/${LOGIN}`);
  return new Date((await res.json()).created_at);
}

async function yearDays(year) {
  const res = await fetch(`https://github.com/users/${LOGIN}/contributions?from=${year}-01-01&to=${year}-12-31`, {
    headers: { "User-Agent": "profile-streak" },
  });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} on calendar ${year}`);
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
  if (!out.length) throw new Error(`calendar ${year} unreadable: the GitHub page format may have changed`);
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
  // longest streak
  let best = { len: 0, start: "", end: "" }, run = null;
  for (const d of days) {
    if (d.count > 0) {
      run = run ? { ...run, len: run.len + 1, end: d.date } : { len: 1, start: d.date, end: d.date };
      if (run.len > best.len) best = run;
    } else run = null;
  }
  // current streak: if today has no contribution yet, yesterday's streak is not lost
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

// SINGLE flame enveloping the circle: one body of fire, thick at the top with a big swaying tip,
// thinner on the sides and at the bottom, with ripples running up the flanks and merging into the tip.
// The longer the streak, the taller and more vivid the flame. SMIL animation in a continuous loop (12 shapes).
const FLAME_PTS = 120; // points of the silhouette
const FLAME_FRAMES = 12; // successive shapes of the animation
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
// smooth closed curve (Catmull-Rom converted to Bézier) passing through all the points
function smoothClosed(pts) {
  const n = pts.length;
  const f = (v) => v.toFixed(1);
  let d = `M${f(pts[0][0])},${f(pts[0][1])}`;
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
    d += `C${f(p1[0] + (p2[0] - p0[0]) / 6)},${f(p1[1] + (p2[1] - p0[1]) / 6)} ${f(p2[0] - (p3[0] - p1[0]) / 6)},${f(p2[1] - (p3[1] - p1[1]) / 6)} ${f(p2[0])},${f(p2[1])}`;
  }
  return d + "Z";
}
function flameD(cx, level, ampScale, hole, f, phase) {
  const amp = Math.min(50, 14 + 4 * level) * ampScale; // maximum height (50: card limit)
  const w = (2 * Math.PI * f) / FLAME_FRAMES;
  const sway = 0.2 * Math.sin(w + phase) + 0.08 * Math.sin(2 * w + 2 * phase); // sway of the tip (radians)
  const flick = 0.93 + 0.07 * Math.sin(w + phase + 0.5); // the height of the tip flickers very slightly
  const pts = [];
  for (let i = 0; i < FLAME_PTS; i++) {
    const th = (2 * Math.PI * i) / FLAME_PTS - Math.PI / 2;
    let delta = th - (-Math.PI / 2 + sway); // angle difference with the direction of the tip
    delta = Math.atan2(Math.sin(delta), Math.cos(delta));
    const d = Math.abs(delta);
    const body = 0.3 + 0.7 * Math.pow(0.5 + 0.5 * Math.cos(delta), 1.4); // wraps the whole circle, thicker at the top
    const ripple = 1 + 0.13 * Math.sin(4 * d + w + phase) + 0.08 * Math.sin(7 * d - 2 * w + 2 * phase); // crossing ripples, like the eddies of a fire
    const tip = Math.pow(Math.max(0, 1 - d / 0.9), 2.2); // UNE seule grande pointe
    const r = R + 3 + amp * 0.32 * body * ripple + amp * 0.68 * tip * flick;
    pts.push([cx + r * Math.cos(th), CY + r * Math.sin(th)]);
  }
  // silhouette + circular hole (fill-rule evenodd) so the inside of the ring stays empty
  return `${smoothClosed(pts)}M${(cx - hole).toFixed(1)},${CY}a${hole},${hole} 0 1,0 ${2 * hole},0a${hole},${hole} 0 1,0 ${-2 * hole},0Z`;
}
const flameLayer = (cx, level, ampScale, hole, fill, opacity, seed) => {
  const phase = seed * 0.37; // each layer is shifted in time
  const ds = Array.from({ length: FLAME_FRAMES }, (_, f) => flameD(cx, level, ampScale, hole, f, phase));
  const dur = ((4.4 - 0.1 * level) * (1 + (seed % 7) * 0.06)).toFixed(2); // slow, and out of sync from one layer to the next
  return `<path fill-rule="evenodd" fill="${fill}" opacity="${opacity}" d="${ds[0]}"><animate attributeName="d" dur="${dur}s" repeatCount="indefinite" values="${[...ds, ds[0]].join(";")}"/><animate attributeName="opacity" values="${opacity};${(opacity * 0.9).toFixed(2)};${opacity};${(opacity * 0.95).toFixed(2)};${opacity}" dur="${(2.3 * (1 + (seed % 5) * 0.09)).toFixed(2)}s" repeatCount="indefinite"/></path>`;
};

// Streak at 0: the fire is out. 3 wisps of smoke evenly spread over the top of the circle and 2 fading sparks.
function smokeFx(cx) {
  const onRing = (dx) => CY - Math.sqrt(R * R - dx * dx) - 1; // y of the top of the ring at this x
  const wisps = [[-26, 0, -5], [0, 1.9, 0], [26, 3.4, 5]]
    .map(([dx, delay, drift]) => `<circle class="sm" style="--dx:${drift}px;animation-delay:-${delay}s" cx="${cx + dx}" cy="${onRing(dx)}" r="5" fill="#8b949e"/>`)
    .join("");
  const sparks = [[-14, 1.1, -3], [15, 2.4, 3]]
    .map(([dx, delay, drift]) => `<circle class="sk" style="--dx:${drift}px;animation-delay:-${delay}s" cx="${cx + dx}" cy="${onRing(dx)}" r="1.5" fill="#ff9f1a"/>`)
    .join("");
  return `<g filter="url(#smk)">${wisps}</g>${sparks}`;
}

// Embers: small sparks rising from the crown of fire and dying out (the more days, the more of them).
// Metal particles: silver and gold flakes (round), platinum flecks (diamond shape) and diamond glints (4-point sparkle).
function glint(metal, i, x, y, dx, delay, dur, k) {
  const fill = [metal.light, metal.base, metal.flame][i % 3];
  const common = `class="em" style="--dx:${dx.toFixed(1)}px;animation-delay:-${delay.toFixed(2)}s;animation-duration:${dur.toFixed(2)}s" fill="${fill}"`;
  const p = (dx2, dy2) => `${(x + dx2 * k).toFixed(1)},${(y + dy2 * k).toFixed(1)}`;
  if (metal.shape === "sparkle") return `<path ${common} d="M${p(0, -4)} L${p(1, -1)} L${p(4, 0)} L${p(1, 1)} L${p(0, 4)} L${p(-1, 1)} L${p(-4, 0)} L${p(-1, -1)}Z"/>`;
  if (metal.shape === "diamond") return `<path ${common} d="M${p(0, -3)} L${p(2, 0)} L${p(0, 3)} L${p(-2, 0)}Z"/>`;
  return `<circle ${common} cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(1.6 * k).toFixed(1)}" stroke="${metal.dark}" stroke-width="0.4"/>`;
}

function embers(cx, level, color, rainbow, metal) {
  const n = 2 + Math.round(level * 0.6) + (metal ? 5 : 0); // 3 to 8 embers
  const rand = rng(97);
  let out = "";
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + (rand() - 0.5) * 2.4; // around the top of the ring
    const r = R + 8 + rand() * 16;
    const fill = rainbow ? `hsl(${Math.round(rand() * 360)} 100% 65%)` : mix(color, 0.45 + rand() * 0.45);
    if (metal) {
      // metal level: the particles are made of the metal itself
      const my = CY + r * Math.sin(a);
      out += glint(metal, i, cx + r * Math.cos(a), my, (r * Math.cos(a)) * 0.3 + (rand() - 0.5) * 3, rand() * 2.4, 1.6 + rand(), 1.15 + rand() * 0.9);
      continue;
    }
    out +=
      `<circle class="em" style="--dx:${((r * Math.cos(a)) * 0.3 + (rand() - 0.5) * 3).toFixed(1)}px;animation-delay:-${(rand() * 2.4).toFixed(2)}s;animation-duration:${(1.6 + rand()).toFixed(2)}s" ` +
      `cx="${(cx + r * Math.cos(a)).toFixed(1)}" cy="${(CY + r * Math.sin(a)).toFixed(1)}" r="${(1 + rand() * 1.2).toFixed(1)}" fill="${fill}"/>`;
  }
  return out;
}

// A ring with its flame: the color and size of the flame depend on the number of days (same rule for the current and the longest streak).
function ring(cx, n, title, dates, id) {
  const rainbow = n >= 16; // from day 16 on: animated rainbow
  const color = n === 0 ? NONE : rainbow ? "#c084fc" : METALS[n] ? METALS[n].base : STEPS[Math.min(n, STEPS.length) - 1];
  const level = Math.min(n, 10);
  const amp = Math.min(50, 14 + 4 * level);
  const white = n === 11;
  let flames = "";
  const metal = METALS[n];
  let defs = (metal ? `<linearGradient id="mt${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${metal.light}"/><stop offset="0.3" stop-color="${metal.base}"/><stop offset="0.55" stop-color="${metal.dark}"/><stop offset="0.8" stop-color="${metal.base}"/><stop offset="1" stop-color="${metal.light}"/></linearGradient><linearGradient id="lg${id}" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${metal.dark}"/><stop offset="0.5" stop-color="${metal.base}"/><stop offset="1" stop-color="${metal.dark}"/></linearGradient>` : "") + `<radialGradient id="halo${id}"><stop offset="0.55" stop-color="${color}" stop-opacity="0.28"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></radialGradient>`;
  if (level > 0) {
    defs += `<radialGradient id="fg${id}" gradientUnits="userSpaceOnUse" cx="${cx}" cy="${CY}" r="${(R + 2 + amp).toFixed(1)}"><stop offset="${(R / (R + 2 + amp)).toFixed(2)}" stop-color="${color}"/><stop offset="0.55" stop-color="${metal ? metal.flame : color}"/><stop offset="1" stop-color="${mix(color, 0.6)}" stop-opacity="0.35"/></radialGradient>`;
    flames =
      flameLayer(cx, level, 1, R - 1, rainbow ? "url(#rb)" : `url(#fg${id})`, 0.95, 11) +
      flameLayer(cx, level, 0.55, R - 1, rainbow ? "#ffffff" : mix(color, 0.7), rainbow ? 0.4 : 0.9, 29);
  }
  return (
    `<defs>${defs}</defs>` +
    (n === 0 ? smokeFx(cx) : "") +
    (level > 0 ? `<circle cx="${cx}" cy="${CY}" r="${R + 24}" fill="url(#halo${id})"/>` : "") +
    `<g class="${rainbow ? "rb" : ""}"><g filter="url(#soft)" class="fire" style="transform-origin:${cx}px ${CY + R}px">${flames}</g>${level > 0 ? embers(cx, level, color, rainbow, metal) : ""}` +
    `<circle cx="${cx}" cy="${CY}" r="${R}" fill="none" stroke="${rainbow ? "url(#rb)" : metal ? `url(#mt${id})` : color}" stroke-width="5"/></g>` +
    `<text class="big" x="${cx}" y="${CY + 10}" text-anchor="middle" style="font-size:32px">${n}</text>` +
    `<text class="lbl" x="${cx}" y="173" text-anchor="middle" style="font-weight:600;${white ? "" : `fill:${rainbow ? "url(#rb)" : metal ? `url(#lg${id})` : color}`}">${title}</text>` +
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
  .sk{transform-box:fill-box;transform-origin:center;animation:sk 2.6s ease-out infinite}
  @keyframes sk{0%{opacity:0;transform:translate(0,0)}12%{opacity:.9}100%{opacity:0;transform:translate(var(--dx),-32px) scale(.3)}}
  .fire{animation:fire 3.7s ease-in-out infinite}
  @keyframes fire{0%,100%{transform:skewX(0deg)}30%{transform:skewX(-1.2deg)}65%{transform:skewX(1.6deg)}}
  .em{transform-box:fill-box;transform-origin:center;animation:em 2s ease-out infinite}
  @keyframes em{0%{opacity:0;transform:translate(0,0) scale(1)}15%{opacity:.95}100%{opacity:0;transform:translate(var(--dx),-30px) scale(.3)}}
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
console.log(`OK: current streak ${data.cur.len} d, longest ${data.best.len} d, total ${data.total} (year ${data.year}, month ${data.month}) -> ${OUTPUT}`);
