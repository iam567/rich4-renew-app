/**
 * 牛牛 against the banker (大富翁城 重做, the user 2026-11-26: 「牛牛可以把 casino 換了」, docs/rules/19 §15): it takes the
 * 輪盤館's place among the halls. Five cards each; three of them adding up to a multiple of ten make a 牛, the other two
 * (mod 10) its number — 牛一 … 牛九, 牛牛 for 0; no three that do: 無牛. Above 牛牛: 五花牛 (all J Q K), 炸彈 (four of a
 * rank), 五小牛 (all under 5, ten or less together). J Q K count 10, A 1. Equal hands: the highest card (rank, then suit).
 *
 * The visit: both see their first four cards; the visitor picks how many times the stake it plays for (×1 / ×2 / ×3);
 * the banker may then double it; the fifth cards are turned and the winner is paid that times its hand's multiple:
 * 無牛 – 牛六 ×1, 牛七 – 牛九 ×2, 牛牛 ×3, 五花牛 / 炸彈 / 五小牛 ×5.
 *
 * Pure: the deck from the game's random stream, the hands, the computer's choices; who decides is the map's.
 */
import type { Rng } from '../rng';

const rank = (c: number) => c % 13, suit = (c: number) => Math.floor(c / 13);
/** 牛牛's own order of ranks: A low (0 = A, 1 = 2 … 12 = K). The deck's ranks are 0 = 2 … 12 = A. */
const nnRank = (c: number) => (rank(c) + 1) % 13;
const point = (c: number) => Math.min(10, nnRank(c) + 1);

export const NN_NAMES = ['無牛', '牛一', '牛二', '牛三', '牛四', '牛五', '牛六', '牛七', '牛八', '牛九', '牛牛', '五花牛', '炸彈', '五小牛'] as const;
export interface NnHand { level: number; name: string; mult: number; high: number }

/** What five cards make: level 0 無牛, 1–9 牛一…牛九, 10 牛牛, 11 五花牛, 12 炸彈, 13 五小牛. */
export function nnHand(cards: number[]): NnHand {
  const pts = cards.map(point), sum = pts.reduce((a, b) => a + b, 0);
  const high = Math.max(...cards.map(c => nnRank(c) * 4 + suit(c)));
  let level = 0;
  const counts = new Map<number, number>();
  for (const c of cards) counts.set(nnRank(c), (counts.get(nnRank(c)) ?? 0) + 1);
  if (cards.every(c => nnRank(c) < 4) && sum <= 10) level = 13;
  else if ([...counts.values()].some(n => n >= 4)) level = 12;
  else if (cards.every(c => nnRank(c) >= 10)) level = 11;
  else {
    for (let i = 0; i < 5 && !level; i++) for (let j = i + 1; j < 5 && !level; j++) for (let k = j + 1; k < 5; k++) {
      if ((pts[i] + pts[j] + pts[k]) % 10) continue;
      const rest = (sum - pts[i] - pts[j] - pts[k]) % 10;
      level = Math.max(level, rest === 0 ? 10 : rest);
    }
  }
  const mult = level >= 11 ? 5 : level === 10 ? 3 : level >= 7 ? 2 : 1;
  return { level, name: NN_NAMES[level], mult, high };
}

/** > 0 when `a` beats `b` (the level, then the highest card); never a tie (cards differ). */
export function nnCompare(a: number[], b: number[]): number {
  const x = nnHand(a), y = nnHand(b);
  return x.level !== y.level ? Math.sign(x.level - y.level) : Math.sign(x.high - y.high);
}

export function nnDeal(rng: Rng): { guest: number[]; banker: number[] } {
  const d = Array.from({ length: 52 }, (_, i) => i);
  for (let i = d.length - 1; i > 0; i--) { const j = rng.below(i + 1); [d[i], d[j]] = [d[j], d[i]]; }
  return { guest: d.slice(0, 5), banker: d.slice(5, 10) };
}

export const NN_BETS = [1, 2, 3] as const;

/** How good four cards look (the best 牛 any fifth card could still make is not known: a rough 0..1). */
function promise(four: number[]): number {
  const pts = four.map(point);
  // a 牛 already among three of the four, and what the other card leaves; or picture cards
  let best = 0;
  for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) for (let k = j + 1; k < 4; k++) {
    if ((pts[i] + pts[j] + pts[k]) % 10) continue;
    best = Math.max(best, 0.5);
  }
  return best + four.filter(c => nnRank(c) >= 10).length * 0.1;
}

/** The computer as the visitor: ×1 … ×3 by how its four cards look (and a little chance). */
export function nnAiBet(four: number[], rng: Rng): number {
  const p = promise(four) + rng.below(3) * 0.1;
  return p >= 0.7 ? 3 : p >= 0.4 ? 2 : 1;
}
/** The computer as the banker: doubles when its four cards look good. */
export function nnAiDouble(four: number[], rng: Rng): boolean {
  return promise(four) + rng.below(4) * 0.1 >= 0.7;
}

/** The visitor's money: + the stake × bet × double × the winner's multiple when it wins, − that when it loses. */
export function nnNet(guest: number[], banker: number[], stake: number, bet: number, double: boolean): { net: number; winner: 'guest' | 'banker'; mult: number } {
  const c = nnCompare(guest, banker), winner = c > 0 ? 'guest' : 'banker';
  const mult = nnHand(winner === 'guest' ? guest : banker).mult;
  const amount = stake * bet * (double ? 2 : 1) * mult;
  return { net: winner === 'guest' ? amount : -amount, winner, mult };
}
