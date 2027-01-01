// @vitest-environment happy-dom
// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { beforeEach, describe, expect, it } from 'vitest';
import type { ThemeName } from '../src/ui/prefs';
import { applyTheme } from '../src/ui/theme';

beforeEach(() => {
  delete document.documentElement.dataset.theme;
  delete document.documentElement.dataset.reducedMotion;
});

describe('applyTheme', () => {
  const cases: ReadonlyArray<readonly [ThemeName, boolean, 'true' | 'false']> = [
    ['warm', false, 'false'],
    ['warm', true, 'true'],
    ['dusk', false, 'false'],
    ['dusk', true, 'true'],
  ];

  it.each(cases)(
    'sets data attributes for theme %s with reducedMotion=%s',
    (theme, reducedMotion, expectedMotion) => {
      applyTheme(theme, reducedMotion);

      const root = document.documentElement;
      expect(root.dataset.theme).toBe(theme);
      expect(root.dataset.reducedMotion).toBe(expectedMotion);
      expect(root.getAttribute('data-theme')).toBe(theme);
      expect(root.getAttribute('data-reduced-motion')).toBe(expectedMotion);
    },
  );

  it('overwrites previously applied theme and reduced-motion attributes', () => {
    applyTheme('warm', false);
    applyTheme('dusk', true);

    const root = document.documentElement;
    expect(root.dataset.theme).toBe('dusk');
    expect(root.dataset.reducedMotion).toBe('true');

    applyTheme('warm', false);
    expect(root.dataset.theme).toBe('warm');
    expect(root.dataset.reducedMotion).toBe('false');
  });
});
