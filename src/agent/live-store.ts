// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import type { PlaybackStore } from '../../mcp/playback';
import { activeLayout, parseWorkspace, workspaceByteLength } from '../layout/document';
import type { WorkspaceDocument } from '../layout/types';
import type { WorkspaceStore } from '../persist/store';
import type { EditorRuntime } from '../editor/runtime';
import { readable } from './readable';

/**
 * Show and save a changed workspace, with one undo step of the smallest scope that can
 * take the change back. Only choosing another layout has none, as in the editor. Throws,
 * and changes nothing, if the result could not be loaded again, such as with too many
 * layouts.
 */
export async function applyToEditor(
  app: EditorRuntime,
  next: WorkspaceDocument,
): Promise<void> {
  const before = app.workspace;
  if (next === before) return;
  try {
    parseWorkspace(next, workspaceByteLength(next));
  } catch (error) {
    throw readable(error);
  }
  const old = activeLayout(before);
  const sameLayouts =
    next.layouts.length === before.layouts.length &&
    next.layouts.every((layout, index) => layout.id === before.layouts[index]!.id);
  const changed = before.layouts.filter(
    (layout, index) => layout !== next.layouts[index],
  );
  const collectionChanged = next.collection !== before.collection;

  if (!sameLayouts || changed.length > 1 || (changed.length > 0 && collectionChanged)) {
    app.history.pushWorkspace(before);
  } else if (changed[0]) app.history.pushLayout(changed[0]);
  else if (collectionChanged) app.history.pushCollection(before.collection);

  const now = activeLayout(next);
  const otherLayout = now.id !== old.id || !sameLayouts;
  if (!otherLayout && now.trains !== old.trains) {
    app.workspace = next;
    app.refreshTrain();
  }
  // Other edits leave the trains running, and derail those whose track is gone.
  await app.commit(next, otherLayout);
}

/** The open editor as a store, so the MCP tools act on what the user sees. */
export class LiveStore implements WorkspaceStore {
  constructor(private readonly app: EditorRuntime) {}

  async load() {
    return { status: 'ok' as const, document: this.app.workspace };
  }

  async save(document: WorkspaceDocument): Promise<void> {
    await applyToEditor(this.app, document);
  }

  async update(
    mutator: (document: WorkspaceDocument) => WorkspaceDocument,
  ): Promise<WorkspaceDocument> {
    const next = mutator(this.app.workspace);
    await applyToEditor(this.app, next);
    return next;
  }
}

/** The Play button as the MCP run/stop flag. */
export function livePlayback(app: EditorRuntime): PlaybackStore {
  let revision = 1;
  return {
    load: async () => ({ running: app.playing, revision }),
    save: async (state) => {
      revision = state.revision;
      app.playing = state.running;
      app.drawUi();
    },
  };
}
