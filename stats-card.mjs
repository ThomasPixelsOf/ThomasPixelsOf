// Génère stats-card.svg : carte "GitHub Stats" (commits de l'année ET commits au total, PRs, issues, repos contribués)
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
const OUTPUT = process.env.STATS_OUT || "stats-card.svg";
const DEMO = process.env.STATS_DEMO;

async function gql(query, variables) {
  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: { Authorization: `Bearer ${TOKEN}`, "User-Agent": "profile-stats-card", "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables }),
  });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} sur graphql`);
  const json = await res.json();
  if (json.errors) throw new Error(`GraphQL : ${JSON.stringify(json.errors).slice(0, 300)}`);
  return json.data;
}

async function load() {
  if (!TOKEN) throw new Error("GH_STATS_TOKEN manquant");
  const now = new Date();
  const lastYear = new Date(now.getTime() - 365 * 24 * 3600 * 1000);
  const main = await gql(
    `query($l:String!,$from:DateTime!){user(login:$l){createdAt followers{totalCount} pullRequests{totalCount} issues{totalCount}
      repositoriesContributedTo(first:1,contributionTypes:[COMMIT,ISSUE,PULL_REQUEST,REPOSITORY]){totalCount}
      repositories(ownerAffiliations:OWNER,privacy:PUBLIC,first:100){nodes{stargazerCount}}
      contributionsCollection(from:$from){totalCommitContributions totalPullRequestReviewContributions}}}`,
    { l: LOGIN, from: lastYear.toISOString() }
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
    commitsYear: u.contributionsCollection.totalCommitContributions,
    commitsAll: allCommits,
    prs: u.pullRequests.totalCount,
    issues: u.issues.totalCount,
    contributed: u.repositoriesContributedTo.totalCount,
    reviews: u.contributionsCollection.totalPullRequestReviewContributions,
    stars: u.repositories.nodes.reduce((a, r) => a + r.stargazerCount, 0),
    followers: u.followers.totalCount,
  };
}

const d = DEMO !== undefined
  ? { commitsYear: 323, commitsAll: 480, prs: 0, issues: 7, contributed: 5, reviews: 0, stars: 1, followers: 2 }
  : await load();

// Rang : même formule que github-readme-stats (les étoiles et followers comptent dans le rang, même non affichés).
const expCdf = (x) => 1 - 2 ** -x;
const logCdf = (x) => x / (1 + x);
const score =
  (2 * expCdf(d.commitsYear / 250) + 3 * expCdf(d.prs / 50) + 1 * expCdf(d.issues / 25) +
    1 * expCdf(d.reviews / 2) + 4 * logCdf(d.stars / 50) + 1 * logCdf(d.followers / 10)) / 12;
const percentile = (1 - score) * 100;
const LEVELS = ["S", "A+", "A", "A-", "B+", "B", "B-", "C+", "C"];
const THRESHOLDS = [1, 12.5, 25, 37.5, 50, 62.5, 75, 87.5, 100];
const computedRank = LEVELS[THRESHOLDS.findIndex((t) => percentile <= t)] || "C";
const rank = DEMO !== undefined && LEVELS.includes(DEMO) ? DEMO : computedRank; // STATS_DEMO=S : aperçu d'un rang

const W = 495, H = 195;
const rows = [
  ["Total Commits (last year):", d.commitsYear],
  ["Total Commits (all time):", d.commitsAll],
  ["Total PRs:", d.prs],
  ["Total Issues:", d.issues],
  ["Contributed to (last year):", d.contributed],
];
const RC = 2 * Math.PI * 38;
const arc = (Math.max(2, 100 - percentile) / 100) * RC;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

// ---- Etoile de rang : plus le rang monte, plus elle brille (gris -> bronze -> argent -> or -> arc-en-ciel anime) ----
const tier = 8 - Math.max(0, LEVELS.indexOf(rank)); // 0 = C ... 8 = S
const SX = 395, SY = 105;
const TIER_FILL = ["none", "#a0714a", "#cd7f32", "#c0c0c0", "#e8e8f0", "#ffd700", "#ffc107", "#ffb000", "url(#sg)"];
const GLOW = tier === 8 ? "#ff6bd6" : tier >= 5 ? "#ffd700" : tier >= 3 ? "#d0d0e0" : "#cd7f32";
const pt = (r, a) => `${(SX + r * Math.cos(a)).toFixed(2)},${(SY + r * Math.sin(a)).toFixed(2)}`;
const starPoints = Array.from({ length: 10 }, (_, i) => pt(i % 2 ? 8.5 : 19, (Math.PI / 5) * i - Math.PI / 2)).join(" ");
const sparkle = (x, y, delay) =>
  `<path class="tw" style="animation-delay:-${delay}s" transform="translate(${x} ${y})" d="M0,-4.5 L1.1,-1.1 L4.5,0 L1.1,1.1 L0,4.5 L-1.1,1.1 L-4.5,0 L-1.1,-1.1Z" fill="#fff"/>`;

let star = "";
if (tier >= 2) star += `<circle cx="${SX}" cy="${SY}" r="${14 + tier * 1.6}" fill="${GLOW}" opacity="${(0.1 + tier * 0.04).toFixed(2)}" filter="url(#sb)"/>`;
if (tier >= 7) {
  // rayons qui tournent lentement
  star += `<g class="spin">` + Array.from({ length: 12 }, (_, i) => {
    const a = (Math.PI / 6) * i;
    return `<line x1="${(SX + 24 * Math.cos(a)).toFixed(1)}" y1="${(SY + 24 * Math.sin(a)).toFixed(1)}" x2="${(SX + 31 * Math.cos(a)).toFixed(1)}" y2="${(SY + 31 * Math.sin(a)).toFixed(1)}" stroke="${GLOW}" stroke-width="2" stroke-linecap="round" opacity="0.75"/>`;
  }).join("") + `</g>`;
}
star += `<polygon class="${tier >= 4 ? "pulse" : ""}" points="${starPoints}" fill="${TIER_FILL[tier]}" stroke="${tier === 0 ? "#6e7781" : "rgba(0,0,0,0.35)"}" stroke-width="${tier === 0 ? 2 : 1}" stroke-linejoin="round"/>`;
if (tier >= 6) {
  // etincelles qui scintillent autour de l'etoile (2 a 4 selon le rang)
  const spots = [[-23, -14], [24, -10], [-19, 17], [21, 18]].slice(0, tier - 4);
  spots.forEach(([dx, dy], i) => (star += sparkle(SX + dx, SY + dy, i * 0.45)));
}
if (tier === 8) star += `<g class="orb"><circle cx="${SX + 30}" cy="${SY}" r="2.4" fill="#fff"/><circle cx="${SX - 30}" cy="${SY}" r="1.8" fill="#fff" opacity="0.8"/></g>`;
if (tier === 8) star = `<g class="hue">${star}</g>`;

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="Segoe UI, Ubuntu, Sans-Serif">
<style>
  text{fill:#434d58}
  .title{font-size:18px;font-weight:600;fill:#8250df}
  .lbl{font-size:14px;font-weight:600}
  .val{font-size:14px;font-weight:700}
  .track{stroke:#d0d7de}
  .ring{stroke:#8250df}
  .cap{font-size:12px;fill:#6e7781}
  .pulse{transform-box:fill-box;transform-origin:center;animation:pl 1.8s ease-in-out infinite}
  @keyframes pl{50%{transform:scale(1.1)}}
  .spin{transform-origin:${SX}px ${SY}px;animation:sp 12s linear infinite}
  .orb{transform-origin:${SX}px ${SY}px;animation:sp 3.5s linear infinite}
  @keyframes sp{to{transform:rotate(360deg)}}
  .tw{transform-box:fill-box;transform-origin:center;animation:tw 1.6s ease-in-out infinite}
  @keyframes tw{0%,100%{opacity:.15;transform:scale(.5)}50%{opacity:1;transform:scale(1.2)}}
  .hue{animation:hu 5s linear infinite}
  @keyframes hu{to{filter:hue-rotate(360deg)}}
  @media (prefers-color-scheme: dark){text{fill:#c9d1d9}.title{fill:#a371f7}.track{stroke:#30363d}.ring{stroke:#a371f7}.cap{fill:#8b949e}}
</style>
<defs>
  <filter id="sb" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="4"/></filter>
  <linearGradient id="sg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ff3b30"/><stop offset="0.25" stop-color="#ffd60a"/><stop offset="0.5" stop-color="#34c759"/><stop offset="0.75" stop-color="#0a84ff"/><stop offset="1" stop-color="#bf5af2"/></linearGradient>
</defs>
<text class="title" x="25" y="35">${esc(LOGIN)} Github Stats :</text>
${rows.map(([l, v], i) => `<text class="lbl" x="25" y="${72 + i * 25}">${esc(l)}</text><text class="val" x="245" y="${72 + i * 25}">${v}</text>`).join("\n")}
<circle class="track" cx="395" cy="105" r="38" fill="none" stroke-width="6"/>
<circle class="ring" cx="395" cy="105" r="38" fill="none" stroke-width="6" stroke-linecap="round" stroke-dasharray="${arc.toFixed(1)} ${RC.toFixed(1)}" transform="rotate(-90 395 105)"/>
${star}
<text class="cap" x="395" y="166" text-anchor="middle">Rank ${rank}</text>
</svg>
`;

writeFileSync(OUTPUT, svg);
console.log(`OK : commits ${d.commitsYear} (an) / ${d.commitsAll} (total), rang ${rank} -> ${OUTPUT}`);
