import {
  closeActiveLoop,
  createEmptyWorkspace,
  deletePiece,
  placePiece,
  replaceLayout,
  setCollectionQuantity,
  toggleSwitch,
  updatePiece,
} from '../commands/workspace';
import { activeLayout, replaceActiveLayout } from '../layout/document';
import {
  buildFigureEightLayout,
  buildOvalLayout,
  buildRampDemoLayout,
} from '../layout/samples';
import { rebuildConnections } from '../layout/connections';
import { applySnap, findSnap, overlapWarning } from '../layout/snap';
import { makePlacedPiece } from '../layout/piece';
import type { Layout, PlacedPiece, WorkspaceDocument } from '../layout/types';
import { downloadWorkspace, readWorkspaceFile } from '../persist/storage';
import { IndexedDbStore } from '../persist/store';
import {
  advanceTrain,
  createTrainOnLayout,
  PathHistory,
  poseOnTrain,
} from '../train/follower';
import { isTypingTarget } from './dom';
import { TrackScene } from './scene';
import { mountShell, renderLayouts, renderPalette, renderUsage, setStatus } from './ui';

const ROTATE_STEP = Math.PI / 4;

export async function startApp(root: HTMLElement): Promise<void> {
  const store = new IndexedDbStore();
  const loaded = await store.load();
  let workspace: WorkspaceDocument;
  let warning = '';
  if (loaded.status === 'ok' && loaded.document) {
    workspace = loaded.document;
  } else if (loaded.status === 'corrupt') {
    workspace = createEmptyWorkspace();
    warning = `Saved workspace could not be read and was left unchanged: ${loaded.error}`;
  } else {
    workspace = replaceLayout(createEmptyWorkspace(), buildOvalLayout());
  }

  const ui = mountShell(root);
  const scene = new TrackScene(ui.canvas);
  const undo: WorkspaceDocument[] = [];
  let selectedId: string | null = activeLayout(workspace).pieces[0]?.id ?? null;
  let placingTypeId: string | null = null;
  let ghost: PlacedPiece | null = null;
  let snapOk = false;
  let playing = true;
  let speedMmS = 90;
  let dragging: { id: string; dx: number; dy: number } | null = null;
  let panning: { x: number; y: number } | null = null;
  let lastFrame = performance.now();
  let train = createTrainOnLayout(activeLayout(workspace));
  const history = new PathHistory();
  if (train) history.seed(activeLayout(workspace), train);
  if (warning) setStatus(ui.status, warning, 'error');

  function layout(): Layout {
    return activeLayout(workspace);
  }

  function pushUndo(): void {
    undo.push(structuredClone(workspace));
    if (undo.length > 40) undo.shift();
  }

  async function persist(): Promise<void> {
    if (loaded.status === 'corrupt') return;
    await store.save(workspace);
  }

  function refreshTrain(): void {
    train = createTrainOnLayout(layout());
    history.clear();
    if (train) history.seed(layout(), train);
  }

  function drawUi(): void {
    renderPalette(ui.palette, layout(), workspace, placingTypeId);
    renderUsage(ui.usage, workspace, layout());
    renderLayouts(ui.layoutSelect, workspace);
  }

  async function commit(next: WorkspaceDocument, refit = false): Promise<void> {
    workspace = next;
    selectedId = layout().pieces.some((piece) => piece.id === selectedId)
      ? selectedId
      : (layout().pieces[0]?.id ?? null);
    refreshTrain();
    drawUi();
    await persist();
    if (refit) scene.fitLayout(layout());
  }

  function confirmReplace(message: string): boolean {
    return window.confirm(message);
  }

  root.addEventListener('click', async (event) => {
    const target = event.target as HTMLElement;
    const typeButton = target.closest<HTMLButtonElement>('[data-type]');
    if (typeButton) {
      placingTypeId = typeButton.dataset.type ?? null;
      ghost = null;
      drawUi();
      return;
    }
    const action = target.closest<HTMLButtonElement>('[data-action]')?.dataset.action;
    if (!action) return;
    if (
      action === 'oval' &&
      confirmReplace('Replace the current layout with the oval sample?')
    ) {
      pushUndo();
      await commit(replaceLayout(workspace, buildOvalLayout()), true);
    } else if (
      action === 'figure8' &&
      confirmReplace('Replace the current layout with the figure-8 sample?')
    ) {
      pushUndo();
      await commit(replaceLayout(workspace, buildFigureEightLayout()), true);
    } else if (
      action === 'ramp' &&
      confirmReplace('Replace the current layout with the ramp demo?')
    ) {
      pushUndo();
      await commit(replaceLayout(workspace, buildRampDemoLayout()), true);
    } else if (action === 'new' && confirmReplace('Clear the current layout?')) {
      pushUndo();
      await commit(
        replaceLayout(workspace, { ...layout(), pieces: [], connections: [] }),
        true,
      );
    } else if (action === 'close') {
      pushUndo();
      await commit(closeActiveLoop(workspace));
    } else if (action === 'undo') {
      const previous = undo.pop();
      if (previous) await commit(previous, true);
    } else if (action === 'export') {
      downloadWorkspace(workspace);
    } else if (action === 'import') {
      ui.fileInput.click();
    } else if (action === 'reload-mcp') {
      await reloadMcpFile();
    } else if (action === 'play') {
      playing = !playing;
      ui.playButton.textContent = playing ? 'Pause' : 'Play';
    } else if (action === 'rotate' && selectedId) {
      pushUndo();
      const piece = layout().pieces.find((item) => item.id === selectedId)!;
      await commit(
        updatePiece(workspace, selectedId, { rotation: piece.rotation + ROTATE_STEP }),
      );
    } else if (action === 'reverse' && selectedId) {
      pushUndo();
      const piece = layout().pieces.find((item) => item.id === selectedId)!;
      await commit(
        updatePiece(workspace, selectedId, { rotation: piece.rotation + Math.PI }),
      );
    } else if (action === 'flip' && selectedId) {
      pushUndo();
      const piece = layout().pieces.find((item) => item.id === selectedId)!;
      await commit(updatePiece(workspace, selectedId, { flipped: !piece.flipped }));
    } else if (action === 'delete' && selectedId) {
      pushUndo();
      await commit(deletePiece(workspace, selectedId));
    } else if (action === 'toggle-switch' && selectedId) {
      pushUndo();
      await commit(toggleSwitch(workspace, selectedId));
    }
  });

  ui.layoutSelect.addEventListener('change', async () => {
    workspace = { ...workspace, activeLayoutId: ui.layoutSelect.value };
    refreshTrain();
    drawUi();
    scene.fitLayout(layout());
    await persist();
  });

  root.addEventListener('change', async (event) => {
    const input = event.target as HTMLInputElement;
    if (!input.dataset.qty) return;
    try {
      workspace = setCollectionQuantity(
        workspace,
        input.dataset.qty,
        Number(input.value),
      );
      drawUi();
      await persist();
    } catch (error) {
      setStatus(
        ui.status,
        error instanceof Error ? error.message : 'Invalid quantity',
        'error',
      );
    }
  });

  ui.fileInput.addEventListener('change', async () => {
    const file = ui.fileInput.files?.[0];
    if (!file) return;
    if (!confirmReplace('Import this file and replace the current workspace?')) return;
    try {
      pushUndo();
      await commit(await readWorkspaceFile(file), true);
      setStatus(ui.status, 'Imported workspace', 'info');
    } catch (error) {
      setStatus(
        ui.status,
        error instanceof Error ? error.message : 'Import failed',
        'error',
      );
    }
  });

  ui.speedInput.addEventListener('input', () => {
    speedMmS = Number(ui.speedInput.value);
  });

  ui.canvas.addEventListener('pointerdown', (event) => {
    const world = scene.screenToWorld(event.clientX, event.clientY);
    if (event.button === 1 || event.button === 2 || event.shiftKey) {
      panning = { x: event.clientX, y: event.clientY };
      return;
    }
    if (placingTypeId) {
      placeGhost(world);
      void commitGhost();
      return;
    }
    const hit = scene.hitPiece(layout(), world.x, world.y);
    if (hit) {
      selectedId = hit.id;
      dragging = { id: hit.id, dx: hit.x - world.x, dy: hit.y - world.y };
    } else {
      selectedId = null;
      panning = { x: event.clientX, y: event.clientY };
    }
  });

  ui.canvas.addEventListener('pointermove', (event) => {
    const world = scene.screenToWorld(event.clientX, event.clientY);
    if (panning) {
      scene.panByPixels(event.clientX - panning.x, event.clientY - panning.y);
      panning = { x: event.clientX, y: event.clientY };
      return;
    }
    if (placingTypeId) {
      placeGhost(world);
      return;
    }
    if (!dragging) return;
    const pieces = layout().pieces.map((piece) =>
      piece.id === dragging!.id
        ? { ...piece, x: world.x + dragging!.dx, y: world.y + dragging!.dy }
        : piece,
    );
    const moving = pieces.find((piece) => piece.id === dragging!.id)!;
    const others = pieces.filter((piece) => piece.id !== moving.id);
    const snap = findSnap(moving, others, layout().connections);
    const nextPieces = snap
      ? pieces.map((piece) => (piece.id === moving.id ? applySnap(moving, snap) : piece))
      : pieces;
    workspace = replaceActiveLayout(workspace, {
      ...layout(),
      pieces: nextPieces,
    });
  });

  ui.canvas.addEventListener('pointerup', () => {
    if (dragging) {
      void commit(
        replaceActiveLayout(workspace, {
          ...layout(),
          connections: rebuildConnections(layout().pieces),
        }),
      );
    }
    dragging = null;
    panning = null;
  });

  ui.canvas.addEventListener('contextmenu', (event) => event.preventDefault());
  ui.canvas.addEventListener(
    'wheel',
    (event) => {
      event.preventDefault();
      scene.zoomAt(event.clientX, event.clientY, event.deltaY > 0 ? 1.08 : 0.92);
    },
    { passive: false },
  );

  window.addEventListener('keydown', (event) => {
    if (isTypingTarget(event.target)) return;
    if ((event.key === 'r' || event.key === 'R') && selectedId) {
      const piece = layout().pieces.find((item) => item.id === selectedId);
      if (ghost) ghost = { ...ghost, rotation: ghost.rotation + ROTATE_STEP };
      else if (piece)
        void commit(
          updatePiece(workspace, selectedId, { rotation: piece.rotation + ROTATE_STEP }),
        );
    } else if ((event.key === 'f' || event.key === 'F') && (selectedId || ghost)) {
      if (ghost) ghost = { ...ghost, flipped: !ghost.flipped };
      else if (selectedId) {
        const piece = layout().pieces.find((item) => item.id === selectedId)!;
        void commit(updatePiece(workspace, selectedId, { flipped: !piece.flipped }));
      }
    } else if ((event.key === 'Delete' || event.key === 'Backspace') && selectedId) {
      void commit(deletePiece(workspace, selectedId));
    } else if (event.key === 'Escape') {
      placingTypeId = null;
      ghost = null;
      drawUi();
    } else if ((event.ctrlKey || event.metaKey) && event.key === 'z') {
      const previous = undo.pop();
      if (previous) void commit(previous, true);
    }
  });

  window.addEventListener('resize', () => scene.resize());

  function placeGhost(world: { x: number; y: number }): void {
    if (!placingTypeId) {
      ghost = null;
      snapOk = false;
      return;
    }
    const moving = makePlacedPiece(placingTypeId, {
      id: 'ghost',
      x: world.x,
      y: world.y,
      rotation: ghost?.rotation ?? 0,
      flipped: ghost?.flipped ?? false,
    });
    const snap = findSnap(moving, layout().pieces, layout().connections);
    ghost = snap ? applySnap(moving, snap) : moving;
    snapOk = Boolean(snap);
    const overlap = overlapWarning(ghost, layout().pieces);
    if (overlap) setStatus(ui.status, overlap, 'error');
  }

  async function commitGhost(): Promise<void> {
    if (!ghost || !placingTypeId) return;
    pushUndo();
    await commit(
      placePiece(
        workspace,
        placingTypeId,
        ghost.x,
        ghost.y,
        ghost.rotation,
        ghost.flipped,
      ),
    );
    selectedId = layout().pieces[layout().pieces.length - 1]?.id ?? selectedId;
  }

  async function reloadMcpFile(): Promise<void> {
    try {
      const response = await fetch('/mcp-workspace.json');
      if (!response.ok) {
        setStatus(
          ui.status,
          'No MCP workspace at /mcp-workspace.json. Export from MCP and use Import JSON.',
          'error',
        );
        return;
      }
      if (
        !confirmReplace('Load the MCP workspace file and replace the current workspace?')
      )
        return;
      const text = await response.text();
      const { parseWorkspace } = await import('../layout/document');
      pushUndo();
      await commit(parseWorkspace(JSON.parse(text) as unknown, text.length), true);
      setStatus(ui.status, 'Loaded MCP workspace', 'info');
    } catch (error) {
      setStatus(
        ui.status,
        error instanceof Error ? error.message : 'Could not load MCP file',
        'error',
      );
    }
  }

  function frame(now: number): void {
    const dt = Math.min(0.05, (now - lastFrame) / 1000);
    lastFrame = now;
    if (playing && train) {
      train = advanceTrain(layout(), train, speedMmS * dt);
      const pose = poseOnTrain(layout(), train);
      if (pose) history.push(pose);
    }
    scene.render(layout(), selectedId, ghost, snapOk, train, history);
    requestAnimationFrame(frame);
  }

  drawUi();
  scene.fitLayout(layout());
  requestAnimationFrame(frame);
}
