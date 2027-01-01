import { describe, expect, it } from 'vitest';
import { fitView } from '../src/editor/fit';
import { buildOvalLayout } from '../src/layout/samples';

describe('fit to view', () => {
  it('shows the full width of a layout at any window shape', () => {
    const layout = buildOvalLayout();
    const xs = layout.pieces.map((piece) => piece.x);
    const width = Math.max(...xs) - Math.min(...xs);
    for (const aspect of [0.4, 1, 1.5, 3]) {
      const view = fitView(layout, aspect);
      expect(view.viewHeight * aspect).toBeGreaterThan(width);
    }
    expect(fitView({ ...layout, pieces: [] }, 1).viewHeight).toBe(900);
  });
});
