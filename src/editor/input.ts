import { deletePiece, toggleSwitch, updatePiece } from '../commands/workspace';
import { replaceActiveLayout } from '../layout/document';
import { rebuildConnections } from '../layout/connections';
import { placeObject } from '../layout/objects';
import { PathHistory } from '../train/follower';
import { hitWreck, rerailTrain } from '../train/wreck';
import { isTypingTarget } from './dom';
import { isRedoShortcut, isUndoShortcut } from '../ui/shortcuts';
import { pinchRotateDelta, pinchSample, pinchZoomFactor } from '../ui/gestures';
import { snapRotation } from '../ui/train-speed';
import { setStatus } from '../ui/shell';
import { dragPiece } from './drag';
import { ROTATE_STEP, type EditorRuntime } from './runtime';

export function bindInput(app: EditorRuntime): void {
  const canvasPoint = (event: PointerEvent): { x: number; y: number } => ({
    x: event.clientX,
    y: event.clientY,
  });

  app.ui.canvas.addEventListener('pointerdown', (event) => {
    app.ui.canvas.setPointerCapture(event.pointerId);
    app.pointers.set(event.pointerId, canvasPoint(event));
    if (app.pointers.size === 2) {
      const [a, b] = [...app.pointers.values()];
      const sample = pinchSample(a!, b!);
      app.pinch = { distance: sample.distance, angle: sample.angle };
      app.dragging = null;
      app.panning = null;
      return;
    }
    const world = app.scene.screenToWorld(event.clientX, event.clientY);
    if (event.button === 1 || event.button === 2 || event.shiftKey) {
      app.panning = { x: event.clientX, y: event.clientY };
      return;
    }
    if (app.placingObjectId) {
      try {
        app.pushUndo();
        void app.commit(
          replaceActiveLayout(
            app.workspace,
            placeObject(app.layout(), app.placingObjectId, world.x, world.y),
          ),
        );
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Could not place object';
        setStatus(app.ui.status, message, 'error');
        app.ui.toast.show(message, 'error');
      }
      return;
    }
    if (app.placingTypeId) {
      app.placeGhost(world);
      void app.commitGhost();
      return;
    }
    const wreckHit = app.trains.findIndex((item) => hitWreck(item, world.x, world.y));
    if (wreckHit >= 0) {
      const restored = rerailTrain(app.layout(), app.trains[wreckHit]!);
      if (restored) {
        app.trains[wreckHit] = restored;
        app.histories[wreckHit] = new PathHistory();
        app.histories[wreckHit]!.seed(app.layout(), restored);
        app.lastWreckAlert = '';
        app.drawUi();
      }
      return;
    }
    const hit = app.scene.hitPiece(app.layout(), world.x, world.y);
    if (hit) {
      app.selectedId = hit.id;
      if (hit.geometry.switchable && event.detail >= 2) {
        app.pushUndo();
        void app.commit(toggleSwitch(app.workspace, hit.id));
        return;
      }
      app.pushUndo();
      app.dragging = { id: hit.id, dx: hit.x - world.x, dy: hit.y - world.y, z: hit.z };
      app.drawUi();
    } else {
      app.selectedId = null;
      app.panning = { x: event.clientX, y: event.clientY };
      app.drawUi();
    }
  });

  app.ui.canvas.addEventListener('pointermove', (event) => {
    if (app.pointers.has(event.pointerId)) {
      app.pointers.set(event.pointerId, canvasPoint(event));
    }
    if (app.pointers.size === 2 && app.pinch) {
      const [a, b] = [...app.pointers.values()];
      const sample = pinchSample(a!, b!);
      app.scene.zoomAt(
        sample.midX,
        sample.midY,
        pinchZoomFactor(app.pinch.distance, sample.distance),
      );
      const turn = pinchRotateDelta(app.pinch.angle, sample.angle);
      if (app.selectedId && Math.abs(turn) > 0.02) {
        const piece = app.selectedPiece();
        if (piece) {
          if (!app.pinchRotated) app.pushUndo();
          app.pinchRotated = true;
          app.workspace = replaceActiveLayout(app.workspace, {
            ...app.layout(),
            pieces: app
              .layout()
              .pieces.map((item) =>
                item.id === app.selectedId
                  ? { ...item, rotation: item.rotation + turn }
                  : item,
              ),
          });
        }
      }
      app.pinch = { distance: sample.distance, angle: sample.angle };
      return;
    }
    const world = app.scene.screenToWorld(event.clientX, event.clientY);
    if (app.panning) {
      app.scene.panByPixels(event.clientX - app.panning.x, event.clientY - app.panning.y);
      app.panning = { x: event.clientX, y: event.clientY };
      return;
    }
    if (app.placingTypeId) {
      app.placeGhost(world);
      return;
    }
    if (!app.dragging) return;
    app.workspace = replaceActiveLayout(app.workspace, {
      ...app.layout(),
      pieces: dragPiece(
        app.layout(),
        app.dragging.id,
        world.x + app.dragging.dx,
        world.y + app.dragging.dy,
        app.dragging.z,
      ),
    });
  });

  const endPointer = (event: PointerEvent): void => {
    app.pointers.delete(event.pointerId);
    if (app.pointers.size < 2) app.pinch = null;
    if (app.pinchRotated && app.selectedId) {
      const piece = app.selectedPiece();
      if (piece) {
        void app.commit(
          updatePiece(app.workspace, app.selectedId, {
            rotation: snapRotation(piece.rotation),
          }),
        );
      }
      app.pinchRotated = false;
    }
    if (app.dragging) {
      void app.commit(
        replaceActiveLayout(app.workspace, {
          ...app.layout(),
          connections: rebuildConnections(app.layout().pieces),
        }),
      );
    }
    app.dragging = null;
    app.panning = null;
  };

  app.ui.canvas.addEventListener('pointerup', endPointer);
  app.ui.canvas.addEventListener('pointercancel', endPointer);
  app.ui.canvas.addEventListener('contextmenu', (event) => event.preventDefault());
  app.ui.canvas.addEventListener(
    'wheel',
    (event) => {
      event.preventDefault();
      app.scene.zoomAt(event.clientX, event.clientY, event.deltaY > 0 ? 1.08 : 0.92);
    },
    { passive: false },
  );

  window.addEventListener('keydown', (event) => {
    if (event.key === '?' || (event.shiftKey && event.key === '/')) {
      if (!isTypingTarget(event.target)) {
        event.preventDefault();
        app.root.querySelector<HTMLDialogElement>('[data-help]')?.showModal();
      }
      return;
    }
    if (isTypingTarget(event.target)) return;
    if (event.key === ' ' || event.code === 'Space') {
      event.preventDefault();
      app.playing = !app.playing;
      app.drawUi();
    } else if (event.key === '1') {
      app.setView(false);
    } else if (event.key === '2') {
      app.setView(true);
    } else if ((event.key === 't' || event.key === 'T') && app.selectedId) {
      const piece = app.selectedPiece();
      if (piece?.geometry.switchable) {
        app.pushUndo();
        void app.commit(toggleSwitch(app.workspace, app.selectedId));
      }
    } else if ((event.key === 'r' || event.key === 'R') && app.selectedId) {
      const piece = app.layout().pieces.find((item) => item.id === app.selectedId);
      if (app.ghost)
        app.ghost = { ...app.ghost, rotation: app.ghost.rotation + ROTATE_STEP };
      else if (piece) {
        app.pushUndo();
        void app.commit(
          updatePiece(app.workspace, app.selectedId, {
            rotation: piece.rotation + ROTATE_STEP,
          }),
        );
      }
    } else if (
      (event.key === 'f' || event.key === 'F') &&
      (app.selectedId || app.ghost)
    ) {
      if (app.ghost) {
        app.ghost = { ...app.ghost, flipped: !app.ghost.flipped };
        // Snap again so a ramp preview takes the height its new end needs.
        app.placeGhost({ x: app.ghost.x, y: app.ghost.y });
      } else void app.flipSelected();
    } else if ((event.key === 'Delete' || event.key === 'Backspace') && app.selectedId) {
      app.pushUndo();
      void app.commit(deletePiece(app.workspace, app.selectedId));
    } else if (event.key === 'Escape') {
      app.placingTypeId = null;
      app.placingObjectId = null;
      app.ghost = null;
      app.drawUi();
    } else if (isRedoShortcut(event)) {
      event.preventDefault();
      void app.applyRedo();
    } else if (isUndoShortcut(event)) {
      event.preventDefault();
      void app.applyUndo();
    }
  });

  // The stage also changes size when a panel opens or the toolbar wraps.
  const resize = (): void => {
    app.scene.resize();
    app.scene3d.resize();
  };
  if (typeof ResizeObserver === 'undefined') {
    window.addEventListener('resize', resize);
  } else {
    new ResizeObserver(resize).observe(app.ui.canvas.parentElement!);
  }
}
