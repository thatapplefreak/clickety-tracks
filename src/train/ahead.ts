// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { geometryOf, isDeadEnd, routeAt } from '../catalog/geometry';
import { routeLength } from '../geometry/paths';
import { findConnection, otherEnd } from '../layout/connections';
import { chooseRoute, exitConnector, facingBranches, findRoute } from '../layout/graph';
import { isSawmill } from '../layout/sawmill';
import type { Layout, PlacedPiece, SwitchState, TrainState } from '../layout/types';

/** One piece on the way ahead of a train. Distances are from its nose. */
export interface AheadStep {
  piece: PlacedPiece;
  entryConnectorId: string;
  exitConnectorId: string;
  /** Negative for the piece the nose is on. */
  entryMm: number;
  exitMm: number;
  /** Set when the train chooses its own branch at this facing switch. */
  branch?: SwitchState;
}

export interface Ahead {
  steps: AheadStep[];
  /** Distance to the end of the line, when it is in range. */
  endMm: number | null;
}

/** Branch a train wants at a facing switch, or undefined to follow the switch. */
export type BranchChooser = (
  piece: PlacedPiece,
  entryConnectorId: string,
) => SwitchState | undefined;

/** Follow the track ahead of a train for at least `rangeMm`. */
export function walkAhead(
  layout: Layout,
  train: TrainState,
  rangeMm: number,
  chooseBranch: BranchChooser,
): Ahead {
  const current = layout.pieces.find((piece) => piece.id === train.pieceId);
  if (!current) return { steps: [], endMm: null };
  const route = findRoute(current, train.routeId);
  const length = routeLength(route.segments);
  const forward = train.direction > 0;
  const gone = forward ? train.distanceMm : length - train.distanceMm;
  const steps: AheadStep[] = [
    {
      piece: current,
      entryConnectorId: forward ? route.from : route.to,
      exitConnectorId: forward ? route.to : route.from,
      entryMm: -gone,
      exitMm: length - gone,
    },
  ];
  while (steps.length < 200) {
    const last = steps[steps.length - 1]!;
    if (last.exitMm > rangeMm) break;
    const next = stepFrom(layout, last, chooseBranch);
    if (!next) return { steps, endMm: last.exitMm };
    steps.push(next);
  }
  return { steps, endMm: null };
}

function stepFrom(
  layout: Layout,
  from: AheadStep,
  chooseBranch: BranchChooser,
): AheadStep | null {
  const connection = findConnection(
    layout.connections,
    from.piece.id,
    from.exitConnectorId,
  );
  if (!connection) return null;
  const end = otherEnd(connection, from.piece.id, from.exitConnectorId);
  const piece = layout.pieces.find((item) => item.id === end.pieceId);
  if (!piece) return null;
  const facing = facingBranches(piece, end.connectorId).length > 0;
  const branch = facing ? chooseBranch(piece, end.connectorId) : undefined;
  const chosen = chooseRoute(
    branch ? { ...piece, switchState: branch } : piece,
    end.connectorId,
  );
  if (!chosen) return null;
  return {
    piece,
    entryConnectorId: end.connectorId,
    exitConnectorId: exitConnector(chosen.route, chosen.reversed),
    entryMm: from.exitMm,
    exitMm: from.exitMm + routeLength(chosen.route.segments),
    ...(branch ? { branch } : {}),
  };
}

/** How far short of the end of a station the nose stops. */
const STATION_END_GAP_MM = 12;

/**
 * True for track that trains stop at. A stub that ends inside a building is not a
 * station of its own: trains stop at its end anyway. A train that stops to have a car
 * tipped (`tips`) does not stop at the dumper's sawmill a second time.
 */
function isStation(piece: PlacedPiece, routeId: string | undefined, tips: boolean) {
  const geometry = geometryOf(piece);
  if (geometry.category !== 'station') return false;
  const route = geometry.routes.find(({ id }) => id === routeId);
  if (route && (isDeadEnd(piece, route.to) || isDeadEnd(piece, route.from))) return false;
  return !(tips && isSawmill(piece));
}

/**
 * Distance to the next station stop, or null. Station pieces joined end to end are one
 * station. `served` skips the station the train is standing in.
 */
export function stationStop(
  steps: AheadStep[],
  served: boolean,
  tips = false,
): number | null {
  const at = (index: number): boolean => {
    const step = steps[index];
    return Boolean(
      step && isStation(step.piece, routeAt(step.piece, step.entryConnectorId)?.id, tips),
    );
  };
  let index = 0;
  if (served) while (at(index)) index += 1;
  while (steps[index] && !at(index)) index += 1;
  if (!steps[index]) return null;
  while (at(index + 1)) index += 1;
  return Math.max(0, steps[index]!.exitMm - STATION_END_GAP_MM);
}

export function onStation(layout: Layout, train: TrainState): boolean {
  const piece = layout.pieces.find((item) => item.id === train.pieceId);
  return Boolean(piece && isStation(piece, train.routeId, false));
}
