// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import type { Plugin } from 'vite';

export const APP_COPYRIGHT = 'Copyright (c) 2026-2027 Byron Zaharako';
const SOURCE_URL = 'https://github.com/thatapplefreak/clickety-tracks';
const PAGE = 'legal/licenses/index.html';
const TEXT_FILE = 'THIRD_PARTY_LICENSES.txt';

/** Permissive licenses. Anything that is not here or below needs a decision first. */
const PERMISSIVE = new Set([
  '0BSD',
  'Apache-2.0',
  'BlueOak-1.0.0',
  'BSD-2-Clause',
  'BSD-3-Clause',
  'CC0-1.0',
  'ISC',
  'MIT',
  'MIT-0',
  'Unlicense',
  'Zlib',
]);
/** Copyleft licenses that are allowed, but reported. */
const WEAK_COPYLEFT = /^(LGPL|MPL)-\d/;

export interface PackageLicense {
  name: string;
  version: string;
  license: string;
  copyright: string;
  text: string;
}

export type Verdict = 'ok' | 'report' | 'refuse';

function checkId(id: string): Verdict {
  if (PERMISSIVE.has(id)) return 'ok';
  return WEAK_COPYLEFT.test(id) ? 'report' : 'refuse';
}

/** Judges an SPDX expression. One that mixes AND and OR is refused, to be read by hand. */
export function checkLicense(expression: string): Verdict {
  const plain = expression.trim().replace(/^\(([^()]*)\)$/, '$1');
  const any = plain.split(' OR ');
  const all = plain.split(' AND ');
  if (any.length > 1 && all.length > 1) return 'refuse';
  const verdicts = (any.length > 1 ? any : all).map((id) => checkId(id.trim()));
  // OR lets us choose the best license. AND binds us to the worst.
  const order: Verdict[] =
    any.length > 1 ? ['ok', 'report', 'refuse'] : ['refuse', 'report', 'ok'];
  return order.find((verdict) => verdicts.includes(verdict)) ?? 'refuse';
}

/** The folder of the package a bundled module came from, or null for the app's own code. */
export function packageDir(moduleId: string, root: string): string | null {
  // Vite and Rolldown add small helpers of their own to the bundle.
  const helper = /^\0(vite|rolldown)\//.exec(moduleId);
  if (helper) return path.join(root, 'node_modules', helper[1]!);
  const match = /^(.*[\\/]node_modules[\\/](?:@[^\\/]+[\\/])?[^\\/]+)[\\/]/.exec(
    moduleId.replace(/^\0/, ''),
  );
  return match?.[1] ?? null;
}

/** Reads a package's license. Throws if it has none, or none that is allowed. */
export function readPackageLicense(dir: string): PackageLicense {
  const meta = JSON.parse(readFileSync(path.join(dir, 'package.json'), 'utf8')) as {
    name: string;
    version: string;
    license?: unknown;
  };
  const label = `${meta.name}@${meta.version}`;
  if (typeof meta.license !== 'string' || !meta.license.trim()) {
    throw new Error(`${label} is bundled but names no license in its package.json`);
  }
  if (checkLicense(meta.license) === 'refuse') {
    throw new Error(
      `${label} is bundled under "${meta.license}", which build/licenses.ts does not allow`,
    );
  }
  const files = readdirSync(dir)
    .filter((file) => /^(licen[cs]e|copying|notice)/i.test(file))
    .sort();
  if (!files.some((file) => !/^notice/i.test(file))) {
    throw new Error(`${label} is bundled but has no license file`);
  }
  let text = files
    .map((file) => readFileSync(path.join(dir, file), 'utf8').trim())
    .join('\n\n');
  // Vite's file goes on to list the build tools inside Vite, which are not in the bundle.
  if (meta.name === 'vite') text = text.split('# Licenses of bundled dependencies')[0]!;
  const copyright = /^.*\bcopyright\s+(?:\(c\)|©|\d{4}).*$/im.exec(text)?.[0].trim();
  return {
    name: meta.name,
    version: meta.version,
    license: meta.license,
    copyright: copyright ?? 'No copyright line in the license file',
    text: text.trim(),
  };
}

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

export function renderHtml(packages: PackageLicense[]): string {
  return packages
    .map((item) =>
      [
        `<section data-package="${escapeHtml(item.name)}">`,
        `<h3>${escapeHtml(item.name)} ${escapeHtml(item.version)}</h3>`,
        `<p>${escapeHtml(item.license)}<br />${escapeHtml(item.copyright)}</p>`,
        `<details><summary>License text</summary><pre>${escapeHtml(item.text)}</pre></details>`,
        '</section>',
      ].join('\n'),
    )
    .join('\n');
}

export function renderText(packages: PackageLicense[]): string {
  const rule = '='.repeat(78);
  return [
    `Clickety Tracks\n${APP_COPYRIGHT}\nLicense: LGPL-3.0-only\nSource: ${SOURCE_URL}`,
    'The site includes the third-party software below.',
    ...packages.map(
      (item) =>
        `${rule}\n${item.name} ${item.version}\nLicense: ${item.license}\n${item.copyright}\n${rule}\n\n${item.text}`,
    ),
  ]
    .join('\n\n')
    .concat('\n');
}

/**
 * Lists the packages that are in the finished bundle on the licenses page and in a text
 * file. Stops the build if one has no license, or one that is not allowed.
 */
export function thirdPartyLicenses(): Plugin {
  let root = '';
  return {
    name: 'third-party-licenses',
    enforce: 'post',
    configResolved(config) {
      root = config.root;
    },
    transformIndexHtml(html, ctx) {
      if (!ctx.path.endsWith(PAGE)) return html;
      const read = (file: string) =>
        escapeHtml(readFileSync(path.join(root, file), 'utf8').trimEnd());
      const page = html
        // Notes to ourselves stay in the source.
        .replace(/\s*<!-- TODO-LEGAL[^]*?-->/g, '')
        .replace('<!-- LGPL_TEXT -->', () => read('LICENSE'))
        .replace('<!-- GPL_TEXT -->', () => read('COPYING'));
      return ctx.server
        ? page.replace('<!-- THIRD_PARTY -->', '<p>This list is made by the build.</p>')
        : page;
    },
    generateBundle: {
      order: 'post',
      handler(_options, bundle) {
        const dirs = new Set<string>();
        for (const chunk of Object.values(bundle)) {
          if (chunk.type !== 'chunk') continue;
          for (const id of Object.keys(chunk.modules)) {
            const dir = packageDir(id, root);
            if (dir) dirs.add(dir);
          }
        }
        const packages: PackageLicense[] = [];
        const problems: string[] = [];
        for (const dir of dirs) {
          try {
            packages.push(readPackageLicense(dir));
          } catch (error) {
            problems.push(error instanceof Error ? error.message : String(error));
          }
        }
        if (problems.length > 0) this.error(problems.join('\n'));
        packages.sort((a, b) => a.name.localeCompare(b.name, 'en'));
        for (const item of packages) {
          if (checkLicense(item.license) === 'report') {
            this.warn(`${item.name}@${item.version} is bundled under ${item.license}`);
          }
        }

        const page = bundle[PAGE];
        if (
          page?.type !== 'asset' ||
          !String(page.source).includes('<!-- THIRD_PARTY -->')
        )
          this.error(`${PAGE} has no place for the third-party licenses`);
        page.source = String(page.source).replace('<!-- THIRD_PARTY -->', () =>
          renderHtml(packages),
        );
        this.emitFile({
          type: 'asset',
          fileName: TEXT_FILE,
          source: renderText(packages),
        });
      },
    },
  };
}
