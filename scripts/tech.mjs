// Met à jour automatiquement la section "Tech Stack" du README.
// 100 % automatique : aucune liste à écrire à la main.
//  - Détection dans tous tes repos (publics + privés) : fichiers, dépendances
//    (à n'importe quelle profondeur) et topics GitHub (ex: topic "raspberry-pi" -> badge Raspberry Pi).
//  - Cumulatif : tout ce qui a été détecté est gardé dans tech-history.json (techno + date, sans noms de repos), un badge ne disparait jamais
//    parce qu'un repo est supprimé/archivé. Pour retirer un badge : supprime-le de tech-history.json.
//  - Seul le bloc entre TECH-START et TECH-END du README est réécrit.
// Node 20+, aucune dépendance. Variable d'environnement : GH_STATS_TOKEN (Metadata + Contents en lecture).
// Sans token, seuls les repos publics sont lus (utile pour tester en local).

import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { CUSTOM, customBadge, slugOf } from "./custom-badges.mjs";
import { LINKS } from "./tech-links.mjs";

const TOKEN = process.env.GH_STATS_TOKEN;
const OWNER = process.env.GH_OWNER || "ThomasPixelsOf";
if (!TOKEN) console.log("GH_STATS_TOKEN absent : repos publics uniquement.");

// ---- Réglages ----
const README = "README.md";
const HISTORY = "scripts/tech-history.json";
const START = "<!-- TECH-START -->";
const END = "<!-- TECH-END -->";
const EXCLUDE_FORKS = true;
const EXCLUDE_ARCHIVED = false; // un repo archivé reste une techno que tu as utilisée
// Organisations GitHub dont les repos comptent aussi dans la stack (noms exacts). Vide par défaut : on n'inclut jamais une organisation sans qu'elle soit listée ici.
const ORGS = ["Oxides-Projects"]; // organisations dont les repos comptent aussi
const EXCLUDE_REPOS = new Set([]); // ex: ["ThomasPixelsOf/old-stuff"]
const MIN_REPOS = 1; // nombre de repos minimum pour afficher un badge détecté
const BADGE_HEIGHT = 28; // hauteur d'un badge en pixels (18 = taille d'origine de shields.io)
// ------------------

const S = "style=plastic";
// L'ordre ci-dessous est l'ordre d'affichage.
const CATALOG = {
  "Java": `https://img.shields.io/badge/java-%23ED8B00.svg?${S}&logo=openjdk&logoColor=white`,
  "TypeScript": `https://img.shields.io/badge/typescript-%23007ACC.svg?${S}&logo=typescript&logoColor=white`,
  "Rust": `https://img.shields.io/badge/rust-%23000000.svg?${S}&logo=rust&logoColor=white`,
  "Bash Script": `https://img.shields.io/badge/bash_script-%23121011.svg?${S}&logo=gnu-bash&logoColor=white`,
  "PowerShell": `https://img.shields.io/badge/PowerShell-%235391FE.svg?${S}&logo=powershell&logoColor=white`,
  "Python": `https://img.shields.io/badge/python-3670A0?${S}&logo=python&logoColor=ffdd54`,
  "Kotlin": `https://img.shields.io/badge/kotlin-%237F52FF.svg?${S}&logo=kotlin&logoColor=white`,
  "HTML5": `https://img.shields.io/badge/html5-%23E34F26.svg?${S}&logo=html5&logoColor=white`,
  "JavaScript": `https://img.shields.io/badge/javascript-%23323330.svg?${S}&logo=javascript&logoColor=%23F7DF1E`,
  "CSS3": `https://img.shields.io/badge/css3-%231572B6.svg?${S}&logo=css3&logoColor=white`,
  "C": `https://img.shields.io/badge/c-%2300599C.svg?${S}&logo=c&logoColor=white`,
  "C#": `https://img.shields.io/badge/c%23-%23239120.svg?${S}&logo=csharp&logoColor=white`,
  "C++": `https://img.shields.io/badge/c++-%2300599C.svg?${S}&logo=c%2B%2B&logoColor=white`,
  "Azure": `https://img.shields.io/badge/azure-%230072C6.svg?${S}&logo=microsoftazure&logoColor=white`,
  "Cloudflare": `https://img.shields.io/badge/Cloudflare-F38020?${S}&logo=Cloudflare&logoColor=white`,
  "Firebase": `https://img.shields.io/badge/firebase-%23039BE5.svg?${S}&logo=firebase`,
  ".Net": `https://img.shields.io/badge/.NET-5C2D91?${S}&logo=.net&logoColor=white`,
  "Bun": `https://img.shields.io/badge/Bun-%23000000.svg?${S}&logo=bun&logoColor=white`,
  "Electron.js": `https://img.shields.io/badge/Electron-191970?${S}&logo=Electron&logoColor=white`,
  "JWT": `https://img.shields.io/badge/JWT-black?${S}&logo=JSON%20web%20tokens`,
  "NPM": `https://img.shields.io/badge/NPM-%23CB3837.svg?${S}&logo=npm&logoColor=white`,
  "NodeJS": `https://img.shields.io/badge/node.js-6DA55F?${S}&logo=node.js&logoColor=white`,
  "OpenGL": `https://img.shields.io/badge/OpenGL-%23FFFFFF.svg?${S}&logo=opengl`,
  "Vite": `https://img.shields.io/badge/vite-%23646CFF.svg?${S}&logo=vite&logoColor=white`,
  "WebGL": `https://img.shields.io/badge/WebGL-990000?logo=webgl&logoColor=white&${S}`,
  "Nginx": `https://img.shields.io/badge/nginx-%23009639.svg?${S}&logo=nginx&logoColor=white`,
  "SQLite": `https://img.shields.io/badge/sqlite-%2307405e.svg?${S}&logo=sqlite&logoColor=white`,
  "Git": `https://img.shields.io/badge/git-%23F05033.svg?${S}&logo=git&logoColor=white`,
  "Playwright": `https://img.shields.io/badge/-playwright-%232EAD33?${S}&logo=playwright&logoColor=white`,
  "Selenium": `https://img.shields.io/badge/-selenium-43B02A?${S}&logo=selenium&logoColor=white`,
  "Docker": `https://img.shields.io/badge/docker-%232496ED.svg?${S}&logo=docker&logoColor=white`,
  "GitHub Actions": `https://img.shields.io/badge/GitHub_Actions-%232671E5.svg?${S}&logo=githubactions&logoColor=white`,
  "Flask": `https://img.shields.io/badge/flask-%23000.svg?${S}&logo=flask&logoColor=white`,
  "Gradle": `https://img.shields.io/badge/Gradle-02303A.svg?${S}&logo=Gradle&logoColor=white`,
  "Android": `https://img.shields.io/badge/Android-3DDC84?${S}&logo=android&logoColor=white`,
  "Qt": `https://img.shields.io/badge/Qt-%23217346.svg?${S}&logo=Qt&logoColor=white`,
  "React": `https://img.shields.io/badge/react-%2320232a.svg?${S}&logo=react&logoColor=%2361DAFB`,
  "Unreal Engine": `https://img.shields.io/badge/unrealengine-%23313131.svg?${S}&logo=unrealengine&logoColor=white`,
  "Bevy": `https://img.shields.io/badge/bevy-%23232326.svg?${S}&logo=bevy&logoColor=white`,
  "XFCE": `https://img.shields.io/badge/XFCE-%232284F2.svg?${S}&logo=xfce&logoColor=white`,
  "Tampermonkey": `https://img.shields.io/badge/tampermonkey-%2300485B.svg?${S}&logo=tampermonkey&logoColor=white`,
  "TOR": `https://img.shields.io/badge/tor-%237E4798.svg?${S}&logo=tor-project&logoColor=white`,
  "nVIDIA": `https://img.shields.io/badge/nVIDIA-%2376B900.svg?${S}&logo=nVIDIA&logoColor=white`,
  "Raspberry Pi": `https://img.shields.io/badge/-Raspberry_Pi-C51A4A?${S}&logo=Raspberry-Pi`,
  "Power Bi": `https://img.shields.io/badge/power_bi-F2C811?${S}&logo=powerbi&logoColor=black`,
  "Prometheus": `https://img.shields.io/badge/Prometheus-E6522C?${S}&logo=Prometheus&logoColor=white`,
  "Plex": `https://img.shields.io/badge/plex-%23E5A00D.svg?${S}&logo=plex&logoColor=white`,
  "Jira": `https://img.shields.io/badge/jira-%230A0FFF.svg?${S}&logo=jira&logoColor=white`,
  "Notion": `https://img.shields.io/badge/Notion-%23000000.svg?${S}&logo=notion&logoColor=white`,
  "Pi-Hole": `https://img.shields.io/badge/pihole-%2396060C.svg?${S}&logo=pi-hole&logoColor=white`,
  "Home Assistant": `https://img.shields.io/badge/home%20assistant-%2341BDF5.svg?${S}&logo=home-assistant&logoColor=white`,
  "FFmpeg": `https://shields.io/badge/FFmpeg-%23171717.svg?logo=ffmpeg&${S}&labelColor=171717&logoColor=5cb85c`,
  "Confluence": `https://img.shields.io/badge/confluence-%23172BF4.svg?${S}&logo=confluence&logoColor=white`,
  "CMake": `https://img.shields.io/badge/CMake-%23008FBA.svg?${S}&logo=cmake&logoColor=white`,
  "Bitwarden": `https://img.shields.io/badge/bitwarden-%23175DDC.svg?${S}&logo=bitwarden&logoColor=white`,
  "Express.js": `https://img.shields.io/badge/express.js-%23404d59.svg?${S}&logo=express&logoColor=%2361DAFB`,
  "Vitest": `https://img.shields.io/badge/vitest-6E9F18?${S}&logo=vitest&logoColor=white`,
  "Testing Library": `https://img.shields.io/badge/Testing_Library-E33332?${S}&logo=testinglibrary&logoColor=white`,
  "Browser Extension": `https://img.shields.io/badge/Browser_Extension-4285F4?${S}&logo=googlechrome&logoColor=white`,
  "React Router": `https://img.shields.io/badge/React_Router-CA4245?${S}&logo=reactrouter&logoColor=white`,
  "Tailscale": `https://img.shields.io/badge/tailscale-%23242424?${S}&logo=tailscale&logoColor=white`,
  "Ollama": `https://img.shields.io/badge/ollama-%23000000?${S}&logo=ollama&logoColor=white`,
  "Zod": `https://img.shields.io/badge/zod-%233E67B1?${S}&logo=zod&logoColor=white`,
  "Claude Code": `https://img.shields.io/badge/Claude_Code-D97757?${S}&logo=claude&logoColor=white`,
  "Electron Builder": `https://img.shields.io/badge/electron--builder-%23191970?${S}&logo=electronbuilder&logoColor=white`,
};


// Badges maison (technos sans logo officiel chez shields.io) : leur fichier n'est créé que si la techno est réellement présente dans tes repos.
const badgeFile = (name) => `assets/badges/${slugOf(name)}.svg`;
for (const name of Object.keys(CUSTOM)) CATALOG[name] = badgeFile(name);

// Les langages ne sont pas affichés dans le Tech Stack : la carte "Most Used Languages" les montre déjà.
const LANGUAGES = new Set([
  "Bash Script", "C", "C#", "C++", "CSS3", "HTML5", "Java", "JavaScript", "Kotlin",
  "PowerShell", "Python", "Rust", "TypeScript",
]);

// Fichier présent dans un repo (n'importe où dans l'arborescence) -> badge(s)
const FILE_RULES = [
  [/(^|\/)Cargo\.toml$/, ["Rust"]],
  [/(^|\/)package\.json$/, ["NodeJS", "NPM"]],
  [/(^|\/)bun\.lockb?$|(^|\/)bunfig\.toml$/, ["Bun"]],
  [/(^|\/)vite\.config\.[cm]?[jt]s$/, ["Vite"]],
  [/(^|\/)CMakeLists\.txt$/, ["CMake"]],
  [/\.(csproj|fsproj|sln)$/, [".Net"]],
  [/(^|\/)playwright\.config\.[cm]?[jt]s$/, ["Playwright"]],
  [/(^|\/)firebase\.json$/, ["Firebase"]],
  [/(^|\/)wrangler\.(toml|json|jsonc)$/, ["Cloudflare"]],
  [/\.uproject$/, ["Unreal Engine"]],
  [/\.user\.js$/, ["Tampermonkey"]],
  [/(^|\/)nginx[^/]*\.conf$/, ["Nginx"]],
  [/\.(service|timer)$/, ["systemd"]],
  [/\.wgsl$/, ["WGSL"]],
  [/(^|\/)vitest\.config\.[cm]?[jt]s$/, ["Vitest"]],
  [/\.(sqlite3?|db3?)$/, ["SQLite"]],
  [/(^|\/)azure-pipelines\.ya?ml$|\.bicep$/, ["Azure"]],
  [/(^|\/)(Dockerfile(\..+)?|docker-compose\.ya?ml|compose\.ya?ml)$/, ["Docker"]],
  [/(^|\/)\.github\/workflows\/[^/]+\.ya?ml$/, ["GitHub Actions"]],
  [/(^|\/)build\.gradle(\.kts)?$|(^|\/)gradlew$/, ["Gradle"]],
  [/(^|\/)AndroidManifest\.xml$/, ["Android"]],
  [/\.(qml|ui)$/, ["Qt"]],
];

// Dépendance dans n'importe quel package.json / Cargo.toml / requirements.txt / pyproject.toml -> badge
const NPM_DEPS = [
  [/^electron$/, "Electron.js"],
  [/^(jsonwebtoken|jose)$/, "JWT"],
  [/^(playwright|@playwright\/test)$/, "Playwright"],
  [/^selenium-webdriver$/, "Selenium"],
  [/^(firebase|firebase-admin)$/, "Firebase"],
  [/^three$/, "WebGL"],
  [/^vite$/, "Vite"],
  [/^@types\/bun$|^bun-types$/, "Bun"],
  [/^@azure\//, "Azure"],
  [/^(sqlite3|better-sqlite3)$/, "SQLite"],
  [/^(react|react-dom)$/, "React"],
  [/^express$/, "Express.js"],
  [/^vitest$/, "Vitest"],
  [/^@testing-library\//, "Testing Library"],
  [/^supertest$/, "Supertest"],
  [/^@fluentui\//, "Fluent UI"],
  [/^react-router(-dom)?$/, "React Router"],
  [/^helmet$/, "Helmet"],
  [/^bcrypt(js)?$/, "bcrypt"],
  [/^otplib$/, "otplib"],
  [/^happy-dom$/, "happy-dom"],
  [/^(ws|socket\.io)$/, "WebSocket"],
  [/^zod$/, "Zod"],
  [/^jsdom$/, "jsdom"],
  [/^electron-builder$/, "Electron Builder"],
  [/^ollama$/, "Ollama"],
  [/^groq-sdk$/, "Groq"],
];
const CARGO_DEPS = [
  [/^\s*(egui|eframe)\b/m, "egui"],
  [/^\s*wgpu\b/m, "wgpu"],
  [/^\s*bevy\b/m, "Bevy"],
  [/^\s*jsonwebtoken\b/m, "JWT"],
  [/^\s*(rusqlite|sqlx)\b/m, "SQLite"],
];
const PY_DEPS = [
  [/^\s*["']?(pymupdf|fitz)\b/im, "PyMuPDF"],
  [/^\s*["']?groq\b/im, "Groq"],
  [/^\s*["']?ollama\b/im, "Ollama"],
  [/^\s*["']?flask\b/im, "Flask"],
  [/^\s*["']?(pyside\d*|pyqt\d*)\b/im, "Qt"],
  [/^\s*["']?selenium\b/im, "Selenium"],
  [/^\s*["']?playwright\b/im, "Playwright"],
  [/^\s*["']?(pyjwt|python-jose)\b/im, "JWT"],
];

// Topic GitHub -> badge. Un topic qui correspond au nom d'un badge du CATALOG marche tout seul
// (ex: "raspberry-pi", "pi-hole", "home-assistant", "plex"). Ces alias couvrent les autres cas.
const norm = (s) => s.toLowerCase().replace(/#/g, "sharp").replace(/\+/g, "plus").replace(/[^a-z0-9]/g, "");
const TOPIC_ALIASES = {
  dotnet: ".Net", csharp: "C#", cpp: "C++", html: "HTML5", css: "CSS3", bash: "Bash Script",
  shell: "Bash Script", electron: "Electron.js", node: "NodeJS", nodejs: "NodeJS",
  powerbi: "Power Bi", unrealengine: "Unreal Engine", androidstudio: "Android",
};
const TOPIC_MAP = new Map(Object.keys(CATALOG).map((b) => [norm(b), b]));
for (const [t, b] of Object.entries(TOPIC_ALIASES)) TOPIC_MAP.set(t, b);

const headers = {
  Accept: "application/vnd.github+json",
  "X-GitHub-Api-Version": "2022-11-28",
  "User-Agent": "profile-tech-stack",
};

// Le token (GH_STATS_TOKEN) est limité à ton compte : GitHub lui refuse les organisations (403).
// Pour tout ce qui n'est pas à toi, on utilise PUBLIC_TOKEN (le jeton automatique du workflow), qui lit le public partout.
const PUBLIC_TOKEN = process.env.PUBLIC_TOKEN || "";
const isOwn = (url) => /api\.github\.com\/user\//i.test(url) || new RegExp("api\\.github\\.com/(users|repos)/" + OWNER + "(/|\\?|$)", "i").test(url);
const authFor = (url) => {
  const t = isOwn(url) ? TOKEN : PUBLIC_TOKEN;
  return t ? { Authorization: "Bearer " + t } : {};
};

// Retourne null si la ressource n'existe pas (404) ou si le repo est vide (409).
async function gh(url, { raw = false } = {}) {
  const res = await fetch(url, {
    headers: { ...headers, ...authFor(url), ...(raw ? { Accept: "application/vnd.github.raw+json" } : {}) },
  });
  if (res.status === 404 || res.status === 409) return null;
  if (!res.ok && !isOwn(url)) {
    console.log(`::warning title=tech::ressource hors de ton compte illisible, ignorée : ${res.status} sur ${url}`);
    return null;
  }
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} sur ${url}`);
  return raw ? res.text() : res.json();
}

async function listRepos() {
  const base = TOKEN
    ? "https://api.github.com/user/repos?affiliation=owner"
    : `https://api.github.com/users/${OWNER}/repos?type=owner`;
  const repos = [];
  for (let page = 1; ; page++) {
    const batch = await gh(`${base}&per_page=100&page=${page}`);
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
      console.log(`::warning title=tech::organisation ${org} illisible, ignorée : ${e.message}`);
    }
  }
  return [...new Map(repos.map((r) => [r.full_name, r])).values()];
}

const SELF = `${OWNER}/${OWNER}`.toLowerCase(); // le repo de profil lui-même n'est pas un projet
const repos = (await listRepos()).filter(
  (r) =>
    r.full_name.toLowerCase() !== SELF &&
    !(EXCLUDE_FORKS && r.fork) &&
    !(EXCLUDE_ARCHIVED && r.archived) &&
    !EXCLUDE_REPOS.has(r.full_name)
);
if (!repos.length) throw new Error("Aucun repo trouvé : vérifie le token et ses permissions");

const hits = new Map(); // badge -> Set(repos)
const add = (badge, repo) => {
  if (!CATALOG[badge] || LANGUAGES.has(badge)) return;
  if (!hits.has(badge)) hits.set(badge, new Set());
  hits.get(badge).add(repo);
};

const MAX_MANIFESTS = 20; // par type de fichier et par repo
const rawFile = (full, path) =>
  gh(`https://api.github.com/repos/${full}/contents/${path.split("/").map(encodeURIComponent).join("/")}`, { raw: true });

for (const r of repos) {
  // 1) Topics GitHub
  for (const t of r.topics || []) {
    const b = TOPIC_MAP.get(norm(t));
    if (b) add(b, r.full_name);
  }

  // 2) Fichiers
  const tree = await gh(
    `https://api.github.com/repos/${r.full_name}/git/trees/${encodeURIComponent(r.default_branch)}?recursive=1`
  );
  const paths = (tree?.tree || [])
    .filter((t) => t.type === "blob")
    .map((t) => t.path)
    .filter((p) => !/(^|\/)(node_modules|vendor|\.git|dist|build|target)\//.test(p));
  if (tree?.truncated) console.log(`  (arborescence tronquée : ${r.full_name})`);
  for (const p of paths) {
    for (const [re, badges] of FILE_RULES) {
      if (re.test(p)) badges.forEach((b) => add(b, r.full_name));
    }
  }

  // 3) Dépendances, dans tous les manifestes (monorepos compris)
  const manifests = (re) => paths.filter((p) => re.test(p)).slice(0, MAX_MANIFESTS);
  for (const p of manifests(/(^|\/)package\.json$/)) {
    try {
      const pkg = JSON.parse((await rawFile(r.full_name, p)) || "{}");
      if (pkg.engines?.vscode) add("VS Code Extension", r.full_name);
      const deps = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies });
      for (const d of deps) for (const [re, b] of NPM_DEPS) if (re.test(d)) add(b, r.full_name);
    } catch {}
  }
  for (const p of manifests(/(^|\/)manifest\.json$/)) {
    try {
      if (JSON.parse((await rawFile(r.full_name, p)) || "{}").manifest_version) add("Browser Extension", r.full_name);
    } catch {}
  }
  for (const p of manifests(/(^|\/)Cargo\.toml$/)) {
    const txt = (await rawFile(r.full_name, p)) || "";
    for (const [re, b] of CARGO_DEPS) if (re.test(txt)) add(b, r.full_name);
  }
  for (const p of manifests(/(^|\/)(requirements[^/]*\.txt|pyproject\.toml)$/)) {
    const txt = (await rawFile(r.full_name, p)) || "";
    for (const [re, b] of PY_DEPS) if (re.test(txt)) add(b, r.full_name);
  }
}

// ---- Historique cumulatif : tout ce qui a été détecté un jour reste affiché ----
const history = existsSync(HISTORY) ? JSON.parse(readFileSync(HISTORY, "utf8")) : {};
for (const b of LANGUAGES) delete history[b];
// Confidentialité : ce fichier est public, on ne stocke JAMAIS de noms de repos (les repos privés sont lus aussi).
for (const e of Object.values(history)) delete e.repos;
const today = new Date().toISOString().slice(0, 10);
const detected = new Set();
for (const [badge, set] of hits) {
  if (set.size < MIN_REPOS) continue;
  detected.add(badge);
  history[badge] = history[badge] || { firstSeen: today };
}
const sortedHistory = Object.fromEntries(Object.keys(history).sort().map((k) => [k, history[k]]));
const historyText = JSON.stringify(sortedHistory, null, 2) + "\n";
if (!existsSync(HISTORY) || readFileSync(HISTORY, "utf8") !== historyText) writeFileSync(HISTORY, historyText);

// Catégories affichées dans le README, dans cet ordre. Chaque catégorie est en ordre alphabétique.
// Un badge absent de toutes les catégories est placé dans "Other" à la fin.
const GROUPS = [
  ["Runtime & Web", [".Net", "Bun", "Electron.js", "Express.js", "Flask", "JWT", "Nginx", "NodeJS", "NPM", "React", "SQLite", "Tampermonkey", "Vite"]],
  ["Libraries", ["bcrypt", "Fluent UI", "happy-dom", "Helmet", "jsdom", "otplib", "PyMuPDF", "React Router", "WebSocket", "Zod"]],
  ["Graphics & Native", ["Android", "Bevy", "CMake", "egui", "FFmpeg", "Gradle", "nVIDIA", "OpenGL", "Qt", "Unreal Engine", "WebGL", "wgpu", "WGSL"]],
  ["Cloud", ["Azure", "Cloudflare", "Docker", "Firebase", "GitHub Actions"]],
  ["Testing", ["Playwright", "Selenium", "Supertest", "Testing Library", "Vitest"]],
  ["Tools", ["Browser Extension", "Confluence", "Electron Builder", "Git", "Jira", "Notion", "Power Bi", "VS Code Extension"]],
  ["AI & LLM", ["Claude Code", "Groq", "Ollama", "OpenRouter"]],
  ["Systems & Self-hosting", ["Bitwarden", "Home Assistant", "Pi-Hole", "Plex", "Prometheus", "Raspberry Pi", "systemd", "Tailscale", "TOR", "XFCE"]],
];
for (const b of Object.keys(CATALOG)) if (!LINKS[b]) console.log("::warning title=tech::badge sans lien officiel : " + b);
const wantedSet = new Set(Object.keys(CATALOG).filter((b) => history[b] && !LANGUAGES.has(b)));
// Les badges maison ne sont créés que pour les technos réellement présentes dans tes repos ; les fichiers devenus inutiles sont supprimés.
mkdirSync("assets/badges", { recursive: true });
for (const [name, def] of Object.entries(CUSTOM)) {
  const file = badgeFile(name);
  if (wantedSet.has(name)) {
    const svg = customBadge(name, def);
    if (!existsSync(file) || readFileSync(file, "utf8") !== svg) writeFileSync(file, svg);
  } else if (existsSync(file)) rmSync(file);
}
const grouped = new Set(GROUPS.flatMap(([, items]) => items));
const others = [...wantedSet].filter((b) => !grouped.has(b)).sort((a, b) => a.localeCompare(b));
// Disposition des titres de catégories : "A" gras au-dessus, "B" gras en ligne, "C" titre h4, "H3" titre h3.
const LAYOUT = "A";
const titleFor = {
  A: (t) => `**${t}**<br/>\n`,
  B: (t) => `**${t}:**\n`,
  C: (t) => `#### ${t}\n`,
  H3: (t) => `### ${t}\n`,
}[LAYOUT];
// Commentaire invisible sur le profil : auto = vu dans tes repos aujourd'hui, history = gardé de l'historique.
const tag = (b) => `<!-- ${detected.has(b) ? "auto" : "history"} -->`;
// Texte alternatif du badge : "label" optionnel dans tech-history.json (ex: "Azure M365").
const labelOf = (b) => history[b]?.label || b;
const sections = [...GROUPS, ["Other", others]]
  .map(([title, items]) => [title, items.filter((b) => wantedSet.has(b))])
  .filter(([, items]) => items.length > 0)
  .map(([title, items]) => `${titleFor(title)}${items.map((b) => `<a href="${LINKS[b]}"><img alt="${labelOf(b)}" src="${CATALOG[b]}" height="${BADGE_HEIGHT}"></a>${tag(b)}`).join("\n")}`);
const wanted = [...wantedSet];
const note =
  "<!-- Bloc généré automatiquement par tech.mjs : toute modification ici sera écrasée. " +
  "Ajoute un topic GitHub ou du code dans un repo, ou retire un badge dans scripts/tech-history.json. -->";
const block = `${START}\n${note}\n${sections.join("\n\n")}\n${END}`;

const current = readFileSync(README, "utf8");
const re = new RegExp(`${START}[\\s\\S]*?${END}`);
if (!re.test(current)) {
  throw new Error(`Marqueurs ${START} / ${END} introuvables dans ${README}`);
}
const next = current.replace(re, () => block);
if (next !== current) writeFileSync(README, next);

console.log(`Détectés : ${[...detected].join(", ") || "(aucun)"}`);
console.log(`OK : ${repos.length} repos, ${wanted.length} badges (${next === current ? "inchangé" : "README mis à jour"})`);
