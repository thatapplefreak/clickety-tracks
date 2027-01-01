// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import {
  replaceLayout,
  setCollectionQuantity,
  toggleSwitch,
  updatePiece,
  upsertCollectionProduct,
} from '../commands/workspace';
import { replaceActiveLayout } from '../layout/document';
import {
  buildBridgeLayout,
  buildFigureEightLayout,
  buildOvalLayout,
  buildOverUnderLayout,
  buildRampDemoLayout,
  buildTunnelLayout,
} from '../layout/samples';
import { downloadWorkspace, readWorkspaceFile } from '../persist/storage';
import { PathHistory } from '../train/follower';
import {
  addLayout,
  deleteLayout,
  duplicateLayout,
  renameLayout,
  setTableSize,
} from '../ui/layout-ops';
import { addTrain, removeTrain, setTrainDirection, setTrainSpeed } from '../train/roster';
import type { GoalWeights } from '../suggest';
import { catalogProductRow, setCatalogQuantity } from '../ui/collection-model';
import { clampTrainSpeed } from '../ui/train-speed';
import { togglePanel } from '../ui/prefs';
import { isNarrow, setStatus } from '../ui/shell';
import { showTrainSpeed } from '../ui/train-options';
import type { PieceCategory } from '../catalog/types';
import {
  deleteSelectedObject,
  duplicateSelectedObject,
  rotateSelectedObject,
} from './objects';
import { toggleBridgeAt } from './bridge';
import { runSawmillAt, workPieceAt } from './sawmill';
import { ROTATE_STEP, type EditorRuntime } from './runtime';
import { deleteSelectedPieces, duplicateSelectedPieces } from './selection';

export function bindToolbar(app: EditorRuntime): void {
  app.root.addEventListener('click', async (event) => {
    const target = event.target as HTMLElement;
    const category =
      target.closest<HTMLButtonElement>('[data-category]')?.dataset.category;
    if (category) {
      app.ui.setPaletteQuery({ category: category as PieceCategory | 'all' });
      app.drawUi();
      return;
    }
    const typeButton = target.closest<HTMLButtonElement>('[data-type]');
    if (typeButton) {
      if (typeButton.dataset.type === app.placingTypeId) {
        app.stopPlacing();
        return;
      }
      app.placingTypeId = typeButton.dataset.type ?? null;
      app.placingObjectId = null;
      app.ghost = null;
      app.drawUi();
      return;
    }
    const objectButton = target.closest<HTMLButtonElement>('[data-object]');
    if (objectButton) {
      if (objectButton.dataset.object === app.placingObjectId) {
        app.stopPlacing();
        return;
      }
      app.placingObjectId = objectButton.dataset.object ?? null;
      app.placingTypeId = null;
      app.ghost = null;
      app.drawUi();
      return;
    }
    const issueButton = target.closest<HTMLElement>('[data-issue-piece]');
    if (issueButton?.dataset.issuePiece) {
      app.selectedId = issueButton.dataset.issuePiece;
      app.drawUi();
      return;
    }
    const action = target.closest<HTMLButtonElement>('[data-action]')?.dataset.action;
    if (!action) return;
    try {
      if (action === 'done-placing') {
        app.stopPlacing();
        // The button is hidden now, so keyboard focus moves to the table.
        (app.view3d ? app.ui.canvas3d : app.ui.canvas).focus();
      } else if (action === 'oval') await app.loadSample(buildOvalLayout, 'oval');
      else if (action === 'figure8')
        await app.loadSample(buildFigureEightLayout, 'figure-8');
      else if (action === 'ramp') await app.loadSample(buildRampDemoLayout, 'ramp');
      else if (action === 'bridge')
        await app.loadSample(buildBridgeLayout, 'ramp to bridge');
      else if (action === 'overunder') {
        await app.loadSample(buildOverUnderLayout, 'over and under');
      } else if (action === 'tunnel') {
        await app.loadSample(buildTunnelLayout, 'tunnel under bridge');
      } else if (action === 'open-ready-layouts') {
        const { openReadyLayouts } = await import('./ready-layouts');
        openReadyLayouts(app);
      } else if (action === 'open-agent') {
        app.root.querySelector<HTMLDialogElement>('[data-settings]')?.close();
        const { openAgentDialog } = await import('../agent/dialog');
        openAgentDialog(app);
      } else if (action === 'add-layout') {
        app.pushUndo();
        await app.commit(addLayout(app.workspace), true);
      } else if (action === 'dup-layout') {
        app.pushUndo();
        await app.commit(duplicateLayout(app.workspace, app.layout().id), true);
      } else if (action === 'rename-layout') {
        const name = await app.ui.prompt('Rename layout', 'Name', app.layout().name);
        if (name === null) return;
        app.pushUndo();
        await app.commit(renameLayout(app.workspace, app.layout().id, name));
      } else if (action === 'delete-layout') {
        const ok = await app.ui.confirm(
          'Delete layout',
          'Delete the current layout?',
          'Delete',
        );
        if (!ok) return;
        app.pushUndo();
        await app.commit(deleteLayout(app.workspace, app.layout().id), true);
      } else if (action === 'new') {
        const ok = await app.ui.confirm(
          'Clear table',
          'Clear the current layout?',
          'Clear',
        );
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
      } else if (action === 'undo') {
        await app.applyUndo();
      } else if (action === 'redo') {
        await app.applyRedo();
      } else if (action === 'export') {
        downloadWorkspace(app.workspace);
        app.ui.toast.show('Exported workspace JSON');
      } else if (action === 'import') {
        app.ui.fileInput.click();
      } else if (action === 'reload-mcp') {
        await app.reloadMcpFile();
      } else if (action === 'view3d') {
        app.setView(true);
      } else if (action === 'view2d') {
        app.setView(false);
      } else if (action === 'play') {
        app.playing = !app.playing;
        app.drawUi();
      } else if (action === 'rerail') {
        app.rerailAll();
        app.ui.toast.show('All trains re-railed');
      } else if (action === 'add-train') {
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
      } else if (action === 'remove-train') {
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
      } else if (action === 'reverse-train') {
        const trainId = target.closest<HTMLElement>('[data-train]')?.dataset.train;
        if (!trainId) return;
        const live = app.trains.find((item) => item.id === trainId);
        app.trains = setTrainDirection(
          app.trains,
          trainId,
          live?.direction === -1 ? 1 : -1,
        );
        app.drawUi();
      } else if (action === 'dismiss-onboarding') {
        app.dismissWelcome();
      } else if (action === 'show-welcome') {
        app.root.querySelector<HTMLDialogElement>('[data-settings]')?.close();
        app.showWelcome();
      } else if (action === 'duplicate-object') {
        duplicateSelectedObject(app);
      } else if (action === 'duplicate-piece') {
        duplicateSelectedPieces(app);
      } else if (action === 'rotate' && app.selectedId) {
        if (rotateSelectedObject(app, ROTATE_STEP)) return;
        app.pushUndo();
        const piece = app.layout().pieces.find((item) => item.id === app.selectedId)!;
        await app.commit(
          updatePiece(app.workspace, app.selectedId, {
            rotation: piece.rotation + ROTATE_STEP,
          }),
        );
      } else if (action === 'reverse' && app.selectedId) {
        app.pushUndo();
        const piece = app.layout().pieces.find((item) => item.id === app.selectedId)!;
        await app.commit(
          updatePiece(app.workspace, app.selectedId, {
            rotation: piece.rotation + Math.PI,
          }),
        );
      } else if (action === 'flip') {
        await app.flipSelected();
      } else if (action === 'delete' && app.selectedId) {
        if (!deleteSelectedPieces(app)) deleteSelectedObject(app);
      } else if (action === 'toggle-switch' && app.selectedId) {
        if (workPieceAt(app, app.selectedId)) return;
        const piece = app.selectedPiece();
        if (!piece?.geometry.switchable) {
          app.ui.toast.show('Select a switch to toggle it', 'warn');
          return;
        }
        app.pushUndo();
        await app.commit(toggleSwitch(app.workspace, app.selectedId));
      } else if (action === 'toggle-bridge') {
        toggleBridgeAt(app, app.selectedId);
      } else if (action === 'tip-log') {
        runSawmillAt(app, app.selectedId);
      } else if (action === 'apply-table') {
        const width = Number(
          app.root.querySelector<HTMLInputElement>('[data-table-width]')?.value,
        );
        const depth = Number(
          app.root.querySelector<HTMLInputElement>('[data-table-depth]')?.value,
        );
        app.pushUndo();
        await app.commit(setTableSize(app.workspace, width, depth), true);
      } else if (action === 'toggle-left') {
        app.prefs = togglePanel(app.prefs, 'left', isNarrow());
        app.persistPrefs();
        app.drawUi();
        app.scene.resize();
        app.scene3d?.resize();
      } else if (action === 'toggle-right') {
        app.prefs = togglePanel(app.prefs, 'right', isNarrow());
        app.persistPrefs();
        app.drawUi();
        app.scene.resize();
        app.scene3d?.resize();
      } else if (action === 'open-collection') {
        app.ui.collectionDialog.showModal();
        app.drawUi();
      } else if (action === 'close-collection') {
        app.ui.collectionDialog.close();
      } else if (action === 'open-sets') {
        app.ui.collectionDialog.close();
        app.panels.openSets();
      } else if (action === 'close-sets') {
        app.ui.setsDialog.close();
      } else if (action === 'add-set') {
        app.panels.addSet(target.closest<HTMLElement>('[data-set]')?.dataset.set);
      } else if (action === 'sets-to-suggest') {
        app.ui.setsDialog.close();
        app.panels.openSuggest();
      } else if (action === 'open-suggest') {
        app.panels.openSuggest();
      } else if (action === 'close-suggest') {
        app.ui.suggestDialog.close();
      } else if (action === 'import-paste') {
        app.panels.applyPaste();
      } else if (action === 'run-suggest') {
        app.panels.runSuggest();
      } else if (action === 'load-suggestion') {
        await app.panels.loadSuggestion(
          target.closest<HTMLElement>('[data-suggestion]')?.dataset.suggestion,
        );
      } else if (action === 'add-unlock') {
        await app.panels.addUnlock(
          Number(target.closest<HTMLElement>('[data-unlock]')?.dataset.unlock ?? '-1'),
        );
      } else if (action === 'help') {
        app.root.querySelector<HTMLDialogElement>('[data-help]')?.showModal();
      } else if (action === 'close-help') {
        app.root.querySelector<HTMLDialogElement>('[data-help]')?.close();
      } else if (action === 'settings') {
        app.root.querySelector<HTMLDialogElement>('[data-settings]')?.showModal();
      } else if (action === 'close-settings') {
        app.root.querySelector<HTMLDialogElement>('[data-settings]')?.close();
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Something went wrong';
      setStatus(app.ui.status, message, 'error');
      app.ui.toast.show(message, 'error');
    }
  });

  app.ui.layoutSelect.addEventListener('change', async () => {
    await app.switchLayout(app.ui.layoutSelect.value);
  });

  app.ui.searchInput.addEventListener('input', () => {
    app.ui.setPaletteQuery({ search: app.ui.searchInput.value });
    app.drawUi();
  });

  app.root.addEventListener('change', async (event) => {
    const input = event.target as HTMLInputElement | HTMLSelectElement;
    if (input instanceof HTMLInputElement && input.dataset.ownedOnly !== undefined) {
      app.ui.setPaletteQuery({ ownedOnly: input.checked });
      app.drawUi();
      return;
    }
    if (input.dataset.theme !== undefined) {
      app.prefs = { ...app.prefs, theme: input.value === 'dusk' ? 'dusk' : 'warm' };
      app.persistPrefs();
      return;
    }
    if (input instanceof HTMLInputElement && input.dataset.reducedMotion !== undefined) {
      app.prefs = { ...app.prefs, reducedMotion: input.checked };
      app.persistPrefs();
      return;
    }
    if (input instanceof HTMLInputElement && input.dataset.showHints !== undefined) {
      app.prefs = { ...app.prefs, showHints: input.checked };
      app.persistPrefs();
      app.drawUi();
      return;
    }
    if (input instanceof HTMLInputElement && input.dataset.productQty) {
      try {
        const row = catalogProductRow(input.dataset.productQty, Number(input.value));
        if (!row) throw new Error('Unknown product');
        app.history.pushCollection(app.workspace.collection);
        const existing = app.workspace.collection.products.some(
          (product) => product.id === row.id,
        );
        app.workspace = existing
          ? {
              ...app.workspace,
              revision: app.workspace.revision + 1,
              collection: setCatalogQuantity(
                app.workspace.collection,
                row.id,
                Number(input.value),
              ),
            }
          : upsertCollectionProduct(app.workspace, row);
        app.drawUi();
        await app.persist();
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Invalid quantity';
        setStatus(app.ui.status, message, 'error');
        app.ui.toast.show(message, 'error');
      }
      return;
    }
    if (!(input instanceof HTMLInputElement) || !input.dataset.qty) return;
    try {
      app.history.pushCollection(app.workspace.collection);
      app.workspace = setCollectionQuantity(
        app.workspace,
        input.dataset.qty,
        Number(input.value),
      );
      app.drawUi();
      await app.persist();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Invalid quantity';
      setStatus(app.ui.status, message, 'error');
      app.ui.toast.show(message, 'error');
    }
  });

  app.ui.fileInput.addEventListener('change', async () => {
    const file = app.ui.fileInput.files?.[0];
    if (!file) return;
    const ok = await app.ui.confirm(
      'Import workspace',
      'Import this file and replace the current workspace?',
      'Import',
    );
    app.ui.fileInput.value = '';
    if (!ok) return;
    try {
      app.pushUndo();
      await app.commit(await readWorkspaceFile(file), true);
      app.savesEnabled = true;
      setStatus(app.ui.status, 'Imported workspace', 'info');
      app.ui.toast.show('Imported workspace');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Import failed';
      setStatus(app.ui.status, message, 'error');
      app.ui.toast.show(message, 'error');
    }
  });

  app.ui.speedInput.addEventListener('input', () => {
    app.speedMmS = clampTrainSpeed(Number(app.ui.speedInput.value));
    for (const train of app.trains) {
      app.trains = setTrainSpeed(app.trains, train.id, app.speedMmS);
      showTrainSpeed(app.root, train.id, app.speedMmS);
    }
  });

  // Crossing into a narrow window leaves room for one panel only.
  let narrow = isNarrow();
  window.addEventListener('resize', () => {
    if (narrow === isNarrow()) return;
    narrow = !narrow;
    app.drawUi();
  });

  app.root.addEventListener('input', (event) => {
    const input = event.target as HTMLInputElement;
    if (input.dataset.productSearch !== undefined) {
      app.productSearch = input.value;
      app.drawUi();
      return;
    }
    if (input.dataset.setSearch !== undefined) {
      app.setSearch = input.value;
      app.drawUi();
      return;
    }
    if (input.dataset.goal) {
      app.panels.setGoal(input.dataset.goal as keyof GoalWeights, Number(input.value));
      return;
    }
    if (!input.dataset.trainSpeed) return;
    const speed = clampTrainSpeed(Number(input.value));
    app.trains = setTrainSpeed(app.trains, input.dataset.trainSpeed, speed);
    showTrainSpeed(app.root, input.dataset.trainSpeed, speed);
  });
}

/** "Train 3", or the next number when that name is taken. */
export function nextTrainName(names: string[]): string {
  let number = names.length + 1;
  while (names.includes(`Train ${number}`)) number += 1;
  return `Train ${number}`;
}
