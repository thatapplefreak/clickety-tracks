import { geometryOf } from '../catalog/geometry';
import { worldConnectors } from '../geometry/pose';
import type { Layout } from '../layout/types';

const FIT_MARGIN = 1.25;
const MIN_VIEW_HEIGHT_MM = 280;
const EMPTY_VIEW_HEIGHT_MM = 900;

export interface FitView {
  centerX: number;
  centerY: number;
  viewHeight: number;
}

/** View that shows the whole layout. `aspect` is canvas width over height. */
export function fitView(layout: Layout, aspect: number): FitView {
  const points = layout.pieces.flatMap((piece) =>
    worldConnectors(piece, geometryOf(piece)).map((connector) => connector.position),
  );
  if (points.length === 0) {
    return { centerX: 0, centerY: 0, viewHeight: EMPTY_VIEW_HEIGHT_MM };
  }
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  return {
    centerX: (minX + maxX) / 2,
    centerY: (minY + maxY) / 2,
    viewHeight: Math.max(
      MIN_VIEW_HEIGHT_MM,
      (maxY - minY) * FIT_MARGIN,
      ((maxX - minX) * FIT_MARGIN) / aspect,
    ),
  };
}
