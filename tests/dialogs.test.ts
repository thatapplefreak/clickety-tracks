// @vitest-environment happy-dom
// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { beforeEach, describe, expect, it } from 'vitest';
import {
  confirmDialog,
  dismissOnBackdrop,
  focusOrigin,
  openModal,
  promptDialog,
} from '../src/ui/dialogs';
import { modalHeader } from '../src/ui/shell-dom';

let host: HTMLElement;
let opener: HTMLButtonElement;

const dialog = () => host.querySelector('dialog')!;
const clickButton = (selector: string) =>
  dialog().querySelector<HTMLButtonElement>(selector)!.click();
const pressEscape = () =>
  dialog().dispatchEvent(new Event('cancel', { cancelable: true }));

beforeEach(() => {
  host = document.createElement('div');
  opener = document.createElement('button');
  host.append(opener);
  document.body.replaceChildren(host);
  opener.focus();
});

describe('dialog focus return', () => {
  it.each([
    ['confirm', () => clickButton('.primary'), true],
    ['cancel', () => clickButton('.ghost'), false],
    ['Escape', pressEscape, false],
  ])('confirmDialog returns focus after %s', async (_name, close, expected) => {
    const result = confirmDialog(host, 'Title', 'Message');
    expect(document.activeElement).toBe(dialog().querySelector('.primary'));
    close();
    expect(await result).toBe(expected);
    expect(document.activeElement).toBe(opener);
  });

  it.each([
    [
      'save',
      () =>
        dialog()
          .querySelector('form')!
          .dispatchEvent(new Event('submit', { cancelable: true })),
      'Old',
    ],
    ['cancel', () => clickButton('.ghost'), null],
    ['Escape', pressEscape, null],
  ])('promptDialog returns focus after %s', async (_name, close, expected) => {
    const result = promptDialog(host, 'Title', 'Name', 'Old');
    expect(document.activeElement).toBe(dialog().querySelector('input'));
    close();
    expect(await result).toBe(expected);
    expect(document.activeElement).toBe(opener);
  });

  it('closes cleanly when the earlier element is gone', async () => {
    const result = confirmDialog(host, 'Title', 'Message');
    opener.remove();
    clickButton('.primary');
    expect(await result).toBe(true);
    expect(document.activeElement).not.toBe(opener);
  });
});

describe('modal header and focus return', () => {
  const makeDialog = (id: string) => {
    const node = document.createElement('dialog');
    node.className = 'modal';
    node.append(modalHeader(`${id}-title`, id));
    host.append(node);
    return node;
  };
  const closed = (node: HTMLDialogElement) =>
    new Promise<void>((resolve) => node.addEventListener('close', () => resolve()));

  it('has a labelled × that closes the dialog, and focuses the heading', async () => {
    const node = makeDialog('Settings');
    openModal(node);
    expect(document.activeElement).toBe(node.querySelector('h2'));
    const close = node.querySelector<HTMLButtonElement>('.modal-close')!;
    expect(close.getAttribute('aria-label')).toBe('Close dialog');
    const done = closed(node);
    close.click();
    await done;
    expect(node.open).toBe(false);
    expect(document.activeElement).toBe(opener);
  });

  it('prefers a control marked data-autofocus', () => {
    const node = makeDialog('Agent');
    const field = document.createElement('textarea');
    field.setAttribute('data-autofocus', '');
    node.append(field);
    openModal(node);
    expect(document.activeElement).toBe(field);
  });

  it('returns focus to the first opener after a chained dialog closes', async () => {
    const first = makeDialog('Settings');
    const second = makeDialog('Agent');
    const inner = document.createElement('button');
    first.append(inner);
    openModal(first);
    inner.focus();
    const from = focusOrigin();
    expect(from).toBe(opener);
    first.close();
    openModal(second, from);
    const done = closed(second);
    second.close();
    await done;
    expect(document.activeElement).toBe(opener);
  });
});

describe('backdrop dismiss', () => {
  const BOX = { left: 100, top: 100, right: 300, bottom: 300 };
  const INSIDE = { clientX: 150, clientY: 150 };
  const OUTSIDE = { clientX: 20, clientY: 20 };
  type Point = typeof INSIDE;

  /** Gives the dialog a box, since happy-dom does no layout. */
  const place = (node: HTMLDialogElement) => {
    node.getBoundingClientRect = () =>
      ({ ...BOX, x: BOX.left, y: BOX.top, width: 200, height: 200 }) as DOMRect;
  };
  /** A press and release; `on` is the element each event lands on. */
  const press = (
    node: HTMLDialogElement,
    down: Point,
    up: Point,
    on: [Element, Element] = [node, node],
  ) => {
    on[0].dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, ...down }));
    on[1].dispatchEvent(new MouseEvent('click', { bubbles: true, ...up }));
  };
  const makeDialog = () => {
    const node = document.createElement('dialog');
    node.append(modalHeader('backdrop-title', 'Backdrop'));
    host.append(node);
    place(node);
    openModal(node);
    return node;
  };

  it('closes on a press and release on the backdrop, like Escape', () => {
    const node = makeDialog();
    let cancelled = 0;
    node.addEventListener('cancel', () => (cancelled += 1));
    press(node, OUTSIDE, OUTSIDE);
    expect(cancelled).toBe(1);
    expect(node.open).toBe(false);
    expect(document.activeElement).toBe(opener);
  });

  it('stays open for a click inside, on the content or the padding', () => {
    const node = makeDialog();
    const heading = node.querySelector('h2')!;
    press(node, INSIDE, INSIDE, [heading, heading]);
    expect(node.open).toBe(true);
    press(node, INSIDE, INSIDE);
    expect(node.open).toBe(true);
  });

  it('stays open for a drag between the dialog and the backdrop, either way', () => {
    const node = makeDialog();
    press(node, INSIDE, OUTSIDE, [node.querySelector('h2')!, node]);
    expect(node.open).toBe(true);
    press(node, OUTSIDE, INSIDE);
    expect(node.open).toBe(true);
  });

  it('stays open when the cancel is prevented, as when Escape is blocked', () => {
    const node = makeDialog();
    node.addEventListener('cancel', (event) => event.preventDefault());
    press(node, OUTSIDE, OUTSIDE);
    expect(node.open).toBe(true);
  });

  it('adds its listeners once', () => {
    const node = makeDialog();
    let cancelled = 0;
    node.addEventListener('cancel', () => (cancelled += 1));
    node.close();
    dismissOnBackdrop(node);
    openModal(node);
    press(node, OUTSIDE, OUTSIDE);
    expect(cancelled).toBe(1);
  });

  it('cancels confirm and prompt dialogs', async () => {
    const confirmed = confirmDialog(host, 'Title', 'Message');
    place(dialog());
    press(dialog(), OUTSIDE, OUTSIDE);
    expect(await confirmed).toBe(false);
    const prompted = promptDialog(host, 'Title', 'Name', 'Old');
    place(dialog());
    press(dialog(), OUTSIDE, OUTSIDE);
    expect(await prompted).toBeNull();
  });
});
