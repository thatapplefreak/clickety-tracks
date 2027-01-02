// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import {
  PEG_DIAMETER_MM,
  PEG_LENGTH_MM,
  PEG_NECK_MM,
  SAWMILL_UPPER_Y_MM,
  SOCKET_DIAMETER_MM,
  TRACK_WIDTH_MM,
} from '../catalog/dimensions';
import { destinationPlan, type PlanRect } from '../catalog/destinations';
import { solidBodyOutline } from '../catalog/tswitchBody';
import { SAWMILL_PLAN, TRAY } from '../layout/sawmill';
import type { ConnectorDef, RouteDef, PathSeg, PieceType } from '../catalog/types';

const NS = 'http://www.w3.org/2000/svg';

function svgEl<K extends keyof SVGElementTagNameMap>(
  name: K,
  attrs: Record<string, string> = {},
): SVGElementTagNameMap[K] {
  const node = document.createElementNS(NS, name);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  return node;
}

function pathD(segment: PathSeg): string {
  if (segment.kind === 'line') {
    return `M ${segment.x1} ${-segment.y1} L ${segment.x2} ${-segment.y2}`;
  }
  const startX = segment.cx + Math.cos(segment.startAngle) * segment.radius;
  const startY = segment.cy + Math.sin(segment.startAngle) * segment.radius;
  const endAngle = segment.startAngle + segment.sweep;
  const endX = segment.cx + Math.cos(endAngle) * segment.radius;
  const endY = segment.cy + Math.sin(endAngle) * segment.radius;
  const large = Math.abs(segment.sweep) > Math.PI ? 1 : 0;
  const sweepFlag = segment.sweep < 0 ? 1 : 0;
  return `M ${startX} ${-startY} A ${segment.radius} ${segment.radius} 0 ${large} ${sweepFlag} ${endX} ${-endY}`;
}

function bounds(piece: PieceType): {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
} {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const consider = (x: number, y: number, pad: number) => {
    minX = Math.min(minX, x - pad);
    minY = Math.min(minY, y - pad);
    maxX = Math.max(maxX, x + pad);
    maxY = Math.max(maxY, y + pad);
  };
  for (const route of piece.routes) {
    for (const segment of route.segments) {
      if (segment.kind === 'line') {
        consider(segment.x1, -segment.y1, TRACK_WIDTH_MM * 0.7);
        consider(segment.x2, -segment.y2, TRACK_WIDTH_MM * 0.7);
      } else {
        const steps = 8;
        for (let i = 0; i <= steps; i += 1) {
          const angle = segment.startAngle + (segment.sweep * i) / steps;
          consider(
            segment.cx + Math.cos(angle) * segment.radius,
            -(segment.cy + Math.sin(angle) * segment.radius),
            TRACK_WIDTH_MM * 0.7,
          );
        }
      }
    }
  }
  for (const { fromX, toX, fromY, toY } of destinationPlan(piece.id)?.bases ?? []) {
    consider(fromX, -fromY, 2);
    consider(toX, -toY, 2);
  }
  if (piece.footprint) {
    const { widthMm, depthMm } = piece.footprint;
    consider(-widthMm / 2, -depthMm / 2, 2);
    consider(widthMm / 2, depthMm / 2, 2);
    const { annex } = piece.footprint;
    if (annex) {
      consider(annex.fromX, -annex.fromY, 2);
      consider(annex.toX, -annex.toY, 2);
    }
  }
  for (const connector of piece.connectors) {
    const reach = connector.gender === 'male' ? PEG_LENGTH_MM + 4 : SOCKET_DIAMETER_MM;
    consider(
      connector.x +
        Math.cos(connector.heading) * (connector.gender === 'male' ? PEG_LENGTH_MM : 0),
      -(
        connector.y +
        Math.sin(connector.heading) * (connector.gender === 'male' ? PEG_LENGTH_MM : 0)
      ),
      reach,
    );
  }
  if (!Number.isFinite(minX)) {
    return { minX: -40, minY: -40, maxX: 40, maxY: 40 };
  }
  return { minX, minY, maxX, maxY };
}

function drawConnector(svg: SVGSVGElement, connector: ConnectorDef): void {
  const x = connector.x;
  const y = -connector.y;
  const hx = Math.cos(connector.heading);
  const hy = -Math.sin(connector.heading);
  if (connector.gender === 'male') {
    const neck = svgEl('line', {
      x1: String(x),
      y1: String(y),
      x2: String(x + hx * PEG_NECK_MM),
      y2: String(y + hy * PEG_NECK_MM),
      stroke: '#c9a15a',
      'stroke-width': '5',
      'stroke-linecap': 'round',
    });
    const peg = svgEl('circle', {
      cx: String(x + hx * (PEG_NECK_MM + PEG_DIAMETER_MM / 2)),
      cy: String(y + hy * (PEG_NECK_MM + PEG_DIAMETER_MM / 2)),
      r: String(PEG_DIAMETER_MM / 2),
      fill: '#d9a441',
      stroke: '#8a6234',
      'stroke-width': '1.2',
    });
    svg.append(neck, peg);
    return;
  }
  const hole = svgEl('circle', {
    cx: String(x - hx * 2),
    cy: String(y - hy * 2),
    r: String(SOCKET_DIAMETER_MM / 2),
    fill: '#3b2a1c',
    stroke: '#6b8cae',
    'stroke-width': '2',
  });
  svg.append(hole);
}

function cssColor(color: number): string {
  return `#${color.toString(16).padStart(6, '0')}`;
}

function planRect(rect: PlanRect, fill: string): SVGRectElement {
  return svgEl('rect', {
    x: String(rect.fromX),
    y: String(-rect.toY),
    width: String(rect.toX - rect.fromX),
    height: String(rect.toY - rect.fromY),
    fill,
  });
}

/** Routes in drawing order, so that track over other track is on top. */
function lowestFirst({ routes, connectors }: PieceType): RouteDef[] {
  const heightOf = (route: RouteDef) =>
    connectors.find((item) => item.id === route.from)?.z ?? 0;
  return [...routes].sort((a, b) => heightOf(a) - heightOf(b));
}

/** Draw a catalog piece as SVG, including peg and socket ends. */
export function pieceThumb(piece: PieceType, widthPx = 92, heightPx = 52): SVGSVGElement {
  const box = bounds(piece);
  const width = Math.max(24, box.maxX - box.minX);
  const height = Math.max(24, box.maxY - box.minY);
  const svg = svgEl('svg', {
    viewBox: `${box.minX} ${box.minY} ${width} ${height}`,
    width: String(widthPx),
    height: String(heightPx),
    preserveAspectRatio: 'xMidYMid meet',
    'aria-hidden': 'true',
    class: 'piece-thumb',
  });
  if (piece.footprint) {
    const { widthMm, depthMm, color, annex } = piece.footprint;
    if (annex)
      svg.append(planRect(annex, `#${annex.color.toString(16).padStart(6, '0')}`));
    svg.append(
      svgEl('rect', {
        x: String(-widthMm / 2),
        y: String(-depthMm / 2),
        width: String(widthMm),
        height: String(depthMm),
        rx: '3',
        fill: cssColor(color),
        stroke: '#3a2a1c',
        'stroke-width': '2',
        class: 'piece-footprint',
      }),
    );
  }
  const outline = solidBodyOutline(piece);
  if (outline) {
    const points = outline.map(({ x, y }) => `${x.toFixed(2)} ${(-y).toFixed(2)}`);
    svg.append(
      svgEl('path', {
        d: `M ${points.join(' L ')} Z`,
        fill: '#c9955a',
        class: 'piece-body',
      }),
    );
  }
  const seen = new Set<string>();
  for (const route of lowestFirst(piece)) {
    for (const segment of route.segments) {
      const d = pathD(segment);
      if (seen.has(d)) continue;
      seen.add(d);
      // A solid piece already has its wood; only its grooves follow the routes.
      if (!outline) {
        svg.append(
          svgEl('path', {
            d,
            fill: 'none',
            stroke: '#c9955a',
            'stroke-width': String(TRACK_WIDTH_MM),
            'stroke-linecap': 'butt',
          }),
        );
      }
      svg.append(
        svgEl('path', {
          d,
          fill: 'none',
          stroke: '#5c4030',
          'stroke-width': '6',
          'stroke-linecap': 'butt',
        }),
      );
    }
  }
  const plan = destinationPlan(piece.id);
  for (const base of plan?.bases ?? []) svg.append(planRect(base, '#c9955a'));
  for (const building of plan?.buildings ?? []) {
    const fill = cssColor(building.color);
    svg.append(planRect(building, fill));
  }
  if (piece.id === 'dest_sawmill') {
    for (const part of SAWMILL_PLAN) svg.append(planRect(part, cssColor(part.color)));
    const { fromMm: fromX, toMm: toX } = TRAY;
    const middle = {
      fromX,
      toX,
      fromY: SAWMILL_UPPER_Y_MM - 20,
      toY: SAWMILL_UPPER_Y_MM + 20,
    };
    svg.append(planRect(middle, '#17704c'));
  }
  if (piece.category === 'buffer') {
    svg.append(
      svgEl('rect', {
        x: '16',
        y: '-14',
        width: '10',
        height: '28',
        rx: '2',
        fill: '#8a6234',
      }),
    );
  }
  for (const connector of piece.connectors) drawConnector(svg, connector);
  return svg;
}

export function thumbMarkupSummary(piece: PieceType): {
  male: number;
  female: number;
  routes: number;
} {
  return {
    male: piece.connectors.filter((item) => item.gender === 'male').length,
    female: piece.connectors.filter((item) => item.gender === 'female').length,
    routes: piece.routes.length,
  };
}
