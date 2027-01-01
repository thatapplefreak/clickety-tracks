// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { el } from '../editor/dom';
import { icon, type IconName } from './icons';

/**
 * A button that shows a group of buttons. The stylesheet may also lay the group out in
 * line, as the toolbar does on a wide screen, and hide the button.
 */
export function menu(
  id: string,
  label: string,
  iconName: IconName,
  items: HTMLElement[],
  className = '',
): HTMLElement {
  const wrap = el('div', { class: `menu ${className}`.trim() });
  const toggle = el('button', {
    type: 'button',
    class: 'menu-toggle',
    'aria-expanded': 'false',
    'aria-controls': id,
  });
  toggle.append(el('span', { class: 'menu-label' }, label), icon(iconName));
  const list = el('div', { class: 'menu-items', id, role: 'group', 'aria-label': label });
  list.append(...items);
  wrap.append(toggle, list);

  const set = (open: boolean) => {
    wrap.classList.toggle('open', open);
    toggle.setAttribute('aria-expanded', String(open));
  };
  const isOpen = () => wrap.classList.contains('open');
  toggle.addEventListener('click', () => set(!isOpen()));
  list.addEventListener('click', () => {
    // Hiding a focused item drops its focus. A dialog the item opens also returns focus
    // to the toggle. Laid out in line, the toggle is hidden and the item keeps focus.
    if (list.contains(document.activeElement)) toggle.focus();
    set(false);
  });
  wrap.addEventListener('focusout', (event) => {
    const next = event.relatedTarget;
    // No next target means a click on something that takes no focus, handled below.
    if (next instanceof Node && !wrap.contains(next)) set(false);
  });
  document.addEventListener('pointerdown', (event) => {
    if (event.target instanceof Node && !wrap.contains(event.target)) set(false);
  });
  wrap.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !isOpen()) return;
    event.stopPropagation();
    set(false);
    toggle.focus();
  });
  return wrap;
}
