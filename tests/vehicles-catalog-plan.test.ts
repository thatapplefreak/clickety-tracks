import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TrackScene } from '../src/editor/scene';
import { buildOvalLayout } from '../src/layout/samples';
import type { TrainCar, TrainState } from '../src/layout/types';
import { createTrainOnLayout } from '../src/train/follower';

vi.mock('three', async (original) => ({
  ...(await original<typeof import('three')>()),
  WebGLRenderer: class {
    setPixelRatio(): void {}
    setClearColor(): void {}
    setSize(): void {}
    render(): void {}
  },
}));
vi.mock('../src/editor/label', () => ({
  drawLabel: () => ({ widthMm: 48, heightMm: 12 }),
}));
vi.mock('../src/vehicles/batch-1', async () => {
  const { TEST_CATALOG } = await import('./fixtures/catalog-vehicles');
  return { BATCH_1_VEHICLES: TEST_CATALOG };
});

// Without its saved train, so the cars given are the ones placed.
const layout = { ...buildOvalLayout(), trains: [] };

function trainWith(cars: TrainCar[]): TrainState {
  return { ...createTrainOnLayout(layout, cars)!, id: 'plan-train' };
}

/** The top of each vehicle in the plan: its length and colours, front first. */
function drawn(scene: TrackScene): { length: number; colors: number[] }[] {
  const groups = scene.scene.children
    .flatMap((child) => child.children)
    .filter((node) => node.name === 'train:plan-train');
  return groups.map((group) => {
    const body = group.children[0] as THREE.Mesh;
    body.geometry.computeBoundingBox();
    const size = body.geometry.boundingBox!.getSize(new THREE.Vector3());
    const colors = group.children
      .filter((node): node is THREE.Mesh => node instanceof THREE.Mesh)
      .filter((node) => node.name !== 'covered')
      .map((node) => (node.material as THREE.MeshBasicMaterial).color.getHex());
    return { length: Math.round(size.x), colors };
  });
}

describe('catalog vehicles in the 2D plan', () => {
  let scene: TrackScene;

  beforeEach(() => {
    vi.stubGlobal('window', { devicePixelRatio: 1 });
    vi.stubGlobal('document', {
      documentElement: { dataset: {} },
      createElement: () => ({}),
    });
    scene = new TrackScene({
      clientWidth: 1200,
      clientHeight: 600,
    } as unknown as HTMLCanvasElement);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('draws a catalog vehicle at its length, with its roof and lining', () => {
    const train = trainWith([
      { kind: 'engine', lengthMm: 78, body: 'tank', vehicleId: 'test_tank_engine' },
      {
        kind: 'car',
        lengthMm: 84,
        body: 'coach',
        color: 0x123456,
        vehicleId: 'test_coach',
      },
    ]);
    scene.render(layout, [], null, false, [{ train }]);
    const [engine, coach] = drawn(scene);
    expect(engine!.length).toBe(70);
    // No colour of its own, so the silhouette's; then its roof and two lines.
    expect(engine!.colors.slice(0, 1)).toEqual([0x2b7cb3]);
    expect(engine!.colors).toContain(0x26282b);
    expect(engine!.colors.filter((color) => color === 0xc23b2c)).toHaveLength(2);
    expect(coach!.length).toBe(72);
    // A colour picked in the builder wins over the silhouette.
    expect(coach!.colors[0]).toBe(0x123456);
  });

  it('draws plain and unknown vehicles as before', () => {
    const train = trainWith([
      { kind: 'engine', lengthMm: 78, body: 'tank', vehicleId: 'from_the_future' },
      { kind: 'car', lengthMm: 62, body: 'coal', vehicleId: 'test_tank_engine' },
      { kind: 'car', lengthMm: 62 },
    ]);
    scene.render(layout, [], null, false, [{ train, color: 0x3d6ea8 }]);
    const [engine, wrongKind, plain] = drawn(scene);
    expect(engine!.length).toBe(78);
    expect(engine!.colors).toEqual([0x3d6ea8, 0x9aa0a6]);
    expect(wrongKind!.length).toBe(62);
    expect(wrongKind!.colors).toEqual([0xc45c4a]);
    expect(plain!.colors).toEqual([0xc45c4a]);
  });
});
