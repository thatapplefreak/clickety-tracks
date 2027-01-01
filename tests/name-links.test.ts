// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
// @vitest-environment happy-dom
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { legalLine } from '../src/ui/legal';

const SITE = 'https://byronzaharako.dev/';
const PAGES = [
  'index.html',
  '404.html',
  ...readdirSync('legal', { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.html'))
    .map((file) => path.join('legal', file)),
];

function expectFooterLink(footer: Element | null): void {
  const link = footer?.querySelector('a[rel="author"]');
  expect(link?.textContent).toBe('Byron Zaharako');
  expect(link?.getAttribute('href')).toBe(SITE);
}

/** The text of a page or element, without the links to the owner's site. */
function textOutsideLinks(root: Element): string {
  const copy = root.cloneNode(true) as Element;
  for (const link of copy.querySelectorAll(`a[href="${SITE}"]`)) link.remove();
  return copy.textContent ?? '';
}

describe('links from the owner’s name', () => {
  it('links the name in the in-app footer', () => {
    const line = legalLine();
    expectFooterLink(line);
    expect(line.textContent).toContain('© 2027 Byron Zaharako · Clickety Tracks · ');
    expect(textOutsideLinks(line)).not.toMatch(/byron/i);
  });

  it('checks every static page', () => {
    expect(PAGES).toHaveLength(8);
  });

  it.each(PAGES)('links every visible name in %s', (file) => {
    // Only the body, so that the parser does not try to load the stylesheet.
    const html = readFileSync(file, 'utf8').split('</head>')[1]!;
    const { body } = new DOMParser().parseFromString(html, 'text/html');
    // The app page has no static footer. legalLine() makes it.
    if (file !== 'index.html') expectFooterLink(body.querySelector('footer'));
    expect(textOutsideLinks(body)).not.toMatch(/byron/i);
  });

  it('leaves no unlinked name in the app source', () => {
    const left = readdirSync('src', { recursive: true, encoding: 'utf8' })
      .filter((file) => file.endsWith('.ts'))
      .flatMap((file) =>
        readFileSync(path.join('src', file), 'utf8')
          .split('\n')
          .filter((line) => /byron zaharako/i.test(line))
          .filter((line) => !line.startsWith('// Copyright (c)') && !line.includes(SITE))
          .map((line) => `${file}: ${line.trim()}`),
      );
    expect(left).toEqual([]);
  });
});
