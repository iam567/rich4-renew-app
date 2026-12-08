/**
 * 盛世起航 · where to sail from a station (core/shengshi.ts SsCourseAsk). The way is picked ON THE MAP (the user
 * 2026-12-08: 「能不能直接點擊地圖選擇路線啊？我感覺選路線用這個按鈕有點多餘呢。直接在地圖上點按方向多好呢？選擇時間5秒鐘，5秒不
 * 選擇。自動找一條路線走」; before that a panel of cards at the foot of the map, whose words ran over on a narrow phone):
 * every way out is a round arrow on the water beside the ship, pointing the way it goes on the screen (the board turned
 * or not), with a small tag — where it leads (a port's name once known, 未知港口, a gate, 🔒 when it is still shut) and how
 * many squares; all the ways are traced on the water, a mouse over an arrow traces its own. One tap on an arrow sails.
 * A small pill counts 5 seconds down: nothing tapped by then and the ship picks a way itself (the answer -1: core
 * autoCourse). Answer: the option's index, or -1.
 */
import { askScreens, onStuck } from './registry';
import { audio } from '../audio';
import { liveViews } from '../board-view';
import type { SsCourseAsk } from '../../core/shengshi';
import './ss-course.css';

const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
/** How long the pick waits before the ship sails by itself. */
export const COURSE_WAIT_MS = 5000;
/** An arrow's distance from the ship on the screen (CSS px): where its lane's second square lies, within these. */
const NEAR = 74, FAR = 118, APART = 62;

let close: (() => void) | null = null;
onStuck(() => close?.());

askScreens['ss-course'] = (ctx, ask) => new Promise(resolve => {
  close?.();
  const a = ask as unknown as SsCourseAsk;
  const view = [...liveViews][0];
  const box = document.createElement('div');
  box.className = 'ssc';
  box.innerHTML = `<div class="ssc-bar"><span>點箭頭選航向</span><b>${Math.ceil(COURSE_WAIT_MS / 1000)}</b><i></i></div>`;
  const count = box.querySelector<HTMLElement>('.ssc-bar b')!;
  box.querySelector<HTMLElement>('.ssc-bar i')!.style.animationDuration = `${COURSE_WAIT_MS}ms`;

  const trace = (only = -1) => {
    if (!view) return;
    view.routeNodes.length = 0; view.markNodes.clear();
    a.options.forEach((o, i) => { if (only < 0 || only === i) { view.routeNodes.push(...o.path.slice(0, -1)); view.markNodes.add(o.to); } });
    ways.forEach((w, i) => w.classList.toggle('lit', i === only));
  };
  let alive = true, raf = 0;
  const timers: ReturnType<typeof setTimeout>[] = [];
  const done = (v: number) => { if (!alive) return; close?.(); resolve(v); };
  close = () => {
    alive = false; cancelAnimationFrame(raf); timers.forEach(clearTimeout);
    if (view) { view.routeNodes.length = 0; view.markNodes.clear(); }
    box.remove(); close = null;
  };

  const ways = a.options.map((o, i) => {
    const b = document.createElement('button');
    b.className = `ssc-way ssc-${o.kind}${o.shut ? ' shut' : ''}${o.known ? '' : ' unknown'}`;
    b.style.animationDelay = `${i * 60}ms`;
    b.innerHTML = `<span class="ssc-arrow"><i></i></span><span class="ssc-tag"><b>${esc(o.name)}${o.shut ? '<em title="未解鎖">🔒</em>' : ''}</b><small>${o.steps} 格</small></span>`;
    b.setAttribute('aria-label', `往${o.dir}：${o.name}，${o.steps} 格`);
    b.onpointerenter = e => { if (e.pointerType === 'mouse') trace(i); };
    b.onpointerleave = e => { if (e.pointerType === 'mouse') trace(); };
    b.onclick = () => { audio.ui('yes'); done(i); };
    box.append(b);
    return b;
  });

  /** Puts every arrow beside the ship where its lane leaves, on the screen as it is now (the map may be dragged or turned meanwhile). */
  const place = () => {
    const W = ctx.area.clientWidth, H = ctx.area.clientHeight;
    let ox = 0, oy = 0, p0 = { x: W / 2, y: H / 2 };
    const at = (id: number) => { const n = view!.game.node(id), q = view!.project(n.x, n.y); return { x: q.x + ox, y: q.y + oy }; };
    if (view) {
      const c = view.canvas.getBoundingClientRect(), s = ctx.area.getBoundingClientRect();
      ox = c.left - s.left; oy = c.top - s.top;
      p0 = at(a.from);
    }
    const spots: { x: number; y: number }[] = [];
    a.options.forEach((o, i) => {
      let dx = 0, dy = -1, far = NEAR;
      if (view) {
        const p1 = at(o.path[Math.min(1, o.path.length - 1)] ?? o.to), d = Math.hypot(p1.x - p0.x, p1.y - p0.y);
        if (d > 1) { dx = (p1.x - p0.x) / d; dy = (p1.y - p0.y) / d; far = Math.max(NEAR, Math.min(FAR, d)); }
      } else { const ang = (i / a.options.length) * Math.PI * 2; dx = Math.sin(ang); dy = -Math.cos(ang); }
      // two lanes leaving nearly the same way: the later arrow stands further out
      let x = 0, y = 0;
      for (let k = 0; k < 4; k++) {
        x = Math.max(50, Math.min(W - 50, p0.x + dx * far)); y = Math.max(76, Math.min(H - 100, p0.y + dy * far));
        if (!spots.some(s => Math.hypot(s.x - x, s.y - y) < APART)) break;
        far += APART;
      }
      spots.push({ x, y });
      const w = ways[i];
      w.style.left = `${x.toFixed(1)}px`; w.style.top = `${y.toFixed(1)}px`;
      w.style.setProperty('--deg', `${(Math.atan2(dy, dx) * 180 / Math.PI + 90).toFixed(1)}deg`);
      w.classList.toggle('up', dy < -0.2);   // (the tag on the far side of the ship)
    });
  };
  const frame = () => { if (!alive) return; place(); raf = requestAnimationFrame(frame); };

  ctx.area.append(box);
  trace();
  frame();
  audio.ui('click');
  // the countdown: its number each second, then the ship sails by itself
  const t0 = Date.now();
  const tick = () => {
    if (!alive) return;
    const left = COURSE_WAIT_MS - (Date.now() - t0);
    if (left <= 0) { done(-1); return; }
    count.textContent = String(Math.ceil(left / 1000));
    timers.push(setTimeout(tick, Math.min(250, left)));
  };
  tick();
});
