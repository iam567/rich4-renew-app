import { describe, expect, it } from 'vitest';
import {
  CANNON_HULL, CANNON_SPEEDS, STAR_BULL, STAR_PERIODS, cannonAim, cannonHit, cannonLand, cannonSail, cannonShip, cannonSpeed, flagCount, flagPace, flagString,
  helmGeo, helmHit, helmPace, helmPrize, helmRow, helmSpawn, helmWrecked, starAt, starGrade, starPoints, starRounds, starWorth, type HelmRock,
} from './ss-games-logic';

/** A small repeatable generator. */
const rng = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const gauss = (r: () => number) => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
/** The share (%) of `n` games that `f` calls cleared. */
const share = (f: (r: () => number) => boolean, n = 1500, seed = 7) => { const r = rng(seed); let k = 0; for (let i = 0; i < n; i++) if (f(r)) k++; return k / n * 100; };

// ---- ordinary hands (the user 2026-12-06: 「小遊戲的難度越往後越難，通過率30%」): each game is tuned so that a
// typical hand clears it about three times in ten; these play the games' own arithmetic with a hand's failings.

/** 牽星定位 by a hand whose tap is off by `sigma` seconds: the 點券. */
function starRun(r: () => number, sigma: number): number {
  return starPoints(starRounds(r).map(round => {
    // it aims at a crossing of the line after watching a pass
    let t = ((round.line / 2 - round.phase) % 1 + 1) % 1 * round.period;
    while (t < 1.2) t += round.period;
    return starWorth(starAt(t + gauss(r) * sigma, round.period, round.phase) - round.line);
  }), 3);
}
/** 炮打海盜船 by a hand that misjudges the ball's second in the air by `lead` seconds and points `aim` pixels off: the hits. */
function cannonRun(r: () => number, lead: number, aim: number, tall: boolean): number {
  const W = tall ? 900 : 1600;
  let hits = 0;
  for (let k = 0; k < 3; k++) if (Math.hypot(gauss(r) * lead * cannonSpeed(k, r) * W, gauss(r) * aim) <= CANNON_HULL * cannonShip(tall)) hits++;
  return hits;
}
/** 掌舵過礁 by a hand that sees a reef `react` seconds late, looks two rows ahead and wobbles `noise` pixels: the seconds held out. */
function helmRun(r: () => number, hand: { react: number; noise: number }, tall: boolean): number {
  const g = helmGeo(tall ? 900 : 1600, tall ? 1600 : 900, tall);
  const rocks: HelmRock[] = [];
  let x = g.W / 2, want = x, next = 0, open = Math.floor(g.lanes / 2), wob = 0, wobT = 0;
  const dt = 1 / 60;
  for (let t = 0; t < 20; t += dt) {
    const pace = helmPace(t);
    if (t >= next && t < 20 - 0.8) { const row = helmSpawn(r, t, g, open); open = row.open; next = t + pace.gap; rocks.push(...row.rocks); }
    const seen = rocks.filter(k => t - k.born >= hand.react && k.y - k.r < g.sy + g.hl);
    const rows = [...new Set(seen.map(k => k.born))].sort((a, b) => a - b).slice(0, 2);
    const ahead = seen.filter(k => rows.includes(k.born));
    if (t >= wobT) { wob = gauss(r) * hand.noise; wobT = t + 0.25; }
    if (ahead.length) {
      const need = g.hw + g.rr + 14 + hand.noise * 2.2;
      let best = x, cost = 1e9;
      for (let c = g.sw * 0.4; c <= g.W - g.sw * 0.4; c += g.lw / 4) {
        let k = Math.abs(c - x) * 0.002;
        for (const a of ahead) { const d = Math.abs(a.x - c); if (d < need) k += (rows.indexOf(a.born) === 0 ? 10 : 3) * (1 + (need - d) / need); }
        if (k < cost) { cost = k; best = c; }
      }
      want = best + wob;
    }
    const step = Math.max(-g.max * dt, Math.min(g.max * dt, want - x));
    x = Math.max(g.sw * 0.4, Math.min(g.W - g.sw * 0.4, x + step));
    for (let i = rocks.length - 1; i >= 0; i--) { rocks[i].y += pace.speed * g.H * dt; if (rocks[i].y > g.H + g.rw) rocks.splice(i, 1); }
    if (helmWrecked(x, g, rocks)) return t;
  }
  return 20;
}

describe('盛世起航 · the mini-games\' arithmetic', () => {
  it('牽星定位: the star rides evenly up and down; dead on is worth all, 30 % off nothing; 10–100 點券 in tens', () => {
    expect(starAt(0, 2)).toBe(0); expect(starAt(0.5, 2)).toBeCloseTo(0.5); expect(starAt(1, 2)).toBeCloseTo(1); expect(starAt(1.5, 2)).toBeCloseTo(0.5); expect(starAt(2, 2)).toBeCloseTo(0);
    for (let t = 0; t < 9; t += 0.137) { const v = starAt(t, 1.3, 0.4); expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(1); }
    expect(starWorth(0)).toBe(1); expect(starWorth(-STAR_BULL)).toBe(1); expect(starWorth((STAR_BULL + 0.3) / 2)).toBeCloseTo(0.5); expect(starWorth(0.3)).toBeCloseTo(0); expect(starWorth(0.31)).toBe(0); expect(starWorth(-0.7)).toBe(0);
    expect([0, 0.1, 0.2, 0.4].map(starGrade)).toEqual(['bull', 'near', 'off', 'far']);
    expect(starPoints([1, 1, 1])).toBe(100); expect(starPoints([0, 0, 0])).toBe(10); expect(starPoints([])).toBe(10);
    expect(starPoints([1, 0.5, 0])).toBe(60); expect(starPoints([1])).toBe(40);   // (sightings not made count for nothing)
    for (let k = 0; k < 50; k++) expect(starPoints([Math.random(), Math.random(), Math.random()]) % 10).toBe(0);
    const rounds = starRounds(rng(5));
    expect(rounds).toHaveLength(3); expect(rounds.map(x => x.period)).toEqual([...STAR_PERIODS]);
    expect(STAR_PERIODS[0]).toBeGreaterThan(STAR_PERIODS[1]); expect(STAR_PERIODS[1]).toBeGreaterThan(STAR_PERIODS[2]);   // (quicker every time)
    for (const r of rounds) { expect(r.line).toBeGreaterThanOrEqual(0.2); expect(r.line).toBeLessThanOrEqual(0.8); }
  });

  it('掌舵過礁: the reefs come quicker and closer; every row leaves a way through next to the last one; 1,000 every 2 seconds', () => {
    expect(helmPace(0).speed).toBeLessThan(helmPace(20).speed); expect(helmPace(0).gap).toBeGreaterThan(helmPace(20).gap);
    expect(helmPace(99)).toEqual(helmPace(20));
    for (const lanes of [5, 8]) {
      const rand = rng(lanes * 7);
      let open = Math.floor(lanes / 2);
      for (let t = 0; t < 20; t += 0.5) {
        const row = helmRow(rand, t, lanes, open);
        expect(Math.abs(row.open - open)).toBeLessThanOrEqual(1);
        expect(row.rocks).not.toContain(row.open);
        // three or more from the very first row, more and more after (the user 2026-12-08: 「剛開始就應該有3個以上礁石 然後越來越多」)
        expect(row.rocks.length).toBeGreaterThanOrEqual(3); expect(row.rocks.length).toBeLessThanOrEqual(lanes === 8 ? 6 : 4);
        expect(new Set(row.rocks).size).toBe(row.rocks.length);
        if (t < 5) expect(row.rocks.length).toBeLessThanOrEqual(lanes === 8 ? 4 : 3);
        if (t >= 15) expect(row.rocks.length).toBe(lanes === 8 ? 6 : 4);   // (the last stretch: every lane but two — upright, but one)
        expect(row.rocks.every(l => l >= 0 && l < lanes)).toBe(true);
        open = row.open;
      }
    }
    // the hull's box against the reef's round foot
    expect(helmHit(100, 500, 30, 60, 100, 500, 40)).toBe(true);
    expect(helmHit(100, 500, 30, 60, 165, 500, 40)).toBe(true); expect(helmHit(100, 500, 30, 60, 175, 500, 40)).toBe(false);
    expect(helmHit(100, 500, 30, 60, 100, 395, 40)).toBe(false); expect(helmHit(100, 500, 30, 60, 100, 405, 40)).toBe(true);
    expect(helmHit(100, 500, 30, 60, 160, 590, 40)).toBe(false);   // (past the corner)
    expect([0, 1.9, 2, 7, 19.9, 20, 30].map(s => helmPrize(Math.min(20, s)))).toEqual([0, 0, 1000, 3000, 9000, 10000, 10000]);
    expect(helmPrize(20, 3)).toBe(30000);
  });

  it('炮打海盜船: the ball comes down where the gun points; the ship turns at the ends', () => {
    expect(cannonLand(800, 800, 400, 0)).toBe(800); expect(cannonLand(800, 800, 400, 45)).toBeCloseTo(1200); expect(cannonLand(800, 800, 400, -45)).toBeCloseTo(400);
    for (const x of [500, 640, 800, 1100]) expect(cannonLand(800, 800, 400, cannonAim(800, 800, 400, x))).toBeCloseTo(x);
    expect(cannonAim(800, 800, 400, 5000)).toBe(40); expect(cannonAim(800, 800, 400, -5000)).toBe(-40);
    expect(cannonHit(500, 560, 100)).toBe(true); expect(cannonHit(500, 640, 100)).toBe(false);
    let s = { x: 100, v: -300 };
    s = cannonSail(s.x, s.v, 0.2, 80, 1500); expect(s.v).toBe(300); expect(s.x).toBeGreaterThanOrEqual(80);
    s = { x: 1490, v: 300 }; s = cannonSail(s.x, s.v, 0.2, 80, 1500); expect(s.v).toBe(-300); expect(s.x).toBeLessThanOrEqual(1500);
    s = cannonSail(700, 200, 0.5, 80, 1500); expect(s).toEqual({ x: 800, v: 200 });
  });

  it('記旗號: eight flags, one string a game — 5, 7, 9, 11, 13 — never three alike running; quicker as it grows', () => {
    const all = flagString(rng(11));
    expect([1, 2, 3, 4, 5].map(r => flagCount(r))).toEqual([5, 7, 9, 11, 13]);
    expect(all).toHaveLength(13);
    expect(all.every(f => f >= 0 && f < 8)).toBe(true); expect(new Set(all).size).toBeGreaterThan(4);
    for (let i = 2; i < all.length; i++) expect(all[i] === all[i - 1] && all[i] === all[i - 2]).toBe(false);
    expect(flagString(rng(11))).toEqual(all); expect(flagString(rng(12))).not.toEqual(all);
    expect(flagString(rng(3), 5, 3, 2, 1)).toHaveLength(7);
    expect(flagPace(1).on).toBeGreaterThan(flagPace(5).on); expect(flagPace(5).on).toBeGreaterThanOrEqual(0.3); expect(flagPace(30)).toEqual(flagPace(5));
  });

  it('harder and harder, and an ordinary hand clears each about three times in ten (the user 2026-12-06: 「越往後越難，通過率30%」)', { timeout: 120000 }, () => {
    // 牽星定位: a tap about 70 ms off; 100 點券 is the clear
    const star = [0.1, 0.07, 0.05, 0.035].map(s => share(r => starRun(r, s) >= 100));
    // 炮打海盜船: the second in the air misjudged by a fifth, 40 px off; three hits
    for (let k = 1; k < CANNON_SPEEDS.length; k++) expect(CANNON_SPEEDS[k][0]).toBeGreaterThan(CANNON_SPEEDS[k - 1][1]);   // (quicker for every shot)
    const cannon = [false, true].map(tall => [[0.28, 50], [0.2, 40], [0.14, 30], [0.09, 22]].map(([l, a]) => share(r => cannonRun(r, l, a, tall) >= 3)));
    // 掌舵過礁: a reef seen 0.35 s late, 28 px of wobble; the whole 20 seconds
    expect(helmPace(20).speed).toBeGreaterThan(helmPace(10).speed); expect(helmPace(10).speed).toBeGreaterThan(helmPace(0).speed);
    expect(helmPace(20).gap).toBeLessThan(helmPace(10).gap); expect(helmPace(10).gap).toBeLessThan(helmPace(0).gap);
    const helm = [false, true].map(tall => [[0.5, 40], [0.35, 28], [0.2, 14]].map(([re, no]) => share(r => helmRun(r, { react: re, noise: no }, tall) >= 20, 800)));
    const f = (xs: number[]) => xs.map(x => `${x.toFixed(0)} %`).join(' / ');
    console.log(`牽星定位 100 點券 — slow / typical / quick / fast: ${f(star)}`);
    console.log(`炮打海盜船 three hits — wide ${f(cannon[0])} | upright ${f(cannon[1])}`);
    console.log(`掌舵過礁 20 s — slow / typical / quick: wide ${f(helm[0])} | upright ${f(helm[1])}`);
    const about30 = (x: number) => { expect(x).toBeGreaterThan(20); expect(x).toBeLessThan(40); };
    about30(star[1]); about30(cannon[0][1]); about30(cannon[1][1]);
    // 掌舵過礁 was made harder than that on purpose (the user 2026-12-08: 「過於簡單…剛開始就應該有3個以上礁石 然後越來越多」): with
    // three or more reefs a row this hand clears the wide stage about one time in ten, the upright one about three in ten
    // — never a certainty, never hopeless
    for (const xs of helm) { expect(xs[1]).toBeGreaterThan(3); expect(xs[1]).toBeLessThan(40); }
    // a better hand clears more often
    for (const xs of [star, cannon[0], cannon[1]]) for (let k = 1; k < xs.length; k++) expect(xs[k]).toBeGreaterThan(xs[k - 1]);
    for (const xs of helm) expect(xs[2]).toBeGreaterThan(xs[1]);
  });
});
