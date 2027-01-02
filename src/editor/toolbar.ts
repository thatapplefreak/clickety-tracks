// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { setCollectionQuantity, upsertCollectionProduct } from '../commands/workspace';
import { readWorkspaceFile } from '../persist/storage';
import { setTrainSpeed } from '../train/roster';
import type { GoalWeights } from '../suggest';
import { catalogProductRow, setCatalogQuantity } from '../ui/collection-model';
import { clampTrainSpeed } from '../ui/train-speed';
import { isNarrow, setStatus } from '../ui/shell';
import { showTrainSpeed } from '../ui/train-options';
import type { EditorRuntime } from './runtime';
import { handlePaletteClick, runToolbarAction } from './toolbar-actions';

export { nextTrainName } from './toolbar-actions';

export function bindToolbar(app: EditorRuntime): void {
  app.root.addEventListener('click', async (event) => {
    const target = event.target as HTMLElement;
    if (handlePaletteClick(app, target)) return;
    const action = target.closest<HTMLButtonElement>('[data-action]')?.dataset.action;
    if (!action) return;
    try {
      await runToolbarAction(app, action, target);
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
      const theme = input.value === 'dusk' ? 'dusk' : 'warm';
      app.prefs = { ...app.prefs, theme, themeChosen: true };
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
    if (
      input instanceof HTMLInputElement &&
      input.dataset.showSwitchDirections !== undefined
    ) {
      app.setSwitchDirections(input.checked);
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
