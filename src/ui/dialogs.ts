// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { el } from '../editor/dom';

/** Where focus goes back to when each open dialog closes. */
const openers = new WeakMap<HTMLDialogElement, HTMLElement>();

/**
 * The element a dialog opened now should hand focus back to. Opened from inside another
 * dialog, as Settings opens Use with AI, that is whatever opened the first one.
 */
export function focusOrigin(): HTMLElement | null {
  const active = document.activeElement;
  if (!(active instanceof HTMLElement) || active === document.body) return null;
  const parent = active.closest('dialog');
  return (parent && openers.get(parent)) ?? active;
}

/** True when a pointer event lands on the dimmed backdrop, not on the dialog's own box. */
function onBackdrop(dialog: HTMLDialogElement, event: MouseEvent): boolean {
  // Backdrop events target the dialog, but so do events on its own padding.
  if (event.target !== dialog) return false;
  const box = dialog.getBoundingClientRect();
  return (
    event.clientX < box.left ||
    event.clientX > box.right ||
    event.clientY < box.top ||
    event.clientY > box.bottom
  );
}

/**
 * A press that both starts and ends on the backdrop dismisses the dialog the way Escape
 * does: it fires `cancel`, and closes unless a handler prevents that. A drag that starts
 * or ends inside the dialog, such as a text selection, leaves it open.
 */
export function dismissOnBackdrop(dialog: HTMLDialogElement): void {
  if (dialog.hasAttribute('data-backdrop-dismiss')) return;
  dialog.setAttribute('data-backdrop-dismiss', '');
  let pressed = false;
  dialog.addEventListener('pointerdown', (event) => {
    pressed = onBackdrop(dialog, event);
  });
  dialog.addEventListener('click', (event) => {
    const dismiss = pressed && onBackdrop(dialog, event);
    pressed = false;
    if (!dismiss || !dialog.open) return;
    if (dialog.dispatchEvent(new Event('cancel', { cancelable: true }))) dialog.close();
  });
}

/**
 * Opens a modal dialog, focuses its `[data-autofocus]` control or else its heading, and
 * gives focus back to `opener` when it closes, unless another dialog has opened since.
 */
export function openModal(
  dialog: HTMLDialogElement,
  opener: HTMLElement | null = focusOrigin(),
): void {
  if (opener) openers.set(dialog, opener);
  else openers.delete(dialog);
  if (!dialog.hasAttribute('data-focus-return')) {
    dialog.setAttribute('data-focus-return', '');
    dialog.addEventListener('close', () => {
      const target = openers.get(dialog);
      if (!target?.isConnected) return;
      if (dialog.ownerDocument.querySelector('dialog[open]')) return;
      target.focus();
    });
  }
  dismissOnBackdrop(dialog);
  if (!dialog.open) dialog.showModal();
  const first =
    dialog.querySelector<HTMLElement>('[data-autofocus]') ??
    dialog.querySelector<HTMLElement>('.modal-header h2');
  first?.focus();
}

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
    dismissOnBackdrop(dialog);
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
    dismissOnBackdrop(dialog);
    dialog.showModal();
    input.focus();
    input.select();
  });
}
