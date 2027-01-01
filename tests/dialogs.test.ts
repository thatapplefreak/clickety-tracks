// @vitest-environment happy-dom
// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { beforeEach, describe, expect, it } from 'vitest';
import { confirmDialog, focusOrigin, openModal, promptDialog } from '../src/ui/dialogs';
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
    expect(close.getAttribute('aria-label')).toBe('Close');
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
