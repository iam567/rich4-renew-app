/**
 * 盛世起航 · 航海圖's clouds (the user 2026-11-30: the whole sea chart starts under clouds, cleared where you sail; shared —
 * 「別人開過的地方也能看到，大家一盤棋」). A first look (the user 2026-12-02: 「被雲層覆蓋然後一點點解鎖的效果我看下」):
 * the board view keeps the explored area itself (round every ship, a ragged patch about 5 squares across), not yet the game's rules or its save.
 *
 * The clouds lie on the board like the ground (drawn under the board's own affine transform), a little past its edges so
 * the open sea round the chart is covered too. A coarse grid in world pixels says how clear each spot is (0 cloud, 1 open);
 * a cell opens over about half a second, each at its own pace (fast enough that a sailing ship is never under its own clouds) (a fixed noise), so a cleared hole frays open bit by bit
 * rather than as a hard disc. Every frame the grid's alpha masks a drifting cloud texture on a small canvas, drawn
 * stretched over the board.
 */

const CELL = 24;          // world px per grid cell (a square is ~48)
const TEX = 256;          // the cloud texture, tileable
const PX = 6;             // world px per fog-canvas pixel
// Cleared round a ship, world px: a patch about 5 squares across, roundish with an outline of its own (the user 2026-12-08:
// 「人物移動的時候 雲霧散開的範圍大一些 4*4 隨機圓形不規則格子的散開吧」, then 「再大點吧 5*5隨機圓吧」; before that a circle
// 3 squares across, 2026-12-02).
const OPEN_R = 2.5 * 48;
const WOBBLE = 0.3;       // how far the outline swings in and out of OPEN_R (a share of it)
const SOFT = 0.6 * 48;    // the edge's soft band past OPEN_R

/** A tileable fractal value noise, 0..1. */
function noise(n: number, octaves: number, seed: number): Float32Array {
  const out = new Float32Array(n * n);
  let amp = 1, total = 0;
  let s = seed;
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  for (let o = 0; o < octaves; o++) {
    const g = 4 << o, v = new Float32Array(g * g);
    for (let i = 0; i < v.length; i++) v[i] = rnd();
    for (let y = 0; y < n; y++) {
      const fy = y / n * g, y0 = Math.floor(fy), ty = fy - y0, sy = ty * ty * (3 - 2 * ty);
      for (let x = 0; x < n; x++) {
        const fx = x / n * g, x0 = Math.floor(fx), tx = fx - x0, sx = tx * tx * (3 - 2 * tx);
        const x1 = (x0 + 1) % g, y1 = (y0 + 1) % g;
        const a = v[y0 * g + x0], b = v[y0 * g + x1], c = v[y1 * g + x0], d = v[y1 * g + x1];
        out[y * n + x] += amp * ((a + (b - a) * sx) + ((c + (d - c) * sx) - (a + (b - a) * sx)) * sy);
      }
    }
    total += amp; amp *= 0.55;
  }
  for (let i = 0; i < out.length; i++) out[i] /= total;
  return out;
}

/** The cloud picture: billows lit from the top left — white tops, blue-grey hollows — all but opaque. */
function cloudTexture(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = TEX;
  const x = c.getContext('2d')!, im = x.createImageData(TEX, TEX), h = noise(TEX, 5, 7);
  for (let y = 0; y < TEX; y++) for (let xx = 0; xx < TEX; xx++) {
    const i = y * TEX + xx, j = ((y + 3) % TEX) * TEX + (xx + 3) % TEX;
    const v = Math.min(1, Math.max(0, (h[i] - 0.28) / 0.46));           // how high the billow
    const lit = Math.min(1, Math.max(-1, (h[i] - h[j]) * 14));          // its slope to the light
    const t = Math.min(1, Math.max(0, 0.35 + 0.6 * v + 0.35 * lit));
    im.data[i * 4] = Math.round(132 + 123 * t);
    im.data[i * 4 + 1] = Math.round(150 + 105 * t);
    im.data[i * 4 + 2] = Math.round(186 + 69 * t);
    im.data[i * 4 + 3] = 255;
  }
  x.putImageData(im, 0, 0);
  return c;
}

/** A static billow density in world space for the clouds' edges (tiles every DENS_TILE world px). */
const DENS = 128, DENS_TILE = 900;

export class SeaFog {
  private readonly n: number;          // grid cells a side
  private readonly lo: number;         // world px of the grid's first cell (negative: past the board's edge)
  private readonly open: Float32Array; // 0..1 shown
  private readonly want: Float32Array; // 0..1 explored (only ever grows)
  private readonly pace: Float32Array; // each cell's own speed and threshold
  private readonly dens: Float32Array; // the billows' density, for the edges
  private readonly mask: HTMLCanvasElement;
  private readonly maskData: ImageData;
  private readonly canvas: HTMLCanvasElement;
  private readonly tex: HTMLCanvasElement;
  private last = 0;
  private moving = true;

  constructor(size: number) {
    const pad = size * 0.5;
    this.lo = -pad;
    this.n = Math.ceil((size + 2 * pad) / CELL);
    const nn = this.n * this.n;
    this.open = new Float32Array(nn);
    this.want = new Float32Array(nn);
    const p = noise(64, 3, 1234);
    this.pace = new Float32Array(nn);
    for (let i = 0; i < nn; i++) this.pace[i] = p[((i / this.n | 0) % 64) * 64 + (i % this.n) % 64];
    this.mask = document.createElement('canvas');
    this.mask.width = this.mask.height = this.n * 2;
    this.maskData = this.mask.getContext('2d')!.createImageData(this.n * 2, this.n * 2);
    this.dens = noise(DENS, 4, 4321);
    this.canvas = document.createElement('canvas');
    this.canvas.width = this.canvas.height = Math.ceil(this.n * CELL / PX);
    this.tex = cloudTexture();
  }

  /** Still opening somewhere (the small map redraws meanwhile). */
  get busy() { return this.moving; }

  /** The same clouds on the small map (minimap.ts): `k` its pixels per world pixel; the last frame's picture. */
  drawMini(ctx: CanvasRenderingContext2D, k: number) {
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.canvas, this.lo * k, this.lo * k, this.n * CELL * k, this.n * CELL * k);
    ctx.restore();
  }

  /** Whether a world point is out of the clouds (what is under them says nothing when tapped). */
  shown(x: number, y: number): boolean {
    const col = Math.floor((x - this.lo) / CELL), row = Math.floor((y - this.lo) / CELL);
    return col >= 0 && row >= 0 && col < this.n && row < this.n && this.want[row * this.n + col] > 0.5;
  }

  /** Clears the clouds round a world point (a ship), for good. */
  explore(x: number, y: number, r = OPEN_R) {
    const n = this.n, R = r + SOFT, far = R * (1 + WOBBLE) + 18;
    // the patch's own outline: two waves round it, fixed for the square the point lies on (a ship sailing on clears a
    // different shape at every square, the same one whenever the chart is drawn again)
    const q = Math.imul(Math.floor(x / 48) + 9973, 73856093) ^ Math.imul(Math.floor(y / 48) + 7919, 19349663);
    const ph1 = (q >>> 0) % 628 / 100, ph2 = ((q >>> 10) >>> 0) % 628 / 100, lobes = 2 + ((q >>> 20) & 1);
    const c0 = Math.max(0, Math.floor((x - far - this.lo) / CELL)), c1 = Math.min(n - 1, Math.ceil((x + far - this.lo) / CELL));
    const r0 = Math.max(0, Math.floor((y - far - this.lo) / CELL)), r1 = Math.min(n - 1, Math.ceil((y + far - this.lo) / CELL));
    for (let row = r0; row <= r1; row++) for (let col = c0; col <= c1; col++) {
      const cx = this.lo + (col + 0.5) * CELL, cy = this.lo + (row + 0.5) * CELL, i = row * n + col;
      // Round (the user 2026-12-02: 「最好是圓形」), lying on the board like the pads' ovals.
      const d = Math.hypot(cx - x, cy - y), ang = Math.atan2(cy - y, cx - x);
      const reach = R * (1 + WOBBLE * (0.62 * Math.sin(lobes * ang + ph1) + 0.38 * Math.sin((lobes + 3) * ang + ph2)));
      // A ragged edge: each cell's own noise pushes it in or out by up to a square.
      const v = Math.min(1, Math.max(0, (reach - d + (this.pace[i] - 0.5) * 36) / SOFT));
      if (v > this.want[i]) { this.want[i] = v; this.moving = true; }
    }
  }

  /** Draws the clouds; the context's transform must map world px to the canvas (BoardView.draw's ground transform). */
  draw(ctx: CanvasRenderingContext2D, now: number) {
    const dt = Math.min(0.1, this.last ? (now - this.last) / 1000 : 0);
    this.last = now;
    if (this.moving) {
      let still = true;
      for (let i = 0; i < this.open.length; i++) {
        const w = this.want[i];
        if (this.open[i] < w) {
          this.open[i] = Math.min(w, this.open[i] + dt * (2 + 1.6 * this.pace[i]));   // about half a second (a step takes a quarter), each cell at its own pace
          if (this.open[i] < w) still = false;
        }
      }
      // The mask at half a cell: the cloud's thickness (1 - open, smoothed) against the billows' density, so an edge
      // is a row of puffs, not a smooth fade.
      const n = this.n, m = n * 2, d = this.maskData.data, op = this.open, dn = this.dens, k = DENS / DENS_TILE * CELL / 2;
      for (let py = 0; py < m; py++) {
        const gy = Math.min(n - 1.001, Math.max(0, py / 2 - 0.25)), y0 = gy | 0, ty = gy - y0;
        const dy = ((Math.floor(py * k) % DENS) + DENS) % DENS;
        for (let px = 0; px < m; px++) {
          const gx = Math.min(n - 1.001, Math.max(0, px / 2 - 0.25)), x0 = gx | 0, tx = gx - x0, i = y0 * n + x0;
          const o = (op[i] * (1 - tx) + op[i + 1] * tx) * (1 - ty) + (op[i + n] * (1 - tx) + op[i + n + 1] * tx) * ty;
          const t = (1 - o) * 1.6 - 0.5 + (dn[dy * DENS + ((Math.floor(px * k) % DENS) + DENS) % DENS] - 0.5) * 0.9;
          d[(py * m + px) * 4 + 3] = t <= 0 ? 0 : t >= 0.45 ? 255 : Math.round(t / 0.45 * 255);
        }
      }
      this.mask.getContext('2d')!.putImageData(this.maskData, 0, 0);
      this.moving = !still;
    }
    // The clouds drift slowly; the mask cuts them.
    const c = this.canvas, x = c.getContext('2d')!, W = c.width;
    x.globalCompositeOperation = 'source-over';
    x.clearRect(0, 0, W, W);
    const scale = 1.3, ox = (now / 1000 * 3) % (TEX * scale), oy = (now / 1000 * 1.2) % (TEX * scale);
    const pat = x.createPattern(this.tex, 'repeat')!;
    pat.setTransform(new DOMMatrix([scale, 0, 0, scale, ox, oy]));
    x.fillStyle = pat;
    x.fillRect(0, 0, W, W);
    x.globalCompositeOperation = 'destination-in';
    x.imageSmoothingEnabled = true;
    x.imageSmoothingQuality = 'high';
    x.drawImage(this.mask, 0, 0, W, W);
    x.globalCompositeOperation = 'source-over';
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(c, this.lo, this.lo, this.n * CELL, this.n * CELL);
    ctx.restore();
  }
}
