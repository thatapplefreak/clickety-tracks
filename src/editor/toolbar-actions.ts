// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { replaceLayout, toggleSwitch, updatePiece } from '../commands/workspace';
import { replaceActiveLayout } from '../layout/document';
import {
  buildBridgeLayout,
  buildFigureEightLayout,
  buildOvalLayout,
  buildOverUnderLayout,
  buildRampDemoLayout,
  buildTunnelLayout,
} from '../layout/samples';
import { downloadWorkspace } from '../persist/storage';
import { PathHistory } from '../train/follower';
import {
  addLayout,
  deleteLayout,
  duplicateLayout,
  renameLayout,
  setTableSize,
} from '../ui/layout-ops';
import { addTrain, removeTrain, setTrainDirection } from '../train/roster';
import { focusOrigin, openModal } from '../ui/dialogs';
import { togglePanel, visiblePanels } from '../ui/prefs';
import { SHOW_SHORTFALL_ACTION, revealShortfallGroup } from '../ui/shortfall';
import { isNarrow, setStatus } from '../ui/shell';
import type { PieceCategory } from '../catalog/types';
import {
  deleteSelectedObject,
  duplicateSelectedObject,
  rotateSelectedObject,
} from './objects';
import { toggleBridgeAt } from './bridge';
import { runSawmillAt, workPieceAt } from './sawmill';
import { toggleSignalAt } from './signal';
import { openTrainBuilder } from './train-builder';
import { ROTATE_STEP } from './rotate';
import type { EditorRuntime } from './runtime';
import { deleteSelectedPieces, duplicateSelectedPieces } from './selection';

/** Runs one toolbar action; `target` is the element that was clicked. */
type ToolbarAction = (app: EditorRuntime, target: HTMLElement) => void | Promise<void>;

/**
 * Handles clicks on the palette and issue list: category tabs, piece and
 * object buttons, and issue rows. Returns true when the click was one of them.
 */
export function handlePaletteClick(app: EditorRuntime, target: HTMLElement): boolean {
  return (
    selectCategory(app, target) ||
    togglePlacingPiece(app, target) ||
    togglePlacingObject(app, target) ||
    selectIssuePiece(app, target)
  );
}

function selectCategory(app: EditorRuntime, target: HTMLElement): boolean {
  const category = target.closest<HTMLButtonElement>('[data-category]')?.dataset.category;
  if (!category) return false;
  app.ui.setPaletteQuery({ category: category as PieceCategory | 'all' });
  app.drawUi();
  return true;
}

function togglePlacingPiece(app: EditorRuntime, target: HTMLElement): boolean {
  const typeButton = target.closest<HTMLButtonElement>('[data-type]');
  if (!typeButton) return false;
  if (typeButton.dataset.type === app.placingTypeId) {
    app.stopPlacing();
    return true;
  }
  app.placingTypeId = typeButton.dataset.type ?? null;
  app.placingObjectId = null;
  app.ghost = null;
  app.drawUi();
  return true;
}

function togglePlacingObject(app: EditorRuntime, target: HTMLElement): boolean {
  const objectButton = target.closest<HTMLButtonElement>('[data-object]');
  if (!objectButton) return false;
  if (objectButton.dataset.object === app.placingObjectId) {
    app.stopPlacing();
    return true;
  }
  app.placingObjectId = objectButton.dataset.object ?? null;
  app.placingTypeId = null;
  app.ghost = null;
  app.drawUi();
  return true;
}

function selectIssuePiece(app: EditorRuntime, target: HTMLElement): boolean {
  const issueButton = target.closest<HTMLElement>('[data-issue-piece]');
  if (!issueButton?.dataset.issuePiece) return false;
  app.selectedId = issueButton.dataset.issuePiece;
  app.drawUi();
  return true;
}

/**
 * Runs the `data-action` handler named `action`, if there is one. Errors are
 * left for the caller to report.
 */
export function runToolbarAction(
  app: EditorRuntime,
  action: string,
  target: HTMLElement,
): void | Promise<void> {
  return TOOLBAR_ACTIONS.get(action)?.(app, target);
}

// --- Placing and samples ---

function donePlacing(app: EditorRuntime): void {
  app.stopPlacing();
  // The button is hidden now, so keyboard focus moves to the table.
  (app.view3d ? app.ui.canvas3d : app.ui.canvas).focus();
}

/** Resets the Pieces search, category and Owned only filter. */
function clearPaletteFilters(app: EditorRuntime): void {
  app.ui.setPaletteQuery({ search: '', category: 'all', ownedOnly: false });
  app.ui.searchInput.value = '';
  app.drawUi();
  // The button is gone now, so keyboard focus goes back to the search box.
  app.ui.searchInput.focus();
}

async function openReadyLayoutsAction(app: EditorRuntime): Promise<void> {
  const { openReadyLayouts } = await import('./ready-layouts');
  openReadyLayouts(app);
}

async function openAgent(app: EditorRuntime): Promise<void> {
  // Taken before Settings closes, so closing Use with AI goes back to Settings' opener.
  const opener = focusOrigin();
  app.root.querySelector<HTMLDialogElement>('[data-settings]')?.close();
  const { openAgentDialog } = await import('../agent/dialog');
  openAgentDialog(app, opener);
}

// --- Layouts ---

async function addLayoutAction(app: EditorRuntime): Promise<void> {
  app.pushUndo();
  await app.commit(addLayout(app.workspace), true);
}

async function duplicateLayoutAction(app: EditorRuntime): Promise<void> {
  app.pushUndo();
  await app.commit(duplicateLayout(app.workspace, app.layout().id), true);
}

async function renameLayoutAction(app: EditorRuntime): Promise<void> {
  const name = await app.ui.prompt('Rename layout', 'Name', app.layout().name);
  if (name === null) return;
  app.pushUndo();
  await app.commit(renameLayout(app.workspace, app.layout().id, name));
}

async function deleteLayoutAction(app: EditorRuntime): Promise<void> {
  const ok = await app.ui.confirm(
    'Delete layout',
    'Delete the current layout?',
    'Delete',
  );
  if (!ok) return;
  app.pushUndo();
  await app.commit(deleteLayout(app.workspace, app.layout().id), true);
}

async function clearTable(app: EditorRuntime): Promise<void> {
  const ok = await app.ui.confirm('Clear table', 'Clear the current layout?', 'Clear');
  if (!ok) return;
  app.placingTypeId = null;
  app.placingObjectId = null;
  app.ghost = null;
  setStatus(app.ui.status, '');
  app.pushUndo();
  await app.commit(
    replaceLayout(app.workspace, {
      ...app.layout(),
      pieces: [],
      connections: [],
      objects: [],
    }),
    true,
  );
}

function exportWorkspace(app: EditorRuntime): void {
  downloadWorkspace(app.workspace);
  app.ui.toast.show('Exported workspace JSON');
}

// --- Trains ---

function togglePlay(app: EditorRuntime): void {
  app.playing = !app.playing;
  app.drawUi();
}

function rerailAllTrains(app: EditorRuntime): void {
  app.rerailAll();
  app.ui.toast.show('All trains re-railed');
}

async function addTrainAction(app: EditorRuntime): Promise<void> {
  app.pushUndo();
  const added = addTrain(app.layout(), app.trains, {
    speedMmS: app.speedMmS,
    name: nextTrainName(app.layout().trains.map((item) => item.name)),
  });
  app.trains = added.trains;
  app.histories = app.trains.map((item) => {
    const historyItem = new PathHistory();
    historyItem.seed(added.layout, item);
    return historyItem;
  });
  await app.commit(replaceActiveLayout(app.workspace, added.layout));
}

async function removeTrainAction(app: EditorRuntime, target: HTMLElement): Promise<void> {
  const trainId =
    target.closest<HTMLElement>('[data-train]')?.dataset.train ??
    app.layout().trains[app.layout().trains.length - 1]?.id;
  if (!trainId) return;
  app.pushUndo();
  const removed = removeTrain(app.layout(), app.trains, trainId);
  app.trains = removed.trains;
  app.histories = app.trains.map((item) => {
    const historyItem = new PathHistory();
    historyItem.seed(removed.layout, item);
    return historyItem;
  });
  await app.commit(replaceActiveLayout(app.workspace, removed.layout));
}

function reverseTrain(app: EditorRuntime, target: HTMLElement): void {
  const trainId = target.closest<HTMLElement>('[data-train]')?.dataset.train;
  if (!trainId) return;
  const live = app.trains.find((item) => item.id === trainId);
  app.trains = setTrainDirection(app.trains, trainId, live?.direction === -1 ? 1 : -1);
  app.drawUi();
}

// --- Selection ---

async function rotateSelection(app: EditorRuntime): Promise<void> {
  if (!app.selectedId) return;
  if (rotateSelectedObject(app, ROTATE_STEP)) return;
  app.pushUndo();
  const piece = app.layout().pieces.find((item) => item.id === app.selectedId)!;
  await app.commit(
    updatePiece(app.workspace, app.selectedId, {
      rotation: piece.rotation + ROTATE_STEP,
    }),
  );
}

async function reverseSelectedPiece(app: EditorRuntime): Promise<void> {
  if (!app.selectedId) return;
  app.pushUndo();
  const piece = app.layout().pieces.find((item) => item.id === app.selectedId)!;
  await app.commit(
    updatePiece(app.workspace, app.selectedId, {
      rotation: piece.rotation + Math.PI,
    }),
  );
}

function deleteSelection(app: EditorRuntime): void {
  if (!app.selectedId) return;
  if (!deleteSelectedPieces(app)) deleteSelectedObject(app);
}

async function toggleSelectedSwitch(app: EditorRuntime): Promise<void> {
  if (!app.selectedId) return;
  if (workPieceAt(app, app.selectedId)) return;
  const piece = app.selectedPiece();
  if (!piece?.geometry.switchable) {
    app.ui.toast.show('Select a switch to toggle it', 'warn');
    return;
  }
  app.pushUndo();
  await app.commit(toggleSwitch(app.workspace, app.selectedId));
}

// --- Table and panels ---

async function applyTableSize(app: EditorRuntime): Promise<void> {
  const width = Number(
    app.root.querySelector<HTMLInputElement>('[data-table-width]')?.value,
  );
  const depth = Number(
    app.root.querySelector<HTMLInputElement>('[data-table-depth]')?.value,
  );
  app.pushUndo();
  await app.commit(setTableSize(app.workspace, width, depth), true);
}

function toggleSidePanel(app: EditorRuntime, side: 'left' | 'right'): void {
  app.prefs = togglePanel(app.prefs, side, isNarrow());
  app.persistPrefs();
  app.drawUi();
  app.scene.resize();
  app.scene3d?.resize();
}

/** The shortfall badge: open Inspect, then open and show "Not enough owned". */
function showShortfall(app: EditorRuntime): void {
  if (!visiblePanels(app.prefs, isNarrow()).right) toggleSidePanel(app, 'right');
  else app.drawUi();
  // Wait a frame so the panel has its size before scrolling inside it.
  requestAnimationFrame(() => revealShortfallGroup(app.root, !app.prefs.reducedMotion));
}

function openCollection(app: EditorRuntime): void {
  openModal(app.ui.collectionDialog);
  app.drawUi();
}

function dialog(app: EditorRuntime, selector: string): HTMLDialogElement | null {
  return app.root.querySelector<HTMLDialogElement>(selector);
}

function openDialog(app: EditorRuntime, selector: string): void {
  const node = dialog(app, selector);
  if (node) openModal(node);
}

/** Every `data-action` handler, in the order the toolbar has always checked them. */
const TOOLBAR_ACTIONS: ReadonlyMap<string, ToolbarAction> = new Map<
  string,
  ToolbarAction
>([
  ['done-placing', donePlacing],
  ['clear-palette-filters', clearPaletteFilters],
  ['oval', (app) => app.loadSample(buildOvalLayout, 'oval')],
  ['figure8', (app) => app.loadSample(buildFigureEightLayout, 'figure-8')],
  ['ramp', (app) => app.loadSample(buildRampDemoLayout, 'ramp')],
  ['bridge', (app) => app.loadSample(buildBridgeLayout, 'ramp to bridge')],
  ['overunder', (app) => app.loadSample(buildOverUnderLayout, 'over and under')],
  ['tunnel', (app) => app.loadSample(buildTunnelLayout, 'tunnel under bridge')],
  ['open-ready-layouts', openReadyLayoutsAction],
  ['open-agent', openAgent],
  ['add-layout', addLayoutAction],
  ['dup-layout', duplicateLayoutAction],
  ['rename-layout', renameLayoutAction],
  ['delete-layout', deleteLayoutAction],
  ['new', clearTable],
  ['undo', (app) => app.applyUndo()],
  ['redo', (app) => app.applyRedo()],
  ['export', exportWorkspace],
  ['import', (app) => app.ui.fileInput.click()],
  ['reload-mcp', (app) => app.reloadMcpFile()],
  ['view3d', (app) => app.setView(true)],
  ['view2d', (app) => app.setView(false)],
  [
    'toggle-switch-directions',
    (app) => app.setSwitchDirections(!app.prefs.showSwitchDirections),
  ],
  ['play', togglePlay],
  ['rerail', rerailAllTrains],
  ['add-train', addTrainAction],
  ['open-train-builder', openTrainBuilder],
  ['remove-train', removeTrainAction],
  ['reverse-train', reverseTrain],
  ['dismiss-onboarding', (app) => app.dismissWelcome()],
  [
    'show-welcome',
    (app) => {
      dialog(app, '[data-settings]')?.close();
      app.showWelcome();
    },
  ],
  ['duplicate-object', (app) => duplicateSelectedObject(app)],
  ['duplicate-piece', (app) => duplicateSelectedPieces(app)],
  ['rotate', rotateSelection],
  ['reverse', reverseSelectedPiece],
  ['flip', (app) => app.flipSelected()],
  ['delete', deleteSelection],
  ['toggle-switch', toggleSelectedSwitch],
  ['toggle-bridge', (app) => toggleBridgeAt(app, app.selectedId)],
  ['toggle-signal', (app) => toggleSignalAt(app, app.selectedId)],
  ['tip-log', (app) => runSawmillAt(app, app.selectedId)],
  ['apply-table', applyTableSize],
  ['toggle-left', (app) => toggleSidePanel(app, 'left')],
  ['toggle-right', (app) => toggleSidePanel(app, 'right')],
  [SHOW_SHORTFALL_ACTION, showShortfall],
  ['open-collection', openCollection],
  ['close-collection', (app) => app.ui.collectionDialog.close()],
  [
    'open-sets',
    (app) => {
      const opener = focusOrigin();
      app.ui.collectionDialog.close();
      app.panels.openSets(opener);
    },
  ],
  ['close-sets', (app) => app.ui.setsDialog.close()],
  [
    'add-set',
    (app, target) =>
      app.panels.addSet(target.closest<HTMLElement>('[data-set]')?.dataset.set),
  ],
  [
    'sets-to-suggest',
    (app) => {
      const opener = focusOrigin();
      app.ui.setsDialog.close();
      app.panels.openSuggest(opener);
    },
  ],
  ['open-suggest', (app) => app.panels.openSuggest()],
  ['close-suggest', (app) => app.ui.suggestDialog.close()],
  ['import-paste', (app) => app.panels.applyPaste()],
  ['run-suggest', (app) => app.panels.runSuggest()],
  [
    'load-suggestion',
    (app, target) =>
      app.panels.loadSuggestion(
        target.closest<HTMLElement>('[data-suggestion]')?.dataset.suggestion,
      ),
  ],
  [
    'add-unlock',
    (app, target) =>
      app.panels.addUnlock(
        Number(target.closest<HTMLElement>('[data-unlock]')?.dataset.unlock ?? '-1'),
      ),
  ],
  ['help', (app) => openDialog(app, '[data-help]')],
  ['close-help', (app) => dialog(app, '[data-help]')?.close()],
  ['settings', (app) => openDialog(app, '[data-settings]')],
  ['close-settings', (app) => dialog(app, '[data-settings]')?.close()],
]);

/** "Train 3", or the next number when that name is taken. */
export function nextTrainName(names: string[]): string {
  let number = names.length + 1;
  while (names.includes(`Train ${number}`)) number += 1;
  return `Train ${number}`;
}
