// Découpe les cartes en morceaux côte à côte, pour que certaines zones soient cliquables dans le README
// (un lien ne peut pas vivre dans un SVG affiché via <img> : chaque zone cliquable est donc sa propre image).
// Les morceaux sont de simples recadrages (viewBox) de la vraie carte : mêmes dessins, mêmes animations.
//   stats-card.svg -> texte | étoile du rang (cliquable)
//   streak.svg     -> total | série en cours (cliquable) | plus longue série (cliquable)
// Les coupes tombent juste à côté des traits de séparation (x=213 et x=427) pour ne laisser aucune couture.
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const CARDS = [
  ["assets/stats-card.svg", [["assets/stats-card-text.svg", 0, 355], ["assets/stats-card-rank.svg", 355, 495]]],
  ["assets/streak.svg", [["assets/streak-total.svg", 0, 214], ["assets/streak-current.svg", 214, 428], ["assets/streak-longest.svg", 428, 640]]],
];

for (const [src, pieces] of CARDS) {
  if (!existsSync(src)) {
    console.log(`::warning title=split-cards::${src} absent, découpe ignorée`);
    continue;
  }
  const svg = readFileSync(src, "utf8").replace(/\r\n/g, "\n");
  const tag = svg.match(/<svg\b[^>]*>/)?.[0];
  const vb = tag?.match(/viewBox="0 0 (\d+) (\d+)"/);
  if (!tag || !vb) throw new Error(`${src} : balise <svg> ou viewBox introuvable`);
  const [W, H] = [Number(vb[1]), Number(vb[2])];
  for (const [out, x0, x1] of pieces) {
    if (x1 > W) throw new Error(`${out} : la coupe (${x1}) dépasse la largeur de la carte (${W}) : mets à jour split-cards.mjs`);
    const newTag = tag.replace(/ width="\d+"/, ` width="${x1 - x0}"`).replace(/viewBox="[^"]*"/, `viewBox="${x0} 0 ${x1 - x0} ${H}"`);
    const piece = svg.replace(tag, () => newTag);
    if (!existsSync(out) || readFileSync(out, "utf8").replace(/\r\n/g, "\n") !== piece) writeFileSync(out, piece);
  }
  console.log(`OK : ${src} -> ${pieces.map((p) => p[0].split("/").pop()).join(", ")}`);
}
