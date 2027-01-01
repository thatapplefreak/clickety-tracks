import { replaceActiveLayout } from '../layout/document';
import type { Layout, TrainRouting } from '../layout/types';
import { uncoupleTrain } from '../train/couple';
import {
  setSafeRunning,
  setTrainOptions,
  setTrainSpeed,
  TRAIN_SPEEDS,
  type TrainSpeedName,
} from '../train/roster';
import type { EditorRuntime } from './runtime';

/** Per-train speed, routing and uncoupling, and the layout's safe running switch. */
export function bindTrainControls(app: EditorRuntime): void {
  const save = (layout: Layout) => app.commit(replaceActiveLayout(app.workspace, layout));

  app.root.addEventListener('change', async (event) => {
    const input = event.target as HTMLInputElement | HTMLSelectElement;
    const { trainPace, trainRouting, safeRunning } = input.dataset;
    if (trainPace) {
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
