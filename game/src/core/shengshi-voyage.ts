/**
 * 盛世起航 as ONE game (the user 2026-12-04: 「先把兩張圖接起來」; memory rich4-shengshi-qihang, docs/rules/39 §12):
 * 南京城 (map 112) and the 航海圖 (map 113) on one board, one calendar, one turn order.
 *
 * - `mergeVoyage`: the city's squares keep their ids, the sea's follow (id + base). Nothing links the two halves:
 *   a player is in the city until they buy a ship at 龍江寶船廠, then at sea for good.
 * - `ShengshiRules`: the city's rules (shengshi-city.ts) for who is in the city, the sea's (shengshi.ts) for who has
 *   sailed. Whoever is on the other half is elsewhere (MapRules.elsewhere): off the road for the cards, tools, news and fate of
 *   the half that acts — 「海上和城裡的人互相不影響」.
 * - The yard (the city's `yard` square): with the ship's price in cash, passing asks 「進船塢嗎」; stopping opens the
 *   dock (ui/screens/ss-dock.ts) — short of the price it says how much to save. Buying sells everything in 南京 (each
 *   lot for one toll at its level, the stocks at the market, the deposit drawn), turns what is no use at sea into 點券
 *   at its price, pays the ship, and puts out from 南京's harbour with a first port call there.
 * - The ship: 200,000 for the first 100 days, then 2,000 × the day (the user 2026-11-30). The last one left in the
 *   city is put to sea at the start of their turn, with SS_LAST_FUNDS at least.
 *
 * A board without the sea (the city alone, as the decks' tests play it) has no yard business: only the city's decks.
 *
 * STRAIGHT TO SEA (the user 2026-12-07: 「要不要直接跳過城裡的部分，讓他們直接出海？…我就直接做成海商版本的大富翁了，城市那部分也別浪費了，
 * 準備做乾康盛世的時候復用那裡的主城區」「開局本錢…和之前一樣，1～30萬。只不過行進方式改成航海」): a new game starts with every
 * player aboard — `sailed` is 1 for all from the first day, each ship is set down on a random square of 南洋's open
 * water (startNode; the user 2026-12-08: 「初始海域隨機掉落就行」 — before that all in 南京's harbour, the first turn
 * opening with its port call) with the fund chosen for the game, and sails from its first turn. Nobody
 * is ever in the city: its squares, the yard, the dock and the computers' saving stay in the code for a game saved
 * before this (its `sailed` loads as it was) and for the map that will use 南京城 again.
 */
import type { Board, BoardNode, Company, Facility, Land } from './board';
import { ask as askStep, type Flow } from './flow';
import { Game, MAP_RULES, type BlastBy, type MapRules } from './game';
import { CARDS, cardName } from './modules/cards';
import { TILE_ONLY } from './modules/stocks';
import { TOOLS } from './modules/tools';
import { NANJING_MAP, ShengshiCityRules } from './shengshi-city';
import { ShengshiSeaRules } from './shengshi';
import { SS_HOME, SS_SEA_CARDS, SS_SEA_TOOLS, SS_VILLAGE_KINDS, type SsVillageKind } from './shengshi-data';
import type { Ask, Player, TurnAnswer } from './types';

/**
 * The ship: not sold in the first three months, SS_SHIP_FROM days (the user 2026-12-04: 「不然電腦都擠破頭出海了」, then
 * 「一百天起每天漲兩千的話，那就應該設置成兩個月不能賣船」, and 2026-12-06 after playing it: 「電腦說走就走啊，電腦炒股炒的太厲害了。
 * 要不改成九十天禁航吧，三個月吧」 — those days are the city's); 10 萬 until day SS_SHIP_DAYS
 * (20 萬 at first; the user 2026-12-06, once the computers were to keep 10 萬 to sail with: 「那就把船的價格降到十萬吧」),
 * then 2,000 dearer every day (the user 2026-11-30).
 */
export const SS_SHIP_BASE = 100000, SS_SHIP_DAYS = 100, SS_SHIP_PER_DAY = 2000, SS_SHIP_FROM = 90;
export const shipPrice = (day: number) => (day <= SS_SHIP_DAYS ? SS_SHIP_BASE : SS_SHIP_BASE + SS_SHIP_PER_DAY * (day - SS_SHIP_DAYS));
export const shipOnSale = (day: number) => day >= SS_SHIP_FROM;
/**
 * Once the first ship of the game has sailed (the user 2026-12-04, on those left behind earning less and less with fewer
 * to pay them tolls: 「船價確實應該反降…一百天起每天漲兩千，這個不變。第一個出海以後，每天開始降百分之一」): no more
 * rise — from what the ship cost on that day (`first`) it is 1 % cheaper every day, each day on the day before, to the
 * hundred, never under SS_SHIP_FLOOR.
 */
export const SS_SHIP_FALL = 0.01, SS_SHIP_FLOOR = 20000;
export const shipPriceAfter = (first: number, day: number) => (day <= first ? shipPrice(day)
  : Math.max(SS_SHIP_FLOOR, Math.round(shipPrice(first) * (1 - SS_SHIP_FALL) ** (day - first) / 100) * 100));
/** The last one in the city is sent to sea with this much at least (the user 2026-11-30). */
export const SS_LAST_FUNDS = 50000;
/**
 * What goes aboard: the cards that do something at sea NOW (天使卡, 嫁禍卡, 免費卡, 免罪卡 — shengshi.ts strike / ward).
 * Every other card and every tool is paid back in 點券 at its price (the user 2026-11-30: 「用不上的折成點券」); the lists
 * grow when the sea's own cards and tools are made (轉向, 停留, 烏龜, 搶奪, 陷害, 紅卡, 黑卡; 地雷, 飛彈, 遙控骰子 …).
 */
export const SS_ABOARD_CARDS: readonly number[] = SS_SEA_CARDS;
export const SS_ABOARD_TOOLS: readonly number[] = SS_SEA_TOOLS;
/**
 * A computer buys the ship as soon as it would have this much left over to trade with (50,000 left most of them in the
 * city for good: land sells for one toll a lot, and from day 100 the ship outruns what a city earns).
 */
/** What a computer wants left after the ship before it sails by itself (the user 2026-12-06: 「攢夠十萬…電腦就有可能出海」). */
export const AI_SPARE = 100000;
/** Day 365: whoever is still in 南京城 is put to sea, all of them (the user 2026-12-06: 「如果 365 天還有多名沒出海的，強制送出海」). */
export const SS_CITY_DAYS = 365;
/**
 * A computer in 南京城 saves for its ship, whatever its level (the user 2026-12-06: 「不管是簡單的還是地獄的，都要按照存錢的
 * 邏輯去玩……不能讓 AI 再按照之前那種大富翁的玩法」), and sails only with AI_SPARE left after the ship (「扣完船，資金不到
 * 十萬，電腦也會選擇不出海」). What tells the levels apart (「不同等級的電腦，通過什麼把等級區分開」) is how well each saves
 * — SS_SAVERS, 簡單 / 中級 / 困難 / 地獄:
 * - `cash`: what it keeps in hand at an ATM (× the price index), the rest deposited — the deposit earns 10 % a month,
 *   so the careless one earns less;
 * - `lots`: the share of the starting fund it may put into lots and levels, in the first SS_SAVE_BY days only (a lot
 *   sells for one toll at the dock; after that it buys nothing);
 * - `every`: it looks at its shares one turn in that many; `cut`: it cuts a holding that keeps falling; `shares`: the
 *   most of its deposit and shares it holds in shares.
 * Every level sells a holding once it is up SS_SAVE_GAIN (「股票一漲就賣」). Their cards, tools and dice differ as on any
 * map (Game.aiLevel). The better a level, the more it brings to sea (the user 2026-12-06: 「難度等級越高的電腦……賺到更多的
 * 錢」) — by simulation (48 games a level, 2026-12-06) shares earn in these two months and lots lose (a lot sells for
 * one toll at the dock): what is left after the ship averages 158,000 / 172,000 / 199,000 / 228,000.
 */
export interface SsSaver { cash: number; lots: number; every: number; cut: boolean; shares: number }
export const SS_SAVERS: SsSaver[] = [
  { cash: 40000, lots: 0.25, every: 3, cut: false, shares: 0.15 },   // 簡單
  { cash: 30000, lots: 0.2, every: 2, cut: true, shares: 0.25 },     // 中級
  { cash: 20000, lots: 0, every: 1, cut: true, shares: 0.5 },        // 困難
  { cash: 10000, lots: 0, every: 1, cut: true, shares: 0.85 },       // 地獄
];
export const SS_SAVE_BY = 45, SS_SAVE_GAIN = 0.08, SS_SAVE_LOSS = 0.12;

const money = (v: number) => v.toLocaleString('en-US');

/** One line of the dock's sheet: what sailing turns into money or 點券 (`amount` signed; the ship's price negative). */
export interface SsDockLine { label: string; note?: string; amount: number; unit: '元' | '點券' }
/** What a player would sail with, before anything is sold. */
/** `cashAfter` / `bankAfter`: what goes aboard — the cash with everything sold, the deposit less the ship (what the deposit does not cover, a computer's or the last one's, comes off the cash). */
export interface SsDockSheet { price: number; cash: number; lots: number; lotsCash: number; stocks: number; bank: number; loan: number; points: number; items: string[]; aboard: string[]; funds: number; cashAfter: number; bankAfter: number;
  /** What each lot, plot and stock sells for (the user 2026-12-04: 「房產、股票折算的明細表」); they add up to lotsCash + stocks. */
  detail: SsDockLine[] }
/**
 * The dock (ui/screens/ss-dock.ts). `can`: the deposit covers the ship. Answer: 1 buys the ship and sails, anything else
 * leaves. `forced`: the last one in the city — only told, the one button sails. `opens`: the day the yard starts
 * selling, when it does not yet (then `can` is false whatever the cash). `falling`: somebody has sailed, the price
 * is 1 % cheaper a day.
 */
export interface SsDockAsk { t: 'ss-dock'; p: number; title: string; say: string; bg: string; host: string; day: number; can: boolean; forced?: boolean; /** forced because the year in the city is over (not as the last one left) */ year?: boolean; opens?: number; falling?: boolean; sheet: SsDockSheet; lines: SsDockLine[] }
const ask = (q: Ask | SsDockAsk) => askStep(q as Ask);

/**
 * The two maps as one board: the city's squares first (ids as they are), the sea's after (id + the city's count).
 * The sea's villages are no plots here — nothing of the city's rules may buy, tax or build on them — and its
 * companies (copies of the city's, for the stock table) are left out; the screen draws them from the sea's own
 * records (seaView).
 */
export function mergeVoyage(city: Board, sea: Board): Board {
  const base = city.nodes.length;
  if (city.nodes.some((n, i) => n.id !== i + 1) || sea.nodes.some((n, i) => n.id !== i + 1)) throw new Error('盛世起航: square ids must run from 1');
  const seaNodes = sea.nodes.map((n): BoardNode => ({ ...n, id: n.id + base, adjacent: n.adjacent.map(a => (a ? a + base : 0)), ref: 0 }));
  const shift = <T>(r: Record<number, T> | undefined) => Object.fromEntries(Object.entries(r ?? {}).map(([k, v]) => [Number(k) + base, v]));
  return {
    ...city,
    nodes: [...city.nodes.map(n => ({ ...n, adjacent: [...n.adjacent] })), ...seaNodes],
    specials: { ...(city.specials ?? {}), ...shift(sea.specials) },
    seaKeys: shift(sea.seaKeys),
    voyage: { base },
  };
}

/** The city's half of a merged board, for the screen: the same records, only the city's squares. */
export function cityView(board: Board): Board {
  const base = board.voyage?.base ?? board.nodes.length;
  const { seaKeys: _k, voyage: _v, ...rest } = board;
  return { ...rest, nodes: board.nodes.slice(0, base), specials: Object.fromEntries(Object.entries(board.specials ?? {}).filter(([k]) => Number(k) <= base)) };
}

/**
 * The sea's half, for the screen: the merged board's sea squares under their merged ids (`nodeBase`), with what the
 * sea's own map draws beside them — the villages' plots, the landmarks, its size (`sea`: the 航海圖 as its file has it).
 */
export function seaView(board: Board, sea: Board, village?: (id: number) => { name?: string; head?: string; owner?: number; kind?: SsVillageKind; lv?: number; sealed?: number }): Board {
  const base = board.voyage?.base ?? 0;
  const nodes = board.nodes.slice(base).map((n, i) => ({ ...n, ref: sea.nodes[i]?.ref ?? 0 }));
  // a village's plot shows whose it is (the user 2026-12-07: 「明明已經提示了孫小美佔領了這個村莊，但為什麼這村莊的邊框的顏色
  // 不變成…角色的顏色呢？…點上去之後，為什麼還是顯示空地呢？」): read from the voyage each time it is drawn
  const of = new Map<number, number>();
  for (const n of nodes) { const k = board.seaKeys?.[n.id] ?? ''; if (k.startsWith('V') && n.ref > 4000 && n.ref < 6000) of.set(n.ref - 4000, Number(k.slice(1))); }
  const facilities = !village ? sea.facilities : sea.facilities.map(f => {
    const v = of.get(f.id);
    if (v === undefined) return f;
    return Object.defineProperties({ ...f }, {
      heldBy: { enumerable: true, get: () => { const o = village(v).owner; return o === undefined ? 0 : o + 1; } },
      // what its 村長 built (the user 2026-12-07: 「就在村莊上顯示一個寫有 度假村的小標籤」): a small tag on the map, its fee in the bubble
      tagIcon: { enumerable: true, get: () => { const k = village(v).kind; return k ? `maker/sea-ui/icon-${SS_VILLAGE_KINDS[k].icon}` : ''; } },
      tag: { enumerable: true, get: () => { const s = village(v); return s.kind ? `${SS_VILLAGE_KINDS[s.kind].name}${'★'.repeat(s.lv ?? 1)}${s.sealed ? '・查封' : ''}` : ''; } },
      // the bubble: the village's name (未知村莊 until its 發現物 is found), its 村長, what is built and its level — nothing
      // more (the user 2026-12-08: 「所有大型用地的標籤 都不需要寫的太詳細…只顯示 xxx村 村長 xxx xxx x級別就行 多餘的廢話不要寫」)
      name: { enumerable: true, get: () => village(v).name ?? '未知村莊' },
      note: { enumerable: true, get: () => {
        const s = village(v);
        if (s.owner === undefined) return [];
        return [`村長 ${s.head ?? ''}`, ...(s.kind ? [`${SS_VILLAGE_KINDS[s.kind].name} ${s.lv ?? 1} 級`] : [])];
      } },
    });
  });
  return {
    name: sea.name, mapId: sea.mapId, size: sea.size, nodes, nodeBase: base, lands: [], facilities, companies: [], landscapes: sea.landscapes,
    specials: Object.fromEntries(Object.entries(board.specials ?? {}).filter(([k]) => Number(k) > base)), seaKeys: board.seaKeys,
    ...(sea.stockNames ? { stockNames: sea.stockNames } : {}), ...(sea.stockGroup != null ? { stockGroup: sea.stockGroup } : {}),
  };
}

export const SS_FAC_NAMES = ['園林', '客棧', '商號', '車馬行', '國子監'];

export class ShengshiRules implements MapRules {
  readonly city: ShengshiCityRules;
  /** The sea's rules; null on the city's board alone. */
  readonly sea: ShengshiSeaRules | null;
  /** The day each player put to sea (0: still in 南京城). */
  sailed: number[];
  /** The city's squares end here (the sea's ids are above). */
  readonly base: number;
  /** 龍江寶船廠's square (0: none). */
  readonly yard: number;
  /** The large plots' five kinds in their Ming names (as 清明上河's QM_FAC_NAMES; ui/cn-theme.ts NANJING). */
  readonly facilityNames = SS_FAC_NAMES;
  /** The events here never hand out 均富卡 or 均貧卡 (the user 2026-12-04). */
  readonly noGiftCards = [1, 2];
  /** The voyage ends when a ship is home: no day limit, no money target (the user 2026-12-06: 「這個圖就強制無限時間才行」). */
  readonly endless = true;
  /** No 挑戰模式 on the voyage (the user 2026-12-07: 「挑戰模式也關閉」). */
  get noTasks(): boolean { return !!this.sea; }

  constructor(private readonly g: Game) {
    this.city = new ShengshiCityRules(g);
    this.sea = g.board.voyage ? new ShengshiSeaRules(g) : null;
    this.base = g.board.voyage?.base ?? g.board.nodes.length;
    // (straight to sea: everyone aboard from the first day — the file's head)
    this.sailed = g.players.map(() => (this.sea ? 1 : 0));
    // …and of the starting tools only those that do something at sea (the user 2026-12-07, of the 機器工人 in his hold:
    // 「機器工人沒啥用啊 去掉吧」). A save loaded afterwards brings its own.
    if (this.sea) for (const p of g.players) for (const t of TOOLS) if (!SS_ABOARD_TOOLS.includes(t.id)) p.tools[t.id - 1] = 0;
    this.yard = this.sea ? Number(Object.entries(g.board.specials ?? {}).find(([k, v]) => v === 'yard' && Number(k) <= this.base)?.[0] ?? 0) : 0;
  }

  atSea(p: Player | number): boolean { return this.sailed[typeof p === 'number' ? p : p.id] > 0; }
  /** A ship's first square: somewhere on 南洋's open water. */
  startNode(_g: Game, p: Player): number | undefined { return this.sea && this.atSea(p) ? this.sea.startNode() : undefined; }
  /** The ship's price today. */
  /** The day the first ship of the game sailed, 0 while nobody has. */
  firstSail(): number { const d = this.sailed.filter(x => x > 0); return d.length ? Math.min(...d) : 0; }
  /** The ship today: rising with the days (shipPrice) until the first one sails, 1 % cheaper a day after it. */
  price(): number { const f = this.firstSail(); return f ? shipPriceAfter(f, this.g.daysElapsed) : shipPrice(this.g.daysElapsed); }

  /**
   * 龍江船廠's 董事長 (the user 2026-12-06: 「我可不可以成為董事長之後…六十天以後可以免費出海…董事長，這有一艘為您準備好的船，您可以
   * 直接出海」): its shares are had at its building only (stocks.ts TILE_ONLY), whoever holds the most is the 董事長, and
   * from the day the ships are sold the yard has ONE ship ready for the 董事長 of that day — no price. `chairShip`: the
   * player (id + 1) who sailed on it; 0 while it waits. (One in a game — mine: the shares go back to the building as the
   * 董事長 sails, and a free ship for every next 董事長 in turn would leave nobody paying.)
   */
  chairShip = 0;
  /** 龍江船廠, the company (none on another board). */
  yardCompany(): Company | undefined { const n = TILE_ONLY[NANJING_MAP]; return this.g.board.companies.find(c => c.name === n); }
  /** The 董事長's ship waits for p today. */
  freeShip(p: Player): boolean { return !!this.sea && !this.chairShip && shipOnSale(this.g.daysElapsed) && this.yardCompany()?.controller === p.id + 1; }
  /** What the ship costs p today: nothing on the 董事長's. */
  cost(p: Player): number { return this.freeShip(p) ? 0 : this.price(); }
  /**
   * A computer at 龍江船廠's building while the 董事長's ship still waits (「電腦也會想著辦法要來買這個股票」): it is after the
   * chair — up to the visit's 1,000 shares with half of all it has, brought over from the deposit when the cash is short.
   */
  aiSubscribe(_g: Game, p: Player, c: Company, max: number, unit: number): number | undefined {
    if (!this.sea || this.chairShip || this.atSea(p) || c !== this.yardCompany()) return undefined;
    const n = Math.max(0, Math.min(max, Math.trunc((p.cash + p.bank) * 0.5 / unit)));
    const short = n * unit - p.cash;
    if (short > 0) { p.bank -= short; p.cash += short; }
    return n;
  }

  saveState(): unknown { return { sailed: this.sailed, chairShip: this.chairShip, sea: this.sea?.saveState() }; }
  loadState(v: unknown): void {
    const s = v as { sailed?: number[]; chairShip?: number; sea?: unknown } | undefined;
    if (!s || typeof s !== 'object') return;
    this.chairShip = s.chairShip ?? 0;
    this.sailed = this.g.players.map((_, i) => s.sailed?.[i] ?? 0);
    this.sea?.loadState(s.sea);
  }

  // ---------------------------------------------------------------- the two halves

  /** On the other half than whoever acts now (the city's dogs and passers-by, and the day's settlement, act in the city). */
  elsewhere(g: Game, p: Player): boolean {
    if (!this.sea) return false;
    const actor = !g.settling && g.current < g.players.length ? this.atSea(g.current) : false;
    return this.atSea(p) !== actor;
  }
  dropZone(n: BoardNode): boolean { return n.id <= this.base; }
  marketsOff(_g: Game, p: Player): boolean { return this.atSea(p); }
  /**
   * No 黑市 once every ship still playing is at sea — from the first day when the game starts there (the user 2026-12-08:
   * 「海上沒有黑市 但每個月結算完之後 還是會提示 本月黑市新進貨」): nothing is stocked, nothing is announced.
   */
  get noBlackMarket(): boolean { return !!this.sea && this.g.players.filter(q => !q.bankrupt).every(q => this.atSea(q)); }
  /** …and no 「上市公司分紅」 table on the 15th then (the user 2026-12-08): nobody out there trades shares; a share held from the city is still paid. */
  get quietDividends(): boolean { return this.noBlackMarket; }
  /** …and no bank report on the 1st then (the user 2026-12-08): the computers' ships carry all their money, their deposits read 0. */
  get quietMonth(): boolean { return this.noBlackMarket; }
  /** …and no 物價指數 (the sea's rule). */
  get noPriceIndex(): boolean { return this.noBlackMarket; }

  daily(): void { this.sea?.daily(); }
  /** At sea, short of money: the cargo is sold before bankruptcy (ShengshiSeaRules.raise); in the city as ever. */
  /** At sea the banks are the sea's own 錢莊 (no loans: the user 2026-11-30), and the shops sell only what goes aboard (docs/rules/39 §5). */
  *bankVisit(g: Game, p: Player): Flow<boolean> { return this.atSea(p) ? yield* this.sea!.bankVisit(g, p) : false; }
  shopOnly(g: Game, p: Player) { return this.atSea(p) ? this.sea!.shopOnly(g, p) : undefined; }
  /** A blast stays on the half of whoever set it off: the city's as ever, the sea's without plots. */
  blastZone(g: Game, p: Player): { node(n: BoardNode): boolean; plots: boolean; aim?(n: BoardNode): boolean; berth?(n: BoardNode, q: Player): boolean } | undefined {
    if (!this.sea) return undefined;
    const sea = this.atSea(p), node = (n: BoardNode) => (n.id > this.base) === sea;
    if (!sea) return { node, plots: true };
    const z = this.sea.blastZone(g, p);
    return { node, plots: false, aim: n => node(n) && z.aim(n), berth: (n, q) => node(n) && z.berth(n, q) };   // (not under the clouds)
  }
  cardEffect(g: Game, p: Player, id: number, human: boolean): Flow<boolean> | undefined { return this.atSea(p) ? this.sea!.cardEffect(g, p, id, human) : undefined; }
  aiCardEffect(g: Game, p: Player, id: number): boolean | undefined { return this.atSea(p) ? this.sea!.aiCardEffect(g, p, id) : undefined; }
  cardText(g: Game, p: Player, id: number): string | undefined { return this.atSea(p) ? this.sea!.cardText(g, p, id) : undefined; }
  turned(g: Game, q: Player): void { if (this.atSea(q)) this.sea!.turned(g, q); }
  stayLabel(_g: Game, p: Player): string | undefined { return this.atSea(p) ? this.sea!.stayLabel() : undefined; }
  moved(g: Game, q: Player): void { if (this.atSea(q)) this.sea!.moved(g, q); }
  /** The roaming ships (docs/rules/38 §七): a 傳送機 used at sea may move them; the board draws them. */
  drifters(g: Game, p: Player) { return this.atSea(p) ? this.sea!.drifters(g, p) : []; }
  drifterBerth(g: Game, id: number, n: number): boolean { return !!this.sea && n > this.base && this.sea.drifterBerth(g, id, n); }
  drifterMove(g: Game, id: number, n: number): void { this.sea?.drifterMove(g, id, n); }
  roamShown() { return this.sea?.roamShown() ?? []; }
  *course(g: Game, p: Player): Flow { if (this.atSea(p)) yield* this.sea!.course(g, p); }
  /** At sea nobody goes to a hospital or a prison: a mine, a time bomb, a missile cost cargo (ShengshiSeaRules.sendTo). */
  *sendTo(g: Game, p: Player, place: 'hospital' | 'prison', days: number, by?: BlastBy): Flow<boolean> {
    return this.atSea(p) ? yield* this.sea!.sendTo(g, p, place, days, by) : false;
  }
  *raise(g: Game, p: Player, need: number): Flow<number | undefined> { return this.atSea(p) ? yield* this.sea!.raise(g, p, need) : undefined; }
  inDebt(g: Game, p: Player): boolean { return this.atSea(p) && this.sea!.inDebt(g, p); }
  extraWorth(p: Player): number { return this.atSea(p) ? this.sea!.extraWorth(p) : 0; }
  steer(g: Game, p: number, at: number): number | undefined { return this.atSea(p) ? this.sea!.steer(g, p, at) : undefined; }
  *rollDice(g: Game, p: Player): Flow<number[] | undefined> { return this.atSea(p) ? yield* this.sea!.rollDice(g, p) : undefined; }
  fullSpeedOffered(g: Game, p: Player): boolean { return this.atSea(p) && this.sea!.fullSpeedOffered(g, p); }
  turnAnswered(g: Game, p: Player, a: TurnAnswer | undefined): void { if (this.atSea(p)) this.sea!.turnAnswered(g, p, a); }
  *turnNav(g: Game, p: Player, to: string): Flow { if (this.atSea(p)) yield* this.sea!.turnNav(g, p, to); }
  *aiTools(g: Game, p: Player): Flow<boolean> { return this.atSea(p) ? yield* this.sea!.aiTools(g, p) : false; }
  *news(g: Game, p: Player): Flow<boolean> { return this.atSea(p) ? true : yield* this.city.news(g, p); }
  *fate(g: Game, p: Player): Flow<boolean> { return this.atSea(p) ? true : yield* this.city.fate(g, p); }

  *turnHold(g: Game, p: Player): Flow<boolean> {
    if (this.atSea(p)) {
      // a ship lying in 南京's harbour that has entered no port yet — one just bought in the city, or a game saved on its
      // first day when every ship still started there: the port call first — goods and supplies — then it sails
      if (!this.sea!.ship(p).ports.length && p.node === this.sea!.homeNode()) { yield* this.sea!.embark(p); if (g.over || !p.whoPlays) return true; }
      return yield* this.sea!.turnHold(g, p);
    }
    // the last one in the city (everyone else at sea): put to sea now (the user 2026-11-30)
    if (this.sea && this.lastInCity(p)) { yield* this.dock(p, true); return true; }
    // a year in the city: everyone still there is put to sea
    if (this.sea && this.g.daysElapsed >= SS_CITY_DAYS && !this.g.isBeggar(p)) { yield* this.dock(p, true, true); return true; }
    return false;
  }

  /** Passing the yard with the ship's price in cash: 「進船塢嗎」 — a yes ends the walk there. */
  *step(g: Game, p: Player, left: number): Flow<number> {
    if (this.atSea(p)) return yield* this.sea!.step(g, p, left);
    if (!this.yard || left <= 0 || p.node !== this.yard || g.isBeggar(p) || !shipOnSale(g.daysElapsed)) return left;
    const price = this.cost(p);
    if (g.isHuman(p)) {
      // (not enough: passing said nothing — the user 2026-11-30; since 2026-12-06 「六十天以後路過就出提示」: what the ship
      // costs and how much the deposit is short, and the walk goes on)
      if (p.bank < price) { yield* g.say(undefined, `路過龍江寶船廠\n海船 ${money(price)} 元，從錢莊存款裡扣\n您的存款還差 ${money(price - Math.max(0, p.bank))} 元`); return left; }
      const yes = yield ask({ t: 'yesno', p: p.id, kind: 'ss-dock-pass', text: this.freeShip(p) ? '路過龍江寶船廠\n董事長，船廠為您備好了一艘海船，不用付船錢\n\n要進船塢嗎？' : `路過龍江寶船廠\n存款夠買一艘海船了（${money(price)} 元）\n\n要進船塢嗎？` });
      return yes ? 0 : left;
    }
    return this.aiSails(p) ? 0 : left;
  }

  *landSquare(g: Game, p: Player, n: BoardNode): Flow<boolean> {
    if (this.atSea(p)) return yield* this.sea!.landSquare(g, p, n);
    if (this.yard && n.id === this.yard && !g.isBeggar(p)) { yield* this.dock(p, false); return true; }
    return false;
  }

  // ---------------------------------------------------------------- the dock

  private lastInCity(p: Player): boolean {
    // (not bankrupt: a player who has not landed yet — whoPlays 0 until their first turn — is still in the city)
    const others = this.g.players.filter(q => q.id !== p.id && !q.bankrupt);
    return others.length > 0 && others.every(q => this.atSea(q));
  }

  /**
   * A computer buys the ship as a human may: once it is sold, with the price in its deposit (the user 2026-12-06) — and
   * only when what it would sail with (cash, deposit, stocks and lots all sold, less its loan) leaves AI_SPARE to trade
   * with; short of that it stays and saves on, unless waiting has stopped helping (below).
   */
  private aiSails(p: Player): boolean {
    if (!shipOnSale(this.g.daysElapsed) || p.bank < this.cost(p)) return false;
    const s = this.sheet(p), left = s.funds - s.loan;
    if (left >= AI_SPARE) return true;
    // short of it, waiting only helps while the ship is not running away: from day SS_SHIP_DAYS it is dearer by
    // SS_SHIP_PER_DAY a day — more than a deposit of this size earns — until somebody sails. Then it goes with what
    // it has (mine, 2026-12-06: with the rule kept strictly, in half of the games tried no computer sailed at all).
    return left >= 0 && this.g.daysElapsed >= SS_SHIP_DAYS && !this.firstSail();
  }

  // ---------------------------------------------------------------- a computer saves for its ship (SS_SAVE_*)

  /** A computer still in the city (托管 too): it plays to save. */
  private saver(p: Player): SsSaver | undefined {
    if (!this.sea || this.atSea(p) || this.g.isHuman(p) || this.g.isBeggar(p)) return undefined;
    return SS_SAVERS[this.g.aiLevel(p)] ?? SS_SAVERS[0];
  }

  /** At an ATM: everything above its working cash into the deposit; short of cash, some back — only from what the deposit holds above the ship's price. At the bank's counter: no loans. */
  aiAtm(g: Game, p: Player, counter = false): boolean {
    // (at sea the 錢莊 is the sea's own — ShengshiSeaRules.bankVisit; should the usual bank ever be reached there, the same)
    if (this.sea && this.atSea(p) && !g.isHuman(p)) { this.sea.aiBank(p); return true; }
    const sv = this.saver(p);
    if (!sv) return false;
    if (counter) {
      // the counter: a loan is paid back as soon as the money is there, and none is taken (a loan in the deposit is no saving)
      if (p.loan && p.cash + p.bank >= p.loan) {
        const x = p.loan, fromBank = Math.min(x, p.bank);
        p.bank -= fromBank; p.cash -= x - fromBank;
        p.loan = 0; p.loanDue = 0;
      }
      return true;
    }
    const keep = sv.cash * g.priceIndex;
    if (p.cash > keep) { p.bank += p.cash - keep; p.cash = keep; }
    else if (p.cash < keep / 3 && !p.noLoan) {
      const x = Math.max(0, Math.min(keep - p.cash, p.bank - this.cost(p)));
      p.bank -= x; p.cash += x;
    }
    return true;
  }

  /**
   * A lot, a plot or a level for `cost`: in the first SS_SAVE_BY days only, from its cash (a little kept for tolls),
   * and while its money stays above the starting fund less its level's share for lots (SsSaver.lots).
   */
  aiSpend(g: Game, p: Player, cost: number): boolean | undefined {
    const sv = this.saver(p);
    if (!sv) return undefined;
    if (g.daysElapsed >= SS_SAVE_BY || cost > p.cash - 3000 * g.priceIndex) return false;
    const money = p.cash + p.bank + g.stocks.shareValue(p) - p.loan;
    return money - cost >= g.fund * (1 - sv.lots);
  }

  /**
   * Its shares, from what everyone sees (today's prices and their history), one turn in SsSaver.every: a holding that
   * is up SS_SAVE_GAIN is sold into the deposit (the better levels also one a little up that turns down, and cut one
   * that keeps falling); with the ship within reach — the yard selling in three days or already, the deposit short of
   * the price but covering it with the shares — everything is sold. Then it buys: the stock furthest under its long
   * average that has started back up, with no more than its level's share in shares, and never out of the ship's
   * price once the deposit holds it.
   */
  *aiShares(g: Game, p: Player): Flow<boolean> {
    const sv = this.saver(p);
    if (!sv) return false;
    const m = g.stocks;
    if (!m.open() || g.facOff('noStocks')) return true;
    const price = this.cost(p), near = g.daysElapsed >= SS_SHIP_FROM - 3;
    const all = near && p.bank < price && p.bank + m.shareValue(p) >= price;
    if (!all && sv.every > 1 && g.rng.below(sv.every) !== 0) return true;
    for (let slot = 0; slot < 12; slot++) {
      const st = m.stocks[slot], h = m.holding(p.id, slot);
      if (!h.shares || st.suspendDays || !h.avgCost || st.price <= st.prevClose * 0.905) continue;   // (limit down: no buyers)
      const gain = st.price / h.avgCost - 1, avg6 = m.recentAverage(slot, 6), avg24 = m.recentAverage(slot, 24);
      const turning = avg6 > 0 && avg24 > 0 && avg6 < avg24;
      if (!(all || gain >= SS_SAVE_GAIN || (sv.cut && gain <= -SS_SAVE_LOSS && turning))) continue;
      const n = h.shares;
      m.sell(p, slot, n, true);
      yield { t: 'fx', kind: 'stock-trade', p: p.id, data: { slot, n, buy: false } };
      yield* g.say(undefined, `${g.name(p.id)}\n\n賣出${st.name}${n}張`);
      if (g.over || !p.whoPlays) return true;
    }
    if (near && p.bank < price && p.bank + m.shareValue(p) >= price) return true;   // (a holding it could not sell today: nothing more is risked)
    const held = m.shareValue(p);
    const budget = Math.min((p.bank + held) * sv.shares - held, p.bank >= price ? p.bank - price : p.bank - 20000 * g.priceIndex);
    if (budget <= 0) return true;
    let pick = -1, best = 0.03;
    for (let slot = 0; slot < 12; slot++) {
      const st = m.stocks[slot];
      if (st.suspendDays || st.turnQuota <= 0 || st.price <= 0 || st.price >= st.prevClose * 1.095) continue;   // (limit up: no sellers)
      const avg24 = m.recentAverage(slot, 24), avg3 = m.recentAverage(slot, 3);
      if (!avg24 || !avg3 || st.price <= avg3) continue;   // (still falling)
      const dip = 1 - st.price / avg24;
      if (dip > best) { best = dip; pick = slot; }
    }
    if (pick < 0) return true;
    const st = m.stocks[pick], n = Math.min(Math.trunc(budget / st.price), st.turnQuota);
    if (n <= 0) return true;
    const changed = m.buyMarket(p, pick, n);
    yield { t: 'fx', kind: 'stock-trade', p: p.id, data: { slot: pick, n, buy: true } };
    yield* g.say(undefined, `${g.name(p.id)}\n\n買進${st.name}${n}張`);
    if (changed) yield { t: 'board' };
    return true;
  }

  /**
   * What a lot or a plot sells for at the dock: one toll at its level (the user 2026-11-30, docs/rules/39 §1), at the
   * price index.
   */
  private lotCash(l: Land): number { return (l.chain ? 2000 : l.tolls[l.level] ?? 0) * this.g.priceIndex; }
  private plotCash(f: Facility): number { return (f.fees[Math.max(1, f.level)] ?? 0) * this.g.priceIndex; }

  /** What sailing would bring p, nothing sold yet. */
  sheet(p: Player): SsDockSheet {
    const g = this.g, me = p.id + 1, price = this.cost(p);
    let lots = 0, lotsCash = 0;
    const detail: SsDockLine[] = [];
    const level = (n: number) => (n > 0 ? `${n} 級，按一次過路費` : '空地，按一次過路費');
    for (const l of g.board.lands) if (l.owner === me) { lots++; lotsCash += this.lotCash(l); detail.push({ label: l.name, note: l.chain ? '連鎖店，按一次過路費' : level(l.level), amount: Math.round(this.lotCash(l)), unit: '元' }); }
    for (const f of g.board.facilities) if (f.owner === me) { lots++; lotsCash += this.plotCash(f); detail.push({ label: f.name, note: level(f.level), amount: Math.round(this.plotCash(f)), unit: '元' }); }
    lotsCash = Math.round(lotsCash);
    const stocks = Math.round(g.stocks.shareValue(p) + g.stocks.positionsValue(p));
    g.stocks.holdings[p.id]?.forEach((h, i) => { if (h.shares > 0) detail.push({ label: g.stocks.stocks[i].name, note: `${money(h.shares)} 股 × ${Math.round(g.stocks.stocks[i].price * 100) / 100} 元`, amount: Math.trunc(h.shares * g.stocks.stocks[i].price), unit: '元' }); });
    const lever = Math.round(g.stocks.positionsValue(p));
    if (lever) detail.push({ label: '槓桿倉位', note: '按今天的市價平倉', amount: lever, unit: '元' });
    const items: string[] = [], aboard: string[] = [];
    let points = 0;
    for (const id of p.cards) {
      if (SS_ABOARD_CARDS.includes(id)) aboard.push(cardName(id));
      else { items.push(cardName(id)); points += CARDS[id - 1]?.price ?? 0; }
    }
    p.tools.forEach((n, i) => {
      const t = TOOLS.find(x => x.id === i + 1);
      if (!n || !t) return;
      if (SS_ABOARD_TOOLS.includes(t.id)) aboard.push(n > 1 ? `${t.name} ×${n}` : t.name);
      else { items.push(n > 1 ? `${t.name} ×${n}` : t.name); points += t.price * n; }
    });
    const sold = p.cash + lotsCash + stocks, rest = Math.max(0, price - p.bank);
    return { price, cash: p.cash, lots, lotsCash, stocks, bank: p.bank, loan: p.loan, points, items, aboard, funds: sold + p.bank - price,
      cashAfter: Math.max(0, sold - rest), bankAfter: Math.max(0, p.bank - price), detail };
  }

  private lines(s: SsDockSheet): SsDockLine[] {
    const out: SsDockLine[] = [{ label: '手上的現金', amount: s.cash, unit: '元' }, { label: '錢莊存款', amount: s.bank, unit: '元' }];
    if (s.lots) out.push({ label: `地產 ${s.lots} 處`, note: '每處按一次過路費賣回錢莊', amount: s.lotsCash, unit: '元' });
    if (s.stocks) out.push({ label: '股票', note: '按今天的市價全部賣出', amount: s.stocks, unit: '元' });
    if (!s.price) out.push({ label: '海船一艘（董事長的）', note: '龍江船廠為董事長備好的，不用付船錢', amount: 0, unit: '元' });
    else out.push({ label: '海船一艘（從存款裡扣）', note: this.firstSail() ? '已經有人出海，每天便宜 1%' : this.g.daysElapsed <= SS_SHIP_DAYS ? `第 ${SS_SHIP_DAYS} 天以後每天漲 ${money(SS_SHIP_PER_DAY)} 元` : `每天漲 ${money(SS_SHIP_PER_DAY)} 元`, amount: -s.price, unit: '元' });
    if (s.points) out.push({ label: '帶不上船的卡片和道具', note: s.items.join('、'), amount: s.points, unit: '點券' });
    return out;
  }

  /** The dock: a human's screen, a computer's decision. `forced`: the last one in the city — or, `year`, everyone after a year there — sails whatever they have. */
  private *dock(p: Player, forced: boolean, year = false): Flow {
    const g = this.g, price = this.cost(p), free = this.freeShip(p);
    // (its own quay and hostess — tools/tycoon-art/nanjing_extra.py; it borrowed 南洋's yard until 2026-12-06)
    const look = { bg: 'yard-NJ', host: 'NJ-yard' };
    if (!g.isHuman(p)) {
      if (forced) yield* g.say(p.id, year ? `在南京城已經滿一年，朝廷派船送${g.name(p.id)}出海` : `南京城裡只剩${g.name(p.id)}一個人了，朝廷派船送他出海`);
      else if (!this.aiSails(p)) return;
      yield* this.sail(p, forced);
      return;
    }
    const open = forced || shipOnSale(g.daysElapsed), wait = SS_SHIP_FROM - g.daysElapsed;
    const sheet = this.sheet(p), can = open && (forced || p.bank >= price);
    const say = !open ? `歡迎來到龍江寶船廠。海船還在造，第 ${SS_SHIP_FROM} 天才開始賣，還要等 ${wait} 天。到時候一艘 ${money(SS_SHIP_BASE)} 元，第 ${SS_SHIP_DAYS} 天起每天漲 ${money(SS_SHIP_PER_DAY)} 元。`
      : forced ? `${year ? '您在南京城已經滿一年了。朝廷有令，城裡的商人今天一律出海' : '南京城裡只剩您一位了，城裡的生意也做不下去'}。朝廷撥了一艘海船，城裡的產業一併變賣，今天就送您出海。${sheet.funds < SS_LAST_FUNDS ? `盤纏不夠的，補足到 ${money(SS_LAST_FUNDS)} 元。` : ''}`
      : free ? '董事長，這有一艘為您準備好的船，您可以直接出海，不用付船錢。上了船，城裡的產業全部變賣成現金，今天就出海，再也不回城裡了。'
      : can ? `歡迎來到龍江寶船廠。一艘海船 ${money(price)} 元，從錢莊的存款裡扣，您的存款夠了。買了船，城裡的產業全部變賣成現金，今天就出海，再也不回城裡了。`
        : `歡迎來到龍江寶船廠。一艘海船要 ${money(price)} 元，從錢莊的存款裡扣。您的存款只有 ${money(Math.max(0, p.bank))} 元，至少要存到 ${money(price)} 元再來。${this.firstSail() ? '已經有人出海了，船價每天便宜 1%。' : ''}`;
    const q: SsDockAsk = { t: 'ss-dock', p: p.id, title: '龍江寶船廠', say, ...look, day: g.daysElapsed, can, ...(forced ? { forced: true } : {}), ...(forced && year ? { year: true } : {}), ...(open ? {} : { opens: SS_SHIP_FROM }), ...(this.firstSail() ? { falling: true } : {}), sheet, lines: this.lines(sheet) };
    const a = yield ask(q);
    if (forced || (can && a === 1 && p.bank >= this.cost(p))) yield* this.sail(p, forced);
  }

  /**
   * Buys the ship and puts to sea: the lots and stocks into cash, what is no use at sea into 點券, the ship off the deposit, the
   * player on 南京's harbour square for a first port call. The loan sails with them (due as ever, from the cash).
   */
  *sail(p: Player, forced = false): Flow {
    const g = this.g, sea = this.sea!, me = p.id + 1, free = !forced && this.freeShip(p), price = free ? 0 : this.price();
    const before = this.sheet(p), cash0 = p.cash, bank0 = p.bank;
    // the stocks and 槓桿 positions at the market; what they bring is cash (the deposit stays as it is)
    for (let slot = 0; slot < 12; slot++) { const n = g.stocks.holdings[p.id]?.[slot]?.shares ?? 0; if (n > 0) g.stocks.sell(p, slot, n, true); }
    for (const x of g.stocks.positions.filter(y => y.p === p.id)) yield* g.stocks.closePosition(p, x.id);
    // every lot and plot back to the bank for one toll at its level; the companies' chairs given up
    let lots = 0;
    for (const l of g.board.lands) if (l.owner === me) { lots += this.lotCash(l); l.owner = 0; l.expire = 0; }
    for (const f of g.board.facilities) if (f.owner === me) { lots += this.plotCash(f); f.owner = 0; f.expire = 0; }
    if (free) this.chairShip = me;   // (the 董事長's ship is gone with them)
    for (const c of g.board.companies) if (c.controller === me) c.controller = 0;
    p.cash = cash0 + (p.cash + p.bank - cash0 - bank0) + Math.round(lots);
    p.bank = bank0;
    // what is no use at sea, back to the shops for its price in 點券
    let points = 0;
    for (const id of [...p.cards]) if (!SS_ABOARD_CARDS.includes(id) && g.cards.consume(p, id)) points += CARDS[id - 1]?.price ?? 0;
    for (const t of TOOLS) if (!SS_ABOARD_TOOLS.includes(t.id)) while (p.tools[t.id - 1] > 0) { g.tools.consume(p, t.id); points += t.price; }
    p.points += points;
    // nothing of the city follows aboard: the god, a bomb carried, an ally, the ride
    g.objects.detachAll(p);
    if (p.ally) { const a = g.players[p.ally - 1]; if (a && a.ally === me) { a.ally = 0; a.allyDays = 0; } p.ally = 0; p.allyDays = 0; }
    Object.assign(p, { traffic: 0, dice: 1, stay: 0, turtle: 0, sleep: 0, sleepwalk: 0, insurance: 0 });
    // the ship: off the deposit (the user 2026-12-04: 「用存款買…手握著現金是不動的，存款扣掉二十萬」 — cash carried to
    // the yard could be robbed on the way); what the deposit does not cover — a computer's, the last one's — off the
    // cash; the last one in the city is given the rest, and SS_LAST_FUNDS to start with.
    // (not a payment to anyone: no 「一次付出」 task, no toll paid in the statistics)
    const fromBank = Math.max(0, Math.min(p.bank, price)), fromCash = Math.max(0, Math.min(p.cash, price - fromBank)), pay = fromBank + fromCash;
    p.bank -= fromBank; p.cash -= fromCash;
    let gift = 0;
    if (forced && p.cash + p.bank < SS_LAST_FUNDS) { gift = SS_LAST_FUNDS - p.cash - p.bank; p.cash += gift; }
    // out of the city, onto the harbour
    const home = sea.at.get(SS_HOME)![0], n = g.node(home), back = n.adjacent.find(Boolean) ?? home, from = g.node(back);
    // (the first ship of the game: every screen plays the cutscene — the user 2026-12-04: 「只有第一個出海的人有動畫」)
    const first = !this.sailed.some(d => d > 0);
    this.sailed[p.id] = Math.max(1, g.daysElapsed);
    p.node = home; p.lastNode = back; p.dir = Game.direction(n.x - from.x, n.y - from.y);
    yield { t: 'board' };
    yield { t: 'fx', kind: 'ss-sail', p: p.id, node: home, data: { price: pay, funds: p.cash, deposit: p.bank, points, gift, forced, lots: before.lots, lotsCash: Math.round(lots), stocks: before.stocks, bank: before.bank, day: g.daysElapsed, human: g.isHuman(p), first } };
    yield { t: 'teleport', p: p.id, node: home };
    yield* g.say(p.id, free ? `龍江船廠的董事長${g.name(p.id)}坐上備好的海船，從南京出海了！` : `${g.name(p.id)}買下海船，從南京出海了！`, `${g.name(p.id)}買下海船出海（船價 ${money(pay)} 元，帶現金 ${money(p.cash)} 元、存款 ${money(p.bank)} 元上船）`);
    yield* sea.embark(p);
  }
}

MAP_RULES[NANJING_MAP] = g => new ShengshiRules(g);
