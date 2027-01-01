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
import {
  activeLayout,
  createWorkspace,
  emptyLayout,
  replaceActiveLayout,
} from '../layout/document';
import {
  buildFigureEightLayout,
  buildOvalLayout,
  buildRampDemoLayout,
} from '../layout/samples';
import { rebuildConnections } from '../layout/connections';
import { applySnap, findSnap, overlapWarning } from '../layout/snap';
import { dragPiece } from './drag';
import { makePlacedPiece } from '../layout/piece';
import type { Layout, PlacedPiece, WorkspaceDocument } from '../layout/types';
import { downloadWorkspace, readWorkspaceFile } from '../persist/storage';
import { IndexedDbStore } from '../persist/store';
import { placeObject } from '../layout/objects';
import { createTrainsOnLayout, PathHistory } from '../train/follower';
import { resetTrains, stepTrains } from '../train/sim';
import { beginDerail, hitWreck, rerailTrain } from '../train/wreck';
import { UndoStack, withCollectionUndo, withLayoutUndo } from '../commands/undo';
import { isTypingTarget } from './dom';
import { TrackScene } from './scene';
import { TrackScene3D } from './scene3d';
import type { TrainState } from '../layout/types';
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
    workspace = createWorkspace(buildOvalLayout());
  }

  const ui = mountShell(root);
  const scene = new TrackScene(ui.canvas);
  const scene3d = new TrackScene3D(ui.canvas3d);
  let view3d = false;
  let placingObjectId: string | null = null;
  const undo = new UndoStack();
  let selectedId: string | null = activeLayout(workspace).pieces[0]?.id ?? null;
  let placingTypeId: string | null = null;
  let ghost: PlacedPiece | null = null;
  let snapOk = false;
  let playing = true;
  let speedMmS = 90;
  let dragging: { id: string; dx: number; dy: number } | null = null;
  let panning: { x: number; y: number } | null = null;
  let lastFrame = performance.now();
  let trains: TrainState[] = createTrainsOnLayout(activeLayout(workspace));
  let histories: PathHistory[] = trains.map((item) => {
    const history = new PathHistory();
    history.seed(activeLayout(workspace), item);
    return history;
  });
  if (warning) setStatus(ui.status, warning, 'error');

  function layout(): Layout {
    return activeLayout(workspace);
  }

  function pushUndo(): void {
    undo.pushLayout(layout());
  }

  async function applyUndo(): Promise<void> {
    const next = undo.undo(workspace);
    if (!next) return;
    workspace = next;
    drawUi();
    await persist();
  }

  let savesEnabled = loaded.status !== 'corrupt';

  async function persist(): Promise<void> {
    if (!savesEnabled) return;
    await store.save(workspace);
  }

  function refreshTrain(): void {
    trains = createTrainsOnLayout(layout());
    histories = trains.map((item) => {
      const history = new PathHistory();
      history.seed(layout(), item);
      return history;
    });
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
    if (refit || trains.length === 0) {
      refreshTrain();
    } else {
      trains = trains.map((item, index) => {
        if (layout().pieces.some((piece) => piece.id === item.pieceId)) return item;
        if ((item.motion ?? 'running') !== 'running') return item;
        return beginDerail(layout(), item, histories[index]);
      });
    }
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
      placingObjectId = null;
      ghost = null;
      drawUi();
      return;
    }
    const objectButton = target.closest<HTMLButtonElement>('[data-object]');
    if (objectButton) {
      placingObjectId = objectButton.dataset.object ?? null;
      placingTypeId = null;
      ghost = null;
      return;
    }
    const action = target.closest<HTMLButtonElement>('[data-action]')?.dataset.action;
    if (!action) return;
    if (
      action === 'oval' &&
      confirmReplace('Replace the current layout with the oval sample?')
    ) {
      workspace = withLayoutUndo(undo, workspace, (doc) =>
        replaceLayout(doc, buildOvalLayout()),
      );
      await commit(workspace, true);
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
    } else if (action === 'add-layout') {
      pushUndo();
      const created = emptyLayout(`Layout ${workspace.layouts.length + 1}`);
      await commit(
        {
          ...workspace,
          layouts: [...workspace.layouts, created],
          activeLayoutId: created.id,
          revision: workspace.revision + 1,
        },
        true,
      );
    } else if (
      action === 'delete-layout' &&
      workspace.layouts.length > 1 &&
      confirmReplace('Delete the current layout?')
    ) {
      const remaining = workspace.layouts.filter((item) => item.id !== layout().id);
      await commit(
        {
          ...workspace,
          layouts: remaining,
          activeLayoutId: remaining[0]!.id,
          revision: workspace.revision + 1,
        },
        true,
      );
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
      await applyUndo();
    } else if (action === 'export') {
      downloadWorkspace(workspace);
    } else if (action === 'import') {
      ui.fileInput.click();
    } else if (action === 'reload-mcp') {
      await reloadMcpFile();
    } else if (action === 'view3d') {
      view3d = !view3d;
      ui.canvas.classList.toggle('hidden', view3d);
      ui.canvas3d.classList.toggle('hidden', !view3d);
      scene3d.resize();
    } else if (action === 'play') {
      playing = !playing;
      ui.playButton.textContent = playing ? 'Pause' : 'Play';
    } else if (action === 'rerail') {
      trains = resetTrains(layout(), trains);
      histories = trains.map((item) => {
        const history = new PathHistory();
        history.seed(layout(), item);
        return history;
      });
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
      workspace = withCollectionUndo(undo, workspace, (doc) =>
        setCollectionQuantity(doc, input.dataset.qty!, Number(input.value)),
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
      savesEnabled = true;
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
    if (placingObjectId) {
      try {
        pushUndo();
        void commit(
          replaceActiveLayout(
            workspace,
            placeObject(layout(), placingObjectId, world.x, world.y),
          ),
        );
      } catch (error) {
        setStatus(
          ui.status,
          error instanceof Error ? error.message : 'Could not place object',
          'error',
        );
      }
      return;
    }
    if (placingTypeId) {
      placeGhost(world);
      void commitGhost();
      return;
    }
    const wreckHit = trains.findIndex((item) => hitWreck(item, world.x, world.y));
    if (wreckHit >= 0) {
      const restored = rerailTrain(layout(), trains[wreckHit]!);
      if (restored) {
        trains[wreckHit] = restored;
        histories[wreckHit] = new PathHistory();
        histories[wreckHit]!.seed(layout(), restored);
      }
      return;
    }
    const hit = scene.hitPiece(layout(), world.x, world.y);
    if (hit) {
      selectedId = hit.id;
      pushUndo();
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
    workspace = replaceActiveLayout(workspace, {
      ...layout(),
      pieces: dragPiece(
        layout(),
        dragging.id,
        world.x + dragging.dx,
        world.y + dragging.dy,
      ),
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
      else if (piece) {
        pushUndo();
        void commit(
          updatePiece(workspace, selectedId, { rotation: piece.rotation + ROTATE_STEP }),
        );
      }
    } else if ((event.key === 'f' || event.key === 'F') && (selectedId || ghost)) {
      if (ghost) ghost = { ...ghost, flipped: !ghost.flipped };
      else if (selectedId) {
        const piece = layout().pieces.find((item) => item.id === selectedId)!;
        pushUndo();
        void commit(updatePiece(workspace, selectedId, { flipped: !piece.flipped }));
      }
    } else if ((event.key === 'Delete' || event.key === 'Backspace') && selectedId) {
      pushUndo();
      void commit(deletePiece(workspace, selectedId));
    } else if (event.key === 'Escape') {
      placingTypeId = null;
      ghost = null;
      drawUi();
    } else if ((event.ctrlKey || event.metaKey) && event.key === 'z') {
      void applyUndo();
    }
  });

  window.addEventListener('resize', () => {
    scene.resize();
    scene3d.resize();
  });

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
    if (playing) {
      trains = stepTrains(layout(), trains, histories, speedMmS * dt, dt);
    }
    const drawn = trains.map((item, index) => {
      const entry: {
        train: TrainState;
        history?: PathHistory;
        color: number;
      } = {
        train: item,
        color: index === 0 ? 0x3d6ea8 : 0x3d8a5a,
      };
      const history = histories[index];
      if (history) entry.history = history;
      return entry;
    });
    if (view3d) scene3d.render(layout(), drawn);
    else scene.render(layout(), selectedId, ghost, snapOk, drawn);
    requestAnimationFrame(frame);
  }

  drawUi();
  scene.fitLayout(layout());
  requestAnimationFrame(frame);

  if (import.meta.env.DEV && import.meta.hot) {
    const applyWorkspace = async () => {
      try {
        const response = await fetch('/mcp-workspace.json');
        if (!response.ok) return;
        const text = await response.text();
        const { parseWorkspace } = await import('../layout/document');
        await commit(parseWorkspace(JSON.parse(text) as unknown, text.length), true);
        setStatus(ui.status, 'MCP workspace updated', 'info');
      } catch (error) {
        setStatus(
          ui.status,
          error instanceof Error ? error.message : 'Could not apply MCP workspace',
          'error',
        );
      }
    };
    const applyPlayback = async () => {
      try {
        const response = await fetch('/mcp-playback.json');
        if (!response.ok) return;
        const state = (await response.json()) as { running?: boolean };
        playing = state.running !== false;
        ui.playButton.textContent = playing ? 'Pause' : 'Play';
        setStatus(
          ui.status,
          playing ? 'MCP started trains' : 'MCP stopped trains',
          'info',
        );
      } catch {
        // Playback is optional until the MCP server writes the file.
      }
    };
    import.meta.hot.on('mcp-workspace', () => {
      void applyWorkspace();
    });
    import.meta.hot.on('mcp-playback', () => {
      void applyPlayback();
    });
  }
}
