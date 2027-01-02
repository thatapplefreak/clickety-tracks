// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { geometryOf } from '../catalog/geometry';
import { worldConnector, worldConnectors } from '../geometry/pose';
import { rebuildConnections } from '../layout/connections';
import { makePlacedPiece } from '../layout/piece';
import { poseToMate } from '../layout/snap';
import type { Connection, PlacedPiece } from '../layout/types';

interface StepDef {
  typeId: string;
  /** End the train comes in by, and the end it leaves by. */
  enter?: string;
  exit?: string;
  /** Turn to the right. A curve laid from its far end has to be turned over for this. */
  right?: boolean;
  /** Go down the ramp instead of up. */
  down?: boolean;
  /** Lay the piece turned over, such as a T-switch with its branch on the other side. */
  flip?: boolean;
}

/** One piece of track for each short name. Curves and switches turn as the train sees it. */
const STEPS = {
  'water tower': { typeId: 'dest_water_tower' },
  'signal house': { typeId: 'dest_signal_house' },
  'grain mill': { typeId: 'dest_grain_mill' },
  crane: { typeId: 'dest_crane', enter: 'a1', exit: 'b1' },
  sawmill: { typeId: 'dest_sawmill', enter: 'a_lower' },
  riser: { typeId: 'riser_64' },
  'socket buffer': { typeId: 'buffer_40', enter: 'a' },
  mini: { typeId: 'straight_mini' },
  '2in': { typeId: 'straight_2in' },
  '3in': { typeId: 'straight_half' },
  '4in': { typeId: 'straight_4in' },
  '5.75in': { typeId: 'straight_5_75in' },
  '6in': { typeId: 'straight_6in' },
  '8in': { typeId: 'straight_8in' },
  medium: { typeId: 'straight_medium' },
  long: { typeId: 'straight_long' },
  left: { typeId: 'curve_large' },
  right: { typeId: 'curve_large', right: true },
  'small left': { typeId: 'curve_small' },
  'small right': { typeId: 'curve_small', right: true },
  'two pegs': { typeId: 'adapter_male_male_2in' },
  'two sockets': { typeId: 'adapter_female_female_2in' },
  'long two pegs': { typeId: 'adapter_male_male' },
  up: { typeId: 'ramp_ascending' },
  down: { typeId: 'ramp_ascending', down: true },
  // Laid from its peg and turned over, so that its high end is a socket.
  'up to a socket': { typeId: 'ramp_ascending', enter: 'b', exit: 'a' },
  'lifting bridge': { typeId: 'bridge_lifting' },
  'stone bridge': { typeId: 'bridge_stone' },
  'hill up': { typeId: 'ramp_hill_end_female' },
  hill: { typeId: 'ramp_hill_arch' },
  'hill down': { typeId: 'ramp_hill_end', enter: 'b', exit: 'a' },
  crossing: { typeId: 'crossing', enter: 'w', exit: 'e' },
  turntable: { typeId: 'turntable_4way', enter: 'w', exit: 'e' },
  'shed track': { typeId: 'engine_shed_track', enter: 'a' },
  buffer: { typeId: 'buffer_40_male', enter: 'a' },
  'split left': { typeId: 'switch_left', enter: 'stem', exit: 'main' },
  'small split left': { typeId: 'switch_left_short', enter: 'stem', exit: 'main' },
  'T split left': { typeId: 'switch_t', enter: 'stem', exit: 'main' },
  'Y split': { typeId: 'switch_y', enter: 'stem', exit: 'left' },
  // Going the other way through a switch, the branch on the left is a right-hand one.
  'merge from left': { typeId: 'switch_right', enter: 'main', exit: 'stem' },
  'small merge from left': { typeId: 'switch_right_short', enter: 'main', exit: 'stem' },
  // The T-switch has one hand, so it is turned over to have its branch on this side.
  'T merge from left': { typeId: 'switch_t', enter: 'main', exit: 'stem', flip: true },
  // With sockets on its branches, a switch joins two tracks without an adapter.
  'join from left': { typeId: 'switch_right_sockets', enter: 'main', exit: 'stem' },
  'small join from left': {
    typeId: 'switch_right_short_sockets',
    enter: 'main',
    exit: 'stem',
  },
  'Y up': { typeId: 'switch_y', enter: 'right', exit: 'stem' },
  'turntable up': { typeId: 'turntable_4way', enter: 's', exit: 'n' },
  'Y join': { typeId: 'switch_y_sockets', enter: 'right', exit: 'stem' },
} satisfies Record<string, StepDef>;

export type StepName = keyof typeof STEPS;
/** A step, or a step with a name to refer to its ends by. */
export type Step = StepName | [StepName, name: string];

interface Joint {
  a: PlacedPiece;
  aEnd: string;
  b: PlacedPiece;
  bEnd: string;
}

const SWEEPS = 400;
/** Each move goes this much past its aim, which settles long loops much sooner. */
const OVERSHOOT = 1.9;

/** Lays runs of track end to end, and shares out the gaps where runs meet. */
export class TrackLine {
  readonly pieces: PlacedPiece[] = [];
  private readonly named = new Map<string, PlacedPiece>();
  private readonly joints: Joint[] = [];
  /** Pieces the train goes through from their last end to their first. */
  private readonly backwards = new Set<string>();

  constructor(private readonly idPrefix: string) {}

  /**
   * Lay a run of track. It starts at the end `from`, written `name.end`, or at the
   * middle of the table. Give `to` when its last piece meets an end already laid.
   */
  lay(steps: Step[], { from, to }: { from?: string; to?: string } = {}): this {
    let last = from ? this.end(from) : null;
    for (const step of steps) {
      const [stepName, name] = typeof step === 'string' ? [step] : step;
      const def: StepDef = STEPS[stepName];
      const probe = makePlacedPiece(def.typeId);
      const lastGender = last && this.connector(last).gender;
      const ends = geometryOf(probe).connectors;
      const enter =
        ends.find((item) =>
          def.enter ? item.id === def.enter : item.gender !== lastGender,
        ) ?? ends[0]!;
      if (enter.gender === lastGender) {
        throw new Error(`${stepName} needs an adapter in ${this.idPrefix}`);
      }
      const reversed = enter !== ends[0];
      const turned = def.right ?? def.down ?? false;
      const over = isTurnable(def) && reversed ? !turned : turned;
      const moving = makePlacedPiece(def.typeId, {
        x: 0,
        y: 0,
        id: `${this.idPrefix}_p${this.pieces.length + 1}`,
        flipped: def.flip ? !over : over,
      });
      const piece = last
        ? { ...moving, ...poseToMate(moving, enter, this.connector(last)) }
        : moving;
      this.pieces.push(piece);
      if (name) this.named.set(name, piece);
      if (reversed) this.backwards.add(piece.id);
      if (last) {
        this.joints.push({ a: last.piece, aEnd: last.id, b: piece, bEnd: enter.id });
      }
      const exit = def.exit ?? ends.find((item) => item !== enter)?.id;
      last = { piece, id: exit ?? enter.id };
    }
    if (to && last) {
      const target = this.end(to);
      this.joints.push({
        a: last.piece,
        aEnd: last.id,
        b: target.piece,
        bEnd: target.id,
      });
    }
    return this;
  }

  /** The through line uses lane one. Buffer both sockets on the spare lane. */
  closeCraneLane(name: string): this {
    return this.lay(['buffer'], { from: `${name}.a2` }).lay(['buffer'], {
      from: `${name}.b2`,
    });
  }

  /** Leave the log siding on the first peg and support both elevated stops. */
  closeSawmillTracks(name: string): this {
    return this.lay(['socket buffer'], { from: `${name}.a2_lower` })
      .lay(['riser', 'buffer'], { from: `${name}.a_upper` })
      .lay(['riser', 'buffer'], { from: `${name}.b_upper` });
  }

  /** The track centred on the table, with every gap shared between its joints. */
  finish(): { pieces: PlacedPiece[]; connections: Connection[] } {
    this.relax();
    const points = this.pieces.flatMap((piece) =>
      worldConnectors(piece, geometryOf(piece)).map((item) => item.position),
    );
    const middle = (values: number[]) => (Math.min(...values) + Math.max(...values)) / 2;
    const dx = middle(points.map((point) => point.x));
    const dy = middle(points.map((point) => point.y));
    const pieces = this.pieces.map((piece) => ({
      ...piece,
      x: piece.x - dx,
      y: piece.y - dy,
    }));
    return { pieces, connections: rebuildConnections(pieces) };
  }

  /** Direction along a piece's own route in which the track was laid. */
  directionOf(index: number): 1 | -1 {
    const piece = this.pieces[index];
    return piece && this.backwards.has(piece.id) ? -1 : 1;
  }

  private end(ref: string): { piece: PlacedPiece; id: string } {
    const dot = ref.lastIndexOf('.');
    const piece = this.named.get(ref.slice(0, dot));
    if (!piece) throw new Error(`No piece named ${ref}`);
    return { piece, id: ref.slice(dot + 1) };
  }

  private connector(end: { piece: PlacedPiece; id: string }) {
    const def = geometryOf(end.piece).connectors.find((item) => item.id === end.id);
    if (!def) throw new Error(`No end ${end.id} on ${end.piece.typeId}`);
    return worldConnector(end.piece, def);
  }

  /** Move each piece to the middle of where its neighbours want it, until all agree. */
  private relax(): void {
    const pulls = new Map(
      this.pieces.map((piece) => [
        piece,
        [] as { other: PlacedPiece; dx: number; dy: number }[],
      ]),
    );
    for (const { a, aEnd, b, bEnd } of this.joints) {
      const at = this.connector({ piece: a, id: aEnd }).position;
      const bt = this.connector({ piece: b, id: bEnd }).position;
      const dx = at.x - a.x - (bt.x - b.x);
      const dy = at.y - a.y - (bt.y - b.y);
      pulls.get(a)!.push({ other: b, dx: -dx, dy: -dy });
      pulls.get(b)!.push({ other: a, dx, dy });
    }
    for (let sweep = 0; sweep < SWEEPS; sweep += 1) {
      for (const [piece, wants] of pulls) {
        if (wants.length === 0) continue;
        const sum = (pick: (want: (typeof wants)[number]) => number) =>
          wants.reduce((total, want) => total + pick(want), 0) / wants.length;
        piece.x += OVERSHOOT * (sum((want) => want.other.x + want.dx) - piece.x);
        piece.y += OVERSHOOT * (sum((want) => want.other.y + want.dy) - piece.y);
      }
    }
  }
}

/** Curves and ramps change when turned over, so one laid from its far end needs it. */
function isTurnable(def: StepDef): boolean {
  return def.typeId.startsWith('curve') || def.typeId === 'ramp_ascending';
}
