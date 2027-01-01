import { describe, expect, it } from 'vitest';
import { connectorsMate } from '../src/layout/connections';
import { insideTable, placeObject } from '../src/layout/objects';
import { buildOvalLayout, buildRampDemoLayout } from '../src/layout/samples';
import { worldConnector } from '../src/geometry/pose';
import { geometryOf } from '../src/catalog/geometry';
import { createTrainsOnLayout, poseOnTrain } from '../src/train/follower';
import { gradeFactor, trafficDelta } from '../src/train/traffic';
import { makePlacedPiece } from '../src/layout/piece';

describe('round 3 simulation', () => {
  it('starts two trains on a sample layout', () => {
    const layout = buildOvalLayout();
    expect(layout.trains).toHaveLength(2);
    expect(createTrainsOnLayout(layout)).toHaveLength(2);
  });

  it('slows a train climbing the ramp', () => {
    const layout = buildRampDemoLayout();
    const ramp = layout.pieces.find((piece) => piece.typeId === 'ramp_ascending')!;
    const train = {
      id: 't',
      pieceId: ramp.id,
      routeId: 'through',
      distanceMm: 40,
      direction: 1 as const,
      cars: [{ kind: 'engine' as const, lengthMm: 78 }],
    };
    expect(gradeFactor(layout, train)).toBeLessThan(1);
    const pose = poseOnTrain(layout, train)!;
    expect(pose.z).toBeGreaterThan(0);
  });

  it('stops a train when another engine is close ahead', () => {
    const layout = buildOvalLayout();
    const [a, b] = createTrainsOnLayout(layout);
    const pose = poseOnTrain(layout, a!)!;
    const blocker = {
      ...b!,
      pieceId: a!.pieceId,
      routeId: a!.routeId,
      distanceMm: a!.distanceMm + 40,
      direction: a!.direction,
    };
    expect(trafficDelta(layout, a!, [blocker], 20)).toBe(0);
    expect(pose).toBeTruthy();
  });

  it('refuses a joint whose connector heights do not match', () => {
    const ramp = makePlacedPiece('ramp_ascending', { x: 0, y: 0 });
    const flat = makePlacedPiece('straight_medium', { x: 180, y: 0, z: 0 });
    const high = worldConnector(
      ramp,
      geometryOf(ramp).connectors.find((c) => c.id === 'b')!,
    );
    const female = worldConnector(
      flat,
      geometryOf(flat).connectors.find((c) => c.id === 'a')!,
    );
    expect(connectorsMate(high, female)).toBe(false);
  });

  it('places a station only inside the table', () => {
    const layout = buildOvalLayout();
    expect(insideTable(layout, 0, 0)).toBe(true);
    expect(() => placeObject(layout, 'station', 5000, 0)).toThrow(/outside/);
    expect(placeObject(layout, 'station', 40, 40).objects).toHaveLength(
      layout.objects.length + 1,
    );
  });
});
