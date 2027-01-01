// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const root = path.resolve(import.meta.dirname, '..');
const css = readFileSync(path.join(root, 'src/style.css'), 'utf8');
const html = readFileSync(path.join(root, 'index.html'), 'utf8');

const mediaBlock = (query: string) => {
  const blocks: string[] = [];
  let pos = 0;
  while (true) {
    const start = css.indexOf(query, pos);
    if (start === -1) break;
    let depth = 0;
    let open = -1;
    let i = start;
    for (; i < css.length; i++) {
      if (css[i] === '{') {
        if (open === -1) open = i;
        depth++;
      } else if (css[i] === '}') {
        depth--;
        if (depth === 0 && open !== -1) break;
      }
    }
    blocks.push(css.slice(start, i + 1));
    pos = i + 1;
  }
  expect(blocks.length, query + ' exists').toBeGreaterThan(0);
  return blocks.join(String.fromCharCode(10));
};

describe('mobile shell, safe areas, touch targets, and forced-colors', () => {
  it('enables viewport-fit=cover for safe-area insets', () => {
    expect(html).toContain('viewport-fit=cover');
  });

  it('uses dvh with vh fallbacks for shell height and stacked panels', () => {
    expect(css).toMatch(
      /html,\s*body,\s*#app\s*\{[^}]*height:\s*100vh;\s*height:\s*100dvh;/,
    );

    const tablet = mediaBlock('@media (max-width: 960px)');
    expect(tablet).toMatch(/max-height:\s*34vh;\s*max-height:\s*34dvh;/);

    const phone = mediaBlock('@media (max-width: 600px)');
    expect(phone).toMatch(/max-height:\s*36vh;\s*max-height:\s*36dvh;/);
  });

  it('applies safe-area-inset padding and drawer styling on stacked shell edges', () => {
    const tablet = mediaBlock('@media (max-width: 960px)');
    expect(tablet).toContain('env(safe-area-inset-top)');
    expect(tablet).toContain('env(safe-area-inset-right)');
    expect(tablet).toContain('env(safe-area-inset-left)');
    expect(tablet).toContain('env(safe-area-inset-bottom)');
    expect(tablet).toContain('.panel::before');
    expect(tablet).toContain('box-shadow:');

    const phone = mediaBlock('@media (max-width: 600px)');
    expect(phone).toContain('env(safe-area-inset-top)');
    expect(phone).toContain('env(safe-area-inset-right)');
    expect(phone).toContain('env(safe-area-inset-left)');
  });

  it('keeps checkbox labels and usage-table number inputs at least 44px on touch devices', () => {
    const coarse = mediaBlock('@media (pointer: coarse)');
    expect(coarse).toContain('--control: 44px;');
    expect(coarse).toMatch(
      /\.check,\s*\.usage-table input\[type='number'\]\s*\{[^}]*min-height:\s*44px;/,
    );
  });

  it('provides forced-colors fallbacks for active, flagged, and focused states', () => {
    const forced = mediaBlock('@media (forced-colors: active)');
    expect(forced).toContain('.piece-card.active');
    expect(forced).toContain('.piece-card.over');
    expect(forced).toContain(':focus-visible');
    expect(forced).toContain('Highlight');
    expect(forced).toContain('outline:');
  });
});
