import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { parseBoard } from '../core/board';
import { pack } from '../core/date';
import { Game } from '../core/game';
import { SEA_MAP, ShengshiSeaRules } from '../core/shengshi';
import { SS_PORTS } from '../core/shengshi-data';
import { describe as info } from './map-info';
import { questRows } from './sea-quests';

const seaFile = '../editor/site/assets/remake/sea.json';

describe.skipIf(!existsSync(seaFile))('盛世起航 at sea: the 任務 strip and the info box', () => {
  const game = () => new Game({ mapId: SEA_MAP, players: [0, 4, 9, 11].map(c => ({ character: c, human: true })), fundIndex: 1, traffic: 0, landLimitIndex: 0, daysLimitIndex: 0,
    victoryIndex: 0, startDate: pack(2026, 12, 2), seed: 8 }, parseBoard(JSON.parse(readFileSync(seaFile, 'utf8'))));

  it('the quests of the player shown: the ones ready to hand in first, then by the days left; what each lacks, its reward, its days (the user 2026-12-08)', () => {
    const g = game(), r = g.rules as ShengshiSeaRules, [p, q] = g.players, ship = r.ship(p);
    const port = Object.keys(SS_PORTS).find(c => SS_PORTS[c].region === '南洋' && c !== 'NJ')!, name = SS_PORTS[port].name, due = g.daysElapsed;
    expect(questRows(r, g, p)).toEqual([]);
    ship.quests = [
      { kind: 'letter', star: 1, port, reward: 3000, due: due + 30 },
      { kind: 'cargo', star: 2, good: '茶葉', n: 3, reward: 9000, due: due + 12 },
      { kind: 'haul', star: 3, good: '湖絲', n: 2, port, reward: 20000, due: due + 40, done: true },
    ];
    ship.cargo = { 茶葉: 1 };
    const rows = questRows(r, g, p);
    expect(rows.map(x => x.title)).toEqual([`運 2 箱湖絲到${name}`, '採購 3 箱茶葉', `送信到${name}`]);
    expect(rows[0]).toMatchObject({ ready: true, state: '辦好了，到任何一個行會領賞', reward: 20000, star: 3, days: 40 });
    expect(rows[1]).toMatchObject({ ready: false, state: '船上只有 1 / 3 箱茶葉', days: 12, rep: r.questRep(ship.quests[1]) });
    expect(rows[2]).toMatchObject({ ready: false, state: `信還沒送到${name}港`, days: 30 });
    // each player their own; a day gone, a day less; never under 0
    expect(questRows(r, g, q)).toEqual([]);
    g.daysElapsed += 13;
    expect(questRows(r, g, p).map(x => x.days)).toEqual([27, 0, 17]);
  });

  it('a tap on a square of the chart says what it is (「所有的小格子都點一下就知道這個格子是幹啥用的」); a village\'s plot keeps its own words', () => {
    const g = game(), r = g.rules as ShengshiSeaRules, b = g.board;
    for (const p of g.players) p.placed = false;
    b.companies.length = 0;   // (as the sea's own view: seaView)
    const tap = (n: { x: number; y: number }) => info(g, { x: n.x + 3, y: n.y - 2 }, () => undefined)?.lines ?? [];
    const sq = (sp: string) => b.nodes.find(n => b.specials?.[n.id] === sp && !b.seaKeys?.[n.id])!;
    expect(tap(sq('quest'))[0]).toBe('行會'); expect(tap(sq('academy'))[0]).toBe('學院'); expect(tap(sq('seagame'))[0]).toBe('小遊戲');
    expect(tap(sq('encounter'))[0]).toBe('遭遇');
    expect(tap(sq('yard'))).toEqual(['造船廠', '停留可升級船', '貨倉、帆、媽祖像']);
    const port = Object.keys(SS_PORTS).find(c => SS_PORTS[c].region === '南洋' && c !== 'NJ')!;
    expect(tap(g.node(r.at.get(port)![0]))[0]).toBe(`${SS_PORTS[port].name}港（南洋）`);
    const f = b.facilities[0];
    expect(info(g, { x: f.x, y: f.y }, () => undefined)!.lines[0]).toBe(f.name);
  });
});
