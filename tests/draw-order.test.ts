import * as THREE from 'three';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { geometryOf } from '../src/catalog/geometry';
import { attachPiece, createEmptyWorkspace } from '../src/commands/workspace';
import { pickAt, pieceAt } from '../src/editor/pick';
import { TrackScene } from '../src/editor/scene';
import { routeLength, sampleRoute } from '../src/geometry/paths';
import { transformSegments, worldConnectors } from '../src/geometry/pose';
import { withRebuiltConnections } from '../src/layout/connections';
import {
  activeLayout,
  createWorkspace,
  emptyLayout,
  replaceActiveLayout,
} from '../src/layout/document';
import { placeObject } from '../src/layout/objects';
import { makePlacedPiece } from '../src/layout/piece';
import { buildOverUnderLayout, buildRampDemoLayout } from '../src/layout/samples';
import type { Layout, PlacedPiece, TrainState } from '../src/layout/types';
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

function layoutOf(id: string, pieces: PlacedPiece[]): Layout {
  return withRebuiltConnections({ ...emptyLayout(id), id, pieces });
}

/** A lower straight along X with a bridge attached to an ascending ramp along Y. */
function overUnderWithBridge(bridgeTypeId: string): {
  shown: Layout;
  bridge: PlacedPiece;
} {
  const lower = makePlacedPiece('straight_long', { id: 'lower', x: 0, y: 0 });
  const ramp = makePlacedPiece('ramp_ascending', {
    id: 'ramp',
    x: 0,
    y: -216,
    rotation: Math.PI / 2,
  });
  let doc = createWorkspace(layoutOf(bridgeTypeId, [lower, ramp]));
  doc = attachPiece(doc, bridgeTypeId, 'ramp', 'b', 'a');
  const shown = activeLayout(doc);
  const bridge = shown.pieces.find((piece) => piece.typeId === bridgeTypeId)!;
  // Re-centre the lower straight under the middle of whichever span length was attached.
  const centred = layoutOf(
    bridgeTypeId,
    shown.pieces.map((piece) =>
      piece.id === 'lower' ? { ...piece, x: bridge.x, y: bridge.y } : piece,
    ),
  );
  return { shown: centred, bridge };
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
      [],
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

  it('draws a train under non-bridge track raised on risers, straight or curved', () => {
    const lower = makePlacedPiece('straight_long', { id: 'lower', x: 0, y: 0 });
    const upper = makePlacedPiece('straight_long', {
      id: 'upper',
      x: 0,
      y: 0,
      z: 64,
      rotation: Math.PI / 2,
    });
    const riser = makePlacedPiece('riser_64', { id: 'riser', x: 0, y: 120 });

    // Regardless of piece or train order, raised straight track draws over the lower train.
    for (const pieces of [
      [lower, upper, riser],
      [upper, lower, riser],
    ]) {
      const raised = layoutOf(`raised-${pieces[0]!.id}`, pieces);
      draw([trainOn('lower', 108, raised)], raised);
      expect(stack(3, 3)).toEqual(['track:upper', 'train:lower', 'track:lower']);
      for (const trains of [
        [trainOn('upper', 108, raised), trainOn('lower', 108, raised)],
        [trainOn('lower', 108, raised), trainOn('upper', 108, raised)],
      ]) {
        draw(trains, raised);
        expect(stack(3, 3)).toEqual([
          'train:upper',
          'track:upper',
          'train:lower',
          'track:lower',
        ]);
      }
      const covered: THREE.Object3D[] = [];
      scene.scene.traverse((node) => {
        if (node.name === 'covered') covered.push(node);
      });
      expect(covered.some((node) => node.parent?.name === 'train:lower')).toBe(true);
      expect(covered.some((node) => node.parent?.name === 'track:lower')).toBe(true);
    }

    // Passing directly through the opening under a riser_64 piece.
    const throughRiser = layoutOf('through-riser', [
      lower,
      makePlacedPiece('riser_64', {
        id: 'over',
        x: 0,
        y: 0,
        rotation: Math.PI / 2,
      }),
    ]);
    draw([trainOn('lower', 108, throughRiser)], throughRiser);
    expect(stack(3, 3)).toEqual(['track:over', 'train:lower', 'track:lower']);
    draw(
      [trainOn('over', 54, throughRiser), trainOn('lower', 108, throughRiser)],
      throughRiser,
    );
    expect(stack(3, 3)).toEqual([
      'train:over',
      'track:over',
      'train:lower',
      'track:lower',
    ]);

    // Raised curved track crossing over the lower straight.
    const rawCurve = makePlacedPiece('curve_large', {
      id: 'curve',
      x: 0,
      y: 0,
      z: 64,
      rotation: Math.PI / 2,
    });
    const curveRoute = transformSegments(
      rawCurve,
      geometryOf(rawCurve).routes[0]!.segments,
    );
    const curveLen = routeLength(curveRoute);
    const curveMid = sampleRoute(curveRoute, curveLen / 2).position;
    const curve = { ...rawCurve, x: -curveMid.x, y: -curveMid.y };
    const curved = layoutOf('raised-curve', [lower, curve]);
    draw([trainOn('lower', 108, curved)], curved);
    expect(stack(0, 0)).toEqual(['track:curve', 'train:lower', 'track:lower']);
    draw([trainOn('curve', curveLen / 2, curved), trainOn('lower', 108, curved)], curved);
    expect(stack(0, 0)).toEqual([
      'train:curve',
      'track:curve',
      'train:lower',
      'track:lower',
    ]);
  });

  it('draws a train under the top of a ramp run, the high end of a ramp, and a hill crest', () => {
    // Ramp up -> plain straight at z=64 -> ramp down, crossing over lower track.
    const lower = makePlacedPiece('straight_long', { id: 'lower', x: 0, y: 0 });
    const underRamp = makePlacedPiece('straight_long', {
      id: 'underRamp',
      x: 0,
      y: -112,
    });
    const rampUp = makePlacedPiece('ramp_ascending', {
      id: 'rampUp',
      x: 0,
      y: -180,
      rotation: Math.PI / 2,
    });
    let doc = createWorkspace(layoutOf('ramp-run', [lower, underRamp, rampUp]));
    doc = attachPiece(doc, 'straight_medium', 'rampUp', 'b', 'a');
    const top = activeLayout(doc).pieces.find(
      (piece) => piece.typeId === 'straight_medium',
    )!;
    doc = attachPiece(doc, 'ramp_ascending', top.id, 'b', 'a', true);
    const rampRun = activeLayout(doc);

    // Under the elevated straight at the top of the ramp run.
    draw([trainOn('lower', 108, rampRun)], rampRun);
    expect(stack(3, 3)).toEqual([`track:${top.id}`, 'train:lower', 'track:lower']);
    draw([trainOn(top.id, 72, rampRun), trainOn('lower', 108, rampRun)], rampRun);
    expect(stack(3, 3)).toEqual([
      `train:${top.id}`,
      `track:${top.id}`,
      'train:lower',
      'track:lower',
    ]);

    // Under the high part of the ascending ramp itself (z ≈ 58 mm at y = -112).
    draw([trainOn('underRamp', 108, rampRun)], rampRun);
    expect(stack(3, -112)).toEqual([
      'track:rampUp',
      'train:underRamp',
      'track:underRamp',
    ]);
    draw([trainOn('rampUp', 176, rampRun), trainOn('underRamp', 108, rampRun)], rampRun);
    expect(stack(3, -112)).toEqual([
      'train:rampUp',
      'track:rampUp',
      'train:underRamp',
      'track:underRamp',
    ]);

    // Under the crest of a hill run (end ramp -> hill arch -> end ramp).
    const hillStart = makePlacedPiece('ramp_hill_end', {
      id: 'hillUp',
      x: 0,
      y: -144,
      rotation: Math.PI / 2,
    });
    let hillDoc = createWorkspace(layoutOf('hill-run', [lower, hillStart]));
    const highEnd = worldConnectors(hillStart, geometryOf(hillStart)).find(
      (item) => item.z > 1,
    )!;
    hillDoc = attachPiece(hillDoc, 'ramp_hill_arch', 'hillUp', highEnd.connectorId, 'a');
    const hillArch = activeLayout(hillDoc).pieces.find(
      (piece) => piece.typeId === 'ramp_hill_arch',
    )!;
    hillDoc = attachPiece(hillDoc, 'ramp_hill_end', hillArch.id, 'b', 'b');
    const hillRun = activeLayout(hillDoc);

    draw([trainOn('lower', 108, hillRun)], hillRun);
    expect(stack(3, 3)).toEqual([`track:${hillArch.id}`, 'train:lower', 'track:lower']);
    draw([trainOn(hillArch.id, 108, hillRun), trainOn('lower', 108, hillRun)], hillRun);
    expect(stack(3, 3)).toEqual([
      `train:${hillArch.id}`,
      `track:${hillArch.id}`,
      'train:lower',
      'track:lower',
    ]);
  });

  it('draws a train partly under an upper track beneath it only where covered', () => {
    const lowA = makePlacedPiece('straight_long', { id: 'lowA', x: -108, y: 0 });
    const lowB = makePlacedPiece('straight_long', { id: 'lowB', x: 108, y: 0 });
    const upper = makePlacedPiece('straight_long', {
      id: 'upper',
      x: 0,
      y: 0,
      z: 64,
      rotation: Math.PI / 2,
    });
    const crossing = layoutOf('partly-under', [lowA, lowB, upper]);

    // Single engine straddling the left edge (center x = -30 -> spans [-69, +9]).
    draw([trainOn('lowA', 216 - 30, crossing)], crossing);
    expect(stack(-50, 3)).toEqual(['train:lowA', 'track:lowA']);
    expect(stack(0, 3)[0]).toBe('track:upper');
    expect(stack(3, 3)).toEqual(['track:upper', 'train:lowA', 'track:lowB']);

    // Engine centred under the 40 mm upper track (spans [-39, +39]): both ends show on top.
    draw([trainOn('lowB', 0, crossing)], crossing);
    expect(stack(-30, 3)).toEqual(['train:lowB', 'track:lowA']);
    expect(stack(3, 3)).toEqual(['track:upper', 'train:lowB', 'track:lowB']);
    expect(stack(30, 3)).toEqual(['train:lowB', 'track:lowB']);

    // Engine straddling the right edge (center x = +30 -> spans [-9, +69]).
    draw([trainOn('lowB', 30, crossing)], crossing);
    expect(stack(-3, 3)).toEqual(['track:upper', 'train:lowB', 'track:lowA']);
    expect(stack(50, 3)).toEqual(['train:lowB', 'track:lowB']);

    // Full consist spanning the crossing: engine past (+74), first car under (-2),
    // trailing car before (-70).
    draw([trainOn('lowB', 74, crossing)], crossing);
    expect(stack(74, 3)).toEqual(['train:lowB', 'track:lowB']);
    expect(stack(25, 3)).toEqual(['train:lowB', 'track:lowB']);
    expect(stack(3, 3)).toEqual(['track:upper', 'train:lowB', 'track:lowB']);
    expect(stack(-3, 3)).toEqual(['track:upper', 'train:lowB', 'track:lowA']);
    expect(stack(-26, 3)).toEqual(['train:lowB', 'track:lowA']);
    expect(stack(-70, 3)).toEqual(['train:lowB', 'track:lowA']);
  });

  it.each([
    'bridge_tied_arch',
    'bridge_double_suspension',
    'bridge_suspension',
    'bridge_grey',
  ])('draws a train under %s and one on it on top', (bridgeTypeId) => {
    const { shown, bridge: span } = overUnderWithBridge(bridgeTypeId);
    const spanLen = routeLength(geometryOf(span).routes[0]!.segments);
    const cx = span.x + 3;
    const cy = span.y + 3;

    draw([trainOn('lower', 108, shown)], shown);
    expect(stack(cx, cy)).toEqual([`track:${span.id}`, 'train:lower', 'track:lower']);

    draw([trainOn(span.id, spanLen / 2, shown), trainOn('lower', 108, shown)], shown);
    expect(stack(cx, cy)).toEqual([
      `train:${span.id}`,
      `track:${span.id}`,
      'train:lower',
      'track:lower',
    ]);
  });

  it('draws a train under the arched stone bridge, and one on it on top', () => {
    const lower = makePlacedPiece('straight_long', { id: 'lower', x: 0, y: 0 });
    const stone = makePlacedPiece('bridge_stone', {
      id: 'stone',
      x: 0,
      y: 0,
      rotation: Math.PI / 2,
    });
    const shown = layoutOf('stone-bridge', [lower, stone]);

    draw([trainOn('lower', 108, shown)], shown);
    expect(stack(3, 3)).toEqual(['track:stone', 'train:lower', 'track:lower']);

    draw([trainOn('stone', 180, shown), trainOn('lower', 108, shown)], shown);
    expect(stack(3, 3)).toEqual([
      'train:stone',
      'track:stone',
      'train:lower',
      'track:lower',
    ]);
  });

  it('draws a train under a lowered lifting bridge, and through the open gap when raised', () => {
    const lower = makePlacedPiece('straight_long', { id: 'lower', x: 0, y: 0 });
    // Opening is [-20, 62] along local X (midpoint +21), so placing at y = -21 centres it on y = 0.
    const loweredBridge = makePlacedPiece('bridge_lifting', {
      id: 'lift',
      x: 0,
      y: -21,
      rotation: Math.PI / 2,
    });
    // A new bridge also has its own lower track and base under the deck.
    const under = ['track:lift', 'footprint'];
    const lowered = layoutOf('lift-down', [lower, loweredBridge]);

    draw([trainOn('lower', 108, lowered)], lowered);
    expect(stack(0, 8)).toEqual(['lift:lift', 'train:lower', 'track:lower', ...under]);
    expect(stack(0, -10)).toEqual(['lift:lift', 'train:lower', 'track:lower', ...under]);

    // A train crossing the lowered lifting bridge is drawn on top of its span.
    draw([trainOn('lift', 129, lowered), trainOn('lower', 108, lowered)], lowered);
    expect(stack(0, 8)).toEqual([
      'train:lift',
      'lift:lift',
      'train:lower',
      'track:lower',
      ...under,
    ]);

    // Raising the span pulls it back toward the hinge (y = -41..-2.5), exposing the gap at y = +8
    // while keeping the overhanging raised span over the lower train at y = -10.
    const raised = layoutOf('lift-up', [lower, { ...loweredBridge, raised: true }]);
    draw([trainOn('lower', 108, raised)], raised);
    expect(stack(0, 8)).toEqual(['train:lower', 'track:lower', ...under]);
    expect(stack(0, -10)).toEqual(['lift:lift', 'train:lower', 'track:lower', ...under]);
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
