import * as THREE from 'three';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { geometryOf } from '../src/catalog/geometry';
import { attachPiece, createEmptyWorkspace } from '../src/commands/workspace';
import { pickAt, pieceAt } from '../src/editor/pick';
import { TrackScene } from '../src/editor/scene';
import { routeLength } from '../src/geometry/paths';
import { worldConnectors } from '../src/geometry/pose';
import { withRebuiltConnections } from '../src/layout/connections';
import { activeLayout, emptyLayout, replaceActiveLayout } from '../src/layout/document';
import { placeObject } from '../src/layout/objects';
import { makePlacedPiece } from '../src/layout/piece';
import { buildOverUnderLayout, buildRampDemoLayout } from '../src/layout/samples';
import type { TrainState } from '../src/layout/types';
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

/** `lower` runs along the x axis, under a bridge along the y axis, crossing at 0,0. */
const layout = buildOverUnderLayout();
const bridge = layout.pieces.find((piece) => piece.typeId === 'bridge_arch')!;

const ENGINE_MM = 78;

/** A train with the middle of its engine this far along a piece. */
function trainOn(pieceId: string, alongMm = 108, from = layout): TrainState {
  const index = from.pieces.findIndex((piece) => piece.id === pieceId);
  const train = createTrainOnLayout(from, undefined, index)!;
  return { ...train, id: pieceId, distanceMm: alongMm + ENGINE_MM / 2 };
}

describe('2D draw order', () => {
  let scene: TrackScene;

  beforeEach(() => {
    vi.stubGlobal('window', { devicePixelRatio: 1 });
    vi.stubGlobal('document', {
      documentElement: { dataset: {} },
      createElement: () => ({}),
    });
    const canvas = { clientWidth: 1200, clientHeight: 600 };
    scene = new TrackScene(canvas as unknown as HTMLCanvasElement);
  });

  function draw(
    trains: TrainState[],
    shown = layout,
    ghost: Parameters<TrackScene['render']>[2] = null,
  ): void {
    scene.render(
      shown,
      null,
      ghost,
      false,
      trains.map((train) => ({ train })),
    );
    scene.scene.updateMatrixWorld(true);
  }

  /** What is drawn at a point, top first, by the depth test. */
  function stack(x: number, y: number): string[] {
    const ray = new THREE.Raycaster();
    ray.camera = scene.camera;
    ray.set(
      new THREE.Vector3(x, y, scene.camera.position.z),
      new THREE.Vector3(0, 0, -1),
    );
    const names = ray
      .intersectObjects(scene.scene.children, true)
      .filter(({ object }) => object instanceof THREE.Mesh && object.name !== 'covered')
      .map(({ object }) => {
        let node: THREE.Object3D | null = object;
        while (node && !node.name) node = node.parent;
        return node?.name ?? '';
      })
      .filter(Boolean);
    return [...new Set(names)];
  }

  it('draws a bridge over the track under it, whichever was placed first', () => {
    for (const pieces of [layout.pieces, [...layout.pieces].reverse()]) {
      draw([], { ...layout, id: pieces[0]!.id, pieces });
      expect(stack(3, 3)).toEqual([`track:${bridge.id}`, 'track:lower']);
    }
  });

  it('draws a train under the bridge, and one on the bridge on top', () => {
    draw([trainOn('lower')]);
    expect(stack(3, 3)).toEqual([`track:${bridge.id}`, 'train:lower', 'track:lower']);
    draw([trainOn(bridge.id), trainOn('lower')]);
    expect(stack(3, 3)).toEqual([
      `train:${bridge.id}`,
      `track:${bridge.id}`,
      'train:lower',
      'track:lower',
    ]);
  });

  it('draws a train over the track it is on, up a ramp and across its joints', () => {
    const climb = buildRampDemoLayout();
    const ramp = climb.pieces.find((piece) => piece.typeId === 'ramp_ascending')!;
    const top = climb.pieces.find((piece) => piece.typeId === 'straight_medium')!;
    const places = [-30, -10, 0, 15, 60, 108, 150, 176].map((mm) => ({ on: ramp, mm }));
    places.push(...[-38, -20, 0, 20].map((mm) => ({ on: top, mm })));
    for (const { on, mm } of places) {
      draw([trainOn(on.id, mm, climb)], climb);
      const start = on === ramp ? ramp.x - 108 : ramp.x + 108;
      for (let part = -36; part <= 30; part += 3) {
        expect(stack(start + mm + part, 3)[0], `${mm} ${part}`).toBe(`train:${on.id}`);
      }
    }
  });

  it('draws a train over a hill and its end ramps, and their shade over the wood', () => {
    const end = makePlacedPiece('ramp_hill_end', { id: 'up', x: 0, y: 0 });
    let doc = replaceActiveLayout(createEmptyWorkspace(), {
      ...emptyLayout(),
      pieces: [end],
    });
    const high = worldConnectors(end, geometryOf(end)).find((item) => item.z > 1)!;
    doc = attachPiece(doc, 'ramp_hill_arch', 'up', high.connectorId, 'a');
    const hill = activeLayout(doc);
    for (const piece of hill.pieces) {
      const route = geometryOf(piece).routes[0]!;
      const length = routeLength(route.segments);
      for (let mm = 0; mm <= length; mm += 12) {
        draw([trainOn(piece.id, mm, hill)], hill);
        const body = scene.scene.getObjectByName(`train:${piece.id}`)!;
        for (let part = -36; part <= 30; part += 6) {
          const drawn = stack(body.position.x + part, body.position.y + 3);
          expect(drawn[0], `${piece.typeId} ${mm} ${part}`).toBe(`train:${piece.id}`);
        }
      }
      const meshes: THREE.Mesh[] = [];
      scene.scene.getObjectByName(`track:${piece.id}`)!.traverse((node) => {
        if (node instanceof THREE.Mesh) meshes.push(node);
      });
      const shade = meshes.find((mesh) => mesh.geometry.getAttribute('color'))!;
      const wood = meshes[0]!;
      const shadeAt = shade.geometry.getAttribute('position');
      const woodAt = wood.geometry.getAttribute('position');
      expect(shadeAt.count).toBe(woodAt.count);
      for (let i = 0; i < woodAt.count; i += 1) {
        expect(shadeAt.getZ(i) - woodAt.getZ(i)).toBeCloseTo(0.1);
      }
    }
  });

  it('shows covered trains and track faded, only where something hides them', () => {
    draw([trainOn('lower')]);
    const covered: THREE.Object3D[] = [];
    scene.scene.traverse((node) => {
      if (node.name === 'covered') covered.push(node);
    });
    expect(covered.some((node) => node.parent?.name === 'train:lower')).toBe(true);
    expect(covered.some((node) => node.parent?.name === 'track:lower')).toBe(true);
    for (const node of covered) {
      const material = (node as THREE.Mesh).material as THREE.Material;
      expect(material.depthFunc).toBe(THREE.GreaterDepth);
      expect(material.depthWrite).toBe(false);
      expect(material.opacity).toBeLessThan(1);
    }
    // Trains are drawn after the faded copies, so those cannot show through a train.
    const order = (name: string) =>
      covered.find((node) => node.parent?.name === name)!.renderOrder;
    const body = scene.scene
      .getObjectByName('train:lower')!
      .children.find((node) => node.name !== 'covered')!;
    expect(body.renderOrder).toBeGreaterThan(order('train:lower'));
    expect(body.renderOrder).toBeGreaterThan(order('track:lower'));
  });

  it('draws the piece being placed over everything', () => {
    const ghost = makePlacedPiece('straight_long', { id: 'ghost', x: 0, y: 0 });
    draw([trainOn(bridge.id)], layout, ghost);
    const ray = new THREE.Raycaster();
    ray.camera = scene.camera;
    ray.set(
      new THREE.Vector3(3, 3, scene.camera.position.z),
      new THREE.Vector3(0, 0, -1),
    );
    const top = ray
      .intersectObjects(scene.scene.children, true)
      .find(({ object }) => object instanceof THREE.Mesh)!.object as THREE.Mesh;
    expect((top.material as THREE.Material).opacity).toBe(0.55);
  });

  it('draws and picks an object over track on the table but under a bridge deck', () => {
    const shown = placeObject(layout, 'station', 0, 0);
    const station = shown.objects.at(-1)!;
    draw([], shown);
    expect(stack(3, 3)).toEqual([
      `track:${bridge.id}`,
      `object:${station.id}`,
      'track:lower',
    ]);
    expect(pickAt(shown, 3, 3)).toEqual({ piece: bridge });
    expect(stack(35, 3)).toEqual([`object:${station.id}`, 'track:lower']);
    expect(pickAt(shown, 35, 3)).toEqual({ object: station });
    draw([trainOn('lower')], shown);
    expect(stack(3, 3).slice(0, 3)).toEqual([
      `track:${bridge.id}`,
      'train:lower',
      `object:${station.id}`,
    ]);
  });

  it('draws and picks an object by its height where a ramp climbs past it', () => {
    const climb = buildRampDemoLayout();
    const ramp = climb.pieces.find((piece) => piece.typeId === 'ramp_ascending')!;
    for (const [along, rampOnTop] of [
      [-90, false],
      [60, true],
    ] as const) {
      const x = ramp.x + along;
      const shown = placeObject(climb, 'tree', x, ramp.y);
      draw([], shown);
      const tree = shown.objects.at(-1)!;
      expect(stack(x + 1, ramp.y + 3)[0]).toBe(
        rampOnTop ? `track:${ramp.id}` : `object:${tree.id}`,
      );
      expect(pickAt(shown, x + 1, ramp.y + 3)).toEqual(
        rampOnTop ? { piece: ramp } : { object: tree },
      );
    }
  });

  it('picks the track on top where two cross', () => {
    expect(pieceAt(layout.pieces, 12, 2)?.id).toBe(bridge.id);
    expect(pieceAt(layout.pieces, 60, 2)?.id).toBe('lower');
    const flat = withRebuiltConnections({
      ...emptyLayout('Flat'),
      pieces: [
        makePlacedPiece('straight_long', { id: 'a', x: 0, y: 0 }),
        makePlacedPiece('straight_long', { id: 'b', x: 0, y: 30 }),
      ],
    });
    expect(pieceAt(flat.pieces, 0, 12)?.id).toBe('a');
    expect(pieceAt(flat.pieces, 0, 18)?.id).toBe('b');
  });
});
