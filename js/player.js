// The story player: one clock, one slide on stage, one place that handles input.
import { el, fitAll, clamp } from "./util.js";
import { sfx } from "./sound.js";

const HOLD_MS = 200, SWIPE_PX = 50, SLOP_PX = 9, SWEEP_MS = 520;
const CONTROLS = "button, a, input, dialog, [data-toy=full]";

export class Player {
  constructor(ui) {
    this.ui = ui;              // { stage, slides, segments, live, playButton, paused }
    this.defs = [];
    this.index = -1;
    this.auto = true;          // may slides advance by themselves?
    this.running = true;       // is the clock moving?
    this.calm = false;
    this.last = performance.now();
    this.#gestures();
    this.#keys();
    document.addEventListener("visibilitychange", () => { if (document.hidden && this.index > 0) this.pause(); });
    const tick = (now) => { this.#tick(now); requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  }

  /** defs: [{id, title, theme, auto, build}], the cover first. */
  load(defs, data) {
    this.defs = defs;
    this.data = data;
    this.answers = {};
    this.ui.segments.replaceChildren(...defs.slice(1).map(() => el("i", {}, el("b"))));
  }

  get playing() { return this.running && this.auto; }
  next() { if (this.index < this.defs.length - 1) { sfx.tick(); this.go(this.index + 1); } }
  back() { if (this.index > 0) { sfx.tick(); this.go(this.index - 1); } }

  go(index, { restart = false } = {}) {
    const dir = index < this.index ? -1 : 1;
    const old = this.current;
    const hadFocus = old?.section.contains(document.activeElement);
    old?.leave.forEach((fn) => fn());
    clearTimeout(this.sweepTimer);
    this.ui.slides.querySelectorAll(".leaving, .stripes").forEach((n) => n.remove());

    this.index = index;
    const def = this.defs[index];
    if (restart) delete this.answers[def.id];
    const s = this.#makeSlide(def, index);
    this.current = s;
    this.#thaw();
    this.running = true;

    const theme = def.theme;
    for (const node of [s.section, document.documentElement]) {
      for (const k of ["bg", "fg", "a", "b"]) node.style.setProperty(`--${k}`, theme[k]);
    }
    this.ui.stage.dataset.slide = def.id;
    this.ui.slides.append(s.section);
    def.build(s.ctx, s.body);
    fitAll(s.section);
    s.measure();
    s.ready = true;
    if (this.calm) s.flush();

    if (old && old.def === def) old.section.remove();
    else if (old) {
      old.section.classList.add("leaving");
      old.section.inert = true;
      if (!this.calm) this.#sweep(s.section, dir, theme);
      this.sweepTimer = setTimeout(() => {
        this.ui.slides.querySelectorAll(".leaving, .stripes").forEach((n) => n.remove());
      }, this.calm ? 160 : SWEEP_MS);
    }
    if (hadFocus) s.section.focus({ preventScroll: true });

    [...this.ui.segments.children].forEach((seg, i) => {
      seg.className = i + 1 < index ? "done" : i + 1 === index ? "now" : "";
      seg.firstChild.style.transform = "";
    });
    const n = this.defs.length - 1;
    clearTimeout(this.sayTimer);
    if (index > 0) this.say(`Slide ${index} of ${n}. ${s.ctx.spoken || def.title}`);
    this.ui.changed(def, index);
  }

  say(text) {
    this.ui.live.textContent = "";
    this.sayTimer = setTimeout(() => { this.ui.live.textContent = text; }, 120);
  }

  #sweep(section, dir, theme) {
    const opts = { duration: 450, easing: "cubic-bezier(.76,0,.24,1)", fill: "backwards" };
    const from = `translateX(${dir * 100}%)`, back = `translateX(${dir * -100}%)`;
    section.animate([{ transform: from }, { transform: "none" }], opts);
    section.firstChild.animate([{ transform: back }, { transform: "none" }], opts);
    const stripes = el("div", { class: `stripes ${dir < 0 ? "rev" : ""}`, "aria-hidden": "true", style: { "--s1": theme.a, "--s2": theme.b } },
      el("i"), el("i"));
    this.ui.slides.append(stripes);
    stripes.animate([{ transform: from }, { transform: "none" }], { ...opts, fill: "both" });
  }

  #makeSlide(def, index) {
    const player = this;
    const body = el("div", { class: "body" });
    const inner = el("div", { class: "inner" }, el("div", { class: "tone", "aria-hidden": "true" }), body);
    const section = el("section", {
      class: `slide s-${def.id}`, tabindex: "-1",
      "aria-label": index ? `Slide ${index} of ${this.defs.length - 1}: ${def.title}` : def.title,
    }, inner);
    const s = {
      def, section, body, t: 0, elapsed: 0, dur: def.auto ?? null, held: false, ready: false,
      jobs: [], tweens: [], loops: [], sizes: [], leave: [],
      measure() { this.sizes.forEach((fn) => fn()); },
      // calm mode: jump straight to the end of everything queued so far
      flush() {
        for (let guard = 0; (this.jobs.length || this.tweens.length) && guard < 50; guard++) {
          const all = [...this.jobs.map((j) => [j.at, j.fn]), ...this.tweens.map((w) => [w.at + w.dur, () => { w.fn(1); w.done?.(); }])];
          this.jobs = []; this.tweens = [];
          all.sort((x, y) => x[0] - y[0]).forEach(([, fn]) => fn());
        }
      },
    };
    const queue = (list, item) => { s[list].push(item); if (s.ready && player.calm) s.flush(); };
    s.ctx = {
      ...this.data, section, sfx, player,
      get calm() { return player.calm; },
      saved: this.answers[def.id],
      save: (v) => { this.answers[def.id] = v; },
      score: () => {
        const games = Object.values(this.answers).filter((a) => "right" in a);
        return { right: games.filter((a) => a.right).length, played: games.length };
      },
      /** Run once, `sec` of story time from now. */
      at: (sec, fn) => queue("jobs", { at: s.t + sec, fn }),
      /** fn(p) with p from 0 to 1. */
      tween: (delay, dur, fn, done) => queue("tweens", { at: s.t + delay, dur, fn, done }),
      loop: (fn) => s.loops.push(fn),
      resize: (fn) => s.sizes.push(fn),
      onLeave: (fn) => s.leave.push(fn),
      /** The player is playing with something: stay here until they move on. */
      touch: () => { s.held = true; if (!this.running) { this.#thaw(); this.running = true; this.ui.changed(def, this.index); } },
      /** A game is over: move on by itself after `sec`. */
      release: (sec) => { s.held = false; s.dur = sec; s.elapsed = 0; },
      say: (text) => this.say(text),
      confetti: () => this.confetti(),
      isLive: () => this.current === s,
    };
    return s;
  }

  #tick(now) {
    const dt = Math.min(now - this.last, 250) / 1000; // slow frames must not slow the story
    this.last = now;
    const s = this.current;
    if (!s || !this.running) return;
    s.t += dt;
    if (s.jobs.length) {
      const due = s.jobs.filter((j) => j.at <= s.t);
      s.jobs = s.jobs.filter((j) => j.at > s.t);
      due.sort((a, b) => a.at - b.at).forEach((j) => j.fn());
    }
    for (const w of [...s.tweens]) {
      if (s.t < w.at) continue;
      const p = clamp((s.t - w.at) / w.dur);
      w.fn(p);
      if (p === 1) { s.tweens.splice(s.tweens.indexOf(w), 1); w.done?.(); }
    }
    for (const fn of s.loops) fn(s.t, dt);

    const seg = this.ui.segments.children[this.index - 1];
    const timed = s.dur !== null && !s.held;
    seg?.classList.toggle("wait", !timed);
    if (!timed || !this.auto || this.ui.busy() || s.section.querySelector(":focus-visible")) return;
    s.elapsed += dt;
    if (seg) seg.firstChild.style.transform = `scaleX(${clamp(s.elapsed / s.dur)})`;
    if (s.elapsed >= s.dur && this.index < this.defs.length - 1) this.go(this.index + 1);
  }

  // ---------- pause ----------
  #freeze() {
    this.frozen = this.ui.stage.getAnimations({ subtree: true }).filter((a) => a.playState === "running");
    this.frozen.forEach((a) => a.pause());
  }
  #thaw() { this.frozen?.forEach((a) => { try { a.play(); } catch { /* element already gone */ } }); this.frozen = null; }
  pause({ keepAuto = false } = {}) {
    if (!keepAuto) this.auto = false;
    if (this.running) { this.running = false; this.#freeze(); }
    this.ui.changed(this.current?.def, this.index);
  }
  play({ auto = true } = {}) {
    if (auto) { this.auto = true; if (this.current) this.current.held = false; }
    this.running = true;
    this.#thaw();
    this.ui.changed(this.current?.def, this.index);
  }
  toggle() { this.playing ? this.pause() : this.play(); }

  setCalm(calm) {
    this.calm = calm;
    this.auto = !calm;
    document.documentElement.classList.toggle("calm", calm);
    if (calm) this.current?.flush();
  }

  // ---------- input ----------
  #gestures() {
    const { stage } = this.ui;
    let g = null;
    const endHold = () => { stage.classList.remove("holding"); if (g?.held) this.play({ auto: false }); };
    stage.addEventListener("pointerdown", (e) => {
      if (e.button > 0 || !e.isPrimary || e.target.closest(CONTROLS)) return;
      const toy = Boolean(e.target.closest("[data-toy]"));
      g = { x: e.clientX, y: e.clientY, toy, moved: false, held: false };
      if (!toy && this.running && this.index > 0) {
        const mine = g;
        g.timer = setTimeout(() => {
          if (g !== mine) return;
          g.held = true;
          stage.classList.add("holding");
          this.pause({ keepAuto: true });
        }, HOLD_MS);
      }
    });
    addEventListener("pointermove", (e) => {
      if (!g || !e.isPrimary || g.moved) return;
      if (Math.hypot(e.clientX - g.x, e.clientY - g.y) > SLOP_PX) { g.moved = true; if (!g.held) clearTimeout(g.timer); }
    });
    addEventListener("pointerup", (e) => {
      if (!g || !e.isPrimary) return;
      const { x, y, toy, moved, held, timer } = g;
      clearTimeout(timer);
      endHold();
      g = null;
      if (held) return;
      const dx = e.clientX - x, dy = e.clientY - y;
      if (!moved) {
        const r = stage.getBoundingClientRect();
        e.clientX - r.left < r.width * 0.3 ? this.back() : this.next();
      } else if (!toy && Math.abs(dx) > SWIPE_PX && Math.abs(dx) > Math.abs(dy)) {
        dx < 0 ? this.next() : this.back();
      }
    });
    addEventListener("pointercancel", () => { clearTimeout(g?.timer); endHold(); g = null; });
    stage.addEventListener("contextmenu", (e) => { if (e.pointerType !== "mouse") e.preventDefault(); });
  }

  #keys() {
    addEventListener("keydown", (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || this.ui.busy() || this.index < 0) return;
      const t = e.target;
      const pressable = t.closest?.("button, a, input[type=checkbox]");
      const slider = t.closest?.("input[type=range], [role=slider]");
      const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      if (slider && /^(Arrow|Page|Home|End)/.test(key)) return;
      if (pressable && (key === "Enter" || key === " ")) return;
      const action = {
        ArrowRight: () => this.next(), Enter: () => this.next(), ArrowLeft: () => this.back(),
        " ": () => this.toggle(), r: () => this.go(this.index, { restart: true }),
        m: () => this.ui.toggleSound(), Escape: () => this.index && this.go(0),
      }[key];
      if (!action || e.repeat) return;
      e.preventDefault();
      action();
    });
    let timer;
    addEventListener("resize", () => {
      clearTimeout(timer);
      timer = setTimeout(() => this.refit(), 120);
    });
  }
  refit() { if (this.current) { fitAll(this.current.section); this.current.measure(); } }

  // ---------- paper confetti ----------
  confetti() {
    if (this.calm) return;
    const s = this.current;
    const canvas = el("canvas", { class: "confetti", "aria-hidden": "true" });
    s.section.firstChild.append(canvas);
    const w = canvas.width = canvas.clientWidth, h = canvas.height = canvas.clientHeight;
    const g = canvas.getContext("2d"), { a, b, fg } = s.def.theme;
    const bits = Array.from({ length: 56 }, (_, i) => ({
      x: w * (i % 2 ? 0.02 : 0.98), y: h * 0.62,
      vx: (i % 2 ? 1 : -1) * w * (0.25 + Math.random() * 0.95), vy: -h * (0.55 + Math.random() * 0.75),
      s: w * (0.014 + Math.random() * 0.02), r: Math.random() * 6, vr: (Math.random() - 0.5) * 14,
      c: [a, b, fg][i % 3], round: i % 4 === 0,
    }));
    let life = 0;
    const loop = (_, dt) => {
      life += dt;
      g.clearRect(0, 0, w, h);
      if (life > 3) { canvas.remove(); s.loops.splice(s.loops.indexOf(loop), 1); return; }
      for (const p of bits) {
        p.vy += h * 1.7 * dt; p.vx *= 1 - 0.9 * dt;
        p.x += p.vx * dt; p.y += p.vy * dt; p.r += p.vr * dt;
        g.save();
        g.translate(p.x, p.y); g.rotate(p.r); g.scale(1, Math.cos(p.r * 1.7));
        g.fillStyle = p.c;
        if (p.round) { g.beginPath(); g.arc(0, 0, p.s * 0.7, 0, 7); g.fill(); } else g.fillRect(-p.s, -p.s * 0.6, p.s * 2, p.s * 1.2);
        g.restore();
      }
    };
    s.loops.push(loop);
  }
}
