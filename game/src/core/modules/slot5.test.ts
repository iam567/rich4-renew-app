import { describe, expect, it } from 'vitest';
import { BONUS, COIN, evaluate, HOLD_START, LINES, METER, NAMED, PAY, playChests, playHold, playSpin, playWheel, SCATTER, STRIPS, WILD } from './slot5';
import { Rng } from '../rng';

// 大富翁城's 拉霸機 (重做, the user 2026-11-26: 「用大富翁4的素材」「獎勵種類有很多」, docs/rules/19 §15).
describe('拉霸機 (five reels, twenty lines, five features)', () => {
  const g = (rows: number[][]) => rows[0].map((_, reel) => rows.map(r => r[reel]));   // rows → grid[reel][row]

  it('pays a line left to right; 財神 stands in; a special breaks it', () => {
    expect(LINES).toHaveLength(20);
    expect(evaluate(g([[8, 7, 6, 5, 4], [3, 3, 3, 7, 6], [5, 6, 7, 8, 4]])).wins.find(w => w.line === 0)).toMatchObject({ symbol: 3, count: 3, pay: PAY[3][0] });
    expect(evaluate(g([[8, 7, 6, 5, 4], [3, WILD, 3, 3, 6], [5, 6, 7, 8, 4]])).wins.find(w => w.line === 0)).toMatchObject({ symbol: 3, count: 4 });
    expect(evaluate(g([[8, 7, 6, 5, 4], [3, 3, COIN, 3, 3], [5, 6, 7, 8, 4]])).wins.find(w => w.line === 0)).toBeUndefined();
    expect(evaluate(g([[8, 7, 6, 5, 4], [3, 3, SCATTER, 3, 3], [5, 6, 7, 8, 4]])).wins.find(w => w.line === 0)).toBeUndefined();
  });

  it('five 財神 or 7s on a line is the jackpot (in free games a big line win instead); three 金骰子 give free games and pay', () => {
    expect(evaluate(g([[3, 4, 5, 6, 7], [WILD, WILD, WILD, WILD, WILD], [8, 4, 5, 6, 7]])).jackpot).toBe(true);
    expect(evaluate(g([[3, 4, 5, 6, 7], [2, WILD, 2, 2, 2], [8, 4, 5, 6, 7]])).jackpot).toBe(true);
    expect(evaluate(g([[3, 4, 5, 6, 7], [2, WILD, 2, 2, 2], [8, 4, 5, 6, 7]]), 2, undefined, true).jackpot).toBe(false);
    const r = evaluate(g([[SCATTER, 4, 5, 6, 7], [3, 8, SCATTER, 6, 7], [3, 4, 5, 6, SCATTER]]));
    expect([r.scatters, r.free]).toEqual([3, 8]);
    expect(r.pay).toBeGreaterThanOrEqual(2);
  });

  it('寶箱 only on reels 1, 3, 5; 元寶 on every reel', () => {
    expect(STRIPS.map(s => s.includes(BONUS))).toEqual([true, false, true, false, true]);
    expect(STRIPS.every(s => s.includes(COIN))).toBe(true);
  });

  it('聚寶盆 holds the 元寶 and pays each; 寶箱 opens three; the wheel gives its slice', () => {
    const rng = new Rng(5);
    const start = [[1, null, null], [2, null, null], [3, null, null], [5, null, null], [1, 2, 3]] as (number | null)[][];
    const h = playHold(rng, start);
    expect(h.steps.length).toBeGreaterThanOrEqual(3);
    expect(h.pay).toBeGreaterThanOrEqual(17);
    const c = playChests(rng);
    expect(new Set(c.picks).size).toBe(3);
    expect(c.pay).toBe(c.picks.reduce((s, k) => s + c.chests[k], 0));
    const w = playWheel(rng);
    expect(w.pay + w.free).toBeGreaterThan(0);
    expect(NAMED.GRAND).toBeGreaterThan(NAMED.MAJOR);
    expect(HOLD_START).toBe(7);
  });

  it('about 91% back before the jackpots, a small win nearly one spin in two, a feature every few dozen spins', () => {
    const rng = new Rng(4321), N = 200_000;
    let pay = 0, hits = 0, free = 0, chest = 0, wheel = 0, hold = 0, pts = 0;
    for (let i = 0; i < N; i++) {
      const r = playSpin(rng, pts); pts = r.points;
      expect(pts).toBeLessThan(METER);
      pay += r.pay; if (r.pay > 0) hits++; if (r.main.free) free++; if (r.chest) chest++; if (r.wheel) wheel++; if (r.hold) hold++;
    }
    expect(hits / N).toBeGreaterThan(0.38); expect(hits / N).toBeLessThan(0.52);
    expect(pay / N).toBeGreaterThan(0.85); expect(pay / N).toBeLessThan(0.96);
    expect(N / free).toBeGreaterThan(35); expect(N / free).toBeLessThan(80);
    expect(N / chest).toBeGreaterThan(90); expect(N / chest).toBeLessThan(250);
    expect(N / wheel).toBeGreaterThan(70); expect(N / wheel).toBeLessThan(160);
    expect(N / hold).toBeGreaterThan(250); expect(N / hold).toBeLessThan(800);
  });
});
