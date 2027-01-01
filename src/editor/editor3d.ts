import { replaceActiveLayout } from '../layout/document';
import { rebuildConnections } from '../layout/connections';
import { PathHistory } from '../train/follower';
import { hitWreck, rerailTrain } from '../train/wreck';
import { dragPiece } from './drag';
import type { EditorRuntime } from './runtime';
import type { TrackView3DEditor } from './scene3d';

/** Connect the 3D view's pointer tools to the shared editor state and commands. */
export function createEditor3D(app: EditorRuntime): TrackView3DEditor {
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
      app.dragging = { id, dx: piece.x - x, dy: piece.y - y, z: piece.z };
    },
    dragTo: (id, x, y) => {
      if (!app.dragging || app.dragging.id !== id) return;
      app.workspace = replaceActiveLayout(app.workspace, {
        ...app.layout(),
        pieces: dragPiece(
          app.layout(),
          id,
          x + app.dragging.dx,
          y + app.dragging.dy,
          app.dragging.z,
        ),
      });
    },
    endDrag: () => {
      if (!app.dragging) return;
      void app.commit(
        replaceActiveLayout(app.workspace, {
          ...app.layout(),
          connections: rebuildConnections(app.layout().pieces),
        }),
      );
      app.dragging = null;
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
