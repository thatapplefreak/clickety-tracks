import { describe, expect, it } from 'vitest';
import { tryGetPieceType } from '../src/catalog/catalog';
import { FLEX_DISTANCE_MM } from '../src/catalog/dimensions';
import { geometryOf } from '../src/catalog/geometry';
import { sampleCenterline } from '../src/geometry/paths';
import { transformSegments } from '../src/geometry/pose';
import { rebuildConnections } from '../src/layout/connections';
import { createWorkspace, parseWorkspace } from '../src/layout/document';
import { isElevated } from '../src/layout/elevation';
import {
  coversTrack,
  footprint,
  insideTable,
  objectsOverlap,
  presetOf,
} from '../src/layout/objects';
import type { Layout } from '../src/layout/types';
import { validateLayout } from '../src/layout/validate';
import { DESTINATION_LAYOUTS, PLAY_TABLE } from '../src/presets/destinations';
import { TrackLine } from '../src/presets/track-line';
import { createTrainsOnLayout } from '../src/train/follower';
import { Table } from './train-layouts';

const byId = (id: string) => DESTINATION_LAYOUTS.find((item) => item.id === id)!;

/** Steps the trains until each has left its first piece and come back `laps` times. */
function runLaps(layout: Layout, laps: number): Table {
  const table = new Table(layout, createTrainsOnLayout(layout));
  const start = new Map(table.trains.map((train) => [train.id, train.pieceId]));
  const last = new Map(start);
  const done = new Map(table.trains.map((train) => [train.id, 0]));
  table.until(() => {
    for (const train of table.trains) {
      if (train.pieceId === last.get(train.id)) continue;
      last.set(train.id, train.pieceId);
      if (train.pieceId === start.get(train.id)) {
        done.set(train.id, done.get(train.id)! + 1);
      }
    }
    return [...done.values()].every((count) => count >= laps);
  }, 400);
  return table;
}

describe('destination layouts', () => {
  it('has 15 layouts with their own ids and names, and no private details', () => {
    expect(DESTINATION_LAYOUTS).toHaveLength(15);
    expect(new Set(DESTINATION_LAYOUTS.map((item) => item.id)).size).toBe(15);
    expect(new Set(DESTINATION_LAYOUTS.map((item) => item.name)).size).toBe(15);
    for (const { name, description } of DESTINATION_LAYOUTS) {
      expect(name).toMatch(/^Classic Sodor /);
      expect(`${name} ${description}`).not.toMatch(/collection|catalog|value|\$/i);
    }
  });

  it.each(DESTINATION_LAYOUTS)('$id passes every check on a play table', (item) => {
    const layout = item.build();
    expect(layout.name).toBe(item.name);
    expect(layout.table).toEqual(PLAY_TABLE);
    expect(validateLayout(layout)).toEqual([]);
    for (const { flexMm } of layout.connections) {
      expect(flexMm).toBeLessThan(FLEX_DISTANCE_MM);
    }
    // All of the wood is on the table, not only the middle of each piece.
    for (const piece of layout.pieces) {
      for (const route of geometryOf(piece).routes) {
        for (const at of sampleCenterline(transformSegments(piece, route.segments), 8)) {
          expect(Math.abs(at.x) + 20).toBeLessThan(PLAY_TABLE.widthMm / 2);
          expect(Math.abs(at.y) + 20).toBeLessThan(PLAY_TABLE.depthMm / 2);
        }
      }
    }
  });

  it.each(DESTINATION_LAYOUTS)('$id lists real pieces to add, which it uses', (item) => {
    const layout = item.build();
    for (const { typeId, quantity } of item.piecesToAdd) {
      expect(tryGetPieceType(typeId)).toBeTruthy();
      const used = layout.pieces.filter((piece) => piece.typeId === typeId);
      expect(used).toHaveLength(quantity);
    }
    expect(item.description.includes('Pieces to add')).toBe(item.piecesToAdd.length > 0);
  });

  it.each(DESTINATION_LAYOUTS)('$id keeps its objects clear of the track', (item) => {
    const layout = item.build();
    expect(layout.objects.some((object) => object.kind === 'building')).toBe(true);
    layout.objects.forEach((object, index) => {
      const at = `${object.name} at ${object.x}, ${object.y}`;
      for (const corner of footprint(object)) {
        expect(insideTable(layout, corner.x, corner.y), at).toBe(true);
      }
      for (const other of layout.objects.slice(index + 1)) {
        expect(objectsOverlap(object, other), `${at}, ${other.name}`).toBe(false);
      }
      if (['crane', 'grain_mill'].includes(presetOf(object).id)) {
        expectOverOneTrack(layout, object);
      } else {
        expect(coversTrack(layout, object, 4), at).toBe(false);
      }
    });
  });

  it.each(DESTINATION_LAYOUTS)('$id runs every train round for two laps', (item) => {
    const layout = item.build();
    const table = runLaps(layout, 2);
    expect(table.trains).toHaveLength(layout.trains.length);
    expect(table.events).toEqual([]);
    for (const train of table.trains) expect(train.motion).toBe('running');
  });

  it.each(DESTINATION_LAYOUTS)(
    '$id survives a save and a rebuild of its joints',
    (item) => {
      const layout = item.build();
      const saved = JSON.parse(JSON.stringify(createWorkspace(layout))) as unknown;
      const [loaded] = parseWorkspace(saved).layouts;
      expect(validateLayout(loaded!)).toEqual([]);
      expect(loaded!.objects).toEqual(layout.objects);
      const track = layout.pieces.filter(
        (piece) => geometryOf(piece).category !== 'tunnel',
      );
      expect(rebuildConnections(track)).toHaveLength(layout.connections.length);
    },
  );

  it('sends trains both ways round the sidings that rejoin', () => {
    for (const id of [
      'cargo-yard',
      'station-passing-loop',
      'farm-line',
      'whole-island',
      'knapford-station',
      'quarry-line',
    ]) {
      const layout = byId(id).build();
      const table = new Table(layout, createTrainsOnLayout(layout));
      const visited = new Set<string>();
      table.run(150, () => table.trains.forEach((train) => visited.add(train.pieceId)));
      const missed = layout.pieces.filter(
        (piece) => !visited.has(piece.id) && geometryOf(piece).category !== 'tunnel',
      );
      // Only the sawmill and quarry branches, which end at a buffer, are left alone.
      const branch: Record<string, number> = { 'whole-island': 6, 'quarry-line': 4 };
      expect(missed.length, id).toBe(branch[id] ?? 0);
    }
  });

  it('carries one track over another on the bridges', () => {
    for (const [id, typeId] of [
      ['stone-bridge-eight', 'bridge_stone'],
      ['lifting-bridge-harbour', 'bridge_lifting'],
      ['whole-island', 'bridge_stone'],
    ] as const) {
      const { pieces } = byId(id).build();
      const bridge = pieces.find((piece) => piece.typeId === typeId)!;
      const under = pieces.filter(
        (piece) =>
          !isElevated(piece) && Math.hypot(piece.x - bridge.x, piece.y - bridge.y) < 110,
      );
      expect(under.length, id).toBeGreaterThan(0);
    }
  });
});

describe('track line', () => {
  it('refuses two ends of one kind, and names it does not know', () => {
    expect(() => new TrackLine('t').lay(['8in', 'buffer'])).toThrow('needs an adapter');
    expect(() => new TrackLine('t').lay(['8in'], { from: 'yard.main' })).toThrow(
      'No piece named',
    );
  });
});

/** The crane and the grain mill stand astride a track, which runs along their X. */
function expectOverOneTrack(layout: Layout, object: Layout['objects'][number]): void {
  const half = presetOf(object).widthMm / 2;
  const cos = Math.cos(object.rotation);
  const sin = Math.sin(object.rotation);
  const below = layout.pieces.flatMap((piece) =>
    geometryOf(piece).routes.flatMap((route) =>
      sampleCenterline(transformSegments(piece, route.segments), 8)
        .map(({ x, y }) => ({ dx: x - object.x, dy: y - object.y }))
        .map(({ dx, dy }) => ({
          along: dx * cos + dy * sin,
          across: dy * cos - dx * sin,
        }))
        .filter(
          ({ along, across }) =>
            Math.abs(along) < half &&
            Math.abs(across) < presetOf(object).depthMm / 2 + 20,
        ),
    ),
  );
  expect(below.length).toBeGreaterThan(3);
  for (const { across } of below) expect(Math.abs(across)).toBeLessThan(4);
}
