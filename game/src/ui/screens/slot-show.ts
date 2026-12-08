/**
 * 大富翁城's 拉霸機 on screen (the user 2026-11-26: 「用大富翁4的素材做一個拉霸」「中獎動畫一定要炫 花樣要多」): the
 * cabinet (casino_room.py slot-cabinet.webp) with five reels of the game's own people — 大財神 the WILD (his eight
 * turning frames: he spins round when he wins), the characters' faces (laughing, then star-eyed on a win), 小財神 in
 * his ingot as the 元寶 with its prize, the 寶箱, the golden die and the red 7.
 *
 * A spin: the reels fall and stop one by one, bouncing; two 金骰子 or two 寶箱 down make the rest spin longer with a
 * glow (tension); the winning lines are drawn across, the winners dance and the others dim, the win counts up. Then,
 * as the spin set them off: 財神降臨 (he comes down and turns reels WILD), the 免費遊戲 (intro, the games ×2, the
 * total), 聚寶盆 (the 元寶 stay, three re-spins with lamps, the prizes collected one by one, GRAND when full), the
 * 寶箱 (three of twelve opened — tapped by the player, or by themselves), the 集元寶 meter filling and the 福神轉盤.
 * Last the tier of the whole win on the full screen: 大獎 BIG WIN ×10, 巨獎 MEGA ×25, 超級巨獎 SUPER ×50, 頭獎
 * JACKPOT, GRAND — rays, gold letters, the amount rolling up, a rain of 元寶.
 */
import * as S from '../../core/modules/slot5';
import type { SlotSpinShow } from '../../core/casino-rules';
import { ASSETS } from '../assets';
import { audio, Sfx } from '../audio';
import { fmtMoney } from '../finale';
import { esc } from './place-scene';
import './slot-show.css';

const LUX = `${ASSETS}/maps/remake/casino/lux`;
const HD = (res: number, f = 0) => `${ASSETS}/hd/Data/${String(res).padStart(4, '0')}-SPR/frame-${String(f).padStart(3, '0')}.webp`;
const FACE = (c: number, e = 0) => `${ASSETS}/maps/remake/faces/${c}-${e}.webp`;
const CAISHEN = 397, XIAOCAISHEN = 396, FUSHEN = 399, CHEST = 409;
const money = (n: number) => fmtMoney(n, false);
/** (Tests and screenshots: `window.__slotSlow = 5` stretches every pause of the show.) */
const slow = () => Number((window as unknown as { __slotSlow?: number }).__slotSlow) || 1;
const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms * slow()));
const LINE_COLORS = ['#ffd23f', '#ff4d6d', '#4dd2ff', '#7dff6a', '#ff9f1c', '#c77dff', '#ff6ad5', '#5cffc4', '#ffe066', '#6a8dff',
  '#ff7b54', '#a0ff4d', '#4dffea', '#ff4da6', '#ffb84d', '#9dffb0', '#d0a0ff', '#ff8080', '#80c0ff', '#fff080'];

/** The picture of a symbol (the small slot window, and preloading). */
export function symImg(k: number): string {
  if (k === S.WILD) return HD(CAISHEN);
  if (k === S.COIN) return HD(XIAOCAISHEN);
  if (k === S.BONUS) return HD(CHEST);
  if (k === S.SCATTER || k === S.SEVEN) return `${LUX}/sym-${k}.webp`;
  const c = S.SYMBOL_CHAR[k];
  return c !== undefined ? FACE(c, 0) : `${LUX}/sym-${Math.min(8, k)}.webp`;
}
const coinWord = (v: number | string | null | undefined) => (v === null || v === undefined ? '' : typeof v === 'number' ? `×${v}` : String(v));

/** One symbol cell. */
export function symHtml(k: number, coin?: number | string | null): string {
  const tag = k === S.WILD ? '<b class="sx-tag w">WILD</b>' : k === S.BONUS ? '<b class="sx-tag b">BONUS</b>' : k === S.SCATTER ? '<b class="sx-tag s">FREE</b>' : '';
  const c = S.SYMBOL_CHAR[k];
  const img = c !== undefined ? `<img class="sx-face" src="${FACE(c, 0)}" data-c="${c}" alt="">` : `<img class="sx-img" src="${symImg(k)}" alt="">`;
  const coinTag = k === S.COIN ? `<b class="sx-coin${typeof coin === 'string' ? ' named' : ''}">${esc(coinWord(coin))}</b>` : '';
  return `<div class="sx-sym s${k}" data-k="${k}"><i class="sx-tile"></i>${img}${tag}${coinTag}</div>`;
}

export function preloadSlot() {
  const urls = [`${LUX}/slot-cabinet.webp`, ...[0, 1, 2, 3, 4, 5, 6, 7, 8, 10, 11].map(symImg), ...Array.from({ length: 8 }, (_, f) => HD(CAISHEN, f)),
    ...Object.values(S.SYMBOL_CHAR).flatMap(c => [FACE(c, 3), FACE(c, 7)]), HD(FUSHEN)];
  for (const u of urls) { const i = new Image(); i.src = u; }
}

export type Tier = '' | 'big' | 'mega' | 'super' | 'epic' | 'jackpot' | 'grand';
const TIER_TEXT: Record<Exclude<Tier, ''>, [string, string]> = {
  big: ['大獎', 'BIG WIN'], mega: ['巨獎', 'MEGA WIN'], super: ['超級巨獎', 'SUPER WIN'], epic: ['史詩巨獎', 'EPIC WIN'], jackpot: ['頭獎', 'JACKPOT'], grand: ['聚寶盆巨獎', 'GRAND'],
};
/** How many 元寶 fall, and the tier's rank (the bigger, the more of everything). */
const TIER_RANK: Record<Exclude<Tier, ''>, number> = { big: 1, mega: 2, super: 3, epic: 4, jackpot: 5, grand: 6 };
const TIER_RAIN: Record<Exclude<Tier, ''>, number> = { big: 22, mega: 34, super: 48, epic: 64, jackpot: 80, grand: 100 };
/** A tier's name on the 牌局記錄 (BIG WIN …). */
export const tierName = (t: Tier) => (t ? TIER_TEXT[t][1] : '');
/** A spin's win tier: ×10 大獎, ×25 巨獎, ×50 超級巨獎, ×100 史詩巨獎 (the user 2026-11-26: 「更狠的 win」), 頭獎, GRAND. */
export function tierOf(s: Pick<SlotSpinShow, 'win' | 'jackpot' | 'grand'>, stake: number): Tier {
  return s.grand ? 'grand' : s.jackpot ? 'jackpot' : s.win >= stake * 100 ? 'epic' : s.win >= stake * 50 ? 'super' : s.win >= stake * 25 ? 'mega' : s.win >= stake * 10 ? 'big' : '';
}

/**
 * Everyone's screen when someone wins big at a 拉霸機 (the user 2026-11-26: 「全部人的屏幕彈窗口祝賀 xxx 拉霸中 big win
 * 多少錢」): the winner's star-eyed face, the tier, the amount, a burst of 元寶; a tap ends it.
 */
export async function congrats(host: HTMLElement, who: string, character: number, tier: Exclude<Tier, ''>, amount: number, ms = 2800) {
  const [zh, en] = TIER_TEXT[tier];
  const el = document.createElement('div');
  el.className = `sx-congrats t-${tier}`;
  const burst = Array.from({ length: 16 }, (_, k) => `<img class="sx-cg-coin" src="${HD(XIAOCAISHEN, k % 8)}" style="--k:${k}" alt="">`).join('');
  el.innerHTML = `<div class="sx-cg-box"><i class="sx-cg-rays"></i><img class="sx-cg-burst" src="${LUX}/burst-${tier}.webp" alt="" onerror="this.remove()">${burst}<img class="sx-cg-face" src="${FACE(character, 7)}" alt="">
    <div class="sx-cg-text"><small>恭喜 ${esc(who)} 拉霸中</small><img class="sx-cg-emblem" src="${LUX}/emblem-${tier}.webp" alt="" onerror="this.remove()"><b>${zh}</b><em>${en}</em><strong>+${esc(money(amount))}</strong></div></div>`;
  host.append(el);
  audio.sfx(Sfx.fireworks);
  await new Promise<void>(done => {
    const end = () => { clearTimeout(t); el.removeEventListener('pointerdown', end); done(); };
    const t = setTimeout(end, ms);
    el.addEventListener('pointerdown', end);
  });
  el.classList.add('out');
  setTimeout(() => el.remove(), 400);
}

/** The cabinet and everything that happens on it. */
export class SlotShow {
  grid: number[][] = [[3, 7, 4], [5, 2, 6], [8, 0, 3], [4, 6, 1], [7, 3, 10]];
  coins: S.Coins = this.grid.map(c => c.map(() => null));
  points = 0;
  stake = 0;
  /** The lines played (S.linesFor): the rest dark on the window. */
  lines = 20;
  closed = false;
  /** A tap: the rest of a wait at once. */
  private skipNow: (() => void) | null = null;
  el: HTMLElement | null = null;
  /** The whole page (the full-screen moments go there). */
  stage: HTMLElement | null = null;

  /** Draws the cabinet into `box` as it stands (again after a rotation). */
  mount(box: HTMLElement, stage: HTMLElement) {
    this.stage = stage;
    box.innerHTML = `<div class="sx"><div class="sx-art" style="background-image:url('${LUX}/slot-cabinet.webp')"></div>
      <div class="sx-jp">${(['MINI', 'MINOR', 'MAJOR', 'GRAND'] as const).map(n => `<span class="j-${n.toLowerCase()}"><i>${n}</i><b>${esc(money(S.NAMED[n] * (this.stake || 0)))}</b></span>`).join('')}</div>
      <div class="sx-win">${this.grid.map((_, r) => `<div class="sx-reel" data-r="${r}"><div class="sx-strip">${this.colHtml(r)}</div></div>`).join('')}
        <svg class="sx-lines" viewBox="0 0 500 300" preserveAspectRatio="none"></svg></div>
      <div class="sx-panel"><span class="sx-msg"></span><b class="sx-amount"></b></div>
      <div class="sx-meter"><i style="width:${(this.points / S.METER) * 100}%"></i><span>集元寶 ${this.points}/${S.METER}</span><img src="${HD(FUSHEN)}" alt=""></div>
      <div class="sx-fx"></div><button class="sx-skip" type="button">跳過 ▶▶</button></div>`;
    this.el = box.querySelector('.sx');
    this.el!.addEventListener('pointerdown', () => this.skipNow?.());
    this.el!.querySelector<HTMLButtonElement>('.sx-skip')!.onclick = e => { e.stopPropagation(); this.skip(); };
    if (this.skipAll) this.el!.classList.add('skipping');
  }
  private colHtml(r: number) { return this.grid[r].map((k, row) => symHtml(k, this.coins[r]?.[row])).join(''); }
  private q<T extends Element = HTMLElement>(sel: string) { return this.el?.querySelector<T & Element>(sel) as T | null; }

  /** 「跳過」 (the user 2026-11-26: 「大獎動畫可以一鍵跳過」): the rest of this spin's show at once. */
  skipAll = false;
  skip() { this.skipAll = true; this.skipNow?.(); this.el?.classList.add('skipping'); }
  /** A pause of the show (none once skipped). */
  private nap(ms: number) { return this.skipAll ? Promise.resolve() : sleep(ms); }
  /** A wait the player can cut short with a tap (× nothing: the show keeps its own pace). */
  private wait(ms: number) {
    if (this.skipAll) return Promise.resolve();
    return new Promise<void>(done => {
      const t = setTimeout(end, ms * slow());
      const self = this;
      function end() { clearTimeout(t); if (self.skipNow === end) self.skipNow = null; done(); }
      this.skipNow = end;
    });
  }
  private msg(text: string, amount = '') {
    const m = this.q('.sx-msg'), a = this.q('.sx-amount');
    if (m) m.textContent = text;
    if (a) a.textContent = amount;
  }
  private async countUp(el: HTMLElement | null, from: number, to: number, ms: number) {
    if (!el) return;
    if (this.skipAll) { el.textContent = money(to); return; }
    const t0 = performance.now();
    await new Promise<void>(done => {
      const f = () => {
        const e = this.skipAll ? 1 : Math.min(1, (performance.now() - t0) / ms);
        el.textContent = money(Math.round((from + (to - from) * (1 - (1 - e) ** 2)) / 100) * 100);
        if (e < 1 && !this.closed) requestAnimationFrame(f); else { el.textContent = money(to); done(); }
      };
      requestAnimationFrame(f);
    });
  }

  // ---------------------------------------------------------------- the reels

  /**
   * The reels fall to `grid`: each strip runs from the old window through random symbols to the new one, stopping
   * left to right with a bounce; after two scatters (or two 寶箱) the rest run longer with a glow.
   */
  private async spinTo(grid: number[][], coins: S.Coins, ms: number, opts: { wildReels?: number[]; tease?: boolean } = {}) {
    const reels = [...(this.el?.querySelectorAll<HTMLElement>('.sx-reel') ?? [])];
    this.clearWin();
    if (this.skipAll) ms = 120;
    const rnd = (r: number) => S.STRIPS[r][Math.floor(Math.random() * S.STRIPS[r].length)];
    const stops: number[] = [];
    let at = ms * 0.45, scat = 0, bonus = 0;
    for (let r = 0; r < S.REELS; r++) {
      const tense = opts.tease !== false && r >= 2 && (scat >= 2 || (bonus >= 2 && r === 4));
      at += tense ? ms * 1.1 : ms * 0.14;
      stops.push(at);
      scat += grid[r].filter(k => k === S.SCATTER).length;
      if (r % 2 === 0) bonus += grid[r].includes(S.BONUS) ? 1 : 0;
      const n = Math.max(8, Math.round(at / 45));
      const strip = reels[r]?.querySelector<HTMLElement>('.sx-strip');
      if (!strip || !reels[r]) continue;
      const mid = Array.from({ length: n }, () => symHtml(rnd(r)));
      strip.innerHTML = grid[r].map((k, row) => symHtml(k, coins[r][row])).join('') + mid.join('') + this.colHtml(r);
      const total = n + 6;
      strip.style.height = `${(total / 3) * 100}%`;
      strip.style.transition = 'none';
      strip.style.transform = `translateY(${(-(3 + n) / total) * 100}%)`;
      void strip.offsetHeight;
      strip.style.transition = `transform ${at}ms cubic-bezier(.2, .05, .25, 1.06)`;
      strip.style.transform = 'translateY(0)';
      reels[r].classList.add('spin');
      reels[r].classList.toggle('tease', tense);
    }
    audio.sfx(Sfx.slot, true);
    const t0 = performance.now();
    for (let r = 0; r < S.REELS; r++) {
      const left = stops[r] - (performance.now() - t0);
      if (left > 0) await this.nap(left);
      if (this.closed) return;
      const reel = reels[r];
      reel?.classList.remove('spin', 'tease');
      if (opts.wildReels?.includes(r)) reel?.classList.add('wild-reel');
      audio.ui('click');
      if (grid[r].includes(S.SCATTER) || grid[r].includes(S.BONUS)) audio.sfx(Sfx.points);
    }
    audio.stop(Sfx.slot);
    this.grid = grid.map(c => c.slice());
    this.coins = coins.map(c => c.slice());
    for (let r = 0; r < S.REELS; r++) {
      const strip = reels[r]?.querySelector<HTMLElement>('.sx-strip');
      if (!strip) continue;
      strip.style.transition = 'none'; strip.style.transform = ''; strip.style.height = '';
      strip.innerHTML = this.colHtml(r);
    }
  }

  private cell(r: number, row: number) { return this.el?.querySelectorAll<HTMLElement>('.sx-reel')[r]?.querySelectorAll<HTMLElement>('.sx-sym')[row] ?? null; }
  private clearWin() {
    this.el?.querySelectorAll('.sx-sym.win, .sx-sym.dim').forEach(e => e.classList.remove('win', 'dim'));
    const svg = this.q('.sx-lines'); if (svg) svg.innerHTML = '';
    this.el?.classList.remove('winning');
    this.stopDance();
  }
  private dance: number[] = [];
  private stopDance() { this.dance.forEach(t => clearInterval(t)); this.dance = []; }
  /** The winners dance: faces laugh and star, 財神 turns round, 元寶 shine; the rest dim. */
  private light(cells: [number, number][]) {
    const on = new Set(cells.map(([r, row]) => `${r}-${row}`));
    for (let r = 0; r < S.REELS; r++) for (let row = 0; row < 3; row++) {
      const c = this.cell(r, row);
      if (!c) continue;
      c.classList.toggle('win', on.has(`${r}-${row}`));
      c.classList.toggle('dim', !on.has(`${r}-${row}`));
    }
    this.el?.classList.add('winning');
    let f = 0;
    this.dance.push(window.setInterval(() => {
      f++;
      this.el?.querySelectorAll<HTMLImageElement>('.sx-sym.win .sx-face').forEach(img => { img.src = FACE(Number(img.dataset.c), f % 2 ? 7 : 3); });
      this.el?.querySelectorAll<HTMLImageElement>('.sx-sym.win.s0 .sx-img').forEach(img => { img.src = HD(CAISHEN, f % 8); });
    }, 110));
  }
  private drawLines(wins: S.LineWin[]) {
    const svg = this.q('.sx-lines');
    if (!svg) return;
    svg.innerHTML = wins.map((w, i) => {
      const pts = S.LINES[w.line].map((row, r) => `${r * 100 + 50},${row * 100 + 50}`).join(' ');
      return `<polyline class="sx-line" style="--c:${LINE_COLORS[w.line % 20]};--d:${i * 90}ms" points="${pts}"/>`;
    }).join('');
  }
  private winCells(wins: S.LineWin[], grid: number[][]): [number, number][] {
    const cells: [number, number][] = [];
    for (const w of wins) for (let r = 0; r < w.count; r++) cells.push([r, S.LINES[w.line][r]]);
    const scat = grid.flat().filter(k => k === S.SCATTER).length;
    if (scat >= 3) grid.forEach((col, r) => col.forEach((k, row) => { if (k === S.SCATTER) cells.push([r, row]); }));
    return cells;
  }

  /** One window's wins: lines, dancing, the amount. Returns the amount shown. */
  private async showWins(grid: number[][], coins: S.Coins, mult: number, inFree: boolean, hold = 900): Promise<number> {
    const ev = S.evaluate(grid, mult, coins, inFree, this.lines);
    const amount = Math.round((ev.pay * this.stake) / 100) * 100;
    if (!ev.wins.length && ev.scatters < 3) return 0;
    this.drawLines(ev.wins);
    this.light(this.winCells(ev.wins, grid));
    if (amount > 0) {
      audio.sfx(amount >= this.stake * 5 ? Sfx.fireworks : Sfx.points);
      this.msg(ev.wins.length > 1 ? `${ev.wins.length} 條線中獎` : ev.wins.length ? `${S.SYMBOLS[ev.wins[0].symbol]} ×${ev.wins[0].count}` : '金骰子', '');
      await this.countUp(this.q('.sx-amount'), 0, amount, Math.min(1400, 300 + amount / this.stake * 60));
    }
    await this.wait(hold);
    return amount;
  }

  // ---------------------------------------------------------------- the whole spin

  /**
   * Plays one spin as the rules played it (`s`), with every feature. `fast`: the plain spins quicker (a run of
   * auto spins); the features always at full length. Resolves when it has all been shown.
   */
  /** Chests opened by themselves at once (a game in the background: the user 2026-11-26 「讓他自動抽就行」). */
  autoPick = false;
  async play(s: SlotSpinShow, stake: number, fast = false) {
    this.skipAll = false; this.el?.classList.remove('skipping');
    this.el?.classList.add('playing');
    this.stake = stake;
    if (s.lines) this.lines = s.lines;
    this.updateJackpots();
    const pointsBefore = (s.wheel ? s.points + S.METER : s.points) - s.got;
    this.points = Math.max(0, pointsBefore);
    this.updateMeter();
    this.msg(fast ? '' : '祝你好運！', '');
    // 財神降臨: he comes down while the reels run
    if (s.wildReels?.length) void this.caishenComes(s.wildReels);
    await this.spinTo(s.grid, s.coins, fast ? 700 : 1100, { wildReels: s.wildReels });
    if (this.closed) return;
    if (s.wildReels?.length) await this.wait(500);
    // 元寶 into the meter
    await this.collectCoins(s.grid, Math.min(S.METER, pointsBefore + s.grid.flat().filter(k => k === S.COIN).length));
    let shown = await this.showWins(s.grid, s.coins, 1, false, fast ? 500 : 900);
    // 寶箱
    if (s.chest) shown += await this.chestBonus(s.chest);
    // 聚寶盆
    if (s.hold) shown += await this.holdBonus(s.hold);
    // 免費遊戲 (the scatters')
    if (s.scatterFrees) shown += await this.freeGames(s.frees.slice(0, s.scatterFrees), '免費遊戲');
    // 集元寶 → 福神轉盤 (and its free games)
    if (s.wheel) {
      this.points = S.METER; this.updateMeter();
      shown += await this.wheelBonus(s.wheel);
      if (s.frees.length > s.scatterFrees) shown += await this.freeGames(s.frees.slice(s.scatterFrees), '福神送的免費遊戲');
      this.points = s.points; this.updateMeter();
    } else { this.points = s.points; this.updateMeter(); }
    // the tier of the whole win
    const tier = tierOf(s, stake);
    if (tier) await this.bigWin(tier, s.win);
    this.msg(s.win > 0 ? '本局贏' : '', s.win > 0 ? money(s.win) : '');
    this.el?.classList.remove('playing', 'skipping');
    void shown;
  }

  private updateJackpots() {
    (['MINI', 'MINOR', 'MAJOR', 'GRAND'] as const).forEach(n => { const b = this.q(`.j-${n.toLowerCase()} b`); if (b) b.textContent = money(S.NAMED[n] * this.stake); });
  }
  private updateMeter() {
    const i = this.q('.sx-meter i'), sp = this.q('.sx-meter span');
    if (i) i.style.width = `${Math.min(100, (this.points / S.METER) * 100)}%`;
    if (sp) sp.textContent = `集元寶 ${this.points}/${S.METER}`;
  }
  /** Each 元寶 in the window flies down into the meter. */
  private async collectCoins(grid: number[][], to: number) {
    const cells: HTMLElement[] = [];
    grid.forEach((col, r) => col.forEach((k, row) => { if (k === S.COIN) { const c = this.cell(r, row); if (c) cells.push(c); } }));
    if (!cells.length || !this.el) return;
    const fx = this.q('.sx-fx')!, meter = this.q('.sx-meter')!, box = this.el.getBoundingClientRect(), k = box.width / (this.el.offsetWidth || 1);
    const mr = meter.getBoundingClientRect();
    for (const c of cells) {
      const cr = c.getBoundingClientRect();
      const coin = document.createElement('img');
      coin.className = 'sx-fly'; coin.src = HD(XIAOCAISHEN);
      coin.style.left = `${(cr.x + cr.width / 2 - box.x) / k}px`; coin.style.top = `${(cr.y + cr.height / 2 - box.y) / k}px`;
      coin.style.setProperty('--tx', `${(mr.x + (mr.width * Math.min(1, to / S.METER)) - cr.x - cr.width / 2) / k}px`);
      coin.style.setProperty('--ty', `${(mr.y + mr.height / 2 - cr.y - cr.height / 2) / k}px`);
      fx.append(coin);
      setTimeout(() => coin.remove(), 900);
    }
    audio.sfx(Sfx.points);
    await this.nap(650);
    this.points = to; this.updateMeter();
    meter.classList.add('pulse'); setTimeout(() => meter.classList.remove('pulse'), 600);
  }

  // ---------------------------------------------------------------- the features

  /** 財神降臨: 大財神 drops in big with a flash, the reels he names turn gold. */
  private async caishenComes(reels: number[]) {
    const fx = this.q('.sx-fx');
    if (!fx) return;
    const el = document.createElement('div');
    el.className = 'sx-caishen';
    el.innerHTML = `<img src="${HD(CAISHEN)}" alt=""><b>財神降臨！</b><small>第 ${reels.map(r => r + 1).join('、')} 軸變成財神</small>`;
    fx.append(el);
    audio.sfx(Sfx.fireworks);
    const img = el.querySelector('img')!;
    let f = 0;
    const t = setInterval(() => { img.src = HD(CAISHEN, ++f % 8); }, 80);
    await this.nap(1600);
    clearInterval(t);
    el.classList.add('out');
    setTimeout(() => el.remove(), 500);
  }

  /** A banner over the cabinet (intros and totals). */
  private async banner(title: string, sub: string, cls: string, ms: number, img?: string) {
    const fx = this.q('.sx-fx');
    if (!fx) return;
    const el = document.createElement('div');
    el.className = `sx-banner ${cls}`;
    el.innerHTML = `${img ? `<img src="${img}" alt="">` : ''}<b>${esc(title)}</b><small>${esc(sub)}</small>`;
    fx.append(el);
    await this.wait(ms);
    el.classList.add('out');
    setTimeout(() => el.remove(), 400);
  }

  private async freeGames(games: { grid: number[][]; coins: S.Coins }[], title: string): Promise<number> {
    if (!games.length || !this.el) return 0;
    audio.sfx(Sfx.fireworks);
    await this.banner(title, `${games.length} 局・獎金 ×${S.FREE_MULT}`, 'free', 1800, `${LUX}/sym-1.webp`);
    this.el.classList.add('free-mode');
    let total = 0;
    for (let i = 0; i < games.length && !this.closed; i++) {
      this.msg(`免費遊戲 ${i + 1} / ${games.length}`, total ? money(total) : '');
      await this.spinTo(games[i].grid, games[i].coins, 650, { tease: false });
      const won = await this.showWins(games[i].grid, games[i].coins, S.FREE_MULT, true, 450);
      total += won;
      this.msg(`免費遊戲 ${i + 1} / ${games.length}`, money(total));
    }
    this.el.classList.remove('free-mode');
    this.clearWin();
    audio.sfx(Sfx.fireworks);
    await this.banner('免費遊戲結束', `共贏 ${money(total)}`, 'free total', 1800);
    return total;
  }

  /** 聚寶盆: the 元寶 stay, the other places go dark; three lamps; each re-spin may drop new ones; then collected. */
  private async holdBonus(h: S.HoldResult): Promise<number> {
    if (!this.el) return 0;
    audio.sfx(Sfx.fireworks);
    await this.banner('聚寶盆！', '元寶留下・重轉三次・填滿 15 格拿 GRAND', 'hold', 2000, HD(XIAOCAISHEN));
    const win = this.q('.sx-win')!;
    win.classList.add('hold');
    const board = document.createElement('div');
    board.className = 'sx-hold';
    win.append(board);
    const lamps = document.createElement('div');
    lamps.className = 'sx-lamps';
    this.q('.sx-fx')!.append(lamps);
    const draw = (b: S.Coins, fresh: Set<string> = new Set()) => {
      board.innerHTML = b.map((col, r) => `<div>${col.map((v, row) => v === null ? '<i class="empty"></i>'
        : `<i class="coin${fresh.has(`${r}-${row}`) ? ' new' : ''}${typeof v === 'string' ? ' named' : ''}"><img src="${HD(XIAOCAISHEN)}" alt=""><b>${esc(typeof v === 'number' ? money(v * this.stake) : v)}</b></i>`).join('')}</div>`).join('');
    };
    const lampsAt = (n: number) => { lamps.innerHTML = `<span>重轉</span>${[0, 1, 2].map(k => `<i class="${k < n ? 'on' : ''}"></i>`).join('')}`; };
    draw(h.start); lampsAt(S.HOLD_RESPINS);
    await this.wait(900);
    let prev = h.start, left = S.HOLD_RESPINS;
    for (const step of h.steps) {
      if (this.closed) break;
      board.classList.add('rolling'); audio.sfx(Sfx.slot, true);
      await this.nap(700);
      board.classList.remove('rolling'); audio.stop(Sfx.slot);
      const fresh = new Set<string>();
      step.forEach((col, r) => col.forEach((v, row) => { if (v !== null && prev[r][row] === null) fresh.add(`${r}-${row}`); }));
      left = fresh.size ? S.HOLD_RESPINS : left - 1;
      draw(step, fresh); lampsAt(left);
      if (fresh.size) audio.sfx(Sfx.points); else audio.ui('click');
      prev = step;
      await this.wait(fresh.size ? 800 : 450);
    }
    // collect each 元寶 into the total
    let total = 0;
    this.msg('聚寶盆', money(0));
    const coins = [...board.querySelectorAll<HTMLElement>('i.coin')];
    const values = prev.flat().filter(v => v !== null) as (number | S.Named)[];
    for (let i = 0; i < coins.length && !this.closed; i++) {
      coins[i].classList.add('take');
      const v = values[i];
      total += (typeof v === 'number' ? v : S.NAMED[v]) * this.stake;
      this.msg(typeof v === 'string' ? `${v}！` : '聚寶盆', money(total));
      audio.sfx(typeof v === 'string' ? Sfx.fireworks : Sfx.points);
      await this.nap(typeof v === 'string' ? 700 : 160);
    }
    if (h.grand) { total += S.NAMED.GRAND * this.stake; this.msg('全滿！GRAND', money(total)); }
    await this.wait(900);
    board.remove(); lamps.remove(); win.classList.remove('hold');
    return total;
  }

  /** 寶箱: twelve chests; the player opens three (or they open by themselves); the prizes add up. */
  private async chestBonus(c: S.ChestResult): Promise<number> {
    if (!this.stage) return 0;
    audio.sfx(Sfx.fireworks);
    await this.banner('寶箱獎勵！', '十二個寶箱裡選三個打開', 'chest', 1600, HD(CHEST));
    const el = document.createElement('div');
    el.className = 'sx-chests';
    el.innerHTML = `<div class="sx-ch-title">選三個寶箱<small>點寶箱打開（不點會自己開）</small></div><div class="sx-ch-grid">${c.chests.map((_, i) => `<button class="sx-ch" data-i="${i}"><img src="${HD(CHEST)}" alt=""><b></b></button>`).join('')}</div><div class="sx-ch-total">0</div>`;
    this.stage.append(el);
    let total = 0, n = 0;
    const totalEl = el.querySelector<HTMLElement>('.sx-ch-total')!;
    const open = (btn: HTMLElement, prize: number) => {
      btn.classList.add('open'); btn.querySelector('b')!.textContent = money(prize * this.stake);
      audio.sfx(prize >= 10 ? Sfx.fireworks : Sfx.points);
      total += prize * this.stake; totalEl.textContent = money(total);
    };
    // the k-th chest opened shows the k-th prize drawn (the chests are shuffled: any one is as good)
    const taken = new Set<number>();
    await new Promise<void>(done => {
      let timer = 0;
      const next = (btn?: HTMLElement) => {
        clearTimeout(timer);
        if (n >= c.picks.length || this.closed) return;
        const free = [...el.querySelectorAll<HTMLElement>('.sx-ch:not(.open)')];
        const b = btn ?? free[Math.floor(Math.random() * free.length)];
        if (!b || taken.has(Number(b.dataset.i))) return;
        taken.add(Number(b.dataset.i));
        open(b, c.chests[c.picks[n]]);
        n++;
        if (n >= c.picks.length) { setTimeout(done, 900); return; }
        timer = window.setTimeout(() => next(), this.skipAll ? 0 : this.autoPick ? 700 : 3500);
      };
      el.querySelectorAll<HTMLElement>('.sx-ch').forEach(b => b.onclick = () => { if (!b.classList.contains('open')) next(b); });
      timer = window.setTimeout(() => next(), this.skipAll ? 0 : this.autoPick ? 700 : 3500);
    });
    // the rest shown, greyed
    const rest = c.chests.filter((_, i) => !c.picks.includes(i));
    let k = 0;
    el.querySelectorAll<HTMLElement>('.sx-ch:not(.open)').forEach(b => { b.classList.add('open', 'miss'); b.querySelector('b')!.textContent = money(rest[k++] * this.stake); });
    await this.wait(1400);
    el.classList.add('out');
    setTimeout(() => el.remove(), 400);
    this.msg('寶箱', money(total));
    return total;
  }

  /** 福神轉盤: twelve slices; it turns and stops on the drawn one. */
  private async wheelBonus(w: S.WheelResult): Promise<number> {
    if (!this.stage) return 0;
    audio.sfx(Sfx.fireworks);
    await this.banner('集滿元寶！', '福神轉盤', 'wheel', 1500, HD(FUSHEN));
    const el = document.createElement('div');
    el.className = 'sx-wheel';
    const n = S.WHEEL.length, per = 360 / n;
    const label = (p: number | 'FREE' | 'MINI') => (p === 'FREE' ? '免費10局' : p === 'MINI' ? 'MINI' : money(p * this.stake));
    const slices = S.WHEEL.map((p, i) => {
      const a0 = (i * per - per / 2 - 90) * Math.PI / 180, a1 = a0 + per * Math.PI / 180, R = 190;
      const x0 = 200 + R * Math.cos(a0), y0 = 200 + R * Math.sin(a0), x1 = 200 + R * Math.cos(a1), y1 = 200 + R * Math.sin(a1);
      const am = i * per - 90, tx = 200 + 130 * Math.cos(am * Math.PI / 180), ty = 200 + 130 * Math.sin(am * Math.PI / 180);
      return `<path d="M200,200 L${x0.toFixed(1)},${y0.toFixed(1)} A${R},${R} 0 0 1 ${x1.toFixed(1)},${y1.toFixed(1)}Z" class="w${i % 4}${typeof p !== 'number' ? ' sp' : ''}"/>
        <text x="${tx.toFixed(1)}" y="${ty.toFixed(1)}" transform="rotate(${am + 90} ${tx.toFixed(1)} ${ty.toFixed(1)})">${esc(label(p))}</text>`;
    }).join('');
    el.innerHTML = `<div class="sx-wh-title">福神轉盤</div><div class="sx-wh"><svg viewBox="0 0 400 400"><g class="sx-wh-rot">${slices}</g><circle cx="200" cy="200" r="192" class="rim"/></svg>
      <img class="sx-wh-god" src="${HD(FUSHEN)}" alt=""><i class="sx-wh-ptr"></i></div><div class="sx-wh-prize"></div>`;
    this.stage.append(el);
    const rot = el.querySelector<SVGGElement>('.sx-wh-rot')!;
    const target = 360 * 6 - w.stop * per;
    rot.style.transformOrigin = '200px 200px';
    rot.style.transition = this.skipAll ? 'none' : 'transform 4.2s cubic-bezier(.15,.6,.15,1)';
    audio.sfx(Sfx.slot, true);
    requestAnimationFrame(() => { rot.style.transform = `rotate(${target}deg)`; });
    await this.nap(4300);
    audio.stop(Sfx.slot);
    const prize = el.querySelector<HTMLElement>('.sx-wh-prize')!;
    prize.textContent = w.prize === 'FREE' ? '免費遊戲 10 局！' : w.prize === 'MINI' ? `MINI ${money(S.NAMED.MINI * this.stake)}` : money(w.pay * this.stake);
    prize.classList.add('on');
    audio.sfx(Sfx.fireworks);
    await this.wait(1800);
    el.classList.add('out');
    setTimeout(() => el.remove(), 400);
    return w.pay * this.stake;
  }

  /** The whole screen: rays, the tier in gold letters, the amount rolling up, a rain of 元寶. */
  private async bigWin(tier: Exclude<Tier, ''>, amount: number) {
    if (!this.stage) return;
    const [zh, en] = TIER_TEXT[tier];
    const el = document.createElement('div');
    el.className = `sx-big t-${tier}`;
    const rain = Array.from({ length: TIER_RAIN[tier] }, () => {
      const x = Math.random() * 100, d = 1.6 + Math.random() * 1.8, delay = Math.random() * 2.2, s = 0.5 + Math.random() * 0.8, f = Math.floor(Math.random() * 8);
      return `<img class="sx-rain" src="${HD(XIAOCAISHEN, f)}" style="left:${x.toFixed(1)}%;--d:${d.toFixed(2)}s;--delay:${delay.toFixed(2)}s;--s:${s.toFixed(2)}" alt="">`;
    }).join('');
    // the tier's own pictures (casino_room.py win-*): the burst behind, the emblem; richer and busier tier by tier
    const rank = TIER_RANK[tier];
    const sparks = rank >= 3 ? Array.from({ length: rank * 3 }, () => `<i class="sx-fw" style="left:${(8 + Math.random() * 84).toFixed(1)}%;top:${(8 + Math.random() * 60).toFixed(1)}%;--delay:${(Math.random() * 3).toFixed(2)}s;--h:${Math.floor(Math.random() * 360)}"></i>`).join('') : '';
    el.innerHTML = `<i class="sx-rays"></i><img class="sx-burst" src="${LUX}/burst-${tier}.webp" alt="" onerror="this.remove()">${sparks}${rain}${tier === 'jackpot' || tier === 'grand' ? `<img class="sx-big-god" src="${HD(CAISHEN)}" alt="">` : ''}
      <button class="sx-skip big" type="button">跳過 ▶▶</button><div class="sx-big-text"><img class="sx-emblem" src="${LUX}/emblem-${tier}.webp" alt="" onerror="this.remove()"><b>${zh}</b><em>${en}</em><strong>0</strong></div>`;
    el.style.setProperty('--rank', String(rank));
    this.stage.append(el);
    el.querySelector<HTMLButtonElement>('.sx-skip')!.onclick = e => { e.stopPropagation(); this.skip(); };
    audio.sfx(Sfx.fireworks);
    const god = el.querySelector<HTMLImageElement>('.sx-big-god');
    let f = 0;
    const t = god ? setInterval(() => { god.src = HD(CAISHEN, ++f % 8); }, 90) : 0;
    const ms = [0, 2200, 2800, 3400, 4000, 4600, 5200][rank];
    const roll = this.countUp(el.querySelector('strong'), 0, amount, ms);
    const fw = setInterval(() => audio.sfx(Sfx.fireworks), 1400);
    await Promise.race([roll, this.wait(ms), new Promise<void>(r => { const t = setInterval(() => { if (this.skipAll || this.closed) { clearInterval(t); r(); } }, 60); })]);
    const s = el.querySelector<HTMLElement>('strong'); if (s) s.textContent = money(amount);
    el.classList.add('done');
    await this.wait(1600);
    clearInterval(fw); if (t) clearInterval(t);
    el.classList.add('out');
    setTimeout(() => el.remove(), 500);
  }

  close() { this.closed = true; this.stopDance(); this.skipNow?.(); }
}
