// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { replaceActiveLayout } from '../layout/document';
import type { TrainDesign } from '../layout/types';
import { deleteDesign, saveDesign, trainFromDesign } from '../train/designs';
import { PathHistory } from '../train/follower';
import { placeTrain } from '../train/roster';
import { focusOrigin } from '../ui/dialogs';
import { TrainBuilder } from '../ui/train-builder';
import { VEHICLE_CATALOG } from '../vehicles/registry';
import type { EditorRuntime } from './runtime';

const builders = new WeakMap<EditorRuntime, TrainBuilder>();

/** The editor's train builder, made the first time it is opened. */
export function trainBuilder(app: EditorRuntime): TrainBuilder {
  let builder = builders.get(app);
  if (builder) return builder;
  builder = new TrainBuilder(
    {
      designs: () => app.workspace.trainDesigns ?? [],
      save: async (design) => {
        app.workspace = saveDesign(app.workspace, design);
        await app.persist();
      },
      remove: async (designId) => {
        app.workspace = deleteDesign(app.workspace, designId);
        await app.persist();
      },
      place: (design) => placeDesign(app, design),
    },
    // The collection catalog, hidden while it is empty.
    VEHICLE_CATALOG,
  );
  (app.root.querySelector('.shell') ?? app.root).append(builder.dialog);
  builders.set(app, builder);
  return builder;
}

export function openTrainBuilder(app: EditorRuntime): void {
  trainBuilder(app).open(focusOrigin());
}

/** Put a train built from a design on the active layout, as Add train does. */
export async function placeDesign(
  app: EditorRuntime,
  design: TrainDesign,
): Promise<void> {
  app.pushUndo();
  const layout = app.layout();
  const placed = placeTrain(
    layout,
    app.trains,
    trainFromDesign(layout, design, app.speedMmS),
  );
  app.trains = placed.trains;
  app.histories = app.trains.map((item) => {
    const history = new PathHistory();
    history.seed(placed.layout, item);
    return history;
  });
  await app.commit(replaceActiveLayout(app.workspace, placed.layout));
  app.ui.toast.show(`${placed.layout.trains.at(-1)!.name} is on the table`);
}
