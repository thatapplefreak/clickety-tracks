// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const SITE = 'https://clicketytracks.app/';
const root = path.resolve(import.meta.dirname, '..');
const read = (file: string) => readFileSync(path.join(root, 'public', file), 'utf8');

describe('files for search engines', () => {
  it('lets every crawler in and names the sitemap', () => {
    const lines = read('robots.txt').split('\n').filter(Boolean);
    expect(lines).toEqual(['User-agent: *', 'Allow: /', `Sitemap: ${SITE}sitemap.xml`]);
  });

  it('lists the home page and every legal page in the sitemap', () => {
    const xml = read('sitemap.xml');
    expect(xml).toMatch(
      /^<\?xml version="1\.0" encoding="UTF-8"\?>\n<urlset xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9">\n( {2}<url><loc>[^<>&]+<\/loc><\/url>\n)+<\/urlset>\n$/,
    );
    const listed = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
    const legal = readdirSync(path.join(root, 'legal'))
      .filter((name) => existsSync(path.join(root, 'legal', name, 'index.html')))
      .map((name) => `${SITE}legal/${name}/`);
    expect(listed.sort()).toEqual([SITE, `${SITE}legal/`, ...legal].sort());
  });
});
