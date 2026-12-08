/**
 * 盛世起航's four mini-games at sea (ss-games.ts; docs/rules/38 §八): the parts that are plain arithmetic, apart from the
 * screen so that they can be tested. Lengths are in stage pixels unless a fraction is said.
 */

// ---------------------------------------------------------------- 牽星定位

/** The star's place on its track (0 the top, 1 the foot) `t` seconds in: up and down evenly, one way in `period` / 2. */
export function starAt(t: number, period: number, phase = 0): number {
  const k = ((t / period + phase) % 1 + 1) % 1;
  return k < 0.5 ? k * 2 : 2 - k * 2;
}
/** How near the line counts as dead on (a fraction of the track, either side). */
export const STAR_BULL = 0.05;
/** A sighting's worth 0…1 from how far the star stopped from the line (a fraction of the track): dead on within STAR_BULL, nothing past 30 %. */
export function starWorth(d: number): number {
  const a = Math.abs(d);
  return a <= STAR_BULL ? 1 : Math.max(0, 1 - (a - STAR_BULL) / (0.3 - STAR_BULL));
}
/** What a sighting is called. */
export function starGrade(d: number): 'bull' | 'near' | 'off' | 'far' {
  const a = Math.abs(d);
  return a <= STAR_BULL ? 'bull' : a <= 0.14 ? 'near' : a <= 0.22 ? 'off' : 'far';
}
/** The 點券 for the sightings made (10…100, in tens). */
export function starPoints(worths: number[], tries = 3): number {
  const mean = worths.reduce((a, b) => a + b, 0) / Math.max(1, tries);
  return Math.max(10, Math.min(100, Math.round((10 + 90 * mean) / 10) * 10));
}
/** The seconds the star takes up and down its track, sighting by sighting: harder and harder (the user 2026-12-06). */
export const STAR_PERIODS = [2.4, 1.7, 1.25] as const;
/** The three sightings: quicker each time, the line at another height (fractions of the track; `rand` 0…1). */
export function starRounds(rand: () => number): { period: number; line: number; phase: number }[] {
  return STAR_PERIODS.map(period => ({ period, line: 0.2 + rand() * 0.6, phase: rand() }));
}

// ---------------------------------------------------------------- 掌舵過礁

/** How fast the reefs come down (stage heights a second) and how long between two rows, `t` seconds in (of 20): harder and harder. */
export function helmPace(t: number): { speed: number; gap: number } {
  const k = Math.max(0, Math.min(1, t / 20));
  return { speed: HELM.speed[0] + (HELM.speed[1] - HELM.speed[0]) * k, gap: HELM.gap[0] + (HELM.gap[1] - HELM.gap[0]) * k };
}
/** 掌舵過礁's pace: the reefs' speed and the rows' gap from the start to the 20th second, and when a row may hold more reefs. */
export const HELM = { speed: [0.42, 0.6], gap: [1.05, 0.7], more: [5, 10, 15] } as const;
/**
 * A row of reefs over `lanes` lanes: three or more from the first row, more of them as the run goes on (the user
 * 2026-12-08: 「過於簡單 開始畫面為啥只有一個礁石呢？應該剛開始就應該有3個以上礁石 然後越來越多」; until then one at first) —
 * eight lanes: 3–4, then 4–5, 5–6, and every lane but two; five lanes (upright): 3, then 3–4, and every lane but one.
 * Never closing the lane next to the last row's open one — there is always a way through.
 */
export function helmRow(rand: () => number, t: number, lanes: number, lastOpen: number): { rocks: number[]; open: number } {
  const step = HELM.more.filter(x => t >= x).length;   // 0…3
  const [least, most] = helmCount(step, lanes);
  const n = least + Math.floor(rand() * (most - least + 1));
  // the way through: a lane within one of the last row's
  const open = Math.max(0, Math.min(lanes - 1, lastOpen + Math.floor(rand() * 3) - 1));
  const free = Array.from({ length: lanes }, (_, i) => i).filter(i => i !== open);
  const rocks: number[] = [];
  for (let k = 0; k < n && free.length; k++) rocks.push(free.splice(Math.floor(rand() * free.length), 1)[0]);
  return { rocks: rocks.sort((a, b) => a - b), open };
}
/** How many reefs a row holds at `step` (0…3, by HELM.more) over `lanes` lanes: [the fewest, the most]. */
export function helmCount(step: number, lanes: number): [number, number] {
  const wide = lanes >= 7, cap = Math.max(1, wide ? lanes - 2 : lanes - 1);
  const least = Math.min(cap, wide ? 3 + step : step === 3 ? 4 : 3), most = Math.min(cap, wide ? 4 + step : step === 0 ? 3 : 4);
  return [Math.max(1, least), Math.max(1, most)];
}
/** The sizes of 掌舵過礁 on a stage W × H (upright or not): lanes, the ship, a reef, and how fast the ship can be steered. */
export function helmGeo(W: number, H: number, tall: boolean) {
  const lanes = tall ? 5 : 8, lw = W / lanes, sw = tall ? 150 : 130, rw = lw * (tall ? 0.86 : 0.8);
  return { W, H, lanes, lw, sy: H * (tall ? 0.8 : 0.78), sw, rw, max: W * 0.78, hw: sw * 0.26, hl: sw * 0.5, rr: rw * 0.3, ry: rw * 0.12 };
}
export interface HelmRock { x: number; y: number; r: number; born: number }
/** The reefs of the row due at `t` (set down above the stage), and the lane left open. */
export function helmSpawn(rand: () => number, t: number, g: ReturnType<typeof helmGeo>, lastOpen: number): { rocks: HelmRock[]; open: number } {
  const row = helmRow(rand, t, g.lanes, lastOpen);
  return { open: row.open, rocks: row.rocks.map(lane => ({ x: (lane + 0.5) * g.lw + (rand() - 0.5) * g.lw * 0.2, y: -g.rw * 0.6, r: g.rr, born: t })) };
}
/** The ship at x has run onto one of the reefs. */
export function helmWrecked(x: number, g: ReturnType<typeof helmGeo>, rocks: readonly HelmRock[]): boolean {
  return rocks.some(r => helmHit(x, g.sy, g.hw, g.hl, r.x, r.y + g.ry, r.r));
}
/** The ship (its middle at sx, sy; half-width hw, half-length hl) on a reef (middle rx, ry; radius r): the reef's round foot against the hull's box. */
export function helmHit(sx: number, sy: number, hw: number, hl: number, rx: number, ry: number, r: number): boolean {
  const dx = Math.max(0, Math.abs(sx - rx) - hw), dy = Math.max(0, Math.abs(sy - ry) - hl);
  return dx * dx + dy * dy < r * r;
}
/** The prize for `secs` held out: 1,000 (× the price index) every 2 seconds. */
export function helmPrize(secs: number, index = 1, every = 2, per = 1000): number {
  return Math.floor(Math.max(0, secs) / every) * per * index;
}

// ---------------------------------------------------------------- 炮打海盜船

/** Where a ball fired at `deg` (0 straight ahead, + to the right) from (cx, cy) comes down on the line y = lane. */
export function cannonLand(cx: number, cy: number, lane: number, deg: number): number {
  return cx + Math.tan(deg * Math.PI / 180) * (cy - lane);
}
/** The angle that points the gun at x on the line, kept inside ± max. */
export function cannonAim(cx: number, cy: number, lane: number, x: number, max = 40): number {
  return Math.max(-max, Math.min(max, Math.atan2(x - cx, cy - lane) * 180 / Math.PI));
}
/** The ball comes down on the ship: within `half` of its middle (the hull, a little less than the picture). */
export function cannonHit(land: number, ship: number, half: number): boolean {
  return Math.abs(land - ship) <= half;
}
/** The seconds a ball is in the air. */
export const CANNON_FLY = 1;
/** The hull that counts as a hit: this much of the ship's picture either side of its middle. */
export const CANNON_HULL = 0.31;
/** How wide the pirate ship is drawn (stage pixels): smaller on the upright stage, which is narrower. */
export const cannonShip = (tall: boolean) => (tall ? 220 : 330);
/** The pirate ship's speed for shot `shot` (0…), in stage widths a second: quicker for every shot (the user 2026-12-06: harder and harder). */
export const CANNON_SPEEDS = [[0.18, 0.22], [0.26, 0.32], [0.36, 0.44]] as const;
export function cannonSpeed(shot: number, rand: () => number): number {
  const [lo, hi] = CANNON_SPEEDS[Math.max(0, Math.min(CANNON_SPEEDS.length - 1, shot))];
  return lo + rand() * (hi - lo);
}
/** The pirate ship a moment on: sailing at v, turning at the ends of [lo, hi]. */
export function cannonSail(x: number, v: number, dt: number, lo: number, hi: number): { x: number; v: number } {
  let nx = x + v * dt, nv = v;
  if (nx < lo) { nx = lo + (lo - nx); nv = Math.abs(v); }
  if (nx > hi) { nx = hi - (nx - hi); nv = -Math.abs(v); }
  return { x: Math.max(lo, Math.min(hi, nx)), v: nv };
}

// ---------------------------------------------------------------- 記旗號

/** How many flags round `round` (1…) shows. */
export const flagCount = (round: number, first = 5, step = 2): number => first + (round - 1) * step;
/** The whole string of flags for a game: `rounds` rounds, the first of `first` flags, `step` more each round; never the same flag three times running. */
export function flagString(rand: () => number, rounds = 5, first = 5, kinds = 8, step = 2): number[] {
  const out: number[] = [];
  while (out.length < flagCount(rounds, first, step)) {
    const f = Math.floor(rand() * kinds), n = out.length;
    if (n >= 2 && out[n - 1] === f && out[n - 2] === f) continue;
    out.push(f);
  }
  return out;
}
/** How long a flag is shown, and the pause after it, in round `round` (1…): quicker as the string grows. */
export function flagPace(round: number, rounds = 5): { on: number; off: number } {
  const k = Math.max(0, Math.min(1, (round - 1) / Math.max(1, rounds - 1)));
  return { on: 0.5 - 0.2 * k, off: 0.16 - 0.06 * k };
}
