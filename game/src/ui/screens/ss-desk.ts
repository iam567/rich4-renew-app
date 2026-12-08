/**
 * 盛世起航 · the sea places' counter (core/shengshi.ts SsDeskAsk; the user 2026-12-02: 「港口、海關、造船廠、補給島、學院、
 * 行會的界面和禮儀女孩子的立繪」「買特產的對話框和 UI 都要重繪，所有這些不同的場景下，帶選擇的 UI 都要統一」).
 * One look for every place, the bright red-and-gold one the user chose (2026-12-02, concept B: 「太像上個年代的文字冒險遊戲，
 * 沒有現代遊戲的感覺」 → rich4-redraw-company/nanjing/sea-ui/concept-v1): the place's painting full-bleed, its hostess large
 * at the left, a short white speech bubble, a slim resource bar on top (cash, hold, supplies, 聲望 as icon pills), and the
 * content floating as cream cards — no framed panel — with ONE big red button and a quiet text link under it.
 * Landscape 1600 × 900, upright 900 × 1600. The list scrolls, the buttons stay (memory rich4-long-text-sheets).
 *
 * Answer: { act } a button, { buy, n } / { sell, n } / { supply } a row's trade.
 */
import { askScreens, onStuck } from './registry';
import { fitOverlay } from './bank';
import { audio } from '../audio';
import { ASSETS } from '../assets';
import type { SsDeskAsk, SsDeskAnswer, SsRow } from '../../core/shengshi';
import './ss-desk.css';

const GOODS_ART = `${ASSETS}/maps/remake/maker/goods`;
const BG_ART = `${ASSETS}/maps/remake/maker/sea-bg`;
const HOST_ART = `${ASSETS}/maps/remake/maker/sea-hosts`;
const UI_ART = `${ASSETS}/maps/remake/maker/sea-ui`;
/** The ways out shown as the medallion on the painting. */
const WAY_OUT = ['離港', '離開'];
const FIND_ART = `${ASSETS}/maps/remake/maker/discoveries`;
const money = (n: number) => `${Math.round(n).toLocaleString('en-US')}`;
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const SIDE = { sell: '賣出', buy: '買進', supply: '補給' } as const;

let close: (() => void) | null = null;
type Page = 'sell' | 'buy' | 'supply' | 'prices';
/** The page last open at a port, so a trade comes back to it (not to the menu). */
let lastPage: { title: string; page: Page } | null = null;
/** The place last shown and when: opened again at once (after a trade), it does not make its entrance again. */
let lastShown = { title: '', at: 0 };
const coin = '<i class="ssd-coin"></i>';
/** The 道具店's tile last traded: the counter opens again on it. */
let shopPick = { title: '', mine: false, kind: '', id: 0 };
onStuck(() => close?.());

askScreens['ss-desk'] = (ctx, ask) => new Promise(resolve => {
  close?.();
  const a = ask as unknown as SsDeskAsk;
  const ov = fitOverlay(ctx.shell, 'ssd-ov', tall => (tall ? [900, 1600] : [1600, 900]), undefined, 0);
  close = () => { ov.close(); close = null; };
  const done = (v: SsDeskAnswer) => { lastShown.at = performance.now(); close?.(); resolve(v); };
  const s = ov.scene;
  s.classList.add('ssd-scene', `ssd-${a.kind}`);
  if (lastShown.title === a.title && performance.now() - lastShown.at < 4000) s.classList.add('again');
  const seen = () => { lastShown = { title: a.title, at: performance.now() }; };
  seen();
  s.innerHTML = `
    <div class="ssd-bg"><div class="ssd-bg-pic"></div></div>
    <div class="ssd-girl"><img class="ssd-host" src="${HOST_ART}/${a.host}.webp" alt="" draggable="false" onerror="this.closest('.ssd-scene').classList.add('nohost')"></div>
    <div class="ssd-say"><div class="ssd-line">${esc(a.say)}</div></div>
    <div class="ssd-top">
      <div class="ssd-title">${esc(a.title)}</div>
      <div class="ssd-res">${a.shop ? `
        <span class="ssd-pill sss-pts"><i class="ssd-i ssd-i-pts"></i><b>${a.shop.points}</b><small>點券</small></span>` : `
        <span class="ssd-pill"><i class="ssd-i ssd-i-cash"></i><b>${money(a.cash)}</b></span>
        <span class="ssd-pill"><i class="ssd-i ssd-i-hold"></i><b>${a.used}</b><small>/${a.hold}</small></span>
        <span class="ssd-pill"><i class="ssd-i ssd-i-sup"></i><b>${a.supplies}</b></span>
        <span class="ssd-pill"><i class="ssd-i ssd-i-rep"></i><b>${a.rep}</b></span>`}
      </div>
    </div>
    <div class="ssd-panel">
      <div class="ssd-list"></div>
      <div class="ssd-foot"></div>
    </div>`;
  // the place's painting over the plain sky-and-sea (which stays when it is missing)
  const pic = new Image();
  pic.onload = () => { const b = s.querySelector<HTMLElement>('.ssd-bg-pic'); if (b) b.style.backgroundImage = `url(${pic.src})`; };
  pic.src = `${BG_ART}/${a.bg}.webp`;
  const list = s.querySelector<HTMLElement>('.ssd-list')!, foot = s.querySelector<HTMLElement>('.ssd-foot')!;
  // a trade done at a port: the port's menu again, not the page the trade was made on (the user 2026-12-07: 「買完東西之後，
  // 應該直接跳到港口的主界面，而不是要讓我再按一次返回鍵」)
  const answer = (v: SsDeskAnswer) => { audio.ui('yes'); if (a.kind === 'port') lastPage = null; done(v); };
  // the way out — 離港, 離開 — is no button of the foot (the user 2026-12-08: 「底部的離港按鈕做的太不顯眼了…放到上半部分畫面的
  // 右下角。稍微大一點 醒目一點」「包括行會 造船廠等商店 都可以把離港按鈕放在圖片右下角」): the anchor medallion with its name on
  // a red tag, on the painting's bottom right — right above the cards, at their right end. (A way out
  // that is an answer — 不請, 不坐，離開, 先不建 — stays with the button it answers.) It says 出航 at every place (the user
  // 2026-12-08: 「不要寫離開 全圖統一寫出航」).
  const actions = () => {
    s.querySelector('.ssd-out')?.remove();
    for (const b of a.actions) {
      if (b.value === 0 && WAY_OUT.includes(b.label) && !b.disabled) {
        const out = document.createElement('button');
        out.className = 'ssd-out';
        out.innerHTML = `<img src="${UI_ART}/icon-leave.webp" alt="" draggable="false" onerror="this.style.visibility='hidden'"><b>出航</b>`;
        out.setAttribute('aria-label', b.label);
        out.onclick = () => { audio.ui('no'); done({ act: 0 }); };
        foot.parentElement!.prepend(out);
        continue;
      }
      const btn = document.createElement('button');
      btn.className = `ssd-btn${b.value === 0 ? ' ghost' : ''}${b.soft ? ' ssd-fill' : ''}`;
      btn.disabled = !!b.disabled;
      btn.innerHTML = `${b.icon ? `<img class="ssd-btn-ico" src="${UI_ART}/icon-${b.icon}.webp" alt="" draggable="false" onerror="this.remove()">` : ''}${esc(b.label)}${b.note ? `<small>${esc(b.note)}</small>` : ''}`;
      if (b.icon) btn.classList.add('ssd-has-ico');
      btn.onclick = () => { audio.ui(b.value ? 'yes' : 'no'); done({ act: b.value }); };
      // a 行會's 提交任務: which quest first (the user 2026-12-07: 「可以選擇提交哪個任務」), then the 行會 looks at it
      if (a.kind === 'guild' && b.value === 3) { btn.classList.add('ssd-submit'); btn.onclick = () => { audio.ui('click'); submitPick(); }; }
      foot.append(btn);
    }
  };
  /** A quest's picture: the good of its boxes, a sealed letter, a scroll and spyglass. */
  const ico = (c: NonNullable<SsDeskAsk['quests']>[number]) => ((c.kind === 'cargo' || c.kind === 'haul') && c.img >= 0 ? `${GOODS_ART}/${c.img}.webp` : `${UI_ART}/icon-${c.kind === 'letter' ? 'quest' : 'report'}.webp`);
  /** A window over the 行會: the quests in hand, each with its picture (the user 2026-12-07: 「前面加上圖標 每個任務前面」), one to be picked (handed in, or given up for a new one). */
  const questPick = (title: string, note: (c: NonNullable<SsDeskAsk['quests']>[number]) => string, pick: (i: number) => void) => {
    const mine = (a.quests ?? []).filter(c => c.tag === '手上的任務');
    const w = document.createElement('div');
    w.className = 'ssd-done ssd-pick';
    w.innerHTML = `<div class="ssd-done-card"><div class="ssd-done-t">${esc(title)}</div>
      ${mine.map((c, i) => `<button class="ssd-pick-q${c.ready ? ' ready' : ''}" data-i="${i}"><img src="${ico(c)}" alt="" draggable="false"><span><b>${esc(c.title)}</b><small>${esc(note(c))}</small></span></button>`).join('')}
      <button class="ssd-btn ghost ssd-done-ok">取消</button></div>`;
    w.onclick = e => {
      const q = (e.target as HTMLElement).closest<HTMLElement>('.ssd-pick-q');
      if (q) { pick(Number(q.dataset.i)); return; }
      if (e.target === w || (e.target as HTMLElement).closest('.ssd-done-ok')) { audio.ui('no'); w.remove(); }
    };
    s.append(w);
  };
  const submitPick = () => questPick('提交哪一個任務？', c => `${c.progress ?? ''}・還剩 ${c.days} 天`, i => answer({ submit: i }));
  const sells = a.rows.filter(r => r.side === 'sell'), buys = a.rows.filter(r => r.side === 'buy'), sup = a.rows.filter(r => r.side === 'supply');
  // a port: two levels (the user 2026-12-02: 「做個二級菜單吧，全部一級落在一起有點太雜亂了」) — the menu, then one page of it
  /**
   * A page of rows: each its slider only (from 0), ONE button at the foot does them all (the user 2026-12-02: 「滑塊離買進按鈕
   * 太近，很容易誤觸…買進按鈕放一個在最底下，滑動條選貨，最後集中一個按鈕買進，賣出也是一樣」); buying, the total
   * kept within the cash and the free hold.
   */
  const picker = (rows: SsRow[], side: 'buy' | 'sell' | 'supply', onTotal?: (boxes: number) => void) => {
    const picked = new Map<string, number>();
    const sum = document.createElement('div');
    sum.className = 'ssd-sum';
    const go = document.createElement('button');
    go.className = `ssd-btn ssd-go-all ssd-${side}-all`;
    const update = () => {
      let boxes = 0, money_ = 0;
      for (const r of rows) { const k = picked.get(r.key) ?? 0; boxes += k; money_ += k * r.price; }
      const free = a.hold - a.used;
      const over = side !== 'sell' && (money_ > a.cash ? '錢不夠' : boxes > free ? '貨倉放不下' : '');
      sum.innerHTML = boxes ? `合計 <b>${boxes}</b> ${side === 'supply' ? '格' : '箱'}　${coin}<b>${money(money_)}</b>${over ? `　<em>${over}</em>` : ''}` : `拖動滑條選${side === 'supply' ? '格數' : '箱數'}`;
      go.disabled = !boxes || !!over;
      go.innerHTML = `${SIDE[side]}${boxes ? `<small>${money(money_)}</small>` : ''}`;
      onTotal?.(boxes);
    };
    // a good's story, told in ONE strip under the list (the user 2026-12-02: 「全點開說明的話又擠沒了，應該說明放在下面集中顯示」)
    const story = document.createElement('div');
    story.className = 'ssd-story';
    story.hidden = true;
    let told = '';
    const tell = (r: SsRow, el: HTMLElement) => {
      list.querySelectorAll('.ssd-row.open').forEach(x => x.classList.remove('open'));
      if (told === r.key || !r.about) { told = ''; story.hidden = true; return; }
      told = r.key; el.classList.add('open');
      story.innerHTML = `<b>${esc(r.key)}</b>${esc(r.about)}`;
      story.hidden = false;
    };
    for (const r of rows) list.append(row(r, (rr, k) => { picked.set(rr.key, k); update(); }, tell));
    go.onclick = () => {
      const pick = Object.fromEntries([...picked].filter(([, k]) => k > 0));
      if (!Object.keys(pick).length) return;
      answer(side === 'buy' ? { buyMany: pick } : side === 'sell' ? { sellMany: pick } : { supply: pick['補給'] ?? 0 });
    };
    update();
    foot.before(story, sum);
    foot.append(go);
  };
  /**
   * The supplies page (the user 2026-12-02: 「補給界面顯得有點太空了」): the hold drawn slot by slot (goods, supplies, empty;
   * what the slider adds lights up), the row, what supplies are for, and 補滿.
   */
  const supplyPage = () => {
    const grid = document.createElement('div');
    grid.className = 'ssd-hold';
    const draw = (adding: number) => {
      const cells: string[] = [];
      for (const c of a.cargo) for (let i = 0; i < c.n; i++) cells.push(`<i class="g"><img src="${GOODS_ART}/${c.img}.webp" alt="" draggable="false" title="${esc(c.name)}"></i>`);
      // (a supply on board, tapped: sold back, one a tap — the user 2026-12-06: 「點一個賣一個」)
      for (let i = 0; i < a.supplies; i++) cells.push(`<i class="s${a.supplyBack ? ' back' : ''}"${a.supplyBack ? ' role="button" data-back-sup' : ''}><img src="${UI_ART}/icon-supply.webp" alt="" draggable="false">${a.supplyBack ? '<em>賣</em>' : ''}</i>`);
      for (let i = 0; i < adding; i++) cells.push(`<i class="s new"><img src="${UI_ART}/icon-supply.webp" alt="" draggable="false"></i>`);
      while (cells.length < a.hold) cells.push('<i class="e"></i>');
      grid.innerHTML = `<div class="ssd-hold-head">貨倉 ${a.used + adding} / ${a.hold}</div><div class="ssd-hold-cells">${cells.join('')}</div>`;
    };
    list.append(grid);
    if (a.supplyBack) grid.addEventListener('click', e => { if ((e.target as HTMLElement).closest('[data-back-sup]')) answer({ unsupply: 1 }); });
    picker(sup, 'supply', draw);
    const tip = document.createElement('div');
    tip.className = 'ssd-tip';
    tip.innerHTML = '遇到風暴、觸礁這些海難，先扣一份補給；船上沒有補給，就要丟貨了。宴請沿岸的村民也要用補給。<br>建議船上至少留 2～3 格。' + (a.supplyBack && a.supplies ? `<br>點貨倉裡的補給可以賣回去，一份 ${money(a.supplyBack)} 元。` : '');
    list.append(tip);
    const full = sup[0]?.max ?? 0;
    if (full > 0) {
      const btn = document.createElement('button');
      btn.className = 'ssd-btn ssd-fill';
      btn.innerHTML = `補滿<small>${full} 格</small>`;
      btn.onclick = () => { const r = list.querySelector<HTMLInputElement>('.ssd-supply .ssd-range'); if (r) { r.value = String(full); r.dispatchEvent(new Event('input')); } };
      foot.prepend(btn);
    }
  };
  /**
   * A gate (the user 2026-12-06: 「上面那塊空白地方太大了…達到的話、不達到的話，這些數據都在上面這一段標出來」): the pass
   * as a head card, then one card for each condition — what is asked, what the ship has, a green 達到 or a red 還差.
   */
  const checksPage = () => {
    const c = a.checks!, all = c.items.every(x => x.ok);
    const icon = (k: string) => (k === 'cash' ? '<i class="ssd-i ssd-i-cash ssg-i"></i>' : k === 'rep' ? '<i class="ssd-i ssd-i-rep ssg-i"></i>'
      : `<img class="ssd-ico" src="${UI_ART}/icon-${k === 'goods' ? 'hold' : 'sail'}.webp" alt="" draggable="false">`);
    list.classList.add('ssg-list');
    list.insertAdjacentHTML('beforeend', `<div class="ssg-head${all ? ' ok' : ''}"><img src="${UI_ART}/icon-pass.webp" alt="" draggable="false">
      <div><b>${esc(c.head)}</b><small>${esc(c.sub)}</small></div><em>${all ? '可以通過' : '還不能通過'}</em></div>`);
    for (const x of c.items) list.insertAdjacentHTML('beforeend', `<div class="ssd-row ssg-row ${x.ok ? 'ok' : 'no'}">${icon(x.icon)}
      <div class="ssd-info"><div class="ssg-need">${esc(x.label)}${x.need ? `<b>${esc(x.need)}</b>` : ''}</div>
        <div class="ssg-have">${esc(x.have)}</div>${x.note ? `<div class="ssg-note">${esc(x.note)}</div>` : ''}</div>
      <div class="ssg-mark"><i>${x.ok ? '✓' : '✗'}</i><b>${x.ok ? '達到' : esc(x.lack)}</b></div></div>`);
  };
  /** The yard (造船廠): each upgrade its card — now → next, the price, one button (one level a press). */
  const upgradePage = () => {
    for (const r of a.rows) {
      const el = document.createElement('div');
      el.className = `ssd-row ssd-up${r.max ? '' : ' off'}`;
      el.innerHTML = `<img class="ssd-ico" src="${UI_ART}/icon-${r.icon}.webp" alt="" draggable="false">
        <div class="ssd-info"><div class="ssd-name">${esc(r.name ?? r.key)}<span class="ssd-lv">${'★'.repeat(r.have)}${'☆'.repeat(3 - r.have)}</span></div>
          <div class="ssd-price">${esc(r.now ?? '')}${r.next ? ` <span class="ssd-arrow">→</span> <b>${esc(r.next)}</b>` : ''}</div>
          <div class="ssd-note">${esc(r.about ?? '')}</div></div>
        <div class="ssd-act">${r.next ? `<div class="ssd-n">${coin}${money(r.price)}</div>` : ''}${r.max ? '<button class="ssd-go">升級</button>' : `<div class="ssd-off">${esc(r.off ?? '')}</div>`}</div>`;
      const go = el.querySelector<HTMLButtonElement>('.ssd-go');
      if (go) go.onclick = () => answer({ upgrade: r.key as 'hold' | 'sail' | 'mazu' });
      list.append(el);
    }
  };
  /**
   * The 行會 (the user 2026-12-02: 「每個任務標籤卡不要顯示這麼多字，三個選項下面放一個說明框，選一個集中展示說明，下面一個總的
   * 接受任務按鈕和不接按鈕」): three small cards side by side — the one picked lit — the picked one told in full below, then
   * 接受任務 and the place's own button. The quest in hand a strip on top.
   */
  const questPage = () => {
    // up to three in hand (the user 2026-12-07: 「可以同時接三個任務，多於三個任務再替換其中一個」): a chip each on one row —
    // green when it can be handed in — then the board; with three in hand the button asks which one goes
    const cards = a.quests ?? [], mine = cards.filter(c => c.tag === '手上的任務'), offers = cards.filter(c => c.tag !== '手上的任務');
    const max = a.questsMax ?? 3, full = mine.length >= max;
    // (運貨: the 行會's boxes carried to a port; 採購: boxes bought and handed in — the user 2026-12-08)
    const kindName = (k: string) => (k === 'letter' ? '送信' : k === 'haul' ? '運貨' : k === 'cargo' ? '採購' : '找發現物');
    if (mine.length) list.insertAdjacentHTML('beforeend', `<div class="ssq-hand"><span class="ssq-hand-n">手上 ${mine.length}/${max}</span>${mine.map(c => `<span class="ssq-chip${c.ready ? ' ready' : ''}"><b>${esc(c.short ?? c.title)}</b><small>${c.ready ? '可提交' : `剩 ${c.days} 天`}</small></span>`).join('')}</div>`);
    if (!offers.length) { list.insertAdjacentHTML('beforeend', '<div class="ssd-empty">這個行會的委託都接下了。</div>'); return; }
    const row = document.createElement('div');
    row.className = 'ssq-cards';
    const detail = document.createElement('div');
    detail.className = 'ssq-detail';
    let pick = 0;
    const show = () => {
      const c = offers[pick];
      row.querySelectorAll('.ssq-card').forEach((el, i) => el.classList.toggle('lit', i === pick));
      detail.innerHTML = `<div class="ssq-dt"><span class="ssd-qk ssd-qk-${c.kind}">${kindName(c.kind)}</span>${esc(c.title)}<span class="ssd-lv">${'★'.repeat(c.star)}${'☆'.repeat(3 - c.star)}</span></div>
        <div class="ssq-dl"><span>${coin}<b>${money(c.reward)}</b></span><span><i class="ssd-i ssd-i-rep"></i><b>+${c.rep}</b></span><span>期限 <b>${c.days}</b> 天</span></div>
        <div class="ssq-dh">${esc(c.how)}${c.off ? `<em>${esc(c.off)}</em>` : ''}</div>`;
      go.innerHTML = full ? '換一個接' : '接受任務';
    };
    offers.forEach((c, i) => {
      const el = document.createElement('button');
      el.className = 'ssq-card';
      el.dataset.star = String(c.star);
      el.innerHTML = `<span class="ssd-lv">${'★'.repeat(c.star)}</span><img src="${ico(c)}" alt="" draggable="false">
        <span class="ssd-qk ssd-qk-${c.kind}">${kindName(c.kind)}</span><b>${esc(c.title)}</b><small>${coin}${money(c.reward)}</small>`;
      el.onclick = () => { audio.ui('click'); pick = i; show(); };
      row.append(el);
    });
    const go = document.createElement('button');
    go.className = 'ssd-btn ssd-take';
    go.onclick = () => {
      if (!full) { answer({ take: pick }); return; }
      audio.ui('click');
      questPick(`換掉哪一個？`, c => `放棄，聲望 -${c.rep}`, i => answer({ take: pick, drop: i }));
    };
    list.append(row, detail);
    foot.append(go);
    show();
  };
  /**
   * The 學院: the 發現物 aboard as cards by grade (D green, C blue, B purple, A gold, S red), the picked one told in full
   * below — its 科普, what the 學院 gives, what a 行會 would give instead — then 報告 for the one, or all of them.
   */
  const findsPage = () => {
    const finds = a.finds ?? [];
    // whom they go to: the 學院 (聲望), a 行會 (money) — or nobody: a village only shows what was just found
    const to = a.findsTo ?? 'academy', toName = to === 'guild' ? '交給行會' : '報告給學院';
    const max = a.findsMax ?? 12, full = finds.length >= max;
    if (to !== 'show') list.insertAdjacentHTML('beforeend', `<div class="ssf-head"><span class="${full ? 'full' : ''}">船上未報告 <b>${finds.length}</b> / ${max} 件${full ? '　滿了' : ''}</span><span>已報告 <b>${a.reported ?? 0}</b> 件</span></div>`);
    if (!finds.length) { list.insertAdjacentHTML('beforeend', '<div class="ssd-empty">沿岸的村莊（地圖上兩個小黃點旁有村子的地方）停下來宴請村民，就有機會找到發現物。</div>'); return; }
    const grid = document.createElement('div');
    // by how many: one a wide card in the middle, two side by side, up to six in threes, more in fours (twelve on a page)
    grid.className = `ssf-cards ssf-n-${finds.length === 1 ? 'one' : finds.length === 2 ? 'two' : finds.length <= 6 ? 'few' : 'many'}`;
    if (finds.length > 12) list.classList.add('more');
    const detail = document.createElement('div');
    detail.className = 'ssf-detail';
    const go = document.createElement('button');
    go.className = 'ssd-btn ssd-report';
    let pick = 0;
    const show = () => {
      const f = finds[pick];
      grid.querySelectorAll('.ssf-card').forEach((el, i) => el.classList.toggle('lit', i === pick));
      detail.innerHTML = `<div class="ssf-dt"><span class="ssf-g ssf-g-${f.grade}">${f.grade}</span><b>${esc(f.name)}</b><span class="ssd-cls">${esc(f.kind)}</span><span class="ssf-reg">${esc(f.region)}</span></div>
        <div class="ssf-about">${esc(f.about)}</div>
        ${to === 'show' ? '' : `<div class="ssf-pay"><span class="on">${toName}　${to === 'guild' ? `${coin}<b>${money(f.cash)}</b>　<i class="ssd-i ssd-i-rep"></i><b>+${f.rep}</b>` : `<i class="ssd-i ssd-i-rep"></i><b>+${f.rep}</b>　${coin}<b>${money(f.cash)}</b>`}</span>${f.quest ? '<span class="ssf-quest">任務要的就是它，賞金另算</span>' : ''}</div>`}`;
      go.innerHTML = to === 'guild' ? `交給行會<small>${money(f.cash)}</small>` : `報告給學院<small>聲望 +${f.rep}</small>`;
    };
    finds.forEach((f, i) => {
      const el = document.createElement('button');
      el.className = `ssf-card ssf-${f.grade}`;
      el.innerHTML = `<span class="ssf-g ssf-g-${f.grade}">${f.grade}</span>${f.quest ? '<em class="ssf-q">任務</em>' : ''}<img src="${FIND_ART}/${f.id}.webp" alt="" draggable="false" onerror="this.style.visibility='hidden'"><b>${esc(f.name)}</b><small>${esc(f.kind)}・${esc(f.region)}</small>`;
      el.onclick = () => { audio.ui('click'); pick = i; show(); };
      grid.append(el);
    });
    go.onclick = () => answer({ report: finds[pick].id });
    list.append(grid);
    foot.before(detail);
    if (to === 'show') { grid.classList.add('ssf-shown'); s.classList.add('ssf-reveal'); show(); reveal(s, grid, finds[0].grade); return; }
    foot.append(go);
    if (finds.length >= 2 && to === 'academy') {
      const all = document.createElement('button');
      all.className = 'ssd-btn ssd-fill';
      all.innerHTML = `全部報告<small>${finds.length} 件</small>`;
      all.onclick = () => answer({ reportAll: true });
      foot.append(all);
    }
    show();
  };
  /**
   * A 錢莊 (the user 2026-12-06: the sea's own look, not the original bank's): the cash in hand and the deposit as two big
   * cards with ONE slider between them — how much to keep in hand, the rest is the deposit — and, with a loan, a second
   * slider for what to pay back (it comes off the deposit first). One button does it.
   */
  const bankPage = () => {
    const b = a.bank!;
    list.classList.add('ssb-list');
    const total0 = b.cash + b.bank;
    let repay = 0, keep = b.cash, touched = false;
    const stops = (max: number) => { const step = Math.max(100, 10 ** Math.max(0, Math.floor(Math.log10(Math.max(1, max) / 60)))); return { step, n: Math.ceil(max / step) }; };
    const at = (k: number, max: number) => { const s = stops(max); return k >= s.n ? max : k * s.step; };
    const quick = (k: string, label: string) => `<button class="ssb-q" data-k="${k}">${label}</button>`;   // (by its key: the words on screen may be shown in 简体)
    list.innerHTML = `
      <div class="ssb-cards">
        <div class="ssb-card ssb-cash"><i class="ssd-i ssd-i-cash"></i><small>手上的現金</small><b></b><em>買貨用；遇上海盜會被搶</em></div>
        <div class="ssb-card ssb-dep"><img src="${UI_ART}/icon-bank.webp" alt="" draggable="false"><small>錢莊存款</small><b></b><em>搶不走；付錢不夠時自動扣</em></div>
      </div>
      <div class="ssd-row ssb-row">
        <div class="ssb-h"><b>手上留多少現金</b><span>${quick('in', '全部存入')}${quick('half', '各一半')}${quick('out', '全部取出')}</span></div>
        <input class="ssd-range ssb-keep" type="range" min="0" step="1" value="0">
        <div class="ssb-ends"><span>全部存進錢莊</span><span>全部帶在身上</span></div>
      </div>
      ${b.loan ? `<div class="ssd-row ssb-row ssb-loan">
        <div class="ssb-h"><b>還貸款</b><span>${quick('none', '不還')}${quick('all', '還清')}</span></div>
        <div class="ssb-due">還欠 <b>${money(b.loan)}</b> 元，${b.days > 0 ? `<b>${b.days}</b> 天後到期` : '今天到期'}。到期自動從存款、現金裡扣，不夠就要賤賣船上的貨。</div>
        <input class="ssd-range ssb-repay" type="range" min="0" step="1" value="0">
        <div class="ssb-ends"><span>這次還 <b class="ssb-rn">0</b> 元</span><span>海上的錢莊不放新貸款</span></div>
      </div>` : ''}`;
    const cashB = list.querySelector<HTMLElement>('.ssb-cash b')!, depB = list.querySelector<HTMLElement>('.ssb-dep b')!;
    const keepR = list.querySelector<HTMLInputElement>('.ssb-keep')!, repayR = list.querySelector<HTMLInputElement>('.ssb-repay');
    const go = document.createElement('button');
    go.className = 'ssd-btn ssb-go';
    const paint = (r: HTMLInputElement) => r.style.setProperty('--p', `${(Number(r.value) / Math.max(1, Number(r.max))) * 100}%`);
    const update = (from?: 'keep' | 'repay') => {
      const total = total0 - repay;
      // what the repayment leaves in hand (it comes off the deposit first); until the player moves the split, that stays
      const natural = b.cash - Math.max(0, repay - b.bank);
      if (!touched) keep = natural;
      keep = Math.max(0, Math.min(keep, total));
      if (!b.canWithdraw) keep = Math.min(keep, natural);
      const s = stops(total);
      keepR.max = String(s.n);
      if (from !== 'keep') keepR.value = String(keep >= total ? s.n : Math.round(keep / s.step));
      paint(keepR);
      if (repayR) { paint(repayR); list.querySelector<HTMLElement>('.ssb-rn')!.textContent = money(repay); }
      const dep = total - keep, dc = keep - b.cash, dd = dep - b.bank;
      const delta = (d: number) => (d ? `<span class="${d > 0 ? 'up' : 'down'}">${d > 0 ? '+' : '−'}${money(Math.abs(d))}</span>` : '');
      cashB.innerHTML = `${money(keep)}${delta(dc)}`;
      depB.innerHTML = `${money(dep)}${delta(dd)}`;
      const moved = keep - natural;
      const what = [repay ? `還款 ${money(repay)}` : '', moved > 0 ? `取出 ${money(moved)}` : moved < 0 ? `存入 ${money(-moved)}` : ''].filter(Boolean).join('・');
      go.disabled = !what;
      go.innerHTML = `辦理${what ? `<small>${what}</small>` : ''}`;
    };
    keepR.oninput = () => { touched = true; keep = at(Number(keepR.value), total0 - repay); if (!b.canWithdraw) keep = Math.min(keep, b.cash - Math.max(0, repay - b.bank)); update(b.canWithdraw ? 'keep' : undefined); };
    if (repayR) {
      const max = Math.min(b.loan, total0), s = stops(max);
      repayR.max = String(s.n);
      repayR.oninput = () => { repay = at(Number(repayR.value), max); update('repay'); };
    }
    list.querySelectorAll<HTMLButtonElement>('.ssb-q').forEach(q => {
      q.onclick = () => {
        audio.ui('click');
        const t = q.dataset.k;
        if (t === 'none' || t === 'all') { repay = t === 'all' ? Math.min(b.loan, total0) : 0; if (repayR) repayR.value = t === 'all' ? repayR.max : '0'; update('repay'); return; }
        touched = true;
        const total = total0 - repay;
        keep = t === 'in' ? 0 : t === 'out' ? total : Math.round(total / 2);
        update();
      };
    });
    go.onclick = () => answer({ bank: { cash: keep, repay } });
    foot.append(go);
    if (!b.canWithdraw) foot.insertAdjacentHTML('beforebegin', '<div class="ssd-notice">現在不能提款，只能存入</div>');
    update();
  };
  /**
   * A 道具店 (the user 2026-12-06: the sea's own look; 「不要讓我往下滑頁，一頁就能顯示完…還要讓別人知道這個卡片是幹什麼用的」): the
   * shelf and what the ship holds as small picture tiles, all on one page — smaller tiles when there are many — and ONE
   * strip under them for the tile tapped: its name, what it does at sea, its 點券 and the button (換 / 賣, 90 % back).
   * A trade answers at once and the counter opens again on the same tile.
   */
  const shopPage = () => {
    const sh = a.shop!;
    list.classList.add('sss-list');
    type It = (typeof sh.shelf)[number];
    const pic = (it: It) => (it.kind === 'card' ? ctx.bank.art('Data', 570 + it.id) : ctx.bank.art('Panel', 11, it.id + 1))?.src ?? '';
    const all: { it: It; mine: boolean; i: number; el: HTMLButtonElement }[] = [];
    // (the user 2026-12-06) the shelf: twelve picture tiles in two rows of six, one a card or a tool, no 「×2」 badges; what the
    // ship holds: words only, one chip each. Nothing scrolls — fit() makes the pictures as big as the page allows.
    const grid = (items: It[], mine: boolean, title: string, sub: string, none: string) => {
      list.insertAdjacentHTML('beforeend', `<div class="sss-h"><b>${title}</b><small>${sub}</small></div>`);
      const g = document.createElement('div');
      g.className = `sss-grid${mine ? ' sss-own' : ''}${mine && items.length > 10 ? ' many' : ''}`;
      if (!mine) g.style.setProperty('--cols', String(Math.max(4, Math.ceil(items.length / 2))));
      items.forEach((it, i) => {
        const el = document.createElement('button');
        el.className = `${mine ? 'sss-chip' : 'sss-tile'} sss-${it.kind}${it.off ? ' off' : ''}`;
        el.innerHTML = `${mine ? '' : `<img src="${pic(it)}" alt="" draggable="false" onerror="this.style.visibility='hidden'">`}<b>${esc(it.name)}</b><span><i class="ssd-i ssd-i-pts"></i>${mine ? '+' : ''}${it.price}</span>`;
        el.onclick = () => { audio.ui('click'); show(all.findIndex(x => x.el === el)); };
        g.append(el);
        all.push({ it, mine, i, el });
      });
      if (!items.length) g.insertAdjacentHTML('beforeend', `<div class="sss-none">${none}</div>`);
      list.append(g);
    };
    grid(sh.shelf, false, '貨架', '點一下看用途', '貨架空了，下一家店再看看。');
    grid(sh.own, true, '船上的卡片和道具', '賣回店裡九折', '船上還沒有卡片和道具。');
    const detail = document.createElement('div');
    detail.className = 'sss-detail';
    foot.before(detail);
    const show = (k: number) => {
      const x = all[k];
      all.forEach((y, j) => y.el.classList.toggle('lit', j === k));
      if (!x) { detail.innerHTML = '<div class="sss-about"><span>點券在海上的點券格、遭遇和任務裡拿。</span></div>'; return; }
      shopPick = { title: a.title, mine: x.mine, kind: x.it.kind, id: x.it.id };
      const left = x.mine ? '船上的' : '貨架上的';
      detail.innerHTML = `<img src="${pic(x.it)}" alt="" draggable="false" onerror="this.style.visibility='hidden'">
        <div class="sss-about"><b>${esc(x.it.name)}<small>${left}</small></b><span>${esc(x.it.use)}</span></div>
        <button class="ssd-btn sss-go${x.mine ? ' ssd-fill' : ''}"${x.it.off ? ' disabled' : ''}>${x.it.off ? esc(x.it.off) : `${x.mine ? '賣' : '換'}<small><i class="ssd-i ssd-i-pts"></i>${x.mine ? '+' : ''}${x.it.price}</small>`}</button>`;
      detail.querySelector<HTMLButtonElement>('.sss-go')!.onclick = () => answer(x.mine ? { shopSell: x.i } : { shopBuy: x.i });
    };
    // the tile of the last trade again (it may have moved between the shelf and the ship's), else the first that can be had
    const same = (m: boolean) => all.findIndex(x => x.mine === m && x.it.kind === shopPick.kind && x.it.id === shopPick.id);
    const again = shopPick.title === a.title ? (same(shopPick.mine) >= 0 ? same(shopPick.mine) : same(!shopPick.mine)) : -1;
    const first = all.findIndex(x => !x.it.off);
    show(again >= 0 ? again : first >= 0 ? first : 0);
    // the pictures as tall as fits without scrolling: from the biggest down, the names dropped when it gets tight
    // (measured by layout boxes — the tiles slide in, and a sliding box would count as overflow)
    const fit = () => {
      const panel = list.parentElement, kids = [...list.children] as HTMLElement[];
      if (!list.isConnected || !panel || !kids.length) return;
      let room = panel.clientHeight - 16;   // (the list's own padding)
      for (const x of [...panel.children] as HTMLElement[]) if (x !== list) { const c = getComputedStyle(x); room -= x.offsetHeight + parseFloat(c.marginTop) + parseFloat(c.marginBottom); }
      const last = kids[kids.length - 1];
      const tall = () => last.offsetTop + last.offsetHeight + parseFloat(getComputedStyle(last).marginBottom) - kids[0].offsetTop;
      const wide = Math.min(...all.filter(x => !x.mine).map(x => x.el.clientWidth).filter(w => w > 0), 999);   // (a picture is .8 as wide as tall, and stays inside its tile)
      for (let pic = Math.min(s.classList.contains('tall') ? 120 : 124, Math.floor((wide - 10) / .8 / 4) * 4); pic >= 36; pic -= 4) {
        list.style.setProperty('--pic', `${pic}px`);
        list.classList.toggle('small', pic < 60);
        if (tall() <= room) break;
      }
    };
    fit(); requestAnimationFrame(fit);
    if (list.parentElement && typeof ResizeObserver !== 'undefined') new ResizeObserver(fit).observe(list.parentElement);   // (the window turned or resized)
  };
  if (a.kind === 'port') {
    const pages: { key: Page; label: string; sub: string; img: number; render: () => void }[] = [
      { key: 'sell', label: '賣出', sub: sells.length ? `船上 ${sells.length} 種貨` : '船上沒有貨', img: sells[0]?.img ?? -2, render: () => {
        if (!sells.length) list.insertAdjacentHTML('beforeend', '<div class="ssd-empty">船上沒有貨。買了貨運到收價高的港口，就能在這裡賣出。</div>');
        // (全部賣出 leaves the boxes the quests in hand ask for)
        const left = (r: typeof sells[number]) => Math.max(0, r.max - (r.keep ?? 0));
        const ok = sells.filter(r => left(r) > 0);
        if (ok.length >= 2) {
          const btn = document.createElement('button');
          btn.className = 'ssd-btn ssd-sellall';
          btn.innerHTML = `全部賣出<small>${money(ok.reduce((t, r) => t + left(r) * r.price, 0))}</small>`;
          btn.onclick = () => answer({ sellAll: true });
          foot.append(btn);
        }
        picker(sells, 'sell');
      } },
      { key: 'buy', label: '買進', sub: buys.map(r => r.key).join('、') || '本港沒有貨賣', img: buys[0]?.img ?? -2, render: () => picker(buys, 'buy') },
      { key: 'supply', label: '補給', sub: `船上 ${a.supplies} 格`, img: -1, render: () => supplyPage() },
      { key: 'prices', label: '收購價', sub: `${a.buys?.length ?? 0} 種特產${a.news?.length ? `・塘報 ${a.news.length} 條` : ''}`, img: -3, render: () => {
        // the 塘報 in force (they move these prices), then what this port pays — each good with the port that makes it (the
        // user 2026-12-08), what a quest in hand asks for first
        list.insertAdjacentHTML('beforeend', `<div class="ssd-news"><div class="ssd-news-h">塘報<small>${a.news?.length ? '現在生效的消息，價錢已經算進去了' : '現在沒有生效的消息。停在海上的塘報格就會收到一條'}</small></div>${(a.news ?? []).map(n =>
          `<div class="ssd-nw"><b>${esc(n.head)}</b><span>${esc(n.note)}</span><em>還剩 ${n.days} 天</em></div>`).join('')}</div>`);
        list.insertAdjacentHTML('beforeend', `<div class="ssd-buys-grid">${(a.buys ?? []).map(b =>
          `<div class="ssd-pl${b.quest ? ' quest' : ''}"><img src="${GOODS_ART}/${b.img}.webp" alt="" draggable="false"><span>${esc(b.name)}${b.quest ? `<i>任務要 ${b.quest} 箱</i>` : ''}</span>${coin}<b>${money(b.price)}</b><small>${b.own ? '本港特產' : `${esc(b.from)}港・${esc(b.sea)}`}</small></div>`).join('')}</div>`);
      } },
    ];
    const open = (key: Page | null) => {
      lastPage = key ? { title: a.title, page: key } : null;
      list.innerHTML = ''; foot.innerHTML = '';
      s.querySelectorAll('.ssd-sum, .ssd-story').forEach(x => x.remove());
      if (!key) {
        const menu = document.createElement('div');
        menu.className = 'ssd-menu';
        for (const pg of pages) {
          const b = document.createElement('button');
          b.className = `ssd-menu-btn ssd-m-${pg.key}`;
          const pic = `<img src="${UI_ART}/icon-${pg.key}.webp" alt="" draggable="false" onerror="this.style.visibility='hidden'">`;
          b.innerHTML = `${pic}<span><b>${pg.label}</b><small>${esc(pg.sub)}</small></span>`;
          b.onclick = () => { audio.ui('click'); open(pg.key); };
          menu.append(b);
        }
        list.append(menu);
      } else {
        const pg = pages.find(x => x.key === key)!;
        const back = document.createElement('button');
        back.className = 'ssd-back';
        back.innerHTML = `<span class="ssd-back-go"><i></i>返回</span><b>${pg.label}</b>`;
        back.onclick = () => { audio.ui('click'); open(null); };
        list.append(back);
        pg.render();
      }
      // 離港 on the port's own menu only (the user 2026-12-07: 「在買進賣出和補給的頁面裡 不要有離港的按鈕 離港只在港口主界面顯示」,
      // 「收購頁面也不要有離港按鈕」): a page has 返回
      if (!key) actions();
    };
    open(lastPage?.title === a.title ? lastPage.page : null);
  } else {
    if (a.quests?.length) questPage();
    else if (a.bank) bankPage();
    else if (a.shop) shopPage();
    else if (a.checks) checksPage();
    else if (a.finds) findsPage();
    else if (!a.rows.length) list.classList.add('empty');
    else if (a.rows.every(r => r.side === 'supply')) supplyPage();
    else if (a.rows.every(r => r.side === 'upgrade')) upgradePage();
    else picker(a.rows, a.rows[0].side as 'buy' | 'sell' | 'supply');
    // a village: the villagers' mood as a coloured tag, green the warmest to red the coldest (the user 2026-12-03)
    const mood = a.mood ? `<span class="ssd-mood-l">${a.note ? '・' : ''}村民態度</span><b class="ssd-mood m${a.mood[1]}">${esc(a.mood[0])}</b>` : '';
    // big news first (chosen 村長: the user 2026-12-08, 「應該做的很明顯」), the small line under it
    if (a.banner) foot.insertAdjacentHTML('beforebegin', `<div class="ssd-banner"><b>${esc(a.banner.title)}</b><span>${esc(a.banner.sub)}</span></div>`);
    if (a.note || mood) foot.insertAdjacentHTML('beforebegin', `<div class="ssd-notice">${esc(a.note ?? '')}${mood}</div>`);
    actions();
  }
  // what was just done here (the yard's upgrade), told in a window over the page — the place closes with it (the user
  // 2026-12-07: 「就在船廠畫面裡彈窗就行」「升級完自動退出」)
  if (a.done) {
    const w = document.createElement('div');
    w.className = `ssd-done${a.done.bad ? ' bad' : ''}`;
    w.innerHTML = `<div class="ssd-done-card"><div class="ssd-done-t">${esc(a.done.title)}</div>${a.done.lines.map(l => `<div class="ssd-done-l">${esc(l)}</div>`).join('')}
      <button class="ssd-btn ssd-done-ok">好</button></div>`;
    w.onclick = () => { audio.ui('yes'); done({ act: 0 }); };
    s.append(w);
    audio.ui(a.done.bad ? 'no' : 'yes');
    return;
  }
  audio.ui('click');
});

/**
 * A 發現物 just found (the user 2026-12-03: 「然後有個發現特效和音效啥的」): the card bursts in with a flash, rays turn
 * behind the picture, sparks fly out from it, a 新發現 ribbon drops on its top edge and the grade is stamped — more sparks
 * for a better find — to a rising run of bells.
 */
function reveal(scene: HTMLElement, grid: HTMLElement, grade: string) {
  const card = grid.querySelector<HTMLElement>('.ssf-card'), panel = scene.querySelector<HTMLElement>('.ssd-panel');
  if (!card || !panel) return;
  card.insertAdjacentHTML('afterbegin', '<i class="ssf-rays"></i>');
  card.insertAdjacentHTML('beforeend', '<i class="ssf-flash"></i>');
  // the ribbon on the card's top edge: in the grid itself, so it stays there when the screen is turned
  grid.insertAdjacentHTML('beforeend', '<em class="ssf-new">新發現！</em>');
  const rank = Math.max(0, 'DCBAS'.indexOf(grade));
  // the sparks on a layer of the panel (the list scrolls: they may not stretch it)
  const layer = document.createElement('div');
  layer.className = 'ssf-fx';
  panel.append(layer);
  requestAnimationFrame(() => {
    const k = scene.getBoundingClientRect().width / (scene.offsetWidth || 1) || 1;
    const c = card.getBoundingClientRect(), o = panel.getBoundingClientRect();
    const cx = (c.left + c.width / 2 - o.left) / k, cy = (c.top + c.height / 2 - o.top) / k;
    const n = 14 + rank * 4;
    for (let i = 0; i < n; i++) {
      const ang = (i + Math.random() * 0.8) / n * Math.PI * 2, far = 230 + Math.random() * 230;
      const sp = document.createElement('i');
      sp.className = 'ssf-spark';
      sp.style.cssText = `left:${cx}px;top:${cy - 20}px;--x:${(Math.cos(ang) * far).toFixed(0)}px;--y:${(Math.sin(ang) * far * 0.7).toFixed(0)}px;--s:${(0.6 + Math.random() * 0.9).toFixed(2)};--d:${(0.45 + Math.random() * 0.35).toFixed(2)}s`;
      layer.append(sp);
    }
  });
  findSound(rank);
}

/** The find's jingle, made on the fly: a rising pentatonic run of bells (longer for a better find), a bright chord held. */
function findSound(rank: number) {
  const a = audio.ambience();
  if (!a) return;
  const { ctx, out } = a, t0 = ctx.currentTime + 0.35;
  const bell = (f: number, t: number, dur: number, vol: number) => {
    for (const [mul, v] of [[1, vol], [2, vol * 0.35], [3.01, vol * 0.12]]) {
      const osc = ctx.createOscillator(), g = ctx.createGain();
      osc.type = 'sine'; osc.frequency.value = f * mul;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(v, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur / mul);
      osc.connect(g).connect(out);
      osc.start(t); osc.stop(t + dur / mul + 0.05);
    }
  };
  const scale = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.51, 1567.98];
  const run = scale.slice(0, 5 + rank);
  run.forEach((f, i) => bell(f, t0 + i * 0.07, 0.55, 0.13));
  const end = t0 + run.length * 0.07 + 0.02, topNote = run[run.length - 1];
  for (const f of [topNote / 2, topNote * 0.75, topNote, topNote * 1.5]) bell(f, end, 1.6, 0.1);
}

/**
 * A selling price's colour by what it gains on what the goods cost (the user 2026-12-07: 「賺的越多，這個綠色越深，賺的越少，
 * 綠色越淺，然後紅色也是賠的越多，紅色越深…一進去知道哪個商品賠了，哪個商品賺了」): green from a light one (just over the
 * cost) to the deepest at double the cost, red from a light one to the deepest at half the cost; goods that cost
 * nothing are all gain.
 */
export function gainTone(price: number, cost?: number): string {
  const g = cost ? (price - cost) / cost : 1;
  if (!g) return '#6b5a48';
  const [from, to] = g > 0 ? [[104, 190, 112], [8, 92, 38]] : [[236, 138, 126], [150, 14, 10]];
  const t = Math.min(1, g > 0 ? g : -g * 2);
  return `rgb(${from.map((c, i) => Math.round(c + (to[i] - c) * t)).join(', ')})`;
}

function row(r: SsRow, onPick: (r: SsRow, n: number) => void, onStory: (r: SsRow, el: HTMLElement) => void): HTMLElement {
  const el = document.createElement('div');
  el.className = `ssd-row ssd-${r.side}${r.max ? '' : ' off'}`;
  const pic = `<img class="ssd-ico" src="${r.img >= 0 ? `${GOODS_ART}/${r.img}.webp` : `${UI_ART}/icon-supply.webp`}" alt="" draggable="false">`;
  const priceLine = r.side === 'sell'
    ? `${coin}<b style="color:${gainTone(r.price, r.avg)}">${money(r.price)}</b><small>船上 ${r.have} 箱${r.avg ? `・買價 ${money(r.avg)}` : ''}</small>`
    : r.side === 'buy' ? `${coin}<b>${money(r.price)}</b><small>存貨 ${r.stock ?? 0}/${r.stockMax ?? 0}${r.have ? `・船上 ${r.have}` : ''}</small>`
    : `${coin}<b>${money(r.price)}</b><small>船上 ${r.have} 格</small>`;
  el.innerHTML = `
    ${pic}
    <div class="ssd-info">
      <div class="ssd-name">${esc(r.key)}${r.extra ? '<span class="ssd-ext">外地</span>' : ''}${r.cls ? `<span class="ssd-cls">${esc(r.cls)}</span>` : ''}${r.about ? '<span class="ssd-more">說明</span>' : ''}</div>
      <div class="ssd-price">${priceLine}</div>
      ${r.note ? `<div class="ssd-note">${esc(r.note)}</div>` : ''}
    </div>
    <div class="ssd-act">
      ${r.max ? `<input class="ssd-range" type="range" min="0" max="${r.max}" step="1" value="0"><div class="ssd-n"></div>` : `<div class="ssd-off">${esc(r.off ?? '')}</div>`}
    </div>`;
  if (r.about) for (const t of el.querySelectorAll<HTMLElement>('.ssd-ico, .ssd-name')) t.onclick = () => { audio.ui('click'); onStory(r, el); };
  const range = el.querySelector<HTMLInputElement>('.ssd-range');
  if (range) {
    const n = el.querySelector<HTMLElement>('.ssd-n')!;
    const show = () => {
      const k = Number(range.value);
      range.style.setProperty('--p', `${(k / Math.max(1, r.max)) * 100}%`);
      n.innerHTML = `<b>${k}</b> ${r.side === 'supply' ? '格' : '箱'}　${coin}${money(k * r.price)}`;
      // selling: what this many boxes gain or lose against what they cost
      if (r.side === 'sell' && r.avg && k) {
        const gain = Math.round(k * (r.price - r.avg));
        n.insertAdjacentHTML('beforeend', `<span class="${gain >= 0 ? 'ssd-gain' : 'ssd-loss'}">${gain >= 0 ? '賺' : '賠'} ${money(Math.abs(gain))}</span>`);
      }
      el.classList.toggle('picked', k > 0);
      onPick(r, k);
    };
    range.oninput = show; show();
  }
  return el;
}
