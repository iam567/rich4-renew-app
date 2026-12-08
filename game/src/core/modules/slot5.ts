/**
 * 大富翁城's 拉霸機 (重做, docs/rules/19 §15), a modern video slot of the game's own people (the user 2026-11-26:
 * 「用大富翁4的素材做一個拉霸」「中獎動畫一定要炫 花樣要多…free 的獎勵、攢 point 的獎勵、攢三個積分的獎勵」):
 *
 * - five reels of three rows, twenty lines, paid left to right for three, four or five of a kind; 大財神 is the WILD
 *   (stands in for everything but the specials); five 7s or WILDs on a line is the 頭獎 (JACKPOT);
 * - 金骰子 (SCATTER) anywhere: 3 / 4 / 5 pay 2 / 10 / 50 × the stake and give 8 / 12 / 15 免費遊戲, every win ×2;
 *   more scatters add more games;
 * - 財神降臨: now and then in a paid spin 財神 comes down and turns one (sometimes two or three) middle reels all WILD;
 * - 元寶 (COIN, 小財神 in his ingot) carry a prize each; every one that lands also counts into the 集元寶 meter, and a
 *   full meter (METER) spins the 福神轉盤 (a prize of the wheel, free games, or the MINI);
 * - seven or more 元寶 at once: 聚寶盆 (hold and spin) — the 元寶 stay, three re-spins where only 元寶 land, each new one
 *   gives three again; then every 元寶's prize is paid, all fifteen places full is the GRAND;
 * - three 寶箱 (BONUS, only on reels 1, 3 and 5): the 寶箱 bonus — three chests opened of twelve.
 *
 * Pure: everything from the game's random stream, in multiples of the stake. Where the money comes from is the map's
 * (core/casino-rules.ts: every win out of the public pool).
 */
import type { Rng } from '../rng';

export const WILD = 0, SCATTER = 1, SEVEN = 2, COIN = 10, BONUS = 11;
/** Symbol names (their art: ui/screens/slot-show.ts). */
export const SYMBOLS = ['財神', '金骰子', '7', '錢夫人', '莎拉公主', '沙隆巴斯', '阿土伯', '孫小美', '金貝貝', '空', '元寶', '寶箱'] as const;
/** The game character shown by each person symbol (core/characters.ts ids). */
export const SYMBOL_CHAR: Record<number, number> = { 3: 3, 4: 5, 5: 1, 6: 4, 7: 9, 8: 11 };
/** Unused (kept for old saves' grids). */
export const BLANK = 9;
export const REELS = 5, ROWS = 3;
/** The twenty lines: the row of each reel. */
export const LINES: readonly (readonly number[])[] = [
  [1, 1, 1, 1, 1], [0, 0, 0, 0, 0], [2, 2, 2, 2, 2], [0, 1, 2, 1, 0], [2, 1, 0, 1, 2],
  [0, 0, 1, 2, 2], [2, 2, 1, 0, 0], [1, 0, 0, 0, 1], [1, 2, 2, 2, 1], [1, 0, 1, 2, 1],
  [1, 2, 1, 0, 1], [0, 1, 1, 1, 0], [2, 1, 1, 1, 2], [0, 1, 0, 1, 0], [2, 1, 2, 1, 2],
  [1, 1, 0, 1, 1], [1, 1, 2, 1, 1], [0, 0, 2, 0, 0], [2, 2, 0, 2, 2], [0, 2, 2, 2, 0],
];

/** What a line pays for 3 / 4 / 5 of a symbol, in line bets (a twentieth of the stake). */
export const PAY: Record<number, [number, number, number]> = {
  0: [40, 200, 0],     // 財神 (WILD): five is the JACKPOT
  2: [30, 150, 0],     // 7: five is the JACKPOT too
  3: [20, 80, 300],    // 錢夫人
  4: [15, 60, 200],    // 莎拉公主
  5: [10, 40, 120],    // 沙隆巴斯
  6: [8, 25, 80],      // 阿土伯
  7: [5, 15, 50],      // 孫小美
  8: [4, 12, 40],      // 金貝貝
};
/** The scatter's own pay (3 / 4 / 5 anywhere, × the stake) and its free games. */
export const SCATTER_PAY = [2, 10, 50], FREE_GAMES = [8, 12, 15], FREE_MULT = 2;
/** 財神降臨: one paid spin in WILD_RAIN, one to three of reels 2–4 all WILD. */
export const WILD_RAIN = 100;
/** Five 財神 or 7s on a line in the free games (no 頭獎 there): line bets. */
export const FREE_FIVE = 500;
/** 集元寶: the meter's size. */
export const METER = 200;
/** 聚寶盆: how many 元寶 start it; its re-spins; the chance of a 元寶 in an empty place each re-spin (in 1000). */
export const HOLD_START = 7, HOLD_RESPINS = 3, HOLD_LAND = 40;
/** The named prizes of a 元寶 (× the stake): MINI, MINOR, MAJOR; GRAND: all fifteen places. */
export const NAMED = { MINI: 15, MINOR: 40, MAJOR: 150, GRAND: 1000 } as const;
export type Named = keyof typeof NAMED;
/** A 元寶's prize: × the stake, or a named one. Weights out of 1000. */
const COIN_VALUES: [number | Named, number][] = [[1, 300], [2, 260], [3, 170], [5, 120], [8, 70], [10, 45], ['MINI', 25], ['MINOR', 8], ['MAJOR', 2]];
/** 福神轉盤's slices (× the stake, 'FREE' ten free games, 'MINI'), equally likely. */
export const WHEEL: readonly (number | 'FREE' | 'MINI')[] = [3, 8, 'FREE', 5, 10, 'MINI', 4, 15, 6, 12, 5, 30];
/** 寶箱: the twelve chests' prizes (× the stake) before they are shuffled; three opened. */
export const CHESTS = [1, 1, 2, 2, 3, 3, 4, 5, 6, 8, 10, 15];
export const CHEST_PICKS = 3;

/**
 * The reel strips: each symbol spread so the richest never sit together. 寶箱 only on reels 1, 3 and 5.
 * Counts per strip: 財神 2, 金骰子 2, 7 2, 錢夫人 3, 莎拉 4, 沙隆巴斯 5, 阿土伯 6, 孫小美 7, 金貝貝 8, 元寶 4 (+ 寶箱 2).
 */
const COUNTS: [number, number][] = [[0, 2], [1, 2], [2, 2], [3, 3], [4, 4], [5, 5], [6, 6], [7, 7], [8, 8], [COIN, 1]];
/** 元寶 come in pairs (COIN_PAIRS per strip), so a window can hold several (the 聚寶盆 needs seven). */
const COIN_PAIRS = 2;
function makeStrip(withBonus: boolean): number[] {
  const counts = withBonus ? [...COUNTS, [BONUS, 3] as [number, number]] : COUNTS;
  const n = counts.reduce((s, [, c]) => s + c, 0), out: number[] = new Array(n).fill(-1);
  // (元寶 may sit together: the 聚寶盆 needs six at once)
  const near = (i: number, sym: number) => sym !== COIN && [-2, -1, 1, 2].some(d => out[(i + d + n) % n] === sym);
  for (const [sym, c] of [...counts].sort((a, b) => b[1] - a[1])) {
    for (let k = 0; k < c; k++) {
      const want = Math.floor(((k + 0.5) * n) / c + sym * 7) % n;
      let i = -1;
      for (let d = 0; d < n && i < 0; d++) for (const j of [(want + d) % n, (want - d + n) % n]) if (out[j] < 0 && !near(j, sym)) { i = j; break; }
      if (i < 0) for (let d = 0; d < n && i < 0; d++) if (out[(want + d) % n] < 0) i = (want + d) % n;
      out[i] = sym;
    }
  }
  for (let k = COIN_PAIRS - 1; k >= 0; k--) out.splice(Math.floor(((k + 0.5) * out.length) / COIN_PAIRS), 0, COIN, COIN);
  return out;
}
export const STRIPS: readonly (readonly number[])[] = [0, 1, 2, 3, 4].map(r => makeStrip(r % 2 === 0));
/** (The first reel's strip, for a screen's blur.) */
export const STRIP = STRIPS[0];

/** The window: grid[reel][row]. */
export type Grid = number[][];
/** A 元寶's prize in each place of the window (null: no 元寶). */
export type Coins = (number | Named | null)[][];

export interface LineWin { line: number; symbol: number; count: number; pay: number }
export interface SpinResult {
  grid: Grid;
  coins: Coins;
  wins: LineWin[];
  scatters: number; free: number;
  /** The spin's pay in stakes (lines, scatters; × the free games' multiplier when it is one). */
  pay: number;
  jackpot: boolean;
  /** The reels 財神 turned WILD (財神降臨), and the WILDs held from earlier free games. */
  wildReels?: number[];
}

export function spinGrid(rng: Rng): Grid {
  const g: Grid = [];
  for (let r = 0; r < REELS; r++) {
    const strip = STRIPS[r], s = rng.below(strip.length);
    g.push([0, 1, 2].map(k => strip[(s + k) % strip.length]));
  }
  return g;
}
function coinValue(rng: Rng): number | Named {
  let x = rng.below(1000);
  for (const [v, w] of COIN_VALUES) { if (x < w) return v; x -= w; }
  return 1;
}
function coinsOf(rng: Rng, grid: Grid): Coins { return grid.map(col => col.map(s => (s === COIN ? coinValue(rng) : null))); }
const coinPay = (v: number | Named | null) => (v === null ? 0 : typeof v === 'number' ? v : NAMED[v]);

/** What a window pays (multiples of the stake; `mult`: the free games'). */
export function evaluate(grid: Grid, mult = 1, coins: Coins = grid.map(c => c.map(() => null)), inFree = false, lines = LINES.length): SpinResult {
  const wins: LineWin[] = [];
  let jackpot = false;
  const special = (s: number) => s === SCATTER || s === COIN || s === BONUS || s === BLANK;
  LINES.forEach((rows, line) => {
    if (line >= lines) return;
    const syms = rows.map((row, reel) => grid[reel][row]);
    let base = syms.find(s => s !== WILD) ?? WILD;
    if (special(base)) {
      // only the WILDs before the special pay (as WILDs)
      base = WILD;
    }
    let count = 0;
    for (const s of syms) { if (s === base || s === WILD) count++; else break; }
    const lead = Math.max(0, syms.findIndex(s => s !== WILD)), allWild = syms.every(s => s === WILD);
    const leadN = allWild ? 5 : lead;
    if (leadN >= 3 && base !== WILD) {
      const wildPay = PAY[WILD][leadN - 3] || 0, symPay = count >= 3 ? PAY[base][count - 3] : 0;
      if (wildPay > symPay) { base = WILD; count = leadN; }
    }
    if (base === WILD) count = leadN;
    if (count < 3) return;
    if ((base === WILD || base === SEVEN) && count === 5) {
      if (inFree) { wins.push({ line, symbol: base, count, pay: FREE_FIVE }); return; }
      jackpot = true; wins.push({ line, symbol: base, count, pay: 0 }); return;
    }
    wins.push({ line, symbol: base, count, pay: PAY[base][count - 3] });
  });
  const scatters = grid.flat().filter(s => s === SCATTER).length;
  const free = scatters >= 3 ? FREE_GAMES[Math.min(5, scatters) - 3] : 0;
  const scat = scatters >= 3 ? SCATTER_PAY[Math.min(5, scatters) - 3] : 0;
  const pay = ((wins.reduce((s, w) => s + w.pay, 0) / lines) + scat) * mult;
  return { grid, coins, wins, scatters, free, pay, jackpot };
}

/** 聚寶盆: the 元寶 held, each re-spin's new ones; `steps[i]` is the board after re-spin i. */
export interface HoldResult { start: Coins; steps: Coins[]; pay: number; grand: boolean }
export function playHold(rng: Rng, start: Coins): HoldResult {
  let board = start.map(c => c.slice());
  const steps: Coins[] = [];
  let left = HOLD_RESPINS;
  while (left > 0) {
    left--;
    let landed = false;
    board = board.map(col => col.map(v => {
      if (v !== null) return v;
      if (rng.below(1000) < HOLD_LAND) { landed = true; return coinValue(rng); }
      return null;
    }));
    steps.push(board.map(c => c.slice()));
    if (landed) left = HOLD_RESPINS;
    if (board.every(c => c.every(v => v !== null))) break;
  }
  const grand = board.every(c => c.every(v => v !== null));
  const pay = board.flat().reduce<number>((s, v) => s + coinPay(v), 0) + (grand ? NAMED.GRAND : 0);
  return { start, steps, pay, grand };
}

/** 寶箱: the twelve chests in their order, the three opened. */
export interface ChestResult { chests: number[]; picks: number[]; pay: number }
export function playChests(rng: Rng): ChestResult {
  const chests = [...CHESTS];
  for (let i = chests.length - 1; i > 0; i--) { const j = rng.below(i + 1); [chests[i], chests[j]] = [chests[j], chests[i]]; }
  const picks: number[] = [];
  while (picks.length < CHEST_PICKS) { const k = rng.below(chests.length); if (!picks.includes(k)) picks.push(k); }
  return { chests, picks, pay: picks.reduce((s, k) => s + chests[k], 0) };
}

/** 福神轉盤: where it stops and what it gives. */
export interface WheelResult { stop: number; prize: number | 'FREE' | 'MINI'; pay: number; free: number }
export function playWheel(rng: Rng): WheelResult {
  const stop = rng.below(WHEEL.length), prize = WHEEL[stop];
  return { stop, prize, pay: typeof prize === 'number' ? prize : prize === 'MINI' ? NAMED.MINI : 0, free: prize === 'FREE' ? 10 : 0 };
}

/** One paid spin with everything it set off. `points`: the 集元寶 meter before it. */
export interface SpinRound {
  main: SpinResult;
  /** The free games: the scatters' first (`scatterFrees` of them), then the wheel's. */
  frees: SpinResult[];
  scatterFrees: number;
  hold?: HoldResult;
  chest?: ChestResult;
  wheel?: WheelResult;
  /** The meter after the spin (a full one spun the wheel and started again), and what this spin added. */
  points: number; got: number;
  pay: number;
  jackpot: boolean;
  grand: boolean;
}

/** Free games at ×FREE_MULT; more scatters add more (at most 60 games). */
function playFrees(rng: Rng, games: number, onCoins: (n: number) => void, lines = LINES.length): SpinResult[] {
  const frees: SpinResult[] = [];
  let left = games;
  while (left > 0 && frees.length < 60) {
    left--;
    const grid = spinGrid(rng);
    const res = evaluate(grid, FREE_MULT, coinsOf(rng, grid), true, lines);
    onCoins(grid.flat().filter(s => s === COIN).length);
    frees.push(res);
    left += res.free;
  }
  return frees;
}
/** 財神降臨 (one in `every`): one of the middle reels all WILD (two: one time in four, three: one in twenty). */
function rain(rng: Rng, every: number, grid: Grid): number[] | undefined {
  if (rng.below(every) !== 0) return undefined;
  const x = rng.below(20), n = x === 0 ? 3 : x < 6 ? 2 : 1, pool = [1, 2, 3], out: number[] = [];
  while (out.length < n) { const r = pool[rng.below(pool.length)]; if (!out.includes(r)) out.push(r); }
  out.sort();
  for (const r of out) grid[r] = [WILD, WILD, WILD];
  return out;
}

/**
 * The lines a bet plays (the user 2026-11-26: 「bet 越高 線數量越多」「20 bet 以上全開吧」): the least bet 5, ×2 8, ×3 10,
 * ×5 12, ×10 15, ×20 and more all 20. Each line plays its share of the bet, so the return stays the same; more lines,
 * steadier wins.
 */
export function linesFor(stake: number, min: number): number {
  const k = stake / Math.max(1, min);
  return k >= 20 ? 20 : k >= 10 ? 15 : k >= 5 ? 12 : k >= 3 ? 10 : k >= 2 ? 8 : 5;
}

export function playSpin(rng: Rng, points = 0, lines = LINES.length): SpinRound {
  const grid = spinGrid(rng);
  // 財神降臨: one to three of the middle reels all WILD
  const wildReels = rain(rng, WILD_RAIN, grid);
  const coins = coinsOf(rng, grid);
  const main = evaluate(grid, 1, coins, false, lines);
  if (wildReels) main.wildReels = wildReels;
  let got = grid.flat().filter(s => s === COIN).length;
  const frees = main.free ? playFrees(rng, main.free, n => { got += n; }, lines) : [];
  // 聚寶盆
  const nCoins = grid.flat().filter(s => s === COIN).length;
  const hold = nCoins >= HOLD_START ? playHold(rng, coins) : undefined;
  // 寶箱: three on reels 1, 3, 5
  const chest = [0, 2, 4].every(r => grid[r].includes(BONUS)) ? playChests(rng) : undefined;
  // 集元寶: a full meter spins the wheel
  let meter = points + got, wheel: WheelResult | undefined, wheelFrees: SpinResult[] = [];
  if (meter >= METER) {
    meter -= METER;
    wheel = playWheel(rng);
    if (wheel.free) wheelFrees = playFrees(rng, wheel.free, () => 0, lines);
  }
  const allFrees = [...frees, ...wheelFrees];
  const scatterFrees = frees.length;
  const pay = main.pay + allFrees.reduce((s, r) => s + r.pay, 0) + (hold?.pay ?? 0) + (chest?.pay ?? 0) + (wheel?.pay ?? 0);
  return {
    main, frees: allFrees, scatterFrees, hold, chest, wheel, points: meter, got, pay,
    jackpot: main.jackpot || allFrees.some(r => r.jackpot), grand: !!hold?.grand,
  };
}
