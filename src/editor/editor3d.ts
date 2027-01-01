import { replaceActiveLayout } from '../layout/document';
import { rebuildConnections } from '../layout/connections';
import { PathHistory } from '../train/follower';
import { hitWreck, rerailTrain } from '../train/wreck';
import { carryPiece, dragPiece } from './drag';
import type { EditorRuntime } from './runtime';
import type { TrackView3DEditor } from './scene3d';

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
    beginDrag: (id, x, y) => {
      const piece = app.layout().pieces.find((item) => item.id === id);
      if (!piece) return;
      app.pushUndo();
      dragged = null;
      app.dragging = { id, dx: piece.x - x, dy: piece.y - y, z: piece.z };
    },
    dragTo: (id, x, y) => {
      if (!app.dragging || app.dragging.id !== id) return;
      dragged = { x: x + app.dragging.dx, y: y + app.dragging.dy };
      app.workspace = replaceActiveLayout(app.workspace, {
        ...app.layout(),
        pieces: carryPiece(app.layout(), id, dragged.x, dragged.y, app.dragging.z),
      });
    },
    endDrag: () => {
      if (!app.dragging) return;
      const { id, z } = app.dragging;
      const layout = app.layout();
      // A click without a move must not drop an unsupported piece.
      const pieces = dragged
        ? dragPiece(layout, id, dragged.x, dragged.y, z)
        : layout.pieces;
      void app.commit(
        replaceActiveLayout(app.workspace, {
          ...layout,
          pieces,
          connections: rebuildConnections(pieces),
        }),
      );
      app.dragging = null;
      dragged = null;
    },
    hoverPlace: (x, y) => {
      app.placeGhost({ x, y });
    },
    placeAt: (x, y) => {
      app.placeGhost({ x, y });
      void app.commitGhost();
    },
    rerailAt: (x, y) => {
      const wreckHit = app.trains.findIndex((item) => hitWreck(item, x, y));
      if (wreckHit < 0) return false;
      const restored = rerailTrain(app.layout(), app.trains[wreckHit]!);
      if (restored) {
        app.trains[wreckHit] = restored;
        app.histories[wreckHit] = new PathHistory();
        app.histories[wreckHit]!.seed(app.layout(), restored);
      }
      return true;
    },
  };
}
