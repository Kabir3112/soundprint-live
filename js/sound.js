// Tiny synthesised cues. Nothing is created until sound is switched on.
const KEY = "soundprint-sound";
let audio = null;
let on = false;

function note(freq, at = 0, length = 0.12, { type = "triangle", gain = 0.1, to = freq } = {}) {
  if (!on || !audio) return;
  const t = audio.currentTime + at;
  const osc = audio.createOscillator(), amp = audio.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  osc.frequency.exponentialRampToValueAtTime(to, t + length);
  amp.gain.setValueAtTime(0.0001, t);
  amp.gain.exponentialRampToValueAtTime(Math.min(gain, 0.15), t + 0.008);
  amp.gain.exponentialRampToValueAtTime(0.0001, t + length);
  osc.connect(amp).connect(audio.destination);
  osc.start(t);
  osc.stop(t + length + 0.02);
}

const SCALE = [262, 294, 330, 392, 440, 523, 587, 659, 784, 880, 1047, 1175];
export const sfx = {
  tick: () => note(900, 0, 0.04, { gain: 0.05 }),
  step: (i) => note(SCALE[((i % 12) + 12) % 12], 0, 0.14, { gain: 0.08 }),
  blip: () => note(440, 0, 0.16, { to: 880 }),
  right: () => { note(659, 0, 0.16); note(988, 0.12, 0.3); },
  thud: () => note(120, 0, 0.22, { type: "sine", gain: 0.15, to: 50 }),
  scratch: () => note(180 + Math.random() * 240, 0, 0.05, { type: "sawtooth", gain: 0.025 }),
};

const store = (v) => { try { v === undefined || sessionStorage.setItem(KEY, v); return sessionStorage.getItem(KEY); } catch { return null; } };
export const soundOn = () => on;
/** Must be called from a click, so the browser allows audio. */
export function setSound(value) {
  on = value;
  if (on) {
    audio ??= new (window.AudioContext || window.webkitAudioContext)();
    audio.resume();
    sfx.blip();
  }
  store(on ? "on" : "off");
}
/** Restores the session's choice at the first gesture after a reload. */
export function restoreSound(changed) {
  if (store() !== "on") return;
  addEventListener("pointerup", () => { if (!on) { setSound(true); changed(); } }, { once: true });
}
