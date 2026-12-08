/**
 * 炸金花 against the banker (大富翁城 重做, the user 2026-11-26: 「把骰子那個改成和莊家玩炸金花…玩三局退出」, docs/rules/19
 * §15): it takes the 骰寶館's place among the halls. A visit is three hands; each hand both put in the ante (the stake),
 * get three cards face down and bet in turn, the visitor first: 看牌 (look, free), 跟注 (match the bet; half while 悶
 * — not looked), 加注 (double the bet, at most three times a hand), 棄牌 (give up what is in), 開牌 (match and show).
 * After three rounds each the hand is shown down. 豹子 > 同花順 > 同花 > 順子 > 對子 > 單張; 2-3-5 of mixed suits
 * beats only 豹子. A tie is a push (both take theirs back).
 *
 * Pure: the deck from the game's random stream, the rules of a hand; who decides (a human, the computer) is the map's.
 */
import type { Rng } from '../rng';

/** A card 0..51: rank = c % 13 (0 = 2 … 12 = A), suit = c / 13. */
const rank = (c: number) => c % 13, suit = (c: number) => Math.floor(c / 13);

export const ZJH_HANDS = 3;
export const ZJH_MAX_RAISES = 3;
/** After this many bets each, the hand is shown down. */
export const ZJH_ROUNDS = 3;
export const ZJH_KINDS = ['單張', '對子', '順子', '同花', '同花順', '豹子'] as const;

export interface ZjhHand { kind: number; name: string; score: number[]; special235: boolean }

/** What three cards make (score compares lexicographically: kind, then ranks). */
export function zjhHand(cards: number[]): ZjhHand {
  const rs = cards.map(rank).sort((a, b) => b - a), ss = cards.map(suit);
  const flush = ss[0] === ss[1] && ss[1] === ss[2];
  const wheel = rs[0] === 12 && rs[1] === 1 && rs[2] === 0;           // A-3-2: the lowest straight
  const straight = (rs[0] - rs[1] === 1 && rs[1] - rs[2] === 1) || wheel;
  const top = wheel ? [1, 0, -1] : rs;
  let kind = 0, score: number[];
  if (rs[0] === rs[2]) { kind = 5; score = [5, rs[0]]; }
  else if (straight && flush) { kind = 4; score = [4, ...top]; }
  else if (flush) { kind = 3; score = [3, ...rs]; }
  else if (straight) { kind = 2; score = [2, ...top]; }
  else if (rs[0] === rs[1] || rs[1] === rs[2]) { kind = 1; const pair = rs[1], kick = rs[0] === rs[1] ? rs[2] : rs[0]; score = [1, pair, kick]; }
  else score = [0, ...rs];
  const special235 = !flush && rs[0] === 3 && rs[1] === 1 && rs[2] === 0;  // 5-3-2 (ranks 3, 1, 0)
  return { kind, name: ZJH_KINDS[kind], score, special235 };
}

/** > 0 when `a` beats `b`, < 0 when it loses, 0 a tie (2-3-5 of mixed suits beats only 豹子). */
export function zjhCompare(a: number[], b: number[]): number {
  const x = zjhHand(a), y = zjhHand(b);
  if (x.special235 && y.kind === 5) return 1;
  if (y.special235 && x.kind === 5) return -1;
  for (let i = 0; i < Math.max(x.score.length, y.score.length); i++) {
    const d = (x.score[i] ?? -1) - (y.score[i] ?? -1);
    if (d) return Math.sign(d);
  }
  return 0;
}

/** Two hands of three: visitor, banker, visitor, banker … */
export function zjhDeal(rng: Rng): { guest: number[]; banker: number[] } {
  const d = Array.from({ length: 52 }, (_, i) => i);
  for (let i = d.length - 1; i > 0; i--) { const j = rng.below(i + 1); [d[i], d[j]] = [d[j], d[i]]; }
  return { guest: [d[0], d[2], d[4]], banker: [d[1], d[3], d[5]] };
}

export type ZjhMove = 'look' | 'call' | 'raise' | 'fold' | 'show';
export type ZjhSide = 'guest' | 'banker';

/** A hand being played. */
export interface ZjhState {
  guest: number[]; banker: number[];
  seen: Record<ZjhSide, boolean>;
  /** What each has put in (the ante included). */
  put: Record<ZjhSide, number>;
  /** The bet to match (a seen player's; a 悶 one pays half). */
  unit: number;
  raises: number;
  /** Bets made by each (the ante not counted). */
  bets: Record<ZjhSide, number>;
  turn: ZjhSide;
  moves: { side: ZjhSide; move: ZjhMove; paid: number }[];
  over: boolean;
  winner?: ZjhSide | 'push';
  how?: 'fold' | 'show';
}

export function zjhStart(cards: { guest: number[]; banker: number[] }, stake: number): ZjhState {
  return { ...cards, seen: { guest: false, banker: false }, put: { guest: stake, banker: stake }, unit: stake, raises: 0, bets: { guest: 0, banker: 0 }, turn: 'guest', moves: [], over: false };
}

/** What a side has to put in to follow now (half while 悶). */
export const zjhCost = (s: ZjhState, side: ZjhSide) => (s.seen[side] ? s.unit : Math.ceil(s.unit / 2 / 100) * 100);

/** The moves open to the side whose turn it is. */
export function zjhMoves(s: ZjhState): ZjhMove[] {
  const side = s.turn, m: ZjhMove[] = [];
  if (!s.seen[side]) m.push('look');
  m.push('call');
  if (s.raises < ZJH_MAX_RAISES) m.push('raise');
  // (棄牌 only once looked at: the user 2026-11-26 「我沒看牌之前不能棄牌…看完牌後才能棄牌」)
  if (s.seen[side]) m.push('fold');
  if (s.bets.guest + s.bets.banker >= 1) m.push('show');
  return m;
}

/** Plays a move of the side whose turn it is (an unknown move: 跟注); the hand may end. */
export function zjhMove(s: ZjhState, move: ZjhMove): void {
  if (s.over) return;
  const side = s.turn, other: ZjhSide = side === 'guest' ? 'banker' : 'guest';
  if (!zjhMoves(s).includes(move)) move = 'call';
  if (move === 'look') { s.seen[side] = true; s.moves.push({ side, move, paid: 0 }); return; }
  if (move === 'fold') { s.moves.push({ side, move, paid: 0 }); s.over = true; s.winner = other; s.how = 'fold'; return; }
  if (move === 'raise') { s.unit *= 2; s.raises++; }
  const paid = zjhCost(s, side);
  s.put[side] += paid; s.bets[side]++;
  s.moves.push({ side, move, paid });
  if (move === 'show' || (s.bets.guest >= ZJH_ROUNDS && s.bets.banker >= ZJH_ROUNDS)) {
    s.over = true; s.how = 'show';
    const c = zjhCompare(s.guest, s.banker);
    s.winner = c > 0 ? 'guest' : c < 0 ? 'banker' : 'push';
    return;
  }
  s.turn = other;
}

/** The visitor's money from a finished hand: the banker's stake when the visitor wins, its own when it loses. */
export const zjhNet = (s: ZjhState) => (s.winner === 'guest' ? s.put.banker : s.winner === 'banker' ? -s.put.guest : 0);

/**
 * The computer's move: it looks first; then strong hands (同花 and up) raise, middling ones (順子, a pair, an A or K
 * high) follow and show down after a round or two, weak ones give up when the bet has been raised — with a little
 * bluff (rng) so a human cannot read it.
 */
export function zjhAi(s: ZjhState, rng: Rng): ZjhMove {
  const side = s.turn, moves = zjhMoves(s);
  if (!s.seen[side]) return 'look';
  const h = zjhHand(s[side]), hi = h.score[1] ?? 0, bluff = rng.below(10) === 0;
  if (h.kind >= 3) return moves.includes('raise') && rng.below(3) ? 'raise' : moves.includes('show') && s.bets[side] >= 2 ? 'show' : 'call';
  if (h.kind >= 1 || hi >= 11) {
    if (s.raises >= 2 && h.kind === 0 && !bluff) return 'fold';
    return moves.includes('show') && s.bets[side] >= 1 + rng.below(2) ? 'show' : 'call';
  }
  if (s.raises > 0 && !bluff) return 'fold';
  return bluff && moves.includes('raise') ? 'raise' : moves.includes('show') && s.bets[side] >= 1 ? 'show' : 'call';
}
