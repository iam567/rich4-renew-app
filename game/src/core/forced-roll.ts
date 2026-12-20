/**
 * The modifier's dice override (ui/modifier.ts): the faces a player's next roll has to show. It lives in a WeakMap
 * keyed by the Player because 大富豪模式 shares one Player array between its cities; a field on one Game would be
 * lost when the player rolls in another city. Runtime only: loading a save starts with no forced roll, and the old
 * Player objects can be collected.
 */
import type { Player } from './types';

const forced = new WeakMap<Player, readonly (number | null)[]>();

/** Set the faces for p's next roll; a null slot rolls that die as usual. At most three dice. */
export function forceNextRoll(p: Player, values: readonly (number | null)[]): void {
  forced.set(p, values.slice(0, 3).map(v => (typeof v === 'number' && Number.isFinite(v) ? Math.min(6, Math.max(1, Math.trunc(v))) : null)));
}

/** The faces set for p, if any (read by the screen to show what is waiting). */
export function forcedRoll(p: Player): readonly (number | null)[] | undefined {
  return forced.get(p);
}

export function clearForcedRoll(p: Player): void {
  forced.delete(p);
}

/** Read and clear: the roll about to happen takes the setting. */
export function takeForcedRoll(p: Player): readonly (number | null)[] | undefined {
  const v = forced.get(p);
  forced.delete(p);
  return v;
}
