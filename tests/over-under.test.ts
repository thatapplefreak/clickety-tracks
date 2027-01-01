import { describe, expect, it } from 'vitest';
import { rebuildConnections } from '../src/layout/connections';
import { emptyLayout } from '../src/layout/document';
import { makePlacedPiece } from '../src/layout/piece';
import type { Layout, PlacedPiece, TrainState } from '../src/layout/types';
import { createTrainOnLayout, PathHistory } from '../src/train/follower';
import { stepSimulation } from '../src/train/sim';
import { detectCrash } from '../src/train/wreck';

const LONG_MM = 216;

/** Long straights either side of the middle, turned by `rotation`. */
function line(name: string, rotation: number, halfMiddle: number): PlacedPiece[] {
  return [-2, -1, 1, 2].map((place) => {
    const along =
      Math.sign(place) * (halfMiddle + LONG_MM / 2 + (Math.abs(place) - 1) * LONG_MM);
    return makePlacedPiece('straight_long', {
      id: `${name}${place}`,
      x: Math.cos(rotation) * along,
      y: Math.sin(rotation) * along,
      rotation,
    });
  });
}

/** A line over a stone bridge, and another through the opening below it. */
function stoneBridgeLayout(): Layout {
  const pieces = [
    makePlacedPiece('bridge_stone', { id: 'bridge', x: 0, y: 0 }),
    makePlacedPiece('straight_long', { id: 'under', x: 0, y: 0, rotation: Math.PI / 2 }),
    ...line('over', 0, 180),
    ...line('low', Math.PI / 2, LONG_MM / 2),
  ];
  return {
    ...emptyLayout('Over and under'),
    table: { widthMm: 1800, depthMm: 1400 },
    pieces,
    connections: rebuildConnections(pieces),
  };
}

function trainAt(
  layout: Layout,
  id: string,
  pieceId: string,
  distanceMm: number,
): TrainState {
  return {
    ...createTrainOnLayout(layout)!,
    id,
    pieceId,
    routeId: 'through',
    distanceMm,
    direction: 1,
    speedMmS: 90,
    targetSpeedMmS: 90,
  };
}

describe('trains over and under a stone bridge', () => {
  it.each([false, true])(
    'never crash, from any of 36 starts (safe running %s)',
    (safeRunning) => {
      const layout = { ...stoneBridgeLayout(), safeRunning };
      const crashed: number[] = [];
      for (let start = 0; start < 36; start += 1) {
        let trains = [
          trainAt(layout, 'high', 'over-1', 180),
          trainAt(layout, 'low', start < 18 ? 'low-2' : 'low-1', (start % 18) * 12),
        ];
        const histories = [new PathHistory(), new PathHistory()];
        let now: Layout = layout;
        let under = false;
        for (let frame = 0; frame < 200; frame += 1) {
          const result = stepSimulation(now, trains, histories, 2.7, 0.03);
          now = result.layout;
          trains = result.trains;
          under ||= trains[1]!.pieceId === 'under';
          if (result.events.some((event) => event.type === 'crash')) {
            crashed.push(start);
            break;
          }
        }
        expect(under).toBe(true);
      }
      expect(crashed).toEqual([]);
    },
  );

  it('only crash near each other when they touch or share joined track', () => {
    const layout = stoneBridgeLayout();
    const beside = makePlacedPiece('straight_long', { id: 'beside', x: 288, y: 40 });
    const withSiding = { ...layout, pieces: [...layout.pieces, beside] };
    const main = trainAt(layout, 'main', 'over1', 108);
    const siding = trainAt(layout, 'siding', 'beside', 108);
    expect(detectCrash(withSiding, [main, siding])).toBeNull();
    const ahead = trainAt(layout, 'ahead', 'over1', 180);
    expect(detectCrash(layout, [main, ahead])).not.toBeNull();
  });

  it('still crash when one follows another up the steepest part', () => {
    const layout = stoneBridgeLayout();
    for (let back = 0; back + 77 <= 360; back += 11) {
      const pair = [back, back + 77].map((at) =>
        trainAt(layout, `at${at}`, 'bridge', at),
      );
      expect(detectCrash(layout, pair)).not.toBeNull();
    }
  });
});
