import * as copy from "../copy.js";
import { el, headline, name } from "../util.js";
import { box, enter, pop, shake, verdict } from "./parts.js";

const AFTER = 7; // seconds a finished game stays up

/** Shared ending: remember the answer, celebrate or not, then let the story move on. */
function finish(ctx, answer, instant, slot, line, detail) {
  ctx.save(answer);
  const result = verdict(ctx, answer.right, line, detail);
  slot.replaceChildren(result);
  if (!instant) {
    enter(ctx, result, 0, "scale(.7)");
    answer.right ? (ctx.sfx.right(), ctx.confetti()) : ctx.sfx.thud();
    ctx.say(`${line} ${detail ?? ""}`);
  }
  ctx.release(AFTER);
}

// ---------- 3 finishers ----------
function finishers(ctx, body) {
  const { y } = ctx, answer = copy.finishAnswer(y);
  const bars = Array.from({ length: 10 }, () => el("i", {}, el("b")));
  const shown = el("p", { class: "hero dial-number", "aria-hidden": "true" });
  const range = el("input", { type: "range", min: 0, max: 10, step: 1, value: ctx.saved?.guess ?? 5, "aria-label": "Songs finished out of 10" });
  const dial = box("dial", box("bars", bars), range);
  const slot = box("foot");
  const show = (n) => {
    shown.replaceChildren(String(n), el("small", {}, "/10"));
    bars.forEach((b, i) => b.classList.toggle("on", i < n));
  };
  let last = Number(range.value);
  range.addEventListener("input", () => {
    const n = Number(range.value);
    if (n !== last) { ctx.sfx.step(n); pop(ctx, shown, 1.12); }
    last = n; show(n);
  });
  const lock = el("button", { class: "btn", onclick: () => reveal(Number(range.value), false) }, "Lock it in");
  show(last);

  function reveal(guess, instant) {
    range.disabled = true;
    dial.classList.add("done");
    const answered = { guess, right: guess === answer };
    const end = () => {
      dial.style.setProperty("--guess", guess);
      dial.dataset.guess = guess;
      finish(ctx, answered, instant, slot, copy.finishVerdict(guess, answer),
        `${copy.pct(y.completion.completion_rate, 1)} of ${copy.num(y.completion.total_plays)} plays ran to the end.`);
      slot.prepend(el("p", { class: "mono" }, `You said ${guess}. It was ${answer}.`));
    };
    if (instant) { show(answer); end(); return; }
    lock.disabled = true;
    shake(ctx, dial);
    ctx.at(0.3, () => show(0));
    for (let i = 1; i <= answer; i++) ctx.at(0.3 + i * 0.13, () => { show(i); ctx.sfx.step(i); });
    ctx.at(0.5 + answer * 0.13, () => { show(answer); pop(ctx, shown, 1.2); end(); });
  }
  body.append(box("head", headline("You pressed play on 10 songs. How many did you finish?", { cls: "smaller" })),
    box("toy", shown, dial), slot);
  if (ctx.saved) reveal(ctx.saved.guess, true);
  else slot.append(el("p", { class: "mono" }, "Drag the bars, then"), lock);
  ctx.spoken = "Guess: out of every 10 songs you started, how many did you finish? Use the slider, then lock it in.";
}

// ---------- 6 top song ----------
function quiz(ctx, body) {
  const options = copy.songQuiz(ctx.y);
  const slot = box("foot", el("p", { class: "mono" }, "Trust your gut."));
  const cards = options.map((o, i) => enter(ctx, el("button", { class: `card tilt-${i}`, onclick: () => pick(i, false) },
    el("span", { class: "letter", "aria-hidden": "true" }, "ABCD"[i]),
    el("span", { class: "card-text" }, name(o.track, "song", "span"), name(o.artist, "by", "span")),
    el("span", { class: "plays" })), 0.45 + i * 0.09, "translateY(60px) rotate(8deg)"));

  function pick(i, instant) {
    if (cards[0].disabled) return;
    cards.forEach((c) => { c.disabled = true; });
    const show = () => {
      cards.forEach((c, k) => {
        c.querySelector(".plays").textContent = copy.plural(options[k].streams, "play");
        c.classList.add(options[k].correct ? "yes" : "no");
        if (k === i) c.classList.add("picked");
      });
      cards.filter((_, k) => options[k].correct).forEach((c) => {
        const stamp = el("span", { class: "stamp" }, "No. 1");
        c.append(stamp);
        if (!instant) enter(ctx, stamp, 0, "scale(2.6) rotate(-30deg)");
      });
      const right = options[i].correct;
      finish(ctx, { pick: i, right }, instant, slot, copy.verdicts.quiz[right ? "right" : "wrong"],
        right ? null : `It was ${options.find((o) => o.correct).track}.`);
    };
    if (instant) return show();
    shake(ctx, cards[i]);
    ctx.at(0.45, show);
  }
  body.append(box("head", headline("Which one did you play most?")), box("toy stack", cards), slot);
  if (ctx.saved) pick(ctx.saved.pick, true);
  ctx.spoken = `Which song did you play most? ${options.map((o) => `${o.track} by ${o.artist}`).join("; ")}.`;
}

// ---------- 8 two truths, one lie ----------
function lie(ctx, body) {
  const cards = copy.truthsAndLie(ctx.y);
  const slot = box("foot", el("p", { class: "mono" }, "Tap the one that's false."));
  const face = (c) => el("span", { class: "claim" }, c.text);
  const buttons = cards.map((c, i) => enter(ctx, el("button", { class: `card claim-card tilt-${i}`, onclick: () => pick(i, false) },
    box("face", face(c))), 0.45 + i * 0.12, "translateX(-60px) rotate(-6deg)"));

  function pick(i, instant) {
    if (buttons[0].disabled) return;
    buttons.forEach((b) => { b.disabled = true; });
    const show = () => {
      buttons.forEach((b, k) => {
        if (k === i) b.classList.add("picked");
        if (!cards[k].lie) {
          b.classList.add("yes");
          b.append(el("span", { class: "stamp small" }, "True"));
          return;
        }
        // tear the false card in two and show what is really under it
        const whole = b.firstChild;
        b.classList.add("torn");
        b.replaceChildren(el("span", { class: "really" }, el("small", {}, "Really: "), cards[k].truth));
        for (const side of ["left", "right"]) {
          const half = box(`half ${side}`, face(cards[k]));
          half.setAttribute("aria-hidden", "true");
          b.append(half);
          if (!instant && !ctx.calm) half.animate([{ transform: "none", opacity: 1 }, { opacity: 1, offset: 0.6 },
            { transform: side === "left" ? "translate(-34%, 60%) rotate(-24deg)" : "translate(34%, 80%) rotate(28deg)", opacity: 0 }],
          { duration: 900, easing: "cubic-bezier(.4,0,.7,1)", fill: "forwards" });
          else half.remove();
          ctx.at(instant ? 0 : 0.95, () => half.remove());
        }
        whole.remove();
      });
      const right = cards[i].lie;
      finish(ctx, { pick: i, right }, instant, slot, copy.verdicts.lie[right ? "right" : "wrong"]);
      if (!instant) ctx.say(`${copy.verdicts.lie[right ? "right" : "wrong"]} The lie was: ${cards.find((c) => c.lie).text} Really: ${cards.find((c) => c.lie).truth}`);
    };
    if (instant) return show();
    shake(ctx, buttons[i]);
    ctx.at(0.45, show);
  }
  body.append(box("head", headline("Two truths, one lie.")), box("toy stack", buttons), slot);
  if (ctx.saved) pick(ctx.saved.pick, true);
  ctx.spoken = `Two truths, one lie. Pick the false one. ${cards.map((c) => c.text).join(" ")}`;
}

// ---------- 9 loudest month ----------
function month(ctx, body) {
  const { y } = ctx, peaks = copy.peakMonths(y), max = Math.max(...y.monthly.map((m) => m.minutes), 1);
  const slot = box("foot", el("p", { class: "mono" }, "Tap a month."));
  const flag = el("p", { class: "flag", "aria-live": "off" });
  const cols = y.monthly.map((m, i) => el("button", {
    class: "col", "aria-label": copy.monthName(m.month), style: { "--w": `${(i * 0.37) % 1.1}s` },
    onclick: () => (cols[0].dataset.open ? read(i) : pick(i, false)),
  }, el("i", {}, el("b")), el("span", { "aria-hidden": "true" }, copy.monthName(m.month)[0])));
  const board = box("eq", cols);

  function read(i) {
    ctx.touch(); ctx.sfx.step(i);
    cols.forEach((c, k) => c.classList.toggle("reading", k === i));
    flag.textContent = `${copy.monthName(y.monthly[i].month)}: ${copy.num(y.monthly[i].minutes)} minutes`;
  }
  function pick(i, instant) {
    if (board.dataset.busy) return;
    board.dataset.busy = "1";
    cols[i].classList.add("picked");
    const show = () => {
      board.classList.add("open");
      cols.forEach((c, k) => {
        c.dataset.open = "1";
        const bar = c.querySelector("b"), h = y.monthly[k].minutes / max;
        bar.style.transform = `scaleY(${h})`;
        if (!instant && !ctx.calm) bar.animate([{ transform: "scaleY(.06)" }, { transform: `scaleY(${Math.min(1, h * 1.05)})`, offset: 0.7 }, { transform: `scaleY(${h})` }],
          { duration: 620, delay: k * 45, easing: "cubic-bezier(.3,.9,.3,1)", fill: "backwards" });
        if (peaks[k]) c.classList.add("peak");
        c.setAttribute("aria-label", `${copy.monthName(y.monthly[k].month)}: ${copy.num(y.monthly[k].minutes)} minutes`);
      });
      const top = peaks.indexOf(true), right = peaks[i];
      flag.textContent = `${copy.monthName(y.monthly[top].month)}: ${copy.num(y.monthly[top].minutes)} minutes`;
      if (!instant) enter(ctx, flag, 0.7, "translateY(20px) scale(.8)");
      ctx.at(instant ? 0 : 0.8, () => finish(ctx, { pick: i, right }, instant, slot, copy.verdicts.month[right ? "right" : "wrong"],
        right ? "Tap any bar to read it." : `You picked ${copy.monthName(y.monthly[i].month)}. Tap any bar to read it.`));
    };
    if (instant) return show();
    shake(ctx, board);
    ctx.sfx.tick();
    ctx.at(0.35, show);
  }
  body.append(box("head", headline("Which month was loudest?")), box("toy eq-wrap", flag, board), slot);
  if (ctx.saved) pick(ctx.saved.pick, true);
  ctx.spoken = "Which month was loudest? Pick a month.";
}

export const games = { finish: finishers, quiz, lie, month };
