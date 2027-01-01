// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { el } from '../editor/dom';

/** Remembers the focused element; the returned function focuses it again if it is still there. */
function rememberFocus(): () => void {
  const previous = document.activeElement;
  return () => {
    // focus() does nothing on an element that cannot take focus, such as a disabled button.
    if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
  };
}

export function confirmDialog(
  host: HTMLElement,
  title: string,
  message: string,
  confirmLabel = 'Continue',
): Promise<boolean> {
  return new Promise((resolve) => {
    const dialog = el('dialog', { class: 'modal' });
    const heading = el('h2', { id: 'confirm-title' }, title);
    dialog.setAttribute('aria-labelledby', 'confirm-title');
    const body = el('p', {}, message);
    const row = el('div', { class: 'modal-actions' });
    const cancel = el('button', { type: 'button', class: 'ghost' }, 'Cancel');
    const ok = el('button', { type: 'button', class: 'primary' }, confirmLabel);
    const restoreFocus = rememberFocus();
    const finish = (value: boolean) => {
      dialog.close();
      dialog.remove();
      restoreFocus();
      resolve(value);
    };
    cancel.addEventListener('click', () => finish(false));
    ok.addEventListener('click', () => finish(true));
    dialog.addEventListener('cancel', (event) => {
      event.preventDefault();
      finish(false);
    });
    row.append(cancel, ok);
    dialog.append(heading, body, row);
    host.append(dialog);
    dialog.showModal();
    ok.focus();
  });
}

export function promptDialog(
  host: HTMLElement,
  title: string,
  label: string,
  value: string,
): Promise<string | null> {
  return new Promise((resolve) => {
    const dialog = el('dialog', { class: 'modal' });
    dialog.setAttribute('aria-labelledby', 'prompt-title');
    const heading = el('h2', { id: 'prompt-title' }, title);
    const field = el('label', { class: 'stack' });
    field.append(document.createTextNode(label));
    const input = el('input', { type: 'text', value });
    field.append(input);
    const row = el('div', { class: 'modal-actions' });
    const cancel = el('button', { type: 'button', class: 'ghost' }, 'Cancel');
    const ok = el('button', { type: 'submit', class: 'primary' }, 'Save');
    const form = el('form', { method: 'dialog' });
    const restoreFocus = rememberFocus();
    const finish = (next: string | null) => {
      dialog.close();
      dialog.remove();
      restoreFocus();
      resolve(next);
    };
    cancel.addEventListener('click', () => finish(null));
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      finish(input.value);
    });
    dialog.addEventListener('cancel', (event) => {
      event.preventDefault();
      finish(null);
    });
    row.append(cancel, ok);
    form.append(heading, field, row);
    dialog.append(form);
    host.append(dialog);
    dialog.showModal();
    input.focus();
    input.select();
  });
}
