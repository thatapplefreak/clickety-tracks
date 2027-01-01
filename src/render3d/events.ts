// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import type { WreckPose } from '../layout/types';
import { TOPPLED_ROLL_RAD } from '../train/wreck';

export interface ViewImpactPose {
  x: number;
  y: number;
  z: number;
  heading: number;
}

/** Matches the core `SimEvent` contract once that module is on the integration branch. */
export type ViewSimEvent =
  | {
      type: 'derail';
      trainId: string;
      speedMmS: number;
      direction: 1 | -1;
      impact: ViewImpactPose;
    }
  | {
      type: 'crash';
      trainIds: [string, string];
      speedMmS: number;
      impact: ViewImpactPose;
      trains: { id: string; speedMmS: number; pose: ViewImpactPose }[];
    }
  | {
      type: 'topple';
      trainId: string;
      poses: WreckPose[];
    };

export interface ImpactMemory {
  speedMmS: number;
  heading: number;
  kind: 'derail' | 'crash';
}

/**
 * Remember the latest derail/crash impact so the 3D topple can follow
 * core speed and heading. Settled `topple` events confirm the wreck poses.
 */
export function rememberImpacts(
  previous: Map<string, ImpactMemory>,
  events: ViewSimEvent[],
): Map<string, ImpactMemory> {
  const next = new Map(previous);
  for (const event of events) {
    if (event.type === 'derail') {
      next.set(event.trainId, {
        speedMmS: event.speedMmS,
        heading: event.impact.heading,
        kind: 'derail',
      });
    } else if (event.type === 'crash') {
      for (const train of event.trains) {
        next.set(train.id, {
          speedMmS: train.speedMmS,
          heading: train.pose.heading,
          kind: 'crash',
        });
      }
    } else if (event.type === 'topple') {
      const current = next.get(event.trainId);
      if (current) next.set(event.trainId, current);
    }
  }
  return next;
}

/** Faster impacts tip a little sooner. */
export function impactRollScale(speedMmS: number): number {
  if (speedMmS <= 0) return 1;
  return Math.min(1.12, Math.max(0.82, 0.82 + speedMmS / 400));
}

/** Impact speed changes how fast a vehicle tips, never how far: it always ends flat. */
export function applyImpactToRoll(
  roll: number,
  memory: ImpactMemory | undefined,
): number {
  if (!memory) return roll;
  const tip = Math.min(1, Math.max(0, roll / TOPPLED_ROLL_RAD));
  return (Math.PI / 2) * tip ** (1 / impactRollScale(memory.speedMmS));
}
