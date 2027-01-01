// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import type { ThemeName } from './prefs';

export function applyTheme(theme: ThemeName, reducedMotion: boolean): void {
  document.documentElement.dataset.theme = theme;
  document.documentElement.dataset.reducedMotion = reducedMotion ? 'true' : 'false';
}
