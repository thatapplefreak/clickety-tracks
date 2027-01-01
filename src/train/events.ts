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
    }
  | {
      type: 'crash';
      trainIds: [string, string];
      speedMmS: number;
      impact: ImpactPose;
      trains: { id: string; speedMmS: number; pose: ImpactPose }[];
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
