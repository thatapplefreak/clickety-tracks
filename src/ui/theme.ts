// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import type { ThemeName } from './prefs';

/** The browser bar color for each theme. Matches `--chrome` in style.css. */
export const THEME_COLORS: Record<ThemeName, string> = {
  warm: '#f6f0e6',
  dusk: '#17120e',
};

export function applyTheme(theme: ThemeName, reducedMotion: boolean): void {
  document.documentElement.dataset.theme = theme;
  document.documentElement.dataset.reducedMotion = reducedMotion ? 'true' : 'false';
  let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (!meta) {
    meta = document.createElement('meta');
    meta.name = 'theme-color';
    document.head.append(meta);
  }
  meta.content = THEME_COLORS[theme];
}

/** The theme now applied to the page. */
export function activeTheme(): ThemeName {
  if (typeof document === 'undefined') return 'warm';
  return document.documentElement.dataset.theme === 'dusk' ? 'dusk' : 'warm';
}
