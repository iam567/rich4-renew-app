/**
 * 盛世起航 · 航海圖's rules, part one (the user 2026-11-30 / 12-02; docs/rules/38–40, memory rich4-shengshi-qihang):
 * the voyage itself. The sea chart is map 113 (editor/maker_sea.py → tools/tycoon-art/sea_ground.py; Board.seaKeys names
 * every station and village square).
 *
 * - ONE die. Every ship starts at 南京 and may leave it only west (寧波); 南京 is home again only from 長崎關.
 * - Stations: the 34 ports (南京 too), six gates, the 補給島. Between two stations a ship keeps to its lane. On a station at
 *   the start of its turn the player picks where to sail next (the next stations its lanes reach; a port's name is shown
 *   only once some ship has been on it — 「港口名字不踩上去那一瞬間不知道」).
 * - Passing a port asks 「到達 xx 港，是否進港」: entering ends the walk there (the stop); not entering, the player picks the
 *   lane on (never straight back). Stopping on it is entering.
 * - A port: sell the goods aboard that it buys, buy its own goods, then 「要不要補給」 (the free hold filled at 1,000 a box).
 *   Prices (docs/rules/39 §2): the port's buying multiplier per good (0.8–2.5 a game, ≥ 3 ports at 1.8+ for each good,
 *   one of them in its region or the next), the month's market (0.8–1.2), the 買賣衝擊 (3 % a box at that port, 1 % for the
 *   region's other goods of the class, ±60 %, back in a week), the first opener's 10 %, all clamped to 0.3–5 × the base.
 *   A port's price list is known once a ship has entered it (shared, as the clouds).
 * - Gates (the user 2026-12-02): stopping on a closed gate offers the next region's pass — its price paid, 聲望 only
 *   checked (cash counting for at most a third of the level); one player's pass opens it for everyone, both of that
 *   region's gates; the region before it is lit whole; the first opener gets 100 聲望 and buys 10 % cheaper and sells 10 %
 *   dearer in the new region the whole game. A closed gate reached with steps left turns the ship back, the rest of the
 *   roll sailed back. 長崎關 is checked ship by ship (聲望 500, five kinds of goods aboard, been to 麻林); through it, 南京
 *   reached first wins the game.
 * - The clouds (ui/sea-fog.ts): every square a ship has been on, and the regions lit whole (`fogLog`, saved).
 *
 * - The ships that roam the sea (§七; `roam`, saved): eight and the 西洋帆船, a day's sail each day, met when a player's
 *   ship comes over their square (meet); three of them sail alongside for ten turns (follower, luck, followTurn).
 *
 * - The four mini-games (§八; miniGame): a 小遊戲 square draws 牽星定位, 掌舵過礁, 炮打海盜船 or 記旗號. A human plays it
 *   (the question 'ss-game' → { score }, ui/screens/ss-games.ts); a computer's score is a fair draw by its level
 *   (aiGame: cleared outright 10 / 20 / 25 / 30 % of the time, SS_GAME_CLEAR; else SS_GAME_AI). gameScore keeps a score inside the game's range, gamePay turns it into 點券, cash × the
 *   price index, and 聲望 for sinking the pirates.
 */
import { Game, MAP_RULES, type BlastBy, type MapRules } from './game';
import type { BoardNode } from './board';
import { ask as askStep, type Flow } from './flow';
import type { Ask } from './types';
/** A question of the standard kinds, or the sea counter (its own screen, ui/screens/ss-desk.ts). */
const ask = (q: Ask | SsDeskAsk | SsChoiceAsk | SsGameAsk) => askStep(q as unknown as Ask);
import type { PickSpot, Player, TurnAnswer } from './types';
import { OBJECT_NAMES } from './modules/objects';
import { Rng, daySeed } from './rng';
import { daysBetween, month, year } from './date';
import { SS_DISCOVERIES, SS_FEAST_COST, SS_FEAST_ODDS, SS_FINDS_MAX, SS_GRADES, SS_MOODS, SS_REPORT } from './shengshi-finds';
import { SS_FEAST_AFTER, SS_VILLAGE_TALK } from './shengshi-talk';
import { SS_CARD_USE, SS_TOOL_USE, SS_ENCOUNTERS, SS_BONUS_GIFT, SS_FREE_OVER, SS_GIFT_UNDER, SS_LUCK, SS_LUCK_DAYS, SS_LUCK_STEP, SS_MOVES, SS_MOVE_SHARE, SS_NEWS, SS_NEWS_DAYS, type SsEffect, type SsEncounter, type SsMove, type SsNewsTpl, type SsOption, type SsOutcome } from './shengshi-events';
import { cardDef, cardName, cardPrice } from './modules/cards';
import { MAX_HELD, TOOLS, sellPrice } from './modules/tools';
import { MoveEngine } from './move-events';
import { WheelKind } from './modules/wheel';
import { SeaCaptain } from './shengshi-ai';
import {
  SS_ROAM, SS_ROAM_ALWAYS, SS_ROAM_EITHER, SS_ROAM_FOLLOW, SS_ROAM_STEPS, SS_ROAM_TOOLS, SS_ROAM_TRUE, SS_ROAM_TURNS, SS_ROAM_WEST_REP, type SsRoamKind,
  SS_CLAMP, SS_FAR_PORT, SS_FIRST_BUY, SS_FIRST_REP, SS_FIRST_SELL, SS_GATES, SS_GOODS, SS_HOLD, SS_HOME, SS_HOME_KINDS,
  SS_HOME_REP, SS_HOME_WEALTH, SS_REP_CASH_MAX, SS_IMPACT_CAP, SS_IMPACT_CLASS, SS_IMPACT_DAYS, SS_IMPACT_PORT, SS_ISLE, SS_MONTHLY, SS_MULT, SS_OWN_BUYBACK, SS_PASSES, SS_PORT_OWN, SS_PORTS,
  SS_ABOUT, SS_HOME_GOODS, SS_PORT_EXTRAS, SS_RARE_DAYS, SS_FULL_SPEED, SS_QUEST_STARS, SS_QUESTS_MAX, SS_REGIONS, SS_REP_CASH, ssRepCashCap, SS_YARD, SS_YARD_ABOUT, type SsUpgrade, SS_RESTOCK_DAYS, SS_STOCK, SS_SUPPLY_PRICE, SS_DUMP, type SsRegion,
} from './shengshi-data';
import { SS_AI_MISSILE, SS_BANK_PORTS, SS_BLAST, SS_CARD_PCT, SS_SEAL_DAYS, SS_SEA_CARDS, SS_SEA_TOOLS, SS_SHOP_PORTS, SS_TOOL_PRICE } from './shengshi-data';
import { SS_BUY_QUEST, SS_HAUL_FINE, SS_COACH_FEE, SS_MALL_FEE, SS_RESORT_FEE, SS_VILLAGE_BUILD, SS_VILLAGE_SEIZE, SS_VILLAGE_HEAD_REP, SS_VILLAGE_TOP_REP, SS_VILLAGE_KINDS, type SsVillageKind } from './shengshi-data';
import { SS_CANNON, SS_FLAGS, SS_GAMES, SS_GAME_AI, SS_GAME_CLEAR, SS_GAME_FULL, SS_GAME_NAME, SS_HELM, SS_STAR, type SsGameKind } from './shengshi-data';

export const SEA_MAP = 113;

/** A 發現物 on the 學院's counter: what the 學院 gives for it, and what a 行會 would. */
export interface SsFindCard { id: number; name: string; grade: string; kind: string; region: string; about: string; rep: number; cash: number; guildRep: number; guildCash: number; /** the quest in hand asks for this one */ quest?: boolean }
/** A quest on the 行會's counter. */
/** 行會 quests: a letter to a port; 運貨 (haul) — the 行會's boxes carried to a port; 採購 (cargo) — boxes bought and handed in; a 發現物. */
export type SsQuestKind = 'letter' | 'cargo' | 'haul' | 'find';
export interface SsQuestCard { tag: string; title: string; star: number; kind: SsQuestKind; reward: number; rep: number; days: number; img: number; how: string; /** an offer that cannot be taken now: why (told under it; pressing 接受任務 says so in a window) */ off?: string; progress?: string; /** in hand: it can be handed in now; a few words for its chip */ ready?: boolean; short?: string }
/** A 行會 route quest (docs/rules/38 §9): a letter to a port, or boxes of a good brought to any 行會. */
export interface SsQuest { kind: SsQuestKind; star: number; port?: string; good?: string; n?: number; /** find: the lowest grade, and a kind maybe */ grade?: string; dkind?: string; reward: number; due: number; done?: boolean }
/** The course question (ui/screens/ss-course.ts): the ways on from a station. Answer: the option's index. */
export interface SsCourseOption { dir: string; name: string; kind: 'port' | 'gate' | 'isle' | 'sea'; known: boolean; shut: boolean; steps: number; to: number; path: number[]; region: string }
/**
 * An encounter's choice (ui/screens/ss-choice.ts): what the ship met, the ways to take it — what each costs, `off` why it
 * cannot be taken now — and the good outcomes in a hundred (the 媽祖像). Answer: the option's index.
 */
/**
 * A mini-game at sea (ui/screens/ss-games.ts), played by the human who stopped on its square; the answer is its score:
 * 牽星定位 the 點券 (10–100), 掌舵過礁 the seconds held out (0–20), 炮打海盜船 the hits (0–3), 記旗號 the rounds read (0–5).
 */
export interface SsGameAsk { t: 'ss-game'; p: number; game: SsGameKind; index: number }
/** What a mini-game paid (the result card 'ss-game-result' shows it to everyone). */
export interface SsGameResult { game: SsGameKind; score: number; cash: number; points: number; rep: number; human: boolean; /** 「某某打中海盜船 2 炮」 */ how: string; /** 「6,000 元」, 「聲望 +3」 … */ gains: string[] }
export interface SsChoiceAsk { t: 'ss-choice'; p: number; id: string; title: string; text: string; luck: number; options: { label: string; cost: string; off?: string }[] }
/** What an encounter's outcome did: the board's line, and what does it. */
type SsDid = { line: string; act?: () => Flow<unknown> };
export interface SsCourseAsk { t: 'ss-course'; p: number; from: number; fromName: string; options: SsCourseOption[] }
/** The sea places' counter (ui/screens/ss-desk.ts): one look for all (the user 2026-12-02). */
export type SsDeskKind = 'port' | 'gate' | 'isle' | 'yard' | 'academy' | 'guild' | 'village' | 'bank' | 'shop';
/** A goods row (or the supplies): sell / buy / supply up to `max` (0 with `off` the reason); `img` the good's picture (-1 the supplies). */
export interface SsRow { key: string; side: 'sell' | 'buy' | 'supply' | 'upgrade'; /** an upgrade row: its name, icon, now and next */ name?: string; icon?: string; now?: string; next?: string; img: number; price: number; max: number; have: number; avg?: number; cls?: string; note?: string; about?: string; off?: string; /** buying: boxes left of the port's stock, a neighbour's good */ stock?: number; stockMax?: number; extra?: boolean; /** selling: boxes of it the quests in hand ask for (全部賣出 leaves them) */ keep?: number }
export interface SsDeskAction { label: string; value: number; note?: string; disabled?: boolean; /** a picture before the label (maker/sea-ui/icon-<icon>.webp) */ icon?: string; /** a second, quieter button */ soft?: boolean }
export interface SsDeskAsk { t: 'ss-desk'; p: number; kind: SsDeskKind; title: string; say: string; /** the background (maker/sea-bg/<bg>.webp) and the hostess (maker/sea-hosts/<host>.webp) */ bg: string; host: string; cash: number; used: number; hold: number; supplies: number; /** what one份 of supplies sells back for here (tap a supply in the hold; absent: not bought here) */ supplyBack?: number; rep: number; /** the goods aboard (the hold drawn) */ cargo: { name: string; img: number; n: number }[]; rows: SsRow[]; actions: SsDeskAction[]; /** a 行會: the quest cards (those in hand first), how many may be held */ quests?: SsQuestCard[]; questsMax?: number; /** a 學院: the 發現物 aboard, how many were handed in before */ finds?: SsFindCard[]; reported?: number; findsMax?: number; /** whom the finds page hands to (a village only shows what was found) */ findsTo?: 'academy' | 'guild' | 'show'; /** a line under the bubble's content (a village: the feast) */ note?: string; /** big news over that line (chosen 村長) */ banner?: { title: string; sub: string }; /** a village: the villagers' mood, its name and step (0 the warmest, drawn green, to 3 the coldest, red) */ mood?: [string, number]; /** a port: what it pays for every good it takes (the price list, known to all now) */ buys?: { name: string; img: number; price: number; cls: string; /** the port that makes it, and its sea */ from: string; sea: string; /** this port's own */ own?: boolean; /** boxes a quest in hand asks of it */ quest?: number }[]; /** a port: the 塘報 in force (what each does, the days left) */ news?: { head: string; note: string; days: number }[]; /** a gate: what its pass (長崎關: its check) asks, each beside what the ship has */ checks?: SsChecks; /** a 錢莊: its sheet */ bank?: SsBankSheet; /** a 道具店: its shelves */ shop?: SsShopSheet; /** what was just done here, told in a window over the page (the yard's upgrade): one button closes the place, whatever is answered */ done?: { title: string; lines: string[]; bad?: boolean } }
/**
 * A gate's conditions on its counter (the user 2026-12-06: 「達到的話、不達到的話，這些數據都在上面這一段標出來」): the pass
 * (`head`, a line under it) and one card for each condition — what is asked, what the ship has, met or how much short.
 */
export interface SsChecks { head: string; sub: string; items: { icon: 'cash' | 'rep' | 'goods' | 'port'; label: string; need: string; have: string; note?: string; ok: boolean; lack: string }[] }
/**
 * A 錢莊 at sea on its counter (the user 2026-12-06: the sea's own look, not the original bank's): the money in hand, the
 * deposit, the loan and the days it has left. Answered with { bank: { cash, repay } } — what to pay back, and the cash to
 * have in hand afterwards (the rest is the deposit). `canWithdraw` false: money goes in only (不能提款).
 */
export interface SsBankSheet { cash: number; bank: number; loan: number; days: number; canWithdraw: boolean }
/** A cell of the 道具店's shelf, or something the ship may sell back: a card or a tool, what it does at sea, its 點券. `off`: why not (sold, no 點券, no room). */
export interface SsShopItem { kind: 'card' | 'tool'; id: number; name: string; use: string; price: number; off?: string }
/** A 道具店 at sea on its counter: the shelf (twelve cells, one a card or a tool, sold once) and what the ship holds, one each (sold back at 90 %; drawn as words). Answered with { shopBuy: cell } / { shopSell: index of `own` }. */
export interface SsShopSheet { points: number; shelf: SsShopItem[]; own: SsShopItem[] }
/** The counter's answer: a button, or a row's trade. */
export type SsDeskAnswer = { act: number } | { buy: string; n: number } | { sell: string; n: number } | { supply: number } | { unsupply: number } | { sellAll: true } | { buyMany: Record<string, number> } | { sellMany: Record<string, number> } | { upgrade: SsUpgrade } | { take: number; /** the quest in hand given up for it (three in hand) */ drop?: number } | { submit: number } | { report: number } | { reportAll: true } | { bank: { cash: number; repay: number } } | { shopBuy: number } | { shopSell: number } | null;
/** Game.transfer's payees here (no account behind them; ui/main.ts names them): a port's trade and supplies, a gate's pass. */
const PORT = -4, GATE = -5, YARD = -6, GUILD = -7, ACADEMY = -8, SEA = -9;
/** The cells of a 道具店's shelf at sea (two rows of six on its counter; the user 2026-12-06: 「放十二個吧，十二個合理」). */
const SS_SHELF = 12;
/** On the 道具店's shelf at every visit (the user 2026-12-08: 「每次進商店 必有遙控骰子和路障」): 遙控骰子, 路障. */
const SS_SHELF_ALWAYS: readonly number[] = [8, 2];
/** 塘報 in force at once (the oldest gives way). */
const SS_NEWS_MAX = 6;
/** A 塘報 in force (an SS_NEWS template drawn): what it touches, by how much (%), until which day. */
export interface SsNewsItem { id: string; head: string; scope: SsNewsTpl['scope']; side: SsNewsTpl['side']; pct: number; until: number; good?: string; port?: string; region?: string; cls?: string }

/** A ship (one per player). */
export interface Ship {
  /** The station sailed for, its remaining squares (path[0] the next), the station last left. 0 / [] none. */
  dest: number;
  path: number[];
  from: number;
  /** 目的港 (the chart's navigation, navWay): the code of the port the ship sails straight for. */
  nav?: string;
  /**
   * 長崎關 has checked this ship and let it through (homeCheck met there): back in 南京 it wins. Until 2026-12-08 the
   * win only asked that the ship came into 南京 from 長崎關's side — and a ship turned back at the shut gate, or dropped
   * on that lane at the start (one start square in ten), came in from there too and won on the spot.
   */
  cleared?: boolean;
  /** Turned by a 轉向卡: its next roll is sailed as it was turned, the 目的港 or not (`heading`). */
  astray?: boolean;
  /** Boxes aboard by good, and what they cost all together (the average shown when selling). */
  cargo: Record<string, number>;
  paid: Record<string, number>;
  supplies: number;
  hold: number;
  /** 聲望 earned (cash counts on top at a check, docs/rules/39 §10). */
  rep: number;
  /** 聲望 bought at 長崎關 so far (SS_REP_CASH_MAX at most; it is in `rep` already). */
  repBought?: number;
  /** Ports entered (麻林 for 長崎關). */
  ports: string[];
  /** The yard's upgrades bought: levels 0–3 (the hold's is in `hold`). */
  sail: number;
  mazu: number;
  holdLv: number;
  /** This roll's extra squares (全速前進), added on the first step; the 全速前進 switch for this roll. */
  extra: number;
  full?: boolean;
  /**
   * The 行會 quests in hand, each with its own last day (the user 2026-12-07: 「改成可以同時接三個任務，多於三個任務再替換其中
   * 一個」「每個任務都有每個任務的到期時間，到期任務消失 扣聲望」): at most SS_QUESTS_MAX. A computer keeps one.
   */
  quests: SsQuest[];
  /** 發現物 found and not handed in yet (SS_DISCOVERIES ids), and those handed in (to whom). */
  finds: number[];
  reported: { id: number; to: 'academy' | 'guild' }[];
  /** Boxes a village pressed on a full ship, on the deck: sold at the next port entered. */
  deck: string[];
  /** From the 事件 squares: the 幸運值 moved by `v` until day `until` (several add up). */
  lucky?: { v: number; until: number }[];
  /** From the 遭遇 squares: the next disaster warded off; the next disaster doubled; the next port pays ± this many %; days still held at a gate. */
  guard?: boolean;
  jinx?: boolean;
  morale?: number;
  held?: number;
  /** Turns still sat out at somebody's 度假村. */
  rest?: number;
  /** 紅卡 / 黑卡 (docs/rules/38 §六): good → the % it sells dearer (cheaper) at the next port this ship enters; gone when it leaves that port. */
  tint?: Record<string, number>;
}

export interface SeaState {
  ships: Ship[];
  /** The regions opened (a pass bought), the first opener of each, the regions lit whole. */
  open: string[];
  first: Record<string, number>;
  /** Squares the clouds opened round, in order (the ships' squares), and the regions lit whole (a pass bought). */
  fogLog: number[];
  lit: string[];
  /** Ports whose name is known (a ship has been on it) and whose price list is known (a ship entered). */
  named: string[];
  known: string[];
  /** 買賣衝擊: `port|good` and `region|good` → [the shift, its daily way back]. */
  impact: Record<string, [number, number]>;
  /** Boxes left to buy: `port|good` → boxes (fractional while filling again; missing: full). */
  stock: Record<string, number>;
  /** 沿岸村莊 by number: the feasts it has had from anyone, and who found its 發現物 (the village is theirs). */
  villages: Record<number, { n: number; owner?: number; /** what its 村長 built there, and its level 1–3 */ kind?: SsVillageKind; lv?: number; /** 查封卡: the day its building opens again (daysElapsed) */ sealed?: number; /** the 聲望 its 村長 has from it (chosen, built to the top): it goes with the village when it is taken */ rep?: number }>;
  /** The 塘報 in force (the market's news, for everyone). */
  news: SsNewsItem[];
  /** The ships that roam the sea (docs/rules/38 §七). */
  roam?: Roamer[];
}

/**
 * A roaming ship: its kind and what it looks like (the 西洋帆船 looks like another), the square it is on and the one it
 * came from, the sea it keeps to; `with` / `turns`: following that player for so many of their turns more (off the
 * board meanwhile); `gone`: the 西洋帆船 after its one meeting.
 */
export interface Roamer { kind: SsRoamKind; look: SsRoamKind; node: number; last: number; region: SsRegion; with?: number; turns?: number; gone?: boolean }

const newShip = (): Ship => ({ dest: 0, path: [], from: 0, cargo: {}, paid: {}, supplies: 0, hold: SS_HOLD, rep: 0, ports: [], sail: 0, mazu: 0, holdLv: 0, extra: 0, finds: [], reported: [], deck: [], quests: [] });
const round100 = (v: number) => Math.max(100, Math.round(v / 100) * 100);
const money = (v: number) => v.toLocaleString('en-US');
const GOOD = Object.fromEntries(SS_GOODS.map(x => [x.name, x]));
const DIRS = ['東', '東南', '南', '西南', '西', '西北', '北', '東北'];
/** 南洋's Chinese ports (their harbour painted Chinese; the region's other ports South-East Asian). */
const CHINA_PORTS = ['NB', 'QZ', 'GZ'];
/** Per sea: village backgrounds painted (maker/sea-bg/village-…) and villagers (maker/sea-hosts/<region>-village-<1..3>.webp). */
const SS_VILLAGE_BGS = 2, SS_VILLAGERS = 3;
/** The regions' names in the art's file names. */
const REGION_KEY: Record<SsRegion, string> = { 南洋: 'nanyang', 西洋: 'xiyang', 西域: 'xiyu', 東非: 'dongfei', 回程: 'huicheng' };

/** A small hash → 0..1 (the month's market per port and good, the same in every replay and after a load). */
function hash01(...k: number[]): number {
  let h = 0x811c9dc5;
  for (const v of k) { h = Math.imul(h ^ (v >>> 0), 0x01000193); h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); h ^= h >>> 15; }
  return (h >>> 0) / 4294967296;
}

export class ShengshiSeaRules implements MapRules {
  /** No 黑市 at sea (the user 2026-12-06: 「到了海上以後禁用黑市」). On 盛世起航 itself the city keeps its own: core/shengshi-voyage.ts marketsOff shuts it for whoever has sailed. */
  readonly noBlackMarket = true;
  /** …and no 「上市公司分紅」 table on the 15th (the user 2026-12-08). */
  readonly quietDividends = true;
  /** …and no bank report on the 1st (the user 2026-12-08: the computers' ships keep no deposit, the list read 0 for all but the player). */
  readonly quietMonth = true;
  /** The sea has no 物價指數 (the user 2026-12-08: 「整個地圖 沒有物價指數，把物價指數去掉」): Game keeps it at 1, the screen does not show it. */
  readonly noPriceIndex = true;
  s: SeaState;
  /** Station code by square id, the squares by code, each square's region (gates none). */
  readonly code = new Map<number, string>();
  readonly at = new Map<string, number[]>();
  readonly regionOf = new Map<number, SsRegion>();
  /** This game's goods per port, and the ports' buying multipliers (`port|good`), drawn once from the game's seed. */
  readonly goods: Record<string, string[]> = {};
  readonly mult: Record<string, number> = {};
  /** The neighbours' goods a port also sells (this game), and their markup there. */
  readonly extras: Record<string, string[]> = {};
  readonly markup: Record<string, number> = {};
  private routeCache = new Map<number, { to: number; path: number[] }[]>();
  /** The computers' judgement at sea, by their level (core/shengshi-ai.ts). */
  readonly captain: SeaCaptain;

  constructor(private readonly g: Game) {
    this.s = { ships: g.players.map(newShip), open: [], first: {}, fogLog: [], lit: [], named: [SS_HOME], known: [], impact: {}, stock: {}, villages: {}, news: [] };
    for (const [id, v] of Object.entries(g.board.seaKeys ?? {})) {
      const n = Number(id);
      if (v.startsWith('V')) continue;
      this.code.set(n, v);
      (this.at.get(v) ?? this.at.set(v, []).get(v)!).push(n);
    }
    this.regions();
    this.market();
    this.spawnRoamers();
    this.captain = new SeaCaptain(g, this);
  }

  saveState(): SeaState { return this.s; }
  loadState(v: unknown): void {
    if (!v || typeof v !== 'object') return;
    const s = structuredClone(v) as SeaState;
    this.s = { ...this.s, ...s, ships: this.g.players.map((_, i) => ({ ...newShip(), ...(s.ships?.[i] ?? {}) })) };
    // a save from before three quests: the one quest it had
    for (const ship of this.s.ships as (Ship & { quest?: SsQuest })[]) {
      if (!Array.isArray(ship.quests)) ship.quests = [];
      if (ship.quest) ship.quests.push(ship.quest);
      delete ship.quest;
    }
  }

  // ---------------------------------------------------------------- the chart

  /** Each square's region: the parts the gates cut the lanes into, named by a port in them. */
  private regions() {
    const isGate = (n: number) => SS_GATES[this.code.get(n) ?? ''] !== undefined;
    const seen = new Set<number>();
    for (const start of this.g.board.nodes) {
      if (seen.has(start.id) || isGate(start.id)) continue;
      const part: number[] = [], stack = [start.id];
      seen.add(start.id);
      while (stack.length) {
        const x = stack.pop()!;
        part.push(x);
        for (const y of this.g.node(x).adjacent) if (y && !seen.has(y) && !isGate(y)) { seen.add(y); stack.push(y); }
      }
      const port = part.map(x => SS_PORTS[this.code.get(x) ?? '']).find(Boolean);
      const reg = port?.region ?? (part.some(x => this.code.get(x) === SS_ISLE) ? '回程' : undefined);
      if (reg) for (const x of part) this.regionOf.set(x, reg);
    }
  }

  /**
   * What a square of the chart is, for the map's info box (the user 2026-12-08: 「所有的小格子都點一下就知道這個格子是幹啥用的」
   * — the 行會, the 學院, the 小遊戲, the 遭遇, the ports and gates said nothing): its name, then what it does.
   */
  squareNote(_g: Game, n: BoardNode): string[] | undefined {
    const g = this.g, c = this.code.get(n.id);
    if (c) {
      const port = SS_PORTS[c], gate = SS_GATES[c];
      if (c === SS_HOME) return ['南京港（南洋）', `特產：${(this.goods[c] ?? []).join('、')}`, '停在這一格才進港', '過長崎關回來就獲勝'];
      if (port) return [`${port.name}港（${port.region}）`, `特產：${(this.goods[c] ?? []).join('、')}`, '停在這一格才進港', '任務港口路過可進'];
      if (gate?.opens === 'home') return [gate.name, `聲望 ${SS_HOME_REP}・特產 ${SS_HOME_KINDS} 種`, `總資產 ${money(SS_HOME_WEALTH)}`, `到過${SS_PORTS[SS_FAR_PORT].name}才放行`];
      if (gate) {
        const pass = SS_PASSES[gate.opens as keyof typeof SS_PASSES];
        return this.s.open.includes(gate.opens as SsRegion) ? [gate.name, `${gate.opens}已經開放`]
          : [gate.name, `要買${gate.opens}文書`, ...(pass ? [`${money(pass.price)} 元・聲望 ${pass.rep}`] : []), '路過就能辦'];
      }
      if (c === SS_ISLE) return ['補給島', '路過或停留可買補給'];
    }
    const key = g.board.seaKeys?.[n.id] ?? '';
    if (key.startsWith('V')) {
      // the village's name, its 村長, what is built and its level — nothing more (the user 2026-12-08: 「只顯示 xxx村 村長 xxx
      // xxx x級別就行 多餘的廢話不要寫」)
      const id = Number(key.slice(1)), v = this.s.villages[id];
      if (v?.owner === undefined) return [this.villageName(id)];
      return [this.villageName(id), `村長 ${g.name(v.owner)}`, ...(v.kind ? [`${SS_VILLAGE_KINDS[v.kind].name} ${v.lv ?? 1} 級`] : [])];
    }
    switch (g.board.specials?.[n.id]) {
      case 'yard': return ['造船廠', '停留可升級船', '貨倉、帆、媽祖像'];
      case 'quest': return ['行會', '停留可接任務', '辦完回行會領賞'];
      case 'academy': return ['學院', '停留可上報發現物', '換聲望和賞金'];
      case 'encounter': return ['遭遇', '停留碰上海上的事', '自己選怎麼應對'];
      case 'move': return ['小事件', '停留抽一張小事件', '前進、後退、進港…'];
      case 'seagame': return ['小遊戲', '停留玩一局小遊戲', '贏點券、現金、聲望'];
    }
    if (n.event === 2 || n.event === 3) return ['塘報', '停留傳來一則塘報', '貨價跟著變'];
    if (n.event === 14) return ['錢莊', '路過可存錢、取錢', '也可以還款'];
    if (n.event === 15) return ['道具店', '停留用點券', '買賣道具和卡片'];
    const points: Record<number, number> = { 10: 50, 11: 30, 12: 10 };
    if (points[n.event]) return [`點券${points[n.event]}`, `停留得點券 ${points[n.event]}`];
    return undefined;
  }
  /** Lodged at a 度假村 (Player.hotel, as the original's hotel): what the turn sat out and the 狀態條 call it. */
  stayLabel(): string { return '住在度假村'; }

  isStation(n: number): boolean { return this.code.has(n); }
  /** The board's picture of a gate: the customs house once its region is open (長崎關 is each ship's own: always the lock). */
  gateShownOpen(n: number): boolean {
    const gate = SS_GATES[this.code.get(n) ?? ''];
    return !!gate && gate.opens !== 'home' && this.s.open.includes(gate.opens);
  }
  stationName(n: number): string {
    const c = this.code.get(n) ?? '';
    return SS_PORTS[c]?.name ?? SS_GATES[c]?.name ?? (c === SS_ISLE ? '補給島' : '');
  }
  private isPort(c: string) { return SS_PORTS[c] !== undefined; }
  private isGateCode(c: string) { return SS_GATES[c] !== undefined; }
  nodesOfRegion(r: SsRegion): number[] { return [...this.regionOf].filter(([, v]) => v === r).map(([k]) => k); }

  /** A region ships may be in: 南洋 always, 回程 with 東非 (its only way in is 東非關), the rest once their pass is bought. */
  regionOpen(r: SsRegion | undefined): boolean {
    if (!r || r === '南洋') return true;
    return this.s.open.includes(r === '回程' ? '東非' : r);
  }

  /** Gate square `n` lets ship p through: its region's pass bought; 長崎關 the ship's own check. */
  gateOpen(n: number, p?: Player): boolean {
    const gate = SS_GATES[this.code.get(n) ?? ''];
    if (!gate) return true;
    if (gate.opens === 'home') { const chk = p && this.homeCheck(p); return !!chk && chk.ok && !chk.buy; }   // (聲望 still to be bought there: not yet)
    return this.s.open.includes(gate.opens);
  }

  /** The squares from station (or square) `from` to each station its lanes reach without passing another (shortest). */
  routes(from: number): { to: number; path: number[] }[] {
    const hit = this.routeCache.get(from);
    if (hit) return hit;
    const prev = new Map<number, number>([[from, 0]]), out: { to: number; path: number[] }[] = [];
    let wave = [from];
    while (wave.length) {
      const next: number[] = [];
      for (const x of wave) for (const y of this.g.node(x).adjacent) {
        if (!y || prev.has(y)) continue;
        prev.set(y, x);
        if (this.isStation(y)) {
          const path: number[] = [];
          for (let z = y; z !== from; z = prev.get(z)!) path.unshift(z);
          out.push({ to: y, path });
        } else next.push(y);
      }
      wave = next;
    }
    this.routeCache.set(from, out);
    return out;
  }

  /** Where ship p may sail from station `at`: not back to `back`; never 南京 → 長崎關; never into a closed region. */
  choices(p: Player, at: number, back = 0): { to: number; path: number[] }[] {
    const code = this.code.get(at);
    return this.routes(at).filter(r => {
      if (r.to === back) return false;
      if (code === SS_HOME && this.code.get(r.to) === 'G5') return false;
      if (this.code.get(at) === 'G5' && !this.gateOpen(at, p) && this.code.get(r.to) === SS_HOME) return false;
      const first = r.path.find(x => !this.isStation(x)) ?? r.to;
      return this.isGateCode(code ?? '') ? this.regionOpen(this.regionOf.get(first)) || this.regionOf.get(first) === this.regionOfStation(at, p) : true;
    });
  }

  /** The region a ship at a gate came from (the side it stands on: its last lane's). */
  private regionOfStation(at: number, p: Player): SsRegion | undefined {
    const ship = this.ship(p);
    const back = ship.from ? this.routes(at).find(r => r.to === ship.from) : undefined;
    const sq = back?.path.find(x => !this.isStation(x));
    return sq ? this.regionOf.get(sq) : undefined;
  }

  ship(p: Player | number): Ship { return this.s.ships[typeof p === 'number' ? p : p.id]; }

  // ---------------------------------------------------------------- the market

  private market() {
    const r = new Rng(daySeed((this.g.settings.seed ^ 0x5ea5ea) >>> 0, 0));
    const pick = <T>(xs: T[]) => xs[r.below(xs.length)];
    for (const c of Object.keys(SS_PORTS)) this.goods[c] = [...(SS_PORT_OWN[c] ?? [])];
    const ports = Object.keys(SS_PORTS);
    const span = (lo: number, hi: number) => lo + r.below(Math.round((hi - lo) * 1000) + 1) / 1000;
    // the neighbours' goods a port also sells, dearer, fixed (SS_PORT_EXTRAS); a port does not take back what it sells
    for (const c of ports) {
      this.extras[c] = (SS_PORT_EXTRAS[c] ?? []).map(([x]) => x);
      for (const [x, m] of SS_PORT_EXTRAS[c] ?? []) this.markup[`${c}|${x}`] = m;
    }
    for (const x of SS_GOODS) {
      const buyers = ports.filter(c => !this.goods[c].includes(x.name) && !this.extras[c].includes(x.name));
      for (const c of buyers) this.mult[`${c}|${x.name}`] = span(SS_MULT[0], SS_MULT[1]);
      // a port takes back what it sells itself, at half (SS_OWN_BUYBACK): room in the hold, at a loss
      for (const c of ports) if (!buyers.includes(c)) this.mult[`${c}|${x.name}`] = SS_OWN_BUYBACK;
      const high = () => buyers.filter(c => this.mult[`${c}|${x.name}`] >= 1.8);
      const ri = SS_REGIONS.indexOf(x.region), near = buyers.filter(c => { const k = SS_REGIONS.indexOf(SS_PORTS[c].region); return k === ri || k === ri + 1; });
      while (high().length < 3) this.mult[`${pick(buyers.filter(c => !high().includes(c)))}|${x.name}`] = span(1.8, SS_MULT[1]);
      if (!high().some(c => near.includes(c)) && near.length) this.mult[`${pick(near)}|${x.name}`] = span(1.8, SS_MULT[1]);
    }
  }

  /** The port a good is made in (its own goods, not what a neighbour resells). */
  madeAt(good: string): string { return Object.keys(this.goods).find(c => this.goods[c].includes(good)) ?? ''; }
  /** 「蘇門答剌港（西洋，還沒解鎖）」: where a good is made, for a player looking for it. */
  madeAtText(good: string): string { const o = SS_PORTS[this.madeAt(good)]; return o ? `${o.name}港（${o.region}${this.regionOpen(o.region) ? '' : '，還沒解鎖'}）` : ''; }
  /** What a port sells: its own goods, then its neighbours'. */
  forSale(c: string): string[] { return [...this.goods[c], ...(this.extras[c] ?? [])]; }
  private stockMax(good: string) { return GOOD[good].rare ? 1 : SS_STOCK; }
  /** Boxes of `good` left at `port` now. */
  stockLeft(c: string, good: string): number { return Math.floor((this.s.stock[`${c}|${good}`] ?? this.stockMax(good)) + 1e-9); }

  private monthNo(): number { return year(this.g.date) * 12 + month(this.g.date); }
  private monthly(port: string, good: string): number {
    const pi = Object.keys(SS_PORTS).indexOf(port), gi = SS_GOODS.findIndex(x => x.name === good);
    return SS_MONTHLY[0] + (SS_MONTHLY[1] - SS_MONTHLY[0]) * hash01(this.g.settings.seed, this.monthNo(), pi, gi);
  }
  private shift(port: string, good: string): number {
    const a = this.s.impact[`${port}|${good}`]?.[0] ?? 0, b = this.s.impact[`${SS_PORTS[port].region}|${good}`]?.[0] ?? 0;
    return Math.max(-SS_IMPACT_CAP, Math.min(SS_IMPACT_CAP, a + b));
  }
  private bonus(p: Player | undefined, port: string): boolean {
    return !!p && this.s.first[SS_PORTS[port].region] === p.id;
  }
  private clamp(good: string, v: number) { const b = GOOD[good].price; return round100(Math.max(b * SS_CLAMP[0], Math.min(b * SS_CLAMP[1], v))); }

  /** What a box of `good` costs at `port` (a good the port sells). */
  buyPrice(port: string, good: string, p?: Player): number {
    // (the user 2026-12-02: buying too moves with the month's market and everything else, not only the fixed markup)
    return this.clamp(good, GOOD[good].price * (this.markup[`${port}|${good}`] ?? 1) * this.monthly(port, good) * (1 + this.shift(port, good)) * (1 + this.newsShift(port, good, 'buy')) * (this.bonus(p, port) ? SS_FIRST_BUY : 1));
  }
  /** What `port` pays for a box of `good` (0: it sells that good itself). */
  sellPrice(port: string, good: string, p?: Player): number {
    const m = this.mult[`${port}|${good}`];
    if (!m) return 0;
    const morale = p ? (1 + (this.ship(p).morale ?? 0) / 100) * (1 + (this.ship(p).tint?.[good] ?? 0) / 100) : 1;   // (the crew's mood; a 紅卡 / 黑卡 on this good)
    return this.clamp(good, GOOD[good].price * m * this.monthly(port, good) * (1 + this.shift(port, good)) * (1 + this.newsShift(port, good, 'sell')) * morale * (this.bonus(p, port) ? SS_FIRST_SELL : 1));
  }
  /** The layers a price carries, for the trade list (「近日有人大量買入 +18%」). */
  priceNote(port: string, good: string, p?: Player, side: 'sell' | 'buy' = 'sell'): string {
    const out: string[] = [], sh = this.shift(port, good), nw = this.newsShift(port, good, side), mo = side === 'sell' && p ? this.ship(p).morale ?? 0 : 0;
    if (Math.abs(sh) >= 0.01) out.push(`${sh > 0 ? '近日買得多' : '近日賣得多'} ${sh > 0 ? '+' : ''}${Math.round(sh * 100)}%`);
    if (nw) out.push(`塘報 ${nw > 0 ? '+' : ''}${Math.round(nw * 100)}%`);
    if (mo) out.push(`士氣 ${mo > 0 ? '+' : ''}${mo}%`);
    const tint = side === 'sell' && p ? this.ship(p).tint?.[good] ?? 0 : 0;
    if (tint) out.push(`${tint > 0 ? '紅卡 +' : '黑卡 '}${tint}%`);
    if (this.bonus(p, port)) out.push('首開 10%');
    return out.join('、');
  }
  /** The 塘報 in force on what `port` pays for (`sell`) or charges for (`buy`) a box of `good`: their sum, −80 % … +250 %. */
  newsShift(port: string, good: string, side: 'sell' | 'buy'): number {
    let v = 0;
    const reg = SS_PORTS[port].region, cls = GOOD[good].cls;
    for (const n of this.s.news) {
      if (n.side !== 'both' && n.side !== side) continue;
      const hit = n.scope === 'good' || n.scope === 'origin' ? n.good === good
        : n.scope === 'port-good' ? n.port === port && n.good === good
        : n.scope === 'region' ? n.region === reg
        : n.scope === 'cls' ? n.cls === cls
        : n.scope === 'port' ? n.port === port : n.scope === 'all';
      if (hit) v += n.pct / 100;
    }
    return Math.max(-0.8, Math.min(2.5, v));
  }
  /** A box of supplies now (a 塘報 may halve it). */
  supplyPrice(): number {
    const n = this.s.news.find(x => x.scope === 'supply');
    return n ? round100(SS_SUPPLY_PRICE * (1 + n.pct / 100)) : SS_SUPPLY_PRICE;
  }
  /** The 塘報 in force, for a list (the port desk's 收購價 page): its headline, what it does in a few words, the days left. */
  newsList(): { head: string; note: string; days: number }[] {
    const pct = (v: number) => `${v > 0 ? '+' : '−'}${Math.abs(v)}%`;
    return this.s.news.map(n => {
      const where = n.port ? `${SS_PORTS[n.port].name}港` : n.region ?? (n.side === 'buy' ? '' : '各港');
      const what = n.side === 'buy' ? '進貨價' : n.side === 'both' ? '買賣價' : '收購價';
      const note = n.scope === 'supply' ? `補給價 ${pct(n.pct)}`
        : n.scope === 'luck' ? `${n.region}遇到好事的機會 ${pct(n.pct)}`
        : `${where}${n.good ?? (n.cls ? `${n.cls}類` : '所有貨')}${what} ${pct(n.pct)}`;
      return { head: n.head, note, days: Math.max(1, n.until - this.g.daysElapsed) };
    });
  }

  /** Buying (n > 0) or selling (n < 0) boxes moves prices: 3 % that port's good, 1 % the region's others of its class. */
  private trade(port: string, good: string, n: number) {
    const add = (k: string, v: number) => {
      const cur = (this.s.impact[k]?.[0] ?? 0) + v, nv = Math.max(-SS_IMPACT_CAP, Math.min(SS_IMPACT_CAP, cur));
      this.s.impact[k] = [nv, Math.abs(nv) / SS_IMPACT_DAYS];
    };
    add(`${port}|${good}`, SS_IMPACT_PORT * n);
    const reg = SS_PORTS[port].region, cls = GOOD[good].cls;
    for (const x of SS_GOODS) if (x.cls === cls && x.name !== good) add(`${reg}|${x.name}`, SS_IMPACT_CLASS * n);
  }

  /** The day's settlement: the 買賣衝擊 goes back a seventh of the way. */
  daily(): void {
    this.roamDaily();
    for (const [k, v] of Object.entries(this.s.stock)) {
      const good = k.split('|')[1], max = this.stockMax(good), nv = v + max / (GOOD[good].rare ? SS_RARE_DAYS : SS_RESTOCK_DAYS);
      if (nv >= max - 1e-9) delete this.s.stock[k]; else this.s.stock[k] = nv;
    }
    for (const [k, [v, step]] of Object.entries(this.s.impact)) {
      const nv = Math.abs(v) <= step + 1e-9 ? 0 : v - Math.sign(v) * step;
      if (nv === 0) delete this.s.impact[k]; else this.s.impact[k] = [nv, step];
    }
    this.s.news = this.s.news.filter(n => n.until > this.g.daysElapsed);
  }

  // ---------------------------------------------------------------- the ship

  /** The total assets count the goods aboard at what they cost and the supplies at their price. */
  extraWorth(p: Player): number {
    const ship = this.ship(p);
    return Math.round(Object.values(ship.paid).reduce((a, b) => a + b, 0)) + ship.supplies * SS_SUPPLY_PRICE;
  }

  /**
   * A ship tapped on the chart (the user 2026-12-06: 「也可以查看在海上的人物的狀態」): its money, 聲望, the hold and what is in
   * it, the ship's levels, what it carries besides.
   */
  playerNote(_g: Game, p: Player): string[] {
    const ship = this.ship(p);
    if (!ship) return [];
    const goods = Object.entries(ship.cargo).filter(([, n]) => n > 0).map(([k, n]) => `${k}×${n}`);
    return [
      `現金 ${money(p.cash)}・存款 ${money(p.bank)}`,
      `聲望 ${ship.rep}・貨倉 ${this.used(ship)}/${ship.hold}・補給 ${ship.supplies}`,
      goods.length ? goods.join('、') : '船上沒有貨',
      `帆 ${ship.sail} 級・媽祖像 ${ship.mazu} 級${ship.finds.length ? `・發現物 ${ship.finds.length} 件` : ''}`,
      ...(ship.quests.length ? [`任務：${ship.quests.map(q => this.questTitle(q)).join('、')}`] : []),
      ...(ship.held ? [`扣押中，還剩 ${ship.held} 天`] : []),
    ];
  }
  used(ship: Ship): number { return Object.values(ship.cargo).reduce((a, b) => a + b, 0) + ship.supplies; }
  free(ship: Ship): number { return Math.max(0, ship.hold - this.used(ship)); }

  /** 聲望 the ship can show at a check of `level`: earned, and at 長崎關 what its money can still buy there (ssRepCashCap, 10,000 a point). */
  repFor(p: Player, level: number): number {
    const ship = this.ship(p), room = Math.max(0, ssRepCashCap(level) - (ship.repBought ?? 0));
    return ship.rep + Math.min(Math.floor(Math.max(0, p.cash + p.bank) / SS_REP_CASH), room);
  }

  /**
   * The gates between the seas still shut, by name (the user 2026-12-08: 「判斷贏不贏 最基本的條件是所有關口全解鎖才對吧」):
   * nobody is let home, and nobody wins, before every one of them is open.
   */
  shutGates(): string[] { return [...new Set(Object.values(SS_GATES).filter(x => x.opens !== 'home' && !this.s.open.includes(x.opens)).map(x => x.name))]; }
  /**
   * 長崎關's check: every gate open, 聲望, 總資產, five kinds of goods, 麻林 seen. `buy`: all is met but 聲望, and the points short can be bought
   * here (the user 2026-12-07: 「真花錢買啊」) with the 總資產 still enough afterwards — the gate opens once they are paid.
   */
  homeCheck(p: Player): { ok: boolean; why: string[]; buy?: { n: number; cost: number } } {
    const ship = this.ship(p), why: string[] = [];
    const shut = this.shutGates();
    if (shut.length) why.push(`還有 ${shut.length} 道關口沒解鎖（${shut.join('、')}）`);
    const kinds = Object.values(ship.cargo).filter(n => n > 0).length;
    const short = Math.max(0, SS_HOME_REP - ship.rep), cost = short * SS_REP_CASH;
    const can = short > 0 && short <= SS_REP_CASH_MAX - (ship.repBought ?? 0) && p.cash + p.bank >= cost;
    const wealth = this.g.wealth(p);
    if (short > 0 && !can) why.push(`聲望 ${ship.rep} / ${SS_HOME_REP}`);
    if (wealth < SS_HOME_WEALTH) why.push(`總資產 ${money(wealth)} / ${money(SS_HOME_WEALTH)} 元`);
    else if (can && wealth - cost < SS_HOME_WEALTH) why.push(`補 ${short} 點聲望要 ${money(cost)} 元，補完總資產不到 ${money(SS_HOME_WEALTH)} 元`);
    if (kinds < SS_HOME_KINDS) why.push(`船上特產 ${kinds} / ${SS_HOME_KINDS} 種`);
    if (!ship.ports.includes(SS_FAR_PORT)) why.push(`還沒到過${SS_PORTS[SS_FAR_PORT].name}`);
    return { ok: !why.length, why, buy: can && !why.length ? { n: short, cost } : undefined };
  }

  // ---------------------------------------------------------------- the clouds

  private see(n: number) {
    if (!this.s.fogLog.includes(n)) this.s.fogLog.push(n);
    const c = this.code.get(n);
    if (c && !this.s.named.includes(c)) this.s.named.push(c);
  }
  private light(r: SsRegion) {
    if (!this.s.lit.includes(r)) this.s.lit.push(r);
    for (const [n, c] of this.code) if (this.regionOf.get(n) === r && !this.s.named.includes(c)) this.s.named.push(c);
  }

  // ---------------------------------------------------------------- moving

  /**
   * Nothing of the original's lies on the sea for now — no gods, chests, mines, bombs, roadblocks (the user 2026-12-02:
   * 「為啥還有定時炸彈呢？」); the sea's own (roaming ships, the sea-usable tools) come with part three.
   */
  godAllowed(): boolean { return false; }

  /** 南京's harbour square. */
  homeNode(): number | undefined { return this.at.get(SS_HOME)?.[0]; }
  /**
   * A ship's first square (the user 2026-12-08: 「掉落沒必要全都掉落在南京吧，就是初始海域隨機掉落就行」): any open-water
   * square of 南洋 — no port, gate or 補給島 — with nobody and nothing on it, drawn with the game's dice; its clouds
   * are gone. The ship starts as it is — no goods, no supplies — and sails from its first turn: the port call every
   * ship had in 南京 before this is no more (南京 is a port like the others of 南洋, and where the winner comes home).
   */
  startNode(): number | undefined {
    const g = this.g;
    const free = this.nodesOfRegion('南洋').filter(n => !this.isStation(n) && !g.node(n).noDrop && g.node(n).adjacent.some(Boolean)
      && !g.players.some(q => q.placed && q.node === n) && !this.roamAt(n) && !g.objects.at(n));
    if (!free.length) return this.homeNode();
    const n = free[g.rng.below(free.length)];
    this.see(n);
    return n;
  }

  steer(_g: Game, p: number, at: number): number | undefined {
    const path = this.s.ships[p]?.path ?? [], next = path[0];
    if (next && this.g.node(at).adjacent.includes(next)) return next;
    // (looked at further along the course — a 機器娃娃 sent ahead: it keeps to the ship's own lane)
    const i = path.indexOf(at);
    return i >= 0 ? path[i + 1] : undefined;
  }

  /** One die on the sea; on a station the player first picks where to sail. */
  *rollDice(g: Game, p: Player): Flow<number[] | undefined> {
    const ship = this.ship(p);
    if (!ship.path.length) yield* this.pickCourse(p, p.node, 0);
    if (!g.isHuman(p) && ship.path.length) this.captain.dice(p);
    // the sail: more dice (p.dice, chosen as on a scooter / in a car); its top level's 全速前進: 3 dice × 1–1.5
    const full = !!ship.full && ship.sail >= 3;
    ship.full = false;
    const n = full ? 3 : Math.max(1, Math.min(this.maxDice(p), p.dice || 1));
    const values = Array.from({ length: n }, () => g.rng.rand() % 6 + 1), sum = values.reduce((a, b) => a + b, 0);
    ship.extra = 0;
    if (full) {
      const m = SS_FULL_SPEED[0] + (SS_FULL_SPEED[1] - SS_FULL_SPEED[0]) * g.rng.below(1001) / 1000;
      ship.extra = Math.ceil(sum * m) - sum;
      yield* g.say(p.id, `全速前進！×${m.toFixed(2)}，走 ${sum + ship.extra} 格`);
    }
    return values;
  }

  /** The dice the sail allows: 1, 2 (1★), 3 (2★ and up). */
  maxDice(p: Player): number { const s = this.ship(p).sail; return s >= 2 ? 3 : s === 1 ? 2 : 1; }
  fullSpeedOffered(_g: Game, p: Player): boolean { return this.ship(p).sail >= 3; }
  turnAnswered(_g: Game, p: Player, a: TurnAnswer | undefined): void { this.ship(p).full = !!(a && 'full' in a && a.full); }

  *turnHold(_g: Game, p: Player): Flow<boolean> {
    if (this.g.priceIndex !== 1 && this.g.rules?.noPriceIndex) this.g.priceIndex = 1;   // (a save from before 2026-12-08)
    // the dice the sail allows, chosen on GO as on a scooter (2) or in a car (3); a computer's by its captain (rollDice)
    const n = this.maxDice(p);
    p.traffic = n - 1;
    this.passed.delete(p.id);
    // a quest past its day: gone, its 聲望 lost (the user 2026-11-30) — each quest by its own day (2026-12-07)
    for (const q of [...this.ship(p).quests]) {
      if (q.done || this.g.daysElapsed <= q.due) continue;
      const ship = this.ship(p), lose = this.questRep(q);
      ship.quests = ship.quests.filter(x => x !== q);
      ship.rep = Math.max(0, ship.rep - lose);
      const back = yield* this.haulBack(p, q);   // (a 運貨: the 行會's boxes back, the missing ones paid)
      yield* this.g.say(p.id, `行會的任務「${this.questTitle(q)}」過期了，聲望 -${lose}${back ? `；${back}` : ''}`);
    }
    yield* this.followTurn(p);
    // held at a gate (a 遭遇): the turn sat out
    const ship = this.ship(p);
    if (ship.held && ship.held > 0) {
      ship.held -= 1;
      yield* this.g.say(p.id, ship.held ? `船還被扣著，還要再等 ${ship.held} 天` : '今天是扣留的最後一天，明天就可以出發了');
      return true;
    }
    // lodged at a 度假村 in a save from before its guests left the lane (2026-12-08; now Player.hotel): the days sat out
    if (ship.rest && ship.rest > 0) {
      ship.rest -= 1;
      yield* this.g.say(p.id, ship.rest ? `還住在度假村，還要再休息 ${ship.rest} 天` : '今天是住在度假村的最後一天，明天就可以出發了');
      return true;
    }
    return false;
  }

  /** The way on from station `at` (not back to `back`): asked of a human when there is a choice. False: nowhere to go. */
  private *pickCourse(p: Player, at: number, back: number): Flow<boolean> {
    const ship = this.ship(p);
    // 目的港 set on the chart: the ship takes the shortest way there by itself, nothing is asked (the user 2026-12-08:
    // 「出港之後，不會再讓玩家選擇方向，而是直奔目的港去」) — the way it came included
    if (ship.nav) {
      const nav = this.navWay(p, at);
      if (nav) { this.takeWay(p, at, nav.way); return true; }
      if (this.at.get(ship.nav)?.[0] === at) {
        // sailing over the 目的港 itself with squares left (it is entered only by stopping on it): on along the longest
        // lane — the next roll turns the ship round (heading)
        const on = this.choices(p, at, back);
        if (on.length) { const far = on.reduce((a, b) => (b.path.length > a.path.length ? b : a)); ship.from = at; ship.dest = far.to; ship.path = [...far.path]; return true; }
      } else {
        const name = SS_PORTS[ship.nav]?.name ?? '';
        ship.nav = undefined;
        yield* this.g.say(p.id, `去${name}港的路現在走不通，導航取消了`);
      }
    }
    let opts = this.choices(p, at, back);
    if (!opts.length && back) opts = this.choices(p, at, 0);
    if (!opts.length) { ship.dest = 0; ship.path = []; return false; }
    let pick = opts[0];
    if (opts.length > 1) {
      if (this.g.isHuman(p)) {
        const q: SsCourseAsk = { t: 'ss-course', p: p.id, from: at, fromName: this.stationName(at) || '這裡', options: opts.map(o => this.courseOption(p, at, o)) };
        const a = Number(yield ask(q as never));
        // (-1: nothing was tapped in time — the screen waits 5 s; the user 2026-12-08: 「5秒不選擇。自動找一條路線走」)
        pick = a === -1 ? this.autoCourse(p, opts) : opts[a] ?? opts[0];
      } else pick = this.captain.course(p, opts);
    }
    // (a ship set down on open water — the start of the game: the station behind it is the lane's other end)
    ship.from = this.isStation(at) ? at : ship.from || ship.dest ? ship.from : opts.find(o => o.to !== pick.to)?.to ?? 0;
    ship.dest = pick.to; ship.path = [...pick.path];
    return true;
  }

  /**
   * The way a human's ship takes by itself when no way was picked in time: never to a gate still shut while there is
   * another way; the nearest port this ship has not entered yet, else the nearest port, else the shortest lane.
   */
  autoCourse(p: Player, opts: { to: number; path: number[] }[]): { to: number; path: number[] } {
    const ship = this.ship(p);
    const open = opts.filter(o => !(this.isGateCode(this.code.get(o.to) ?? '') && !this.gateOpen(o.to, p)));
    const rank = (o: { to: number; path: number[] }) => { const c = this.code.get(o.to) ?? ''; return (this.isPort(c) ? (ship.ports.includes(c) ? 1 : 0) : 2) * 1000 + o.path.length; };
    return (open.length ? open : opts).reduce((a, b) => (rank(b) < rank(a) ? b : a));
  }

  /**
   * 目的港 (the user 2026-12-08: the chart's ports tapped, 「目的港」 chosen: 「就可以直奔這個港，路上路過港口不會再彈出是否進港，
   * 除非完整的停在某個港口格子裡…到達目的港後，目的港的路線導航就取消。也可以在抵達目的港之前，再次在地圖頁面裡點擊取消導航」).
   * The shortest way for ship p from square `at` to port `code` (its own 目的港 when none is named), over the lanes
   * it may sail now — a gate still shut is not passed, 南京 is never left for 長崎關: the first lane to take, the squares
   * in all, every square on the way (for the chart's line). Undefined: no way, or it is there.
   */
  navWay(p: Player, at: number, code: string | undefined = this.ship(p).nav): { way: { to: number; path: number[] }; steps: number; nodes: number[] } | undefined {
    const dest = this.isPort(code ?? '') ? this.at.get(code!)?.[0] : undefined;
    if (!dest || dest === at) return undefined;
    const opts = this.choices(p, at, 0);
    const dist = new Map<number, number>(), prev = new Map<number, { from: number; path: number[] }>(), first = new Map<number, number>(), done = new Set<number>();
    opts.forEach((o, i) => { if (o.path.length < (dist.get(o.to) ?? Infinity)) { dist.set(o.to, o.path.length); prev.set(o.to, { from: at, path: o.path }); first.set(o.to, i); } });
    for (;;) {
      let x = 0, top = Infinity;
      for (const [k, d] of dist) if (!done.has(k) && d < top) { top = d; x = k; }
      if (!x) return undefined;
      if (x === dest) break;
      done.add(x);
      const c = this.code.get(x) ?? '';
      if (this.isGateCode(c) && !this.gateOpen(x, p)) continue;
      for (const r of this.routes(x)) {
        if (c === SS_HOME && this.code.get(r.to) === 'G5') continue;
        const d = top + r.path.length;
        if (d < (dist.get(r.to) ?? Infinity)) { dist.set(r.to, d); prev.set(r.to, { from: x, path: r.path }); first.set(r.to, first.get(x)!); }
      }
    }
    const nodes: number[] = [];
    for (let z = dest; z !== at;) { const e = prev.get(z)!; nodes.unshift(...e.path); z = e.from; }
    return { way: opts[first.get(dest)!], steps: dist.get(dest)!, nodes };
  }

  /** The lane `way` taken from square `at` (a station, or a square of a lane: the ship may turn round on it). */
  private takeWay(p: Player, at: number, way: { to: number; path: number[] }) {
    const ship = this.ship(p);
    if (this.isStation(at)) ship.from = at;
    else if (ship.dest && ship.dest !== way.to) {
      // turned round on its lane (or off it at a fork): the station it was making for is now the one behind it
      if (ship.path.length) p.lastNode = ship.path[0];
      ship.from = ship.dest;
    } else if (!ship.dest) ship.from = this.choices(p, at, 0).find(o => o.to !== way.to && !this.isGateCode(this.code.get(o.to) ?? ''))?.to ?? 0;
    ship.dest = way.to; ship.path = [...way.path];
  }

  /** Why ship p cannot make port `code` its 目的港 now ('' : it can). */
  navOff(p: Player, code: string): string {
    const port = SS_PORTS[code];
    if (!port) return '只能選港口';
    if (this.at.get(code)?.[0] === p.node) return `船已經在${port.name}港了`;
    if (this.navWay(p, p.node, code)) return '';
    return this.regionOpen(port.region) ? `現在沒有路可以到${port.name}港` : `${port.region}還沒解鎖，去不了${port.name}港`;
  }

  /** The ports and the gates, for the chart (ui/sea-chart.ts): where each lies, a gate still shut. */
  chartMarks(p?: Player): { code: string; name: string; kind: 'port' | 'gate'; node: number; region: string; shut?: boolean }[] {
    const out: { code: string; name: string; kind: 'port' | 'gate'; node: number; region: string; shut?: boolean }[] = [];
    // a sea not opened yet shows nothing (the user 2026-12-08: 「沒解鎖的地圖，不要有標誌」): its ports left out, a gate
    // shown only from the open side — one of its lanes runs through an open sea
    const seen = (n: number) => this.routes(n).some(r => { const sq = r.path.find(x => !this.isStation(x)); return sq !== undefined && this.regionOpen(this.regionOf.get(sq)); });
    for (const [c, nodes] of this.at) {
      if (this.isPort(c) && !this.regionOpen(SS_PORTS[c].region)) continue;
      if (this.isPort(c)) out.push({ code: c, name: SS_PORTS[c].name, kind: 'port', node: nodes[0], region: SS_PORTS[c].region });
      else if (this.isGateCode(c)) for (const n of nodes.filter(seen)) out.push({ code: c, name: SS_GATES[c].name, kind: 'gate', node: n, region: '', ...(this.gateOpen(n, p) ? {} : { shut: true }) });
    }
    return out;
  }

  /** The 目的港 set (or taken off: '') at the turn menu, from the chart. */
  *turnNav(_g: Game, p: Player, to: string): Flow {
    const ship = this.ship(p);
    if (!to) {
      if (ship.nav) { const name = SS_PORTS[ship.nav]?.name ?? ''; ship.nav = undefined; yield* this.g.say(p.id, `取消了去${name}港的導航`); }
      return;
    }
    const off = this.navOff(p, to);
    if (off) { yield* this.g.say(p.id, off); return; }
    const nav = this.navWay(p, p.node, to)!;
    ship.nav = to;
    // the lane is taken from here at once (a ship on its way the other way turns round)
    this.takeWay(p, p.node, nav.way);
    yield* this.g.say(p.id, `目的港：${SS_PORTS[to].name}港，還有 ${nav.steps} 格。${this.questPort(p, to) ? '行會任務的港口，路過就會問要不要進港' : '要剛好停在港口那一格才進港，走過頭會自己掉頭'}`);
  }

  /** A way on, for the course screen (ui/screens/ss-course.ts): its compass direction, where it goes (if known), how far. */
  courseOption(p: Player, at: number, o: { to: number; path: number[] }): SsCourseOption {
    const a = this.g.node(at), b = this.g.node(o.to);
    const dir = DIRS[((Math.round(Math.atan2(b.y - a.y, b.x - a.x) / (Math.PI / 4)) % 8) + 8) % 8];
    const c = this.code.get(o.to) ?? '';
    const known = this.s.named.includes(c);
    const kind = this.isPort(c) ? 'port' : this.isGateCode(c) ? 'gate' : c === SS_ISLE ? 'isle' : 'sea';
    const name = known ? this.stationName(o.to) : kind === 'port' ? '未知港口' : kind === 'gate' ? '關口' : kind === 'isle' ? '補給島' : '未知海域';
    return { dir, name, kind, known, shut: kind === 'gate' && !this.gateOpen(o.to, p), steps: o.path.length, to: o.to, path: o.path, region: this.regionOf.get(o.path.find(x => !this.isStation(x)) ?? o.to) ?? '' };
  }

  courseLabel(p: Player, at: number, o: { to: number; path: number[] }): string {
    const a = this.g.node(at), b = this.g.node(o.to);
    const ang = Math.atan2(b.y - a.y, b.x - a.x), dir = DIRS[((Math.round(ang / (Math.PI / 4)) % 8) + 8) % 8];
    const c = this.code.get(o.to) ?? '';
    const name = this.s.named.includes(c) ? this.stationName(o.to) : this.isPort(c) ? '未知港口' : this.isGateCode(c) ? '關口' : '未知';
    const shut = this.isGateCode(c) && !this.gateOpen(o.to, p) ? '（未解鎖）' : '';
    return `往${dir}・${name}${shut}　${o.path.length} 格`;
  }

  /** After each step: the lane kept, the clouds, and what a station passed by does. */
  *step(g: Game, p: Player, left: number): Flow<number> {
    const ship = this.ship(p);
    if (ship.extra) { left += ship.extra; ship.extra = 0; }   // 全速前進's extra squares (the dice show what they rolled)
    if (ship.path[0] === p.node) ship.path.shift(); else ship.path = [];
    this.see(p.node);
    // a roaming ship on this square: met, passing by or stopping (docs/rules/38 §七)
    const met = this.roamAt(p.node);
    if (met) { yield* this.meet(p, met); if (g.over || !p.whoPlays) return 0; }
    // (a village sailed past: nothing — everything a village does, the 村長's building too, happens only stopped on one of
    // its squares; the user 2026-12-08: 「停在村莊才算 所有的都是停在村莊格子才算」. Until then the 村長 was asked in passing.)
    const c = this.code.get(p.node);
    if (!c) return left;
    // home, checked at 長崎關 (Ship.cleared): the first back wins
    if (c === SS_HOME && ship.cleared && !this.shutGates().length) { yield* this.win(p); return 0; }
    if (left === 0) return 0;
    if (this.isGateCode(c)) {
      // a gate passed by: still shut, its counter is called at once (the user 2026-12-06: 「路過就提醒一次，沒錢沒聲望就說
      // 不行，退出來之後接著走完剩下的那些步」) — the pass bought, the ship sails on through; else it turns back and the
      // rest of the roll is sailed back (the user 2026-12-02)
      if (!this.gateOpen(p.node, p)) yield* this.gateStop(p, c, true);
      if (this.gateOpen(p.node, p)) { if (SS_GATES[c]?.opens === 'home') ship.cleared = true; if (!(yield* this.pickCourse(p, p.node, ship.from))) return 0; return left; }
      const back = this.routes(p.node).find(r => r.to === ship.from);
      if (!back) return 0;
      const origin = ship.from;
      ship.from = p.node; ship.dest = origin; ship.path = [...back.path];
      return left;
    }
    if (c === SS_ISLE) {
      yield* this.resupply(p, true);
      if (!(yield* this.pickCourse(p, p.node, ship.from))) return 0;
      return left;
    }
    // a ship in debt (`raise`): the first port it comes to it enters by itself, the roll over — its cargo is sold there
    if (p.cash < 0) { ship.path = []; ship.dest = p.node; return 0; }
    // a port sailed past (the user 2026-12-08: 「港口不要路過就提示了，而是必須踩上才會登港」): nothing is asked, the ship
    // sails on — a port is entered only by stopping on its square (landSquare), the 目的港 too. Only where the lanes
    // end at it the roll ends there, as it always did
    if (!this.choices(p, p.node, ship.from).length) { ship.path = []; ship.dest = p.node; return 0; }
    // …but a port one of the ship's 行會 quests names is offered in passing (the user 2026-12-08: 「如果有任務，指定某一個
    // 港口的話，比如送信 比如要買這個港口的特產，比如要把貨物送到這個港口，那麼這個時候，路過港口也是可以彈出是否進港」);
    // a computer goes in
    const why = this.questPort(p, c);
    if (why) {
      const enter = g.isHuman(p) ? (yield ask({ t: 'yesno', p: p.id, kind: 'sea-enter', text: `到達${SS_PORTS[c].name}港（${why}），是否進港？` })) === true : true;
      if (enter) { ship.path = []; ship.dest = p.node; return 0; }
    }
    yield* this.pickCourse(p, p.node, ship.from);
    return left;
  }

  // ---------------------------------------------------------------- stopping

  *landSquare(g: Game, p: Player, n: BoardNode): Flow<boolean> {
    this.see(n.id);
    const key = g.board.seaKeys?.[n.id] ?? '';
    const c = this.code.get(n.id);
    const ship = this.ship(p);
    if (c) {
      ship.path = []; ship.dest = 0;
      if (this.isGateCode(c)) { yield* this.gateStop(p, c); if (SS_GATES[c]?.opens === 'home' && this.gateOpen(n.id, p)) ship.cleared = true; }
      else if (c === SS_ISLE) yield* this.resupply(p, false);
      else yield* this.portVisit(p, c);
      return true;
    }
    if (key.startsWith('V')) { yield* this.village(p, Number(key.slice(1))); return true; }
    const sp = g.board.specials?.[n.id];
    if (sp === 'yard') { yield* this.yard(p); return true; }
    if (sp === 'quest') { yield* this.guild(p); return true; }
    if (sp === 'academy') { yield* this.academy(p); return true; }
    if (sp === 'encounter') { yield* this.encounter(p); return true; }
    if (sp === 'move') { yield* this.moveEvent(p); return true; }
    if (sp === 'seagame') { yield* this.miniGame(p); return true; }
    if (sp) return true;
    if (n.event === 2 || n.event === 3) { yield* this.tangbao(p); return true; }   // 塘報
    if (n.event === 14) { yield* this.bankVisit(g, p); return true; }              // 錢莊
    if (n.event === 15) { yield* this.shopVisit(p); return true; }                 // 道具店
    return false;                            // 點券 and empty squares as in the original
  }

  // ---------------------------------------------------------------- the four mini-games (docs/rules/38 §八, 39 §七)

  /** A mini-game's score as it may be: whole, inside the game's range (牽星定位 in tens). */
  gameScore(kind: SsGameKind, v: unknown): number {
    const n = Math.floor(Number(v) || 0), in_ = (lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
    if (kind === 'star') return Math.round(in_(SS_STAR.min, SS_STAR.max) / 10) * 10;
    if (kind === 'helm') return in_(0, SS_HELM.secs);
    if (kind === 'cannon') return in_(0, SS_CANNON.shots);
    return in_(0, SS_FLAGS.rounds);
  }
  /** What a score pays: cash (× the price index), 點券, 聲望. */
  gamePay(kind: SsGameKind, score: number): { cash: number; points: number; rep: number } {
    const pi = this.g.priceIndex;
    if (kind === 'star') return { cash: 0, points: score, rep: 0 };
    if (kind === 'helm') return { cash: Math.floor(score / SS_HELM.every) * SS_HELM.per * pi, points: 0, rep: 0 };
    if (kind === 'cannon') return { cash: score * SS_CANNON.per * pi, points: 0, rep: score >= SS_CANNON.shots ? SS_CANNON.rep : 0 };
    return { cash: 0, points: score * SS_FLAGS.per, rep: 0 };
  }
  /** A computer's score: by its level, from the game's own dice (fair: nothing is looked up, no screen is played). */
  private aiGame(kind: SsGameKind, p: Player): number {
    const g = this.g, lv = g.aiLevel(p);
    // cleared outright by its level's chance; else a lesser score of its level
    if (g.rng.below(100) < SS_GAME_CLEAR[lv]) return SS_GAME_FULL[kind];
    const [lo, hi] = SS_GAME_AI[kind][lv];
    return this.gameScore(kind, lo + g.rng.below(hi - lo + 1));
  }
  /**
   * A 小遊戲 square: one of the four, drawn. The human who stopped plays it on their own screen (派對: on their own phone;
   * the others see the result card); a computer — and a human on 托管 — gets its level's result without a screen.
   */
  *miniGame(p: Player, force?: SsGameKind): Flow {
    const g = this.g, kind = force ?? SS_GAMES[g.rng.below(SS_GAMES.length)], human = g.isHuman(p), name = SS_GAME_NAME[kind];
    let score: number;
    if (human) {
      const a = (yield ask({ t: 'ss-game', p: p.id, game: kind, index: g.priceIndex })) as unknown as { score?: number } | null;
      score = a && typeof a === 'object' ? this.gameScore(kind, a.score) : this.gameScore(kind, 0);
    } else score = this.aiGame(kind, p);
    const pay = this.gamePay(kind, score), who = g.name(p.id);
    const how = kind === 'star' ? '看星定位' : kind === 'helm' ? (score >= SS_HELM.secs ? '平安穿過了礁石區' : `在礁石區撐了 ${score} 秒`)
      : kind === 'cannon' ? (score >= SS_CANNON.shots ? '三炮全中，擊沉了海盜船' : score ? `打中海盜船 ${score} 炮` : '三炮都沒打中海盜船')
        : (score ? `記對了 ${score} 輪旗號` : '一輪旗號也沒記住');
    const gains = [pay.cash ? `${money(pay.cash)} 元` : '', pay.points ? `${pay.points} 點券` : '', pay.rep ? `聲望 +${pay.rep}` : ''].filter(Boolean), got = gains.join('、');
    const data: SsGameResult = { game: kind, score, ...pay, human, how: `${who}${how}`, gains };
    yield { t: 'fx', kind: 'ss-game-result', p: p.id, data: data as unknown as Record<string, unknown> };
    if (pay.cash) yield* g.transfer(SEA, p.id, pay.cash, 1, name);
    if (pay.points) { p.points = (p.points + pay.points) & 0xffff; yield { t: 'points', p: p.id, amount: pay.points }; }
    if (pay.rep) this.ship(p).rep += pay.rep;
    yield* g.say(p.id, got ? `${name}：${who}${how}，得到 ${got}` : `${name}：${who}${how}，什麼也沒得到`);
    yield { t: 'board' };
  }

  // ---------------------------------------------------------------- 遭遇, 事件, 塘報 (shengshi-events.ts, docs/rules/38)

  /** A 事件 square's small card (ui/screens/cn-move.ts, set 'sea'): what happens as its headline, the story, its picture maps/remake/events/<id>.webp. */
  private *card(p: Player, tag: string, id: string, head: string, text: string): Flow {
    yield { t: 'fx', kind: 'cn-move', p: p.id, data: { id, head, text, n: 0, t: tag, tag, set: 'sea', human: this.g.isHuman(p) } };
  }
  /**
   * The big board of the other maps' news and fate (ui/screens/news.ts) for a 塘報 (the news board, titled 塘報) and a 遭遇
   * (the fate board, titled 遭遇): the story and what it does, its picture maps/remake/events/<id>.webp (`local`).
   */
  private *board(p: Player, kind: 'news' | 'fate', id: string, head: string, text: string, tone?: 'good' | 'bad'): Flow {
    const title = kind === 'news' ? { category: '塘報' } : { title: '遭遇' };
    yield { t: 'fx', kind, p: p.id, data: { id: -1, text, local: id, city: '', head, ...title, ...(tone ? { tone } : {}) } };
  }

  /** Ship p's 幸運值 where it is — the good ends in a hundred: its 媽祖像's, moved by this sea's 塘報 and by what the 事件 squares brought (`lucky`). */
  luck(p: Player): number {
    const reg = this.regionOf.get(p.node);
    let v = SS_LUCK[Math.max(0, Math.min(SS_LUCK.length - 1, this.ship(p).mazu))];
    for (const n of this.s.news) if (n.scope === 'luck' && n.region === reg) v += n.pct;
    for (const x of this.ship(p).lucky ?? []) if (x.until > this.g.daysElapsed) v += x.v;
    // 鄭和寶船 alongside: every 遭遇 ends well; 海盜王陳祖義: badly (docs/rules/38 §七)
    const f = this.follower(p)?.kind;
    if (f === 'zhenghe') return 100;
    if (f === 'chen') return 0;
    return Math.max(10, Math.min(90, v));
  }

  /** Takes n boxes of a good off the ship; what they had cost. */
  private drop(ship: Ship, good: string, n: number): number {
    const have = ship.cargo[good] ?? 0, k = Math.min(n, have);
    if (!k) return 0;
    const cost = (ship.paid[good] ?? 0) * k / have;
    ship.cargo[good] = have - k; ship.paid[good] = (ship.paid[good] ?? 0) - cost;
    if (!ship.cargo[good]) { delete ship.cargo[good]; delete ship.paid[good]; }
    return cost;
  }

  // ---------------------------------------------------------------- 錢莊, 道具店 (the user 2026-11-30 / 12-06)

  /**
   * The port a 錢莊 or a 道具店 belongs to: of the ports at the ends of its lane the nearest one that has such a place
   * (`hosts`, docs/rules/39), else simply the nearest. Its name is on the counter, and its sea gives the look.
   */
  private placePort(node: number, hosts: readonly string[]): string {
    let best = '', d = Infinity;
    for (const [c, nodes] of this.at) {
      if (!SS_PORTS[c]) continue;
      const far = hosts.includes(c) ? 0 : 100;
      for (const from of nodes) for (const r of this.routes(from)) {
        const i = r.path.indexOf(node);
        if (i >= 0 && i + 1 + far < d) { d = i + 1 + far; best = c; }
      }
    }
    return best;
  }
  /** The counter of a 錢莊 / 道具店: named after its port, painted and staffed as that port's sea. */
  private placeDesk(p: Player, kind: 'bank' | 'shop', say: string): SsDeskAsk {
    const c = this.placePort(p.node, kind === 'bank' ? SS_BANK_PORTS : SS_SHOP_PORTS), key = REGION_KEY[SS_PORTS[c]?.region ?? this.regionOf.get(p.node) ?? '南洋'];
    return { ...this.desk(p, kind, `${SS_PORTS[c]?.name ?? ''}${kind === 'bank' ? '錢莊' : '道具店'}`, say, [], [{ label: '離開', value: 0 }]), bg: `${kind}-${key}`, host: `${key}-${kind}` };
  }

  /**
   * A 錢莊 at sea, stopped on or passed by (Game.atm asks the map first; the user 2026-11-30: 「路過能還款、存錢、取錢，不能借新
   * 貸款」), on the sea's own counter (the user 2026-12-06: not the original bank's screen): one answer says what to pay
   * back and how much cash to have in hand, the rest is the deposit. A repayment comes off the deposit first, as ever.
   * A computer takes its deposit aboard as trading money and pays its loan back once it can spare it — it never borrows.
   */
  *bankVisit(g: Game, p: Player): Flow<boolean> {
    if (!g.isHuman(p)) { this.aiBank(p); yield { t: 'bank', p: p.id }; return true; }
    if (p.bankRefused) { yield* g.say(p.id, `錢莊拒絕往來還剩${(p.bankRefused & 0x7f) + 1}天`); return true; }
    let say = p.loan ? '歡迎光臨錢莊。您還有一筆貸款沒還清——海上的錢莊只收還款，不放新的貸款。'
      : '歡迎光臨錢莊。錢存在這裡，海盜搶不走；辦文書或者要付錢的時候現金不夠，會自動從存款裡扣。';
    for (;;) {
      const sheet: SsBankSheet = { cash: p.cash, bank: p.bank, loan: p.loan, days: p.loanDue ? Math.max(0, daysBetween(g.date, p.loanDue)) : 0, canWithdraw: !p.noLoan };
      const a = (yield ask({ ...this.placeDesk(p, 'bank', say), bank: sheet })) as SsDeskAnswer;
      if (!(a && typeof a === 'object' && 'bank' in a)) return true;
      const repay = Math.max(0, Math.min(Math.trunc(a.bank.repay) || 0, p.loan, p.cash + p.bank));
      if (repay) {
        const fromBank = Math.min(repay, p.bank);
        p.bank -= fromBank; p.cash -= repay - fromBank; p.loan -= repay;
        if (!p.loan) p.loanDue = 0;
      }
      const total = p.cash + p.bank;
      let cash = Math.max(0, Math.min(Math.trunc(a.bank.cash) || 0, total));
      if (p.noLoan) cash = Math.min(cash, p.cash);   // 不能提款: money goes in only
      const moved = cash - p.cash;
      p.cash = cash; p.bank = total - cash;
      yield { t: 'bank', p: p.id };
      const did = [repay ? `還了 ${money(repay)} 元${p.loan ? `，還欠 ${money(p.loan)} 元` : '，貸款還清了'}` : '', moved > 0 ? `取出 ${money(moved)} 元` : moved < 0 ? `存入 ${money(-moved)} 元` : ''].filter(Boolean);
      say = did.length ? `${did.join('；')}。還要辦別的嗎？` : '這次沒有變動。還要辦別的嗎？';
    }
  }

  /** A computer at a 錢莊: the deposit aboard, the loan paid back once there is twice its sum in hand. */
  aiBank(p: Player): void {
    p.cash += p.bank; p.bank = 0;
    if (p.loan && p.cash >= p.loan * 2) { p.cash -= p.loan; p.loan = 0; p.loanDue = 0; }
  }

  /**
   * A 道具店 at sea (docs/rules/39 §5): only what works at sea, at the original prices in 點券 (the user 2026-12-06), on the
   * sea's own counter. As the original shop otherwise: a shelf of cards drawn from the copies left, a cell sold once a
   * visit, what the ship holds sold back at 90 %. A computer shops by the original rules on the same shelves (shopOnly).
   */
  *shopVisit(p: Player): Flow {
    const g = this.g;
    if (!g.isHuman(p)) { this.aiMissileBuy(p); yield* g.tools.shop(p); return; }
    const only = this.shopOnly();
    // the shelf (the user 2026-12-06: 「有幾張就寫幾張」「道具和卡片摻在一起賣」「放十二個吧」「每樣最好就只弄一個，個別的弄兩個」):
    // twelve cells, one a card or a tool — every kind there is once, drawn at random when there are more than twelve;
    // fewer kinds than cells: a second one of some, never a third. A cell is sold once.
    // 遙控骰子 and 路障 are there at every visit: never out of stock at sea — but in 地獄, where there are only as many of a
    // tool as players (Game.hellRules: those in hands are not on a shelf), and not when 自訂規則 takes one out of the game
    if (!g.hellRules()) for (const t of SS_SHELF_ALWAYS) if ((g.tools.shopStock[t - 1] ?? 0) <= 0 && !g.banned('tools', t)) g.tools.shopStock[t - 1] = 1;
    const kinds: { kind: 'card' | 'tool'; id: number; left: number }[] = [
      ...only.cards.map(id => ({ kind: 'card' as const, id, left: g.cards.remaining[id - 1] ?? 0 })),
      ...g.tools.toolShelf(only.tools).map(id => ({ kind: 'tool' as const, id, left: g.tools.shopStock[id - 1] ?? 0 })),
    ].filter(k => k.left > 0);
    const shuffled = () => { const a = [...kinds]; for (let i = a.length - 1; i > 0; i--) { const j = g.rng.below(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
    const must = kinds.filter(k => k.kind === 'tool' && SS_SHELF_ALWAYS.includes(k.id));
    const picked = [...must, ...shuffled().filter(k => !must.includes(k))].slice(0, SS_SHELF);
    for (const k of shuffled()) if (picked.length < SS_SHELF && k.left > 1) picked.push(k);
    const stock = picked.map(k => ({ kind: k.kind, id: k.id, sold: false }))
      .sort((x, y) => (x.kind === y.kind ? (x.kind === 'card' ? cardPrice(y.id) - cardPrice(x.id) : 0) || x.id - y.id : x.kind === 'card' ? -1 : 1));
    const use = (kind: 'card' | 'tool', id: number) => (kind === 'card' ? SS_CARD_USE[id] ?? cardDef(id)?.text ?? '' : SS_TOOL_USE[id] ?? '');
    let say = '歡迎光臨！海上用得著的卡片和道具都在這裡，用點券換。';
    for (;;) {
      const shelf: SsShopItem[] = stock.map(k => {
        const price = k.kind === 'card' ? cardPrice(k.id) : SS_TOOL_PRICE[k.id] ?? TOOLS[k.id - 1].price, name = k.kind === 'card' ? cardName(k.id) : TOOLS[k.id - 1].name;
        const off = k.sold ? '已換走' : p.points < price ? '點券不夠' : k.kind === 'card' ? (g.cards.room(p, k.id) ? '' : '卡片帶滿了') : p.tools[k.id - 1] >= MAX_HELD ? `最多帶 ${MAX_HELD} 個` : '';
        return { kind: k.kind, id: k.id, name, use: use(k.kind, k.id), price, ...(off ? { off } : {}) };
      });
      // what the ship holds, one cell each as well
      const own: SsShopItem[] = [...p.cards].sort((x, y) => cardPrice(y) - cardPrice(x) || x - y)
        .map(id => ({ kind: 'card' as const, id, name: cardName(id), use: use('card', id), price: sellPrice(cardPrice(id)) }));
      p.tools.forEach((n, i) => { for (let k = 0; k < n && TOOLS[i]; k++) own.push({ kind: 'tool', id: i + 1, name: TOOLS[i].name, use: use('tool', i + 1), price: sellPrice(TOOLS[i].price), ...(g.tools.unsellable(i + 1) ? { off: '不能賣' } : {}) }); });
      const a = (yield ask({ ...this.placeDesk(p, 'shop', say), shop: { points: p.points, shelf, own } })) as SsDeskAnswer;
      if (a && typeof a === 'object' && 'shopBuy' in a) {
        const it = shelf[a.shopBuy];
        if (!it || it.off) continue;
        if (it.kind === 'card') {
          p.points = (p.points - it.price) & 0xffff;
          g.tools.shopCard(p, it.id);
          g.stats?.cardBought(p.id, it.id, it.price);
        } else g.tools.buyTool(p, it.id, it.price);
        stock[a.shopBuy].sold = true;
        say = `${it.name}換好了，${it.price} 點券。還要看看別的嗎？`;
      } else if (a && typeof a === 'object' && 'shopSell' in a) {
        const it = own[a.shopSell];
        if (!it || it.off) continue;
        const got = it.kind === 'card' ? g.tools.sellCard(p, p.cards.indexOf(it.id)) : g.tools.sellTool(p, it.id);
        say = `${it.name}收下了，給您 ${got} 點券。`;
      } else return;
      yield { t: 'fx', kind: 'shop', p: p.id };
    }
  }

  /** A 道具店 at sea sells only what works at sea (SS_SEA_CARDS / SS_SEA_TOOLS). */
  shopOnly(_g?: Game, _p?: Player) { return { cards: SS_SEA_CARDS, tools: SS_SEA_TOOLS, prices: SS_TOOL_PRICE }; }

  // ---------------------------------------------------------------- the original's cards at sea (docs/rules/38 §六)

  /** The ships a card of p's reaches: everyone at sea still in the game. */
  private fleet(p: Player): Player[] { return this.g.players.filter(q => q.placed && q.whoPlays !== 0 && !q.bankrupt && (q.id === p.id || this.g.here(q))); }
  /** What a 紅卡 (24) / 黑卡 (25) of p's would name now: the goods aboard p's own ship / aboard the rivals' ships. */
  cardGoods(p: Player, id: number): string[] {
    const kinds = new Set<string>();
    for (const q of this.fleet(p)) if ((q.id === p.id) === (id === 24)) for (const [x, n] of Object.entries(this.ship(q).cargo)) if (n > 0) kinds.add(x);
    return [...kinds];
  }
  /**
   * 紅卡 / 黑卡 at sea (there is no stock market out here): the goods named — the player's own for the 紅卡, the rivals'
   * for the 黑卡 — sell SS_CARD_PCT % dearer / cheaper for every ship at the next port it enters, sold there or not
   * (Ship.tint; two cards add up). The other cards: the original's.
   */
  cardEffect(g: Game, p: Player, id: number, human: boolean): Flow<boolean> | undefined {
    return id === 24 || id === 25 ? this.priceCard(g, p, id, human) : id === 7 ? this.rebuildCard(p, human) : id === 12 ? this.demolishCard(p, human)
      : id === 28 ? this.sealCard(p, human) : id === 9 ? this.angelCard(p, human) : undefined;
  }

  // ---- 天使卡 on one's own village (the user 2026-12-08: 「天使卡改成升級指定的村莊吧。一下升到3級」; until then it stopped a disaster)

  /**
   * The villages a 天使卡 of p's may name: those he is 村長 of with something built on them, not yet at the top — wherever
   * they are. Not a village with nothing built (the user 2026-12-08: 「不能用在沒有村莊的村莊上」).
   */
  angelVillages(p: Player): { id: number; node: number; lv: number }[] {
    const out: { id: number; node: number; lv: number }[] = [];
    for (const [k, v] of Object.entries(this.s.villages)) {
      const id = Number(k), node = this.villageNode(id), lv = v.lv ?? 1;
      if (v.owner === p.id && v.kind && node && lv < 3) out.push({ id, node, lv });
    }
    return out;
  }
  /**
   * 天使卡: what the player built on one of his own villages, picked on the map, goes to level 3 at once, for no 補給;
   * the 聲望 of a village built to the top as ever. A computer: its village of the lowest level.
   */
  private *angelCard(p: Player, human: boolean): Flow<boolean> {
    const g = this.g, list = this.angelVillages(p);
    if (!list.length) { if (human) yield* g.say(p.id, '天使卡要用在自己當村長、已經建設、還沒到 3 級的村莊上，現在沒有這樣的村莊'); return false; }
    let x = list.reduce((a, b) => (b.lv < a.lv ? b : a));
    if (human) {
      const n = Number(yield ask({ t: 'pick-node', p: p.id, title: '天使卡：選一個自己建好的村莊，直接升到 3 級', nodes: list.map(o => o.node), cancellable: true, wide: true }));
      const o = list.find(y => y.node === n);
      if (!o) return false;
      x = o;
    }
    const v = this.s.villages[x.id], d = SS_DISCOVERIES[x.id], kind = v.kind!;
    g.cards.consume(p, 9);
    v.lv = 3;
    v.rep = (v.rep ?? SS_VILLAGE_HEAD_REP) + SS_VILLAGE_TOP_REP; this.ship(p).rep += SS_VILLAGE_TOP_REP;
    yield* g.say(p.id, `${g.name(p.id)}用天使卡把「${d.name}」村的${SS_VILLAGE_KINDS[kind].name}從 ${x.lv} 級直接升到 3 級，聲望 +${SS_VILLAGE_TOP_REP}`);
    yield { t: 'board' };
    return true;
  }

  // ---- 改建卡 / 拆除卡 / 查封卡 on the villages (the user 2026-12-08; there is no 購地卡 at sea)

  /** A village's square (its first), for a pick on the map and the clouds over it. */
  private villageNode(id: number): number {
    for (const [n, v] of Object.entries(this.g.board.seaKeys ?? {})) if (v === `V${id}`) return Number(n);
    return 0;
  }
  /** The village whose square ship p is on, or -1. */
  private villageAt(p: Player): number { const k = this.g.board.seaKeys?.[p.node] ?? ''; return k.startsWith('V') ? Number(k.slice(1)) : -1; }
  /** The villages somebody else built on, out of the clouds: what a 拆除卡 or a 查封卡 of p's may name. `open`: only those in business. */
  cardVillages(p: Player, open = false): { id: number; node: number }[] {
    const aim = this.blastZone().aim, out: { id: number; node: number }[] = [];
    for (const [k, v] of Object.entries(this.s.villages)) {
      const id = Number(k), node = this.villageNode(id);
      if (!v.kind || v.owner === undefined || v.owner === p.id || !node || !aim(this.g.node(node))) continue;
      if (open && this.sealedDays(id) > 0) continue;
      out.push({ id, node });
    }
    return out;
  }
  /**
   * What a 村長 may build (the user 2026-12-08: 「選擇遊玩人數 可以選1個人，就是玩家自己玩。自己玩的時候 村莊建設 就只能建設渡口了」):
   * the three; sailing alone only the 船商渡口 — a 度假村 or a 購物中心 lives on other ships, and there are none.
   */
  get alone(): boolean { return this.g.players.length === 1; }
  buildKinds(): SsVillageKind[] { return this.alone ? ['coach'] : (Object.keys(SS_VILLAGE_KINDS) as SsVillageKind[]); }
  /** The days a village's building is still sealed (查封卡): it does no business meanwhile. */
  sealedDays(id: number): number { return Math.max(0, (this.s.villages[id]?.sealed ?? 0) - this.g.daysElapsed); }
  private villageSpots(list: { id: number; node: number }[]): PickSpot[] {
    return list.map(x => { const v = this.s.villages[x.id]; return { at: 'node' as const, id: x.node, label: `${this.villageName(x.id)}的${SS_VILLAGE_KINDS[v.kind!].name}` }; });
  }

  /**
   * 改建卡: what is built on the village the ship is stopped at — its own or somebody's, as the original's card works on
   * the plot under one's feet — becomes another of the three, the level kept. A computer turns a rival's 度假村 or
   * 購物中心 of level 2 or more into a 船商渡口.
   */
  private *rebuildCard(p: Player, human: boolean): Flow<boolean> {
    const g = this.g, id = this.villageAt(p), v = this.s.villages[id];
    if (!v?.kind || v.owner === undefined) { if (human) yield* g.say(p.id, '改建卡要停在建設好的村莊上才能用'); return false; }
    const kinds = this.buildKinds().filter(k => k !== v.kind), was = SS_VILLAGE_KINDS[v.kind].name;
    if (!kinds.length) { if (human) yield* g.say(p.id, '一個人航海，村子只能建船商渡口，改建卡用不上'); return false; }
    let pick: SsVillageKind | undefined = 'coach';
    if (human) {
      const a = yield ask({ t: 'choose', p: p.id, title: '改建卡', text: `把「${SS_DISCOVERIES[id].name}」村的${was}改建成什麼？`, options: kinds.map((k, i) => ({ label: SS_VILLAGE_KINDS[k].name, value: i })), cancellable: true });
      pick = typeof a === 'number' ? kinds[a] : undefined;
    }
    if (!pick || pick === v.kind) return false;
    g.cards.consume(p, 7);
    v.kind = pick;
    if (v.owner !== p.id) g.addHostility(v.owner, p.id, 30 * g.priceIndex);
    yield* g.say(p.id, `${g.name(p.id)}用改建卡把「${SS_DISCOVERIES[id].name}」村的${was}改成了${SS_VILLAGE_KINDS[pick].name}`);
    yield { t: 'board' };
    return true;
  }

  /**
   * 拆除卡: one level off what somebody else built on a village in sight (the last level: the building is gone, the 村長
   * stays; the 聲望 of a village built to the top goes with its top level) — or, as ever, a roadblock, a mine or a
   * time bomb. A computer takes the highest rival 度假村 / 購物中心 of level 2 or more.
   */
  private *demolishCard(p: Player, human: boolean): Flow<boolean> {
    const g = this.g, list = this.cardVillages(p);
    let id = -1, slot = 0;
    if (human) {
      const spots = this.villageSpots(list), slots: number[] = list.map(() => 0);
      g.objects.slots.forEach((o, i) => {
        if (o.type < 16 || o.type > 18) return;
        if (o.node && !o.owner) { spots.push({ at: 'node', id: o.node, label: OBJECT_NAMES[o.type - 1] }); slots.push(i + 1); }
        else if (o.type === 18 && o.owner && g.players[o.owner - 1]?.bomb === i + 1 && !g.offRoad(g.players[o.owner - 1])) { spots.push({ at: 'actor', id: o.owner - 1, label: `${g.name(o.owner - 1)}身上的定時炸彈` }); slots.push(i + 1); }
      });
      if (!spots.length) { yield* g.say(p.id, '附近沒有能拆的東西'); return false; }
      const a = yield ask({ t: 'pick-map', p: p.id, title: '請選擇拆除目標', spots, cancellable: true, onScreen: true });
      if (typeof a !== 'number' || !spots[a]) return false;
      if (a < list.length) id = list[a].id; else slot = slots[a];
    } else id = this.aiDemolish(p);
    if (slot) {
      const o = g.objects.slots[slot - 1], carrier = o?.owner ? g.players[o.owner - 1] : undefined, node = o?.node || carrier?.node || 0;
      g.cards.consume(p, 12);
      g.objects.remove(slot);
      yield { t: 'fx', kind: 'demolish-object', p: p.id, node, target: carrier?.id };
      if (carrier) yield { t: 'fx', kind: 'bomb-removed', p: carrier.id };
      yield { t: 'board' };
      return true;
    }
    const v = this.s.villages[id];
    if (!v?.kind || v.owner === undefined || v.owner === p.id) return false;
    g.cards.consume(p, 12);
    const lv = v.lv ?? 1, name = SS_VILLAGE_KINDS[v.kind].name, boss = g.players[v.owner];
    g.addHostility(boss.id, p.id, 30 * g.priceIndex);
    if (lv >= 3) { const back = Math.min(SS_VILLAGE_TOP_REP, this.ship(boss).rep); this.ship(boss).rep -= back; v.rep = Math.max(SS_VILLAGE_HEAD_REP, (v.rep ?? SS_VILLAGE_HEAD_REP + SS_VILLAGE_TOP_REP) - SS_VILLAGE_TOP_REP); }
    if (lv > 1) v.lv = lv - 1; else { delete v.kind; delete v.lv; delete v.sealed; }
    yield* g.say(p.id, `${g.name(p.id)}用拆除卡拆了${g.name(boss.id)}在「${SS_DISCOVERIES[id].name}」村的${name}：${lv > 1 ? `降到 ${lv - 1} 級` : '拆光了'}${lv >= 3 ? `，${g.name(boss.id)}聲望 -${SS_VILLAGE_TOP_REP}` : ''}`);
    yield { t: 'board' };
    return true;
  }
  /** A computer's 拆除卡: the rival 度假村 / 購物中心 of the highest level, 2 at least, out of the clouds; -1: none. */
  private aiDemolish(p: Player): number {
    let best = -1, top = 1;
    for (const x of this.cardVillages(p)) { const v = this.s.villages[x.id]; if (v.kind !== 'coach' && (v.lv ?? 1) > top) { top = v.lv ?? 1; best = x.id; } }
    return best;
  }

  /**
   * 查封卡: what somebody else built on a village in sight does no business for SS_SEAL_DAYS days — no 住宿費, no 消費,
   * no boats (its 村長's own neither). A computer seals a rival 度假村 / 購物中心 of level 2 or more on the lane ahead of it.
   */
  private *sealCard(p: Player, human: boolean): Flow<boolean> {
    const g = this.g, list = this.cardVillages(p, true);
    let id = -1;
    if (human) {
      if (!list.length) { yield* g.say(p.id, '附近沒有能查封的村莊'); return false; }
      const a = yield ask({ t: 'pick-map', p: p.id, title: '請選擇查封哪個村莊', spots: this.villageSpots(list), cancellable: true, onScreen: true });
      if (typeof a !== 'number' || !list[a]) return false;
      id = list[a].id;
    } else id = this.aiSeal(p);
    const v = this.s.villages[id];
    if (!v?.kind || v.owner === undefined || v.owner === p.id) return false;
    g.cards.consume(p, 28);
    v.sealed = g.daysElapsed + SS_SEAL_DAYS;
    g.addHostility(v.owner, p.id, 30 * g.priceIndex);
    yield* g.say(p.id, `${g.name(p.id)}用查封卡查封了${g.name(v.owner)}在「${SS_DISCOVERIES[id].name}」村的${SS_VILLAGE_KINDS[v.kind].name}，${SS_SEAL_DAYS} 天不能營業`);
    yield { t: 'board' };
    return true;
  }
  private aiSeal(p: Player): number {
    const ahead = this.ship(p).path.slice(0, 6).map(n => this.g.board.seaKeys?.[n] ?? '').filter(k => k.startsWith('V')).map(k => Number(k.slice(1)));
    return this.cardVillages(p, true).find(x => { const v = this.s.villages[x.id]; return ahead.includes(x.id) && v.kind !== 'coach' && (v.lv ?? 1) >= 2; })?.id ?? -1;
  }
  private *priceCard(g: Game, p: Player, id: number, human: boolean): Flow<boolean> {
    const red = id === 24, goods = this.cardGoods(p, id);
    if (!goods.length) { if (human) yield* g.say(p.id, red ? '船上沒有貨，紅卡現在用不上' : '對手的船上都沒有貨，黑卡現在用不上'); return false; }
    g.cards.consume(p, id);
    for (const q of this.fleet(p)) {
      const ship = this.ship(q), t = (ship.tint ??= {});
      for (const x of goods) t[x] = (t[x] ?? 0) + (red ? SS_CARD_PCT : -SS_CARD_PCT);
      if (!red && q.id !== p.id && goods.some(x => (ship.cargo[x] ?? 0) > 0)) g.addHostility(q.id, p.id, 60 * g.priceIndex);
    }
    // (the result on a card of its own, ui/screens/ss-card.ts: the goods drawn, the percentage large)
    yield { t: 'fx', kind: 'ss-card', p: p.id, data: { card: id, pct: red ? SS_CARD_PCT : -SS_CARD_PCT, human,
      goods: goods.map(x => ({ name: x, img: SS_GOODS.indexOf(GOOD[x]) })), text: `${red ? '紅卡' : '黑卡'}：${goods.join('、')}，下個港口${red ? '多' : '少'}賣 ${SS_CARD_PCT}%` } };
    return true;
  }
  /** A computer's 紅卡: with five boxes or more aboard; its 黑卡: a rival has five boxes or more of goods it does not carry itself. */
  aiCardEffect(_g: Game, p: Player, id: number): boolean | undefined {
    if (id === 7) { const v = this.s.villages[this.villageAt(p)]; return !!v?.kind && v.owner !== undefined && v.owner !== p.id && v.kind !== 'coach' && (v.lv ?? 1) >= 2; }
    if (id === 9) return this.angelVillages(p).length > 0;
    if (id === 12) return this.aiDemolish(p) >= 0;
    if (id === 28) return this.aiSeal(p) >= 0;
    if (id !== 24 && id !== 25) return undefined;
    const mine = this.ship(p).cargo;
    if (id === 24) return this.boxes(this.ship(p)) >= 5;
    return this.fleet(p).some(q => q.id !== p.id && Object.entries(this.ship(q).cargo).reduce((a, [x, n]) => a + (mine[x] ? 0 : n), 0) >= 5) && !this.cardGoods(p, 25).some(x => (mine[x] ?? 0) > 0);
  }
  cardText(_g: Game, _p: Player, id: number): string | undefined { return SS_CARD_USE[id]; }

  /** 轉向卡: the ship sails back to the station it left (at a station it only chooses again when it leaves). */
  turned(_g: Game, q: Player): void {
    const ship = this.ship(q);
    ship.astray = true;   // (a ship with a 目的港 sails its next roll as it was turned, then finds its way again)
    if (this.isStation(q.node)) { ship.path = []; return; }
    const { ahead, behind } = this.lane(q);
    if (!behind) return;
    ship.from = ahead?.to ?? ship.dest; ship.dest = behind.to; ship.path = [...behind.path];
    q.lastNode = ahead?.path[0] ?? q.lastNode;
  }
  /** Before the ship moves off — the dice, a 遙控骰子 or a 烏龜卡 alike: at a station the course is chosen. */
  *course(_g: Game, p: Player): Flow {
    if (p.stay) return;
    yield* this.heading(p);
    if (!this.ship(p).path.length) yield* this.pickCourse(p, p.node, 0);
  }
  /**
   * Before every roll the 目的港 is looked at again (a port is entered only by stopping on its square, the user
   * 2026-12-08: a ship that sailed past turns round and tries again): a computer's captain names its own
   * (SeaCaptain.aim), then the shortest way is taken from where the ship lies — on its lane, or back along it.
   */
  private *heading(p: Player): Flow {
    const ship = this.ship(p);
    if (ship.astray) { ship.astray = false; return; }
    if (!this.g.isHuman(p)) ship.nav = this.captain.aim(p);
    if (!ship.nav) return;
    const nav = this.navWay(p, p.node);
    if (nav) { this.takeWay(p, p.node, nav.way); return; }
    if (this.at.get(ship.nav)?.[0] === p.node) return;
    const name = SS_PORTS[ship.nav]?.name ?? '';
    ship.nav = undefined;
    yield* this.g.say(p.id, `去${name}港的路現在走不通，導航取消了`);
  }
  /**
   * A computer's tools at sea. 地獄 fires its 飛彈 first (`aiMissile`). The 遙控骰子: used when its 目的港 lies one to six
   * squares off — the one sure way into a port. (Its other tools: the original's judgement.)
   */
  *aiTools(g: Game, p: Player): Flow<boolean> {
    const ship = this.ship(p);
    const target = this.aiMissile(p);
    if (target) { yield* g.say(p.id, '使用飛彈'); if (yield* g.tools.use(p, 7, target)) return true; }
    if (!(p.tools[7] > 0) || p.turtle || p.stay || ship.astray) return false;
    ship.nav = this.captain.aim(p);
    const nav = ship.nav ? this.navWay(p, p.node) : undefined;
    if (!nav || nav.steps > 6 || this.questPort(p, ship.nav!)) return false;
    yield* g.say(p.id, '使用遙控骰子');
    return yield* g.tools.use(p, 8, nav.steps);
  }
  /**
   * 地獄's computers like their 飛彈 (SS_AI_MISSILE; the user 2026-12-08: 「地獄難度的電腦 比較喜歡用飛彈」). Where one of
   * p's would go now: the square of the rival ship with the most aboard (boxes and 補給, `load` at least), out of the
   * clouds as a human's aim must be, clear of its own ship; 0: not fired.
   */
  aiMissile(p: Player): number {
    const g = this.g;
    if (g.aiLevel(p) < 3 || !(p.tools[6] > 0)) return 0;
    const aim = this.blastZone().aim, me = g.node(p.node);
    let best = 0, top = SS_AI_MISSILE.load - 1;
    for (const q of this.fleet(p)) {
      const n = g.node(q.node);
      if (q.id === p.id || g.offRoad(q) || g.teammates(p, q) || !n || !aim(n)) continue;
      if (Math.abs(n.x - me.x) <= SS_AI_MISSILE.clear && Math.abs(n.y - me.y) <= SS_AI_MISSILE.clear) continue;
      const load = this.boxes(this.ship(q)) + this.ship(q).supplies;
      if (load > top) { top = load; best = q.node; }
    }
    return best;
  }
  /** …and at a 道具店 they buy 飛彈 before anything else, while the 點券 last, up to SS_AI_MISSILE.keep aboard. */
  private aiMissileBuy(p: Player): void {
    const g = this.g, price = SS_TOOL_PRICE[7] ?? TOOLS[6].price;
    while (g.aiLevel(p) >= 3 && p.tools[6] < SS_AI_MISSILE.keep && p.points >= price && (g.tools.shopStock[6] ?? 0) > 0 && !g.banned('tools', 7)) g.tools.buyTool(p, 7, price);
  }

  // ---------------------------------------------------------------- the ships that roam the sea (docs/rules/38 §七)

  /** The roaming ships on the board now (not those following someone, nor the 西洋帆船 once it has gone). */
  roamers(): Roamer[] { return (this.s.roam ?? []).filter(m => m.with === undefined && !m.gone); }
  roamAt(node: number): Roamer | undefined { return this.roamers().find(m => m.node === node); }
  /** The ship following p, if any. */
  follower(p: Player | number): Roamer | undefined { const id = typeof p === 'number' ? p : p.id; return (this.s.roam ?? []).find(m => m.with === id && !m.gone); }
  /** A square a roaming ship may be on: open water of sea `r` (no station), not the lane out of 南京 nor the last one home, nobody there. */
  private roamSquare(n: number, r: SsRegion, but?: Roamer): boolean {
    if (this.isStation(n) || this.regionOf.get(n) !== r) return false;
    if (this.routes(n).some(x => this.code.get(x.to) === SS_HOME)) return false;
    return !this.g.players.some(q => q.placed && q.node === n) && !(this.s.roam ?? []).some(m => m !== but && m.with === undefined && !m.gone && m.node === n) && !this.g.objects.at(n);
  }
  /** Eight ships and the 西洋帆船, set on the seas from the game's seed (its own draws: the game's dice are not touched). */
  private spawnRoamers() {
    const r = new Rng(daySeed((this.g.settings.seed ^ 0x0a3a71) >>> 0, 0));
    const kinds: SsRoamKind[] = [...SS_ROAM_ALWAYS, ...SS_ROAM_EITHER.map(pair => pair[r.below(2)])];
    for (let i = kinds.length - 1; i > 0; i--) { const j = r.below(i + 1); [kinds[i], kinds[j]] = [kinds[j], kinds[i]]; }
    // spread over the seas: the first four seas two each … (回程 one); the 西洋帆船 in a sea with a gate still ahead of it
    const seas: SsRegion[] = ['南洋', '西洋', '西域', '東非', '回程', '南洋', '西洋', '西域'];
    this.s.roam = [];
    const put = (kind: SsRoamKind, look: SsRoamKind, region: SsRegion) => {
      const free = this.nodesOfRegion(region).filter(n => this.roamSquare(n, region));
      if (!free.length) return;
      const node = free[r.below(free.length)];
      this.s.roam!.push({ kind, look, node, last: 0, region });
    };
    kinds.forEach((k, i) => put(k, k, seas[i % seas.length]));
    const looks = kinds.filter(k => k !== 'chen' && k !== 'zhenghe');
    put('west', looks[r.below(looks.length)] ?? 'trader', (['南洋', '西洋', '西域'] as const)[r.below(3)]);
  }
  /** Each day every roaming ship sails 1–6 squares along the lanes of its own sea, turning where it likes (never through a gate, never onto a ship). */
  private roamDaily() {
    const g = this.g, r = new Rng(daySeed((g.settings.seed ^ 0x0a3a72) >>> 0, g.daysElapsed));
    for (const m of this.roamers()) {
      const steps = SS_ROAM_STEPS[0] + r.below(SS_ROAM_STEPS[1] - SS_ROAM_STEPS[0] + 1);
      for (let k = 0; k < steps; k++) {
        const ways = g.node(m.node).adjacent.filter(a => a && this.roamWay(a, m));
        const on = ways.filter(a => a !== m.last);
        const next = on.length ? on[r.below(on.length)] : ways.includes(m.last) ? m.last : 0;
        if (!next) break;
        m.last = m.node; m.node = next;
      }
      // (never left lying on a station: on to the next open square, or back)
      for (let k = 0; k < 8 && this.isStation(m.node); k++) {
        const ways = g.node(m.node).adjacent.filter(a => a && this.roamWay(a, m)), on = ways.filter(a => a !== m.last);
        const next = on.length ? on[r.below(on.length)] : ways[0];
        if (!next) break;
        m.last = m.node; m.node = next;
      }
    }
  }
  /** Square `a` lets roaming ship m on: its own sea's water or one of its ports (passed through), no gate, no ship, no other roamer. */
  private roamWay(a: number, m: Roamer): boolean {
    const c = this.code.get(a);
    if (c !== undefined) return this.isPort(c) && c !== SS_HOME && this.regionOf.get(a) === m.region;
    return this.roamSquare(a, m.region, m);
  }
  /** A roaming ship set down again somewhere in its sea (after a meeting, or when it stops following). */
  private roamAgain(m: Roamer) {
    const g = this.g, free = this.nodesOfRegion(m.region).filter(n => this.roamSquare(n, m.region, m));
    // (away from every ship, when the sea has room)
    const far = free.filter(n => !g.players.some(q => q.placed && g.node(q.node) && Math.hypot(g.node(q.node).x - g.node(n).x, g.node(q.node).y - g.node(n).y) < 400));
    const pool = far.length ? far : free;
    m.with = undefined; m.turns = undefined; m.last = 0;
    if (pool.length) m.node = pool[g.rng.below(pool.length)];
  }
  /** The card of a roaming ship met (ui/screens/ss-roam.ts): its picture, its name, what it does. */
  private *roamCard(p: Player, m: Roamer, text: string, opts: { name?: string; look?: SsRoamKind; tone?: 'good' | 'bad' | 'odd' } = {}): Flow {
    const d = SS_ROAM[m.kind];
    yield { t: 'fx', kind: 'ss-roam', p: p.id, data: { kind: opts.look ?? (m.kind === 'west' ? 'west' : m.look), name: opts.name ?? d.name, tone: opts.tone ?? d.tone, text, human: this.g.isHuman(p) } };
  }
  /** Ship p comes upon roaming ship m. `force`: tests (the 番商's word true or not, the pirate's way, the 引水船's gift). */
  *meet(p: Player, m: Roamer, force?: { truth?: boolean; rob?: boolean; tool?: boolean }): Flow {
    const g = this.g, ship = this.ship(p), who = g.name(p.id), d = SS_ROAM[m.kind];
    if (m.kind === 'west') {
      // only a human comes upon it (a computer sails by and sees one more merchantman)
      if (!g.isHuman(p)) return;
      yield* this.roamCard(p, m, '一艘樣式古怪的西洋帆船靠了過來，船頭站著一位船長。', { tone: 'odd' });
      yield* this.roamCard(p, m, '「我叫爾拉費·卡斯特羅，奉西班牙國王之命出海，到世界各地尋找新的發現物。昨夜一場怪異的風暴把我們捲進漩渦，醒來就到了這片陌生的海域……這是哪一年？」', { name: '爾拉費·卡斯特羅', tone: 'odd' });
      yield* this.roamCard(p, m, '「……大明永樂年間？真不可思議。」', { name: '爾拉費·卡斯特羅', tone: 'odd' });
      const next = (['西洋', '西域', '東非'] as const).find(x => !this.s.open.includes(x));
      if (next) {
        yield* this.roamCard(p, m, `「多謝你幫我認路。這份海圖送給你，拿著它，前面那片海域的關卡不會攔你。」\n得到${next}的通關文書`, { name: '爾拉費·卡斯特羅' });
        this.s.open.push(next);
        this.light(SS_PASSES[next].before);
        if (this.s.first[next] === undefined) { this.s.first[next] = p.id; ship.rep += SS_FIRST_REP; }
        yield* g.say(p.id, `${who}得到${next}文書，關口打開了，大家都能通過`);
      } else {
        ship.rep += SS_ROAM_WEST_REP;
        yield* this.roamCard(p, m, `「多謝你幫我認路。你的大名，我會講給遇到的每一艘船聽。」\n聲望 +${SS_ROAM_WEST_REP}`, { name: '爾拉費·卡斯特羅' });
      }
      m.gone = true;
      yield* this.roamCard(p, m, '帆船消失在霧裡，再也沒有出現過。', { tone: 'odd' });
      yield { t: 'board' };
      return;
    }
    if (SS_ROAM_FOLLOW.includes(m.kind)) {
      const old = this.follower(p);
      if (old) this.roamAgain(old);
      m.with = p.id; m.turns = SS_ROAM_TURNS;
      const line = m.kind === 'zhenghe' ? `鄭和的寶船隊與${who}結伴同行 ${SS_ROAM_TURNS} 回合\n這期間的遭遇全部逢凶化吉`
        : m.kind === 'chen' ? `海盜王陳祖義盯上了${who}，尾隨 ${SS_ROAM_TURNS} 回合\n這期間的遭遇全部是壞結果`
          : `瘟船纏上了${who}，跟 ${SS_ROAM_TURNS} 回合\n每回合多耗 1 份補給`;
      yield* this.roamCard(p, m, line);
      yield { t: 'board' };
      return;
    }
    let line = '', act: (() => Flow<unknown>) | undefined;
    if (m.kind === 'supply') {
      // every empty box of the hold (the user 2026-12-06: 「補給船就是補滿，有多少空位補多少」)
      const n = this.free(ship);
      line = n ? `補給船靠過來，把貨倉的空位全補上了：免費送了 ${n} 份補給` : '補給船想送些補給，可是貨倉已經滿了';
      if (n) act = function* () { ship.supplies += n; };
    } else if (m.kind === 'tribute') {
      const o = this.outcome(p, { t: 'goods', n: 1 + g.rng.below(2) }, d.name);
      line = `朝貢的使船路過，送了些特產\n${o.line}`; act = o.act;
    } else if (m.kind === 'pilot') {
      const tool = force?.tool ?? g.rng.below(2) === 0, t = SS_ROAM_TOOLS[g.rng.below(SS_ROAM_TOOLS.length)];
      if (tool && g.tools.receive(p, t)) line = `引水船帶了一段路，臨走送了一個${TOOLS[t - 1].name}\n${SS_TOOL_USE[t] ?? ''}`;
      else { const o = this.outcome(p, { t: 'gift' }, d.name); line = `引水船帶了一段路，臨走送了份禮\n${o.line}`; act = o.act; }
    } else if (m.kind === 'trader') {
      const aboard = Object.keys(ship.cargo).filter(k => ship.cargo[k] > 0).sort((a, b) => ship.cargo[b] - ship.cargo[a] || GOOD[b].price - GOOD[a].price);
      if (!aboard.length) line = '番商看了看空空的貨倉，搖搖頭走了';
      else {
        const x = aboard[0], ports = Object.keys(SS_PORTS).filter(c => c !== SS_HOME && this.regionOpen(SS_PORTS[c].region) && this.sellPrice(c, x) > 0);
        const best = [...ports].sort((a, b) => this.sellPrice(b, x) - this.sellPrice(a, x))[0];
        const truth = force?.truth ?? g.rng.below(100) < SS_ROAM_TRUE, others = ports.filter(c => c !== best);
        const told = truth || !others.length ? best : others[g.rng.below(others.length)];
        line = told ? `番商說：「你船上的${x}，拿到${SS_PORTS[told].name}去賣，價錢最好！」\n番商的話有真有假` : '番商嘰哩咕嚕說了一通，一句也沒聽懂';
      }
    } else if (m.kind === 'pirate') {
      const rob = force?.rob ?? g.rng.below(2) === 0;
      if (rob && p.cash > 0) {
        const dis = this.disaster(p, 'robbed', d.name);
        yield* this.roamCard(p, m, `海盜小船靠了上來！\n${dis.line}`);
        if (dis.act && !(yield* this.ward(p, 'robbed', dis))) yield* dis.act();
        this.roamAgain(m);
        yield { t: 'board' };
        return;
      }
      const o = this.outcome(p, { t: 'stolen' }, d.name);
      line = `海盜小船靠了上來！\n${o.line}`; act = o.act;
    } else if (m.kind === 'cheat') {
      const aboard = Object.keys(ship.cargo).filter(k => ship.cargo[k] > 0).sort((a, b) => GOOD[b].price - GOOD[a].price);
      const junk = [...SS_GOODS].filter(x => !x.rare).sort((a, b) => a.price - b.price)[0].name;
      const x = aboard.find(k => k !== junk);
      if (!x) line = '奸商船湊過來想做買賣，船上沒有值錢的貨，悻悻地走了';
      else {
        const n = Math.min(ship.cargo[x], 1 + g.rng.below(2));
        line = `奸商花言巧語，用 ${n} 箱${junk}換走了 ${n} 箱${x}`;
        act = function* (this: ShengshiSeaRules) {
          this.drop(ship, x, n);
          ship.cargo[junk] = (ship.cargo[junk] ?? 0) + n; ship.paid[junk] = (ship.paid[junk] ?? 0) + n * GOOD[junk].price;
        }.bind(this);
      }
    }
    yield* this.roamCard(p, m, line);
    if (act) yield* act();
    this.roamAgain(m);
    yield { t: 'board' };
  }
  /** p's turn begins with a ship alongside: the 瘟船 eats a 補給; its turns run down, then it sails off and roams again. */
  private *followTurn(p: Player): Flow {
    const m = this.follower(p);
    if (!m) return;
    const ship = this.ship(p), name = SS_ROAM[m.kind].name;
    if (m.kind === 'plague' && ship.supplies > 0) { ship.supplies -= 1; yield* this.g.say(p.id, `瘟船還跟著：多耗 1 份補給（還剩 ${ship.supplies} 份）`); }
    m.turns = (m.turns ?? 1) - 1;
    if (m.turns > 0) return;
    this.roamAgain(m);
    yield* this.g.say(p.id, m.kind === 'zhenghe' ? '鄭和的寶船隊告辭遠去了' : `${name}終於走了`);
    yield { t: 'board' };
  }
  /** What the board draws (ui/board-view.ts): every roaming ship in sight, and those sailing alongside someone. */
  roamShown(): { key: number; look: SsRoamKind; node: number; last: number; with?: number; turns?: number }[] {
    return (this.s.roam ?? []).map((m, i) => ({ key: i, look: m.look, node: m.node, last: m.last, with: m.with, turns: m.turns, gone: m.gone })).filter(m => !m.gone);
  }
  /** A 傳送機 may pick a roaming ship up (the user 2026-12-06) and set it on any open square in sight — its sea is then that one. */
  roamPicks(): { id: number; node: number; label: string }[] {
    return (this.s.roam ?? []).map((m, i) => ({ id: i, node: m.node, label: SS_ROAM[m.look].name, m })).filter(x => x.m.with === undefined && !x.m.gone).map(({ id, node, label }) => ({ id, node, label }));
  }
  drifters(_g: Game, _p: Player) { return this.roamPicks(); }
  drifterBerth(_g: Game, id: number, n: number): boolean { return this.roamBerth(id, n); }
  drifterMove(_g: Game, id: number, n: number): void { this.roamMove(id, n); }
  roamBerth(id: number, n: number): boolean {
    const m = this.s.roam?.[id], r = this.regionOf.get(n);
    return !!m && !!r && this.roamSquare(n, r, m);
  }
  roamMove(id: number, n: number): void {
    const m = this.s.roam?.[id], r = this.regionOf.get(n);
    if (!m || !r) return;
    m.node = n; m.last = 0; m.region = r;
  }

  // ---------------------------------------------------------------- 地雷, 定時炸彈, 飛彈 at sea (the user 2026-12-06)

  /** A blast at sea: any square of the sea, and nothing ashore (the villages are no plots). */
  blastZone(_g?: Game, _p?: Player): { node(n: BoardNode): boolean; plots: boolean; aim(n: BoardNode): boolean; berth(n: BoardNode, q: Player): boolean } {
    // aimed at, or laid on, only where the clouds are gone: a square some ship is or has been on and the two beyond it, a region lit whole
    let known: Set<number> | undefined;
    const aim = (n: BoardNode) => {
      if (!known) {
        known = new Set(this.s.fogLog);
        for (const q of this.g.players) if (q.placed && !q.bankrupt && this.g.node(q.node)) known.add(q.node);   // (the screen clears the clouds around every ship)
        for (let k = 0; k < 2; k++) for (const id of [...known]) for (const a of this.g.node(id)?.adjacent ?? []) if (a) known.add(a);
      }
      const reg = this.regionOf.get(n.id);
      return known.has(n.id) || (!!reg && this.s.lit.includes(reg));
    };
    // a 傳送機 sets a ship down only on such a square of an open sea — never past a gate still shut to it, nor on the
    // last lane home (長崎關 → 南京: the check is not gone round)
    const berth = (n: BoardNode, q: Player) => aim(n) && !this.roamAt(n.id) && this.regionOpen(this.regionOf.get(n.id)) && !(this.isGateCode(this.code.get(n.id) ?? '') && !this.gateOpen(n.id, q)) && !this.homeLane(n.id);
    return { node: () => true, plots: false, aim, berth };
  }
  /** A square of the lane between 長崎關 and 南京. */
  private homeLane(n: number): boolean {
    if (this.isStation(n)) return false;
    const ends = this.routes(n).map(r => this.code.get(r.to));
    return ends.includes(SS_HOME) && ends.includes('G5');
  }
  /** A ship set down elsewhere by a 傳送機: its course is gone — chosen again when it next moves off (either way along a lane). */
  moved(_g: Game, q: Player): void { Object.assign(this.ship(q), { path: [], dest: 0, from: 0 }); }

  /** n squares' load off the ship — a box of cargo or a 補給, each drawn at random among all that is aboard; what went. */
  private loseLoad(ship: Ship, n: number): { boxes: number; supplies: number } {
    const out = { boxes: 0, supplies: 0 };
    for (let k = 0; k < n; k++) {
      const boxes = this.boxes(ship), all = boxes + ship.supplies;
      if (!all) break;
      if (this.g.rng.below(all) < boxes) out.boxes += this.loseBoxes(ship, 1);
      else { ship.supplies -= 1; out.supplies += 1; }
    }
    return out;
  }
  /** n boxes off the ship, each drawn at random among all aboard; how many went. */
  private loseBoxes(ship: Ship, n: number): number {
    let lost = 0;
    for (; lost < n; lost++) {
      const goods = Object.keys(ship.cargo), all = this.boxes(ship);
      if (!all) break;
      let r = this.g.rng.below(all);
      this.drop(ship, goods.find(k => (r < ship.cargo[k] ? true : (r -= ship.cargo[k], false)))!, 1);
    }
    return lost;
  }

  /**
   * Nobody is carried off a ship to a hospital or a prison (Game.sendTo asks here first). Blown up (SS_BLAST; the user
   * 2026-12-08): a 地雷 or a 定時炸彈 takes the load of 20–50 % of the hold's squares, a 飛彈 of 40–70 % — boxes and 補給
   * alike, each drawn at random among what is aboard (`loseLoad`) — and a 飛彈, one time in two, one level of ONE
   * upgraded part, drawn among those upgraded (the user: 「就隨機抽一個就行，你別全給人降了」) — a smaller hold keeps what fits.
   */
  *sendTo(g: Game, p: Player, place: 'hospital' | 'prison', days: number, by?: BlastBy): Flow<boolean> {
    const ship = this.ship(p), who = g.name(p.id);
    if (!by) {
      // 陷害卡 (docs/rules/38 §三): the ship is taken to the gate it would be held at, for the card's days (免罪卡 / 嫁禍卡
      // were asked by the card itself); a hospital stay from anywhere: nothing
      if (place !== 'prison') return true;
      const gate = this.holdGate(p);
      ship.held = days;
      if (gate) { ship.path = []; ship.dest = 0; ship.from = 0; yield* this.carry(p, gate); }
      yield* g.say(p.id, gate ? `${who}的船被帶到${this.stationName(gate)}，扣留 ${days} 天` : `${who}的船被就地扣留 ${days} 天`);
      return true;
    }
    const [lo, hi] = by === 'mine' || by === 'bomb' ? SS_BLAST.small : SS_BLAST.missile;
    const what = by === 'mine' ? '地雷' : by === 'bomb' ? '定時炸彈' : '飛彈';
    const lost = this.loseLoad(ship, Math.max(1, Math.round(ship.hold * (lo + g.rng.below(hi - lo + 1)) / 100)));
    const gone = [lost.boxes ? `${lost.boxes} 箱貨` : '', lost.supplies ? `${lost.supplies} 份補給` : ''].filter(Boolean).join('、');
    yield* g.say(p.id, gone ? `${who}的船被${what}炸到，丟了 ${gone}` : `${who}的船被${what}炸到，還好船上沒有貨也沒有補給`);
    if (by === 'mine' || by === 'bomb') return true;
    const parts = (['hold', 'sail', 'mazu'] as const).filter(k => (k === 'hold' ? ship.holdLv : ship[k]) > 0);
    if (parts.length && g.rng.below(100) < SS_BLAST.partPct) {
      const k = parts[g.rng.below(parts.length)];
      if (k === 'hold') {
        ship.holdLv -= 1;
        ship.hold = ship.holdLv ? SS_YARD.hold.levels[ship.holdLv - 1].v : SS_HOLD;
        const over = this.used(ship) - ship.hold;   // what no longer fits goes overboard: cargo first, then 補給
        if (over > 0) { const gone = this.loseBoxes(ship, over); ship.supplies = Math.max(0, ship.supplies - (over - gone)); }
      } else ship[k] -= 1;
      const lv = k === 'hold' ? ship.holdLv : ship[k];
      yield* g.say(p.id, `${SS_YARD[k].name}也被炸壞了，降到 ${lv ? `${lv} 級` : '沒升級的樣子'}`);
    }
    return true;
  }
  /** What ship p can raise in all, by a careful count: its cash (a debt counts against it), its deposit, its cargo at half its list price. */
  means(p: Player): number {
    const ship = this.ship(p);
    return p.cash + p.bank + Object.keys(ship.cargo).reduce((a, x) => a + Math.round(GOOD[x].price * SS_DUMP) * Math.max(0, ship.cargo[x]), 0);
  }
  /**
   * A village's bill — 住宿費, 購物費 — paid to its 村長 like a toll (the cash, the deposit, then the cargo at half price),
   * but never more than the ship can raise: what is still short is let off. Nobody goes bankrupt on a village (the
   * user 2026-12-08: 「我不想讓電腦太快的破產，我還是想讓玩家完整完成整個旅行」 — since a port is entered only by stopping on
   * it, ships sail to and fro by the ports and meet the villages there again and again: in 160 games of computers
   * 34 ended in a bankruptcy, 30 of them on 住宿費 and 購物費). The same for everybody. The passive cards work on it as on a
   * facility's fee in the city (`feeCards`; the user 2026-12-08: 「為啥 度假村 購物中心 渡口這種地方 收的錢不能用免費卡抵扣呢？」,
   * 「嫁禍卡也接進去 高額可以嫁禍給別人」): a 免費卡 waives it, a 嫁禍卡 has another ship pay it (framed onto the 村長
   * himself: nobody pays). Returns what was paid, whether a 免費卡 paid it, and who it fell to (`by`).
   */
  private *villageBill(p: Player, owner: Player, amount: number, reason: string): Flow<{ paid: number; free: boolean; by: number }> {
    const c = yield* this.feeCards(p, owner.id, amount);
    if (!c.amount) return { paid: 0, free: true, by: p.id };
    return { paid: yield* this.billPay(this.g.players[c.payer], owner, amount, reason, p), free: false, by: c.payer };
  }
  /** A village's bill paid by whoever it fell to (`from`: the ship it was framed from), never more than he can raise. */
  private *billPay(payer: Player, owner: Player, amount: number, reason: string, from: Player = payer): Flow<number> {
    const g = this.g;
    if (payer.id === owner.id) { yield* g.say(from.id, `${reason}嫁禍到${g.name(owner.id)}自己頭上，這筆 ${money(amount)} 元不用付了`); return 0; }
    if (payer.id !== from.id) yield* g.say(payer.id, `${g.name(payer.id)}被嫁禍，替${g.name(from.id)}付${reason} ${money(amount)} 元`);
    const pay = Math.min(amount, this.means(payer));
    if (pay > 0) yield* g.transfer(payer.id, owner.id, pay, 1, reason);
    if (pay < amount) yield* g.say(payer.id, `${g.name(payer.id)}實在拿不出這麼多，${g.name(owner.id)}只收到 ${money(pay)} 元，剩下的 ${money(amount - pay)} 元免了`);
    return pay;
  }
  /** A fee the passive cards work on, by the original's bar (Cards.tollPassive): 2000 × 物價指數 or more, or more than the payer has (`cashOnly`: than his cash). */
  private bigFee(p: Player, amount: number, cashOnly = false): boolean {
    return amount > 0 && (amount >= 2000 * this.g.priceIndex || amount > p.cash + (cashOnly ? 0 : p.bank));
  }
  /**
   * The passive cards on a village's fee, as Cards.tollPassive on a facility's: 免費卡 first (the fee is 0), then 嫁禍卡
   * (somebody else pays: the 村長 himself — it is simply not paid — or another ship at sea). Who pays now, and how much.
   */
  private *feeCards(p: Player, owner: number, amount: number, cashOnly = false): Flow<{ payer: number; amount: number }> {
    const g = this.g;
    if (!this.bigFee(p, amount, cashOnly)) return { payer: p.id, amount };
    if (yield* g.cards.tryFree(p, owner, amount)) return { payer: p.id, amount: 0 };
    const r = yield* g.cards.tryFrame(p, 1, amount, false, owner);
    return { payer: r >= 0 ? r : p.id, amount };
  }
  /**
   * Short of `need` for a payment at sea, cash and deposit gone, with cargo aboard: nobody goes bankrupt there and
   * nothing is sold on the spot — the ship owes it (its cash goes below zero) and sails on; the next port it comes to,
   * passing or stopping, it goes in by itself and everything aboard is sold there, at that port's prices, gain or
   * loss (`settle`). Only if that does not bring the cash back to zero is it bankrupt (the user 2026-12-08: 「如果船上
   * 有貨 或是 有存款 遇到扣款事件 到0的話 不會破產 而是現金變負數 繼續前進，然後到路過下一個港口自動進港自動賣出所有商品。不管這個
   * 港是賠是賺。如果全賣了彌補不了負數資產再破產」; until then the cargo was sold where the ship lay, at half price — the user
   * 2026-12-06). A ship with nothing aboard goes bankrupt as ever. Returns the part of `need` covered.
   */
  *raise(_g: Game, p: Player, need: number): Flow<number> {
    const ship = this.ship(p);
    if (need <= 0 || !Object.values(ship.cargo).some(n => n > 0)) return 0;
    p.cash -= need;
    yield* this.g.say(p.id, `${this.g.name(p.id)}錢不夠付，還差 ${money(need)} 元，先欠著（現金 −${money(-p.cash)} 元）。到下一個港口會自動進港，把船上的貨全部賣掉還上`);
    return need;
  }
  /** In debt at sea with cargo still to sell: not bankrupt yet (Game.forcedDebit asks). */
  inDebt(_g: Game, p: Player): boolean { return p.cash < 0 && Object.values(this.ship(p).cargo).some(n => n > 0); }
  /**
   * A ship in debt come into port `c` (`raise`): every box aboard is sold here, whatever this port pays — a 行會's
   * order, the boxes on the deck, all of it; the deposit then makes up what is still short. Still below zero: bankrupt.
   */
  private *settle(p: Player, c: string): Flow {
    const g = this.g, ship = this.ship(p), owed = -p.cash;
    if (owed <= 0) return;
    yield* g.say(p.id, `${g.name(p.id)}欠著 ${money(owed)} 元，進${SS_PORTS[c].name}港把船上的貨全部賣掉還債`);
    const before = p.cash;
    for (const x of Object.keys(ship.cargo)) { const n = ship.cargo[x] ?? 0; if (n > 0) yield* this.sell(p, c, x, n); }
    ship.deck = [];
    const got = p.cash - before;
    if (p.cash < 0 && p.bank > 0) { const k = Math.min(p.bank, -p.cash); p.bank -= k; p.cash += k; }
    if (p.cash < 0) {
      yield* g.say(p.id, `貨全賣了，得 ${money(got)} 元，還差 ${money(-p.cash)} 元還不上`);
      p.cash = 0;
      yield* g.bankrupt(p);
      return;
    }
    yield* g.say(p.id, `貨全賣了，得 ${money(got)} 元，債還清了，還剩現金 ${money(p.cash)} 元`);
  }

  /** Puts ship p on square `to` (a carry, not a sail: no step is walked). */
  private *carry(p: Player, to: number): Flow {
    const back = this.routes(to).find(r => r.to === this.ship(p).from);
    p.lastNode = back?.path[0] ?? this.g.node(to).adjacent.find(a => a && a !== to) ?? to;
    p.node = to;
    this.see(to);
    yield { t: 'teleport', p: p.id, node: to };
  }

  /** The gate a ship is held at: one of the last region opened, the nearer (none opened yet: undefined, held where it is). */
  private holdGate(p: Player): number | undefined {
    const last = this.s.open[this.s.open.length - 1];
    if (!last) return undefined;
    const here = this.g.node(p.node);
    return [...this.code].filter(([, c]) => SS_GATES[c]?.opens === last).map(([n]) => n)
      .sort((a, b) => Math.hypot(this.g.node(a).x - here.x, this.g.node(a).y - here.y) - Math.hypot(this.g.node(b).x - here.x, this.g.node(b).y - here.y) || a - b)[0];
  }

  /** The boxes of goods aboard. */
  private boxes(ship: Ship): number { return Object.values(ship.cargo).reduce((a, n) => a + n, 0); }

  /** What an option costs, as its button says it. */
  private optionCost(o: SsOption): string {
    return [o.pay ? `花 ${money(o.pay)} 元` : '', o.supply ? `用掉 ${o.supply} 份補給` : '', o.box ? `送出 ${o.box} 箱貨` : ''].filter(Boolean).join('、');
  }
  /** Why ship p cannot take an option now (undefined: it can): what it costs is not aboard. */
  private optionOff(p: Player, o: SsOption): string | undefined {
    const ship = this.ship(p);
    if (o.pay && p.cash < o.pay) return '現金不夠';
    if (o.supply && ship.supplies < o.supply) return '船上沒有補給';
    if (o.box && this.boxes(ship) < o.box) return '船上沒有貨';
    return undefined;
  }

  /** An outcome that does on ship p what its story says (the others are drawn only when none does, and then stand in — `outcome`). */
  private outcomeFits(p: Player, ef: SsEffect): boolean {
    const ship = this.ship(p);
    if (ef.t === 'buyout' || ef.t === 'forced') return this.boxes(ship) > 0;
    if (ef.t === 'supply') return ef.v > 0 ? this.free(ship) > 0 : ship.supplies > 0;
    if (ef.t === 'guard') return !ship.guard;
    if (ef.t === 'jinx') return !ship.jinx;
    if (ef.t === 'gift') return this.giftPool(p).length > 0;
    if (ef.t === 'fee') return p.cash > 0;
    if (ef.t === 'stolen') return p.cards.length > 0 || p.tools.some(n => n > 0) || ship.supplies > 0;
    return true;
  }

  /**
   * What an outcome is roughly worth to ship p, in money — a computer's reckoning from what any captain sees (its own
   * ship, its cash); nothing of what will be drawn is read.
   */
  private worth(p: Player, ef: SsEffect): number {
    const ship = this.ship(p), boxes = this.boxes(ship), cost = Object.values(ship.paid).reduce((a, v) => a + v, 0), box = boxes ? cost / boxes : 3000;
    switch (ef.t) {
      case 'cash': return ef.v;
      case 'fee': return -Math.min(ef.v, p.cash);
      case 'goods': return ef.n * 3000;
      case 'buyout': return boxes ? Math.min(ef.n, boxes) * box : 2000;
      case 'forced': return boxes ? -Math.min(ef.n, boxes) * box * 0.3 : 0;
      case 'supply': return ef.v * 1500;
      case 'points': return (ef.lo + ef.hi) / 2 * 30;
      case 'guard': return ship.guard ? 900 : 2500;
      case 'jinx': return -2500;
      case 'morale': return Math.max(cost, 10000) * ef.v / 100;
      case 'gift': return 3000;
      case 'stolen': return p.cards.length || p.tools.some(n => n > 0) ? -3000 : -1500;
      case 'wreck': return ship.supplies > 0 ? -1500 : -cost * 0.3;
      case 'robbed': return -p.cash * 0.03;
      case 'held': return -5000;
      default: return 0;
    }
  }
  /** A computer's option: the one worth the most by its odds (its 媽祖像) — or, the weaker its level the oftener, any of them (SS_SAILORS.choice). */
  private aiOption(p: Player, e: SsEncounter, open: number[]): number {
    const g = this.g, ship = this.ship(p);
    if (open.length > 1 && g.rng.below(100) < this.captain.choiceAtRandom(p)) return open[g.rng.below(open.length)];
    const luck = this.luck(p) / 100, boxes = this.boxes(ship), box = boxes ? Object.values(ship.paid).reduce((a, v) => a + v, 0) / boxes : 3000;
    const mean = (l: SsOutcome[]) => l.reduce((a, x) => a + this.worth(p, x.effect), 0) / l.length;
    let best = open[0], top = -Infinity;
    for (const i of open) {
      const o = e.options[i], v = luck * mean(o.good) + (1 - luck) * mean(o.bad) - (o.pay ?? 0) - (o.supply ?? 0) * 1500 - (o.box ?? 0) * box;
      if (v > top) { top = v; best = i; }
    }
    return best;
  }

  /**
   * A 遭遇 square stopped on (the game's own play, the user 2026-12-06): one of SS_ENCOUNTERS, the player picks how to take
   * it (a human on ui/screens/ss-choice.ts, a computer by `aiOption`), what the option costs is given up, then good or bad
   * by the 媽祖像 (luck) and one of the option's outcomes on that side. The board shows what was chosen, what happened and
   * what it did; the three disasters go through `strike` (the cards that pass one on or stop it). Tests: `only` that
   * event, `force` the option, the side and the outcome on it.
   */
  *encounter(p: Player, only?: SsEncounter, force?: { option?: number; tone?: 'good' | 'bad'; k?: number }): Flow {
    const g = this.g, ship = this.ship(p), human = g.isHuman(p);
    const pool = SS_ENCOUNTERS.filter(x => !x.cargo || this.boxes(ship) > 0);
    const e = only ?? pool[g.rng.below(pool.length)];
    if (!e) return;
    const open = e.options.map((_, i) => i).filter(i => !this.optionOff(p, e.options[i]));
    if (!open.length) return;
    let pick = force?.option ?? -1;
    if (pick < 0 && human) {
      const q: SsChoiceAsk = { t: 'ss-choice', p: p.id, id: e.id, title: e.title, text: e.text, luck: this.luck(p), options: e.options.map(o => ({ label: o.label, cost: this.optionCost(o), ...(this.optionOff(p, o) ? { off: this.optionOff(p, o) } : {}) })) };
      const a = yield ask(q);
      if (typeof a === 'number' && open.includes(a)) pick = a;
    }
    if (pick < 0) pick = this.aiOption(p, e, open);
    const opt = e.options[pick];
    // what the option costs, whatever comes of it
    if (opt.pay) yield* g.transfer(p.id, SEA, opt.pay, 0, e.title);
    if (opt.supply) ship.supplies -= opt.supply;
    const gave: Record<string, number> = {};
    for (let k = 0; k < (opt.box ?? 0); k++) {
      const bag = Object.keys(ship.cargo).flatMap(x => Array<string>(ship.cargo[x]).fill(x));
      if (!bag.length) break;
      const x = bag[g.rng.below(bag.length)];
      this.drop(ship, x, 1); gave[x] = (gave[x] ?? 0) + 1;
    }
    const tone = force?.tone ?? (g.rng.below(100) < this.luck(p) ? 'good' : 'bad');
    const side = opt[tone], fit = side.filter(x => this.outcomeFits(p, x.effect)), from = fit.length ? fit : side;
    const out = (force?.k !== undefined ? side[force.k] : undefined) ?? from[g.rng.below(from.length)];
    const costs = [opt.pay ? `花了 ${money(opt.pay)} 元` : '', opt.supply ? `用掉 ${opt.supply} 份補給` : '', ...Object.entries(gave).map(([x, k]) => `送出${x} ${k} 箱`)].filter(Boolean).join('，');
    const story = `${human ? '' : g.name(p.id)}選了「${opt.label}」${costs ? `（${costs}）` : ''}\n${human ? out.text : out.text.replace(/您/g, g.name(p.id))}`;
    const ef = out.effect;
    const bonus = SS_BONUS_GIFT[e.id] === tone;   // (a card or a tool besides, whatever the end was)
    if (ef.t === 'wreck' || ef.t === 'robbed' || ef.t === 'held') { yield* this.strike(p, { id: e.id, title: e.title, text: story }, ef.t); if (bonus) yield* this.bonusGift(p, tone); return; }
    const { line, act } = this.outcome(p, ef, e.title);
    yield* this.board(p, 'fate', e.id, e.title, line ? `${story}\n${line}` : story, tone);
    if (act) yield* act();
    if (bonus) yield* this.bonusGift(p, tone);
  }

  /**
   * What a gift to p may be (SS_GIFT_UNDER): the cards and tools that work at sea, sold in its 道具店 for less than 100
   * 點券, still to be had (a copy left, not out of the game by 自訂規則) and with room for them aboard.
   */
  giftPool(p: Player): { card: number; tool: number }[] {
    const g = this.g;
    return [
      ...SS_SEA_CARDS.filter(id => cardPrice(id) < SS_GIFT_UNDER && (g.cards.remaining[id - 1] ?? 0) > 0 && !g.banned('cards', id) && g.cards.room(p, id)).map(id => ({ card: id, tool: 0 })),
      ...SS_SEA_TOOLS.filter(t => t <= 8 && (SS_TOOL_PRICE[t] ?? TOOLS[t - 1].price) < SS_GIFT_UNDER && (g.tools.shopStock[t - 1] ?? 0) > 0 && !g.banned('tools', t) && p.tools[t - 1] < MAX_HELD).map(t => ({ card: 0, tool: t })),
    ];
  }
  /**
   * A gift drawn for p now: its line and what hands it over; undefined when there is nothing to give. Shown as a card
   * square of the city shows its card (`flip`: the '?' turning over the ship, then the card or the tool itself coming
   * in — ui/map-fx.ts; the user 2026-12-08: 「事件裡獲得卡片的話 要出現那種之前城市裡踩到卡片格子才有的獲得卡片的顯示特效」).
   */
  private gift(p: Player): SsDid | undefined {
    const g = this.g, pool = this.giftPool(p);
    if (!pool.length) return undefined;
    const x = pool[g.rng.below(pool.length)];
    if (x.card) return { line: `得到一張${cardName(x.card)}（${SS_CARD_USE[x.card] ?? cardDef(x.card)?.text ?? ''}）`, act: function* () { if (yield* g.cards.take(p, x.card)) yield { t: 'fx', kind: 'card-received', p: p.id, data: { card: x.card, flip: true } }; } };
    return { line: `得到一個${TOOLS[x.tool - 1].name}（${SS_TOOL_USE[x.tool] ?? ''}）`, act: function* () { if (g.tools.receive(p, x.tool)) yield { t: 'fx', kind: 'tool-received', p: p.id, data: { tool: x.tool, flip: true } }; } };
  }
  /** An encounter of SS_BONUS_GIFT ended on its side: a card or a tool besides (nothing to give: nothing). */
  private *bonusGift(p: Player, tone: 'good' | 'bad'): Flow {
    const g = this.g;
    if (p.bankrupt || !p.whoPlays) return;
    const d = this.gift(p);
    if (!d) return;
    yield* g.say(p.id, `${tone === 'good' ? '另外還有一份意外的收穫' : '不過這一趟也不算白折騰'}：${g.isHuman(p) ? '' : g.name(p.id)}${d.line}`);
    if (d.act) yield* d.act();
  }

  /**
   * What an outcome (not a disaster) does on ship p, drawn now: the board's line and what does it. One whose story cannot
   * come true on this ship stands in with something near it (no goods to buy: a little money; no room for 補給, no 補給
   * to lose: the crew's mood; a 護身 or a 晦氣 already aboard, no card left to give: 點券 or the mood).
   */
  private outcome(p: Player, ef: SsEffect, title: string): SsDid {
    const g = this.g, ship = this.ship(p), aboard = Object.keys(ship.cargo).filter(k => ship.cargo[k] > 0);
    const list = (m: Record<string, number>) => Object.entries(m).map(([x, k]) => `${x} ${k} 箱`).join('、');
    const pts = (v: number, why = ''): SsDid => ({ line: `${why}得到 ${v} 點券`, act: function* () { p.points = (p.points + v) & 0xffff; yield { t: 'points', p: p.id, amount: v }; } });
    const mood = (v: number, why = ''): SsDid => ({ line: why + (v > 0 ? `船員士氣高漲，到下一個港口賣貨多賣 ${v}%` : `船員沒精神，到下一個港口賣貨少賣 ${-v}%`), act: function* () { ship.morale = v; } });
    if (ef.t === 'cash') {
      const v = round100(ef.v * (60 + g.rng.below(81)) / 100);
      return { line: `得到 ${money(v)} 元`, act: () => g.transfer(SEA, p.id, v, 1, title) };
    }
    if (ef.t === 'fee') {
      const v = Math.min(p.cash, round100(ef.v * (60 + g.rng.below(81)) / 100));
      if (v <= 0) return { line: '好在身上沒帶現金，一文錢也沒花' };
      return { line: `花掉 ${money(v)} 元`, act: () => g.transfer(p.id, SEA, v, 0, title) };
    }
    if (ef.t === 'goods') {
      const reg = this.regionOf.get(p.node) ?? '南洋';
      const from = SS_GOODS.filter(x => x.region === reg && !x.rare && !SS_HOME_GOODS.includes(x.name));
      const got: Record<string, number> = {};
      for (let k = 0; k < ef.n; k++) { const x = from[g.rng.below(from.length)].name; got[x] = (got[x] ?? 0) + 1; }
      return {
        line: `得到${list(got)}${this.free(ship) < ef.n ? '。貨倉放不下的先放在甲板上，進下一個港口就得賣掉' : ''}`,
        act: function* (this: ShengshiSeaRules) {
          for (const [x, k] of Object.entries(got)) for (let i = 0; i < k; i++) {
            const onDeck = this.free(ship) <= 0;
            ship.cargo[x] = (ship.cargo[x] ?? 0) + 1; ship.paid[x] = ship.paid[x] ?? 0;
            if (onDeck) ship.deck.push(x);
          }
        }.bind(this),
      };
    }
    if (ef.t === 'buyout' || ef.t === 'forced') {
      if (!aboard.length) {
        if (ef.t === 'forced') return { line: '好在船上沒有貨，對方什麼也沒拿到' };
        return { line: '可惜船上沒有貨，買賣沒做成。對方留下 2,000 元交個朋友', act: () => g.transfer(SEA, p.id, 2000, 1, title) };
      }
      const x = aboard[g.rng.below(aboard.length)], n = Math.min(ef.n, ship.cargo[x]);
      const avg = (ship.paid[x] ?? 0) / ship.cargo[x] || GOOD[x].price;
      const rate = ef.t === 'buyout' ? 150 + 10 * g.rng.below(11) : 50 + 10 * g.rng.below(5);
      const price = round100(avg * rate / 100);
      return {
        line: `${x} ${n} 箱被買走，每箱 ${money(price)} 元（成本的 ${rate}%）`,
        act: function* (this: ShengshiSeaRules) { this.drop(ship, x, n); yield* g.transfer(SEA, p.id, price * n, 1, title); }.bind(this),
      };
    }
    if (ef.t === 'supply') {
      if (ef.v > 0) {
        const k = Math.min(ef.v, this.free(ship));
        if (k <= 0) return mood(10, '貨倉放不下，就給水手們加了菜。');
        return { line: `得到 ${k} 份補給`, act: function* () { ship.supplies += k; } };
      }
      const k = Math.min(-ef.v, ship.supplies);
      if (k <= 0) return mood(-10, '船上已經沒有補給了，水手們只能餓著肚子趕路。');
      return { line: `損失 ${k} 份補給`, act: function* () { ship.supplies -= k; } };
    }
    if (ef.t === 'points') return pts(ef.lo + 10 * g.rng.below(Math.floor((ef.hi - ef.lo) / 10) + 1));
    if (ef.t === 'guard') {
      if (ship.guard) return pts(30, '船上已經有一道護身了。');
      return { line: '得到一道護身：下一次海難可以平安躲過', act: function* () { ship.guard = true; } };
    }
    if (ef.t === 'jinx') {
      if (ship.jinx) return mood(-10);
      return { line: '沾上了晦氣：下一次遇到海難，損失會加倍', act: function* () { ship.jinx = true; } };
    }
    if (ef.t === 'morale') return mood(ef.v);
    if (ef.t === 'gift') return this.gift(p) ?? pts(50);
    if (ef.t === 'stolen') {
      const bag = [...p.cards.map(id => ({ card: id, tool: 0 })), ...p.tools.flatMap((n, i) => Array.from({ length: n }, () => ({ card: 0, tool: i + 1 })))];
      if (bag.length) {
        const x = bag[g.rng.below(bag.length)];
        return { line: x.card ? `被偷走一張${cardName(x.card)}` : `被偷走一個${TOOLS[x.tool - 1]?.name ?? '道具'}`, act: function* () { if (x.card) g.cards.consume(p, x.card); else g.tools.consume(p, x.tool); } };
      }
      if (ship.supplies > 0) return { line: '船上沒有卡片和道具，被偷走了 1 份補給', act: function* () { ship.supplies -= 1; } };
      return { line: '好在船上沒什麼好偷的，什麼也沒丟' };
    }
    return { line: '' };
  }

  /**
   * One of the three sea disasters on ship q, drawn now (docs/rules/38 §一): what the board says, what does it, the money
   * it takes (robbed) and whether a computer would spend its 天使卡 on it. A 晦氣 aboard doubles it and is used up.
   */
  private disaster(q: Player, kind: 'wreck' | 'robbed' | 'held', title: string): { line: string; act?: () => Flow<unknown>; cash: number; heavy: boolean } {
    const g = this.g, ship = this.ship(q), twice = !!ship.jinx;
    const aboard = Object.keys(ship.cargo).filter(k => ship.cargo[k] > 0), boxes = aboard.reduce((a, k) => a + ship.cargo[k], 0);
    const list = (m: Record<string, number>) => Object.entries(m).map(([x, k]) => `${x} ${k} 箱`).join('、');
    let line = '', act: (() => Flow<unknown>) | undefined, cash = 0, heavy = false;
    if (kind === 'wreck') {
      if (ship.supplies > 0) {
        const k = Math.min(twice ? 2 : 1, ship.supplies);
        line = `損失 ${k} 份補給，貨物平安`;
        act = function* () { ship.supplies -= k; };
      } else if (!boxes) line = '船上沒有補給也沒有貨，沒什麼可損失的';
      else {
        const pct = Math.min(100, [10, 10, 10, 10, 30, 30, 30, 50, 50, 80][g.rng.below(10)] * (twice ? 2 : 1));
        const n = Math.max(1, Math.round(boxes * pct / 100)), bag = aboard.flatMap(x => Array<string>(ship.cargo[x]).fill(x)), lost: Record<string, number> = {};
        for (let k = 0; k < n; k++) { const x = bag.splice(g.rng.below(bag.length), 1)[0]; lost[x] = (lost[x] ?? 0) + 1; }
        line = `船上沒有補給，損失了${list(lost)}`;
        heavy = true;
        act = function* (this: ShengshiSeaRules) { for (const [x, k] of Object.entries(lost)) this.drop(ship, x, k); }.bind(this);
      }
    } else if (kind === 'robbed') {
      const pct = (1 + g.rng.below(5)) * (twice ? 2 : 1), v = Math.max(0, Math.min(q.cash, round100(q.cash * pct / 100)));
      if (q.cash <= 0 || v <= 0) line = '身上沒帶現金，對方只好算了';
      else {
        line = `損失 ${money(v)} 元（現金的 ${pct}%）`;
        cash = v; heavy = v > SS_FREE_OVER;
        act = () => g.transfer(q.id, SEA, v, 0, title);
      }
    } else {
      const days = 3 + g.rng.below(3) + (twice ? 3 : 0), gate = this.holdGate(q);
      line = gate ? `船被帶到${this.stationName(gate)}，扣留 ${days} 天` : `船被就地扣留 ${days} 天`;
      heavy = true;
      act = function* (this: ShengshiSeaRules) {
        ship.held = days;
        if (gate) { ship.path = []; ship.dest = 0; ship.from = 0; yield* this.carry(q, gate); }
      }.bind(this);
    }
    if (twice && act) { line += '（兆頭應驗了，比平常更重）'; ship.jinx = false; }
    return { line, act, cash, heavy };
  }

  /**
   * A disaster's cards (docs/rules/38 §一). 嫁禍卡 first, before anyone knows how bad it is: it goes to another ship
   * (whose owner may pass it on again, as on land); then the loss is drawn for whoever it stays with, and that player may
   * stop it — 免費卡 a robbery above SS_FREE_OVER, 免罪卡 being held (the 天使卡 stopped any of the three until 2026-12-08: it now builds a village, `angelCard`).
   */
  private *strike(p: Player, e: { id: string; title: string; text: string }, kind: 'wreck' | 'robbed' | 'held'): Flow {
    const g = this.g;
    let q = p, asked = false;
    if (g.cards.has(p, 19) && g.players.some(x => x.id !== p.id && x.whoPlays !== 0 && g.here(x) && !g.teammates(p, x))) {
      asked = true;
      yield* this.board(p, 'fate', e.id, e.title, `${e.text}\n${{ wreck: '眼看船上的東西就要保不住了', robbed: '眼看就要破財了', held: '眼看船就要被扣下了' }[kind]}`, 'bad');
      for (let k = 0; k < 16; k++) {
        const r = yield* g.cards.tryFrame(q, 0, 0);
        if (r < 0 || r === q.id) break;
        q = g.players[r];
        if (!g.remakeFrameChain) break;
      }
    }
    const ship = this.ship(q);
    let d: ReturnType<ShengshiSeaRules['disaster']>;
    if (ship.guard) { ship.guard = false; d = { line: '好在早有準備，有驚無險，什麼也沒損失（護身用掉了）', cash: 0, heavy: false }; }
    else d = this.disaster(q, kind, e.title);
    if (!asked) yield* this.board(p, 'fate', e.id, e.title, `${e.text}\n${d.line}`, 'bad');
    else yield* g.say(q.id, q === p ? d.line : `${g.name(q.id)}被嫁禍\n\n${d.line}`);
    if (!d.act || (yield* this.ward(q, kind, d))) return;
    yield* d.act();
  }

  /** The cards that stop a disaster. A human is asked with the loss in view; a computer always uses its card. */
  private *ward(q: Player, kind: 'wreck' | 'robbed' | 'held', d: { line: string; cash: number; heavy: boolean }): Flow<boolean> {
    const g = this.g;
    const cards = [kind === 'robbed' && d.cash > SS_FREE_OVER ? 20 : 0, kind === 'held' ? 21 : 0].filter(id => id && g.cards.has(q, id));
    for (const id of cards) {
      const use = g.isHuman(q) ? (yield ask({ t: 'yesno', p: q.id, kind: 'sea-ward', text: `${d.line}\n\n是否使用${cardName(id)}擋掉？` })) === true : true;
      if (!use) continue;
      g.cards.consume(q, id);
      yield { t: 'fx', kind: 'card', p: q.id, data: { card: id } };
      yield* g.say(q.id, `${g.name(q.id)}使用${cardName(id)}\n\n這次海難平安躲過`);
      return true;
    }
    return false;
  }

  /** A 事件 move in progress: the square it ends on is a stop, but another 事件 there does nothing. */
  private moving = false;
  private readonly mover = new MoveEngine([]);

  /** The lane a ship is on at a sea square: the way on (to its destination) and the way back (to the station it left). */
  private lane(p: Player): { ahead?: { to: number; path: number[] }; behind?: { to: number; path: number[] } } {
    const ship = this.ship(p), ways = this.routes(p.node);
    const ahead = ways.find(r => r.to === ship.dest) ?? ways.find(r => r.to !== ship.from) ?? ways[0];
    const behind = ways.find(r => r !== ahead && r.to === ship.from) ?? ways.find(r => r !== ahead);
    return { ahead, behind };
  }
  /** The ship's course set again from where it is (after a move off its squares). */
  private recourse(p: Player) {
    const ship = this.ship(p), way = this.routes(p.node).find(r => r.to === ship.dest);
    ship.path = way ? [...way.path] : [];
  }

  /** The villages of the seas already open that nobody has found yet — no 村長 (where a 'village' 事件 may carry a ship). */
  hiddenVillages(): { id: number; node: number }[] {
    const out: { id: number; node: number }[] = [], seen = new Set<number>();
    for (const [n, k] of Object.entries(this.g.board.seaKeys ?? {})) {
      if (!k.startsWith('V')) continue;
      const id = Number(k.slice(1)), node = Number(n);
      if (seen.has(id) || !SS_DISCOVERIES[id] || this.s.villages[id]?.owner !== undefined || !this.regionOpen(this.regionOf.get(node))) continue;
      seen.add(id); out.push({ id, node });
    }
    return out;
  }

  /**
   * A 事件 square stopped on: one of SS_MOVES that can happen here. On and back keep to the lane (back never onto the
   * station left); the square a move ends on is then a stop like any (another 事件 there does nothing). `only`: tests.
   */
  *moveEvent(p: Player, only?: SsMove): Flow {
    const g = this.g, ship = this.ship(p);
    if (this.moving || this.isStation(p.node)) return;
    const { ahead, behind } = this.lane(p);
    if (!ahead) return;
    ship.dest = ahead.to; ship.path = [...ahead.path];
    if (behind) ship.from = behind.to;
    const reg = this.regionOf.get(p.node);
    const lane = [...ahead.path.slice(0, -1), ...(behind?.path.slice(0, -1) ?? [])];
    const known = this.s.named.filter(c => this.isPort(c) && c !== SS_HOME && SS_PORTS[c].region === reg);
    // 'sea': any port of this sea, seen or not; 'ahead2': the port after the one ahead — a lane on from it that ends at
    // a port of a sea already open (the ship's 目的港 first, when it is one of them)
    const inSea = Object.keys(SS_PORTS).filter(c => c !== SS_HOME && SS_PORTS[c].region === reg && this.at.has(c));
    // 'world': any port of any sea already open — the ship may be set back to the first sea, or on to the last (the user 2026-12-08)
    const world = Object.keys(SS_PORTS).filter(c => c !== SS_HOME && this.regionOpen(SS_PORTS[c].region) && this.at.has(c));
    const after = this.isPort(this.code.get(ahead.to) ?? '') ? this.choices(p, ahead.to, behind?.to ?? 0).map(o => o.to)
      .filter(n => { const c = this.code.get(n) ?? ''; return this.isPort(c) && c !== SS_HOME && this.regionOpen(SS_PORTS[c].region); }) : [];
    // 'village': a village of a sea already open that nobody has found yet (no 村長) — none left: no such event
    const hidden = this.hiddenVillages();
    const fits = (m: SsMove) => {
      const ef = m.effect;
      if (ef.t === 'village') return hidden.length > 0;
      if (ef.t === 'back') return !!behind && behind.path.length > 1;
      if (ef.t === 'wind') return lane.length > 0;
      if (ef.t === 'points') return ef.v > 0 || p.points > 0;
      if (ef.t === 'port') return ef.which === 'ahead' ? this.isPort(this.code.get(ahead.to) ?? '')
        : ef.which === 'behind' ? !!behind && this.isPort(this.code.get(behind.to) ?? '')
        : ef.which === 'sea' ? inSea.length > 0 : ef.which === 'world' ? world.length > 0 : ef.which === 'ahead2' ? after.length > 0 : known.length > 0;
      return true;
    };
    // the kind first, by SS_MOVE_SHARE (the user 2026-12-08): into a port, to a village nobody has found, anything else —
    // a kind that cannot happen here leaves its share to the ports (to the others when no port can be reached either)
    const draw = () => {
      const pool = SS_MOVES.filter(fits), kind = (m: SsMove) => (m.effect.t === 'port' ? 'port' : m.effect.t === 'village' ? 'village' : 'other');
      const of = { port: pool.filter(m => kind(m) === 'port'), village: pool.filter(m => kind(m) === 'village'), other: pool.filter(m => kind(m) === 'other') };
      const w = { ...SS_MOVE_SHARE } as Record<'port' | 'village' | 'other', number>;
      if (!of.village.length) { w.port += w.village; w.village = 0; }
      if (!of.port.length) { w.other += w.port; w.port = 0; }
      if (!of.other.length) { w.port += w.other; w.other = 0; }
      let r = g.rng.below(w.port + w.village + w.other || 1);
      const from = r < w.port ? of.port : (r -= w.port) < w.village ? of.village : of.other;
      return from[g.rng.below(from.length || 1)];
    };
    const m = only ?? draw();
    if (!m) return;
    const ef = m.effect, pic = m.pic ?? m.id;
    let land = true;
    if (ef.t === 'fwd') {
      yield* this.card(p, '事件', pic, `前進 ${ef.n} 格`, m.text);
      yield* this.mover.walk(g, p, ef.n, false);
    } else if (ef.t === 'back') {
      const k = Math.min(ef.n, behind!.path.length - 1);
      yield* this.card(p, '事件', pic, `後退 ${k} 格`, m.text);
      for (let i = 0; i < k; i++) {
        const a = g.node(p.node), b = g.node(behind!.path[i]);
        p.node = b.id;
        this.see(b.id);
        yield { t: 'step', p: p.id, from: a.id, to: b.id, dir: Game.direction(b.x - a.x, b.y - a.y), left: k - i - 1 };
      }
      p.lastNode = behind!.path[k];
      this.recourse(p);
    } else if (ef.t === 'wind') {
      const to = lane[g.rng.below(lane.length)];
      yield* this.card(p, '事件', pic, '被風吹走', m.text);
      yield* this.carry(p, to);
      this.recourse(p);
    } else if (ef.t === 'stay') {
      yield* this.card(p, '事件', pic, '原地不動', m.text);
      land = false;
    } else if (ef.t === 'points') {
      const v = ef.v > 0 ? ef.v : -Math.min(-ef.v, p.points);
      yield* this.card(p, '事件', pic, `點券 ${v > 0 ? '+' : ''}${v}`, m.text);
      p.points = (p.points + v) & 0xffff;
      yield { t: 'points', p: p.id, amount: v };
      land = false;
    } else if (ef.t === 'luck') {
      const v = (ef.up ? 1 : -1) * 5 * (SS_LUCK_STEP[0] / 5 + g.rng.below((SS_LUCK_STEP[1] - SS_LUCK_STEP[0]) / 5 + 1));
      const days = SS_LUCK_DAYS[0] + g.rng.below(SS_LUCK_DAYS[1] - SS_LUCK_DAYS[0] + 1);
      yield* this.card(p, '事件', pic, `幸運值 ${v > 0 ? '+' : '−'}${Math.abs(v)}（${days} 天）`, m.text);
      ship.lucky = [...(ship.lucky ?? []).filter(x => x.until > g.daysElapsed), { v, until: g.daysElapsed + days }];
      land = false;
    } else if (ef.t === 'village') {
      const to = hidden[g.rng.below(hidden.length)];
      if (!to) return;
      yield* this.card(p, '事件', pic, '到了一座沒人到過的村莊', m.text);
      Object.assign(ship, { path: [], dest: 0, from: 0 });
      yield* this.carry(p, to.node);
    } else if (ef.t === 'port') {
      const mine = after.find(n => this.code.get(n) === ship.nav);
      const to = ef.which === 'ahead' ? ahead.to : ef.which === 'behind' ? behind!.to
        : ef.which === 'sea' ? (inSea.length ? this.at.get(inSea[g.rng.below(inSea.length)])![0] : ahead.to)
        : ef.which === 'world' ? (world.length ? this.at.get(world[g.rng.below(world.length)])![0] : ahead.to)
        : ef.which === 'ahead2' ? (after.length ? mine ?? after[g.rng.below(after.length)] : ahead.to)
        : this.at.get(known[g.rng.below(known.length)])![0];
      if (ef.which === 'ahead2' && to !== ahead.to) ship.from = ahead.to;   // (it came by the port ahead)
      if (ef.which === 'world') { ship.from = 0; ship.dest = 0; }   // (set down far off: no lane behind it)
      const name = this.stationName(to);
      yield* this.card(p, '事件', pic, `到了${name}港`, m.text.replace(/\{port\}/g, name));
      ship.path = [];
      yield* this.carry(p, to);
    }
    if (!land || g.over || !p.whoPlays || g.offRoad(p)) return;
    this.moving = true;
    try { yield* g.land(p); } finally { this.moving = false; }
  }

  /**
   * A 塘報: a piece of market news drawn from SS_NEWS, filled in with a good, a port or a sea that ships can reach by
   * now, in force for everyone for its days (at most SS_NEWS_MAX at once; one template once at a time). `only`: tests.
   */
  *tangbao(p: Player, only?: SsNewsTpl): Flow {
    const g = this.g, live = new Set(this.s.news.map(n => n.id));
    const regs: SsRegion[] = SS_REGIONS.filter(r => this.regionOpen(r));
    const goods = SS_GOODS.filter(x => !x.rare && regs.includes(x.region));
    const ports = this.s.named.filter(c => this.isPort(c) && c !== SS_HOME);   // (南京 is only come back to at the very end: news of its market would help nobody)
    const pool = SS_NEWS.filter(t => !live.has(t.id) && (ports.length > 0 || t.scope !== 'port' && t.scope !== 'port-good'));
    const t = only ?? pool[g.rng.below(pool.length)];
    if (!t || !ports.length && (t.scope === 'port' || t.scope === 'port-good')) return;
    const pick = <T>(xs: T[]) => xs[g.rng.below(xs.length)];
    const item: SsNewsItem = { id: t.id, head: '', scope: t.scope, side: t.side, pct: t.lo + 5 * g.rng.below(Math.floor((t.hi - t.lo) / 5) + 1), until: 0 };
    if (t.scope === 'region' || t.scope === 'luck') item.region = pick(regs);
    if (t.scope === 'port' || t.scope === 'port-good') item.port = pick(ports);
    if (t.scope === 'good' || t.scope === 'origin') item.good = pick(goods).name;
    if (t.scope === 'port-good') item.good = pick(goods.filter(x => !this.forSale(item.port!).includes(x.name))).name;
    if (t.scope === 'cls') item.cls = t.cls;
    const fill = (s: string) => s.replace(/\{good\}/g, item.good ?? '').replace(/\{port\}/g, item.port ? SS_PORTS[item.port].name : '')
      .replace(/\{region\}/g, item.region ?? '').replace(/\{pct\}/g, String(Math.abs(item.pct)));
    item.head = fill(t.head);
    const days = SS_NEWS_DAYS[0] + g.rng.below(SS_NEWS_DAYS[1] - SS_NEWS_DAYS[0] + 1);
    item.until = g.daysElapsed + days;
    this.s.news = this.s.news.filter(n => n.id !== t.id);
    this.s.news.push(item);
    while (this.s.news.length > SS_NEWS_MAX) this.s.news.shift();
    yield* this.board(p, 'news', t.id, item.head, `${fill(t.text)}（${days} 天）`);
  }

  /** The next level of an upgrade (undefined: at the top). */
  nextUpgrade(p: Player, k: SsUpgrade): { v: number; price: number; lv: number } | undefined {
    const ship = this.ship(p), lv = k === 'hold' ? ship.holdLv : k === 'sail' ? ship.sail : ship.mazu;
    const l = SS_YARD[k].levels[lv];
    return l ? { ...l, lv: lv + 1 } : undefined;
  }

  private upgradeLabel(k: SsUpgrade, v: number): string {
    return k === 'hold' ? `${v} 格` : k === 'sail' ? (v === 1 ? '1 顆骰子' : `可選 ${v} 顆骰子`) : `好壞 ${v}:${10 - v}`;
  }

  /**
   * A sea yard (造船廠, docs/rules/39 §3): stopping there, ONE of the ship's upgrades one level up, and the visit is over
   * (the user 2026-12-07: 「船廠每次進去 只能升級一樣物品，升級完自動退出」) — a computer's too (its captain picks which).
   * A human's upgrade is told on the yard's own screen, not on the map (the user 2026-12-07: 「船廠升級啥的，也不要在主地圖
   * 彈出這個界面。就在船廠畫面裡彈窗就行」): the payment is quiet, the desk is asked once more with `done`.
   */
  private *yard(p: Player): Flow {
    const g = this.g, ship = this.ship(p);
    if (!g.isHuman(p)) {
      const k = this.captain.upgrade(p);
      if (k) yield* this.upgrade(p, k);
      return;
    }
    {
      const rowsNow = (): SsRow[] => (Object.keys(SS_YARD) as SsUpgrade[]).map(k => {
        const nx = this.nextUpgrade(p, k), cur = k === 'hold' ? ship.hold : k === 'sail' ? (ship.sail ? SS_YARD.sail.levels[ship.sail - 1].v : 1) : (ship.mazu ? SS_YARD.mazu.levels[ship.mazu - 1].v : 4);
        const top = k === 'sail' && nx?.lv === 3;   // the sail's top level: the same dice + 全速前進
        const off = !nx ? '已經是最高級' : p.cash < nx.price ? '錢不夠' : '';
        return { key: k, side: 'upgrade', img: -1, price: nx?.price ?? 0, max: off ? 0 : 1, have: nx ? nx.lv - 1 : 3, about: SS_YARD_ABOUT[k],
          name: SS_YARD[k].name, icon: k, now: this.upgradeLabel(k, cur) + (k === 'sail' && ship.sail >= 3 ? '＋全速前進' : ''), next: nx ? (top ? '加「全速前進」' : this.upgradeLabel(k, nx.v)) : '', ...(off ? { off } : {}) };
      });
      const a = (yield ask(this.desk(p, 'yard', '造船廠', '歡迎光臨船廠！貨倉、帆、媽祖像都能升級，每次來只能升一樣。', rowsNow(), [{ label: '離開', value: 0 }]))) as SsDeskAnswer;
      if (!a || typeof a !== 'object' || !('upgrade' in a)) return;
      const nx = this.nextUpgrade(p, a.upgrade);
      if (!nx || p.cash < nx.price) return;
      const got = yield* this.upgrade(p, a.upgrade, true);
      const done = { title: `${SS_YARD[a.upgrade].name}升到第 ${nx.lv} 級`, lines: [got, `付給造船廠 ${money(nx.price)} 元`] };
      yield ask({ ...this.desk(p, 'yard', '造船廠', '升級好了！祝您一路順風！', rowsNow(), []), done });
    }
  }

  /** One level up, paid; what the level gives. `shown`: told on the yard's own screen (a human's), nothing on the map. */
  private *upgrade(p: Player, k: SsUpgrade, shown = false): Flow<string> {
    const ship = this.ship(p), nx = this.nextUpgrade(p, k);
    if (!nx) return '';
    yield* this.g.transfer(p.id, YARD, nx.price, 0, `${SS_YARD[k].name}升級`, shown);
    if (k === 'hold') { ship.holdLv = nx.lv; ship.hold = nx.v; } else if (k === 'sail') ship.sail = nx.lv; else ship.mazu = nx.lv;
    const got = k === 'sail' && nx.lv === 3 ? '可以全速前進了' : this.upgradeLabel(k, nx.v);
    if (!shown) yield* this.g.say(p.id, `${SS_YARD[k].name}升到第 ${nx.lv} 級：${got}`);
    return got;
  }

  // ---------------------------------------------------------------- 行會 (docs/rules/38 §9)

  questTitle(q: SsQuest): string {
    return q.kind === 'letter' ? `送信到${SS_PORTS[q.port!].name}` : q.kind === 'haul' ? `運 ${q.n} 箱${q.good}到${SS_PORTS[q.port!].name}`
      : q.kind === 'cargo' ? `採購 ${q.n} 箱${q.good}` : `找 ${q.grade} 級以上的${q.dkind ?? '發現物'}`;
  }
  /** The 聲望 a quest gives (and takes when it is given up or runs out of time): its star's, 採購 half again. */
  questRep(q: SsQuest): number { return Math.round(SS_QUEST_STARS[q.star - 1].rep * (q.kind === 'cargo' ? SS_BUY_QUEST.rep : 1)); }
  /** Boxes of a good the quests in hand still ask for: 採購 to hand in, 運貨 not delivered yet. */
  /**
   * Why port `c` is one of ship p's quest ports ('' : it is not) — such a port is offered when the ship sails past it,
   * any other is entered only by stopping on its square: a letter for it, a 運貨 to carry there, or boxes a quest
   * still wants (採購, a 運貨 short of its boxes) that are sold there.
   */
  questPort(p: Player, c: string): string {
    if (!this.isPort(c)) return '';
    const ship = this.ship(p);
    for (const q of ship.quests) {
      if (q.done) continue;
      if (q.kind === 'letter' && q.port === c) return '送信任務';
      if (q.kind === 'haul' && q.port === c) return '運貨任務';
      if ((q.kind === 'cargo' || q.kind === 'haul') && (ship.cargo[q.good!] ?? 0) < q.n! && this.forSale(c).includes(q.good!)) return `任務要的${q.good}在這裡買`;
    }
    return '';
  }
  questBoxes(ship: Ship, good: string): number {
    return ship.quests.reduce((t, q) => t + ((q.kind === 'cargo' || (q.kind === 'haul' && !q.done)) && q.good === good ? q.n! : 0), 0);
  }

  /** Whether p can hand quest q (a computer's only one, when none is named) in now: a letter delivered, the boxes aboard. */
  questReady(p: Player, q: SsQuest | undefined = this.ship(p).quests[0]): boolean {
    // (a 發現物 is handed in on the 行會's own page: the player picks which one)
    return !!q && (q.kind === 'letter' || q.kind === 'haul' ? !!q.done : q.kind === 'cargo' ? (this.ship(p).cargo[q.good!] ?? 0) >= q.n! : false);
  }

  /** A quest drawn at a 行會 on square `node` (fair rng): its star, then a letter or boxes by star (docs/rules/38 §9). */
  private drawQuest(node: number, kind: SsQuestKind): SsQuest {
    const g = this.g, r = g.rng.below(100);
    const star = r < SS_QUEST_STARS[0].odds ? 1 : r < SS_QUEST_STARS[0].odds + SS_QUEST_STARS[1].odds ? 2 : 3;
    const st = SS_QUEST_STARS[star - 1];
    const reward = Math.round((st.reward[0] + g.rng.below(st.reward[1] - st.reward[0] + 1)) / 1000) * 1000;
    const due = g.daysElapsed + st.days;
    const here = this.regionOf.get(node) ?? '南洋', ri = SS_REGIONS.indexOf(here);
    if (kind === 'find') {
      // a 發現物 of a grade or better (D / C / A by star), now and then of one kind too (its reward half again); 南洋's
      // villages hold D–B only, so its 行會 ask C at most (the user 2026-12-02: 「第一個海域沒有 A 和 S 級任務」)
      if (here === '南洋' && star === 3) return this.findQuest(2);
      return this.findQuest(star);
    }
    if (kind === 'letter') {
      // a letter: this sea (1★), the next (2★), the one after (3★); 南京 never (it is home)
      const reg = SS_REGIONS[Math.min(SS_REGIONS.length - 1, ri + star - 1)];
      const ports = Object.keys(SS_PORTS).filter(c => SS_PORTS[c].region === reg && c !== SS_HOME);
      return { kind: 'letter', star, port: ports[g.rng.below(ports.length)], reward, due };
    }
    // boxes: 1★ a common good of this sea, 2★ a middling one, 3★ a dear one (never 麒麟)
    const goods = SS_GOODS.filter(x => x.region === here && !x.rare && (star === 1 ? x.price < 3000 : star === 2 ? x.price >= 3000 && x.price < 10000 : x.price >= 10000));
    const pool = goods.length ? goods : SS_GOODS.filter(x => x.region === here && !x.rare);
    const x = pool[g.rng.below(pool.length)], n = star === 3 ? 2 + g.rng.below(2) : 3 + g.rng.below(3);
    if (kind === 'haul') {
      // the 行會's boxes to a port that does not sell them: this sea (1★), the next (2★), the one after (3★), as a letter
      const reg = SS_REGIONS[Math.min(SS_REGIONS.length - 1, ri + star - 1)];
      const all = Object.keys(SS_PORTS).filter(c => SS_PORTS[c].region === reg && c !== SS_HOME), ports = all.filter(c => !this.forSale(c).includes(x.name));
      const to = ports.length ? ports : all;
      return { kind: 'haul', star, good: x.name, n, port: to[g.rng.below(to.length)], reward, due };
    }
    // 採購: the boxes are bought and paid back — the reward and the 聲望 are what it is for (SS_BUY_QUEST)
    return { kind: 'cargo', star, good: x.name, n, reward: reward * SS_BUY_QUEST.reward, due };
  }

  private findQuest(star: number): SsQuest {
    const g = this.g, st = SS_QUEST_STARS[star - 1], due = g.daysElapsed + st.days;
    const reward = Math.round((st.reward[0] + g.rng.below(st.reward[1] - st.reward[0] + 1)) / 1000) * 1000;
    const kinds = ['珍禽異獸', '自然奇觀', '名勝古跡', '奇花異寶'], k = g.rng.below(3) === 0 ? kinds[g.rng.below(4)] : undefined;
    return { kind: 'find', star, grade: ['D', 'C', 'A'][star - 1], ...(k ? { dkind: k } : {}), reward: k ? Math.round(reward * 1.5 / 1000) * 1000 : reward, due };
  }

  /**
   * Hands p's finished quest q in: the reward, its 聲望; boxes taken back with what they cost. `shown`: told in the 行會's
   * own window (the lines returned), nothing on the map.
   */
  private *handIn(p: Player, q: SsQuest, shown = false): Flow<string[]> {
    const ship = this.ship(p);
    let refund = 0;
    if (q.kind === 'cargo') {
      const have = ship.cargo[q.good!];
      refund = Math.round((ship.paid[q.good!] ?? 0) * q.n! / have);
      ship.cargo[q.good!] = have - q.n!; ship.paid[q.good!] = (ship.paid[q.good!] ?? 0) - refund;
      if (!ship.cargo[q.good!]) { delete ship.cargo[q.good!]; delete ship.paid[q.good!]; }
    }
    ship.quests = ship.quests.filter(x => x !== q);
    const rep = this.questRep(q);
    ship.rep += rep;
    yield* this.g.transfer(GUILD, p.id, q.reward + refund, 1, '行會任務', shown);
    if (!shown) yield* this.g.say(p.id, `任務「${this.questTitle(q)}」完成！賞金 ${money(q.reward)} 元${refund ? `，貨款退還 ${money(refund)} 元` : ''}，聲望 +${rep}`);
    return [`「${this.questTitle(q)}」`, `賞金 ${money(q.reward)} 元${refund ? `，貨款退還 ${money(refund)} 元` : ''}`, `聲望 +${rep}`];
  }

  /**
   * A quest taken. 運貨: the 行會's boxes go aboard (they cost the ship nothing) — false when the hold has no room for
   * them (the user 2026-12-08: 「在船艙有空的時候，行會把貨給你，然後讓你運到指定港口」).
   */
  private acceptQuest(p: Player, q: SsQuest): boolean {
    const ship = this.ship(p);
    if (q.kind === 'haul') {
      if (this.free(ship) < q.n!) return false;
      ship.cargo[q.good!] = (ship.cargo[q.good!] ?? 0) + q.n!; ship.paid[q.good!] = ship.paid[q.good!] ?? 0;
    }
    ship.quests.push(q);
    return true;
  }

  /**
   * A 運貨 not delivered, given up or out of time: the 行會's boxes still aboard go back; each one missing (sold on the
   * way, taken by pirates and not bought again) is paid at SS_HAUL_FINE times its list price — as far as the cash and
   * the deposit go, never a bankruptcy. What was done, in words ('' for any other quest).
   */
  private *haulBack(p: Player, q: SsQuest, shown = false): Flow<string> {
    if (q.kind !== 'haul' || q.done) return '';
    const ship = this.ship(p), back = Math.min(q.n!, ship.cargo[q.good!] ?? 0), short = q.n! - back;
    if (back) this.drop(ship, q.good!, back);
    const fine = Math.min(short * GOOD[q.good!].price * SS_HAUL_FINE, Math.max(0, p.cash + p.bank));
    if (fine > 0) yield* this.g.transfer(p.id, GUILD, fine, 0, '賠償行會的貨', shown);
    return [back ? `行會收回 ${back} 箱${q.good}` : '', short ? `少了 ${short} 箱，賠 ${money(fine)} 元` : ''].filter(Boolean).join('，');
  }

  /** What p's quest q still lacks, said by the 行會 (empty: nothing — it can be handed in). */
  questLacks(p: Player, q: SsQuest): string {
    const ship = this.ship(p);
    if (q.kind === 'letter') return q.done ? '' : `信還沒送到${SS_PORTS[q.port!].name}港`;
    if (q.kind === 'haul') return q.done ? '' : `貨還沒送到${SS_PORTS[q.port!].name}港（船上 ${ship.cargo[q.good!] ?? 0} / ${q.n} 箱${q.good}）`;
    if (q.kind === 'cargo') { const n = ship.cargo[q.good!] ?? 0; return n >= q.n! ? '' : `船上只有 ${n} / ${q.n} 箱${q.good}`; }
    return ship.finds.some(x => this.questFits(q, x)) ? '' : `船上沒有符合的${q.dkind ?? '發現物'}（要 ${q.grade} 級以上）`;
  }

  /**
   * A 行會 stopped on: the quests in hand handed in, new ones taken — up to SS_QUESTS_MAX at once, one more only in the
   * place of one given up, which costs its 聲望 (the user 2026-12-07: 「改成可以同時接三個任務，多於三個任務再替換其中一個」).
   * A computer keeps one quest, handed in as it comes; a player presses 提交任務 and picks the quest (the user
   * 2026-12-07: 「需要進入行會畫面以後，有一個提交任務的按鈕，如果沒有任務就是灰色的…可以選擇提交哪個任務，任務真的完成的話就提交成功獲得
   * 獎勵」) — paid when it really is done, told what is missing when not, both in the 行會's own window.
   */
  private *guild(p: Player): Flow {
    const g = this.g, ship = this.ship(p), node = p.node;
    // three on the board (the user 2026-12-02: 「送信、運貨、找發現物，一個行會有三條任務」) — of four kinds since 採購 came
    // (2026-12-08): one of the four is left out, by the fair rng
    const out = g.rng.below(4);
    const offers = (['letter', 'haul', 'cargo', 'find'] as const).filter((_, i) => i !== out).map(k => this.drawQuest(node, k));
    if (!g.isHuman(p)) {
      const q0 = ship.quests[0];
      if (q0 && this.questReady(p, q0)) yield* this.handIn(p, q0);
      // a computer: the 發現物 its quest asks for handed in here (the rest it keeps for a 學院: 聲望 takes it home — a
      // planner with 聲望 enough sells them all here), then a quest taken (SeaCaptain.quest)
      for (const id of this.captain.guildFinds(p)) yield* this.report(p, id, 'guild');
      if (!ship.quests.length) { const k = this.captain.quest(p, offers); if (offers[k]) this.acceptQuest(p, offers[k]); }
      return;
    }
    let told = '';
    for (;;) {
      const mine = ship.quests, full = mine.length >= SS_QUESTS_MAX;
      const card = (q: SsQuest, tag: string): SsQuestCard => ({
        tag, title: this.questTitle(q), star: q.star, kind: q.kind, reward: q.reward, rep: this.questRep(q),
        days: Math.max(0, q.due - g.daysElapsed), img: q.kind === 'cargo' || q.kind === 'haul' ? SS_GOODS.indexOf(GOOD[q.good!]) : -1,
        how: q.kind === 'letter' ? `進${SS_PORTS[q.port!].name}港就算送到，再到任何一個行會領賞。${this.regionOpen(SS_PORTS[q.port!].region) ? '' : `${SS_PORTS[q.port!].region}還沒解鎖，要先辦文書。`}`
          : q.kind === 'haul' ? (tag === '手上的任務' ? `把 ${q.n} 箱${q.good}運進${SS_PORTS[q.port!].name}港就算送到，再到任何行會領賞。少了要自己買來補（產地：${this.madeAtText(q.good!)}），送不到要賠。`
            : `行會給 ${q.n} 箱${q.good}，運進${SS_PORTS[q.port!].name}港（${SS_PORTS[q.port!].region}${this.regionOpen(SS_PORTS[q.port!].region) ? '' : '，還沒解鎖'}）就算送到，到任何行會領賞。途中少了自己買來補，送不到要賠。`)
          : q.kind === 'cargo' ? `到${this.madeAtText(q.good!)}買 ${q.n} 箱${q.good}，帶到任何一個行會交貨，退還買貨的錢，再給賞金。`
          : `在沿岸村莊找到${q.dkind ? `一件${q.dkind}` : '發現物'}，交給任何一個行會。`,
        ...(tag !== '手上的任務' && q.kind === 'haul' && this.free(ship) < q.n! ? { off: `船艙不夠：要 ${q.n} 格空位，現在 ${this.free(ship)} 格` } : {}),
        ...(tag === '手上的任務' ? { ready: !this.questLacks(p, q), short: q.kind === 'letter' ? `送信 ${SS_PORTS[q.port!].name}` : q.kind === 'haul' ? `${q.good}→${SS_PORTS[q.port!].name}` : q.kind === 'cargo' ? `${q.good} ${q.n} 箱` : `${q.grade} 級${q.dkind ?? '發現物'}`, progress: q.kind === 'letter' ? (q.done ? '信已送到' : '還沒送到') : q.kind === 'haul' ? (q.done ? '貨已送到' : `船上 ${ship.cargo[q.good!] ?? 0} / ${q.n} 箱`) : q.kind === 'cargo' ? `船上 ${ship.cargo[q.good!] ?? 0} / ${q.n} 箱` : ship.finds.some(x => this.questFits(q, x)) ? '船上有符合的發現物' : '還沒找到' } : {}),
      });
      const ready = mine.find(q => !this.questLacks(p, q));
      const say = told || (ready ? `「${this.questTitle(ready)}」辦好了？按「提交任務」領賞吧！`
        : full ? `您手上已經有 ${SS_QUESTS_MAX} 個任務了。再接的話得換掉一個，換掉的算放棄，要扣聲望。`
        : !offers.length ? '這裡的委託您都接下了，一路順風！'
        : mine.length ? `您手上有 ${mine.length} 個任務，最多同時接 ${SS_QUESTS_MAX} 個。` : `行會有三份新委託，挑吧！最多同時接 ${SS_QUESTS_MAX} 個。`);
      told = '';
      const q = this.desk(p, 'guild', '行會', say, [], [
        { label: '提交任務', value: 3, disabled: !mine.length, soft: true },
        ...(ship.finds.length ? [{ label: '交發現物', value: 2, note: `${ship.finds.length} 件`, soft: true }] : []),
        { label: '離開', value: 0 }]);
      q.quests = [...mine.map(m => card(m, '手上的任務')), ...offers.map(o => card(o, full ? '換一個' : '接這個'))];
      q.questsMax = SS_QUESTS_MAX;
      const a = (yield ask(q)) as SsDeskAnswer;
      const tell = (words: string, done: NonNullable<SsDeskAsk['done']>) => ask({ ...this.desk(p, 'guild', '行會', words, [], []), done });
      if (a && typeof a === 'object' && 'act' in a && a.act === 2) { yield* this.guildFinds(p); continue; }
      if (a && typeof a === 'object' && 'submit' in a) {
        const cur = mine[a.submit];
        if (!cur) continue;
        const lacks = this.questLacks(p, cur);
        if (lacks) { yield tell('這個任務還沒辦完呢。', { title: '還不能提交', lines: [`「${this.questTitle(cur)}」`, `${lacks}，辦完再來。`], bad: true }); continue; }
        const lines = cur.kind === 'find' ? yield* this.questFind(p, cur) : yield* this.handIn(p, cur, true);
        if (lines.length) yield tell('辛苦了！這是您的賞金。', { title: '任務完成', lines });
        continue;
      }
      if (a && typeof a === 'object' && 'take' in a && offers[a.take]) {
        // a fourth: in the place of the one named (given up: its 聲望 lost)
        const old = full ? mine[a.drop ?? -1] : undefined;
        if (full && !old) continue;
        // 運貨: only with room for the 行會's boxes (looked at before anything is given up)
        const want = offers[a.take];
        if (want.kind === 'haul' && this.free(ship) < want.n!) {
          // (the user 2026-12-08: 「接運貨任務的時候 如果船艙不夠，要提醒 你的船艙不夠，沒辦法接此任務」)
          yield tell('船艙騰出空位再來吧。', { title: '接不了這個任務', lines: [`「${this.questTitle(want)}」`, '您的船艙不夠，沒辦法接此任務。', `行會的貨要 ${want.n} 格空位，現在只有 ${this.free(ship)} 格。`], bad: true });
          continue;
        }
        const lose = old ? this.questRep(old) : 0;
        let back = '';
        if (old) { ship.quests = mine.filter(x => x !== old); ship.rep = Math.max(0, ship.rep - lose); back = yield* this.haulBack(p, old, true); }
        const [pick] = offers.splice(a.take, 1);
        this.acceptQuest(p, pick);
        const days = SS_QUEST_STARS[pick.star - 1].days, got = pick.kind === 'haul' ? `${pick.n} 箱${pick.good}裝上船了，` : '';
        told = `${old ? `「${this.questTitle(old)}」放棄了，聲望 -${lose}${back ? `，${back}` : ''}。` : ''}「${this.questTitle(pick)}」交給您了，${got}${days} 天內完成。`;
        // (nothing on the map: said here; the others read it in their 航海紀要)
        yield { t: 'say', p: p.id, text: `${old ? `放棄任務「${this.questTitle(old)}」，聲望 -${lose}${back ? `，${back}` : ''}；` : ''}接下任務「${this.questTitle(pick)}」，${days} 天內完成`, quiet: true };
        continue;
      }
      return;
    }
  }

  /** Whether 發現物 `id` is what find quest `q` asks for (its grade or better, its kind if it names one). */
  questFits(q: SsQuest, id: number): boolean {
    const d = SS_DISCOVERIES[id];
    return q.kind === 'find' && !!d && SS_GRADES.indexOf(d.grade) >= SS_GRADES.indexOf((q.grade ?? 'D') as typeof d.grade) && (!q.dkind || d.kind === q.dkind);
  }

  /** The 發現物 aboard as cards, with what `to` gives for each. */
  private findCards(p: Player, to: 'academy' | 'guild'): SsFindCard[] {
    const ship = this.ship(p);
    return ship.finds.map(id => {
      const d = SS_DISCOVERIES[id], [rep, cash] = SS_REPORT[to][d.grade];
      return { id, name: d.name, grade: d.grade, kind: d.kind, region: d.region, about: d.about, rep, cash, guildCash: SS_REPORT.guild[d.grade][1], guildRep: SS_REPORT.guild[d.grade][0], ...(ship.quests.some(q => this.questFits(q, id)) ? { quest: true } : {}) };
    });
  }

  /**
   * The find quest handed in: the 發現物 aboard that fit, the player picks the one to give (its own 行會 pay too); what
   * was paid, as lines for the 行會's window — none when the player went back.
   */
  private *questFind(p: Player, quest: SsQuest): Flow<string[]> {
    const ship = this.ship(p);
    const q = this.desk(p, 'guild', '行會', `拿哪一件來交「${this.questTitle(quest)}」？`, [], [{ label: '返回', value: 0 }]);
    q.finds = this.findCards(p, 'guild').filter(c => this.questFits(quest, c.id));
    q.findsTo = 'guild';
    q.reported = ship.reported.length;
    q.findsMax = SS_FINDS_MAX;
    const a = (yield ask(q)) as SsDeskAnswer;
    if (!(a && typeof a === 'object' && 'report' in a) || !ship.finds.includes(a.report) || !this.questFits(quest, a.report)) return [];
    return yield* this.report(p, a.report, 'guild', true, quest);
  }

  /** A 行會 takes 發現物 too: more money, little 聲望 (and the find quest in hand done by one that fits). */
  private *guildFinds(p: Player): Flow {
    const ship = this.ship(p);
    for (let first = true; ship.finds.length; first = false) {
      const q0 = ship.quests.find(q => ship.finds.some(x => this.questFits(q, x)));
      const say = q0 ? `您接的任務「${this.questTitle(q0)}」，船上有符合的！交給行會，賞金另算。`
        : first ? '發現物交給行會，賞金多、聲望少。交了這邊，就不能再報告給學院了。' : '還有要交的嗎？';
      const q = this.desk(p, 'guild', '行會', say, [], [{ label: '返回', value: 0 }]);
      q.finds = this.findCards(p, 'guild');
      q.findsTo = 'guild';
      q.reported = ship.reported.length;
      q.findsMax = SS_FINDS_MAX;
      const a = (yield ask(q)) as SsDeskAnswer;
      if (a && typeof a === 'object' && 'report' in a) { yield* this.report(p, a.report, 'guild'); continue; }
      return;
    }
  }

  // ---------------------------------------------------------------- 沿岸村莊 (docs/rules/39 §9)

  /** The odds (%) of a village's k-th feast (1 the first) finding its 發現物: by its grade, the last figure from then on. */
  feastOdds(id: number, k: number): number {
    const t = SS_FEAST_ODDS[SS_DISCOVERIES[id].grade];
    return t[Math.min(t.length, Math.max(1, k)) - 1];
  }

  /**
   * A village's name: what was found there (the user 2026-12-08: 「這個村莊發現了什麼就叫什麼村莊，比如 儒艮村，解鎖以後才會
   * 顯示儒艮村，沒解鎖就是未知村莊」) — known once its 發現物 is found (it has a 村長), 未知村莊 before.
   */
  villageName(id: number): string {
    const d = SS_DISCOVERIES[id];
    return d && this.s.villages[id]?.owner !== undefined ? `${d.name}村` : '未知村莊';
  }

  /** A village's state for the map: whose it is, or the villagers' mood (by the next feast's odds), none before any feast. */
  villageState(id: number): { name?: string; head?: string; owner?: number; mood?: string; kind?: SsVillageKind; lv?: number; sealed?: number } {
    const v = this.s.villages[id];
    if (!v) return {};
    if (v.owner !== undefined) return { name: this.villageName(id), head: this.g.name(v.owner), owner: v.owner, ...(v.kind ? { kind: v.kind, lv: v.lv ?? 1, ...(this.sealedDays(id) ? { sealed: this.sealedDays(id) } : {}) } : {}) };
    return v.n ? { mood: this.mood(id, v.n + 1)[1] } : {};
  }

  private mood(id: number, k: number) { const o = this.feastOdds(id, k); return SS_MOODS.find(m => o >= m[0])!; }
  /** …as the desk draws it: its name and step, 0 the warmest. */
  private moodTag(id: number, k: number): [string, number] { const m = this.mood(id, k); return [m[1], SS_MOODS.indexOf(m)]; }

  /**
   * What a village's people say to a ship calling before its k-th feast (the user 2026-12-03: every village its own lines,
   * one for each of its odds — shengshi-talk): the more feasts it has had, the more they tell.
   */
  villageTalk(id: number, k: number): string {
    const t = SS_VILLAGE_TALK[id];
    return t?.[Math.min(t.length, Math.max(1, k)) - 1] ?? '村民好奇地圍了過來。擺一桌酒菜請他們，說不定會帶您去看好東西。';
  }

  /** …and after a feast that found nothing, by the next one's odds (one of a few ways, the same in every replay). */
  private feastAfter(id: number, n: number): string {
    const o = this.feastOdds(id, n + 1), lines = SS_FEAST_AFTER.find(m => o >= m[0])![1];
    return lines[Math.floor(hash01(this.g.settings.seed, 710, id, n) * lines.length)];
  }

  private *villageDesk(p: Player, say: string, note: string, found?: number, mood?: [string, number], banner?: { title: string; sub: string }): Flow {
    if (!this.g.isHuman(p)) return;
    const q = this.desk(p, 'village', this.villageName(this.villageAt(p)), say, [], [{ label: '離開', value: 0 }]);
    if (banner) q.banner = banner;
    q.note = found !== undefined ? `${note}・船上發現物 ${this.ship(p).finds.length} / ${SS_FINDS_MAX} 件` : note;
    if (mood) q.mood = mood;
    if (found !== undefined) {
      q.finds = this.findCards(p, 'academy').filter(c => c.id === found);
      q.findsTo = 'show';
      q.findsMax = SS_FINDS_MAX;
    }
    yield ask(q);
  }

  /**
   * A stop on a 沿岸村莊 may be one feast, if the caller wants (the user 2026-11-30: 「停一次，只要有補給，就算宴請一次」;
   * 2026-12-03: asked first, a computer by its supplies): the ship's own 補給 by the
   * village's grade (too few: the villagers take no notice, nothing counts), the feast added to the village's count —
   * shared by everyone — and its 發現物 drawn at that count's odds. Found: it goes aboard and the village is the finder's
   * for good. A ship already holding SS_FINDS_MAX finds nothing however often it feasts (the user 2026-12-03) — the
   * feast still costs and still counts. On someone's village the villagers press a box of the sea's goods on the caller.
   */
  private *village(p: Player, id: number): Flow {
    const g = this.g, ship = this.ship(p), d = SS_DISCOVERIES[id];
    if (!d) return;
    const v = this.s.villages[id] ??= { n: 0 };
    if (v.owner !== undefined) {
      if (v.owner === p.id) { yield* this.villageOwn(p, id); return; }
      if (yield* this.seize(p, id)) { yield* this.villageOwn(p, id); return; }
      if (v.kind && !g.players[v.owner]?.bankrupt) { yield* this.villageUse(p, id); return; }
      yield* this.pedlar(p, id, v.owner);
      return;
    }
    const cost = SS_FEAST_COST[d.grade];
    if (ship.supplies < cost) {
      yield* this.villageDesk(p, '您船上沒帶夠酒菜呀？那我們就不招待您了，下次再來吧。', `宴請這個村子要 ${cost} 份補給，船上只有 ${ship.supplies} 份`);
      return;
    }
    const full = this.findsFull(p);
    // to feast or not is the caller's choice (the user 2026-12-03: 「是否宴請，應該讓玩家自己選擇，電腦也是一樣」)
    if (g.isHuman(p)) {
      const say = full ? `您船上已經放滿 ${SS_FINDS_MAX} 件發現物了，現在請客，我們也沒辦法帶您去看新的。還要請嗎？` : this.villageTalk(id, v.n + 1);
      const q = this.desk(p, 'village', this.villageName(this.villageAt(p)), say, [], [{ label: '宴請村民', value: 1, note: `${cost} 份補給` }, { label: '不請，離開', value: 0 }]);
      q.note = `宴請一次 ${cost} 份補給・船上有 ${ship.supplies} 份`;
      if (v.n && !full) q.mood = this.moodTag(id, v.n + 1);
      const a = (yield ask(q)) as SsDeskAnswer;
      if (!(a && typeof a === 'object' && 'act' in a && a.act === 1)) return;
    } else if (!this.aiFeasts(p, id, cost)) return;
    ship.supplies -= cost;
    v.n++;
    if (!full && g.rng.below(100) < this.feastOdds(id, v.n)) {
      ship.finds.push(id);
      v.owner = p.id; v.rep = SS_VILLAGE_HEAD_REP;
      ship.rep += SS_VILLAGE_HEAD_REP;   // chosen 村長 (the user 2026-12-07)
      if (g.isHuman(p)) yield* this.villageDesk(p, `今天吃得真開心！走，我們這就帶您去看——${d.name}！`, `用掉 ${cost} 份補給`, id, undefined,
        // (the user 2026-12-08: 「成為村長的字太小了，這個很重要的資訊應該做的很明顯才對」: its own banner, not a word in the small line)
        { title: '村民選您當村長了！', sub: `聲望 +${SS_VILLAGE_HEAD_REP}・停在村子上可以建設` });
      else yield* g.say(p.id, `${g.name(p.id)}宴請村民，找到了「${d.name}」（${d.grade} 級），當上了村長，聲望 +${SS_VILLAGE_HEAD_REP}`);
      return;
    }
    if (full) {
      yield* this.villageDesk(p, `您船上已經放滿 ${SS_FINDS_MAX} 件發現物，再也裝不下了，我們只好陪您吃完這頓飯。先去學院或行會交一件吧。`, `用掉 ${cost} 份補給・發現物滿了，找到的機會是 0`);
      return;
    }
    yield* this.villageDesk(p, this.feastAfter(id, v.n), `用掉 ${cost} 份補給`, undefined, this.moodTag(id, v.n + 1));
  }

  /**
   * A computer feasts whenever it can — finding the 發現物 makes the village its own, and it is after ground first (the
   * user 2026-12-03: 「電腦都是優先宴請，因為電腦是優先佔地」) — but by how well it is supplied: never with a full ship (12
   * finds: it could find nothing), and its LAST 補給 only where the villagers are already 滿意 or better.
   */
  private aiFeasts(p: Player, id: number, cost: number): boolean { return this.captain.feasts(p, id, cost); }

  /**
   * On a village someone else found: the villagers press ONE box of the sea's goods (never a rare one) on the caller at
   * its plain price, the money to the finder. Paid like a toll: cash, the deposit, what can be sold, then bankruptcy. The hold full: the box rides on the deck and is
   * sold at the next port entered.
   */
  private *pedlar(p: Player, id: number, owner: number): Flow {
    const g = this.g, ship = this.ship(p), d = SS_DISCOVERIES[id];
    if (g.players[owner]?.bankrupt) return;
    const pool = SS_GOODS.filter(x => x.region === d.region && !x.rare);
    const x = pool[g.rng.below(pool.length)];
    if (!x) return;
    const onDeck = this.free(ship) <= 0;
    // paid like a toll on someone's lot (the user 2026-12-03: 「現金不夠扣存款，在這裡破產直接破產出局，說白了就變成了一個
    // 正常的佔據的地塊罷了」): the cash, then the deposit, then whatever can be sold; still short, the caller is out
    // (…since 2026-12-08 nobody goes bankrupt on a village: without the money in cash and deposit, the box is not sold)
    if (p.cash + p.bank < x.price) { yield* g.say(p.id, `村民想賣給${g.name(p.id)}一箱${x.name}，看船上實在沒錢，只好算了`); return; }
    yield* g.transfer(p.id, owner, x.price, 1, `村民強賣${x.name}`);
    if (p.bankrupt) return;
    ship.cargo[x.name] = (ship.cargo[x.name] ?? 0) + 1;
    ship.paid[x.name] = (ship.paid[x.name] ?? 0) + x.price;
    if (onDeck) ship.deck.push(x.name);
    yield* this.villageDesk(p, `村民硬塞給您一箱${x.name}，收了 ${money(x.price)} 元。${onDeck ? '貨倉滿了，先放在甲板上，進下一個港口就得賣掉。' : ''}`, `這個村子是${g.name(owner)}發現的，錢歸${g.name(owner)}`);
  }

  // ---------------------------------------------------------------- 村莊建設 (docs/rules/39 §9 之二; the user 2026-12-07)

  /** The village each ship was last asked about on this roll (a village is two squares: one question). Not saved. */
  private readonly passed = new Map<number, number>();

  /** What a village's building charges at a level, in a line (the map's bubble, the 村長's plans). */
  villageFee(kind: SsVillageKind, lv: number): string {
    return kind === 'resort' ? `住宿費 ${money(SS_RESORT_FEE[lv - 1])} 元 × 天數`
      : kind === 'mall' ? `消費 ${money(SS_MALL_FEE[lv - 1])} 元 × 倍數`
        : `${['同海域', '同海域和隔壁海域', '所有海域'][lv - 1]}的港口・每格 ${SS_COACH_FEE[lv - 1]} 元`;
  }

  /**
   * The 村長 at his own village — stopped on it (never in passing: the user 2026-12-08, 「停在村莊才算」; nothing is asked
   * when the 補給 are short): nothing built yet, which of the three to build; built, a level more (to 3). Paid in 補給 (the user
   * 2026-12-07: 「建設村莊應該用補給建設」; a computer builds whenever it has them: 「電腦應該是優先建設村莊的」). Stopped on his
   * own 船商渡口, its boats take him free.
   */
  private *villageOwn(p: Player, id: number): Flow {
    const g = this.g, v = this.s.villages[id], d = SS_DISCOVERIES[id];
    const asked = this.passed.get(p.id) === id;
    this.passed.set(p.id, id);
    const ship = this.ship(p), lv = v.kind ? v.lv ?? 1 : 0, price = SS_VILLAGE_BUILD[lv];
    if (!asked && lv < 3 && ship.supplies >= price) {
      let pick: SsVillageKind | undefined;
      if (g.isHuman(p)) {
        // on the village's own counter, a button a choice (the user 2026-12-07: 「不用另外做升級建築的UI…就是原來的村莊UI」)
        const kinds = v.kind ? [v.kind] : this.buildKinds();
        const say = v.kind ? `村長來了！咱們的${SS_VILLAGE_KINDS[v.kind].name}生意不錯，要不要再擴建一級？${lv + 1 === 3 ? `建到頂級，聲望 +${SS_VILLAGE_TOP_REP}。` : ''}` : this.alone ? '村長來了！大夥兒商量著在村口建一座船商渡口，往後您出門也方便，您看好不好？' : '村長來了！大夥兒商量著把村子建設起來，您看蓋什麼好？';
        const brief: Record<SsVillageKind, string> = { resort: '住宿費×天數', mall: '消費×倍數', coach: '送人到港口' };
        const q = this.desk(p, 'village', this.villageName(this.villageAt(p)), say, [], [
          ...kinds.map((k, i) => ({ label: v.kind ? `升到 ${lv + 1} 級` : SS_VILLAGE_KINDS[k].name, value: i + 1, note: v.kind ? `${price} 份補給` : brief[k], icon: SS_VILLAGE_KINDS[k].icon })),
          { label: v.kind ? '先不升級' : '先不建', value: 0 },
        ]);
        q.note = (v.kind ? `${SS_VILLAGE_KINDS[v.kind].name} ${lv + 1} 級：${this.villageFee(v.kind, lv + 1)}` : `建設要 ${price} 份補給`) + `・船上有 ${ship.supplies} 份補給`;
        const a = (yield ask(q)) as SsDeskAnswer;
        if (a && typeof a === 'object' && 'act' in a) pick = kinds[a.act - 1];
      } else if (this.captain.builds(p, price)) pick = v.kind ?? (this.alone ? 'coach' : this.captain.villageKind(p, id));
      if (pick && ship.supplies >= price) {
        ship.supplies -= price;
        v.kind = pick; v.lv = lv + 1;
        // built to the top: 聲望 (the user 2026-12-07: 「升級到頂一個村莊 聲望加10 每升級一次 不加聲望」)
        const top = v.lv === 3;
        if (top) { v.rep = (v.rep ?? SS_VILLAGE_HEAD_REP) + SS_VILLAGE_TOP_REP; ship.rep += SS_VILLAGE_TOP_REP; }
        const name = SS_VILLAGE_KINDS[pick].name;
        yield* g.say(p.id, lv ? `${g.name(p.id)}把「${d.name}」村的${name}升到 ${lv + 1} 級（用掉 ${price} 份補給）${top ? `，建到頂了：聲望 +${SS_VILLAGE_TOP_REP}` : ''}` : `${g.name(p.id)}在「${d.name}」村建了${name}（用掉 ${price} 份補給）`);
        yield { t: 'board' };
      }
    }
    if (v.kind === 'coach' && !this.sealedDays(id)) { yield* this.coach(p, id); return; }
    if (g.isHuman(p) && !asked) yield* g.say(p.id, `這是您當村長的「${d.name}」村，村民熱情地向您招手`);
  }

  /** The 聲望 a village's 村長 has from it (a save from before it was kept: chosen, and the top level if it is there). */
  villageRep(id: number): number {
    const v = this.s.villages[id];
    if (!v || v.owner === undefined) return 0;
    return v.rep ?? SS_VILLAGE_HEAD_REP + (v.kind && (v.lv ?? 1) >= 3 ? SS_VILLAGE_TOP_REP : 0);
  }
  /**
   * Somebody else's village stopped on may be taken first (the user 2026-12-07: 「所有玩家都有資格搶奪村莊」): a feast for the
   * whole village, SS_VILLAGE_SEIZE 補給 by its level, and the villagers choose the caller 村長 — what is built stays, the
   * fee of this stop is not paid. The 聲望 the village gave goes with it (the user 2026-12-07: 「被搶的人 這個村莊加過的聲望
   * 全部扣除 加到搶奪的人頭上」): taken from the old 村長 (never under 0), given to the new. True when it was taken.
   */
  private *seize(p: Player, id: number): Flow<boolean> {
    const g = this.g, ship = this.ship(p), v = this.s.villages[id], d = SS_DISCOVERIES[id], old = v.owner!;
    const lv = v.kind ? v.lv ?? 1 : 0, cost = SS_VILLAGE_SEIZE[lv];
    if (ship.supplies < cost) return false;
    const rep = this.villageRep(id);
    if (g.isHuman(p)) {
      const what = v.kind ? `${SS_VILLAGE_KINDS[v.kind].name} ${lv} 級` : '還沒有建設';
      const q = this.desk(p, 'village', this.villageName(this.villageAt(p)), `我們村的村長是${g.name(old)}。不過您要是擺上 ${cost} 份補給請全村吃一頓，大夥兒就改選您當村長！`, [], [
        { label: '宴請全村，當村長', value: 1, note: `${cost} 份補給` }, { label: '不請', value: 0 },
      ]);
      q.note = `${what}・船上有 ${ship.supplies} 份補給・村長的 ${rep} 點聲望歸您`;
      const a = (yield ask(q)) as SsDeskAnswer;
      if (!(a && typeof a === 'object' && 'act' in a && a.act === 1)) return false;
    } else if (!this.captain.seizes(p, id, cost)) return false;
    ship.supplies -= cost;
    const loser = this.ship(g.players[old]);
    loser.rep = Math.max(0, loser.rep - rep);
    ship.rep += rep;
    v.owner = p.id; v.rep = rep;
    yield* g.say(p.id, `${g.name(p.id)}用 ${cost} 份補給宴請「${d.name}」村，村民改選${g.name(p.id)}當村長，${g.name(old)}落選了：這個村子的 ${rep} 點聲望從${g.name(old)}轉給${g.name(p.id)}`);
    yield { t: 'board' };
    return true;
  }

  /**
   * Somebody else's built village stopped on (the user 2026-12-07): the 度假村 as the original's hotel — 住宿費 × the
   * wheel's days, and the days sat out inside it, off the lane; the 購物中心 as its mall — 消費 × the wheel's times, with a box of the sea's goods
   * thrown in (on the deck when the hold is full); the 船商渡口 sends him off in one of its boats (`coach`). The fees are paid like a toll; a 免費卡 waives one (`villageBill`).
   */
  private *villageUse(p: Player, id: number): Flow {
    const g = this.g, ship = this.ship(p), v = this.s.villages[id], d = SS_DISCOVERIES[id];
    const owner = g.players[v.owner!], lv = v.lv ?? 1, who = g.name(p.id), boss = g.name(owner.id);
    // sealed (查封卡): no business — nothing is paid, nobody lodges, no boat sails
    if (this.sealedDays(id)) { yield* g.say(p.id, `${boss}的${SS_VILLAGE_KINDS[v.kind!].name}被查封了，還有 ${this.sealedDays(id)} 天才能營業${v.kind === 'coach' ? '' : `，${who}不用付錢`}`); return; }
    if (v.kind === 'coach') { yield* this.coach(p, id); return; }
    if (v.kind === 'resort') {
      const days = yield* g.spin(WheelKind.hotel, `${boss}的度假村`);
      const amount = SS_RESORT_FEE[lv - 1] * days;
      yield* g.say(undefined, `休息${days}天\n\n費用${amount}元！`);
      const bill = yield* this.villageBill(p, owner, amount, '住宿費');
      if (p.bankrupt || g.over || !p.whoPlays) return;
      // 嫁禍卡: the bill went to somebody else — and so does the stay (the user 2026-12-08: 「嫁禍到誰誰去住」), as in the
      // original's hotel (Game.hotelPay / checkIn): the framed ship is brought to this village and lodges; framed onto
      // the 村長 himself, nobody does. (A ship already off the lane — lodged elsewhere, held at a gate — only pays.)
      if (bill.by !== p.id) {
        const q = g.players[bill.by], qs = this.ship(q);
        if (q.id === owner.id || q.bankrupt || !q.whoPlays || g.offRoad(q) || (qs.held ?? 0) > 0) return;
        yield* g.say(q.id, `${g.name(q.id)}被嫁禍，替${who}住進${boss}的度假村 ${days} 天`);
        Object.assign(qs, { path: [], dest: 0, from: 0 });
        yield* this.carry(q, p.node);
        g.clearStays(q);
        q.hotel = days - 1 || 0x80; q.facility = 0; q.monthBadDays += days;
        yield { t: 'fx', kind: 'enter-hotel', p: q.id, data: { days, facility: 0 } };
        return;
      }
      // lodged as in the original's hotel (the user 2026-12-08: 「進度假村了以後，角色應該從地圖上消失，或者是移到度假村裡面…
      // 酒店不是人物就沒有了，進到酒店裡面嗎？」): the ship sails into the village and is off the lane — nobody meets it, nothing
      // hits it — for the days after the first, out again when its turn comes round (Game's own hotel count)
      g.clearStays(p);
      p.hotel = days - 1 || 0x80; p.facility = 0; p.monthBadDays += days;
      yield { t: 'fx', kind: 'enter-hotel', p: p.id, data: { days, facility: 0 } };
      yield* g.say(p.id, days > 1 ? `${who}住進${boss}的度假村，要休息 ${days} 天` : `${who}在${boss}的度假村住了一天`);
      return;
    }
    const mult = yield* g.spin(WheelKind.shopping, `${boss}的購物中心`);
    const rate = SS_MALL_FEE[lv - 1], amount = rate * mult;
    yield* g.say(undefined, `您的消費金額為\n\n${rate}x${mult}倍=${amount}元`);
    const bill = yield* this.villageBill(p, owner, amount, '購物費');
    if (p.bankrupt || g.over || !p.whoPlays || (!bill.free && bill.by === p.id && bill.paid < amount)) return;   // (not paid in full: no box thrown in)
    const pool = SS_GOODS.filter(x => x.region === d.region && !x.rare);
    const x = pool[g.rng.below(pool.length)];
    if (!x) return;
    const onDeck = this.free(ship) <= 0;
    ship.cargo[x.name] = (ship.cargo[x.name] ?? 0) + 1;
    if (onDeck) ship.deck.push(x.name);
    if (g.isHuman(p)) yield* this.villageDesk(p, `多謝惠顧！這箱${x.name}是送您的。${onDeck ? '貨倉滿了，先放在甲板上，進下一個港口就得賣掉。' : ''}`, `${boss}的購物中心（${lv} 級）・${bill.free ? '免費卡免付' : bill.by !== p.id ? `嫁禍卡：${money(amount)} 元由別人付` : `消費 ${money(amount)} 元`}`);
    else yield* g.say(p.id, `${who}在${boss}的購物中心${bill.free ? '用了免費卡' : bill.by !== p.id ? '用了嫁禍卡' : `消費 ${money(amount)} 元`}，得到一箱${x.name}`);
  }

  /** Squares from `from` to every square of the sea (the shortest way along the lanes). */
  private stepsFrom(from: number): Map<number, number> {
    const d = new Map<number, number>([[from, 0]]);
    let wave = [from];
    while (wave.length) {
      const next: number[] = [];
      for (const x of wave) for (const y of this.g.node(x).adjacent) {
        if (!y || d.has(y) || !this.g.board.nodes.some(n => n.id === y)) continue;
        d.set(y, d.get(x)! + 1);
        next.push(y);
      }
      wave = next;
    }
    return d;
  }

  /**
   * The ports a village's 船商渡口 sails to from square `from`, nearest first: by its level its own sea's, the seas beside
   * it too (the five in a ring: 回程 lies beside 南洋), every sea — only seas ships may be in. The fare: the squares of
   * the shortest way × the level's rate.
   */
  coachPorts(id: number, from: number): { code: string; node: number; steps: number; fee: number }[] {
    const lv = this.s.villages[id]?.lv ?? 1, i = SS_REGIONS.indexOf(SS_DISCOVERIES[id].region as SsRegion), n = SS_REGIONS.length;
    const near = (r: SsRegion) => { const j = SS_REGIONS.indexOf(r); return lv >= 3 || Math.min((j - i + n) % n, (i - j + n) % n) <= lv - 1; };
    const steps = this.stepsFrom(from), out: { code: string; node: number; steps: number; fee: number }[] = [];
    for (const [c, port] of Object.entries(SS_PORTS)) {
      if (!near(port.region) || !this.regionOpen(port.region)) continue;
      let best = -1, k = Infinity;
      for (const x of this.at.get(c) ?? []) { const s = steps.get(x); if (s !== undefined && s < k) { k = s; best = x; } }
      if (best >= 0) out.push({ code: c, node: best, steps: k, fee: k * SS_COACH_FEE[lv - 1] });
    }
    return out.sort((a, b) => a.steps - b.steps || a.node - b.node);
  }

  /**
   * A 船商渡口 stopped on (the user 2026-12-07: 「客運中心是可以選擇付費送到任何一個港口…金錢不足送不了，這個不能從存款扣只收現金」;
   * 「應該在地圖上選擇，所有港口黃色高亮顯示，然後點擊之後傳送」): asked on the village's counter, then the port picked on
   * the map — every port it may be sent to glows — the fare told and agreed, paid in cash to the 村長, the ship set
   * down in that port and its call made.
   *
   * Whose it is decides (the user 2026-12-08: 「對手踩進去應該是強制傳送到某個港口 自己踩進去 才是可以選擇是否移動到下個港口。只要
   * 對手 踩進去 就必須讓他們選一個想去的地方收費」, 「點那裡就直接移動到哪裡 沒有反悔機會」): the 村長 himself may ride or not,
   * free, the port agreed before he sails; anybody else MUST ride — the port he taps, among those his cash pays (a
   * 免費卡 or a 嫁禍卡 in hand: any), is where he goes at once: no 「不坐」, no cancelling, nothing asked after the tap but
   * his cards. Nothing tapped, or a card kept in hand with the cash short: the nearest port his cash pays. Only a ship
   * whose cash pays no port at all (and uses no card) is not sent, and pays nothing. A computer: its own to the port it
   * is making for (SeaCaptain.ride; the user 2026-12-08: 「讓AI也聰明一點，知道用渡口去進行必要的移動」), somebody's as
   * SeaCaptain.rideMust.
   */
  private *coach(p: Player, id: number): Flow {
    const g = this.g, v = this.s.villages[id], owner = v.owner!, mine = owner === p.id, lv = v.lv ?? 1, rate = SS_COACH_FEE[lv - 1];
    const ports = this.coachPorts(id, p.node);
    if (!ports.length) return;
    const pays = (o: { fee: number }) => o.fee <= p.cash;
    if (mine) {
      if (!g.isHuman(p)) { const o = this.captain.ride(p, ports, true); if (o) yield* this.coachGo(p, owner, o); return; }
      const q = this.desk(p, 'village', this.villageName(this.villageAt(p)), '村長要出門？咱們船商渡口的船隨時能走，自己人不收錢。', [], [{ label: '選港口', value: 1, note: '免費' }, { label: '不坐，離開', value: 0 }]);
      q.note = `船商渡口 ${lv} 級・村長坐船不收錢`;
      const a = (yield ask(q)) as SsDeskAnswer;
      if (!(a && typeof a === 'object' && 'act' in a && a.act === 1)) return;
      for (;;) {
        const n = Number(yield ask({ t: 'pick-node', p: p.id, title: '船商渡口', nodes: ports.map(o => o.node), cancellable: true, wide: true }));
        const o = ports.find(x => x.node === n);
        if (!o) return;
        if ((yield ask({ t: 'yesno', p: p.id, kind: 'sea-coach', text: `坐船去${SS_PORTS[o.code].name}港（${o.steps} 格）\n\n村長坐船不收錢\n\n是否出發？` })) !== true) continue;
        yield* this.coachGo(p, owner, o);
        return;
      }
    }
    // somebody else's: he must ride
    const open = ports.filter(o => pays(o) || p.cards.includes(20) || p.cards.includes(19));
    const none = `${g.name(p.id)}的現金連最近的港口都坐不起，${g.name(owner)}的船商渡口送不了`;
    if (!open.length) { yield* g.say(p.id, none); return; }
    let o: (typeof ports)[number] | undefined;
    if (g.isHuman(p)) {
      const q = this.desk(p, 'village', this.villageName(this.villageAt(p)), `歡迎來到${g.name(owner)}的船商渡口！到了這兒，都得坐我們的船走一趟。想去哪個港口？在海圖上點一下，馬上開船——點了可就不能反悔了。`, [], [{ label: '選港口', value: 1, note: `每格 ${rate} 元` }]);
      q.note = `船商渡口 ${lv} 級・一定要坐・點哪裡就去哪裡・只收現金，不從存款扣`;
      yield ask(q);
      const n = Number(yield ask({ t: 'pick-node', p: p.id, title: '船商渡口', nodes: open.map(x => x.node), cancellable: false, wide: true }));
      o = open.find(x => x.node === n) ?? open.find(pays) ?? open[0];
    } else o = this.captain.rideMust(p, open);
    if (!o || (yield* this.coachGo(p, owner, o))) return;
    // (a card kept in hand, the cash short of that fare: the nearest port the cash pays — or none)
    const near = open.find(pays);
    if (near) yield* this.coachGo(p, owner, near, false);
    else yield* g.say(p.id, none);
  }
  /**
   * The ride itself: the fare — nothing for the 村長; the passive cards work on it (`feeCards`, the bar against the cash;
   * `cards` false: not asked again) — paid in cash, the ship set down in the port, its call made. False when the cash
   * does not pay it (nothing done).
   */
  private *coachGo(p: Player, owner: number, o: { code: string; node: number; fee: number }, cards = true): Flow<boolean> {
    const g = this.g, name = `${SS_PORTS[o.code].name}港`;
    let fee = owner === p.id ? 0 : o.fee, by = p.id;
    if (fee && cards) { const c = yield* this.feeCards(p, owner, fee, true); fee = c.amount; by = c.payer; }
    if (by === p.id && fee > p.cash) return false;
    if (by !== p.id) yield* this.billPay(g.players[by], g.players[owner], fee, '船費', p);
    else if (fee) yield* g.transfer(p.id, owner, fee, 1, '船費');
    yield* g.say(p.id, `${g.name(p.id)}坐船商渡口的船去${name}${by === p.id && fee ? `，船費 ${money(fee)} 元` : ''}`);
    const ship = this.ship(p);
    ship.path = []; ship.dest = 0;
    yield* this.carry(p, o.node);
    if (g.over || !p.whoPlays || g.offRoad(p)) return true;
    const was = this.moving;
    this.moving = true;
    try { yield* g.land(p); } finally { this.moving = was; }
    return true;
  }

  // ---------------------------------------------------------------- 學院 (docs/rules/39 §9)

  /** The ship holds all the 發現物 it can (SS_FINDS_MAX): no feast finds another until one is handed in. */
  findsFull(p: Player): boolean { return this.ship(p).finds.length >= SS_FINDS_MAX; }

  /** Hands one 發現物 in (once, to the 學院 or a 行會): its 聲望 and money by grade. `shown`: as handIn's — the lines, no map message. */
  private *report(p: Player, id: number, to: 'academy' | 'guild', shown = false, quest?: SsQuest): Flow<string[]> {
    const ship = this.ship(p), d = SS_DISCOVERIES[id];
    if (!d || !ship.finds.includes(id)) return [];
    const [rep, cash] = SS_REPORT[to][d.grade];
    ship.finds = ship.finds.filter(x => x !== id);
    ship.reported.push({ id, to });
    ship.rep += rep;
    yield* this.g.transfer(to === 'academy' ? ACADEMY : GUILD, p.id, cash, 1, `報告${d.name}`, shown);
    // at a 行會 it finishes a find quest in hand that asks for it: the one named, else the first that fits
    const q = to !== 'guild' ? undefined : quest && ship.quests.includes(quest) && this.questFits(quest, id) ? quest : ship.quests.find(x => this.questFits(x, id));
    if (!shown) yield* this.g.say(p.id, `${to === 'academy' ? '學院' : '行會'}收下了「${d.name}」的報告：聲望 +${rep}，賞金 ${money(cash)} 元`);
    const own = `「${d.name}」另得 ${money(cash)} 元，聲望 +${rep}`;
    return q ? [...(yield* this.handIn(p, q, shown)), own] : [own];
  }

  /** A 學院 stopped on: the 發現物 aboard, told one by one (their 科普), handed in for 聲望 and a little money. */
  private *academy(p: Player): Flow {
    const g = this.g, ship = this.ship(p);
    if (!g.isHuman(p)) { for (const id of [...ship.finds]) yield* this.report(p, id, 'academy'); return; }
    let first = true;
    for (;;) {
      const n = ship.finds.length;
      const say = !n ? (first ? '歡迎來到學院！您船上還沒有新的發現物。去沿岸的村莊宴請村民，也許會有收穫。' : '都記下了，多謝！期待您下一次的發現。')
        : first ? (n >= SS_FINDS_MAX ? `您的船上已經放滿 ${n} 件發現物了！不報告的話，再宴請村民也找不到新的。` : `歡迎來到學院！您帶來了 ${n} 件發現物？快讓我們看看！`) : '還有別的要報告嗎？';
      first = false;
      const q = this.desk(p, 'academy', '學院', say, [], [{ label: '離開', value: 0 }]);
      q.finds = this.findCards(p, 'academy');
      q.reported = ship.reported.length;
      q.findsMax = SS_FINDS_MAX;
      const a = (yield ask(q)) as SsDeskAnswer;
      if (a && typeof a === 'object' && 'report' in a) { yield* this.report(p, a.report, 'academy'); continue; }
      if (a && typeof a === 'object' && 'reportAll' in a) { for (const id of [...ship.finds]) yield* this.report(p, id, 'academy'); continue; }
      return;
    }
  }

  private *win(p: Player): Flow {
    yield* this.g.say(p.id, `${this.g.name(p.id)}第一個平安回到南京，滿載而歸！`);
    yield* this.g.finishNow(p.id);
  }

  /**
   * A gate's counter — stopped on, or passed by while still shut (`passing`: the rest of the roll goes on through a gate
   * just opened, back the way it came otherwise): the pass offered, or why it cannot be had. 長崎關: the ship's own
   * check. The pass is paid from the cash, then the deposit (the user 2026-12-06: 「存款也可以用啊」).
   */
  private *gateStop(p: Player, c: string, passing = false): Flow {
    const g = this.g, gate = SS_GATES[c], human = g.isHuman(p);
    const turn = passing ? '只能掉頭往回走了' : '下回合只能掉頭了';
    const ship = this.ship(p);
    const repItem = (level: number, buy?: { n: number; cost: number }): SsChecks['items'][number] => ({ icon: 'rep', label: '聲望', need: `${level}`, have: `您有 ${ship.rep}`,
      note: ssRepCashCap(level) ? `不夠的可以在這裡花錢補：每點 ${money(SS_REP_CASH)} 元，最多補 ${ssRepCashCap(level)} 點` : '錢補不了，只有長崎關可以', ok: ship.rep >= level,
      lack: buy ? `差 ${buy.n}，可花 ${money(buy.cost)} 元補` : `還差 ${level - ship.rep}` });
    if (gate.opens === 'home') {
      let chk = this.homeCheck(p);
      const kinds = Object.values(ship.cargo).filter(n => n > 0).length, far = ship.ports.includes(SS_FAR_PORT), name = SS_PORTS[SS_FAR_PORT].name;
      const checks = (c: typeof chk): SsChecks => {
        const w = g.wealth(p);
        const shut = this.shutGates(), gates = new Set(Object.values(SS_GATES).filter(x => x.opens !== 'home').map(x => x.name)).size;
        return { head: '長崎關查驗', sub: '五樣都達到才放行；第一艘回到南京的船獲勝', items: [
          { icon: 'port', label: '關口全部解鎖', need: `${gates} 道`, have: shut.length ? `還沒解鎖：${shut.join('、')}` : '都解鎖了', ok: !shut.length, lack: `還差 ${shut.length} 道` },
          repItem(SS_HOME_REP, c.buy),
          { icon: 'cash', label: '總資產', need: `${money(SS_HOME_WEALTH)} 元`, have: `您有 ${money(w)} 元`, note: c.buy ? `補完聲望還剩 ${money(w - c.buy.cost)} 元` : '現金、存款、船上的貨和補給都算', ok: w >= SS_HOME_WEALTH, lack: `還差 ${money(SS_HOME_WEALTH - w)} 元` },
          { icon: 'goods', label: '船上特產', need: `${SS_HOME_KINDS} 種`, have: `您有 ${kinds} 種`, note: '每種至少一箱', ok: kinds >= SS_HOME_KINDS, lack: `還差 ${SS_HOME_KINDS - kinds} 種` },
          { icon: 'port', label: `到過${name}`, need: '', have: far ? '已經去過' : '還沒去過', note: `${name}在東非`, ok: far, lack: '還沒去' },
        ] };
      };
      // all met but 聲望, and the points short can be bought here: paid, they are the ship's and the gate opens
      if (chk.buy) {
        const { n, cost } = chk.buy;
        let yes = !human;
        if (human) {
          const q = this.desk(p, 'gate', gate.name, `回南京要過長崎關的查驗。聲望還差 ${n} 點，可以在這裡花 ${money(cost)} 元補上，要補嗎？`, [], [{ label: `補 ${n} 點聲望`, value: 1, note: `${money(cost)} 元` }, { label: passing ? '先不補，掉頭' : '先不補', value: 0 }]);
          q.checks = checks(chk);
          const a = (yield ask(q)) as SsDeskAnswer;
          yes = typeof a === 'object' && a !== null && 'act' in a && a.act === 1;
        }
        if (!yes) return;
        yield* g.transfer(p.id, GATE, cost, 0, '補聲望');
        ship.rep += n; ship.repBought = (ship.repBought ?? 0) + n;
        yield* g.say(p.id, `${g.name(p.id)}在長崎關花 ${money(cost)} 元補了 ${n} 點聲望`);
        chk = this.homeCheck(p);
      }
      if (chk.ok && passing) return;
      const say = chk.ok ? '查驗通過！一路順風，可以回南京了。' : `查驗沒過：${chk.why.join('、')}。${passing ? `${turn}。` : ''}`;
      if (human) {
        const q = this.desk(p, 'gate', gate.name, chk.ok ? say : `回南京要過長崎關的查驗，這回沒過${passing ? `，${turn}` : ''}。`, [], [{ label: '知道了', value: 0 }]);
        q.checks = checks(chk);
        yield ask(q);
      } else yield* g.say(p.id, `長崎關${say}`);
      return;
    }
    if (this.s.open.includes(gate.opens)) return;
    const pass = SS_PASSES[gate.opens as keyof typeof SS_PASSES];
    const rep = this.repFor(p, pass.rep), funds = p.cash + p.bank, can = funds >= pass.price && rep >= pass.rep;
    const why = funds < pass.price ? '錢不夠' : rep < pass.rep ? '聲望不夠' : '';
    let buy = false;
    if (human) {
      const say = `這裡是${gate.name}。要去${gate.opens}，得先辦${gate.opens}文書。` + (can ? '條件都夠了，要辦嗎？' : `${[funds < pass.price ? '錢不夠' : '', rep < pass.rep ? '聲望不夠' : ''].filter(Boolean).join('、')}，這回過不去，${turn}。`);
      const q = this.desk(p, 'gate', gate.name, say, [], can ? [{ label: `辦${gate.opens}文書`, value: 1, note: `${money(pass.price)} 元` }, { label: passing ? '先不辦，掉頭' : '先不辦', value: 0 }] : [{ label: '知道了', value: 0 }]);
      q.checks = { head: `${gate.opens}文書`, sub: this.s.first[gate.opens] === undefined ? `辦好以後大家都能通過。第一個打通的人聲望 +${SS_FIRST_REP}，以後在${gate.opens}買貨便宜一成、賣貨多賣一成` : '辦好以後大家都能通過', items: [
        { icon: 'cash', label: '文書費', need: `${money(pass.price)} 元`, have: `您有 ${money(funds)} 元`, note: p.bank > 0 ? `現金 ${money(p.cash)}＋存款 ${money(p.bank)}，先扣現金` : '', ok: funds >= pass.price, lack: `還差 ${money(pass.price - funds)} 元` },
        repItem(pass.rep),
      ] };
      const a = (yield ask(q)) as SsDeskAnswer;
      buy = can && typeof a === 'object' && a !== null && 'act' in a && a.act === 1;
    } else if (can && this.captain.canPay(p, gate.opens as '西洋' | '西域' | '東非')) buy = true;
    else { yield* g.say(p.id, `${gate.name}：${gate.opens}文書 ${money(pass.price)} 元、聲望 ${pass.rep}，${why || '手頭太緊'}，只能掉頭`); return; }
    if (!buy) return;
    yield* g.transfer(p.id, GATE, pass.price, 0, `${gate.opens}文書`);
    this.s.open.push(gate.opens);
    this.light(pass.before);
    let first = '';
    if (this.s.first[gate.opens] === undefined) {
      this.s.first[gate.opens] = p.id;
      this.ship(p).rep += SS_FIRST_REP;
      first = `，第一個打通${gate.opens}：聲望 +${SS_FIRST_REP}，以後在${gate.opens}買貨便宜一成、賣貨多賣一成`;
    }
    yield* g.say(p.id, `${g.name(p.id)}買下${gate.opens}文書，${gate.name}打開了，大家都能通過${first}`);
    yield { t: 'board' };
  }

  /** The supplies a computer takes (it keeps three), or the 補給島's counter for a human. */
  private *resupply(p: Player, passing: boolean): Flow {
    const g = this.g, ship = this.ship(p);
    const n = Math.min(this.free(ship), Math.floor(Math.max(0, p.cash) / this.supplyPrice()));
    if (n <= 0) return;
    if (g.isHuman(p)) {
      for (;;) {
        const say = passing ? '船從補給島邊上經過。要靠過來補些淡水和糧食嗎？' : `補給島到了！淡水、糧食都有，每格 ${money(this.supplyPrice())} 元。`;
        const q = this.desk(p, 'isle', '補給島', this.tell(say), [this.supplyRow(p)], [{ label: passing ? '不補了，繼續航行' : '離開', value: 0 }]);
        q.supplyBack = this.supplyBack();
        const a = (yield ask(q)) as SsDeskAnswer;
        if (a && typeof a === 'object' && 'supply' in a && a.supply > 0) { yield* this.supply(p, a.supply); continue; }
        if (a && typeof a === 'object' && 'unsupply' in a && a.unsupply > 0) { yield* this.unsupply(p, a.unsupply); continue; }
        this.told.length = 0;
        return;
      }
    }
    const k = Math.max(0, Math.min(n, this.captain.supplies(p) - ship.supplies));   // (enough for a feast or two on the way; a planner keeps fewer)
    if (k) yield* this.supply(p, k);
  }

  private *supply(p: Player, n: number): Flow {
    const ship = this.ship(p), k = Math.max(0, Math.min(n, this.free(ship), Math.floor(p.cash / this.supplyPrice())));
    if (!k) return;
    yield* this.g.transfer(p.id, PORT, k * this.supplyPrice(), 0, '補給', this.g.isHuman(p));
    ship.supplies += k;
    if (this.g.isHuman(p)) this.told.push(`補給 ${k} 份上船了，共 ${money(k * this.supplyPrice())} 元。`);
  }

  /** What a port or a 補給島 gives for one 份 of supplies handed back: half its price (as a port's own goods: 只收半價). */
  supplyBack(): number { return Math.floor(this.supplyPrice() / 2); }

  /** Supplies sold back where they are sold (the user 2026-12-06: 「補給的話，我可以買，我按理說我也應該可以賣啊…點一個賣一個」). */
  private *unsupply(p: Player, n: number): Flow {
    const ship = this.ship(p), k = Math.max(0, Math.min(Math.floor(n), ship.supplies)), each = this.supplyBack();
    if (!k || !each) return;
    yield* this.g.transfer(PORT, p.id, k * each, 1, '賣補給', true);
    ship.supplies -= k;
    this.told.push(`賣出補給 ${k} 份，收 ${money(k * each)} 元。`);
  }

  /**
   * What a human's trade at a counter came to, for the counter's next line (the user 2026-12-06: 「我為什麼每次買貨，他都要
   * 推到大地圖，彈出一個藍框…你不要彈呀…直接買就是買了就得了」): no box on the map between two counters, no payment
   * flash — the counter opens again at once and its hostess says it. Computers' trades are still told on the map —
   * but not to a player alone at the table (the user 2026-12-07: 「我單人遊戲的時候 對手買了什麼特產 賣了什麼特產，其實我並不是
   * 太關心…就不要播報了。但如果兩個玩家玩的話，還是要播報的」「聯網遊戲的時候 也是要播報的」): `hush`.
   */
  private told: string[] = [];
  /** One human seat at the table, not a 派對 game: the computers' goods are bought and sold without a word (a quiet line: the log and the 航海紀要, ui/sea-log.ts). */
  private get hush(): boolean { return !this.g.settings.party && this.g.players.filter(q => q.human).length === 1; }
  private tell(rest: string): string { const t = this.told.splice(0).slice(-3).join('\n'); return t ? `${t}\n${rest}` : rest; }

  /**
   * 盛世起航 as one game (core/shengshi-voyage.ts): a ship just bought in 南京城 lies in 南京's harbour — a fresh ship,
   * the harbour seen, and its first port call (buy goods, take supplies) before it sails next turn.
   */
  *embark(p: Player): Flow {
    this.s.ships[p.id] = newShip();
    this.see(p.node);
    yield* this.portVisit(p, SS_HOME);
  }

  /** A port entered: the price list known to all, sell and buy, the supplies (a human's all at one counter). */
  private *portVisit(p: Player, c: string): Flow {
    const g = this.g, ship = this.ship(p);
    if (!this.s.known.includes(c)) this.s.known.push(c);
    if (!ship.ports.includes(c)) ship.ports.push(c);
    if (ship.nav === c) ship.nav = undefined;   // (目的港 reached: the navigation is over)
    // in debt: everything aboard is sold here first; not enough — bankrupt
    if (p.cash < 0) { yield* this.settle(p, c); if (p.bankrupt || !p.whoPlays || g.over) return; }
    // every port of this sea entered by some ship: its clouds are gone whole, without waiting for the next gate (the
    // user 2026-12-08: 「當一個海域的所有港口都被踩中的話，就整個海域的雲層解鎖吧。不用再等著解鎖海關才解鎖雲層了」)
    const sea = SS_PORTS[c].region;
    if (!this.s.lit.includes(sea) && Object.keys(SS_PORTS).every(k => SS_PORTS[k].region !== sea || k === SS_HOME || this.s.ships.some(x => x.ports.includes(k)))) {   // (南京 is known from the start)
      this.light(sea);
      yield* g.say(p.id, `${sea}的港口都到過了，整片海域的雲散開了`);
    }
    const letters = ship.quests.filter(q => q.kind === 'letter' && q.port === c && !q.done);
    for (const q of letters) q.done = true;
    if (letters.length) yield* g.say(p.id, `信送到${SS_PORTS[c].name}了！到任何一個行會領賞`);
    // 運貨: the boxes aboard are unloaded here and the quest is done (the user 2026-12-08: 「運過去就任務完成…運送成功後，去
    // 任意一個行會領賞」); short of them — sold on the way, taken by pirates — it waits until they are bought again
    for (const q of ship.quests.filter(x => x.kind === 'haul' && x.port === c && !x.done)) {
      const have = ship.cargo[q.good!] ?? 0;
      if (have >= q.n!) { this.drop(ship, q.good!, q.n!); q.done = true; yield* g.say(p.id, `${q.n} 箱${q.good}送到${SS_PORTS[c].name}了！到任何一個行會領賞`); }
      else yield* g.say(p.id, `運貨任務要 ${q.n} 箱${q.good}，船上只有 ${have} 箱。買來補齊，再進${SS_PORTS[c].name}港交貨`);
    }
    // boxes a village pressed on a full ship: off the deck at the first port (only what the hold still cannot take)
    while (ship.deck.length) {
      const x = ship.deck.pop()!;
      if (this.used(ship) > ship.hold && (ship.cargo[x] ?? 0) > 0) yield* this.sell(p, c, x, 1);
    }
    if (g.isHuman(p)) { yield* this.humanTrade(p, c); this.told.length = 0; }
    else { yield* this.aiTrade(p, c); yield* this.resupply(p, false); }
    ship.morale = undefined;   // (the crew's mood was for this port)
    ship.tint = undefined;     // (and so were the 紅卡 / 黑卡)
  }


  private *buy(p: Player, c: string, good: string, n: number): Flow {
    const ship = this.ship(p), price = this.buyPrice(c, good, p);
    const human = this.g.isHuman(p);
    yield* this.g.transfer(p.id, PORT, price * n, 0, `買${good}`, human || this.hush);
    ship.cargo[good] = (ship.cargo[good] ?? 0) + n;
    ship.paid[good] = (ship.paid[good] ?? 0) + price * n;
    this.s.stock[`${c}|${good}`] = (this.s.stock[`${c}|${good}`] ?? this.stockMax(good)) - n;
    this.trade(c, good, n);
    if (human) this.told.push(`買進${good} ${n} 箱，共 ${money(price * n)} 元。`);
    else yield { t: 'say', p: p.id, text: `買進${good} ${n} 箱，共 ${money(price * n)} 元`, ...(this.hush ? { quiet: true } : {}) };
  }

  private *sell(p: Player, c: string, good: string, n: number): Flow {
    const ship = this.ship(p), price = this.sellPrice(c, good, p), have = ship.cargo[good] ?? 0;
    const cost = have ? (ship.paid[good] ?? 0) * n / have : 0;
    const human = this.g.isHuman(p);
    yield* this.g.transfer(PORT, p.id, price * n, 1, `賣${good}`, human || this.hush);
    ship.cargo[good] = have - n; ship.paid[good] = (ship.paid[good] ?? 0) - cost;
    if (!ship.cargo[good]) { delete ship.cargo[good]; delete ship.paid[good]; }
    this.trade(c, good, -n);
    const gain = Math.round(price * n - cost);
    const line = `賣出${good} ${n} 箱，收 ${money(price * n)} 元（${gain >= 0 ? '賺' : '虧'} ${money(Math.abs(gain))}）`;
    if (human) this.told.push(`${line}。`);
    else yield { t: 'say', p: p.id, text: line, ...(this.hush ? { quiet: true } : {}) };
  }

  /** How many boxes of `good` p can buy here now. */
  canBuy(p: Player, c: string, good: string): number {
    const price = this.buyPrice(c, good, p);
    const n = Math.min(this.free(this.ship(p)), Math.floor(Math.max(0, p.cash) / price));
    return Math.max(0, Math.min(n, this.stockLeft(c, good)));
  }

  /**
   * The counter every sea place asks at (the user 2026-12-02: 「帶選擇的 UI 都要統一」 — port, gate, 補給島, and later the
   * yards, 學院, 行會): its hostess, a line of hers, the ship's state, goods rows with sliders, the buttons.
   */
  desk(p: Player, kind: SsDeskKind, title: string, say: string, rows: SsRow[], actions: SsDeskAction[]): SsDeskAsk {
    const ship = this.ship(p);
    const cargo = Object.entries(ship.cargo).filter(([, n]) => n > 0).map(([name, n]) => ({ name, img: SS_GOODS.indexOf(GOOD[name]), n }));
    return { t: 'ss-desk', p: p.id, kind, title, say, bg: this.background(kind, p.node), host: this.hostess(kind, p.node), cash: p.cash, used: this.used(ship), hold: ship.hold, supplies: ship.supplies, rep: ship.rep, cargo, rows, actions };
  }

  /**
   * The place's background by its region (the user 2026-12-02): a port one of its region's three (fixed for the port
   * this game), 南京 and 長崎 their own; a gate its region's (長崎關 its own); the 補給島 its own.
   */
  background(kind: SsDeskKind, node: number): string {
    const c = this.code.get(node) ?? '';
    const reg = SS_PORTS[c]?.region ?? this.regionOf.get(node) ?? (SS_GATES[c] ? SS_GATES[c].opens : '南洋');
    const key = REGION_KEY[reg as SsRegion] ?? 'nanyang';
    if (kind === 'port') {
      if (c === SS_HOME || c === 'CQ') return `port-${c}`;
      const pick = hash01(this.g.settings.seed, Object.keys(SS_PORTS).indexOf(c));
      // 南洋 is two worlds: its Chinese ports always the Chinese harbour (1), the others one of the two southern ones
      if (reg === '南洋') return CHINA_PORTS.includes(c) ? 'port-nanyang-1' : `port-nanyang-${2 + Math.floor(pick * 2)}`;
      return `port-${key}-${1 + Math.floor(pick * 3)}`;
    }
    if (kind === 'gate') return c === 'G5' ? 'gate-CQ' : `gate-${key}`;
    if (kind === 'isle') return 'isle';
    if (kind === 'village') { const v = this.villageLook(node)[0]; return v === 1 ? (reg === '南洋' ? 'village' : `village-${key}`) : `village-${key}-${v}`; }   // (the first ones were painted without a number, 南洋's as plain `village`)
    return `${kind}-${key}`;
  }

  /**
   * A village's look, [background 1–2, villager 1–3], fixed for the game (the user 2026-12-03: 「村莊一個海域兩個，然後配合這三個
   * 女孩子去隨機分，最好能讓每個村莊的背景搭配女孩子不重複」): a sea's villages in order take the six pairs in turn — the
   * background and the villager both change from one village to the next — from a start and with the labels turned by the
   * game's seed. A sea of more than six villages (回程 has eleven) begins the six again.
   */
  private looks?: Map<number, [number, number]>;
  villageLook(node: number): [number, number] {
    if (!this.looks) {
      this.looks = new Map();
      const by = new Map<string, number[]>();
      for (const [n, v] of Object.entries(this.g.board.seaKeys ?? {})) {
        if (!v.startsWith('V')) continue;
        const id = Number(v.slice(1)), reg = this.regionOf.get(Number(n)) ?? SS_DISCOVERIES[id]?.region ?? '南洋';
        const list = by.get(reg) ?? by.set(reg, []).get(reg)!;
        if (!list.includes(id)) list.push(id);
      }
      const seed = this.g.settings.seed, all = SS_VILLAGE_BGS * SS_VILLAGERS;
      for (const [reg, ids] of by) {
        const ri = SS_REGIONS.indexOf(reg as SsRegion);
        const off = Math.floor(hash01(seed, 700, ri) * all), flip = Math.floor(hash01(seed, 701, ri) * SS_VILLAGE_BGS), turn = Math.floor(hash01(seed, 702, ri) * SS_VILLAGERS);
        ids.sort((a, b) => a - b).forEach((id, i) => this.looks!.set(id, [1 + (i + off + flip) % SS_VILLAGE_BGS, 1 + (i + off + turn) % SS_VILLAGERS]));
      }
    }
    return this.looks.get(Number((this.g.board.seaKeys?.[node] ?? '').slice(1))) ?? [1, 1];
  }

  /**
   * The place's hostess, of its region (the user 2026-12-02: 「每個不同區域的接待女孩都不一樣，要有當地的特色」): a gate's of
   * the region it opens (長崎關 the Ming clerk: the way home into Ming waters), the 補給島 its own, 回程 has no gate clerk.
   */
  hostess(kind: SsDeskKind, node: number): string {
    const c = this.code.get(node) ?? '';
    if (kind === 'isle') return 'nanyang-isle';
    if (kind === 'gate') { const opens = SS_GATES[c]?.opens; return opens && opens !== 'home' ? `${REGION_KEY[opens]}-gate` : 'nanyang-gate'; }
    const reg = SS_PORTS[c]?.region ?? this.regionOf.get(node) ?? '南洋';
    if (kind === 'village') return `${REGION_KEY[reg]}-village-${this.villageLook(node)[1]}`;
    return `${REGION_KEY[reg]}-${kind}`;
  }

  private supplyRow(p: Player): SsRow {
    const ship = this.ship(p), max = Math.max(0, Math.min(this.free(ship), Math.floor(p.cash / this.supplyPrice())));
    return { key: '補給', side: 'supply', img: -1, price: this.supplyPrice(), max, have: ship.supplies,
      about: '淡水和糧食。遇到風暴、觸礁這些海難時，先扣一份補給；船上沒有補給，就要丟貨了。宴請沿岸的村民也要用補給。',
      ...(max ? {} : { off: !this.free(ship) ? '貨倉滿了' : '錢不夠' }) };
  }

  private *humanTrade(p: Player, c: string): Flow {
    const ship = this.ship(p), name = SS_PORTS[c].name;
    let first = true;
    for (;;) {
      const rows: SsRow[] = [];
      for (const x of Object.keys(ship.cargo).filter(k => ship.cargo[k] > 0)) {
        const pr = this.sellPrice(c, x, p), own = this.forSale(c).includes(x);
        const keep = Math.min(ship.cargo[x], this.questBoxes(ship, x));
        const note = [keep ? `行會任務要 ${keep} 箱` : '', own ? (this.goods[c].includes(x) ? '本港特產，只收半價' : '本港也有賣，只收半價') : '', this.priceNote(c, x, p)].filter(Boolean).join('、');
        rows.push({ key: x, side: 'sell', img: SS_GOODS.indexOf(GOOD[x]), price: pr, max: pr ? ship.cargo[x] : 0, have: ship.cargo[x],
          avg: Math.round((ship.paid[x] ?? 0) / ship.cargo[x]), cls: GOOD[x].cls, about: SS_ABOUT[x], ...(note ? { note } : {}), ...(keep ? { keep } : {}) });
      }
      for (const x of this.forSale(c)) {
        const pr = this.buyPrice(c, x, p), k = this.canBuy(p, c, x), left = this.stockLeft(c, x);
        const extra = this.extras[c]?.includes(x), note = [extra ? `外地貨，加價 ${Math.round((this.markup[`${c}|${x}`] - 1) * 100)}%` : '', this.priceNote(c, x, p, 'buy')].filter(Boolean).join('、');
        const off = !left ? '賣完了，過幾天會補貨' : !this.free(ship) ? '貨倉滿了' : k ? '' : '錢不夠';
        rows.push({ key: x, side: 'buy', img: SS_GOODS.indexOf(GOOD[x]), price: pr, max: k, have: ship.cargo[x] ?? 0, cls: GOOD[x].cls, about: SS_ABOUT[x],
          stock: left, stockMax: this.stockMax(x), ...(extra ? { extra: true } : {}), ...(note ? { note } : {}), ...(off ? { off } : {}) });
      }
      rows.push(this.supplyRow(p));
      const ext = this.extras[c]?.length ? `，也代賣附近的${this.extras[c].join('、')}` : '';
      const say = this.tell(first ? `歡迎來到${name}港！本港出產${this.goods[c].join('、')}${ext}。船上的貨也可以賣給我們。` : '還要看看別的嗎？');
      first = false;
      const q = this.desk(p, 'port', `${name}港`, say, rows, [{ label: '離港', value: 0 }]);
      q.supplyBack = this.supplyBack();
      // every good with the port that makes it (the user 2026-12-08: 「清楚的看到每一種土特產是哪個港口的特產。這樣我才不至於
      // 像沒頭蒼蠅一樣四處找」) — what a quest in hand asks for first, marked
      const asked = (x: string) => this.questBoxes(ship, x);
      q.buys = SS_GOODS.filter(x => this.sellPrice(c, x.name, p) > 0).map(x => {
        const o = this.madeAt(x.name), n = asked(x.name);
        return { name: x.name, img: SS_GOODS.indexOf(x), price: this.sellPrice(c, x.name, p), cls: x.cls, from: SS_PORTS[o]?.name ?? '', sea: SS_PORTS[o]?.region ?? '',
          ...(o === c ? { own: true } : {}), ...(n ? { quest: n } : {}) };
      }).sort((a, b) => (b.quest ? 1 : 0) - (a.quest ? 1 : 0) || b.price / GOOD[b.name].price - a.price / GOOD[a.name].price);
      q.news = this.newsList();
      const a = (yield ask(q)) as SsDeskAnswer;
      if (!a || typeof a !== 'object') return;
      if ('buy' in a) { const k = this.canBuy(p, c, a.buy); if (k && a.n > 0) yield* this.buy(p, c, a.buy, Math.min(a.n, k)); }
      else if ('sell' in a) { const have = ship.cargo[a.sell] ?? 0; if (have && a.n > 0 && this.sellPrice(c, a.sell, p)) yield* this.sell(p, c, a.sell, Math.min(a.n, have)); }
      else if ('supply' in a) yield* this.supply(p, a.supply);
      else if ('unsupply' in a) yield* this.unsupply(p, a.unsupply);
      else if ('buyMany' in a) { for (const [x, n] of Object.entries(a.buyMany)) { const k = this.canBuy(p, c, x); if (k && n > 0 && this.forSale(c).includes(x)) yield* this.buy(p, c, x, Math.min(n, k)); } }
      else if ('sellMany' in a) { for (const [x, n] of Object.entries(a.sellMany)) { const have = ship.cargo[x] ?? 0; if (have && n > 0 && this.sellPrice(c, x, p)) yield* this.sell(p, c, x, Math.min(n, have)); } }
      // (全部賣出 leaves the boxes the quests in hand ask for — sold one by one they still can be)
      else if ('sellAll' in a) { for (const x of Object.keys(ship.cargo)) { const n = ship.cargo[x] - this.questBoxes(ship, x); if (n > 0 && this.sellPrice(c, x, p)) yield* this.sell(p, c, x, n); } }
      else return;
    }
  }

  // ---------------------------------------------------------------- computers (their judgement: core/shengshi-ai.ts)

  private *aiTrade(p: Player, c: string): Flow {
    for (const [x, n] of this.captain.sells(p, c)) { const k = Math.min(n, this.ship(p).cargo[x] ?? 0); if (k > 0 && this.sellPrice(c, x, p)) yield* this.sell(p, c, x, k); }
    for (const [x, n] of this.captain.buys(p, c)) { const k = Math.min(n, this.canBuy(p, c, x)); if (k > 0) yield* this.buy(p, c, x, k); }
  }
}

MAP_RULES[SEA_MAP] = g => new ShengshiSeaRules(g);
