// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { STRAIGHT_4IN_MM, STRAIGHT_MEDIUM_MM, TRACK_WIDTH_MM } from './dimensions';

/**
 * Ground plans of buildings made in one piece with their track. Sizes are estimated from
 * photos, with the 40 mm track as the scale.
 */

/** Rectangle in the piece's local frame: x along the track, y to its left. */
export interface PlanRect {
  fromX: number;
  toX: number;
  fromY: number;
  toY: number;
}

export interface DestinationPlan {
  /** Wood beside the track, as high as the track and flush with its edge. */
  bases: PlanRect[];
  /** Walls and roofs beside the track, with a flat colour for the 2D view. */
  buildings: (PlanRect & { color: number })[];
}

const EDGE = TRACK_WIDTH_MM / 2;

function along(lengthMm: number, fromY: number, toY: number): PlanRect {
  return { fromX: -lengthMm / 2, toX: lengthMm / 2, fromY, toY };
}

/** Plans by piece type. */
export const DESTINATION_PLANS: Readonly<Record<string, DestinationPlan>> = {
  dest_water_tower: {
    bases: [along(STRAIGHT_4IN_MM, EDGE, EDGE + 72)],
    buildings: [{ ...along(56, 34, 90), color: 0xc8302c }],
  },
  dest_signal_house: {
    bases: [along(STRAIGHT_4IN_MM, EDGE, EDGE + 48)],
    buildings: [{ ...along(46, 25, 65), color: 0x3c4247 }],
  },
  dest_grain_mill: {
    bases: [
      along(STRAIGHT_MEDIUM_MM, EDGE, EDGE + 28),
      along(STRAIGHT_MEDIUM_MM, -EDGE - 28, -EDGE),
    ],
    buildings: [
      { ...along(118, 22.5, 46), color: 0x17704c },
      { ...along(118, -46, -22.5), color: 0x17704c },
    ],
  },
};

export function destinationPlan(typeId: string): DestinationPlan | undefined {
  return Object.hasOwn(DESTINATION_PLANS, typeId) ? DESTINATION_PLANS[typeId] : undefined;
}

/** Whether a point in the piece's local frame is on the wood beside its track. */
export function onPlan(plan: DestinationPlan, x: number, y: number): boolean {
  return plan.bases.some(
    (base) => x >= base.fromX && x <= base.toX && y >= base.fromY && y <= base.toY,
  );
}
