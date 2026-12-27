import * as copy from "../copy.js";
import { clamp, drag, el, headline, name, surface, svg } from "../util.js";
import { box, countUp, enter, hint, pop } from "./parts.js";
import { soundOn } from "../sound.js";

const rings = (n, step, first = 6) => Array.from({ length: n }, (_, i) =>
  `<circle cx="100" cy="100" r="${first + i * step}"/>`).join("");

// ---------- 0 cover: two ring plates that slide over each other ----------
function cover(ctx, body) {
  const { y, years, note, meta } = ctx;
  const plate = (cls) => svg(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" class="plate ${cls}" aria-hidden="true"><g fill="none" stroke-width="1.7">${rings(24, 3.8, 9)}</g></svg>`);
  const under = plate("under"), over = plate("over");
  const play = el("button", { class: "press", onclick: () => ctx.player.next() }, el("span", {}, "Press"), el("span", {}, "play"));
  const disc = box("moire", under, over, play);

  let tx = 0, ty = 0, x = 0, yy = 0, touched = false;
  const follow = (e) => {
    const r = disc.getBoundingClientRect();
    tx = clamp((e.clientX - r.left - r.width / 2) / r.width, -0.6, 0.6) * 0.16;
    ty = clamp((e.clientY - r.top - r.height / 2) / r.height, -0.6, 0.6) * 0.16;
    touched = true;
  };
  ctx.section.addEventListener("pointermove", follow);
  ctx.section.addEventListener("pointerdown", follow);
  ctx.loop((t, dt) => {
    if (ctx.calm) return;
    if (!touched) { tx = Math.sin(t * 0.7) * 0.055; ty = Math.cos(t * 0.53) * 0.055; }
    const k = 1 - Math.exp(-dt * 5);
    x += (tx - x) * k; yy += (ty - yy) * k;
    over.style.transform = `translate(${x * 100}%, ${yy * 100}%)`;
  });

  const chip = (label, props) => el("button", { class: "chip", ...props }, label);
  body.append(
    box("head",
      headline("Soundprint", { tag: "h1", cls: "wordmark", delay: 0.05 }),
      el("p", { class: "lede" }, `Your ${y.year}, pressed into one print.`),
      note && el("p", { class: "mono" }, note)),
    box("toy", disc),
    box("foot",
      box("chips", years.map((v) => chip(String(v.year), {
        "aria-pressed": String(v.year === y.year), "aria-label": `Year ${v.year}`,
        onclick: () => { ctx.sfx.tick(); ctx.setYear(v.year); },
      }))),
      box("chips quiet",
        meta.is_sample
          ? chip("Use my own data", { onclick: () => ctx.upload() })
          : chip("Back to sample", { onclick: () => location.reload() }),
        chip("Sound", { "data-do": "sound", "aria-pressed": String(soundOn()) }),
        chip("Calm mode", { "aria-pressed": String(ctx.calm), onclick: () => ctx.setCalm(!ctx.calm) }),
        chip("How we counted", { "data-do": "info" })),
      el("p", { class: "mono fine" }, "Tap to move · hold to pause"),
      meta.is_sample && el("p", { class: "mono fine" }, "You're playing as an invented listener.")));
}

// ---------- 1 first play: a record you can spin ----------
function first(ctx, body) {
  const { y } = ctx, f = y.first_stream;
  const record = svg(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" class="record" aria-hidden="true">
    <circle cx="100" cy="100" r="98" fill="#14110F"/>
    <g fill="none" stroke="#F3EBDD" stroke-opacity=".2" stroke-width=".8">${rings(13, 4.1, 44)}</g>
    <path d="M100 100 62 10a98 98 0 0 1 34-8zM100 100l38 90a98 98 0 0 1-34 8z" fill="#F3EBDD" opacity=".2"/>
    <circle cx="100" cy="100" r="37" fill="#FF5A36"/><path d="M100 63a37 37 0 0 1 0 74z" fill="#FF9CCB"/>
    <circle cx="100" cy="100" r="29" fill="none" stroke="#14110F" stroke-width="1.500"/>
    <circle cx="100" cy="100" r="5" fill="#2F3FD9"/></svg>`);
  const spin = box("spin", record);
  const deck = box("deck", spin);
  deck.dataset.toy = "drag";
  const tip = hint(ctx, "Give it a spin");

  let angle = 0, speed = 0, held = null;
  const pointerAngle = (e) => {
    const r = deck.getBoundingClientRect();
    return Math.atan2(e.clientY - r.top - r.height / 2, e.clientX - r.left - r.width / 2);
  };
  let sinceSound = 0;
  drag(deck, {
    down: (e) => { held = pointerAngle(e); },
    move: (e) => {
      const a = pointerAngle(e);
      let d = a - held;
      if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI;
      held = a; angle += d; speed = speed * 0.6 + d * 60 * 0.4;
      if (Math.abs(sinceSound += d) > 0.25) { sinceSound = 0; ctx.sfx.scratch(); ctx.touch(); tip.done(); }
      record.style.transform = `rotate(${angle}rad)`;
    },
    up: () => { held = null; },
  });
  ctx.loop((_, dt) => {
    if (held !== null) return;
    const cruise = ctx.calm ? 0 : 3.4;            // about 33 turns a minute
    speed += (cruise - speed) * (1 - Math.exp(-dt * 0.9));
    angle += speed * dt;
    record.style.transform = `rotate(${angle}rad)`;
  });
  if (!ctx.calm) {
    spin.animate([
      { transform: "translateY(-160%)", easing: "cubic-bezier(.5,0,.9,.5)" },
      { transform: "none", offset: 0.55, easing: "ease-out" },
      { transform: "translateY(-9%)", offset: 0.75, easing: "ease-in" },
      { transform: "none" }], { duration: 800, delay: 350, fill: "backwards" });
    ctx.at(0.8, () => ctx.sfx.thud());
  }
  body.append(
    box("head", headline(copy.firstLine(y))),
    box("toy", deck, tip),
    box("foot",
      enter(ctx, name(f.track, "big"), 1.1), enter(ctx, name(f.artist, "mid"), 1.25),
      enter(ctx, el("p", { class: "mono" }, `${copy.weekdayOf(f.date)} ${copy.fullDate(f.date)}, ${f.time}`), 1.4)));
  ctx.spoken = `${copy.firstLine(y)} ${f.track} by ${f.artist}, ${copy.weekdayOf(f.date)} ${copy.fullDate(f.date)}, ${f.time}.`;
}

// ---------- 2 minutes: an odometer you can re-roll ----------
function minutes(ctx, body) {
  const { y, note } = ctx, units = copy.timeUnits(y);
  const reels = box("reels");
  const label = headline(`${units[0]?.unit ?? "minutes"}.`, { cls: "unit" });
  const spoken = el("span", { class: "sr" });
  const suns = box("suns");
  suns.setAttribute("aria-hidden", "true");

  const roll = (value, unit, delay = 0) => {
    const text = copy.num(value);
    spoken.textContent = `${text} ${unit}`;
    reels.style.setProperty("--chars", Math.max(3.4, text.replace(/,/g, "").length + 0.45 * (text.split(",").length - 1)));
    let place = 0;
    reels.replaceChildren(...[...text].map((c) => {
      if (c === ",") return el("span", { class: "comma" }, ",");
      const strip = el("span", { class: "strip" }, [..."01234567890123456789"].map((d) => el("span", {}, d)));
      const to = -(10 + Number(c)) * 5;
      strip.style.transform = `translateY(${to}%)`;
      if (!ctx.calm) strip.animate([{ transform: "translateY(0)" }, { transform: `translateY(${to - 0.8}%)`, offset: 0.86 }, { transform: `translateY(${to}%)` }],
        { duration: 1000 + place * 130, delay: delay * 1000, easing: "cubic-bezier(.15,.7,.2,1)", fill: "backwards" });
      place++;
      return el("span", { class: "reel" }, strip);
    }));
    ctx.at(delay + 1 + place * 0.13, () => { pop(ctx, reels); ctx.sfx.blip(); });
  };
  const chips = box("chips", units.length > 1 && units.map(({ unit, value }, i) => el("button", {
    class: "chip", "aria-pressed": String(i === 0),
    onclick: (e) => {
      ctx.touch(); ctx.sfx.tick();
      chips.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b === e.currentTarget)));
      const word = label.querySelector(".w");
      word.textContent = word.dataset.w = label.querySelector(".sr").textContent = `${unit}.`;
      roll(value, unit);
      ctx.say(`${copy.num(value)} ${unit}`);
    },
  }, `in ${unit}`)));

  const days = Math.floor(y.total_minutes / 1440);
  if (days >= 1 && days <= 120) {
    suns.style.setProperty("--per", days > 50 ? 15 : days > 24 ? 10 : 7);
    for (let i = 0; i < days; i++) {
      const sun = el("i");
      enter(ctx, sun, 2.1 + i * Math.min(0.07, 2.4 / days), "scale(0) rotate(-90deg)");
      ctx.at(2.1 + i * Math.min(0.07, 2.4 / days), () => ctx.sfx.step(i));
      suns.append(sun);
    }
  }
  reels.setAttribute("aria-hidden", "true");
  roll(units[0]?.value ?? 0, units[0]?.unit ?? "minutes", 0.35);
  body.append(
    box("head", el("p", { class: "mono" }, `${y.year}${note ? ` (${note})` : ""} added up to`), spoken, reels, label),
    box("toy", suns),
    box("foot", enter(ctx, el("p", { class: "mid" }, copy.minutesLine(y)), 1.9),
      y.total_streams < copy.SPARSE && el("p", { class: "mono" }, "Not much listening this year."),
      chips));
  ctx.spoken = `${copy.num(y.total_minutes)} minutes. ${copy.minutesLine(y)}`;
}

// ---------- 4 biggest day: one disc per play, and you can throw them about ----------
function bigday(ctx, body) {
  const { y } = ctx, day = y.top_day, n = day.streams;
  const canvas = el("canvas", { class: "fill", "aria-hidden": "true", "data-toy": "drag" });
  const s = surface(canvas), random = copy.rng(y.year);
  const colours = ["#14110F", "#D6FF3D", "#FF5A36", "#F3EBDD"];
  const discs = Array.from({ length: n }, (_, i) => ({ i, u: random(), c: colours[Math.floor(random() * 4)], live: false }));
  const foot = box("foot over", el("p", { class: "mid" }, `Longest run: ${copy.plural(y.longest_run.days, "day")} in a row.`));
  const head = box("head over", headline(`${copy.weekdayOf(day.date)} ${copy.dayMonth(day.date)} got loud.`),
    el("p", { class: "hero" }, countUp(ctx, n, { at: 0.6, dur: 1.8 })),
    el("p", { class: "mid" }, n === 1 ? "play in one day." : "plays in one day."));
  const tip = hint(ctx, "One disc per play. Shove them.");
  let r = 8, floor = 0, wall = 0, finger = null, born = 0;

  ctx.resize(() => {
    if (!s.measure()) return;
    const box0 = canvas.getBoundingClientRect(), f = foot.getBoundingClientRect(), h = head.getBoundingClientRect();
    const wide = f.left > h.left + 10 || h.right < box0.right - box0.width * 0.3;
    wall = wide ? s.w * 0.5 : 0; // landscape: the words keep the left half
    floor = wide ? s.h - 14 : f.top - box0.top - 8;
    const room = (wide ? s.h * 0.55 : (floor - (h.bottom - box0.top)) * 0.8) * (s.w - wall);
    const before = r;
    r = clamp(Math.sqrt((room * 0.8) / n / Math.PI), 3, s.w * 0.09);
    for (const d of discs) if (d.live) { d.y = Math.min(d.y, floor - r); d.py = d.y; }
    if (ctx.calm && before !== r) for (let i = 0; i < 260; i++) step(1 / 60, i / 60);
    draw();
  });
  function drop(d) {
    d.live = true;
    d.x = d.px = wall + r + d.u * (s.w - wall - 2 * r); d.y = -r - (d.i % 5) * r * 2; d.py = d.y - 3;
  }
  function step(dt, t) {
    while (born < n && t > 0.5 + born * (1.8 / n)) drop(discs[born++]);
    const live = discs.filter((d) => d.live), g = s.h * 2.4 * dt * dt;
    for (const d of live) {
      const vx = (d.x - d.px) * 0.985, vy = (d.y - d.py) * 0.995;
      d.px = d.x; d.py = d.y; d.x += vx; d.y += vy + g;
    }
    const cell = 2 * r;
    for (let k = 0; k < 5; k++) {
      const grid = new Map();
      for (const d of live) {
        const cx = Math.floor(d.x / cell), cy = Math.floor(d.y / cell);
        for (let gx = cx - 1; gx <= cx + 1; gx++) for (let gy = cy - 1; gy <= cy + 1; gy++) {
          for (const o of grid.get(gx * 9973 + gy) ?? []) {
            const dx = d.x - o.x, dy = d.y - o.y, q = Math.hypot(dx, dy) || 0.01;
            if (q < cell) { const push = ((cell - q) / q) * 0.5; d.x += dx * push; d.y += dy * push; o.x -= dx * push; o.y -= dy * push; }
          }
        }
        const key = cx * 9973 + cy;
        grid.has(key) ? grid.get(key).push(d) : grid.set(key, [d]);
      }
      for (const d of live) {
        if (finger) {
          const reach = r + s.w * 0.085, dx = d.x - finger.x, dy = d.y - finger.y, q = Math.hypot(dx, dy) || 0.01;
          if (q < reach) { d.x += (dx / q) * (reach - q); d.y += (dy / q) * (reach - q); }
        }
        if (d.x < wall + r) d.x = wall + r; if (d.x > s.w - r) d.x = s.w - r;
        if (d.y > floor - r) { d.y = floor - r; d.px += (d.x - d.px) * 0.25; }
      }
    }
  }
  function draw() {
    const { g } = s;
    g.clearRect(0, 0, s.w, s.h);
    for (const d of discs) {
      if (!d.live) continue;
      g.fillStyle = d.c;
      g.beginPath(); g.arc(d.x, d.y, r * 0.97, 0, 7); g.fill();
      g.fillStyle = d.c === "#14110F" ? "#FF9CCB" : "#14110F";
      g.beginPath(); g.arc(d.x, d.y, r * 0.3, 0, 7); g.fill();
    }
  }
  let bank = 0;
  ctx.loop((t, dt) => {
    if (ctx.calm && !finger && born === n && bank++ > 400) return;
    if (finger) bank = 0;
    step(clamp(dt, 1 / 120, 1 / 40), t); draw();
  });
  const move = (e) => { finger = s.at(e); ctx.touch(); tip.done(); };
  drag(canvas, { move, up: () => { finger = null; } });
  body.append(canvas, head, box("toy see-through", tip), foot);
  ctx.spoken = `${copy.weekdayOf(day.date)} ${copy.dayMonth(day.date)} got loud. ${copy.plural(n, "play")} in one day. Longest run: ${copy.plural(y.longest_run.days, "day")} in a row.`;
}

// ---------- 5 the crowd: one dot per artist ----------
function crowd(ctx, body) {
  const { y } = ctx, n = y.artist_count, fresh = y.new_artists ?? 0;
  const canvas = el("canvas", { class: "fill", "aria-hidden": "true", "data-toy": "drag" });
  const s = surface(canvas), random = copy.rng(y.year + 5);
  const dots = Array.from({ length: n }, (_, i) => ({ x: 0, y: -99, vx: 0, vy: 0, i, wait: random() * 1.6, beat: random() * 6.3, fresh: i >= n - fresh }));
  const stand = box("toy see-through");
  const tip = hint(ctx, "Walk through them");
  stand.append(tip);
  let finger = null, size = 3, unit = 1, placed = false;

  ctx.resize(() => {
    if (!s.measure()) return;
    const c = canvas.getBoundingClientRect(), t = stand.getBoundingClientRect();
    const cx = t.left - c.left + t.width / 2, cy = t.top - c.top + t.height / 2;
    const R = Math.min(t.width / 2, t.height / 2) * 0.98;
    unit = Math.min(R / Math.sqrt(n), R * 0.2);
    size = unit * 0.68;
    dots.forEach((d, i) => {
      const a = i * 2.39996, q = unit * Math.sqrt(i + 0.5);
      d.hx = cx + Math.cos(a) * q; d.hy = cy + Math.sin(a) * q;
      if (!placed) { d.x = d.hx + (random() - 0.5) * s.w * 0.5; d.y = -20 - random() * s.h * 0.3; }
      if (ctx.calm) { d.x = d.hx; d.y = d.hy; }
    });
    placed = true;
    draw(ctx.calm ? 99 : 0);
  });
  function draw(t) {
    const { g } = s;
    g.clearRect(0, 0, s.w, s.h);
    for (const [flag, colour] of [[false, "#F3EBDD"], [true, "#FF9CCB"]]) {
      g.fillStyle = colour;
      g.beginPath();
      for (const d of dots) {
        const lit = d.fresh && t > 2.4 + ((d.i - (n - fresh)) / Math.max(1, fresh)) * 1.1;
        if (lit !== flag) continue;
        const bob = ctx.calm ? 0 : Math.max(0, Math.sin(t * 5.2 + d.beat * 0.25)) * unit * 0.28;
        const q = lit ? size * 1.16 : size;
        g.moveTo(d.x + q, d.y - bob); g.arc(d.x, d.y - bob, q, 0, 7);
      }
      g.fill();
    }
  }
  let still = 0;
  ctx.loop((t, dt) => {
    if (ctx.calm && !finger && still++ > 200) return;
    if (finger) still = 0;
    const reach = s.w * 0.17;
    for (const d of dots) {
      if (!ctx.calm && t < 0.3 + d.wait) continue;
      let ax = (d.hx - d.x) * 60, ay = (d.hy - d.y) * 60;
      if (finger) {
        const dx = d.x - finger.x, dy = d.y - finger.y, q = Math.hypot(dx, dy) || 1;
        if (q < reach) { const f = (1 - q / reach) * s.w * 26; ax += (dx / q) * f; ay += (dy / q) * f; }
      }
      const drag0 = Math.exp(-dt * 9);
      d.vx = (d.vx + ax * dt) * drag0; d.vy = (d.vy + ay * dt) * drag0;
      d.x += d.vx * dt; d.y += d.vy * dt;
    }
    draw(ctx.calm ? 99 : t);
  });
  drag(canvas, { move: (e) => { finger = s.at(e); ctx.touch(); tip.done(); }, up: () => { finger = null; } });

  const line = `${copy.num(n)} ${n === 1 ? "artist" : "artists"} walked in.`;
  const sub = y.new_artists === null ? "Your history starts here, so we can't say who was new."
    : `${copy.num(fresh)} of them for the first time.`;
  body.append(canvas, box("head over", headline(line)), stand,
    box("foot over", enter(ctx, el("p", { class: "mid" }, y.new_artists === null ? sub : [el("b", { class: "pinned" }, copy.num(fresh)), sub.slice(copy.num(fresh).length)]), 2.4),
      el("p", { class: "mono" }, "One dot per artist.", y.new_artists === null ? "" : " Pink is new.")));
  ctx.spoken = `${line} ${sub}`;
}

export const openers = { cover, first, minutes, bigday, crowd };
