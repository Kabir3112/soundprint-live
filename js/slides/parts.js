// Pieces shared by several slides.
import { el, svg, easeOut } from "../util.js";
import { num } from "../copy.js";

export const box = (cls, ...children) => el("div", { class: cls }, ...children);

/** Counts up to n and lands on exactly n. The real value is always in the accessible text. */
export function countUp(ctx, n, { at = 0.4, dur = 1.4, cls = "" } = {}) {
  const shown = el("span", { "aria-hidden": "true" }, num(ctx.calm ? n : 0));
  const node = el("span", { class: `count-up ${cls}` }, el("span", { class: "sr" }, num(n)), shown);
  ctx.tween(at, dur, (p) => { shown.textContent = num(p === 1 ? n : n * easeOut(p)); }, () => {
    pop(ctx, node);
    ctx.sfx.blip();
  });
  return node;
}

export function pop(ctx, node, scale = 1.06) {
  if (ctx.calm) return;
  node.animate([{ transform: "scale(1)" }, { transform: `scale(${scale})`, offset: 0.35 }, { transform: "scale(1)" }],
    { duration: 320, easing: "cubic-bezier(.2,.8,.2,1)" });
}
export function shake(ctx, node) {
  if (ctx.calm) return;
  node.animate([0, -5, 5, -4, 3, 0].map((x) => ({ transform: `translateX(${x}px) rotate(${x / 5}deg)` })), { duration: 250 });
}
/** Drops in from above. */
export function enter(ctx, node, delay = 0, from = "translateY(26px)") {
  if (ctx.calm) return node;
  node.animate([{ opacity: 0, transform: from }, { opacity: 1, transform: "none" }],
    { duration: 420, delay: delay * 1000, easing: "cubic-bezier(.2,.9,.25,1.15)", fill: "backwards" });
  return node;
}

/** A small invitation to touch something; it goes once they do. */
export function hint(ctx, text) {
  const node = el("p", { class: "hint", "aria-hidden": "true" }, text);
  if (!ctx.calm) enter(ctx, node, 1.6, "scale(.6)");
  node.done = () => node.classList.add("gone");
  return node;
}

/** The result line under a game, with the running score. */
export function verdict(ctx, right, text, detail) {
  const { right: r, played } = ctx.score();
  return el("div", { class: `verdict ${right ? "is-right" : "is-wrong"}` },
    el("p", { class: "verdict-line" }, el("span", { class: "mark", "aria-hidden": "true" }, right ? "✓" : "✗"), text),
    detail && el("p", { class: "mono" }, detail),
    played > 1 && el("p", { class: "mono score" }, `${r}/${played} right so far`));
}

export const shareButton = (ctx, card) => el("button", {
  class: "btn small", onclick: async () => (await import("../share.js")).openShare(ctx, card),
}, svg('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V3m0 0L7.500 7.500M12 3l4.500 4.500M5 12v8h14v-8"/></svg>'), "Save this card");

/** Emblems for the listening types: flat shapes, one per type. fg, a, b are colours. */
const EMBLEMS = {
  "The Lantern": `<path d="M36 22a14 14 0 0 1 28 0" fill="none" stroke="F" stroke-width="5"/><rect x="28" y="24" width="44" height="9" fill="F"/><path d="M31 36h38l6 42H25z" fill="B"/><path d="M50 42c11 13 9 28 0 30-9-2-11-17 0-30z" fill="A"/><rect x="22" y="80" width="56" height="9" fill="F"/>`,
  "The Gardener": `<path d="M50 90V38M50 74C30 74 24 62 24 50c18 0 26 8 26 24zM50 62c20 0 26-12 26-24-18 0-26 8-26 24z" fill="B" stroke="F" stroke-width="5"/><circle cx="50" cy="25" r="17" fill="A"/><circle cx="50" cy="25" r="6" fill="F"/><path d="M14 90h72" stroke="F" stroke-width="7"/>`,
  "The Comet": `<path d="M8 86 62 26l14 14z" fill="B"/><path d="M26 92 66 36l12 10z" fill="F"/><circle cx="70" cy="32" r="20" fill="A"/><circle cx="70" cy="32" r="8" fill="F"/>`,
  "The Cartographer": `<path d="M10 24 36 14l28 10 26-10v62L64 86 36 76 10 86z" fill="B"/><path d="M36 14v62M64 24v62" stroke="F" stroke-width="4"/><path d="M20 66c12-26 26 6 38-16" fill="none" stroke="F" stroke-width="5" stroke-dasharray="7 6"/><path d="m64 32 16 16m0-16L64 48" stroke="A" stroke-width="9"/>`,
  "The Lighthouse": `<path d="M50 28 98 8v40z" fill="B"/><path d="M50 28 2 8v40z" fill="B"/><path d="M38 40h24l8 50H30z" fill="A"/><path d="M36 55h28l2 12H34z" fill="F"/><rect x="38" y="18" width="24" height="20" fill="F"/><path d="M34 18h32L50 4z" fill="A"/>`,
  "The Anchor": `<circle cx="50" cy="18" r="10" fill="none" stroke="A" stroke-width="8"/><path d="M50 28v58M28 42h44" stroke="F" stroke-width="9"/><path d="M14 56c2 24 18 32 36 32s34-8 36-32" fill="none" stroke="B" stroke-width="10"/>`,
  "The Night Bus": `<rect x="8" y="34" width="84" height="42" rx="9" fill="B"/><path d="M17 43h16v14H17zm22 0h16v14H39zm22 0h22v14H61z" fill="A"/><circle cx="28" cy="78" r="10" fill="F"/><circle cx="72" cy="78" r="10" fill="F"/><path d="M78 6a13 13 0 1 0 12 18A14 14 0 0 1 78 6z" fill="F"/>`,
  "The Magpie": `<path d="M8 72C8 40 34 26 56 34l34 40H44z" fill="F"/><path d="M26 66c6-16 22-20 32-12L46 74z" fill="B"/><circle cx="62" cy="34" r="16" fill="F"/><path d="m74 26 20 10-20 6z" fill="A"/><circle cx="65" cy="31" r="4" fill="A"/><path d="m78 60 10-10 10 10-10 14z" fill="A"/>`,
  night: `<path d="M62 8a42 42 0 1 0 30 58A46 46 0 0 1 62 8z" fill="B"/><circle cx="74" cy="34" r="8" fill="A"/>`,
  day: `<circle cx="50" cy="50" r="25" fill="A"/><path d="M50 4v14M50 82v14M4 50h14M82 50h14M18 18l10 10M72 72l10 10M82 18 72 28M28 72 18 82" stroke="F" stroke-width="7"/>`,
};
export function emblemMarkup(typeName, fg, a, b) {
  const art = EMBLEMS[typeName] ?? EMBLEMS[typeName.endsWith("Night") ? "night" : "day"];
  const colour = { F: fg, A: a, B: b };
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="600" height="600">${art.replace(/"([FAB])"/g, (_, c) => `"${colour[c]}"`)}</svg>`;
}
