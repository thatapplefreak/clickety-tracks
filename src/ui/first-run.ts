// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import {
  defaultCollection,
  quantityOf,
  setQuantity,
  usedCounts,
} from '../layout/collection';
import { createWorkspace, emptyLayout } from '../layout/document';
import { addScenery } from '../layout/objects';
import { buildFigureEightLayout } from '../layout/samples';
import type { Layout, WorkspaceDocument } from '../layout/types';
import { CLASSIC_SETS, buildClassicSet } from '../suggest/classic';
import { createIdFactory } from '../suggest/rng';

const TABLE = { widthMm: 1300, depthMm: 1000 };

/** Over-and-under figure eight: two trains share it without meeting on a crossing. */
export function buildWelcomeLayout(): Layout {
  const set = CLASSIC_SETS.find((item) => item.id === 'over-under-eight');
  const motif =
    set &&
    buildClassicSet(
      set.id,
      Object.fromEntries(set.required.map((item) => [item.typeId, item.quantity])),
      TABLE,
      { next: createIdFactory(1) },
      Infinity,
    );
  if (!motif) return buildFigureEightLayout();
  const layout: Layout = {
    ...emptyLayout('Over and under'),
    table: TABLE,
    pieces: motif.layout.pieces,
    connections: motif.layout.connections,
  };
  // Inside and beside the loops, clear of the track.
  return addScenery(layout, [
    ['station', 110, 170],
    ['stop', -80, -170],
    ['tree', 190, 290],
    ['pine', 250, 250],
    ['tree', 290, 170],
    ['hill', -290, -230],
    ['pine', -170, -290],
    ['tree', -170, -90],
    ['tree', -400, 240],
    ['pine', -340, 290],
    ['pine', 400, -260],
    ['tree', 340, -310],
  ]);
}

/** What a visitor with nothing saved sees. Owns every piece the sample uses. */
export function createFirstRunWorkspace(): WorkspaceDocument {
  const layout = buildWelcomeLayout();
  let collection = defaultCollection();
  for (const [typeId, used] of Object.entries(usedCounts(layout))) {
    if (quantityOf(collection, typeId) < used) {
      collection = setQuantity(collection, typeId, used);
    }
  }
  return createWorkspace(layout, collection);
}
