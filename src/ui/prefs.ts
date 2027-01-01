export type ThemeName = 'warm' | 'dusk';

export interface UiPrefs {
  theme: ThemeName;
  reducedMotion: boolean;
  showHints: boolean;
  leftOpen: boolean;
  rightOpen: boolean;
  dismissedOnboarding: boolean;
}

const KEY = 'train-table.ui-prefs';

export const DEFAULT_PREFS: UiPrefs = {
  theme: 'warm',
  reducedMotion: false,
  showHints: true,
  leftOpen: true,
  rightOpen: true,
  dismissedOnboarding: false,
};

export function loadPrefs(storage: Pick<Storage, 'getItem'> = localStorage): UiPrefs {
  try {
    const raw = storage.getItem(KEY);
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

export function savePrefs(
  prefs: UiPrefs,
  storage: Pick<Storage, 'setItem'> = localStorage,
): void {
  storage.setItem(KEY, JSON.stringify(prefs));
}
