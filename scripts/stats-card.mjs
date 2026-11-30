// Génère assets/stats-card.svg : carte "GitHub Stats" (commits de l'année ET commits au total, PRs, issues, repos contribués)
// avec le rang calculé comme github-readme-stats. Pas de "Total Stars Earned".
// Node 20+, aucune dépendance. Variable d'environnement : GH_STATS_TOKEN (lecture des contributions).
// Aperçu sans réseau : STATS_DEMO=1 STATS_OUT=/chemin/demo.svg node stats-card.mjs

import { writeFileSync } from "node:fs";

// En cas d'erreur, le message apparait dans une annotation visible sur la page du run GitHub Actions.
process.on("uncaughtException", (e) => {
  const msg = [...String(e.message)].filter((c) => c >= " ").join("").slice(0, 500);
  console.log("::error title=stats-card::" + msg);
  process.exit(1);
});

const TOKEN = process.env.GH_STATS_TOKEN;
const LOGIN = process.env.GH_OWNER || "ThomasPixelsOf";
const OUTPUT = process.env.STATS_OUT || "assets/stats-card.svg";
const DEMO = process.env.STATS_DEMO;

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

async function gql(query, variables) {
  return retry(async () => {
    const res = await fetch("https://api.github.com/graphql", {
      method: "POST",
      headers: { Authorization: `Bearer ${TOKEN}`, "User-Agent": "profile-stats-card", "Content-Type": "application/json" },
      body: JSON.stringify({ query, variables }),
    });
    if (!res.ok) throw new Error(`${res.status} ${res.statusText} sur graphql`);
    const json = await res.json();
    const msg = [...JSON.stringify(json.errors || "")].filter((c) => c >= " ").join("").slice(0, 300);
    if (!json.data) throw new Error("GraphQL : " + msg);
    // erreur partielle (ex : un champ interdit pour ce token) : on garde les données reçues et on le signale
    if (json.errors) console.log("::warning title=stats-card::" + msg);
    return json.data;
  });
}

async function load() {
  if (!TOKEN) throw new Error("GH_STATS_TOKEN manquant");
  const now = new Date();
  const lastYear = new Date(now.getTime() - 365 * 24 * 3600 * 1000);
  const main = await gql(
    `query($l:String!,$from:DateTime!,$mfrom:DateTime!){user(login:$l){createdAt followers{totalCount} pullRequests{totalCount} issues{totalCount}
      repositoriesContributedTo(first:1,contributionTypes:[COMMIT,ISSUE,PULL_REQUEST,REPOSITORY]){totalCount}
      repositories(ownerAffiliations:OWNER,privacy:PUBLIC,first:100){nodes{stargazerCount}}
      contributionsCollection(from:$from){totalCommitContributions totalPullRequestReviewContributions}
      month:contributionsCollection(from:$mfrom){totalCommitContributions}}}`,
    { l: LOGIN, from: lastYear.toISOString(), mfrom: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString() }
  );
  const u = main.user;
  // commits au total : somme année par année depuis la création du compte (l'API limite chaque requête à 1 an)
  const created = new Date(u.createdAt);
  let allCommits = 0;
  for (let y = created.getUTCFullYear(); y <= now.getUTCFullYear(); y++) {
    const from = new Date(Math.max(created.getTime(), Date.UTC(y, 0, 1)));
    const to = new Date(Math.min(now.getTime(), Date.UTC(y, 11, 31, 23, 59, 59)));
    const d = await gql(
      `query($l:String!,$from:DateTime!,$to:DateTime!){user(login:$l){contributionsCollection(from:$from,to:$to){totalCommitContributions}}}`,
      { l: LOGIN, from: from.toISOString(), to: to.toISOString() }
    );
    allCommits += d.user.contributionsCollection.totalCommitContributions;
  }
  return {
    commitsMonth: u.month?.totalCommitContributions ?? null,
    commitsYear: u.contributionsCollection.totalCommitContributions,
    commitsAll: allCommits,
    prs: u.pullRequests?.totalCount ?? null,
    issues: u.issues?.totalCount ?? null,
    contributed: u.repositoriesContributedTo?.totalCount ?? null,
    reviews: u.contributionsCollection.totalPullRequestReviewContributions,
    stars: (u.repositories?.nodes || []).reduce((a, r) => a + (r?.stargazerCount ?? 0), 0),
    followers: u.followers?.totalCount ?? null,
  };
}

const d = DEMO !== undefined
  ? { commitsMonth: 41, commitsYear: 323, commitsAll: 480, prs: 0, issues: 7, contributed: 5, reviews: 0, stars: 1, followers: 2 }
  : await load();

// Rang : même formule que github-readme-stats (les étoiles et followers comptent dans le rang, même non affichés).
const expCdf = (x) => 1 - 2 ** -x;
const logCdf = (x) => x / (1 + x);
const score =
  (2 * expCdf(d.commitsYear / 250) + 3 * expCdf((d.prs ?? 0) / 50) + 1 * expCdf((d.issues ?? 0) / 25) +
    1 * expCdf(d.reviews / 2) + 4 * logCdf(d.stars / 50) + 1 * logCdf((d.followers ?? 0) / 10)) / 12;
const percentile = (1 - score) * 100;
const LEVELS = ["S", "A+", "A", "A-", "B+", "B", "B-", "C+", "C"];
const THRESHOLDS = [1, 12.5, 25, 37.5, 50, 62.5, 75, 87.5, 100];
const computedRank = LEVELS[THRESHOLDS.findIndex((t) => percentile <= t)] || "C";
const rank = DEMO !== undefined && LEVELS.includes(DEMO) ? DEMO : computedRank; // STATS_DEMO=S : aperçu d'un rang

const W = 495, H = 195;
const rows = [
  ["Total Commits (this month):", d.commitsMonth],
  ["Total Commits (last year):", d.commitsYear],
  ["Total Commits (all time):", d.commitsAll],
  ["Total PRs:", d.prs],
  ["Total Issues:", d.issues],
  ["Contributed to (last year):", d.contributed],
];
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

// ---- Etoile de rang, façon Warp Star de Kirby : arrondie, contour épais, reflet, qui rebondit.
// Plus le rang monte, plus elle brille : gris -> bronze -> argent -> or -> traînée d'étoiles -> clignotement arc-en-ciel.
const tier = 8 - Math.max(0, LEVELS.indexOf(rank)); // 0 = C ... 8 = S
const SX = 410, SY = 98;
const TIERS = [
  { fill: "#9aa0a6", edge: "#5f6368" }, // C
  { fill: "#cf8a4e", edge: "#7a4a22" }, // C+
  { fill: "#e09a52", edge: "#8a5222" }, // B-
  { fill: "#d5d9e0", edge: "#7b8494" }, // B
  { fill: "#f2f4fa", edge: "#8a93a8" }, // B+
  { fill: "#ffd23f", edge: "#b8741a" }, // A-
  { fill: "#ffd23f", edge: "#b8741a" }, // A
  { fill: "url(#gd)", edge: "#a85d10" }, // A+
  { fill: "#ff3b30", edge: "#3b2a6b" }, // S (la couleur clignote)
];
const T = TIERS[tier];
const GLOW = tier === 8 ? "#ff7bd8" : tier >= 5 ? "#ffd23f" : tier >= 3 ? "#dfe4f0" : "#cf8a4e";
const starPts = (cx, cy, ro, ri) =>
  Array.from({ length: 10 }, (_, i) => {
    const a = (Math.PI / 5) * i - Math.PI / 2;
    const r = i % 2 ? ri : ro;
    return `${(cx + r * Math.cos(a)).toFixed(2)},${(cy + r * Math.sin(a)).toFixed(2)}`;
  }).join(" ");
const sparkle = (x, y, delay, big = 1) =>
  `<path class="tw" style="animation-delay:-${delay}s" transform="translate(${x} ${y}) scale(${big})" d="M0,-5 L1.2,-1.2 L5,0 L1.2,1.2 L0,5 L-1.2,1.2 L-5,0 L-1.2,-1.2Z" fill="#fff"/>`;

let star = "";
if (tier >= 2) star += `<circle class="${tier >= 6 ? "gl" : ""}" cx="${SX}" cy="${SY}" r="${26 + tier * 1.5}" fill="${GLOW}" opacity="${(0.12 + tier * 0.035).toFixed(2)}" filter="url(#sb)"/>`;
if (tier >= 7) {
  // traînée de petites étoiles qui s'échappent derrière la grande (comme la Warp Star)
  const n = tier === 8 ? 6 : 4;
  for (let i = 0; i < n; i++) {
    const col = tier === 8 ? `hsl(${Math.round((360 * i) / n)} 95% 60%)` : i % 2 ? "#fff3b0" : "#ffd23f";
    const dy = [10, -8, 18, 2, -16, 14][i];
    star += `<polygon class="tr" style="animation-delay:-${(i * 0.31).toFixed(2)}s" points="${starPts(SX - 12, SY + dy, 6, 2.6)}" fill="${col}"/>`;
  }
}
const body =
  `<polygon points="${starPts(SX, SY, 31, 15)}" fill="${tier === 8 ? "#ff3b30" : T.fill}" stroke="${T.edge}" stroke-width="6" stroke-linejoin="round" class="${tier === 8 ? "flash" : ""}"/>` +
  (tier >= 2 ? `<ellipse cx="${SX - 9}" cy="${SY - 9}" rx="3.2" ry="6.5" transform="rotate(-38 ${SX - 9} ${SY - 9})" fill="#fff" opacity="0.8"/>` : "") +
  (tier >= 3 ? `<circle cx="${SX - 16}" cy="${SY + 1}" r="1.6" fill="#fff" opacity="0.8"/>` : "");
star += `<g class="${tier >= 4 ? (tier >= 7 ? "bounce fast" : "bounce") : ""}">${body}</g>`;
if (tier >= 6) {
  const spots = [[-38, -24], [40, -20], [-34, 28], [38, 30]].slice(0, tier - 4);
  spots.forEach(([dx, dy], i) => (star += sparkle(SX + dx, SY + dy, i * 0.45, tier === 8 ? 1.3 : 1)));
}

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="Segoe UI, Ubuntu, Sans-Serif">
<style>
  text{fill:#434d58}
  .title{font-size:18px;font-weight:600;fill:#8250df}
  .lbl{font-size:14px;font-weight:600}
  .val{font-size:14px;font-weight:700}
  .cap{font-size:12px;fill:#6e7781}
  .bounce{transform-box:fill-box;transform-origin:center;animation:bo 1.5s ease-in-out infinite}
  .bounce.fast{animation-duration:0.9s}
  @keyframes bo{0%,100%{transform:translateY(0) rotate(-5deg)}50%{transform:translateY(-6px) rotate(5deg)}}
  .gl{transform-box:fill-box;transform-origin:center;animation:gl 1.6s ease-in-out infinite}
  @keyframes gl{0%,100%{opacity:.35;transform:scale(.9)}50%{opacity:.8;transform:scale(1.15)}}
  .tw{transform-box:fill-box;transform-origin:center;animation:tw 1.5s ease-in-out infinite}
  @keyframes tw{0%,100%{opacity:.1;transform:scale(.4)}50%{opacity:1;transform:scale(1.25)}}
  .tr{transform-box:fill-box;transform-origin:center;animation:tr 1.9s ease-out infinite}
  @keyframes tr{0%{opacity:0;transform:translate(0,0) scale(1)}15%{opacity:1}100%{opacity:0;transform:translate(-40px,16px) scale(.3) rotate(120deg)}}
  .flash{animation:fa 1.1s linear infinite}
  @keyframes fa{0%{fill:#ff3b30}17%{fill:#ffd60a}33%{fill:#34c759}50%{fill:#5ac8fa}67%{fill:#0a84ff}83%{fill:#bf5af2}100%{fill:#ff3b30}}
  @media (prefers-color-scheme: dark){text{fill:#c9d1d9}.title{fill:#a371f7}.cap{fill:#8b949e}}
</style>
<defs>
  <filter id="sb" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="5"/></filter>
  <linearGradient id="gd" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff3b0"/><stop offset="0.5" stop-color="#ffc400"/><stop offset="1" stop-color="#ff8a00"/></linearGradient>
</defs>
<text class="title" x="25" y="35">${esc(LOGIN)} Github Stats :</text>
${rows.map(([l, v], i) => `<text class="lbl" x="25" y="${66 + i * 22}">${esc(l)}</text><text class="val" x="245" y="${66 + i * 22}">${v ?? "n/a"}</text>`).join("\n")}
${star}
<text class="cap" x="410" y="160" text-anchor="middle">Rank ${rank}</text>
</svg>
`;

writeFileSync(OUTPUT, svg);
console.log(`OK : commits ${d.commitsYear} (an) / ${d.commitsAll} (total), rang ${rank} -> ${OUTPUT}`);
