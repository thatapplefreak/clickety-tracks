// @vitest-environment happy-dom
// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EditorRuntime } from '../src/editor/runtime';
import { DEFAULT_PREFS, savePrefs } from '../src/ui/prefs';

// WebGL is not available here. Everything else is the real editor.
vi.mock('../src/editor/scene', async () => {
  const { createFakeEditorScene } = await import('./fakes/editor-scene');
  return { TrackScene: createFakeEditorScene().TrackScene };
});
vi.mock('../src/editor/scene3d', async () => {
  const { createFakeEditorScene } = await import('./fakes/editor-scene');
  return { TrackScene3D: createFakeEditorScene().TrackScene3D };
});

const css = readFileSync('src/ui/phone-tabs.css', 'utf8');

let app: EditorRuntime;

/** Pretend the window is a phone, which has room for one side panel. */
function phone(narrow: boolean): void {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: narrow && query === '(max-width: 600px)',
    media: query,
    addEventListener() {},
    removeEventListener() {},
  }));
}

beforeEach(async () => {
  localStorage.clear();
  savePrefs({ ...DEFAULT_PREFS, dismissedOnboarding: true });
  vi.stubGlobal('requestAnimationFrame', () => 0);
  phone(true);
  const root = document.createElement('div');
  document.body.replaceChildren(root);
  app = await EditorRuntime.create(root);
  app.start();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const tabs = () => app.root.querySelector<HTMLElement>('nav.phone-tabs')!;
const tab = (name: string) =>
  [...tabs().querySelectorAll<HTMLButtonElement>('button')].find(
    (item) => item.textContent === name,
  )!;
const panel = (id: string) => app.root.querySelector<HTMLElement>(`#${id}`)!;

describe('phone tab bar', () => {
  it('is a labelled navigation region after the workspace', () => {
    expect(tabs().getAttribute('aria-label')).toBe('Side panels');
    expect(tabs().previousElementSibling?.classList.contains('workspace')).toBe(true);
    expect(tab('Pieces').getAttribute('aria-controls')).toBe('palette-panel');
    expect(tab('Inspect').getAttribute('aria-controls')).toBe('inspect-panel');
  });

  it('switches between Pieces and Inspect, one panel at a time', () => {
    expect(tab('Pieces').getAttribute('aria-expanded')).toBe('true');
    expect(tab('Inspect').getAttribute('aria-expanded')).toBe('false');
    tab('Inspect').click();
    expect(tab('Inspect').getAttribute('aria-expanded')).toBe('true');
    expect(tab('Pieces').getAttribute('aria-expanded')).toBe('false');
    expect(panel('inspect-panel').classList.contains('collapsed')).toBe(false);
    expect(panel('palette-panel').classList.contains('collapsed')).toBe(true);
    tab('Pieces').click();
    expect(panel('palette-panel').classList.contains('collapsed')).toBe(false);
    expect(panel('inspect-panel').classList.contains('collapsed')).toBe(true);
  });

  it('closes the open panel when its tab is tapped again', () => {
    tab('Pieces').click();
    expect(tab('Pieces').getAttribute('aria-expanded')).toBe('false');
    expect(tab('Inspect').getAttribute('aria-expanded')).toBe('false');
    expect(panel('palette-panel').classList.contains('collapsed')).toBe(true);
    expect(panel('inspect-panel').classList.contains('collapsed')).toBe(true);
  });

  it('keeps the toolbar buttons in step for wider windows', () => {
    tab('Inspect').click();
    const top = app.root.querySelector('.topbar .panel-toggles')!;
    expect(
      top.querySelector('[data-action="toggle-right"]')!.getAttribute('aria-expanded'),
    ).toBe('true');
    expect(
      top.querySelector('[data-action="toggle-left"]')!.getAttribute('aria-expanded'),
    ).toBe('false');
  });
});

describe('phone tab bar styles', () => {
  const phoneRules = css.slice(css.indexOf('@media (max-width: 600px) {'));

  it('shows only on phones, and hides the toolbar toggles there', () => {
    expect(css).toMatch(/^\.phone-tabs\s*\{\s*display:\s*none;/m);
    expect(phoneRules).toMatch(/\.topbar \.panel-toggles\s*\{\s*display:\s*none;/);
    expect(css).not.toContain('max-width: 960px');
  });

  it('takes a grid row of its own, clear of the safe areas', () => {
    expect(phoneRules).toMatch(/grid-template-rows:\s*auto minmax\(0, 1fr\) auto;/);
    expect(phoneRules).toContain('grid-area: 3 / 1;');
    for (const side of ['bottom', 'left', 'right']) {
      expect(phoneRules).toContain(`env(safe-area-inset-${side})`);
    }
  });

  it('gives each tab a target of at least 44 px and a marked active state', () => {
    const height = Number(/min-height:\s*(\d+)px/.exec(phoneRules)?.[1]);
    const width = Number(/min-width:\s*(\d+)px/.exec(phoneRules)?.[1]);
    expect(height).toBeGreaterThanOrEqual(44);
    expect(width).toBeGreaterThanOrEqual(44);
    expect(phoneRules).toMatch(
      /\.phone-tab\[aria-expanded='true'\]\s*\{[^}]*var\(--accent\)/,
    );
    expect(css).toContain('forced-colors: active');
  });
});
