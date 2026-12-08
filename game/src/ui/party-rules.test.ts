/**
 * 派對模式's room rules (issue #31): the host's 總資金/行進方式/土地權限/遊戲時間/勝利條件 reach every phone (live, to
 * a phone joining later, and past a host hand-over), and the game every phone starts from the host's StartMsg is the
 * same one. Over the in-memory PeerJS (peerjs-mock.ts).
 */
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('peerjs', () => import('./peerjs-mock'));

import { parseBoard, type RawMap } from '../core/board';
import { pack } from '../core/date';
import { Game } from '../core/game';
import { saveGame } from '../core/save';
import { DAY_LIMITS, FUNDS, LAND_LIMIT_MONTHS, VICTORY_MULTIPLES, type GameSettings } from '../core/types';
import { cleanRules, coopCpus, DEFAULT_RULES, nextGameMsg, Room, startMsg, type PartyRules, type StartMsg } from './party-net';
import { RULE_ITEMS } from './rule-options';

const settle = async (ms = 0) => { for (let k = 0; k < 20; k++) await Promise.resolve(); if (ms) await new Promise(r => setTimeout(r, ms)); for (let k = 0; k < 20; k++) await Promise.resolve(); };
const open: Room[] = [];
const room = (character: number) => { const r = new Room({ name: `p${character}`, character }, '0.8.0'); open.push(r); return r; };
const PICKED: PartyRules = { fundIndex: 3, traffic: 2, landLimitIndex: 4, daysLimitIndex: 2, victoryIndex: 5, challenge: 0, maxPing: 0, turnSec: 2, aiLevel: 3, dropIn: 0, realtime: 0, rtLen: 0, extras: 1 };

beforeAll(() => { vi.stubGlobal('window', globalThis); });
afterEach(() => { for (const r of open.splice(0)) r.close(); });

describe('rule values', () => {
  it('the defaults are what every party game started with before', () => {
    expect(DEFAULT_RULES).toEqual({ fundIndex: 1, traffic: 0, landLimitIndex: 0, daysLimitIndex: 0, victoryIndex: 0, challenge: 0, maxPing: 0, turnSec: 5, aiLevel: 2, dropIn: 0, realtime: 0, rtLen: 0, extras: 15 });
  });
  it('the options match the game tables', () => {
    expect(RULE_ITEMS.fundIndex.length).toBe(FUNDS.length);
    expect(RULE_ITEMS.landLimitIndex.length).toBe(LAND_LIMIT_MONTHS.length);
    expect(RULE_ITEMS.daysLimitIndex.length).toBe(DAY_LIMITS.length);
    expect(RULE_ITEMS.victoryIndex.length).toBe(VICTORY_MULTIPLES.length);
    expect(RULE_ITEMS.traffic.length).toBe(3);
  });
  it('bad or missing values fall back to the defaults', () => {
    expect(cleanRules(undefined)).toEqual(DEFAULT_RULES);
    expect(cleanRules({ fundIndex: 9, traffic: -1, landLimitIndex: 1.5, daysLimitIndex: '2', victoryIndex: 3 })).toEqual({ ...DEFAULT_RULES, victoryIndex: 3 });
  });
});

describe('the rules in a room (mocked PeerJS)', () => {
  it('untouched: every phone has the defaults, and the game starts with them', async () => {
    const host = room(0);
    const code = await host.create('2', false);
    const g = room(3);
    await g.join(code); await settle();
    expect(host.rules).toEqual(DEFAULT_RULES);
    expect(g.rules).toEqual(DEFAULT_RULES);
    let got: StartMsg | null = null;
    g.onStart = s => { got = s; };
    host.start(startMsg(host, 4, pack(2026, 10, 29), 1234));
    await settle();
    const { challenge: _, maxPing: _p, turnSec: _t, dropIn: _d, realtime: _r, rtLen: _l, extras: _x, ...plainRules } = DEFAULT_RULES; // aiLevel goes into the game as it is
    expect(got!.settings).toMatchObject({ ...plainRules, mapId: 2, party: true, seed: 1234 });
    // 追加玩法 all on: nothing turned off
    expect(got!.settings.noLeverage).toBeUndefined();
    expect(got!.settings.noBeggar).toBeUndefined();
    expect(got!.settings.challenge).toBeUndefined();
    expect(got!.settings.players.length).toBe(4);
  });

  it("挑戰模式 online (the user 2026-11-03): the room's choice starts the task cards; never on 大富翁城; 等待時間 stays the room's", async () => {
    const host = room(0);
    const code = await host.create('2', false);
    const g = room(3);
    await g.join(code); await settle();
    host.setRules({ challenge: 2, daysLimitIndex: 3, victoryIndex: 2, turnSec: 0 });
    await settle();
    expect(g.rules.turnSec).toBe(0);
    expect(g.rules.challenge).toBe(2);
    let got: StartMsg | null = null;
    g.onStart = s => { got = s; };
    host.start(startMsg(host, 8, pack(2026, 10, 29), 99));
    await settle();
    expect(got!.settings.challenge).toBeUndefined();
    expect(got!.settings.monthTasks).toBe(2);
    expect(got!.settings).toMatchObject({ daysLimitIndex: 3, victoryIndex: 2, party: true });
    expect(got!.settings).not.toHaveProperty('turnSec');
    expect(got!.settings.players.length).toBe(8);
  });

  it("the host's changes reach the guests live and a later joiner; a guest can't change them", async () => {
    const host = room(0);
    const code = await host.create('2', false);
    const a = room(3);
    await a.join(code); await settle();
    let redrawn = 0;
    a.onLobby = () => { redrawn++; };
    host.setRules({ fundIndex: 3 });
    await settle();
    expect(a.rules.fundIndex).toBe(3);
    expect(redrawn).toBeGreaterThan(0);
    host.setRules(PICKED);
    await settle();
    expect(a.rules).toEqual(PICKED);
    const b = room(5);
    await b.join(code); await settle();
    expect(b.rules).toEqual(PICKED);
    a.setRules({ fundIndex: 0 }); // not the host: nothing changes
    await settle();
    expect([host.rules, a.rules, b.rules]).toEqual([PICKED, PICKED, PICKED]);
  });

  it('a host hand-over before the start keeps the rules (and a phone joining the new host gets them)', async () => {
    const host = room(0);
    const code = await host.create('2', false);
    const a = room(1), b = room(2);
    await a.join(code); await settle();
    await b.join(code); await settle();
    host.setRules(PICKED);
    await settle();
    host.close();
    for (let k = 0; k < 40 && !(a.host && a.members.filter(m => !m.away).length === 2 && b.connected()); k++) await settle(250);
    expect(a.host).toBe(true);
    expect(a.rules).toEqual(PICKED);
    expect(b.rules).toEqual(PICKED);
    const c = room(4);
    await c.join(code); await settle();
    expect(c.rules).toEqual(PICKED);
    a.setRules({ traffic: 1 }); // the new host may change them
    await settle();
    expect(b.rules.traffic).toBe(1);
    expect(c.rules.traffic).toBe(1);
  }, 20000);

  const mapFile = fileURLToPath(new URL('../../../editor/site/assets/map-2.json', import.meta.url));
  it.skipIf(!existsSync(mapFile))('every phone starts and plays the same game with the picked rules (lockstep)', async () => {
    const host = room(0);
    const code = await host.create('2', false);
    const a = room(3), b = room(6);
    await a.join(code); await settle();
    await b.join(code); await settle();
    host.setRules(PICKED);
    await settle();
    const got = new Map<Room, GameSettings>();
    for (const r of [host, a, b]) r.onStart = s => { got.set(r, s.settings); };
    host.start(startMsg(host, 4, pack(2026, 10, 29), 4242));
    await settle();
    expect(got.size).toBe(3);
    const [sh, sa, sb] = [host, a, b].map(r => got.get(r)!);
    expect(sa).toEqual(sh);
    expect(sb).toEqual(sh);
    const { challenge: _c, maxPing: _m, turnSec: _s, dropIn: _d, realtime: _r, rtLen: _l, extras: _x, ...picked } = PICKED; // aiLevel goes into the game as it is
    expect(sh).not.toHaveProperty("maxPing"); // the room's limit, not the game's
    expect(sh).toMatchObject(picked);
    // 追加玩法 1: 槓桿 on, 乞丐 off
    expect(sh.noLeverage).toBeUndefined();
    expect(sh.noBeggar).toBe(true);
    // The same game on each phone: the rules applied, and (every seat played by the computer here) the same days.
    const games = [sh, sa, sb].map(s => new Game({ ...s, players: s.players.map(p => ({ ...p, human: false })) }, parseBoard(JSON.parse(readFileSync(mapFile, 'utf8')) as RawMap)));
    for (const g of games) {
      expect(g.fund).toBe(FUNDS[PICKED.fundIndex]);
      expect(g.daysLimit).toBe(DAY_LIMITS[PICKED.daysLimitIndex]);
      expect(g.victoryTarget).toBe(VICTORY_MULTIPLES[PICKED.victoryIndex] * FUNDS[PICKED.fundIndex]);
      expect(g.players.slice(0, 4).every(p => p.traffic === PICKED.traffic)).toBe(true);
      const flow = g.run();
      for (let r = flow.next(); !r.done && g.daysElapsed < 40; r = flow.next()) { /* computer days */ }
    }
    expect(games.every(g => g.daysElapsed >= 40 || !!g.over)).toBe(true);
    const saved = games.map(g => JSON.stringify({ ...saveGame(g), savedAt: 0 }));
    expect(saved[1]).toBe(saved[0]);
    expect(saved[2]).toBe(saved[0]);
  });
});

// 遊戲節奏 (docs/rules/36, the user 2026-11-23): the room's 慢 / 快 goes to every phone and into the game; 原版 is no field
describe('遊戲節奏 in a room', () => {
  it('only 慢 (0) and 快 (2) are kept; 原版 and bad values are none', () => {
    expect(cleanRules({ ...DEFAULT_RULES, pace: 0 }).pace).toBe(0);
    expect(cleanRules({ ...DEFAULT_RULES, pace: 2 }).pace).toBe(2);
    for (const v of [1, 3, -1, '2', 1.5]) expect('pace' in cleanRules({ ...DEFAULT_RULES, pace: v })).toBe(false);
  });
  it('the host picks 快節奏: every phone has it and the game starts with it', async () => {
    const host = room(0);
    const code = await host.create('2', false);
    const a = room(3);
    await a.join(code); await settle();
    host.setRules({ pace: 2 });
    await settle();
    expect(a.rules.pace).toBe(2);
    let got: StartMsg | null = null;
    a.onStart = s => { got = s; };
    host.start(startMsg(host, 4, pack(2026, 10, 29), 77));
    await settle();
    expect(got!.settings.pace).toBe(2);
  });
});

describe('自訂規則 in a room (the user 2026-11-28: 單機聯機都可以做)', () => {
  it('cleans what comes in: known ids once each; nothing crossed out is no rule at all', () => {
    expect(cleanRules({ custom: { cards: [6, 6, 999, -1], tools: [2], objs: [12, 99], stocks: [4, 12], fac: ['noShop', 'x'] } }).custom)
      .toEqual({ cards: [6], tools: [2], objs: [12], stocks: [4], fac: ['noShop'] });
    expect(cleanRules({ custom: { cards: [] } })).not.toHaveProperty('custom');
  });
  it("the host's choice reaches every phone and goes into the game as its ban", async () => {
    const host = room(0);
    const code = await host.create('2', false);
    const a = room(3);
    await a.join(code); await settle();
    const custom = { cards: [6, 14], tools: [7], objs: [12], stocks: [4], fac: ['bankHoliday' as const] };
    host.setRules({ custom });
    await settle();
    expect(a.rules.custom).toEqual(custom);
    const got = new Map<Room, GameSettings>();
    for (const r of [host, a]) r.onStart = s => { got.set(r, s.settings); };
    host.start(startMsg(host, 4, pack(2026, 10, 29), 77));
    await settle();
    expect(got.get(host)!.ban).toEqual(custom);
    expect(got.get(a)).toEqual(got.get(host));
  });
});

// 協同作戰 (the user 2026-11-28: 「2個玩家對6個電腦，或者1個玩家對3個電腦…反正最大8個人」): the host's switch and number of
// computers reach every phone and the game's settings; not in a room with an older phone, nor 即時制 nor 大富翁城
describe('協同作戰 in a room', () => {
  const vroom = (character: number, ver = '1.3.1') => { const r = new Room({ name: `p${character}`, character }, ver); open.push(r); return r; };
  it('cleans what comes in: 1..7 computers; with it no 途中加入', () => {
    expect(cleanRules({ ...DEFAULT_RULES, coop: 3 }).coop).toBe(3);
    for (const v of [0, 8, -1, '2', 1.5]) expect('coop' in cleanRules({ ...DEFAULT_RULES, coop: v })).toBe(false);
    expect(cleanRules({ ...DEFAULT_RULES, dropIn: 1, coop: 2 }).dropIn).toBe(0);
    expect(cleanRules({ ...DEFAULT_RULES, dropIn: 1 }).dropIn).toBe(1);
  });

  it("the host's switch and number reach every phone; the game starts with the players against that many computers", async () => {
    const host = vroom(0);
    const code = await host.create('2', false);
    const a = vroom(3);
    await a.join(code); await settle();
    host.setRules({ coop: 5, dropIn: 1 });
    await settle();
    expect(a.rules.coop).toBe(5);
    expect(a.rules.dropIn).toBe(0);
    expect(coopCpus(a)).toBe(5);
    const got = new Map<Room, GameSettings>();
    for (const r of [host, a]) r.onStart = s => { got.set(r, s.settings); };
    host.start(startMsg(host, 4, pack(2026, 11, 28), 31)); // (空位 says 4: 協同作戰's number wins)
    await settle();
    const s = got.get(host)!;
    expect(got.get(a)).toEqual(s);
    expect(s.coop).toBe(true);
    expect(s.dropIn).toBeUndefined();
    expect(s.players.map(p => p.human)).toEqual([true, true, false, false, false, false, false]);
    expect(new Set(s.players.map(p => p.character)).size).toBe(7);
    expect(s).not.toHaveProperty('rules');
    // the game every phone plays has the two sides
    const mapFile2 = fileURLToPath(new URL('../../../editor/site/assets/map-2.json', import.meta.url));
    if (existsSync(mapFile2)) {
      const g = new Game(s, parseBoard(JSON.parse(readFileSync(mapFile2, 'utf8')) as RawMap));
      expect(g.coop).toBe(true);
      expect(g.teammates(0, 1)).toBe(true);
      expect(g.teammates(2, 6)).toBe(true);
      expect(g.teammates(1, 2)).toBe(false);
      // 換地圖: the same sides on the next map, none on 大富翁城
      host.started = { settings: s, seats: {} };
      expect(nextGameMsg(host, s.players, 3, 5)!.settings.coop).toBe(true);
      expect(nextGameMsg(host, s.players, 105, 5)!.settings.coop).toBeUndefined();
      // a save keeps it
      expect(JSON.parse(JSON.stringify(saveGame(g))).settings.coop).toBe(true);
    }
  });

  it('turned off again: 普通作戰 on every phone, as before', async () => {
    const host = vroom(0);
    const code = await host.create('2', false);
    const a = vroom(3);
    await a.join(code); await settle();
    host.setRules({ coop: 2 });
    await settle();
    expect(a.rules.coop).toBe(2);
    host.setRules({ coop: undefined });
    await settle();
    expect('coop' in a.rules).toBe(false);
    const s = startMsg(host, 4, pack(2026, 11, 28), 31).settings;
    expect(s.coop).toBeUndefined();
    expect(s.players.length).toBe(4);
  });

  it('one player against computers; never more than eight in all', async () => {
    const host = vroom(0);
    await host.create('2', false);
    host.setRules({ coop: 7 });
    expect(coopCpus(host)).toBe(7);
    const s = startMsg(host, 0, pack(2026, 11, 28), 8).settings;
    expect(s.players.length).toBe(8);
    expect(s.players.filter(p => p.human).length).toBe(1);
    expect(s.coop).toBe(true);
  });

  it('not with an older phone in the room, nor 即時制, nor 大富翁城', async () => {
    const host = vroom(0);
    const code = await host.create('2', false);
    const old = vroom(3, '1.3.0');
    await old.join(code); await settle();
    host.setRules({ coop: 3 });
    await settle();
    expect(coopCpus(host)).toBe(0);
    const s = startMsg(host, 4, pack(2026, 11, 28), 8).settings;
    expect(s.coop).toBeUndefined();
    expect(s.players.length).toBe(4); // 空位's 4, as before
    const h2 = vroom(1);
    await h2.create('2', false);
    h2.setRules({ coop: 3, realtime: 1 });
    expect(coopCpus(h2)).toBe(0);
    expect(startMsg(h2, 4, pack(2026, 11, 28), 8).settings.coop).toBeUndefined();
    h2.setRules({ realtime: 0 });
    expect(coopCpus(h2)).toBe(3);
    const h3 = vroom(2);
    await h3.create('105', false);
    h3.setRules({ coop: 3 });
    expect(coopCpus(h3)).toBe(0);
  });
});
