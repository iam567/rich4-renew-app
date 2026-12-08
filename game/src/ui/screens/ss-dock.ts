/**
 * 盛世起航 · 南京城's 龍江寶船廠 (core/shengshi-voyage.ts; the user 2026-12-04: 「南京城裡面這個船塢的界面…買船出海這個界面」),
 * in the sea counters' look (ss-desk.css: the painting full-bleed, the hostess, cream cards, one big red button).
 *
 * - `ss-dock` (a question): the ship's price, the deposit against it as one bar (the ship comes off the deposit), and two
 *   lines — the cash and the deposit that go aboard (enough), or how much is still missing (short), or how many days
 *   until the yard sells (the first two months). Kept this plain on
 *   purpose (the user 2026-12-04: 「這個樣子比較好一些」「現金夠了，最好也要這種簡潔的方式」). Answer 1 buys the ship
 *   and sails; anything else leaves.
 * - `ss-sail` (an announcement): the first ship of a game — the cutscene, on every screen; the one who sailed — 「揚帆出海」,
 *   what they sail with.
 *
 * Landscape 1600 × 900, upright 900 × 1600; the sheet scrolls, the buttons stay (memory rich4-long-text-sheets).
 */
import { askScreens, fxScreens, onStuck } from './registry';
import { fitOverlay } from './bank';
import { audio } from '../audio';
import { ASSETS } from '../assets';
import { log } from '../log';
import { SS_LAST_FUNDS, type SsDockAsk } from '../../core/shengshi-voyage';
import './ss-desk.css';
import './ss-dock.css';

const BG_ART = `${ASSETS}/maps/remake/maker/sea-bg`;
const HOST_ART = `${ASSETS}/maps/remake/maker/sea-hosts`;
const money = (n: number) => `${Math.round(n).toLocaleString('en-US')}`;
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

let close: (() => void) | null = null;
onStuck(() => close?.());

/** The painting over the plain sky-and-sea (which stays when the picture is missing). */
function paint(scene: HTMLElement, bg: string) {
  const pic = new Image();
  pic.onload = () => { const b = scene.querySelector<HTMLElement>('.ssd-bg-pic'); if (b) b.style.backgroundImage = `url(${pic.src})`; };
  pic.src = `${BG_ART}/${bg}.webp`;
}

askScreens['ss-dock'] = (ctx, ask) => new Promise(resolve => {
  close?.();
  const a = ask as unknown as SsDockAsk, s0 = a.sheet;
  const ov = fitOverlay(ctx.shell, 'ssd-ov', tall => (tall ? [900, 1600] : [1600, 900]), undefined, 0);
  close = () => { ov.close(); close = null; };
  const done = (v: number) => { close?.(); resolve(v); };
  const s = ov.scene;
  s.classList.add('ssd-scene', 'ssd-yard', 'ssk-scene');
  const short = Math.max(0, s0.price - s0.bank);
  const refund = a.lines.filter(l => l.unit === '點券').reduce((n, l) => n + l.amount, 0);
  const bar = `<div class="ssk-bar"><i style="width:${Math.max(3, Math.min(100, Math.round(s0.bank / Math.max(1, s0.price) * 100)))}%"></i><span>存款 ${money(s0.bank)} / ${money(s0.price)}</span></div>`;
  // (the last one in the city: what is missing is given, up to SS_LAST_FUNDS in all)
  const gift = a.forced ? Math.max(0, SS_LAST_FUNDS - s0.cashAfter - s0.bankAfter) : 0;
  // 變賣明細 (the user 2026-12-04: 「還應該有一個房產啊、股票啊折算的一個明細表」): one row on the sheet, the list behind it
  const sold = s0.lotsCash + s0.stocks;
  const detailRow = s0.detail.length ? `
        <div class="ssk-row ssk-more" data-detail role="button"><span class="ssk-what"><b>變賣明細</b><small>房地產 ${s0.lots} 處${s0.stocks ? '、股票' : ''}，賣掉換成現金</small></span><span class="ssk-amt">+${money(sold)}<i>元</i></span><em>›</em></div>` : '';
  const detailHtml = `
        <div class="ssk-hrow"><div class="ssk-h">變賣明細</div><div class="ssk-backtop" data-back role="button">‹ 返回</div></div>
        <div class="ssk-row main"><span class="ssk-what"><b>合計</b><small>買船出海的時候才賣，賣得的現金跟著上船</small></span><span class="ssk-amt">${money(sold)}<i>元</i></span></div>
        ${s0.detail.map(l => `<div class="ssk-row"><span class="ssk-what"><b>${esc(l.label)}</b>${l.note ? `<small>${esc(l.note)}</small>` : ''}</span><span class="ssk-amt">${l.amount < 0 ? '−' : '+'}${money(Math.abs(l.amount))}<i>元</i></span></div>`).join('')}`;
  // enough (the user 2026-12-04: 「現金夠了，最好也要這種簡潔的方式」): the deposit against the price, and what goes
  // aboard — the cash with everything sold, the deposit less the ship (「大額的現金加一定的存款」)
  const sheetHtml = `
        <div class="ssk-h ok">${a.year ? '在城裡滿一年了，朝廷撥船' : a.forced ? '城裡只剩您了，朝廷撥船' : '可以出海了'}</div>
        ${bar}
        <div class="ssk-row main"><span class="ssk-what"><b>帶上船的現金</b></span><span class="ssk-amt">${money(s0.cashAfter + gift)}<i>元</i></span></div>
        <div class="ssk-row main"><span class="ssk-what"><b>買船後剩下的存款</b></span><span class="ssk-amt">${money(s0.bankAfter)}<i>元</i></span></div>
        ${detailRow}
        <div class="ssk-notes">
          <div class="ssk-note">船價從錢莊的存款裡扣，手上的現金不動。</div>
          <div class="ssk-note">城裡的房地產和股票全部賣掉，換成現金帶上船。</div>
          ${refund ? `<div class="ssk-note">帶不上船的卡片和道具折成 ${money(refund)} 點券。</div>` : ''}
          ${s0.aboard.length ? `<div class="ssk-note">帶上船：${esc(s0.aboard.join('、'))}</div>` : ''}
          ${s0.loan ? `<div class="ssk-note warn">欠錢莊的 ${money(s0.loan)} 元跟著上船，到期照樣要還。</div>` : ''}
          <div class="ssk-note">出了海就不再回城裡，第一站是南京港。</div>
        </div>`;
  // before the yard sells (the first hundred days are the city's): how long to wait
  const waitDays = Math.max(0, (a.opens ?? 0) - a.day);
  const earlyHtml = `
        <div class="ssk-h">海船還沒開賣</div>
        <div class="ssk-bar"><i style="width:${Math.max(3, Math.min(100, Math.round(a.day / Math.max(1, a.opens ?? 1) * 100)))}%"></i><span>第 ${Math.max(1, a.day)} 天 / 第 ${a.opens} 天開賣</span></div>
        <div class="ssk-row minus"><span class="ssk-what"><b>還要等</b></span><span class="ssk-amt">${waitDays}<i>天</i></span></div>
        <div class="ssk-row"><span class="ssk-what"><b>錢莊存款</b></span><span class="ssk-amt">${money(s0.bank)}<i>元</i></span></div>
        ${short ? `<div class="ssk-row minus"><span class="ssk-what"><b>買船還差</b><small>趁這段時間把錢存進錢莊</small></span><span class="ssk-amt">${money(short)}<i>元</i></span></div>` : ''}
        <div class="ssk-notes">
          <div class="ssk-note">第 ${a.opens} 天開賣，一艘 ${money(s0.price)} 元；第 100 天起每天漲 2,000 元。</div>
          <div class="ssk-note">船價從錢莊的存款裡扣，手上的現金不動。</div>
          <div class="ssk-note">買了船，城裡的房地產和股票會換成現金帶上船。</div>
        </div>`;
  // short of the price: only how far the deposit is (the ship comes off the deposit — the user 2026-12-04; cash and lots do not count)
  const shortHtml = `
        <div class="ssk-h">存款還不夠</div>
        ${bar}
        <div class="ssk-row"><span class="ssk-what"><b>錢莊存款</b></span><span class="ssk-amt">${money(s0.bank)}<i>元</i></span></div>
        <div class="ssk-row minus"><span class="ssk-what"><b>還差</b></span><span class="ssk-amt">${money(short)}<i>元</i></span></div>
        ${detailRow}
        <div class="ssk-notes">
          <div class="ssk-note">船價從錢莊的存款裡扣，現金要先存進錢莊。</div>
          <div class="ssk-note">${a.falling ? '已經有人出海了，船價每天便宜 1%。' : a.day < 100 ? '第 100 天起，船價每天漲 2,000 元。' : '船價每天漲 2,000 元，越早買越便宜。'}</div>
          <div class="ssk-note">買了船，城裡的房地產和股票會換成現金帶上船。</div>
        </div>`;
  s.innerHTML = `
    <div class="ssd-bg"><div class="ssd-bg-pic"></div></div>
    <div class="ssd-girl"><img class="ssd-host" src="${HOST_ART}/${a.host}.webp" alt="" draggable="false" onerror="this.closest('.ssd-scene').classList.add('nohost')"></div>
    <div class="ssd-say"><div class="ssd-line">${esc(a.say)}</div></div>
    <div class="ssd-top">
      <div class="ssd-title">${esc(a.title)}</div>
      <div class="ssd-res">
        <span class="ssd-pill ssk-day">存款 <b>${money(s0.bank)}</b></span>
        <span class="ssd-pill ssk-day">第 <b>${Math.max(1, a.day)}</b> 天</span>
      </div>
    </div>
    <div class="ssd-panel">
      <div class="ssk-price${a.can ? '' : ' short'}">
        <span class="ssk-ship"></span>
        <span class="ssk-pt"><small>海船一艘</small><b>${money(s0.price)}</b><i>元</i></span>
        <span class="ssk-tag">${a.opens ? `第 ${a.opens} 天開賣` : a.forced ? '朝廷撥船' : a.can ? '存款夠了' : `還差 ${money(short)} 元`}</span>
      </div>
      <div class="ssd-list ssk-list">${a.opens ? earlyHtml : a.can || a.forced ? sheetHtml : shortHtml}</div>
      <div class="ssd-foot"></div>
    </div>`;
  paint(s, a.bg);
  // the sheet and the list behind 變賣明細 take turns in the same scrolling box; the buttons under it stay
  const list = s.querySelector<HTMLElement>('.ssk-list')!, mainHtml = list.innerHTML;
  list.addEventListener('click', e => {
    const t = (e.target as HTMLElement).closest<HTMLElement>('[data-detail], [data-back]');
    if (!t) return;
    audio.ui('yes');
    list.innerHTML = t.hasAttribute('data-detail') ? detailHtml : mainHtml;
    list.scrollTop = 0;
  });
  const foot = s.querySelector<HTMLElement>('.ssd-foot')!;
  const btn = (label: string, v: number, cls = '', note = '') => {
    const b = document.createElement('button');
    b.className = `ssd-btn${cls}`;
    b.innerHTML = `${esc(label)}${note ? `<small>${esc(note)}</small>` : ''}`;
    b.onclick = () => { audio.ui(v ? 'yes' : 'no'); done(v); };
    foot.append(b);
  };
  if (a.forced) btn('揚帆出海', 1);
  else if (a.can) { btn('買船出海', 1, '', `${money(s0.price)} 元`); btn('再等等', 0, ' ghost'); }
  else btn('知道了', 0, ' ghost');
});

const INTRO_ART = `${ASSETS}/maps/remake/maker/sea-intro`;
/**
 * The cutscene is ONE painting now (the user 2026-12-07: 「動畫的話就改成一張圖就得了，沒必要弄那麼多圖了…一張圖迅速給它播完
 * 就行了」): the ship under red sails leaving 南京's walls (sea-intro/2.webp, tools/tycoon-art/sea_intro.py), moving
 * slowly — the scale from → to, the drift and, upright where the picture is wider than the screen, the pan across it;
 * `py`: which part shows where the screen is flatter than the picture (the masts' tops kept). Somebody else's ship: the
 * picture and its line for SHOW_MS, then the game goes on; this screen's own: the card comes over it after CARD_MS.
 */
const SHOT = { s0: 1.04, s1: 1.09, x0: 0.01, x1: -0.01, y0: 0, y1: 0, p0: 0.6, p1: 0.48, py: 0.12 };
const SHOT_PIC = `${INTRO_ART}/2.webp`;
const SHOW_MS = 3000, CARD_MS = 1500, MOVE_MS = 3600, FADE_MS = 450;
/** The picture, or null: no cutscene. */
const preload = () => new Promise<HTMLImageElement | null>(res => {
  const im = new Image();
  im.onload = () => res(im); im.onerror = () => res(null);
  im.src = SHOT_PIC;
  setTimeout(() => res(null), 6000);
});

/**
 * A cutscene that ended the page is not played again on this device (the user 2026-12-07: 「又閃退了」 — twice at the
 * first ship of a game, on an iPhone only, the page gone within a second of this screen; no simulator and no computer
 * shows it). The mark is set before anything of the cutscene is made and taken off when it ends; found still set, the
 * last one never ended: from then on the ship sails without it. Leaving the app in the middle takes the mark off.
 */
const FILM_MARK = 'rich4.ssFilm';
function filmAllowed(): boolean {
  try {
    const v = localStorage.getItem(FILM_MARK);
    if (v === 'playing') { localStorage.setItem(FILM_MARK, 'off'); log('FILM', 'the last cutscene never ended: off on this device', true); }
    return !v;
  } catch { return true; }
}
const filmMark = (on: boolean) => { try { if (on) localStorage.setItem(FILM_MARK, 'playing'); else if (localStorage.getItem(FILM_MARK) === 'playing') localStorage.removeItem(FILM_MARK); } catch { /* no mark */ } };
if (typeof window !== 'undefined') window.addEventListener('pagehide', () => filmMark(false));

/**
 * The painting on the film's canvas at `t` of its move (0–1): covering the frame, panned and drifting as SHOT says.
 * (A canvas the frame's own 900 × 1600 or 1600 × 900, whatever the screen: full-screen layers under a CSS animation
 * each were a great deal of picture memory at three device pixels to one.)
 */
function drawShot(c: CanvasRenderingContext2D, im: HTMLImageElement, t: number, alpha: number, W: number, H: number) {
  const m = SHOT, k = Math.max(W / im.naturalWidth, H / im.naturalHeight), dw = im.naturalWidth * k, dh = im.naturalHeight * k;
  const mix = (a: number, b: number) => a + (b - a) * t, sc = mix(m.s0, m.s1), ox = W * 0.5, oy = H * 0.45;
  c.save();
  c.globalAlpha = alpha;
  c.translate(ox, oy); c.scale(sc, sc); c.translate(mix(m.x0, m.x1) * W - ox, mix(m.y0, m.y1) * H - oy);
  c.drawImage(im, (W - dw) * mix(m.p0, m.p1), (H - dh) * m.py, dw, dh);
  c.restore();
}

/** The cutscene's sound, made on the fly: a low gong as the ship leaves. */
function filmSound() {
  const a = audio.ambience();
  if (!a) return;
  const { ctx, out } = a, t0 = ctx.currentTime + 0.05;
  for (const [f, v, dur] of [[98, 0.5, 2.6], [147.5, 0.22, 2.1], [196.6, 0.16, 1.7], [262, 0.08, 1.3], [331, 0.05, 1]]) {
    const osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = 'sine'; osc.frequency.setValueAtTime(f * 1.012, t0); osc.frequency.exponentialRampToValueAtTime(f, t0 + 0.5);
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(v, t0 + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(out); osc.start(t0); osc.stop(t0 + dur + 0.1);
  }
}

/**
 * A ship leaves 南京. The first of a game (`first`, the user 2026-12-04: 「進入到大航海時代時候再做一個過場動畫」「只有第一個
 * 出海的人有動畫，後面人就沒有動畫了」): the cutscene, on every screen — one painting moving slowly, a line under it, three
 * seconds; a tap or 跳過 ends it. This screen's own player (`own`, by main.ts): the card of what they sail with, over
 * the painting or (no cutscene) over 南京's harbour. Somebody else's later ship: nothing.
 */
fxScreens['ss-sail'] = async (ctx, fx) => {
  const d = (fx.data ?? {}) as { price?: number; funds?: number; deposit?: number; points?: number; gift?: number; forced?: boolean; day?: number; first?: boolean; own?: boolean };
  const card = d.own !== false;
  let pic: HTMLImageElement | null = null;
  if (d.first && filmAllowed()) {
    filmMark(true);
    log('FILM', 'begins', true);
    pic = await preload();
    log('FILM', pic ? 'picture ready' : 'picture missing: no cutscene', true);
    if (!pic) filmMark(false);
  }
  const film = !!pic;
  if (!film && !card) return;
  close?.();
  const ov = fitOverlay(ctx.shell, 'ssd-ov', tall => (tall ? [900, 1600] : [1600, 900]), undefined, 0);
  const s = ov.scene;
  s.classList.add('ssd-scene', 'ssk-scene', 'ssk-sail');
  const name = ctx.game.name(fx.p ?? 0);
  await new Promise<void>(resolve => {
    let timer = 0;
    let frame = 0;
    close = () => { clearTimeout(timer); cancelAnimationFrame(frame); ov.close(); close = null; if (film) { filmMark(false); log('FILM', 'ended', true); } resolve(); };
    const showCard = () => {
      s.insertAdjacentHTML('beforeend', `
    <div class="ssk-card">
      <div class="ssk-big">揚帆出海</div>
      <div class="ssk-sub">${esc(name)}的海船從南京龍江關啟航</div>
      <div class="ssk-facts">
        <span><small>船價</small><b>${money(d.price ?? 0)}</b><i>元</i></span>
        <span class="main"><small>帶上船的現金</small><b>${money(d.funds ?? 0)}</b><i>元</i></span>
        <span class="main"><small>存款</small><b>${money(d.deposit ?? 0)}</b><i>元</i></span>
        ${d.points ? `<span><small>折回點券</small><b>${money(d.points)}</b><i>點</i></span>` : ''}
      </div>
      ${d.gift ? `<div class="ssk-note">朝廷補了 ${money(d.gift)} 元盤纏</div>` : ''}
      <div class="ssk-note">出海跑商，一路闖關，第一個繞回南京的人贏。</div>
      <div class="ssd-foot"><button class="ssd-btn">出發</button></div>
    </div>`);
      audio.ui('yes');
      s.querySelector<HTMLButtonElement>('.ssd-btn')!.onclick = () => { audio.ui('yes'); close?.(); };
    };
    if (!film) {
      s.innerHTML = '<div class="ssd-bg"><div class="ssd-bg-pic"></div></div>';
      paint(s, 'port-NJ');
      showCard();
      return;
    }
    const line = card ? `第 ${d.day ?? ctx.game.daysElapsed} 天，${name}的海船下水了。\n升起紅帆，辭別南京城。` : `${name}第一個出海了。\n誰先繞一圈回到南京，誰就贏。`;
    s.innerHTML = `
    <div class="ssk-film">
      <canvas class="ssk-screen"></canvas>
      <div class="ssk-bar-t"></div><div class="ssk-bar-b"></div>
      <div class="ssk-cap"></div>
      <div class="ssk-skip" role="button">跳過 ›</div>
    </div>`;
    const filmEl = s.querySelector<HTMLElement>('.ssk-film')!, screen = s.querySelector<HTMLCanvasElement>('.ssk-screen')!, cap = s.querySelector<HTMLElement>('.ssk-cap')!;
    const c2d = screen.getContext('2d');
    const since = performance.now();
    let over = false, drawn = 0, frames = 0;
    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      if (!c2d || now - drawn < 30) return;       // 30 a second is plenty for a slow move
      drawn = now;
      const [W, H] = ov.isTall() ? [900, 1600] : [1600, 900];
      if (screen.width !== W || screen.height !== H) { screen.width = W; screen.height = H; }
      const fade = Math.min(1, Math.max(0, now - since) / FADE_MS), moved = Math.min(1, Math.max(0, now - since) / MOVE_MS);
      c2d.fillStyle = '#0b1420'; c2d.fillRect(0, 0, W, H);
      drawShot(c2d, pic!, moved, fade * fade * (3 - 2 * fade), W, H);
      if (++frames === 1 || frames === 30) log('FILM', `frame ${frames}`, true);
      if (moved >= 1) cancelAnimationFrame(frame);   // at rest (the card over it): nothing moves any more
    };
    const end = () => {
      if (over) return;
      over = true; clearTimeout(timer);
      filmEl.classList.add('done');
      if (card) showCard();
      else { filmEl.classList.add('out'); timer = window.setTimeout(() => close?.(), 450); }
    };
    const go = () => end();
    cap.textContent = line; cap.classList.add('on');
    filmSound();
    log('FILM', 'shown, sound started', true);
    timer = window.setTimeout(end, card ? CARD_MS : SHOW_MS);
    frame = requestAnimationFrame(draw);
    filmEl.onclick = go;
    s.querySelector<HTMLElement>('.ssk-skip')!.onclick = e => { e.stopPropagation(); audio.ui('click'); end(); };
  });
};
