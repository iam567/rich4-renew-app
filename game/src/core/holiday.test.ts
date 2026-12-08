import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseBoard, type RawMap } from './board';
import { lunarEve, lunarNewYearEve, pack } from './date';
import { Game } from './game';
import type { GameEvent } from './types';

const mapFile = (id: number) => fileURLToPath(new URL(`../../../editor/site/assets/map-${id}.json`, import.meta.url));

describe('節日送卡 (docs/rules/01 §4.4)', () => {
  it('除夕 is the day before the lunar new year', () => {
    expect(lunarNewYearEve(pack(2027, 2, 6))).toBe(true);   // 2027-02-07 is lunar 1/1
    expect(lunarNewYearEve(pack(2027, 2, 5))).toBe(false);
    expect(lunarNewYearEve(pack(2026, 2, 16))).toBe(true);  // 2026-02-17 is lunar 1/1
  });
  // from 1.4.0 by a table (compat 'lunar-table'): the devices' own calendars do not agree — the same day on every device
  it('除夕 by the table: 2027 on February 5 (the almanac: 春節 February 6), nothing outside 1901–2100', () => {
    expect(lunarEve(pack(2027, 2, 5))).toBe(true);
    expect(lunarEve(pack(2027, 2, 6))).toBe(false);
    expect(lunarEve(pack(2026, 2, 16))).toBe(true);    // 春節 2026-02-17
    expect(lunarEve(pack(2025, 1, 28))).toBe(true);    // 春節 2025-01-29
    expect(lunarEve(pack(2033, 1, 30))).toBe(true);    // 春節 2033-01-31
    expect(lunarEve(pack(2000, 2, 4))).toBe(true);     // 春節 2000-02-05
    expect(lunarEve(pack(2026, 12, 31))).toBe(false);
    expect(lunarEve(pack(2150, 2, 1))).toBe(false);
    let n = 0;
    for (let m = 1; m <= 12; m++) for (let d = 1; d <= 28; d++) if (lunarEve(pack(2028, m, d))) n++;
    expect(n).toBe(1);                                  // one 除夕 a year (2028: January 25)
    expect(lunarEve(pack(2028, 1, 25))).toBe(true);
  });
  it.skipIf(!existsSync(mapFile(2)))('on 12/25 every living player gets a card; not the day before', () => {
    const g = new Game({ mapId: 2, players: [0, 4, 9, 11].map(c => ({ character: c, human: false })), fundIndex: 1, traffic: 0, landLimitIndex: 0, daysLimitIndex: 0, victoryIndex: 0, startDate: pack(2026, 12, 20), seed: 4 },
      parseBoard(JSON.parse(readFileSync(mapFile(2), 'utf8')) as RawMap));
    const flow = g.run();
    let gifts: GameEvent | null = null, dayOfGift = '';
    for (let r = flow.next(), n = 0; !r.done && g.daysElapsed < 8 && n < 300000; r = flow.next(), n++) {
      const e = r.value as GameEvent;
      if ('ask' in e) throw new Error('question');
      if (e.t === 'fx' && e.kind === 'event-result' && (e.data as { src?: string }).src === 'holiday') { gifts = e; dayOfGift = `${(g.date >> 8) & 0xff}/${g.date & 0xff}`; }
    }
    expect(gifts).not.toBeNull();
    expect(dayOfGift).toBe('12/25');
    expect(((gifts as unknown as { data: { lines: unknown[] } }).data.lines).length).toBe(4);
  });
});
