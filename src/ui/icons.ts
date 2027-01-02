// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
const NS = 'http://www.w3.org/2000/svg';

const PATHS = {
  undo: 'M7 4 3 8l4 4M3 8h7a4 4 0 0 1 0 8H7',
  redo: 'm13 4 4 4-4 4m4-4h-7a4 4 0 0 0 0 8h3',
  play: 'M6 4v12l10-6z',
  pause: 'M7 4v12M13 4v12',
  chevron: 'm6 8 4 4 4-4',
  more: 'M4 10h.01M10 10h.01M16 10h.01',
  train: 'M3 13V6h6v3h7v4zM6 16h.01M13 16h.01M13 9V5',
  /** A track that forks, with an arrow on the branch it is set for. */
  route: 'M7 18v-6L4 4m3 8 7-7m0 0h-4.5M14 5v4.5',
} as const;

export type IconName = keyof typeof PATHS;

/** A small line icon. It is decorative, so its button still needs a text name. */
export function icon(name: IconName): SVGSVGElement {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 20 20');
  svg.setAttribute('class', `icon icon-${name}`);
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(NS, 'path');
  path.setAttribute('d', PATHS[name]);
  svg.append(path);
  return svg;
}
