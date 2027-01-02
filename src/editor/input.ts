// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { dropPiece, toggleSwitch, updatePiece } from '../commands/workspace';
import { replaceActiveLayout } from '../layout/document';
import { PathHistory } from '../train/follower';
import { hitWreck, rerailTrain } from '../train/wreck';
import { isPressable, isTypingTarget } from './dom';
import { dismissOnBackdrop } from '../ui/dialogs';
import { shortcutFor, type ShortcutId } from '../ui/shortcuts';
import {
  DRAG_THRESHOLD_PX,
  isDrag,
  isTwist,
  pinchRotateDelta,
  pinchSample,
  pinchZoomFactor,
} from '../ui/gestures';
import { snapRotation } from '../ui/train-speed';
import { dragPiece, withMovedPiece } from './drag';
import { ghostTarget } from './ghost';
import {
  deleteSelectedObject,
  dragObject,
  duplicateSelectedObject,
  placeObjectAt,
  rotateSelectedObject,
  selectedObject,
  twistObject,
} from './objects';
import { pickAt } from './pick';
import { ROTATE_STEP } from './rotate';
import type { EditorRuntime } from './runtime';
import { workPieceAt } from './sawmill';
import {
  deleteSelectedPieces,
  duplicateSelectedPieces,
  togglePieceSelected,
} from './selection';

const PREVENT_DEFAULT = new Set<ShortcutId>(['play', 'undo', 'redo', 'duplicate']);

function runShortcut(
  app: EditorRuntime,
  shortcut: ShortcutId,
  target: EventTarget | null,
): void {
  const piece = app.selectedPiece();
  switch (shortcut) {
    case 'play':
      app.playing = !app.playing;
      app.drawUi();
      break;
    case 'view2d':
      app.setView(false);
      break;
    case 'view3d':
      app.setView(true);
      break;
    case 'switch':
      if (workPieceAt(app, app.selectedId)) break;
      if (!piece?.geometry.switchable) break;
      app.pushUndo();
      void app.commit(toggleSwitch(app.workspace, piece.id));
      break;
    case 'rotate':
      if (app.ghost) {
        app.ghost = { ...app.ghost, rotation: app.ghost.rotation + ROTATE_STEP };
      } else if (piece) {
        app.pushUndo();
        void app.commit(
          updatePiece(app.workspace, piece.id, {
            rotation: piece.rotation + ROTATE_STEP,
          }),
        );
      } else rotateSelectedObject(app, ROTATE_STEP);
      break;
    case 'flip':
      if (app.ghost) {
        app.ghost = { ...app.ghost, flipped: !app.ghost.flipped };
        // Snap again so a ramp preview takes the height its new end needs. Aim at the
        // same joint height, which for a ramp can differ from the ghost's own `z`.
        app.placeGhost(ghostTarget(app.ghost.x, app.ghost.y, app.ghostAimZ));
      } else if (piece) void app.flipSelected();
      break;
    case 'delete':
      if (!deleteSelectedPieces(app)) deleteSelectedObject(app);
      break;
    case 'duplicate':
      if (!duplicateSelectedPieces(app)) duplicateSelectedObject(app);
      break;
    case 'cancel': {
      const placing = app.placingTypeId !== null || app.placingObjectId !== null;
      const inCard = target instanceof Node && app.ui.welcome.contains(target);
      if (!app.prefs.dismissedOnboarding && (inCard || !placing)) {
        app.dismissWelcome();
        break;
      }
      app.stopPlacing();
      break;
    }
    case 'redo':
      void app.applyRedo();
      break;
    case 'undo':
      void app.applyUndo();
      break;
  }
}

export function bindInput(app: EditorRuntime): void {
  const canvasPoint = (event: PointerEvent): { x: number; y: number } => ({
    x: event.clientX,
    y: event.clientY,
  });
  /** Where the press that may become a drag began. */
  let pressedAt = { x: 0, y: 0 };
  /** A press on empty table clears the selection on release, unless it starts a pinch. */
  let deselectOnRelease = false;
  /** What was being dragged when a pinch took over. Its undo entry is already there. */
  let pinchedDragId: string | null = null;
  /** Where a pan or pinch began, until it has moved far enough to count as one. */
  let panFrom: { x: number; y: number } | null = null;
  let pinchFrom: number | null = null;

  app.ui.canvas.addEventListener('pointerdown', (event) => {
    app.ui.canvas.setPointerCapture(event.pointerId);
    app.pointers.set(event.pointerId, canvasPoint(event));
    if (app.pointers.size === 2) {
      const [a, b] = [...app.pointers.values()];
      const sample = pinchSample(a!, b!);
      app.pinch = { distance: sample.distance, angle: sample.angle };
      pinchFrom = sample.distance;
      pinchedDragId = app.dragging?.moved ? app.dragging.id : null;
      deselectOnRelease = false;
      app.dragging = null;
      app.panning = null;
      return;
    }
    if (event.button === 2 && app.stopPlacing()) return;
    const world = app.scene.screenToWorld(event.clientX, event.clientY);
    if (event.button === 1 || event.button === 2 || event.shiftKey) {
      app.panning = { x: event.clientX, y: event.clientY };
      panFrom = canvasPoint(event);
      return;
    }
    if (placeObjectAt(app, world.x, world.y)) return;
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
    const picked = pickAt(app.layout(), world.x, world.y);
    if (picked && 'object' in picked) {
      const { id, x, y, z } = picked.object;
      app.selectedId = id;
      pressedAt = canvasPoint(event);
      app.dragging = { id, dx: x - world.x, dy: y - world.y, z };
      app.drawUi();
    } else if (picked) {
      const hit = picked.piece;
      if (event.ctrlKey || event.metaKey) {
        togglePieceSelected(app, hit.id);
        return;
      }
      app.selectedId = hit.id;
      pressedAt = canvasPoint(event);
      app.dragging = { id: hit.id, dx: hit.x - world.x, dy: hit.y - world.y, z: hit.z };
      app.drawUi();
    } else {
      deselectOnRelease = true;
      app.panning = { x: event.clientX, y: event.clientY };
      panFrom = canvasPoint(event);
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
      if (
        pinchFrom !== null &&
        Math.abs(sample.distance - pinchFrom) >= DRAG_THRESHOLD_PX
      ) {
        pinchFrom = null;
        app.ui.viewMovedByUser();
      }
      const turn = pinchRotateDelta(app.pinch.angle, sample.angle);
      const twisted = isTwist(turn, sample.distance, app.pinchRotated);
      if (app.selectedId && twisted) {
        const piece = app.selectedPiece();
        const object = selectedObject(app);
        if (piece || object) {
          if (!app.pinchRotated && !pinchedDragId) app.pushUndo();
          app.pinchRotated = true;
        }
        if (object) twistObject(app, object, turn);
        if (piece) {
          const pieces = app
            .layout()
            .pieces.map((item) =>
              item.id === piece.id ? { ...item, rotation: item.rotation + turn } : item,
            );
          app.workspace = replaceActiveLayout(
            app.workspace,
            withMovedPiece(app.layout(), piece.id, pieces),
          );
        }
      }
      // Keep the old angle until a turn counts, so that a slow twist adds up.
      app.pinch = {
        distance: sample.distance,
        angle: twisted ? sample.angle : app.pinch.angle,
      };
      return;
    }
    const world = app.scene.screenToWorld(event.clientX, event.clientY);
    if (app.panning) {
      app.scene.panByPixels(event.clientX - app.panning.x, event.clientY - app.panning.y);
      app.panning = { x: event.clientX, y: event.clientY };
      if (panFrom && isDrag(panFrom, canvasPoint(event))) {
        panFrom = null;
        app.ui.viewMovedByUser();
      }
      return;
    }
    if (app.placingTypeId) {
      app.placeGhost(world);
      return;
    }
    if (!app.dragging) return;
    if (!app.dragging.moved) {
      if (!isDrag(pressedAt, canvasPoint(event))) return;
      // A click that only selects a piece must not leave an undo that does nothing.
      app.pushUndo();
      app.dragging.moved = true;
    }
    const to = { x: world.x + app.dragging.dx, y: world.y + app.dragging.dy };
    if (dragObject(app, app.dragging.id, to.x, to.y)) return;
    const { id, z } = app.dragging;
    const pieces = dragPiece(app.layout(), id, to.x, to.y, z);
    app.workspace = replaceActiveLayout(
      app.workspace,
      withMovedPiece(app.layout(), id, pieces),
    );
  });

  const endPointer = (event: PointerEvent): void => {
    app.pointers.delete(event.pointerId);
    if (app.pointers.size < 2) app.pinch = null;
    if (app.pinchRotated && app.selectedId) {
      const piece = app.selectedPiece();
      const object = selectedObject(app);
      if (object) {
        twistObject(app, object, snapRotation(object.rotation) - object.rotation);
        void app.commit(app.workspace);
      }
      if (piece) {
        void app.commit(
          updatePiece(app.workspace, app.selectedId, {
            rotation: snapRotation(piece.rotation),
          }),
        );
      }
    } else {
      const droppedId = app.dragging?.moved ? app.dragging.id : pinchedDragId;
      if (droppedId) void app.commit(dropPiece(app.workspace, droppedId));
    }
    if (deselectOnRelease && event.type === 'pointerup') {
      app.selectedId = null;
      app.drawUi();
    }
    deselectOnRelease = false;
    pinchedDragId = null;
    panFrom = null;
    if (app.pointers.size < 2) pinchFrom = null;
    app.pinchRotated = false;
    app.dragging = null;
    app.panning = null;
  };

  // A `pointerdown` does not count clicks, so this cannot be part of the press above.
  app.ui.canvas.addEventListener('dblclick', (event) => {
    if (event.shiftKey || app.placingTypeId || app.placingObjectId) return;
    const world = app.scene.screenToWorld(event.clientX, event.clientY);
    const picked = pickAt(app.layout(), world.x, world.y);
    if (!picked || !('piece' in picked)) return;
    const { id, geometry } = picked.piece;
    if (workPieceAt(app, id) || !geometry.switchable) return;
    app.pushUndo();
    void app.commit(toggleSwitch(app.workspace, id));
  });

  app.ui.canvas.addEventListener('pointerup', endPointer);
  app.ui.canvas.addEventListener('pointercancel', endPointer);
  app.ui.canvas.addEventListener('contextmenu', (event) => event.preventDefault());
  app.ui.canvas.addEventListener(
    'wheel',
    (event) => {
      event.preventDefault();
      app.scene.zoomAt(event.clientX, event.clientY, event.deltaY > 0 ? 1.08 : 0.92);
      app.ui.viewMovedByUser();
    },
    { passive: false },
  );

  window.addEventListener('keydown', (event) => {
    if (isTypingTarget(event.target)) return;
    const shortcut = shortcutFor(event);
    if (!shortcut) return;
    const help = app.root.querySelector<HTMLDialogElement>('[data-help]');
    if (shortcut === 'help') {
      event.preventDefault();
      if (help?.open) help.close();
      else if (help && !app.root.querySelector('dialog[open]')) {
        dismissOnBackdrop(help);
        help.showModal();
      }
      return;
    }
    // A dialog covers the table, so its keys must not edit what is behind it.
    if (app.root.querySelector('dialog[open]')) return;
    // Space presses a focused button or link.
    if (shortcut === 'play' && isPressable(event.target)) return;
    if (PREVENT_DEFAULT.has(shortcut)) event.preventDefault();
    // Holding the key would fill the table and push older steps out of the undo history.
    if (shortcut === 'duplicate' && event.repeat) return;
    runShortcut(app, shortcut, event.target);
  });

  // The stage also changes size when a panel opens or the toolbar wraps.
  const resize = (): void => {
    app.scene.refitOnResize(app.layout());
    app.scene3d?.resize();
  };
  if (typeof ResizeObserver === 'undefined') {
    window.addEventListener('resize', resize);
  } else {
    new ResizeObserver(resize).observe(app.ui.canvas.parentElement!);
  }
}
