/**
 * 盛世起航 · an encounter's choice (core/shengshi.ts SsChoiceAsk; the user 2026-12-06: 「選擇式遭遇是我們的主打玩法」).
 * One cream card over the sea, in the counters' look (ss-desk.css): the event's picture, what the ship met, and one big
 * button a way to take it — what the way costs on the button, a way whose cost is not aboard greyed with why. Under the
 * picture, the ship's 幸運值 (the good ends in a hundred, by its 媽祖像; a plain number, no % — the user 2026-12-06). Nothing closes it but a choice. Answer: the option's index.
 *
 * Landscape 1600 × 900 (picture left, the choice right), upright 900 × 1600 (picture on top).
 */
import { askScreens, onStuck } from './registry';
import { fitOverlay } from './bank';
import { audio } from '../audio';
import { ASSETS } from '../assets';
import type { SsChoiceAsk } from '../../core/shengshi';
import './ss-desk.css';
import './ss-choice.css';

const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

let close: (() => void) | null = null;
onStuck(() => close?.());

askScreens['ss-choice'] = (ctx, ask) => new Promise(resolve => {
  close?.();
  const a = ask as unknown as SsChoiceAsk;
  const ov = fitOverlay(ctx.shell, 'ssd-ov ssx-ov', tall => (tall ? [900, 1600] : [1600, 900]), undefined, 0);
  close = () => { ov.close(); close = null; };
  const s = ov.scene;
  s.classList.add('ssd-scene', 'ssx-scene');
  s.innerHTML = `
    <div class="ssx-card">
      <div class="ssx-left">
        <div class="ssx-pic"><img src="${ASSETS}/maps/remake/events/${esc(a.id)}.webp" alt="" draggable="false" onerror="this.remove()"></div>
        <div class="ssx-luck"><span>幸運值</span><b>${a.luck}</b><i><u style="width:${Math.max(0, Math.min(100, a.luck))}%"></u></i></div>
      </div>
      <div class="ssx-right">
        <div class="ssx-tag">遭遇</div>
        <div class="ssx-title">${esc(a.title)}</div>
        <div class="ssx-text">${esc(a.text)}</div>
        <div class="ssx-ask">您打算怎麼辦？</div>
        <div class="ssx-opts"></div>
      </div>
    </div>`;
  const list = s.querySelector<HTMLElement>('.ssx-opts')!;
  a.options.forEach((o, i) => {
    const b = document.createElement('button');
    b.className = `ssx-opt c${i % 3}${o.off ? ' off' : ''}`;   // (a colour a way: red, blue, green — the user 2026-12-06: 「不要用一樣顏色，沒有區分感」)
    b.disabled = !!o.off;
    b.innerHTML = `<b>${esc(o.label)}</b>${o.off ? `<small class="no">${esc(o.off)}</small>` : o.cost ? `<small>${esc(o.cost)}</small>` : ''}`;
    b.onclick = () => { if (o.off) return; audio.ui('yes'); close?.(); resolve(i); };
    list.append(b);
  });
  audio.ui('click');
});
