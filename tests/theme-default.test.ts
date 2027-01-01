// @vitest-environment happy-dom
// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_PREFS,
  loadPrefs,
  savePrefs,
  systemTheme,
  watchSystemTheme,
} from '../src/ui/prefs';
import { applyTheme, THEME_COLORS } from '../src/ui/theme';

function memoryStorage(initial?: unknown) {
  const memory = new Map<string, string>();
  if (initial !== undefined) memory.set('train-table.ui-prefs', JSON.stringify(initial));
  return {
    memory,
    getItem: (key: string) => memory.get(key) ?? null,
    setItem: (key: string, value: string) => {
      memory.set(key, value);
    },
  };
}

/** A matchMedia stand-in whose dark mode can be flipped. */
function fakeDarkMode(dark: boolean) {
  const listeners = new Set<(event: MediaQueryListEvent) => void>();
  const query = {
    get matches() {
      return dark;
    },
    addEventListener: (_: string, fn: (event: MediaQueryListEvent) => void) =>
      listeners.add(fn),
    removeEventListener: (_: string, fn: (event: MediaQueryListEvent) => void) =>
      listeners.delete(fn),
  };
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => query),
  );
  return {
    listeners,
    set(next: boolean) {
      dark = next;
      for (const fn of listeners) fn({ matches: next } as MediaQueryListEvent);
    },
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('default theme follows the device', () => {
  it('picks dusk for a new visitor on a dark device and warm otherwise', () => {
    expect(loadPrefs(memoryStorage(), 'dusk')).toEqual({
      ...DEFAULT_PREFS,
      theme: 'dusk',
    });
    expect(loadPrefs(memoryStorage(), 'warm')).toEqual(DEFAULT_PREFS);
  });

  it('reads prefers-color-scheme', () => {
    const mode = fakeDarkMode(true);
    expect(systemTheme()).toBe('dusk');
    expect(loadPrefs(memoryStorage()).theme).toBe('dusk');
    mode.set(false);
    expect(systemTheme()).toBe('warm');
  });

  it('falls back to warm without matchMedia', () => {
    vi.stubGlobal('matchMedia', undefined);
    expect(systemTheme()).toBe('warm');
    expect(watchSystemTheme(() => {})).toBeTypeOf('function');
  });

  it('does not count other saved settings as a theme pick', () => {
    const storage = memoryStorage();
    // A dark-device visitor closes a panel: the whole prefs object is saved.
    const first = loadPrefs(storage, 'dusk');
    savePrefs({ ...first, leftOpen: false, dismissedOnboarding: true }, storage);
    // Later the device is light: the theme follows it, the other settings stay.
    const later = loadPrefs(storage, 'warm');
    expect(later.theme).toBe('warm');
    expect(later.themeChosen).toBe(false);
    expect(later.leftOpen).toBe(false);
    expect(later.dismissedOnboarding).toBe(true);
  });

  it('keeps a theme picked in Settings over the device', () => {
    const storage = memoryStorage();
    savePrefs({ ...DEFAULT_PREFS, theme: 'warm', themeChosen: true }, storage);
    expect(loadPrefs(storage, 'dusk').theme).toBe('warm');
    savePrefs({ ...DEFAULT_PREFS, theme: 'dusk', themeChosen: true }, storage);
    expect(loadPrefs(storage, 'warm').theme).toBe('dusk');
  });

  it('keeps dusk saved before the pick flag existed', () => {
    const legacy = { ...DEFAULT_PREFS, theme: 'dusk' } as Record<string, unknown>;
    delete legacy.themeChosen;
    const loaded = loadPrefs(memoryStorage(legacy), 'warm');
    expect(loaded.theme).toBe('dusk');
    expect(loaded.themeChosen).toBe(true);
  });

  it('treats warm saved before the pick flag existed as the old default', () => {
    const legacy = { ...DEFAULT_PREFS } as Record<string, unknown>;
    delete legacy.themeChosen;
    const loaded = loadPrefs(memoryStorage(legacy), 'dusk');
    expect(loaded.theme).toBe('dusk');
    expect(loaded.themeChosen).toBe(false);
  });

  it('reports device changes until stopped', () => {
    const mode = fakeDarkMode(false);
    const seen: string[] = [];
    const stop = watchSystemTheme((theme) => seen.push(theme));
    mode.set(true);
    mode.set(false);
    stop();
    mode.set(true);
    expect(seen).toEqual(['dusk', 'warm']);
    expect(mode.listeners.size).toBe(0);
  });

  it('colors the browser bar for the theme', () => {
    applyTheme('dusk', false);
    expect(
      document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')?.content,
    ).toBe(THEME_COLORS.dusk);
  });
});
