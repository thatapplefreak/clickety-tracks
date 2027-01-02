// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EditorRuntime } from '../src/editor/runtime';
import { loadPrefs } from '../src/ui/prefs';

// WebGL is not available here. Everything else is the real editor.
vi.mock('../src/editor/scene', async () => {
  const { createFakeEditorScene } = await import('./fakes/editor-scene');
  return { TrackScene: createFakeEditorScene().TrackScene };
});
vi.mock('../src/editor/scene3d', async () => {
  const { createFakeEditorScene } = await import('./fakes/editor-scene');
  return { TrackScene3D: createFakeEditorScene().TrackScene3D };
});

describe('show switch directions', () => {
  let app: EditorRuntime;
  const button = () =>
    app.root.querySelector<HTMLButtonElement>(
      '[data-action="toggle-switch-directions"]',
    )!;
  const checkbox = () =>
    app.root.querySelector<HTMLInputElement>('[data-show-switch-directions]')!;

  beforeEach(async () => {
    localStorage.clear();
    vi.stubGlobal('requestAnimationFrame', () => 0);
    const root = document.createElement('div');
    document.body.replaceChildren(root);
    app = await EditorRuntime.create(root);
    app.start();
    return () => vi.unstubAllGlobals();
  });

  it('has a toolbar button and a setting, both off at first', () => {
    expect(button().getAttribute('aria-label')).toBe('Show switch directions');
    expect(button().getAttribute('aria-pressed')).toBe('false');
    expect(button().closest('.topbar')).not.toBeNull();
    // Not hidden on a phone like the wide-only tools.
    expect(button().closest('.wide-only')).toBeNull();
    expect(checkbox().closest('[data-settings]')).not.toBeNull();
    expect(checkbox().closest('label')!.textContent).toContain('Show switch directions');
    expect(checkbox().checked).toBe(false);
    expect(app.prefs.showSwitchDirections).toBe(false);
  });

  it('keeps the button and the setting in step, and remembers the choice', () => {
    button().click();
    expect(app.prefs.showSwitchDirections).toBe(true);
    expect(button().getAttribute('aria-pressed')).toBe('true');
    expect(checkbox().checked).toBe(true);
    expect(loadPrefs().showSwitchDirections).toBe(true);

    checkbox().checked = false;
    checkbox().dispatchEvent(new Event('change', { bubbles: true }));
    expect(app.prefs.showSwitchDirections).toBe(false);
    expect(button().getAttribute('aria-pressed')).toBe('false');
    expect(loadPrefs().showSwitchDirections).toBe(false);
  });

  it('starts on when it was left on', async () => {
    button().click();
    const root = document.createElement('div');
    document.body.replaceChildren(root);
    const again = await EditorRuntime.create(root);
    again.start();
    expect(again.prefs.showSwitchDirections).toBe(true);
    const pressed = root.querySelector('[data-action="toggle-switch-directions"]');
    expect(pressed?.getAttribute('aria-pressed')).toBe('true');
  });
});
