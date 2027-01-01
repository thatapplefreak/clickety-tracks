// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
export type ThemeName = 'warm' | 'dusk';

export interface UiPrefs {
  theme: ThemeName;
  reducedMotion: boolean;
  showHints: boolean;
  leftOpen: boolean;
  rightOpen: boolean;
  dismissedOnboarding: boolean;
}

// Keeps the app's first name, so saved settings still load.
const KEY = 'train-table.ui-prefs';

export const DEFAULT_PREFS: UiPrefs = {
  theme: 'warm',
  reducedMotion: false,
  showHints: true,
  leftOpen: true,
  rightOpen: true,
  dismissedOnboarding: false,
};

export function loadPrefs(storage?: Pick<Storage, 'getItem'>): UiPrefs {
  try {
    // Some browsers throw on reading localStorage itself, so read it in here.
    const raw = (storage ?? globalThis.localStorage).getItem(KEY);
    if (!raw) return { ...DEFAULT_PREFS };
    const parsed = JSON.parse(raw) as Partial<UiPrefs>;
    return {
      theme: parsed.theme === 'dusk' ? 'dusk' : 'warm',
      reducedMotion: Boolean(parsed.reducedMotion),
      showHints: parsed.showHints !== false,
      leftOpen: parsed.leftOpen !== false,
      rightOpen: parsed.rightOpen !== false,
      dismissedOnboarding: Boolean(parsed.dismissedOnboarding),
    };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export function savePrefs(prefs: UiPrefs, storage?: Pick<Storage, 'setItem'>): void {
  try {
    (storage ?? globalThis.localStorage).setItem(KEY, JSON.stringify(prefs));
  } catch {
    // Storage is blocked or full: the settings last for this session only.
  }
}

export type PanelSide = 'left' | 'right';

/** Panels to show. A narrow screen has room for one, and the piece palette wins. */
export function visiblePanels(
  prefs: Pick<UiPrefs, 'leftOpen' | 'rightOpen'>,
  narrow: boolean,
): { left: boolean; right: boolean } {
  return {
    left: prefs.leftOpen,
    right: prefs.rightOpen && !(narrow && prefs.leftOpen),
  };
}

/** Show or hide a panel. On a narrow screen, showing one hides the other. */
export function togglePanel(prefs: UiPrefs, side: PanelSide, narrow: boolean): UiPrefs {
  const show = !visiblePanels(prefs, narrow)[side];
  if (side === 'left') {
    return { ...prefs, leftOpen: show, rightOpen: prefs.rightOpen && !(narrow && show) };
  }
  return { ...prefs, rightOpen: show, leftOpen: prefs.leftOpen && !(narrow && show) };
}
