// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import * as THREE from 'three';
import type { Layout, TrainMotion } from '../layout/types';
import { layoutToThree } from '../render3d/coords';
import { poseOnTrain } from '../train/follower';
import { worldToScreen } from '../ui/overlay';
import type { EditorRuntime } from './runtime';

export interface TrainSample {
  id: string;
  /** Piece the engine is on, or was on when it left the track. */
  pieceId: string;
  motion: TrainMotion;
  /** Engine position in layout millimetres. Null when it has none. */
  position: { x: number; y: number; z: number } | null;
}

/** Read-only view of the running editor for tests and the browser console. */
export interface TrainTableHook {
  /** A copy of the active layout. */
  layout(): Layout;
  trains(): TrainSample[];
  /** Engines and cars in the 3D scene as last drawn. Null until 3D has been opened. */
  vehicles3d(): { trainId: string; kind: 'engine' | 'car'; body?: string }[] | null;
  /** Seconds since the log of a sawmill was tipped. Null when it is at rest. */
  sawmillTime(pieceId: string): number | null;
  /**
   * The route each switch is marked as set for, by piece id, in the view now showing.
   * Empty while switch directions are off.
   */
  shownSwitchRoutes(): Record<string, string | null>;
  /** Page position of a layout point in the view now showing, in CSS pixels. */
  worldToScreen(x: number, y: number, z?: number): { x: number; y: number };
}

declare global {
  interface Window {
    __trainTable?: TrainTableHook;
  }
}

export function createTestHook(app: EditorRuntime): TrainTableHook {
  return {
    layout: () => structuredClone(app.layout()),
    trains: () =>
      app.trains.map((train) => {
        const pose = train.wreck?.[0] ?? poseOnTrain(app.layout(), train);
        return {
          id: train.id,
          pieceId: train.pieceId,
          motion: train.motion ?? 'running',
          position: pose ? { x: pose.x, y: pose.y, z: pose.z } : null,
        };
      }),
    vehicles3d: () => app.scene3d?.drawnVehicles() ?? null,
    sawmillTime: (pieceId) => app.sawmills.runOf(pieceId)?.timeS ?? null,
    shownSwitchRoutes: () =>
      (app.view3d ? app.scene3d : app.scene)?.shownSwitchRoutes() ?? {},
    worldToScreen: (x, y, z = 0) => {
      const canvas = app.view3d ? app.ui.canvas3d : app.ui.canvas;
      const rect = canvas.getBoundingClientRect();
      if (!app.view3d) {
        const point = worldToScreen(app.scene, canvas, x, y);
        return { x: rect.left + point.x, y: rect.top + point.y };
      }
      if (!app.scene3d) throw new Error('The 3D view is still loading');
      const at = layoutToThree(x, y, z);
      const ndc = new THREE.Vector3(at.x, at.y, at.z).project(app.scene3d.camera);
      return {
        x: rect.left + ((ndc.x + 1) / 2) * rect.width,
        y: rect.top + ((1 - ndc.y) / 2) * rect.height,
      };
    },
  };
}
