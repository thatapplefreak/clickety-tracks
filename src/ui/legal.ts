// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { el } from '../editor/dom';

const CONTACT = 'legal@clicketytracks.app';

/** A link to one of the static pages in `legal/`. */
export function legalLink(label: string, page = ''): HTMLAnchorElement {
  return el('a', { href: `${import.meta.env.BASE_URL}legal/${page}` }, label);
}

/** The same footer line as on the static pages. */
export function legalLine(): HTMLElement {
  const line = el('p', { class: 'legal-line' });
  line.append(
    'Not affiliated with Mattel, BRIO, IKEA, or any other toy brand.',
    el('br'),
    '© 2027 ',
    el('a', { href: 'https://byronzaharako.dev/', rel: 'author' }, 'Byron Zaharako'),
    ' · Clickety Tracks · ',
    legalLink('Privacy', 'privacy/'),
    ' · ',
    legalLink('Terms', 'terms/'),
    ' · ',
    legalLink('Licenses', 'licenses/'),
    ' · ',
    legalLink('Legal & trademarks'),
    ' · Contact: ',
    el('a', { href: `mailto:${CONTACT}` }, CONTACT),
  );
  return line;
}
