import { rebuildConnections } from '../layout/connections';
import type { Layout, PlacedPiece, TrainState } from '../layout/types';
import { hitWreck } from '../train/wreck';
import { dragPiece } from '../editor/drag';
import type { TrackScene } from '../editor/scene';
import { pinchRotateDelta, pinchSample, pinchZoomFactor } from './gestures';
import { snapRotation } from './train-speed';

export interface CanvasInputHost {
  canvas: HTMLCanvasElement;
  scene: TrackScene;
  layout: () => Layout;
  trains: () => TrainState[];
  placingTypeId: () => string | null;
  placingObjectId: () => string | null;
  selectedId: () => string | null;
  setSelectedId: (id: string | null) => void;
  selectedPiece: () => PlacedPiece | null;
  placeObjectAt: (x: number, y: number) => void;
  placeGhost: (world: { x: number; y: number }) => void;
  commitGhost: () => void;
  rerailAt: (index: number) => void;
  pushUndo: () => void;
  toggleSwitch: (pieceId: string) => void;
  replacePieces: (pieces: PlacedPiece[]) => void;
  commitDrag: () => void;
  commitRotation: (pieceId: string, rotation: number) => void;
  drawUi: () => void;
}

/** Pointer, pinch, pan, and wheel handling for the 2D table. */
export function bindCanvasInput(host: CanvasInputHost): void {
  let dragging: { id: string; dx: number; dy: number } | null = null;
  let panning: { x: number; y: number } | null = null;
  const pointers = new Map<number, { x: number; y: number }>();
  let pinch: { distance: number; angle: number } | null = null;
  let pinchRotated = false;

  host.canvas.addEventListener('pointerdown', (event) => {
    host.canvas.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const sample = pinchSample(a!, b!);
      pinch = { distance: sample.distance, angle: sample.angle };
      dragging = null;
      panning = null;
      return;
    }
    const world = host.scene.screenToWorld(event.clientX, event.clientY);
    if (event.button === 1 || event.button === 2 || event.shiftKey) {
      panning = { x: event.clientX, y: event.clientY };
      return;
    }
    if (host.placingObjectId()) {
      host.placeObjectAt(world.x, world.y);
      return;
    }
    if (host.placingTypeId()) {
      host.placeGhost(world);
      host.commitGhost();
      return;
    }
    const wreckHit = host.trains().findIndex((item) => hitWreck(item, world.x, world.y));
    if (wreckHit >= 0) {
      host.rerailAt(wreckHit);
      return;
    }
    const hit = host.scene.hitPiece(host.layout(), world.x, world.y);
    if (hit) {
      host.setSelectedId(hit.id);
      if (hit.geometry.switchable && event.detail >= 2) {
        host.pushUndo();
        host.toggleSwitch(hit.id);
        return;
      }
      host.pushUndo();
      dragging = { id: hit.id, dx: hit.x - world.x, dy: hit.y - world.y };
      host.drawUi();
    } else {
      host.setSelectedId(null);
      panning = { x: event.clientX, y: event.clientY };
      host.drawUi();
    }
  });

  host.canvas.addEventListener('pointermove', (event) => {
    if (pointers.has(event.pointerId)) {
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    }
    if (pointers.size === 2 && pinch) {
      const [a, b] = [...pointers.values()];
      const sample = pinchSample(a!, b!);
      host.scene.zoomAt(
        sample.midX,
        sample.midY,
        pinchZoomFactor(pinch.distance, sample.distance),
      );
      const turn = pinchRotateDelta(pinch.angle, sample.angle);
      const selectedId = host.selectedId();
      if (selectedId && Math.abs(turn) > 0.02) {
        const piece = host.selectedPiece();
        if (piece) {
          if (!pinchRotated) host.pushUndo();
          pinchRotated = true;
          host.replacePieces(
            host
              .layout()
              .pieces.map((item) =>
                item.id === selectedId
                  ? { ...item, rotation: item.rotation + turn }
                  : item,
              ),
          );
        }
      }
      pinch = { distance: sample.distance, angle: sample.angle };
      return;
    }
    const world = host.scene.screenToWorld(event.clientX, event.clientY);
    if (panning) {
      host.scene.panByPixels(event.clientX - panning.x, event.clientY - panning.y);
      panning = { x: event.clientX, y: event.clientY };
      return;
    }
    if (host.placingTypeId()) {
      host.placeGhost(world);
      return;
    }
    if (!dragging) return;
    host.replacePieces(
      dragPiece(host.layout(), dragging.id, world.x + dragging.dx, world.y + dragging.dy),
    );
  });

  const endPointer = (event: PointerEvent): void => {
    pointers.delete(event.pointerId);
    if (pointers.size < 2) pinch = null;
    const selectedId = host.selectedId();
    if (pinchRotated && selectedId) {
      const piece = host.selectedPiece();
      if (piece) host.commitRotation(selectedId, snapRotation(piece.rotation));
      pinchRotated = false;
    }
    if (dragging) host.commitDrag();
    dragging = null;
    panning = null;
  };

  host.canvas.addEventListener('pointerup', endPointer);
  host.canvas.addEventListener('pointercancel', endPointer);
  host.canvas.addEventListener('contextmenu', (event) => event.preventDefault());
  host.canvas.addEventListener(
    'wheel',
    (event) => {
      event.preventDefault();
      host.scene.zoomAt(event.clientX, event.clientY, event.deltaY > 0 ? 1.08 : 0.92);
    },
    { passive: false },
  );
}

export function connectionsAfterDrag(layout: Layout): Layout {
  return { ...layout, connections: rebuildConnections(layout.pieces) };
}
