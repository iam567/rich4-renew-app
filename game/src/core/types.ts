import type { PackedDate } from './date';

/** New-game settings (docs/rules/01 §2.1). Index fields select from the original option tables. */
export interface GameSettings {
  mapId: number;
  /** `nick`: 派對模式's own name for the player (the user 2026-10-19), shown instead of the character's. */
  players: { character: number; human: boolean; nick?: string; /** 派對模式's 換地圖 with the money kept: this player starts with it instead of the fund. */ keep?: { cash: number; bank: number } }[];
  fundIndex: number;
  traffic: 0 | 1 | 2;
  landLimitIndex: number;
  daysLimitIndex: number;
  victoryIndex: number;
  startDate: PackedDate;
  seed: number;
  /** 派對模式 (ui/party-net.ts): a 托管 player's turn starts with the 'auto-turn' question, so 取消托管 reaches every phone. */
  party?: boolean;
  /** 派對模式 of phones of different versions (core/compat.ts): the oldest one's version; the rules play as on it. */
  level?: string;
  /** 即時制 (測試版, core/realtime.ts, docs/rules/31): everyone plays at once; `length` the game's ms, 0 無限制. */
  realtime?: { length: number };
  /**
   * A normal game's computer level (core/smart-ai.ts, Game.aiLevel): 0 簡單 (the original's computer; none = 0, as every
   * game and save before it), 1 中級, 2 困難, 3 地獄 (safer money, share trading, the computers ganging up on the humans: SmartAi HELL / rival). 派對模式: the room's
   * choice (none: 困難); 大富豪模式 簡單, whatever this says.
   */
  aiLevel?: 0 | 1 | 2 | 3;
  /** 挑戰模式 (docs/rules/26): no bankruptcy (debt), tasks and stars; core/challenge.ts. */
  challenge?: boolean;
  /** 挑戰模式's deadline in years (1 / 3 / 5: the most stars then wins); 0 or none: the first to 100 stars wins. */
  challengeYears?: number;
  /** 挑戰模式's 每月任務 (core/monthly.ts, docs/rules/27): false turns them off; on otherwise. */
  challengeMonthly?: boolean;
  /**
   * 自建地圖's own deck (ui/maker): the news and fate cards a player's map draws from — library ids (`o-n-N` / `o-f-N`
   * the original entries, `g-…` modules/general-cards.ts) — and its rewritten headlines (`words`: the first line only;
   * the effect's lines and amounts stay the game's, the user: 「效果不改，只改字兒」). None: the original decks.
   */
  deck?: { news: string[]; fate: string[]; words?: Record<string, string> };
  /**
   * 自訂規則 (the user 2026-11-28: 「不出現就是整個遊戲裡面就都沒有這個卡。電腦玩家都一樣，聯機也一起做」): what never appears in
   * this game, for everyone — `cards` and `tools` by id (no pool, no shop, no gift, no lab), `objs` the road's objects by
   * type (modules/objects.ts OBJ: the gods, 惡犬, 禮物 13, 寶箱 14), `stocks` by slot (not on the market, its company's
   * tile a blank square). Core/game.ts banned(); compat 'custom-ban'. None: all as ever.
   */
  ban?: { cards?: number[]; tools?: number[]; objs?: number[]; stocks?: number[]; fac?: FacilityOff[] };
  /** 派對模式's 途中加入 (the user 2026-11-03): players may join the game going on, each taking a computer's seat. */
  dropIn?: boolean;
  /**
   * 派對模式's 協同作戰 (the user 2026-11-28, docs/rules/22 §協同作戰): every human player one side, every computer the
   * other — no toll or fee between teammates, no harmful card or tool on one, a teammate short of money may be saved
   * (資金贈予), a side wins when the other is all bankrupt (at the day limit / money target: the richer side). Core/game.ts
   * coop, teammates; compat 'coop'. Not 即時制, 大富豪模式 nor 大富翁城. None: 普通作戰, as every game before.
   */
  coop?: true;
  /** 派對模式's 追加玩法 turned off by the host (ui/party-net.ts EXTRAS; none: all on, as every game before): no 槓桿, no 乞丐, no 破產清算. */
  noLeverage?: boolean;
  noBeggar?: boolean;
  noLiquidate?: boolean;
  /** 派對模式 追加玩法 off: no 小遊戲搗亂 (ui only: the game itself never reads it). */
  noHeckle?: boolean;
  /**
   * A normal game's 挑戰模式 switch (the user 2026-11-03, docs/rules/30): 1 a task card each month, 2 one each half month,
   * 3 the next card as soon as one is done (no time limit); the first to do it draws a 獎勵卡 (core/rewards.ts). Win and
   * loss as ever (bankruptcy). None / 0: off.
   */
  monthTasks?: 0 | 1 | 2 | 3;
  /** 自建地圖's own rules (the map's maker switches them on, ui/maker/rules.ts; none: the game's as ever). */
  mapRules?: MapSwitches;
  /**
   * 自建地圖's 大型用地 (the user 2026-12-07: 「大型用地…讓用戶自己去選擇建什麼…挑五個」「原版的基礎上加一些賭場小遊戲」): the five
   * buildings its large plots may carry, facility types out of the original five (0–4) and 大富翁城's five halls (5–9),
   * chosen by the map's maker (ui/maker/plots.ts; core/plots.ts PlotRules). None: the original five.
   */
  plots?: number[];
  /** An official map in the editor's format with rules of its own (core/game.ts RULE_SETS): 'changan' (長安, core/changan.ts). */
  ruleSet?: string;
  /**
   * 自建地圖's 試玩 (the user 2026-11-12): played to try a map out — no saving; the first bankruptcy lets the map be
   * published (ui/main.ts). The rules play as in any game.
   */
  trial?: boolean;
  /**
   * A game on a player's own map (我的地圖, ui/maker): the map itself in its saved form (ui/maker/model.ts savedForm),
   * so a save can build it again — its map id is this run of the app's only (the user 2026-11-15: an autosave on one
   * gave 「讀取存檔失敗：Load failed」). Not on 試玩 (never saved) nor 派對模式 (libMap).
   */
  myMap?: { name: string } & Record<string, unknown>;
  /**
   * 遊戲節奏 (the user 2026-11-23, docs/rules/36; Game.pace, core/game.ts PACE): 0 慢節奏 (the 物價指數 by the fund × 2,
   * 資產清算 before bankruptcy), 1 原版, 2 快節奏 (the 物價指數 by the fund × 0.5, the lots' prices and building costs × 1.2).
   * None / 1: the original's, as every game and save before it. Not 挑戰模式 nor 大富豪模式.
   */
  pace?: 0 | 1 | 2;
  /** 派對模式 on a map from the 地圖庫 (ui/maker/party-lib.ts): its library id; every phone builds it before the game. */
  libMap?: string;
  /** (this phone has built it: party.ts, never sent) */
  libReady?: boolean;
}

/** 自訂規則's 設施 (the user 2026-11-28): the 自建地圖 switches a game may turn on for itself (Game.facOff). */
export type FacilityOff = 'noStocks' | 'noShop' | 'noLoans' | 'bankHoliday' | 'noBlackMarket';

/** 自建地圖's rule switches (the user 2026-11-12: a map's maker chooses its rules). */
export interface MapSwitches {
  /** no gods on the map (財神 … 死神: modules/objects.ts GODS); none placed, none called */
  noGods?: boolean;
  /** no 禮物 and 寶箱 lying on the road */
  noChests?: boolean;
  /**
   * 道具禮物箱 (the user 2026-11-16: a map all of picking up tools, 踩卡片點, no shop — 全部道具戰): 1..3 = 5, 10, 15 gift
   * boxes on the road (15 at most, the user), all put on new squares at every month's start, the taken ones too
   * (modules/objects.ts GIFT_COUNTS). None: the original's one, moved each month.
   */
  gifts?: 1 | 2 | 3;
  /** the stock market closed for good: no buying or selling, by anyone */
  noStocks?: boolean;
  /** the 道具店 does no business: no buying or selling tools and cards there */
  noShop?: boolean;
  /** the bank closed on Saturdays and Sundays: no deposits, withdrawals or loans those days */
  bankHoliday?: boolean;
  /** the bank lends no money */
  noLoans?: boolean;
  /** no 黑市 (the land trade board) */
  noBlackMarket?: boolean;
}

export const FUNDS = [300000, 200000, 100000, 50000, 30000, 10000];
export const DAY_LIMITS = [0, 730, 365, 182, 91, 30];
export const VICTORY_MULTIPLES = [0, 100, 50, 10, 5, 3];
/** 土地權限 in months (0 = unlimited): 無限期/二年/一年/六個月/三個月/一個月. */
/** 遊戲節奏 (GameSettings.pace, core/game.ts PACE). */
export const PACE_NAMES = ['慢節奏', '原版', '快節奏'] as const;
/** 遊戲節奏's one-line hint (the new-game screen, the 派對 room). */
export const PACE_HINTS = ['物價漲得慢・過路費六折・周轉不靈可清算資產', '', '物價漲得快・房價地價×1.2'] as const;
export const LAND_LIMIT_MONTHS = [0, 24, 12, 6, 3, 1];

/** Player state (docs/rules/07 §2 player structure). */
export interface Player {
  id: number;
  character: number;
  human: boolean;
  /** 派對模式: the name the player gave themself (shown instead of the character's name). */
  nick?: string;
  /** 0 out (bankrupt or not yet landed), 1 human, 2 computer. Autopilot (托管) is `autopilot`. */
  whoPlays: 0 | 1 | 2;
  /** 派對模式's 乞丐 (Game.beg): the day + 1 each player last gave this beggar (once a week each). */
  begAt?: number[];
  autopilot: boolean;
  bankrupt: boolean;
  placed: boolean;
  node: number;
  lastNode: number;
  dir: number;
  /** 0 walk, 1 scooter, 2 car, 3 construction vehicle (traffic >> 2 = days left on it). */
  traffic: number;
  dice: number;
  cash: number;
  bank: number;
  loan: number;
  specialFinance: number;
  loanDue: PackedDate;
  /** 大富豪模式: the loan's due date was put off once already (a second time it is collected). */
  loanRenewed?: boolean;
  points: number;
  /** Day counters use the original convention: N = days left, 0x80 = ends at the next turn start. */
  hotel: number;
  /** Low 6 bits days; bit 6 = alien (vs trip abroad); bit 7 = reappears next turn. */
  vanish: number;
  prison: number;
  hospital: number;
  /**
   * Released from there at this turn start (who_plays 0x10, fcn_0040d6be; the byte above stays 0x80 meanwhile): the
   * walk out onto the door square, which is resolved first, comes at the dispatch (docs/rules/06 §9.3.1). Set only
   * between the two, so never in a save.
   */
  leaving?: 'hospital' | 'prison';
  sleep: number;
  sleepwalk: number;
  stay: number;
  turtle: number;
  bankRefused: number;
  noLoan: number;
  allyDays: number;
  insurance: number;
  /** Attached god: object slot id (1-based) or 0 (docs/rules/07: +63 holds the object id). */
  god: number;
  /** Time bomb object slot carried, 0 = none. */
  bomb: number;
  /** Ally's id + 1. */
  ally: number;
  /** hostility[q] = how much this player resents q (AI target choice). */
  hostility: number[];
  monthLoss: number;
  monthGain: number;
  monthBadDays: number;
  /** Luck modifiers from the attached god (+68 bad luck, +70 money luck, +72 fortune luck). */
  luckBad: number;
  luckMoney: number;
  luckFate: number;
  /** Facility the player stays in (hotel). */
  facility: number;
  /** Saved traffic/dice while on the construction vehicle (+100/+101) and while sleepwalking (+102/+103). */
  savedTraffic: number;
  savedDice: number;
  sleepTraffic: number;
  sleepDice: number;
  /** Tool counts by tool id - 1 (max 9 each). */
  tools: number[];
  /** Card ids in hand, up to 15, in the order received. */
  cards: number[];
  /** 大富豪模式 (docs/rules/17): index of the world city the player is in; missing in a normal game. */
  map?: number;
  /** 大富豪模式: on the way to city `to` (one turn 在路上), arriving on its station / airport square. */
  trip?: { to: number; via: 'station' | 'airport' };
}

/** One option of a choice question. */
/** Picture for an option: a frame of an original resource (the screen uses the redrawn one when there is one). */
export interface OptionIcon { archive: 'Data' | 'Panel' | 'map'; id: number; frame?: number }
/** `badge`: a small corner tag (大富豪模式's 「限定」 lab tools); `hint`: a short effect line under the name in a tool grid. */
export interface Option { label: string; value: number; disabled?: boolean; detail?: string; icon?: OptionIcon; badge?: string; hint?: string }

/**
 * One choice of a map pick (`pick-map`): `node` a road node (id = node id, e.g. a roadblock on it), `plot` a lot or
 * facility tapped on its building (id = plot reference 2001.. / 4001..), `actor` a player 0-3 or NPC 4-7 tapped on
 * the figure. `label` names it in lists and when stacked choices must be told apart.
 */
export interface PickSpot { at: 'node' | 'plot' | 'actor'; id: number; label: string }

/**
 * 派對模式's 等待中下單 (the user 2026-11-07): a share order placed while another player's turn runs, filled by the rules
 * at the end of that turn. `id`: rising per seat, so an order sent again is not filled twice.
 */
export interface StockOrder {
  id: number; seat: number; slot: number; buy: boolean; n: number;
  /** 槓桿 2 / 3 / 5: a position opened (buy: 做多, else 做空) instead of shares traded. */
  lev?: number;
  /** A position closed (its id; slot, buy and n then say nothing). */
  close?: number;
}

/** Questions the engine asks a human player; computer players are answered by the AI rules. */
export type Ask =
  | { t: 'turn'; p: number; maxDice: number; canUseCard: boolean; canUseTool: boolean; /** 盛世起航: the sail's 全速前進 switch is offered */ fullSpeed?: boolean }
  /** 派對模式: a human on 托管 at the start of their turn: 1 (取消托管) plays this turn by hand, anything else lets the computer. */
  | { t: 'auto-turn'; p: number }
  /** 派對模式's 途中加入: a computer's seat at its turn — `{ nick }` a player who joined takes it over, 0 it stays the computer's. */
  | { t: 'seat'; p: number }
  /** 派對模式's 等待中下單: the end of a turn — the orders the others placed meanwhile (`StockOrder[]`, the room's host says). */
  | { t: 'orders'; p: number }
  | { t: 'yesno'; p: number; kind: string; text: string; price?: number }
  | { t: 'facility-type'; p: number; price: number; title?: string; text?: string; cancellable?: boolean }
  /**
   * ATM or counter (02 §8). `finance` is set at the counter when the player controls this bank's company: the
   * chairman's room (02 §8.7) with the other players' deposits `total` and the player's special financing `used`.
   * Answers: ATM { deposit } | { withdraw }, counter { borrow } | { repay } | { finance } | { financeRepay }.
   */
  | { t: 'bank'; p: number; counter: boolean; maxLoan: number; canWithdraw: boolean; canBorrow: boolean; finance?: { total: number; used: number } }
  /** Pick one option; answer: the option value, or -1 to cancel when cancellable. */
  | { t: 'choose'; p: number; title: string; text?: string; options: Option[]; cancellable: boolean; layout?: 'tiles' | 'cards' | 'lab' | 'faces'; screen?: string }
  /**
   * The shop (05 §8, 09 §7.4): card shelf `cards` and tool shelf `tools` (ids, 0 = sold), the player's points.
   * Answer: { buy: 'card' | 'tool', index } (shelf position), { sell: 'card', index } (hand position),
   * { sell: 'tool', id }, or -1 to leave.
   */
  /** `always`: 大富豪模式's always-stocked cards, bought again and again (17 §3.10); not on a normal game's shop. */
  | { t: 'shop'; p: number; cards: number[]; tools: number[]; points: number; always?: number[] }
  /**
   * A mini game played by the human (06 §7, 13-mini-games.md): `game` is the tile type, 6 企鵝挖寶, 7 射氣球,
   * 8 喜從天降. Answer: the points it earned (the original's return value).
   */
  | { t: 'mini-game'; p: number; game: number }
  /**
   * The wealth / poverty gods' slot machine (06 §5.7): the reels spin until the player taps. Answer: the frame
   * (30 ms each, from 0) in which the lever is pulled, i.e. the frame after the tap (≥ 1). `god` is the type 1/2/5/6.
   */
  | { t: 'slot-machine'; p: number; god: number; big: boolean }
  /**
   * The wheel (02 §4.4): hotel days (kind 1), shopping multiplier (2), travel days (0), insurance days (3). The wheel
   * turns from cell `start` + 1 one cell per 36 ms frame until the player taps. Answer: the frame (from 0) of the
   * stop, i.e. the frame after the tap (≥ 1). `name`: the owner's or the company's name for the message box.
   */
  | { t: 'wheel'; p: number; kind: number; name: string; start: number }
  /** Lottery ticket (06 §8, 09 §7.8): numbers 1..36, `taken` already sold. Answer: the number, or -1. */
  | { t: 'lottery'; p: number; taken: number[]; pool: number; price: number }
  /** 黑市 (docs/rules/10): answer { buy: listing index } for one purchase, or -1 to leave. */
  | { t: 'black-market'; p: number }
  /** The stock market screen (09 §7.6); answer: { slot, buy, n } for one trade, or -1 to leave. */
  | { t: 'stock-market'; p: number }
  /**
   * Pick a node on the board; answer: node id, or 0 to cancel. `onScreen`: only the listed nodes visible on the
   * player's screen may be picked (the original's viewport pick buffer, 05 §2.6); otherwise anywhere (missiles).
   * `plot`: the choices are lots / facilities, picked on the building (each node stands for the plot it borders).
   */
  | { t: 'pick-node'; p: number; title: string; nodes: number[]; cancellable: boolean; onScreen?: boolean; plot?: boolean; /** the choices lie far apart (盛世起航's 船商渡口: ports seas away): the map is shown as small as it goes meanwhile */ wide?: boolean }
  /** 大富豪模式: a square of another city, tapped on that city's map (the city viewer): 洲際飛彈's target. 0: none. */
  | { t: 'pick-city-node'; p: number; title: string; city: number; nodes: number[]; cancellable: boolean }
  /**
   * Pick something on the map, as the original's card selector does (04 §2.4): the spots may mix road nodes,
   * lots / facilities and players / NPCs. `onScreen`: only the spots on the player's screen may be picked (the
   * card selector cannot scroll). Answer: the index into `spots`, or -1 to cancel.
   */
  | { t: 'pick-map'; p: number; title: string; spots: PickSpot[]; cancellable: boolean; onScreen?: boolean }
  /** Pick a player; answer: player id, or -1 to cancel. */
  | { t: 'pick-player'; p: number; title: string; players: number[]; cancellable: boolean; /** any of them, not only those on screen (即時制's missile) */ anywhere?: boolean }
  /**
   * 大富豪模式 travel (docs/rules/17 §3): a station or airport square offers the trip. Answer: the destination's city
   * index, or -1 to stay.
   */
  | { t: 'travel'; p: number; via: 'station' | 'airport'; from: string; options: TravelOption[]; card?: boolean }
  /** Enter an amount; answer: number, or -1 to cancel. */
  | { t: 'amount'; p: number; title: string; text?: string; min: number; max: number; step: number };

/** One destination of the travel dialog: city index, its name, the fare (price-indexed), whether it can be paid. */
export interface TravelOption { map: number; mapId: number; name: string; price: number; affordable: boolean; owned: number; rivals: number; landIndex?: number }

/** Turn menu answer: throw the dice, or open one of the pre-departure actions. */
export type TurnAnswer = { dice: number; /** 盛世起航's 全速前進 switch was on */ full?: boolean } | { action: 'card' | 'tool' | 'stock' | 'trade' | 'surrender' | 'autopilot' }
  /** 盛世起航's chart: the port to sail straight for ('' : the navigation off) */
  | { action: 'nav'; to: string };

export type Answer =
  | undefined
  | boolean
  | number
  | TurnAnswer
  | { deposit?: number; withdraw?: number; borrow?: number; repay?: number; finance?: number; financeRepay?: number }
  /** Stock market trade (with `lev`: a 槓桿 position opened), black market purchase, shop actions. */
  | { slot: number; buy: boolean; n: number; lev?: number }
  /** Stock market: a 槓桿 position closed. */
  | { close: number }
  /** 派對模式's 途中加入: the player who takes a computer's seat over (the 'seat' question). */
  | { nick?: string }
  /** 派對模式's 等待中下單 (the 'orders' question). */
  | StockOrder[]
  /** The same with a 投票結算 that passed (core/game.ts settleVoted): `id` the vote's. */
  | SettleAnswer
  | { buy: number }
  | { buy: 'card' | 'tool'; index: number }
  | { sell: 'card'; index: number }
  | { sell: 'tool'; id: number };

/** 協同作戰's two sides (GameSettings.coop): the human players, the computers. */
export type CoopSide = 'human' | 'cpu';

/** 派對模式's 投票結算 (issue #147): end now, or in SETTLE_DAYS days, ranked by 總資產. */
export type SettleOpt = 'now' | 'days';
/** The 'orders' answer carrying a 投票結算 that passed. */
export interface SettleAnswer { orders: StockOrder[]; settle: SettleOpt; id: number }

/** Things that happened, in order, for the screen to show. */
export type GameEvent =
  | { t: 'airdrop'; p: number; node: number }
  | { t: 'turn'; p: number }
  | { t: 'dice'; p: number; values: number[] }
  | { t: 'step'; p: number; from: number; to: number; dir: number; left: number }
  /** An actor other than a player (NPC 4-7, robot doll 8) stepped. */
  | { t: 'actor-step'; actor: number; from: number; to: number; dir: number }
  | { t: 'teleport'; p: number; node: number }
  | { t: 'say'; p?: number; text: string; log?: string; /** told to nobody on the map: for the log and 盛世起航's 航海紀要 only */ quiet?: boolean }
  | { t: 'buy'; p: number; kind: 'land' | 'facility'; id: number; price: number }
  | { t: 'build'; p: number; kind: 'land' | 'facility'; id: number; level: number; cost: number }
  /** `quiet`: the original moves the money without a message box of its own (its notice came before). `owed`: 挑戰模式, the
   * part the payer could not pay, now owed to the bank (the receiver got `amount` only). */
  | { t: 'pay'; from: number; to: number; amount: number; reason: string; quiet?: boolean; owed?: number }
  | { t: 'points'; p: number; amount: number }
  | { t: 'bank'; p: number }
  | { t: 'bankrupt'; p: number }
  | { t: 'day'; date: PackedDate; newMonth: boolean }
  /** `side`: 協同作戰 (GameSettings.coop) — the side that won, the humans together or the computers. */
  | { t: 'gameover'; winner: number; code: number; side?: CoopSide }
  /** Presentation-only effect (card used, god appears, explosion …); kind names come from the modules. */
  | { t: 'fx'; kind: string; p?: number; node?: number; target?: number; data?: Record<string, unknown> }
  /** Board state changed outside the usual events; redraw. */
  | { t: 'board' }
  /**
   * 大富豪模式 (docs/rules/17 §10): a line of the live ticker. `map` the city (index) it happened in, `p` the player
   * concerned; `kind` groups lines (buy, build, pay, bankrupt, travel, arrive, title …) for icons and filters.
   */
  | { t: 'ticker'; map: number; text: string; p?: number; kind: string; day: number; important?: boolean; from?: number; amount?: number; count?: number }
  /** 大富豪模式: the screen should show city `map` now (the human travelled); the engine's `game` there. */
  | { t: 'world-view'; map: number }
  /** 大富豪模式: players came or went on the shown city out of sight (arrivals, a full hospital); redraw them. */
  | { t: 'world-sync' };

export type Step = GameEvent | (Ask & { ask: true });
