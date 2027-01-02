// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { footprintCorners, geometryOf } from '../catalog/geometry';
import { worldConnectors } from '../geometry/pose';
import { footprint } from '../layout/objects';
import type { Layout } from '../layout/types';

const FIT_MARGIN = 1.25;
const MIN_VIEW_HEIGHT_MM = 280;
const EMPTY_VIEW_HEIGHT_MM = 900;

export interface FitView {
  centerX: number;
  centerY: number;
  viewHeight: number;
}

/**
 * View that shows the whole layout. `aspect` is canvas width over height, and `covered`
 * is the share of the canvas height hidden under the train controls at the bottom.
 */
export function fitView(layout: Layout, aspect: number, covered = 0): FitView {
  const points = layout.pieces.flatMap((piece) => [
    ...worldConnectors(piece, geometryOf(piece)).map((connector) => connector.position),
    ...footprintCorners(piece),
  ]);
  for (const object of layout.objects) points.push(...footprint(object));
  if (points.length === 0) {
    return { centerX: 0, centerY: 0, viewHeight: EMPTY_VIEW_HEIGHT_MM };
  }
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const viewHeight = Math.max(
    MIN_VIEW_HEIGHT_MM,
    ((maxY - minY) * FIT_MARGIN) / (1 - covered),
    ((maxX - minX) * FIT_MARGIN) / aspect,
  );
  return {
    centerX: (minX + maxX) / 2,
    // Look lower, so the layout sits in the middle of the part left uncovered.
    centerY: (minY + maxY) / 2 - (viewHeight * covered) / 2,
    viewHeight,
  };
}
