/**
 * The roulette wheel of 大富翁城's 輪盤 squares, drawn as a real one (the user 2026-11-26: 「輪盤最好也重做，最後小球落在哪裡
 * 的場景做一下放大特效顯示。感覺特別激動人心」): a polished wooden bowl with its ball track and silver deflectors, the
 * rotor's 37 pockets in the exact European order (lacquered red / black / green, metal frets, gold numbers), the
 * wooden cone and the gold turret, a static light over it all.
 *
 * The spin is animated frame by frame: the rotor turns one way and slows, the ball runs the other way round the track,
 * drops, bounces over the deflectors and the frets (a click each pocket), and falls into the pocket of the number
 * the game drew. With `drama` the camera closes in on the ball as it drops (everything else dims), follows it in slow
 * motion to the pocket, and the number bursts out in gold.
 */
import * as C from '../../core/modules/casino';
import { audio, Sfx } from '../audio';

const PER = 360 / 37;
const RAD = Math.PI / 180;
/** Radii in the drawing's units (viewBox 400): the track, the number ring, the pockets, the cone. */
const R_TRACK = 166, R_NUM_OUT = 150, R_NUM_IN = 126, R_POCKET_IN = 102, R_CONE = 100;

function sector(cx: number, a0: number, a1: number, r0: number, r1: number): string {
  const p = (a: number, r: number) => `${(cx + r * Math.cos(a * RAD)).toFixed(2)},${(cx + r * Math.sin(a * RAD)).toFixed(2)}`;
  return `M${p(a0, r0)} L${p(a0, r1)} A${r1},${r1} 0 0 1 ${p(a1, r1)} L${p(a1, r0)} A${r0},${r0} 0 0 0 ${p(a0, r0)}Z`;
}

/** The rotor (turns): number ring, pockets, frets, cone. Pocket i is centred at −90° + i·PER before turning. */
function rotorSvg(): string {
  const c = 200, out: string[] = [];
  C.WHEEL.forEach((n, i) => {
    const a0 = -90 + i * PER - PER / 2, a1 = a0 + PER, am = a0 + PER / 2;
    const col = n === 0 ? 'g' : C.RED.has(n) ? 'r' : 'b';
    out.push(`<path class="rw-num ${col}" d="${sector(c, a0, a1, R_NUM_IN, R_NUM_OUT)}"/>`);
    out.push(`<path class="rw-pocket ${col}" d="${sector(c, a0, a1, R_POCKET_IN, R_NUM_IN)}"/>`);
    const tx = c + 138 * Math.cos(am * RAD), ty = c + 138 * Math.sin(am * RAD);
    out.push(`<text x="${tx.toFixed(1)}" y="${ty.toFixed(1)}" transform="rotate(${am + 90} ${tx.toFixed(1)} ${ty.toFixed(1)})">${n}</text>`);
  });
  // the frets between the pockets, and the dividers of the number ring
  for (let i = 0; i < 37; i++) {
    const a = (-90 + i * PER - PER / 2) * RAD;
    const l = (r0: number, r1: number) => `M${(c + r0 * Math.cos(a)).toFixed(2)},${(c + r0 * Math.sin(a)).toFixed(2)} L${(c + r1 * Math.cos(a)).toFixed(2)},${(c + r1 * Math.sin(a)).toFixed(2)}`;
    out.push(`<path class="rw-fret" d="${l(R_POCKET_IN - 1, R_NUM_IN + 1)}"/><path class="rw-div" d="${l(R_NUM_IN, R_NUM_OUT)}"/>`);
  }
  return `<svg class="rw-rotor-svg" viewBox="0 0 400 400"><defs>
      <radialGradient id="rw-wood" cx="200" cy="200" r="100" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#8a4d22"/><stop offset=".55" stop-color="#5e2f12"/><stop offset="1" stop-color="#3a1a08"/></radialGradient>
      <radialGradient id="rw-pdepth" cx="200" cy="200" r="126" gradientUnits="userSpaceOnUse"><stop offset=".8" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".55"/></radialGradient>
      <linearGradient id="rw-gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff2c0"/><stop offset=".45" stop-color="#d9a940"/><stop offset="1" stop-color="#8a5a12"/></linearGradient>
    </defs>
    <circle cx="200" cy="200" r="${R_NUM_OUT + 2}" fill="#1a0e06"/>
    ${out.join('')}
    <circle cx="200" cy="200" r="${R_NUM_IN}" fill="url(#rw-pdepth)" pointer-events="none"/>
    <circle cx="200" cy="200" r="${R_CONE}" fill="url(#rw-wood)"/>
    ${[88, 74, 60].map(r => `<circle cx="200" cy="200" r="${r}" fill="none" stroke="rgba(0,0,0,.18)" stroke-width="1"/>`).join('')}
    ${[0, 90, 180, 270].map(a => `<path d="M200,200 L${(200 + 96 * Math.cos(a * RAD)).toFixed(1)},${(200 + 96 * Math.sin(a * RAD)).toFixed(1)}" stroke="url(#rw-gold)" stroke-width="3.2" stroke-linecap="round"/>`).join('')}
    <circle cx="200" cy="200" r="${R_NUM_OUT}" fill="none" stroke="url(#rw-gold)" stroke-width="3"/>
    <circle cx="200" cy="200" r="${R_NUM_IN}" fill="none" stroke="url(#rw-gold)" stroke-width="1.6"/>
    <circle cx="200" cy="200" r="${R_POCKET_IN}" fill="none" stroke="url(#rw-gold)" stroke-width="3"/>
    <path class="rw-win" d=""/>
  </svg>`;
}

/** The bowl (still): the wooden rim, the polished ball track, eight silver deflectors. */
function bowlSvg(): string {
  const dia = [0, 1, 2, 3, 4, 5, 6, 7].map(k => {
    const a = (k * 45 + 22.5) * RAD, x = 200 + 160 * Math.cos(a), y = 200 + 160 * Math.sin(a), rot = k * 45 + 22.5;
    return `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${rot})"><path d="M-9,0 L0,-4.2 L9,0 L0,4.2Z" fill="url(#rw-silver)" stroke="#555" stroke-width=".6"/></g>`;
  }).join('');
  return `<svg class="rw-bowl-svg" viewBox="0 0 400 400"><defs>
      <radialGradient id="rw-rim" cx="200" cy="200" r="200" gradientUnits="userSpaceOnUse"><stop offset=".86" stop-color="#5a2c10"/><stop offset=".93" stop-color="#7a4018"/><stop offset="1" stop-color="#2a1004"/></radialGradient>
      <radialGradient id="rw-track" cx="200" cy="200" r="180" gradientUnits="userSpaceOnUse"><stop offset=".83" stop-color="#2a1608"/><stop offset=".9" stop-color="#9a6a3a"/><stop offset=".96" stop-color="#6a3c18"/><stop offset="1" stop-color="#2a1206"/></radialGradient>
      <linearGradient id="rw-silver" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset=".5" stop-color="#b8bcc4"/><stop offset="1" stop-color="#5a5e66"/></linearGradient>
      <linearGradient id="rw-goldb" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff2c0"/><stop offset=".45" stop-color="#d9a940"/><stop offset="1" stop-color="#8a5a12"/></linearGradient>
    </defs>
    <circle cx="200" cy="200" r="199" fill="url(#rw-rim)"/>
    <circle cx="200" cy="200" r="197" fill="none" stroke="url(#rw-goldb)" stroke-width="3"/>
    <circle cx="200" cy="200" r="180" fill="url(#rw-track)"/>
    <circle cx="200" cy="200" r="180" fill="none" stroke="url(#rw-goldb)" stroke-width="2"/>
    ${dia}
  </svg>`;
}

export interface SpinOpts { ms: number; drama: boolean; stage?: HTMLElement; root?: HTMLElement }

export class RouletteWheel {
  /** The rotor's turn (degrees, clockwise). */
  rot = 0;
  /** The ball: angle (degrees from +x, clockwise) and radius (drawing units); null: not on the wheel. */
  ball: { a: number; r: number } | null = null;
  hit = -1;
  private box: HTMLElement | null = null;
  private cam: HTMLElement | null = null;
  private rotor: HTMLElement | null = null;
  private ballEl: HTMLElement | null = null;
  private camState = { s: 1, x: 0, y: 0 };
  closed = false;

  html(): string {
    return `<div class="rw"><div class="rw-cam"><div class="rw-bowl">${bowlSvg()}</div><div class="rw-rotor">${rotorSvg()}<i class="rw-turret"></i></div>
      <div class="rw-light"></div><i class="rw-ball"></i></div></div>`;
  }
  /** Puts the wheel into `box` (again after a redraw), as it stands now. */
  mount(box: HTMLElement) {
    box.innerHTML = this.html();
    this.box = box;
    this.cam = box.querySelector('.rw-cam');
    this.rotor = box.querySelector('.rw-rotor');
    this.ballEl = box.querySelector('.rw-ball');
    if (this.hit >= 0) this.markWin(this.hit);
    this.apply();
  }
  private get unit() { return (this.box?.offsetWidth ?? 300) / 400; }
  private apply() {
    if (this.rotor) this.rotor.style.transform = `rotate(${this.rot}deg)`;
    if (this.ballEl) {
      if (!this.ball) this.ballEl.style.display = 'none';
      else {
        const u = this.unit, x = (200 + this.ball.r * Math.cos(this.ball.a * RAD)) * u, y = (200 + this.ball.r * Math.sin(this.ball.a * RAD)) * u;
        this.ballEl.style.display = '';
        this.ballEl.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      }
    }
    if (this.cam) {
      const { s, x, y } = this.camState;
      this.cam.style.transform = s === 1 && !x && !y ? '' : `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) scale(${s.toFixed(3)})`;
    }
  }
  private markWin(n: number) {
    const path = this.box?.querySelector('.rw-win');
    const i = C.WHEEL.indexOf(n), a0 = -90 + i * PER - PER / 2;
    path?.setAttribute('d', sector(200, a0, a0 + PER, R_POCKET_IN, R_NUM_OUT));
    this.box?.querySelector('.rw')?.classList.add('won');
  }
  reset() { this.hit = -1; this.box?.querySelector('.rw')?.classList.remove('won'); this.box?.querySelector('.rw-win')?.setAttribute('d', ''); }

  /**
   * Spins to pocket `n`. The rotor slows over the whole time; the ball runs the other way, leaves the track at 40%,
   * bounces in, and lands at 62% in the pocket of `n`, riding it to the stop. `drama`: the camera follows the ball
   * in from 48% (the rest dims through `root.focus`), slow-motion to the stop.
   */
  spin(n: number, o: SpinOpts): Promise<void> {
    this.reset();
    const T = o.ms, TL = T * 0.62, TD = T * 0.4;
    const startRot = this.rot % 360, turn = 360 * (o.drama ? 3.2 : 2.4) + Math.random() * 90;
    const idx = C.WHEEL.indexOf(n);
    const ease = (u: number) => 1 - (1 - u) ** 3;
    const rotAt = (t: number) => startRot + turn * ease(Math.min(1, t / T));
    const landA = -90 + idx * PER + rotAt(TL);
    const B = 360 * (o.drama ? 7 : 5);
    const u = this.unit;
    // where the ball should sit when the camera is in: the stage's centre, in the box's own pixels
    let target = { x: 200 * u, y: 200 * u };
    if (o.drama && this.box && o.stage) {
      const br = this.box.getBoundingClientRect(), sr = o.stage.getBoundingClientRect(), k = br.width / (this.box.offsetWidth || 1);
      target = { x: (sr.x + sr.width / 2 - br.x) / k, y: (sr.y + sr.height * 0.66 - br.y) / k };
    }
    let lastPocket = -1, lastClick = 0;
    const t0 = performance.now();
    return new Promise<void>(done => {
      const frame = () => {
        if (this.closed) { done(); return; }
        const t = Math.min(T, performance.now() - t0);
        this.rot = rotAt(t);
        let a: number, r: number;
        if (t < TL) {
          a = landA + B * (1 - t / TL) ** 2;
          if (t < TD) r = R_TRACK;
          else {
            const e = (t - TD) / (TL - TD);
            // spiralling in: hops off the deflectors and over the frets, smaller and smaller
            r = R_TRACK + (R_POCKET_IN + 10 - R_TRACK) * e + Math.abs(Math.sin(e * Math.PI * 6)) * (1 - e) * 14;
            a += Math.sin(e * Math.PI * 9) * (1 - e) * 7;
          }
        } else {
          const e = (t - TL) / 300;
          a = -90 + idx * PER + this.rot;
          r = R_POCKET_IN + 12 + Math.abs(Math.sin(e * Math.PI)) * 7 * Math.exp(-e * 1.4);
        }
        this.ball = { a, r };
        // a click as the ball passes each pocket once it is down among them
        if (t > TD) {
          const rel = Math.floor((((a - this.rot + 90 + PER / 2) % 360) + 360) % 360 / PER);
          if (rel !== lastPocket && t - lastClick > 55) { if (lastPocket >= 0) audio.ui('click'); lastPocket = rel; lastClick = t; }
        }
        if (o.drama) {
          // the camera: in from 48% to 64%, then following the ball to the end
          const z = Math.max(0, Math.min(1, (t - T * 0.48) / (T * 0.16))), k = z * z * (3 - 2 * z);
          const s = 1 + 1.6 * k;
          const bx = (200 + r * Math.cos(a * RAD)) * u, by = (200 + r * Math.sin(a * RAD)) * u;
          const tx = bx + (target.x - bx) * k, ty = by + (target.y - by) * k;
          this.camState = { s, x: tx - s * bx, y: ty - s * by };
          o.root?.classList.toggle('focus', k > 0.05);
        }
        this.apply();
        if (t < T) requestAnimationFrame(frame);
        else { this.hit = n; this.markWin(n); done(); }
      };
      requestAnimationFrame(frame);
    });
  }
  /** The camera back out (after the reveal). */
  async zoomOut(ms = 600, root?: HTMLElement) {
    const from = { ...this.camState }, t0 = performance.now();
    root?.classList.remove('focus');
    await new Promise<void>(done => {
      const f = () => {
        const e = Math.min(1, (performance.now() - t0) / ms), k = e * e * (3 - 2 * e);
        this.camState = { s: from.s + (1 - from.s) * k, x: from.x * (1 - k), y: from.y * (1 - k) };
        this.apply();
        if (e < 1 && !this.closed) requestAnimationFrame(f); else done();
      };
      requestAnimationFrame(f);
    });
  }
}

/** The number bursting out in gold over the zoomed wheel (removed by the caller). */
export function revealHtml(n: number): string {
  const col = n === 0 ? 'g' : C.RED.has(n) ? 'r' : 'b';
  const word = n === 0 ? '零' : `${C.RED.has(n) ? '紅' : '黑'}・${n % 2 ? '單' : '雙'}・${n <= 18 ? '小' : '大'}`;
  return `<div class="rw-reveal"><i class="rw-rays"></i>${Array.from({ length: 14 }, (_, k) => `<i class="rw-spark" style="--k:${k}"></i>`).join('')}
    <div class="rw-big ${col}"><b>${n}</b></div><div class="rw-word">${word}</div></div>`;
}
export function revealSound() { audio.sfx(Sfx.auctionHammer); }
