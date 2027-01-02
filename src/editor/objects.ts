// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { replaceActiveLayout } from '../layout/document';
import {
  clampToTable,
  duplicateObject,
  faceLoaderToTrack,
  moveObject,
  placeObject,
  removeObject,
  setObjectRotation,
} from '../layout/objects';
import type { Layout, SceneObject } from '../layout/types';
import { setStatus } from '../ui/shell';
import type { EditorRuntime } from './runtime';

/**
 * Put the table object chosen in the palette at a layout point. Returns false when no
 * object is being placed. A refused spot is reported and leaves the undo history alone.
 */
export function placeObjectAt(app: EditorRuntime, x: number, y: number): boolean {
  if (!app.placingObjectId) return false;
  try {
    const placed = placeObject(app.layout(), app.placingObjectId, x, y);
    // Only a new loader turns to the track; one the user turns later stays as set.
    const next = faceLoaderToTrack(placed, placed.objects.at(-1)!.id);
    app.pushUndo();
    app.selectedId = next.objects.at(-1)!.id;
    void app.commit(replaceActiveLayout(app.workspace, next));
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Could not place object';
    setStatus(app.ui.status, message, 'error');
    app.ui.toast.show(message, 'error');
  }
  return true;
}

/** The table object that is selected. Null when nothing or a piece of track is. */
export function selectedObject(app: EditorRuntime): SceneObject | null {
  return app.layout().objects.find((item) => item.id === app.selectedId) ?? null;
}

/** Change the selected object as one undo step. False when no object is selected. */
function editSelected(
  app: EditorRuntime,
  edit: (layout: Layout, object: SceneObject) => Layout,
): boolean {
  const object = selectedObject(app);
  if (!object) return false;
  const next = edit(app.layout(), object);
  app.pushUndo();
  void app.commit(replaceActiveLayout(app.workspace, next));
  return true;
}

export function rotateSelectedObject(app: EditorRuntime, step: number): boolean {
  return editSelected(app, (layout, object) =>
    setObjectRotation(layout, object.id, object.rotation + step),
  );
}

export function deleteSelectedObject(app: EditorRuntime): boolean {
  return editSelected(app, (layout, object) => removeObject(layout, object.id));
}

/** Copy the selected object and select the copy. */
export function duplicateSelectedObject(app: EditorRuntime): boolean {
  return editSelected(app, (layout, object) => {
    const next = duplicateObject(layout, object.id);
    app.selectedId = next.objects.at(-1)!.id;
    return next;
  });
}

/**
 * Move an object during a drag, held on the table. The caller adds the undo entry and
 * commits on release. False when `id` is not an object.
 */
export function dragObject(
  app: EditorRuntime,
  id: string,
  x: number,
  y: number,
): boolean {
  const layout = app.layout();
  if (!layout.objects.some((item) => item.id === id)) return false;
  const at = clampToTable(layout, x, y);
  app.workspace = replaceActiveLayout(app.workspace, moveObject(layout, id, at.x, at.y));
  return true;
}

/** Turn an object while two fingers twist. The caller handles undo and the commit. */
export function twistObject(app: EditorRuntime, object: SceneObject, turn: number): void {
  app.workspace = replaceActiveLayout(
    app.workspace,
    setObjectRotation(app.layout(), object.id, object.rotation + turn),
  );
}
