import type { ThemeName } from './prefs';

export function applyTheme(theme: ThemeName, reducedMotion: boolean): void {
  document.documentElement.dataset.theme = theme;
  document.documentElement.dataset.reducedMotion = reducedMotion ? 'true' : 'false';
}
