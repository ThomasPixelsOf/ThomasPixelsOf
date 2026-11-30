// Generates assets/stats-card.svg: the "GitHub Stats" card (commits for the year AND all-time commits, PRs, issues, contributed repos)
// with a rank computed like github-readme-stats. No "Total Stars Earned".
// Node 20+, no dependencies. Environment variable: GH_STATS_TOKEN (reads contributions).
// Offline preview: STATS_DEMO=1 STATS_OUT=/path/demo.svg node stats-card.mjs

import { writeFileSync } from "node:fs";

// On error, the message shows up as an annotation on the GitHub Actions run page.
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
      if (i < tries) await new Promise((r) => setTimeout(r, 2000 * i)); // retry after 2 s, then 4 s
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
    if (!res.ok) throw new Error(`${res.status} ${res.statusText} on graphql`);
    const json = await res.json();
    const msg = [...JSON.stringify(json.errors || "")].filter((c) => c >= " ").join("").slice(0, 300);
    if (!json.data) throw new Error("GraphQL : " + msg);
    // partial error (e.g. a field forbidden for this token): keep the data received and report it
    if (json.errors) console.log("::warning title=stats-card::" + msg);
    return json.data;
  });
}

// The token (limited to your account) cannot see organization repos nor other owners' repos.
// GitHub's SEARCH API can see everything public: we ask it for public commits, issues and PRs
// outside your personal repos and add them to the totals. Limit: 30 requests/minute, hence the pause.
const iso = (t) => new Date(t).toISOString().replace(/\.\d+Z$/, "Z");
let searchFailed = false;
async function search(kind, q, perPage = 1, page = 1) {
  await new Promise((r) => setTimeout(r, 2500));
  try {
    return await retry(async () => {
      const res = await fetch(`https://api.github.com/search/${kind}?q=${q}&per_page=${perPage}&page=${page}`, {
        headers: { Authorization: `Bearer ${process.env.PUBLIC_TOKEN || TOKEN}`, "User-Agent": "profile-stats-card", Accept: "application/vnd.github+json" },
      });
      const quota = res.headers.get("x-ratelimit-remaining") === "0" || res.headers.get("retry-after");
      if ((res.status === 403 || res.status === 429) && quota) {
        // search quota exhausted: wait for it to reset (60 s at most), then retry
        const reset = Number(res.headers.get("x-ratelimit-reset")) * 1000 - Date.now();
        const wait = Math.min(Math.max(Number(res.headers.get("retry-after")) * 1000 || reset || 0, 5000), 65000);
        await new Promise((r) => setTimeout(r, wait));
        throw new Error(`${res.status} search quota, waiting ${Math.round(wait / 1000)} s`);
      }
      if (!res.ok) throw new Error(`${res.status} ${res.statusText} on search/${kind}`);
      return res.json();
    }, 4);
  } catch (e) {
    searchFailed = true;
    console.log("::warning title=stats-card::public search unavailable (orgs and external repos not counted): " + [...String(e.message)].filter((c) => c >= " ").join("").slice(0, 200));
    return null;
  }
}
const OTHER = `author:${LOGIN}+-user:${LOGIN}`;
// public commits outside personal repos, between two dates (no bound = since forever)
async function extraCommits(from, to) {
  const range = from || to ? `+author-date:${from ? iso(from) : "*"}..${to ? iso(to) : "*"}` : "";
  const r = await search("commits", `${OTHER}${range}`);
  return r?.total_count ?? 0;
}

async function load() {
  if (!TOKEN) throw new Error("GH_STATS_TOKEN manquant");
  const now = new Date();
  const lastYear = new Date(now.getTime() - 365 * 24 * 3600 * 1000);
  const main = await gql(
    `query($l:String!,$from:DateTime!,$mfrom:DateTime!){user(login:$l){createdAt followers{totalCount} pullRequests{totalCount} issues{totalCount}
      repositoriesContributedTo(first:1,contributionTypes:[COMMIT,ISSUE,PULL_REQUEST,REPOSITORY]){totalCount}
      repositories(ownerAffiliations:OWNER,privacy:PUBLIC,first:100){nodes{stargazerCount}}
      contributionsCollection(from:$from){totalCommitContributions restrictedContributionsCount totalPullRequestReviewContributions}
      month:contributionsCollection(from:$mfrom){totalCommitContributions restrictedContributionsCount}}}`,
    { l: LOGIN, from: lastYear.toISOString(), mfrom: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString() }
  );
  const u = main.user;
  // all-time commits: sum year by year since the account was created (the API limits each query to 1 year)
  const created = new Date(u.createdAt);
  let allCommits = 0, allRestricted = 0;
  for (let y = created.getUTCFullYear(); y <= now.getUTCFullYear(); y++) {
    const from = new Date(Math.max(created.getTime(), Date.UTC(y, 0, 1)));
    const to = new Date(Math.min(now.getTime(), Date.UTC(y, 11, 31, 23, 59, 59)));
    const d = await gql(
      `query($l:String!,$from:DateTime!,$to:DateTime!){user(login:$l){contributionsCollection(from:$from,to:$to){totalCommitContributions restrictedContributionsCount}}}`,
      { l: LOGIN, from: from.toISOString(), to: to.toISOString() }
    );
    allCommits += d.user.contributionsCollection.totalCommitContributions;
    allRestricted += d.user.contributionsCollection.restrictedContributionsCount ?? 0;
  }
  // public additions outside your personal repos (organizations, other owners' repos)
  const monthStart = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1);
  const exMonth = await extraCommits(monthStart, now.getTime());
  const exYear = await extraCommits(lastYear.getTime(), now.getTime());
  const exAll = await extraCommits(null, null);
  const sIssues = await search("issues", `author:${LOGIN}+type:issue`, 100);
  const sPrs = await search("issues", `author:${LOGIN}+type:pr`, 100);
  // repos where you have commits: several pages, otherwise small repos (few commits) fall below the first 100 results
  const commitItems = [];
  for (let page = 1; page <= 10; page++) {
    const r = await search("commits", OTHER, 100, page);
    commitItems.push(...(r?.items || []));
    if (!r || (r.items || []).length < 100) break;
  }
  const sCommits = { items: commitItems };
  const repoNames = new Set([
    ...(sCommits?.items || []).map((i) => i.repository?.full_name),
    ...[...(sIssues?.items || []), ...(sPrs?.items || [])].map((i) => (i.repository_url || "").replace("https://api.github.com/repos/", "")),
  ].filter((n) => n && !n.toLowerCase().startsWith(LOGIN.toLowerCase() + "/")));
  const mx = (a, b) => (a == null ? b : Math.max(a, b ?? 0));
  return {
    commitsMonthVisible: (u.month?.totalCommitContributions ?? 0) + exMonth,
    commitsMonth: u.month == null ? null : u.month.totalCommitContributions + (u.month.restrictedContributionsCount ?? 0) + exMonth,
    hiddenMonth: u.month?.restrictedContributionsCount ?? null,
    hiddenYear: u.contributionsCollection.restrictedContributionsCount ?? null,
    hiddenAll: allRestricted,
    extra: `${exMonth}/${exYear}/${exAll}`,
    commitsYearVisible: u.contributionsCollection.totalCommitContributions + exYear,
    commitsYear: u.contributionsCollection.totalCommitContributions + (u.contributionsCollection.restrictedContributionsCount ?? 0) + exYear,
    commitsAllVisible: allCommits + exAll,
    commitsAll: allCommits + allRestricted + exAll,
    prs: mx(u.pullRequests?.totalCount, sPrs?.total_count),
    issues: mx(u.issues?.totalCount, sIssues?.total_count),
    contributed: mx(u.repositoriesContributedTo?.totalCount, repoNames.size),
    reviews: u.contributionsCollection.totalPullRequestReviewContributions,
    stars: (u.repositories?.nodes || []).reduce((a, r) => a + (r?.stargazerCount ?? 0), 0),
    followers: u.followers?.totalCount ?? null,
  };
}

const d = DEMO !== undefined
  ? { commitsMonth: 41, commitsYear: 323, commitsAll: 480, prs: 0, issues: 7, contributed: 5, reviews: 0, stars: 1, followers: 2 }
  : await load();

// ---- PERSONAL rank: your last 30 days compared with YOUR own pace, not a fixed scale.
// The whole history is cut into 30-day windows and, for each one, the card statistics are measured
// (commits, PRs, issues, contributed repos). Windows with NO activity (your breaks) are ignored in the comparison,
// so they do not penalize you. S = your best pace so far, C = far below your usual pace.
const WINDOW_DAYS = 30;
const MAX_WINDOWS = 36; // 3 years of history at most
const MIN_ACTIVE = 3; // below 3 active windows the comparison is meaningless: provisional rank
const WEIGHTS = { commits: 2, prs: 3, issues: 1, repos: 1 }; // relative weights of the standard formula
const PERSONAL_LEVELS = [[0.9, "S"], [0.8, "A+"], [0.7, "A"], [0.6, "A-"], [0.5, "B+"], [0.4, "B"], [0.3, "B-"], [0.2, "C+"]];
async function personalRank() {
  const DAY = 24 * 3600 * 1000;
  const first = await gql(`query($l:String!){user(login:$l){createdAt}}`, { l: LOGIN });
  const created = new Date(first.user.createdAt).getTime();
  const now = Date.now();
  const wins = [];
  for (let k = 0; k < MAX_WINDOWS; k++) {
    const to = now - k * WINDOW_DAYS * DAY;
    if (to <= created) break;
    const from = Math.max(created, to - WINDOW_DAYS * DAY);
    if (k > 0 && to - from < 20 * DAY) break; // the oldest window, too short, is ignored
    const r = await gql(
      `query($l:String!,$from:DateTime!,$to:DateTime!){user(login:$l){contributionsCollection(from:$from,to:$to){
        totalCommitContributions restrictedContributionsCount totalPullRequestContributions totalIssueContributions
        commitContributionsByRepository(maxRepositories:100){repository{nameWithOwner}}}}}`,
      { l: LOGIN, from: new Date(from).toISOString(), to: new Date(to).toISOString() }
    );
    const c = r.user.contributionsCollection;
    const ex = await extraCommits(from, to); // public commits from organizations, counted as on the card
    wins.push({ commits: c.totalCommitContributions + (c.restrictedContributionsCount ?? 0) + ex, prs: c.totalPullRequestContributions, issues: c.totalIssueContributions, repos: c.commitContributionsByRepository.length });
  }
  const isActive = (w) => w.commits + w.prs + w.issues > 0;
  const cur = wins[0];
  const active = wins.filter(isActive);
  let score = 0, provisional = false;
  if (cur && isActive(cur)) {
    if (active.length < MIN_ACTIVE) {
      provisional = true;
      score = 0.5;
    } else {
      let num = 0, den = 0;
      for (const [m, weight] of Object.entries(WEIGHTS)) {
        const vals = active.map((w) => w[m]);
        if (Math.max(...vals) === 0) continue; // no activity of this type in the whole history: ignored
        const below = vals.filter((v) => v < cur[m]).length;
        const equal = vals.filter((v) => v === cur[m]).length;
        num += weight * ((below + 0.5 * (equal - 1)) / (vals.length - 1)); // 0 = your lowest pace, 1 = your best
        den += weight;
      }
      score = den ? num / den : 0;
    }
  }
  const rank = (PERSONAL_LEVELS.find(([t]) => score >= t) || [0, "C"])[1];
  return { rank, score, provisional, windows: wins.length, active: active.length, cur };
}

// Fallback rank: same formula as github-readme-stats (stars and followers count toward the rank, even when not displayed).
const expCdf = (x) => 1 - 2 ** -x;
const logCdf = (x) => x / (1 + x);
const score =
  (2 * expCdf(d.commitsYear / 250) + 3 * expCdf((d.prs ?? 0) / 50) + 1 * expCdf((d.issues ?? 0) / 25) +
    1 * expCdf(d.reviews / 2) + 4 * logCdf(d.stars / 50) + 1 * logCdf((d.followers ?? 0) / 10)) / 12;
const percentile = (1 - score) * 100;
const LEVELS = ["S", "A+", "A", "A-", "B+", "B", "B-", "C+", "C"];
const THRESHOLDS = [1, 12.5, 25, 37.5, 50, 62.5, 75, 87.5, 100];
const standardRank = LEVELS[THRESHOLDS.findIndex((t) => percentile <= t)] || "C";
const personal = DEMO === undefined
  ? await personalRank().catch((e) => {
      console.log("::warning title=stats-card::personal rank unavailable, standard formula used: " + [...String(e.message)].filter((c) => c >= " ").join("").slice(0, 200));
      return null;
    })
  : null;
const computedRank = personal ? personal.rank : standardRank;
const rankNote = personal
  ? `personal rank ${personal.rank}: score ${personal.score.toFixed(2)}, ${personal.active} active 30-day windows of ${personal.windows}${personal.provisional ? ", provisional (not enough history)" : ""}`
  : "standard formula";
const dataNote = `diagnostic: commits visible month/year/all = ${d.commitsMonthVisible ?? d.commitsMonth}/${d.commitsYearVisible ?? d.commitsYear}/${d.commitsAllVisible ?? d.commitsAll}; hidden private contributions month/year/all = ${d.hiddenMonth ?? "n/a"}/${d.hiddenYear ?? "n/a"}/${d.hiddenAll ?? "n/a"} (commit totals marked ~ include them: the token cannot itemize private contributions); public commits outside own repos (orgs, others) month/year/all = ${d.extra ?? "n/a"}${searchFailed ? " [SEARCH FAILED, totals are incomplete]" : ""}`;
console.log("Rang : " + rankNote);
console.log(dataNote);
const rank = DEMO !== undefined && LEVELS.includes(DEMO) ? DEMO : computedRank; // STATS_DEMO=S: preview of a rank

const W = 495, H = 195;
const approx = (v, hidden) => (v != null && hidden > 0 ? "~" + v : v);
const rows = [
  ["Total Commits (this month):", approx(d.commitsMonth, d.hiddenMonth)],
  ["Total Commits (last year):", approx(d.commitsYear, d.hiddenYear)],
  ["Total Commits (all time):", approx(d.commitsAll, d.hiddenAll)],
  ["Total PRs:", d.prs],
  ["Total Issues:", d.issues],
  ["Contributed to (last year):", d.contributed],
];
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

// ---- Rank star: rounded, thick outline, highlight, bouncing.
// The higher the rank, the brighter it gets: grey -> bronze -> silver -> gold -> star trail -> rainbow flashing.
const tier = 8 - Math.max(0, LEVELS.indexOf(rank)); // 0 = C ... 8 = S
const SX = 427, SY = 98; // SX = x of the right-hand separator of the streak card (assets/streak.svg)
const STAR_SCALE = 1.22; // size of the star and of all its effects
const TIERS = [
  { fill: "#9aa0a6", edge: "#5f6368" }, // C
  { fill: "#cf8a4e", edge: "#7a4a22" }, // C+
  { fill: "#e09a52", edge: "#8a5222" }, // B-
  { fill: "#d5d9e0", edge: "#7b8494" }, // B
  { fill: "#f2f4fa", edge: "#8a93a8" }, // B+
  { fill: "#ffd23f", edge: "#b8741a" }, // A-
  { fill: "#ffd23f", edge: "#b8741a" }, // A
  { fill: "url(#gd)", edge: "#a85d10" }, // A+
  { fill: "#ff3b30", edge: "#3b2a6b" }, // S (the color flashes)
];
const T = TIERS[tier];
const GLOW = tier === 8 ? "#ff7bd8" : tier >= 5 ? "#ffd23f" : tier >= 3 ? "#dfe4f0" : "#cf8a4e";
// Star gradients (top-left -> bottom-right): the higher the rank, the brighter they are. Rank S: rotating rainbow.
const GRADS = [
  ["#c4c9ce", "#8a9096"], // C
  ["#e6a56e", "#9b5c30"], // C+
  ["#f5b77a", "#b56b2e"], // B-
  ["#f7f9fc", "#a7b0c2"], // B
  ["#ffffff", "#c9d3e6", "#9fb0cf"], // B+
  ["#fff3b0", "#ffcc00", "#f29100"], // A-
  ["#fff7c7", "#ffd23f", "#f59e0b"], // A
  ["#fff3b0", "#ffb300", "#ff6a00"], // A+
  ["#ff3b30", "#ffd60a", "#34c759", "#0a84ff", "#bf5af2"], // S
];
const starGradient =
  `<linearGradient id="sg" x1="0" y1="0" x2="1" y2="1">` +
  GRADS[tier].map((c, i, a) => `<stop offset="${(i / (a.length - 1)).toFixed(2)}" stop-color="${c}"/>`).join("") +
  (tier === 8 ? `<animateTransform attributeName="gradientTransform" type="rotate" from="0 0.5 0.5" to="360 0.5 0.5" dur="3s" repeatCount="indefinite"/>` : "") +
  `</linearGradient>`;
const starPts = (cx, cy, ro, ri) =>
  Array.from({ length: 10 }, (_, i) => {
    const a = (Math.PI / 5) * i - Math.PI / 2;
    const r = i % 2 ? ri : ro;
    return `${(cx + r * Math.cos(a)).toFixed(2)},${(cy + r * Math.sin(a)).toFixed(2)}`;
  }).join(" ");
const sparkle = (x, y, delay, big = 1) =>
  `<path class="tw" style="animation-delay:-${delay}s" transform="translate(${x} ${y}) scale(${big})" d="M0,-5 L1.2,-1.2 L5,0 L1.2,1.2 L0,5 L-1.2,1.2 L-5,0 L-1.2,-1.2Z" fill="#fff"/>`;

// Star style (same animations in every case: bounce, sparkles, trail, rotating gradient):
//   "rounded"    : round halo behind the star
//   "glow-shape" : the halo follows the shape of the star (version currently on the profile)
//   "sticker"    : sticker look (cut-out white border, drop shadow, glossy highlight)
//   "sticker-foil": glossy holographic-foil sticker (pastel highlights, light sweep, domed highlight)
const STAR_STYLE = process.env.STAR_STYLE || "glow-shape"; // style used on the profile
const POLY = starPts(SX, SY, 31, 15);
let star = "";
if (STAR_STYLE === "rounded" && tier >= 2) star += `<circle class="${tier >= 6 ? "gl" : ""}" cx="${SX}" cy="${SY}" r="${26 + tier * 1.5}" fill="${GLOW}" opacity="${(0.12 + tier * 0.035).toFixed(2)}" filter="url(#sb)"/>`;
if (tier >= 7) {
  // trail of small stars escaping behind the big one
  const n = tier === 8 ? 6 : 4;
  for (let i = 0; i < n; i++) {
    const col = tier === 8 ? `hsl(${Math.round((360 * i) / n)} 95% 60%)` : i % 2 ? "#fff3b0" : "#ffd23f";
    const dy = [10, -8, 18, 2, -16, 14][i];
    star += `<polygon class="tr" style="animation-delay:-${(i * 0.31).toFixed(2)}s" points="${starPts(SX - 12, SY + dy, 6, 2.6)}" fill="${col}"/>`;
  }
}
let body =
  `<polygon points="${POLY}" fill="url(#sg)" stroke="${T.edge}" stroke-width="6" stroke-linejoin="round"/>` +
  (tier >= 2 ? `<ellipse cx="${SX - 9}" cy="${SY - 9}" rx="3.2" ry="6.5" transform="rotate(-38 ${SX - 9} ${SY - 9})" fill="#fff" opacity="0.8"/>` : "") +
  (tier >= 3 ? `<circle cx="${SX - 16}" cy="${SY + 1}" r="1.6" fill="#fff" opacity="0.8"/>` : "");
if (STAR_STYLE === "glow-shape" && tier >= 1) {
  // two halos following the exact outline of the star (one wide and soft, one tight and more vivid), bouncing with it
  body =
    `<polygon class="${tier >= 6 ? "gl" : ""}" points="${POLY}" fill="${GLOW}" stroke="${GLOW}" stroke-width="${8 + tier * 1.5}" stroke-linejoin="round" opacity="${(0.25 + tier * 0.05).toFixed(2)}" filter="url(#sb)"/>` +
    `<polygon points="${POLY}" fill="${GLOW}" stroke="${GLOW}" stroke-width="${3 + tier * 0.5}" stroke-linejoin="round" opacity="${(0.3 + tier * 0.05).toFixed(2)}" filter="url(#sb2)"/>` +
    body;
}
if (STAR_STYLE === "sticker") {
  // sticker: drop shadow, cut-out white border around the shape, thin paper edge, colored face, glossy highlight
  body =
    `<polygon points="${POLY}" transform="translate(2 4)" fill="#000" stroke="#000" stroke-width="14" stroke-linejoin="round" opacity="0.38" filter="url(#sb2)"/>` +
    `<polygon points="${POLY}" fill="#d6d9e1" stroke="#d6d9e1" stroke-width="15.6" stroke-linejoin="round"/>` +
    `<polygon points="${POLY}" fill="#ffffff" stroke="#ffffff" stroke-width="14" stroke-linejoin="round"/>` +
    `<polygon points="${POLY}" fill="url(#sg)" stroke="${T.edge}" stroke-width="3" stroke-linejoin="round"/>` +
    `<clipPath id="sc"><polygon points="${POLY}"/></clipPath>` +
    `<g clip-path="url(#sc)"><rect x="${SX - 44}" y="${SY - 30}" width="88" height="14" fill="#fff" opacity="0.32" transform="rotate(-35 ${SX} ${SY})"/><rect x="${SX - 44}" y="${SY - 10}" width="88" height="5" fill="#fff" opacity="0.2" transform="rotate(-35 ${SX} ${SY})"/></g>` +
    (tier >= 2 ? `<ellipse cx="${SX - 9}" cy="${SY - 9}" rx="2.8" ry="5.5" transform="rotate(-38 ${SX - 9} ${SY - 9})" fill="#fff" opacity="0.85"/>` : "");
}
if (STAR_STYLE === "sticker-foil") {
  // Glossy sticker: saturated colors, subtle holographic foil, light sweep in the color of
  // the star, domed plastic highlight, slightly tilted cut-out white border, drop shadow. The higher the rank, the brighter it gets.
  const mixHex = (hex, t) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    const m = (v) => Math.round(v + (255 - v) * t).toString(16).padStart(2, "0");
    return `#${m(r)}${m(g)}${m(b)}`;
  };
  // saturated colors (more saturated than the rounded version) so the sticker does not look washed out
  const SAT = [
    ["#b9c0c8", "#6f7882"], // C
    ["#f0a14e", "#a4501a"], // C+
    ["#ffaa4d", "#c4601a"], // B-
    ["#eef3ff", "#8fa4d4"], // B
    ["#ffffff", "#bdd0ff", "#7f9bea"], // B+
    ["#ffe94d", "#ffbf00", "#ff8c00"], // A-
    ["#fff05a", "#ffc400", "#ff7a00"], // A
    ["#ffe14d", "#ff9500", "#ff4d00"], // A+
    ["#ff2d55", "#ffd60a", "#30d158", "#0a84ff", "#bf5af2"], // S
  ];
  const stops = SAT[tier];
  const base = stops[Math.floor(stops.length / 2)]; // dominant color of the star: the light highlight reuses it
  const glintCol = tier === 8 ? "#ffffff" : mixHex(base, 0.55);
  const foilOp = tier < 3 ? 0 : 0.05 + 0.02 * tier; // the holographic shine appears from B, subtle so it does not wash out
  const tint = ["#ff3d9a", "#ffc400", "#00e08a", "#00a8ff", "#9b5cff"];
  const glints = tier >= 5 ? [[-24, -22, 1.1], [26, -6, 0.9], [6, 27, 1]] : [];
  const glint = ([dx, dy, sc], i) =>
    `<path class="tw" style="animation-delay:-${(i * 0.5).toFixed(2)}s" transform="translate(${SX + dx} ${SY + dy}) scale(${sc})" d="M0,-6 L1.4,-1.4 L6,0 L1.4,1.4 L0,6 L-1.4,1.4 L-6,0 L-1.4,-1.4Z" fill="#fff" stroke="${base}" stroke-width="1.2"/>`;
  body =
    `<defs>` +
    `<linearGradient id="sgf" x1="0" y1="0" x2="1" y2="1">${stops.map((c, i) => `<stop offset="${(i / (stops.length - 1)).toFixed(2)}" stop-color="${c}"/>`).join("")}${tier === 8 ? `<animateTransform attributeName="gradientTransform" type="rotate" from="0 0.5 0.5" to="360 0.5 0.5" dur="3s" repeatCount="indefinite"/>` : ""}</linearGradient>` +
    `<linearGradient id="foil" x1="0" y1="0" x2="1" y2="1">${tint.map((c, i) => `<stop offset="${(i / 4).toFixed(2)}" stop-color="${c}"/>`).join("")}<animateTransform attributeName="gradientTransform" type="translate" values="-0.45 -0.45;0.45 0.45;-0.45 -0.45" dur="4.5s" repeatCount="indefinite"/></linearGradient>` +
    `<linearGradient id="sweep" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${glintCol}" stop-opacity="0"/><stop offset="0.3" stop-color="${glintCol}" stop-opacity="0.65"/><stop offset="0.5" stop-color="#fff" stop-opacity="0.9"/><stop offset="0.7" stop-color="${glintCol}" stop-opacity="0.65"/><stop offset="1" stop-color="${glintCol}" stop-opacity="0"/></linearGradient>` +
    `<linearGradient id="bd" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#e6ebf4"/></linearGradient>` +
    `<clipPath id="sc"><polygon points="${POLY}"/></clipPath>` +
    `</defs>` +
    `<g transform="rotate(-7 ${SX} ${SY})">` +
    `<polygon points="${POLY}" transform="translate(2.5 4.5)" fill="#000" stroke="#000" stroke-width="14" stroke-linejoin="round" opacity="0.4" filter="url(#sb2)"/>` +
    `<polygon points="${POLY}" fill="#cfd4de" stroke="#cfd4de" stroke-width="15.8" stroke-linejoin="round"/>` +
    `<polygon points="${POLY}" fill="url(#bd)" stroke="url(#bd)" stroke-width="14" stroke-linejoin="round"/>` +
    `<polygon points="${POLY}" fill="url(#sgf)" stroke="${T.edge}" stroke-width="3.2" stroke-linejoin="round"/>` +
    (foilOp ? `<g clip-path="url(#sc)"><rect x="${SX - 45}" y="${SY - 45}" width="90" height="90" fill="url(#foil)" opacity="${foilOp.toFixed(2)}"/></g>` : "") +
    (tier >= 2 ? `<g clip-path="url(#sc)"><ellipse cx="${SX - 9}" cy="${SY - 10}" rx="15" ry="8" transform="rotate(-40 ${SX - 9} ${SY - 10})" fill="#fff" opacity="0.3"/><ellipse cx="${SX - 12}" cy="${SY - 13}" rx="3" ry="5.5" transform="rotate(-38 ${SX - 12} ${SY - 13})" fill="#fff" opacity="0.85"/></g>` : "") +
    (tier >= 4 ? `<g clip-path="url(#sc)"><g transform="rotate(28 ${SX} ${SY})"><rect x="${SX - 15}" y="${SY - 48}" width="30" height="96" fill="url(#sweep)" opacity="0.9"><animateTransform attributeName="transform" type="translate" values="-55 0;55 0;55 0" keyTimes="0;0.5;1" dur="3.4s" repeatCount="indefinite"/></rect></g></g>` : "") +
    glints.map(glint).join("") +
    `</g>`;
}
star += `<g class="${tier >= 4 ? (tier >= 7 ? "bounce fast" : "bounce") : ""}">${body}</g>`;
if (tier >= 6) {
  const spots = [[-38, -24], [40, -20], [-34, 28], [38, 30]].slice(0, tier - 4);
  spots.forEach(([dx, dy], i) => (star += sparkle(SX + dx, SY + dy, i * 0.45, tier === 8 ? 1.3 : 1)));
}

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="Segoe UI, Ubuntu, Sans-Serif">
<!-- ${rankNote} | ${dataNote} -->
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
  ${starGradient}
  <filter id="sb" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="5"/></filter>
  <filter id="sb2" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2.2"/></filter>
  <linearGradient id="gd" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff3b0"/><stop offset="0.5" stop-color="#ffc400"/><stop offset="1" stop-color="#ff8a00"/></linearGradient>
</defs>
<text class="title" x="25" y="35">${esc(LOGIN)} Github Stats :</text>
${rows.map(([l, v], i) => `<text class="lbl" x="25" y="${66 + i * 22}">${esc(l)}</text><text class="val" x="245" y="${66 + i * 22}">${v ?? "n/a"}</text>`).join("\n")}
<g transform="translate(${SX} ${SY}) scale(${STAR_SCALE}) translate(${-SX} ${-SY})">${star}</g>
<text class="cap" x="${SX}" y="164" text-anchor="middle">Rank ${rank}</text>
</svg>
`;

writeFileSync(OUTPUT, svg);
console.log(`OK: commits ${d.commitsYear} (year) / ${d.commitsAll} (all-time), rank ${rank} -> ${OUTPUT}`);
