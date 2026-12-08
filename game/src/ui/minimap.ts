/**
 * The small map of the right column (docs/rules/09 §3.5): the board seen from above (never rotated), owned
 * property marks in the owner's colour, every player's head, a white frame on the current actor, and the two
 * rotate buttons. Tapping looks at that spot; tapping it again (or the frame) goes back to following.
 * 重慶 (docs/rules/33 §1): 一層 / 二層 / 三層 buttons top right pick the level the board shows; the small map shows
 * that level too (the ones under it darker, nothing above it).
 * 盛世起航 (the user 2026-12-06: 「小地圖的右上角有一個海上和城區的切換的按鈕」): 城區 / 海上 buttons — at the bottom right, since
 * the chart's top right corner is 南京港 itself — the half on
 * screen lit, each with how many players are on it; the other one asks main.ts to bring that half up (the map and this
 * small map both; under the clouds as the map is).
 */
import { CHARACTERS } from '../core/characters';
import type { Game } from '../core/game';
import { worldSize } from '../core/board';
import type { BoardView } from './board-view';
import type { SpriteBank } from './sprites';

const SIZE = 200;
const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`;

export class Minimap {
  readonly el: HTMLElement;
  private canvas: HTMLCanvasElement;
  private looking: { x: number; y: number } | null = null;
  private heads: HTMLImageElement[] = [];
  /** Canvas pixels per map pixel at 1 dpr (raised for the large map). */
  res = 2;
  /** 重慶: the picture of a level looked at (main.ts), used over `ground`. */
  groundFor: ((level: number) => CanvasImageSource) | null = null;
  private levelBtns: HTMLButtonElement[] = [];
  private halfBtns: HTMLButtonElement[] = [];
  private halves: { sea: boolean; count: () => [number, number] } | null = null;

  /** `ground`: the picture under the marks (the original ground, or the 1× preview of a redrawn style). */
  constructor(readonly game: Game, readonly bank: SpriteBank, readonly view: BoardView, public ground: CanvasImageSource) {
    this.el = document.createElement('div');
    this.el.className = 'mm';
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'mm-canvas';
    // The redrawn Data#517.20/21 came out as letters, so the buttons use plain rotate arrows.
    const arrow = (d: string) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;
    const rot = (by: number, left: number) => {
      const b = document.createElement('button');
      b.className = 'mm-rot';
      b.style.left = `${left}px`;
      b.title = by < 0 ? '地圖向左旋轉' : '地圖向右旋轉';
      b.innerHTML = arrow(by < 0 ? 'M3 12a9 9 0 1 0 3-6.7M3 4v5h5' : 'M21 12a9 9 0 1 1-3-6.7M21 4v5h-5');
      b.onclick = e => { e.stopPropagation(); view.rotate(by); };
      return b;
    };
    this.el.append(this.canvas, rot(-1, 3), rot(1, 28));
    if (game.board.levels) {
      this.levelBtns = ['一層', '二層', '三層'].map((name, i) => {
        const b = document.createElement('button');
        b.className = 'mm-lv';
        b.style.right = `${3 + (2 - i) * 34}px`;
        b.textContent = name;
        b.onclick = e => { e.stopPropagation(); view.showLevel(i + 1); };
        return b;
      });
      this.el.append(...this.levelBtns);
      view.levelListeners.add(() => this.update());
    }
    // 盛世起航 · 航海圖: the clouds open here as on the board (ui/sea-fog.ts); a closed small map stops listening.
    if (view.art.sea) {
      let shown = false;
      const on = () => {
        if (this.el.isConnected) shown = true;
        else if (shown) { view.fogListeners.delete(on); return; }
        this.update();
      };
      view.fogListeners.add(on);
    }
    this.heads = CHARACTERS.map(c => {
      const im = new Image();
      const a = bank.art('Data', 2, c.id);
      if (a) im.src = a.src;
      im.onload = () => this.update();
      return im;
    });
    this.canvas.addEventListener('click', e => {
      const r = this.canvas.getBoundingClientRect();
      const MAP = worldSize(game.board);
      const x = Math.max(220, Math.min(MAP - 220, (e.clientX - r.left) / r.width * MAP));
      const y = Math.max(220, Math.min(MAP - 220, (e.clientY - r.top) / r.height * MAP));
      const near = this.looking && Math.hypot(this.looking.x - x, this.looking.y - y) < 120;
      // Looking elsewhere only while the map may move (a human deciding, 09 §1.4); otherwise the view stays on the actor.
      if (near) { this.looking = null; view.followActor(game.current); }
      else if (view.lookAt(x, y)) this.looking = { x, y };
      this.update();
    });
  }

  update() {
    const dpr = window.devicePixelRatio || 1, px = Math.round(SIZE * this.res * dpr);
    if (this.canvas.width !== px) { this.canvas.width = px; this.canvas.height = px; }
    const ctx = this.canvas.getContext('2d')!, g = this.game, b = g.board, K = SIZE / worldSize(b);
    ctx.setTransform(px / SIZE, 0, 0, px / SIZE, 0, 0);
    ctx.imageSmoothingQuality = 'high';
    // 重慶: only the level looked at (and what is under it); marks and heads above it left out, under it faded.
    const lv = b.levels, seen = lv ? this.view.levelShown || this.view.viewLevel() : 0;
    for (const [i, btn] of this.levelBtns.entries()) btn.classList.toggle('on', i + 1 === seen);
    if (this.halves) { const n = this.halves.count(), off = !n[0] && this.halves.sea; for (const [i, btn] of this.halfBtns.entries()) { btn.hidden = off; const c = btn.lastElementChild!, s = n[i] ? String(n[i]) : ''; if (c.textContent !== s) c.textContent = s; } }
    const levelOf = (ref: number) => !lv ? 0 : ref > 6000 ? lv.companies[ref - 6001] : ref > 4000 ? lv.facilities[ref - 4001] : ref > 2000 ? lv.lands[ref - 2001] : lv.ramp.includes(ref) ? 1 : lv.node[ref - 1] ?? 1;
    const shade = (ref: number) => { const k = levelOf(ref); ctx.globalAlpha = !lv || k === seen ? 1 : k < seen ? 0.45 : 0; return ctx.globalAlpha > 0; };
    ctx.drawImage(seen && this.groundFor ? this.groundFor(seen) : this.ground, 0, 0, SIZE, SIZE);
    // Owned property in the owner's colour, drawn as the plot itself: a lot is a 48 px square (big plots of
    // facilities and companies 96 px) turned to face its road, like the outlines in the ground picture.
    const mark = (ref: number, x: number, y: number, owner: number, big: boolean) => {
      const p = g.players[owner - 1];
      if (!p || !shade(ref)) return;
      // The plot faces the road squares that belong to it (as the map compiler draws the outlines).
      const own = b.nodes.filter(n => n.ref === ref);
      let tx = 0, ty = 0;
      if (own.length) { for (const n of own) { tx += n.x; ty += n.y; } tx /= own.length; ty /= own.length; }
      else { let d = Infinity; for (const n of b.nodes) { const e = Math.hypot(n.x - x, n.y - y); if (e < d) { d = e; tx = n.x; ty = n.y; } } }
      const side = (big ? 86 : 44) * K, angle = Math.atan2(y - ty, x - tx);
      ctx.save();
      ctx.translate(x * K, y * K); ctx.rotate(angle);
      ctx.fillStyle = hex(CHARACTERS[p.character].color);
      ctx.strokeStyle = 'rgba(255, 255, 255, .9)';
      ctx.lineWidth = 0.5;
      ctx.fillRect(-side / 2, -side / 2, side, side);
      ctx.strokeRect(-side / 2, -side / 2, side, side);
      ctx.restore();
    };
    for (const l of b.lands) if (l.owner) mark(l.id + 2000, l.x, l.y, l.owner, false);
    // (heldBy: 盛世起航's villages — whose 村長 it is, core/shengshi-voyage.ts seaView; the user 2026-12-08: 「地圖上村子被誰
    // 佔領了，應該地塊顯示對應的顏色」)
    for (const f of b.facilities) if (f.heldBy || f.owner) mark(f.id + 4000, f.x, f.y, f.heldBy || f.owner, true);
    for (const c of b.companies) if (c.controller) mark(c.id + 6000, c.x, c.y, c.controller, true);
    this.view.seaFog?.drawMini(ctx, K);
    // Players' heads.
    for (const p of g.players) {
      if (!p.placed || p.bankrupt || g.offRoad(p)) continue;
      const n = g.node(p.node);
      if (!n) continue; // 大富豪模式: still on another city's square (summoned, arriving)
      if (!shade(p.node)) continue;
      const cx = n.x * K, cy = n.y * K, r = 7;
      ctx.save();
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.closePath();
      ctx.fillStyle = hex(CHARACTERS[p.character].color); ctx.fill();
      ctx.clip();
      const im = this.heads[p.character];
      if (im.complete && im.naturalWidth) ctx.drawImage(im, cx - r + 1, cy - r + 1, r * 2 - 2, r * 2 - 2);
      ctx.restore();
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.strokeStyle = hex(CHARACTERS[p.character].color); ctx.lineWidth = 1.6; ctx.stroke();
    }
    ctx.globalAlpha = 1;
    // The current actor: a white 30×30 frame; the spot being looked at: red.
    const cur = g.isPlayerId(g.current) ? g.players[g.current] : null;
    const curNode = cur?.placed ? g.node(cur.node) : undefined;
    if (curNode) {
      const n = curNode;
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.2;
      ctx.strokeRect(n.x * K - 15, n.y * K - 15, 30, 30);
    }
    if (this.looking) {
      ctx.strokeStyle = '#ff2020'; ctx.lineWidth = 1.2;
      ctx.strokeRect(this.looking.x * K - 15, this.looking.y * K - 15, 30, 30);
    }
  }

  /**
   * 盛世起航's two halves: `sea` the one on screen, `count` the players in the city and at sea, `pick` the other one asked for.
   */
  setHalves(h: { sea: boolean; count: () => [number, number]; pick: (sea: boolean) => void }) {
    this.halves = h;
    this.halfBtns = ['城區', '海上'].map((name, i) => {
      const b = document.createElement('button');
      b.className = 'mm-lv mm-half';
      b.style.right = `${3 + (1 - i) * 46}px`;
      b.innerHTML = `${name}<i></i>`;
      b.classList.toggle('on', h.sea === (i === 1));
      b.onclick = e => { e.stopPropagation(); if (h.sea !== (i === 1)) h.pick(i === 1); };
      return b;
    });
    this.el.append(...this.halfBtns);
    this.update();
  }

  /** The camera went back to following (a new turn). */
  reset() { this.looking = null; this.update(); }
}
