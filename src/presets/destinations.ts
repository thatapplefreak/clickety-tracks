// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { emptyLayout } from '../layout/document';
import { newId } from '../layout/ids';
import { addScenery, setObjectRotation } from '../layout/objects';
import { makePlacedPiece } from '../layout/piece';
import type { Layout, TrainDef } from '../layout/types';
import { PLANS, type Plan, type TrainPlan } from './destination-plans';
import { TrackLine } from './track-line';

/** Classic play table, about 49.5 by 33.5 inches. Every layout here fits on it. */
export const PLAY_TABLE = { widthMm: 1257, depthMm: 851 };

export interface DestinationLayout {
  id: string;
  name: string;
  description: string;
  piecesToAdd: { typeId: string; quantity: number }[];
  build: () => Layout;
}

function build(plan: Plan): Layout {
  const line = plan.track(new TrackLine(plan.id));
  const { pieces, connections } = line.finish();
  const tunnels = (plan.tunnels ?? []).map(([typeId, x, y, degrees = 0], i) =>
    makePlacedPiece(typeId, {
      id: `${plan.id}_tunnel${i + 1}`,
      x,
      y,
      rotation: radians(degrees),
    }),
  );
  const all = [...pieces, ...tunnels];
  const layout: Layout = {
    ...emptyLayout(plan.name),
    table: { ...PLAY_TABLE },
    pieces: all,
    connections,
    trains: plan.trains.map((train, i) =>
      // A train starts on this piece. Send it the way the track was laid.
      trainDef(
        train,
        line.directionOf(Math.floor((all.length * i) / plan.trains.length)),
      ),
    ),
    safeRunning: plan.trains.length > 1,
  };
  const placed = addScenery(
    layout,
    plan.things.map(([preset, x, y]) => [preset, x, y]),
  );
  const turned = plan.things.reduce(
    (current, [, , , degrees], i) =>
      degrees
        ? setObjectRotation(current, current.objects[i]!.id, radians(degrees))
        : current,
    placed,
  );
  return { ...turned, revision: layout.revision };
}

function trainDef({ name, cars, routing }: TrainPlan, direction: 1 | -1): TrainDef {
  return {
    id: newId('train'),
    name,
    direction,
    cars: [
      { kind: 'engine', lengthMm: 78 },
      ...Array.from({ length: cars }, () => ({ kind: 'car' as const, lengthMm: 62 })),
    ],
    ...(routing ? { routing } : {}),
  };
}

function radians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

/** Ready-made layouts built around classic wooden-railway destinations. */
export const DESTINATION_LAYOUTS: DestinationLayout[] = PLANS.map((plan) => ({
  id: plan.id,
  name: plan.name,
  description: plan.description,
  piecesToAdd: plan.piecesToAdd,
  build: () => build(plan),
}));
