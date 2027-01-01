import {
  defaultCollection,
  quantityOf,
  setQuantity,
  usedCounts,
} from '../layout/collection';
import { createWorkspace, emptyLayout } from '../layout/document';
import { placeObject } from '../layout/objects';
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
  // Inside the loops, clear of the track.
  return placeObject(placeObject(layout, 'station', 110, 170), 'stop', -80, -170);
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
