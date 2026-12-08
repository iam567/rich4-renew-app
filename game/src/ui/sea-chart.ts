/**
 * 盛世起航's chart, the 地圖 window at sea (the user 2026-12-08: 「這個地圖可以放大縮小就好了，然後把所有的港口都標出來，放大以後
 * 港口名字也要顯示出來。然後可以點擊每個港口，下面選擇"目的港"」「港口，海關 應該是在這個地圖頁面裡顯示出來的，其他的可以不顯示」):
 * the sea from above under its clouds, the ports and gates of the seas already open marked on top of them (「沒解鎖的地圖，
 * 不要有標誌」; names once it is zoomed in), the ships'
 * heads; ＋ / －, the wheel or two fingers zoom, a drag moves it. A port tapped is told in the strip below — its sea, its
 * 特產, how far — with 「設為目的港」: the ship then sails straight for it (core/shengshi.ts navWay), its way drawn as a
 * dotted line; 「取消導航」 takes it off again. Setting it is a turn answer (main.ts), so it is offered at the player's
 * own turn menu only.
 */
import { CHARACTERS } from '../core/characters';
import type { Game } from '../core/game';
import { worldSize } from '../core/board';
import type { ShengshiSeaRules } from '../core/shengshi';
import { audio } from './audio';
import type { BoardView } from './board-view';
import type { SpriteBank } from './sprites';

const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`;
const ZOOM_MAX = 5, NAMES_FROM = 1.8;

export interface SeaChartOpts {
  /** The game as the sea half shows it (its board the chart's, its nodes the ships'). */
  game: Game; sea: ShengshiSeaRules; bank: SpriteBank; view: BoardView; ground: CanvasImageSource;
  /** The side of the square chart, in CSS px; the width of the strip when it stands beside the chart (0: under it). */
  size: number; side: number;
  /** Whose 目的港 is shown and set (-1: nobody's — watching). */
  me: number;
  /** It is that player's turn menu: the 目的港 can be set now. */
  canSet: boolean;
  /** 「設為目的港」 (`to` the port's code) or 「取消導航」 ('') pressed. */
  pick: (to: string) => void;
}

export function seaChart(o: SeaChartOpts): HTMLElement {
  const { game: g, sea, size } = o;
  const el = document.createElement('div');
  el.className = `sc${o.side ? ' sc-wide' : ''}`;
  el.style.width = `${size + 6 + (o.side ? o.side + 10 : 0)}px`;   // (the view's white frame)
  const box = document.createElement('div');
  box.className = 'sc-view';
  box.style.width = box.style.height = `${size}px`;
  const canvas = document.createElement('canvas');
  canvas.style.width = canvas.style.height = `${size}px`;
  const zoomBtn = (label: string, by: number) => {
    const b = document.createElement('button');
    b.className = 'sc-zoom';
    b.textContent = label;
    b.onclick = e => { e.stopPropagation(); audio.ui('click'); zoomAt(z * by, size / 2, size / 2); };
    return b;
  };
  const tools = document.createElement('div');
  tools.className = 'sc-tools';
  tools.append(zoomBtn('＋', 1.6), zoomBtn('－', 1 / 1.6));
  box.append(canvas, tools);
  const info = document.createElement('div');
  info.className = 'sc-info';
  el.append(box, info);

  const MAP = worldSize(g.board), K0 = size / MAP;
  const me = o.me >= 0 ? g.players[o.me] : undefined, ship = me ? sea.ship(me) : undefined;
  const marks = sea.chartMarks(me).map(m => { const n = g.node(m.node); return { ...m, x: n?.x ?? 0, y: n?.y ?? 0 }; }).filter(m => m.x || m.y);
  let z = 1, cx = MAP / 2, cy = MAP / 2, sel: (typeof marks)[number] | null = null;
  const heads = CHARACTERS.map(c => { const im = new Image(); const a = o.bank.art('Data', 2, c.id); if (a) im.src = a.src; im.onload = () => draw(); return im; });
  const clamp = () => { const half = MAP / 2 / z; cx = Math.max(half, Math.min(MAP - half, cx)); cy = Math.max(half, Math.min(MAP - half, cy)); };
  const at = (x: number, y: number): [number, number] => [(x - cx) * K0 * z + size / 2, (y - cy) * K0 * z + size / 2];
  /** Zooms to `nz` keeping the chart point under screen point (sx, sy) where it is. */
  function zoomAt(nz: number, sx: number, sy: number) {
    nz = Math.max(1, Math.min(ZOOM_MAX, nz));
    const wx = cx + (sx - size / 2) / (K0 * z), wy = cy + (sy - size / 2) / (K0 * z);
    z = nz;
    cx = wx - (sx - size / 2) / (K0 * z); cy = wy - (sy - size / 2) / (K0 * z);
    clamp(); draw();
  }

  function draw() {
    const dpr = window.devicePixelRatio || 1, px = Math.round(size * dpr);
    if (canvas.width !== px) { canvas.width = px; canvas.height = px; }
    const ctx = canvas.getContext('2d')!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);
    ctx.imageSmoothingQuality = 'high';
    ctx.save();
    ctx.translate(size / 2, size / 2); ctx.scale(K0 * z, K0 * z); ctx.translate(-cx, -cy);
    ctx.drawImage(o.ground, 0, 0, MAP, MAP);
    // the villages somebody heads: the plot in the 村長's colour (the user 2026-12-08: 「地圖上村子被誰佔領了，應該地塊顯示對應的
    // 顏色」), turned to its square like the outline in the ground picture (as the small map marks property, ui/minimap.ts)
    for (const f of g.board.facilities) {
      const who = g.players[(f.heldBy || f.owner || 0) - 1];
      if (!who) continue;
      const own = g.board.nodes.filter(n => n.ref === f.id + 4000);
      if (!own.length) continue;
      const tx = own.reduce((a, n) => a + n.x, 0) / own.length, ty = own.reduce((a, n) => a + n.y, 0) / own.length;
      ctx.save();
      ctx.translate(f.x, f.y); ctx.rotate(Math.atan2(f.y - ty, f.x - tx));
      ctx.fillStyle = hex(CHARACTERS[who.character].color); ctx.globalAlpha = 0.88; ctx.fillRect(-43, -43, 86, 86);
      ctx.globalAlpha = 1; ctx.lineWidth = 1.6 / (K0 * z); ctx.strokeStyle = '#ffffff'; ctx.strokeRect(-43, -43, 86, 86);
      ctx.restore();
    }
    o.view.seaFog?.drawMini(ctx, 1);
    ctx.restore();
    // the way to the 目的港 (or to the port looked at): a dotted line from the ship
    const nav = ship?.nav, to = sel?.kind === 'port' && sel.code !== nav ? sel.code : nav;
    const way = me && to ? sea.navWay(me, me.node, to) : undefined;
    if (me && way) {
      const pts = [me.node, ...way.nodes].map(id => g.node(id)).filter(Boolean).map(n => at(n!.x, n!.y));
      ctx.save();
      ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.setLineDash([2, 6]);
      for (const [w, c] of [[5, 'rgba(60, 20, 0, .55)'], [2.6, to === nav ? '#fff36b' : '#ffffff']] as const) {
        ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        ctx.lineWidth = w; ctx.strokeStyle = c; ctx.stroke();
      }
      ctx.restore();
    }
    // the gates and the ports, over the clouds; their names once it is zoomed in (the 目的港's and the picked one's always)
    const font = getComputedStyle(el).fontFamily || 'sans-serif', taken: [number, number, number, number][] = [];
    const named: { m: (typeof marks)[number]; x: number; y: number; always: boolean }[] = [];
    for (const m of marks) {
      const [x, y] = at(m.x, m.y);
      if (x < -20 || y < -20 || x > size + 20 || y > size + 20) continue;
      const dest = m.kind === 'port' && m.code === nav, picked = m === sel;
      ctx.save();
      if (m.kind === 'gate') {
        ctx.translate(x, y); ctx.rotate(Math.PI / 4);
        ctx.fillStyle = m.shut ? '#6b6258' : '#f5c33b'; ctx.strokeStyle = m.shut ? '#2b2521' : '#7a4a00'; ctx.lineWidth = 1.6;
        ctx.fillRect(-4.5, -4.5, 9, 9); ctx.strokeRect(-4.5, -4.5, 9, 9);
      } else {
        const been = !!ship?.ports.includes(m.code), r = dest ? 6.5 : 4.8;
        ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fillStyle = dest ? '#2dbb48' : been ? '#e0452f' : '#ffffff'; ctx.fill();
        ctx.lineWidth = 1.8; ctx.strokeStyle = dest ? '#0d5c1f' : '#8f1d12'; ctx.stroke();
      }
      ctx.restore();
      if (picked) { ctx.beginPath(); ctx.arc(x, y, 11, 0, Math.PI * 2); ctx.lineWidth = 2.4; ctx.strokeStyle = '#fff36b'; ctx.stroke(); }
      taken.push([x - 7, y - 7, 14, 14]);
      named.push({ m, x, y, always: dest || picked });
    }
    const hits = (b: [number, number, number, number]) => taken.some(t => b[0] < t[0] + t[2] && t[0] < b[0] + b[2] && b[1] < t[1] + t[3] && t[1] < b[1] + b[3]);
    ctx.font = `700 12px ${font}`; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
    for (const n of named.sort((a, b) => Number(b.always) - Number(a.always))) {
      if (!n.always && z < NAMES_FROM) continue;
      const text = n.m.kind === 'port' ? n.m.name : `${n.m.name}${n.m.shut ? '（未解鎖）' : ''}`, w = ctx.measureText(text).width;
      // right of its mark, else left, under, over — the first that covers nothing
      const spots: [number, number][] = [[n.x + 9, n.y], [n.x - 9 - w, n.y], [n.x - w / 2, n.y + 14], [n.x - w / 2, n.y - 14]];
      const spot = spots.find(([x, y]) => x >= 2 && x + w <= size - 2 && !hits([x - 1, y - 7, w + 2, 14])) ?? (n.always ? spots[0] : undefined);
      if (!spot) continue;
      taken.push([spot[0] - 1, spot[1] - 7, w + 2, 14]);
      ctx.lineWidth = 3.4; ctx.strokeStyle = n.m.kind === 'gate' ? 'rgba(60, 35, 0, .9)' : 'rgba(255, 255, 255, .95)'; ctx.strokeText(text, spot[0], spot[1]);
      ctx.fillStyle = n.m.kind === 'gate' ? '#ffe9a8' : n.m.code === nav ? '#0d6b22' : '#5a1a10'; ctx.fillText(text, spot[0], spot[1]);
    }
    // the ships
    for (const p of g.players) {
      if (!p.placed || p.bankrupt) continue;
      const n = g.node(p.node);
      if (!n) continue;
      const [x, y] = at(n.x, n.y), r = p === me ? 10 : 8, col = hex(CHARACTERS[p.character].color);
      ctx.save();
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.closePath();
      ctx.fillStyle = col; ctx.fill(); ctx.clip();
      const im = heads[p.character];
      if (im.complete && im.naturalWidth) ctx.drawImage(im, x - r + 1, y - r + 1, r * 2 - 2, r * 2 - 2);
      ctx.restore();
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.strokeStyle = p === me ? '#ffffff' : col; ctx.lineWidth = 2; ctx.stroke();
    }
  }

  const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
  function tell() {
    const nav = ship?.nav, m = sel;
    const steps = (code: string) => (me ? sea.navWay(me, me.node, code)?.steps : undefined);
    let head = '點一個港口，可以設為目的港', sub = '＋ － 或兩指放大縮小，拖動看別處；放大後顯示港口名字。還沒解鎖的海域不顯示', btn = '', cls = 'yes', to = '', off = '';
    if (m?.kind === 'gate') { head = m.name; sub = m.shut ? '還沒解鎖：到關口辦文書才能通過' : '已經解鎖，可以通過'; }
    else if (m && m.code !== nav) {
      const n = steps(m.code), why = me ? sea.navOff(me, m.code) : '';
      head = `${m.name}港・${m.region}`;
      sub = [`特產：${(sea.goods[m.code] ?? []).join('、')}`, why || (n ? `還有 ${n} 格` : ''), me ? sea.questPort(me, m.code) : ''].filter(Boolean).join('・');
      if (me) { btn = '設為目的港'; to = m.code; off = why ? '去不了' : o.canSet ? '' : '輪到你時才能設定'; }
    } else if (nav) {
      const n = steps(nav);
      head = `目的港：${sea.stationName(sea.at.get(nav)?.[0] ?? 0)}港`;
      sub = `${n ? `還有 ${n} 格・` : ''}${me && sea.questPort(me, nav) ? '行會任務的港口，路過就會問要不要進港' : '剛好停在港口那一格才進港，走過頭會自己掉頭'}`;
      btn = '取消導航'; cls = 'no'; off = o.canSet ? '' : '輪到你時才能取消';
    }
    info.innerHTML = `<div class="sc-text"><b>${esc(head)}</b><span>${esc(sub)}</span></div>${btn ? `<button class="candy ${cls}"${off ? ' disabled' : ''}>${esc(off && off !== '去不了' ? off : btn)}</button>` : ''}`;
    const b = info.querySelector('button');
    if (b) b.onclick = () => { audio.ui('click'); o.pick(to); };
  }

  // a tap picks the mark under it; a drag moves the chart; two fingers (or the wheel) zoom it
  const fingers = new Map<number, { x: number; y: number }>();
  let moved = 0, pinch = 0;
  const local = (e: PointerEvent | WheelEvent): [number, number] => { const r = canvas.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * size, (e.clientY - r.top) / r.height * size]; };
  canvas.addEventListener('pointerdown', e => {
    try { canvas.setPointerCapture(e.pointerId); } catch { /* (no such pointer: a scripted tap) */ }
    const [x, y] = local(e);
    fingers.set(e.pointerId, { x, y });
    if (fingers.size === 1) moved = 0;
    if (fingers.size === 2) { const [a, b] = [...fingers.values()]; pinch = Math.hypot(a.x - b.x, a.y - b.y); moved = 99; }
  });
  canvas.addEventListener('pointermove', e => {
    const f = fingers.get(e.pointerId);
    if (!f) return;
    const [x, y] = local(e), dx = x - f.x, dy = y - f.y;
    f.x = x; f.y = y;
    if (fingers.size === 2) {
      const [a, b] = [...fingers.values()], d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch > 0 && d > 0) zoomAt(z * d / pinch, (a.x + b.x) / 2, (a.y + b.y) / 2);
      pinch = d;
      return;
    }
    moved += Math.abs(dx) + Math.abs(dy);
    if (moved > 6 && z > 1) { cx -= dx / (K0 * z); cy -= dy / (K0 * z); clamp(); draw(); }
  });
  const up = (e: PointerEvent) => {
    const f = fingers.get(e.pointerId);
    fingers.delete(e.pointerId);
    if (!f || fingers.size || moved > 6 || e.type === 'pointercancel') return;
    let best: (typeof marks)[number] | null = null, top = 20;
    for (const m of marks) { const [x, y] = at(m.x, m.y), d = Math.hypot(x - f.x, y - f.y) - (m.kind === 'port' ? 3 : 0); if (d < top) { top = d; best = m; } }
    if (best !== sel) audio.ui('click');
    sel = best;
    draw(); tell();
  };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('wheel', e => { e.preventDefault(); const [x, y] = local(e); zoomAt(z * (e.deltaY < 0 ? 1.25 : 0.8), x, y); }, { passive: false });

  // opened on the ship: a little zoomed in round it when a 目的港 is set far off? No — the whole sea first, as the user knows it
  draw(); tell();
  return el;
}
