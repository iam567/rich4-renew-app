/**
 * The casino's own sounds, made on the fly (the user 2026-11-26: 「摔牌 贏牌 扔牌 啥的是不是應該有個音效比較好玩 音效豐富
 * 一些」): a card dealt off the shoe, a card turned, the hand slammed on the felt (a thud, the slap, the chips
 * jumping), the hand tossed away (a limp swish), the heartbeat of a squeeze, chips, a win's golden run, a loss's sigh.
 * On the effect bus (audio.ambience): the effect volume and the mute apply as to every other sound.
 */
import { audio } from './audio';

type Bus = { ctx: AudioContext; out: AudioNode };
const bus = (): Bus | null => { try { return audio.ambience(); } catch { return null; } };

/** White noise, a second of it, shared. */
let noiseBuf: AudioBuffer | null = null;
function noise(ctx: AudioContext): AudioBuffer {
  if (noiseBuf && noiseBuf.sampleRate === ctx.sampleRate) return noiseBuf;
  const b = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return (noiseBuf = b);
}
/** A burst of filtered noise: `type` filter at `f` Hz (sweeping to `f2`), `dur` s, peak `vol`, starting `at` s from now. */
function hiss(b: Bus, at: number, dur: number, vol: number, type: BiquadFilterType, f: number, f2 = f, q = 1) {
  const { ctx, out } = b, t = ctx.currentTime + at;
  const src = ctx.createBufferSource(); src.buffer = noise(ctx);
  const flt = ctx.createBiquadFilter(); flt.type = type; flt.Q.value = q;
  flt.frequency.setValueAtTime(f, t); flt.frequency.exponentialRampToValueAtTime(Math.max(40, f2), t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + Math.min(0.01, dur / 4)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(flt).connect(g).connect(out);
  src.start(t, Math.random() * 0.5); src.stop(t + dur + 0.02);
}
/** A tone: `type` wave from `f` Hz to `f2`, `dur` s, peak `vol`. */
function tone(b: Bus, at: number, dur: number, vol: number, f: number, f2 = f, type: OscillatorType = 'sine') {
  const { ctx, out } = b, t = ctx.currentTime + at;
  const o = ctx.createOscillator(); o.type = type;
  o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(out);
  o.start(t); o.stop(t + dur + 0.02);
}
const play = (fn: (b: Bus) => void) => {
  const b = bus();
  if (!b) return;
  if (b.ctx.state !== 'running') void b.ctx.resume().catch(() => {});
  fn(b);
};

export const casinoSfx = {
  /** A card dealt off the shoe: a 「嗖」 sweeping down, the card landing (the user 2026-11-26: 「應該是嗖嗖的那種」). */
  deal(delay = 0) {
    play(b => {
      hiss(b, delay, 0.2, 0.9, 'bandpass', 5200, 900, 1.6);
      hiss(b, delay + 0.02, 0.16, 0.35, 'highpass', 6000, 2500);
      hiss(b, delay + 0.18, 0.05, 0.45, 'bandpass', 1600, 1200, 1);
    });
  },
  /** A card turned over. */
  flip(delay = 0) { play(b => { hiss(b, delay, 0.05, 0.3, 'highpass', 2800, 5000); tone(b, delay, 0.04, 0.05, 900, 500, 'triangle'); }); },
  /** The hand slammed on the felt: the thud, the slap, the chips jumping. */
  slam(delay = 0) {
    play(b => {
      tone(b, delay, 0.22, 0.6, 120, 45); tone(b, delay, 0.12, 0.35, 220, 80, 'triangle');
      hiss(b, delay, 0.09, 0.55, 'bandpass', 1800, 900, 0.8);
      for (let i = 0; i < 6; i++) tone(b, delay + 0.06 + i * 0.035 + Math.random() * 0.02, 0.07, 0.08, 2600 + Math.random() * 1600, 2400, 'triangle');
    });
  },
  /** The hand tossed away: a limp swish and a soft landing. */
  toss(delay = 0) { play(b => { hiss(b, delay, 0.42, 0.16, 'bandpass', 900, 3200, 0.7); hiss(b, delay + 0.38, 0.08, 0.12, 'lowpass', 700); tone(b, delay + 0.05, 0.5, 0.05, 330, 180, 'sine'); }); },
  /** A squeeze: a heartbeat, quicker and quicker, `ms` long. */
  squeeze(ms = 1600) { play(b => { const n = Math.max(2, Math.round(ms / 380)); for (let i = 0; i < n; i++) { const t = (ms / 1000) * (1 - Math.pow(0.82, i + 1)) / (1 - Math.pow(0.82, n)); tone(b, t, 0.12, 0.32, 70, 45); tone(b, t + 0.11, 0.1, 0.2, 62, 42); } }); },
  /** Chips on the felt. */
  chips(delay = 0, n = 7) { play(b => { for (let i = 0; i < n; i++) tone(b, delay + i * 0.045 + Math.random() * 0.03, 0.09, 0.1, 2200 + Math.random() * 2200, 2000, 'triangle'); }); },
  /** A win: a golden run up and a shimmer; `big` a fuller one. */
  win(big = false) {
    play(b => {
      const notes = big ? [523, 659, 784, 1047, 1319, 1568, 2093] : [659, 784, 1047, 1319];
      notes.forEach((f, i) => { tone(b, i * 0.07, 0.35, 0.16, f, f, 'triangle'); tone(b, i * 0.07, 0.25, 0.05, f * 2, f * 2, 'sine'); });
      for (let i = 0; i < (big ? 14 : 7); i++) tone(b, 0.2 + i * 0.05, 0.12, 0.05, 3000 + Math.random() * 3000, 4000, 'sine');
      if (big) { tone(b, 0.5, 0.9, 0.12, 262, 262, 'triangle'); tone(b, 0.5, 0.9, 0.1, 392, 392, 'triangle'); tone(b, 0.5, 0.9, 0.1, 523, 523, 'triangle'); }
    });
  },
  /** A loss: a sigh down. */
  lose() { play(b => { tone(b, 0, 0.35, 0.12, 392, 300, 'triangle'); tone(b, 0.3, 0.6, 0.12, 330, 200, 'triangle'); hiss(b, 0.05, 0.6, 0.04, 'lowpass', 800, 300); }); },
};
