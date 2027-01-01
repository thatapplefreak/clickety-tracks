// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const root = path.resolve(import.meta.dirname, '..');
const read = (file: string) => readFileSync(path.join(root, file), 'utf8');

describe('web app manifest', () => {
  const manifest = JSON.parse(read('public/manifest.webmanifest'));
  const html = read('index.html');

  it('has the fields an installed app needs', () => {
    expect(manifest).toMatchObject({
      name: 'Clickety Tracks',
      short_name: 'Clickety Tracks',
      description: expect.stringMatching(/\S/),
      start_url: '/',
      display: 'standalone',
    });
  });

  it('uses icons that exist', () => {
    expect(manifest.icons).toMatchObject([
      { sizes: 'any', purpose: 'any', type: 'image/svg+xml' },
      { sizes: '180x180', purpose: 'any', type: 'image/png' },
    ]);
    for (const icon of manifest.icons) {
      expect(existsSync(path.join(root, 'public', icon.src))).toBe(true);
    }
  });

  it('has a 180x180 PNG for iOS home screens', () => {
    expect(html).toContain(
      '<link rel="apple-touch-icon" href="/apple-touch-icon.png" />',
    );
    const png = readFileSync(path.join(root, 'public/apple-touch-icon.png'));
    expect(png.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
    // The IHDR chunk comes first, with the width and height at bytes 16 and 20.
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([180, 180]);
  });

  it('matches the warm theme background', () => {
    const paper = /data-theme='warm'\][^}]*--paper:\s*(#[0-9a-f]{6})/.exec(
      read('src/style.css'),
    )?.[1];
    expect(paper).toBeDefined();
    expect(manifest.background_color).toBe(paper);
    expect(manifest.theme_color).toBe(paper);
    expect(html).toContain(`<meta name="theme-color" content="${paper}" />`);
  });

  it('is linked from the page', () => {
    expect(html).toContain('<link rel="manifest" href="/manifest.webmanifest" />');
  });
});
