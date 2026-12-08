/**
 * 盛世起航 · 南京城 (map 112): the city half's own rules — for now only its news and fate decks
 * (shengshi-city-events.ts, docs/rules/41), drawn by 長安's deck runner. Everything else on the map is the plain game;
 * the sea half (map 113) is shengshi.ts.
 */
import type { Flow, Game, MapRules } from './game';
import type { Player } from './types';
import { drawCnDeck } from './changan';
import { SS_CITY_FATE, SS_CITY_NEWS } from './shengshi-city-events';

export const NANJING_MAP = 112;
/** The news board's title (as 長安's 邸報, 清明上河's 汴京小報). */
export const NANJING_PAPER = '應天邸報';

export class ShengshiCityRules implements MapRules {
  constructor(readonly g: Game) {}

  /** The events here never hand out 均富卡 or 均貧卡 (the user 2026-12-04: 「不要抽到均富卡/均貧卡」). */
  readonly noGiftCards = [1, 2];

  *news(g: Game, p: Player): Flow<boolean> { return yield* drawCnDeck(g, p, SS_CITY_NEWS, 'news', NANJING_PAPER); }
  *fate(g: Game, p: Player): Flow<boolean> { return yield* drawCnDeck(g, p, SS_CITY_FATE, 'fate', NANJING_PAPER); }
}

// (registered for map 112 by shengshi-voyage.ts: the city's rules there, the sea's for who has sailed)
