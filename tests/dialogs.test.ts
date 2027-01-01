// @vitest-environment happy-dom
// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { beforeEach, describe, expect, it } from 'vitest';
import { confirmDialog, promptDialog } from '../src/ui/dialogs';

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
