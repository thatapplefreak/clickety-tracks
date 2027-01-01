// @vitest-environment happy-dom
// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastHost } from '../src/ui/toasts';

let root: HTMLElement;
let host: ToastHost;

beforeEach(() => {
  vi.useFakeTimers();
  root = document.createElement('div');
  host = new ToastHost(root);
});

afterEach(() => {
  vi.useRealTimers();
});

describe('toasts', () => {
  it('closes only the clicked toast', () => {
    host.show('First');
    host.show('Second', 'error');
    (root.firstElementChild as HTMLElement).click();
    expect(root.children).toHaveLength(1);
    expect(root.textContent).toBe('Second');
    expect(vi.getTimerCount()).toBe(1);
  });

  it.each([
    ['info', 'status', 4200],
    ['warn', 'status', 4200],
    ['error', 'alert', 8000],
  ] as const)('shows %s with role %s for %i ms', (kind, role, ms) => {
    host.show('Message', kind);
    expect(root.firstElementChild?.getAttribute('role')).toBe(role);
    vi.advanceTimersByTime(ms - 1);
    expect(root.children).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(root.children).toHaveLength(0);
  });

  it('keeps an explicit duration', () => {
    host.show('Message', 'warn', 6000);
    vi.advanceTimersByTime(5999);
    expect(root.children).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(root.children).toHaveLength(0);
  });
});
