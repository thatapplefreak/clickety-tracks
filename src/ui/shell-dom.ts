// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import type { OfficialCredit } from '../suggest';
import { el } from '../editor/dom';
import { icon } from './icons';
import { POINTER_HELP, SHORTCUTS } from './shortcuts';

export function button(
  action: string,
  label: string,
  extra: Record<string, string> = {},
): HTMLButtonElement {
  return el('button', { type: 'button', 'data-action': action, ...extra }, label);
}

/** A button whose text can be hidden where space is short. Its name stays the same. */
export function iconButton(
  action: string,
  label: string,
  name: 'undo' | 'redo',
  extra: Record<string, string> = {},
): HTMLButtonElement {
  const node = button(action, '', { ...extra, title: label });
  node.append(icon(name), el('span', { class: 'btn-label' }, label));
  return node;
}

export function labeled(text: string, control: HTMLElement): HTMLLabelElement {
  const label = el('label', { class: 'stack' });
  label.append(el('span', {}, text), control);
  return label;
}

export function checkLabel(text: string, control: HTMLInputElement): HTMLLabelElement {
  const label = el('label', { class: 'check' });
  label.append(control, document.createTextNode(` ${text}`));
  return label;
}

/** Marks a catalog entry whose source leaves something open, and says what. */
export function unconfirmedLine(note: string): HTMLElement {
  const line = el('span', { class: 'unconfirmed' });
  line.append(el('span', { class: 'badge' }, 'Unconfirmed'), ` ${note}`);
  return line;
}

/** Names the boxed set a layout copies and links to the page that shows it. */
export function officialLine(official: OfficialCredit): HTMLElement {
  const line = el('p', { class: 'muted' });
  const link = el(
    'a',
    { href: official.url, target: '_blank', rel: 'noreferrer' },
    'Source',
  );
  line.append(`As pictured for ${official.setName}. `, link);
  if (official.unconfirmed) line.append(unconfirmedLine(official.unconfirmed));
  return line;
}

/** Help panel content, from the same list the key handler uses. */
export function shortcutSections(): HTMLElement {
  const groups = [...new Set(SHORTCUTS.map((row) => row.group))];
  const sections = groups.map((group) => {
    const list = el('dl', { class: 'shortcut-list' });
    for (const row of SHORTCUTS.filter((item) => item.group === group)) {
      const keys = el('dt');
      row.keys.forEach((combo, index) => {
        if (index > 0) keys.append(' or ');
        combo.forEach((key, part) => {
          if (part > 0) keys.append('+');
          keys.append(el('kbd', {}, key));
        });
      });
      list.append(keys, el('dd', {}, row.action));
    }
    return helpSection(group, list);
  });
  const pointer = el('dl', { class: 'shortcut-list' });
  for (const row of POINTER_HELP) {
    pointer.append(el('dt', {}, row.input), el('dd', {}, row.action));
  }
  const columns = el('div', { class: 'help-columns' });
  columns.append(...sections, helpSection('Mouse and touch in 2D', pointer));
  return columns;
}

function helpSection(title: string, list: HTMLElement): HTMLElement {
  const section = el('section');
  section.append(el('h3', {}, title), list);
  return section;
}

/**
 * A dialog's title row: the heading, which takes focus on opening, and a × that closes
 * the dialog the same way its Done button does.
 */
export function modalHeader(id: string, title: string): HTMLElement {
  const header = el('header', { class: 'modal-header' });
  const close = el('button', {
    type: 'button',
    class: 'modal-close',
    'aria-label': 'Close dialog',
    title: 'Close dialog',
  });
  close.addEventListener('click', () => close.closest('dialog')?.close());
  header.append(el('h2', { id, tabindex: '-1' }, title), close);
  return header;
}

export function modalActions(...buttons: HTMLElement[]): HTMLElement {
  const row = el('div', { class: 'modal-actions' });
  row.append(...buttons);
  return row;
}

/**
 * `warn` is a wreck message, `waiting` is safe running holding every train, and
 * `overuse` is redrawn from the collection.
 */
export type StatusKind = 'info' | 'error' | 'warn' | 'waiting' | 'overuse';

export function setStatus(
  status: HTMLElement,
  message: string,
  kind: StatusKind = 'info',
): void {
  status.textContent = message;
  status.dataset.kind = kind;
}

export function clearStatus(status: HTMLElement): void {
  status.textContent = '';
  delete status.dataset.kind;
}
