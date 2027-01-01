// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { FLEX_DISTANCE_MM, FLEX_HEADING_RAD } from '../catalog/dimensions';
import { worldConnector } from '../geometry/pose';
import { angleDelta } from '../geometry/vec';
import type { PlacedPiece } from '../layout/types';
import { connectorDef } from './builder';

export interface End {
  piece: PlacedPiece;
  connectorId: string;
}

export type Joint = [End, End];

const PASSES = 12;
const SETTLED_MM = 1e-4;

/**
 * Share the play of a track with several loops between all its joints. Each piece may
 * slide and turn. This finds the poses with the smallest total play, measured against
 * the normal limits; the caller still checks every joint.
 *
 * `under` also draws an end of a lower track to the middle of a bridge, as someone
 * building it by hand does to get the track through the opening.
 */
export function settleJoints(
  pieces: PlacedPiece[],
  joints: Joint[],
  under?: { bridge: PlacedPiece; track: End },
): void {
  // The first piece stays where it is, so the track cannot drift as a whole.
  const column = new Map(pieces.slice(1).map((piece, i) => [piece, i * 3]));
  const size = column.size * 3;
  for (let pass = 0; pass < PASSES; pass += 1) {
    const matrix = Array.from({ length: size }, () => new Float64Array(size + 1));
    /** Add one weighted equation: the terms times the moves should equal `value`. */
    const want = (
      terms: [piece: PlacedPiece, axis: number, factor: number][],
      value: number,
    ) => {
      const known = terms.flatMap(([piece, axis, factor]) => {
        const at = column.get(piece);
        return at === undefined ? [] : [{ at: at + axis, factor }];
      });
      for (const row of known) {
        for (const term of known) matrix[row.at]![term.at]! += row.factor * term.factor;
        matrix[row.at]![size]! += row.factor * value;
      }
    };
    for (const [from, to] of joints) {
      const [a, b] = [worldEnd(from), worldEnd(to)];
      const mm = 1 / FLEX_DISTANCE_MM;
      const turn = 1 / FLEX_HEADING_RAD;
      want(
        [
          [from.piece, 0, mm],
          [from.piece, 2, -(a.position.y - from.piece.y) * mm],
          [to.piece, 0, -mm],
          [to.piece, 2, (b.position.y - to.piece.y) * mm],
        ],
        (b.position.x - a.position.x) * mm,
      );
      want(
        [
          [from.piece, 1, mm],
          [from.piece, 2, (a.position.x - from.piece.x) * mm],
          [to.piece, 1, -mm],
          [to.piece, 2, -(b.position.x - to.piece.x) * mm],
        ],
        (b.position.y - a.position.y) * mm,
      );
      want(
        [
          [from.piece, 2, turn],
          [to.piece, 2, -turn],
        ],
        angleDelta(b.heading + Math.PI, a.heading) * turn,
      );
    }
    if (under) {
      const { bridge, track } = under;
      const at = worldEnd(track).position;
      const pull = 1 / FLEX_DISTANCE_MM;
      const [alongX, alongY] = [Math.cos(bridge.rotation), Math.sin(bridge.rotation)];
      const swing = alongY * (at.x - track.piece.x) - alongX * (at.y - track.piece.y);
      want(
        [
          [track.piece, 0, alongX * pull],
          [track.piece, 1, alongY * pull],
          [track.piece, 2, swing * pull],
          [bridge, 0, -alongX * pull],
          [bridge, 1, -alongY * pull],
        ],
        (alongX * (bridge.x - at.x) + alongY * (bridge.y - at.y)) * pull,
      );
    }
    const moves = solveSymmetric(matrix);
    let largest = 0;
    for (const [piece, at] of column) {
      piece.x += moves[at]!;
      piece.y += moves[at + 1]!;
      piece.rotation += moves[at + 2]!;
      largest = Math.max(largest, Math.abs(moves[at]!), Math.abs(moves[at + 1]!));
    }
    if (largest < SETTLED_MM) return;
  }
}

/** Gaussian elimination. The matrix is positive definite, so it needs no row swaps. */
function solveSymmetric(rows: Float64Array[]): number[] {
  const size = rows.length;
  for (let i = 0; i < size; i += 1) {
    for (let j = i + 1; j < size; j += 1) {
      const factor = rows[j]![i]! / rows[i]![i]!;
      if (factor === 0) continue;
      for (let k = i; k <= size; k += 1) rows[j]![k]! -= factor * rows[i]![k]!;
    }
  }
  const answer = new Array<number>(size).fill(0);
  for (let i = size - 1; i >= 0; i -= 1) {
    let sum = rows[i]![size]!;
    for (let k = i + 1; k < size; k += 1) sum -= rows[i]![k]! * answer[k]!;
    answer[i] = sum / rows[i]![i]!;
  }
  return answer;
}

export function worldEnd({ piece, connectorId }: End) {
  const connector = connectorDef(piece, connectorId);
  if (!connector) throw new Error(`No connector ${connectorId}`);
  return worldConnector(piece, connector);
}
