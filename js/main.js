import * as copy from "./copy.js";
import { el } from "./util.js";
import { openUpload } from "./upload.js";
import { Player } from "./player.js";
import { restoreSound, setSound, soundOn } from "./sound.js";
import { openers } from "./slides/openers.js";
import { games } from "./slides/games.js";
import { reveals } from "./slides/reveals.js";
import { finale } from "./slides/finale.js";

const $ = (id) => document.getElementById(id);
const INK = "#14110F", PAPER = "#F3EBDD", ORANGE = "#FF5A36", BLUE = "#2F3FD9", LIME = "#D6FF3D",
  PINK = "#FF9CCB", TEAL = "#2EC4B6", PLUM = "#4A1F5C", AMBER = "#FFB000";
const theme = (bg, fg, a, b) => ({ bg, fg, a, b });
const slides = { ...openers, ...games, ...reveals, ...finale };

// id, title, theme (ground, text, two spot inks), seconds (null waits for the player)
const STORY = [
  ["cover", "Soundprint", theme(ORANGE, INK, PINK, BLUE), null],
  ["first", "First play", theme(BLUE, PAPER, ORANGE, PINK), 7],
  ["minutes", "Minutes", theme(LIME, INK, PINK, TEAL), 9],
  ["finish", "Guess: how many did you finish?", theme(PINK, INK, ORANGE, BLUE), null],
  ["bigday", "Biggest day", theme(TEAL, INK, LIME, ORANGE), 9],
  ["crowd", "The crowd", theme(PLUM, PAPER, PINK, AMBER), 9],
  ["quiz", "Quiz: your most played song", theme(AMBER, INK, ORANGE, PINK), null],
  ["songs", "Top five songs", theme(INK, PINK, ORANGE, TEAL), 11],
  ["lie", "Two truths and a lie", theme(ORANGE, INK, AMBER, PINK), null],
  ["month", "Guess: loudest month", theme(BLUE, PAPER, PINK, LIME), null],
  ["clock", "Around the clock", theme(PLUM, PAPER, AMBER, TEAL), 10],
  ["artist", "Scratch: top artist", theme(LIME, INK, ORANGE, BLUE), null],
  ["race", "The race", theme(TEAL, INK, ORANGE, LIME), 13],
  ["type", "Your listening type", theme(PINK, INK, ORANGE, BLUE), null],
  ["print", "Your Soundprint", theme(INK, PAPER, PINK, ORANGE), 13],
  ["summary", "The whole year", theme(PAPER, INK, ORANGE, TEAL), null],
];

const sheet = $("sheet");
let player, data, year;

// ---------- bottom sheet ----------
function openSheet(title, body, actions = [], onClose) {
  const resume = player.running, auto = player.auto;
  player.pause({ keepAuto: true });
  $("sheet-title").textContent = title;
  $("sheet-body").replaceChildren(...body);
  $("sheet-actions").replaceChildren(...actions, el("button", { class: "btn", onclick: () => sheet.close() }, "Close"));
  sheet.addEventListener("close", () => {
    onClose?.();
    player.auto = auto;
    if (resume) player.play({ auto: false });
  }, { once: true });
  sheet.showModal();
}
sheet.addEventListener("click", (e) => { if (e.target === sheet) sheet.close(); });

function openInfo() {
  const def = player.current.def;
  openSheet("How we counted", [
    ...copy.receipt(def.id, year, data.meta).map((t) => el("p", {}, t)),
    data.meta.is_sample && el("p", { class: "note" }, copy.SAMPLE_NOTE),
  ].filter(Boolean));
}

// ---------- year ----------
function setYear(value, start = 0) {
  const index = data.years.findIndex((y) => y.year === value);
  year = data.years[index];
  const note = copy.coverage(year, index === data.years.length - 1);
  const defs = STORY.filter(([id]) => id === "cover" || copy.canShow(id, year))
    .map(([id, title, look, auto]) => ({ id, title, theme: look, auto, build: slides[id] }));
  player.load(defs, {
    y: year, meta: data.meta, note, years: data.years, previous: data.years[index - 1],
    setYear, openSheet, setCalm, toggleSound, upload: () => openUpload(openSheet, showOwn),
    restart: () => { player.answers = {}; player.go(1); },
  });
  const from = Math.max(0, defs.findIndex((d) => d.id === start));
  player.go(from);
}

// Swap the sample listener for the visitor's own numbers. Nothing is stored.
function showOwn(metrics) {
  data = metrics;
  $("sample").hidden = true;
  player.answers = {};
  setYear(data.years.at(-1).year);
}

function setCalm(calm) { player.setCalm(calm); player.go(player.index); }
function toggleSound() { setSound(!soundOn()); syncSound(); }
function syncSound() {
  document.querySelectorAll("[data-do=sound]").forEach((b) => b.setAttribute("aria-pressed", soundOn()));
}

// ---------- start ----------
function fail(...lines) {
  $("slides").replaceChildren(el("div", { class: "status", role: "alert" }, lines.map((t) => el("p", {}, t))));
}

async function start() {
  try {
    const response = await fetch("metrics.json");
    if (!response.ok) throw new Error(response.status);
    data = await response.json();
    if (!Array.isArray(data.years)) throw new Error("no years");
  } catch {
    fail("The listening data could not be loaded.", "Run python run.py, then python -m http.server from the dashboard folder.");
    return;
  }
  if (!data.years.length) { fail("No listening to show yet."); return; }
  $("sample").hidden = !data.meta.is_sample;
  $("slides").replaceChildren();

  player = new Player({
    stage: $("stage"), slides: $("slides"), segments: $("segments"), live: $("live"), toggleSound,
    busy: () => sheet.open,
    changed(def, index) {
      const button = document.querySelector("[data-do=toggle]");
      button.classList.toggle("paused", !player.playing);
      button.setAttribute("aria-label", player.playing ? "Pause" : player.calm ? "Advance by itself" : "Play");
      $("stage").classList.toggle("frozen", !player.running && !sheet.open);
      document.querySelectorAll("[data-do=next]").forEach((b) => { b.disabled = index === player.defs.length - 1; });
      document.querySelectorAll("[data-do=back]").forEach((b) => { b.disabled = index === 0; });
      if (def) document.querySelector("meta[name=theme-color]").content = def.theme.bg;
    },
  });
  const actions = {
    next: () => player.next(), back: () => player.back(), toggle: () => player.toggle(),
    close: () => player.go(0), info: openInfo, sound: toggleSound,
  };
  document.addEventListener("click", (e) => {
    const button = e.target.closest("[data-do]");
    if (button) actions[button.dataset.do]();
  });

  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  player.setCalm(reduce.matches);
  reduce.addEventListener("change", () => setCalm(reduce.matches));
  restoreSound(syncSound);

  const query = new URLSearchParams(location.search);
  const wanted = Number(query.get("year"));
  const latest = data.years.at(-1).year;
  setYear(data.years.some((y) => y.year === wanted) ? wanted : latest, query.get("slide") ?? "cover");
  if (query.has("upload")) openUpload(openSheet, showOwn);
  document.fonts.ready.then(() => player.refit());
}
start();
