// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { tryGetPieceType } from '../catalog/catalog';
import { geometryOf } from '../catalog/geometry';
import { worldConnectors } from '../geometry/pose';
import { quantityOf, usedCounts } from './collection';
import { gendersMate, nearbyLikeGenderPairs } from './connections';
import { tunnelsOverTrack } from './cover';
import { isSupported, pieceHeightMm, stackedTracks } from './elevation';
import { unusedConnectors } from './graph';
import { insideTable } from './objects';
import { runsThroughWood } from './underpass';
import type { Collection, Layout, PlacedPiece } from './types';

export type LayoutIssueCode =
  | 'open_end'
  | 'gender_mismatch'
  | 'unsupported_elevated'
  | 'overlap'
  | 'off_table'
  | 'shortfall';

export interface LayoutIssue {
  code: LayoutIssueCode;
  message: string;
  x: number;
  y: number;
  z: number;
  pieceId?: string;
  connectorId?: string;
  typeId?: string;
}

/** Pieces on one level with middles closer than this lie on top of each other. */
const STACKED_MM = 28;

export function validateLayout(layout: Layout, collection?: Collection): LayoutIssue[] {
  const issues: LayoutIssue[] = [];
  const pieces = new Map(layout.pieces.map((piece) => [piece.id, piece]));

  const covers = tunnelsOverTrack(layout);

  for (const open of unusedConnectors(layout)) {
    const piece = pieces.get(open.pieceId);
    if (!piece || covers.has(piece.id)) continue;
    if (geometryOf(piece).category === 'buffer') continue;
    const connector = worldConnectors(piece, geometryOf(piece)).find(
      (item) => item.connectorId === open.connectorId,
    );
    if (!connector) continue;
    issues.push({
      code: 'open_end',
      message: `Open ${connector.gender} end on ${geometryOf(piece).name}`,
      x: connector.position.x,
      y: connector.position.y,
      z: connector.z,
      pieceId: piece.id,
      connectorId: connector.connectorId,
    });
  }

  for (const pair of nearbyLikeGenderPairs(layout.pieces)) {
    if (covers.has(pair.a.pieceId) || covers.has(pair.b.pieceId)) continue;
    issues.push({
      code: 'gender_mismatch',
      message: `Two ${pair.a.gender} ends need an adapter`,
      x: (pair.a.position.x + pair.b.position.x) / 2,
      y: (pair.a.position.y + pair.b.position.y) / 2,
      z: (pair.a.z + pair.b.z) / 2,
      pieceId: pair.a.pieceId,
      connectorId: pair.a.connectorId,
    });
  }

  for (const piece of layout.pieces) {
    if (!isSupported(layout, piece)) {
      issues.push({
        code: 'unsupported_elevated',
        message: `${geometryOf(piece).name} is elevated with no riser support`,
        x: piece.x,
        y: piece.y,
        z: pieceHeightMm(piece),
        pieceId: piece.id,
      });
    }
    if (!insideTable(layout, piece.x, piece.y)) {
      issues.push({
        code: 'off_table',
        message: `${geometryOf(piece).name} is over the table edge`,
        x: piece.x,
        y: piece.y,
        z: pieceHeightMm(piece),
        pieceId: piece.id,
      });
    }
  }

  for (let i = 0; i < layout.pieces.length; i += 1) {
    for (let j = i + 1; j < layout.pieces.length; j += 1) {
      const a = layout.pieces[i]!;
      const b = layout.pieces[j]!;
      // A tunnel goes over track, but two tunnels in one place still overlap.
      if (covers.has(a.id) !== covers.has(b.id)) continue;
      if (!stackedTracks(a, b, STACKED_MM) && !runsThroughWood(a, b)) continue;
      if (!joined(a, b)) {
        issues.push({
          code: 'overlap',
          message: `${geometryOf(a).name} overlaps ${geometryOf(b).name}`,
          x: (a.x + b.x) / 2,
          y: (a.y + b.y) / 2,
          z: pieceHeightMm(a),
          pieceId: a.id,
        });
      }
    }
  }

  if (collection) {
    const used = usedCounts(layout);
    for (const [typeId, count] of Object.entries(used)) {
      const owned = quantityOf(collection, typeId);
      if (count > owned) {
        const piece = layout.pieces.find((item) => item.typeId === typeId);
        issues.push({
          code: 'shortfall',
          message: `${tryGetPieceType(typeId)?.name ?? typeId} uses ${count} but owns ${owned}`,
          x: piece?.x ?? 0,
          y: piece?.y ?? 0,
          z: piece ? pieceHeightMm(piece) : 0,
          typeId,
          ...(piece ? { pieceId: piece.id } : {}),
        });
      }
    }
  }

  return issues;
}

function joined(a: PlacedPiece, b: PlacedPiece): boolean {
  const aEnds = worldConnectors(a, geometryOf(a));
  const bEnds = worldConnectors(b, geometryOf(b));
  return aEnds.some((left) =>
    bEnds.some(
      (right) =>
        gendersMate(left, right) &&
        Math.hypot(
          left.position.x - right.position.x,
          left.position.y - right.position.y,
        ) < 4 &&
        Math.abs(left.z - right.z) < 4,
    ),
  );
}
