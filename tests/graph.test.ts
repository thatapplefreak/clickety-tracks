import { describe, expect, it } from 'vitest';
import { closeLoop } from '../src/layout/closeLoop';
import { unusedConnectors } from '../src/layout/graph';
import { chooseRoute } from '../src/layout/graph';
import { buildFigureEightLayout, buildOvalLayout } from '../src/layout/samples';
import {
  advanceTrain,
  consistPoses,
  createTrainOnLayout,
  PathHistory,
  poseOnTrain,
} from '../src/train/follower';
import { piece } from './helpers';

describe('track graph and samples', () => {
  it('closes the sample oval with no open connectors', () => {
    const layout = buildOvalLayout();
    expect(layout.pieces).toHaveLength(12);
    expect(layout.connections).toHaveLength(12);
    expect(unusedConnectors(layout)).toHaveLength(0);
  });

  it('closes the sample figure-8 with no open connectors', () => {
    const layout = buildFigureEightLayout();
    expect(layout.pieces).toHaveLength(17);
    expect(layout.connections).toHaveLength(18);
    expect(unusedConnectors(layout)).toHaveLength(0);
  });

  it('lets a hand-built figure-8 close through the close-loop action', () => {
    const layout = buildFigureEightLayout(false);
    expect(layout.connections.length).toBe(16);
    const once = closeLoop(layout);
    const twice = closeLoop(once.layout);
    expect(once.closed || twice.closed).toBe(true);
    expect(twice.layout.connections.length).toBe(18);
  });

  it('runs a train around the oval without leaving the rails', () => {
    const layout = buildOvalLayout();
    let train = createTrainOnLayout(layout)!;
    const seen = new Set<string>();
    for (let i = 0; i < 500; i += 1) {
      train = advanceTrain(layout, train, 25);
      seen.add(train.pieceId);
      expect(layout.pieces.some((piece) => piece.id === train.pieceId)).toBe(true);
    }
    expect(seen.size).toBe(layout.pieces.length);
  });

  it('does not reverse at a dead end', () => {
    const layout = buildOvalLayout();
    layout.connections = [];
    let train = createTrainOnLayout(layout)!;
    const startDir = train.direction;
    for (let i = 0; i < 40; i += 1) {
      train = advanceTrain(layout, train, 20);
    }
    expect(train.direction).toBe(startDir);
  });

  it('faces the engine along the direction of travel', () => {
    const layout = buildOvalLayout();
    const train = createTrainOnLayout(layout)!;
    const start = consistPoses(layout, train)[0]!;
    const laterTrain = advanceTrain(layout, train, 40);
    const later = consistPoses(layout, laterTrain)[0]!;
    const travel = Math.atan2(later.y - start.y, later.x - start.x);
    const headingError = Math.abs(
      Math.atan2(Math.sin(later.heading - travel), Math.cos(later.heading - travel)),
    );
    expect(headingError).toBeLessThan(0.4);
  });

  it('keeps figure-8 cars aligned with the path they travelled', () => {
    const layout = buildFigureEightLayout();
    let train = createTrainOnLayout(layout)!;
    const history = new PathHistory();
    history.seed(layout, train);
    let bad = 0;
    for (let i = 0; i < 900; i += 1) {
      train = advanceTrain(layout, train, 8);
      const pose = poseOnTrain(layout, train);
      if (pose) history.push(pose);
      const poses = consistPoses(layout, train, history);
      if (poses.length < 2) continue;
      const engine = poses[0]!;
      const car = poses[1]!;
      const dx = engine.x - car.x;
      const dy = engine.y - car.y;
      const along = dx * Math.cos(car.heading) + dy * Math.sin(car.heading);
      if (along < -2) bad += 1;
    }
    expect(bad).toBe(0);
  });

  it('sends a switch down the selected branch', () => {
    const placed = piece({
      id: 's1',
      typeId: 'switch_left',
      switchState: 'diverge',
    });
    expect(chooseRoute(placed, 'stem')?.route.id).toBe('diverge');
    placed.switchState = 'main';
    expect(chooseRoute(placed, 'stem')?.route.id).toBe('main');
  });

  it('lets a train trail through either switch branch back to the stem', () => {
    const placed = piece({
      id: 's1',
      typeId: 'switch_y',
      switchState: 'left',
    });
    expect(chooseRoute(placed, 'right')?.route.id).toBe('right');
  });
});
