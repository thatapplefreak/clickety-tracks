import { afterEach, describe, expect, it, vi } from 'vitest';
import { ghostPose } from '../src/editor/ghost';
import { bindInput } from '../src/editor/input';
import type { EditorRuntime } from '../src/editor/runtime';
import { emptyLayout } from '../src/layout/document';
import { makePlacedPiece } from '../src/layout/piece';
import type { PlacedPiece } from '../src/layout/types';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('F while placing', () => {
  it('snaps the flipped ramp preview again without a pointer move', () => {
    const handlers = new Map<string, (event: unknown) => void>();
    vi.stubGlobal('HTMLElement', class {});
    vi.stubGlobal('window', {
      addEventListener: (type: string, handler: (event: unknown) => void) =>
        handlers.set(type, handler),
    });
    const layout = {
      ...emptyLayout('Test'),
      pieces: [makePlacedPiece('straight_long', { id: 'high', x: -216, y: 0, z: 64 })],
    };
    const app = {
      root: { querySelector: () => null },
      selectedPiece: () => null,
      ui: { canvas: { addEventListener: () => undefined } },
      selectedId: null,
      ghost: null as PlacedPiece | null,
      placeGhost(world: { x: number; y: number }) {
        this.ghost = ghostPose(layout, 'ramp_ascending', world, this.ghost).ghost;
      },
    };
    bindInput(app as unknown as EditorRuntime);
    app.placeGhost({ x: 3, y: 2 });
    expect(app.ghost).toMatchObject({ flipped: false, z: 64 });

    handlers.get('keydown')!({ key: 'f', target: null });
    // The a end is now the high end, so the ramp sits on the table.
    expect(app.ghost).toMatchObject({ flipped: true, z: 0 });
    expect(app.ghost!.x).toBeCloseTo(0);

    handlers.get('keydown')!({ key: 'f', target: null });
    expect(app.ghost).toMatchObject({ flipped: false, z: 64 });
  });
});
