/**
 * The rules engine core. Each routine follows a documented original routine (docs/rules, section noted),
 * in the original order. Subsystems live in ./modules and are called at the original moments.
 * Turn flow is a generator: it yields events for the screen and questions for human players.
 */
import { companyOf, facilityOf, landOf, nodeById, type Board, type BoardNode, type Company, type Facility, type Land } from './board';
import { CHARACTERS, playerName } from './characters';
import { addDays, addMonths, daysBetween, day as dayOf, lunarEve, lunarNewYearEve, month as monthOf, nextDay, weekday, type PackedDate } from './date';
import { ask, type Flow } from './flow';
import type { RtHooks } from './realtime';
import { Rng, daySeed } from './rng';
import { BlackMarket } from './modules/blackmarket';
import { Forks, type ForkWalk } from './modules/forks';
import { Cards } from './modules/cards';
import { Events } from './modules/events';
import { OBJ, Objects } from './modules/objects';
import { Places } from './modules/places';
import { Stocks } from './modules/stocks';
import { Tools, type ToolDef } from './modules/tools';
import { runWheel, WHEEL_AUTO_STOP, WheelKind } from './modules/wheel';
import { SmartAi } from './smart-ai';
import { Challenge, CHALLENGE_WIN, taskPool } from './challenge';
import { ChallengeAi } from './challenge-ai';
import { cardName } from './modules/cards';
import { playReward } from './rewards';
import { ledgerOf, observed, type Ledger } from './stats';
import { ruleOn } from './compat';
import { takeForcedRoll } from './forced-roll';
import {
  DAY_LIMITS, FUNDS, LAND_LIMIT_MONTHS, VICTORY_MULTIPLES,
  type CoopSide, type FacilityOff, type GameSettings, type Option, type Player, type TurnAnswer, type SettleAnswer, type SettleOpt,
} from './types';

export type { Flow } from './flow';

/** 大富翁城 (core/casino-rules.ts FINALE_MAP; not imported: it imports this module): no 協同作戰 there. */
const COOP_NO_MAP = 105;
/** 盛世起航 (core/shengshi-city.ts NANJING_MAP): none at sea either (every ship races home for itself). */
const COOP_NO_SEA = 112;
/** 協同作戰's 資金贈予: a computer gives when it keeps at least this much (× the 物價指數) and a tenth of its money. */
const RESCUE_KEEP = 5000;

/**
 * 大富豪模式 (docs/rules/17): a Game is one city of a World. The world shares one players array between its cities and
 * answers for what spans them (wealth, bankruptcy, travel squares, full hospitals and prisons, the bank operators).
 * A normal game has none of this: `world` is undefined and every rule runs as before.
 */
export interface WorldHooks {
  /** Total assets over every city and the nationwide market (02 §7.1 summed). */
  wealth(p: Player): number;
  /** 城市決戰 (the user 2026-11-07): only the original's cards and tools from now on (none of 大富豪模式's own). */
  originalOnly?(): boolean;
  /** 城市決戰: what the tolls and facility fees are multiplied by. */
  tollBoost?(): number;
  /** Bankruptcy in the world (17 §9): properties in every city, the end of the game. */
  bankrupt(p: Player, g: Game): Flow;
  /** A station / airport square stopped at (17 §3: passing does nothing); true when the player left the city. */
  travelSquare(g: Game, p: Player, left: number): Flow<boolean>;
  /** Hospital / prison full (8 places): moves the player to another city's; true when it did (17 §8). */
  overflow(g: Game, p: Player, place: 'hospital' | 'prison', days: number): Flow<boolean>;
  /** Players running a bank in some city (special financing, 02 §8.7, 17 §6). */
  bankOperators(): Player[];
  /** The game whose map a player is on (gods and bombs live in that city's objects). */
  cityOf(p: Player): Game | undefined;
  /** The nationwide stock market screen (17 §5). */
  humanMarket(p: Player, g: Game): Flow;
  /** Every city's engine, in world order. */
  allCities(): Game[];
  /**
   * 飛行卡 / 電車卡 (17 §3.5): the travel dialog with a free ticket from where the player stands; `dest` is the
   * computer's choice (undefined: ask the human). True when the player left.
   */
  travelCard(g: Game, p: Player, via: 'station' | 'airport', dest?: number): Flow<boolean>;
  /** The computer's destination for a travel card, or -1 to keep it. */
  aiCardTrip(g: Game, p: Player, via: 'station' | 'airport'): number;
  /** 遣返卡: the computer's target among the rivals it sees (-1 none). */
  aiDeport(g: Game, p: Player, seen: Player[], hostile: number): number;
  /** 遣返卡: `victim` flies to a random other city (17 §3.5); `by` used the card. */
  deport(g: Game, victim: Player, by: Player): Flow<boolean>;
  /** 獨裁卡: who would be sent away, the sending, the computer's wish. */
  dictateVictims(g: Game, p: Player): Player[];
  dictate(g: Game, p: Player): Flow;
  aiDictate(g: Game, p: Player): boolean;
  /** 召集卡: the rivals elsewhere who can be summoned, the summoning, the computer's wish. */
  summonable(g: Game, p: Player): Player[];
  summon(g: Game, p: Player): Flow;
  aiSummon(g: Game, p: Player): boolean;
  /** 通緝卡: the twelve faces (who can be chosen), the arrest, the computer's target (-1 none). */
  wantedOptions(p: Player): Option[];
  wanted(g: Game, p: Player, q: Player): Flow;
  aiWanted(g: Game, p: Player): number;
  /** 通緝卡 is one per city (17 §3.5): a copy bought here / used by p; `syncWanted` sets each city's pool. */
  wantedTaken(g: Game, p: Player): void;
  wantedUsed(p: Player): void;
  syncWanted(): void;
  /** 洲際飛彈 (17 §3.6): the cities and another city's lots to choose from, the strike there, the computer's target. */
  icbmCities(p: Player): Option[];
  icbmTargets(p: Player, city: number): Option[];
  icbm(g: Game, p: Player, city: number, ref: number): Flow;
  /** The road squares of a city (洲際飛彈 picks one on that city's map). */
  cityRoadNodes(city: number): number[];
  aiIcbm(p: Player): number;
  /** 時空機 (17 §3.6): the cities to cross to, the crossing, the computer's city (-1 none). */
  spaceTimeCities(p: Player): Option[];
  spaceTime(g: Game, p: Player, city: number, by?: Player): Flow;
  /** 時空機: the object lying on `node` of g to a random free square of `city`; false when it cannot go there. */
  spaceTimeObject(g: Game, p: Player, node: number, city: number): Flow<boolean>;
  aiSpaceTime(g: Game, p: Player): number;
  /** 城市霸主 (17 §3.8): released the same day instead of a stay in this city's hospital / prison; true when so. */
  overlordRelease(g: Game, p: Player, place: 'hospital' | 'prison'): Flow<boolean>;
  /** The cities a player is 霸主 of (「東京霸主」…). */
  overlordTitles(p: Player): string[];
  /** Hotel income multiplier of a city (沖繩's resort bonus, 17 §2.4; 1 elsewhere). */
  resort(g: Game): number;
  /** A computer aiming at a travel square with the remote dice; true when it used it. */
  aiAim(g: Game, p: Player): Flow<boolean>;
}
export interface WorldLink { index: number; hooks: WorldHooks; players: Player[] }

/**
 * A map's own rules in place of some of the original's (大富翁城, docs/rules/19, core/casino-rules.ts): its finale
 * city in 大富豪模式 (the world link) or the map played in a normal game. Every other map has none.
 */
/** What blew a player up (Game.sendTo; MapRules.sendTo). */
export type BlastBy = 'mine' | 'bomb' | 'missile' | 'nuke';

export interface MapRules {
  /** The five facility types' names here (長安's 博戲坊 … 集賢院); the original's when missing. */
  readonly facilityNames?: string[];
  /** A stop on a large plot handled by the map (the casinos: buy, build, visit); true when handled. */
  landOnFacility?(g: Game, p: Player, f: Facility): Flow<boolean>;
  /** The facility type an effect builds on an empty plot here (a card or tool: no choice), for 大富翁城's halls. */
  facilityType?(f: Facility): number;
  /** A facility's top level here when not FACILITY_MAX_LEVEL's (重慶's 麻將館 / 火鍋店 on the original's one-floor types). */
  facilityTop?(f: Facility): number | undefined;
  /**
   * A human's free building on an empty large plot of this map (機器工人, 超級工人, 天使卡, 魔法屋): its own picker
   * (歌舞伎町's five shops, 大富翁城's halls), as the original asks for the facility type there (05 §3.8,
   * fcn_0040b110 → fcn_00440aac). A cancel gives the map's default (`facilityType`).
   */
  pickFacilityType?(g: Game, p: Player, f: Facility): Flow<number>;
  /** 改建卡 on a facility here: the new type (-1 cancelled), the level kept. */
  rebuildFacility?(g: Game, p: Player, f: Facility, human: boolean): Flow<number>;
  /** News / fate entries that do not happen here (skipped like a failed precondition); cards not on sale here. */
  finaleDeny?(kind: 'news' | 'fate' | 'cards', id: number): boolean;
  /** Cards a news or fate event never hands out here (盛世起航 · 南京城: 均富卡, 均貧卡 — the user 2026-12-04). */
  readonly noGiftCards?: readonly number[];
  /** After the day's settlement of a normal game (the world calls its own). */
  daily?(g: Game): void;
  /** The bank counter is closed (no loans: 大富翁城's finale plays in chips); the ATM stays open. */
  readonly noLoans?: boolean;
  /**
   * 大富翁城 (both modes, the user 2026-11-03): chips are all there is — no deposits, ATM, loans or interest; whatever
   * pays a deposit pays the cash, and below one chip a player is out.
   */
  readonly chipsOnly?: boolean;
  /** 大富翁城 重做 (docs/rules/19 §15): chips, but the deposits stay (the locked reserve and the public pool). */
  readonly keepDeposit?: boolean;
  /** No 黑市 at all here — no trading, no monthly restock or its notices (大富翁城, the user 2026-11-26). */
  readonly noBlackMarket?: boolean;
  /** The 15th's 「上市公司分紅」 table is not shown (盛世起航 with every ship at sea: nobody trades shares out there); what is due is still paid. */
  readonly quietDividends?: boolean;
  /**
   * The first of the month's bank report is not shown (盛世起航 at sea, the user 2026-12-08: 「為什麼每個月這個排行榜它其他的玩家都是零呢？…
   * 把排行榜去掉吧，我感覺沒啥意義」 — a computer's ship carries all its money aboard, so every deposit but the player's own read 0):
   * the 10% is still paid, a player with a deposit is told in a line.
   */
  readonly quietMonth?: boolean;
  /** No 物價指數 here: it stays 1 (盛世起航 at sea, the user 2026-12-08: 「整個地圖 沒有物價指數，把物價指數去掉」) and is not shown. */
  readonly noPriceIndex?: boolean;
  /** A bankrupt player's halls stay built and ownerless — whoever lands there may buy one — nothing auctioned (大富翁城, the user 2026-11-26). */
  readonly bankruptClears?: boolean;
  /**
   * A player short of `need` for a payment, the cash and the deposit already gone: what the map itself does about it
   * before bankruptcy (盛世起航 at sea: with cargo aboard the ship owes it — its cash below zero — until the next port,
   * where the cargo is sold), the part of `need` it covers — undefined: not this map's business here, the game's
   * usual ways apply.
   */
  raise?(g: Game, p: Player, need: number): Flow<number | undefined>;
  /** This player's cash may stay below zero for now (盛世起航 at sea: in debt until the next port): no bankruptcy yet. */
  inDebt?(g: Game, p: Player): boolean;
  /** Just before a player goes bankrupt (大富翁城: the deposit left is shared out to the others, docs/rules/19 §15). */
  beforeBankrupt?(g: Game, p: Player): void;
  /** A plot's worth in the total assets here (大富翁城's halls: plot + build + token upgrades). */
  facilityWorth?(f: Facility): number;
  /** Gods and objects that may appear here (大富翁城: no 天使 / 小惡魔 / 土地公 / 死神). */
  godAllowed?(type: number): boolean;
  /** Days a god stays here (undefined: the original's). */
  godDays?(type: number): number | undefined;
  /** Gods here have none of their original effects (luck values, attach effects): only the map's own. */
  readonly godsCasinoOnly?: boolean;
  /** What a god does here, said when it attaches (「：必勝」). */
  godNote?(type: number): string;
  /**
   * The cards and tools reworked for this map (大富翁城, docs/rules/19 §3.6): 購地卡 at the hall's worth, 惡魔卡 on all
   * of one owner's halls, 查稅卡 only on hall owners, 漲價卡 on one's own hall; 免費卡 / 嫁禍卡 at the tables.
   */
  readonly casinoItems?: boolean;
  /** Damage of a blast here (飛彈 / 核子飛彈 / 洲際飛彈) on a large plot: Game.damageProperty's mode. */
  blastMode?(nuke: boolean): 0 | 1 | 2;
  /** 工程車 here: Game.damageProperty's mode on the building it stops on. */
  readonly constructionMode?: 0 | 1 | 2;
  /** 機器工人 / 超級工人 here: free levels after the first (undefined: the original's). */
  workerExtra?(tool: number): number;
  /** A stop on any square, before the original's handling (大富翁城's finale: road tax, chip coupons); true when handled. */
  landSquare?(g: Game, p: Player, n: BoardNode): Flow<boolean>;
  /** The computer's remote dice here (the die value, null none); undefined: the original's judgement. */
  aiRemoteDice?(g: Game, p: Player, nodes: number[]): number | null | undefined;

  // ---- 盛世起航 (core/shengshi-voyage.ts): in 南京城 a computer saves for its ship, whatever its level (the user 2026-12-06).
  /** A computer's ATM visit — or, `counter`, its stop at the bank's counter (loans) — handled here (true). */
  aiAtm?(g: Game, p: Player, counter?: boolean): boolean;
  /** The map's own bank for this player, stopped on or passed by (盛世起航 at sea: its 錢莊, core/shengshi.ts). True: done, the usual machine is not shown. */
  bankVisit?(g: Game, p: Player): Flow<boolean>;
  /** The only cards and tools this player's shops sell — and its computers buy (盛世起航 at sea: what works at sea). Undefined: all as ever. */
  shopOnly?(g: Game, p: Player): { cards: readonly number[]; tools: readonly number[]; /** a tool's own price there (else the original's) */ prices?: Readonly<Record<number, number>> } | undefined;
  /**
   * 盛世起航: a blast (a missile …) set off by p stays on p's half of the board — `node` says which squares are in it,
   * `plots` whether lots and facilities can be hit (none at sea). Also where p may put a mine, a time bomb, a missile.
   */
  blastZone?(g: Game, p: Player): { node(n: BoardNode): boolean; plots: boolean; /** the squares p may aim at or lay on (at sea: not under the clouds); `node` when absent */ aim?(n: BoardNode): boolean; /** a 傳送機 may set player q down here (at sea: an open sea, not the last lane home) */ berth?(n: BoardNode, q: Player): boolean } | undefined;
  /**
   * The map's own effect of one of the original's cards (盛世起航 at sea: 紅卡 / 黑卡 move the ports' prices, there is no
   * stock market there): undefined — the original's. `aiCardEffect`: whether a computer plays it now (undefined: the
   * original's judgement). `cardText`: what the card screen says it does there.
   */
  cardEffect?(g: Game, p: Player, id: number, human: boolean): Flow<boolean> | undefined;
  aiCardEffect?(g: Game, p: Player, id: number): boolean | undefined;
  cardText?(g: Game, p: Player, id: number): string | undefined;
  /** More lines about a player for the map's info box, under the name (盛世起航 at sea: the ship — money, 聲望, the hold, its levels). */
  playerNote?(g: Game, p: Player): string[];
  /** What a square is, for the map's info box: its name, then what it does (盛世起航 at sea: every pad of the chart). Undefined: the map's usual words. */
  squareNote?(g: Game, n: BoardNode): string[] | undefined;
  /** A player was turned round (轉向卡): the map's own course follows (盛世起航 at sea: the ship sails back). */
  turned?(g: Game, q: Player): void;
  /** Before a player moves off, however the steps are found (the dice, a 遙控骰子, a 烏龜卡): 盛世起航 at sea asks the course at a station. */
  course?(g: Game, p: Player): Flow;
  /**
   * The map's own way of a player being sent to the hospital / the prison (盛世起航 at sea: nobody is carried off a
   * ship — a mine, a time bomb, a missile (`by`) cost cargo instead). True: done, nobody is sent.
   */
  sendTo?(g: Game, p: Player, place: 'hospital' | 'prison', days: number, by?: BlastBy): Flow<boolean>;
  /** A computer's share trading of this turn handled here (true). */
  aiShares?(g: Game, p: Player): Flow<boolean>;
  /** A computer's answer to buying or building for `cost` (undefined: its own judgement). */
  aiSpend?(g: Game, p: Player, cost: number, kind: 'buy' | 'build'): boolean | undefined;
  /** No day limit and no money target here, whatever the game was set to (the voyage ends when a ship is home). */
  readonly endless?: boolean;
  /** No 挑戰模式 here whatever the game's settings ask (盛世起航, the user 2026-12-07: 「挑戰模式也關閉」). */
  readonly noTasks?: boolean;

  // ---- 歌舞伎町 (docs/rules/21, core/kabukicho.ts): every hook below is absent on every other map.
  /** Before the dice: true when the player sits this turn out (a shop owner's 「處理事務中」). */
  turnHold?(g: Game, p: Player): Flow<boolean>;
  /** After each step's own handling: the steps left (0 stops the walk). 黑幫's possession and the prison square. */
  step?(g: Game, p: Player, left: number): Flow<number>;
  /** After Game.sendTo moved (or kept) a player in the hospital / prison. */
  afterSend?(g: Game, p: Player, place: 'hospital' | 'prison'): Flow;
  /** The map's own news / fate decks: true when handled (the original decks are not read). */
  news?(g: Game, p: Player): Flow<boolean>;
  fate?(g: Game, p: Player): Flow<boolean>;
  /** The dice of this turn (the exclusive dice tools); undefined: the original's roll. */
  rollDice?(g: Game, p: Player): Flow<number[] | undefined>;
  /**
   * 盛世起航 · 航海圖 (core/shengshi.ts): player p's next square from `at` (came from `from`), any square, before the
   * original's rule — the ship follows the lane to the port it chose and turns back at a closed gate. undefined: the original's.
   */
  steer?(g: Game, p: number, at: number, from: number): number | undefined;
  /** What else a player owns here, in the total assets (盛世起航: the goods aboard at what they cost, the supplies). */
  extraWorth?(p: Player): number;
  /** 盛世起航: whether the human's turn offers the sail's 全速前進 switch, and what the answer said (`full`). */
  fullSpeedOffered?(g: Game, p: Player): boolean;
  turnAnswered?(g: Game, p: Player, a: TurnAnswer | undefined): void;
  /** 盛世起航's chart: the 目的港 set at the turn menu ('' : off). */
  turnNav?(g: Game, p: Player, to: string): Flow;
  /** 盛世起航 · 航海圖: the square a player first lands on (all ships leave 南京); undefined: a random one as ever. */
  startNode?(g: Game, p: Player): number | undefined;
  /** Player p's next node out of fork `at` (after the original's draw gave `next`): a possessed computer avoids the prison. */
  walkNext?(g: Game, p: number, at: number, from: number, next: number): number;
  /** The map's own tools (ids above the original's): definitions, use, the computer's use before the original's. */
  readonly extraTools?: readonly ToolDef[];
  useTool?(g: Game, p: Player, tool: number, param?: number): Flow<boolean>;
  aiTools?(g: Game, p: Player): Flow<boolean>;
  /** A facility type of this map that is a hotel too (歌舞伎町's 情人酒店 13): guests stay as in the original's 旅館. */
  readonly hotelType?: number;
  /** What a staying player is said to be doing instead of 住宿中 (歌舞伎町: a child taken to the amusement park, §3). */
  stayLabel?(g: Game, p: Player): string | undefined;
  /** What a vanished player is said to be doing instead of 消失中 (激情歲月, docs/rules/24 §6: 下鄉中 / 下放中). */
  vanishLabel?(g: Game, p: Player): string | undefined;
  /** A company's own name for its fee (清明上河's 官窯: 瓷器錢). */
  companyFeeName?(c: { name: string }): string | undefined;
  /** A company that ships its visitors off after its fee (清明上河's 汴河漕運): the fee's name and the trip; `boss`: its 董事長's own stop. */
  companyShip?(g: Game, p: Player, c: { name: string }): { fee: string; go: () => Flow; boss: () => Flow } | undefined;
  /**
   * The bubble when a god changes a payment (歌舞伎町, docs/rules/21 §2: the reason first, 「大財神附身，消費免付！」);
   * without it the original's 「…免付！」 / 「…改為N元」.
   */
  godFeeText?(g: Game, p: Player, fee: string, total: number, amount: number): string;
  /** This map's own cards, outside the pool (歌舞伎町's 37 保鑣卡, 38 暴走卡): they can be held. */
  readonly ownCards?: readonly number[];
  /** Plays one of `ownCards` that is not passive (暴走卡); false: nothing happened, the card is kept. */
  playCard?(g: Game, p: Player, id: number, human: boolean): Flow<boolean>;
  /** Whether a computer plays one of `ownCards` now. */
  aiPlayCard?(g: Game, p: Player, id: number): boolean;
  /** After a player's turn: true when they take one more whole turn now (暴走卡; no day passes between). */
  extraTurn?(g: Game, p: Player): boolean;
  /** A factor on a street toll (news of the day). */
  tollFactor?(g: Game, land: Land): number;
  /** Someone was moved by a 傳送機 (no landing; the map may still react, the prison square). */
  teleported?(g: Game, q: Player): Flow;
  /** A player set down elsewhere by a 傳送機, their own or another's (盛世起航 at sea: the ship's course is gone). */
  moved?(g: Game, q: Player): void;
  /** 盛世起航 at sea: the roaming ships a 傳送機 of p's may pick up (the square each is on), where one may be set down, and the move. */
  drifters?(g: Game, p: Player): { id: number; node: number; label: string }[];
  drifterBerth?(g: Game, id: number, node: number): boolean;
  drifterMove?(g: Game, id: number, node: number): void;
  /**
   * 黑幫 works like a god (docs/rules/21 §4.1): `possessed` counts it as one (the magic house's 「有神附身者」), 送神符
   * sends it away (`sendAway`), 請神符 can call it (`invite`, with the computer's choice `aiInvite` / `aiSendAway`).
   */
  possessed?(p: Player): boolean;
  sendAway?(g: Game, p: Player): Flow<boolean>;
  invite?(g: Game, p: Player, node?: number): Flow<boolean>;
  aiInvite?(g: Game, p: Player): number | null;
  aiSendAway?(g: Game, p: Player): boolean;
  /** Where a random drop may fall (清明上河: players never on 梁山, gods only in the city): `what` 0 a player, else the object type. */
  dropAllowed?(n: BoardNode, what: number): boolean;
  /** A company whose fee the map does away with (清明上河's 汴河漕運: its 董事長's due is the boat instead). */
  companyFeeOff?(g: Game, c: Company): boolean;
  /** A lot (ref: 2000 + land, 4000 + facility) carrying the map's flag on the board now (清明上河's 梁山旗). */
  lotFlag?(ref: number): boolean;
  /**
   * Whether a rival's built plot is the map's own to handle (landOnFacility): false leaves it the original's hotel, shop or
   * petrol station for the computers' sums (SmartAi.facilityFee). Not given: every plot is the map's own.
   */
  ownPlot?(f: Facility): boolean;
  /** A computer's facility type on an empty large plot here (清明上河's 漕運處); undefined: as on any map. */
  aiFacilityType?(g: Game, p: Player, f: Facility): number | undefined;
  // ---- 清明上河's 梁山令 (docs/rules/35, core/qingming-ling.ts): absent on every other map.
  /** A building that cannot be damaged now (徐寧 / 黃信 / 湯隆: 30 days 拆不掉、炸不掉): Game.damageProperty leaves it. */
  guardPlot?(g: Game, ref: number): boolean;
  /** Who collects a lot's toll now instead of its owner (穆弘 / 侯健, 7 days): a player id; undefined the owner. */
  tollPayee?(g: Game, land: Land): number | undefined;
  /** No card another player plays works on q now (宋萬's 守寨): the cards leave q and q's plots out of their targets. */
  cardShield?(g: Game, q: Player): boolean;
  /**
   * 盛世起航 (core/shengshi-voyage.ts): player p is on the other half of the game now (at sea while a city player acts,
   * or the other way round) — off the road for whoever acts, and not among the "everyone" of news, fate and cards.
   */
  elsewhere?(g: Game, p: Player): boolean;
  /**
   * 盛世起航: player p has left the map's markets for good (at sea) — no stocks, no 黑市, and a computer plays no card
   * or tool of the original's before its dice.
   */
  marketsOff?(g: Game, p: Player): boolean;
  /** A computer at a company's building: how many shares it subscribes, at most `max` (it may move deposit into cash for them); undefined: the usual reckoning. */
  aiSubscribe?(g: Game, p: Player, c: Company, max: number, unit: number): number | undefined;
  /** Squares nothing is ever dropped on at random (players, gods, chests …): 盛世起航 keeps them all in 南京城. */
  dropZone?(n: BoardNode): boolean;
  /** The map's own state in a saved game. */
  saveState?(): unknown;
  loadState?(s: unknown): void;
}
/** Map rules of normal games by map id, registered by the map's module (core/casino-rules.ts: 105 大富翁城). */
export const MAP_RULES: Record<number, (g: Game) => MapRules> = {};
/** Rules by name, for official maps in the editor's format (GameSettings.ruleSet): 'changan' (core/changan.ts). */
export const RULE_SETS: Record<string, (g: Game) => MapRules> = {};
/** 自建地圖's own large-plot buildings (GameSettings.plots): core/plots.ts puts its rules here (the import runs one way). */
export const PLOT_RULES: { make?: (g: Game, kinds: number[]) => MapRules } = {};

/**
 * Data of the `month-report` fx (fcn_00439bfa, docs/rules/09 §7.12): one row per living player in id order with
 * the deposit and interest as shown (before the interest is added; `interest` 0 and `loan` set for 貸款中) and the
 * deposit after; `unlucky` / `champion` index those rows (−1 = no 悲情人物), with the figures the stats board shows.
 * `animation` is RICH4.CFG +1: off, the original skips the first line and both awards.
 */
export interface MonthReport {
  rows: { p: number; character: number; bank: number; loan: boolean; interest: number; after: number }[];
  unlucky: number;
  champion: number;
  animation: boolean;
  unluckyStats: { loss: number; gain: number; badDays: number } | null;
  championStats: { cash: number; bank: number; wealth: number } | null;
}

/** Original 0x80 counter convention (docs/rules/01 §3.2): N days left; 0x80 = expires at the next turn start. */
export function tick(counter: number): number {
  if (counter === 0 || counter === 0x80) return 0;
  const left = (counter & 0x7f) - 1;
  return left <= 0 ? 0x80 : left;
}

/** Facility level caps by type (ref_00474940). */
/**
 * The remake's hotel rules (the user 2026-10-18; docs/rules/02 §4.3, 06 §5.5): a hotel stay takes 免費卡 / 嫁禍卡 like
 * the other facility fees (framed, the other player stays), and 土地公 takes a hotel only at check-out. `on: false`
 * plays the original (the golden test proves that everything else is unchanged).
 */
export const REMAKE_HOTEL = { on: true };

/**
 * The card pool doesn't wrap below 0 (the user 2026-10-18; docs/rules/04 §2.1): the original keeps each card's copies in
 * a byte, so a card handed out when none is left wraps to 255 and then fills the whole 128-slot draw pool (every
 * shelf and draw became 均富卡). `on: false` plays the original's byte (the golden test checks it).
 */
export const REMAKE_CARD_POOL = { on: true };

/**
 * The construction company's free floors on the remake's terms (the user 2026-10-18; docs/rules/02 §5): own large plots
 * can be picked too — an empty one is built first (the facility-type picker, as for 機器工人) — on every map, each type
 * up to its own top, with fireworks whenever the floors top a property out. `on: false` plays the remake's earlier
 * rule (own lots and built facilities of the original types only; fireworks only when the first floor tops it out);
 * the golden test proves that nothing else changed.
 */
export const REMAKE_FREE_BUILD = { on: true };
/**
 * 嫁禍卡 passed on (the user 2026-11-24): the one framed for a punishment (hospital, prison …) may use their own 免罪卡 or
 * 嫁禍卡 in turn, until someone has neither (cards.ts pardonOrFrame). Off: the original — the one framed just takes it.
 */
export const REMAKE_FRAME_CHAIN = { on: true };
/**
 * A hotel's guests hurt by the missile / nuke that hits the hotel, as anyone on the road there (the user 2026-11-24:
 * 「旅館有人在裡面住宿被核子飛彈炸平了，在旅館住宿的人應該被送到醫院才對」). Off: the original — they only check out.
 */
export const REMAKE_HOTEL_BLAST = { on: true };

/**
 * The walk out of the hospital / prison as in the original (GitHub issue #2, 2026-10-22; docs/rules/06 §9.3.1): the one
 * released at the turn start first steps onto the door square, which is resolved (a mine there sends them back), and
 * only then plays the turn. `on: false` is a test hook only: the remake's earlier release (out on the square at the
 * turn start, nothing resolved there), with which the golden test proves that nothing else changed.
 */
export const DOOR_STEP = { on: true };
/** Test hook (regional-golden.test.ts): the holiday gift cards (holidayGift, 2026-11-03) off, as every game before them. */
export const HOLIDAY_GIFT = { on: true };

export const FACILITY_MAX_LEVEL = [1, 5, 5, 1, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5]; // + 5..9 大富翁城's halls (docs/rules/19), 10..13 歌舞伎町's shops (21), 14 激情歲月's 宣傳站 (24), not in the original
/** Walking/scooter/car/construction speed in px per frame (0x4749d8), used for animation length. */
export const SPEED = [8, 12, 16, 8];
/** 派對模式's 乞丐 (Game.beggarRule, the user 2026-11-08): what a beggar asks of each player met, and the cash to come back. */
export const BEG = 2000, REVIVE = 50000;
/** 派對模式's 投票結算 「10 天後」 (issue #147): how many game days on the game ends. */
export const SETTLE_DAYS = 10;
/** The 'orders' answer's 投票結算 (a plain list of orders: none). */
export function settleOf(a: unknown): SettleAnswer | null {
  if (!a || typeof a !== 'object' || Array.isArray(a)) return null;
  const o = a as Partial<SettleAnswer>;
  return (o.settle === 'now' || o.settle === 'days') && Array.isArray(o.orders) ? o as SettleAnswer : null;
}
/** What a beggar gets on someone's land instead of paying: 100 on an empty lot up to 1,000 at level 5, at random. */
export const ALMS = [100, 1000];

/**
 * 派對模式's 換地圖 with the money kept (the user 2026-11-04): a player's cash and deposits less the loan go to the new map;
 * lots, shares, cards and tools belong to the old one. Whoever has less than a tenth of the fund (bankrupt too) starts
 * with that tenth, in the bank.
 */
export function keptMoney(p: Pick<Player, 'cash' | 'bank' | 'loan'>, fund: number): { cash: number; bank: number } {
  const net = Math.max(p.cash + p.bank - p.loan, Math.trunc(fund / 10));
  const cash = Math.min(Math.max(p.cash, 0), net);
  return { cash, bank: net - cash };
}

/**
 * 遊戲節奏 (the user 2026-11-23: 「很多玩家說一局太短」; the rules his: 「慢節奏：物價指數用初始資金×2；可以有破產資產清算
 * ……快節奏：物價指數用初始資金×0.5，房價地價×1.2」, docs/rules/36): 慢節奏 / 原版 / 快節奏.
 *   `index`     the 物價指數 is the average wealth ÷ (the fund × index), only ever rising as ever (原版 1)
 *   `liquidate` short of money, everything is sold first (Game.paceLiquidate): the lots and facilities to the bank at
 *               LIQUIDATE_RENT × their toll (3: the user 2026-11-23 「把清算提高到3倍再試試」, 2 before), the shares at the market price, all into the deposit; bankrupt only if still short
 *   `toll`      the street tolls and the big plots' fees × this (慢 0.6: the user 2026-11-23 「能提高一倍的遊戲時長就可以了」 —
 *               the index and the 3 × liquidation alone made 1.54 ×, this brings it to about 2 ×; docs/rules/36 §4)
 *   `price`     the lots' and facilities' prices and their building costs × this (the map's figures, rounded to 10:
 *               what one pays, and so what they are worth in one's assets; the tolls as ever)
 */
/** 慢節奏's 資產清算: a lot or facility sells to the bank for this many times its toll (× the index). */
export const LIQUIDATE_RENT = 3;
export const PACE: readonly { index: number; liquidate: boolean; price: number; toll: number }[] = [
  { index: 2, liquidate: true, price: 1, toll: 0.6 },
  { index: 1, liquidate: false, price: 1, toll: 1 },
  { index: 0.5, liquidate: false, price: 1.2, toll: 1 },
];
export { PACE_NAMES } from './types';

/** The 遊戲節奏 a game plays at: settings.pace, but 原版 in 大富豪模式, 挑戰模式, and a 派對 room with an older phone (compat 'pace'). */
export function paceOf(s: GameSettings, world = false): 0 | 1 | 2 {
  if (world || s.challenge || (s.pace !== 0 && s.pace !== 2) || !ruleOn(s.level, 'pace')) return 1;
  return s.pace;
}

/** 快節奏's prices on the board (a new game's own copy of the map; a save keeps the board as it is, so never twice). */
export function paceBoard(b: Board, pace: 0 | 1 | 2): void {
  const k = PACE[pace].price;
  if (k === 1) return;
  const r = (x: number) => Math.round((x * k) / 10) * 10;
  for (const l of b.lands) { l.price = r(l.price); l.perLevel = r(l.perLevel); }
  for (const f of b.facilities) { f.price = r(f.price); if (f.fees.length) f.fees[0] = r(f.fees[0]); }
}

export class Game {
  readonly settings: GameSettings;
  readonly board: Board;
  readonly players: Player[];
  readonly rng: Rng;
  /**
   * Mixed into the random streams' seeds after a save is loaded (issue #5: reloading a save rolled exactly the same
   * dice every time — the original reseeds from the clock on loading, rich4_save_files.asm). 0 in a fresh game, so
   * new games, replays and the golden tests are unchanged; kept in the save.
   */
  rngSalt = 0;
  /** The seed the day's random streams derive from: the game seed, salted after a load. */
  rollSeed(): number { return (this.settings.seed ^ this.rngSalt) >>> 0; }
  readonly fund: number;
  readonly stocks: Stocks;
  readonly cards: Cards;
  readonly tools: Tools;
  readonly objects: Objects;
  readonly events: Events;
  readonly places: Places;
  /** 黑市: the remake's addition replacing the trade board (docs/rules/10). */
  readonly blackMarket: BlackMarket;
  /** 岔路箭頭: the remake's arrows at forks and crossroads (docs/rules/14). */
  readonly forks: Forks;
  /** The smarter computer (core/smart-ai.ts): 派對模式, and a normal game's 中級 / 困難 (`aiLevel`). */
  readonly smart: SmartAi;
  date: PackedDate;
  daysElapsed = 0;
  monthsElapsed = 0;
  priceIndex = 1;
  /** 遊戲節奏 (settings.pace, docs/rules/36): 0 慢節奏, 1 原版, 2 快節奏 — the one in force (paceOf). */
  readonly pace: 0 | 1 | 2;
  /** Current actor: players 0..n-1, NPCs npcBase..npcBase+3, the robot doll dollId (4..7 and 8 with up to 4 players). */
  current = 0;
  /** Sum of the dice thrown this turn (ref_0048bafc), used by gas stations and some companies. */
  diceTotal = 0;
  lotteryPool = 0;
  /**
   * RICH4.CFG +1 「動畫過程」 (07 §6): when off, nobody plays the mini games and everyone takes the automatic
   * points (06 §7.1). The player's preference, set by the screen; not part of a save.
   */
  animation = true;
  /** `side`: 協同作戰 (coop) — the side that won. */
  over: { winner: number; code: number; side?: CoopSide } | null = null;
  /** 派對模式's 投票結算 「10 天後」 (issue #147): the day (daysElapsed) the game ends on; 0 none. Saved. */
  settleDay = 0;
  readonly daysLimit: number;
  readonly victoryTarget: number;

  /** 大富豪模式: this city's index and the world (docs/rules/17); undefined in a normal game. */
  readonly world?: { index: number; hooks: WorldHooks };
  /** The map's own rules (大富翁城, docs/rules/19): the world link's, or a normal game's from MAP_RULES; else none. */
  readonly rules?: MapRules;

  constructor(settings: GameSettings, board: Board, link?: WorldLink) {
    this.settings = settings;
    if (link) this.world = { index: link.index, hooks: link.hooks };
    this.board = structuredClone(board);
    this.pace = paceOf(settings, !!link);
    if (this.pace !== 1) paceBoard(this.board, this.pace);
    this.rng = new Rng(settings.seed);
    this.fund = FUNDS[settings.fundIndex];
    this.date = settings.startDate;
    this.daysLimit = DAY_LIMITS[settings.daysLimitIndex];
    this.victoryTarget = VICTORY_MULTIPLES[settings.victoryIndex] * this.fund;
    // New game (docs/rules/01 §2.3): humans split the fund in half, computers by their cash ratio.
    this.players = link ? link.players : settings.players.map((s, id): Player => {
      const ch = CHARACTERS[s.character];
      const cash = s.keep ? s.keep.cash : s.human ? Math.trunc(this.fund / 2) : Math.trunc((ch.cashRatio * this.fund) / 100);
      return {
        id, character: s.character, human: s.human, whoPlays: 0, autopilot: false, bankrupt: false, placed: false,
        node: 0, lastNode: 0, dir: 0, traffic: settings.traffic, dice: settings.traffic + 1,
        cash, bank: s.keep ? s.keep.bank : this.fund - cash, loan: 0, specialFinance: 0, loanDue: 0, points: 0,
        hotel: 0, vanish: 0, prison: 0, hospital: 0, sleep: 0, sleepwalk: 0, stay: 0, turtle: 0,
        bankRefused: 0, noLoan: 0, allyDays: 0, insurance: 0, god: 0, bomb: 0, ally: 0,
        hostility: new Array(Math.max(4, settings.players.length)).fill(0), monthLoss: 0, monthGain: 0, monthBadDays: 0,
        luckBad: 0, luckMoney: 0, luckFate: 0, facility: 0,
        savedTraffic: 0, savedDice: 0, sleepTraffic: 0, sleepDice: 0,
        tools: new Array(15).fill(0), cards: [],
        ...(s.nick ? { nick: s.nick } : {}),
      };
    });
    this.stocks = new Stocks(this);
    this.cards = new Cards(this);
    this.tools = new Tools(this);
    this.objects = new Objects(this);
    this.events = new Events(this);
    this.places = new Places(this);
    this.blackMarket = new BlackMarket(this);
    this.forks = new Forks(this);
    this.smart = new SmartAi(this);
    this.cards.init();
    this.tools.init();
    this.places.init();
    this.stocks.init();
    this.events.init();
    this.objects.init();
    this.blackMarket.init();
    this.forks.init();
    // 大富翁城 (docs/rules/19): its finale city gets the world link's rules, a normal game on it the map's own.
    this.rules = link ? (link.hooks as unknown as MapRules) : MAP_RULES[settings.mapId]?.(this) ?? (settings.ruleSet ? RULE_SETS[settings.ruleSet]?.(this) : undefined)
      ?? (settings.plots?.length && ruleOn(settings.level, 'plot-kinds') ? PLOT_RULES.make?.(this, settings.plots) : undefined);
    this.objects.rezone();   // (盛世起航: the gods and the gift box drawn above belong on 南京城's squares, not the sea's)
    this.foldChips();
    if (!link) {
      this.challengeTracker = new Challenge(this, settings.challenge ? undefined : taskPool(settings.mapId));
      if (settings.challenge) this.challengeAi = new ChallengeAi(this, this.challengeTracker);
      // 每月任務 (core/monthly.ts, docs/rules/27): on unless the new game turned it off.
      if (settings.challenge && settings.challengeMonthly !== false) this.challengeTracker.startMonthly();
      // A normal game's 挑戰模式 (docs/rules/30): 搶先 task cards and 獎勵卡; the smarter computers go for the cards too.
      else if (!settings.challenge && settings.monthTasks && !this.rules?.chipsOnly && !this.rules?.noTasks) { // 大富翁城: none (the user 2026-11-03)
        this.challengeTracker.startMonthly(settings.monthTasks);
        this.challengeAi = new ChallengeAi(this, this.challengeTracker, []);
      }
    }
  }

  // ---------------------------------------------------------------- helpers for the modules

  node(id: number): BoardNode { return nodeById(this.board, id); }
  /**
   * The original map slot whose map-specific tables apply (prison fates, their pictures and voices, holiday music).
   * A remake map (id 8..999, e.g. 東京 = 100) is built on an original slot (its records' map_id); workshop maps
   * (id ≥ 1000) keep their own id, which matches no slot.
   */
  get mapSlot(): number { return this.settings.mapId >= 8 && this.settings.mapId < 1000 ? this.board.mapId : this.settings.mapId; }
  name(p: number): string { return playerName(this.players[p]); }
  /** No 黑市 on this map (a 自建地圖's rule, 自訂規則's 設施, or the map's own: 大富翁城). */
  get noMarket(): boolean { return !!(this.facOff('noBlackMarket') || this.rules?.noBlackMarket); }
  isHuman(p: Player): boolean { return p.whoPlays === 1 && !p.autopilot; }
  /**
   * Test hook only (never set by the game): the computer's level by seat, in place of the settings'. The simulation
   * (core/ai-sim.ts, scripts/ai-sim.ts, smart-ai.test.ts) pits the levels against each other.
   */
  testLevels?: readonly (0 | 1 | 2 | 3)[];
  /** 挑戰模式's computer (core/challenge-ai.ts): set with the game's task tracker; the smarter computer reads it. */
  challengeAi?: ChallengeAi;
  /**
   * The tasks and stars (core/challenge.ts): 挑戰模式's drawn tasks; in a normal game every task of the map, for the
   * 圖鑑 (the user 2026-11-02: an achievement in a normal game is kept too). It only watches, like the ledger it reads.
   */
  challengeTracker?: Challenge;
  /**
   * The level a computer-played seat (a computer, a human on 托管, in 派對模式 also a player voted out or dropped) plays
   * at (core/smart-ai.ts): 0 簡單 = the original's rules bit for bit, 1 中級 = the smarter money, buying, building and
   * dice with the original's cards, tools and shop, 2 困難 = the smarter computer in full. A normal game takes
   * `settings.aiLevel` (none: 0, as every game before it); 挑戰模式 always 2 (the user 2026-10-22; the challenge
   * computer chases stars, docs/rules/26 §5); 派對模式 the room's 電腦難度 (the user 2026-11-03; none: 2, as before);
   * 大富豪模式 its own 電腦難度 (world settings, the user 2026-11-03; none: 0). 3 地獄: 困難 playing safer (SmartAi HELL), its own share trading (hellShares: takes profits, cuts
   * losses) and every computer against the humans (SmartAi.rival) — a human's seat on 托管 or dropped plays 困難. A human playing by hand: 0.
   */
  aiLevel(p: Player): 0 | 1 | 2 | 3 {
    if (this.isHuman(p) || !p.whoPlays) return 0;
    if (this.testLevels) return this.testLevels[p.id] ?? 0;
    if (this.world) { const l = this.settings.aiLevel ?? 0; return p.human && l > 2 ? 2 : l; }
    if (this.settings.challenge) return 2;
    if (this.settings.party) {
      const l = this.settings.aiLevel ?? 2;
      // 協同作戰 (coop): the computers' side plays at least 困難 — ganging up on the humans (SmartAi.rival)
      return p.human && l > 2 ? 2 : this.coop && !this.side(p) && l < 2 ? 2 : l;
    }
    return this.settings.aiLevel ?? 0;
  }

  /**
   * 派對模式's 協同作戰 (GameSettings.coop; the user 2026-11-28: 「玩家聯盟對電腦聯盟」, docs/rules/22 §11): every human
   * one side, every computer the other. Between teammates: no toll or fee (ownerCollects, collect), no harmful card or
   * tool (cards.ts spared, tools.ts), a rescue before bankruptcy (rescue); a side wins when the other is all bankrupt
   * (lastStanding), at the day limit / money target / 投票結算 the richer side (sideTotal, finishSide). Turn-based party
   * games only: not 即時制, 大富豪模式, 大富翁城 (map 105), 挑戰模式; off in a room with a phone without it (compat 'coop').
   */
  get coop(): boolean {
    const s = this.settings;
    return this.coopOn ??= !!s.coop && !!s.party && !s.realtime && !this.world && !s.challenge && s.mapId !== COOP_NO_MAP && s.mapId !== COOP_NO_SEA && ruleOn(s.level, 'coop');
  }
  private coopOn?: boolean;
  /** 協同作戰's side of a seat: true the humans' (as the game started: a human on 托管 stays one). */
  side(p: Player | number): boolean {
    const id = typeof p === 'number' ? p : p.id;
    return !!this.settings.players[id]?.human;
  }
  /** 協同作戰: two different players of one side. Always false in any other game. */
  teammates(a: Player | number, b: Player | number): boolean {
    const x = typeof a === 'number' ? a : a.id, y = typeof b === 'number' ? b : b.id;
    return x !== y && this.isPlayerId(x) && this.isPlayerId(y) && this.coop && this.side(x) === this.side(y);
  }
  /** 協同作戰: a side's 總資產 together (who is out of the game counts nothing). */
  sideTotal(humans: boolean): number {
    return this.players.reduce((t, q) => t + (this.side(q) === humans && !this.isOut(q) ? this.wealth(q) : 0), 0);
  }
  /**
   * 地獄's own rules (the user 2026-11-16; compat 'hell-rules'): the game's 電腦難度 is 地獄 (a party room's 電腦地獄
   * too) — the pools by the number of players, no lab tool sold, chests of 100–500, shares day by day, the computers
   * harder at the humans. Not 大富豪模式 (its own world), not 挑戰模式.
   */
  /** A facility switched off: by the map (自建地圖's rules) or by 自訂規則's 設施 (GameSettings.ban.fac). */
  facOff(k: FacilityOff): boolean {
    return !!this.settings.mapRules?.[k] || (!!this.settings.ban?.fac?.includes(k) && ruleOn(this.settings.level, 'custom-ban'));
  }

  /** 自訂規則 (GameSettings.ban): `id` of `kind` never appears in this game. */
  banned(kind: 'cards' | 'tools' | 'objs' | 'stocks', id: number): boolean {
    const list = this.settings.ban?.[kind];
    return !!list?.length && list.includes(id) && ruleOn(this.settings.level, 'custom-ban');
  }

  hellRules(): boolean {
    if (this.world || this.settings.challenge || this.settings.trial) return false;
    return (this.settings.aiLevel ?? (this.settings.party ? 2 : 0)) === 3 && ruleOn(this.settings.level, 'hell-rules');
  }
  /** 中級 and up: the smarter money, buying, building and dice (core/smart-ai.ts). */
  smartAi(p: Player): boolean { return this.aiLevel(p) >= 1; }
  /** 困難: also the smarter cards, tools, shop and passive cards (core/smart-ai.ts). */
  smartTactics(p: Player): boolean { return this.aiLevel(p) >= 2; }
  /** Not on the road: hotel, vanished, prison or hospital (+50..+53). */
  offRoad(p: Player): boolean { return this.offRoadSelf(p) || !!this.rules?.elsewhere?.(this, p); }
  /** Off the road by their own state alone (in a place, vanished, abroad) — what a screen showing one half of 盛世起航 draws by. */
  offRoadSelf(p: Player): boolean { return p.hotel !== 0 || p.vanish !== 0 || p.prison !== 0 || p.hospital !== 0 || !!p.trip; }
  living(): Player[] { return this.players.filter(p => p.whoPlays !== 0); }

  /**
   * 派對模式's 乞丐 (the user 2026-11-08: a bankrupt friend should not stand by the road, out of the game): a human who
   * goes bankrupt in a turn-based party game keeps playing as a beggar — bankrupt but still taking turns. Walks, begs
   * BEG from every player met (passing or stopping, either one walking), buys nothing, pays no toll, the gods and fate
   * as usual; on someone's land a little from its owner instead (ALMS by the level); cards and points kept for later;
   * back in the game with REVIVE cash. Only there: not alone, not 即時制, 大富豪 or 挑戰模式.
   */
  // (大富翁城: no beggars — a bankrupt player is simply out, the user 2026-11-27 「破產了，人就直接從這個遊戲裡面消失了」)
  beggarRule(p: Player): boolean { return !!this.settings.party && !this.settings.noBeggar && p.human && !this.rt && !this.world && !this.challenge && !this.rules?.bankruptClears; }
  /** A walking beggar (派對模式, beggarRule): bankrupt, still taking turns. */
  isBeggar(p: Player): boolean { return p.bankrupt && p.whoPlays !== 0; }
  /** Out of the game for good (bankrupt and not a walking beggar). */
  isOut(p: Player): boolean { return p.bankrupt && p.whoPlays === 0; }
  /**
   * Actor ids (01 §0.3): players 0..n-1, the four NPCs from `npcBase` (4 in a normal game, 12 in 大富豪模式), the
   * robot doll at `dollId`.
   */
  get npcBase(): number { return Math.max(4, this.players.length); }
  get dollId(): number { return this.npcBase + 4; }
  isPlayerId(id: number): boolean { return id >= 0 && id < this.players.length; }
  /** In this city (大富豪模式: on its map, its hospital or prison); always true in a normal game. */
  here(p: Player): boolean { return this.world ? p.map === this.world.index : !this.rules?.elsewhere?.(this, p); }
  /**
   * The living players this city's rules touch when they say "everyone" (news, fate, cards, magic, NPCs): in a
   * normal game all living players, in 大富豪模式 those in this city (docs/rules/17 §4).
   */
  locals(): Player[] { return this.players.filter(p => p.whoPlays !== 0 && this.here(p)); }
  /** The boards whose properties count as a player's (every city's in 大富豪模式). */
  boards(): Board[] { return this.world ? this.world.hooks.allCities().map(c => c.board) : [this.board]; }
  /** The stock markets of the game (the five cities' in 大富豪模式: one nationwide market, 17 §5). */
  markets(): Stocks[] { return this.world ? this.world.hooks.allCities().map(c => c.stocks) : [this.stocks]; }
  hospitalNode(): BoardNode { return this.board.nodes.find(n => n.ref === 8001) ?? this.board.nodes.find(n => n.event === 5)!; }
  prisonNode(): BoardNode { return this.board.nodes.find(n => n.ref === 8002) ?? this.board.nodes.find(n => n.event === 4)!; }

  /** Total assets (docs/rules/02 §7.1): money minus loans, shares, original (not price-indexed) property values. */
  wealth(p: Player): number {
    if (this.world) return this.world.hooks.wealth(p);
    let w = this.stocks.holdingsValue(p.cash + p.bank - p.loan, p) + this.stocks.positionsValue(p);
    const owner = p.id + 1;
    for (const l of this.board.lands) if (l.owner === owner) w += l.price + (l.chain ? l.perLevel : l.level * l.perLevel);
    for (const f of this.board.facilities) if (f.owner === owner) w += this.rules?.facilityWorth?.(f) ?? f.price + f.level * f.fees[0];
    return w + (this.rules?.extraWorth?.(p) ?? 0);
  }

  /** Players standing on a node, lowest id first; bankrupt players stay as beggars. */
  occupants(nodeId: number): Player[] {
    return this.players.filter(p => p.placed && !this.offRoad(p) && p.node === nodeId);
  }

  /** 8-way facing (docs/rules/01 §6.3): 0 down, 1 down-right, 2 right … 7 down-left. */
  static direction(dx: number, dy: number): number {
    let angle = Math.round((Math.atan2(-dy, dx) / (2 * Math.PI)) * 65536);
    if (angle < 0) angle += 65536;
    const sector = (((angle >> 12) + 1) >> 1) & 7;
    return (sector + 2) & 7;
  }

  /**
   * Next node fcn_0040c05c (docs/rules/01 §6.2): random among exits except the way in; dead ends turn back.
   * As the original: one rand() per step even with one way out. NPCs walk by this rule (they ignore the arrows).
   */
  nextNode(at: number, from: number): number {
    const n = this.node(at);
    const exits = n.adjacent.filter((a, j) => a && a !== from && !(n.oneWay & (8 >> j)));
    return exits.length ? exits[this.rng.below(exits.length)] : from;
  }

  /**
   * Player `p`'s step (docs/rules/14 §2): out of a fork by the player's own arrow there (Forks.pass: the least
   * recently used road, noted as used; FORK_LRU off the choice, drawn again), with this step's rand(); anywhere else
   * the original rule. Same rand() count as the original.
   */
  walkNext(p: number, at: number, from: number): number {
    const steered = this.rules?.steer?.(this, p, at, from);   // 盛世起航 · 航海圖 (no rand() drawn there)
    if (steered) return steered;
    if (!this.forks.isFork(at)) return this.nextNode(at, from);
    const rules = this.rules;
    // 歌舞伎町 (docs/rules/21 §4.1): a computer holding 黑幫 may take another way; that way is the one noted.
    return this.forks.pass(p, at, from, rules?.walkNext ? next => rules.walkNext!(this, p, at, from, next) : undefined);
  }

  /**
   * A predicted step of player `p`'s route (route predictions fcn_0040b221 / fcn_0040b343, the robot doll of owner
   * `p`): forks by p's arrows, which stay as they are; the original's rand() for the step is still drawn. `walk`
   * (Forks.walk, one per predicted route): a fork met again on the same route goes the way it then will (14 §2).
   */
  peekNext(p: number, at: number, from: number, walk?: ForkWalk): number {
    const steered = this.rules?.steer?.(this, p, at, from);
    if (steered) return steered;
    if (!this.forks.isFork(at)) return this.nextNode(at, from);
    this.rng.rand();
    return walk ? walk.next(at, from) : this.forks.follow(p, at, from);
  }

  /** Random free node _rich4_find_random_unoccupied_(distant_)node (docs/rules/01 §6.6). */
  randomFreeNode(near?: BoardNode, what?: number): BoardNode {
    const taken = new Set([...this.players.filter(q => q.placed).map(q => q.node), ...this.objects.slots.filter(o => o.node).map(o => o.node)]);
    let free = this.board.nodes.filter(n => !n.noDrop && !taken.has(n.id) && n.adjacent.some(Boolean));
    if (this.rules?.dropZone) free = free.filter(n => this.rules!.dropZone!(n));   // 盛世起航: only in 南京城
    // (a map that keeps some drops to a part of it: 清明上河; every other map draws from the same list as before)
    if (what !== undefined && this.rules?.dropAllowed) { const ok = free.filter(n => this.rules!.dropAllowed!(n, what)); if (ok.length) free = ok; }
    // A small map can have no node 300 px away (大富翁城, docs/rules/19): after many misses the last draw is taken
    // (never reached on the original maps, so their rand() sequence is unchanged).
    for (let tries = 0; ; tries++) {
      const n = free[this.rng.below(free.length)];
      if (!near || Math.abs(n.x - near.x) >= 300 || Math.abs(n.y - near.y) >= 300 || tries >= 2000) return n;
    }
  }

  /** A line in a speech cloud / message box; `log`: the longer line for the log instead (歌舞伎町's short clouds). */
  *say(p: number | undefined, text: string, log?: string): Flow { yield log ? { t: 'say', p, text, log } : { t: 'say', p, text }; }

  /** Hostility _rich4_update_hostility (docs/rules/07 §8). Raising it against one's ally ends the alliance. */
  addHostility(a: number, b: number, delta: number) {
    if (a < 0 || a >= this.players.length || b < 0 || b >= this.players.length || a === b) return;
    const p = this.players[a];
    if (delta < 0 && p.hostility[b] === 0) return;
    p.hostility[b] = Math.max(0, p.hostility[b] + Math.trunc(delta));
    if (delta > 0 && p.ally === b + 1) this.endAlly(p);
  }

  endAlly(p: Player) {
    if (!p.ally) return;
    const q = this.players[p.ally - 1];
    if (q.ally === p.id + 1) { q.ally = 0; q.allyDays = 0; }
    p.ally = 0; p.allyDays = 0;
  }

  // ---------------------------------------------------------------- money

  /**
   * Universal transfer fcn_0041d2c6 (docs/rules/02 §9.1). to: player id, -1 lottery pool, or 100 + company index.
   * flags & 4: take from the bank account first; flags & 1: the receiver gets cash instead of a deposit.
   */
  *transfer(from: number, to: number, amount: number, flags: number, reason: string, quiet = false): Flow<number> {
    if (from >= 100) {
      const c = this.board.companies[from - 101];
      c.fundA -= amount; c.fundB -= amount;
    } else if (from >= 0) {
      const p = this.players[from];
      // 大富翁城 重做 (the user 2026-11-26: 「存款是不能動的」「輸了…直接破產」): the cash only — the deposit is never touched,
      // nothing is sold; what the cash does not cover makes the payer bankrupt (the deposit then goes to the others)
      const lock = !!this.rules?.keepDeposit;
      const first = flags & 4 && !lock ? 'bank' : 'cash', second = flags & 4 && !lock ? 'cash' : 'bank';
      let need = amount;
      const a = Math.max(0, Math.min(p[first], need)); p[first] -= a; need -= a;
      const b = lock ? 0 : Math.max(0, Math.min(p[second], need)); p[second] -= b; need -= b;
      if (need > 0 && !lock) need -= yield* this.cover(p, need);
      // 協同作戰: a teammate may give what is still owed (into the cash), which pays it
      if (need > 0 && (yield* this.rescue(p, need))) { const c = Math.min(p.cash, need); p.cash -= c; need -= c; }
      // 挑戰模式 (docs/rules/26 §2): nobody goes bankrupt; what the money does not cover is debt to the bank (negative
      // cash). The receiver gets only what was there (debt creates no money: unbounded fortunes and endless auctions).
      if (need > 0 && this.challenge) {
        p.cash -= need;
        const paid = amount - need;
        p.monthLoss += paid;
        this.credit(to, paid, flags);
        yield { t: 'pay', from, to, amount: paid, owed: need, reason, ...(quiet ? { quiet } : {}) };
        return amount;
      }
      if (need > 0) {
        amount -= need;
        p.cash = 0; if (!lock) p.bank = 0;
        yield { t: 'pay', from, to, amount, reason, ...(quiet ? { quiet } : {}) };
        yield* this.bankrupt(p);
        this.credit(to, amount, flags);
        return amount;
      }
      p.monthLoss += amount;
    }
    this.credit(to, amount, flags);
    yield { t: 'pay', from, to, amount, reason, ...(quiet ? { quiet } : {}) };
    return amount;
  }

  private credit(to: number, amount: number, flags: number) {
    if (to === -1) this.lotteryPool += amount;
    else if (to >= 100) { const c = this.board.companies[to - 101]; c.fundA += amount; c.fundB += amount; }
    else if (to >= 0) {
      const q = this.players[to];
      if (flags & 1 || this.rules?.chipsOnly) q.cash += amount; else q.bank += amount;
      q.monthGain += amount;
    }
  }

  /** Money from nowhere fcn_0041d3f4 (docs/rules/02 §9.1): flags & 1 cash, else deposit. */
  gain(p: Player, amount: number, flags: number) {
    if (flags & 1 || this.rules?.chipsOnly) p.cash += amount; else p.bank += amount;
    p.monthGain += amount;
  }

  /** Forced debit fcn_00433bd8 (docs/rules/02 §8.4): bank first, then cash; bankrupt when both run out. */
  *forcedDebit(p: Player, amount: number): Flow {
    if (this.rules?.keepDeposit) {   // (大富翁城: the cash only, the deposit never touched — then bankrupt)
      p.cash -= amount;
      if (p.cash < 0) { p.cash = 0; yield* this.bankrupt(p); }
      return;
    }
    p.bank -= amount;
    if (p.bank < 0) { p.cash += p.bank; p.bank = 0; }
    // (the sum first, then the cash: what a sale leaves over goes into the cash while `cover` runs — 盛世起航's cargo)
    if (p.cash < 0) { const got = yield* this.cover(p, -p.cash); p.cash += got; }
    if (p.cash < 0) yield* this.rescue(p, -p.cash); // 協同作戰: a teammate's gift into the cash
    if (p.cash < 0 && !this.challenge && !this.rules?.inDebt?.(this, p)) { p.cash = 0; yield* this.bankrupt(p); }
  }

  /**
   * 協同作戰's 資金贈予 (the user 2026-11-28: 「破產前盟友可選資金贈予或任其破產」): `p` cannot pay `need` (after any
   * 破產清算) — its living teammates are asked in seat order, the first who covers it ends the asking: a human playing by
   * hand answers the 'amount' question (at least `need`, at most all its money; 取消 lets them go bankrupt), a computer
   * (and a human's seat on 托管) gives `need` when it keeps RESCUE_KEEP × the 物價指數 and a tenth of its money. Only
   * teammates who could cover all of it are asked. The gift goes into p's cash; returns it (0: nobody did).
   */
  *rescue(p: Player, need: number): Flow<number> {
    if (!this.coop || need <= 0 || p.bankrupt || !p.whoPlays) return 0;
    const mates = this.players.filter(q => this.teammates(p, q) && !q.bankrupt && q.whoPlays !== 0 && q.cash + q.bank >= need);
    for (const q of mates) {
      const can = q.cash + q.bank;
      let gift = 0;
      if (this.isHuman(q)) {
        const a = yield ask({ t: 'amount', p: q.id, title: '資金贈予', text: `隊友${this.name(p.id)}錢不夠付，還差${need.toLocaleString('en-US')}元\n要送錢救他嗎？\n（取消：讓他破產）`, min: need, max: can, step: 1000 });
        gift = typeof a === 'number' && a >= need ? Math.min(Math.trunc(a), can) : 0;
      } else {
        gift = can - need >= Math.max(RESCUE_KEEP * this.priceIndex, can / 10) ? need : 0;
      }
      if (!gift) continue;
      yield* this.transfer(q.id, p.id, gift, 1, '資金贈予');
      yield { t: 'fx', kind: 'rescue', p: q.id, target: p.id, data: { amount: gift } };
      yield* this.say(q.id, `${this.name(q.id)}送給隊友${this.name(p.id)}${gift.toLocaleString('en-US')}元，救了他一命！`);
      return gift;
    }
    return 0;
  }

  /** 大富豪模式 outside 大富翁城 (chips there): a player short of money sells before going bankrupt (raiseCash). */
  private canRaise(): boolean { return !!this.world && !this.rules?.noLoans; }

  /**
   * Short of `need` for a payment: what selling covers, taken back out of the deposit — 大富豪模式's raiseCash (as much
   * as needed), or 派對模式's 破產清算 (everything, when the player says so); 0 when nothing is sold.
   */
  private *cover(p: Player, need: number): Flow<number> {
    if (this.rules?.raise) { const got = yield* this.rules.raise(this, p, need); if (got !== undefined) return got; }
    if (PACE[this.pace].liquidate) return yield* this.paceLiquidate(p, need);
    const all = !this.canRaise();
    if (all && !(yield* this.wantsLiquidation(p, need))) return 0;
    yield* this.raiseCash(p, all ? Infinity : need);
    const c = Math.min(p.bank, need);
    p.bank -= c;
    return c;
  }

  /**
   * 派對模式's 破產清算 (追加玩法; issue #87, the user 2026-11-11: 「破產的時候 玩家可以選擇先做資產清算 把股票和地產全部
   * 變成現金」): a human short of money is asked first; yes sells every share and 槓桿 position and every lot and
   * facility (half its value, to the bank), and only what is still short bankrupts. 托管 and a question left
   * unanswered say yes; the computers go bankrupt as ever. Not in 大富豪 (raiseCash anyway) or 挑戰模式 (debt).
   */
  liquidateRule(p: Player): boolean { return !!this.settings.party && !this.settings.noLiquidate && p.human && !p.bankrupt && !this.world && !this.challenge; }
  private *wantsLiquidation(p: Player, need: number): Flow<boolean> {
    if (!this.liquidateRule(p) || !this.hasAssets(p)) return false;
    if (!this.isHuman(p)) return true;
    return (yield ask({ t: 'yesno', p: p.id, kind: 'liquidate', text: `錢不夠付，還差${need.toLocaleString('en-US')}元\n\n要先清算資產嗎？\n股票全部賣出，地產半價賣給銀行\n賣完還不夠才破產` })) as boolean;
  }
  /**
   * 慢節奏's 資產清算 (PACE.liquidate, docs/rules/36): short of `need` with the cash and the deposit gone, a player —
   * computer or human, nobody is asked — sells every share and 槓桿 position (the market price), and every lot and
   * facility of theirs, built or empty, to the bank for LIQUIDATE_RENT (3) × its toll now (a lot its own, level 0 for an empty one, a
   * chain store 2000; a facility its fee at its level, level 1's for an empty one), all into the deposit; the lots go back to nobody. What is owed comes out of the
   * deposit; only what is still short bankrupts. Returns what it covers.
   */
  private *paceLiquidate(p: Player, need: number): Flow<number> {
    if (p.bankrupt || !this.hasAssets(p)) return 0;
    const me = p.id + 1, PI = this.priceIndex, bank0 = p.bank;
    for (const m of this.markets()) {
      for (let slot = 0; slot < 12; slot++) { const n = m.holdings[p.id]?.[slot]?.shares ?? 0; if (n > 0) m.sell(p, slot, n, true); }
      for (const x of m.positions.filter(y => y.p === p.id)) yield* m.closePosition(p, x.id);
    }
    const shares = p.bank - bank0;
    let plots = 0;
    for (const b of this.boards()) {
      for (const l of b.lands) if (l.owner === me) { p.bank += LIQUIDATE_RENT * (l.chain ? 2000 : l.tolls[l.level] ?? 0) * PI; l.owner = 0; l.expire = 0; plots++; }
      for (const f of b.facilities) if (f.owner === me) { p.bank += LIQUIDATE_RENT * (f.fees[Math.max(1, f.level)] ?? 0) * PI; f.owner = 0; f.expire = 0; plots++; }
      for (const c of b.companies) if (c.controller === me) c.controller = 0;
    }
    const got = p.bank - bank0;
    if (plots) yield { t: 'board' };
    const what = plots && shares ? `${plots}處房地產和股票` : plots ? `${plots}處房地產` : '股票';
    yield* this.say(p.id, `${this.name(p.id)}資產清算：賣掉${what}，得${got.toLocaleString('en-US')}元存入銀行`);
    const c = Math.max(0, Math.min(p.bank, need));
    p.bank -= c;
    return c;
  }
  /** Anything to sell: shares, 槓桿 positions, lots or facilities. */
  private hasAssets(p: Player): boolean {
    const me = p.id + 1;
    return this.markets().some(m => m.holdings[p.id]?.some(h => h.shares > 0) || m.positions.some(x => x.p === p.id))
      || this.boards().some(b => b.lands.some(l => l.owner === me) || b.facilities.some(f => f.owner === me));
  }

  /** 挑戰模式 (docs/rules/26): no bankruptcy, debt instead; tasks and stars (core/challenge.ts). */
  get challenge(): boolean { return !!this.settings.challenge; }

  /** 挑戰模式's 狗急跳牆 (docs/rules/26 §2): an owner in debt collects tolls and plot fees ×1.5 (to 10 元). */
  debtToll(owner: Player, amount: number): number {
    return this.challenge && owner.cash < 0 ? Math.round((amount * 1.5) / 10) * 10 : amount;
  }

  /**
   * 大富豪模式 (the user 2026-10-19: games ended too soon; the original has no selling before bankruptcy, 02 §9.3): short
   * of `need` for a payment, every share is sold (into the deposit), then lots and facilities in any city go back to
   * the bank at half their value, the cheapest first, until it is covered. Bankruptcy only when nothing is left.
   */
  private *raiseCash(p: Player, need: number): Flow<number> {
    let got = 0;
    for (const m of this.markets()) for (let slot = 0; slot < 12 && got < need; slot++) {
      const n = m.holdings[p.id]?.[slot]?.shares ?? 0;
      if (n > 0) got += m.sell(p, slot, n, true);
    }
    for (const m of this.markets()) for (const x of m.positions.filter(y => y.p === p.id)) if (got < need) got += yield* m.closePosition(p, x.id);
    if (got) yield* this.say(p.id, `${this.name(p.id)}資金不足，賣出股票還債（${got.toLocaleString('en-US')}元）`);
    if (got >= need) return got;
    const me = p.id + 1, PI = this.priceIndex;
    const plots = this.boards().flatMap(b => [
      ...b.lands.filter(l => l.owner === me).map(l => ({ o: l as { owner: number; expire: number }, name: l.name, v: Math.trunc((l.price + l.level * l.perLevel) * PI / 2) })),
      ...b.facilities.filter(f => f.owner === me).map(f => ({ o: f as { owner: number; expire: number }, name: f.name, v: Math.trunc((f.price + f.level * (f.fees[0] ?? 0)) * PI / 2) })),
    ]).sort((x, y) => x.v - y.v);
    const sold: string[] = [];
    let money = 0;
    for (const x of plots) {
      if (got >= need) break;
      x.o.owner = 0; x.o.expire = 0;
      p.bank += x.v; got += x.v; money += x.v;
      sold.push(x.name);
    }
    if (sold.length) {
      yield { t: 'board' };
      yield* this.say(p.id, `${this.name(p.id)}資金不足，把${sold.length > 2 ? `${sold.slice(0, 2).join('、')}等${sold.length}處` : sold.join('、')}地產半價賣給銀行（${money.toLocaleString('en-US')}元）`);
    }
    return got;
  }

  /** Insurance payout fcn_0044ba63 (docs/rules/06 §2.3): from the first insurance company into cash. */
  *insurancePayout(p: Player, amount: number): Flow {
    if (!p.insurance || amount <= 0) return;
    const company = this.board.companies.findIndex(c => c.category === 4);
    if (company < 0) return; // bug decision #14: no insurer, no payout (the original reads out of bounds)
    yield* this.say(p.id, `保險期間 得到理賠金 ${amount}元`);
    yield* this.transfer(101 + company, p.id, amount, 1, '理賠金');
  }

  // ---------------------------------------------------------------- shared property helpers

  /** A facility's top level (topped out: no more floors, the fireworks). */
  facilityTop(f: Facility): number { return this.rules?.facilityTop?.(f) ?? FACILITY_MAX_LEVEL[f.type]; }

  /** Free upgrade fcn_0040b110 (docs/rules/02 §3.2): returns the new level | 0x80 when topped out, or -1. */
  freeUpgrade(ref: number): number {
    if (ref > 2000 && ref < 4000) {
      const l = this.board.lands[ref - 2001];
      if (l.chain ? l.level >= 1 : l.level >= 5) return -1;
      l.level += 1;
      return l.level | (l.level >= 5 ? 0x80 : 0);
    }
    if (ref > 4000 && ref < 6000) {
      const f = this.board.facilities[ref - 4001];
      if (!f.level || f.level >= this.facilityTop(f)) return -1;
      f.level += 1;
      return f.level | (f.level >= this.facilityTop(f) ? 0x80 : 0);
    }
    return -1;
  }

  /**
   * Free building on an empty large plot (fcn_0040b110 at level 0, docs/rules/05 §3.8; 機器工人, the construction
   * company): the facility type first — a human's picker (this map's own on 歌舞伎町 / 大富翁城), a computer's own plot
   * rand() % 4 + 1 (the map's default type here), someone else's type 0 — then level 1. Returns 1, | 0x80 when that
   * is already the type's top.
   */
  *buildEmptyPlot(p: Player, f: Facility): Flow<number> {
    const only = this.isHuman(p) && this.rules?.pickFacilityType ? yield* this.rules.pickFacilityType(this, p, f) : this.rules?.facilityType?.(f);
    f.type = only !== undefined ? only : this.isHuman(p)
      ? Math.max(0, Math.min(4, Number(yield ask({ t: 'facility-type', p: p.id, price: 0 })) || 0))
      : f.owner === p.id + 1 ? (this.smartAi(p) ? this.smart.facilityType(p, f) : this.rng.rand() % 4 + 1) : 0;
    f.level = 1;
    return 1 | (f.level >= this.facilityTop(f) ? 0x80 : 0);
  }

  /**
   * Building damage fcn_0040ab4a (docs/rules/06 §4.4): mode 0 one level down (chain stores and topped-out
   * special buildings to 0, a facility at 0 loses its type), mode 1 back to an ownerless empty lot,
   * mode 2 flattened but owned. A damaged hotel sends its guests out.
   */
  damageProperty(ref: number, mode: 0 | 1 | 2) {
    if (this.rules?.guardPlot?.(this, ref)) return; // 清明上河's 梁山令: 拆不掉、炸不掉
    if (ref > 2000 && ref < 4000) {
      const l = this.board.lands[ref - 2001];
      if (mode === 1) { l.owner = 0; l.level = 0; l.chain = false; l.expire = 0; }
      else if (mode === 2 || l.chain) { l.level = 0; l.chain = false; }
      else if (l.level > 0) l.level -= 1;
    } else if (ref > 4000 && ref < 6000) {
      const f = this.board.facilities[ref - 4001];
      if (mode === 1) { f.owner = 0; f.level = 0; f.type = 0; f.expire = 0; }
      else if (mode === 2) { f.level = 0; f.type = 0; }
      else if (f.level > 0 && --f.level === 0) f.type = 0;
      if (f.level === 0 || (f.type !== 1 && f.type !== this.rules?.hotelType)) for (const p of this.players) if (p.hotel && p.facility === ref - 4000 && this.here(p)) { p.hotel = 0x80; }
    }
  }

  /** Clear hotel/vanish/prison/hospital before a new stay fcn_0040d761. */
  clearStays(p: Player) { p.hotel = 0; p.vanish = 0; p.prison = 0; p.hospital = 0; }

  /**
   * Hospital / prison _rich4_add_player_days_in_hospital|prison (docs/rules/06 §2.4): already inside adds the days,
   * otherwise the player is moved there. Either way: insurance pays days × 2000 × F and bad days add up.
   */
  *sendTo(p: Player, place: 'hospital' | 'prison', days: number, by?: BlastBy): Flow {
    if (!p.whoPlays) return;
    if (this.rules?.sendTo && (yield* this.rules.sendTo(this, p, place, days, by))) return;   // 盛世起航 at sea
    // 大富豪模式: someone in another city goes to that city's hospital / prison; nobody on the way (docs/rules/17 §8).
    if (this.world && !this.here(p)) { const c = this.world.hooks.cityOf(p); if (c && c !== this) yield* c.sendTo(p, place, days); return; }
    if (this.world && (yield* this.world.hooks.overlordRelease(this, p, place))) return; // 城市霸主: out the same day
    // A map without one (大富翁城 重做, docs/rules/19 §15: no hospital, no prison): nothing happens.
    if (!(place === 'hospital' ? this.board.nodes.some(n => n.event === 5) : this.board.nodes.some(n => n.event === 4))) return;
    // Presentation only (docs/rules/11 §6.1): the victim's line and the ambulance / police car before the move.
    yield { t: 'fx', kind: place === 'hospital' ? 'to-hospital' : 'to-prison', p: p.id, data: { days, fresh: !p[place] } };
    if (p[place]) p[place] = ((p[place] & 0x7f) + days) & 0x7f;
    else if (this.world && (yield* this.world.hooks.overflow(this, p, place, days))) return;
    else {
      this.clearStays(p);
      const n = place === 'hospital' ? this.hospitalNode() : this.prisonNode();
      p.node = n.id; p.lastNode = n.adjacent.find(Boolean) ?? n.id;
      p[place] = days;
      yield { t: 'teleport', p: p.id, node: n.id };
    }
    yield* this.say(p.id, `${this.name(p.id)}${place === 'hospital' ? '住院' : '坐牢'}${days}天`);
    yield* this.insurancePayout(p, days * 2000 * this.priceIndex);
    p.monthBadDays += days;
    if (this.rules?.afterSend) yield* this.rules.afterSend(this, p, place); // 歌舞伎町: 違反暴力團對策法 (docs/rules/21 §4.1)
  }

  /** Trip abroad / alien abduction fcn_0040d375 (docs/rules/06 §2.4). */
  *vanish(p: Player, days: number, alien: boolean): Flow {
    if (!p.whoPlays) return;
    if (p.vanish) p.vanish = (p.vanish & 0x40) | (((p.vanish & 0x3f) + days) & 0x3f);
    else { this.clearStays(p); p.vanish = (alien ? 0x40 : 0) | days; }
    yield { t: 'fx', kind: alien ? 'alien' : 'abroad', p: p.id, data: { days } };
    yield* this.insurancePayout(p, days * 2000 * this.priceIndex);
    p.monthBadDays += days;
  }

  // ---------------------------------------------------------------- main loop

  /**
   * The statistics ledger (core/stats.ts) when the screen attached one: it only watches (events and a few explicit
   * calls), so the game plays the same with or without it. The cities of a world share theirs.
   */
  get stats(): Ledger | undefined { return ledgerOf(this.players); }

  /** Runs the whole game (watched by the ledger when there is one). */
  *run(): Flow {
    const stats = this.stats, ch = this.challengeTracker;
    if (stats || ch) { yield* observed(this.loop(), s => { stats?.observe(s, this); ch?.see(s); }); return; }
    yield* this.loop();
  }

  private *loop(): Flow {
    while (!this.over) {
      yield* this.payRewards();
      if (this.over) break;
      if (this.current < this.npcBase) {
        const p = this.players[this.current];
        yield* this.playerTurn(p);
        yield* this.payRewards();
        if (this.over) break;
        // 歌舞伎町's 暴走卡 (docs/rules/21 §7.5): another whole turn at once, the day not ended in between.
        while (!this.over && p.whoPlays && this.rules?.extraTurn?.(this, p)) yield* this.playerTurn(p);
        // 派對模式's 等待中下單: what the others ordered during this turn (the room's host answers, as for 'seat').
        // 投票結算 (issue #147) rides on the same answer, so every phone settles at this step.
        if (!this.over && this.settings.party && !this.world && !p.bankrupt) {
          const a = yield ask({ t: 'orders', p: p.id });
          const settle = settleOf(a);
          yield* this.stocks.fillOrders(settle ? settle.orders : a);
          if (settle && !this.over) yield* this.settleVoted(settle.settle);
        }
      } else yield* this.places.npcTurn(this.current);
      if (this.over) break;
      yield* this.outOfChips();
      if (this.over) break;
      yield* this.endTurn();
    }
  }

  /** The 獎勵卡 owed (a normal game's 挑戰模式, core/rewards.ts): each winner of a task card draws one now. */
  private *payRewards(): Flow {
    const ch = this.challengeTracker;
    if (!ch) return;
    // First who won the card (an animation of its own), then each winner's 獎勵卡, then the next card (the user 2026-11-03).
    if (ch.rewardsDue.length && !this.over) yield { t: 'fx', kind: 'task-won', data: { id: ch.rewardFor, winners: [...new Set(ch.rewardsDue)] } };
    while (ch.rewardsDue.length && !this.over) {
      const p = this.players[ch.rewardsDue.shift()!];
      if (p?.whoPlays) yield* playReward(this, p, ch.rewardSeq++);
    }
    if (!this.over) ch.drawPending();
  }

  /**
   * 大富翁城 plays in chips only (MapRules.chipsOnly, docs/rules/19 §2, §9): any deposit (the new game's split, a save
   * from before) goes into the cash, a loan comes off it.
   */
  private foldChips(): void {
    if (!this.rules?.chipsOnly || this.rules.keepDeposit) return;
    for (const p of this.players) {
      if (p.bankrupt || (!p.bank && !p.loan && !p.specialFinance)) continue;
      p.cash += p.bank - p.loan; p.bank = 0; p.loan = 0; p.loanDue = 0; p.specialFinance = 0;
    }
  }

  /** 大富翁城 in a normal game (19 §9): below one chip (100 元) a player is out; the finale's own check is the world's. */
  private *outOfChips(): Flow {
    if (this.world || !this.rules?.chipsOnly || this.challenge) return; // 挑戰模式: debt, never bankruptcy
    for (const p of this.players) {
      if (this.over) return;
      if (p.whoPlays && !p.bankrupt && p.cash < 100) yield* this.bankrupt(p);
    }
  }

  /** End of turn and rotation fcn_00418ebd (docs/rules/01 §3.1): players, then active NPCs 4..7, then a new day. */
  private *endTurn(): Flow {
    let newDay = false;
    for (;;) {
      this.current += 1;
      // npcBase is 4 up to four players (the original's 4..7); 派對模式 with five to eight has the NPCs after them.
      const base = this.npcBase;
      if (this.current === this.players.length && this.current < base) this.current = base;
      if (this.current >= base + 4) { this.current = 0; newDay = true; }
      if (this.current >= base) { if (this.places.npcActive(this.current)) break; continue; }
      if (this.isOut(this.players[this.current])) continue; // (派對模式's 乞丐 still plays)
      break;
    }
    if (newDay) yield* this.dailySettlement();
    if (this.over) return;
    if (this.current < this.npcBase) yield* this.turnStart(this.players[this.current]);
  }

  /** Daily settlement fcn_0041cf67 (docs/rules/01 §4.2). */
  *dailySettlement(): Flow {
    this.settling = true;
    try { yield* this.settleDayNow(); } finally { this.settling = false; }
  }
  /** True while the day is settled (nobody's turn: `current` already names the next day's first player). */
  settling = false;
  private *settleDayNow(): Flow {
    const { date, newMonth } = nextDay(this.date);
    this.date = date;
    this.daysElapsed += 1;
    this.stats?.newDay(this.players, p => this.wealth(p), [this.board], this.daysElapsed);
    yield { t: 'day', date, newMonth };
    this.challengeTracker?.newDay();
    yield* this.checkVictory();
    if (this.over) return;
    this.rules?.daily?.(this); // 大富翁城 (docs/rules/19): no stock market, nothing denied on sale
    this.updatePriceIndex();
    // The original reseeds from the clock here; the remake derives the seed from the game seed and day.
    this.rng.reseed(daySeed(this.rollSeed(), this.daysElapsed));
    yield* this.stocks.daily();
    if (dayOf(this.date) === 15) {
      yield* this.stocks.dividends();
      yield* this.places.lotteryDraw();
    }
    if (newMonth) {
      // Monthly bank settlement fcn_00439bfa (docs/rules/02 §8.5): 10% on deposits for players without a loan.
      // Special-financing money sits in the deposit and earns it too (bug decision #13: kept as in the original).
      // The original shows its report screen here (09 §7.12): the figures are taken before and after the interest.
      const rows = this.living().map(p => ({ p: p.id, character: p.character, bank: p.bank, loan: p.loan !== 0, interest: p.loan ? 0 : Math.trunc(p.bank * 0.1) }));
      for (const p of this.players) if (p.whoPlays && p.loan === 0) p.bank = Math.trunc(p.bank * 1.1);
      // 大富翁城 (chips only, 19 §9): no deposits, so no bank settlement to show.
      if (this.rules?.quietMonth && ruleOn(this.settings.level, 'sea-quiet-month')) {
        // 盛世起航 at sea (MapRules.quietMonth): no report screen; whoever has a deposit is told what it earned
        for (const r of rows) if (r.interest > 0 && this.players[r.p].human) yield { t: 'say', p: r.p, text: `錢莊結息：存款 ${r.bank.toLocaleString('en-US')} 元，加發利息 ${r.interest.toLocaleString('en-US')} 元` };
      } else if (!this.rules?.chipsOnly) yield { t: 'fx', kind: 'month-report', data: this.monthReport(rows) as unknown as Record<string, unknown> };
      for (const p of this.players) { p.monthLoss = 0; p.monthGain = 0; p.monthBadDays = 0; }
      yield* this.objects.monthly();
      if (!this.noMarket) yield* this.blackMarket.monthly();
      this.monthsElapsed += 1;
    }
    yield* this.holidayGift();
    for (const l of [...this.board.lands, ...this.board.facilities]) {
      if (l.tmpState >> 4) l.tmpState = (l.tmpState >> 4) - 1 ? l.tmpState - 0x10 : 0;
      // Per the bug decision #12 the expiry triggers on or after the date instead of only on it.
      if (l.expire && daysBetween(l.expire, this.date) >= 0) { l.owner = 0; l.expire = 0; }
    }
    yield { t: 'board' };
  }

  /**
   * 節日送卡 (docs/rules/01 §4.4, fcn_00452444 effect bit 8; the user 2026-11-03: 「原版聖誕節每人送一張卡」): on the
   * holiday table's gift days every living player gets a random card — 12/25 on the original maps 1–5, 7, 8 (and the
   * remade maps on them), 除夕 (lunar new year's eve) on map 6. Not in 大富豪模式 nor on the maps with their own rules.
   */
  private *holidayGift(): Flow {
    if (this.world || this.rules || !HOLIDAY_GIFT.on) return;
    const slot = this.mapSlot, d = this.date;
    const xmas = monthOf(d) === 12 && dayOf(d) === 25 && slot >= 0 && slot <= 7 && slot !== 5;
    const eve = slot === 5 && (ruleOn(this.settings.level, 'lunar-table') ? lunarEve(d) : lunarNewYearEve(d));
    if (!xmas && !eve) return;
    const lines: { p: number; text: string }[] = [];
    for (const p of this.living()) {
      const id = yield* this.cards.receiveRandom(p);
      if (this.over) return;
      lines.push({ p: p.id, text: id ? `得到${cardName(id)}` : '沒有拿到卡片' });
    }
    const head = xmas ? '聖誕快樂！每人送一張卡片' : '除夕快樂！每人送一張卡片';
    yield { t: 'fx', kind: 'event-result', data: { src: 'holiday', id: 0, fx: 'gain', title: xmas ? '聖誕節' : '除夕', head, lines } };
  }

  /**
   * The month report's picks (fcn_00439bfa state 2, docs/rules/02 §8.5): 本月悲情人物 fcn_00437d1a and 本月冠軍
   * fcn_00437dfe over the living players in id order, after the interest and before the monthly counters are cleared.
   */
  monthReport(rows: Omit<MonthReport['rows'][number], 'after'>[]): MonthReport {
    const list = rows.map(r => this.players[r.p]);
    // Bad luck score: loss − windfall + bad days × PI × 2500 + bad-luck value × 10 (32-bit, as the original).
    const score = list.map(p => ((p.monthLoss - p.monthGain) + Math.imul(Math.imul(p.monthBadDays & 0xff, this.priceIndex), 2500) + Math.imul(p.luckBad, 10)) | 0);
    let top = 0, at = 0;
    score.forEach((v, i) => { if (v > top) { top = v; at = i; } });
    // Everyone tied with the top drops out of the runner-up; named only when someone else scored and the lead is > 40%.
    const second = score.reduce((m, v) => (v !== top && v > m ? v : m), 0);
    const unlucky = top !== 0 && second !== 0 && (top - second) / top > 0.4 ? at : -1;
    let best = 0, champion = 0;
    list.forEach((p, i) => { const w = this.wealth(p); if (w > best) { best = w; champion = i; } });
    const u = list[unlucky], c = list[champion];
    return {
      rows: rows.map(r => ({ ...r, after: this.players[r.p].bank })),
      unlucky, champion, animation: this.animation,
      unluckyStats: u ? { loss: u.monthLoss, gain: u.monthGain, badDays: u.monthBadDays & 0xff } : null,
      championStats: c ? { cash: c.cash, bank: c.bank, wealth: this.wealth(c) } : null,
    };
  }

  /** Price index _rich4_update_price_index (docs/rules/02 §1): only ever rises. */
  updatePriceIndex() {
    if (this.rules?.noPriceIndex) { this.priceIndex = 1; return; }
    const living = this.living();
    if (!living.length) return;
    const avg = Math.trunc(living.reduce((s, p) => s + this.wealth(p), 0) / living.length);
    // 遊戲節奏 (docs/rules/36): 慢 / 快 divide by a larger / smaller fund; 原版 exactly the original's
    const candidate = this.pace === 1 ? Math.trunc(avg / this.fund) : Math.trunc(avg / (this.fund * PACE[this.pace].index));
    if (candidate > this.priceIndex) this.priceIndex = candidate;
  }

  /** Daily victory check fcn_0041d89e (docs/rules/01 §8.1). */
  private *checkVictory(): Flow {
    // 投票結算's day (派對模式, issue #147): the richest wins, whatever else the game would wait for
    if (this.settleDay && this.daysElapsed >= this.settleDay && this.settleOn) {
      if (this.coop) { yield* this.finishSide(this.richerSide()); return; }
      const best = this.richestLiving(); if (best) { yield* this.finish(best.id); return; }
    }
    const ch = this.challenge ? this.challengeTracker : undefined;
    if (ch) {
      // 挑戰模式 (docs/rules/26 §2): with a deadline the most stars when it comes (ties: the richer); without one the
      // first to 100 stars.
      const years = this.settings.challengeYears ?? 0;
      if (years && this.daysElapsed >= years * 365) {
        ch.closeMonth();
        const live = this.living();
        if (!live.length) return;
        const best = live.reduce((a, b) => (ch.stars(b) > ch.stars(a) || (ch.stars(b) === ch.stars(a) && this.wealth(b) > this.wealth(a)) ? b : a));
        yield* this.finish(best.id);
      } else if (!years && ch.winner >= 0 && ch.stars(this.players[ch.winner]) >= CHALLENGE_WIN) yield* this.finish(ch.winner);
      return;
    }
    if (this.rules?.endless || (!this.daysLimit && !this.victoryTarget)) return;
    // 協同作戰: the day limit, or anyone reaching the money target, ends it — the richer side together wins
    if (this.coop) {
      const timeUp = this.daysLimit && this.daysElapsed >= this.daysLimit;
      const rich = this.victoryTarget && this.living().some(p => this.wealth(p) >= this.victoryTarget);
      if (timeUp || rich) yield* this.finishSide(this.richerSide());
      return;
    }
    let best: Player | null = null, bestWealth = 0;
    for (const p of this.living()) {
      const w = this.wealth(p);
      if (!best || w > bestWealth) { best = p; bestWealth = w; }
    }
    if (!best) return;
    const timeUp = this.daysLimit && bestWealth !== 0 && this.daysElapsed >= this.daysLimit;
    const rich = this.victoryTarget && bestWealth >= this.victoryTarget;
    if (timeUp || rich) yield* this.finish(best.id);
  }

  /** 派對模式's 投票結算 (issue #147): the room voted for it — in this room, a turn-based game and not 大富豪模式. */
  get settleOn(): boolean { return !!this.settings.party && !this.settings.realtime && !this.world && ruleOn(this.settings.level, 'party-settle'); }

  /** The richest player still playing (by 總資產; the first on a tie), who wins a 投票結算. */
  richestLiving(): Player | undefined {
    const pool = this.players.filter(p => !p.bankrupt);
    let best: Player | undefined, bestWealth = 0;
    for (const p of pool.length ? pool : this.living()) { const w = this.wealth(p); if (!best || w > bestWealth) { best = p; bestWealth = w; } }
    return best;
  }

  /**
   * 投票結算 passed (the host's answer to the 'orders' question): `now` the game ends here, the richest the winner;
   * `days` it ends at the daily settlement SETTLE_DAYS days on (settleDay, saved), ranked the same way.
   */
  *settleVoted(opt: SettleOpt): Flow {
    if (!this.settleOn || this.over) return;
    if (opt === 'now') {
      if (this.coop) { yield* this.finishSide(this.richerSide()); return; }
      const best = this.richestLiving(); if (best) yield* this.finish(best.id); return;
    }
    if (opt === 'days' && !this.settleDay) this.settleDay = this.daysElapsed + SETTLE_DAYS;
  }

  /** 即時制's time limit (core/realtime.ts): the game ends now, `winner` the richest. */
  *finishNow(winner: number): Flow { yield* this.finish(winner); }

  /** 協同作戰: the side with the more 總資產 together (true the humans; a tie the humans). */
  richerSide(): boolean { return this.sideTotal(true) >= this.sideTotal(false); }

  /**
   * 協同作戰's end: `humans`' side wins together (the user: 「玩家聯盟對電腦聯盟」). The game's winner is that side's
   * richest still in the game (the results screen marks the whole side); `side` says which won.
   */
  private *finishSide(humans: boolean): Flow {
    const pool = this.players.filter(q => this.side(q) === humans);
    const live = pool.filter(q => !q.bankrupt);
    let best: Player | undefined;
    for (const q of live.length ? live : pool) if (!best || this.wealth(q) > this.wealth(best)) best = q;
    const winner = best?.id ?? -1, side: CoopSide = humans ? 'human' : 'cpu';
    yield* this.say(undefined, humans ? '協同作戰結束\n\n玩家聯手獲勝！' : '協同作戰結束\n\n電腦聯手獲勝！');
    for (const p of this.players) if (p.id !== winner) p.whoPlays = 0;
    const code = humans ? (this.players.filter(p => p.human).length === 1 ? 2 : 3) : 1;
    this.over = { winner, code, side };
    yield { t: 'gameover', winner, code, side };
  }

  private *finish(winner: number): Flow {
    for (const p of this.players) if (p.id !== winner) p.whoPlays = 0;
    const humans = this.players.filter(p => p.human).length;
    const humanWon = this.players[winner]?.human ?? false;
    const code = humans === 1 ? (humanWon ? 2 : 1) : humanWon ? 3 : 1;
    this.over = { winner, code };
    yield { t: 'gameover', winner, code };
  }

  /** Turn start fcn_0041c84f (docs/rules/01 §3.2) with the loan due check fcn_00436a5a (02 §8.4). */
  *turnStart(p: Player): Flow {
    this.foldChips();
    this.stocks.turnStart(p);
    // 槓桿: a price a card or news moved since may have wiped a position out (the day's own update checks too)
    yield* this.stocks.liquidate();
    if (this.over) return;
    if (!p.whoPlays) return;
    if (p.loanDue) {
      const d = daysBetween(this.date, p.loanDue);
      if (d >= 1 && d <= 3 && this.isHuman(p)) yield* this.say(p.id, d === 3 ? '您向銀行借貸的貸款即將到期，請不要忘記喔！' : `距貸款到期日還剩${d}天！`);
      if (d <= 0 && this.world && !p.loanRenewed && p.cash + p.bank < p.loan) {
        // 大富豪模式 (the user 2026-10-19: loans ended too many games): short at the due date, the bank puts it off once,
        // 30 days, the loan 10% more; then it is collected as in the original.
        p.loan = Math.trunc(p.loan * 1.1);
        p.loanDue = addDays(this.date, 30);
        p.loanRenewed = true;
        yield* this.say(p.id, '貸款到期，存款不足：銀行同意展期30天（加收10%）');
      } else if (d <= 0) {
        yield* this.say(p.id, '貸款到期日強制執行！');
        yield* this.forcedDebit(p, p.loan);
        p.loan = 0; p.loanDue = 0;
        if (this.world) p.loanRenewed = undefined;
        if (!p.whoPlays) return;
      }
    }
    if (p.hotel === 0x80) { p.hotel = 0; yield { t: 'fx', kind: 'leave-hotel', p: p.id }; yield* this.checkOut(p); } else p.hotel = tick(p.hotel);
    if (p.vanish & 0x80) { const alien = (p.vanish & 0x40) !== 0; p.vanish = 0; yield { t: 'fx', kind: 'reappear', p: p.id, data: { alien } }; }
    else if (p.vanish) { p.vanish = ((p.vanish & 0x3f) - 1) ? p.vanish - 1 : p.vanish | 0x80; }
    if (p.prison === 0x80) yield* this.release(p, 'prison'); else p.prison = tick(p.prison);
    if (p.hospital === 0x80) yield* this.release(p, 'hospital'); else p.hospital = tick(p.hospital);
    if (!this.offRoad(p)) {
      if (p.sleep === 0x80) p.sleep = 0;
      if (p.sleepwalk === 0x80) {
        p.sleepwalk = 0;
        const own = p.sleepTraffic === 1 ? p.tools[4] : p.sleepTraffic === 2 ? p.tools[5] : 1;
        if (p.sleepTraffic && own) { p.tools[p.sleepTraffic + 3] -= 1; p.traffic = p.sleepTraffic; p.dice = p.sleepDice; }
        else { p.traffic = 0; p.dice = 1; }
      }
      if (p.turtle === 0x80) p.turtle = 0;
    }
    if (p.stay === 0x80) p.stay = 0;
    if (p.bankRefused === 0x80) p.bankRefused = 0;
    if (p.noLoan === 0x80) p.noLoan = 0;
    if (p.insurance === 0x80) p.insurance = 0;
    if (p.allyDays === 0x80) this.endAlly(p);
    if (!this.offRoad(p)) { p.sleep = tick(p.sleep); p.sleepwalk = tick(p.sleepwalk); p.turtle = tick(p.turtle); }
    p.stay = tick(p.stay);
    p.bankRefused = tick(p.bankRefused);
    p.noLoan = tick(p.noLoan);
    if (p.allyDays) {
      this.addHostility(p.id, p.ally - 1, -20 * this.priceIndex);
      this.addHostility(p.ally - 1, p.id, -20 * this.priceIndex);
      p.allyDays = tick(p.allyDays);
    }
    p.insurance = tick(p.insurance);
    yield* this.objects.turnStart(p);
    yield* this.tools.turnStart(p);
    // Labs owned by this player count down and deliver their tool (01 §3.2 step 13).
    for (const f of this.board.facilities) {
      if (f.type === 4 && f.owner === p.id + 1 && f.labDays) {
        f.labDays -= 1;
        if (!f.labDays) yield* this.tools.labDone(p, this.tools.labToolId(f.labTool), f.id);
      }
    }
  }

  /**
   * A hospital / prison stay ends at the turn start: _rich4_release_player_from_hospital|prison → fcn_0040d6be
   * (hospital_utils.asm:202-213, player_utils.asm:469-508) only sets who_plays 0x10 and faces the door square; the
   * byte stays 0x80 (so the rest of this turn start counts no sleep / sleepwalk / turtle, core_actions.asm:4199) until
   * the walk out at the dispatch (walkOut, docs/rules/06 §9.3.1).
   */
  private *release(p: Player, place: 'hospital' | 'prison'): Flow {
    if (!DOOR_STEP.on) { p[place] = 0; yield { t: 'fx', kind: place === 'hospital' ? 'leave-hospital' : 'leave-prison', p: p.id }; return; }
    p.leaving = place;
  }

  /**
   * The walk out (docs/rules/06 §9.3.1): fcn_0040c912 sees 0x10 and calls fcn_0040dd1f (rich4.asm:6584-6587), one step
   * with no dice from the building onto the door square p.node (fcn_0040c05c 0x10 branch, rich4.asm:5929-5941; the
   * stay bytes +50..+53 are cleared on the way, rich4.asm:6142-6146). That step is handled as the last step of a walk
   * (R = 0, _rich4_player_move_one_step_done): beggar, the carried bomb, the object on the square (mine, roadblock,
   * dog, gift, chest, time bomb, gods). There is no stop event (fcn_00418e7f: fcn_0040c912(1) is 0 with 0x30). The end
   * of that walk (fcn_00418ebd, rich4.asm:11729-11764) runs fcn_0040f381 and fcn_00448a7e on the square, clears 0x30
   * and gives the same player the turn again — unless the square sent them back in (admission clears 0x30,
   * hospital_utils.asm:66), which ends the turn.
   */
  private *walkOut(p: Player): Flow {
    const place = p.leaving!;
    delete p.leaving;
    this.clearStays(p);
    yield { t: 'fx', kind: place === 'hospital' ? 'leave-hospital' : 'leave-prison', p: p.id };
    yield* this.stepDone(p, 0);
    if (!p.whoPlays || this.over || this.offRoad(p)) return;
    yield* this.objects.landEffect(p); // fcn_0040f381 (rich4.asm:11750): nothing on a hospital / prison square
    yield* this.tools.construction(p); // fcn_00448a7e (rich4.asm:11758): likewise
  }

  // ---------------------------------------------------------------- one turn

  /** Dispatch fcn_00418c55 (docs/rules/01 §3.3-§3.5). */
  *playerTurn(p: Player): Flow {
    if (this.isOut(p)) return;
    yield { t: 'turn', p: p.id };
    if (this.isBeggar(p)) { yield* this.revive(p); if (this.over) return; }
    // 派對模式: 取消托管 is an answer, so every phone takes it at the same point (the user 2026-10-19).
    if (this.settings.party && p.whoPlays === 1 && p.autopilot && (yield ask({ t: 'auto-turn', p: p.id })) === 1) p.autopilot = false; // 1 = 取消托管
    // 派對模式's 途中加入 (the user 2026-11-03): a computer's turn first asks whether a player who joined the game takes
    // the seat over (the room's host answers, so every phone switches at the same point): from now on a human's.
    if (this.settings.party && this.settings.dropIn && !this.coop && !p.human && p.whoPlays) {
      const a = (yield ask({ t: 'seat', p: p.id })) as { nick?: string } | 0 | undefined;
      if (a && typeof a === 'object') {
        const was = this.name(p.id);
        p.human = true; p.autopilot = false;
        if (p.whoPlays === 2) p.whoPlays = 1;
        p.nick = typeof a.nick === 'string' && a.nick ? a.nick.slice(0, 14) : undefined;
        yield { t: 'fx', kind: 'seat-taken', p: p.id, data: { was, name: this.name(p.id) } };
        yield* this.say(p.id, `真人玩家 ${this.name(p.id)} 接替了電腦 ${was}`, `真人玩家 ${this.name(p.id)} 接替了電腦 ${was}`);
      }
    }
    if (!p.placed) yield* this.airdrop(p);
    if (p.leaving) {
      // Out of the hospital / prison: the door square first; sent back in by it, the turn is over (06 §9.3.1).
      yield* this.walkOut(p);
      if (this.over || !p.whoPlays || this.offRoad(p) || (this.world && !this.here(p))) return;
    }
    if (this.offRoad(p) || p.sleep) {
      const [what, n] = p.hotel ? [this.rules?.stayLabel?.(this, p) ?? '住宿中', p.hotel] : p.prison ? ['坐牢中', p.prison] : p.hospital ? ['住院中', p.hospital] : p.sleep ? ['冬眠中', p.sleep] : [this.rules?.vanishLabel?.(this, p) ?? '消失中', p.vanish & 0x3f];
      this.tools.storeState(p);
      yield* this.say(p.id, `${this.name(p.id)}${what}……還剩${(n & 0x7f) + 1}天！`);
      return;
    }
    if (p.sleepwalk) { yield* this.depart(p); return; }
    if (this.rules?.turnHold && (yield* this.rules.turnHold(this, p))) return; // 歌舞伎町: 處理事務中 (docs/rules/21 §2.2)
    let human = this.isHuman(p);
    if (human) {
      for (;;) {
        const maxDice = p.traffic === 3 ? 1 : p.traffic + 1;
        const fullSpeed = this.rules?.fullSpeedOffered?.(this, p);   // 盛世起航: the sail's 全速前進
        const a = (yield ask({ t: 'turn', p: p.id, maxDice, canUseCard: p.cards.length > 0, canUseTool: p.tools.some(Boolean), ...(fullSpeed ? { fullSpeed } : {}) })) as TurnAnswer | undefined;
        // 派對模式: a late answer to an earlier question (a player dropped: 「Cannot use 'in' operator」, room 6425) asks again.
        if (typeof a === 'number') continue;
        if (!a || 'dice' in a) { if (a?.dice) p.dice = Math.max(1, Math.min(maxDice, a.dice)); this.rules?.turnAnswered?.(this, p, a); break; }
        if ((a.action === 'card' || a.action === 'tool') && this.isBeggar(p)) yield* this.say(p.id, '卡片和道具先存著，東山再起之後才能用');
        else if (a.action === 'nav') { if (this.rules?.turnNav) yield* this.rules.turnNav(this, p, String(a.to ?? '')); }
        else if (a.action === 'card') yield* this.cards.humanUse(p);
        else if (a.action === 'tool') yield* this.tools.humanUse(p);
        // Leaving the stock screen or the trade board checks for a new bank operator (rich4_ui_stock.asm:3043,
        // rich4_ui_sale.asm:5627).
        else if ((a.action === 'stock' || a.action === 'trade') && this.isBeggar(p)) yield* this.say(p.id, '乞丐不能買賣股票和地產');
        else if ((a.action === 'stock' || a.action === 'trade') && this.rules?.marketsOff?.(this, p)) yield* this.say(p.id, '出海以後，城裡的股票和地產就不能買賣了');
        else if (a.action === 'stock') { yield* this.stocks.humanMarket(p); if (!this.over) yield* this.financeRecall(); }
        else if (a.action === 'trade' && this.noMarket) yield* this.say(p.id, '這一局沒有黑市');
        else if (a.action === 'trade') { yield* this.blackMarket.humanMarket(p); if (!this.over) yield* this.financeRecall(); }
        else if (a.action === 'surrender') { yield* this.surrender(p); return; }
        else if (a.action === 'autopilot') { p.autopilot = true; break; } // 托管: the computer plays from here
        if (this.over || !p.whoPlays) return;
        if (this.world && !this.here(p)) return; // 大富豪模式: gone to another city (時空機, 17 §3.6)
        const pending = this.tools.pending;
        this.tools.pending = 'none';
        if (pending === 'land') { yield* this.land(p); return; }
        if (pending === 'depart') break;
        if (this.offRoad(p) || p.sleep || p.sleepwalk) return;
        // A stay card on oneself only sets +0x38 = 0x80: the turn stays open (other cards and tools can still be
        // used) and GO shows its stopped face; pressing GO then stays in place (rich4_card_tingliuka.asm, fcn_0040dd1f).
      }
      human = this.isHuman(p);
    }
    if (!human && this.isBeggar(p)) this.aiChooseDice(p); // 托管 beggar: no stocks, no market, just the dice
    else if (!human && this.rules?.marketsOff?.(this, p)) { /* 盛世起航, at sea: the ship just sails (its dice are the map's) */ }
    else if (!human && this.smartAi(p)) {
      // The smarter computer (派對模式, 中級 / 困難; core/smart-ai.ts): its own stock, card and tool play, then its dice.
      yield* this.smart.beforeDice(p);
      if (this.over || !p.whoPlays || this.offRoad(p) || p.sleep || p.sleepwalk) return;
      const pending = this.tools.pending;
      this.tools.pending = 'none';
      if (pending === 'land') { yield* this.land(p); return; }
      if (pending !== 'depart') this.smart.chooseDice(p);
    } else if (!human) {
      // Computer turn (01 §3.5): stocks, then a card or a tool, then dice.
      if (!(this.rules?.aiShares && (yield* this.rules.aiShares(this, p)))) yield* this.stocks.aiTrade(p);
      if (this.over) return;
      yield* this.financeRecall(); // rich4.asm:11632, right after the computer's buying and selling
      if (this.over) return;
      // Where the original runs the trade board for computers; the black market uses its own random stream.
      if (!this.noMarket) yield* this.blackMarket.aiTurn(p);
      if (this.over) return;
      // 大富豪模式 (docs/rules/17 §3.4): a computer that wants to travel may aim at the station / airport with the
      // remote dice first (world only; a normal game draws its rand() here as before).
      if (this.world && (yield* this.world.hooks.aiAim(this, p))) { /* the remote dice is set */ }
      else if (this.rng.rand() & 1) yield* this.cards.aiUse(p); else yield* this.tools.aiUse(p);
      if (this.over || !p.whoPlays || this.offRoad(p) || p.sleep || p.sleepwalk || (this.world && !this.here(p))) return;
      const pending = this.tools.pending;
      this.tools.pending = 'none';
      if (pending === 'land') { yield* this.land(p); return; }
      // The remote dice fixes the roll, so the dice-count choice (and its rand call) is skipped.
      if (pending !== 'depart') this.aiChooseDice(p);
    }
    yield* this.depart(p);
  }

  /** First landing fcn_0040829d (docs/rules/01 §2.5): a random free node and a random neighbour as the way in. */
  private *airdrop(p: Player): Flow {
    const start = this.rules?.startNode?.(this, p);   // 盛世起航 · 航海圖: a square of 南洋's open water
    const node = start ? this.node(start) : this.randomFreeNode(undefined, 0);
    const ways = node.adjacent.filter(Boolean);
    p.node = node.id;
    p.lastNode = ways[this.rng.below(ways.length)];
    const from = this.node(p.lastNode);
    p.dir = Game.direction(node.x - from.x, node.y - from.y);
    p.placed = true;
    p.whoPlays = p.human ? 1 : 2;
    yield { t: 'airdrop', p: p.id, node: node.id };
  }

  /** AI dice choice fcn_004221c0 (docs/rules/01 §5.3), predicting five nodes ahead (fcn_0040b221). */
  private aiChooseDice(p: Player) {
    const vehicle = p.traffic & 3;
    if (vehicle !== 1 && vehicle !== 2) return;
    const bomb = p.bomb ? this.objects.slots[p.bomb - 1]?.life ?? 0 : 0;
    if (p.bomb) { p.dice = bomb < 15 ? 1 : vehicle === 2 ? 3 : 2; return; }
    let at = p.node, from = p.lastNode, good = 0, bad = 0;
    const walk = this.forks.walk(p.id);
    for (let i = 0; i < 5; i++) {
      const next = this.peekNext(p.id, at, from, walk);
      from = at; at = next;
      const n = this.node(at), land = landOf(this.board, n), fac = facilityOf(this.board, n);
      const owner = land ? land.owner : fac ? fac.owner : -1;
      if (owner === 0 || owner === p.id + 1) good++; else if (owner > 0) bad++;
    }
    if (vehicle === 2) {
      p.dice = 3;
      if (good === 0 && bad > 2) p.dice = 2 + (this.rng.rand() & 1);
      else if (good >= 2 && bad <= 1) p.dice = 1;
    } else {
      p.dice = 2;
      if (good >= 2 && bad <= 1) p.dice = 1;
    }
  }

  /** Departure fcn_0040dd1f and the movement state machine (docs/rules/01 §3.6-§3.7, §5.1, §6, §7). */
  private *depart(p: Player): Flow {
    this.tools.storeState(p);
    if (p.stay) { yield* this.land(p); return; }
    if (this.rules?.course) yield* this.rules.course(this, p);   // 盛世起航 at sea
    let steps: number;
    if (p.turtle) steps = 1;
    else {
      const forced = this.tools.remoteDice;
      this.tools.remoteDice = 0;
      const own = !forced && this.rules?.rollDice ? yield* this.rules.rollDice(this, p) : undefined; // 歌舞伎町's dice tools; 清明上河's forced dice (a 遙控骰子 wins)
      let values = forced ? [forced] : own ?? Array.from({ length: p.dice }, () => this.rng.rand() % 6 + 1);
      // The modifier's next roll (core/forced-roll.ts). The remote dice tool is the player's own choice, so it wins
      // and the setting waits for the next ordinary roll.
      const mod = forced ? undefined : takeForcedRoll(p);
      if (mod) values = values.map((v, i) => mod[i] ?? v);
      yield { t: 'dice', p: p.id, values };
      steps = values.reduce((a, b) => a + b, 0);
    }
    this.diceTotal = steps;
    while (steps > 0) {
      const next = this.walkNext(p.id, p.node, p.lastNode);
      const from = this.node(p.node), to = this.node(next);
      p.lastNode = p.node; p.node = next;
      p.dir = Game.direction(to.x - from.x, to.y - from.y);
      steps -= 1;
      yield { t: 'step', p: p.id, from: from.id, to: to.id, dir: p.dir, left: steps };
      steps = yield* this.stepDone(p, steps);
      if (!p.whoPlays || this.over || this.offRoad(p)) return;
    }
    yield* this.land(p);
  }

  /** Per-step handling _rich4_player_move_one_step_done (docs/rules/01 §7.1). Returns the remaining steps. */
  private *stepDone(p: Player, left: number): Flow<number> {
    const n = this.node(p.node);
    if (n.event === 14 && !p.sleepwalk && left !== 0 && this.objects.at(n.id)?.type !== 16 && !this.isBeggar(p) && !this.bankClosed()) {
      yield* this.indoors(p, this.atm(p));
      if (this.over) return 0;
    }
    // 派對模式's 乞丐: the beggar walking by, or by the beggar (beggarRule)
    for (const q of this.players) {
      if (q.id === p.id || !q.placed || q.node !== n.id || this.offRoad(q) || !q.whoPlays) continue;
      if (this.isBeggar(p) && !q.bankrupt) yield* this.beg(p, q);
      else if (this.isBeggar(q) && !p.bankrupt) yield* this.beg(q, p);
      if (this.over || !p.whoPlays) return 0;
    }
    const other = this.players.find(q => q.id !== p.id && q.placed && q.node === n.id && !this.offRoad(q));
    if (other && this.isOut(other) && left === 0) {
      const alms = 1000 * this.priceIndex;
      yield* this.say(p.id, `施捨給乞丐${alms}元`);
      yield* this.transfer(p.id, -1, alms, 0, '施捨');
      const to = this.randomFreeNode(n);
      other.node = to.id;
      yield { t: 'teleport', p: other.id, node: to.id };
      if (!p.whoPlays) return 0;
    }
    const rest = yield* this.objects.step(p, left);
    return this.rules?.step ? yield* this.rules.step(this, p, rest) : rest; // 歌舞伎町: 黑幫 (docs/rules/21 §4.1)
  }

  // ---------------------------------------------------------------- stopping

  /**
   * Stop event dispatch _rich4_handle_player_land_on_node (docs/rules/01 §7.2, 02 §2, 06 §1). Public for a map's
   * forced arrivals that count as a stop (歌舞伎町's 拉客仔 and its fate moves: the square, then the gods' effect).
   */
  *land(p: Player): Flow {
    const n = this.node(p.node);
    this.checkedIn = false;
    if (p.sleepwalk && n.event !== 0) return;
    if (this.isBeggar(p)) { yield* this.beggarLands(p, n); return; }
    if (this.rules?.landSquare && (yield* this.rules.landSquare(this, p, n))) return; // 大富翁城 (docs/rules/19 §4.4)
    switch (n.event) {
      case 0:
        yield* this.landOnProperty(p, n);
        if (!p.whoPlays || this.over) return;
        yield* this.objects.landEffect(p);
        yield* this.tools.construction(p);
        { const f = facilityOf(this.board, n);
          if (f && f.owner === p.id + 1 && f.type === 4 && f.level >= 1 && !(f.tmpState & 0xf) && !p.sleepwalk) yield* this.tools.labStop(p, f.id); }
        break;
      case 2: yield* this.events.news(p); break;
      case 3: yield* this.events.fate(p); break;
      case 4: yield* this.places.prisonStop(p); break;
      case 5: yield* this.places.hospitalStop(p); break;
      case 6: case 7: case 8: yield* this.places.miniGame(p, n.event); break;
      case 9: yield* this.indoors(p, this.places.lotteryStop(p)); break;
      case 10: case 11: case 12: {
        const amount = n.event === 10 ? 50 : n.event === 11 ? 30 : 10;
        p.points = (p.points + amount) & 0xffff;
        yield { t: 'points', p: p.id, amount };
        break;
      }
      case 13: {
        const id = yield* this.cards.receiveRandom(p);
        if (id) yield { t: 'fx', kind: 'card-received', p: p.id, data: { card: id } };
        break;
      }
      case 14:
        if (this.bankClosed()) { if (this.isHuman(p)) yield* this.say(p.id, '今天是週末，銀行不開門'); break; }
        if (this.rules?.chipsOnly) { if (this.isHuman(p)) yield* this.say(p.id, '大富翁城只用籌碼，銀行不辦存款和貸款'); break; }
        yield* this.indoors(p, (function* (g: Game): Flow { yield* g.atm(p); if (!g.over && p.whoPlays) yield* g.bankCounter(p); })(this)); break;
      case 15: yield* this.indoors(p, this.tools.shop(p)); break;
      case 16: yield* this.indoors(p, this.places.magicHouse(p)); break;
      case 17: case 18: if (this.world) yield* this.world.hooks.travelSquare(this, p, 0); break;
    }
  }

  /**
   * 即時制: a human in a screen that hides the board (a shop, the bank, the magic house, the lottery) cannot be hit by
   * others' cards, magic or a missile lock meanwhile (the user 2026-11-08: they cannot see what is going on outside).
   */
  private *indoors(p: Player, f: Flow): Flow {
    if (!this.rt || !this.isHuman(p)) { yield* f; return; }
    this.rt.indoors(p.id, 1);
    try { yield* f; } finally { this.rt.indoors(p.id, -1); }
  }

  private *landOnProperty(p: Player, n: BoardNode): Flow {
    const land = landOf(this.board, n), fac = facilityOf(this.board, n), company = companyOf(this.board, n);
    if (land) yield* this.landOnLot(p, land);
    else if (fac) yield* this.landOnFacility(p, fac);
    else if (company) yield* this.stocks.landOnCompany(p, company);
  }

  private landLimit(): number { return LAND_LIMIT_MONTHS[this.settings.landLimitIndex]; }

  /** Ordinary land: buy, build, or pay the street toll (docs/rules/02 §3). */
  *landOnLot(p: Player, land: Land): Flow {
    const me = p.id + 1, god = this.objects.godType(p);
    if (land.owner === 0) {
      if (p.sleepwalk || god === 12) return;
      const price = (land.price + land.level * land.perLevel) * this.priceIndex;
      if (price > p.cash) { if (this.isHuman(p)) yield* this.say(p.id, '您的現金不足！'); return; }
      const ref = land.id + 2000;
      if (!(yield* this.rtQueue(p, ref, land.name, () => land.owner !== 0))) return;
      this.rt?.claim(ref, p.id);
      const yes = this.isHuman(p)
        ? (yield ask({ t: 'yesno', p: p.id, kind: 'buy-land', text: `${land.name}\n\n費用:${price}元\n\n是否買下此地？`, price })) as boolean
        : this.rules?.aiSpend?.(this, p, price, 'buy') ?? (this.smartAi(p) ? this.smart.wantsToBuy(p, price, land) : this.aiCanAfford(p, price));
      this.rt?.release(ref, p.id);
      if (!yes) return;
      if (!(yield* this.rtStill(p, price, () => (land.owner ? `${land.name}已經被${this.name(land.owner - 1)}買走了` : null)))) return;
      if (yield* this.investmentBlocked(p)) return;
      land.owner = me;
      if (this.landLimit()) land.expire = addMonths(this.date, this.landLimit());
      p.cash -= price;
      yield { t: 'buy', p: p.id, kind: 'land', id: land.id, price };
      yield* this.blessing(p, land.id + 2000);
      return;
    }
    if (land.owner === me) {
      if (land.level >= 5 || land.chain || p.sleepwalk) return;
      const cost = land.perLevel * this.priceIndex;
      if (cost > p.cash) { if (this.isHuman(p)) yield* this.say(p.id, '您的現金不足！'); return; }
      const yes = this.isHuman(p)
        ? (yield ask({ t: 'yesno', p: p.id, kind: 'upgrade-land', text: `${land.name}\n\n升級費用:${cost}元\n\n是否升級？`, price: cost })) as boolean
        : this.rules?.aiSpend?.(this, p, cost, 'build') ?? (this.smartAi(p) ? this.smart.wantsToBuild(p, cost) : true); // computers always build when they have the cash
      if (!yes) return;
      if (!(yield* this.rtStill(p, cost, () => (land.owner !== me ? `${land.name}已經不是你的了` : land.level >= 5 ? '已經蓋到頂了' : null)))) return;
      if (yield* this.investmentBlocked(p)) return;
      p.cash -= cost;
      land.level += 1;
      yield { t: 'build', p: p.id, kind: 'land', id: land.id, level: land.level, cost };
      yield* this.blessing(p, land.id + 2000);
      return;
    }
    yield* this.payToll(p, land);
  }

  /** 城市決戰 (大富豪模式, core/finale.ts): tolls and facility fees ×2 every 20 days of it; 1 anywhere else. */
  tollBoost(): number { return this.world?.hooks.tollBoost?.() ?? PACE[this.pace].toll; }

  /** Street toll (docs/rules/02 §3.3): one owner's lots sharing the street name add up; chain stores count 2000 each. */
  calcToll(ownerPlus1: number, name: string | null): number {
    let sum = 0;
    for (const l of this.board.lands) {
      if (l.owner !== ownerPlus1) continue;
      if (name === null) { if (l.chain) sum += 2000; } else if (!l.chain && l.name === name) sum += l.tolls[l.level];
    }
    return sum * this.priceIndex;
  }

  private *payToll(p: Player, land: Land): Flow {
    // 清明上河's 梁山令 (穆弘 / 侯健): the street's toll goes to another player for some days — no ally share then
    const payee = this.rules?.tollPayee?.(this, land);
    if (payee !== undefined) { yield* this.payTollTo(p, land, this.players[payee]); return; }
    const owner = this.players[land.owner - 1];
    if (!(yield* this.ownerCollects(owner, land.tmpState, '過路費'))) return;
    let base = this.calcToll(land.owner, land.chain ? null : land.name);
    // (協同作戰: an ally who is the payer's teammate takes no share)
    const allyPart = owner.ally && !this.teammates(p, owner.ally - 1) ? this.calcToll(owner.ally, land.chain ? null : land.name) : 0;
    if (land.tmpState) base *= 2;
    if (this.rules?.tollFactor) base = Math.round(base * this.rules.tollFactor(this, land)); // 歌舞伎町 (docs/rules/21 §6, §7.5)
    base = this.debtToll(owner, base);
    const total = Math.round((base + allyPart) * this.tollBoost());
    // The owner's (and ally's) lots of this street, or all their chain stores, flash first when there is more
    // than one, to show the toll is the whole street's (rich4_player_core_actions.asm:550-661, fcn_00451985).
    const linked = this.board.lands.filter(l => (l.owner === land.owner || (owner.ally > 0 && l.owner === owner.ally))
      && (land.chain ? l.chain : !l.chain && l.name === land.name)).map(l => l.id + 2000);
    if (linked.length > 1) yield { t: 'fx', kind: 'toll-street', p: p.id, data: { refs: linked } };
    // A message box naming the owner (the original shows 「請付%d元」; the remake says whose land it is).
    yield* this.say(undefined, `這塊地屬於${this.name(owner.id)}\n請付過路費${total}元`);
    const paid = yield* this.collect(p, owner, total, '過路費', true);
    if (paid === null) return;
    if (owner.ally && total && (allyPart > 0 || !this.coop)) {
      const allyShare = Math.trunc((paid.amount * allyPart) / total);
      yield* this.transfer(paid.payer, land.owner - 1, paid.amount - allyShare, 0, '過路費');
      yield* this.transfer(paid.payer, owner.ally - 1, allyShare, 0, '過路費');
    } else {
      yield* this.transfer(paid.payer, land.owner - 1, paid.amount, 0, '過路費');
    }
    land.lastToll = paid.amount;
  }

  /** A toll collected by `payee` instead of the owner (MapRules.tollPayee): the street's toll, paid as any toll. */
  private *payTollTo(p: Player, land: Land, payee: Player): Flow {
    if (!(yield* this.ownerCollects(payee, land.tmpState, '過路費'))) return;
    let base = this.calcToll(land.owner, land.chain ? null : land.name);
    if (land.tmpState) base *= 2;
    if (this.rules?.tollFactor) base = Math.round(base * this.rules.tollFactor(this, land));
    const total = Math.round(base * this.tollBoost());
    yield* this.say(undefined, `${land.name}插了梁山旗\n過路費${total}元歸${this.name(payee.id)}`);
    const paid = yield* this.collect(p, payee, total, '過路費', true);
    if (paid === null) return;
    yield* this.transfer(paid.payer, payee.id, paid.amount, 0, '過路費');
    land.lastToll = paid.amount;
  }

  /**
   * The payment chain shared by tolls and fees (docs/rules/02 §3.7): payer's god, hostility, passive cards,
   * Death/treasure chest paying instead, and nobody pays oneself or one's ally. Returns null when nothing is paid.
   */
  *collect(p: Player, owner: Player, total: number, fee: string, cardsAllowed: boolean): Flow<{ payer: number; amount: number } | null> {
    let amount = this.godModify(p, total);
    if (amount !== total) yield* this.say(p.id, this.rules?.godFeeText?.(this, p, fee, total, amount) ?? (amount === 0 ? `${fee}免付！` : `${fee}改為${amount}元`));
    if (amount === 0) return null;
    this.addHostility(p.id, owner.id, Math.trunc(amount / 100));
    let payer = p.id;
    if (cardsAllowed) {
      const r = yield* this.cards.tollPassive(p, owner.id, amount);
      payer = r.payer; amount = r.amount;
      if (amount === 0) return null;
    }
    const death = this.objects.deathPayer(this.players[payer]);
    if (death !== null) { yield* this.say(undefined, `死神顯靈\n\n由${this.name(death)}賠償${fee}`); payer = death; }
    if (payer === owner.id || payer === owner.ally - 1 || this.teammates(payer, owner)) return null;
    return { payer, amount };
  }

  /** Owner exemptions _rich4_check_pay_toll_to_owner (docs/rules/02 §3.4). Returns true when the fee is due. */
  *ownerCollects(owner: Player, tmpState: number, fee: string): Flow<boolean> {
    const name = this.name(owner.id);
    const reason =
      tmpState >> 4 && tmpState & 0xf ? `房屋查封中，免收${fee}！`
      : owner.ally === this.current + 1 ? `與${name}同盟中，免收${fee}！`
      : this.teammates(owner, this.current) ? `${name}是隊友，免收${fee}！`
      : this.objects.godType(owner) === 15 ? `死神顯靈，免收${fee}！`
      : owner.hotel ? `${name}住宿中，免收${fee}！`
      : owner.vanish ? `${name}消失中，免收${fee}！`
      : owner.prison ? `${name}坐牢中，免收${fee}！`
      : owner.hospital ? `${name}住院中，免收${fee}！`
      : owner.sleep ? `${name}冬眠中，免收${fee}！`
      : owner.sleepwalk ? `${name}夢遊中，免收${fee}！`
      : null;
    if (reason) { yield* this.say(undefined, reason); return false; }
    return true;
  }

  /** Payer's god fcn_0041d709 (docs/rules/02 §3.5). */
  godModify(p: Player, amount: number): number {
    switch (this.objects.godType(p)) {
      case 1: return amount >> 1;
      case 2: return 0;
      case 5: return amount + (amount >> 1);
      case 6: return amount * 2;
      default: return amount;
    }
  }

  /** fcn_0040fa61: misfortune gods and Death make investments fail. */
  *investmentBlocked(p: Player): Flow<boolean> {
    const god = this.objects.godType(p);
    if (god !== 7 && god !== 8 && god !== 15) return false;
    yield* this.say(p.id, `${['', '', '', '', '', '', '', '小衰神', '大衰神', '', '', '', '', '', '', '死神'][god]}顯靈\n\n投資失敗！`);
    return true;
  }

  /** fcn_0040f8be: a fortune god adds one more level for free after paying to buy or build. */
  *blessing(p: Player, ref: number): Flow {
    const god = this.objects.godType(p);
    if (god !== 3 && god !== 4) return;
    const level = this.freeUpgrade(ref);
    if (level >= 0) yield { t: 'fx', kind: 'blessing', p: p.id, data: { ref, level: level & 0x7f } };
  }

  /** Computer's buy rule fcn_0041d7d4 (docs/rules/02 §12.1). */
  aiCanAfford(p: Player, price: number): boolean {
    const reserve = Math.min(Math.trunc(this.fund * 0.05), 7000) * this.priceIndex;
    return p.cash + p.bank - price > reserve;
  }

  /** Large plots (docs/rules/02 §4). */
  *landOnFacility(p: Player, f: Facility): Flow {
    // 大富翁城 (docs/rules/19): its plots are casinos, handled by core/finale.ts.
    if (this.rules?.landOnFacility && (yield* this.rules.landOnFacility(this, p, f))) return;
    const me = p.id + 1, god = this.objects.godType(p);
    if (f.owner === 0) {
      if (p.sleepwalk || god === 12) return;
      const price = f.price * this.priceIndex;
      if (price > p.cash) { if (this.isHuman(p)) yield* this.say(p.id, '您的現金不足！'); return; }
      const fref = f.id + 4000;
      if (!(yield* this.rtQueue(p, fref, f.name, () => f.owner !== 0))) return;
      this.rt?.claim(fref, p.id);
      const yes = this.isHuman(p)
        ? (yield ask({ t: 'yesno', p: p.id, kind: 'buy-facility', text: `${f.name}\n\n費用:${price}元\n\n是否買下此地？`, price })) as boolean
        : this.rules?.aiSpend?.(this, p, price, 'buy') ?? (this.smartAi(p) ? this.smart.wantsToBuy(p, price, undefined, f.name) : this.aiCanAfford(p, price));
      this.rt?.release(fref, p.id);
      if (!yes) return;
      if (!(yield* this.rtStill(p, price, () => (f.owner ? `${f.name}已經被${this.name(f.owner - 1)}買走了` : null)))) return;
      if (yield* this.investmentBlocked(p)) return;
      f.owner = me;
      if (this.landLimit()) f.expire = addMonths(this.date, this.landLimit());
      p.cash -= price;
      yield { t: 'buy', p: p.id, kind: 'facility', id: f.id, price };
      return;
    }
    if (f.owner === me) {
      if (p.sleepwalk) return;
      if (f.level === 0) {
        const cost = f.price * this.priceIndex;
        if (cost > p.cash) { if (this.isHuman(p)) yield* this.say(p.id, '您的現金不足！'); return; }
        if (!this.isHuman(p) && !(this.rules?.aiSpend?.(this, p, cost, 'build') ?? (!this.smartAi(p) || this.smart.wantsToBuild(p, cost)))) return;
        const resort = this.world ? this.world.hooks.resort(this) : 1;
        f.type = this.isHuman(p)
          ? Math.max(0, Math.min(4, Number(yield ask({ t: 'facility-type', p: p.id, price: cost,
            ...(resort > 1 ? { text: `建設費用 ${cost} 元・度假勝地：旅館收入×${resort}` } : {}) })) || 0))
          : this.rules?.aiFacilityType?.(this, p, f) ?? (this.smartAi(p) ? this.smart.facilityType(p, f) : this.rng.rand() % 4 + 1);
        // A computer builds a hotel in a resort city (the draw above is kept, so the rand() sequence is the same).
        if (resort > 1 && !this.isHuman(p)) f.type = 1;
        if (!(yield* this.rtStill(p, cost, () => (f.owner !== me ? `${f.name}已經不是你的了` : f.level ? '已經蓋好了' : null)))) return;
        if (yield* this.investmentBlocked(p)) return;
        f.level = 1;
        p.cash -= cost;
        yield { t: 'build', p: p.id, kind: 'facility', id: f.id, level: 1, cost };
        yield* this.blessing(p, f.id + 4000);
        return;
      }
      if (f.level >= this.facilityTop(f)) return;
      const cost = f.fees[0] * this.priceIndex;
      if (cost > p.cash) { if (this.isHuman(p)) yield* this.say(p.id, '您的現金不足！'); return; }
      const yes = this.isHuman(p)
        ? (yield ask({ t: 'yesno', p: p.id, kind: 'upgrade-facility', text: `${f.name}\n\n升級費用:${cost}元\n\n是否升級？`, price: cost })) as boolean
        : this.rules?.aiSpend?.(this, p, cost, 'build') ?? (this.smartAi(p) ? this.smart.wantsToBuild(p, cost) : true);
      if (!yes) return;
      if (!(yield* this.rtStill(p, cost, () => (f.owner !== me ? `${f.name}已經不是你的了` : f.level >= this.facilityTop(f) ? '已經蓋到頂了' : null)))) return;
      if (yield* this.investmentBlocked(p)) return;
      p.cash -= cost;
      f.level += 1;
      yield { t: 'build', p: p.id, kind: 'facility', id: f.id, level: f.level, cost };
      yield* this.blessing(p, f.id + 4000);
      return;
    }
    if (f.level < 1 || f.type < 1 || f.type > 3) return;
    const owner = this.players[f.owner - 1];
    const fee = ['', '住宿費', '購物費', '加油費'][f.type];
    if (!(yield* this.ownerCollects(owner, f.tmpState, fee))) return;
    let rate = Math.round(f.fees[f.level] * this.priceIndex * this.tollBoost());
    // 大富豪模式: a resort city's hotels earn more (沖繩, docs/rules/17 §2.4).
    if (this.world && f.type === 1) rate = Math.round(rate * this.world.hooks.resort(this));
    if (f.tmpState && f.type !== 3) rate *= 2;
    rate = this.debtToll(owner, rate);
    let amount = 0, days = 0;
    // Message boxes, 1500 ms (core_actions:1296-1382).
    // The wheel first (fcn_0044090e with the owner's name, core_actions:1270-1330), then the message box.
    if (f.type === 1) {
      days = yield* this.spin(WheelKind.hotel, this.name(owner.id));
      if (this.hotelBossFree(p)) yield* this.say(undefined, this.hotelBossLine(days));
      else { amount = rate * days; yield* this.say(undefined, `休息${days}天\n\n費用${amount}元！`); }
    }
    else if (f.type === 2) { const mult = yield* this.spin(WheelKind.shopping, this.name(owner.id)); amount = rate * mult; yield* this.say(undefined, `您的消費金額為\n\n${rate}x${mult}倍=${amount}元`); }
    else {
      const vehicle = p.traffic & 3;
      amount = vehicle && vehicle < 3 ? this.debtToll(owner, 500 * (1 << (vehicle - 1)) * this.diceTotal * this.priceIndex) : 0;
      if (amount) yield* this.say(undefined, `董事長${this.name(owner.id)} 請付${amount}元加油費`);
    }
    if (f.type === 1 && REMAKE_HOTEL.on) {
      // The remake (02 §4.3): the stay takes the passive cards; framed, the other player stays.
      const stayer = amount ? yield* this.hotelPay(p, owner, f, amount, fee) : p;
      if (stayer && days && stayer.whoPlays && !this.over) yield* this.checkIn(stayer, p, f, days, false);
      return;
    }
    const paid = amount ? yield* this.collect(p, owner, amount, fee, f.type !== 1) : null;
    if (paid) f.lastFee = yield* this.transfer(paid.payer, f.owner - 1, paid.amount, 0, fee);
    if (f.type === 1 && days && p.whoPlays && !this.over) yield* this.checkIn(p, p, f, days, false);
  }

  /** ＨＯＴＥＬ１１'s 董事長 (派對模式, the user 2026-11-07): stays at the others' hotels as anyone, and pays nothing. */
  hotelBossFree(p: Player): boolean { return this.stocks.isHotelBoss(p); }
  /** What the hotel says to its alliance's 董事長. */
  hotelBossLine(days: number): string { return `休息${days}天\n\n歡迎董事長光臨本酒店！\n本次住宿全部免單`; }

  /** 即時制 (core/realtime.ts): the clock's side of the rules (lots being decided on); none in the turn-based game. */
  rt?: RtHooks;
  /** 即時制: the clock (ms) at the last save, where a loaded game's clock goes on (core/realtime.ts). */
  rtNow = 0;

  /**
   * 即時制: a lot or a large plot nobody owns, reached while another player still decides on it (the user 2026-11-07):
   * the first has 5 s; meanwhile a human may queue (wait for them) or walk on, a computer walks on. False: no offer.
   */
  private *rtQueue(p: Player, ref: number, name: string, owned: () => boolean): Flow<boolean> {
    const rt = this.rt;
    if (!rt) return true;
    const held = rt.heldBy(ref, p.id);
    if (held < 0) return true;
    if (!this.isHuman(p)) return false;
    const wait = Number(yield ask({ t: 'choose', p: p.id, title: `${this.name(held)}正在考慮買${name}`, options: [{ label: '排隊等', value: 1 }, { label: '繼續走', value: 0 }], cancellable: false }));
    if (wait !== 1) return false;
    while (rt.heldBy(ref, p.id) >= 0 && !owned()) yield { t: 'fx', kind: 'rt-wait', p: p.id };
    if (owned()) { yield* this.say(p.id, `${name}已經被買走了`); return false; }
    return true;
  }

  /** 即時制: after a decision others went on meanwhile — the lot may be gone, the cash spent. True: go ahead. */
  private *rtStill(p: Player, cost: number, gone: () => string | null): Flow<boolean> {
    if (!this.rt) return true;
    const who = gone();
    if (who !== null) { yield* this.say(p.id, who); return false; }
    if (cost > p.cash) { yield* this.say(p.id, '您的現金不足！'); return false; }
    return true;
  }

  /** Set by a stay begun on this landing (土地公 then waits for the check-out, REMAKE_HOTEL). */
  checkedIn = false;

  /**
   * A hotel stay's fee with the passive cards (REMAKE_HOTEL; 歌舞伎町's 情人酒店): the payer's god, then 免費卡 /
   * 嫁禍卡 as on the other facility fees (04 §2.6: the same thresholds, order and questions), then 死神. Returns who
   * stays: the visitor, or the framed player (who pays); null when framed onto the owner (nobody stays).
   */
  *hotelPay(p: Player, owner: Player, f: Facility, total: number, fee: string): Flow<Player | null> {
    let amount = this.godModify(p, total), stayer: Player | null = p;
    if (amount !== total) yield* this.say(p.id, this.rules?.godFeeText?.(this, p, fee, total, amount) ?? (amount === 0 ? `${fee}免付！` : `${fee}改為${amount}元`));
    if (amount <= 0) return stayer;
    this.addHostility(p.id, owner.id, Math.trunc(amount / 100));
    const r = yield* this.cards.tollPassive(p, owner.id, amount);
    let payer = r.payer;
    amount = r.amount;
    // 大富豪模式: a 嫁禍 to a rival in another city passes the fee on, not the stay (they are not at this hotel).
    if (payer !== p.id) stayer = payer === owner.id || (this.world && !this.here(this.players[payer])) ? null : this.players[payer];
    if (amount > 0) {
      const death = this.objects.deathPayer(this.players[payer]);
      if (death !== null) { yield* this.say(undefined, `死神顯靈\n\n由${this.name(death)}賠償${fee}`); payer = death; }
      if (payer !== owner.id && payer !== owner.ally - 1 && !this.teammates(payer, owner)) f.lastFee = yield* this.transfer(payer, owner.id, amount, 0, fee);
    }
    return stayer;
  }

  /**
   * A hotel stay begins (02 §4.3): the guest skips days - 1 more turns; insurance pays 2000 × days × F. A framed
   * stayer (≠ the visitor) is first taken to the hotel's square. `park`: 歌舞伎町's child at the amusement park.
   */
  *checkIn(stayer: Player, visitor: Player, f: Facility, days: number, park: boolean): Flow {
    const owner = this.players[f.owner - 1];
    if (stayer !== visitor) {
      const n = this.board.nodes.find(x => x.ref === f.id + 4000);
      if (!n) return;
      const where = park ? '遊樂場' : f.type === 1 ? '旅館' : '情人酒店';
      yield* this.say(stayer.id, `被嫁禍！住進${where}`, `${this.name(stayer.id)}被嫁禍，代替${this.name(visitor.id)}去${where}${days}天`);
      stayer.lastNode = stayer.node; stayer.node = n.id;
      yield { t: 'teleport', p: stayer.id, node: n.id };
    }
    if (owner) this.addHostility(stayer.id, owner.id, 20 * days * this.priceIndex);
    this.clearStays(stayer);
    stayer.hotel = days - 1 || 0x80;
    stayer.facility = f.id;
    stayer.monthBadDays += days;
    this.checkedIn = true;
    // The guest's bad-days line comes before the stay is set (core_actions:1600-1610, fcn_0044f2c2); then
    // fcn_0040d5a5 turns them to the hotel and they walk in.
    yield { t: 'fx', kind: 'enter-hotel', p: stayer.id, data: { days, facility: f.id, ...(park ? { park } : {}) } };
    yield* this.insurancePayout(stayer, 2000 * days * this.priceIndex);
  }

  /** Whether the remake's hotel rules are on (REMAKE_HOTEL; read by the modules, which cannot import it). */
  get remakeHotel(): boolean { return REMAKE_HOTEL.on; }
  /** REMAKE_FRAME_CHAIN / REMAKE_HOTEL_BLAST, read by the modules. */
  get remakeFrameChain(): boolean { return REMAKE_FRAME_CHAIN.on; }
  get remakeHotelBlast(): boolean { return REMAKE_HOTEL_BLAST.on; }
  /** Whether the construction company also builds on large plots (REMAKE_FREE_BUILD; read by the stock module). */
  get remakeFreeBuild(): boolean { return REMAKE_FREE_BUILD.on; }
  /** A hotel of this map (the original 旅館, 歌舞伎町's 情人酒店). */
  isHotel(f: Facility): boolean { return f.type === 1 || f.type === this.rules?.hotelType; }

  /** Check-out (REMAKE_HOTEL, 06 §5.5): 土地公 still on the guest takes the hotel now (not on the day they stopped). */
  private *checkOut(p: Player): Flow {
    if (!REMAKE_HOTEL.on) return;
    const f = this.board.facilities.find(x => x.id === p.facility);
    if (!f || !f.level || !this.isHotel(f) || !f.owner || f.owner === p.id + 1) return;
    if (this.objects.godType(p) !== 12) return;
    const n = this.board.nodes.find(x => x.ref === f.id + 4000);
    yield* this.objects.earthGodTakes(p, f, f.id + 4000, n?.id ?? p.node);
  }

  /**
   * The wheel fcn_0044090e / fcn_0043f7c6 (docs/rules/02 §4.4, core/modules/wheel.ts): rand() % 12 picks the start
   * cell; a human (the current player, not on autopilot or sleepwalking: +21 == 1 and +55 == 0) stops it with a
   * tap, everyone else at frame 39. The 'wheel' fx carries every frame for the screen. Returns the number.
   */
  *spin(kind: number, name: string): Flow<number> {
    const cur = this.current < this.npcBase ? this.players[this.current] : undefined;
    const human = !!cur && this.isHuman(cur) && !cur.sleepwalk;
    const start = this.rng.below(12);
    const stop = human ? Number(yield ask({ t: 'wheel', p: cur.id, kind, name, start })) : WHEEL_AUTO_STOP;
    const run = runWheel(kind, start, stop > 0 ? stop : WHEEL_AUTO_STOP);
    yield {
      t: 'fx', kind: 'wheel', p: cur?.id,
      data: { wheel: kind, name, human, start, stop: run.stop, cells: run.cells, result: run.result, end: run.end, value: run.value },
    };
    return run.value;
  }

  // ---------------------------------------------------------------- bank (docs/rules/02 §8)

  *atm(p: Player): Flow {
    if (this.rules?.chipsOnly) return; // 大富翁城: chips only, no deposits (docs/rules/19 §2)
    if (this.rules?.bankVisit && (yield* this.rules.bankVisit(this, p))) return;   // 盛世起航 at sea: the 錢莊
    if (p.bankRefused) {
      if (this.isHuman(p)) yield* this.say(p.id, `銀行拒絕往來還剩${(p.bankRefused & 0x7f) + 1}天`);
      return;
    }
    if (this.isHuman(p)) {
      const a = (yield ask({ t: 'bank', p: p.id, counter: false, maxLoan: 0, canWithdraw: !p.noLoan, canBorrow: false })) as { deposit?: number; withdraw?: number } | undefined;
      if (a?.deposit) { const x = Math.min(a.deposit, p.cash); p.cash -= x; p.bank += x; }
      if (a?.withdraw && !p.noLoan) {
        const x = Math.min(a.withdraw, p.bank); p.bank -= x; p.cash += x;
        yield { t: 'bank', p: p.id };
        yield* this.financeReserve(p); // only after a withdrawal (rich4_ui_bank.asm:4930)
        return;
      }
      yield { t: 'bank', p: p.id };
      return;
    }
    if (this.rules?.aiAtm?.(this, p)) { yield { t: 'bank', p: p.id }; yield* this.financeReserve(p); return; }
    if (this.smartAi(p)) { this.smart.atm(p); yield { t: 'bank', p: p.id }; yield* this.financeReserve(p); return; }
    // Computer ATM: steer cash towards the character's cash ratio (more early in the month, less late).
    const total = p.cash + p.bank;
    if (total <= 0) return;
    let target = CHARACTERS[p.character].cashRatio / 100;
    const d = dayOf(this.date);
    if (d <= 7) target *= 1.5; else if (d >= 26) target *= 0.5;
    if (target >= 1) target = 0.9; else if (target <= 0) target = 0.1;
    if (Math.abs(p.cash / total - target) < 0.25 && p.cash !== 0) return;
    p.cash = Math.trunc(total * target);
    p.bank = total - p.cash;
    yield { t: 'bank', p: p.id };
    yield* this.financeReserve(p); // after every adjustment, deposit or withdrawal (:5211)
  }

  /** Loan due date fcn_00433b7e: 90 days, moved past Sundays (holidays join once the holiday table is remade). */
  setLoanDue(p: Player) {
    if (p.loanDue) return;
    let due = addDays(this.date, 90);
    while (weekday(due) === 0) due = addDays(due, 1);
    p.loanDue = due;
  }

  /**
   * The counter _rich4_ui_bank_entry (02 §8.4, §8.6, §8.7). Only a human (not on autopilot) whose bank tile
   * belongs to a company he controls gets the chairman's room; computers never use special financing.
   */
  /** 自建地圖's 假日銀行不開門: Saturdays and Sundays. */
  bankClosed(): boolean { const w = weekday(this.date); return this.facOff('bankHoliday') && (w === 0 || w === 6); }

  *bankCounter(p: Player): Flow {
    if (p.bankRefused || this.rules?.noLoans || this.facOff('noLoans')) return; // 大富翁城's finale: chips, no loans (docs/rules/19 §2)
    const wealth = this.wealth(p);
    // 挑戰模式 (docs/rules/26 §2): in debt, no loans and no special financing.
    const indebted = this.challenge && p.cash < 0;
    if (this.isHuman(p)) {
      const company = companyOf(this.board, this.node(p.node));
      const finance = company && company.controller === p.id + 1 && !indebted ? { total: this.otherDeposits(p), used: p.specialFinance } : undefined;
      const a = (yield ask({ t: 'bank', p: p.id, counter: true, maxLoan: Math.max(0, wealth - p.loan), canWithdraw: !p.noLoan, canBorrow: !p.noLoan && !indebted, finance })) as
        { borrow?: number; repay?: number; finance?: number; financeRepay?: number } | undefined;
      if (finance && a?.finance && !p.noLoan) {
        // 週轉現金 (fcn_00434492, rich4_ui_bank.asm:1080-1105): up to the other players' deposits less what is out, into the deposit.
        const x = Math.min(Math.trunc(a.finance), finance.total - p.specialFinance);
        if (x > 0) { p.bank += x; p.specialFinance += x; }
      }
      if (finance && a?.financeRepay) {
        // 歸還款項 (:1107-1145): deposit first, then cash; refused when both together are short.
        const x = Math.min(Math.trunc(a.financeRepay), p.specialFinance);
        if (x > 0 && x <= p.cash + p.bank) {
          p.bank -= x;
          if (p.bank < 0) { p.cash += p.bank; p.bank = 0; }
          p.specialFinance -= x;
        }
      }
      if (a?.borrow && !p.noLoan && !indebted) {
        const x = Math.min(a.borrow, Math.max(0, wealth - p.loan));
        if (x > 0) { p.bank += x; p.loan += x; this.setLoanDue(p); }
      }
      if (a?.repay) {
        const x = Math.min(a.repay, p.loan);
        if (x <= p.cash + p.bank) {
          const fromBank = Math.min(x, p.bank); p.bank -= fromBank; p.cash -= x - fromBank;
          p.loan -= x;
          if (!p.loan) p.loanDue = 0;
        }
      }
      yield { t: 'bank', p: p.id };
      return;
    }
    if (indebted) { yield { t: 'bank', p: p.id }; return; }
    if (this.rules?.aiAtm?.(this, p, true)) { yield { t: 'bank', p: p.id }; return; }
    if (this.smartAi(p)) { this.smart.bankCounter(p); yield { t: 'bank', p: p.id }; return; }
    const ch = CHARACTERS[p.character], money = p.cash + p.bank;
    // 大富豪模式 (the user 2026-10-19: computers borrowed against their land and went bankrupt at the due date): it repays
    // as soon as it can, borrows only when short, and never more than the money it already has.
    const tycoon = !!this.world;
    if (p.loan) {
      const d = daysBetween(this.date, p.loanDue);
      if (tycoon ? money >= 1.2 * p.loan : 2 * p.loan < p.bank || (d <= 6 && p.cash + p.bank >= 1.1 * p.loan)) {
        yield* this.forcedDebit(p, p.loan);
        p.loan = 0; // the original leaves the due date in place here
        if (tycoon) { p.loanDue = 0; p.loanRenewed = undefined; }
      }
    } else if (this.rng.below(10) !== 0 && p.cash + p.bank >= 30000) {
      // enough money: no loan
    } else if (tycoon && money >= 20000 * this.priceIndex) {
      // 大富豪模式: not short of money: no loan
    } else if (!p.noLoan && ch.loanRatio) {
      let loan = Math.trunc((ch.loanRatio * wealth) / 100);
      if (tycoon) loan = Math.min(loan, Math.max(10000 * this.priceIndex, money));
      if (loan > 0) { p.loan = loan; p.bank += loan; this.setLoanDue(p); }
    }
    yield { t: 'bank', p: p.id };
  }

  // ---------------------------------------------------------------- special financing (docs/rules/02 §8.7)

  /** 客戶存款總額 of the chairman's room: every other player's deposit (:970-1005, bankrupt players hold 0). */
  otherDeposits(p: Player): number {
    return this.players.reduce((a, q) => (q.id === p.id ? a : a + q.bank), 0);
  }

  /** The bank's operator for fcn_00436b0a: the controller of the last category-7 company that has one, or null. */
  bankOperator(): Player | null {
    let op: Player | null = null;
    for (const c of this.board.companies) if (c.category === 7 && c.controller) op = this.players[c.controller - 1] ?? null;
    return op;
  }

  /**
   * Reserve check fcn_00436b0a(1) (rich4_ui_bank.asm:3855-3970), after an ATM withdrawal or a computer's ATM
   * adjustment by `p`: when the other living players' deposits fall below the operator's special financing,
   * the operator covers the gap by forced debit (can bankrupt him) and his financing shrinks by it.
   */
  *financeReserve(p: Player): Flow {
    const op = this.bankOperator();
    if (!op || op.id === p.id || !op.specialFinance) return;
    const deposits = this.players.reduce((a, q) => (q.id === op.id || !q.whoPlays ? a : a + q.bank), 0);
    if (deposits >= op.specialFinance) return;
    const short = op.specialFinance - deposits;
    yield* this.say(undefined, `銀行資金準備\n\n不足${short}元\n\n由經營者${this.name(op.id)}墊付！`);
    yield* this.forcedDebit(op, short);
    op.specialFinance = Math.max(0, op.specialFinance - short);
    yield { t: 'bank', p: op.id };
  }

  /**
   * Change of operator fcn_00436b0a(0) (:3971-4030): every living player other than the operator who still has
   * special financing repays it at once by forced debit. Runs where control can change hands: after a
   * computer's share trading, after the human's stock market and trade screens, after the two fate cards that
   * sell shares. Without any operator, everybody's financing is recalled.
   */
  *financeRecall(): Flow {
    const op = this.bankOperator();
    // 大富豪模式: each city's bank has its operator; only who runs none of them repays (docs/rules/17 §6).
    const ops = this.world ? this.world.hooks.bankOperators() : [];
    for (const q of this.players) {
      if (q === op || ops.includes(q) || !q.whoPlays || !q.specialFinance) continue;
      yield* this.say(undefined, '銀行經營權易主！');
      yield* this.say(undefined, `${this.name(q.id)}\n\n強制償還${q.specialFinance}元\n\n銀行特別融資！`);
      const s = q.specialFinance;
      yield* this.forcedDebit(q, s);
      q.specialFinance = 0;
      yield { t: 'bank', p: q.id };
      if (this.over) return;
    }
  }

  // ---------------------------------------------------------------- bankruptcy (docs/rules/02 §9.3, 01 §8.2)

  *bankrupt(p: Player, quit = false): Flow {
    if (this.world) { yield* this.world.hooks.bankrupt(p, this); return; }
    // a beggar who gives up (認輸) is out for good; money short again changes nothing
    if (this.isBeggar(p) && quit) { p.whoPlays = 0; yield { t: 'bankrupt', p: p.id }; yield* this.lastStanding(); return; }
    if (p.bankrupt || !p.placed) return;
    const beg = this.beggarRule(p) && !quit;
    this.rules?.beforeBankrupt?.(this, p);
    if (!beg) p.whoPlays = 0;
    p.bankrupt = true;
    this.objects.detachAll(p);
    this.endAlly(p);
    this.places.returnNpcsOf(p);
    Object.assign(p, {
      cash: 0, bank: 0, loan: 0, specialFinance: 0, loanDue: 0, points: 0, hotel: 0, vanish: 0, prison: 0, hospital: 0,
      sleep: 0, sleepwalk: 0, stay: 0, turtle: 0, bankRefused: 0, noLoan: 0, allyDays: 0, insurance: 0, god: 0, bomb: 0,
      ally: 0, hostility: new Array(p.hostility.length).fill(0), luckBad: 0, luckMoney: 0, luckFate: 0,
    });
    for (const q of this.players) q.hostility[p.id] = 0;
    yield { t: 'bankrupt', p: p.id };
    if (beg) { p.begAt = []; yield* this.say(p.id, `${this.name(p.id)}破產了，變成乞丐！\n路上碰到誰就向誰要${BEG}元，要到${REVIVE / 10000}萬元就能東山再起`); }
    else if (!this.coop && this.players.filter(q => q.human).length === 1 && p.human) { yield* this.lose(); return; }
    if (yield* this.lastStanding()) return;
    const owner = p.id + 1, released: number[] = [];
    for (const l of this.board.lands) if (l.owner === owner) { l.owner = 0; l.expire = 0; released.push(l.id + 2000); }
    // (大富翁城: the halls stay built, ownerless — whoever lands there may buy one with its hall; nothing auctioned)
    const clear = !!this.rules?.bankruptClears;
    for (const f of this.board.facilities) if (f.owner === owner) { f.owner = 0; f.expire = 0; if (clear) f.tmpState = 0; else released.push(f.id + 4000); }
    for (const c of this.board.companies) if (c.controller === owner) c.controller = 0;
    yield { t: 'board' };
    yield* this.stocks.sellAll(p, true);
    yield* this.tools.dropAll(p);
    yield* this.cards.dropAll(p);
    this.places.lottery = this.places.lottery.map(b => (b === owner ? 0 : b));
    if (!this.rt && !this.rules?.bankruptClears && released.length > 3) {
      // Three random released properties go to public auction; the proceeds go to the lottery pool.
      const picked = new Set<number>();
      while (picked.size < 3) picked.add(released[this.rng.below(released.length)]);
      for (const ref of picked) yield* this.places.auction(-1, ref);
    }
  }

  /**
   * Whether the game is over after someone left it: the last player standing wins (a walking beggar does not count);
   * no human left (nor a human beggar who could come back) and the computers win.
   */
  private *lastStanding(): Flow<boolean> {
    // 協同作戰: a side wins when everyone of the other is bankrupt (a beggar counts as bankrupt)
    if (this.coop) {
      const stands = (humans: boolean) => this.players.some(q => this.side(q) === humans && !q.bankrupt && (q.whoPlays !== 0 || !q.placed));
      if (!stands(false)) { yield* this.finishSide(true); return true; }
      if (!stands(true)) { yield* this.finishSide(false); return true; }
      return false;
    }
    // (who has not landed yet, the first day, is in the game too)
    const living = this.players.filter(q => !q.bankrupt && (q.whoPlays !== 0 || !q.placed)), humans = living.filter(q => q.human);
    if (!humans.length && !this.players.some(q => q.human && this.isBeggar(q))) { this.over = { winner: living[0]?.id ?? -1, code: 1 }; yield { t: 'gameover', winner: living[0]?.id ?? -1, code: 1 }; return true; }
    if (living.length === 1) { yield* this.finish(living[0].id); return true; }
    return false;
  }

  /**
   * 派對模式's 乞丐 meets `from` (either one walking): BEG from them, once a week each (the user: not again and again
   * while they keep crossing), then maybe back in the game.
   */
  private *beg(b: Player, from: Player): Flow {
    const last = b.begAt?.[from.id] ?? 0;
    if (last && this.daysElapsed - (last - 1) < 7) return;
    (b.begAt ??= [])[from.id] = this.daysElapsed + 1;
    yield* this.alms(b, from, BEG, '乞討');
  }

  /** The beggar `b` gets `want` from `from` (小衰神 half, 大衰神 nothing; never more than `from` has, into the hand). */
  private *alms(b: Player, from: Player, want: number, why: string): Flow {
    const god = this.objects.godType(b);
    want = god === OBJ.BigBadLuck ? 0 : god === OBJ.SmallBadLuck ? Math.trunc(want / 20) * 10 : want;
    const amount = Math.min(want, from.cash + from.bank);
    if (!amount) { yield* this.say(b.id, `${this.name(b.id)}向${this.name(from.id)}要錢……${want ? '對方身無分文' : '大衰神附身，一毛也要不到'}`); return; }
    yield* this.say(b.id, `${this.name(b.id)}向${this.name(from.id)}${why}${amount}元`);
    yield* this.transfer(from.id, b.id, amount, 1, why);
    if (!this.over) yield* this.revive(b);
  }

  /** A beggar with REVIVE cash is back in the game (派對模式's 乞丐). */
  private *revive(b: Player): Flow {
    if (!this.isBeggar(b) || b.cash + b.bank < REVIVE) return;
    b.bankrupt = false;
    delete b.begAt;
    yield { t: 'fx', kind: 'revive', p: b.id };
    yield* this.say(b.id, `${this.name(b.id)}要到${REVIVE / 10000}萬元，東山再起！`);
  }

  /**
   * Where a beggar stops (派對模式's 乞丐): fate, news, prison, hospital, the free squares and the mini games as anyone;
   * nothing to buy (no land, building, lottery, bank, shops, stocks) and no toll — the traps, the gods (土地公 takes
   * nothing for a beggar, objects.ts) and the construction team on the square as usual.
   */
  private *beggarLands(p: Player, n: BoardNode): Flow {
    switch (n.event) {
      case 0: {
        // someone's land: no toll, a little from its owner instead — ALMS by the level (the user 2026-11-08: 100 to 1,000)
        const lot = landOf(this.board, n) ?? facilityOf(this.board, n), owner = lot?.owner ? this.players[lot.owner - 1] : undefined;
        if (lot && owner && owner !== p && !owner.bankrupt) {
          const top = ALMS[0] + Math.min(5, lot.level) * (ALMS[1] - ALMS[0]) / 5;
          yield* this.alms(p, owner, ALMS[0] + this.rng.below((top - ALMS[0]) / 10 + 1) * 10, '討了');
          if (this.over || !p.whoPlays) return;
        }
        yield* this.objects.landEffect(p);
        if (!this.over && p.whoPlays) yield* this.tools.construction(p);
        break;
      }
      case 2: yield* this.events.news(p); break;
      case 3: yield* this.events.fate(p); break;
      case 4: yield* this.places.prisonStop(p); break;
      case 5: yield* this.places.hospitalStop(p); break;
      case 6: case 7: case 8: yield* this.places.miniGame(p, n.event); break;
      case 10: case 11: case 12: {
        const amount = n.event === 10 ? 50 : n.event === 11 ? 30 : 10;
        p.points = (p.points + amount) & 0xffff;
        yield { t: 'points', p: p.id, amount };
        break;
      }
      case 13: {
        const id = yield* this.cards.receiveRandom(p);
        if (id) yield { t: 'fx', kind: 'card-received', p: p.id, data: { card: id } };
        break;
      }
      case 9: case 14: case 15: case 16:
        if (this.isHuman(p)) yield* this.say(p.id, '乞丐身上沒錢，這裡什麼也買不了');
        break;
    }
    if (!this.over) yield* this.revive(p);
  }

  /**
   * Surrender _rich4_player_surrender (01 §8.2, 06 §5.3): with more than one human in the game the one who
   * gives up first names a player for Death (type 15) to haunt, then goes bankrupt.
   */
  private *surrender(p: Player): Flow {
    const others = this.living().filter(q => q.id !== p.id && !this.teammates(p, q)); // (協同作戰: not on a teammate)
    if (this.players.filter(q => q.human && !q.bankrupt).length > 1 && others.length) {
      const target = (yield ask({ t: 'pick-player', p: p.id, title: '請死神去找誰？', players: others.map(q => q.id), cancellable: true })) as number;
      if (target >= 0 && this.players[target]) yield* this.objects.callDeath(this.players[target]);
    }
    yield* this.bankrupt(p, true);
  }

  private *lose(): Flow {
    this.over = { winner: -1, code: 1 };
    yield { t: 'gameover', winner: -1, code: 1 };
  }
}

const EVENT_NAMES: Record<number, string> = {
  2: '新聞', 3: '命運', 4: '監獄', 5: '醫院', 6: '企鵝挖寶', 7: '七彩氣球', 8: '喜從天降', 9: '樂透',
  10: '點券50', 11: '點券30', 12: '點券10', 13: '卡片', 14: '銀行', 15: '道具店', 16: '魔法屋',
  17: '車站', 18: '機場', 19: '柏青哥店', 20: '拉霸店',
};
export function eventName(e: number): string { return EVENT_NAMES[e] ?? ''; }
