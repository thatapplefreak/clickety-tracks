// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import type { TrainState, WreckPose } from '../layout/types';

export interface ImpactPose {
  x: number;
  y: number;
  z: number;
  heading: number;
}

export type SimEvent =
  | {
      type: 'derail';
      trainId: string;
      speedMmS: number;
      direction: 1 | -1;
      impact: ImpactPose;
      /** Set when it ran off, or stood on, a raised bridge. */
      atBridge?: boolean;
    }
  | {
      type: 'crash';
      trainIds: [string, string];
      speedMmS: number;
      impact: ImpactPose;
      trains: { id: string; speedMmS: number; pose: ImpactPose }[];
    }
  | {
      type: 'couple';
      /** The train that carries on, now with both sets of cars. */
      trainId: string;
      /** The train that joined it and no longer exists. */
      joinedId: string;
    }
  | {
      /** A train has stopped with a car in the dumper of a sawmill. */
      type: 'dump';
      trainId: string;
      pieceId: string;
    }
  | {
      type: 'topple';
      trainId: string;
      poses: WreckPose[];
    };

export function impactFromTrain(train: TrainState, pose: ImpactPose | null): ImpactPose {
  return (
    pose ?? {
      x: train.wreck?.[0]?.x ?? 0,
      y: train.wreck?.[0]?.y ?? 0,
      z: train.wreck?.[0]?.z ?? 0,
      heading: train.wreck?.[0]?.heading ?? 0,
    }
  );
}
