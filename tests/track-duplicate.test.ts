import { describe, expect, it } from 'vitest';
import {
  deletePieces,
  duplicatePieces,
  placePiece,
  toggleSwitch,
} from '../src/commands/workspace';
import { validateConnections } from '../src/layout/connections';
import {
  activeLayout,
  createWorkspace,
  emptyLayout,
  parseWorkspace,
} from '../src/layout/document';
import { duplicateTrack } from '../src/layout/duplicate';
import { coversTrack, placeObject } from '../src/layout/objects';
import { makePlacedPiece } from '../src/layout/piece';
import { overlapWarning } from '../src/layout/snap';
import type { Layout, PlacedPiece } from '../src/layout/types';
import { READY_LAYOUTS } from '../src/presets/ready';

const layoutOf = (...pieces: PlacedPiece[]): Layout => ({
  ...emptyLayout('Test'),
  pieces,
});
const straight = (id: string, x: number, y: number, more: Partial<PlacedPiece> = {}) =>
  makePlacedPiece('straight_long', { id, x, y, ...more });

describe('duplicating track', () => {
  it('puts a copy of a piece beside it, joined to nothing', () => {
    const before = layoutOf(straight('a', 0, 0));
    const after = duplicateTrack(before, ['a']);
    expect(after.pieces).toHaveLength(2);
    expect(after.pieces[0]).toEqual(before.pieces[0]);
    const copy = after.pieces[1]!;
    expect(copy.id).not.toBe('a');
    expect(copy).toMatchObject({ typeId: 'straight_long', x: 0, rotation: 0 });
    expect(Math.abs(copy.y)).toBeCloseTo(70);
    expect(after.connections).toEqual([]);
    expect(after.revision).toBe(before.revision + 1);
  });

  it('keeps how the piece was set', () => {
    let doc = createWorkspace(emptyLayout('Test'));
    doc = placePiece(doc, 'switch_left', 0, 0, 1, true);
    const id = activeLayout(doc).pieces[0]!.id;
    doc = toggleSwitch(doc, id);
    const { document, copyIds } = duplicatePieces(doc, [id]);
    const [source, copy] = activeLayout(document).pieces;
    expect(copyIds).toEqual([copy!.id]);
    expect({ ...copy, id, x: 0, y: 0 }).toEqual({ ...source, x: 0, y: 0 });
    expect(copy!.geometry).not.toBe(source!.geometry);
    expect(parseWorkspace(JSON.parse(JSON.stringify(document)))).toEqual(document);
  });

  it('keeps the joints inside a group and makes none to other track', () => {
    let doc = createWorkspace(emptyLayout('Test'));
    for (const x of [-216, 0, 216]) doc = placePiece(doc, 'straight_long', x, 0);
    const [a, b] = activeLayout(doc).pieces.map((piece) => piece.id);
    const { document, copyIds } = duplicatePieces(doc, [a!, b!]);
    const layout = activeLayout(document);
    expect(layout.connections).toHaveLength(3);
    const made = layout.connections.at(-1)!;
    expect([made.aPieceId, made.bPieceId].sort()).toEqual([...copyIds].sort());
    expect(validateConnections(layout)).toEqual([]);
  });

  it('looks past track and objects for a free spot', () => {
    const crowded = placeObject(
      layoutOf(straight('a', 0, 0), straight('b', 0, -70)),
      'tree',
      0,
      70,
    );
    const after = duplicateTrack(crowded, ['a']);
    const copy = after.pieces.at(-1)!;
    expect(overlapWarning(copy, crowded.pieces)).toBeNull();
    expect(coversTrack({ ...after, pieces: [copy] }, after.objects[0]!)).toBe(false);
  });

  it('sets raised track down, but leaves it up when its riser comes too', () => {
    const riser = makePlacedPiece('riser_64', { id: 'r', x: 0, y: 0 });
    const layout = layoutOf(riser, straight('deck', 0, 0, { z: 64 }));
    expect(duplicateTrack(layout, ['deck']).pieces.at(-1)!.z).toBe(0);
    expect(
      duplicateTrack(layout, ['deck', 'r'])
        .pieces.slice(2)
        .map((piece) => piece.z),
    ).toEqual([0, 64]);
  });

  it('never hides the copy, even with no room on the table', () => {
    for (const ready of READY_LAYOUTS) {
      const layout = ready.build();
      const after = duplicateTrack(
        layout,
        layout.pieces.map((piece) => piece.id),
      );
      const copy = after.pieces[layout.pieces.length]!;
      const source = layout.pieces[0]!;
      expect(Math.hypot(copy.x - source.x, copy.y - source.y)).toBeGreaterThan(20);
      expect(after.connections, ready.id).toHaveLength(layout.connections.length * 2);
    }
  });

  it('refuses a piece that is not there', () => {
    const layout = layoutOf(straight('a', 0, 0));
    expect(() => duplicateTrack(layout, ['a', 'gone'])).toThrow('Piece not found');
    expect(() => duplicateTrack(layout, [])).toThrow('Piece not found');
  });
});

it('deletes several pieces with their joints', () => {
  let doc = createWorkspace(emptyLayout('Test'));
  for (const x of [-216, 0, 216]) doc = placePiece(doc, 'straight_long', x, 0);
  const [a, b, c] = activeLayout(doc).pieces.map((piece) => piece.id);
  const layout = activeLayout(deletePieces(doc, [a!, b!]));
  expect(layout.pieces.map((piece) => piece.id)).toEqual([c]);
  expect(layout.connections).toEqual([]);
});
