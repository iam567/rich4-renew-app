/**
 * 自訂規則 (the user 2026-11-28: 「加一個自定義規則的按鈕…限制卡片、限制道具…不顯示土地公公…卡片、道具、神仙寶箱、股票、設施的
 * 限制」「不出現就是整個遊戲裡面就都沒有這個卡。電腦玩家都一樣，聯機也一起做吧」): a window of five pages — 卡片, 道具, 神仙寶箱,
 * 股票, 設施 — where a tap crosses a thing out for the whole game (GameSettings.ban, core/game.ts banned / facOff). The new
 * game's sheet keeps the choice for the next game (localStorage); in 派對模式 the host's, the others see it.
 */
import { CARDS, deckSupply } from '../core/modules/cards';
import { OBJ, OBJECT_NAMES } from '../core/modules/objects';
import { TOOLS, toolIcon } from '../core/modules/tools';
import type { FacilityOff, GameSettings } from '../core/types';
import { audio } from './audio';
import type { SpriteBank } from './sprites';
import './custom-rules.css';

export interface CustomRules { cards: number[]; tools: number[]; objs: number[]; stocks: number[]; fac: FacilityOff[] }
export const emptyCustom = (): CustomRules => ({ cards: [], tools: [], objs: [], stocks: [], fac: [] });

/** The cards a normal game deals (those with copies in the pool). */
const CARD_IDS = CARDS.filter((_, i) => deckSupply(false)[i] > 0).map(c => c.id);
const TOOL_IDS = TOOLS.map(t => t.id);
/** The road's things: the gods, 惡犬, then the two boxes. */
const OBJ_IDS = [OBJ.SmallWealth, OBJ.BigWealth, OBJ.SmallFortune, OBJ.BigFortune, OBJ.Angel, OBJ.EarthGod, OBJ.SmallPoor, OBJ.BigPoor,
  OBJ.SmallBadLuck, OBJ.BigBadLuck, OBJ.Devil, OBJ.Death, OBJ.Dog, OBJ.Gift, OBJ.Chest];
const OBJ_NOTE: Record<number, string> = { [OBJ.Gift]: '送道具、卡片', [OBJ.Chest]: '送點券' };
export const FACILITIES: readonly { k: FacilityOff; name: string; desc: string }[] = [
  { k: 'noStocks', name: '股市關閉', desc: '整局不能買賣股票，公司格子也不能認購' },
  { k: 'noShop', name: '道具店不營業', desc: '道具店不買不賣道具和卡片' },
  { k: 'noLoans', name: '銀行不貸款', desc: '銀行不借錢' },
  { k: 'bankHoliday', name: '週末銀行休息', desc: '星期六、星期日不能存錢、取錢、貸款' },
  { k: 'noBlackMarket', name: '沒有黑市', desc: '每月的土地黑市不開' },
];
const FAC_KEYS = new Set<string>(FACILITIES.map(f => f.k));

/** A choice as kept or received: known ids only, each once. */
export function cleanCustom(x: unknown): CustomRules {
  const o = (x ?? {}) as Record<string, unknown>;
  const ids = (v: unknown, ok: (n: number) => boolean) => (Array.isArray(v) ? [...new Set(v.filter((n): n is number => Number.isInteger(n) && ok(n as number)))].sort((a, b) => a - b) : []);
  return {
    cards: ids(o.cards, n => CARD_IDS.includes(n)), tools: ids(o.tools, n => TOOL_IDS.includes(n)), objs: ids(o.objs, n => OBJ_IDS.includes(n as never)),
    stocks: ids(o.stocks, n => n >= 0 && n < 12),
    fac: Array.isArray(o.fac) ? [...new Set(o.fac.filter((k): k is FacilityOff => typeof k === 'string' && FAC_KEYS.has(k)))] : [],
  };
}
export const customCount = (c: CustomRules) => c.cards.length + c.tools.length + c.objs.length + c.stocks.length + c.fac.length;
/** The game's setting (none when nothing is crossed out). */
export function customBan(c: CustomRules): GameSettings['ban'] | undefined {
  if (!customCount(c)) return undefined;
  const out: NonNullable<GameSettings['ban']> = {};
  for (const k of ['cards', 'tools', 'objs', 'stocks', 'fac'] as const) if (c[k].length) (out as Record<string, unknown>)[k] = [...c[k]];
  return out;
}

const KEY = 'rich4.customRules';
export function loadCustom(): CustomRules { try { return cleanCustom(JSON.parse(localStorage.getItem(KEY) ?? 'null')); } catch { return emptyCustom(); } }
export function saveCustom(c: CustomRules) { try { localStorage.setItem(KEY, JSON.stringify(c)); } catch { /* not kept */ } }

/**
 * The stocks are a map's own (each map names its twelve differently, the user 2026-11-28: 「選不同的地圖會出現不同的股票」):
 * kept by map (`key`: the map's id, or 我的地圖's), so another map starts with all of its stocks and coming back keeps them.
 */
const STOCKS_KEY = 'rich4.customStocks';
const stockMaps = (): Record<string, number[]> => { try { return JSON.parse(localStorage.getItem(STOCKS_KEY) ?? '{}') ?? {}; } catch { return {}; } };
export const stocksFor = (key: string): number[] => cleanCustom({ stocks: stockMaps()[key] }).stocks;
export function keepStocks(key: string, list: number[]) {
  const all = stockMaps();
  if (list.length) all[key] = [...list]; else delete all[key];
  try { localStorage.setItem(STOCKS_KEY, JSON.stringify(all)); } catch { /* not kept */ }
}

/** The row's button: 「未設定」 or 「已限制 N 項」. */
export const customLabel = (c: CustomRules) => (customCount(c) ? `已限制 ${customCount(c)} 項 ›` : '未設定 ›');

type Page = 'cards' | 'tools' | 'objs' | 'stocks' | 'fac';
const PAGES: { k: Page; name: string }[] = [
  { k: 'cards', name: '卡片' }, { k: 'tools', name: '道具' }, { k: 'objs', name: '神仙寶箱' }, { k: 'stocks', name: '股票' }, { k: 'fac', name: '設施' },
];
let lastPage: Page = 'cards';
const esc = (s: string) => s.replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]!);

/**
 * Opens the window over `root`. `stocks`: the map's 12 names (a promise while they load; null: a map without a market).
 * `edit` false: shown only (派對模式, not the host). `changed` after every change, with the new choice.
 */
export function openCustom(o: { root: HTMLElement; bank: SpriteBank; value: CustomRules; stocks: string[] | null | Promise<string[] | null>; edit: boolean; changed?: (c: CustomRules) => void; closed?: () => void }) {
  let c = cleanCustom(o.value), page = lastPage, names: string[] | null | undefined = Array.isArray(o.stocks) || o.stocks === null ? o.stocks : undefined;
  if (o.stocks instanceof Promise) void o.stocks.then(n => { names = n; if (page === 'stocks') draw(); }).catch(() => { names = null; if (page === 'stocks') draw(); });
  const art = (a: { archive: string; id: number; frame?: number }) => o.bank.art(a.archive as never, a.id, a.frame ?? 0)?.src ?? '';
  const ov = document.createElement('div');
  ov.className = 'cr-ov';
  for (const ev of ['pointerdown', 'pointerup'] as const) ov.addEventListener(ev, e => e.stopPropagation());
  o.root.append(ov);
  const item = (k: Page, id: number, name: string, icon: string, note = '') => {
    const off = (c[k] as number[]).includes(id);
    return `<button class="cr-it${off ? ' off' : ''}" data-k="${k}" data-id="${id}"${o.edit ? '' : ' disabled'}>
      ${icon ? `<img src="${icon}" alt="">` : '<i class="cr-noicon"></i>'}<span>${esc(name)}</span>${note ? `<small>${esc(note)}</small>` : ''}<em>不出現</em></button>`;
  };
  const body = (): string => {
    switch (page) {
      case 'cards': return `<div class="cr-grid">${CARD_IDS.map(id => item('cards', id, CARDS[id - 1].name, art({ archive: 'Data', id: 570 + id }))).join('')}</div>`;
      case 'tools': return `<div class="cr-grid">${TOOL_IDS.map(id => item('tools', id, TOOLS[id - 1].name, art(toolIcon(id)), TOOLS[id - 1].inShop ? '' : '研究所')).join('')}</div>`;
      case 'objs': return `<div class="cr-grid">${OBJ_IDS.map(id => item('objs', id, OBJECT_NAMES[id - 1], art({ archive: 'Data', id: 395 + id }), OBJ_NOTE[id] ?? '')).join('')}</div>`;
      case 'stocks':
        if (names === undefined) return '<p class="cr-note">讀取這張地圖的股票…</p>';
        if (!names) return '<p class="cr-note">這張地圖沒有股市</p>';
        return `<p class="cr-note">不出現的股票在股市裡看不到，它的公司格子路過就是空白格</p><div class="cr-grid stocks">${names.map((n, i) => item('stocks', i, n, '')).join('')}</div>`;
      case 'fac': return `<div class="cr-facs">${FACILITIES.map(f => { const off = c.fac.includes(f.k); return `<button class="cr-fac${off ? ' off' : ''}" data-fac="${f.k}"${o.edit ? '' : ' disabled'}><div><b>${f.name}</b><small>${f.desc}</small></div><i class="cr-sw"></i></button>`; }).join('')}</div>`;
    }
  };
  const count = (k: Page) => (c[k] as unknown[]).length;
  const draw = () => {
    const scroll = ov.querySelector('.cr-body')?.scrollTop ?? 0;
    ov.innerHTML = `<div class="msg sheet cr"><div class="ribbon">自訂規則</div>
      <div class="cr-tabs">${PAGES.map(p => `<button class="cr-tab${p.k === page ? ' on' : ''}" data-page="${p.k}">${p.name}${count(p.k) ? `<b>${count(p.k)}</b>` : ''}</button>`).join('')}</div>
      <div class="cr-body">${body()}</div>
      <div class="cr-foot"><span class="cr-hint">${o.edit ? (page === 'fac' ? '打開的設施這一局關閉' : '點一下＝這一局不出現，電腦也沒有') : '房主設定的規則'}${customCount(c) ? '・不上排行榜' : ''}</span>
        ${o.edit && customCount(c) ? '<button class="candy ghost" data-a="reset">全部恢復</button>' : ''}<button class="candy yes" data-a="done">${o.edit ? '完成' : '好'}</button></div></div>`;
    const b = ov.querySelector<HTMLElement>('.cr-body');
    if (b) b.scrollTop = scroll;
  };
  const set = (next: CustomRules) => { c = next; o.changed?.(c); draw(); };
  ov.onclick = e => {
    e.stopPropagation();   // (the sheet below has its own data-page / data-a handlers)
    const t = (e.target as HTMLElement).closest<HTMLElement>('button');
    if (!t) { if (e.target === ov) { audio.ui('no'); close(); } return; }
    const d = t.dataset;
    if (d.page) { audio.ui('click'); page = lastPage = d.page as Page; draw(); ov.querySelector('.cr-body')!.scrollTop = 0; return; }
    if (d.a === 'done') { audio.ui('yes'); close(); return; }
    if (!o.edit) return;
    if (d.a === 'reset') { audio.ui('no'); set(emptyCustom()); return; }
    if (d.fac) { audio.ui('click'); const k = d.fac as FacilityOff; set({ ...c, fac: c.fac.includes(k) ? c.fac.filter(x => x !== k) : [...c.fac, k] }); return; }
    if (d.k) {
      audio.ui('click');
      const k = d.k as Exclude<Page, 'fac'>, id = Number(d.id), list = c[k];
      set({ ...c, [k]: list.includes(id) ? list.filter(x => x !== id) : [...list, id].sort((a, b) => a - b) });
    }
  };
  const close = () => { ov.remove(); o.closed?.(); };
  draw();
  return { close, update(v: CustomRules) { c = cleanCustom(v); draw(); } };
}
