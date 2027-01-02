// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { dropPiece } from '../commands/workspace';
import { replaceActiveLayout } from '../layout/document';
import { PathHistory } from '../train/follower';
import { hitWreck, rerailTrain } from '../train/wreck';
import { carryPiece, dragPiece, withMovedPiece } from './drag';
import { ghostSnapsAt, ghostTarget } from './ghost';
import { dragObject, placeObjectAt } from './objects';
import type { EditorRuntime } from './runtime';
import type { TrackView3DEditor } from './scene3d';
import { workPieceAt } from './sawmill';
import { togglePieceSelected } from './selection';

/** Connect the 3D view's pointer tools to the shared editor state and commands. */
export function createEditor3D(app: EditorRuntime): TrackView3DEditor {
  /** Where the drag last put the piece. Null until the pointer moves. */
  let dragged: { x: number; y: number } | null = null;
  return {
    selectedId: () => app.selectedId,
    placingTypeId: () => app.placingTypeId,
    ghost: () => app.ghost,
    snapOk: () => app.snapOk,
    select: (id) => {
      app.selectedId = id;
      app.drawUi();
    },
    toggleSelected: (id) => {
      if (!app.layout().pieces.some((piece) => piece.id === id)) return false;
      togglePieceSelected(app, id);
      return true;
    },
    beginDrag: (id, x, y) => {
      const { pieces, objects } = app.layout();
      const item = [...pieces, ...objects].find((other) => other.id === id);
      if (!item) return;
      dragged = null;
      app.dragging = { id, dx: item.x - x, dy: item.y - y, z: item.z };
    },
    dragTo: (id, x, y) => {
      if (!app.dragging || app.dragging.id !== id) return;
      // A click that only selects a piece must not leave an undo that does nothing.
      if (!dragged) app.pushUndo();
      dragged = { x: x + app.dragging.dx, y: y + app.dragging.dy };
      if (dragObject(app, id, dragged.x, dragged.y)) return;
      const pieces = carryPiece(app.layout(), id, dragged.x, dragged.y, app.dragging.z);
      app.workspace = replaceActiveLayout(
        app.workspace,
        withMovedPiece(app.layout(), id, pieces),
      );
    },
    endDrag: () => {
      if (!app.dragging) return;
      const { id, z } = app.dragging;
      app.dragging = null;
      // A click without a move must not drop an unsupported piece.
      if (!dragged) return;
      const pieces = dragPiece(app.layout(), id, dragged.x, dragged.y, z);
      dragged = null;
      void app.commit(dropPiece(app.workspace, id, pieces));
    },
    tap: (id) => {
      workPieceAt(app, id);
    },
    snapsAt: (x, y, z) =>
      app.placingTypeId !== null &&
      ghostSnapsAt(app.layout(), app.placingTypeId, { x, y, z }, app.ghost),
    hoverPlace: (x, y, z) => {
      app.placeGhost(ghostTarget(x, y, z));
    },
    placeAt: (x, y, z) => {
      app.placeGhost(ghostTarget(x, y, z));
      void app.commitGhost();
    },
    stopPlacing: () => app.stopPlacing(),
    placeObjectAt: (x, y) => placeObjectAt(app, x, y),
    rerailAt: (x, y) => {
      const wreckHit = app.trains.findIndex((item) => hitWreck(item, x, y));
      if (wreckHit < 0) return false;
      const restored = rerailTrain(app.layout(), app.trains[wreckHit]!);
      if (restored) {
        app.trains[wreckHit] = restored;
        app.histories[wreckHit] = new PathHistory();
        app.histories[wreckHit]!.seed(app.layout(), restored);
        app.lastWreckAlert = '';
        app.drawUi();
      }
      return true;
    },
    viewMoved: () => app.ui.viewMovedByUser(),
  };
}
