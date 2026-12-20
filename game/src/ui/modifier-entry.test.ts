import { afterEach, describe, expect, it } from 'vitest';
import { modifierEntryOn } from './modifier-entry';

const desk = (globalThis as { rich4Desktop?: unknown });
afterEach(() => { delete desk.rich4Desktop; });

describe('修改器 entry gate', () => {
  it('is off by default and on when the desktop app was started with --modifier', () => {
    delete desk.rich4Desktop;
    expect(modifierEntryOn()).toBe(false);
    desk.rich4Desktop = { modifier: false };
    expect(modifierEntryOn()).toBe(false);
    desk.rich4Desktop = { modifier: true };
    expect(modifierEntryOn()).toBe(true);
  });
});
