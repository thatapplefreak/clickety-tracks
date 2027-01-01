// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { tryGetPieceType } from '../catalog/catalog';
import { unusedConnectors } from '../layout/graph';
import { totalPieces } from './inventory';
import type { GoalWeights, Inventory, LayoutFeatures, ScoreBreakdown } from './types';
import type { Layout } from '../layout/types';

export function analyzeLayout(layout: Layout): LayoutFeatures {
  const switches = layout.pieces.filter((piece) =>
    piece.typeId.startsWith('switch_'),
  ).length;
  const destinations = layout.pieces.filter(
    (piece) => tryGetPieceType(piece.typeId)?.category === 'buffer',
  ).length;
  const ramps = layout.pieces.filter(
    (piece) => tryGetPieceType(piece.typeId)?.category === 'ramp',
  ).length;
  const crossings = layout.pieces.filter((piece) =>
    piece.typeId.startsWith('crossing'),
  ).length;
  const closed = unusedConnectors(layout).length === 0;
  const figure8s = crossings > 0 && closed ? 1 : 0;
  const loops = closed ? Math.max(1, figure8s > 0 ? 2 : 1) : 0;
  return {
    loops,
    figure8s,
    hills: ramps >= 2 ? 1 : 0,
    destinations,
    switches,
    pieceCount: layout.pieces.length,
    closed,
  };
}

export function scoreLayout(
  layout: Layout,
  owned: Inventory,
  goals: GoalWeights,
): { breakdown: ScoreBreakdown; features: LayoutFeatures } {
  const features = analyzeLayout(layout);
  const ownedTotal = Math.max(1, totalPieces(owned));
  const usage = features.pieceCount / ownedTotal;
  const simplicity = 1 / (1 + features.pieceCount / 16 + features.switches * 0.15);

  const breakdown: ScoreBreakdown = {
    loops: goals.loops * features.loops * 12,
    figure8s: goals.figure8s * features.figure8s * 16,
    hills: goals.hills * features.hills * 14,
    destinations: goals.destinations * features.destinations * 8,
    switches: goals.switches * features.switches * 7,
    pieceUsage: goals.pieceUsage * usage * 18,
    simplicity: goals.simplicity * simplicity * 10,
    total: 0,
  };
  breakdown.total =
    breakdown.loops +
    breakdown.figure8s +
    breakdown.hills +
    breakdown.destinations +
    breakdown.switches +
    breakdown.pieceUsage +
    breakdown.simplicity;
  return { breakdown, features };
}
