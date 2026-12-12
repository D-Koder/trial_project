// Game feel: short synth sounds, phone buzz and dice tumbling. No rules here.

export type Sound =
  | "roll" | "card" | "hit" | "hurt" | "block" | "coin" | "win" | "lose" | "poison" | "tap"
  | "flip" | "up" | "down" | "slam" | "guard" | "swing";

const MUTE_KEY = "csd_mute";
let muted = false;
try {
  muted = localStorage.getItem(MUTE_KEY) === "1";
} catch {
  /* storage blocked: sound stays on */
}

export const isMuted = () => muted;

export function toggleMute() {
  muted = !muted;
  try {
    localStorage.setItem(MUTE_KEY, muted ? "1" : "0");
  } catch {
    /* ignore */
  }
  if (!muted) sfx("tap");
  return muted;
}

export const reducedMotion = () =>
  typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

let ctx: AudioContext | null = null;
function audio(): AudioContext | null {
  if (muted) return null;
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  ctx ??= new AC();
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

/** One short tone that slides from f1 to f2 Hz. */
function tone(a: AudioContext, f1: number, f2: number, dur: number, type: OscillatorType, vol: number, delay = 0) {
  const t = a.currentTime + delay;
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f1, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(1, f2), t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(a.destination);
  o.start(t);
  o.stop(t + dur + 0.02);
}

/** A burst of noise, for dice clatter and hits. */
function noise(a: AudioContext, dur: number, vol: number, delay = 0, hp = 800) {
  const t = a.currentTime + delay;
  const len = Math.max(1, Math.floor(a.sampleRate * dur));
  const buf = a.createBuffer(1, len, a.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const s = a.createBufferSource();
  s.buffer = buf;
  const filt = a.createBiquadFilter();
  filt.type = "highpass";
  filt.frequency.value = hp;
  const g = a.createGain();
  g.gain.value = vol;
  s.connect(filt).connect(g).connect(a.destination);
  s.start(t);
}

export function sfx(name: Sound) {
  const a = audio();
  if (!a) return;
  switch (name) {
    case "roll":
      for (let i = 0; i < 4; i++) noise(a, 0.04, 0.25, i * 0.06, 1800);
      break;
    case "card":
      tone(a, 520, 880, 0.08, "triangle", 0.18);
      break;
    case "flip":
      noise(a, 0.09, 0.22, 0, 2500);
      tone(a, 400, 1100, 0.12, "triangle", 0.16);
      break;
    case "up":
      tone(a, 520, 780, 0.07, "square", 0.09);
      tone(a, 780, 1040, 0.08, "square", 0.08, 0.06);
      break;
    case "down":
      tone(a, 780, 520, 0.07, "square", 0.09);
      tone(a, 520, 350, 0.08, "square", 0.08, 0.06);
      break;
    case "slam":
      tone(a, 140, 40, 0.25, "square", 0.22);
      noise(a, 0.15, 0.4, 0, 200);
      break;
    case "guard":
      tone(a, 600, 900, 0.18, "sine", 0.16);
      tone(a, 900, 1350, 0.2, "sine", 0.08, 0.05);
      break;
    case "swing":
      noise(a, 0.16, 0.18, 0, 1200);
      tone(a, 180, 520, 0.16, "sawtooth", 0.06);
      break;
    case "tap":
      tone(a, 700, 700, 0.04, "sine", 0.1);
      break;
    case "hit":
      noise(a, 0.12, 0.35, 0, 300);
      tone(a, 220, 70, 0.18, "square", 0.12);
      break;
    case "hurt":
      tone(a, 160, 50, 0.3, "sawtooth", 0.18);
      noise(a, 0.2, 0.3, 0, 150);
      break;
    case "block":
      tone(a, 900, 600, 0.12, "triangle", 0.2);
      tone(a, 1350, 900, 0.1, "sine", 0.08, 0.02);
      break;
    case "coin":
      tone(a, 990, 990, 0.07, "square", 0.08);
      tone(a, 1320, 1320, 0.14, "square", 0.08, 0.07);
      break;
    case "poison":
      for (let i = 0; i < 3; i++) tone(a, 300 + i * 90, 500 + i * 90, 0.09, "sine", 0.12, i * 0.08);
      break;
    case "win":
      [523, 659, 784, 1047].forEach((n, i) => tone(a, n, n, 0.16, "triangle", 0.16, i * 0.1));
      break;
    case "lose":
      [392, 330, 262, 196].forEach((n, i) => tone(a, n, n * 0.97, 0.22, "triangle", 0.16, i * 0.16));
      break;
  }
}

/** A short phone buzz, where the phone supports it. */
export function buzz(ms: number | number[]) {
  if (muted || reducedMotion()) return;
  try {
    navigator.vibrate?.(ms);
  } catch {
    /* not supported */
  }
}

/** Restart a CSS animation class on an element. */
export function pulse(el: Element | null, cls: string) {
  if (!el || reducedMotion()) return;
  el.classList.remove(cls);
  void (el as HTMLElement).offsetWidth;
  el.classList.add(cls);
}

let tumbleId = 0;
let tumbling = 0;
/** True while any die is still flickering through faces. */
export const isTumbling = () => tumbling > 0;
/**
 * Make dice look like they tumble: the pips flicker through random faces, then land on the real value.
 * pipsFor(v) gives the cells to fill for a face. Stops early if the dice are redrawn.
 */
export function tumble(dice: HTMLElement[], pipsFor: (v: number) => number[], finals: number[], stagger = 70) {
  if (reducedMotion()) return;
  const id = ++tumbleId;
  dice.forEach((el, k) => {
    const cells = Array.from(el.children).slice(0, 9) as HTMLElement[];
    const set = (v: number) => {
      const on = pipsFor(v);
      cells.forEach((c, i) => (c.className = on.includes(i) ? "p" : ""));
    };
    el.classList.add("rolling");
    tumbling++;
    let done = false;
    const finish = () => { if (!done) { done = true; tumbling--; } };
    const ticks = 5 + k * Math.round(stagger / 60);
    let n = 0;
    const step = () => {
      if (id !== tumbleId || !el.isConnected) return finish();
      if (n++ < ticks) {
        set(1 + Math.floor(Math.random() * 6));
        setTimeout(step, 60);
      } else {
        set(finals[k]);
        el.classList.remove("rolling");
        pulse(el, "land");
        finish();
      }
    };
    step();
  });
}
