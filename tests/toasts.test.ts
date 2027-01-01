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

describe('toast keyboard', () => {
  const shown = () => [...root.children].map((toast) => toast.textContent);

  function press(target: Element, init: KeyboardEventInit = {}): KeyboardEvent {
    const event = new KeyboardEvent('keydown', {
      key: 'Escape',
      bubbles: true,
      cancelable: true,
      ...init,
    });
    target.dispatchEvent(event);
    return event;
  }

  beforeEach(() => {
    document.body.replaceChildren(root);
    host.show('older');
    host.show('newer', 'error');
  });

  it('removes the newest toast on each Escape, and leaves focus and the event alone', () => {
    const button = document.createElement('button');
    document.body.append(button);
    button.focus();
    expect(press(button).defaultPrevented).toBe(false);
    expect(shown()).toEqual(['older']);
    expect(document.activeElement).toBe(button);
    press(button);
    expect(shown()).toEqual([]);
    press(button);
    expect(shown()).toEqual([]);
  });

  it('ignores other keys and a held Escape', () => {
    press(document.body, { key: 'Enter' });
    press(document.body, { repeat: true });
    expect(shown()).toEqual(['older', 'newer']);
  });

  it('leaves Escape to a text field, an open dialog and the focused welcome card', () => {
    const input = document.createElement('input');
    const card = document.createElement('section');
    card.setAttribute('role', 'dialog');
    document.body.append(input, card);
    press(input);
    press(card);
    expect(shown()).toEqual(['older', 'newer']);

    const dialog = document.createElement('dialog');
    dialog.setAttribute('open', '');
    document.body.append(dialog);
    press(document.body);
    expect(shown()).toEqual(['older', 'newer']);
    dialog.remove();
    press(document.body);
    expect(shown()).toEqual(['older']);
  });
});
