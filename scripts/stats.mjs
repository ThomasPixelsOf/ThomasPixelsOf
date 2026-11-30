// Generates assets/languages.svg: languages of all your repos (public + private).
// Node 20+, no dependencies. Token required in the GH_STATS_TOKEN environment variable.

import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { linkOf } from "./lang-links.mjs";

const TOKEN = process.env.GH_STATS_TOKEN;
if (!TOKEN) throw new Error("GH_STATS_TOKEN manquant");

// ---- Settings ----
const EXCLUDE_FORKS = true;
const EXCLUDE_ARCHIVED = true;
const EXCLUDE_LANGS = new Set([]); // ex: ["HTML", "CSS", "Jupyter Notebook"]
const EXCLUDE_REPOS = new Set([]); // ex: ["ThomasPixelsOf/old-stuff"]
const TOP = 20; // all detected languages (the card grows by itself)
const OUTPUT = "assets/languages.svg";
// -------------------

const OWNER = process.env.GH_OWNER || "ThomasPixelsOf";
const headers = {
  Accept: "application/vnd.github+json",
  "X-GitHub-Api-Version": "2022-11-28",
  "User-Agent": "profile-language-stats",
};

// The token (GH_STATS_TOKEN) is limited to your account: GitHub refuses it organizations (403).
// For anything that is not yours, PUBLIC_TOKEN is used (the workflow's automatic token), which reads public data everywhere.
const PUBLIC_TOKEN = process.env.PUBLIC_TOKEN || "";
const isOwn = (url) => /api\.github\.com\/user\//i.test(url) || new RegExp("api\\.github\\.com/(users|repos)/" + OWNER + "(/|\\?|$)", "i").test(url);
const authFor = (url) => {
  const t = isOwn(url) ? TOKEN : PUBLIC_TOKEN;
  return t ? { Authorization: "Bearer " + t } : {};
};

async function gh(url) {
  const res = await fetch(url, { headers: { ...headers, ...authFor(url) } });
  if (!res.ok && !isOwn(url)) {
    console.log(`::warning title=languages::resource outside your account unreadable, ignored: ${res.status} on ${url}`);
    return null;
  }
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} on ${url}`);
  return res.json();
}

const ORGS = ["Oxides-Projects"]; // organizations whose repos also count

async function listRepos() {
  const repos = [];
  for (let page = 1; ; page++) {
    const batch = await gh(
      `https://api.github.com/user/repos?affiliation=owner&per_page=100&page=${page}`
    );
    repos.push(...batch);
    if (batch.length < 100) break;
  }
  for (const org of ORGS) {
    try {
      for (let page = 1; ; page++) {
        const batch = (await gh(`https://api.github.com/orgs/${org}/repos?type=public&per_page=100&page=${page}`)) || [];
        repos.push(...batch);
        if (batch.length < 100) break;
      }
    } catch (e) {
      console.log(`::warning title=languages::organization ${org} unreadable, ignored: ${e.message}`);
    }
  }
  return [...new Map(repos.map((r) => [r.full_name, r])).values()];
}

const repos = (await listRepos()).filter(
  (r) =>
    !(EXCLUDE_FORKS && r.fork) &&
    !(EXCLUDE_ARCHIVED && r.archived) &&
    !EXCLUDE_REPOS.has(r.full_name)
);

const totals = {};
// GitHub groups all JavaScript (js, jsx, mjs, cjs) and all TypeScript (ts, tsx, mts, cts) together: their bytes are split
// according to the actual size of the files of each extension in the repo, to tell them apart.
const FAMILY = {
  JavaScript: { js: "JavaScript", jsx: "JSX", mjs: "MJS", cjs: "CJS" },
  TypeScript: { ts: "TypeScript", tsx: "TSX", mts: "MTS", cts: "CTS" },
};
const SKIP_PATH = /(^|\/)(node_modules|dist|build|target|vendor|\.git)\/|\.min\./;
for (const r of repos) {
  const langs = (await gh(`https://api.github.com/repos/${r.full_name}/languages`)) || {};
  let tree = null;
  if (langs.JavaScript || langs.TypeScript) {
    try {
      const t = await gh(`https://api.github.com/repos/${r.full_name}/git/trees/${r.default_branch}?recursive=1`);
      tree = t.tree.filter((e) => e.type === "blob" && !SKIP_PATH.test(e.path));
    } catch (e) {
      console.log(`::warning title=languages::file tree unreadable, JS/TS not broken down: ${e.message}`);
    }
  }
  for (const [name, bytes] of Object.entries(langs)) {
    if (EXCLUDE_LANGS.has(name)) continue;
    const fam = FAMILY[name];
    const weights = {};
    if (fam && tree) {
      for (const e of tree) {
        const label = fam[e.path.split(".").pop().toLowerCase()];
        if (label) weights[label] = (weights[label] || 0) + e.size;
      }
    }
    const wsum = Object.values(weights).reduce((a, b) => a + b, 0);
    if (wsum > 0) {
      for (const [label, w] of Object.entries(weights)) totals[label] = (totals[label] || 0) + (bytes * w) / wsum;
    } else {
      totals[name] = (totals[name] || 0) + bytes;
    }
  }
}

const sum = Object.values(totals).reduce((a, b) => a + b, 0);
if (!sum) throw new Error("No language found: check the token and its permissions");

const top = Object.entries(totals)
  .sort((a, b) => b[1] - a[1])
  .slice(0, TOP)
  .map(([name, bytes]) => ({ name, pct: (bytes / sum) * 100 }));

// A FIXED color per language: the ones GitHub shows on your repos (official "linguist" palette),
// instead of a color per rank that changed language each time.
const LANG_COLORS = {
  TypeScript: "#3178c6", JavaScript: "#f1e05a", HTML: "#e34c26", CSS: "#563d7c", SCSS: "#c6538c",
  Python: "#3572A5", Java: "#b07219", Kotlin: "#A97BFF", Rust: "#dea584",
  C: "#555555", "C++": "#f34b7d", "C#": "#178600", PowerShell: "#012456",
  Shell: "#89e051", Batchfile: "#C1F12E", CMake: "#DA3434", Dockerfile: "#384d54",
  WGSL: "#1a5e9a", Markdown: "#083fa1", SVG: "#ff9900", Go: "#00ADD8", Vue: "#41b883",
  JSON: "#8a8a8a", InnoSetup: "#264b99", "Inno Setup": "#264b99",
  // per-extension variants (shades of the original language color to stay readable in the bar)
  TSX: "#5b9bd5", MTS: "#2a63a8", CTS: "#1f4f87", JSX: "#f8ec8f", MJS: "#cdbb3a", CJS: "#a89a2c",
};
// Unknown language: stable color computed from its name (never dependent on rank).
const colorOf = (name) =>
  LANG_COLORS[name] ||
  `hsl(${[...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7)} 55% 55%)`;
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

// ---- Rendering: one image (title + bar) then one small CLICKABLE image per language, assembled in the README.
// (A link cannot live inside an SVG shown through <img>: each language is therefore its own image, wrapped in a link.)
const W = 400, PAD = 20, BAR_W = W - PAD * 2;
const H = 70;
const MIN_W = 3; // minimum width of a segment: without it, very small languages get squashed into the rounded end and the bar looks cut off on the right

const total = top.reduce((a, b) => a + b.pct, 0);
let widths = top.map((l) => (l.pct / total) * BAR_W);
const nSmall = widths.filter((w) => w < MIN_W).length;
const bigSum = widths.filter((w) => w >= MIN_W).reduce((a, b) => a + b, 0);
const avail = BAR_W - nSmall * MIN_W;
widths = widths.map((w) => (w < MIN_W ? MIN_W : (w * avail) / bigSum));

let x = PAD;
const bar = top
  .map((l, i) => {
    const seg = `<rect x="${x.toFixed(2)}" y="48" width="${widths[i].toFixed(2)}" height="8" fill="${colorOf(l.name)}"/>`;
    x += widths[i];
    return seg;
  })
  .join("");

const STYLE = `<style>
  text{fill:#434d58}
  .title{font-size:16px;font-weight:600;fill:#8250df}
  @media (prefers-color-scheme: dark){text{fill:#c9d1d9} .title{fill:#a371f7}}
</style>`;
const FONT = "Segoe UI, Ubuntu, Sans-Serif";

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="${FONT}">
${STYLE}
<text class="title" x="${PAD}" y="32">Most Used Languages :</text>
<clipPath id="c"><rect x="${PAD}" y="48" width="${BAR_W}" height="8" rx="4"/></clipPath>
<g clip-path="url(#c)">${bar}</g>
</svg>
`;
writeFileSync(OUTPUT, svg);

// one image per language: left column = the most used (top to bottom), right column = the rest
const slug = (n) => n.toLowerCase().replace(/\+/g, "plus").replace(/#/g, "sharp").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const pctText = (p) => (p < 0.1 ? "&lt;0.1" : p.toFixed(1));
const ROW_H = 24;
const rows = Math.ceil(top.length / 2);
mkdirSync("assets/lang", { recursive: true });
const wanted = new Set();
const cells = top.map((l, i) => {
  const left = i < rows; // the left column starts at PAD to stay aligned with the bar
  const cx = left ? PAD + 5 : 5;
  const file = `assets/lang/${slug(l.name)}.svg`;
  const img = `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="${ROW_H}" viewBox="0 0 200 ${ROW_H}" font-family="${FONT}">
${STYLE}
<circle cx="${cx}" cy="13" r="5" fill="${colorOf(l.name)}"/>
<text x="${cx + 11}" y="17" font-size="12">${esc(l.name)} ${pctText(l.pct)}%</text>
</svg>
`;
  if (!existsSync(file) || readFileSync(file, "utf8").replace(/\r\n/g, "\n") !== img) writeFileSync(file, img);
  wanted.add(file.split("/").pop());
  return { l, file };
});
for (const f of readdirSync("assets/lang")) if (!wanted.has(f)) rmSync("assets/lang/" + f); // language gone: file removed

const cell = ({ l, file }) =>
  `<a href="${linkOf(l.name)}"><img src="${file}" alt="${esc(l.name)} ${pctText(l.pct)}%" width="200" height="${ROW_H}" align="top"></a>`;
const lines = [];
for (let r = 0; r < rows; r++) lines.push(cell(cells[r]) + (cells[r + rows] ? cell(cells[r + rows]) : "") + "<br/>");
const block = [
  "<!-- LANGS-START -->",
  "<!-- Block generated automatically by stats.mjs: any edit here will be overwritten. -->",
  `<img src="${OUTPUT}" alt="Most Used Languages"><br/>`,
  ...lines,
  "<!-- LANGS-END -->",
].join("\n");

let readme = readFileSync("README.md", "utf8");
const rcrlf = readme.includes("\r\n");
readme = readme.replace(/\r\n/g, "\n");
const re = /<!-- LANGS-START -->[\s\S]*?<!-- LANGS-END -->/;
if (re.test(readme)) readme = readme.replace(re, () => block);
else if (readme.includes("![](assets/languages.svg)")) readme = readme.replace("![](assets/languages.svg)", () => block);
else console.log("::warning title=languages::LANGS-START/END markers missing from the README: clickable legend not inserted");
writeFileSync("README.md", rcrlf ? readme.replace(/\n/g, "\r\n") : readme);

console.log(`OK: ${repos.length} repos, ${top.length} languages -> ${OUTPUT} + assets/lang/ + README`);
