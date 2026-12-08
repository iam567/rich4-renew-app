import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseBoard, type Board, type RawMap } from './board';
import { BUILD_COST, CAPS, CasinoRules, ClassicCasino, DENY, EV_HILO, EV_ROULETTE, EV_SICBO, EV_SLOT, HALLS, isHall, PLOT_PRICE, SLOT_TOP, UPGRADE_COST } from './casino-rules';
import { pack } from './date';
import type { Flow } from './flow';
import { FINALE_MAP, setFinaleBoard } from './finale';
import { CHIP_BADGES, CHIP_LINES, chipScore, FINALE_CHIP } from './chips';
import { attachLedger, Ledger } from './stats';
import { Game } from './game';
import * as C from './modules/casino';
import { Rng } from './rng';
import { loadWorld, saveWorld } from './save';
import type { Answer, GameSettings, Step } from './types';
import { applyOverlay, TYCOON_MAPS, World, type TycoonOverlay, type TycoonSettings } from './world';

// 大富翁城, the finale of 大富豪模式 and a normal map (docs/rules/19).
const KEYS: Record<number, string> = { 100: 'tokyo', 101: 'osaka', 102: 'sapporo', 103: 'kyushu', 104: 'okinawa', 105: 'finale' };
const file = (id: number) => fileURLToPath(new URL(`../../../editor/site/assets/remake/${KEYS[id]}.json`, import.meta.url));
const haveFinale = existsSync(file(FINALE_MAP));
const have = haveFinale && TYCOON_MAPS.every(id => existsSync(file(id)));
const raw = (id: number) => JSON.parse(readFileSync(file(id), 'utf8')) as RawMap & { tycoon?: TycoonOverlay };
const boards = (): Board[] => TYCOON_MAPS.map(id => { const r = raw(id); return applyOverlay(parseBoard(r), r.tycoon, id); });
const finaleBoard = () => applyOverlay(parseBoard(raw(FINALE_MAP)), undefined, FINALE_MAP);
const c = (rank: number, suit = 0) => suit * 13 + rank;   // 0 = 2 … 8 = 10, 9 J, 10 Q, 11 K, 12 A

function settings(seed: number, human = -1): TycoonSettings {
  return {
    mode: 'tycoon', maps: [...TYCOON_MAPS], players: Array.from({ length: 12 }, (_, i) => ({ character: i, human: i === human })),
    fundIndex: 1, traffic: 1, landLimitIndex: 0, startDate: pack(2026, 10, 16), seed,
  };
}

function play(w: { over: unknown }, flow: Flow, stop: (s: Step) => boolean, answer?: (s: Step) => Answer): Step[] {
  const seen: Step[] = [];
  let a: Answer;
  for (let r = flow.next(); !r.done; r = flow.next(a)) {
    const s = r.value;
    a = undefined;
    if ('ask' in s) {
      if (!answer) throw new Error(`computer players never ask: ${s.t}`);
      a = answer(s);
    }
    seen.push(s);
    if (stop(s) || w.over) break;
  }
  return seen;
}

function drain(flow: Flow<unknown>): Step[] { const out: Step[] = []; for (let r = flow.next(); !r.done; r = flow.next(undefined)) out.push(r.value); return out; }

/** A world where all but `keep` players have gone bankrupt (in their own cities), after some days of play. */
function nearFinale(seed: number, keep: number[], days = 40): World {
  const w = new World(settings(seed), boards());
  attachLedger(w.players);   // the whole game's statistics (the finale's chips come from them)
  play(w, w.run(), () => w.daysElapsed >= days);
  for (const p of w.players) if (!keep.includes(p.id) && !p.bankrupt) { w.mask(Math.max(0, p.map ?? 0)); drain(w.bankrupt(p, w.cities[Math.max(0, p.map ?? 0)])); }
  w.mask(w.view());
  return w;
}

describe('大富翁城 table games (deterministic streams)', () => {
  it("roulette pays 1:1, 2:1 and 35:1; zero loses the outside bets and is the house's ×5", () => {
    expect(C.rouletteWins({ kind: 'red' }, 1)).toBe(true);
    expect(C.rouletteWins({ kind: 'black' }, 0)).toBe(false);
    expect(C.rouletteWins({ kind: 'dozen', n: 3 }, 36)).toBe(true);
    expect(C.rouletteOdds({ kind: 'number', n: 7 })).toBe(35);
    const r = C.playRoulette(new Rng(7), 1000, { kind: 'number', n: 17 });
    expect(r.number).toBe(new Rng(7).below(37));
    expect(r.net).toBe(r.number === 17 ? 35000 : -1000);
    const zero: C.RouletteResult = { game: 'roulette', bet: { kind: 'red' }, number: 0, win: false, net: -1000 };
    expect(C.bankerMultiplier(zero)).toMatchObject({ mult: 5 });
  });

  it('blackjack: values, naturals 3:2, doubles, dealer stands on 17; dealer blackjack ×2, 五小龍 ×3', () => {
    expect(C.bjValue([c(12), c(5)])).toEqual({ total: 18, soft: true });
    expect(C.bjValue([c(12), c(12), c(9)])).toEqual({ total: 12, soft: false });
    expect(C.isBlackjack([c(12), c(10)])).toBe(true);
    // A double takes one card and settles at twice the stake: 6 + 4 + 10 = 20 against the dealer's 10 + 9 = 19.
    const t: C.BjTable = { deck: [c(3), c(8)], player: [c(4), c(2)], dealer: [c(8), c(7)], doubled: false, done: false };
    C.bjMove(t, 'double');
    expect(t.doubled && t.done).toBe(true);
    expect(C.bjSettle(t, 1000, ['double']).net).toBe(2000);
    expect(C.bjSettle({ deck: [], player: [c(12), c(9)], dealer: [c(8), c(7)], doubled: false, done: true }, 1000, []).net).toBe(1500);
    const soft = { deck: [c(0)], player: [c(8), c(7)], dealer: [c(12), c(4)], doubled: false, done: true };
    expect(C.bjSettle(soft, 1000, ['stand']).outcome).toBe('win');   // 19 against A-6 (soft 17, stands)
    expect(soft.dealer.length).toBe(2);
    expect(C.bjBasic([c(7), c(0)], c(4))).toBe('double');      // 11 vs 6
    expect(C.bjBasic([c(8), c(4)], c(8))).toBe('hit');         // 16 vs 10
    expect(C.bjBasic([c(8), c(4)], c(3))).toBe('stand');       // 16 vs 5
    expect(C.bjBasic([c(12), c(5)], c(5))).toBe('stand');      // soft 18 vs 7
    const dbj = C.bjSettle({ deck: [], player: [c(8), c(7)], dealer: [c(12), c(10)], doubled: false, done: true }, 1000, []);
    expect(C.bankerMultiplier(dbj)).toMatchObject({ mult: 2, all: false });
    const five: C.BlackjackResult = { game: 'blackjack', player: [c(8), c(6)], dealer: [c(0), c(1), c(0), c(0), c(7)], doubled: false, moves: ['stand'], outcome: 'lose', net: -1000 };
    expect(C.bjValue(five.dealer).total).toBe(18);
    expect(C.bankerMultiplier(five)).toMatchObject({ mult: 3 });
  });

  it("baccarat follows the tableau, pays the banker less 5%; the winner's natural ×2, pair ×3", () => {
    for (let seed = 1; seed < 200; seed++) {
      const r = C.playBaccarat(new Rng(seed), 1000, 'banker');
      expect(r.pt).toBe(C.bacTotal(r.player));
      expect(r.bt).toBe(C.bacTotal(r.banker));
      if (r.winner === 'banker') expect(r.net).toBe(950);
      if (r.winner === 'tie') expect(r.net).toBe(0);
      if (r.winner === 'player') expect(r.net).toBe(-1000);
      if (r.pt >= 8 && r.player.length === 2) expect(r.banker.length).toBe(2);
    }
    const lost = (player: number[], banker: number[]): C.BaccaratResult =>
      ({ game: 'baccarat', bet: 'player', player, banker, pt: C.bacTotal(player), bt: C.bacTotal(banker), winner: 'banker', net: -1000 });
    expect(C.bankerMultiplier(lost([c(0), c(1)], [c(4), c(1, 1)]))).toMatchObject({ mult: 2 });   // banker 6 + 3 = 9
    expect(C.bankerMultiplier(lost([c(0), c(1)], [c(2), c(2, 1)]))).toMatchObject({ mult: 3 });   // banker pair of 4s
    expect(C.bankerMultiplier(lost([c(0), c(1)], [c(2), c(1, 1), c(0)]))).toMatchObject({ mult: 1 });
  });

  it("hold'em ranks hands, settles a call 1:1 on both stakes; the dealer's 葫蘆 ×2 … 皇家同花順 all", () => {
    expect(C.bestHand([c(12), c(11), c(10), c(9), c(8), c(0, 1), c(1, 2)]).name).toBe('同花順');
    expect(C.bestHand([c(12, 0), c(12, 1), c(3, 2), c(3, 3), c(3, 0), c(5), c(7)]).name).toBe('葫蘆');
    expect(C.bestHand([c(12, 0), c(0, 1), c(1, 2), c(2, 3), c(3, 0), c(9), c(10, 2)]).name).toBe('順子');
    const r = C.holdemSettle(C.holdemDeal(new Rng(9)), 1000, true);
    expect(r.board.length).toBe(5);
    expect([2000, -2000, 0]).toContain(r.net);
    expect(C.holdemSettle(C.holdemDeal(new Rng(9)), 1000, false).net).toBe(-1000);
    const lose = (dealer: number[], board: number[]): C.HoldemResult => ({ game: 'holdem', hole: [c(0, 3), c(1, 3)], dealer, board, called: true, outcome: 'lose', playerHand: '', dealerHand: '', net: -2000 });
    expect(C.bankerMultiplier(lose([c(5), c(5, 1)], [c(5, 2), c(9), c(9, 1), c(1, 2), c(2, 2)]))).toMatchObject({ mult: 2 });
    expect(C.bankerMultiplier(lose([c(5), c(5, 1)], [c(5, 2), c(5, 3), c(9, 1), c(1, 2), c(2, 2)]))).toMatchObject({ mult: 5 });
    expect(C.bankerMultiplier(lose([c(4), c(5)], [c(6), c(7), c(8), c(1, 2), c(2, 3)]))).toMatchObject({ mult: 10 });
    expect(C.bankerMultiplier(lose([c(12), c(11)], [c(10), c(9), c(8), c(1, 2), c(2, 3)]))).toMatchObject({ all: true });
  });

  it('骰寶 pays 大/小 1:1; any triple loses ×10, three sixes take everything', () => {
    for (let seed = 1; seed < 300; seed++) {
      const r = C.playSicbo(new Rng(seed), 1000, 'big');
      expect(r.total).toBe(r.dice[0] + r.dice[1] + r.dice[2]);
      expect(r.win).toBe(!r.triple && r.total >= 11);
    }
    const t = (d: number): C.SicboResult => ({ game: 'sicbo', bet: 'small', dice: [d, d, d], total: 3 * d, triple: true, win: false, net: -1000 });
    expect(C.bankerMultiplier(t(2))).toMatchObject({ mult: 10, all: false });
    expect(C.bankerMultiplier(t(6))).toMatchObject({ all: true });
  });

  it('settles a visit: the win capped by the level, the loss uncapped (up to all the money)', () => {
    const win: C.RouletteResult = { game: 'roulette', bet: { kind: 'number', n: 7 }, number: 7, win: true, net: 35 * 3000 };
    expect(CasinoRules.settle(win, CAPS[2], 500000).net).toBe(20000);
    const royal: C.HoldemResult = { game: 'holdem', hole: [], dealer: [c(12), c(11)], board: [c(10), c(9), c(8), c(1, 2), c(2, 3)], called: true, outcome: 'lose', playerHand: '', dealerHand: '', net: -20000 };
    expect(CasinoRules.settle(royal, CAPS[1], 345678).net).toBe(-345678);
    const sic: C.SicboResult = { game: 'sicbo', bet: 'big', dice: [3, 3, 3], total: 9, triple: true, win: false, net: -8000 };
    // Never more than the visitor holds (19 §5.1): 1,000 left, the ×10 triple takes the 1,000.
    expect(CasinoRules.settle(sic, CAPS[1], 1000).net).toBe(-1000);
    expect(CasinoRules.settle(sic, CAPS[1], 500000).net).toBe(-80000);
  });

  it('the banker-away slot: first reel by level, the rest 0 when it tops out, never past the cap, at least 1,000', () => {
    const rules = new (class extends CasinoRules { game() { return undefined; } })();
    for (let level = 1; level <= 5; level++) {
      for (let seed = 1; seed < 400; seed++) {
        const d = rules.slotDigits(new Rng(seed * 31 + level), level);
        const amount = (d[0] * 1000 + d[1] * 100 + d[2] * 10 + d[3]) * 10;
        expect(d[0]).toBeLessThanOrEqual(SLOT_TOP[level]);
        if (d[0] === SLOT_TOP[level]) expect(d.slice(1)).toEqual([0, 0, 0]);
        expect(amount).toBeLessThanOrEqual(CAPS[level]);
        expect(amount).toBeGreaterThanOrEqual(1000);
      }
    }
    for (let seed = 1; seed < 200; seed++) {
      const fee = rules.entryFee(new Rng(seed));
      expect(fee % 100).toBe(0);
      expect(fee).toBeGreaterThanOrEqual(500);
      expect(fee).toBeLessThanOrEqual(5000);
    }
  });
});

describe.skipIf(!haveFinale)('大富翁城 as a normal map (19 §9)', () => {
  const classic = (n: number, seed: number): GameSettings => ({
    mapId: FINALE_MAP, players: Array.from({ length: n }, (_, i) => ({ character: i * 3, human: false })),
    fundIndex: 1, traffic: 1, landLimitIndex: 0, daysLimitIndex: 3, victoryIndex: 0, startDate: pack(2026, 10, 16), seed,
  });

  it('builds the redone city (19 §15): 41 squares, 14 plots, 5 拉霸機, 2 骰寶, 3 輪盤, 3 比大小, nothing else', () => {
    const b = finaleBoard();
    expect(b.nodes.length).toBe(41);
    expect(b.lands.length).toBe(0);
    expect(b.companies.length).toBe(0);
    expect(b.facilities.length).toBe(14);
    const at = (ev: number) => b.nodes.filter(n => n.event === ev).map(n => n.id);
    expect(at(EV_SLOT)).toEqual([1, 10, 23, 26, 39]);
    expect(at(EV_SICBO)).toEqual([14, 22]);
    expect(at(EV_ROULETTE)).toEqual([11, 30, 33]);
    expect(at(EV_HILO)).toEqual([17, 29, 34]);
    for (const e of [2, 3, 4, 5, 10, 11, 12, 13, 14, 15]) expect(b.nodes.filter(n => n.event === e).length, `event ${e}`).toBe(0);
    expect(b.nodes.filter(n => n.event === 0 && !n.ref).length).toBe(0);
  });

  for (const n of [2, 4]) {
    it(`plays a computers' game of ${n} on it to the end (halls only, no stocks, nothing denied)`, () => {
      const g = new Game(classic(n, 40 + n), finaleBoard());
      expect(g.rules).toBeInstanceOf(ClassicCasino);
      const steps = play(g, g.run(), () => g.daysElapsed > 400);
      expect(g.over).toBeTruthy();
      const halls = g.board.facilities.filter(f => f.level);
      for (const f of halls) expect(isHall(f.type), `${f.name} type ${f.type}`).toBe(true);
      expect(steps.some(s => s.t === 'fx' && (s.kind === 'casino-result' || s.kind === 'casino-auto'))).toBe(true);
      expect(steps.some(s => s.t === 'fx' && s.kind === 'stock-trade')).toBe(false);
      for (const s of steps) {
        if (s.t === 'fx' && s.kind === 'news') expect(DENY.news.has(Number(s.data?.id)), `news ${s.data?.id}`).toBe(false);
        if (s.t === 'fx' && s.kind === 'fate') expect(DENY.fate.has(Number(s.data?.id)), `fate ${s.data?.id}`).toBe(false);
      }
      for (const p of g.players) for (const id of p.cards) expect(DENY.cards.has(id)).toBe(false);
      // The money game has none of the chips finale's rules: no blinds, no road tax, no chip coupons (19 §9).
      expect(steps.some(s => s.t === 'fx' && (s.kind === 'finale-square' || s.kind === 'finale-blinds'))).toBe(false);
      const r = g.rules as ClassicCasino;
      expect(r.blind()).toBe(1);
      expect([1, 2, 3, 4, 5].map(l => r.cap(l))).toEqual(CAPS.slice(1));
      expect([1, 2, 3, 4, 5].map(l => r.minStake(l))).toEqual(CAPS.slice(1).map(c => c / 10));
      expect(r.bankerAway()).toBe(null);
      // no tools or cards on this map (19 §15)
      for (const p of g.players) { expect(p.cards).toEqual([]); expect(p.tools.some(Boolean)).toBe(false); }
    });
  }

  it('骰寶 and 拉霸機 squares (19 §15): the cash at stake, losses into everyone\'s deposit, big prizes out of the deposits', () => {
    const g = new Game(classic(3, 5), finaleBoard());
    const [a, b, c] = g.players, r = g.rules as ClassicCasino;
    for (const p of g.players) Object.assign(p, { whoPlays: 1, cash: 100_000, bank: 30_000 });
    const land = (p: typeof a, ev: number, answer: (s: Step) => Answer) => { p.node = g.board.nodes.find(n => n.event === ev)!.id; return play(g, (g as unknown as { land(p: unknown): Flow }).land(p), () => false, answer); };
    // 骰寶: one throw against the house; a loss goes into the three deposits evenly
    for (let i = 0; i < 12; i++) {
      g.daysElapsed = i;
      const before = [a.cash, a.bank, b.bank, c.bank];
      const steps = land(a, EV_SICBO, () => ({ bet: 'big', stake: 1000 }) as unknown as Answer);
      const res = steps.find(s => s.t === 'fx' && s.kind === 'csicbo-result') as unknown as { data: { win: boolean; got: number } };
      if (res.data.win) expect(a.cash).toBe(before[0] + 1000);
      else { expect(a.cash).toBe(before[0] - 1000); expect(a.bank + b.bank + c.bank).toBe(before[1] + before[2] + before[3] + 1000); }
    }
    // 拉霸機: the console — two games by hand, then 自動 10: back to the map, two games now and two at every turn
    // (anyone's); landing again offers 繼續自動 / 停止拉霸; it stops by itself when the ten are done
    const cash0 = b.cash;
    let hand = 0;
    land(b, EV_SLOT, s => {
      if (s.t !== ('casino-slot' as never)) return undefined as unknown as Answer;
      return (hand++ < 2 ? { spin: 1000 } : { stake: 1000, auto: 10 }) as unknown as Answer;
    });
    expect(hand).toBe(3);
    expect(r.slots[b.id]).toMatchObject({ stake: 1000, left: 8, spins: 2 });
    expect(r.spun[b.id]).toBe(4);
    expect(b.cash).not.toBe(cash0);
    land(b, EV_SLOT, s => (s.t === ('casino-slot' as never) ? 'keep' : undefined) as unknown as Answer);
    expect(r.slots[b.id]).toMatchObject({ left: 8 });
    drain(r.turnHold(g, a));
    expect(r.slots[b.id]).toMatchObject({ left: 6, spins: 4 });
    for (let k = 0; k < 3; k++) drain(r.turnHold(g, c));
    expect(r.slots[b.id]).toBeUndefined();
    // 停止拉霸 on the square, then 離開
    land(b, EV_SLOT, s => (s.t === ('casino-slot' as never) ? { stake: 1000, auto: 30 } : undefined) as unknown as Answer);
    expect(r.slots[b.id]).toMatchObject({ left: 28 });
    let n = 0;
    land(b, EV_SLOT, s => (s.t === ('casino-slot' as never) ? (n++ === 0 ? 'stop' : 'leave') : undefined) as unknown as Answer);
    expect(r.slots[b.id]).toBeUndefined();
    // a win comes out of every deposit evenly; one that runs out leaves the rest to the others
    Object.assign(a, { bank: 10_000 }); Object.assign(b, { bank: 30_000 }); Object.assign(c, { bank: 1_000, cash: 5_000 });
    const cash = c.cash;
    expect(drain(r.payBig(g, c, 9_000, 'test')).length).toBe(1);
    expect([a.bank, b.bank, c.bank, c.cash]).toEqual([6_000, 26_000, 0, cash + 9_000]);
    // never more than the pool
    drain(r.payBig(g, c, 1_000_000, 'test'));
    expect([a.bank, b.bank, r.pool(g)]).toEqual([0, 0, 0]);
    // 輪盤 and 比大小 squares: a win out of the pool, a loss into it
    Object.assign(a, { bank: 50_000, cash: 100_000 }); Object.assign(b, { bank: 50_000 }); Object.assign(c, { bank: 50_000 });
    for (let i = 0; i < 6; i++) {
      g.daysElapsed = 100 + i;
      const total = () => g.players.reduce((t, q) => t + q.cash + q.bank, 0), t0 = total();
      land(a, EV_ROULETTE, () => ({ bet: { kind: 'red' }, stake: 1000 }) as unknown as Answer);
      expect(total()).toBe(t0);   // money only moves between the players
      land(a, EV_HILO, s => ((s as unknown as { step: number }).step === 0 ? { stake: 1000, guess: 'high' } : 'stop') as unknown as Answer);
      expect(total()).toBe(t0);
    }
    // out of the game: the deposit left goes to the others evenly
    Object.assign(a, { bank: 9_000, placed: true }); const bb = b.bank, cb = c.bank;
    drain(g.bankrupt(a));
    expect([a.bank, b.bank - bb, c.bank - cb]).toEqual([0, 4_500, 4_500]);
  });

  it('plot, hall and levels are free (the user 2026-11-27); a computer takes them with any chips', () => {
    const g = new Game(classic(2, 7), finaleBoard());
    const f = g.board.facilities[0], p = g.players[1];
    Object.assign(p, { whoPlays: 2, cash: 500, bank: 0, node: f.id });
    Object.assign(f, { owner: 0, level: 0, type: 0 });
    g.priceIndex = 2;
    const step = () => drain(g.rules!.landOnFacility!(g, p, f) as Flow<unknown>);
    step();
    expect(f.owner).toBe(p.id + 1);
    for (let lv = 1; lv <= 5; lv++) { step(); expect(f.level).toBe(lv); }
    expect(p.cash).toBe(500);
    expect(f.fees[0]).toBe(UPGRADE_COST);
  });

  it('a bankrupt player\'s halls stay built and ownerless, nothing auctioned; the next to land buys one with its hall (the user 2026-11-26)', () => {
    const g = new Game(classic(3, 9), finaleBoard());
    const [a, b] = g.players;
    for (const p of g.players) { p.whoPlays = 2; p.placed = true; p.human = false; }
    Object.assign(b, { human: true, whoPlays: 1 });   // (a human still in: the game goes on)
    g.board.facilities.slice(0, 5).forEach((f, i) => Object.assign(f, { owner: a.id + 1, level: 3, type: 5 + i }));
    Object.assign(a, { cash: 100, bank: 3_000 });
    const steps = drain(g.transfer(a.id, b.id, 5_000, 1, 'test'));
    expect(a.bankrupt).toBe(true);
    expect(g.board.facilities.slice(0, 5).every(f => f.owner === 0 && f.level === 3)).toBe(true);
    // b lands on one and buys it, the hall with it
    const f = g.board.facilities[0];
    b.cash = 1_000_000;
    play(g, g.rules!.landOnFacility!(g, b, f) as unknown as Flow, () => false, (s: Step) => (s.t === 'yesno' ? true : undefined) as unknown as Answer);
    expect([f.owner, f.level]).toEqual([b.id + 1, 3]);
    expect(steps.some(s => s.t === 'fx' && String(s.kind).includes('auction'))).toBe(false);
  });

  it('plays in chips with a locked deposit (19 §15): no ATM, loan or bank settlement; out when the cash is gone', () => {
    const g = new Game(classic(3, 9), finaleBoard());
    expect(g.rules!.chipsOnly).toBe(true);
    expect(g.rules!.noLoans).toBe(true);
    expect(g.rules!.keepDeposit).toBe(true);
    for (const p of g.players) expect(p.cash + p.bank).toBe(g.fund);
    const [a, b] = g.players;
    for (const p of g.players) p.whoPlays = 2;
    // the deposit stays where it is at the next turn (not folded into the chips)
    const bank = b.bank;
    drain(g.turnStart(b));
    expect(b.bank).toBe(bank);
    // a payment beyond the cash: the cash only — the deposit is never touched (the user 2026-11-26 「存款是不能動的」) — then out
    Object.assign(a, { cash: 1_000, bank: 2_000 });
    const got = b.cash;
    drain(g.transfer(a.id, b.id, 2_500, 1, 'test'));
    expect([a.cash, b.cash - got]).toEqual([0, 1_000]);
    // no cash left: out after that turn, the deposit stays in the pool (an all-computer game then ends: no human left)
    play(g, g.run(), () => a.bankrupt);
    expect(a.bankrupt).toBe(true);
    // No bank settlement at a month's end.
    const h = new Game(classic(2, 11), finaleBoard());
    const steps = play(h, h.run(), () => h.monthsElapsed > 0);
    expect(h.monthsElapsed).toBe(1);
    expect(steps.some(s => s.t === 'fx' && s.kind === 'month-report')).toBe(false);
  });

  it('leaves every other map alone (no map rules there)', () => {
    const r = JSON.parse(readFileSync(file(100), 'utf8')) as RawMap;
    const g = new Game({ ...classic(2, 1), mapId: 100 }, parseBoard(r));
    expect(g.rules).toBeUndefined();
  });
});

describe.skipIf(!haveFinale)('大富翁城 cards and tools (19 §3.6)', () => {
  const setup = (seed = 3) => {
    const g = new Game({ mapId: FINALE_MAP, players: [0, 3, 6].map(c => ({ character: c, human: false })), fundIndex: 1, traffic: 1, landLimitIndex: 0, daysLimitIndex: 3, victoryIndex: 0, startDate: pack(2026, 10, 16), seed }, finaleBoard());
    for (const p of g.players) Object.assign(p, { whoPlays: 2, cash: 500_000, bank: 0 });
    return g;
  };
  /** Drives a flow, answering the questions with `answer` (undefined: the default). */
  const drive = <T>(flow: Flow<T>, answer: (s: Step) => Answer = () => undefined): { steps: Step[]; value: T } => {
    const steps: Step[] = []; let a: Answer;
    for (let r = flow.next(); ; r = flow.next(a)) { if (r.done) return { steps, value: r.value as T }; steps.push(r.value); a = 'ask' in r.value ? answer(r.value) : undefined; }
  };
  const play = (g: Game, p: Game['players'][number], id: number, answer: (s: Step) => Answer) => {
    p.cards.push(id);
    return drive((g.cards as unknown as { play(p: unknown, id: number, human: boolean): Flow<boolean> }).play(p, id, true), answer);
  };
  const spot = (ref: number) => (s: Step) => { const q = s as unknown as { t: string; spots?: { id: number }[] }; return (q.t === 'pick-map' ? q.spots!.findIndex(x => x.id === ref) : undefined) as Answer; };
  const hall = (g: Game, i: number, owner: number, level: number, type = 5) => Object.assign(g.board.facilities[i], { owner: owner + 1, level, type, tmpState: 0 });

  it('真人對真人 (the user 2026-11-26): a human banker opens the table, plays the house at 21點, may concede at 德州; off for an older room', () => {
    const asked = (type: number, answer: (q: Record<string, unknown>) => Answer, level?: string) => {
      const g = setup(21), [a, b] = g.players;
      a.human = true; b.human = true; a.whoPlays = 1; b.whoPlays = 1; g.settings.level = level;
      const f = hall(g, 0, a.id, 3, type);
      b.node = g.board.nodes.find(n => n.ref === f.id + 4000)!.id;
      const asks: Record<string, unknown>[] = [];
      const { steps } = drive(g.rules!.landOnFacility!(g, b, f), s => { const q = s as unknown as Record<string, unknown>; asks.push(q); return answer(q); });
      const res = steps.find(s => s.t === 'fx' && s.kind === 'casino-result') as unknown as { data: { result: C.CasinoResult; net: number } };
      return { asks: asks.filter(q => q.t === 'casino'), res: res.data, a, b };
    };
    const bet = (q: Record<string, unknown>) => (q.phase === 'choose' ? { game: q.game, stake: 3000, bet: q.game === 'roulette' ? { kind: 'red' } : q.game === 'sicbo' ? 'big' : q.game === 'baccarat' ? 'player' : undefined } : undefined) as Answer;
    // 百家樂: the guest bets, the banker opens
    const r = asked(7, bet);
    expect(r.asks.map(q => [q.phase, q.p])).toEqual([['choose', r.b.id], ['open', r.a.id]]);
    expect(r.asks[1]).toMatchObject({ guest: r.b.id, stake: 3000, game: 'baccarat' });
    // an older phone in the room: the house plays itself, no banker question
    expect(asked(7, bet, '1.3.0').asks.map(q => q.phase)).toEqual(['choose']);
    // 牛牛 (19 §15): the guest's ×bet on four cards, then the human banker's double
    const nn = asked(5, q => (q.phase === 'choose' ? bet(q) : q.side === 'guest' ? 2 : 'double') as Answer);
    expect(nn.asks.map(q => [q.phase, q.side ?? '', q.p])).toEqual([['choose', '', nn.b.id], ['niuniu', 'guest', nn.b.id], ['niuniu', 'banker', nn.a.id]]);
    const nr = nn.res.result as C.NiuniuResult;
    expect([nr.game, nr.bet, nr.double]).toEqual(['niuniu', 2, true]);
    expect(Math.abs(nr.net)).toBe(3000 * 2 * 2 * nr.mult);
    // 21點: the guest stands, the banker stands at once → the house keeps its two cards
    for (let tries = 0; tries < 30; tries++) {
      const bj = asked(6, q => (q.phase === 'choose' ? bet(q) : 'stand') as Answer);
      if (bj.asks.length < 3) continue; // a natural ends the hand at once
      const dq = bj.asks.find(q => q.phase === 'bj-dealer')!;
      expect(dq.p).toBe(bj.a.id);
      const res = bj.res.result as C.BlackjackResult;
      expect(res.dealer).toEqual(dq.dealer);
      break;
    }
    // 德州: the guest calls, the banker concedes → the guest wins the ante only, the board stays at the flop
    const he = asked(8, q => (q.phase === 'choose' ? bet(q) : q.phase === 'holdem' ? 'call' : 'fold') as Answer);
    expect(he.asks.map(q => q.phase)).toEqual(['choose', 'holdem', 'he-banker']);
    expect((he.res.result as C.HoldemResult).bankerFold).toBe(true);
    expect(he.res.net).toBe(3000);
    expect((he.res.result as C.HoldemResult).board).toHaveLength(3);
    // 炸金花 (19 §15): the visitor's moves and the human banker's, three hands, the sum paid
    const z = asked(9, q => (q.phase === 'choose' ? bet(q) : 'show') as Answer);
    const res = z.res.result as C.ZjhResult;
    expect(res.game).toBe('zjh');
    expect(res.hands.length).toBe(3);
    expect(z.asks.filter(q => q.phase === 'zjh' && q.side === 'banker').every(q => q.p === z.a.id)).toBe(true);
    expect(z.asks.filter(q => q.phase === 'zjh' && q.side === 'guest').every(q => q.p === z.b.id)).toBe(true);
    expect(res.net).toBe(res.hands.reduce((t, h) => t + h.net, 0));
  });

  it('購地卡 buys the hall at what was paid for it; 怪獸卡 empties a hall; 惡魔卡 takes every hall of one owner down a level', () => {
    const g = setup(), [a, b, c] = g.players;
    const f0 = hall(g, 0, b.id, 3, 8), f1 = hall(g, 1, b.id, 1, 6), f2 = hall(g, 2, b.id, 5, 9), f3 = hall(g, 3, c.id, 4, 5);
    a.node = g.board.nodes.find(n => n.ref === f0.id + 4000)!.id;
    const cash = a.cash;
    expect(play(g, a, 3, () => undefined).value).toBe(true);
    expect([f0.owner, f0.level, f0.type]).toEqual([a.id + 1, 3, 8]);
    expect(cash - a.cash).toBe((PLOT_PRICE + BUILD_COST + 2 * UPGRADE_COST) * g.priceIndex);
    play(g, a, 10, spot(f1.id + 4000));
    expect([f1.level, f1.type, f2.level, f3.level, f0.level]).toEqual([0, 0, 4, 4, 3]);   // b's halls only
    play(g, a, 11, spot(f3.id + 4000));
    expect([f3.owner, f3.level]).toEqual([c.id + 1, 0]);
  });

  it('查稅卡 only on hall owners; 漲價卡 only on one\'s own hall, its 水錢 ×2', () => {
    const g = setup(), [a, b] = g.players;
    g.players.forEach((p, i) => Object.assign(p, { placed: true, node: g.board.nodes[3 + i].id }));
    const f = hall(g, 0, b.id, 3);
    let offered: number[] = [];
    play(g, a, 26, s => { const q = s as unknown as { spots?: { id: number }[] }; offered = q.spots?.map(x => x.id) ?? []; return 0 as Answer; });
    expect(offered).toEqual([b.id]);
    expect(DENY.cards.has(27)).toBe(false);
    let refs: number[] = [];
    play(g, b, 27, s => { const q = s as unknown as { t: string; spots?: { id: number }[] }; refs = q.spots?.map(x => x.id) ?? []; return 0 as Answer; });
    expect(refs).toEqual([f.id + 4000]);
    expect(f.tmpState).toBe(0x50);
    // A win while it lasts: the 水錢 doubled (no 門票 any more, the user 2026-11-26)
    const r = g.rules as unknown as { water(net: number, f?: unknown): number };
    expect(r.water(10_000, f)).toBe(4_000);
    f.tmpState = 0;
    expect(r.water(10_000, f)).toBe(2_000);
    expect(r.water(10_000)).toBe(2_000);
  });

  it('免費卡: one free bet of the minimum, its loss not paid; no 門票 to pass on (嫁禍卡 not asked); a win pays the 水錢', () => {
    const g = setup(9), [a, b] = g.players;
    const f = hall(g, 0, a.id, 5, 9);
    let freeLoss = 0;
    for (let i = 0; i < 40 && freeLoss === 0; i++) {
      Object.assign(b, { cash: 500_000, node: g.board.nodes[i % g.board.nodes.length].id, cards: [20] });
      g.daysElapsed = i;
      const { steps } = drive(g.rules!.landOnFacility!(g, b, f));
      expect(steps.some(s => s.t === 'fx' && s.kind === 'casino-fee')).toBe(false);
      const res = steps.find(s => s.t === 'fx' && s.kind === 'casino-result') as unknown as { data: { stake: number; raw: number; net: number } };
      expect(b.cards).toEqual([]);
      expect(res.data.stake).toBe(8000);   // a Lv5 hall's minimum (a tenth of the cap)
      if (res.data.raw < 0) { expect(res.data.net).toBe(0); expect(b.cash).toBe(500_000); freeLoss++; }
    }
    expect(freeLoss).toBe(1);
    // 嫁禍卡: nothing to pass on at a hall — never asked; a win is paid less the 水錢 (the owner keeps it)
    b.human = true; b.whoPlays = 1;
    let won = false;
    for (let i = 0; i < 60 && !won; i++) {
      Object.assign(b, { cash: 500_000, node: g.board.nodes[i % g.board.nodes.length].id, cards: [19] }); a.cash = 500_000;
      g.daysElapsed = 100 + i;
      let framed = false;
      const { steps } = drive(g.rules!.landOnFacility!(g, b, f), s => {
        const q = s as unknown as { t: string; phase?: string };
        if (q.t === 'choose') { framed = true; return 0 as Answer; }
        if (q.t === 'casino' && q.phase === 'choose') return { game: 'sicbo', stake: 5000, bet: 'big' } as unknown as Answer;
        return undefined;
      });
      expect(framed).toBe(false);
      expect(b.cards).toEqual([19]);
      const res = (steps.find(s => s.t === 'fx' && s.kind === 'casino-result') as unknown as { data: { net: number; water: number } }).data;
      if (res.net > 0) {
        won = true;
        expect(res.water).toBe(Math.floor(res.net * 0.2 / 100) * 100);
        expect(b.cash).toBe(500_000 + res.net - res.water);
        expect(a.cash).toBe(500_000 - res.net + res.water);
      }
    }
    expect(won).toBe(true);
  });

  it('飛彈 a level, 核子飛彈 back to an empty owned plot; 機器工人 +2, 工程車 a level and no visit', () => {
    const g = setup(), [a, b] = g.players;
    const f = hall(g, 0, b.id, 4);
    drive((g.tools as unknown as { blast(p: unknown, x: number, y: number, half: number, nuke: boolean): Flow<unknown> }).blast(a, f.x, f.y, 1, false));
    expect([f.owner, f.level]).toEqual([b.id + 1, 3]);
    drive(g.tools.nukeAt(a, f.x, f.y));
    expect([f.owner, f.level, f.type]).toEqual([b.id + 1, 0, 0]);
    const h = hall(g, 5, a.id, 1);
    a.tools[8] = 1;
    drive(g.tools.use(a, 9, h.id + 4000));
    expect(h.level).toBe(3);
    hall(g, 0, b.id, 4);
    Object.assign(a, { traffic: 0x1f, node: g.board.nodes.find(n => n.ref === f.id + 4000)!.id });
    const { steps } = drive((g as unknown as { land(p: unknown): Flow<unknown> }).land(a));
    expect(steps.some(s => s.t === 'fx' && s.kind === 'casino-fee')).toBe(false);
    expect(f.level).toBe(3);
  });

  it('elsewhere the originals: 核子飛彈 leaves a plot ownerless, 機器工人 one level', () => {
    const g = new Game({ mapId: 100, players: [0, 3].map(c => ({ character: c, human: false })), fundIndex: 1, traffic: 1, landLimitIndex: 0, daysLimitIndex: 3, victoryIndex: 0, startDate: pack(2026, 10, 16), seed: 3 }, parseBoard(JSON.parse(readFileSync(file(100), 'utf8')) as RawMap));
    const [a, b] = g.players; a.whoPlays = 2; b.whoPlays = 2;
    expect(g.rules).toBeUndefined();
    const f = Object.assign(g.board.facilities[0], { owner: b.id + 1, level: 2, type: 1 });
    drive(g.tools.nukeAt(a, f.x, f.y));
    expect(f.owner).toBe(0);
  });
});

describe.skipIf(!haveFinale)('大富翁城 has no gods (重做, the user 2026-11-26, 19 §15)', () => {
  it('none is put on the map, none rides with a player there', () => {
    const g = new Game({ mapId: FINALE_MAP, players: [0, 3].map(c => ({ character: c, human: false })), fundIndex: 1, traffic: 1, landLimitIndex: 0, daysLimitIndex: 3, victoryIndex: 0, startDate: pack(2026, 10, 16), seed: 11 }, finaleBoard());
    const objs = g.objects as unknown as { put(type: number, node: number): number; slots: { type: number; node: number; owner: number }[] };
    for (const type of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 15]) expect(objs.put(type, g.board.nodes[3].id), `god ${type}`).toBe(0);
    expect(objs.put(16, g.board.nodes[3].id)).toBeGreaterThan(0);   // a roadblock is still a roadblock
    play(g, g.run(), () => g.daysElapsed > 60);
    expect(objs.slots.filter(o => [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 15].includes(o.type) && (o.node || o.owner))).toEqual([]);
  });
});

describe.skipIf(!have)('大富翁城 in the world (the finale)', () => {
  it('counts chips from the whole-game ledger: each line rounded down, the badges once', () => {
    const l = new Ledger(12);
    Object.assign(l.of(0), { finalCash: 125000, finalBank: 4999, landsBought: 52, levelsAdded: 7, facilitiesBuilt: { 1: 2, 4: 1 }, stockProfit: 1234567,
      tollsReceived: 99999, cardsUsed: { 3: 50 }, toolsUsed: { 1: 4 }, lucky: 9, unlucky: 2, cities: [0, 1, 2, 3, 4, 5], rivalsBankrupted: 3,
      overlordCities: [0, 2], maxLv5: 10, prisonDays: 31 });
    Object.assign(l.of(1), { lucky: 9, unlucky: 5 });
    const s = chipScore(l, 0, Array.from({ length: 12 }, (_, i) => i));
    const line = (k: string) => s.lines.find(x => x.key === k)!.chips;
    expect(line('money')).toBe(24);                 // 129,999 元 → 12 × 2
    expect(line('lands')).toBe(520);
    expect(line('levels')).toBe(28);
    expect(line('facilities')).toBe(90);
    expect(line('stock')).toBe(369);                // 123 × 3
    expect(line('tolls')).toBe(9);
    expect(line('cards') + line('tools')).toBe(162);
    expect(line('lucky') + line('unlucky')).toBe(51);
    expect(line('cities')).toBe(100);               // the five cities, not 大富翁城
    expect(line('rivals') + line('overlord')).toBe(440);
    expect(s.badges.map(b => b.key).sort()).toEqual(['builder', 'cards', 'japan', 'killer', 'lucky', 'prison', 'stocks', 'tycoon']);   // 天選之人 tied at 9: both
    expect(s.total).toBe(s.lines.reduce((a, x) => a + x.chips, 0) + s.badges.reduce((a, b) => a + b.chips, 0));
    expect(CHIP_LINES.length).toBe(13);
    expect(CHIP_BADGES.length).toBe(10);
  });

  it('starts when four players are left: chips from the ledger, denied things sold, holdings frozen, all in 大富翁城', () => {
    setFinaleBoard(finaleBoard());
    const keep = [0, 3, 6, 9];
    const w = nearFinale(21, keep);
    w.players[3].cards = [31, 24]; w.players[3].tools[9] = 2;   // just 飛行卡, 紅卡 (and two 時光機): what is sold is known
    const before = keep.map(id => w.wealth(w.players[id]));
    const points = w.players[3].points;
    const ledger = (w as unknown as { stats: Ledger }).stats;
    const bought = ledger.of(3).landsBought;
    const frozen = JSON.stringify(w.cities.map(x => x.board));
    const steps = drain(w.finale.check());
    expect(steps.some(s => s.t === 'fx' && s.kind === 'finale-start')).toBe(true);
    expect(w.finale.active).toBe(true);
    expect(w.cities.length).toBe(6);
    expect(w.settings.maps[5]).toBe(FINALE_MAP);
    keep.forEach((id, k) => {
      const p = w.players[id], v = w.finale.valuations.find(x => x.p === id)!;
      expect(v.total).toBe(before[k]);
      expect(v.cash + v.bank - v.loan + v.stocks + v.property).toBe(before[k]);
      const chips = w.finale.chips.find(x => x.p === id)!;
      expect(chips.lines.find(x => x.key === 'money')!.figure).toBe(Math.max(0, v.cash + v.bank));
      expect(chips.total).toBeGreaterThan(0);
      expect(p.cash).toBe(chips.total * FINALE_CHIP);
      expect(p.bank + p.loan).toBe(0);
      expect(p.map).toBe(5);
      expect(w.wealth(p)).toBe(p.cash);
      for (const id2 of DENY.cards.keys()) expect(p.cards).not.toContain(id2);
      expect(p.tools[9]).toBe(0);
    });
    const v3 = w.finale.valuations.find(x => x.p === 3)!;
    expect(v3.sold.map(x => `${x.name}×${x.n}`)).toEqual(['飛行卡×1', '紅卡×1', '時光機×2']);
    expect(w.players[3].points - points).toBe(18 + 45 + 72);
    expect(JSON.stringify(w.cities.slice(0, 5).map(x => x.board))).toBe(frozen);
    expect(w.cities[5].stocks.open()).toBe(false);
    expect(w.finale.chips.find(x => x.p === 3)!.lines.find(x => x.key === 'lands')!.chips).toBe(bought * 10);
    expect(w.cities[5].rules?.noLoans).toBe(true);
    // A finalist with no chips left is out at the next check, the halls back to the bank.
    const out = w.players[6];
    // Four halls (more than three: elsewhere a bankruptcy auction), and 99 元 — less than one chip.
    for (const k of [2, 3, 4, 5]) Object.assign(w.cities[5].board.facilities[k], { owner: out.id + 1, level: 2, type: 6 });
    out.cash = 99; out.bank = 0;
    drain(w.finale.check());
    expect(out.bankrupt).toBe(true);
    for (const k of [2, 3, 4, 5]) expect(w.cities[5].board.facilities[k].owner).toBe(0);
    expect((w as unknown as { pendingAuctions: { city: number }[] }).pendingAuctions.filter(a => a.city === 5)).toEqual([]);
    setFinaleBoard(null);
  });

  it('a banker in hospital pays the slot amount (within the cap); no 門票', () => {
    setFinaleBoard(finaleBoard());
    const w = nearFinale(23, [0, 3, 6, 9]);
    drain(w.finale.check());
    const g = w.cities[5], f = g.board.facilities[0];
    const v = w.players[0], b = w.players[3];
    Object.assign(f, { owner: b.id + 1, level: 4, type: HALLS[2] });
    b.hospital = 3; b.cash = 10_000_000;
    v.cards = []; b.cards = []; // no 免費卡 / 嫁禍卡 in hand: this checks the plain fee and slot amounts
    const cash0 = v.cash + v.bank, bank0 = b.cash + b.bank;
    w.mask(5);
    const steps = drain(w.finale.visit(g, v, f));
    const auto = steps.find(s => s.t === 'fx' && s.kind === 'casino-auto') as { data: { amount: number } } | undefined;
    expect(steps.some(s => s.t === 'fx' && s.kind === 'casino-fee')).toBe(false);
    expect(auto).toBeTruthy();
    expect(auto!.data.amount).toBeLessThanOrEqual(CAPS[4]);
    expect(v.cash + v.bank).toBe(cash0 + auto!.data.amount);
    expect(b.cash + b.bank).toBe(bank0 - auto!.data.amount);
    setFinaleBoard(null);
  });

  it('盲注遞增: every 20 finale days the caps, minimum bets, 門票 and the slot double, announced once', () => {
    setFinaleBoard(finaleBoard());
    const w = nearFinale(23, [0, 3, 6, 9]);
    drain(w.finale.check());
    const f = w.finale, g = w.cities[5];
    const announced = (steps: Step[]) => steps.filter(s => s.t === 'fx' && s.kind === 'finale-blinds') as unknown as { data: { mult: number } }[];
    expect(f.blind()).toBe(1);
    expect([1, 2, 3, 4, 5].map(l => f.minStake(l) / FINALE_CHIP)).toEqual([50, 100, 150, 250, 400]);
    expect(f.cap(5)).toBe(CAPS[5]);
    for (const [day, mult] of [[19, 1], [20, 2], [39, 2], [40, 4], [60, 8], [80, 16]] as const) {
      w.daysElapsed = f.startDay + day;
      const fx = announced(drain(f.check()));
      expect(f.blind()).toBe(mult);
      expect(fx.map(x => x.data.mult)).toEqual(day % 20 === 0 ? [mult] : []);
      expect(announced(drain(f.check()))).toEqual([]);   // once
      for (let level = 1; level <= 5; level++) {
        expect(f.cap(level)).toBe(CAPS[level] * mult);
        expect(f.minStake(level)).toBe([0, 50, 100, 150, 250, 400][level] * FINALE_CHIP * mult);
        const [lo, hi] = [[0, 0], [20, 50], [40, 100], [60, 150], [80, 200], [100, 300]][level];
        for (let seed = 1; seed < 60; seed++) {
          const fee = f.entryFee(new Rng(seed * 7 + level), level);
          expect(fee % (FINALE_CHIP * mult)).toBe(0);
          expect(fee).toBeGreaterThanOrEqual(lo * FINALE_CHIP * mult);
          expect(fee).toBeLessThanOrEqual(hi * FINALE_CHIP * mult);
        }
      }
    }
    // The banker away: the slot pays up to the doubled cap (×16 here).
    const fac = g.board.facilities[0], v = w.players[0], b = w.players[3];
    Object.assign(fac, { owner: b.id + 1, level: 5, type: HALLS[0], tmpState: 0 });
    Object.assign(b, { hospital: 3, cash: 100_000_000 });
    w.mask(5);
    let top = 0;
    for (let i = 0; i < 40; i++) {
      v.node = g.board.nodes[i % g.board.nodes.length].id; v.cash = 5_000_000;
      const auto = drain(f.visit(g, v, fac)).find(s => s.t === 'fx' && s.kind === 'casino-auto') as { data: { amount: number } } | undefined;
      expect(auto!.data.amount).toBeLessThanOrEqual(CAPS[5] * 16);
      expect(auto!.data.amount % 16).toBe(0);
      top = Math.max(top, auto!.data.amount);
    }
    expect(top).toBeGreaterThan(CAPS[5]);
    setFinaleBoard(null);
  });

  it('the finale on the redone city (19 §15): no plain squares (no road tax); its square games paid by the house', () => {
    setFinaleBoard(finaleBoard());
    const w = nearFinale(23, [0, 3, 6, 9]);
    drain(w.finale.check());
    const f = w.finale, g = w.cities[5], v = w.players[0];
    w.mask(5);
    expect(g.board.nodes.filter(n => n.event === 0 && !n.ref)).toEqual([]);
    const sicbo = g.board.nodes.find(n => n.event === EV_SICBO)!;
    const run = (n: typeof sicbo) => { let handled = false; const fl = f.landSquare(g, v, n); for (let r = fl.next(); ; r = fl.next(undefined)) if (r.done) { handled = r.value; break; } return handled; };
    Object.assign(v, { cash: 100_000, bank: 0 });
    expect(run(sicbo)).toBe(true);
    expect(f.housePool).toBe(true);
    // Not on the classic map 105 (money; the deposits are the pool).
    expect(new ClassicCasino(g).housePool).toBe(false);
    setFinaleBoard(null);
  });

  it('超級工人 takes the holder\'s own hall straight to Lv5 in the finale', () => {
    setFinaleBoard(finaleBoard());
    const w = nearFinale(23, [0, 3, 6, 9]);
    drain(w.finale.check());
    const g = w.cities[5], p = w.players[0];
    w.mask(5);
    const f = Object.assign(g.board.facilities[2], { owner: p.id + 1, level: 1, type: 7, tmpState: 0 });
    p.tools[13] = 1;
    drain(g.tools.use(p, 14, f.id + 4000));
    expect(f.level).toBe(5);
    setFinaleBoard(null);
  });

  it('never turned away for want of chips: any stake up to the cap in all five halls; a loss beyond the chips bankrupts (the user 2026-11-26)', () => {
    setFinaleBoard(finaleBoard());
    const w = nearFinale(29, [0, 3, 6, 9]);
    drain(w.finale.check());
    const g = w.cities[5], f = g.board.facilities[0];
    const v = w.players[0], b = w.players[3];
    w.mask(5);
    let visits = 0, broke = 0;
    for (const type of HALLS) for (const human of [true, false]) for (let i = 0; i < 60; i++) {
      Object.assign(f, { owner: b.id + 1, level: 5, type, tmpState: 0 });
      Object.assign(b, { cash: 50_000_000, bank: 0, hospital: 0, prison: 0, sleep: 0, sleepwalk: 0 });
      Object.assign(v, { cash: [51_100, 35_000, 21_100, 3_000, 640_000][i % 5] + i * 100, bank: 0, whoPlays: human ? 1 : 2, autopilot: false, ally: 0 });
      v.node = g.board.nodes[i % g.board.nodes.length].id;
      const before = v.cash;
      let held = before, stake = 0;
      const steps = play(w, w.finale.visit(g, v, f), () => false, s => {
        const q = s as unknown as { t: string; phase?: string; stake?: number; call?: number; double?: number; canDouble?: boolean; max?: number };
        if (q.t !== 'casino') return undefined;
        if (q.phase === 'choose') { expect(q.max!).toBe(CAPS[5]); return { game: 'roulette', stake: 99_999_999, bet: { kind: 'number', n: 0 } } as unknown as Answer; }
        if (q.phase === 'blackjack') return 'double' as Answer;
        if (q.phase === 'holdem') return 'call' as Answer;
        return undefined;
      });
      const fee = steps.find(s => s.t === 'fx' && s.kind === 'casino-fee') as unknown as { data: { fee: number } } | undefined;
      held = before - (fee?.data.fee ?? 0);
      const res = steps.find(s => s.t === 'fx' && s.kind === 'casino-result') as unknown as { data: { stake: number; net: number } } | undefined;
      if (res) {
        visits++;
        stake = res.data.stake;
        expect(stake).toBeLessThanOrEqual(CAPS[5]);
        // (a loss is all the chips at most: none left, out)
        expect(-res.data.net).toBeLessThanOrEqual(held);
        if (v.cash === 0) broke++;
      }
      expect(v.cash).toBeGreaterThanOrEqual(0);
      Object.assign(v, { bankrupt: false });
      expect(fee?.data.fee ?? 0).toBeLessThanOrEqual(before);
    }
    expect(visits).toBeGreaterThan(250);
    expect(broke).toBeGreaterThan(0);
    setFinaleBoard(null);
  });

  it('saves and loads during the finale and plays on the same', () => {
    setFinaleBoard(finaleBoard());
    const w = nearFinale(31, [1, 4, 7, 10]);
    play(w, w.run(), () => w.finale.active && w.daysElapsed > w.finale.startDay + 6);
    const save = saveWorld(w);
    const b = loadWorld(JSON.parse(JSON.stringify(save)), [...boards(), finaleBoard()]);
    expect(b.finale.active).toBe(true);
    expect(b.cities.length).toBe(6);
    const fp = (x: World) => { const s = saveWorld(x); s.savedAt = 0; s.settings.mapId = 0; return JSON.stringify(s); };
    expect(fp(b)).toBe(fp(w));
    setFinaleBoard(null);
  });

  it('plays a whole computers\' 大富豪 game into the finale with the real chips (ledger from day one)', () => {
    setFinaleBoard(finaleBoard());
    const w = new World(settings(2), boards());
    attachLedger(w.players);
    let chips: { total: number; lines: { chips: number }[] }[] = [];
    play(w, w.run(), s => {
      if (s.t === 'fx' && s.kind === 'finale-start') chips = (s.data as { chips: typeof chips }).chips;
      return w.daysElapsed > 3000;
    });
    expect(chips.length).toBe(4);
    // A whole game's chips, not the shortcut's few dozen: hundreds each (at least a quarter of a Lv5 hall's cap of 800
    // 籌碼; with this seed one player came in with 773 once 大富豪模式's hands stacked 3 a slot, 2026-10-19).
    for (const c of chips) expect(c.total).toBeGreaterThan(CAPS[5] / FINALE_CHIP / 4);
    expect(w.over).toBeTruthy();
    expect(w.players.filter(p => !p.bankrupt).length).toBe(1);
    expect(w.finale.visits).toBeGreaterThan(0);
    setFinaleBoard(null);
  });

  it('runs an all-computer finale to a single winner (halls only)', () => {
    setFinaleBoard(finaleBoard());
    // Seed 6: with 大富豪模式's stock-free shops (17 §3.10) seed 5's finale ended before any hall visit.
    const w = nearFinale(6, [1, 4, 7, 10]);
    // The shortcut's 40 days earn a few dozen chips (less than a plot): give each finalist a whole game's median
    // (about 2,000 chips, 19 §11) so that halls get built and visited before the road tax ends it.
    drain(w.finale.check());
    for (const id of w.finale.finalists) w.players[id].cash = 2000 * FINALE_CHIP;
    // Chips only (the user 2026-11-03): nothing ever goes into a deposit, no bank settlement.
    let deposits = 0;
    const steps = play(w, w.run(), () => { for (const id of w.finale.finalists) deposits = Math.max(deposits, w.players[id].bank); return w.daysElapsed > 3000; });
    expect(deposits).toBe(0);
    expect(steps.some(s => s.t === 'fx' && s.kind === 'month-report')).toBe(false);
    expect(w.over).toBeTruthy();
    expect(w.finale.active).toBe(true);
    expect(w.players.filter(p => !p.bankrupt).length).toBe(1);
    expect(w.finale.visits).toBeGreaterThan(0);
    expect(w.cities[5].board.facilities.every(f => !f.level || isHall(f.type))).toBe(true);
    setFinaleBoard(null);
  });
});

describe.skipIf(!have)('城市決戰 (the user 2026-11-07)', () => {
  it('the human picks it: a city drawn, everything elsewhere to the deposit at its worth, new cards and tools to points, all four there', () => {
    setFinaleBoard(finaleBoard());
    const keep = [0, 3, 6, 9];
    const w = nearFinale(21, keep);
    const h = w.players[0];
    h.human = true; h.whoPlays = 1; h.autopilot = false;
    w.players[3].cards = [31, 24]; w.players[3].tools[14] = 1;   // 飛行卡 and 紅卡, one 洲際飛彈
    const before = keep.map(id => w.wealth(w.players[id]));
    const points = w.players[3].points;
    const flow = w.finale.check();
    const q = flow.next().value as { t: string; options: { value: number }[] };
    expect(q.t).toBe('choose');
    expect(q.options.map(o => o.value)).toEqual([0, 1]);
    const steps: Step[] = [];
    for (let r = flow.next(1 as Answer); !r.done; r = flow.next()) steps.push(r.value);
    const draw = steps.find(s => s.t === 'fx' && s.kind === 'showdown-draw') as { data: { pick: number } } | undefined;
    expect(draw).toBeTruthy();
    const city = w.finale.city;
    expect(city).toBe(draw!.data.pick);
    expect(w.finale.active).toBe(false);
    expect(w.cities.length).toBe(5);          // no 大富翁城
    keep.forEach((id, k) => {
      const p = w.players[id];
      // money, not chips: the total assets are what they were (property elsewhere and shares became deposit)
      expect(Math.abs(w.wealth(p) - before[k])).toBeLessThanOrEqual(1); // shares sold one by one vs World.wealth's float32 sum: a yuan of rounding
      expect(p.map).toBe(city);
      w.cities.forEach((c, i) => {
        if (i === city) return;
        expect(c.board.lands.some(l => l.owner === id + 1)).toBe(false);
        expect(c.board.facilities.some(f => f.owner === id + 1)).toBe(false);
        expect(c.stocks.holdings[id].every(x => x.shares === 0)).toBe(true);
      });
    });
    expect(w.players[3].cards).toEqual([24]);
    expect(w.players[3].tools[14]).toBe(0);
    expect(w.players[3].points).toBeGreaterThan(points);
    expect(w.cities.every(c => c.cards.remaining.every((n, i) => n === 0 || i + 1 <= 30 || i + 1 > 36 && i + 1 !== 39))).toBe(true);
    expect(w.finale.runs(city)).toBe(true);
    expect(w.cities.filter((_, i) => w.finale.runs(i)).length).toBe(1);
    // nobody leaves the city drawn (a player 2026-11-11 flew back to the cities left behind): no train, plane or send-off
    for (const via of ['station', 'airport'] as const) expect(w.destinations(city, via, h)).toEqual([]);
    expect((w as unknown as { sendTarget(i: number): number }).sendTarget(city)).toBe(-1);
    // every 20 days of it the tolls double (prices stay)
    const pi = w.priceIndex;
    expect(w.cities[city].tollBoost()).toBe(1);
    w.daysElapsed += 20;
    drain(w.finale.check());
    expect(w.cities[city].tollBoost()).toBe(2);
    expect(w.priceIndex).toBe(pi);
    // kept by a save
    const back = loadWorld(saveWorld(w));
    expect(back.finale.city).toBe(city);
    setFinaleBoard(null);
  });

  it('a computer-only world (or a human on 托管) goes to 大富翁城 as before, without asking', () => {
    setFinaleBoard(finaleBoard());
    const w = nearFinale(21, [0, 3, 6, 9]);
    const steps = drain(w.finale.check());
    expect(steps.some(s => 'ask' in s)).toBe(false);
    expect(w.finale.active).toBe(true);
    setFinaleBoard(null);
  });

  it('plays to the end: the last one standing wins (a few seeds; the doubling tolls keep it short)', () => {
    setFinaleBoard(finaleBoard());
    const days: number[] = [];
    for (const seed of [21, 41, 47]) {
      const w = nearFinale(seed, [0, 3, 6, 9]);
      const h = w.players[0];
      h.human = true; h.whoPlays = 1; h.autopilot = false;
      const flow = w.finale.check();
      flow.next();
      for (let r = flow.next(1 as Answer); !r.done; r = flow.next()) { /* the draw, the move */ }
      h.autopilot = true;   // the computer plays the human's seat from here
      const start = w.daysElapsed;
      play(w, w.run(), () => w.daysElapsed - start > 3000, s => (s.t === 'auto-turn' ? 0 : undefined as unknown as Answer));
      expect(w.over).toBeTruthy();
      expect(w.cities.length).toBe(5);
      days.push(w.daysElapsed - start);
    }
    console.log('城市決戰 days', days.join(', '));
    setFinaleBoard(null);
  });
});
