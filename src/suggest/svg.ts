// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { TRACK_WIDTH_MM } from '../catalog/dimensions';
import { geometryOf } from '../catalog/geometry';
import { sampleCenterline } from '../geometry/paths';
import { transformSegments } from '../geometry/pose';
import type { Layout } from '../layout/types';

const COLORS: Record<string, string> = {
  straight: '#c9955a',
  curve: '#c9955a',
  switch: '#b07a3a',
  crossing: '#8a6234',
  ramp: '#6b8f71',
  adapter: '#a67c52',
  buffer: '#5c4030',
};

/** Top-down SVG of a layout, in millimetres, for reports and tests. */
export function layoutToSvg(layout: Layout, paddingMm = 40): string {
  const width = layout.table.widthMm;
  const depth = layout.table.depthMm;
  const vbX = -width / 2 - paddingMm;
  const vbY = -depth / 2 - paddingMm;
  const vbW = width + paddingMm * 2;
  const vbH = depth + paddingMm * 2;
  const paths: string[] = [];

  for (const piece of layout.pieces) {
    const color = COLORS[geometryOf(piece).category] ?? '#c9955a';
    for (const route of geometryOf(piece).routes) {
      const points = sampleCenterline(transformSegments(piece, route.segments), 8);
      if (points.length < 2) continue;
      const d = points
        .map((point, index) => {
          const x = point.x.toFixed(1);
          const y = (-point.y).toFixed(1);
          return `${index === 0 ? 'M' : 'L'} ${x} ${y}`;
        })
        .join(' ');
      paths.push(
        `<path d="${d}" fill="none" stroke="${color}" stroke-width="${TRACK_WIDTH_MM}" stroke-linecap="round" stroke-linejoin="round"/>`,
      );
    }
  }

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vbX} ${vbY} ${vbW} ${vbH}" width="${vbW}" height="${vbH}">
  <rect x="${-width / 2}" y="${-depth / 2}" width="${width}" height="${depth}" fill="#e7dcc8" stroke="#8a6234" stroke-width="6"/>
  ${paths.join('\n  ')}
</svg>
`;
}
