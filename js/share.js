// 1080 x 1920 share images, drawn straight onto a canvas.
import * as copy from "./copy.js";
import { el } from "./util.js";
import { drawPrint, INKS } from "./print.js";
import { emblemMarkup } from "./slides/parts.js";

const W = 1080, H = 1920, PAD = 84;
const INK = "#14110F", PAPER = "#F3EBDD";
const DISPLAY = '"Bricolage Grotesque", system-ui, sans-serif', MONO = '"Space Mono", ui-monospace, monospace';
const LOOK = {
  summary: { bg: PAPER, fg: INK, a: "#FF5A36" },
  songs: { bg: INK, fg: "#FF9CCB", a: "#FF5A36" },
  artist: { bg: "#D6FF3D", fg: INK, a: "#FF5A36" },
  type: { bg: "#FF9CCB", fg: INK, a: "#2F3FD9" },
};
const TITLE = { summary: "your year", songs: "top songs", artist: "top artist", type: "listening type" };

function write(g, text, x, y, size, { font = DISPLAY, weight = 800, width = W - PAD * 2, lines = 1, align = "left", lead = 1 } = {}) {
  g.textAlign = align; g.textBaseline = "alphabetic";
  let split = false; // a word had to be cut in two
  const wrap = () => {
    split = false;
    g.font = `${weight} ${size}px ${font}`;
    const out = [];
    let line = "";
    // names without spaces (or in scripts that do not use them) break by character,
    // carrying on from the words already on the line
    for (const word of text.split(/(?<= )/)) {
      if (g.measureText(line + word.trimEnd()).width <= width) { line += word; continue; }
      if (line && g.measureText(word).width <= width) { out.push(line); line = ""; }
      if (g.measureText(word.trimEnd()).width > width) split = true;
      for (const ch of word) {
        if (g.measureText(line + ch).width > width) { out.push(line); line = ""; }
        line += ch;
      }
    }
    return line ? [...out, line] : out;
  };
  let rows = wrap();
  const smallest = size * 0.55;
  while ((rows.length > lines || split) && size > smallest) { size *= 0.94; rows = wrap(); }
  if (rows.length > lines) {
    rows = rows.slice(0, lines);
    let last = rows[lines - 1].trimEnd();
    while (last && g.measureText(`${last}…`).width > width) last = last.slice(0, -1);
    rows[lines - 1] = `${last}…`;
  }
  rows.forEach((r, i) => g.fillText(r.trimEnd(), x, y + size * (0.8 + i * lead)));
  return y + size * lead * rows.length;
}

const image = (markup) => new Promise((ok, no) => {
  const img = new Image();
  img.onload = () => ok(img); img.onerror = no;
  img.src = `data:image/svg+xml,${encodeURIComponent(markup)}`;
});
function printAt(g, y, x, top, size, inks) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  drawPrint(c.getContext("2d"), size, y, inks);
  g.drawImage(c, x, top);
}

const cards = {
  async summary(g, { y }) {
    const sparse = y.total_streams < copy.SPARSE;
    printAt(g, y, 130, 235, 820, INKS.light);
    let at = write(g, sparse ? "A quiet year" : copy.listeningType(y).name, PAD, 1085, 128);
    at = write(g, `${copy.num(y.total_minutes)} minutes`, PAD, at + 8, 62);
    const col = (W - PAD * 2 - 48) / 2;
    [["TOP ARTISTS", y.top_artists.map((a) => a.artist)], ["TOP SONGS", y.top_tracks.map((t) => t.track)]].forEach(([title, items], i) => {
      const x = PAD + i * (col + 48);
      let line = write(g, title, x, at + 48, 28, { font: MONO, weight: 700 }) + 14;
      items.forEach((n, k) => { line = write(g, `${k + 1} ${n}`, x, line, 40, { width: col }) + 12; });
    });
  },
  async songs(g, { y, meta }) {
    const [one, ...rest] = y.top_tracks;
    g.fillStyle = "#FF5A36";
    g.beginPath(); g.arc(W - 250, 420, 230, 0, 7); g.fill();
    g.fillStyle = "#FF9CCB";
    let at = write(g, "1", PAD, 230, 420);
    at = write(g, one.track, PAD, at + 20, 150, { lines: 2, lead: 0.98 });
    at = write(g, one.artist, PAD, at + 26, 60);
    at = write(g, `${copy.plural(one.streams, "play")}. ${one.first_heard === meta.start ? "Here since day one" : `First heard ${copy.monthYear(one.first_heard)}`}.`, PAD, at + 18, 34, { font: MONO, weight: 400 });
    at += 60;
    rest.forEach((t, i) => {
      write(g, String(i + 2), PAD, at, 80);
      write(g, t.track, PAD + 96, at - 4, 54, { width: W - PAD * 2 - 96 });
      write(g, `${t.artist}, ${copy.plural(t.streams, "play")}`, PAD + 96, at + 54, 30, { font: MONO, weight: 400, width: W - PAD * 2 - 96 });
      at += 124;
    });
  },
  async artist(g, { y }) {
    const a = y.top_artists[0];
    printAt(g, y, 330, 160, 900, INKS.light);
    let at = write(g, `My number one of ${y.year}`, PAD, 1040, 40, { font: MONO, weight: 700 });
    at = write(g, a.artist, PAD, at + 16, 190, { lines: 2, lead: 0.95 });
    at = write(g, `${copy.plural(a.streams, "play")}, ${copy.plural(a.minutes, "minute")}`, PAD, at + 40, 56);
    write(g, `Go-to song: ${a.top_track}`, PAD, at + 16, 38, { font: MONO, weight: 400, lines: 2, lead: 1.25 });
  },
  async type(g, { y }) {
    const t = copy.listeningType(y);
    g.fillStyle = "#F3EBDD";
    g.beginPath(); g.arc(W / 2, 550, 340, 0, 7); g.fill();
    g.drawImage(await image(emblemMarkup(t.name, INK, "#FF5A36", "#2F3FD9")), W / 2 - 230, 320, 460, 460);
    g.fillStyle = INK;
    let at = write(g, t.name, PAD, 945, 170, { lines: 2, lead: 0.95 });
    at = write(g, t.line, PAD, at + 28, 54, { lines: 2, lead: 1.1 });
    at += 40;
    for (const a of t.axes) {
      at = write(g, a.label, PAD, at, 50);
      at = write(g, `${copy.pct(a.value, 1)} ${a.full}`, PAD, at + 2, 29, { font: MONO, weight: 400 }) + 20;
    }
  },
};

export async function render(ctx, card) {
  await Promise.all([document.fonts.load(`800 60px ${DISPLAY}`), document.fonts.load(`400 30px ${MONO}`), document.fonts.load(`700 30px ${MONO}`)]).catch(() => {});
  const canvas = document.createElement("canvas");
  canvas.width = W; canvas.height = H;
  const g = canvas.getContext("2d"), look = LOOK[card];
  g.fillStyle = look.bg; g.fillRect(0, 0, W, H);
  g.fillStyle = look.fg;
  await cards[card](g, ctx);

  // masthead
  g.fillStyle = look.fg; g.strokeStyle = look.fg; g.lineWidth = 7;
  for (const r of [32, 18]) { g.beginPath(); g.arc(PAD + 32, 112, r, 0, 7); g.stroke(); }
  g.beginPath(); g.arc(PAD + 32, 112, 6, 0, 7); g.fill();
  write(g, "Soundprint", PAD + 84, 80, 68);
  write(g, `${ctx.y.year}${ctx.note ? `, ${ctx.note}` : ""}`, W - PAD, 78, 34, { font: MONO, weight: 700, align: "right" });
  write(g, TITLE[card], W - PAD, 118, 28, { font: MONO, weight: 400, align: "right" });

  if (ctx.meta.is_sample) {
    g.save();
    g.translate(W / 2, H - 116); g.rotate(-0.03);
    g.fillStyle = look.a; g.fillRect(-W, -58, W * 2, 116);
    g.fillStyle = look.a === "#2F3FD9" ? PAPER : INK;
    write(g, "SAMPLE DATA · invented listening", 0, -29, 58, { align: "center", width: W - 90 });
    g.restore();
  }
  return canvas;
}

export const fileName = (ctx, card) => `soundprint-${ctx.y.year}-${card}.png`;
const blobOf = async (ctx, card) => new Promise((ok) => { render(ctx, card).then((c) => c.toBlob(ok, "image/png")); });

function download(blob, file) {
  const url = URL.createObjectURL(blob);
  el("a", { href: url, download: file }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
export const save = async (ctx, card) => { download(await blobOf(ctx, card), fileName(ctx, card)); ctx.say("Image saved."); };

export function canShare() {
  try { return Boolean(navigator.canShare?.({ files: [new File([""], "a.png", { type: "image/png" })] })); } catch { return false; }
}
export async function share(ctx, card, blob) {
  blob ??= await blobOf(ctx, card);
  try {
    await navigator.share({ files: [new File([blob], fileName(ctx, card), { type: "image/png" })] });
  } catch (error) {
    if (error.name !== "AbortError") download(blob, fileName(ctx, card));
  }
}

/** Preview sheet used by the smaller cards. */
export async function openShare(ctx, card) {
  const blob = await blobOf(ctx, card);
  if (!ctx.isLive()) return;
  const url = URL.createObjectURL(blob);
  const preview = el("img", { class: "preview", src: url, alt: `Share image: ${TITLE[card]}, ${ctx.y.year}` });
  ctx.openSheet("Save this card", [preview], [
    el("button", { class: "btn", onclick: () => download(blob, fileName(ctx, card)) }, "Save image"),
    canShare() && el("button", { class: "btn", onclick: () => share(ctx, card, blob) }, "Share"),
  ].filter(Boolean), () => URL.revokeObjectURL(url));
}
