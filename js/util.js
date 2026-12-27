/** Create an element. Strings become text nodes, never markup. */
export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === "class") node.className = v;
    else if (k === "style") for (const [p, x] of Object.entries(v)) node.style.setProperty(p, x);
    else if (k.startsWith("on")) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v === true ? "" : v);
  }
  node.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return node;
}

/** Static, hand-written SVG only. */
export function svg(markup) {
  return document.importNode(new DOMParser().parseFromString(markup, "image/svg+xml").documentElement, true);
}

export const clamp = (x, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x));
export const easeOut = (p) => 1 - (1 - p) ** 3;
export const backOut = (p) => 1 + 2.4 * (p - 1) ** 3 + 1.4 * (p - 1) ** 2;

/** Headline whose words rise in with two misregistered ink layers. */
export function headline(text, { tag = "h2", cls = "", delay = 0.18 } = {}) {
  return el(tag, { class: `headline ${cls}` },
    el("span", { class: "sr" }, text),
    el("span", { "aria-hidden": "true" }, text.split(" ").flatMap((w, i) => [
      i ? " " : null,
      el("span", { class: "w", "data-w": w, style: { "--d": `${delay + i * 0.06}s` } }, w),
    ])));
}

/** Text that shrinks to fit its lines (two unless --lines says one), then clips with an ellipsis. */
export const name = (text, cls = "", tag = "p") => el(tag, { class: `fit ${cls}`, title: text, dir: "auto" }, text);
export function fitAll(root) {
  for (const node of root.querySelectorAll(".fit")) {
    const lines = Number(getComputedStyle(node).getPropertyValue("--lines")) || 2;
    node.classList.toggle("one", lines === 1);
    for (let s = 1; s > 0.5; s -= 0.07) {
      node.style.setProperty("--fit", s);
      const line = parseFloat(getComputedStyle(node).lineHeight);
      node.style.webkitLineClamp = "none";
      const fits = node.scrollHeight <= line * lines + line * 0.35 && node.scrollWidth <= node.clientWidth + 1;
      node.style.webkitLineClamp = "";
      if (fits) break;
    }
  }
}

/** Canvas that matches its box at device resolution. draw(g, w, h) runs on size changes. */
export function surface(canvas) {
  const s = { canvas, g: canvas.getContext("2d"), w: 0, h: 0 };
  s.measure = () => {
    const w = canvas.clientWidth, h = canvas.clientHeight, dpr = Math.min(devicePixelRatio || 1, 2);
    if (!w || !h) return false;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    s.g.setTransform(dpr, 0, 0, dpr, 0, 0);
    s.w = w; s.h = h;
    return true;
  };
  s.at = (e) => {
    const r = canvas.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * s.w, y: ((e.clientY - r.top) / r.height) * s.h };
  };
  return s;
}

/** Pointer drag with capture. A plain click still reaches down() and up(). */
export function drag(node, { down, move, up }) {
  let active = null;
  node.addEventListener("pointerdown", (e) => {
    if (e.button > 0) return;
    active = e.pointerId;
    node.setPointerCapture(e.pointerId);
    down?.(e);
  });
  node.addEventListener("pointermove", (e) => { if (e.pointerId === active) move?.(e); });
  const end = (e) => { if (e.pointerId === active) { active = null; up?.(e); } };
  node.addEventListener("pointerup", end);
  node.addEventListener("pointercancel", end);
}
