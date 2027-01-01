// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { RISER_HEIGHT_MM, SAWMILL_UPPER_Y_MM } from '../catalog/dimensions';
import { routeAt } from '../catalog/geometry';
import { pieceLengthMm } from '../geometry/elevatedRoute';
import { toLocalPoint } from '../geometry/pose';
import { isSawmill, TRAY, TRAY_X_MM } from '../layout/sawmill';
import type { Layout, PlacedPiece, TrainState } from '../layout/types';
import { walkAhead, type AheadStep } from './ahead';
import { COUPLER_GAP_MM, opposite, type ConsistPose } from './follower';

/**
 * Trains at the tipping tray of a sawmill, which is part of the high track. A train with
 * an engine and a car stops with its first car in the tray, and nothing crosses the tray
 * while it is tipped.
 */

/** Whether the tray of a sawmill is tipped. */
export type TrayTest = (piece: PlacedPiece) => boolean;

/** How far short of a tipped tray a train waits. */
const TRAY_GAP_MM = 15;
/** A car this close to its place in the tray is still at the same stop. */
export const TRAY_STOP_NEAR_MM = 30;
const SAME_HEIGHT_MM = 8;
/** Half the width of the track. Anything farther out is on another line. */
const ON_TRACK_MM = 20;

/** Distance from where a train enters the high track to a place along it, or null. */
function alongUpper({ piece, entryConnectorId }: AheadStep, x: number): number | null {
  if (!isSawmill(piece)) return null;
  const route = routeAt(piece, entryConnectorId);
  if (route?.id !== 'upper') return null;
  const half = pieceLengthMm(piece) / 2;
  return route.from === entryConnectorId ? half + x : half - x;
}

/**
 * How far the train is from each place where its first car stands in a tray, nearest
 * first. Negative for one it has just passed. Without `steps`, only track under and
 * behind the nose counts.
 */
export function trayStops(
  layout: Layout,
  train: TrainState,
  steps: AheadStep[],
): { pieceId: string; stopMm: number }[] {
  const index = train.cars.findIndex((car) => car.kind === 'car');
  if (index < 0 || !layout.pieces.some(isSawmill)) return [];
  const back =
    train.cars
      .slice(0, index)
      .reduce((sum, car) => sum + car.lengthMm + COUPLER_GAP_MM, 0) +
    train.cars[index]!.lengthMm / 2;
  const behind = walkAhead(
    layout,
    { ...train, direction: opposite(train.direction) },
    back + TRAY_STOP_NEAR_MM,
    () => undefined,
  ).steps;
  const stops = [
    // The piece under the nose is in both lists.
    ...behind.map((step) => ({ step, way: -1 })),
    ...steps.slice(1).map((step) => ({ step, way: 1 })),
  ].flatMap(({ step, way }) => {
    const along = alongUpper(step, TRAY_X_MM);
    if (along === null) return [];
    return [{ pieceId: step.piece.id, stopMm: way * (step.entryMm + along) + back }];
  });
  return stops
    .filter(({ stopMm }) => stopMm > -TRAY_STOP_NEAR_MM)
    .sort((a, b) => a.stopMm - b.stopMm);
}

/** How far a train may go before a tipped tray on the way ahead. */
export function trayEdgeAhead(steps: AheadStep[], tipping: PlacedPiece[]): number {
  for (const step of steps) {
    if (!tipping.some(({ id }) => id === step.piece.id)) continue;
    const ends = [TRAY.fromMm, TRAY.toMm].map((x) => alongUpper(step, x));
    if (ends[0] === null || ends[1] === null) continue;
    const near = step.entryMm + Math.min(ends[0]!, ends[1]!);
    const far = step.entryMm + Math.max(ends[0]!, ends[1]!);
    if (far > 0) return Math.max(0, near - TRAY_GAP_MM);
  }
  return Infinity;
}

/** Distance along the tray from its middle to a vehicle on the same track, or null. */
export function trayOffset(
  piece: PlacedPiece,
  pose: Pick<ConsistPose, 'x' | 'y' | 'z'>,
): number | null {
  const at = toLocalPoint(piece, pose);
  if (Math.abs(at.y - SAWMILL_UPPER_Y_MM) > ON_TRACK_MM) return null;
  if (Math.abs(pose.z - piece.z - RISER_HEIGHT_MM) > SAME_HEIGHT_MM) return null;
  return at.x - TRAY_X_MM;
}

/** True when any part of a vehicle is on the tray. */
export function inTray(
  piece: PlacedPiece,
  pose: Pick<ConsistPose, 'x' | 'y' | 'z'>,
  lengthMm: number,
): boolean {
  const offset = trayOffset(piece, pose);
  return offset !== null && Math.abs(offset) < (TRAY.toMm - TRAY.fromMm + lengthMm) / 2;
}
