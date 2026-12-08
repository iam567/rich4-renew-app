/**
 * 自建地圖's 大型用地 (the user 2026-12-07: 「大的地塊我想讓用戶自己去選擇建什麼…做地圖的話，他們可以挑五個」, then
 * 「原版的跟大富翁城的這個，讓他選擇得了」「就是給原版的基礎上加一些賭場小遊戲的東西就行了」): the map's maker picks the five
 * buildings its large plots may carry (GameSettings.plots, ui/maker/plots.ts) out of the original five — 公園, 旅館,
 * 購物中心, 加油站, 研究所 (facility types 0–4) — and 大富翁城's five halls — 牛牛館, 二十一點館, 百家樂館, 德州撲克館, 炸金花館
 * (types 5–9, core/casino-rules.ts).
 *
 * Everything else on the map is the ordinary game: money is 元 (no chips), the bank, the stocks, the gods, cards and
 * tools as ever. An original building works as in the original (Game.landOnFacility). A hall is bought, built and
 * raised like any building of the plot (its price, its upgrade cost; five levels); whoever else stops there plays one
 * game against its owner by 大富翁城's table rules (CasinoRules.visit): a win at most the level's cap × the 物價指數 less
 * the owner's 水錢, a loss paid to the owner — from cash, then the deposit, then what must be sold, as any debt here.
 */
import type { Facility } from './board';
import { ask, type Flow } from './flow';
import { PLOT_RULES, type Game, type MapRules } from './game';
import { CasinoRules, HALL_GAME, HALL_NAMES, HALLS, isHall } from './casino-rules';
import * as C from './modules/casino';
import type { Player } from './types';

/** The original five (the order of the original's picker). */
export const PLOT_ORIGINAL = [0, 1, 2, 3, 4] as const;
/** How many kinds a map carries. */
export const PLOT_COUNT = 5;

export interface PlotKind { type: number; name: string; rule: string; hall: boolean }
const ORIGINAL: [string, string][] = [
  ['公園', '只有一層，不收任何費用'],
  ['旅館', '別人停下要住店，按天付住宿費'],
  ['購物中心', '別人停下要購物，付購物費'],
  ['加油站', '只有一層，騎車開車的人付加油費'],
  ['研究所', '地主停下可以研發道具'],
];
/** Every building a map's maker may choose from, the original five first. */
export const PLOT_KINDS: readonly PlotKind[] = [
  ...ORIGINAL.map(([name, rule], type) => ({ type, name, rule, hall: false })),
  ...HALLS.map(type => ({ type, name: HALL_NAMES[type], rule: `別人停下要和地主賭一局${C.GAME_NAMES[HALL_GAME[type]]}`, hall: true })),
];
export const plotKind = (type: number): PlotKind | undefined => PLOT_KINDS.find(k => k.type === type);

/**
 * A map's five kinds made safe: known ones, each once, PLOT_COUNT of them (short: filled up with the original's in
 * their order), in the order of PLOT_KINDS — the picker's row reads the same on every map. Null: the original five.
 */
export function plotKinds(v: unknown): number[] | null {
  if (!Array.isArray(v)) return null;
  const got = new Set(v.filter(t => Number.isInteger(t) && plotKind(t as number)) as number[]);
  if (!got.size) return null;
  const all = PLOT_KINDS.map(k => k.type);
  const out = all.filter(t => got.has(t)).slice(0, PLOT_COUNT);
  for (const t of all) if (out.length < PLOT_COUNT && !out.includes(t)) out.push(t);
  out.sort((a, b) => a - b);
  return out.every((t, i) => t === PLOT_ORIGINAL[i]) ? null : out;
}

/** The halls of an ordinary map: 大富翁城's tables in 元, the caps with the 物價指數, the banker away as §5.4 says. */
class LocalHalls extends CasinoRules {
  constructor(private readonly g: Game) { super(); }
  game(): Game { return this.g; }
  get chipsOnly(): boolean { return false; }
  scale(): number { return this.g.priceIndex; }
  /** The lowest stake a tenth of the level's cap, as on 大富翁城 (the user 2026-11-27). */
  minStake(level: number): number { return Math.round(this.cap(level) / 10); }
}

const fmt = (n: number) => Math.trunc(n).toLocaleString('en-US');

export class PlotRules implements MapRules {
  readonly kinds: number[];
  private readonly halls: LocalHalls;

  constructor(readonly g: Game, kinds: number[]) {
    this.kinds = plotKinds(kinds) ?? [...PLOT_ORIGINAL];
    this.halls = new LocalHalls(g);
  }

  /** 百家樂's 路單 of the map (the table reads it off the game's rules, ui/screens/casino.ts). */
  get road(): ('B' | 'P' | 'T')[] { return this.halls.road; }
  /** Games played at the map's halls. */
  get visits(): number { return this.halls.visits; }
  /** A hall's cap at its level, in 元 now (the info windows). */
  cap(level: number): number { return this.halls.cap(level); }

  ownPlot(f: Facility): boolean { return isHall(f.type); }

  *landOnFacility(g: Game, p: Player, f: Facility): Flow<boolean> {
    const me = p.id + 1, human = g.isHuman(p);
    if (f.owner === 0) return false;                                    // buying: the original's
    if (f.owner === me) {
      if (f.level > 0) return false;                                    // a level more, the lab: the original's
      if (p.sleepwalk) return true;
      const cost = f.price * g.priceIndex;
      if (cost > p.cash) { if (human) yield* g.say(p.id, '您的現金不足！'); return true; }
      if (!human && g.smartAi(p) && !g.smart.wantsToBuild(p, cost)) return true;
      const type = human ? yield* this.askKind(p, f, `建設費用 ${fmt(cost)}元`) : this.aiKind(g, p, f);
      if (type < 0) return true;
      if (yield* g.investmentBlocked(p)) return true;
      f.type = type; f.level = 1; p.cash -= cost;
      yield { t: 'build', p: p.id, kind: 'facility', id: f.id, level: 1, cost };
      yield* g.blessing(p, f.id + 4000);
      return true;
    }
    if (f.level < 1 || !isHall(f.type)) return false;                   // 旅館, 購物中心, 加油站: the original's
    // 工程車 does not go in (19 §3.6), as on 大富翁城
    if ((p.traffic & 0x83) === 3 && !p.sleepwalk && !p.hotel) return true;
    yield* this.halls.visit(g, p, f);
    return true;
  }

  /** The human picks the building (screen 'plot-kind': the five in one row); -1 cancels. */
  *askKind(p: Player, f: Facility, text: string, except?: number): Flow<number> {
    const options = this.kinds.map(t => ({ label: plotKind(t)!.name, value: t, detail: plotKind(t)!.rule, disabled: t === except }));
    const a = yield ask({ t: 'choose', p: p.id, title: `${f.name}：選擇要蓋的建築`, text, options, cancellable: true, screen: 'plot-kind' });
    return typeof a === 'number' && this.kinds.includes(a) && a !== except ? a : -1;
  }

  /**
   * A computer's building: its task card's first (挑戰模式), else weighed — 購物中心 and the halls most, never a 公園
   * while anything else may be built — one of each kind on the map first. Its own stream (the game's rand() untouched).
   */
  aiKind(g: Game, p: Player, f: Facility): number {
    const want = g.challengeAi?.facilityType(p, f.name);
    if (want !== undefined && this.kinds.includes(want)) return want;
    const w = new Map(this.kinds.map(t => [t, t === 0 ? 0 : t === 2 ? 4 : t === 1 || isHall(t) ? 3 : 2] as [number, number]));
    for (const o of g.board.facilities) if (o !== f && o.level && (w.get(o.type) ?? 0) > 1) w.set(o.type, w.get(o.type)! - 1);
    const total = [...w.values()].reduce((a, b) => a + b, 0);
    if (!total) return this.kinds[0];
    let r = this.halls.visitRng(g, p).below(total);
    for (const [t, n] of w) { r -= n; if (r < 0) return t; }
    return this.kinds[this.kinds.length - 1];
  }

  /** The building an effect puts on an empty plot with no choice (a computer's 天使卡, 機器工人 …): each plot's own, round the kinds that earn. */
  facilityType(f: Facility): number {
    const k = this.kinds.filter(t => t !== 0);
    return k[(f.id - 1) % k.length];
  }

  /** A human's free building there: the picker; a cancel builds the plot's own. */
  *pickFacilityType(_g: Game, p: Player, f: Facility): Flow<number> {
    const t = yield* this.askKind(p, f, '免費建設（取消：蓋這塊地預設的建築）');
    return t >= 0 ? t : this.facilityType(f);
  }

  /**
   * 改建卡 on a building here: another of the map's five, the level kept (a one-floor kind back to one floor,
   * cards.ts). A computer's original choice when the map has it; else a rival's building becomes one that earns
   * nothing (公園, 研究所) when there is one, its own the next kind that earns.
   */
  *rebuildFacility(g: Game, p: Player, f: Facility, human: boolean): Flow<number> {
    if (human) return yield* this.askKind(p, f, `改建成哪一種建築？${isHall(f.type) ? `（等級 ${f.level} 不變）` : ''}`, f.type);
    const others = this.kinds.filter(t => t !== f.type), t = g.cards.aiArg0;
    if (others.includes(t)) return t;
    if (f.owner !== p.id + 1) return others.find(x => x === 0 || x === 4) ?? others[0];
    return others.find(x => x !== 0 && x !== 4) ?? others[0];
  }

  saveState(): unknown { return { road: this.halls.road }; }
  loadState(s: unknown): void { this.halls.road = [...((s as { road?: ('B' | 'P' | 'T')[] } | undefined)?.road ?? [])]; }
}

/** A game's rules when they are a player's map's own plots, or null. */
export const plotRules = (g: Game | null | undefined): PlotRules | null => (g?.rules instanceof PlotRules ? g.rules : null);

PLOT_RULES.make = (g, kinds) => new PlotRules(g, kinds);
