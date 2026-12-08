import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseBoard, type RawMap } from './board';
import { pack } from './date';
import { Game } from './game';
import { autoAnswer } from './world';
import type { Answer, Ask, GameSettings, Step } from './types';

// 協同作戰 (GameSettings.coop; the user 2026-11-28: 「玩家聯盟對電腦聯盟、隊友不整人不收過路費、破產前盟友可選資金贈予或任其破產」):
// the humans one side, the computers the other. Whole games are played here with every human seat on 托管 (the computer
// plays it for its side), with checks at every step.
const mapFile = (id: number) => fileURLToPath(new URL(`../../../editor/site/assets/map-${id}.json`, import.meta.url));
const have = existsSync(mapFile(2));
const board = (id: number) => parseBoard(JSON.parse(readFileSync(mapFile(id), 'utf8')) as RawMap);

/** Two humans and three computers (or `seats`: [character, human]). */
function game(mapId: number, seed: number, o: Partial<GameSettings> = {}, seats: [number, boolean][] = [[0, true], [4, true], [9, false], [11, false], [3, false]]): Game {
  const settings: GameSettings = {
    mapId, players: seats.map(([character, human]) => ({ character, human })), fundIndex: 4, traffic: 2,
    landLimitIndex: 0, daysLimitIndex: 0, victoryIndex: 0, startDate: pack(2026, 10, 14), seed, party: true, coop: true, aiLevel: 2, ...o,
  };
  return new Game(settings, board(mapId));
}

/** A party game's answers with every human seat on 托管: 'auto-turn' stays 托管, nobody orders shares. */
const answer = (s: Ask): Answer => (s.t === 'auto-turn' ? 0 : s.t === 'orders' ? [] : autoAnswer(s));

const FEES = new Set(['過路費', '住宿費', '購物費', '加油費', '消費', '罰款', '漕運費', '賭資', '保護費', '搶劫', '購地卡', '稅金']);

interface Played { g: Game; log: string[]; rescues: number; tolls: number; harmful: number; end?: { side: string; humans: number; cpus: number } }

/** Plays the game to its end (or `days`), checking every step: no fee between teammates, no harmful card on one. */
function play(g: Game, days = 3000): Played {
  for (const p of g.players) if (p.human) p.autopilot = true;
  const out: Played = { g, log: [], rescues: 0, tolls: 0, harmful: 0 };
  const plotOwner = (ref: number) => (ref > 2000 && ref < 4000 ? g.board.lands[ref - 2001]?.owner : ref > 4000 && ref < 6000 ? g.board.facilities[ref - 4001]?.owner : 0) ?? 0;
  let user = -1, framed = false, holder = -1;
  const notMate = (by: number, on: number, what: string) => {
    if (on < 0 || on >= g.players.length || on === by) return;
    out.harmful++;
    expect(g.teammates(by, on), `${what}: ${by} on teammate ${on}, day ${g.daysElapsed}`).toBe(false);
  };
  const flow = g.run();
  let a: Answer;
  for (let r = flow.next(); !r.done && g.daysElapsed < days && !g.over; r = flow.next(a)) {
    a = undefined;
    const s = r.value as Step;
    out.log.push(JSON.stringify(s));
    if ('ask' in s) { a = answer(s); continue; }
    if (s.t === 'pay' && s.from >= 0 && s.from < 100 && s.to >= 0 && s.to < 100) {
      if (FEES.has(s.reason)) { out.tolls++; expect(g.teammates(s.from, s.to), `${s.reason} ${s.from}→${s.to} day ${g.daysElapsed}`).toBe(false); }
      if (s.reason === '資金贈予') { out.rescues++; expect(g.teammates(s.from, s.to)).toBe(true); }
    }
    if (s.t === 'say' && s.text.startsWith('協同作戰結束')) out.end = { side: s.text.includes('玩家') ? 'human' : 'cpu', humans: g.sideTotal(true), cpus: g.sideTotal(false) };
    if (s.t !== 'fx') continue;
    const d = (s.data ?? {}) as Record<string, number & number[]>;
    if (s.kind === 'card') {
      if (d.card === 19 || d.card === 21) { framed = true; if (d.card === 19) holder = s.p ?? -1; }
      else if (d.card !== 18 && d.card !== 20) { user = s.p ?? -1; framed = false; holder = -1; }
      continue;
    }
    // a 嫁禍 passes it on: never to the holder's teammate
    if (s.kind === 'card-line' && d.card === 19 && holder >= 0) { notMate(holder, s.p ?? -1, '嫁禍卡'); holder = -1; continue; }
    if (framed) continue; // (passed on by the target's own 嫁禍 / 免罪: no longer the user's doing)
    const by = s.p ?? -1;
    if ((s.kind === 'card-result' && d.card !== 29 && d.card !== 1) || ['stay', 'turtle', 'sleepwalk'].includes(s.kind)) {
      if (!(s.kind === 'sleepwalk' && d.revenge)) notMate(by, s.target ?? -1, `${s.kind} ${d.card ?? ''}`);
    }
    if (s.kind === 'hibernate') for (const q of d.who ?? []) notMate(by, q, '冬眠卡');
    // (the cards' own: the 惡魔 on the road and the construction team carry the square)
    if (['monster', 'demolish', 'seal', 'devil'].includes(s.kind) && s.node === undefined && by === user) notMate(by, plotOwner(d.ref) - 1, s.kind);
    if (s.kind === 'swap-land' || s.kind === 'swap-house') { notMate(by, d.ownerA - 1, s.kind); notMate(by, d.ownerB - 1, s.kind); }
  }
  return out;
}

describe.skipIf(!have)('協同作戰 (GameSettings.coop)', () => {
  it('is on only in a turn-based party game of a level with it', () => {
    expect(game(2, 1).coop).toBe(true);
    expect(game(2, 1, { level: '1.3.1' }).coop).toBe(true);
    expect(game(2, 1, { level: '1.3.0' }).coop).toBe(false);
    expect(game(2, 1, { party: undefined }).coop).toBe(false);
    expect(game(2, 1, { realtime: { length: 0 } }).coop).toBe(false);
    expect(game(2, 1, { coop: undefined }).coop).toBe(false);
    const g = game(2, 1);
    expect(g.teammates(0, 1)).toBe(true);
    expect(g.teammates(2, 4)).toBe(true);
    expect(g.teammates(0, 2)).toBe(false);
    expect(g.teammates(0, 0)).toBe(false);
    expect(game(2, 1, { level: '1.3.0' }).teammates(0, 1)).toBe(false);
  });

  it('whole games on five maps: no toll or fee between teammates, no harmful card on one, a side wins when the other is all bankrupt', () => {
    let rescues = 0, tolls = 0, harmful = 0;
    const sides = new Set<string>();
    for (const [mapId, seed] of [[0, 3], [2, 11], [3, 7], [5, 21], [7, 2], [1, 9]]) {
      const r = play(game(mapId, seed));
      const g = r.g;
      rescues += r.rescues; tolls += r.tolls; harmful += r.harmful;
      expect(g.over, `map ${mapId}`).not.toBeNull();
      const side = g.over!.side!;
      sides.add(side);
      // the losers all bankrupt, the winner of the winning side
      for (const p of g.players) if (g.side(p) !== (side === 'human')) expect(p.bankrupt, `map ${mapId} player ${p.id}`).toBe(true);
      expect(g.side(g.over!.winner)).toBe(side === 'human');
      expect(r.end?.side).toBe(side);
      expect(g.over!.code).toBe(side === 'human' ? 3 : 1);
    }
    expect(tolls, 'tolls were paid across the sides').toBeGreaterThan(50);
    expect(harmful, 'harmful cards were played across the sides').toBeGreaterThan(5);
    expect(rescues, 'teammates saved one another').toBeGreaterThan(0);
    expect(sides.size, 'each side won some').toBe(2);
  }, 120_000);

  it('the same game twice is the same step by step (lockstep), rescues and all', () => {
    const a = play(game(0, 3)), b = play(game(0, 3));
    expect(a.rescues).toBeGreaterThan(0);
    expect(b.log).toEqual(a.log);
  }, 60_000);

  it('a teammate stopping on a lot, a hotel or a company pays nothing and builds nothing', () => {
    const g = game(2, 5);
    for (const p of g.players) { p.placed = true; p.whoPlays = p.human ? 1 : 2; }
    const [h0, h1, c2] = g.players;
    const land = g.board.lands.find(l => !l.chain)!;
    land.owner = h1.id + 1; land.level = 3;
    h0.cash = 100_000; g.current = h0.id;
    const steps: Step[] = [];
    const run = (f: Generator<Step, unknown, Answer>) => { for (let r = f.next(); !r.done; r = f.next(r.value && 'ask' in r.value ? autoAnswer(r.value) : undefined)) steps.push(r.value); };
    run(g.landOnLot(h0, land) as Generator<Step, unknown, Answer>);
    expect(steps.some(s => s.t === 'pay')).toBe(false);
    expect(steps.some(s => s.t === 'say' && s.text.includes('是隊友，免收過路費'))).toBe(true);
    expect(land.level).toBe(3);
    expect(h0.cash).toBe(100_000);
    // the other side pays
    steps.length = 0; c2.cash = 100_000; g.current = c2.id;
    run(g.landOnLot(c2, land) as Generator<Step, unknown, Answer>);
    expect(steps.some(s => s.t === 'pay' && s.reason === '過路費' && s.from === c2.id && s.to === h1.id)).toBe(true);
  });

  it('資金贈予: a human teammate is asked (amount, or 取消), the first who covers it saves them', () => {
    const g = game(2, 5, { noBeggar: true }, [[0, true], [4, true], [9, true], [11, false], [3, false]]);
    for (const p of g.players) { p.placed = true; p.whoPlays = p.human ? 1 : 2; }
    const [a, b, c, d] = g.players;
    a.cash = 0; a.bank = 0; b.cash = 1000; b.bank = 0; c.cash = 30_000; c.bank = 20_000;
    const asks: Ask[] = [];
    const drive = (f: Generator<Step, unknown, Answer>, reply: (s: Ask) => Answer) => {
      for (let r = f.next(); !r.done; ) { const s = r.value; if ('ask' in s) { asks.push(s); r = f.next(reply(s)); } else r = f.next(); }
    };
    drive(g.transfer(a.id, d.id, 5000, 0, '過路費') as Generator<Step, unknown, Answer>, s => (s.t === 'amount' ? 8000 : autoAnswer(s)));
    // b cannot cover it: not asked; c is, and gives 8,000 — 5,000 pays the toll, a keeps 3,000
    expect(asks.map(s => [s.t, s.p])).toEqual([['amount', c.id]]);
    expect(asks[0]).toMatchObject({ title: '資金贈予', min: 5000, max: 50_000 });
    expect(a.bankrupt).toBe(false);
    expect(a.cash).toBe(3000);
    expect(c.cash + c.bank).toBe(42_000);
    // 取消: nobody else can — bankrupt
    asks.length = 0;
    a.cash = 0;
    drive(g.transfer(a.id, d.id, 5000, 0, '過路費') as Generator<Step, unknown, Answer>, s => (s.t === 'amount' ? -1 : autoAnswer(s)));
    expect(asks.map(s => s.p)).toEqual([c.id]);
    expect(a.bankrupt).toBe(true);
    expect(g.over).toBeNull(); // b and c still play
  });

  it('資金贈予 between computers: given when the giver keeps a reserve; a side all bankrupt loses', () => {
    const g = game(2, 5, { noBeggar: true }, [[0, true], [9, false], [11, false]]);
    for (const p of g.players) { p.placed = true; p.whoPlays = p.human ? 1 : 2; }
    const [h, c1, c2] = g.players;
    c1.cash = 0; c1.bank = 0; c2.cash = 4000; c2.bank = 0;
    const f = g.transfer(c1.id, h.id, 3000, 0, '過路費');
    for (let r = f.next(); !r.done; r = f.next()) { /* */ }
    expect(c1.bankrupt, 'c2 would keep too little: no gift').toBe(true);
    // c2 alone left on its side; the human goes bankrupt: the computers win
    h.cash = 0; h.bank = 0;
    const steps: Step[] = [];
    const f2 = g.transfer(h.id, c2.id, 3000, 0, '過路費');
    for (let r = f2.next(); !r.done; r = f2.next()) steps.push(r.value);
    expect(g.over).toMatchObject({ side: 'cpu', winner: c2.id, code: 1 });
    expect(steps.some(s => s.t === 'gameover' && s.side === 'cpu')).toBe(true);
    // a computer with plenty gives
    const g2 = game(2, 6, {}, [[0, true], [9, false], [11, false]]);
    for (const p of g2.players) { p.placed = true; p.whoPlays = p.human ? 1 : 2; }
    g2.players[1].cash = 0; g2.players[1].bank = 0; g2.players[2].cash = 80_000;
    const f3 = g2.transfer(1, 0, 3000, 0, '過路費');
    for (let r = f3.next(); !r.done; r = f3.next()) { /* */ }
    expect(g2.players[1].bankrupt).toBe(false);
    expect(g2.players[2].cash).toBe(77_000);
  });

  it('the day limit: the richer side together wins', () => {
    for (const [mapId, seed] of [[2, 4], [0, 8], [3, 1]]) {
      const r = play(game(mapId, seed, { daysLimitIndex: 5, fundIndex: 1 }));
      expect(r.g.over, `map ${mapId}`).not.toBeNull();
      expect(r.end).toBeTruthy();
      expect(r.end!.side).toBe(r.end!.humans >= r.end!.cpus ? 'human' : 'cpu');
      expect(r.g.over!.side).toBe(r.end!.side);
    }
  }, 60_000);

  it('an older room (1.3.0) plays exactly as a game without it', () => {
    const a = play(game(2, 11, { level: '1.3.0' }), 120), b = play(game(2, 11, { level: '1.3.0', coop: undefined }), 120);
    expect(a.log).toEqual(b.log);
    expect(a.g.over?.side).toBeUndefined();
  }, 60_000);
});
