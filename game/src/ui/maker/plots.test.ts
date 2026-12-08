import { describe, expect, it } from 'vitest';
import { parseBoard } from '../../core/board';
import { pack } from '../../core/date';
import { Game } from '../../core/game';
import type { Flow } from '../../core/flow';
import type { GameSettings, Step } from '../../core/types';
import { PLOT_KINDS, PlotRules, plotKinds, plotRules } from '../../core/plots';
import { records } from './compile';
import { gamePlots } from './plots';
import { G, newMap, playHash, type MakerMap } from './model';

// 自建地圖's 大型用地 (the user 2026-12-07): the map's maker picks the five buildings its large plots may carry, out of
// the original five and 大富翁城's five halls.
function plotMap(): MakerMap {
  const m = newMap('賭城小鎮', 24, 24, G['deep-sea']);
  for (let y = 3; y < 21; y++) for (let x = 3; x < 21; x++) m.cells[y * 24 + x] = G.grass;
  const ring: [number, number][] = [];
  for (let x = 6; x <= 17; x++) ring.push([x, 6]);
  for (let y = 7; y <= 17; y++) ring.push([17, y]);
  for (let x = 16; x >= 6; x--) ring.push([x, 17]);
  for (let y = 16; y >= 7; y--) ring.push([6, y]);
  for (const [cx, cy] of ring) m.nodes.push({ id: m.nextId++, cx, cy, links: [], ev: 0, style: 0 });
  m.nodes.forEach((n, i) => { const nx = m.nodes[(i + 1) % m.nodes.length]; n.links.push(nx.id); nx.links.push(n.id); });
  const at = (cx: number, cy: number) => m.nodes.find(n => n.cx === cx && n.cy === cy)!;
  at(6, 6).ev = 14; at(17, 6).ev = 5; at(17, 17).ev = 4; at(6, 17).ev = 15; at(12, 6).ev = 2;
  for (let x = 7; x <= 11; x += 2) m.lots.push({ id: m.nextId++, kind: 0, cx: x, cy: 5, nodes: [at(x, 6).id], price: 1000, name: `北街${x}` });
  // large plots inside the loop, along every side
  let k = 1;
  for (const y of [8, 11, 14]) m.lots.push({ id: m.nextId++, kind: 1, cx: 7, cy: y, nodes: [at(6, y).id, at(6, y + 1).id], price: 5000, name: `西館${k++}` });
  for (const y of [8, 11, 14]) m.lots.push({ id: m.nextId++, kind: 1, cx: 16, cy: y, nodes: [at(17, y).id, at(17, y + 1).id], price: 5000, name: `東館${k++}` });
  for (const x of [8, 11, 14]) m.lots.push({ id: m.nextId++, kind: 1, cx: x, cy: 16, nodes: [at(x, 17).id, at(x + 1, 17).id], price: 5000, name: `南館${k++}` });
  return m;
}
const settings = (extra: Partial<GameSettings>, humans: number[] = []): GameSettings => ({ mapId: 5000, players: [0, 4, 9, 11].map((character, i) => ({ character, human: humans.includes(i) })),
  fundIndex: 1, traffic: 0, landLimitIndex: 0, daysLimitIndex: 0, victoryIndex: 0, startDate: pack(2026, 1, 1), seed: 11, ...extra } as GameSettings);
const board = () => { const raw = records(plotMap()); raw.map_id = 5000; return parseBoard(raw); };
/** A game not yet run, its seats taken as the run would (1 a human, 2 a computer). */
const seated = (g: Game) => { for (const p of g.players) p.whoPlays = p.human ? 1 : 2; return g; };
/** Runs a piece of the game's flow, answering its questions; the questions asked. */
function drive<T>(flow: Flow<T>, answer: (a: Step) => unknown): { asks: Step[]; value: T } {
  const asks: Step[] = [];
  let r = flow.next();
  for (let n = 0; !r.done; n++) {
    if (n > 5000) throw new Error('the flow does not end');
    if ('ask' in r.value) { asks.push(r.value); r = flow.next(answer(r.value) as never); } else r = flow.next();
  }
  return { asks, value: r.value };
}

describe('自建地圖 大型用地', () => {
  it('the five kinds: known ones, each once, five of them, the original five as none', () => {
    expect(PLOT_KINDS.map(k => k.type)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(plotKinds(undefined)).toBeNull();
    expect(plotKinds([4, 3, 2, 1, 0])).toBeNull();
    expect(plotKinds([9, 6, 1, 2, 5])).toEqual([1, 2, 5, 6, 9]);
    expect(plotKinds([5, 5, 77, 'x', 6])).toEqual([0, 1, 2, 5, 6]);          // short: filled up with the original's
    expect(plotKinds([5, 6, 7, 8, 9, 1, 2])).toEqual([1, 2, 5, 6, 7]);        // too many: the first five in the list's order
    const m = plotMap();
    expect(gamePlots(m)).toBeUndefined();
    const h = playHash(m);
    m.plots = [1, 2, 5, 6, 9];
    expect(gamePlots(m)).toEqual([1, 2, 5, 6, 9]);
    expect(playHash(m)).not.toBe(h);                                          // part of what the map plays
  });

  it('a map without the setting, or a room below 1.4, plays the original five (no rules of its own)', () => {
    expect(new Game(settings({}), board()).rules).toBeUndefined();
    expect(new Game(settings({ plots: [1, 2, 5, 6, 9], level: '1.3.3' }), board()).rules).toBeUndefined();
    expect(plotRules(new Game(settings({ plots: [1, 2, 5, 6, 9] }), board()))?.kinds).toEqual([1, 2, 5, 6, 9]);
  });

  it('a human builds on an own empty plot: the picker offers the map\'s five, the choice is built at the plot\'s price', () => {
    const g = seated(new Game(settings({ plots: [1, 2, 5, 6, 9] }, [0]), board())), p = g.players[0], f = g.board.facilities[0];
    f.owner = 1;
    const cash = p.cash;
    const { asks, value } = drive(g.rules!.landOnFacility!(g, p, f), () => 6);
    expect(value).toBe(true);
    expect(asks.length).toBe(1);
    const a = asks[0] as Extract<Step, { t: 'choose' }>;
    expect(a.t).toBe('choose');
    expect(a.screen).toBe('plot-kind');
    expect(a.options.map(o => o.value)).toEqual([1, 2, 5, 6, 9]);
    expect(a.options.map(o => o.label)).toEqual(['旅館', '購物中心', '牛牛館', '二十一點館', '炸金花館']);
    expect([f.type, f.level]).toEqual([6, 1]);
    expect(p.cash).toBe(cash - f.price * g.priceIndex);
    // a kind the map does not carry, or a cancel: nothing built
    const f2 = g.board.facilities[1];
    f2.owner = 1;
    drive(g.rules!.landOnFacility!(g, p, f2), () => 7);
    expect(f2.level).toBe(0);
    drive(g.rules!.landOnFacility!(g, p, f2), () => -1);
    expect(f2.level).toBe(0);
    // a level more on the hall is the original's upgrade (not handled here), up to five
    expect(drive(g.rules!.landOnFacility!(g, p, f), () => true).value).toBe(false);
    expect(g.facilityTop(f)).toBe(5);
  });

  it('a visitor at a rival\'s hall plays one game in 元: what one loses the other gets, the win at most the cap', () => {
    for (const type of [5, 6, 7, 8, 9]) {
      for (let seed = 1; seed <= 6; seed++) {
        const g = seated(new Game(settings({ plots: [1, 5, 6, 7, 8, 9].filter(t => t !== (type === 5 ? 9 : 5)).slice(0, 5), seed }, [1]), board()));
        const rules = plotRules(g)!, owner = g.players[0], guest = g.players[1], f = g.board.facilities[2];
        expect(rules.kinds).toContain(type);
        f.owner = 1; f.type = type; f.level = 3;
        const node = g.board.nodes.find(n => n.ref === f.id + 4000)!;
        guest.node = node.id;
        const before = [owner.cash + owner.bank, guest.cash + guest.bank];
        const { asks, value } = drive(g.rules!.landOnFacility!(g, guest, f), () => undefined);   // (no answer: the table plays the visitor's hand itself)
        expect(value).toBe(true);
        expect(asks.some(a => (a as { t: string }).t === 'casino')).toBe(true);
        expect(rules.visits).toBe(1);
        const after = [owner.cash + owner.bank, guest.cash + guest.bank];
        expect(after[0] - before[0]).toBe(before[1] - after[1]);             // between the two of them only
        expect(after[1] - before[1]).toBeLessThanOrEqual(rules.cap(3));
        expect(rules.cap(3)).toBe(30000 * g.priceIndex);
      }
    }
  });

  it('an original building on such a map works as ever (the hotel\'s wheel, not a table)', () => {
    const g = seated(new Game(settings({ plots: [1, 2, 5, 6, 9] }, [1]), board()));
    const guest = g.players[1], f = g.board.facilities[0];
    f.owner = 1; f.type = 1; f.level = 2;
    expect(drive(g.rules!.landOnFacility!(g, guest, f), () => undefined).value).toBe(false);
    expect(plotRules(g)!.ownPlot(f)).toBe(false);
  });

  it('plays: four computers buy plots, build the map\'s kinds only and visit the halls, 300 days, the save comes back the same', () => {
    const g = new Game(settings({ plots: [1, 2, 5, 6, 9], seed: 4 }), board());
    const flow = g.run();
    for (let r = flow.next(); !r.done && g.daysElapsed < 300 && !g.over; r = flow.next()) if ('ask' in r.value) throw new Error('a question for a computer');
    expect(g.daysElapsed >= 300 || !!g.over).toBe(true);
    const built = g.board.facilities.filter(f => f.level > 0);
    expect(built.length).toBeGreaterThan(0);
    expect(built.every(f => [1, 2, 5, 6, 9].includes(f.type))).toBe(true);
    expect(built.some(f => f.type >= 5)).toBe(true);
    expect(plotRules(g)!.visits).toBeGreaterThan(0);
    const rules = g.rules as PlotRules;
    const state = JSON.parse(JSON.stringify(rules.saveState()));
    rules.loadState(state);
    expect(rules.saveState()).toEqual(state);
  });
});
