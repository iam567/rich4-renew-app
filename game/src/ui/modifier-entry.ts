/**
 * Whether the in-game 修改器 entry is shown. Off unless the launch asked for it: RICH4_MODIFIER=1 for the dev server
 * and a build (vite.config.ts), or the desktop app started with --modifier / RICH4_MODIFIER=1 (desktop/main.cjs,
 * preload.cjs).
 */
export function modifierEntryOn(): boolean {
  if (typeof __MODIFIER_ENTRY__ !== 'undefined' && __MODIFIER_ENTRY__) return true;
  return (globalThis as { rich4Desktop?: { modifier?: boolean } }).rich4Desktop?.modifier === true;
}
