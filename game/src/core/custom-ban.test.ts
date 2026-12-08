import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseBoard, type RawMap } from './board';
import { pack } from './date';
import { Game } from './game';
import { OBJ } from './modules/objects';
import type { GameSettings } from './types';

// 自訂規則 (the user 2026-11-28: 「不出現就是整個遊戲裡面就都沒有這個卡。電腦玩家都一樣」; a banned stock's company tile a
// blank square): computers play whole games with things banned, and none of them ever turns up.
const mapFile = (id: number) => fileURLToPath(new URL(`../../../editor/site/assets/map-${id}.json`, import.meta.url));
const have = existsSync(mapFile(2));

const BAN = { cards: [1, 6, 14, 20, 21], tools: [2, 3, 6, 7], objs: [OBJ.EarthGod, OBJ.SmallPoor, OBJ.BigPoor, OBJ.Gift, OBJ.Chest, OBJ.Dog], stocks: [3, 4, 7] };

function game(mapId: number, seed: number, level?: string, ban: GameSettings['ban'] = BAN): Game {
  const board = parseBoard(JSON.parse(readFileSync(mapFile(mapId), 'utf8')) as RawMap);
  const settings: GameSettings = {
    mapId, players: [0, 4, 9, 11].map(character => ({ character, human: false })), fundIndex: 1, traffic: 2,
    landLimitIndex: 0, daysLimitIndex: 0, victoryIndex: 0, startDate: pack(2026, 10, 14), seed, ban, aiLevel: 2, ...(level ? { level } : {}),
  };
  return new Game(settings, board);
}

describe.skipIf(!have)('自訂規則 (GameSettings.ban)', () => {
  it('computers play 300 days on four maps: a banned card, tool, god, box or stock never appears', () => {
    for (const mapId of [0, 2, 5, 7]) {
      const g = game(mapId, 70 + mapId);
      const flow = g.run();
      let subscribed = 0;
      for (let r = flow.next(); !r.done && g.daysElapsed < 300 && !g.over; r = flow.next()) {
        const s = r.value as { t?: string; kind?: string; data?: { slot?: number; card?: number; tool?: number; type?: number } };
        if (s.t === 'fx' && s.kind === 'stock-subscribe' && BAN.stocks.includes(s.data!.slot!)) subscribed++;
        for (const p of g.players) {
          for (const c of BAN.cards) expect(p.cards, `map ${mapId} card ${c}`).not.toContain(c);
          for (const t of BAN.tools) expect(p.tools[t - 1], `map ${mapId} tool ${t}`).toBe(0);
          for (const st of BAN.stocks) expect(g.stocks.holdings[p.id][st].shares, `map ${mapId} stock ${st}`).toBe(0);
          if (p.god) expect(BAN.objs).not.toContain(g.objects.godType(p));
          expect(p.traffic & 3, 'the 汽車 banned: on foot').not.toBe(2);
        }
        for (const o of g.objects.slots) if (o.node || o.owner) expect(BAN.objs, `map ${mapId} object ${o.type}`).not.toContain(o.type);
      }
      expect(subscribed).toBe(0);
      for (const c of BAN.cards) expect(g.cards.remaining[c - 1]).toBe(0);
      for (const t of BAN.tools.filter(t => t <= 8)) expect(g.tools.shopStock[t - 1]).toBe(0);
    }
  }, 120_000);

  it("a banned stock's company tile is a blank square: no fee, no subscription", () => {
    const g = game(2, 5);
    const c = g.board.companies.find(x => BAN.stocks.includes(x.stockSlot))!;
    expect(c).toBeTruthy();
    const [p, boss] = g.players;
    c.controller = boss.id + 1;
    p.cash = 1_000_000;
    const flow = g.stocks.landOnCompany(p, c), steps: unknown[] = [];
    for (let r = flow.next(); !r.done; r = flow.next()) steps.push(r.value);
    expect(steps).toEqual([]);
    expect(p.cash).toBe(1_000_000);
  });

  it('設施: the market, the shop, loans, the weekend bank and the 黑市 turned off by the game itself', () => {
    const g = game(2, 5, undefined, { fac: ['noStocks', 'noShop', 'noLoans', 'bankHoliday', 'noBlackMarket'] });
    for (const k of ['noStocks', 'noShop', 'noLoans', 'bankHoliday', 'noBlackMarket'] as const) expect(g.facOff(k), k).toBe(true);
    expect(g.noMarket).toBe(true);
    expect(game(2, 5, '1.3.0', { fac: ['noStocks'] }).facOff('noStocks')).toBe(false);
  });

  it('an older room (1.3.0) plays everything as before', () => {
    const g = game(2, 5, '1.3.0');
    expect(g.banned('cards', 1)).toBe(false);
    expect(g.cards.remaining[0]).toBeGreaterThan(0);
    expect(game(2, 5, undefined, {}).banned('cards', 1)).toBe(false);
  });

  it('股市關閉: a 地獄 computer trades no shares either (issue #159); a 1.3.2 room keeps the old way', () => {
    const play = (level?: string) => {
      const board = parseBoard(JSON.parse(readFileSync(mapFile(2), 'utf8')) as RawMap);
      const g = new Game({ mapId: 2, players: [0, 4, 9, 11].map(character => ({ character, human: false })), fundIndex: 1, traffic: 2, landLimitIndex: 0,
        daysLimitIndex: 0, victoryIndex: 0, startDate: pack(2026, 10, 14), seed: 11, ban: { fac: ['noStocks'] }, aiLevel: 3, ...(level ? { level } : {}) }, board);
      const flow = g.run();
      let trades = 0;
      for (let r = flow.next(); !r.done && g.daysElapsed < 200 && !g.over; r = flow.next()) {
        const s = r.value as { t?: string; kind?: string };
        if (s.t === 'fx' && s.kind === 'stock-trade') trades++;
      }
      return { trades, held: g.players.reduce((n, p) => n + g.stocks.shareCount(p), 0) };
    };
    expect(play()).toEqual({ trades: 0, held: 0 });
    expect(play('1.3.2').trades).toBeGreaterThan(0);
  }, 120_000);
});
