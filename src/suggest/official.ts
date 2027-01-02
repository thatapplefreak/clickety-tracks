// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { FLEX_DISTANCE_MM, FLEX_HEADING_RAD } from '../catalog/dimensions';
import type { WorldConnector } from '../geometry/pose';
import { angleDelta, rotate, vec, type Vec2 } from '../geometry/vec';
import type { Layout, PlacedPiece, TableSize } from '../layout/types';
import { TrackBuilder, rekeyConnections, type BuilderIds } from './builder';
import { followEachOther } from './follow';
import { countOf } from './inventory';
import { finishMotif, type BuiltMotif } from './motifs';
import { OFFICIAL_LAYOUTS, type OfficialLayout } from './official-layouts';
import { createIdFactory } from './rng';
import { settleJoints, worldEnd, type End, type Joint } from './settle';
import type { Inventory, OfficialCredit } from './types';
import { layoutExtent } from './validate';

const BY_ID = new Map(OFFICIAL_LAYOUTS.map((item) => [item.id, item]));

/** The layout's entry, or undefined when the id is not an official layout. */
export function officialLayout(id: string | undefined): OfficialLayout | undefined {
  return id === undefined ? undefined : BY_ID.get(id);
}

/** What to tell people about where an official layout comes from. */
export function officialCredit(id: string | undefined): OfficialCredit | undefined {
  const entry = officialLayout(id);
  if (!entry) return undefined;
  return {
    setName: entry.brandLabels[0]!,
    ...entry.source,
    ...(entry.unconfirmed && entry.notes ? { unconfirmed: entry.notes } : {}),
  };
}

/** Build one official layout, or null when the pieces or the table fall short. */
export function buildOfficialLayout(
  id: string,
  inventory: Inventory,
  table: TableSize,
  ids: BuilderIds,
): BuiltMotif | null {
  const entry = officialLayout(id);
  if (!entry) return null;
  const owns = entry.required.every(
    (item) => countOf(inventory, item.typeId) >= item.quantity,
  );
  if (!owns) return null;
  const layout = solvedLayout(entry);
  if (!layout) return null;
  const needed = layoutExtent(layout);
  if (needed.widthMm > table.widthMm || needed.depthMm > table.depthMm) return null;
  const copy = copyLayout(layout, table, ids);
  return { name: entry.name, templateId: id, layout: alternateFirst(entry, copy) };
}

/**
 * Trains take each way round in turn where the first switch splits the loop. They
 * follow each other with safe running on, so taking turns never sends one into the
 * other.
 */
function alternateFirst(entry: OfficialLayout, layout: Layout): Layout {
  const [first, ...rest] = layout.pieces;
  if (!entry.alternateFirst || !first) return layout;
  return followEachOther({
    ...layout,
    pieces: [{ ...first, switchMode: 'alternate' }, ...rest],
  });
}

/** Each layout is the same every time, and suggestions ask for them many times over. */
const solved = new Map<string, Layout | null>();

function solvedLayout(entry: OfficialLayout): Layout | null {
  const known = solved.get(entry.id);
  if (known !== undefined) return known;
  const layout = solve(entry)?.layout ?? null;
  solved.set(entry.id, layout);
  return layout;
}

/** A copy for one table with its own ids. */
function copyLayout(layout: Layout, table: TableSize, ids: BuilderIds): Layout {
  const id = ids.next('layout');
  const pieceIds = new Map(layout.pieces.map((piece) => [piece.id, ids.next('p')]));
  const connections = layout.connections.map((joint) => ({
    ...joint,
    aPieceId: pieceIds.get(joint.aPieceId)!,
    bPieceId: pieceIds.get(joint.bPieceId)!,
  }));
  return {
    ...layout,
    id,
    table: { ...table },
    pieces: layout.pieces.map((piece) => ({ ...piece, id: pieceIds.get(piece.id)! })),
    connections: rekeyConnections(connections, id),
    trains: layout.trains.map((train, i) => ({ ...train, id: ids.next(`train${i}`) })),
  };
}

const ROOMY: TableSize = { widthMm: 5000, depthMm: 5000 };

/** Lay the track from exactly the required pieces and close its loops. */
function solve(entry: OfficialLayout): BuiltMotif | null {
  const inventory = Object.fromEntries(
    entry.required.map((item) => [item.typeId, item.quantity]),
  );
  const builder = new TrackBuilder(inventory, { next: createIdFactory(1) });
  const first = builder.placeFirst(entry.first.typeId, {
    x: 0,
    y: 0,
    rotation: ((entry.turnDeg ?? 0) * Math.PI) / 180,
  });
  if (!first) return null;
  const named = new Map<string, PlacedPiece>();
  /** An end of the first piece, or of a named one when written `name.end`. */
  const endAt = (ref: string): End => {
    const [name, connectorId] = ref.split('.') as [string, string?];
    if (!connectorId) return { piece: first, connectorId: name };
    const piece = named.get(name);
    if (!piece) throw new Error(`No piece named ${name} in ${entry.id}`);
    return { piece, connectorId };
  };
  // Loops that share track have to settle together, once all of it is laid.
  const branched = entry.runs.some((run) => run.steps.some((step) => step.name));
  const all: Joint[] = [];
  for (const run of entry.runs) {
    const joints: Joint[] = [];
    let end = endAt(run.from);
    for (const step of run.steps) {
      const enter = step.enter ?? 'a';
      const piece = builder.attach(
        step.typeId,
        end.piece,
        end.connectorId,
        enter,
        step.flipped,
      );
      if (!piece) return null;
      if (step.name) named.set(step.name, piece);
      joints.push([end, { piece, connectorId: enter }]);
      end = { piece, connectorId: step.exit ?? 'b' };
    }
    if (run.closes) {
      joints.push([end, endAt(run.closes)]);
      if (!branched) closeLoop(joints);
    }
    for (const [, { piece }] of run.closes ? joints.slice(0, -1) : joints) {
      piece.y += run.shiftMm ?? 0;
    }
    all.push(...joints);
  }
  if (branched) {
    const { under } = entry;
    settleJoints(
      builder.pieces,
      all,
      under && { bridge: named.get(under.bridge)!, track: endAt(under.track) },
    );
  }
  return finishMotif(builder, inventory, ROOMY, entry.name, entry.id);
}

const CLOSE_PASSES = 6;
const CLOSED_MM = 0.01;

/**
 * Close a loop by turning and stretching every joint a little, as a hand-built loop
 * does. Real sets rarely close exactly. This picks the smallest play that works; the
 * caller still checks every joint against the normal limits.
 */
function closeLoop(joints: Joint[]): void {
  for (let pass = 0; pass < CLOSE_PASSES; pass += 1) {
    const [last, goal] = joints[joints.length - 1]!.map(worldEnd) as [
      WorldConnector,
      WorldConnector,
    ];
    const gapX = goal.position.x - last.position.x;
    const gapY = goal.position.y - last.position.y;
    const turn = angleDelta(goal.heading + Math.PI, last.heading);
    if (Math.hypot(gapX, gapY) < CLOSED_MM && Math.abs(turn) < 1e-5) return;

    // Turning joint i swings the loose end around it. Least squares, weighted by play.
    const arms = joints.map(([end]) => {
      const { x, y } = worldEnd(end).position;
      return { x: -(last.position.y - y), y: last.position.x - x };
    });
    const bend = FLEX_HEADING_RAD ** 2;
    const stretch = FLEX_DISTANCE_MM ** 2;
    const sum = (value: (arm: Vec2) => number) =>
      arms.reduce((total, arm) => total + value(arm) * bend, 0);
    const own = stretch * joints.length;
    const xy = sum((arm) => arm.x * arm.y);
    const [px, py, pt] = solve3(
      [
        [sum((arm) => arm.x ** 2) + own, xy, sum((arm) => arm.x)],
        [xy, sum((arm) => arm.y ** 2) + own, sum((arm) => arm.y)],
        [sum((arm) => arm.x), sum((arm) => arm.y), sum(() => 1)],
      ],
      [gapX, gapY, turn],
    );
    const pivots = joints.map(([end]) => worldEnd(end).position);
    // From the far end back, so each joint moves everything after it as one.
    for (let i = joints.length - 2; i >= 0; i -= 1) {
      const angle = bend * (arms[i]!.x * px + arms[i]!.y * py + pt);
      for (const [, { piece }] of joints.slice(i, -1)) {
        turnAbout(piece, pivots[i]!, angle);
        piece.x += stretch * px;
        piece.y += stretch * py;
      }
    }
  }
}

function turnAbout(piece: PlacedPiece, pivot: Vec2, angle: number): void {
  const arm = rotate(vec(piece.x - pivot.x, piece.y - pivot.y), angle);
  piece.x = pivot.x + arm.x;
  piece.y = pivot.y + arm.y;
  piece.rotation += angle;
}

type Row = [number, number, number];

/** Solve a 3 by 3 system by Cramer's rule. */
function solve3(rows: [Row, Row, Row], values: Row): Row {
  const whole = determinant(rows);
  const part = (column: number) =>
    determinant(
      rows.map((row, i) => row.map((cell, j) => (j === column ? values[i]! : cell))),
    ) / whole;
  return [part(0), part(1), part(2)];
}

function determinant(m: number[][]): number {
  const [a, b, c] = m as [Row, Row, Row];
  return (
    a[0] * (b[1] * c[2] - b[2] * c[1]) -
    a[1] * (b[0] * c[2] - b[2] * c[0]) +
    a[2] * (b[0] * c[1] - b[1] * c[0])
  );
}
