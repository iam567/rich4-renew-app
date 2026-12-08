/**
 * 大富翁城's rules (docs/rules/19, a remake addition): the eight large plots are casinos (facility type 5, levels 1–5),
 * the only building there; whoever stops on someone else's casino plays one game against its banker
 * (core/modules/casino.ts) for at most the level's cap, won from or paid to the banker. No stock market; the
 * original news, fate, cards and tools that make no sense there are left out (DENY).
 *
 * Two users: the finale of 大富豪模式 (core/finale.ts, the world's sixth city) and a normal game on map 105 (§9:
 * ClassicCasino, registered in game.ts MAP_RULES below). Both share everything here.
 *
 * Each visit plays from its own random stream, made from the game's seed, the day, the player and the square (so a
 * visit plays the same however it is watched, and a saved game replays it the same); the city's rand() is untouched.
 */
import type { BoardNode, Facility } from './board';
import { CHARACTERS } from './characters';
import { addMonths } from './date';
import { ask, type Flow } from './flow';
import { MAP_RULES, type Game, type MapRules } from './game';
import { Rng, daySeed } from './rng';
import { ruleOn } from './compat';
import * as C from './modules/casino';
import * as S from './modules/slot5';
import * as Z from './modules/zjh';
import * as N from './modules/niuniu';
import { GODS, OBJ, OBJECT_NAMES } from './modules/objects';
import { LAND_LIMIT_MONTHS, type Player } from './types';

/** 大富翁城's map (editor/finale_layout.py) and its name. */
export const FINALE_MAP = 105;
export const FINALE_NAME = '大富翁城';
/**
 * The five game halls (facility types after the original's 0..4, 02 §4.1, five like the original's five): the owner
 * chooses which to build, a visitor plays that game. 5 輪盤館, 6 二十一點館, 7 百家樂館, 8 德州撲克館, 9 骰寶館.
 */
export const HALLS = [5, 6, 7, 8, 9] as const;
// (type 5 was the 輪盤館 and 9 the 骰寶館: 牛牛館 and 炸金花館 since the redo, docs/rules/19 §15 — saved ones play the new games)
export const HALL_GAME: Record<number, C.CasinoGame> = { 5: 'niuniu', 6: 'blackjack', 7: 'baccarat', 8: 'holdem', 9: 'zjh' };
export const HALL_TYPE: Partial<Record<C.CasinoGame, number>> = { niuniu: 5, blackjack: 6, baccarat: 7, holdem: 8, zjh: 9 };
export const HALL_NAMES: Record<number, string> = { 5: '牛牛館', 6: '二十一點館', 7: '百家樂館', 8: '德州撲克館', 9: '炸金花館' };
export const isHall = (t: number) => t >= 5 && t <= 9;
/** The hall a card or tool builds on an empty plot (no choice there): each plot's own, round the five. */
export const defaultHall = (f: Facility) => 5 + ((f.id - 1) % 5);
/** Win / loss cap of one visit by casino level (the user's table, 19 §5.1). */
export const CAPS = [0, 10000, 20000, 30000, 50000, 80000];
/** The lowest stake at a table: one chip (19 §5.1); the visitor chooses freely up to the cap. */
export const MIN_STAKE = 1000;
/** Plot price and building cost (level 1) (× the price index, as every price; 19 §4). */
export const PLOT_PRICE = 10000;
export const BUILD_COST = 10000;
/** Each further level (2–5) costs a token amount (the user, 2026-10-17): 1,000 × the price index (10 chips; no blinds). */
export const UPGRADE_COST = 1000;
/** A hall's worth for total assets and rankings: the plot, the build and the upgrades paid (19 §4.3). */
export const hallWorth = (f: Facility) => f.price + (f.level ? BUILD_COST + (f.level - 1) * UPGRADE_COST : 0);
/**
 * Gods on 大富翁城 (19 §5.6, the user): only the eight money and luck gods appear (types 1–8: 小/大財神, 小/大福神,
 * 小/大窮神, 小/大衰神); 天使, 小惡魔, 土地公 and 死神 never do. A possession lasts 3 days and has only casino effects.
 */
export const CASINO_GODS = new Set([1, 2, 3, 4, 5, 6, 7, 8]);
export const NO_GODS_HERE = new Set([9, 10, 12, 15]);
export const CASINO_GOD_DAYS = 3;
/** What each god does to its holder at someone else's table (the line on the table and when it attaches). */
export const GOD_CASINO: Record<number, string> = {
  4: '必勝', 3: '贏的機會 ×1.5', 8: '必輸', 7: '輸的機會 ×1.5',
  2: '輸了不用付', 1: '輸了只付一半', 6: '輸了付兩倍', 5: '輸了付 1.5 倍',
};
/** The payment factor of 財神 / 窮神 on the visitor's loss and 門票 (still at most what the visitor holds). */
export const GOD_PAY: Record<number, number> = { 2: 0, 1: 0.5, 6: 2, 5: 1.5 };

/** 大富翁城 重做 (the user 2026-11-26, docs/rules/19 §15): the 拉霸機 and 骰寶 squares' event codes (editor/finale_layout.py). */
export const EV_SLOT = 21, EV_SICBO = 22, EV_ROULETTE = 23, EV_HILO = 24;
/** 比大小: at most this many guesses in a row; each right one doubles the pot. */
export const HILO_MAX = 6;
/** A running 拉霸機 spins this many times at each of its player's turns (one a day). */
export const SLOT_SPINS_TURN = 2;
/** 水錢: the hall owner keeps this share of a visitor's win (the user 2026-11-26: 「贏了的話 繳20%水錢」). */
export const WATER = 0.2;
/** 路單: how many 百家樂 hands of the map are kept. */
export const ROAD_KEEP = 120;
/** The spins one may set the machine to (0: until stopped on a 拉霸機 square again). */
/** 自動's counts: at most 100 (the user 2026-11-26: 「不要加無限自動了 最大100局，轉完就停」). */
export const SLOT_AUTO = [10, 30, 50, 100] as const;
/** A spin paying this many stakes or more is called a big prize (the screens; every win comes out of the pool). */
export const BIG_PRIZE = 50;
/** The jackpot: this share of the public pool (at least JACKPOT_MIN stakes; the house's in the finale). */
export const JACKPOT_SHARE = 0.3, JACKPOT_MIN = 200;
/** 骰寶 square: 押豹子 (any triple) pays this many stakes, out of the pool. */
export const SICBO_TRIPLE = 30;
/** A player's running 拉霸機: the stake of a spin, the spins left (-1: until stopped), what it has done so far. */
export interface SlotRun { stake: number; left: number; spins: number; paid: number; won: number; /** 集元寶 meter */ points?: number }
/** One spin as the screens show it (ui/screens/slot-show.ts): the window, every feature it set off, what it paid. */
export interface SlotSpinShow {
  /** The lines played (S.linesFor). */
  lines?: number;
  grid: number[][]; coins: S.Coins; win: number; jackpot: boolean; grand: boolean; big: boolean;
  wildReels?: number[]; frees: { grid: number[][]; coins: S.Coins }[]; scatterFrees: number;
  hold?: S.HoldResult; chest?: S.ChestResult; wheel?: S.WheelResult; got: number; points: number; pay: number;
}

/** First reel's highest digit by level for the banker-absent slot (19 §5.4): Lv1 0–1 … Lv5 0–8. */
export const SLOT_TOP = [0, 1, 2, 3, 5, 8];

/**
 * What is not in 大富翁城 (19 §3): the original news, fate, cards and tools that only touch stocks, companies, the
 * ordinary lots and their streets, travel or another city's things. They never come up there; in the finale, held
 * cards and tools among them are sold on arrival (shop price, 90%, as points).
 */
export const DENY = {
  news: new Map<number, string>([
    [6, '地價上漲：一般土地與路段的地價（只有賭場用地）'], [10, '表揚股市大戶：沒有股市'], [13, '證交稅：沒有股市'],
    [14, '地價下跌：一般土地與路段的地價'], [15, '瓦斯爆炸：只炸一般土地的房屋，這裡沒有'],
    [24, '股市崩盤：沒有股市'], [25, '股市全面上漲：沒有股市'], [26, '股市暫停交易：沒有股市'], [27, '個股停牌：沒有股市'],
    [28, '個股恢復上市：沒有股市'], [29, '企業違法超貸：沒有企業'], [30, '工廠排污罰款：沒有企業'], [31, '海外投資獲利：沒有企業'],
    [32, '海外投資虧損：沒有企業'], [33, '違規開發山坡地：沒有企業'], [34, '製造噪音：沒有企業'], [35, '企業獲利倍增：沒有企業'],
  ]),
  fate: new Map<number, string>([
    [0, '強制拆除房屋：只拆一般土地的房屋'], [1, '徵收土地：只收一般土地'], [8, '股票違約交割：沒有股市'], [9, '變賣所有股票：沒有股市'],
  ]),
  cards: new Map<number, string>([
    [24, '紅卡：沒有股市'], [25, '黑卡：沒有股市'],
    [31, '飛行卡：大富翁城不能離開'], [32, '電車卡：大富翁城不能離開'], [33, '遣返卡：不能送人去別的城市'], [34, '獨裁卡：不能送人去別的城市'],
    [35, '召集卡：其他城市已經沒有人'],
  ]),
  tools: new Map<number, string>([
    [10, '時光機：會讓賭局重來（賭場的結果不能倒回）'], [16, '時空機：大富翁城不能離開'],
  ]),
};

/** The casino results of a player (the finale's results screen). */
export interface CasinoStats { visits: number; won: number; lost: number; biggest: number; bankerIn: number; bankerOut: number }
export const emptyStats = (): CasinoStats => ({ visits: 0, won: 0, lost: 0, biggest: 0, bankerIn: 0, bankerOut: 0 });

/** The visitor's choice at the table (the `casino` question's answer). */
export interface CasinoChoice { game: C.CasinoGame; stake: number; bet?: C.RouletteBet | C.BaccaratBet | C.SicboBet }

const fmt = (x: number) => x.toLocaleString('en-US');
const round = (x: number, step: number) => Math.floor(x / step) * step;

/** The casino plots and tables of 大富翁城 (the finale's and a normal game's). */
export abstract class CasinoRules implements MapRules {
  /** Games played (both modes); per-player results (shown by the finale). */
  visits = 0;
  stats: CasinoStats[] = [];
  /** Where the money went, in 元, this session (not saved; the simulations' report): buy, build, fee, lost, won, slot, tax, coupon. */
  flows: Record<string, number> = {};
  protected flow(k: string, n: number): void { this.flows[k] = (this.flows[k] ?? 0) + n; }

  /** The city of the casinos. */
  abstract game(): Game | undefined;

  // ---------------------------------------------------------------- 重做: the public pool, 拉霸機, 骰寶 (docs/rules/19 §15)

  /** Running 拉霸機 by player id. */
  /** No 黑市 in 大富翁城 (the user 2026-11-26: 「黑市也禁用…進貨啥的消息都不要有了」). */
  readonly noBlackMarket = true;
  /** A bankrupt player's halls stay built and ownerless, no auction; the next to land may buy one (the user 2026-11-26:
   * 「倒閉了不是變成空地了，而是建築還在，只不過可以讓任何路過的人認領罷了」). */
  readonly bankruptClears = true;
  slots: Record<number, SlotRun> = {};
  /** 路單: the map's 百家樂 results, oldest first ('B' 莊, 'P' 閒, 'T' 和). */
  road: ('B' | 'P' | 'T')[] = [];
  /** Each player's 集元寶 meter, games played (the stream) and last bet at the 拉霸機. */
  meters: Record<number, number> = {};
  spun: Record<number, number> = {};
  lastStake: Record<number, number> = {};
  /** The finale's house pays the big prizes itself (no deposits there: the user 2026-11-26 「從無限的電腦獎池裡抽」). */
  get housePool(): boolean { return false; }
  /** Players still in the game (their deposits are the pool). */
  private living(g: Game): Player[] { return g.players.filter(q => q.whoPlays && !q.bankrupt); }
  /** The public pool: every living player's deposit together (the user: 「存款就是個備用金庫和全體公共獎池」). */
  pool(g: Game): number { return this.living(g).reduce((s, q) => s + Math.max(0, q.bank), 0); }
  /** Money lost at a 拉霸機 / 骰寶: shared evenly into every living player's deposit (the remainder to the first). */
  feedPool(g: Game, amount: number): void {
    if (this.housePool || amount <= 0) return;
    const ps = this.living(g);
    if (!ps.length) return;
    const each = Math.floor(amount / ps.length);
    ps.forEach((q, i) => { q.bank += each + (i === 0 ? amount - each * ps.length : 0); });
  }
  /**
   * A win out of the pool: taken evenly from every living player's deposit (the user 2026-11-26: 「贏了輸了都平均從每個
   * 玩家裡增減」); a deposit that runs out leaves the rest to the others, evenly. Never more than the pool; what was paid.
   */
  *payBig(g: Game, p: Player, amount: number, reason: string): Flow<number> {
    amount = Math.max(0, Math.floor(amount));
    if (this.housePool) { g.gain(p, amount, 1); yield { t: 'pay', from: -1, to: p.id, amount, reason, quiet: true }; return amount; }
    const take = Math.min(amount, this.pool(g));
    if (take <= 0) return 0;
    let left = take;
    while (left > 0) {
      const ps = this.living(g).filter(q => q.bank > 0);
      if (!ps.length) break;
      const each = Math.max(1, Math.floor(left / ps.length));
      for (const q of ps) { const x = Math.min(q.bank, each, left); q.bank -= x; left -= x; if (left <= 0) break; }
    }
    p.cash += take; p.monthGain += take;
    yield { t: 'pay', from: -1, to: p.id, amount: take, reason, quiet: true };
    return take;
  }
  /** A player out of the game: what is left in the deposit goes to the others' deposits, evenly (the user 2026-11-26). */
  beforeBankrupt(g: Game, p: Player): void {
    if (this.housePool || p.bank <= 0) return;
    const amount = p.bank;
    p.bank = 0;
    const others = this.living(g).filter(q => q !== p);
    if (!others.length) return;
    const each = Math.floor(amount / others.length);
    others.forEach((q, i) => { q.bank += each + (i === 0 ? amount - each * others.length : 0); });
  }

  /** What a player may stake at a 拉霸機 / 骰寶 / table: the cash only (the deposit is locked away, 19 §15). */
  static stakeable(p: Player): number { return Math.max(0, Math.floor(p.cash / 100) * 100); }

  /**
   * A loss at a square game or the 拉霸機 (the user 2026-11-26: 「輸了…直接破產」「存款是不能動的」): from the cash into the
   * pool; what the cash does not cover makes the player bankrupt — the deposit untouched (beforeBankrupt shares it).
   */
  *lose(g: Game, p: Player, amount: number, reason: string): Flow {
    const paid = Math.max(0, Math.min(p.cash, amount));
    p.cash -= paid; p.monthLoss += paid;
    this.feedPool(g, paid);
    if (paid) yield { t: 'pay', from: p.id, to: -1, amount: paid, reason, quiet: true };
    if (amount > paid && !p.bankrupt) { p.cash = 0; yield* g.bankrupt(p); }
  }

  /** The map's own squares: 拉霸機 and 骰寶 (true: handled). */
  *casinoSquare(g: Game, p: Player, n: BoardNode): Flow<boolean> {
    if (n.event === EV_SLOT) { if (!p.sleepwalk) yield* this.slotSquare(g, p); return true; }
    if (n.event === EV_SICBO) { if (!p.sleepwalk) yield* this.sicboSquare(g, p); return true; }
    if (n.event === EV_ROULETTE) { if (!p.sleepwalk) yield* this.rouletteSquare(g, p); return true; }
    if (n.event === EV_HILO) { if (!p.sleepwalk) yield* this.hiloSquare(g, p); return true; }
    return false;
  }
  *landSquare(g: Game, p: Player, n: BoardNode): Flow<boolean> { return yield* this.casinoSquare(g, p, n); }

  /** The smallest and largest stake of a spin / a 骰寶 throw. */
  squareStakes(p: Player, slot = false): { min: number; max: number } {
    // (the table's limits whatever the player holds: the user 2026-11-26 「籌碼不足也是可以繼續賭的 反正就是一局輸贏」)
    void p;
    // (骰寶 / 輪盤 / 比大小 at least 10 chips, the 拉霸機 from 1 — the user 2026-11-26 「最低押注籌碼應該在10以上吧」「拉霸1開始」)
    const min = (slot ? MIN_STAKE / 10 : MIN_STAKE) * this.scale(), max = this.cap(3);
    return { min, max: Math.max(0, max) };
  }

  /**
   * A 拉霸機 square (the user 2026-11-26). A human gets the machine's console: the bet up and down, 「SPIN」 one game at a
   * time for as long as they like (「讓人一局一局的玩」), 「自動」 10 / 30 / 50 / 100 games — back to the map at once, the
   * machine going on by itself on the small window — or 「離開」. With a machine running, landing here again offers
   * 「繼續自動」 or 「停止拉霸」. A computer starts one when it has the cash, and stops a losing one.
   */
  *slotSquare(g: Game, p: Player): Flow {
    const human = g.isHuman(p);
    const pool = () => (this.housePool ? -1 : this.pool(g));
    if (!human) {
      const run = this.slots[p.id], { min, max } = this.squareStakes(p, true);
      if (run) {
        if (run.won < run.paid * 0.6) { delete this.slots[p.id]; yield { t: 'fx', kind: 'cslot-stop', p: p.id, data: { ...run } }; }
        return;
      }
      if (p.cash <= min * 60) return;
      if (!this.startSlot(p, { stake: Math.max(min, Math.floor(p.cash / 200 / 100) * 100), auto: 30 }, min, max)) return;
      yield* this.spinSlot(g, p, SLOT_SPINS_TURN);
      return;
    }
    for (let k = 0; k < 1000; k++) {
      const { min, max } = this.squareStakes(p, true), run = this.slots[p.id];
      const a = (yield ask({ t: 'casino-slot', p: p.id, phase: run ? 'running' : 'manual', run: run ? { ...run } : undefined, min, max, cash: p.cash, pool: pool(),
        autos: [...SLOT_AUTO], meter: this.meters[p.id] ?? 0, stake: this.lastStake[p.id] ?? min } as never)) as unknown;
      if (!a || a === 'leave' || a === 'keep') return;
      if (a === 'stop') {
        if (run) { delete this.slots[p.id]; yield { t: 'fx', kind: 'cslot-stop', p: p.id, data: { ...run } }; }
        continue;
      }
      if (typeof a !== 'object') return;
      const o = a as { spin?: number; stake?: number; auto?: number };
      if (o.spin !== undefined) {
        // one game by hand
        const stake = Math.max(min, Math.min(max, Math.floor((Number(o.spin) || 0) / 100) * 100));
        if (!(stake >= min)) continue;
        this.lastStake[p.id] = stake;
        const sp = yield* this.oneSpin(g, p, stake);
        yield { t: 'fx', kind: 'cslot-spins', p: p.id, data: { stake, spins: [sp], manual: true, pool: pool(), stopped: '' } };
        continue;
      }
      // 自動 (the user 2026-11-26: 「設置好自動之後 就自動退出來到地圖 然後拉霸界面做懸浮窗」): back to the map at once,
      // the machine runs by itself (SLOT_SPINS_TURN games at everyone's turn) on the small window; landing here again
      // offers 繼續自動 or 停止拉霸
      if (!this.startSlot(p, o, min, max)) continue;
      this.lastStake[p.id] = this.slots[p.id].stake;
      yield* this.spinSlot(g, p, SLOT_SPINS_TURN);
      return;
    }
  }
  private startSlot(p: Player, a: { stake?: number; auto?: number }, min: number, max: number): boolean {
    const stake = Math.max(min, Math.min(max, Math.floor((Number(a.stake) || 0) / 100) * 100));
    if (!(stake >= min) || stake > max) return false;
    const auto = SLOT_AUTO.includes(Number(a.auto) as never) ? Number(a.auto) : 10;
    const old = this.slots[p.id];
    this.slots[p.id] = { stake, left: auto, spins: old?.spins ?? 0, paid: old?.paid ?? 0, won: old?.won ?? 0 };
    return true;
  }

  /**
   * One game of player `p`'s machine at `stake`: the stake into the pool, every win out of it (the user 2026-11-26:
   * 「輪盤 比大小 拉霸 骰子 這四種全部用公共存款獎池」), the 集元寶 meter carried on. The stream: the game's roll seed, the
   * player, the player's count of games (the same on every phone).
   */
  *oneSpin(g: Game, p: Player, stake: number): Flow<SlotSpinShow> {
    const n = (this.spun[p.id] = (this.spun[p.id] ?? 0) + 1);
    const rng = new Rng(daySeed((g.rollSeed() ^ 0x5107 ^ Math.imul(p.id + 1, 0x9e3779b1) ^ Math.imul(n, 0x85ebca6b)) >>> 0, g.daysElapsed));
    const lines = S.linesFor(stake, this.squareStakes(p, true).min);
    const r = S.playSpin(rng, this.meters[p.id] ?? 0, lines);
    this.meters[p.id] = r.points;
    let win = Math.floor((r.pay * stake) / 100) * 100;
    const big = r.jackpot || r.grand || r.pay >= BIG_PRIZE;
    if (r.jackpot || r.grand) win = Math.max(win, this.housePool ? 1000 * stake : Math.max(JACKPOT_MIN * stake, Math.floor(this.pool(g) * JACKPOT_SHARE)));
    // the game settled as one: the win beyond the stake out of the pool, or what is short of it lost (the cash, then
    // bankrupt: the deposit never touched)
    if (win > stake) win = stake + (yield* this.payBig(g, p, win - stake, r.jackpot ? '拉霸頭獎' : r.grand ? '聚寶盆 GRAND' : big ? '拉霸大獎' : '拉霸'));
    else yield* this.lose(g, p, stake - win, '拉霸');
    return { lines, grid: r.main.grid, coins: r.main.coins, win, jackpot: r.jackpot, grand: r.grand, big, wildReels: r.main.wildReels,
      frees: r.frees.map(f => ({ grid: f.grid, coins: f.coins })), scatterFrees: r.scatterFrees, hold: r.hold, chest: r.chest, wheel: r.wheel, got: r.got, points: r.points, pay: r.pay };
  }

  /** `n` games of a player's running machine (自動). */
  *spinSlot(g: Game, p: Player, n: number): Flow {
    const run = this.slots[p.id];
    if (!run) return;
    const spins: SlotSpinShow[] = [];
    let stopped = '';
    for (let i = 0; i < n && run.left !== 0; i++) {
      if (p.bankrupt) { stopped = 'cash'; break; }
      run.spins++; run.paid += run.stake; if (run.left > 0) run.left--;
      const sp = yield* this.oneSpin(g, p, run.stake);
      run.won += sp.win;
      spins.push(sp);
    }
    if (run.left === 0) stopped = 'done';
    if (spins.length) yield { t: 'fx', kind: 'cslot-spins', p: p.id, data: { stake: run.stake, spins, run: { ...run }, pool: this.housePool ? -1 : this.pool(g), stopped } };
    if (stopped) { delete this.slots[p.id]; if (g.isHuman(p) && stopped === 'cash') yield* g.say(p.id, `${this.moneyWord()}不夠下一局，拉霸停了`); }
  }

  /**
   * 炸金花 (19 §15): three hands (fewer when the visitor's cash cannot cover the ante); the visitor's moves a human's
   * or the computer's, the banker's a human banker's (真人對真人) or the computer's. The banker winning with 同花順 takes
   * ×2, with 豹子 ×3 of what the visitor put in. A god's forced outcome only where nobody decides by hand.
   */
  private *zjh(rng: Rng, p: Player, c: CasinoChoice, human: boolean, duel: Record<string, unknown> | null): Flow<C.CasinoResult> {
    const hands: C.ZjhHandRecord[] = [];
    let net = 0;
    for (let i = 0; i < Z.ZJH_HANDS; i++) {
      const s = Z.zjhStart(Z.zjhDeal(rng), c.stake);
      while (!s.over) {
        const side = s.turn, byHuman = side === 'guest' ? human : !!duel;
        let m: Z.ZjhMove = Z.zjhAi(s, rng);
        if (byHuman) {
          const other = side === 'guest' ? 'banker' : 'guest';
          const a = (yield ask({
            ...(duel ?? {}), t: 'casino', p: side === 'guest' ? p.id : Number(duel!.banker), phase: 'zjh', side, guest: p.id, hand: i + 1, hands: Z.ZJH_HANDS,
            cards: s.seen[side] ? [...s[side]] : null, seen: s.seen[side], otherSeen: s.seen[other], unit: s.unit, cost: Z.zjhCost(s, side),
            put: { ...s.put }, moves: Z.zjhMoves(s), history: s.moves.map(x => ({ ...x })), stake: c.stake, net,
          } as never)) as unknown;
          if (typeof a === 'string' && Z.zjhMoves(s).includes(a as Z.ZjhMove)) m = a as Z.ZjhMove;
        }
        Z.zjhMove(s, m);
      }
      let hNet = Z.zjhNet(s), mult = 1, why = '';
      if (s.winner === 'banker' && s.how === 'show') {
        const k = Z.zjhHand(s.banker).kind;
        if (k === 5) { mult = 3; why = '莊家豹子'; } else if (k === 4) { mult = 2; why = '莊家同花順'; }
        hNet *= mult;
      }
      net += hNet;
      hands.push({ guest: s.guest, banker: s.banker, moves: s.moves, winner: s.winner ?? 'push', how: s.how ?? 'show', net: hNet, mult, why });
      // each hand's end shown at once — both hands turned over (the user 2026-11-26: 「棄牌後 輸牌 或贏牌後 是要展示電腦的牌的」)
      if (human || duel) yield { t: 'fx', kind: 'zjh-hand', p: p.id, data: { hand: i + 1, hands: Z.ZJH_HANDS, rec: hands[hands.length - 1] as unknown as Record<string, unknown>, net } };
    }
    return { game: 'zjh', hands, net };
  }

  /**
   * 牛牛 (19 §15): both see four cards; the visitor plays for ×1 / ×2 / ×3 the stake (a human's choice or the
   * computer's), the banker may double (a human banker in 真人對真人, else the computer); the fifth cards decide.
   */
  private *niuniu(rng: Rng, p: Player, c: CasinoChoice, human: boolean, duel: Record<string, unknown> | null): Flow<C.CasinoResult> {
    const d = N.nnDeal(rng);
    let bet = N.nnAiBet(d.guest.slice(0, 4), rng);
    // never more than the visitor could lose: ×bet ×2 ×5 of the stake within its cash and deposit
    const top = Math.max(1, Math.min(3, Math.floor((p.cash + p.bank) / (c.stake * 10))));
    if (human) {
      const a = (yield ask({ ...(duel ?? {}), t: 'casino', p: p.id, phase: 'niuniu', side: 'guest', guest: p.id, four: d.guest.slice(0, 4), stake: c.stake, bets: N.NN_BETS.filter(b => b <= top) } as never)) as unknown;
      if (N.NN_BETS.includes(Number(a) as never)) bet = Number(a);
    }
    bet = Math.min(bet, top);
    let double = N.nnAiDouble(d.banker.slice(0, 4), rng) && bet * 2 <= top * 2;
    if (duel) {
      const a = (yield ask({ ...duel, phase: 'niuniu', side: 'banker', four: d.banker.slice(0, 4), bet, stake: c.stake } as never)) as unknown;
      if (a === 'double' || a === 'keep') double = a === 'double';
    }
    const r = N.nnNet(d.guest, d.banker, c.stake, bet, double);
    return { game: 'niuniu', guest: d.guest, banker: d.banker, bet, double, winner: r.winner, mult: r.mult, guestHand: N.nnHand(d.guest).name, bankerHand: N.nnHand(d.banker).name, net: r.net };
  }
  private niuniuAuto(rng: Rng, p: Player, c: CasinoChoice): C.NiuniuResult {
    const flow = this.niuniu(rng, p, c, false, null);
    for (let r = flow.next(); ; r = flow.next(undefined)) if (r.done) return r.value as C.NiuniuResult;
  }

  /** 炸金花 between two computers, at once (for a god's forced outcome: replayed until it fits). */
  private zjhAuto(rng: Rng, p: Player, c: CasinoChoice): C.ZjhResult {
    const flow = this.zjh(rng, p, c, false, null);
    for (let r = flow.next(); ; r = flow.next(undefined)) if (r.done) return r.value as C.ZjhResult;
  }

  /**
   * A 輪盤 square (the user 2026-11-26: 輪盤 against the computer on 11, 30 and 33): one spin — 紅黑・單雙・大小 1:1,
   * a dozen 2:1, a number 35:1, the zero takes the outside bets; a win out of the pool, a loss into it.
   */
  *rouletteSquare(g: Game, p: Player): Flow {
    const human = g.isHuman(p), { min, max } = this.squareStakes(p);
    const rng = this.visitRng(g, p);
    const a = (human
      ? yield ask({ t: 'casino-roulette', p: p.id, min, max, cash: p.cash, pool: this.housePool ? -1 : this.pool(g) } as never)
      : (p.cash > min * 20 ? { bet: { kind: rng.below(2) ? 'red' : 'black' }, stake: min * (1 + rng.below(3)) } : null)) as { bet?: C.RouletteBet; stake?: number } | null | undefined;
    if (!a || typeof a !== 'object' || !a.bet) return;
    const choice = this.validChoice('roulette', { game: 'roulette', stake: Number(a.stake), bet: a.bet }, min, max);
    if (!choice) return;
    const r = C.playRoulette(rng, choice.stake, choice.bet as C.RouletteBet);
    let got = 0;
    if (r.net > 0) got = choice.stake + (yield* this.payBig(g, p, r.net, '輪盤'));
    else yield* this.lose(g, p, choice.stake, '輪盤');
    yield { t: 'fx', kind: 'croulette-result', p: p.id, data: { result: r as unknown as Record<string, unknown>, stake: choice.stake, got, pool: this.housePool ? -1 : this.pool(g) } };
  }

  /**
   * A 比大小 square (the user 2026-11-26, on 17, 29 and 34): a card is turned; guess whether the next is 大 or 小 (a tie
   * loses); each right guess doubles the pot, at most HILO_MAX in a row; stop any time to take it. The pot's winnings
   * out of the pool, a lost stake into it. A computer guesses the likelier side and stops after two.
   */
  *hiloSquare(g: Game, p: Player): Flow {
    const human = g.isHuman(p), { min, max } = this.squareStakes(p);
    const rng = this.visitRng(g, p);
    const deck = Array.from({ length: 52 }, (_, i) => i);
    for (let i = deck.length - 1; i > 0; i--) { const j = rng.below(i + 1); [deck[i], deck[j]] = [deck[j], deck[i]]; }
    const r13 = (c: number) => c % 13;
    let stake = 0, pot = 0, card = deck.pop()!;
    const shown: { card: number; guess?: string; right?: boolean }[] = [{ card }];
    for (let step = 0; step <= HILO_MAX; step++) {
      const a = (human
        ? yield ask({ t: 'casino-hilo', p: p.id, min, max, cash: p.cash, pool: this.housePool ? -1 : this.pool(g), card, pot, step, stake, max_steps: HILO_MAX, history: shown.map(x => ({ ...x })) } as never)
        : (step === 0 ? (p.cash > min * 20 ? { stake: min * (1 + rng.below(2)), guess: r13(card) < 6 ? 'high' : 'low' } : null) : step >= 2 ? 'stop' : { guess: r13(card) < 6 ? 'high' : 'low' })) as unknown;
      if (step === 0) {
        const x = a as { stake?: number; guess?: string } | null;
        if (!x || typeof x !== 'object' || (x.guess !== 'high' && x.guess !== 'low')) return;
        stake = Math.max(min, Math.min(max, Math.floor((Number(x.stake) || 0) / 100) * 100));
        pot = stake;
      }
      const guess = step === 0 ? (a as { guess: string }).guess : a === 'high' || a === 'low' ? a : (a as { guess?: string })?.guess;
      if (step > 0 && (a === 'stop' || (guess !== 'high' && guess !== 'low') || step === HILO_MAX)) break;
      const next = deck.pop()!, right = guess === 'high' ? r13(next) > r13(card) : r13(next) < r13(card);
      shown.push({ card: next, guess, right });
      card = next;
      if (!right) { pot = 0; break; }
      pot *= 2;
    }
    let got = 0;
    if (pot > 0) got = stake + (yield* this.payBig(g, p, pot - stake, '比大小'));
    else yield* this.lose(g, p, stake, '比大小');
    yield { t: 'fx', kind: 'chilo-result', p: p.id, data: { stake, got, cards: shown, pool: this.housePool ? -1 : this.pool(g) } };
  }

  /**
   * Every turn — anyone's — each running machine turns SLOT_SPINS_TURN games (the user: 「只要踩不到 就會一直拉下去」,
   * then 「不是應該一直在轉嗎」: it keeps going while the game goes, not only at its owner's turn). Never holds the turn.
   */
  *turnHold(g: Game, p: Player): Flow<boolean> {
    void p;
    for (const q of g.players) if (this.slots[q.id] && !q.bankrupt) yield* this.spinSlot(g, q, SLOT_SPINS_TURN);
    return false;
  }

  /**
   * A 骰寶 square (the user 2026-11-26: 「骰寶館就做成小遊戲…都是玩家對電腦莊家」): one throw against the house — 大 or 小
   * 1:1 (a triple loses), or 押豹子 (any triple) 30:1 out of the pool. What is lost goes into the pool.
   */
  *sicboSquare(g: Game, p: Player): Flow {
    const human = g.isHuman(p), { min, max } = this.squareStakes(p);
    const rng = this.visitRng(g, p);
    const a = (human
      ? yield ask({ t: 'casino-sicbo', p: p.id, min, max, cash: p.cash, pool: this.housePool ? -1 : this.pool(g), triple: SICBO_TRIPLE } as never)
      : (p.cash > min * 20 ? { bet: rng.below(2) ? 'big' : 'small', stake: min * (1 + rng.below(3)) } : null)) as { bet?: string; stake?: number } | null | undefined;
    if (!a || typeof a !== 'object' || !['big', 'small', 'triple'].includes(String(a.bet))) return;
    const stake = Math.max(min, Math.min(max, Math.floor((Number(a.stake) || 0) / 100) * 100));
    const dice = [rng.below(6) + 1, rng.below(6) + 1, rng.below(6) + 1], total = dice[0] + dice[1] + dice[2];
    const triple = dice[0] === dice[1] && dice[1] === dice[2];
    const win = a.bet === 'triple' ? triple : !triple && (a.bet === 'big' ? total >= 11 : total <= 10);
    // a loss into the pool (the cash, then bankrupt); a win: the prize out of the pool
    let got = 0;
    if (!win) yield* this.lose(g, p, stake, '骰寶');
    else got = stake + (yield* this.payBig(g, p, stake * (a.bet === 'triple' ? SICBO_TRIPLE : 1), a.bet === 'triple' ? '骰寶豹子' : '骰寶'));
    yield { t: 'fx', kind: 'csicbo-result', p: p.id, data: { bet: a.bet, stake, dice, total, triple, win, got, pool: this.housePool ? -1 : this.pool(g) } };
  }
  /** Scale of the caps (1: the user's table). */
  scale(): number { return 1; }
  /** A line for the record (the finale's ticker; nothing in a normal game). */
  protected note(_text: string, _p: number, _important: boolean): void { /* none */ }

  /**
   * Chips only (the user 2026-11-03: 大富翁城 is chips, a deposit means nothing there): no deposits, ATM, loans or
   * interest, in a normal game on the map and in the finale once it starts (Finale overrides).
   */
  get chipsOnly(): boolean { return true; }
  /** The bank counter is closed with the chips. */
  get noLoans(): boolean { return this.chipsOnly; }
  /** Money in the texts: 籌碼 (1 chip = 100 元); 元 in 大富豪模式's city before the finale. */
  price(n: number): string { return this.chipsOnly ? `${fmt(Math.trunc(n / 100))}籌碼` : `${fmt(n)}元`; }
  /** What the visitor bets with: 籌碼 (現金 before the finale). */
  moneyWord(): string { return this.chipsOnly ? '籌碼' : '現金'; }
  /** A price in the texts, 「免費」 for nothing (大富翁城 重做's plots and halls). */
  cost(n: number): string { return n > 0 ? this.price(n) : '免費'; }

  /** No gods at all on this map (重做, the user 2026-11-26: 「神明全去掉 這個圖不要有神明」; before: the eight money / luck gods, 19 §5.6). */
  godAllowed(type: number): boolean { return !GODS.has(type) && type !== OBJ.Gift && type !== OBJ.Chest && type !== OBJ.Dog; }   // (no gift boxes either: no tools or cards here; no 惡犬: the user 2026-11-26 「狗狗也去掉」)
  godDays(type: number): number | undefined { return CASINO_GODS.has(type) ? CASINO_GOD_DAYS : undefined; }
  readonly godsCasinoOnly = true;
  godNote(type: number): string { return GOD_CASINO[type] ? `：${GOD_CASINO[type]}` : ''; }

  /** The cards and tools on this map (19 §3.6, the user's OK of 2026-10-17). */
  readonly casinoItems = true;
  /** 飛彈 takes a hall down one level, 核子飛彈 / 洲際飛彈 back to an empty plot (owned). */
  blastMode(nuke: boolean): 0 | 1 | 2 { return nuke ? 2 : 0; }
  /** 工程車 takes the hall it stops on down one level (and does not go in). */
  readonly constructionMode = 0 as const;
  /** 機器工人 +2 levels, 超級工人 straight to Lv5. */
  workerExtra(tool: number): number { return tool === 14 ? 4 : tool === 9 ? 1 : 0; }

  /** The blinds' multiplier (the finale's 盲注遞增, 19 §5.5; 1 elsewhere). */
  blind(): number { return 1; }
  cap(level: number): number { return CAPS[Math.max(0, Math.min(5, level))] * this.scale(); }
  minStake(_level: number): number { return MIN_STAKE * this.scale(); }
  plotPrice(g: Game): number { return PLOT_PRICE * g.priceIndex; }
  buildCost(g: Game): number { return BUILD_COST * g.priceIndex; }
  /** Raising a hall one level (2–5): a token amount (19 §4.3). */
  upgradeCost(g: Game): number { return UPGRADE_COST * g.priceIndex; }
  /** A plot's worth here (Game.wealth: the classic game's total assets and ranking). */
  facilityWorth(f: Facility): number { return hallWorth(f); }

  facilityType(f: Facility): number { return defaultHall(f); }

  /** A human's free building on an empty plot (機器工人 …): the hall picker; a cancel builds the plot's default hall. */
  *pickFacilityType(_g: Game, p: Player, f: Facility): Flow<number> {
    const t = yield* this.askHall(p, f, '免費建設', true);
    return t >= 0 ? t : defaultHall(f);
  }
  /**
   * News and fate entries that do not happen in 大富翁城 (events.ts: skipped like a failed precondition); cards that
   * are not on its shop shelf (tools.ts: 大富豪模式's always-stocked 飛行卡 / 電車卡 / 遣返卡 / 召集卡 are left out).
   */
  finaleDeny(kind: 'news' | 'fate' | 'cards', id: number): boolean { return DENY[kind].has(id); }

  /** The city's setup (a new city, a load): its plots made casino plots, no stock market, nothing denied in its pool. */
  setup(g: Game, fresh: boolean): void {
    if (fresh) for (const f of g.board.facilities) { f.price = PLOT_PRICE; f.fees = [UPGRADE_COST, ...CAPS.slice(1)]; f.type = f.level && !isHall(f.type) ? defaultHall(f) : f.level ? f.type : 0; }
    // fees[0] is the per-level cost the original's effects read (拆除卡's refund, the computers' worker): an upgrade here.
    else for (const f of g.board.facilities) if (f.fees.length) f.fees[0] = UPGRADE_COST;
    for (const id of DENY.cards.keys()) if (g.cards.remaining.length >= id) g.cards.remaining[id - 1] = 0;
    // No gods here (19 §15): any on the ground leave the map; one riding with a player leaves at the city's setup.
    for (const o of g.objects.slots) if ((GODS.has(o.type) || o.type === OBJ.Gift || o.type === OBJ.Chest || o.type === OBJ.Dog) && !o.owner) o.node = 0;
    for (const p of g.players) if (p.god && (GODS.has(g.objects.slots[p.god - 1]?.type ?? 0) || g.objects.slots[p.god - 1]?.type === OBJ.Dog)) { const o = g.objects.slots[p.god - 1]; o.owner = 0; o.node = 0; o.life = 0; p.god = 0; }
    this.daily(g);
  }

  /**
   * Every day: the market stays closed (Stocks.daily counts its rest days down; 0x80 would open it again) and the
   * black market's monthly stock may not keep a denied card or tool.
   */
  daily(g: Game | undefined = this.game()): void {
    if (!g) return;
    g.stocks.restDays = 0x40;
    g.blackMarket.listings = g.blackMarket.listings.filter(l => !(l.kind === 'card' && DENY.cards.has(l.id)) && !(l.kind === 'tool' && DENY.tools.has(l.id)));
  }

  /** The total of a player's casinos (plot price and the levels built, as 02 §7.1 counts plots). */
  casinoWorth(p: Player): number {
    let w = 0;
    const g = this.game(), owner = p.id + 1;
    if (g) for (const f of g.board.facilities) if (f.owner === owner) w += hallWorth(f);
    return w;
  }

  /** The visit's own random stream (§5.3): seed, day, player, square. */
  visitRng(g: Game, p: Player): Rng {
    return new Rng(daySeed((g.rollSeed() ^ 0xca5170 ^ Math.imul(p.id + 1, 0x9e3779b1) ^ Math.imul(p.node + 1, 0x85ebca6b)) >>> 0, g.daysElapsed));
  }

  /**
   * A stop on a casino plot (19 §4): buy the plot (from cash), build the casino, raise it a level (up to 5);
   * someone else's casino: the visit (§5). Always handled here.
   */
  *landOnFacility(g: Game, p: Player, f: Facility): Flow<boolean> {
    const me = p.id + 1, god = g.objects.godType(p), human = g.isHuman(p);
    if (f.owner === 0) {
      if (p.sleepwalk || god === 12) return true;
      const price = this.plotPrice(g);
      if (price > p.cash) { if (human) yield* g.say(p.id, `您的${this.moneyWord()}不足！`); return true; }
      const yes = human
        ? (yield ask({ t: 'yesno', p: p.id, kind: 'buy-facility', text: f.level ? `${f.name}${HALL_NAMES[f.type] ?? '賭場'}（${f.level}級・無主）\n\n連同賭場一起買下:${this.cost(price)}\n\n是否買下？` : `${f.name}賭場用地\n\n費用:${this.cost(price)}\n\n是否買下此地？`, price })) as boolean
        : this.aiInvest(g, p, price);
      if (!yes) return true;
      f.owner = me;
      const months = LAND_LIMIT_MONTHS[g.settings.landLimitIndex];
      if (months) f.expire = addMonths(g.date, months);
      p.cash -= price; this.flow('buy', price);
      yield { t: 'buy', p: p.id, kind: 'facility', id: f.id, price };
      return true;
    }
    if (f.owner === me) {
      if (p.sleepwalk || f.level >= 5) return true;
      const cost = f.level === 0 ? this.buildCost(g) : this.upgradeCost(g), next = f.level + 1;
      if (cost > p.cash) { if (human) yield* g.say(p.id, `您的${this.moneyWord()}不足！`); return true; }
      const text = f.level === 0
        ? `${f.name}\n\n建設賭場（1級）:${this.cost(cost)}\n每次贏錢上限 ${this.price(this.cap(1))}\n\n是否建設？`
        : `${f.name}${HALL_NAMES[f.type] ?? '賭場'}\n\n升到${next}級:${this.cost(cost)}\n每次贏錢上限 ${this.price(this.cap(next))}\n\n是否升級？`;
      const yes = human ? (yield ask({ t: 'yesno', p: p.id, kind: f.level ? 'upgrade-facility' : 'build-casino', text, price: cost })) as boolean : this.aiInvest(g, p, cost);
      if (!yes) return true;
      let type = f.type;
      if (f.level === 0) {
        // The hall (19 §4): the human picks from the four plates, a computer by its own judgement.
        type = human ? yield* this.askHall(p, f, `建設費用 ${this.cost(cost)}`, false) : this.aiHall(g, p, f);
        if (type < 0) return true;
      }
      f.type = type;
      f.level = next;
      p.cash -= cost; this.flow('build', cost);
      yield { t: 'build', p: p.id, kind: 'facility', id: f.id, level: f.level, cost };
      return true;
    }
    // 工程車 (19 §3.6): it does not go in; Tools.construction takes the hall down a level after the stop.
    if (f.level >= 1 && (p.traffic & 0x83) === 3 && !p.sleepwalk && !p.hotel) return true;
    if (f.level >= 1) yield* this.visit(g, p, f);
    return true;
  }

  /** The human's choice of hall (the four plates, 19 §4): the hall's type, or -1 when cancelled. */
  *askHall(p: Player, f: Facility, text: string, cancellable: boolean, except?: number): Flow<number> {
    const options = HALLS.map(t => ({ label: HALL_NAMES[t], value: t, disabled: t === except, detail: C.GAME_NAMES[HALL_GAME[t]] }));
    const a = yield ask({ t: 'choose', p: p.id, title: `${f.name}：選擇賭場`, text, options, cancellable, screen: 'casino-hall' });
    return typeof a === 'number' && isHall(a) && a !== except ? a : cancellable ? -1 : this.aiHall(undefined, p, f);
  }

  /**
   * A computer's hall (19 §6): weighed by what the banker keeps (roulette's zero ×5 and hold'em's big hands most),
   * its character (乖寶寶 the steady baccarat, 大老奸 hold'em) and the halls already standing (one of each first).
   */
  aiHall(g: Game | undefined, p: Player, f: Facility): number {
    const style = CHARACTERS[p.character]?.personality ?? 1;
    const w: Record<number, number> = { 5: 4, 6: 3, 7: 3, 8: 4, 9: 4 };
    if (style === 0) w[7] += 3; else if (style === 2) { w[8] += 2; w[9] += 2; } else w[5] += 2;
    for (const o of g?.board.facilities ?? []) if (o !== f && o.level && isHall(o.type)) w[o.type] = Math.max(1, w[o.type] - 1);
    const rng = this.visitRng(g ?? this.game()!, p);
    let r = rng.below(HALLS.reduce((a, t) => a + w[t], 0));
    for (const t of HALLS) { r -= w[t]; if (r < 0) return t; }
    return 5;
  }

  /**
   * 改建卡 on a hall (19 §4): another of the four games, the level kept. The human picks; a computer on a rival's hall
   * turns it into 二十一點館 (the hall the banker wins least at), or 百家樂館 if it is one already.
   */
  *rebuildFacility(g: Game, p: Player, f: Facility, human: boolean): Flow<number> {
    if (human) return yield* this.askHall(p, f, `改建成哪一種賭場？（等級 ${f.level} 不變）`, true, f.type);
    void g;
    return f.type === 6 ? 7 : 6;
  }

  /**
   * What a game's result is worth to the visitor (19 §5.2): a win at most the cap; a loss the stake (×2 for a double
   * or a call) times the banker's big hand, without the level's cap — all the visitor's money for the biggest ones —
   * but never more than the visitor holds (`money`, 19 §5.1: nobody loses more than they have at the table).
   */
  static settle(result: C.CasinoResult, cap: number, money: number, pay = 1): { net: number; big: { mult: number; all: boolean; why: string } } {
    const big = C.bankerMultiplier(result), have = Math.max(0, money);
    // 財神 / 窮神 (19 §5.6): × what the visitor pays on a loss, then at most what they hold.
    const net = result.net > 0 ? Math.min(cap, result.net) : result.net === 0 ? 0 : -Math.min(have, Math.trunc((big.all ? have : -result.net * big.mult) * pay));
    return { net, big };
  }

  /** What the visitor can put on the table (19 §5.1): all their money (cash + bank), in whole chips (100 元). */
  static holding(p: Player): number { return Math.max(0, Math.floor((p.cash + p.bank) / 100) * 100); }

  /** 門票: 500..5,000 in hundreds (19 §5.0); the finale's by level (19 §5.5). */
  entryFee(rng: Rng, _level = 1): number { return 100 * (5 + rng.below(46)); }

  /** A computer's buy / build / upgrade (19 §6): when it keeps at least the level-1 cap in cash for the tables. */
  aiInvest(_g: Game, p: Player, cost: number): boolean {
    return cost <= 0 || p.cash - cost >= this.cap(1);
  }

  /** Why the banker is not at the table (19 §5.4): hospital, prison, 冬眠, 夢遊; else null. */
  bankerAway(b: Player): string | null {
    return b.hospital ? '住院中' : b.prison ? '坐牢中' : b.sleep ? '冬眠中' : b.sleepwalk ? '夢遊中' : null;
  }

  /**
   * The banker-absent slot (19 §5.4): four reels; the first stops on 0..top by level (Lv1 1, Lv2 2, Lv3 3, Lv4 5,
   * Lv5 8), the others on 0..9 — all three on 0 when the first is on its top, so the amount (the number × 10) never
   * passes the cap. Below 1,000 it is 1,000 (the reels show 0100).
   */
  slotDigits(rng: Rng, level: number): number[] {
    const top = SLOT_TOP[Math.max(1, Math.min(5, level))];
    const d0 = rng.below(top + 1);
    const d = d0 === top ? [d0, 0, 0, 0] : [d0, rng.below(10), rng.below(10), rng.below(10)];
    const n = d[0] * 1000 + d[1] * 100 + d[2] * 10 + d[3];
    return n < 100 ? [0, 1, 0, 0] : d;
  }

  /** A visit to someone else's casino (19 §5): one game, its result capped by the level, paid to / by the banker. */
  *visit(g: Game, p: Player, f: Facility): Flow {
    const banker = g.players[f.owner - 1], level = f.level, cap = this.cap(level);
    if (!banker || banker.bankrupt) return;
    const where = `${g.name(banker.id)}的${f.name}${HALL_NAMES[f.type] ?? '賭場'}`;
    const game = HALL_GAME[f.type] ?? 'roulette';
    if (f.tmpState >> 4 && f.tmpState & 0xf) { yield* g.say(undefined, `${where}查封中，今天不營業！`); return; }
    if (banker.ally === p.id + 1) { yield* g.say(undefined, `與${g.name(banker.id)}同盟中，免賭！`); return; }
    this.visits += 1;
    const st = this.stats[p.id] ??= emptyStats();
    st.visits += 1;
    const rng = this.visitRng(g, p);
    // No 門票 any more (the user 2026-11-26: 「門票去掉吧 改成水錢。進了誰的賭場 贏了的話 繳20%水錢」): the house's cut is
    // taken from a win instead (WATER, below). 財神 / 窮神 still change what the visitor pays on a loss (19 §5.6).
    const god = g.objects.godType(p), pay = GOD_PAY[god] ?? 1, godLine = GOD_CASINO[god] ? `${OBJECT_NAMES[god - 1]}附身：${GOD_CASINO[god]}` : '';
    const fee = 0;
    // 免費卡 (19 §3.6): one free bet of the minimum (a loss of it is not paid).
    let free = false;
    if (p.cards.includes(20) && (yield* g.cards.tryFree(p, banker.id, 0, { text: `進入${where}\n\n是否使用免費卡？\n（送一注最低注的免費注）` }))) free = true;
    if (!p.whoPlays || g.over || banker.bankrupt) return;
    const away = this.bankerAway(banker);
    if (away) {
      const digits = this.slotDigits(rng, level);
      const amount = (digits[0] * 1000 + digits[1] * 100 + digits[2] * 10 + digits[3]) * 10 * this.scale();
      yield { t: 'fx', kind: 'casino-auto', p: p.id, target: banker.id, node: p.node, data: { facility: f.id, level, cap, digits, amount, away, scale: this.scale(), text: `莊家${g.name(banker.id)}${away}，${g.name(p.id)}自動獲勝 ${this.price(amount)}！` } };
      this.flow('slot', amount);
      yield* this.payout(g, p, banker, amount);
      return;
    }
    const human = g.isHuman(p);
    // The stake (19 §5.1): from the table's minimum up to the cap, never more than the visitor holds (all-in below
    // the minimum); with nothing left the visitor only pays the 門票.
    // (the stake from the cash only: the deposit is locked, 19 §15; what is lost may still take it)
    // (never turned away for want of money: any stake up to the cap — a loss the cash does not cover makes the visitor
    // bankrupt, the deposit untouched; the user 2026-11-26 「籌碼不足以後不要拒絕進館了」「存款是不能動的」)
    const have = Infinity;
    const lo = Math.min(this.minStake(level), cap), hi = free ? lo : cap;
    let choice: CasinoChoice;
    if (human) {
      const a = (yield ask({ t: 'casino', p: p.id, phase: 'choose', game, hall: HALL_NAMES[f.type], banker: banker.id, facility: f.id, name: f.name, level, cap, min: lo, max: hi, mult: this.blind(), cash: p.cash + p.bank, fee, godLine, free } as never)) as unknown as CasinoChoice | undefined;
      choice = this.validChoice(game, a, lo, hi) ?? this.aiChoice(rng, game, p, lo, hi);
    } else choice = this.aiChoice(rng, game, p, lo, hi, god);
    // 福神 / 衰神 (19 §5.6): the outcome they force, the table dealt to match it (C.rigged and friends).
    const rig = this.godRig(rng, god, choice);
    // 真人對真人 (the user 2026-11-26: 「一個操作莊一個操作閒家，這樣雙方就不用都等著了」): a human banker opens the
    // roulette, the dice and the baccarat shoe by hand, and plays the house's hand at 21點 (hit or stand) and 德州撲克
    // (show down or concede after a call) — not under a god, whose outcome is forced (19 §5.6). A computer's visit too
    // (the user 2026-11-26: 「電腦進我的21點館 我沒辦法當莊家和電腦玩呢」): the human banker plays the house's side.
    const duel = g.isHuman(banker) && banker.id !== p.id && !banker.bankrupt && !g.settings.realtime && ruleOn(g.settings.level, 'casino-banker')
      ? { t: 'casino', p: banker.id, guest: p.id, game: choice.game, hall: HALL_NAMES[f.type], banker: banker.id, facility: f.id, name: f.name, level, cap, fee, cash: p.cash + p.bank, stake: choice.stake, bet: choice.bet }
      : null;
    const result = yield* this.play(rng, p, choice, human, have, rig, duel);
    // 路單 (the user 2026-11-26: 「百家樂…點點的分布圖…統計全圖的結果」): every 百家樂 hand of the map, the newest last
    if (result.game === 'baccarat') { this.road.push(result.winner === 'banker' ? 'B' : result.winner === 'player' ? 'P' : 'T'); if (this.road.length > ROAD_KEEP) this.road.splice(0, this.road.length - ROAD_KEEP); }
    // The visitor's win is capped by the level; what the visitor loses is the stake (×2 for a double or a call)
    // times the banker's big hand (19 §5.2), not capped: all the visitor's money for a royal flush.
    const settled = CasinoRules.settle(result, cap, p.cash + p.bank, pay), big = settled.big;
    // The free bet's loss is not paid (免費卡).
    const net = free && settled.net < 0 ? 0 : settled.net;
    // One line with the bet and the arithmetic (the ticker, the replay's caption).
    const line = C.resultLine(result, { net, cap, mult: big.mult, all: big.all, why: big.why }, n => this.price(n), this.moneyWord());
    const text = `${g.name(p.id)}在${where}${C.betLabel(result)} ${this.price(choice.stake)}：${line}${godLine && (rig || (pay !== 1 && result.net < 0)) ? `（${godLine}）` : ''}${free ? '（免費卡的免費注）' : ''}`;
    const extra = Math.max(0, Math.min(choice.stake, have - choice.stake));
    yield { t: 'fx', kind: 'casino-result', p: p.id, target: banker.id, node: p.node, data: { facility: f.id, name: f.name, hall: HALL_NAMES[f.type], fee, water: net > 0 ? this.water(net, f) : 0, level, cap, stake: choice.stake, extra, line, god, godLine, pay, result: result as unknown as Record<string, unknown>, net, raw: result.net, clipped: result.net > cap, mult: big.mult, all: big.all, why: big.why, human, text } };
    this.note(text, p.id, Math.abs(net) >= cap); // every visit on the ticker (a city off screen stays headless)
    // 水錢: the owner keeps WATER of a win (the visitor is paid the rest)
    if (net > 0) { const water = this.water(net, f); this.flow('won', net - water); yield* this.payout(g, p, banker, net - water); }
    else if (net < 0) {
      const bs = this.stats[banker.id] ??= emptyStats();
      st.lost += -net; bs.bankerIn += -net; this.flow('lost', -net);
      g.addHostility(p.id, banker.id, Math.trunc(-net / 100));
      yield* g.transfer(p.id, banker.id, -net, 1, '賭場輸款', true);
    }
  }

  /** 水錢 (the user 2026-11-26): the hall's cut of a visitor's win, WATER of it in hundreds — twice that while a 漲價卡 is on the hall. */
  water(net: number, f?: Facility): number {
    const up = f && f.tmpState >> 4 && !(f.tmpState & 0xf) ? 2 : 1;
    return Math.floor((net * WATER * up) / 100) * 100;
  }

  private *payout(g: Game, p: Player, banker: Player, amount: number): Flow {
    const st = this.stats[p.id] ??= emptyStats(), bs = this.stats[banker.id] ??= emptyStats();
    st.won += amount; st.biggest = Math.max(st.biggest, amount); bs.bankerOut += amount;
    g.addHostility(banker.id, p.id, Math.trunc(amount / 100));
    yield* g.transfer(banker.id, p.id, amount, 1, '賭場彩金', true);
  }

  /** The human's choice made safe: the hall's game, a known bet, the stake within lo..hi (hi = min(cap, holding)). */
  validChoice(game: C.CasinoGame, a: CasinoChoice | undefined, lo: number, hi: number): CasinoChoice | null {
    if (!a || typeof a !== 'object') return null;
    a = { ...a, game };
    const stake = Math.max(lo, Math.min(hi, Math.round(Number(a.stake) || 0)));
    if (a.game === 'roulette') {
      const b = a.bet as C.RouletteBet | undefined;
      const ok = b && ((['red', 'black', 'odd', 'even', 'low', 'high'] as string[]).includes(b.kind)
        || (b.kind === 'dozen' && [1, 2, 3].includes(b.n)) || (b.kind === 'number' && Number.isInteger(b.n) && b.n >= 0 && b.n <= 36));
      return { game: 'roulette', stake, bet: ok ? b : { kind: 'red' } };
    }
    if (a.game === 'baccarat') return { game: 'baccarat', stake, bet: (['player', 'banker', 'tie'] as string[]).includes(a.bet as string) ? a.bet : 'banker' };
    if (a.game === 'sicbo') return { game: 'sicbo', stake, bet: a.bet === 'small' ? 'small' : 'big' };
    return { game: a.game, stake };
  }

  /**
   * The computer at the table (19 §6): the hall's game, about an eighth of its money (乖寶寶 half that, 大老奸 half again
   * more) within the table's limits; roulette on red or black (a dozen now and then), baccarat on the banker (the player now and then).
   */
  aiChoice(rng: Rng, game: C.CasinoGame, p: Player, lo: number, hi: number, god = 0): CasinoChoice {
    const style = CHARACTERS[p.character]?.personality ?? 1;
    // About an eighth of its money (乖寶寶 half that, 大老奸 half again more), in thousands, within lo..hi; with a god
    // (19 §5.6): all it may under 大福神 / 大財神, twice under 小福神 / 小財神, the least under 衰神 / 窮神.
    const base = round(((p.cash + p.bank) / 8) * [0.5, 1, 1.5][style], 1000);
    const want = god === 4 || god === 2 ? hi : god === 3 || god === 1 ? base * 2 : god >= 5 && god <= 8 ? lo : base;
    const stake = Math.min(hi, Math.max(lo, want));
    if (game === 'roulette') {
      const k = rng.below(10);
      return { game, stake, bet: k < 4 ? { kind: 'red' } : k < 8 ? { kind: 'black' } : { kind: 'dozen', n: 1 + rng.below(3) } };
    }
    if (game === 'baccarat') return { game, stake, bet: rng.below(4) === 0 ? 'player' : 'banker' };
    if (game === 'sicbo') return { game, stake, bet: rng.below(2) ? 'big' : 'small' };
    return { game, stake };
  }

  /**
   * The outcome the visitor's god forces (19 §5.6): 大福神 a win, 大衰神 a loss; 小福神 / 小衰神 force it on a share x of
   * the visits so that the chance becomes 1.5 × the plain one (x = 0.5·q / (1 − q), at most all): P = x + (1 − x)·q.
   */
  godRig(rng: Rng, god: number, c: CasinoChoice): C.Rig {
    if (god === 4) return 'win';
    if (god === 8) return 'lose';
    if (god !== 3 && god !== 7) return null;
    const odds = C.baseOdds(c.game, c.bet), q = god === 3 ? odds.win : odds.lose;
    const x = q >= 2 / 3 ? 1 : (0.5 * q) / (1 - q);
    return rng.rand() / 32768 < x ? (god === 3 ? 'win' : 'lose') : null;
  }

  /**
   * Plays the chosen game (19 §5.2): the human answers the blackjack and hold'em moves, a computer by its strategy.
   * `have` is what the visitor holds: a double or a call adds at most what is left after the stake (doubling for
   * less / all-in); with nothing left there is no double, and hold'em goes to the showdown without a choice.
   */
  private *play(rng: Rng, p: Player, c: CasinoChoice, human: boolean, have = Infinity, rig: C.Rig = null, duel: Record<string, unknown> | null = null): Flow<C.CasinoResult> {
    const extra = Math.max(0, Math.min(c.stake, have - c.stake));
    // the banker opens the table (the answer is only the tap: what comes is the game's random stream as before)
    if (duel && (c.game === 'roulette' || c.game === 'baccarat' || c.game === 'sicbo')) yield ask({ ...duel, phase: 'open' } as never);
    switch (c.game) {
      case 'roulette': return C.rigged(rig, () => C.playRoulette(rng, c.stake, c.bet as C.RouletteBet));
      case 'baccarat': return C.rigged(rig, () => C.playBaccarat(rng, c.stake, c.bet as C.BaccaratBet));
      case 'sicbo': return C.rigged(rig, () => C.playSicbo(rng, c.stake, c.bet as C.SicboBet));
      case 'blackjack': {
        const t = C.bjDealFor(rng, rig), moves: C.BjMove[] = [];
        while (!t.done) {
          let m: C.BjMove;
          if (human) {
            const a = (yield ask({ t: 'casino', p: p.id, phase: 'blackjack', player: [...t.player], up: t.dealer[0], canDouble: t.player.length === 2 && extra > 0, double: extra, stake: c.stake } as never)) as unknown;
            m = a === 'hit' || a === 'stand' || a === 'double' ? a : C.bjBasic(t.player, t.dealer[0]);
          } else m = C.bjBasic(t.player, t.dealer[0]);
          if (m === 'double' && (extra <= 0 || t.player.length !== 2)) m = 'hit';
          if (m !== 'stand') C.bjRigDraw(t, rig);
          moves.push(m);
          C.bjMove(t, m);
        }
        // a human banker plays the house's hand: hit or stand, up to five cards (五小龍) — the rules' way when unanswered
        if (duel && !rig && !C.isBlackjack(t.player) && !C.isBlackjack(t.dealer) && C.bjValue(t.player).total <= 21) {
          while (t.dealer.length < 5 && C.bjValue(t.dealer).total < 21 && t.deck.length) {
            const a = (yield ask({ ...duel, phase: 'bj-dealer', dealer: [...t.dealer], player: [...t.player], doubled: t.doubled } as never)) as unknown;
            if (!(a === 'hit' || (a !== 'stand' && C.bjValue(t.dealer).total < 17))) break;
            t.dealer.push(t.deck.pop()!);
          }
          return C.bjSettle(t, c.stake, moves, extra, true);
        }
        return C.bjSettleFor(t, c.stake, moves, extra, rig, rng);
      }
      // (a god forces the outcome only where nobody decides by hand: a computer's visit to a computer's hall)
      case 'niuniu': return rig && !human && !duel ? C.rigged(rig, () => this.niuniuAuto(rng, p, c)) : yield* this.niuniu(rng, p, c, human, duel);
      case 'zjh': return rig && !human && !duel ? C.rigged(rig, () => this.zjhAuto(rng, p, c)) : yield* this.zjh(rng, p, c, human, duel);
      case 'holdem': {
        const t = C.holdemDealFor(rng, rig);
        let call: boolean;
        if (extra <= 0 || (!human && rig === 'win')) call = true; // all-in on the ante: the showdown costs nothing more
        else if (human) {
          const a = (yield ask({ t: 'casino', p: p.id, phase: 'holdem', hole: [...t.hole], board: [...t.board], stake: c.stake, call: extra } as never)) as unknown;
          call = a === 'call' ? true : a === 'fold' ? false : C.holdemCall(t);
        } else call = C.holdemCall(t);
        // a human banker, after the call: show down, or concede and pay the ante only
        if (duel && !rig && call && extra > 0) {
          const a = (yield ask({ ...duel, phase: 'he-banker', dealer: [...t.dealer], board: [...t.board], call: extra } as never)) as unknown;
          if (a === 'fold') return C.holdemBankerFold(t, c.stake);
        }
        return C.holdemSettleFor(t, c.stake, call, extra, rig, rng);
      }
    }
  }
}

/** 大富翁城 in a normal game (19 §9): the same casinos with the user's caps; normal money, settings and victory. */
export class ClassicCasino extends CasinoRules {
  constructor(readonly g: Game) {
    super();
    this.setup(g, true);
  }
  game(): Game { return this.g; }
  /** 重做 (19 §15): the deposits stay — the locked reserve and the public pool — never folded into the chips. */
  readonly keepDeposit = true;
  /** Plots, halls and their levels cost nothing (the user 2026-11-27: 「買地加升級建築是不用籌碼的」「完全免費」). */
  plotPrice(): number { return 0; }
  buildCost(): number { return 0; }
  upgradeCost(): number { return 0; }
  /** The lowest stake rises with the level, a tenth of the cap: 10 / 20 / 30 / 50 / 80 chips (the user 2026-11-27). */
  minStake(level: number): number { return Math.round(this.cap(level) / 10); }
  /** Nobody is ever away here (no prison, no hospital, no cards or tools): no 莊家不在 win (the user 2026-11-27). */
  bankerAway(): string | null { return null; }
  /** No tools and no cards here: every square is a game (the user 2026-11-26: 「用不了道具 用不了卡片」). */
  daily(g: Game | undefined = this.game()): void {
    super.daily(g);
    if (g) for (const p of g.players) { p.cards = []; p.tools = p.tools.map(() => 0); }
  }
  saveState(): unknown { return { slots: this.slots, meters: this.meters, spun: this.spun, lastStake: this.lastStake, road: this.road }; }
  loadState(s: unknown): void {
    const x = s as { slots?: Record<number, SlotRun>; meters?: Record<number, number>; spun?: Record<number, number>; lastStake?: Record<number, number>; road?: ('B' | 'P' | 'T')[] } | undefined;
    this.road = [...(x?.road ?? [])];
    this.slots = { ...(x?.slots ?? {}) };
    for (const r of Object.values(this.slots)) if (r.left < 0) r.left = 100;   // (an endless one of an older save: 100 more)
    // (these three had slid into the comment above and never came back from a save: found 2026-12-07)
    this.meters = { ...(x?.meters ?? {}) }; this.spun = { ...(x?.spun ?? {}) }; this.lastStake = { ...(x?.lastStake ?? {}) };
    // (a save from before the meter had its own place: the run's)
    for (const [id, r] of Object.entries(this.slots)) if (r.points && this.meters[Number(id)] === undefined) this.meters[Number(id)] = r.points;
  }
}

MAP_RULES[FINALE_MAP] = g => new ClassicCasino(g);
