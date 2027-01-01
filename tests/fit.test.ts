import { describe, expect, it } from 'vitest';
import { fitView } from '../src/editor/fit';
import { emptyLayout } from '../src/layout/document';
import { addScenery, footprint } from '../src/layout/objects';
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
    expect(fitView(emptyLayout('Empty'), 1).viewHeight).toBe(900);
  });
});

describe('fitView with controls over the canvas', () => {
  it('centres the layout in the part left uncovered', () => {
    const layout = buildOvalLayout();
    const open = fitView(layout, 1);
    const covered = fitView(layout, 1, 0.2);
    expect(covered.viewHeight).toBeGreaterThanOrEqual(open.viewHeight);
    // The layout's middle sits 10% of the view above the canvas centre.
    expect((open.centerY - covered.centerY) / covered.viewHeight).toBeCloseTo(0.1);
  });
});

it('pads the full rotated footprints even without track', () => {
  const layout = addScenery(emptyLayout('Scenery'), [
    ['station', -400, -250],
    ['station', 400, 250],
  ]);
  layout.objects[0]!.rotation = Math.PI / 2;
  const corners = layout.objects.flatMap(footprint);
  const xs = corners.map((point) => point.x);
  const ys = corners.map((point) => point.y);
  const view = fitView(layout, 1);
  expect(view.centerX).toBeCloseTo((Math.min(...xs) + Math.max(...xs)) / 2);
  expect(view.centerY).toBeCloseTo((Math.min(...ys) + Math.max(...ys)) / 2);
  expect(view.viewHeight).toBeGreaterThan(Math.max(...xs) - Math.min(...xs));
});
