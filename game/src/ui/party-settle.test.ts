/**
 * 派對模式's 投票結算 (issue #147): the players vote to end the game now or in 10 days, ranked by 總資產. The vote
 * travels between the phones (over the in-memory PeerJS); its effect enters each phone's game only through the host's
 * answer to the 'orders' question, so every phone ends at the same step.
 */
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('peerjs', () => import('./peerjs-mock'));

import { parseBoard, type RawMap } from '../core/board';
import { pack } from '../core/date';
import { Game, SETTLE_DAYS, type Flow } from '../core/game';
import { loadGame, saveGame } from '../core/save';
import type { GameSettings } from '../core/types';
import { Room, startMsg } from './party-net';

const settle = async (ms = 0) => { for (let k = 0; k < 20; k++) await Promise.resolve(); if (ms) await new Promise(r => setTimeout(r, ms)); for (let k = 0; k < 20; k++) await Promise.resolve(); };
const open: Room[] = [];
const room = (character: number) => { const r = new Room({ name: `p${character}`, character }, '0.8.0'); open.push(r); return r; };
const mapFile = fileURLToPath(new URL('../../../editor/site/assets/map-2.json', import.meta.url));

beforeAll(() => { vi.stubGlobal('window', globalThis); });
afterEach(() => { for (const r of open.splice(0)) r.close(); });

/** Three phones in a started game; every seat a human still in, 投票結算 allowed. */
async function three() {
  const host = room(0), a = room(1), b = room(2);
  const code = await host.create('2', true);
  await a.join(code); await b.join(code);
  await settle();
  host.start(startMsg(host, 4, pack(2026, 11, 3), 7));
  await settle();
  for (const r of [host, a, b]) { r.seatHuman = () => true; r.settleOk = () => true; }
  return { host, a, b };
}

describe('投票結算 in the room', () => {
  it('more than half agree: passed, every phone keeps it until the host answers it once', async () => {
    const { host, a, b } = await three();
    a.proposeSettle('now');
    await settle();
    for (const r of [host, a, b]) expect(r.settleVote).toMatchObject({ opt: 'now', yes: [a.myId], need: 3 });
    expect(host.ordersAnswer(true)).toEqual([]); // not passed yet: the plain list
    b.voteSettle(true);
    await settle();
    for (const r of [host, a, b]) { expect(r.settleVote).toBeNull(); expect(r.settleDue?.opt).toBe('now'); }
    expect(host.chat.some(l => l.text.startsWith('投票結算通過'))).toBe(true);
    expect(b.chat.some(l => l.text.startsWith('投票結算通過'))).toBe(true);
    const ans = host.ordersAnswer(true);
    expect(ans).toMatchObject({ orders: [], settle: 'now' });
    for (const r of [host, a, b]) r.settleTaken(ans);
    for (const r of [host, a, b]) expect(r.settleDue).toBeNull();
    expect(host.ordersAnswer(true)).toEqual([]);
    // a room level without it never carries it
    a.proposeSettle('days'); await settle(); host.voteSettle(true); await settle();
    expect(host.settleDue?.opt).toBe('days');
    expect(host.ordersAnswer(false)).toEqual([]);
  });

  it('a majority no fails it: nothing waits, and the same phone waits 2 minutes', async () => {
    const { host, a, b } = await three();
    a.proposeSettle('days');
    await settle();
    host.voteSettle(false);
    await settle();
    expect(host.settleVote).not.toBeNull(); // 1 yes, 1 no, 1 to answer: still open
    b.voteSettle(false);
    await settle();
    for (const r of [host, a, b]) { expect(r.settleVote).toBeNull(); expect(r.settleDue).toBeNull(); }
    expect(a.chat.some(l => l.text === '投票結算沒有通過，遊戲繼續')).toBe(true);
    expect(a.settleAgainAt).toBeGreaterThan(Date.now() + 100_000);
    expect(b.settleAgainAt).toBe(0);
    expect(host.ordersAnswer(true)).toEqual([]);
    a.proposeSettle('now'); await settle();
    expect(host.settleVote).toBeNull();
    // (the host counts the wait too, whatever the phone says)
    a.settleAgainAt = 0; a.proposeSettle('now'); await settle();
    expect(host.settleVote).toBeNull();
    // another phone may
    b.proposeSettle('now'); await settle();
    expect(host.settleVote?.by).toBe(b.myId);
  });

  it('60 seconds without a majority: failed; one vote at a time; a spectator-less phone out of the game does not count', async () => {
    const { host, a, b } = await three();
    // b's player is out of the game: two voters, one yes is not more than half
    for (const r of [host, a, b]) r.seatHuman = seat => seat !== 2;
    a.proposeSettle('now');
    await settle();
    expect(host.settleVote?.need).toBe(2);
    b.proposeSettle('days'); await settle();
    expect(host.settleVote?.opt).toBe('now');
    b.voteSettle(true); await settle();
    expect(host.settleVote?.yes).toEqual([a.myId]);
    (host as unknown as { countSettle(timeUp: boolean): void }).countSettle(true);
    await settle();
    for (const r of [host, a, b]) { expect(r.settleVote).toBeNull(); expect(r.settleDue).toBeNull(); }
    expect(b.chat.some(l => l.text.startsWith('投票結算時間到'))).toBe(true);
  });
});

const SETTINGS = (level?: string): GameSettings => ({
  mapId: 2, players: [{ character: 0, human: true }, { character: 4, human: true }, { character: 9, human: true }, { character: 11, human: false }],
  fundIndex: 1, traffic: 0, landLimitIndex: 0, daysLimitIndex: 0, victoryIndex: 0, startDate: pack(2026, 11, 3), seed: 21, party: true, aiLevel: 2,
  ...(level ? { level } : {}),
});

/**
 * Plays a phone's game: every human question played by the computer (托管 at the turn), the 'orders' question
 * answered by `orders(day, n)` (n: the how-many-th). Stops at the game's end or `days` days; returns what happened.
 */
function play(g: Game, orders: (day: number, n: number) => unknown, days = 40) {
  const flow: Flow = g.run();
  let r = flow.next(), steps = 0, asked = 0, overAt = -1, overDay = -1;
  while (!r.done && g.daysElapsed < days && ++steps < 400000) {
    const s = r.value as { ask?: boolean; t: string };
    if ('ask' in s) {
      if (s.t === 'orders') { r = flow.next(orders(g.daysElapsed, asked++) as never); continue; }
      r = flow.next((s.t === 'turn' ? { action: 'autopilot' } : s.t === 'auto-turn' ? 0 : s.t === 'seat' ? 0 : undefined) as never);
      continue;
    }
    if (s.t === 'gameover') { overAt = steps; overDay = g.daysElapsed; }
    r = flow.next();
  }
  return { overAt, overDay, winner: g.over?.winner ?? -1, steps };
}

describe.skipIf(!existsSync(mapFile))('投票結算 in the game', () => {
  const board = () => parseBoard(JSON.parse(readFileSync(mapFile, 'utf8')) as RawMap);
  let saved = '';

  it('on only at a room level that has it, turn-based (the button hides on settleOk)', () => {
    const map = board(), on = (s: Partial<GameSettings>) => new Game({ ...SETTINGS(), ...s }, map).settleOn;
    expect(on({ level: '1.3.0' })).toBe(false);
    expect(on({ level: '1.3.1' })).toBe(true);
    expect(on({})).toBe(true);
    expect(on({ level: '1.3.1', realtime: { length: 0 } })).toBe(false);
    expect(on({ level: '1.3.1', party: false })).toBe(false);
  });

  it('passed in the room: every phone ends at the same step, the richest the winner', async () => {
    const { host, a, b } = await three();
    a.proposeSettle('now'); await settle(); b.voteSettle(true); await settle();
    const map = board();
    // each phone's game from the same settings; the host's answer at the 6th 'orders' question carries the vote
    const games = [host, a, b].map(() => new Game(SETTINGS('1.3.1'), map));
    const answer = host.ordersAnswer(games[0].settleOn);
    let richest = -1;
    const ends = games.map((g, k) => play(g, (_, n) => {
      if (n !== 5) return [];
      if (k === 0) richest = g.richestLiving()!.id;
      [host, a, b][k].settleTaken(answer);
      return answer;
    }));
    expect(ends[0].overAt).toBeGreaterThan(0);
    expect(ends.map(e => e.overAt)).toEqual([ends[0].overAt, ends[0].overAt, ends[0].overAt]);
    expect(ends.map(e => e.winner)).toEqual([richest, richest, richest]);
    const g = games[0], w = g.wealth(g.players[richest]);
    expect(g.players.filter(p => !p.bankrupt).every(p => g.wealth(p) <= w)).toBe(true);
    expect(games.every(x => x.over?.winner === richest)).toBe(true);
    expect([host, a, b].map(r => r.settleDue)).toEqual([null, null, null]);
  });

  it('10 天後: the game goes on and ends exactly at the target day; a save keeps the day', () => {
    const map = board();
    const g = new Game(SETTINGS('1.3.1'), map);
    let setAt = -1;
    const end = play(g, (day, n) => {
      if (n === 8) { setAt = day; return { orders: [], settle: 'days', id: 1 }; }
      if (setAt >= 0 && g.daysElapsed === setAt + 3 && !saved) { saved = JSON.stringify(saveGame(g)); }
      return [];
    }, 80);
    expect(setAt).toBeGreaterThanOrEqual(0);
    expect(g.settleDay).toBe(setAt + SETTLE_DAYS);
    expect(end.overDay).toBe(setAt + SETTLE_DAYS);
    expect(g.over?.winner).toBe(end.winner);
    expect(loadGame(JSON.parse(saved)).settleDay).toBe(setAt + SETTLE_DAYS);
    // (without the vote the same game is still going on that day)
    const plain = new Game(SETTINGS('1.3.1'), map);
    expect(play(plain, () => [], setAt + SETTLE_DAYS + 1).overAt).toBe(-1);
  });

  it('a failed vote (nothing in the answer) and an older room level change nothing', () => {
    const map = board();
    const ref = new Game(SETTINGS('1.3.0'), map);
    const old = new Game(SETTINGS('1.3.0'), map);
    const r1 = play(ref, () => [], 20);
    const r2 = play(old, (_, n) => (n === 3 ? { orders: [], settle: 'now', id: 1 } : []), 20);
    expect(r2.overAt).toBe(-1);
    expect(r2.steps).toBe(r1.steps);
    expect(JSON.stringify(saveGame(old).players)).toBe(JSON.stringify(saveGame(ref).players));
    expect(old.settleDay).toBe(0);
  });
});
