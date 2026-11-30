// Cuts the cards into side-by-side pieces so that some zones are clickable in the README
// (a link cannot live inside an SVG shown through <img>: each clickable zone is therefore its own image).
// The pieces are plain crops (viewBox) of the real card: same drawings, same animations.
//   stats-card.svg -> text | rank star (clickable)
//   streak.svg     -> total | current streak (clickable) | longest streak (clickable)
// The cuts fall right next to the separator lines (x=213 and x=427) so no seam is left.
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const CARDS = [
  ["assets/stats-card.svg", [["assets/stats-card-text.svg", 0, 355], ["assets/stats-card-rank.svg", 355, 495]]],
  ["assets/streak.svg", [["assets/streak-total.svg", 0, 214], ["assets/streak-current.svg", 214, 428], ["assets/streak-longest.svg", 428, 640]]],
];

for (const [src, pieces] of CARDS) {
  if (!existsSync(src)) {
    console.log(`::warning title=split-cards::${src} missing, split skipped`);
    continue;
  }
  const svg = readFileSync(src, "utf8").replace(/\r\n/g, "\n");
  const tag = svg.match(/<svg\b[^>]*>/)?.[0];
  const vb = tag?.match(/viewBox="0 0 (\d+) (\d+)"/);
  if (!tag || !vb) throw new Error(`${src} : <svg> tag or viewBox not found`);
  const [W, H] = [Number(vb[1]), Number(vb[2])];
  for (const [out, x0, x1] of pieces) {
    if (x1 > W) throw new Error(`${out} : the cut (${x1}) exceeds the card width (${W}): update split-cards.mjs`);
    const newTag = tag.replace(/ width="\d+"/, ` width="${x1 - x0}"`).replace(/viewBox="[^"]*"/, `viewBox="${x0} 0 ${x1 - x0} ${H}"`);
    const piece = svg.replace(tag, () => newTag);
    if (!existsSync(out) || readFileSync(out, "utf8").replace(/\r\n/g, "\n") !== piece) writeFileSync(out, piece);
  }
  console.log(`OK: ${src} -> ${pieces.map((p) => p[0].split("/").pop()).join(", ")}`);
}
