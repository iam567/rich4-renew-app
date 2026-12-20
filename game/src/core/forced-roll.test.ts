/**
 * The modifier's dice override (core/forced-roll.ts, ui/modifier.ts) and its mark off the boards.
 */
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parseBoard, type RawMap } from './board';
import { pack } from './date';
import { clearForcedRoll, forcedRoll, forceNextRoll } from './forced-roll';
import { Game } from './game';
import { notRanked } from './ranks';
import { attachLedger, Ledger, ledgerOf } from './stats';
import type { Answer, GameSettings } from './types';

const mapFile = fileURLToPath(new URL('../../../editor/site/assets/map-2.json', import.meta.url));
const have = existsSync(mapFile);
const settings = (traffic: 0 | 1 | 2 = 0): GameSettings => ({
  mapId: 2, players: [0, 4, 9, 11].map((character, i) => ({ character, human: i === 0 })),
  fundIndex: 1, traffic, landLimitIndex: 0, daysLimitIndex: 0, victoryIndex: 0, startDate: pack(2026, 12, 19), seed: 31,
});

/** The first dice roll of seat 0 after forcing it (the other seats are computers and need no answers). */
function firstRoll(traffic: 0 | 1 | 2, force: (p: Game['players'][number]) => void, dice: number): { values: number[]; after: unknown } {
  const g = new Game(settings(traffic), parseBoard(JSON.parse(readFileSync(mapFile, 'utf8')) as RawMap));
  g.animation = false;
  const flow = g.run();
  let answer: Answer = undefined, values: number[] = [], armed = false;
  for (let n = 0; n < 100_000; n++) {
    const r = flow.next(answer);
    answer = undefined;
    if (r.done) break;
    const s = r.value as { t?: string; ask?: boolean; p?: number; options?: { value: number; disabled?: boolean }[] };
    if ('ask' in r.value) {
      if (s.t === 'turn' && s.p === 0) {
        if (!armed) { armed = true; force(g.players[0]); answer = { dice } as Answer; }
        else answer = { action: 'autopilot' } as Answer;
      } else if (s.t === 'turn') answer = { dice: 1 } as Answer;
      else if (s.t === 'yesno') answer = false;
      else if (s.t === 'choose') answer = s.options?.find(o => !o.disabled)?.value ?? 0;
      else if (s.t === 'facility-type') answer = 1;
      continue;
    }
    if (s.t === 'dice' && s.p === 0) { values = (r.value as { values: number[] }).values; break; }
  }
  return { values, after: forcedRoll(g.players[0]) };
}

describe.skipIf(!have)('modifier dice override', () => {
  it('forces the next roll and is used up by it', () => {
    const one = firstRoll(0, p => forceNextRoll(p, [6]), 1);
    expect(one.values).toEqual([6]);
    expect(one.after).toBeUndefined();
    const partial = firstRoll(1, p => forceNextRoll(p, [null, 2]), 2);
    expect(partial.values).toHaveLength(2);
    expect(partial.values[0]).toBeGreaterThanOrEqual(1);
    expect(partial.values[0]).toBeLessThanOrEqual(6);
    expect(partial.values[1]).toBe(2);
  });

  it('clearing leaves the roll random', () => {
    const out = firstRoll(0, p => { forceNextRoll(p, [1]); clearForcedRoll(p); }, 1);
    expect(out.values[0]).toBeGreaterThanOrEqual(1);
    expect(out.values[0]).toBeLessThanOrEqual(6);
    expect(out.after).toBeUndefined();
  });
});

describe.skipIf(!have)('modifier mark', () => {
  it('is saved in the ledger and keeps a won game off the boards', () => {
    const g = new Game(settings(), parseBoard(JSON.parse(readFileSync(mapFile, 'utf8')) as RawMap));
    attachLedger(g.players).modified = true;
    expect(ledgerOf(g.players)!.modified).toBe(true);
    g.players.forEach((p, i) => { p.human = i === 0; p.bankrupt = i !== 0; p.whoPlays = i === 0 ? 1 : 0; });
    expect(notRanked(g, 0)).toBe('modified');
    const back = Ledger.load(JSON.parse(JSON.stringify(g.stats!.save())) as ReturnType<Ledger['save']>, 4);
    expect(back.loaded).toBe(false);
    expect(back.modified).toBe(true);
  });
});
