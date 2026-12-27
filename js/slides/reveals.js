import * as copy from "../copy.js";
import { clamp, drag, el, headline, name, surface } from "../util.js";
import { box, enter, hint, pop, shareButton } from "./parts.js";

// ---------- 7 top five songs ----------
function songs(ctx, body) {
  const list = ctx.y.top_tracks;
  const heard = (t) => (t.first_heard === ctx.meta.start ? "In your history since day one"
    : `First heard ${copy.monthYear(t.first_heard)}`);
  const row = (t, i) => el("li", { class: i ? "song-row" : "song-one" },
    el("span", { class: "rank", "aria-hidden": "true" }, String(i + 1)),
    box("song-text", name(t.track, "song"), name(t.artist, "by"),
      i === 0 && el("p", { class: "mono" }, `${copy.plural(t.streams, "play")} · ${heard(t)}`)),
    i > 0 && el("span", { class: "mono plays" }, copy.num(t.streams)));
  const rows = list.map(row);
  const share = shareButton(ctx, "songs");
  const step = 0.9, n = rows.length;
  rows.forEach((r, i) => {
    const when = 0.6 + (n - 1 - i) * step + (i === 0 ? 0.35 : 0);
    enter(ctx, r, when, i ? "translateX(-110%)" : "scale(2.2) rotate(-5deg)");
    ctx.at(when, () => (i ? ctx.sfx.step(n - i) : (ctx.sfx.thud(), ctx.sfx.right())));
  });
  enter(ctx, share, 0.6 + n * step + 0.6);
  body.append(box("head", headline(n === 1 ? "The one on repeat." : `The top ${["", "", "two", "three", "four", "five"][n]}.`)),
    box("toy", el("ol", { class: "songs" }, rows)), box("foot", share));
  ctx.spoken = `Top songs. ${list.map((t, i) => `${i + 1}: ${t.track} by ${t.artist}, ${copy.plural(t.streams, "play")}`).join(". ")}. ${heard(list[0])}.`;
}

// ---------- 10 clock ----------
function clock(ctx, body) {
  const { y } = ctx, facts = copy.clockFacts(y), max = Math.max(...facts.hours, 1);
  const canvas = el("canvas", { "aria-hidden": "true" });
  const s = surface(canvas);
  const big = el("p", { class: "dial-hour" }), small = el("p", { class: "mono" });
  const dial = el("div", {
    class: "clock", "data-toy": "full", role: "slider", tabindex: "0", "aria-label": "Hour of the day",
    "aria-valuemin": 0, "aria-valuemax": 23,
  }, canvas, box("clock-mid", big, small));
  const tip = hint(ctx, "Drag round the clock");
  let chosen = null, grow = ctx.calm ? 1 : 0;

  const read = (h) => {
    big.textContent = copy.hour(h);
    small.textContent = copy.plural(facts.hours[h], "play");
    dial.setAttribute("aria-valuenow", h);
    dial.setAttribute("aria-valuetext", `${copy.hour(h)}, ${copy.plural(facts.hours[h], "play")}`);
  };
  const choose = (h) => {
    ctx.touch(); tip.done();
    if (h === chosen) return;
    chosen = h; ctx.sfx.step(h % 12); read(h); draw();
  };
  function draw() {
    const { g, w } = s, c = w / 2, R = c * 0.86, r0 = c * 0.44;
    if (!w) return;
    g.clearRect(0, 0, w, s.h);
    for (let h = 0; h < 24; h++) {
      const from = ((h + 0.07) / 24) * 2 * Math.PI - Math.PI / 2, to = ((h + 0.93) / 24) * 2 * Math.PI - Math.PI / 2;
      const p = clamp(grow * 24 - h * 0.6, 0, 9.6) / 9.6;
      const len = (R - r0) * (facts.hours[h] / max) * (1 - (1 - p) ** 3);
      const night = h >= 18 || h < 6;
      const wedge = (a, b) => { g.beginPath(); g.arc(c, c, b, from, to); g.arc(c, c, a, to, from, true); g.fill(); };
      g.globalAlpha = 0.14; g.fillStyle = "#F3EBDD"; wedge(r0, R);
      g.globalAlpha = 1;
      g.fillStyle = h === chosen ? "#FF5A36" : night ? "#2EC4B6" : "#FFB000";
      wedge(r0, r0 + Math.max(len, 1.5));
    }
    g.fillStyle = "#F3EBDD"; g.textAlign = "center"; g.textBaseline = "middle";
    g.font = `700 ${Math.max(14, w * 0.045)}px "Space Mono", ui-monospace, monospace`;
    for (const [h, t] of [[0, "00"], [6, "06"], [12, "12"], [18, "18"]]) {
      const a = (h / 24) * 2 * Math.PI - Math.PI / 2;
      g.fillText(t, c + Math.cos(a) * c * 0.93, c + Math.sin(a) * c * 0.93);
    }
  }
  const pointer = (e) => {
    const p = s.at(e), a = Math.atan2(p.y - s.h / 2, p.x - s.w / 2) + Math.PI / 2;
    choose(Math.floor((((a / (2 * Math.PI)) % 1) + 1) % 1 * 24) % 24);
  };
  drag(dial, { down: pointer, move: pointer });
  dial.addEventListener("keydown", (e) => {
    const now = chosen ?? facts.peak;
    const to = { ArrowRight: now + 1, ArrowUp: now + 1, ArrowLeft: now - 1, ArrowDown: now - 1, Home: 0, End: 23 }[e.key];
    if (to === undefined) return;
    e.preventDefault(); choose((to + 24) % 24);
  });
  read(facts.peak);
  ctx.resize(() => { if (s.measure()) draw(); });
  ctx.tween(0.4, 1.8, (p) => { grow = p; draw(); });

  const line = `Your loudest hour: ${copy.hour(facts.peak)}.`;
  const who = facts.night ? "Night owl." : "Daylight listener.";
  body.append(box("head", headline(line)), box("toy", dial, tip),
    box("foot", enter(ctx, el("p", { class: "mid" }, who), 2.2),
      el("p", { class: "mono" }, el("b", { class: "key day" }), "day ", el("b", { class: "key night" }), `night, ${copy.pct(y.night_share)} of plays`)));
  ctx.spoken = `${line} ${who} ${copy.pct(y.night_share)} of plays were at night.`;
}

// ---------- 11 scratch card ----------
function artist(ctx, body) {
  const top = ctx.y.top_artists[0], GRID = 18;
  const facts = `${copy.plural(top.streams, "play")} · ${copy.plural(top.minutes, "minute")}`;
  const prize = box("prize",
    el("p", { class: "mono" }, `Your number one of ${ctx.y.year}`), name(top.artist, "huge"),
    el("p", { class: "mono" }, facts),
    el("p", { class: "mono" }, "Your go-to:"), name(top.top_track, "mid"));
  const foil = el("canvas", { class: "foil", "aria-hidden": "true", "data-toy": "full" });
  const card = box("scratch", prize, foil);
  const s = surface(foil), slot = box("foot");
  const reveal = el("button", { class: "btn", onclick: () => open(false) }, "Just show me");
  let done = false, last = null, cells = new Set(), sound = 0;

  function paint() {
    const { g, w, h } = s;
    g.globalCompositeOperation = "source-over";
    g.fillStyle = "#14110F"; g.fillRect(0, 0, w, h);
    const gap = w / 26;
    g.fillStyle = "#2F3FD9";
    for (let j = 0; j * gap < h + gap; j++) for (let i = 0; i < 28; i++) {
      g.beginPath();
      g.arc((i + (j % 2) / 2) * gap, j * gap, gap * (0.14 + 0.3 * (0.5 + 0.5 * Math.sin(i * 0.42 + j * 0.3))), 0, 7);
      g.fill();
    }
    g.save();
    g.translate(w / 2, h / 2); g.rotate(-0.1);
    g.textAlign = "center"; g.textBaseline = "middle";
    g.font = `800 ${Math.min(w * 0.19, h * 0.3)}px "Bricolage Grotesque", system-ui, sans-serif`;
    g.fillStyle = "#FF5A36"; g.fillText("SCRATCH", 3, 3);
    g.fillStyle = "#D6FF3D"; g.fillText("SCRATCH", 0, 0);
    g.restore();
    g.globalCompositeOperation = "destination-out";
  }
  function open(instant) {
    if (done) return;
    done = true;
    prize.removeAttribute("aria-hidden");
    if (instant || ctx.calm) foil.remove();
    else {
      foil.style.pointerEvents = "none";
      foil.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: "scale(1.12) rotate(3deg)" }], { duration: 380, fill: "forwards" });
      ctx.at(0.4, () => foil.remove());
      pop(ctx, prize, 1.05);
      ctx.sfx.right(); ctx.confetti();
      ctx.say(`${top.artist}. ${facts}. Your go-to: ${top.top_track}.`);
    }
    ctx.save({ seen: true });
    slot.replaceChildren(shareButton(ctx, "artist"));
    ctx.release(8);
  }
  drag(foil, {
    down: (e) => { last = s.at(e); ctx.touch(); rub(last); },
    move: (e) => { const p = s.at(e); rub(p); last = p; },
  });
  function rub(p) {
    const { g, w, h } = s, brush = w * 0.17;
    g.lineWidth = brush; g.lineCap = "round";
    g.beginPath(); g.moveTo(last.x, last.y); g.lineTo(p.x + 0.01, p.y); g.stroke();
    const steps = Math.ceil(Math.hypot(p.x - last.x, p.y - last.y) / (brush / 3)) || 1;
    for (let k = 0; k <= steps; k++) {
      const x = last.x + ((p.x - last.x) * k) / steps, y = last.y + ((p.y - last.y) * k) / steps;
      for (let i = 0; i < GRID; i++) for (let j = 0; j < GRID; j++) {
        if (Math.hypot(((i + 0.5) / GRID) * w - x, ((j + 0.5) / GRID) * h - y) < brush / 2) cells.add(i * GRID + j);
      }
    }
    if (performance.now() - sound > 60) { sound = performance.now(); ctx.sfx.scratch(); }
    if (cells.size > GRID * GRID * 0.45) open(false);
  }
  body.append(box("head", headline("One artist kept coming back.")), box("toy", card), slot);
  if (ctx.saved) open(true);
  else {
    prize.setAttribute("aria-hidden", "true");
    slot.append(el("p", { class: "mono" }, "Rub it off with your finger, or"), reveal);
    ctx.resize(() => { if (!done && s.measure()) { cells = new Set(); paint(); } });
    document.fonts.ready.then(() => { if (!done && ctx.isLive() && !cells.size && s.w) paint(); });
  }
  ctx.spoken = ctx.saved ? `${top.artist}. ${facts}. Your go-to: ${top.top_track}.`
    : "One artist kept coming back. Scratch the card or press Just show me.";
}

// ---------- 12 the race ----------
function race(ctx, body) {
  const { y } = ctx, list = y.top_artists, months = y.monthly, n = months.length;
  const max = list[0].streams, colours = ["#FF5A36", "#14110F", "#D6FF3D", "#2F3FD9", "#F3EBDD"];
  const label = el("p", { class: "race-month", "aria-hidden": "true" });
  // lanes start in A to Z order, so the finishing order is not given away
  const lanes = list.map((a, i) => ({ a, i })).sort((p, q) => (p.a.artist < q.a.artist ? -1 : 1)).map(({ a, i }) => {
    const count = el("span", { class: "mono plays" }), bar = el("b", { style: { background: colours[i] } });
    return { a, count, bar, node: el("div", { class: "lane" }, box("lane-top", name(a.artist, "racer"), count), el("i", {}, bar)) };
  });
  const track = box("track", lanes.map((l) => l.node));
  track.setAttribute("aria-hidden", "true");
  track.style.setProperty("--lanes", lanes.length);
  const range = el("input", { type: "range", min: 1, max: n, step: 1, value: n, "aria-label": "Replay a month" });
  const winner = el("p", { class: "mid" });
  let order = "";

  /** pos: 0 is the start line, 1 is the end of the first month. */
  function show(pos) {
    const done = Math.floor(pos + 1e-6), f = pos - done;
    const value = (c) => { const a = done ? c[done - 1] : 0; return a + ((c[Math.min(done, n - 1)] ?? a) - a) * f; };
    const ranked = [...lanes].sort((p, q) => value(q.a.cumulative) - value(p.a.cumulative));
    ranked.forEach((l, r) => { l.node.style.transform = `translateY(${r * 100}%)`; });
    for (const l of lanes) {
      l.bar.style.transform = `scaleX(${value(l.a.cumulative) / max})`;
      l.count.textContent = copy.num(done ? l.a.cumulative[done - 1] : 0);
    }
    label.textContent = copy.monthName(months[Math.min(done, n - 1)].month);
    if (f === 0 && done) label.textContent = copy.monthName(months[done - 1].month);
    const now = ranked.map((l) => l.a.artist).join("\n");
    if (order && now !== order) ctx.sfx.tick();
    order = now;
    return ranked;
  }
  const settle = (m) => {
    const lead = show(m)[0].a;
    range.setAttribute("aria-valuetext", `${copy.monthName(months[m - 1].month)}. Leader: ${lead.artist}, ${copy.plural(lead.cumulative[m - 1], "play")}`);
    winner.textContent = m === n ? `${list[0].artist} takes it.` : `${lead.artist} leads.`;
  };
  let scrubbed = false;
  range.addEventListener("input", () => { scrubbed = true; ctx.touch(); settle(Number(range.value)); });
  show(0);
  ctx.tween(0.7, Math.min(8, n * 0.72), (p) => {
    if (scrubbed) return;
    show(p * n); range.value = Math.max(1, Math.floor(p * n + 1e-6));
  }, () => { if (!scrubbed) { settle(n); pop(ctx, winner, 1.12); ctx.sfx.right(); } });
  body.append(box("head", headline("They fought for your ears.")),
    box("toy", label, track), box("foot", winner, el("p", { class: "mono" }, "Total plays so far. Drag to rewind."), range),
    el("ol", { class: "sr" }, list.map((a) => el("li", {}, `${a.artist}, ${copy.plural(a.streams, "play")}`))));
  ctx.spoken = `The race. Final order: ${list.map((a) => `${a.artist}, ${a.streams}`).join("; ")}.`;
}

export const reveals = { songs, clock, artist, race };
