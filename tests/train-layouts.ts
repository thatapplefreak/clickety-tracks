import { geometryOf } from '../src/catalog/geometry';
import { worldConnector } from '../src/geometry/pose';
import { emptyLayout } from '../src/layout/document';
import { makePlacedPiece } from '../src/layout/piece';
import { poseToMate } from '../src/layout/snap';
import type { Layout, PlacedPiece, TrainState } from '../src/layout/types';
import type { SimEvent } from '../src/train/events';
import { PathHistory } from '../src/train/follower';
import { stepSimulation, type SimOptions } from '../src/train/sim';

export const FRAME_S = 1 / 30;
export const ENGINE = { kind: 'engine' as const, lengthMm: 78 };
export const CAR = { kind: 'car' as const, lengthMm: 62 };

/** Lays track end to end for simulation tests. Peg and socket ends are ignored. */
export class TrackLayer {
  readonly pieces: PlacedPiece[] = [];
  readonly connections: Layout['connections'] = [];

  first(id: string, typeId: string): void {
    this.pieces.push(makePlacedPiece(typeId, { id, x: 0, y: 0 }));
  }

  /** Put a piece's `enter` end against an end already laid, written `piece.end`. */
  add(id: string, typeId: string, to: string, enter = 'a'): void {
    const [pieceId, endId] = to.split('.');
    const target = this.pieces.find((item) => item.id === pieceId)!;
    const moving = makePlacedPiece(typeId, { id, x: 0, y: 0 });
    const end = (piece: PlacedPiece, connectorId: string) =>
      geometryOf(piece).connectors.find((item) => item.id === connectorId)!;
    const at = worldConnector(target, end(target, endId!));
    this.pieces.push({ ...moving, ...poseToMate(moving, end(moving, enter), at) });
    this.join(to, `${id}.${enter}`);
  }

  join(a: string, b: string): void {
    const [aPieceId, aConnectorId] = a.split('.');
    const [bPieceId, bConnectorId] = b.split('.');
    this.connections.push({
      id: `c${this.connections.length}`,
      aPieceId: aPieceId!,
      aConnectorId: aConnectorId!,
      bPieceId: bPieceId!,
      bConnectorId: bConnectorId!,
      flexMm: 0,
      flexRad: 0,
    });
  }

  layout(trains: Layout['trains'] = []): Layout {
    const { pieces, connections } = this;
    return { ...emptyLayout('Test'), pieces, connections, trains };
  }
}

/**
 * A lifting bridge as it was saved before it had a lower track of its own, with the socket
 * at the hut's end, `a`, and the peg at the small pier.
 */
export function oldLiftingBridge(pose: Partial<PlacedPiece> = {}): PlacedPiece {
  const whole = makePlacedPiece('bridge_lifting', { x: 0, y: 0, ...pose });
  const { connectors, routes } = whole.geometry;
  return {
    ...whole,
    geometry: {
      ...whole.geometry,
      connectors: connectors
        .slice(0, 2)
        .map((end) => ({ ...end, gender: end.id === 'a' ? 'female' : 'male' })),
      routes: routes.slice(0, 1),
      underpass: { fromMm: -20, toMm: 62 },
    },
  };
}

/** Straight track in a row, joined a to b. */
export function line(typeIds: string[]): TrackLayer {
  const track = new TrackLayer();
  track.first('p0', typeIds[0]!);
  typeIds.slice(1).forEach((typeId, i) => track.add(`p${i + 1}`, typeId, `p${i}.b`));
  return track;
}

/**
 * A loop with a passing siding: `west` and `east` are the switches, `m0` and `m1` the
 * main track between them, and `s0` to `s2` the siding.
 */
export function passingLoop(): TrackLayer {
  const track = new TrackLayer();
  track.first('west', 'switch_left');
  track.add('m0', 'straight_long', 'west.main');
  track.add('m1', 'straight_long', 'm0.b');
  track.add('east', 'switch_right', 'm1.b', 'main');
  track.add('s0', 'curve_large_right', 'west.diverge');
  track.add('s1', 'straight_medium', 's0.b');
  track.add('s2', 'curve_large_right', 's1.b');
  track.join('s2.b', 'east.diverge');
  let end = 'east.stem';
  for (const [i, typeId] of [
    ...Array<string>(4).fill('curve_large_right'),
    ...Array<string>(3).fill('straight_long'),
    'straight_half',
    ...Array<string>(4).fill('curve_large_right'),
  ].entries()) {
    track.add(`r${i}`, typeId, end);
    end = `r${i}.b`;
  }
  track.join(end, 'west.stem');
  return track;
}

export function trainAt(
  id: string,
  pieceId: string,
  distanceMm: number,
  options: Partial<TrainState> = {},
): TrainState {
  const speed = options.speedMmS ?? 90;
  return {
    id,
    pieceId,
    routeId: 'through',
    distanceMm,
    direction: 1,
    cars: [ENGINE, CAR],
    motion: 'running',
    speedMmS: speed,
    targetSpeedMmS: speed,
    ...options,
  };
}

/** A running table: step it and read the trains and events back. */
export class Table {
  readonly histories: PathHistory[];
  readonly events: SimEvent[] = [];
  layout: Layout;

  constructor(
    layout: Layout,
    public trains: TrainState[],
    private readonly options: SimOptions = {},
  ) {
    const defs = trains.map(({ id, cars }) => ({ id, name: id, cars }));
    this.layout = {
      ...layout,
      trains: defs.map((def) => ({
        ...def,
        ...layout.trains.find((item) => item.id === def.id),
      })),
    };
    this.histories = trains.map((train) => {
      const history = new PathHistory();
      history.seed(layout, train);
      return history;
    });
  }

  step(): void {
    const { histories, options } = this;
    const next = stepSimulation(this.layout, this.trains, histories, 3, FRAME_S, options);
    this.layout = next.layout;
    this.trains = next.trains;
    this.events.push(...next.events);
  }

  run(seconds: number, each: () => void = () => {}): void {
    for (let i = 0; i < seconds / FRAME_S; i += 1) {
      this.step();
      each();
    }
  }

  /** Step until something holds; fails when it does not in time. */
  until(done: () => boolean, seconds = 30): void {
    for (let i = 0; i < seconds / FRAME_S; i += 1) {
      if (done()) return;
      this.step();
    }
    throw new Error(`Not reached in ${seconds} s: ${JSON.stringify(this.trains)}`);
  }

  train(id: string): TrainState {
    return this.trains.find((item) => item.id === id)!;
  }

  types(): string[] {
    return this.events.map((event) => event.type);
  }
}
