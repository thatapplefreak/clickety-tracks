// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only

export interface FakeEditorScene2DOverrides {
  onConstruct?: () => void;
  fitLayout?: (...args: unknown[]) => void;
  refitOnResize?: (...args: unknown[]) => void;
  resize?: (...args: unknown[]) => void;
  render?: (...args: unknown[]) => void;
  panByPixels?: (dx: number, dy: number) => void;
  zoomAt?: (x: number, y: number, factor: number) => void;
  screenToWorld?: (x: number, y: number) => { x: number; y: number };
}

export interface FakeEditorScene3DOverrides {
  onConstruct?: () => void;
  fitLayout?: (...args: unknown[]) => void;
  resize?: (...args: unknown[]) => void;
  render?: (...args: unknown[]) => void;
}

export interface FakeEditorSceneOptions {
  scene2d?: FakeEditorScene2DOverrides;
  scene3d?: FakeEditorScene3DOverrides;
}

/**
 * Reusable WebGL-free 2D and 3D scene fakes for editor tests.
 * Defaults map one screen pixel to one millimetre and make rendering/camera ops no-ops.
 */
export function createFakeEditorScene(options: FakeEditorSceneOptions = {}) {
  const s2 = options.scene2d;
  const s3 = options.scene3d;

  class TrackScene {
    constructor() {
      s2?.onConstruct?.();
    }
    fitLayout(...args: unknown[]): void {
      s2?.fitLayout?.(...args);
    }
    refitOnResize(...args: unknown[]): void {
      s2?.refitOnResize?.(...args);
    }
    resize(...args: unknown[]): void {
      s2?.resize?.(...args);
    }
    render(...args: unknown[]): void {
      s2?.render?.(...args);
    }
    panByPixels(dx: number, dy: number): void {
      s2?.panByPixels?.(dx, dy);
    }
    zoomAt(x: number, y: number, factor: number): void {
      s2?.zoomAt?.(x, y, factor);
    }
    screenToWorld(x: number, y: number): { x: number; y: number } {
      return s2?.screenToWorld ? s2.screenToWorld(x, y) : { x, y };
    }
    shownSwitchRoutes(): Record<string, string | null> {
      return {};
    }
  }

  class TrackScene3D {
    constructor() {
      s3?.onConstruct?.();
    }
    fitLayout(...args: unknown[]): void {
      s3?.fitLayout?.(...args);
    }
    resize(...args: unknown[]): void {
      s3?.resize?.(...args);
    }
    render(...args: unknown[]): void {
      s3?.render?.(...args);
    }
    shownSwitchRoutes(): Record<string, string | null> {
      return {};
    }
  }

  return { TrackScene, TrackScene3D };
}
