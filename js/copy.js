// Every user-facing sentence and every rule that picks one. Pure functions only:
// no DOM, no clock, no Math.random. tests/copy.test.mjs runs this file in Node.

export const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
export const MONTHS = ["January", "February", "March", "April", "May", "June", "July",
  "August", "September", "October", "November", "December"];

// ---------- formatting ----------
export const num = (n) => String(Math.trunc(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
export const pct = (rate, digits = 0) => `${(rate * 100).toFixed(digits)}%`;
export const plural = (n, one, many = one + "s") => `${num(n)} ${n === 1 ? one : many}`;
export const hour = (h) => `${String(h).padStart(2, "0")}:00`;

function parts(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return { y, m, d, weekday: WEEKDAYS[(new Date(Date.UTC(y, m - 1, d || 1)).getUTCDay() + 6) % 7] };
}
export const weekdayOf = (iso) => parts(iso).weekday;
export const dayMonth = (iso) => { const p = parts(iso); return `${p.d}\u00a0${MONTHS[p.m - 1].slice(0, 3)}`; };
export const fullDate = (iso) => { const p = parts(iso); return `${p.d} ${MONTHS[p.m - 1].slice(0, 3)} ${p.y}`; };
export const monthName = (ym) => MONTHS[Number(ym.slice(5, 7)) - 1];
export const monthYear = (iso) => `${monthName(iso).slice(0, 3)}\u00a0${iso.slice(0, 4)}`;

// ---------- seeded choice ----------
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function shuffled(list, random) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

// ---------- the year ----------
/** "Jun–Dec only", "Jan–Nov, so far", or "" for a full year. */
export function coverage(y, isLatest) {
  if (!y.partial_start && !y.partial_end) return "";
  const from = monthName(y.start).slice(0, 3), to = monthName(y.end).slice(0, 3);
  const span = from === to ? from : `${from}–${to}`;
  return y.partial_end && isLatest ? `${span}, so far` : `${span} only`;
}

export const SPARSE = 30; // streams; below this there is not enough for games

/** Which slides this year can honestly support. */
export function canShow(id, y) {
  const enough = {
    first: true,
    minutes: true,
    finish: y.completion.total_plays > 0,
    bigday: true,
    crowd: true,
    quiz: y.top_tracks.length >= 2,
    songs: y.top_tracks.length >= 1,
    lie: truthsAndLie(y) !== null,
    month: y.monthly.length >= 2,
    clock: true,
    artist: y.top_artists.length >= 1,
    race: y.top_artists.length >= 2 && y.monthly.length >= 2,
    type: true,
    print: true,
    summary: true,
  }[id];
  if (y.total_streams < SPARSE) return enough && ["minutes", "songs", "artist", "summary"].includes(id);
  return enough;
}

/** Largest useful unit first; every figure is rounded down. */
export function timeUnits(y) {
  const m = y.total_minutes;
  return [["minutes", m], ["hours", Math.floor(m / 60)], ["days", Math.floor(m / 1440)]]
    .filter(([, v]) => v >= 1).map(([unit, value]) => ({ unit: value === 1 ? unit.slice(0, -1) : unit, value }));
}
export function minutesLine(y) {
  const days = Math.floor(y.total_minutes / 1440), hours = Math.floor(y.total_minutes / 60);
  if (days >= 1) return `That's ${plural(days, "full day")}, non-stop.`;
  if (hours >= 1) return `That's ${plural(hours, "full hour")} of music.`;
  return "Short and sweet.";
}

export const firstLine = (y) =>
  y.is_first_year ? "The first play on record." : "It started with this.";

// ---------- games ----------
export const finishAnswer = (y) => Math.round(y.completion.completion_rate * 10);
export function finishVerdict(guess, answer) {
  const off = Math.abs(guess - answer);
  if (off === 0) return "Called it.";
  if (off === 1) return "So close.";
  return off === 2 ? "Not quite." : "Not even close.";
}

/** Up to four real top songs in a fixed shuffle. A tie for first counts as right. */
export function songQuiz(y) {
  const best = y.top_tracks[0].streams;
  return shuffled(y.top_tracks.slice(0, 4), rng(y.year * 31 + 7))
    .map((t) => ({ ...t, correct: t.streams === best }));
}

export function peakMonths(y) {
  const best = Math.max(...y.monthly.map((m) => m.minutes));
  return y.monthly.map((m) => m.minutes === best);
}

const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000) + 1;

/** Two true statements and one false one, the same every time for a given year.
 *  Returns [{text, lie, truth}] or null if the year cannot support the game. */
export function truthsAndLie(y) {
  const random = rng(y.year * 97 + 13);
  const scaled = (n, max = Infinity) => {
    const up = Math.round(n * 1.5), down = Math.round(n * 0.6);
    return random() < 0.5 && up <= max ? up : down;
  };
  const perDay = y.clock.map((row) => row.reduce((a, b) => a + b, 0));
  const high = Math.max(...perDay), low = Math.min(...perDay);
  const k = Math.round(y.completion.skip_rate * 10);

  const candidates = [
    { say: (v) => `You played ${num(v)} different songs.`, real: y.track_count, fake: () => scaled(y.track_count, y.total_streams) },
    { say: (v) => `${num(v)} songs got exactly one play.`, real: y.tracks_played_once, fake: () => scaled(y.tracks_played_once, y.track_count) },
    { say: (v) => `You skipped about ${v} in 10 songs.`, real: k, fake: () => (k + 3 > 10 ? k - 3 : k + 3) },
    { say: (v) => `You listened on ${num(v)} days.`, real: y.active_days, fake: () => scaled(y.active_days, daysBetween(y.start, y.end)) },
  ];
  // "busiest weekday" is only a fact if one weekday stands alone
  if (perDay.filter((n) => n === high).length === 1) {
    candidates.push({ say: (v) => `Your busiest weekday was ${v}.`, real: WEEKDAYS[perDay.indexOf(high)], fake: () => WEEKDAYS[perDay.indexOf(low)] });
  }

  const usable = shuffled(candidates.filter((c) => c.real), random)
    .map((c) => ({ truth: c.say(c.real), false: c.say(c.fake()) }));
  const liar = usable.find((c) => c.false !== c.truth);
  if (!liar || usable.length < 3) return null;
  const others = usable.filter((c) => c !== liar).slice(0, 2);
  return shuffled([
    { text: liar.false, lie: true, truth: liar.truth },
    ...others.map((c) => ({ text: c.truth, lie: false, truth: c.truth })),
  ], random);
}

export const verdicts = {
  quiz: { right: "You know yourself.", wrong: "Plot twist." },
  lie: { right: "Nothing gets past you.", wrong: "Fooled you." },
  month: { right: "Perfect pitch.", wrong: "Wrong month." },
};
export const scoreLine = (right, played) => `${right} right out of ${played}`;

// ---------- clock ----------
export function clockFacts(y) {
  const hours = Array.from({ length: 24 }, (_, h) => y.clock.reduce((sum, row) => sum + row[h], 0));
  const peak = hours.indexOf(Math.max(...hours));
  return { hours, peak, night: y.night_share >= CUTS.time };
}

// ---------- listening type ----------
export const CUTS = { discovery: 0.15, focus: 0.25, time: 0.5 }; // our choice, not a benchmark
const TYPES = {
  "Explorer Devotee Night": ["The Lantern", "Hunts new songs after dark, keeps its favourites close."],
  "Explorer Devotee Day": ["The Gardener", "Plants new songs, tends the same few beds."],
  "Explorer Wanderer Night": ["The Comet", "Never the same sky twice."],
  "Explorer Wanderer Day": ["The Cartographer", "Always mapping somewhere new."],
  "Returner Devotee Night": ["The Lighthouse", "Same beam, every night."],
  "Returner Devotee Day": ["The Anchor", "Knows exactly what it likes."],
  "Returner Wanderer Night": ["The Night Bus", "Familiar songs, a long way round."],
  "Returner Wanderer Day": ["The Magpie", "Collects widely, replays the shiny ones."],
  "Devotee Night": ["Devoted Night", "A close circle, after dark."],
  "Devotee Day": ["Devoted Day", "A close circle, in daylight."],
  "Wanderer Night": ["Wandering Night", "Roams widely, after dark."],
  "Wanderer Day": ["Wandering Day", "Roams widely, in daylight."],
};
export function listeningType(y) {
  const axis = (key, value, below, above, what, full) =>
    ({ key, value, cut: CUTS[key], below, above, what, full, label: value >= CUTS[key] ? above : below });
  const axes = [
    axis("focus", y.top10_share, "Wanderer", "Devotee", "to your top 10", "of plays went to my top 10 artists"),
    axis("time", y.night_share, "Day", "Night", "from 6pm to 6am", "of plays ended between 18:00 and 06:00"),
  ];
  if (y.new_track_rate !== null) {
    axes.unshift(axis("discovery", y.new_track_rate, "Returner", "Explorer", "first-ever plays", "of plays were a song's first ever"));
  }
  const [name, line] = TYPES[axes.map((a) => a.label).join(" ")];
  return { name, line, axes };
}
export function typeShift(y, previous) {
  if (!previous || previous.total_streams < SPARSE) return "";
  const now = listeningType(y).name, before = listeningType(previous).name;
  return now === before ? `Still ${now}, same as ${previous.year}.` : `${previous.year}: ${before} → ${y.year}: ${now}`;
}

// ---------- how we counted ----------
export function receipt(id, y, meta) {
  const range = `${fullDate(y.start)} to ${fullDate(y.end)}`;
  const c = y.completion;
  const lines = {
    cover: [`${y.year} here covers ${range}.`, "Built from a listening history in the format of a Spotify data export."],
    first: [
      `The earliest play of 30 seconds or more in ${y.year}. It ended at ${y.first_stream.time} on ${fullDate(y.first_stream.date)}.`,
      y.is_first_year ? "The history itself starts here, so this is the first play we can see, not the first ever." : ""],
    minutes: [`Time spent in ${num(y.total_streams)} plays, added up and rounded down to ${num(y.total_minutes)} minutes. Hours and days are rounded down too.`],
    finish: [`${pct(c.completion_rate, 1)} of ${num(c.total_plays)} plays ran to the end of the track. This one counts every play, however short.`],
    bigday: [
      `${fullDate(y.top_day.date)}: ${num(y.top_day.streams)} plays, ${num(y.top_day.minutes)} minutes. Repeats of a song count each time.`,
      `Longest run: ${fullDate(y.longest_run.start)} to ${fullDate(y.longest_run.end)}, within ${y.year} only.`],
    crowd: [
      `${num(y.artist_count)} different artists with at least one play.`,
      y.new_artists === null ? "The history starts this year, so nobody can fairly be called new." : `${num(y.new_artists)} of them had never been played before in this history, which starts ${fullDate(meta.start)}.`],
    quiz: ["Songs ranked by number of plays in the year. Your options are the real top songs, shuffled."],
    songs: ["Songs ranked by number of plays in the year. “First heard” is the first play anywhere in this history.", `The history starts ${fullDate(meta.start)}, so earlier listening is invisible.`],
    lie: ["The two true cards are exact. The false one is a real figure we changed on purpose.", "Skips count every play, however short."],
    month: ["Minutes played per calendar month.", y.partial_start || y.partial_end ? `This year only covers ${range}.` : ""],
    clock: [
      `Plays grouped by the hour they ended. ${hour(clockFacts(y).peak)} means 00 to 59 minutes past, with all seven weekdays added together: ${num(clockFacts(y).hours[clockFacts(y).peak])} plays over the year.`,
      `${pct(y.night_share, 1)} of plays ended between 18:00 and 06:00. Half or more would make a night owl.`],
    artist: [`Artists ranked by number of plays. ${num(y.top_artists[0]?.streams ?? 0)} of ${num(y.total_streams)} plays is ${pct(y.top_artists[0]?.share ?? 0, 1)}.`],
    race: ["Running total of plays for the year's top five artists. Counts update at each month's end; the bars glide in between."],
    type: [
      "Three measures, each with a cut-off we chose: 15% first-ever plays, 25% to your top 10 artists, 50% at night. Not a comparison with other listeners.",
      y.new_track_rate === null ? "Too little history to measure discovery fairly, so only two measures are used." : `Discovery leaves out the first three months of the history (${meta.warmup_months.map(monthName).join(", ")} ${meta.start.slice(0, 4)}), when almost everything looks new.`],
    print: ["One bar a day, starting at the centre. One turn is one month, with the 1st at the top.", `Bars are as long as that day's plays. The longest is ${num(y.top_day.streams)}, a day with none is a gap, and very quiet days are drawn as dots so they show. Ink changes every three months.`],
    summary: ["Everything here is repeated from the earlier slides, counted the same way.", `Covers ${range}.`],
  }[id];
  return [
    ...lines.filter(Boolean),
    id === "cover" || !["finish", "lie"].includes(id)
      ? "A play counts if it lasted 30 seconds or more. Podcasts are left out. Times are UK time, when a song ended."
      : "Podcasts are left out. Times are UK time, when a song ended.",
  ];
}

export const SAMPLE_NOTE = "Sample data: the listener, artists and songs are all invented. The counting is real.";
