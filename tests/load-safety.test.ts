// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EditorRuntime } from '../src/editor/runtime';
import { createWorkspace, serializeWorkspace } from '../src/layout/document';
import { buildOvalLayout } from '../src/layout/samples';
import { renameLayout } from '../src/ui/layout-ops';

vi.mock('../src/editor/scene', async () => {
  const { createFakeEditorScene } = await import('./fakes/editor-scene');
  return { TrackScene: createFakeEditorScene().TrackScene };
});
vi.mock('../src/editor/scene3d', async () => {
  const { createFakeEditorScene } = await import('./fakes/editor-scene');
  return { TrackScene3D: createFakeEditorScene().TrackScene3D };
});

const KEY = 'train-table-builder.workspace.v2';
const SAMPLE = 'Over and under';

const saved = (name: string): string =>
  serializeWorkspace(createWorkspace({ ...buildOvalLayout(), name }));

/** One IndexedDB record. The first `failures` attempts to open it fail. */
function fakeIndexedDb(value: string | undefined, failures = 0) {
  const db = { value, failures };
  const later = (run: () => void) => queueMicrotask(run);
  const open = () => {
    const request: Record<string, unknown> = {};
    later(() => {
      if (db.failures > 0) {
        db.failures -= 1;
        request.error = new Error('Disk read failed');
        (request.onerror as () => void)();
        return;
      }
      request.result = {
        close: () => undefined,
        transaction: () => {
          const tx: Record<string, unknown> = {
            objectStore: () => ({
              get: () => {
                const read: Record<string, unknown> = { result: db.value };
                later(() => (read.onsuccess as () => void)());
                return read;
              },
              put: (next: string) => {
                db.value = next;
                later(() => (tx.oncomplete as () => void)());
              },
            }),
          };
          return tx;
        },
      };
      (request.onsuccess as () => void)();
    });
    return request;
  };
  vi.stubGlobal('indexedDB', { open });
  return db;
}

async function openEditor(): Promise<EditorRuntime> {
  const root = document.createElement('div');
  document.body.replaceChildren(root);
  const app = await EditorRuntime.create(root);
  app.start();
  return app;
}

const edit = (app: EditorRuntime) =>
  app.commit(renameLayout(app.workspace, app.layout().id, 'Edited'));

describe('opening with something already stored', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal('requestAnimationFrame', () => 0);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('shows the sample and saves edits only when nothing is stored', async () => {
    const db = fakeIndexedDb(undefined);
    const app = await openEditor();
    expect(app.layout().name).toBe(SAMPLE);
    await edit(app);
    expect(db.value).toContain('Edited');
  });

  it('opens a saved layout and keeps saving to it', async () => {
    const db = fakeIndexedDb(saved('Mine'));
    const app = await openEditor();
    expect(app.layout().name).toBe('Mine');
    expect(app.ui.status.textContent).toBe('');
    await edit(app);
    expect(db.value).toContain('Edited');
  });

  it('opens a layout saved in localStorage', async () => {
    fakeIndexedDb(undefined);
    localStorage.setItem(KEY, saved('Mine'));
    const app = await openEditor();
    expect(app.layout().name).toBe('Mine');
    expect(app.savesEnabled).toBe(true);
  });

  it('leaves a corrupt save unchanged', async () => {
    const db = fakeIndexedDb('{not json');
    const app = await openEditor();
    expect(app.layout().pieces).toHaveLength(0);
    expect(app.ui.status.dataset.kind).toBe('error');
    await edit(app);
    expect(db.value).toBe('{not json');
  });

  it('warns and does not save after one failed read', async () => {
    const before = saved('Mine');
    const db = fakeIndexedDb(before, 1);
    const app = await openEditor();
    expect(app.layout().name).not.toBe(SAMPLE);
    expect(app.layout().pieces).toHaveLength(0);
    expect(app.ui.status.dataset.kind).toBe('error');
    expect(app.ui.status.textContent).toMatch(/not being saved.*Disk read failed/);
    await edit(app);
    expect(db.value).toBe(before);
    // The next visit can read it again.
    expect((await openEditor()).layout().name).toBe('Mine');
  });

  it('shows an older localStorage copy without saving it over the unread one', async () => {
    const before = saved('Newer');
    const db = fakeIndexedDb(before, 1);
    localStorage.setItem(KEY, saved('Older'));
    const app = await openEditor();
    expect(app.layout().name).toBe('Older');
    expect(app.ui.status.textContent).toContain('older copy');
    await edit(app);
    expect(db.value).toBe(before);
  });
});
