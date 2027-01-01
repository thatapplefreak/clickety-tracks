import {
  closeActiveLoop,
  createEmptyWorkspace,
  deletePiece,
  placePiece,
  replaceLayout,
  setCollectionQuantity,
  toggleSwitch,
  updatePiece,
  upsertCollectionProduct,
} from '../commands/workspace';
import { activeLayout, createWorkspace, replaceActiveLayout } from '../layout/document';
import {
  buildFigureEightLayout,
  buildOvalLayout,
  buildRampDemoLayout,
} from '../layout/samples';
import { rebuildConnections } from '../layout/connections';
import { ghostPose } from './ghost';
import type { Layout, PlacedPiece, WorkspaceDocument } from '../layout/types';
import { downloadWorkspace, readWorkspaceFile } from '../persist/storage';
import { IndexedDbStore } from '../persist/store';
import { placeObject } from '../layout/objects';
import { createTrainsOnLayout, PathHistory } from '../train/follower';
import {
  currentLayout,
  derailMissingPieces,
  saveIfEnabled,
  spawnTrains,
} from './session';
import type { SimEvent } from '../train/events';
import { playbackFrame } from './playback';
import { rerailTrain } from '../train/wreck';
import {
  applyPasteMatches,
  catalogProductRow,
  matchPaste,
  setCatalogQuantity,
} from '../ui/collection-model';
import { drawIssueOverlay } from '../ui/overlay';
import {
  breakdownLines,
  defaultGoals,
  previewSvg,
  runSuggestions,
} from '../ui/suggest-view';
import { validateEditorLayout } from '../ui/validation';
import { wreckAlert } from '../ui/wreck-alerts';
import { bindCanvasInput } from '../ui/canvas-input';
import type { GoalWeights, LayoutSuggestion, UnlockSuggestion } from '../suggest';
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
import { clampTrainSpeed } from '../ui/train-speed';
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
  let lastFrame = performance.now();
  const spawned = spawnTrains(activeLayout(workspace));
  let trains: TrainState[] = spawned.trains.map((item) => ({
    ...item,
    speedMmS: item.speedMmS ?? speedMmS,
    targetSpeedMmS: item.targetSpeedMmS ?? speedMmS,
  }));
  let lastEvents: SimEvent[] = [];
  let productSearch = '';
  let lastWreckAlert = '';
  let suggestGoals: GoalWeights = defaultGoals();
  let suggestionCache: {
    layouts: LayoutSuggestion[];
    unlocks: UnlockSuggestion[];
  } | null = null;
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
      issues: validateEditorLayout(layout(), workspace.collection),
      productSearch,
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
    const issueButton = target.closest<HTMLElement>('[data-issue-piece]');
    if (issueButton?.dataset.issuePiece) {
      selectedId = issueButton.dataset.issuePiece;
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
        trains = rerailSpaced(layout(), trains);
        histories = trains.map((item) => {
          const historyItem = new PathHistory();
          historyItem.seed(layout(), item);
          return historyItem;
        });
        lastWreckAlert = '';
        ui.toast.show('All trains re-railed');
        drawUi();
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
      } else if (action === 'open-collection') {
        ui.collectionDialog.showModal();
        drawUi();
      } else if (action === 'close-collection') {
        ui.collectionDialog.close();
      } else if (action === 'open-suggest') {
        const width =
          ui.suggestDialog.querySelector<HTMLInputElement>('[data-suggest-width]');
        const depth =
          ui.suggestDialog.querySelector<HTMLInputElement>('[data-suggest-depth]');
        if (width) width.value = String(layout().table.widthMm);
        if (depth) depth.value = String(layout().table.depthMm);
        ui.suggestDialog.showModal();
      } else if (action === 'close-suggest') {
        ui.suggestDialog.close();
      } else if (action === 'import-paste') {
        applyPaste();
      } else if (action === 'run-suggest') {
        runSuggestPanel();
      } else if (action === 'load-suggestion') {
        const id = target.closest<HTMLElement>('[data-suggestion]')?.dataset.suggestion;
        await loadSuggestion(id);
      } else if (action === 'add-unlock') {
        const index = Number(
          target.closest<HTMLElement>('[data-unlock]')?.dataset.unlock ?? '-1',
        );
        await addUnlock(index);
      } else if (target.closest('[data-issue-piece]')) {
        const pieceId =
          target.closest<HTMLElement>('[data-issue-piece]')?.dataset.issuePiece;
        if (pieceId) {
          selectedId = pieceId;
          drawUi();
        }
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

  root.addEventListener('input', (event) => {
    const input = event.target as HTMLInputElement;
    if (input.dataset.productSearch !== undefined) {
      productSearch = input.value;
      drawUi();
      return;
    }
    if (input.dataset.goal) {
      const key = input.dataset.goal as keyof GoalWeights;
      suggestGoals = { ...suggestGoals, [key]: Number(input.value) };
    }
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
    if (input instanceof HTMLInputElement && input.dataset.productQty) {
      try {
        history.pushCollection(workspace.collection);
        const row = catalogProductRow(input.dataset.productQty, Number(input.value));
        if (!row) throw new Error('Unknown product');
        const existing = workspace.collection.products.some(
          (product) => product.id === row.id,
        );
        workspace = existing
          ? {
              ...workspace,
              revision: workspace.revision + 1,
              collection: setCatalogQuantity(
                workspace.collection,
                row.id,
                Number(input.value),
              ),
            }
          : upsertCollectionProduct(workspace, row);
        drawUi();
        await persist();
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Invalid quantity';
        setStatus(ui.status, message, 'error');
        ui.toast.show(message, 'error');
      }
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

  bindCanvasInput({
    canvas: ui.canvas,
    scene,
    layout,
    trains: () => trains,
    placingTypeId: () => placingTypeId,
    placingObjectId: () => placingObjectId,
    selectedId: () => selectedId,
    setSelectedId: (id) => {
      selectedId = id;
    },
    selectedPiece,
    placeObjectAt: (x, y) => {
      if (!placingObjectId) return;
      try {
        pushUndo();
        void commit(
          replaceActiveLayout(workspace, placeObject(layout(), placingObjectId, x, y)),
        );
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Could not place object';
        setStatus(ui.status, message, 'error');
        ui.toast.show(message, 'error');
      }
    },
    placeGhost,
    commitGhost: () => {
      void commitGhost();
    },
    rerailAt: (index) => {
      const restored = rerailTrain(layout(), trains[index]!);
      if (!restored) return;
      trains[index] = restored;
      histories[index] = new PathHistory();
      histories[index]!.seed(layout(), restored);
      lastWreckAlert = '';
      drawUi();
    },
    pushUndo,
    toggleSwitch: (pieceId) => {
      void commit(toggleSwitch(workspace, pieceId));
    },
    replacePieces: (pieces) => {
      workspace = replaceActiveLayout(workspace, { ...layout(), pieces });
    },
    commitDrag: () => {
      void commit(
        replaceActiveLayout(workspace, {
          ...layout(),
          connections: rebuildConnections(layout().pieces),
        }),
      );
    },
    commitRotation: (pieceId, rotation) => {
      void commit(updatePiece(workspace, pieceId, { rotation }));
    },
    drawUi,
  });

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

  function applyPaste(): void {
    const report = root.querySelector<HTMLElement>('[data-paste-report]');
    const result = matchPaste(ui.pasteBox.value);
    if (result.matched.length > 0) {
      history.pushCollection(workspace.collection);
      workspace = {
        ...workspace,
        revision: workspace.revision + 1,
        collection: applyPasteMatches(workspace.collection, result.matched, 'add'),
      };
      void persist();
      drawUi();
    }
    if (!report) return;
    report.replaceChildren();
    const matched = document.createElement('p');
    matched.textContent = `Matched ${result.matched.length} line(s).`;
    report.append(matched);
    if (result.unmatched.length === 0) {
      const ok = document.createElement('p');
      ok.textContent = 'Every line matched.';
      report.append(ok);
      return;
    }
    const heading = document.createElement('p');
    heading.textContent = 'Unmatched lines to fix:';
    const list = document.createElement('ul');
    for (const item of result.unmatched) {
      const li = document.createElement('li');
      const hint = item.match.candidates[0]
        ? ` Closest: ${item.match.candidates[0].name}`
        : '';
      li.textContent = `${item.line.raw}.${hint}`;
      list.append(li);
    }
    report.append(heading, list);
  }

  function runSuggestPanel(): void {
    const width = Number(
      ui.suggestDialog.querySelector<HTMLInputElement>('[data-suggest-width]')?.value,
    );
    const depth = Number(
      ui.suggestDialog.querySelector<HTMLInputElement>('[data-suggest-depth]')?.value,
    );
    const table = {
      widthMm: Number.isFinite(width) ? width : layout().table.widthMm,
      depthMm: Number.isFinite(depth) ? depth : layout().table.depthMm,
    };
    ui.suggestResults.replaceChildren();
    const pending = document.createElement('p');
    pending.textContent = 'Finding layouts…';
    ui.suggestResults.append(pending);
    window.setTimeout(() => {
      const result = runSuggestions(workspace.collection, table, suggestGoals);
      const seen = new Set<string>();
      const layouts = result.layouts.filter((item) => {
        if (seen.has(item.name)) return false;
        seen.add(item.name);
        return true;
      });
      suggestionCache = { layouts, unlocks: result.unlocks };
      renderSuggestionResults();
      ui.suggestResults.scrollIntoView({ block: 'nearest' });
    }, 0);
  }

  function renderSuggestionResults(): void {
    ui.suggestResults.replaceChildren();
    if (!suggestionCache || suggestionCache.layouts.length === 0) {
      const empty = document.createElement('p');
      empty.textContent = 'No closed layout fits this collection and table.';
      ui.suggestResults.append(empty);
    }
    for (const suggestion of suggestionCache?.layouts ?? []) {
      ui.suggestResults.append(suggestionCard(suggestion, 'load-suggestion'));
    }
    const heading = document.createElement('h3');
    heading.textContent = 'Pieces to add';
    ui.suggestResults.append(heading);
    if ((suggestionCache?.unlocks.length ?? 0) === 0) {
      const none = document.createElement('p');
      none.className = 'muted';
      none.textContent = 'No extra pieces would unlock a better layout for this table.';
      ui.suggestResults.append(none);
    }
    suggestionCache?.unlocks.forEach((unlock, index) => {
      const card = suggestionCard(unlock.preview, 'add-unlock');
      card.dataset.unlock = String(index);
      const reason = document.createElement('p');
      reason.textContent = `${unlock.reason} Add ${unlock.add
        .map((item) => `${item.quantity} ${item.typeId}`)
        .join(', ')}.`;
      card.prepend(reason);
      ui.suggestResults.append(card);
    });
  }

  function suggestionCard(suggestion: LayoutSuggestion, action: string): HTMLElement {
    const card = document.createElement('article');
    card.className = 'suggest-card';
    card.dataset.suggestion = suggestion.id;
    const title = document.createElement('strong');
    title.textContent = `${suggestion.name} · ${suggestion.score.toFixed(2)}`;
    const preview = document.createElement('div');
    preview.className = 'suggest-preview';
    preview.innerHTML = previewSvg(suggestion.layout);
    const scores = document.createElement('p');
    scores.className = 'muted';
    scores.textContent = breakdownLines(suggestion.breakdown).join(' · ');
    const load = document.createElement('button');
    load.type = 'button';
    load.dataset.action = action;
    load.textContent =
      action === 'add-unlock' ? 'Add pieces and load' : 'Load into editor';
    card.append(title, preview, scores, load);
    return card;
  }

  async function loadSuggestion(id: string | undefined): Promise<void> {
    const suggestion = suggestionCache?.layouts.find((item) => item.id === id);
    if (!suggestion) return;
    const ok = await ui.confirm(
      'Load suggestion',
      `Replace the current layout with ${suggestion.name}?`,
      'Load',
    );
    if (!ok) return;
    pushUndo();
    await commit(
      replaceLayout(workspace, {
        ...suggestion.layout,
        id: layout().id,
        name: suggestion.name,
      }),
      true,
    );
    ui.suggestDialog.close();
  }

  async function addUnlock(index: number): Promise<void> {
    const unlock = suggestionCache?.unlocks[index];
    if (!unlock) return;
    history.pushCollection(workspace.collection);
    let collection = workspace.collection;
    for (const add of unlock.add) {
      const owned = collection.products
        .filter((product) => product.typeId === add.typeId)
        .reduce((sum, product) => sum + product.quantity, 0);
      workspace = setCollectionQuantity(workspace, add.typeId, owned + add.quantity);
      collection = workspace.collection;
    }
    await persist();
    const ok = await ui.confirm(
      'Load unlock layout',
      'Those pieces are now in your collection. Load the layout they unlock?',
      'Load',
    );
    if (!ok) {
      drawUi();
      return;
    }
    pushUndo();
    await commit(
      replaceLayout(workspace, {
        ...unlock.preview.layout,
        id: layout().id,
        name: unlock.preview.name,
      }),
      true,
    );
    ui.suggestDialog.close();
  }

  function rerailSpaced(current: Layout, live: TrainState[]): TrainState[] {
    const placed = createTrainsOnLayout(current);
    return live.map((train, index) => {
      const next = placed[index] ?? placed[0];
      if (!next) return train;
      const restored: TrainState = {
        ...next,
        id: train.id,
        cars: train.cars,
        direction: train.direction,
        motion: 'running',
      };
      const speed = train.speedMmS ?? next.speedMmS;
      const target = train.targetSpeedMmS ?? next.targetSpeedMmS;
      if (speed !== undefined) restored.speedMmS = speed;
      if (target !== undefined) restored.targetSpeedMmS = target;
      return restored;
    });
  }

  function placeGhost(world: { x: number; y: number }): void {
    if (!placingTypeId) {
      ghost = null;
      snapOk = false;
      return;
    }
    const next = ghostPose(layout(), placingTypeId, world, ghost);
    ghost = next.ghost;
    snapOk = next.snapOk;
    if (next.overlap) setStatus(ui.status, next.overlap, 'error');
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
    const alert = wreckAlert(lastEvents);
    if (alert && alert !== lastWreckAlert) {
      lastWreckAlert = alert;
      ui.toast.show(alert, 'warn', 6000);
      setStatus(ui.status, alert, 'warn');
      drawUi();
    }
    if (!alert) lastWreckAlert = '';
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
    else {
      scene.render(layout(), selectedId, ghost, snapOk, drawn);
      drawIssueOverlay(
        ui.overlay,
        scene,
        ui.canvas,
        validateEditorLayout(layout(), workspace.collection),
      );
    }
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
