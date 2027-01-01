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
import { activeLayout, createWorkspace, replaceActiveLayout } from '../layout/document';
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
import { PathHistory } from '../train/follower';
import {
  currentLayout,
  derailMissingPieces,
  saveIfEnabled,
  spawnTrains,
} from './session';
import { resetTrains } from '../train/sim';
import type { SimEvent } from '../train/events';
import { playbackFrame } from './playback';
import { hitWreck, rerailTrain } from '../train/wreck';
import { isTypingTarget } from './dom';
import { TrackScene } from './scene';
import { TrackScene3D } from './scene3d';
import type { TrainState } from '../layout/types';
import { EditorHistory } from '../ui/history';
import {
  addLayout,
  deleteLayout,
  duplicateLayout,
  renameLayout,
  setTableSize,
} from '../ui/layout-ops';
import { addTrain, removeTrain, setTrainDirection, setTrainSpeed } from '../train/roster';
import { loadPrefs, savePrefs, type UiPrefs } from '../ui/prefs';
import { applyTheme } from '../ui/theme';
import { isRedoShortcut, isUndoShortcut } from '../ui/shortcuts';
import { pinchRotateDelta, pinchSample, pinchZoomFactor } from '../ui/gestures';
import { clampTrainSpeed, snapRotation } from '../ui/train-speed';
import { mountShell, setStatus, type ShellState } from '../ui/shell';
import type { PieceCategory } from '../catalog/types';

const ROTATE_STEP = Math.PI / 4;
const TRAIN_COLORS = [0x3d6ea8, 0x3d8a5a, 0xb08a3c, 0x6b5b4b, 0xa15c38, 0x3d6b62];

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
  let prefs: UiPrefs = loadPrefs();
  applyTheme(prefs.theme, prefs.reducedMotion);
  let view3d = false;
  let placingObjectId: string | null = null;
  const history = new EditorHistory();
  let selectedId: string | null = activeLayout(workspace).pieces[0]?.id ?? null;
  let placingTypeId: string | null = null;
  let ghost: PlacedPiece | null = null;
  let snapOk = false;
  let playing = true;
  let speedMmS = 90;
  let dragging: { id: string; dx: number; dy: number } | null = null;
  let panning: { x: number; y: number } | null = null;
  const pointers = new Map<number, { x: number; y: number }>();
  let pinch: { distance: number; angle: number } | null = null;
  let pinchRotated = false;
  let lastFrame = performance.now();
  const spawned = spawnTrains(activeLayout(workspace));
  let trains: TrainState[] = spawned.trains.map((item) => ({
    ...item,
    speedMmS: item.speedMmS ?? speedMmS,
    targetSpeedMmS: item.targetSpeedMmS ?? speedMmS,
  }));
  let lastEvents: SimEvent[] = [];
  let histories: PathHistory[] = spawned.histories;
  if (warning) {
    setStatus(ui.status, warning, 'error');
    ui.toast.show(warning, 'error', 8000);
  }

  function layout(): Layout {
    return currentLayout(workspace);
  }

  function persistPrefs(): void {
    savePrefs(prefs);
    applyTheme(prefs.theme, prefs.reducedMotion);
  }

  function pushUndo(): void {
    history.pushLayout(layout());
  }

  async function applyUndo(): Promise<void> {
    const next = history.undo(workspace);
    if (!next) return;
    workspace = next;
    refreshTrain();
    drawUi();
    await persist();
  }

  async function applyRedo(): Promise<void> {
    const next = history.redo(workspace);
    if (!next) return;
    workspace = next;
    refreshTrain();
    drawUi();
    await persist();
  }

  let savesEnabled = loaded.status !== 'corrupt';

  async function persist(): Promise<void> {
    await saveIfEnabled(store, workspace, savesEnabled);
  }

  function refreshTrain(): void {
    const previous = new Map(trains.map((item) => [item.id, item]));
    const spawned = spawnTrains(layout());
    trains = spawned.trains.map((item) => {
      const prior = previous.get(item.id);
      return {
        ...item,
        speedMmS: prior?.speedMmS ?? item.speedMmS ?? speedMmS,
        targetSpeedMmS: prior?.targetSpeedMmS ?? item.targetSpeedMmS ?? speedMmS,
        direction: prior?.direction ?? item.direction,
      };
    });
    histories = spawned.histories;
  }

  function selectedPiece(): PlacedPiece | null {
    return layout().pieces.find((piece) => piece.id === selectedId) ?? null;
  }

  function shellState(): ShellState {
    return {
      workspace,
      layout: layout(),
      selected: selectedPiece(),
      placingTypeId,
      placingObjectId,
      view3d,
      playing,
      speedMmS,
      trains,
      palette: ui.getPaletteQuery(),
      prefs,
      canUndo: history.canUndo,
      canRedo: history.canRedo,
    };
  }

  function drawUi(): void {
    ui.render(shellState());
  }

  async function commit(next: WorkspaceDocument, refit = false): Promise<void> {
    workspace = next;
    selectedId = layout().pieces.some((piece) => piece.id === selectedId)
      ? selectedId
      : (layout().pieces[0]?.id ?? null);
    if (refit || trains.length === 0) {
      refreshTrain();
    } else {
      trains = derailMissingPieces(layout(), trains, histories);
    }
    drawUi();
    await persist();
    if (refit) scene.fitLayout(layout());
  }

  function setView(next3d: boolean): void {
    view3d = next3d;
    drawUi();
    requestAnimationFrame(() => {
      if (view3d) scene3d.resize();
      else scene.resize();
    });
  }

  async function loadSample(builder: () => Layout, label: string): Promise<void> {
    const ok = await ui.confirm(
      'Replace layout',
      `Replace the current layout with the ${label} sample?`,
      'Replace',
    );
    if (!ok) return;
    pushUndo();
    await commit(replaceLayout(workspace, builder()), true);
  }

  root.addEventListener('click', async (event) => {
    const target = event.target as HTMLElement;
    const category =
      target.closest<HTMLButtonElement>('[data-category]')?.dataset.category;
    if (category) {
      ui.setPaletteQuery({ category: category as PieceCategory | 'all' });
      drawUi();
      return;
    }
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
      drawUi();
      return;
    }
    const action = target.closest<HTMLButtonElement>('[data-action]')?.dataset.action;
    if (!action) return;
    try {
      if (action === 'oval') await loadSample(buildOvalLayout, 'oval');
      else if (action === 'figure8') await loadSample(buildFigureEightLayout, 'figure-8');
      else if (action === 'ramp') await loadSample(buildRampDemoLayout, 'ramp');
      else if (action === 'add-layout') {
        pushUndo();
        await commit(addLayout(workspace), true);
      } else if (action === 'dup-layout') {
        pushUndo();
        await commit(duplicateLayout(workspace, layout().id), true);
      } else if (action === 'rename-layout') {
        const name = await ui.prompt('Rename layout', 'Name', layout().name);
        if (name === null) return;
        pushUndo();
        await commit(renameLayout(workspace, layout().id, name));
      } else if (action === 'delete-layout') {
        const ok = await ui.confirm(
          'Delete layout',
          'Delete the current layout?',
          'Delete',
        );
        if (!ok) return;
        pushUndo();
        await commit(deleteLayout(workspace, layout().id), true);
      } else if (action === 'new') {
        const ok = await ui.confirm('Clear table', 'Clear the current layout?', 'Clear');
        if (!ok) return;
        placingTypeId = null;
        placingObjectId = null;
        ghost = null;
        setStatus(ui.status, '');
        pushUndo();
        await commit(
          replaceLayout(workspace, {
            ...layout(),
            pieces: [],
            connections: [],
            objects: [],
          }),
          true,
        );
      } else if (action === 'close') {
        pushUndo();
        await commit(closeActiveLoop(workspace));
      } else if (action === 'undo') {
        await applyUndo();
      } else if (action === 'redo') {
        await applyRedo();
      } else if (action === 'export') {
        downloadWorkspace(workspace);
        ui.toast.show('Exported workspace JSON');
      } else if (action === 'import') {
        ui.fileInput.click();
      } else if (action === 'reload-mcp') {
        await reloadMcpFile();
      } else if (action === 'view3d') {
        setView(true);
      } else if (action === 'view2d') {
        setView(false);
      } else if (action === 'play') {
        playing = !playing;
        drawUi();
      } else if (action === 'rerail') {
        trains = resetTrains(layout(), trains);
        histories = trains.map((item) => {
          const historyItem = new PathHistory();
          historyItem.seed(layout(), item);
          return historyItem;
        });
        ui.toast.show('Trains re-railed');
      } else if (action === 'add-train') {
        pushUndo();
        const added = addTrain(layout(), trains, { speedMmS });
        trains = added.trains;
        histories = trains.map((item) => {
          const historyItem = new PathHistory();
          historyItem.seed(added.layout, item);
          return historyItem;
        });
        await commit(replaceActiveLayout(workspace, added.layout));
      } else if (action === 'remove-train') {
        const trainId =
          target.closest<HTMLElement>('[data-train]')?.dataset.train ??
          layout().trains[layout().trains.length - 1]?.id;
        if (!trainId) return;
        pushUndo();
        const removed = removeTrain(layout(), trains, trainId);
        trains = removed.trains;
        histories = trains.map((item) => {
          const historyItem = new PathHistory();
          historyItem.seed(removed.layout, item);
          return historyItem;
        });
        await commit(replaceActiveLayout(workspace, removed.layout));
      } else if (action === 'reverse-train') {
        const trainId = target.closest<HTMLElement>('[data-train]')?.dataset.train;
        if (!trainId) return;
        const live = trains.find((item) => item.id === trainId);
        trains = setTrainDirection(trains, trainId, live?.direction === -1 ? 1 : -1);
        drawUi();
      } else if (action === 'dismiss-onboarding') {
        prefs = { ...prefs, dismissedOnboarding: true };
        persistPrefs();
        drawUi();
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
        const piece = selectedPiece();
        if (!piece?.geometry.switchable) {
          ui.toast.show('Select a switch to toggle it', 'warn');
          return;
        }
        pushUndo();
        await commit(toggleSwitch(workspace, selectedId));
      } else if (action === 'apply-table') {
        const width = Number(
          root.querySelector<HTMLInputElement>('[data-table-width]')?.value,
        );
        const depth = Number(
          root.querySelector<HTMLInputElement>('[data-table-depth]')?.value,
        );
        pushUndo();
        await commit(setTableSize(workspace, width, depth), true);
      } else if (action === 'toggle-left') {
        prefs = { ...prefs, leftOpen: !prefs.leftOpen };
        persistPrefs();
        drawUi();
        scene.resize();
        scene3d.resize();
      } else if (action === 'toggle-right') {
        prefs = { ...prefs, rightOpen: !prefs.rightOpen };
        persistPrefs();
        drawUi();
        scene.resize();
        scene3d.resize();
      } else if (action === 'help') {
        root.querySelector<HTMLDialogElement>('[data-help]')?.showModal();
      } else if (action === 'close-help') {
        root.querySelector<HTMLDialogElement>('[data-help]')?.close();
      } else if (action === 'settings') {
        root.querySelector<HTMLDialogElement>('[data-settings]')?.showModal();
      } else if (action === 'close-settings') {
        root.querySelector<HTMLDialogElement>('[data-settings]')?.close();
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Something went wrong';
      setStatus(ui.status, message, 'error');
      ui.toast.show(message, 'error');
    }
  });

  ui.layoutSelect.addEventListener('change', async () => {
    workspace = { ...workspace, activeLayoutId: ui.layoutSelect.value };
    refreshTrain();
    drawUi();
    scene.fitLayout(layout());
    await persist();
  });

  ui.searchInput.addEventListener('input', () => {
    ui.setPaletteQuery({ search: ui.searchInput.value });
    drawUi();
  });

  root.addEventListener('change', async (event) => {
    const input = event.target as HTMLInputElement | HTMLSelectElement;
    if (input instanceof HTMLInputElement && input.dataset.ownedOnly !== undefined) {
      ui.setPaletteQuery({ ownedOnly: input.checked });
      drawUi();
      return;
    }
    if (input.dataset.theme !== undefined) {
      prefs = { ...prefs, theme: input.value === 'dusk' ? 'dusk' : 'warm' };
      persistPrefs();
      return;
    }
    if (input instanceof HTMLInputElement && input.dataset.reducedMotion !== undefined) {
      prefs = { ...prefs, reducedMotion: input.checked };
      persistPrefs();
      return;
    }
    if (input instanceof HTMLInputElement && input.dataset.showHints !== undefined) {
      prefs = { ...prefs, showHints: input.checked };
      persistPrefs();
      drawUi();
      return;
    }
    if (!(input instanceof HTMLInputElement) || !input.dataset.qty) return;
    try {
      history.pushCollection(workspace.collection);
      workspace = setCollectionQuantity(
        workspace,
        input.dataset.qty,
        Number(input.value),
      );
      drawUi();
      await persist();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Invalid quantity';
      setStatus(ui.status, message, 'error');
      ui.toast.show(message, 'error');
    }
  });

  ui.fileInput.addEventListener('change', async () => {
    const file = ui.fileInput.files?.[0];
    if (!file) return;
    const ok = await ui.confirm(
      'Import workspace',
      'Import this file and replace the current workspace?',
      'Import',
    );
    ui.fileInput.value = '';
    if (!ok) return;
    try {
      pushUndo();
      await commit(await readWorkspaceFile(file), true);
      savesEnabled = true;
      setStatus(ui.status, 'Imported workspace', 'info');
      ui.toast.show('Imported workspace');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Import failed';
      setStatus(ui.status, message, 'error');
      ui.toast.show(message, 'error');
    }
  });

  ui.speedInput.addEventListener('input', () => {
    speedMmS = clampTrainSpeed(Number(ui.speedInput.value));
    for (const train of trains) {
      trains = setTrainSpeed(trains, train.id, speedMmS);
    }
  });

  root.addEventListener('input', (event) => {
    const input = event.target as HTMLInputElement;
    if (!input.dataset.trainSpeed) return;
    const speed = clampTrainSpeed(Number(input.value));
    trains = setTrainSpeed(trains, input.dataset.trainSpeed, speed);
  });

  function canvasPoint(event: PointerEvent): { x: number; y: number } {
    return { x: event.clientX, y: event.clientY };
  }

  ui.canvas.addEventListener('pointerdown', (event) => {
    ui.canvas.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, canvasPoint(event));
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const sample = pinchSample(a!, b!);
      pinch = { distance: sample.distance, angle: sample.angle };
      dragging = null;
      panning = null;
      return;
    }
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
        const message = error instanceof Error ? error.message : 'Could not place object';
        setStatus(ui.status, message, 'error');
        ui.toast.show(message, 'error');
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
      if (hit.geometry.switchable && event.detail >= 2) {
        pushUndo();
        void commit(toggleSwitch(workspace, hit.id));
        return;
      }
      pushUndo();
      dragging = { id: hit.id, dx: hit.x - world.x, dy: hit.y - world.y };
      drawUi();
    } else {
      selectedId = null;
      panning = { x: event.clientX, y: event.clientY };
      drawUi();
    }
  });

  ui.canvas.addEventListener('pointermove', (event) => {
    if (pointers.has(event.pointerId)) pointers.set(event.pointerId, canvasPoint(event));
    if (pointers.size === 2 && pinch) {
      const [a, b] = [...pointers.values()];
      const sample = pinchSample(a!, b!);
      scene.zoomAt(
        sample.midX,
        sample.midY,
        pinchZoomFactor(pinch.distance, sample.distance),
      );
      const turn = pinchRotateDelta(pinch.angle, sample.angle);
      if (selectedId && Math.abs(turn) > 0.02) {
        const piece = selectedPiece();
        if (piece) {
          if (!pinchRotated) pushUndo();
          pinchRotated = true;
          workspace = replaceActiveLayout(workspace, {
            ...layout(),
            pieces: layout().pieces.map((item) =>
              item.id === selectedId ? { ...item, rotation: item.rotation + turn } : item,
            ),
          });
        }
      }
      pinch = { distance: sample.distance, angle: sample.angle };
      return;
    }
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

  function endPointer(event: PointerEvent): void {
    pointers.delete(event.pointerId);
    if (pointers.size < 2) pinch = null;
    if (pinchRotated && selectedId) {
      const piece = selectedPiece();
      if (piece) {
        void commit(
          updatePiece(workspace, selectedId, { rotation: snapRotation(piece.rotation) }),
        );
      }
      pinchRotated = false;
    }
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
  }

  ui.canvas.addEventListener('pointerup', endPointer);
  ui.canvas.addEventListener('pointercancel', endPointer);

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
    if (event.key === '?' || (event.shiftKey && event.key === '/')) {
      if (!isTypingTarget(event.target)) {
        event.preventDefault();
        root.querySelector<HTMLDialogElement>('[data-help]')?.showModal();
      }
      return;
    }
    if (isTypingTarget(event.target)) return;
    if (event.key === ' ' || event.code === 'Space') {
      event.preventDefault();
      playing = !playing;
      drawUi();
    } else if (event.key === '1') {
      setView(false);
    } else if (event.key === '2') {
      setView(true);
    } else if ((event.key === 't' || event.key === 'T') && selectedId) {
      const piece = selectedPiece();
      if (piece?.geometry.switchable) {
        pushUndo();
        void commit(toggleSwitch(workspace, selectedId));
      }
    } else if ((event.key === 'r' || event.key === 'R') && selectedId) {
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
      placingObjectId = null;
      ghost = null;
      drawUi();
    } else if (isRedoShortcut(event)) {
      event.preventDefault();
      void applyRedo();
    } else if (isUndoShortcut(event)) {
      event.preventDefault();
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
        const message =
          'No MCP workspace at /mcp-workspace.json. Export from MCP and use Import JSON.';
        setStatus(ui.status, message, 'error');
        ui.toast.show(message, 'error');
        return;
      }
      const ok = await ui.confirm(
        'Load MCP file',
        'Load the MCP workspace file and replace the current workspace?',
        'Load',
      );
      if (!ok) return;
      const text = await response.text();
      const { parseWorkspace } = await import('../layout/document');
      pushUndo();
      await commit(parseWorkspace(JSON.parse(text) as unknown, text.length), true);
      setStatus(ui.status, 'Loaded MCP workspace', 'info');
      ui.toast.show('Loaded MCP workspace');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not load MCP file';
      setStatus(ui.status, message, 'error');
      ui.toast.show(message, 'error');
    }
  }

  function frame(now: number): void {
    const dt = Math.min(0.05, (now - lastFrame) / 1000);
    lastFrame = now;
    if (playing) {
      const stepped = playbackFrame(workspace, layout(), trains, histories, speedMmS, dt);
      trains = stepped.trains;
      lastEvents = stepped.events;
      workspace = stepped.workspace;
    }
    void lastEvents;
    const drawn = trains.map((item, index) => {
      const entry: {
        train: TrainState;
        history?: PathHistory;
        color: number;
      } = {
        train: item,
        color: TRAIN_COLORS[index % TRAIN_COLORS.length]!,
      };
      const historyItem = histories[index];
      if (historyItem) entry.history = historyItem;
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
        drawUi();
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
