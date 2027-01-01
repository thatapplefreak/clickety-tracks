import { el } from '../editor/dom';

// TODO-LEGAL: placeholder wording. Replace it, then remove this comment and the
// `data-placeholder` attribute below.
const NOT_AFFILIATED = 'Not affiliated with Mattel or BRIO';

/** A link to one of the static pages in `legal/`. */
export function legalLink(label: string, page = ''): HTMLAnchorElement {
  return el('a', { href: `${import.meta.env.BASE_URL}legal/${page}` }, label);
}

export function legalLine(): HTMLElement {
  const line = el('p', { class: 'legal-line' });
  line.append(
    legalLink('Legal'),
    ' · ',
    legalLink('Privacy', 'privacy/'),
    ' · ',
    el('span', { 'data-placeholder': 'TODO-LEGAL' }, NOT_AFFILIATED),
  );
  return line;
}
