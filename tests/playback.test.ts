import { describe, expect, it } from 'vitest';
import { playbackFrame } from '../src/editor/playback';
import { routeLength } from '../src/geometry/paths';
import { activeLayout, createWorkspace, emptyLayout } from '../src/layout/document';
import type { Layout, TrainState, WorkspaceDocument } from '../src/layout/types';
import { PathHistory } from '../src/train/follower';
import { CAR, ENGINE, FRAME_S, line, passingLoop, trainAt } from './train-layouts';

function seedHistories(layout: Layout, trains: TrainState[]): PathHistory[] {
  return trains.map((train) => {
    const history = new PathHistory();
    history.seed(layout, train);
    return history;
  });
}

describe('playbackFrame', () => {
  it('moves a running train along the track', () => {
    const workspace = createWorkspace(line(['straight_long', 'straight_long']).layout());
    const layout = activeLayout(workspace);
    const train = trainAt('a', 'p0', 10, { speedMmS: 90, targetSpeedMmS: 90 });

    const result = playbackFrame(
      workspace,
      layout,
      [train],
      seedHistories(layout, [train]),
      90,
      FRAME_S,
    );

    expect(result.trains).toHaveLength(1);
    expect(result.trains[0]!.pieceId).toBe('p0');
    expect(result.trains[0]!.distanceMm).toBeCloseTo(10 + 90 * FRAME_S, 5);
    expect(result.trains[0]!.motion).toBe('running');
    expect(result.events).toEqual([]);
  });

  it('fills missing targetSpeedMmS with speedMmS and keeps explicit targets', () => {
    const workspace = createWorkspace(
      line(['straight_long', 'straight_long', 'straight_long']).layout(),
    );
    const layout = activeLayout(workspace);
    const { targetSpeedMmS: _omitted, ...withoutTarget } = trainAt('a', 'p0', 10, {
      speedMmS: 90,
    });
    const withTarget = trainAt('b', 'p2', 100, {
      speedMmS: 90,
      targetSpeedMmS: 45,
    });
    const trains = [withoutTarget, withTarget];

    const result = playbackFrame(
      workspace,
      layout,
      trains,
      seedHistories(layout, trains),
      150,
      FRAME_S,
    );

    expect(result.trains[0]!.targetSpeedMmS).toBe(150);
    expect(result.trains[0]!.speedMmS).toBeGreaterThan(90);
    expect(result.trains[1]!.targetSpeedMmS).toBe(45);
    expect(result.trains[1]!.speedMmS).toBeLessThan(90);
  });

  it('returns the same workspace object when the layout does not change', () => {
    const active = line(['straight_long', 'straight_long']).layout();
    const other = emptyLayout('Other');
    const workspace: WorkspaceDocument = {
      ...createWorkspace(active),
      layouts: [other, active],
      activeLayoutId: active.id,
    };
    const train = trainAt('a', 'p0', 10, { speedMmS: 90, targetSpeedMmS: 90 });

    const result = playbackFrame(
      workspace,
      active,
      [train],
      seedHistories(active, [train]),
      90,
      FRAME_S,
    );

    expect(result.workspace).toBe(workspace);
    expect(result.workspace.layouts).toBe(workspace.layouts);
  });

  it('replaces only the active layout in workspace when the simulation changes it', () => {
    const active = passingLoop().layout([
      { id: 'a', name: 'A', cars: [ENGINE, CAR], routing: 'random' },
    ]);
    const before = emptyLayout('Before');
    const after = emptyLayout('After');
    const workspace: WorkspaceDocument = {
      ...createWorkspace(active),
      layouts: [before, active, after],
      activeLayoutId: active.id,
    };

    const r11 = active.pieces.find((piece) => piece.id === 'r11')!;
    const r11Length = routeLength(r11.geometry.routes[0]!.segments);
    const train = trainAt('a', 'r11', r11Length - 1, {
      speedMmS: 90,
      targetSpeedMmS: 90,
    });

    const result = playbackFrame(
      workspace,
      active,
      [train],
      seedHistories(active, [train]),
      90,
      FRAME_S,
      { random: () => 0.9 },
    );

    expect(result.workspace).not.toBe(workspace);
    expect(result.workspace.activeLayoutId).toBe(active.id);
    expect(result.workspace.layouts).toHaveLength(3);
    expect(result.workspace.layouts[0]).toBe(before);
    expect(result.workspace.layouts[1]).not.toBe(active);
    expect(result.workspace.layouts[2]).toBe(after);

    const updated = activeLayout(result.workspace);
    expect(updated.pieces.find((piece) => piece.id === 'west')?.switchState).toBe(
      'diverge',
    );
    expect(active.pieces.find((piece) => piece.id === 'west')?.switchState).toBe('main');
    expect(result.trains[0]!.pieceId).toBe('west');
    expect(result.trains[0]!.routeId).toBe('diverge');
    expect(result.events).toEqual([]);
  });

  it('returns simulation events from the stepped frame', () => {
    const workspace = createWorkspace(line(['straight_long']).layout());
    const layout = activeLayout(workspace);
    const pieceLength = routeLength(layout.pieces[0]!.geometry.routes[0]!.segments);
    const train = trainAt('a', 'p0', pieceLength - 1, {
      speedMmS: 90,
      targetSpeedMmS: 90,
    });

    const result = playbackFrame(
      workspace,
      layout,
      [train],
      seedHistories(layout, [train]),
      90,
      FRAME_S,
    );

    expect(result.events.map((event) => event.type)).toEqual(['derail']);
    expect(result.workspace).toBe(workspace);
  });
});
