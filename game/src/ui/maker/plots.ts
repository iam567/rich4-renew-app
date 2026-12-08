/**
 * 自建地圖's 大型用地 (the user 2026-12-07: 「大型用地…可以讓他們自己選…挑五個」「原版的基礎上加一些賭場小遊戲」): the map's
 * maker picks the five buildings its large plots may carry, out of the original five and 大富翁城's five halls
 * (core/plots.ts PLOT_KINDS). Every game on the map builds only those (GameSettings.plots). They are part of what the
 * map plays (model.ts playHash): changed, it is tried again.
 */
import { PLOT_COUNT, PLOT_KINDS, PLOT_ORIGINAL, plotKinds } from '../../core/plots';
import { audio } from '../audio';
import { plotPic } from '../screens/plot-kind';
import type { MakerMap } from './model';

/** The original's picker strip (Data#517.4), from the game's art bank (main.ts). */
let strip: (() => string | null) | null = null;
export const setPlotStrip = (f: () => string | null) => { strip = f; };

/** The map's five for the game (the original five: undefined). */
export const gamePlots = (m: MakerMap): number[] | undefined => plotKinds(m.plots) ?? undefined;

/** Opens the sheet over `root`; `changed` after every change (the editor saves at once). */
export function plotsSheet(root: HTMLElement, m: MakerMap, changed: () => void) {
  const ov = document.createElement('div');
  ov.className = 'slots-overlay mk-ov';
  ov.innerHTML = `<div class="msg sheet mk-rules mk-plots"><div class="ribbon">大型用地</div>
    <p class="mk-deck-hint">這張地圖的大型用地可以蓋哪些建築：從下面挑 ${PLOT_COUNT} 種。玩家在大型用地上蓋房子時，就從這 ${PLOT_COUNT} 種裡選。</p>
    <div class="mk-plot-count"></div>
    <div class="mk-plot-list"></div>
    <div class="choices"><button class="candy ghost" data-r="orig">恢復原版五種</button><button class="candy yes" data-r="ok">好</button></div></div>`;
  root.append(ov);
  const list = ov.querySelector<HTMLElement>('.mk-plot-list')!, count = ov.querySelector<HTMLElement>('.mk-plot-count')!, ok = ov.querySelector<HTMLButtonElement>('[data-r="ok"]')!;
  // what is ticked while the sheet is open (it may be fewer than five for a moment; the map keeps the last full five)
  let on = new Set<number>(gamePlots(m) ?? PLOT_ORIGINAL);
  const src = strip?.() ?? null;
  const keep = () => {
    if (on.size !== PLOT_COUNT) return;
    const five = plotKinds([...on]);
    if (JSON.stringify(five ?? null) === JSON.stringify(gamePlots(m) ?? null)) return;
    if (five) m.plots = five; else delete m.plots;
    changed();
  };
  const draw = () => {
    const full = on.size >= PLOT_COUNT;
    count.textContent = on.size === PLOT_COUNT ? `已選 ${PLOT_COUNT} 種` : `已選 ${on.size} 種，還要再選 ${PLOT_COUNT - on.size} 種`;
    count.classList.toggle('warn', on.size !== PLOT_COUNT);
    ok.disabled = on.size !== PLOT_COUNT;
    const row = (k: (typeof PLOT_KINDS)[number]) => `<button class="mk-rule mk-plot${on.has(k.type) ? ' on' : ''}${full && !on.has(k.type) ? ' full' : ''}" data-t="${k.type}"><i class="mk-plot-pic fac-pic">${plotPic(k.type, src)}</i><span><b>${k.name}</b><small>${k.rule}</small></span><i class="mk-tog"></i></button>`;
    // two groups: side by side on a wide screen, one under the other on a phone held upright (maker.css)
    list.innerHTML = `<div class="mk-plot-group"><h4>原版</h4>${PLOT_KINDS.filter(k => !k.hall).map(row).join('')}</div><div class="mk-plot-group"><h4>賭場（大富翁城的各館，用現金賭）</h4>${PLOT_KINDS.filter(k => k.hall).map(row).join('')}</div>`;
  };
  draw();
  ov.addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('button');
    if (!b) return;
    if (b.dataset.r === 'ok') { if (on.size !== PLOT_COUNT) { audio.ui('error'); return; } audio.ui('yes'); ov.remove(); return; }
    if (b.dataset.r === 'orig') { on = new Set<number>(PLOT_ORIGINAL); audio.ui('click'); keep(); draw(); return; }
    if (b.dataset.t === undefined) return;
    const t = Number(b.dataset.t);
    if (on.has(t)) on.delete(t);
    else if (on.size >= PLOT_COUNT) { audio.ui('error'); count.classList.add('warn'); count.textContent = `最多 ${PLOT_COUNT} 種：先取消一種再選`; return; }
    else on.add(t);
    audio.ui('click'); keep(); draw();
  });
}
