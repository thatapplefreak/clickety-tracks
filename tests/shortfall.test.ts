// @vitest-environment happy-dom
// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { describe, expect, it } from 'vitest';
import {
  SHOW_SHORTFALL_ACTION,
  revealShortfallGroup,
  shortfallBadge,
  shortfallCount,
  shortfallLabel,
} from '../src/ui/shortfall';

const row = (used: number, owned: number) => ({ used, owned });

describe('shortfall badge', () => {
  it('counts only the pieces beyond what is owned', () => {
    expect(shortfallCount([row(5, 3), row(1, 0), row(2, 4)])).toBe(3);
    expect(shortfallCount([])).toBe(0);
  });

  it('shows a compact count with the full meaning for assistive tech', () => {
    const badge = shortfallBadge();
    badge.draw([row(5, 3), row(4, 0)]);
    const { element } = badge;
    expect(element.tagName).toBe('BUTTON');
    expect(element.type).toBe('button');
    expect(element.hidden).toBe(false);
    expect(element.textContent).toBe('6 short');
    expect(element.dataset.action).toBe(SHOW_SHORTFALL_ACTION);
    expect(element.getAttribute('aria-label')).toBe(shortfallLabel(6));
    expect(element.getAttribute('aria-label')).toMatch(/^6 pieces short/);
    expect(element.title).toBe(shortfallLabel(6));
    expect(shortfallLabel(1)).toMatch(/^1 piece short/);
  });

  it('hides when nothing is short and returns with the new count', () => {
    const badge = shortfallBadge();
    expect(badge.element.hidden).toBe(true);
    badge.draw([row(2, 0)]);
    expect(badge.element.hidden).toBe(false);
    badge.draw([row(2, 2)]);
    expect(badge.element.hidden).toBe(true);
    badge.draw([row(3, 2)]);
    expect(badge.element.hidden).toBe(false);
    expect(badge.element.textContent).toBe('1 short');
  });

  it('opens the "Not enough owned" group and focuses its heading', () => {
    const root = document.createElement('div');
    root.innerHTML =
      '<details data-issue-group="shortfall"><summary>Not enough owned</summary></details>';
    document.body.append(root);
    const group = root.querySelector('details')!;
    expect(revealShortfallGroup(root, false)).toBe(true);
    expect(group.open).toBe(true);
    expect(document.activeElement).toBe(group.querySelector('summary'));
    root.remove();
    expect(revealShortfallGroup(document.createElement('div'), false)).toBe(false);
  });
});
