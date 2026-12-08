/**
 * 盛世起航's 查詢 and player panel (ui/sea-info.ts; the user 2026-12-08: 「顯示這個航海盛世的數據」): the figures read from
 * the ship are the ship's, and the panel's four tabs carry them.
 */
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { parseBoard } from '../core/board';
import { pack } from '../core/date';
import { Game } from '../core/game';
import { NANJING_MAP } from '../core/shengshi-city';
import { SS_GOODS, SS_PORTS, SS_QUESTS_MAX } from '../core/shengshi-data';
import { SS_DISCOVERIES } from '../core/shengshi-finds';
import { mergeVoyage, type ShengshiRules } from '../core/shengshi-voyage';
import { seaFigures, seaPanel } from './sea-info';

const CITY = '../editor/site/assets/remake/nanjing.json', SEA = '../editor/site/assets/remake/sea.json';
const have = existsSync(CITY) && existsSync(SEA);
const board = (f: string) => parseBoard(JSON.parse(readFileSync(f, 'utf8')));

describe.skipIf(!have)('盛世起航: 查詢 and the panel at sea', () => {
  const game = () => new Game({ mapId: NANJING_MAP, players: [0, 4, 9, 11].map(c => ({ character: c, human: false })), fundIndex: 1, traffic: 0,
    landLimitIndex: 0, daysLimitIndex: 0, victoryIndex: 0, startDate: pack(2026, 12, 4), seed: 7 }, mergeVoyage(board(CITY), board(SEA)));

  it('reads a new ship as empty, and a laden one as it is', () => {
    const g = game(), sea = (g.rules as ShengshiRules).sea!, p = g.players[0], ship = sea.ship(p);
    const f0 = seaFigures(sea, g, p);
    expect(f0).toMatchObject({ cash: p.cash, bank: p.bank, loan: 0, rep: 0, used: 0, hold: ship.hold, supplies: 0, boxes: 0, kinds: 0, ports: 0, portsAll: Object.keys(SS_PORTS).length, far: false, questsMax: SS_QUESTS_MAX });
    expect(f0.goods).toEqual([]); expect(f0.finds).toEqual([]); expect(f0.villages).toEqual([]);

    const [a, b] = SS_GOODS;
    ship.cargo = { [a.name]: 3, [b.name]: 2 }; ship.paid = { [a.name]: 3000, [b.name]: 9000 };
    ship.supplies = 4; ship.rep = 180; ship.finds = [0, 2]; ship.reported = [{ id: 3, to: 'academy' }, { id: 4, to: 'guild' }];
    sea.s.villages[6] = { n: 3, owner: p.id, kind: 'resort', lv: 2 }; sea.s.villages[7] = { n: 3, owner: p.id }; sea.s.villages[9] = { n: 3, owner: g.players[1].id, kind: 'mall', lv: 1 };
    p.loan = 50000; p.points = 120;
    const f = seaFigures(sea, g, p);
    expect(f).toMatchObject({ rep: 180, supplies: 4, boxes: 5, kinds: 2, used: sea.used(ship), loan: 50000, points: 120, wealth: g.wealth(p) });
    // the dearest lot first; each with what a box cost
    expect(f.goods.map(x => [x.name, x.n, x.cost, x.avg, x.img])).toEqual([[b.name, 2, 9000, 4500, 1], [a.name, 3, 3000, 1000, 0]]);
    expect(f.finds.map(x => [x.id, x.state])).toEqual([[0, '船上'], [2, '船上'], [3, '已報學院'], [4, '已報行會']]);
    expect(f.finds[0].name).toBe(SS_DISCOVERIES[0].name);
    // only this captain's villages
    expect(f.villages.map(v => [v.id, v.kind, v.lv])).toEqual([[6, 'resort', 2], [7, undefined, 0]]);
    expect(seaFigures(sea, g, g.players[1]).villages.map(v => v.id)).toEqual([9]);
  });

  it('gives the panel four tabs of three figures, each with its picture', () => {
    const g = game(), sea = (g.rules as ShengshiRules).sea!, p = g.players[0], ship = sea.ship(p);
    ship.supplies = 2; ship.rep = 35; p.points = 60;
    const book = seaPanel(sea, g, p);
    expect(book.tabs).toEqual(['資金', '船況', '收穫', '其他']);
    expect(book.rows.map(r => r.length)).toEqual([3, 3, 3, 3]);
    expect(book.rows.flat().every(r => r.icon?.endsWith('.webp'))).toBe(true);
    expect(book.rows[0].map(r => r.value)).toEqual([`$${p.cash.toLocaleString('en-US')}`, `$${p.bank.toLocaleString('en-US')}`, `$${g.wealth(p).toLocaleString('en-US')}`]);
    expect(book.rows[1].map(r => r.value)).toEqual(['35', `${sea.used(ship)} / ${ship.hold}`, '2 份']);
    expect(book.rows[2].map(r => r.value)).toEqual(['0 種 0 箱', '0 座', '0 件']);
    // 貸款 stays the second row of 其他: the panel hangs the days left on that row
    expect(book.rows[3].map(r => r.label.replace(/　/g, ''))).toEqual(['點券', '貸款', '任務']);
    expect(book.rows[3][2].value).toBe(`0 / ${SS_QUESTS_MAX}`);
  });
});
