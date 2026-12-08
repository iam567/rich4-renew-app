/**
 * 盛世起航's 查詢 and player panel (the user 2026-12-08: 「查詢界面 UI要變 內容也要變 顯示這個航海盛世的數據 現金 存款 聲望 攜帶的
 * 卡片道具 攜帶的補給數量 攜帶的貨物種類 數量 村莊數 發現物 等等」, 「底部這個人物標籤這些數值也都需要重新做…要符合這個地圖的數據
 * 種類」): a ship has no lots, chain stores or stocks — it has 聲望, a hold, supplies, goods, villages, 發現物 and quests.
 *
 * `seaFigures` reads them once for both; `seaPanel` is the panel's four tabs (資金 / 船況 / 收穫 / 其他, three figures
 * each, ui/side.ts); `SeaInfoScreen` the 查詢 sheet in the sea counters' look (cream paper, red lacquer, gold): 總覽,
 * 貨艙, 發現物, 村莊 for any player picked by tab. Display only.
 */
import { CHARACTERS, playerName } from '../core/characters';
import type { Game } from '../core/game';
import { cardName, handStacks, stackOf } from '../core/modules/cards';
import { TOOLS } from '../core/modules/tools';
import type { ShengshiSeaRules, SsQuest } from '../core/shengshi';
import { SS_FAR_PORT, SS_GOODS, SS_HOME_KINDS, SS_HOME_REP, SS_HOME_WEALTH, SS_PORTS, SS_QUESTS_MAX, SS_VILLAGE_KINDS, SS_YARD, type SsUpgrade, type SsVillageKind } from '../core/shengshi-data';
import { SS_DISCOVERIES } from '../core/shengshi-finds';
import type { Player } from '../core/types';
import { ASSETS } from './assets';
import { itemIconSrc, itemText } from './screens/item-text';
import type { SpriteBank } from './sprites';
import './sea-info.css';

const UI_ART = `${ASSETS}/maps/remake/maker/sea-ui`;
const GOODS_ART = `${ASSETS}/maps/remake/maker/goods`;
const FIND_ART = `${ASSETS}/maps/remake/maker/discoveries`;
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`;
const money = (n: number) => Math.trunc(n).toLocaleString('en-US');
const icon = (name: string) => `${UI_ART}/icon-${name}.webp`;
/** The player panel's picture for a tab with the sea's own icons: the original's without its pictures (tools/tycoon-art/sea_ui.py panel-cut). */
export const SEA_PANEL_BG = (tab: number) => `${UI_ART}/panel-${tab}.webp`;

export interface SeaGoodRow { name: string; img: number; n: number; avg: number; cost: number; cls: string; region: string }
export interface SeaFindRow { id: number; name: string; grade: string; kind: string; region: string; about: string; /** aboard still, or handed in to whom */ state: '船上' | '已報學院' | '已報行會' }
export interface SeaVillageRow { id: number; name: string; region: string; kind?: SsVillageKind; lv: number; sealed: number }
export interface SeaFigures {
  cash: number; bank: number; loan: number; wealth: number; points: number;
  rep: number; used: number; hold: number; supplies: number; boxes: number; kinds: number; deck: number;
  ports: number; portsAll: number; far: boolean;
  goods: SeaGoodRow[]; finds: SeaFindRow[]; villages: SeaVillageRow[];
  quests: { title: string; ready: boolean; days: number }[]; questsMax: number;
  levels: Record<SsUpgrade, number>;
  held: number;
}

/** Everything the sea knows of player p's ship, for the 查詢 sheet and the panel. */
export function seaFigures(sea: ShengshiSeaRules, g: Game, p: Player): SeaFigures {
  const ship = sea.ship(p);
  const goods = Object.entries(ship.cargo).filter(([, n]) => n > 0).map(([name, n]) => {
    const i = SS_GOODS.findIndex(x => x.name === name), x = SS_GOODS[i], cost = Math.round(ship.paid[name] ?? 0);
    return { name, img: i, n, avg: Math.round(cost / n), cost, cls: x?.cls ?? '', region: x?.region ?? '' };
  }).sort((a, b) => b.cost - a.cost);
  const find = (id: number, state: SeaFindRow['state']): SeaFindRow => { const d = SS_DISCOVERIES[id]; return { id, name: d.name, grade: d.grade, kind: d.kind, region: d.region, about: d.about, state }; };
  const finds = [...ship.finds.map(id => find(id, '船上')), ...ship.reported.map(r => find(r.id, r.to === 'academy' ? '已報學院' : '已報行會'))];
  const villages = Object.entries(sea.s.villages).filter(([, v]) => v.owner === p.id).map(([k, v]) => {
    const id = Number(k), d = SS_DISCOVERIES[id];
    return { id, name: d?.name ?? '', region: d?.region ?? '', kind: v.kind, lv: v.kind ? v.lv ?? 1 : 0, sealed: v.kind ? sea.sealedDays(id) : 0 };
  });
  return {
    cash: p.cash, bank: p.bank, loan: p.loan, wealth: g.wealth(p), points: p.points,
    rep: ship.rep, used: sea.used(ship), hold: ship.hold, supplies: ship.supplies, boxes: goods.reduce((a, x) => a + x.n, 0), kinds: goods.length, deck: ship.deck.length,
    ports: ship.ports.length, portsAll: Object.keys(SS_PORTS).length, far: ship.ports.includes(SS_FAR_PORT),
    goods, finds, villages,
    quests: ship.quests.map((q: SsQuest) => ({ title: sea.questTitle(q), ready: !sea.questLacks(p, q), days: Math.max(0, q.due - g.daysElapsed) })), questsMax: SS_QUESTS_MAX,
    levels: { hold: ship.holdLv, sail: ship.sail, mazu: ship.mazu },
    held: ship.held ?? 0,
  };
}

/** The player panel at sea (ui/side.ts): its tabs' names, and each tab's three figures with their pictures. */
export interface SeaPanel { tabs: string[]; rows: { label: string; value: string; icon?: string }[][] }
export function seaPanel(sea: ShengshiSeaRules, g: Game, p: Player): SeaPanel {
  const f = seaFigures(sea, g, p), cash = (n: number) => `$${money(n)}`;
  return {
    tabs: ['資金', '船況', '收穫', '其他'],
    rows: [
      [{ label: '現　金', value: cash(f.cash), icon: icon('cash') }, { label: '存　款', value: cash(f.bank), icon: icon('bank') }, { label: '總資產', value: cash(f.wealth), icon: icon('wealth') }],
      [{ label: '聲　望', value: String(f.rep), icon: icon('rep') }, { label: '貨　倉', value: `${f.used} / ${f.hold}`, icon: icon('hold') }, { label: '補　給', value: `${f.supplies} 份`, icon: icon('supply') }],
      [{ label: '特　產', value: `${f.kinds} 種 ${f.boxes} 箱`, icon: icon('kinds') }, { label: '村　莊', value: `${f.villages.length} 座`, icon: icon('village') }, { label: '發現物', value: `${f.finds.length} 件`, icon: icon('report') }],
      [{ label: '點　券', value: String(f.points), icon: icon('points') }, { label: '貸　款', value: cash(f.loan), icon: icon('loan') }, { label: '任　務', value: `${f.quests.length} / ${f.questsMax}`, icon: icon('quest') }],
    ],
  };
}

const PAGES = ['總覽', '貨艙', '發現物', '村莊'];
const LV = ['未升級', '1 級', '2 級', '3 級'];

export class SeaInfoScreen {
  readonly el: HTMLElement;
  private who: number;
  private page = 0;
  private tip = '';

  /** `who`: the player shown first (else the one whose turn it is). */
  constructor(readonly game: Game, readonly bank: SpriteBank, private readonly sea: ShengshiSeaRules, who?: number) {
    this.who = who ?? (game.isPlayerId(game.current) ? game.current : Math.max(0, game.players.findIndex(q => q.human)));
    this.el = document.createElement('div');
    this.el.className = 'info si';
    this.el.addEventListener('click', e => {
      const t = (e.target as HTMLElement).closest<HTMLElement>('[data-who],[data-page],[data-tip]');
      if (!t) return;
      if (t.dataset.tip !== undefined) { this.tip = t.dataset.tip; const tip = this.el.querySelector<HTMLElement>('.si-tip'); if (tip) { tip.textContent = this.tip; tip.classList.add('on'); } return; }
      if (t.dataset.who) this.who = Number(t.dataset.who);
      if (t.dataset.page) this.page = Number(t.dataset.page);
      this.tip = '';
      this.render();
    });
    this.render();
  }

  render() {
    const g = this.game, p = g.players[this.who], f = seaFigures(this.sea, g, p);
    const tabs = g.players.map((q, i) => {
      const c = CHARACTERS[q.character], face = this.bank.art('Data', 2, q.character);
      return `<button class="si-tab${i === this.who ? ' on' : ''}${q.bankrupt ? ' out' : ''}" data-who="${i}" style="--c:${hex(c.color)}">${face ? `<img src="${face.src}" alt="">` : ''}<span>${esc(playerName(q))}</span>${q.bankrupt ? '<small>破產</small>' : ''}</button>`;
    }).join('');
    const count = [0, f.boxes, f.finds.length, f.villages.length];
    const pages = PAGES.map((t, i) => `<button class="si-page${i === this.page ? ' on' : ''}" data-page="${i}">${t}${i && count[i] ? `<i>${count[i]}</i>` : ''}</button>`).join('');
    const body = this.page === 0 ? this.overview(p, f) : this.page === 1 ? this.cargo(f) : this.page === 2 ? this.finds(f) : this.villages(f);
    const keep = this.el.querySelector<HTMLElement>('.si-body')?.scrollTop ?? 0;
    this.el.innerHTML = `<div class="si-tabs">${tabs}</div><div class="si-pages">${pages}</div><div class="si-body">${body}</div>`;
    const b = this.el.querySelector<HTMLElement>('.si-body');
    if (b) b.scrollTop = keep;
  }

  private cell(pic: string, label: string, value: string, cls = ''): string {
    return `<div class="si-cell ${cls}"><img src="${icon(pic)}" alt="" draggable="false"><span>${label}</span><b>${value}</b></div>`;
  }
  private tipLine(hint: string) { return `<div class="si-tip${this.tip ? ' on' : ''}">${esc(this.tip || hint)}</div>`; }

  /** 總覽: the money, the ship, what it has gathered, the way home, the quests, the tools and cards. */
  private overview(p: Player, f: SeaFigures): string {
    const g = this.game;
    const tools = [...TOOLS, ...(g.rules?.extraTools ?? [])].filter(t => p.tools[t.id - 1] > 0).map(t => {
      const src = itemIconSrc(this.bank, t.id);
      return `<span class="si-tool" data-tip="${esc(`${t.name}：${itemText(t.id)}`)}">${src ? `<img src="${src}" alt="">` : esc(t.name)}<b>×${p.tools[t.id - 1]}</b></span>`;
    }).join('') || '<span class="si-none">沒有道具</span>';
    const cards = handStacks(p.cards, stackOf(g)).map(st => {
      const use = g.rules?.cardText?.(g, p, st.id) ?? itemText(st.id, true);
      return `<span class="si-card" data-tip="${esc(`${cardName(st.id)}：${use}`)}">${esc(cardName(st.id))}${st.n > 1 ? `<b>×${st.n}</b>` : ''}</span>`;
    }).join('') || '<span class="si-none">沒有卡片</span>';
    const ok = (v: boolean) => `<em class="${v ? 'ok' : 'no'}">${v ? '✓' : '✗'}</em>`;
    const home = [
      [`聲望`, `${f.rep} / ${SS_HOME_REP}`, f.rep >= SS_HOME_REP],
      [`總資產`, `${money(f.wealth)} / ${money(SS_HOME_WEALTH)}`, f.wealth >= SS_HOME_WEALTH],
      [`船上特產`, `${f.kinds} / ${SS_HOME_KINDS} 種`, f.kinds >= SS_HOME_KINDS],
      [`到過${SS_PORTS[SS_FAR_PORT].name}`, f.far ? '到過了' : '還沒到', f.far],
    ] as const;
    const quests = f.quests.length ? f.quests.map(q => `<div class="si-line"><span>${esc(q.title)}</span><b class="${q.ready ? 'ok' : q.days <= 5 ? 'late' : ''}">${q.ready ? '可領賞' : `剩 ${q.days} 天`}</b></div>`).join('') : '<span class="si-none">沒有任務</span>';
    return `<div class="si-grid">
        ${this.cell('cash', '現金', money(f.cash))}${this.cell('bank', '存款', money(f.bank))}
        ${this.cell('wealth', '總資產', money(f.wealth))}${this.cell('loan', '貸款', money(f.loan), f.loan ? 'bad' : '')}
        ${this.cell('rep', '聲望', String(f.rep))}${this.cell('points', '點券', String(f.points))}
        ${this.cell('hold', '貨倉', `${f.used} / ${f.hold}`)}${this.cell('supply', '補給', `${f.supplies} 份`)}
        ${this.cell('kinds', '特產', `${f.kinds} 種 ${f.boxes} 箱`)}${this.cell('port', '到過港口', `${f.ports} / ${f.portsAll}`)}
        ${this.cell('village', '村莊', `${f.villages.length} 座`)}${this.cell('report', '發現物', `${f.finds.length} 件`)}
      </div>
      ${f.held ? `<div class="si-warn">船被扣著，還剩 ${f.held} 天</div>` : ''}
      <h4>海船</h4><div class="si-ship">${(Object.keys(SS_YARD) as SsUpgrade[]).map(k =>
        `<div class="si-up"><img src="${icon(k)}" alt="" draggable="false"><span>${SS_YARD[k].name}</span><b class="${f.levels[k] ? '' : 'dim'}">${LV[f.levels[k]] ?? `${f.levels[k]} 級`}</b></div>`).join('')}</div>
      <h4>回南京的條件<small>過長崎關時查驗</small></h4><div class="si-home">${home.map(([k, v, y]) => `<div class="si-line">${ok(y)}<span>${k}</span><b>${v}</b></div>`).join('')}</div>
      <h4>行會任務<small>${f.quests.length} / ${f.questsMax}</small></h4><div class="si-quests">${quests}</div>
      <h4><img src="${icon('tools')}" alt="" draggable="false">道具</h4><div class="si-tools">${tools}</div>
      <h4><img src="${icon('cards')}" alt="" draggable="false">卡片</h4><div class="si-cards">${cards}</div>${this.tipLine('點一下道具或卡片看用途')}`;
  }

  /** 貨艙: what is aboard, box by box — how many, what they cost. */
  private cargo(f: SeaFigures): string {
    const rows = f.goods.map(x => `<div class="si-row"><img src="${GOODS_ART}/${x.img}.webp" alt="" draggable="false">
      <span><b>${esc(x.name)}</b><small>${esc(x.cls)}・${esc(x.region)}</small></span><em>×${x.n}</em><span class="si-num"><b>${money(x.cost)}</b><small>每箱 ${money(x.avg)}</small></span></div>`).join('');
    return `<div class="si-bar"><span>貨倉 <b>${f.used} / ${f.hold}</b></span><span>特產 <b>${f.kinds} 種 ${f.boxes} 箱</b></span><span>補給 <b>${f.supplies} 份</b></span>${f.deck ? `<span>甲板 <b>${f.deck} 箱</b></span>` : ''}</div>
      ${rows || '<div class="si-empty">船上沒有貨</div>'}
      ${rows ? `<div class="si-row sum"><span><b>買進合計</b></span><span class="si-num"><b>${money(f.goods.reduce((a, x) => a + x.cost, 0))}</b></span></div>` : ''}`;
  }

  /** 發現物: every one found — aboard still, or handed in; a tap tells what it is. */
  private finds(f: SeaFigures): string {
    const aboard = f.finds.filter(x => x.state === '船上').length;
    const cards = f.finds.map(x => `<button class="si-find${x.state === '船上' ? '' : ' done'}" data-tip="${esc(`${x.name}（${x.grade} 級・${x.kind}）：${x.about}`)}">
      <i class="g-${x.grade}">${x.grade}</i><img src="${FIND_ART}/${x.id}.webp" alt="" draggable="false" onerror="this.style.visibility='hidden'"><b>${esc(x.name)}</b><small>${esc(x.region)}・${x.state}</small></button>`).join('');
    return `<div class="si-bar"><span>船上 <b>${aboard} 件</b></span><span>已上報 <b>${f.finds.length - aboard} 件</b></span><span>全部 <b>${SS_DISCOVERIES.length} 件</b></span></div>
      ${cards ? `<div class="si-finds">${cards}</div>${this.tipLine('點一下看它是什麼')}` : '<div class="si-empty">還沒有發現物。宴請沿岸村民就能找到</div>'}`;
  }

  /** 村莊: the villages this captain heads, and what stands there. */
  private villages(f: SeaFigures): string {
    const rows = f.villages.map(v => {
      const kind = v.kind ? SS_VILLAGE_KINDS[v.kind] : undefined;
      return `<div class="si-row"><img src="${icon(kind?.icon ?? 'village')}" alt="" draggable="false">
        <span><b>「${esc(v.name)}」村</b><small>${esc(v.region)}</small></span><span class="si-num"><b class="${kind ? '' : 'dim'}">${kind ? `${kind.name} ${v.lv} 級` : '還沒有建設'}</b>${v.sealed ? `<small class="late">查封中，還有 ${v.sealed} 天</small>` : ''}</span></div>`;
    }).join('');
    const built = f.villages.filter(v => v.kind).length;
    return `<div class="si-bar"><span>當村長 <b>${f.villages.length} 座</b></span><span>已建設 <b>${built} 座</b></span></div>
      ${rows || '<div class="si-empty">還沒當上村長。多宴請村民，村民會推舉村長</div>'}`;
  }
}
