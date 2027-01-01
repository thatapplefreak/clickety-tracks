import { geometryOf } from '../catalog/geometry';
import { worldConnectors } from '../geometry/pose';
import { quantityOf, usedCounts } from '../layout/collection';
import {
  gendersMate,
  nearbyLikeGenderPairs,
  validateConnections,
} from '../layout/connections';
import { unusedConnectors } from '../layout/graph';
import type { Collection, Layout, PlacedPiece } from '../layout/types';
import { pieceSamples } from '../suggest/validate';

/**
 * Issue shape the editor overlay consumes.
 * Core has not published a layout-validation API yet, so this adapter
 * produces the documented categories until that function lands.
 */
export type IssueCode =
  'open' | 'gender' | 'unsupported' | 'overlap' | 'off-table' | 'shortfall';

export interface EditorIssue {
  code: IssueCode;
  message: string;
  pieceIds: string[];
  x: number;
  y: number;
}

const OVERLAP_MM = 32;
const JOINT_CLEAR_MM = 24;
const GRADE_CLEAR_MM = 8;
const TABLE_MARGIN_MM = 4;

export function validateEditorLayout(
  layout: Layout,
  collection: Collection,
): EditorIssue[] {
  const issues: EditorIssue[] = [];
  issues.push(...openIssues(layout));
  issues.push(...genderIssues(layout));
  issues.push(...unsupportedIssues(layout));
  issues.push(...overlapIssues(layout));
  issues.push(...offTableIssues(layout));
  issues.push(...shortfallIssues(layout, collection));
  return issues;
}

function openIssues(layout: Layout): EditorIssue[] {
  const issues: EditorIssue[] = [];
  for (const open of unusedConnectors(layout)) {
    const piece = layout.pieces.find((item) => item.id === open.pieceId);
    if (!piece) continue;
    if (piece.geometry.category === 'buffer') continue;
    const connector = worldConnectors(piece, geometryOf(piece)).find(
      (item) => item.connectorId === open.connectorId,
    );
    if (!connector) continue;
    issues.push({
      code: 'open',
      message: `Open end on ${piece.geometry.name}`,
      pieceIds: [piece.id],
      x: connector.position.x,
      y: connector.position.y,
    });
  }
  return issues;
}

function genderIssues(layout: Layout): EditorIssue[] {
  const issues: EditorIssue[] = [];
  for (const error of validateConnections(layout)) {
    if (!error.includes('adapter') && !error.includes('joins')) continue;
    const connection = layout.connections.find((item) => error.includes(item.id));
    const piece = layout.pieces.find((item) => item.id === connection?.aPieceId);
    issues.push({
      code: 'gender',
      message: error.includes('adapter') ? error : `${error}. Add an adapter.`,
      pieceIds: connection ? [connection.aPieceId, connection.bPieceId] : [],
      x: piece?.x ?? 0,
      y: piece?.y ?? 0,
    });
  }
  for (const pair of nearbyLikeGenderPairs(layout.pieces)) {
    if (gendersMate(pair.a, pair.b)) continue;
    issues.push({
      code: 'gender',
      message: `${pair.a.gender} end meets ${pair.b.gender} end. Add an adapter.`,
      pieceIds: [pair.a.pieceId, pair.b.pieceId],
      x: (pair.a.position.x + pair.b.position.x) / 2,
      y: (pair.a.position.y + pair.b.position.y) / 2,
    });
  }
  return issues;
}

function unsupportedIssues(layout: Layout): EditorIssue[] {
  const issues: EditorIssue[] = [];
  const elevated = layout.pieces.filter((piece) => minConnectorZ(piece) > 2);
  if (elevated.length === 0) return issues;
  const neighbors = adjacency(layout);
  const supported = new Set<string>();
  const queue = layout.pieces
    .filter(
      (piece) =>
        piece.geometry.category === 'ramp' || piece.geometry.category === 'riser',
    )
    .map((piece) => piece.id);
  while (queue.length > 0) {
    const id = queue.pop()!;
    if (supported.has(id)) continue;
    supported.add(id);
    for (const next of neighbors.get(id) ?? []) queue.push(next);
  }
  for (const piece of elevated) {
    if (supported.has(piece.id)) continue;
    if (piece.geometry.category === 'ramp' || piece.geometry.category === 'riser') {
      continue;
    }
    issues.push({
      code: 'unsupported',
      message: `${piece.geometry.name} is raised with no ramp or riser support`,
      pieceIds: [piece.id],
      x: piece.x,
      y: piece.y,
    });
  }
  return issues;
}

function overlapIssues(layout: Layout): EditorIssue[] {
  const issues: EditorIssue[] = [];
  const samples = layout.pieces.map((piece) => ({
    piece,
    points: pieceSamples(piece),
    joints: worldConnectors(piece, geometryOf(piece)),
  }));
  const connected = new Set(
    layout.connections.map((connection) =>
      [connection.aPieceId, connection.bPieceId].sort().join('|'),
    ),
  );
  for (let i = 0; i < samples.length; i += 1) {
    for (let j = i + 1; j < samples.length; j += 1) {
      const a = samples[i]!;
      const b = samples[j]!;
      const joined = connected.has([a.piece.id, b.piece.id].sort().join('|'));
      let hit: { x: number; y: number } | null = null;
      for (const pa of a.points) {
        for (const pb of b.points) {
          if (Math.abs(pa.z - pb.z) >= GRADE_CLEAR_MM) continue;
          if (Math.hypot(pa.x - pb.x, pa.y - pb.y) >= OVERLAP_MM) continue;
          if (joined && nearJoint(pa, a.joints)) continue;
          if (joined && nearJoint(pb, b.joints)) continue;
          hit = { x: (pa.x + pb.x) / 2, y: (pa.y + pb.y) / 2 };
          break;
        }
        if (hit) break;
      }
      if (!hit) continue;
      issues.push({
        code: 'overlap',
        message: `${a.piece.geometry.name} overlaps ${b.piece.geometry.name}`,
        pieceIds: [a.piece.id, b.piece.id],
        x: hit.x,
        y: hit.y,
      });
    }
  }
  return issues;
}

function offTableIssues(layout: Layout): EditorIssue[] {
  const halfW = layout.table.widthMm / 2;
  const halfD = layout.table.depthMm / 2;
  const issues: EditorIssue[] = [];
  for (const piece of layout.pieces) {
    const outside = worldConnectors(piece, geometryOf(piece)).some(
      (connector) =>
        Math.abs(connector.position.x) > halfW - TABLE_MARGIN_MM ||
        Math.abs(connector.position.y) > halfD - TABLE_MARGIN_MM,
    );
    if (!outside) continue;
    issues.push({
      code: 'off-table',
      message: `${piece.geometry.name} sits off the table`,
      pieceIds: [piece.id],
      x: piece.x,
      y: piece.y,
    });
  }
  return issues;
}

function shortfallIssues(layout: Layout, collection: Collection): EditorIssue[] {
  const used = usedCounts(layout);
  const issues: EditorIssue[] = [];
  for (const [typeId, count] of Object.entries(used)) {
    const owned = quantityOf(collection, typeId);
    if (count <= owned) continue;
    const piece = layout.pieces.find((item) => item.typeId === typeId);
    issues.push({
      code: 'shortfall',
      message: `Using ${count} ${piece?.geometry.name ?? typeId}, and you own ${owned}`,
      pieceIds: layout.pieces
        .filter((item) => item.typeId === typeId)
        .map((item) => item.id),
      x: piece?.x ?? 0,
      y: piece?.y ?? 0,
    });
  }
  return issues;
}

function minConnectorZ(piece: PlacedPiece): number {
  const connectors = worldConnectors(piece, geometryOf(piece));
  if (connectors.length === 0) return piece.z;
  return Math.min(...connectors.map((connector) => connector.z));
}

function adjacency(layout: Layout): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const connection of layout.connections) {
    const a = map.get(connection.aPieceId) ?? [];
    a.push(connection.bPieceId);
    map.set(connection.aPieceId, a);
    const b = map.get(connection.bPieceId) ?? [];
    b.push(connection.aPieceId);
    map.set(connection.bPieceId, b);
  }
  return map;
}

function nearJoint(
  point: { x: number; y: number },
  joints: { position: { x: number; y: number } }[],
): boolean {
  return joints.some(
    (joint) =>
      Math.hypot(point.x - joint.position.x, point.y - joint.position.y) <=
      JOINT_CLEAR_MM,
  );
}

export function issueLabel(code: IssueCode): string {
  switch (code) {
    case 'open':
      return 'Open end';
    case 'gender':
      return 'Needs adapter';
    case 'unsupported':
      return 'Unsupported';
    case 'overlap':
      return 'Overlap';
    case 'off-table':
      return 'Off table';
    case 'shortfall':
      return 'Shortfall';
  }
}
