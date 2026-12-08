/**
 * 自建地圖's building picker (core/plots.ts PlotRules.askKind): building on an empty large plot, a free building or 改建卡
 * on a map whose maker chose its five buildings — one row of the five like the original's facility picker (hud.ts
 * 'facility-type'), an original building by its icon of the original's strip (Data#517.4), a hall by its plate
 * (casino-hall.ts), and what the building under the pointer (or held down) does in one line below the row. The question
 * is a `choose` with screen 'plot-kind'; the answer the facility type, -1 cancelled.
 */
import type { Ask } from '../../core/types';
import { HALL_GAME, isHall } from '../../core/casino-rules';
import { askScreens } from './registry';
import { esc } from './place-scene';
import { hallPlate } from './casino';
import { audio } from '../audio';
import './casino-hall.css';

/** The five icons' left edges in the original's strip (hud.ts). */
export const PLOT_ICON_X = [9, 78, 147, 215, 283];
/** A building's picture for a picker's cell: the strip's icon or the hall's plate. */
export const plotPic = (type: number, strip: string | null | undefined): string =>
  isHall(type) ? hallPlate(type, HALL_GAME[type]) : strip ? `<i style="background-image:url('${strip}');--x:${PLOT_ICON_X[type] ?? 9}"></i>` : '';

askScreens['choose:plot-kind'] = (ctx, ask) => new Promise(resolve => {
  const a = ask as Extract<Ask, { t: 'choose' }>;
  const strip = ctx.bank.art('Data', 517, 4)?.src;
  const box = document.createElement('div');
  box.className = 'msg ask fac ch-box pk-box';
  const HINT = '輕點選擇・按住或指著看這種建築做什麼';
  box.innerHTML = `<div class="ribbon">${esc(a.title)}</div><div class="msg-text">${esc(a.text ?? '')}</div>
    <div class="choices facilities">${a.options.map(o => `<button class="candy cell fac-cell ch-hall" data-v="${o.value}"${o.disabled ? ' disabled' : ''}><span class="fac-pic">${plotPic(o.value, strip)}</span><span class="fac-name">${esc(o.label)}</span></button>`).join('')}</div>
    <div class="ch-rule">${HINT}</div>${a.cancellable ? '<div class="choices tiles-cancel"><button class="candy ghost ch-cancel">取消</button></div>' : ''}`;
  const rule = box.querySelector<HTMLElement>('.ch-rule')!;
  const tell = (v: number | null) => {
    const o = v === null ? undefined : a.options.find(x => x.value === v);
    rule.textContent = o?.detail ? `${o.label}：${o.detail}` : HINT;
    rule.classList.toggle('on', !!o?.detail);
  };
  const done = (v: number) => { ctx.close(); resolve(v); };
  box.querySelectorAll<HTMLButtonElement>('.ch-hall').forEach(b => {
    const v = Number(b.dataset.v);
    let held = 0, long = false;
    b.onpointerenter = e => { if (e.pointerType === 'mouse') { tell(v); if (!b.disabled) audio.ui('hover'); } };
    b.onfocus = () => tell(v);
    b.onpointerdown = () => { long = false; held = window.setTimeout(() => { long = true; tell(v); }, 450); };
    b.onpointerup = b.onpointerleave = () => clearTimeout(held);
    b.oncontextmenu = e => e.preventDefault();
    b.onclick = () => { if (long) { long = false; return; } audio.ui('yes'); done(v); };
  });
  box.querySelector<HTMLElement>('.choices.facilities')!.onpointerleave = e => { if (e.pointerType === 'mouse') tell(null); };
  box.querySelector<HTMLButtonElement>('.ch-cancel')?.addEventListener('click', () => { audio.ui('no'); done(-1); });
  ctx.open(box);
});
