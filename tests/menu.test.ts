// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import { menu } from '../src/ui/menu';

let wrap: HTMLElement;
let toggle: HTMLElement;

function item(id: string, tag = 'button'): HTMLElement {
  const node = document.createElement(tag);
  node.id = id;
  if (tag === 'a') node.setAttribute('href', '#');
  return node;
}

/** Press a key on the focused element. Returns the event, to see if it was handled. */
function press(key: string, init: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent('keydown', {
    key,
    bubbles: true,
    cancelable: true,
    ...init,
  });
  document.activeElement?.dispatchEvent(event);
  return event;
}

const focused = () => document.activeElement?.id;
const isOpen = () => wrap.classList.contains('open');

beforeEach(() => {
  const off = item('off');
  off.setAttribute('disabled', '');
  const items = [item('first'), off, item('middle'), item('last', 'a')];
  wrap = menu('test-menu', 'Test', 'chevron', items);
  document.body.replaceChildren(wrap);
  toggle = wrap.querySelector<HTMLElement>('.menu-toggle')!;
  toggle.focus();
});

describe('menu keyboard', () => {
  it('opens from the toggle on the first or last item', () => {
    expect(press('ArrowDown').defaultPrevented).toBe(true);
    expect(isOpen()).toBe(true);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(focused()).toBe('first');

    press('Escape');
    expect(isOpen()).toBe(false);
    expect(document.activeElement).toBe(toggle);

    press('ArrowUp');
    expect(isOpen()).toBe(true);
    expect(focused()).toBe('last');
  });

  it('moves between enabled items and wraps', () => {
    press('ArrowDown');
    const visit = (key: string) => {
      press(key);
      return focused();
    };
    expect(['ArrowDown', 'ArrowDown', 'ArrowDown'].map(visit)).toEqual([
      'middle',
      'last',
      'first',
    ]);
    expect(['ArrowUp', 'ArrowUp', 'ArrowUp'].map(visit)).toEqual([
      'last',
      'middle',
      'first',
    ]);
    expect(['End', 'Home'].map(visit)).toEqual(['last', 'first']);
  });

  it('leaves other keys alone', () => {
    expect(press('Home').defaultPrevented).toBe(false);
    expect(press('ArrowDown', { altKey: true }).defaultPrevented).toBe(false);
    expect(isOpen()).toBe(false);
    // A toolbar laid out in line shows the items without opening the menu.
    wrap.querySelector<HTMLElement>('#first')!.focus();
    expect(press('ArrowDown').defaultPrevented).toBe(false);
    expect(focused()).toBe('first');
  });
});

it('shifts a dropdown away from the left edge and updates available space on resize', () => {
  const list = wrap.querySelector<HTMLElement>('.menu-items')!;
  Object.defineProperty(list, 'offsetWidth', { value: 180 });
  wrap.getBoundingClientRect = () => new DOMRect(20, 40, 100, 44);
  toggle.click();
  expect(list.style.getPropertyValue('--menu-offset')).toBe('-68px');
  expect(list.style.getPropertyValue('--menu-space')).toBe(
    `${window.innerHeight - 98}px`,
  );

  wrap.getBoundingClientRect = () => new DOMRect(120, 0, 100, 44);
  window.dispatchEvent(new Event('resize'));
  expect(list.style.getPropertyValue('--menu-offset')).toBe('0px');
  expect(list.style.getPropertyValue('--menu-space')).toBe(
    `${window.innerHeight - 58}px`,
  );
  toggle.click();
});
