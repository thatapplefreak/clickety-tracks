import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { build, type Rolldown } from 'vite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { checkLicense, packageDir, readPackageLicense } from '../build/licenses';

const PAGES = ['', 'privacy/', 'terms/', 'trademarks/', 'copyright/', 'licenses/'];

describe('license check', () => {
  let dir = '';
  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), 'license-'));
  });
  afterEach(() => rmSync(dir, { recursive: true }));

  const write = (license?: string, text?: string) => {
    const meta = { name: 'sample', version: '1.0.0', license };
    writeFileSync(path.join(dir, 'package.json'), JSON.stringify(meta));
    if (text) writeFileSync(path.join(dir, 'LICENSE'), text);
  };

  it('allows permissive licenses, reports LGPL and MPL, and refuses the rest', () => {
    expect(checkLicense('MIT')).toBe('ok');
    expect(checkLicense('LGPL-3.0-only')).toBe('report');
    expect(checkLicense('MPL-2.0')).toBe('report');
    for (const id of ['GPL-3.0-only', 'AGPL-3.0', 'UNLICENSED', 'SEE LICENSE IN x']) {
      expect(checkLicense(id)).toBe('refuse');
    }
    expect(checkLicense('(MIT OR GPL-3.0-only)')).toBe('ok');
    expect(checkLicense('MIT AND GPL-3.0-only')).toBe('refuse');
  });

  it('refuses a package with no license, no license text, or a GPL license', () => {
    write(undefined, 'Copyright (c) 2020 A');
    expect(() => readPackageLicense(dir)).toThrow('names no license');
    write('GPL-3.0-only', 'Copyright (c) 2020 A');
    expect(() => readPackageLicense(dir)).toThrow('does not allow');
    rmSync(path.join(dir, 'LICENSE'));
    write('MIT');
    expect(() => readPackageLicense(dir)).toThrow('no license file');
    write('MIT', 'MIT License\n\nCopyright (c) 2020 A\n\nPermission');
    expect(readPackageLicense(dir).copyright).toBe('Copyright (c) 2020 A');
  });

  it('finds the package a module belongs to', () => {
    expect(packageDir('/app/node_modules/@a/b/dist/x.js', '/app')).toBe(
      '/app/node_modules/@a/b',
    );
    expect(packageDir('/app/node_modules/a/node_modules/b/x.js', '/app')).toBe(
      '/app/node_modules/a/node_modules/b',
    );
    expect(packageDir('\0vite/preload-helper.js', '/app')).toBe('/app/node_modules/vite');
    expect(packageDir('/app/src/main.ts', '/app')).toBeNull();
  });
});

describe('legal pages in the build', () => {
  it('has every page, working links, and the license of every bundled package', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    let files: Map<string, string>;
    try {
      const result = await build({ logLevel: 'error', build: { write: false } });
      const { output } = result as Rolldown.RolldownOutput;
      files = new Map(
        output.map((item) => [
          item.fileName,
          item.type === 'asset' ? String(item.source) : item.code,
        ]),
      );
    } finally {
      vi.unstubAllEnvs();
    }
    for (const page of PAGES) {
      const html = files.get(`legal/${page}index.html`) ?? '';
      expect(html).toContain('>Open Clickety Tracks</a>');
      for (const [, href] of html.matchAll(/href="([^"]+)"/g)) {
        if (href === 'mailto:legal@clicketytracks.app') continue;
        const url = new URL(href!, `https://site.test/legal/${page}`);
        if (url.host !== 'site.test' || url.pathname === '/favicon.svg') continue;
        const file = url.pathname.slice(1).replace(/(^|\/)$/, '$1index.html');
        expect(files.has(file), `${href} on /legal/${page}`).toBe(true);
      }
    }
    // Without JavaScript, the app page shows a note. #app would push it out of view.
    const [note = '', after = ''] = files.get('index.html')!.split('</noscript>');
    expect(note).toContain('needs JavaScript');
    expect(note).toContain('href="/legal/"');
    expect(after).toContain('<div id="app">');

    const licenses = files.get('legal/licenses/index.html')!;
    const text = files.get('THIRD_PARTY_LICENSES.txt')!;
    for (const name of ['rolldown', 'three', 'vite', 'zod']) {
      expect(licenses).toContain(`data-package="${name}"`);
      expect(text).toMatch(new RegExp(`^${name} \\d`, 'm'));
    }
    expect(text).toContain('Copyright (c) 2026-2027 Byron Zaharako');
    expect(licenses).toContain('GNU LESSER GENERAL PUBLIC LICENSE');
    expect(licenses).not.toContain('<!-- ');

    // Three.js marks its license comment. Minifying must not drop it.
    const three = [...files].filter(([name]) => /^assets\/three-.*\.js$/.test(name));
    expect(three).toHaveLength(2);
    for (const [name, code] of three) {
      expect(code, name).toMatch(/@license\s[^/]*Copyright[^/]*three\.js authors/i);
    }

    const aliases = readFileSync('public/_redirects', 'utf8').matchAll(
      /^\/.* \/(.*) 302$/gm,
    );
    const targets = [...aliases].map(([, target]) => `${target}index.html`);
    expect(targets).toHaveLength(10);
    for (const target of targets) expect(files.has(target), target).toBe(true);
  }, 60_000);
});

describe('legal wording', () => {
  it('lets Cloudflare compress the pages while the site has no analytics', () => {
    const rules = readFileSync('public/_headers', 'utf8')
      .split(/^(?=\/)/m)
      .slice(1);
    const cacheControl = Object.fromEntries(
      rules.map((rule) => [
        rule.split('\n', 1)[0],
        /^ {2}! Cache-Control\n {2}Cache-Control: (.*)$/m.exec(rule)?.[1],
      ]),
    );
    expect(cacheControl).toEqual({
      '/*': 'public, max-age=0, must-revalidate',
      '/assets/*': 'public, max-age=0, must-revalidate',
    });
    expect(readFileSync('legal/privacy/index.html', 'utf8')).toContain('no analytics');
  });

  // The repository is public under the LGPL-3.0, so no placeholder may remain.
  // `LEGAL_RELEASE=1` checks the same thing. See docs/DEPLOY.md.
  it('has no placeholder left', () => {
    const files = ['legal', 'src'].flatMap((folder) =>
      readdirSync(folder, { recursive: true, withFileTypes: true })
        .filter((entry) => entry.isFile())
        .map((entry) => path.join(entry.parentPath, entry.name)),
    );
    const left = ['index.html', '404.html', ...files].flatMap((file) =>
      [...readFileSync(file, 'utf8').matchAll(/TODO-LEGAL(?: [A-Z-]+)?/g)].map(
        ([marker]) => `${file}: ${marker}`,
      ),
    );
    expect(left).toEqual([]);
  });
});
