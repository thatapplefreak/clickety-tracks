// @vitest-environment happy-dom
// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EditorRuntime } from '../src/editor/runtime';
import { DEFAULT_PREFS, loadPrefs, savePrefs } from '../src/ui/prefs';
import { THEME_COLORS } from '../src/ui/theme';

// WebGL is not available here. Everything else is the real editor.
vi.mock('../src/editor/scene', async () => {
  const { createFakeEditorScene } = await import('./fakes/editor-scene');
  return { TrackScene: createFakeEditorScene().TrackScene };
});

let dark = false;
const listeners = new Set<(event: MediaQueryListEvent) => void>();

function setDeviceDark(next: boolean): void {
  dark = next;
  for (const fn of listeners) fn({ matches: next } as MediaQueryListEvent);
}

async function startEditor(): Promise<EditorRuntime> {
  const root = document.createElement('div');
  document.body.replaceChildren(root);
  const app = await EditorRuntime.create(root);
  app.start();
  return app;
}

const page = () => document.documentElement.dataset.theme;
const barColor = () =>
  document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')?.content;

function pickTheme(app: EditorRuntime, theme: string): void {
  const select = app.root.querySelector<HTMLSelectElement>('select[data-theme]')!;
  select.value = theme;
  select.dispatchEvent(new Event('change', { bubbles: true }));
}

beforeEach(() => {
  localStorage.clear();
  listeners.clear();
  dark = false;
  vi.stubGlobal('requestAnimationFrame', () => 0);
  vi.stubGlobal(
    'matchMedia',
    vi.fn((media: string) => ({
      media,
      get matches() {
        return media.includes('prefers-color-scheme: dark') ? dark : false;
      },
      addEventListener: (_: string, fn: (event: MediaQueryListEvent) => void) =>
        listeners.add(fn),
      removeEventListener: (_: string, fn: (event: MediaQueryListEvent) => void) =>
        listeners.delete(fn),
    })),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('theme in the editor', () => {
  it('starts a new visitor on a dark device in dusk and follows the device live', async () => {
    dark = true;
    const app = await startEditor();
    expect(page()).toBe('dusk');
    expect(barColor()).toBe(THEME_COLORS.dusk);
    expect(app.root.querySelector<HTMLSelectElement>('select[data-theme]')!.value).toBe(
      'dusk',
    );

    setDeviceDark(false);
    expect(page()).toBe('warm');
    expect(barColor()).toBe(THEME_COLORS.warm);
  });

  it('does not save a theme pick when another setting changes', async () => {
    dark = true;
    const app = await startEditor();
    app.dismissWelcome();
    expect(loadPrefs(undefined, 'warm').theme).toBe('warm');
    expect(loadPrefs(undefined, 'warm').themeChosen).toBe(false);
  });

  it('keeps a theme picked in Settings when the device changes', async () => {
    const app = await startEditor();
    pickTheme(app, 'dusk');
    expect(page()).toBe('dusk');
    setDeviceDark(false);
    setDeviceDark(true);
    setDeviceDark(false);
    expect(page()).toBe('dusk');
    expect(loadPrefs(undefined, 'warm')).toMatchObject({
      theme: 'dusk',
      themeChosen: true,
    });
  });

  it('keeps a saved pick of warm on a dark device', async () => {
    savePrefs({ ...DEFAULT_PREFS, theme: 'warm', themeChosen: true });
    dark = true;
    await startEditor();
    expect(page()).toBe('warm');
    setDeviceDark(true);
    expect(page()).toBe('warm');
  });
});
