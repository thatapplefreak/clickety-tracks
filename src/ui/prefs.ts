// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
export type ThemeName = 'warm' | 'dusk';

export interface UiPrefs {
  /** The theme in use: the one picked in Settings, or else the device's. */
  theme: ThemeName;
  /** True once a theme is picked in Settings. Until then the theme follows the device. */
  themeChosen: boolean;
  reducedMotion: boolean;
  showHints: boolean;
  /** Mark the way each switch is set, in both views. */
  showSwitchDirections: boolean;
  leftOpen: boolean;
  rightOpen: boolean;
  dismissedOnboarding: boolean;
}

// Keeps the app's first name, so saved settings still load.
const KEY = 'train-table.ui-prefs';

export const DEFAULT_PREFS: UiPrefs = {
  theme: 'warm',
  themeChosen: false,
  reducedMotion: false,
  showHints: true,
  showSwitchDirections: false,
  leftOpen: true,
  rightOpen: true,
  dismissedOnboarding: false,
};

const DARK_QUERY = '(prefers-color-scheme: dark)';

/** The device's color scheme as a theme: dark is dusk, anything else is warm. */
export function systemTheme(): ThemeName {
  try {
    return globalThis.matchMedia?.(DARK_QUERY).matches ? 'dusk' : 'warm';
  } catch {
    return 'warm';
  }
}

/**
 * Call `onChange` with the new theme whenever the device's color scheme changes.
 * Returns a function that stops listening.
 */
export function watchSystemTheme(onChange: (theme: ThemeName) => void): () => void {
  let query: MediaQueryList | undefined;
  try {
    query = globalThis.matchMedia?.(DARK_QUERY);
  } catch {
    query = undefined;
  }
  if (!query) return () => {};
  const listener = (event: MediaQueryListEvent) =>
    onChange(event.matches ? 'dusk' : 'warm');
  query.addEventListener?.('change', listener);
  return () => query.removeEventListener?.('change', listener);
}

/** Whether saved prefs hold a theme picked in Settings. */
function savedThemeChosen(parsed: Partial<UiPrefs>): boolean {
  if (typeof parsed.themeChosen === 'boolean') return parsed.themeChosen;
  // Saved before `themeChosen` existed. Warm was the default and was saved with
  // every other setting, so only dusk shows a pick.
  return parsed.theme === 'dusk';
}

export function loadPrefs(
  storage?: Pick<Storage, 'getItem'>,
  system: ThemeName = systemTheme(),
): UiPrefs {
  try {
    // Some browsers throw on reading localStorage itself, so read it in here.
    const raw = (storage ?? globalThis.localStorage).getItem(KEY);
    if (!raw) return { ...DEFAULT_PREFS, theme: system };
    const parsed = JSON.parse(raw) as Partial<UiPrefs>;
    const themeChosen = savedThemeChosen(parsed);
    const saved: ThemeName = parsed.theme === 'dusk' ? 'dusk' : 'warm';
    return {
      theme: themeChosen ? saved : system,
      themeChosen,
      reducedMotion: Boolean(parsed.reducedMotion),
      showHints: parsed.showHints !== false,
      showSwitchDirections: parsed.showSwitchDirections === true,
      leftOpen: parsed.leftOpen !== false,
      rightOpen: parsed.rightOpen !== false,
      dismissedOnboarding: Boolean(parsed.dismissedOnboarding),
    };
  } catch {
    return { ...DEFAULT_PREFS, theme: system };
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

/**
 * Show or hide a panel. On a narrow screen, showing one hides the other, and hiding the
 * one on show leaves none, so the other does not appear in its place.
 */
export function togglePanel(prefs: UiPrefs, side: PanelSide, narrow: boolean): UiPrefs {
  const visible = visiblePanels(prefs, narrow);
  const show = !visible[side];
  const other = (open: boolean, seen: boolean) => (narrow ? seen && !show : open);
  if (side === 'left') {
    return { ...prefs, leftOpen: show, rightOpen: other(prefs.rightOpen, visible.right) };
  }
  return { ...prefs, rightOpen: show, leftOpen: other(prefs.leftOpen, visible.left) };
}
