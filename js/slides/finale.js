import * as copy from "../copy.js";
import { drag, el, headline, name, surface, svg } from "../util.js";
import { box, emblemMarkup, enter, hint, shareButton } from "./parts.js";
import { dayPoints, drawDays, drawPrint, INKS, markDay } from "../print.js";

const SPAN = { discovery: 0.3, focus: 0.5, time: 1 }; // meter ends; each cut-off sits in the middle

// ---------- 13 listening type ----------
function type(ctx, body) {
  const t = copy.listeningType(ctx.y);
  const meters = t.axes.map((a) => el("li", { class: "meter" },
    box("meter-ends", el("span", { class: a.label === a.below ? "is" : "" }, a.below), el("span", { class: a.label === a.above ? "is" : "" }, a.above)),
    el("div", { class: "meter-bar", "aria-hidden": "true" }, el("i", { style: { left: `${Math.min(1, a.value / SPAN[a.key]) * 100}%` } })),
    el("p", { class: "mono" }, `${copy.pct(a.value, 1)} ${a.what}. Cut-off ${copy.pct(a.cut)}.`)));
  const front = box("type-front", svg(emblemMarkup(t.name, "#14110F", "#FF5A36", "#2F3FD9")),
    name(t.name, "huge"), el("p", { class: "mid type-line" }, t.line), el("ul", { class: "meters" }, meters));
  const back = el("button", { class: "type-back", "aria-label": "Flip the card" },
    el("span", { "aria-hidden": "true" }, "?"), el("small", { "aria-hidden": "true" }, "Tap to flip"));
  const card = box("type-card", back, front), slot = box("foot", el("p", { class: "mono" }, "The whole year, boiled down to one card."));
  front.firstChild.setAttribute("class", "emblem");
  front.firstChild.setAttribute("aria-hidden", "true");

  function flip(instant) {
    if (instant) card.classList.add("no-turn");
    card.classList.add("flipped");
    back.disabled = true;
    front.inert = false; front.removeAttribute("aria-hidden");
    ctx.save({ seen: true });
    if (!instant) { ctx.sfx.thud(); ctx.at(0.35, () => ctx.sfx.right()); ctx.say(`${t.name}. ${t.line}`); }
    slot.replaceChildren(el("p", { class: "mono" }, "Our own cut-offs, not a comparison with other listeners."), shareButton(ctx, "type"));
    ctx.release(12);
  }
  back.addEventListener("click", () => flip(false));
  card.addEventListener("pointermove", (e) => {
    if (ctx.calm || e.pointerType === "touch" || card.classList.contains("flipped")) return;
    const r = card.getBoundingClientRect();
    back.style.transform = `rotateY(${((e.clientX - r.left) / r.width - 0.5) * 22}deg) rotateX(${(0.5 - (e.clientY - r.top) / r.height) * 16}deg)`;
  });
  card.addEventListener("pointerleave", () => { back.style.transform = ""; });
  body.append(box("head", headline("So what does that make you?")), box("toy", card), slot);
  front.inert = true; front.setAttribute("aria-hidden", "true");
  if (ctx.saved) flip(true);
  ctx.spoken = ctx.saved ? `${t.name}. ${t.line}` : "Your listening type. Flip the card.";
}

// ---------- 14 the print ----------
function print(ctx, body) {
  const { y } = ctx, days = y.daily.length;
  const art = el("canvas", { "aria-hidden": "true" }), mark = el("canvas", { "aria-hidden": "true" });
  const dial = el("div", { class: "print", "data-toy": "full", role: "slider", tabindex: "0", "aria-label": "Read a day of the print",
    "aria-valuemin": 1, "aria-valuemax": days }, art, mark);
  const s = surface(art), m = surface(mark), tip = hint(ctx, "Press and drag to read a day");
  const read = el("p", { class: "mid" }, "This is the shape of your year.");
  let drawn = 0, points = [], chosen = null, pressing = !ctx.calm;

  const spot = (p, colour, r) => { m.g.fillStyle = colour; m.g.beginPath(); m.g.arc(p.x, p.y, r, 0, 7); m.g.fill(); };
  function choose(i) {
    ctx.touch(); tip.done();
    if (pressing) { pressing = false; drawPrint(s.g, s.w, y, INKS.dark); drawn = days; }
    if (i === chosen) return;
    chosen = i;
    const p = points[i], text = `${copy.weekdayOf(p.date)} ${copy.dayMonth(p.date)}: ${copy.plural(p.streams, "play")}`;
    m.g.clearRect(0, 0, m.w, m.h);
    markDay(m.g, p.streams ? p : { ...p, half: p.thick / 2 }, "#14110F", "#F3EBDD");
    read.textContent = text;
    dial.setAttribute("aria-valuenow", i + 1); dial.setAttribute("aria-valuetext", text);
    ctx.sfx.step(Math.round((p.streams / y.top_day.streams) * 11));
  }
  dial.setAttribute("aria-valuenow", 1);
  const nearest = (e) => {
    const q = s.at(e); let best = 0, d0 = Infinity;
    points.forEach((p, i) => { const d = Math.hypot(p.x - q.x, p.y - q.y); if (d < d0) { d0 = d; best = i; } });
    choose(best);
  };
  drag(dial, { down: nearest, move: nearest });
  dial.addEventListener("keydown", (e) => {
    const now = chosen ?? 0;
    const to = { ArrowRight: now + 1, ArrowUp: now + 1, ArrowLeft: now - 1, ArrowDown: now - 1, PageUp: now + 7, PageDown: now - 7, Home: 0, End: days - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault(); choose(Math.min(days - 1, Math.max(0, to)));
  });
  ctx.resize(() => {
    if (!s.measure() || !m.measure()) return;
    points = dayPoints(s.w, y);
    chosen = null;
    if (!pressing) drawPrint(s.g, s.w, y, INKS.dark);
    else { drawPrint(s.g, s.w, y, INKS.dark, 0); drawDays(s.g, s.w, y, INKS.dark, 0, drawn); }
  });
  ctx.tween(0.5, 5, (p) => {
    if (!pressing || !points.length) return;
    const to = Math.floor(p * days);
    if (to <= drawn) return;
    drawDays(s.g, s.w, y, INKS.dark, drawn, to);
    if (Math.floor(to / 14) !== Math.floor(drawn / 14)) ctx.sfx.step(Math.floor(to / 14));
    drawn = to;
    m.g.clearRect(0, 0, m.w, m.h);
    if (p < 1) spot(points[Math.min(to, days - 1)], "#F3EBDD", 5);
  }, () => {
    if (!pressing) return;
    pressing = false;
    drawPrint(s.g, s.w, y, INKS.dark);
    if (!ctx.calm) dial.animate([{ transform: "none" }, { transform: "scale(1.05)" }, { transform: "none" }], { duration: 420, easing: "ease-out" });
  });
  body.append(box("head", headline("Your Soundprint.")), box("toy", dial, tip),
    box("foot", read, el("p", { class: "mono" }, "Each bar is a day, each turn a month.")));
  ctx.spoken = `Your Soundprint: one bar a day, one turn a month, longer on loud days. The loudest was ${copy.weekdayOf(y.top_day.date)} ${copy.dayMonth(y.top_day.date)} with ${copy.plural(y.top_day.streams, "play")}.`;
}

// ---------- 15 summary ----------
function summary(ctx, body) {
  const { y, note } = ctx, sparse = y.total_streams < copy.SPARSE, t = copy.listeningType(y);
  const canvas = el("canvas", { "aria-hidden": "true" }), s = surface(canvas);
  const { right, played } = ctx.score();
  const list = (title, items) => box("list", el("h3", { class: "mono" }, title), el("ol", {}, items.map((x) => el("li", { title: x, dir: "auto" }, x))));
  const shift = sparse ? "" : copy.typeShift(y, ctx.previous);
  const save = el("button", { class: "btn", onclick: async () => (await import("../share.js")).save(ctx, "summary") }, "Save image");
  const buttons = box("buttons", save,
    el("button", { class: "btn plain", onclick: ctx.restart }, "Replay"),
    ctx.years.length > 1 && el("button", { class: "btn plain", onclick: () => ctx.player.go(0) }, "Another year"));
  import("../share.js").then(({ canShare, share }) => {
    if (canShare()) save.after(el("button", { class: "btn", onclick: () => share(ctx, "summary") }, "Share"));
  });
  ctx.resize(() => { if (s.measure()) drawPrint(s.g, s.w, y, INKS.light); });
  const poster = box("poster",
    box("poster-top", box("poster-art", canvas), box("poster-type",
      el("p", { class: "mono" }, `${y.year}${note ? `, ${note}` : ""}`),
      sparse ? name("A quiet year", "huge") : name(t.name, "huge"),
      el("p", { class: "mid" }, el("b", {}, copy.num(y.total_minutes)), " minutes"),
      played > 0 && el("p", { class: "tally" }, `You called ${copy.scoreLine(right, played)}`))),
    box("lists", list("Top artists", y.top_artists.map((a) => a.artist)), list("Top songs", y.top_tracks.map((a) => a.track))),
    shift && el("p", { class: "mono shift" }, shift));
  enter(ctx, poster, 0.35, "translateY(40px) rotate(-3deg)");
  body.append(box("head", headline("That was your year.")), box("toy", poster), box("foot", buttons));
  ctx.spoken = `That was your ${y.year}. ${sparse ? "" : `${t.name}. `}${copy.num(y.total_minutes)} minutes. ${shift}`;
}

export const finale = { type, print, summary };
