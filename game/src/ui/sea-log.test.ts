import { describe, expect, it } from 'vitest';
import { seaLogLines } from './sea-log';
import type { Game } from '../core/game';
import type { Step } from '../core/types';

// (two seats: 0 a human, 1 a computer; names by character)
const g = { players: [{ character: 0, human: true }, { character: 4, human: false }] } as unknown as Game;
const lines = (s: unknown) => seaLogLines(s as Step, g).map(l => `${l.p}|${l.text}|${l.tone}`);

describe('航海紀要', () => {
  it('a computer\'s trade is its own line (its payment left out: said once); a human\'s is the quiet payment', () => {
    expect(lines({ t: 'say', p: 1, text: '賣出雲錦 2 箱，收 80,000 元（賺 12,000）', quiet: true })).toEqual(['1|賣出雲錦 2 箱，收 80,000 元（賺 12,000）|up']);
    expect(lines({ t: 'say', p: 1, text: '賣出雲錦 2 箱，收 60,000 元（虧 8,000）' })).toEqual(['1|賣出雲錦 2 箱，收 60,000 元（虧 8,000）|down']);
    expect(lines({ t: 'pay', from: -4, to: 1, amount: 80000, reason: '賣雲錦', quiet: true })).toEqual([]);
    expect(lines({ t: 'pay', from: 1, to: -6, amount: 60000, reason: '帆升級' })).toEqual([]);
    expect(lines({ t: 'pay', from: 0, to: -4, amount: 30000, reason: '買湖絲', quiet: true })).toEqual(['0|買湖絲　−30,000|down']);
    expect(lines({ t: 'pay', from: 1, to: -4, amount: 3000, reason: '補給' })).toEqual(['1|補給　−3,000|down']);
  });
  it('money between two ships is told on both; an encounter by its title and what it brought; a mini-game by its result', () => {
    expect(lines({ t: 'pay', from: 1, to: 0, amount: 5000, reason: '村民強賣椰棗' })).toHaveLength(2);
    expect(lines({ t: 'pay', from: -9, to: 1, amount: 2000, reason: '海上奇遇' })).toEqual(['1|海上奇遇（海上）　+2,000|up']);
    expect(lines({ t: 'fx', kind: 'fate', p: 1, data: { head: '夜霧', text: '選了「摸黑前進」\n憑著老舵工的經驗穿出了大霧\n到下一個港口賣貨多賣 20%', tone: 'good' } }))
      .toEqual(['1|遭遇「夜霧」：到下一個港口賣貨多賣 20%|up']);
    expect(lines({ t: 'points', p: 1, amount: 30 })).toEqual(['1|得到 30 點券|up']);
    expect(lines({ t: 'fx', kind: 'ss-game-result', p: 1, data: { how: `${'x'}`, gains: [] } })).toHaveLength(1);
    expect(lines({ t: 'ss-desk', ask: true, p: 0 })).toEqual([]);
    expect(lines({ t: 'say', text: '沒有主人的一句話' })).toEqual([]);
  });
});
