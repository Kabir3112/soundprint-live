// The Soundprint: one year as a single spiral of sound. It starts at the centre,
// makes one turn a month, and each day is a bar as long as that day's plays.
// Same data in, same pixels out.
export const INKS = {
  dark: ["#2EC4B6", "#D6FF3D", "#FF5A36", "#FF9CCB"],
  light: ["#2F3FD9", "#FF5A36", "#4A1F5C", "#14110F"],
};
const TURNS = 12;     // room for a full year, so a part year leaves blank space outside
const REACH = 1.7;    // how far the busiest day may cross the neighbouring turns
const TAU = Math.PI * 2;

function layout(size, year) {
  const max = Math.max(1, ...year.daily.map((d) => d.streams));
  const inner = 0.085, pitch = (0.5 - inner - 0.012) / (TURNS + 0.5 + REACH);
  const [y0, m0] = year.start.split("-").map(Number);
  return year.daily.map((d) => {
    const [y, m, day] = d.date.split("-").map(Number);
    const part = (day - 0.5) / new Date(Date.UTC(y, m, 0)).getUTCDate();
    const r = inner + pitch * ((y - y0) * 12 + m - m0 + part + 0.5);
    const angle = part * TAU - Math.PI / 2;
    return {
      ...d, quarter: Math.floor((m - 1) / 3), angle,
      x: size * (0.5 + Math.cos(angle) * r), y: size * (0.5 + Math.sin(angle) * r),
      half: size * pitch * REACH * (d.streams / max),
      thick: size * Math.min(0.026, (TAU * r / 31) * 0.6),
    };
  });
}

function bar(ctx, p, colour, shift = 0, grow = 1) {
  const w = p.thick * grow, reach = Math.max(0, p.half * grow - w / 2) + 0.01;
  const dx = Math.cos(p.angle) * reach, dy = Math.sin(p.angle) * reach;
  ctx.strokeStyle = colour;
  ctx.lineCap = "round";
  // a quiet day is a small dot, a day with nothing at all is a gap
  ctx.lineWidth = p.half * 2 < w ? Math.max(p.half * 2, w * 0.3) : w;
  ctx.beginPath();
  ctx.moveTo(p.x - dx + shift, p.y - dy + shift);
  ctx.lineTo(p.x + dx + shift, p.y + dy + shift);
  ctx.stroke();
}

/** Press days [from, to) of the print onto what is already there. */
export function drawDays(ctx, size, year, inks, from, to) {
  for (const p of layout(size, year).slice(from, to)) {
    if (!p.streams) continue;
    bar(ctx, p, inks[(p.quarter + 1) % 4], size * 0.0055); // the ink that did not quite line up
    bar(ctx, p, inks[p.quarter]);
  }
}

/** The whole artwork on a transparent ground. progress 0..1. */
export function drawPrint(ctx, size, year, inks, progress = 1) {
  ctx.clearRect(0, 0, size, size);
  drawDays(ctx, size, year, inks, 0, Math.round(year.daily.length * progress));
}

/** Where each day sits, for reading the print with a finger. */
export const dayPoints = layout;
export const markDay = (ctx, p, ground, colour) => { bar(ctx, p, ground, 0, 2.1); bar(ctx, p, colour, 0, 1.45); };
