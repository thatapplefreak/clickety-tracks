// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
/**
 * The bottom tab bar that switches the side panels on a phone. It runs the same
 * `toggle-left` and `toggle-right` actions as the toolbar buttons, which the phone
 * layout hides, so a screen reader finds one set of panel controls at a time.
 */
import './phone-tabs.css';
import { el } from '../editor/dom';
import { button } from './shell-dom';

/** Build the tab bar. It shows only in the one-panel phone layout. */
export function phoneTabs(): HTMLElement {
  const nav = el('nav', { class: 'phone-tabs', 'aria-label': 'Side panels' });
  nav.append(
    button('toggle-left', 'Pieces', {
      class: 'phone-tab',
      'aria-controls': 'palette-panel',
      'aria-expanded': 'true',
    }),
    button('toggle-right', 'Inspect', {
      class: 'phone-tab',
      'aria-controls': 'inspect-panel',
      'aria-expanded': 'false',
    }),
  );
  return nav;
}

/** Mark the tab of each open panel. Tapping an open panel's tab closes it. */
export function syncPhoneTabs(
  nav: HTMLElement,
  panels: { left: boolean; right: boolean },
): void {
  for (const [action, open] of [
    ['toggle-left', panels.left],
    ['toggle-right', panels.right],
  ] as const) {
    nav
      .querySelector(`[data-action="${action}"]`)
      ?.setAttribute('aria-expanded', String(open));
  }
}
