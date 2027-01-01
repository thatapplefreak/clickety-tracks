import { describe, expect, it } from 'vitest';
import { closeLoop } from '../src/layout/closeLoop';
import { parseWorkspace, serializeWorkspace } from '../src/layout/document';
import { buildFigureEightLayout, buildOvalLayout } from '../src/layout/samples';
import { makePlacedPiece } from '../src/layout/piece';
import {
  advanceTrain,
  consistPoses,
  createTrainOnLayout,
  PathHistory,
  poseOnTrain,
} from '../src/train/follower';
import { attachPiece } from '../src/commands/workspace';
import { createWorkspace } from '../src/layout/document';
import { defaultCollection } from '../src/layout/collection';
import { FileWorkspaceStore } from '../mcp/store';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

describe('review regressions', () => {
  it('records path history at 1.5 mm steps so cars stay on the rails', () => {
    const layout = buildOvalLayout();
    let train = createTrainOnLayout(layout)!;
    const history = new PathHistory();
    history.seed(layout, train);
    for (let i = 0; i < 120; i += 1) {
      train = advanceTrain(layout, train, 1.5);
      const pose = poseOnTrain(layout, train)!;
      history.push(pose);
      const car = consistPoses(layout, train, history)[1];
      expect(car).toBeTruthy();
      const engine = poseOnTrain(layout, train)!;
      const gap = Math.hypot(engine.x - car!.x, engine.y - car!.y);
      expect(gap).toBeGreaterThan(20);
      expect(gap).toBeLessThan(140);
      const along =
        (engine.x - car!.x) * Math.cos(car!.heading) +
        (engine.y - car!.y) * Math.sin(car!.heading);
      expect(along).toBeGreaterThan(0);
    }
  });

  it('refuses close-loop when ends are perpendicular', () => {
    const a = makePlacedPiece('straight_long', { id: 'a', x: 0, y: 0 });
    const b = makePlacedPiece('straight_short', {
      id: 'b',
      x: 108,
      y: 80,
      rotation: Math.PI / 2,
    });
    const result = closeLoop({
      ...buildOvalLayout(),
      pieces: [a, b],
      connections: [],
    });
    expect(result.closed).toBe(false);
  });

  it('does not invent inventory when migrating a v1 collection', () => {
    const parsed = parseWorkspace({
      format: 'train-table-builder',
      version: 1,
      collection: { items: [{ typeId: 'curve_large', quantity: 3 }] },
      layout: {
        id: 'l1',
        name: 'Curves',
        pieces: [],
        connections: [],
        train: null,
      },
    });
    const curves = parsed.collection.products.find(
      (item) => item.typeId === 'curve_large',
    );
    const longs = parsed.collection.products.find(
      (item) => item.typeId === 'straight_long',
    );
    expect(curves?.quantity).toBe(3);
    expect(longs?.quantity ?? 0).toBe(0);
  });

  it('rejects attach when the target connector is already joined', () => {
    const layout = buildOvalLayout();
    const doc = createWorkspace(layout, defaultCollection());
    const first = layout.pieces[0]!;
    expect(() => attachPiece(doc, 'straight_mini', first.id, 'b', 'a')).toThrow(
      /already joined/,
    );
  });

  it('keeps saving after a failed file write', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'ttb-'));
    const store = new FileWorkspaceStore(path.join(dir, 'workspace.json'));
    const doc = createWorkspace(buildOvalLayout(), defaultCollection());
    await store.save(doc);
    await expect(store.save({ ...doc, layouts: [] } as never)).rejects.toThrow();
    await store.save({ ...doc, revision: 2 });
    const loaded = await store.load();
    expect(loaded.status).toBe('ok');
    expect(serializeWorkspace(loaded.document!).length).toBeGreaterThan(100);
  });

  it('closes a hand-built figure-8 to 18 connections', () => {
    let layout = buildFigureEightLayout(false);
    layout = closeLoop(layout).layout;
    layout = closeLoop(layout).layout;
    expect(layout.connections).toHaveLength(18);
  });
});
