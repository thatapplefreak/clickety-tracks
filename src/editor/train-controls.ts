// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { replaceActiveLayout } from '../layout/document';
import type { Layout, TrainRouting } from '../layout/types';
import { uncoupleTrain } from '../train/couple';
import {
  saveTrainSpeeds,
  setSafeRunning,
  setTrainOptions,
  setTrainSpeed,
  TRAIN_SPEEDS,
  type TrainSpeedName,
} from '../train/roster';
import { clampTrainSpeed } from '../ui/train-speed';
import type { EditorRuntime } from './runtime';

/** Per-train speed, routing and uncoupling, and the layout's safe running switch. */
export function bindTrainControls(app: EditorRuntime): void {
  const save = (layout: Layout) => app.commit(replaceActiveLayout(app.workspace, layout));

  let lastSlide: { slider: string; layout: Layout } | null = null;
  /**
   * Save a slider's speed once it is let go. Holding an arrow key does that many times
   * over, so changes in a row to one slider are undone together.
   */
  const saveSlider = async (slider: string, trainIds: string[], value: string) => {
    if (trainIds.length === 0) return;
    const speedMmS = clampTrainSpeed(Number(value));
    if (lastSlide?.slider !== slider || lastSlide.layout !== app.layout()) app.pushUndo();
    app.trains = app.trains.map((train) =>
      trainIds.includes(train.id) ? { ...train, savedSpeedMmS: speedMmS } : train,
    );
    const layout = saveTrainSpeeds(app.layout(), trainIds, speedMmS);
    lastSlide = { slider, layout };
    await save(layout);
  };

  app.ui.speedInput.addEventListener('change', () => {
    const ids = app.layout().trains.map((train) => train.id);
    void saveSlider('all', ids, app.ui.speedInput.value);
  });

  app.root.addEventListener('change', async (event) => {
    const input = event.target as HTMLInputElement | HTMLSelectElement;
    const { trainSpeed, trainPace, trainRouting, safeRunning } = input.dataset;
    if (trainSpeed) {
      const saved = saveSlider(trainSpeed, [trainSpeed], input.value);
      // Before the save ends, so that the next arrow key is not lost.
      focus(app, `[data-train-speed="${trainSpeed}"]`);
      await saved;
    } else if (trainPace) {
      if (!(input.value in TRAIN_SPEEDS)) return;
      const speed = input.value as TrainSpeedName;
      app.pushUndo();
      app.trains = setTrainSpeed(app.trains, trainPace, TRAIN_SPEEDS[speed]).map(
        (train) =>
          train.id === trainPace
            ? { ...train, savedSpeedMmS: TRAIN_SPEEDS[speed] }
            : train,
      );
      await save(setTrainOptions(app.layout(), trainPace, { speed }));
      focus(app, `[data-train-pace="${trainPace}"]`);
    } else if (trainRouting) {
      const routing = input.value as TrainRouting;
      app.pushUndo();
      await save(setTrainOptions(app.layout(), trainRouting, { routing }));
      focus(app, `[data-train-routing="${trainRouting}"]`);
    } else if (safeRunning !== undefined) {
      app.pushUndo();
      await save(setSafeRunning(app.layout(), (input as HTMLInputElement).checked));
      focus(app, '[data-safe-running]');
    }
  });

  app.root.addEventListener('click', (event) => {
    const button = (event.target as HTMLElement).closest<HTMLElement>(
      '[data-action="toggle-train-options"]',
    );
    if (!button) return;
    const options = app.root.querySelector(
      `[data-train-options="${button.dataset.train}"]`,
    );
    const hidden = options?.classList.toggle('hidden') ?? true;
    button.setAttribute('aria-expanded', String(!hidden));
  });

  app.root.addEventListener('click', async (event) => {
    const button = (event.target as HTMLElement).closest<HTMLElement>(
      '[data-action="uncouple-train"]',
    );
    const trainId = button?.dataset.train;
    if (!trainId) return;
    try {
      const next = uncoupleTrain(app.layout(), app.trains, app.histories, trainId);
      app.pushUndo();
      app.trains = next.trains;
      app.histories = next.histories;
      await save(next.layout);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not uncouple';
      app.ui.toast.show(message, 'error');
    }
  });
}

/** The train list is drawn again after a change, which would lose the keyboard focus. */
function focus(app: EditorRuntime, selector: string): void {
  app.root.querySelector<HTMLElement>(selector)?.focus();
}
