/**
 * (dev only: `?play=105&slot=1`) The 拉霸機 straight away, to try it (the user 2026-11-26: 「你不能直接彈出拉霸讓我玩嗎」):
 * the game's own 拉霸機 square (core/casino-rules.ts slotSquare) played as if the human had just landed on it — the
 * console (BET − / +, SPIN, 自動, 離開), the real rules and money (the player is topped up to 500,000 to play with).
 * After 離開 the map stays (a running machine goes on there); a small 「再玩拉霸」 button at the top left opens it again.
 */
import type { Game } from '../../core/game';
import type { Flow } from '../../core/flow';
import { askKey, askScreens, fxScreens, type ScreenContext } from './registry';

type Step = { ask?: boolean; t?: string; kind?: string } & Record<string, unknown>;

export async function slotSandbox(ctx: ScreenContext) {
  const g = ctx.game as Game;
  const rules = g.rules as unknown as { slotSquare?: (g: Game, p: unknown) => Flow };
  const p = g.players.find(q => q.human);
  if (!rules?.slotSquare || !p) return;
  for (;;) {
    if (p.cash < 500000) p.cash = 500000;
    document.querySelector('.slot-sandbox-btn')?.remove();
    const flow = rules.slotSquare(g, p) as unknown as Generator<Step, unknown, unknown>;
    let r = flow.next();
    while (!r.done) {
      const step = r.value;
      let answer: unknown;
      if (step.ask) answer = await askScreens[askKey(step as never)]?.(ctx, step as never);
      else if (step.t === 'fx' && step.kind) await fxScreens[step.kind]?.(ctx, step as never);
      r = flow.next(answer);
    }
    // back on the map until the button is pressed
    await new Promise<void>(res => {
      const btn = document.createElement('button');
      btn.className = 'slot-sandbox-btn';
      btn.textContent = '🎰 再玩拉霸';
      Object.assign(btn.style, { position: 'fixed', left: '10px', top: '60px', zIndex: '50', padding: '8px 14px', borderRadius: '12px', border: '1px solid #fff2bf',
        font: 'inherit', fontSize: '15px', fontWeight: '700', color: '#2a1804', background: 'linear-gradient(#fff1b0, #f1cf73 50%, #c4902c)', boxShadow: '0 3px 0 #6b4510, 0 6px 12px rgba(0,0,0,.45)', cursor: 'pointer' });
      btn.onclick = () => { btn.remove(); res(); };
      document.body.append(btn);
    });
  }
}
