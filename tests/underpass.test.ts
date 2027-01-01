import { describe, expect, it } from 'vitest';
import { LIFTING_BRIDGE_OPENING_MM } from '../src/catalog/dimensions';
import { underpassOf } from '../src/catalog/geometry';
import { rebuildConnections } from '../src/layout/connections';
import {
  createWorkspace,
  emptyLayout,
  parseWorkspace,
  serializeWorkspace,
} from '../src/layout/document';
import { makePlacedPiece } from '../src/layout/piece';
import { overlapWarning } from '../src/layout/snap';
import type { Layout, PlacedPiece } from '../src/layout/types';
import { runsThroughWood } from '../src/layout/underpass';
import { validateLayout } from '../src/layout/validate';
import { validateSuggestedLayout } from '../src/suggest/validate';
import { oldLiftingBridge } from './train-layouts';

const ACROSS = Math.PI / 2;

function crossing(typeId: string, x: number, pose: Partial<PlacedPiece> = {}) {
  return [
    makePlacedPiece(typeId, { id: 'solid', x: 0, y: 0, ...pose }),
    makePlacedPiece('straight_long', { id: 'low', x, y: 0, rotation: ACROSS }),
  ] as const;
}

function layoutOf(pieces: PlacedPiece[]): Layout {
  return { ...emptyLayout('Under'), pieces, connections: rebuildConnections(pieces) };
}

/** What the layout check, the placing preview, and the suggestion check each say. */
function overlaps([solid, low]: readonly [PlacedPiece, PlacedPiece]): boolean[] {
  const layout = layoutOf([solid, low]);
  return [
    validateLayout(layout).some((issue) => issue.code === 'overlap'),
    overlapWarning(low, [solid]) !== null,
    validateSuggestedLayout(layout, {}).some((issue) => issue.code === 'overlap'),
  ];
}

const CLEAR = [false, false, false];
const BLOCKED = [true, true, true];

describe('track under solid pieces', () => {
  it.each([
    ['the middle of a hill', 'ramp_hill_arch', 0, BLOCKED],
    ['an end ramp of a hill', 'ramp_hill_end', 0, BLOCKED],
    ['the middle of an old hill', 'ramp_hill', 0, BLOCKED],
    ['the side of a hill', 'ramp_hill_arch', 60, BLOCKED],
    ['the middle of the stone bridge', 'bridge_stone', 0, CLEAR],
    ['the foot of the stone bridge', 'bridge_stone', 60, BLOCKED],
    ['the middle of the lifting bridge', 'bridge_lifting', 0, BLOCKED],
    ['the opening of the lifting bridge', 'bridge_lifting', 21, BLOCKED],
    ['the gap in a riser', 'riser_64', 0, CLEAR],
    ['a block of a riser', 'riser_64', 30, BLOCKED],
    ['an open bridge deck', 'bridge_arch', 0, CLEAR],
  ])('checks a crossing under %s', (_name, typeId, x, expected) => {
    const z = typeId === 'bridge_arch' ? 64 : 0;
    expect(overlaps(crossing(typeId, x, { z }))).toEqual(expected);
  });

  it('follows the opening of a turned or flipped bridge', () => {
    // Bridges saved without a lower track of their own let other track through.
    const { geometry } = oldLiftingBridge();
    const old = (x: number, pose: Partial<PlacedPiece> = {}) =>
      overlaps(crossing('bridge_lifting', x, { geometry, ...pose }));
    expect(old(21)).toEqual(CLEAR);
    expect(old(-21, { rotation: Math.PI })).toEqual(CLEAR);
    expect(old(21, { rotation: Math.PI })).toEqual(BLOCKED);
    expect(old(21, { flipped: true })).toEqual(CLEAR);
  });

  it('allows track beside, past the end of, over, and far below a hill', () => {
    const hill = makePlacedPiece('ramp_hill', { id: 'hill', x: 0, y: 0 });
    const straight = (pose: Partial<PlacedPiece>) =>
      makePlacedPiece('straight_long', { x: 0, y: 0, ...pose });
    expect(runsThroughWood(hill, straight({ y: 40 }))).toBe(false);
    expect(runsThroughWood(hill, straight({ x: 129, rotation: ACROSS }))).toBe(false);
    expect(runsThroughWood(hill, straight({ z: 90, rotation: ACROSS }))).toBe(false);
    const raised = { ...hill, z: 64 };
    expect(runsThroughWood(raised, straight({ rotation: ACROSS }))).toBe(false);
  });

  it('does not report pieces that are joined', () => {
    const hill = makePlacedPiece('ramp_hill', { id: 'hill', x: 0, y: 0 });
    const next = makePlacedPiece('straight_long', { id: 'next', x: 216, y: 0 });
    const issues = validateLayout(layoutOf([hill, next]));
    expect(issues.filter((issue) => issue.code === 'overlap')).toEqual([]);
  });

  it('keeps the opening through a save, and knows it for older saves', () => {
    for (const typeId of ['bridge_lifting', 'ramp_hill']) {
      const [solid] = crossing(typeId, 0);
      const doc = createWorkspace(layoutOf([solid]));
      const saved = parseWorkspace(JSON.parse(serializeWorkspace(doc)));
      const loaded = saved.layouts[0]!.pieces[0]!;
      expect(loaded.geometry.underpass).toEqual(solid.geometry.underpass);
      expect(loaded.geometry.underpass).not.toBeUndefined();
      delete loaded.geometry.underpass;
      expect(underpassOf(loaded)).toEqual(solid.geometry.underpass);
    }
    expect(underpassOf(makePlacedPiece('straight_long'))).toBeUndefined();
    const old = oldLiftingBridge();
    delete old.geometry.underpass;
    expect(underpassOf(old)).toEqual(LIFTING_BRIDGE_OPENING_MM);
  });
});
