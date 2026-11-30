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
      repositories(ownerAffiliations:OWNER,first:100){nodes{stargazers{totalCount}}}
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
    stars: u.repositories.nodes.reduce((a, r) => a + r.stargazers.totalCount, 0),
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
const rank = LEVELS[THRESHOLDS.findIndex((t) => percentile <= t)] || "C";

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

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="Segoe UI, Ubuntu, Sans-Serif">
<style>
  text{fill:#434d58}
  .title{font-size:18px;font-weight:600;fill:#8250df}
  .lbl{font-size:14px;font-weight:600}
  .val{font-size:14px;font-weight:700}
  .track{stroke:#d0d7de}
  .ring{stroke:#8250df}
  .rank{font-size:30px;font-weight:700}
  @media (prefers-color-scheme: dark){text{fill:#c9d1d9}.title{fill:#a371f7}.track{stroke:#30363d}.ring{stroke:#a371f7}}
</style>
<text class="title" x="25" y="35">${esc(LOGIN)} Github Stats :</text>
${rows.map(([l, v], i) => `<text class="lbl" x="25" y="${72 + i * 25}">${esc(l)}</text><text class="val" x="245" y="${72 + i * 25}">${v}</text>`).join("\n")}
<circle class="track" cx="395" cy="105" r="38" fill="none" stroke-width="6"/>
<circle class="ring" cx="395" cy="105" r="38" fill="none" stroke-width="6" stroke-linecap="round" stroke-dasharray="${arc.toFixed(1)} ${RC.toFixed(1)}" transform="rotate(-90 395 105)"/>
<text class="rank" x="395" y="116" text-anchor="middle">${rank}</text>
</svg>
`;

writeFileSync(OUTPUT, svg);
console.log(`OK : commits ${d.commitsYear} (an) / ${d.commitsAll} (total), rang ${rank} -> ${OUTPUT}`);
