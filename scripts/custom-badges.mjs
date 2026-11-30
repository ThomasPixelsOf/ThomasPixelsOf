// Badges maison : même style "plastic" que shields.io (hauteur 18, coins arrondis, reflet), pour les technos qui n'ont
// pas de logo officiel chez shields.io. Chaque badge est un SVG généré dans assets/badges/ par tech.mjs.
// Les logos sont des glyphes simples dessinés ici (carré de 14 x 14). FG = couleur du texte, BG = couleur du badge.

const GLYPHS = {
  fluent: '<rect x="1.5" y="1.5" width="5" height="5" rx="1" fill="FG"/><rect x="7.5" y="1.5" width="5" height="5" rx="1" fill="FG"/><rect x="1.5" y="7.5" width="5" height="5" rx="1" fill="FG"/><rect x="7.5" y="7.5" width="5" height="5" rx="1" fill="FG"/>',
  gear: '<circle cx="7" cy="7" r="3.2" fill="none" stroke="FG" stroke-width="1.8"/><path d="M7 .8v2.2M7 11v2.2M.8 7h2.2M11 7h2.2M2.6 2.6l1.5 1.5M9.9 9.9l1.5 1.5M11.4 2.6L9.9 4.1M4.1 9.9L2.6 11.4" stroke="FG" stroke-width="1.6" stroke-linecap="round"/>',
  brackets: '<path d="M5 3 1.5 7 5 11M9 3l3.5 4L9 11" fill="none" stroke="FG" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>',
  shield: '<path d="M7 1.2 12 3v4c0 3-2.2 5-5 5.8C4.2 12 2 10 2 7V3z" fill="FG"/>',
  lock: '<rect x="3" y="6.5" width="8" height="6" rx="1.2" fill="FG"/><path d="M4.8 6.5V4.7a2.2 2.2 0 0 1 4.4 0v1.8" fill="none" stroke="FG" stroke-width="1.5"/>',
  clock: '<circle cx="7" cy="7" r="5.2" fill="none" stroke="FG" stroke-width="1.5"/><path d="M7 4v3.2l2 1.3" fill="none" stroke="FG" stroke-width="1.4" stroke-linecap="round"/>',
  smile: '<circle cx="7" cy="7" r="5.6" fill="FG"/><circle cx="5.1" cy="5.9" r="0.95" fill="BG"/><circle cx="8.9" cy="5.9" r="0.95" fill="BG"/><path d="M4.3 8.3c1 1.9 4.4 1.9 5.4 0" fill="none" stroke="BG" stroke-width="1.2" stroke-linecap="round"/>',
  check: '<circle cx="7" cy="7" r="5.6" fill="none" stroke="FG" stroke-width="1.5"/><path d="M4.4 7.2 6.3 9l3.4-3.8" fill="none" stroke="FG" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>',
  arrows: '<path d="M2 4.6h9M8.6 2l2.6 2.6L8.6 7.2M12 9.4H3M5.4 6.8 2.8 9.4l2.6 2.6" fill="none" stroke="FG" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>',
  nodes: '<circle cx="7" cy="2.6" r="1.6" fill="FG"/><circle cx="3" cy="9.6" r="1.6" fill="FG"/><circle cx="11" cy="9.6" r="1.6" fill="FG"/><path d="M7 4.2 3.6 8.2M7 4.2l3.4 4" stroke="FG" stroke-width="1.2"/>',
  bars: '<rect x="1.8" y="2" width="10.4" height="3" rx="1" fill="FG"/><rect x="1.8" y="6.2" width="6" height="2.6" rx="1" fill="FG"/><rect x="1.8" y="10" width="8" height="2.2" rx="1" fill="FG"/>',
  triangle: '<path d="M7 1.8 12.6 11.8H1.4z" fill="none" stroke="FG" stroke-width="1.6" stroke-linejoin="round"/>',
  braces: '<path d="M5.2 2.2C3.6 2.2 4 4 4 5.4 4 6.4 3.4 7 2.4 7c1 0 1.6.6 1.6 1.6 0 1.4-.4 3.2 1.2 3.2M8.8 2.2c1.6 0 1.2 1.8 1.2 3.2 0 1 .6 1.6 1.6 1.6-1 0-1.6.6-1.6 1.6 0 1.4.4 3.2-1.2 3.2" fill="none" stroke="FG" stroke-width="1.3" stroke-linecap="round"/>',
  page: '<path d="M3.2 1.5h5.6L11.2 4v8.5H3.2z" fill="FG"/><path d="M8.8 1.5V4h2.4z" fill="BG" opacity=".4"/>',
  letterG: '<text x="7" y="11.6" text-anchor="middle" font-size="13" font-weight="700" font-family="Verdana,Geneva,sans-serif" fill="FG">G</text>',
  branch: '<circle cx="3" cy="7" r="1.6" fill="FG"/><circle cx="11" cy="3.4" r="1.6" fill="FG"/><circle cx="11" cy="10.6" r="1.6" fill="FG"/><path d="M4.4 6.4 9.7 3.8M4.4 7.6l5.3 2.6" stroke="FG" stroke-width="1.3"/>',
};

// nom affiché -> { color: fond du badge, glyph, text: couleur du texte (blanc par défaut) }
export const CUSTOM = {
  "Fluent UI": { color: "#0078D4", glyph: "fluent" },
  "systemd": { color: "#2E9E5B", glyph: "gear" },
  "VS Code Extension": { color: "#007ACC", glyph: "brackets" },
  "Helmet": { color: "#1F2937", glyph: "shield" },
  "bcrypt": { color: "#338033", glyph: "lock" },
  "otplib": { color: "#FF6F00", glyph: "clock" },
  "happy-dom": { color: "#FFC107", glyph: "smile", text: "#111111" },
  "Supertest": { color: "#009688", glyph: "check" },
  "WebSocket": { color: "#2563EB", glyph: "arrows" },
  "jsdom": { color: "#6B7280", glyph: "nodes" },
  "egui": { color: "#E5733A", glyph: "bars" },
  "wgpu": { color: "#3F51B5", glyph: "triangle" },
  "WGSL": { color: "#1A5E9A", glyph: "braces" },
  "PyMuPDF": { color: "#D32F2F", glyph: "page" },
  "Groq": { color: "#F55036", glyph: "letterG" },
  "OpenRouter": { color: "#6467F2", glyph: "branch" },
};

export const slugOf = (name) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

// largeur approximative du texte en Verdana 11 px
const textWidth = (t) =>
  [...t].reduce((a, c) => a + ("il.,:;'|!tfjI ".includes(c) ? 3.6 : "mwMW@".includes(c) ? 9.6 : /[A-Z0-9]/.test(c) ? 7.4 : 6.5), 0);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

export function customBadge(label, { color, glyph, text = "#ffffff" }) {
  const w = Math.ceil(5 + 14 + 4 + textWidth(label) + 7);
  const g = GLYPHS[glyph].replaceAll("FG", text).replaceAll("BG", color);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="18" role="img" aria-label="${esc(label)}">
<title>${esc(label)}</title>
<linearGradient id="g" x2="0" y2="100%"><stop offset="0" stop-color="#fff" stop-opacity=".7"/><stop offset=".1" stop-color="#aaa" stop-opacity=".1"/><stop offset=".9" stop-color="#000" stop-opacity=".3"/><stop offset="1" stop-color="#000" stop-opacity=".5"/></linearGradient>
<clipPath id="r"><rect width="${w}" height="18" rx="4" fill="#fff"/></clipPath>
<g clip-path="url(#r)"><rect width="${w}" height="18" fill="${color}"/><rect width="${w}" height="18" fill="url(#g)"/></g>
<g transform="translate(5 2)">${g}</g>
<g text-anchor="start" font-family="Verdana,Geneva,DejaVu Sans,sans-serif" font-size="11"><text x="24" y="14" fill="#010101" fill-opacity=".3">${esc(label)}</text><text x="24" y="13" fill="${text}">${esc(label)}</text></g>
</svg>
`;
}
