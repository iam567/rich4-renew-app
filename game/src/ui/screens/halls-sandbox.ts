/**
 * (dev only: `?play=105&halls=1`) 大富翁城 with every plot built, to try each game (the user 2026-11-26: 「直接給我一塊全部
 * 建築滿的大富翁城 我直接可以每個遊戲都測試 地主隨機分配就行」): the human owns one hall of each of the five games (to
 * play the banker), the computers the other nine (every game among them, to play as the visitor); levels 3–5.
 */
import type { Game } from '../../core/game';
import { HALLS } from '../../core/casino-rules';

export function fillHalls(g: Game) {
  const fs = [...g.board.facilities];
  for (let i = fs.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [fs[i], fs[j]] = [fs[j], fs[i]]; }
  const me = g.players.findIndex(p => p.human);
  const others = g.players.map((_, i) => i).filter(i => i !== me);
  fs.forEach((f, k) => {
    const mine = k < HALLS.length;
    f.owner = (mine ? me : others[k % others.length]) + 1;
    f.type = HALLS[k % HALLS.length];
    f.level = 3 + Math.floor(Math.random() * 3);
  });
}
