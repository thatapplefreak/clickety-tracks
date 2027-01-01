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

  // Keep the right-aligned list inside the viewport even when the toolbar wraps.
  const position = () => {
    const { right, bottom } = wrap.getBoundingClientRect();
    const offset = Math.min(0, right - list.offsetWidth - 8);
    list.style.setProperty('--menu-offset', `${offset}px`);
    // Allow for the 6px toggle gap and an 8px bottom margin.
    list.style.setProperty('--menu-space', `${window.innerHeight - bottom - 14}px`);
  };
  const set = (open: boolean) => {
    if (open === wrap.classList.contains('open')) return;
    wrap.classList.toggle('open', open);
    toggle.setAttribute('aria-expanded', String(open));
    if (open) {
      position();
      window.addEventListener('resize', position);
    } else {
      window.removeEventListener('resize', position);
    }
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
  wrap.addEventListener('keydown', (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    const arrow = event.key === 'ArrowDown' || event.key === 'ArrowUp';
    // Laid out in line, the group is not open and its items keep their usual keys.
    const opens = arrow && event.target === toggle;
    if (!opens && !(isOpen() && (arrow || event.key === 'Home' || event.key === 'End')))
      return;
    event.preventDefault();
    event.stopPropagation();
    // An item can only take focus once the group shows.
    set(true);
    const enabled = items.filter((item) => !item.matches(':disabled, [hidden]'));
    const at = enabled.findIndex((item) => item === document.activeElement);
    let next = 0;
    if (event.key === 'End') next = -1;
    else if (event.key === 'ArrowDown') next = (at + 1) % enabled.length;
    else if (event.key === 'ArrowUp') next = at < 0 ? -1 : at - 1;
    enabled.at(next)?.focus();
  });
  return wrap;
}
