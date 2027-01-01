// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import {
  FLEX_DISTANCE_MM,
  FLEX_HEADING_RAD,
  TRACK_WIDTH_MM,
} from '../catalog/dimensions';
import { geometryOf } from '../catalog/geometry';
import { sampleCenterline } from '../geometry/paths';
import { transformSegments, worldConnector } from '../geometry/pose';
import { profileHeight } from '../geometry/profile';
import {
  connectorGap,
  gendersMate,
  rebuildConnections,
  validateConnections,
} from '../layout/connections';
import { isSupported, routeProfile } from '../layout/elevation';
import { unusedConnectors } from '../layout/graph';
import { runsThroughWood } from '../layout/underpass';
import type { Layout, PlacedPiece } from '../layout/types';
import { exceedsInventory, usedCounts } from './inventory';
import type { Inventory, LayoutIssue } from './types';

const OVERLAP_MM = TRACK_WIDTH_MM - 8;
const JOINT_CLEAR_MM = 24;
const GRADE_CLEAR_MM = 8;
const TABLE_MARGIN_MM = 8;

export function validateSuggestedLayout(layout: Layout, owned: Inventory): LayoutIssue[] {
  const issues: LayoutIssue[] = [];
  if (layout.pieces.length === 0) {
    issues.push({ code: 'empty', message: 'Layout has no pieces' });
    return issues;
  }

  const used = usedCounts(layout.pieces.map((piece) => piece.typeId));
  const inventoryError = exceedsInventory(used, owned);
  if (inventoryError) {
    issues.push({ code: 'inventory', message: inventoryError });
  }

  const connections =
    layout.connections.length > 0
      ? layout.connections
      : rebuildConnections(layout.pieces);
  const checked = { ...layout, connections };
  for (const error of validateConnections(checked)) {
    const code = error.includes('adapter') || error.includes('joins') ? 'gender' : 'flex';
    issues.push({
      code: error.includes('missing') ? 'connection' : code,
      message: error,
    });
  }

  for (const connection of connections) {
    const aPiece = layout.pieces.find((piece) => piece.id === connection.aPieceId);
    const bPiece = layout.pieces.find((piece) => piece.id === connection.bPieceId);
    if (!aPiece || !bPiece) continue;
    const a = worldConnector(
      aPiece,
      geometryOf(aPiece).connectors.find(
        (connector) => connector.id === connection.aConnectorId,
      )!,
    );
    const b = worldConnector(
      bPiece,
      geometryOf(bPiece).connectors.find(
        (connector) => connector.id === connection.bConnectorId,
      )!,
    );
    if (!gendersMate(a, b)) {
      issues.push({
        code: 'gender',
        message: `Joint ${connection.id} mates ${a.gender} to ${b.gender}`,
      });
    }
    const gap = connectorGap(a, b);
    if (
      gap.distanceMm > FLEX_DISTANCE_MM + 1e-6 ||
      gap.headingRad > FLEX_HEADING_RAD + 1e-6
    ) {
      issues.push({
        code: 'flex',
        message: `Joint ${connection.id} exceeds flex (${gap.distanceMm.toFixed(2)} mm)`,
      });
    }
  }

  const open = unusedConnectors(checked);
  if (open.length > 0) {
    issues.push({
      code: 'open',
      message: `${open.length} connector(s) are still open`,
    });
  }

  for (const piece of layout.pieces) {
    if (isSupported(layout, piece)) continue;
    issues.push({
      code: 'unsupported',
      message: `${piece.typeId} is elevated with no riser support`,
    });
  }

  issues.push(...tableIssues(layout));
  issues.push(...overlapIssues(layout));
  return issues;
}

export function layoutIsValid(layout: Layout, owned: Inventory): boolean {
  return validateSuggestedLayout(layout, owned).length === 0;
}

export function layoutExtent(layout: Layout): {
  widthMm: number;
  depthMm: number;
} {
  let maxX = 0;
  let maxY = 0;
  for (const piece of layout.pieces) {
    for (const sample of pieceSamples(piece)) {
      maxX = Math.max(maxX, Math.abs(sample.x));
      maxY = Math.max(maxY, Math.abs(sample.y));
    }
  }
  return {
    widthMm: Math.ceil((maxX + TABLE_MARGIN_MM) * 2),
    depthMm: Math.ceil((maxY + TABLE_MARGIN_MM) * 2),
  };
}

function tableIssues(layout: Layout): LayoutIssue[] {
  const halfW = layout.table.widthMm / 2;
  const halfD = layout.table.depthMm / 2;
  for (const piece of layout.pieces) {
    for (const sample of pieceSamples(piece)) {
      if (
        Math.abs(sample.x) > halfW - TABLE_MARGIN_MM ||
        Math.abs(sample.y) > halfD - TABLE_MARGIN_MM
      ) {
        return [
          {
            code: 'bounds',
            message: `${piece.typeId} sits outside the ${layout.table.widthMm}×${layout.table.depthMm} mm table`,
          },
        ];
      }
    }
  }
  return [];
}

function overlapIssues(layout: Layout): LayoutIssue[] {
  const samples = layout.pieces.map((piece) => ({
    piece,
    points: pieceSamples(piece),
    joints: geometryOf(piece).connectors.map((connector) =>
      worldConnector(piece, connector),
    ),
  }));
  const connected = connectedPairs(layout);

  for (let i = 0; i < samples.length; i += 1) {
    for (let j = i + 1; j < samples.length; j += 1) {
      const a = samples[i]!;
      const b = samples[j]!;
      const pairKey = [a.piece.id, b.piece.id].sort().join('|');
      const joined = connected.has(pairKey);
      if (!joined && runsThroughWood(a.piece, b.piece)) return [overlapOf(a, b)];
      for (const pa of a.points) {
        for (const pb of b.points) {
          if (Math.abs(pa.z - pb.z) >= GRADE_CLEAR_MM) continue;
          const dist = Math.hypot(pa.x - pb.x, pa.y - pb.y);
          if (dist >= OVERLAP_MM) continue;
          if (joined && nearJoint(pa, a.joints, JOINT_CLEAR_MM)) continue;
          if (joined && nearJoint(pb, b.joints, JOINT_CLEAR_MM)) continue;
          return [overlapOf(a, b)];
        }
      }
    }
  }
  return [];
}

function overlapOf(a: { piece: PlacedPiece }, b: { piece: PlacedPiece }): LayoutIssue {
  return {
    code: 'overlap',
    message: `${a.piece.typeId} overlaps ${b.piece.typeId}`,
  };
}

function connectedPairs(layout: Layout): Set<string> {
  const pairs = new Set<string>();
  const connections =
    layout.connections.length > 0
      ? layout.connections
      : rebuildConnections(layout.pieces);
  for (const connection of connections) {
    pairs.add([connection.aPieceId, connection.bPieceId].sort().join('|'));
  }
  return pairs;
}

function nearJoint(
  point: { x: number; y: number },
  joints: { position: { x: number; y: number } }[],
  radius: number,
): boolean {
  return joints.some(
    (joint) =>
      Math.hypot(point.x - joint.position.x, point.y - joint.position.y) <= radius,
  );
}

export function pieceSamples(piece: PlacedPiece): { x: number; y: number; z: number }[] {
  const geometry = geometryOf(piece);
  const points: { x: number; y: number; z: number }[] = [];
  for (const route of geometry.routes) {
    const world = transformSegments(piece, route.segments);
    const centerline = sampleCenterline(world, 10);
    const profile = routeProfile(piece, route);
    centerline.forEach((point, index) => {
      const t = centerline.length <= 1 ? 0 : index / (centerline.length - 1);
      points.push({ x: point.x, y: point.y, z: piece.z + profileHeight(profile, t) });
    });
  }
  if (points.length === 0) {
    points.push({ x: piece.x, y: piece.y, z: piece.z });
  }
  return points;
}
