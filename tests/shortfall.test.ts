// @vitest-environment happy-dom
// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getPieceType } from '../src/catalog/api';
import { SHORTFALL_KEY, shortfallCount, shortfallWarning } from '../src/ui/shortfall';

const row = (used: number, owned: number) => ({
  piece: getPieceType('straight_long')!,
  used,
  owned,
  over: used > owned,
});

beforeEach(() => localStorage.clear());
afterEach(() => vi.unstubAllGlobals());

describe('shortfall warning', () => {
  it('counts only the pieces beyond what is owned', () => {
    expect(shortfallCount([row(5, 3), row(1, 0), row(2, 4)])).toBe(3);
    expect(shortfallCount([])).toBe(0);
  });

  it('starts minimized when that was remembered', () => {
    localStorage.setItem(SHORTFALL_KEY, '1');
    const status = document.createElement('div');
    shortfallWarning(status)([row(1, 0)]);
    const button = status.querySelector('button')!;
    expect(button.textContent).toBe('1 short');
    expect(button.getAttribute('aria-label')).toContain('1 piece short');
  });

  it('still minimizes when storage is unavailable', () => {
    const fail = () => {
      throw new Error('denied');
    };
    vi.stubGlobal('localStorage', { getItem: fail, setItem: fail });
    const status = document.createElement('div');
    const draw = shortfallWarning(status);
    draw([row(3, 0)]);
    status.querySelector('button')!.click();
    draw([row(4, 0)]);
    expect(status.querySelector('button')!.textContent).toBe('4 short');
  });

  it('lets the keyboard reach the text only while it scrolls', () => {
    const status = document.createElement('div');
    const draw = shortfallWarning(status);
    draw([row(1, 0)]);
    const text = status.querySelector('span')!;
    expect(text.hasAttribute('tabindex')).toBe(false);
    const height = vi.spyOn(text, 'scrollHeight', 'get').mockReturnValue(200);
    draw([row(2, 0)]);
    expect(text.tabIndex).toBe(0);
    expect(text.getAttribute('aria-label')).toBeTruthy();
    expect(text.textContent).toContain('Using more than you own');
    height.mockReturnValue(0);
    draw([row(1, 0)]);
    expect(text.hasAttribute('tabindex')).toBe(false);
    expect(text.hasAttribute('aria-label')).toBe(false);
  });
});
