// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const image = readFileSync(new URL('../public/og-image.png', import.meta.url));

function meta(name: string): string | undefined {
  return html.match(
    new RegExp(`<meta\\s+(?:property|name)="${name}"\\s+content="([^"]*)"`),
  )?.[1];
}

describe('link previews', () => {
  it('points at the preview image with its real size', () => {
    expect(image.subarray(1, 4).toString('latin1')).toBe('PNG');
    // A PNG stores its width and height at bytes 16 and 20.
    expect(image.readUInt32BE(16)).toBe(1200);
    expect(image.readUInt32BE(20)).toBe(630);
    expect(meta('og:image')).toBe('https://clicketytracks.app/og-image.png');
    expect(meta('og:image:width')).toBe('1200');
    expect(meta('og:image:height')).toBe('630');
    expect(meta('og:image:alt')).toBeTruthy();
  });

  it('has a large Twitter card that matches the Open Graph tags', () => {
    expect(meta('twitter:card')).toBe('summary_large_image');
    expect(meta('twitter:title')).toBe(meta('og:title'));
    expect(meta('twitter:description')).toBe(meta('og:description'));
    expect(meta('twitter:image')).toBe(meta('og:image'));
  });
});
