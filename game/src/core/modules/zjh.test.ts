import { describe, expect, it } from 'vitest';
import { zjhAi, zjhCompare, zjhHand, zjhMove, zjhMoves, zjhNet, zjhStart, ZJH_ROUNDS } from './zjh';
import { Rng } from '../rng';

// 炸金花 (大富翁城 重做, the user 2026-11-26, docs/rules/19 §15). A card: rank + 13 × suit (rank 0 = 2 … 12 = A).
const c = (r: number, s = 0) => s * 13 + r;

describe('炸金花', () => {
  it('ranks 豹子 > 同花順 > 同花 > 順子 > 對子 > 單張; A-2-3 is the lowest straight; 2-3-5 mixed beats only 豹子', () => {
    expect(zjhHand([c(5), c(5, 1), c(5, 2)]).name).toBe('豹子');
    expect(zjhHand([c(3), c(4), c(5)]).name).toBe('同花順');
    expect(zjhHand([c(1), c(4), c(9)]).name).toBe('同花');
    expect(zjhHand([c(3), c(4, 1), c(5)]).name).toBe('順子');
    expect(zjhHand([c(3), c(3, 1), c(9)]).name).toBe('對子');
    expect(zjhHand([c(12), c(3, 1), c(9)]).name).toBe('單張');
    const order = [[c(5), c(5, 1), c(5, 2)], [c(3), c(4), c(5)], [c(1), c(4), c(9)], [c(3), c(4, 1), c(5)], [c(3), c(3, 1), c(9)], [c(12), c(3, 1), c(9, 2)]];
    for (let i = 0; i + 1 < order.length; i++) expect(zjhCompare(order[i], order[i + 1]), `${i}`).toBe(1);
    expect(zjhCompare([c(12, 1), c(0), c(1, 2)], [c(1), c(2, 1), c(3, 2)])).toBe(-1);      // A-2-3 below 3-4-5
    const t235 = [c(0), c(1, 1), c(3, 2)];
    expect(zjhCompare(t235, [c(12), c(12, 1), c(12, 2)])).toBe(1);                         // 235 beats 豹子
    expect(zjhCompare(t235, [c(5), c(6, 1), c(9, 2)])).toBe(-1);                           // and nothing else
  });

  it('a hand: 悶 follows for half, a raise doubles, a fold loses what is in, three rounds each go to the showdown', () => {
    const s = zjhStart({ guest: [c(12), c(12, 1), c(1)], banker: [c(0), c(2, 1), c(4, 2)] }, 1000);
    // (no 棄牌 before looking: the user 2026-11-26)
    expect(zjhMoves(s)).toEqual(['look', 'call', 'raise']);
    zjhMove(s, 'call');                    // 悶: half
    expect(s.put.guest).toBe(1500);
    zjhMove(s, 'look'); zjhMove(s, 'raise');
    expect([s.unit, s.put.banker]).toEqual([2000, 3000]);
    for (let i = 0; i < ZJH_ROUNDS * 2 && !s.over; i++) zjhMove(s, 'call');
    expect([s.over, s.how, s.winner]).toEqual([true, 'show', 'guest']);
    expect(zjhNet(s)).toBe(s.put.banker);
    const f = zjhStart({ guest: [c(0), c(2, 1), c(4, 2)], banker: [c(12), c(12, 1), c(1)] }, 1000);
    zjhMove(f, 'fold');   // (not looked at: no fold — taken as a call)
    expect(f.over).toBe(false);
    zjhMove(f, 'call');   // the banker
    zjhMove(f, 'look'); zjhMove(f, 'fold');
    expect([f.winner, zjhNet(f)]).toEqual(['banker', -f.put.guest]);
  });

  it('the computer looks, raises a strong hand, gives up a weak one against raises', () => {
    const rng = new Rng(7);
    const strong = zjhStart({ guest: [c(5), c(5, 1), c(5, 2)], banker: [c(0), c(2, 1), c(4, 2)] }, 1000);
    expect(zjhAi(strong, rng)).toBe('look');
    zjhMove(strong, 'look');
    expect(['raise', 'call', 'show']).toContain(zjhAi(strong, rng));
    let folds = 0;
    for (let i = 0; i < 40; i++) {
      const weak = zjhStart({ guest: [c(0), c(2, 1), c(4, 2)], banker: [c(12), c(12, 1), c(1)] }, 1000);
      zjhMove(weak, 'look'); weak.raises = 2;
      if (zjhAi(weak, rng) === 'fold') folds++;
    }
    expect(folds).toBeGreaterThan(30);
  });
});
