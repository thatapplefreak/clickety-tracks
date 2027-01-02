import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CATALOG } from '../src/catalog/catalog';
import { geometryOf } from '../src/catalog/geometry';
import { TrackScene } from '../src/editor/scene';
import { worldConnectors } from '../src/geometry/pose';
import { chooseRoute, exitConnector, trailingSwitchState } from '../src/layout/graph';
import { makePlacedPiece } from '../src/layout/piece';
import {
  activeRoute,
  showsSwitchDirection,
  switchDirectionMark,
  switchDirectionMarks,
} from '../src/layout/switch-routes';
import type { Layout, PlacedPiece, SwitchState } from '../src/layout/types';
import { TrackView3D } from '../src/render3d/view';
import { DEFAULT_PREFS, loadPrefs, savePrefs } from '../src/ui/prefs';
import { SwitchDirectionLayer } from '../src/ui/switch-overlay';
import { layoutOf } from './helpers';

vi.mock('three', async (original) => ({
  ...(await original<typeof import('three')>()),
  WebGLRenderer: class {
    shadowMap = {};
    setPixelRatio = vi.fn();
    setClearColor = vi.fn();
    setSize = vi.fn();
    render = vi.fn();
    dispose = vi.fn();
  },
}));
vi.mock('../src/editor/label', () => ({
  drawLabel: () => ({ widthMm: 48, heightMm: 12 }),
}));

const SWITCHABLE = CATALOG.pieceTypes.filter((type) => type.switchable);

/** Every state a piece of this type can be set to. */
function statesOf(typeId: string): SwitchState[] {
  const vias = CATALOG.pieceTypes
    .find((type) => type.id === typeId)!
    .routes.map((route) => route.via)
    .filter((via): via is SwitchState => via !== 'through');
  return [...new Set(vias)];
}

function set(piece: PlacedPiece, switchState: SwitchState): PlacedPiece {
  return { ...piece, switchState };
}

const near = (a: { x: number; y: number }, b: { x: number; y: number }) => {
  expect(a.x).toBeCloseTo(b.x, 4);
  expect(a.y).toBeCloseTo(b.y, 4);
};

describe('which pieces show a switch direction', () => {
  it('covers every switchable piece in the catalog, retired ones too', () => {
    const ids = SWITCHABLE.map((type) => type.id).sort();
    expect(ids).toEqual(
      [
        'switch_left',
        'switch_right',
        'switch_left_short',
        'switch_right_short',
        'switch_y',
        'switch_left_sockets',
        'switch_right_sockets',
        'switch_left_short_sockets',
        'switch_right_short_sockets',
        'switch_y_sockets',
        'switch_t',
        'switch_t_left',
        'switch_t_right',
        'turntable_4way',
      ].sort(),
    );
    for (const type of SWITCHABLE) {
      expect(showsSwitchDirection(makePlacedPiece(type.id)), type.id).toBe(true);
    }
  });

  it('leaves out fixed pieces, even those with several routes', () => {
    const fixed = CATALOG.pieceTypes.filter((type) => !type.switchable);
    expect(fixed.some((type) => type.routes.length > 1)).toBe(true);
    for (const type of fixed) {
      const piece = makePlacedPiece(type.id);
      expect(showsSwitchDirection(piece), type.id).toBe(false);
      expect(switchDirectionMark(piece), type.id).toBeNull();
    }
  });

  it('has one active route for every state, the one the simulation runs', () => {
    for (const type of SWITCHABLE) {
      for (const state of statesOf(type.id)) {
        const piece = set(makePlacedPiece(type.id), state);
        const route = activeRoute(piece);
        expect(route?.via, `${type.id} ${state}`).toBe(state);
        // A train entering at either end leaves by the other end of that route.
        const forward = chooseRoute(piece, route!.from)!;
        expect(exitConnector(forward.route, forward.reversed)).toBe(route!.to);
        const back = chooseRoute(piece, route!.to)!;
        expect(exitConnector(back.route, back.reversed)).toBe(route!.from);
      }
    }
  });

  it('marks every other route as inactive', () => {
    for (const type of SWITCHABLE) {
      const mark = switchDirectionMark(makePlacedPiece(type.id))!;
      const ids = [mark.active!.routeId, ...mark.inactive.map((item) => item.routeId)];
      expect(ids.sort()).toEqual(type.routes.map((route) => route.id).sort());
    }
  });
});

describe('the marked route', () => {
  it('runs from the stem of a switch out along the branch it is set for', () => {
    for (const typeId of ['switch_left', 'switch_right_short_sockets', 'switch_y']) {
      for (const state of statesOf(typeId)) {
        const piece = set(makePlacedPiece(typeId, { x: 30, y: -12 }), state);
        const mark = switchDirectionMark(piece)!;
        const ends = worldConnectors(piece, geometryOf(piece));
        const at = (id: string) => ends.find((end) => end.connectorId === id)!.position;
        const route = activeRoute(piece)!;
        expect(mark.active!.oneWay).toBe(true);
        near(mark.active!.points[0]!, at('stem'));
        near(mark.active!.points.at(-1)!, at(route.to));
      }
    }
  });

  it('is two-way on a T-switch and a turntable, where either end can choose', () => {
    for (const typeId of ['switch_t', 'turntable_4way']) {
      for (const state of statesOf(typeId)) {
        const mark = switchDirectionMark(set(makePlacedPiece(typeId), state))!;
        expect(mark.active!.oneWay, `${typeId} ${state}`).toBe(false);
      }
    }
    const tee = (state: SwitchState) =>
      activeRoute(set(makePlacedPiece('switch_t'), state))!.id;
    expect([tee('main'), tee('left'), tee('right')]).toEqual(['main', 'left', 'right']);
    const table = (state: SwitchState) =>
      activeRoute(set(makePlacedPiece('turntable_4way'), state))!.id;
    expect([table('main'), table('diverge')]).toEqual(['we', 'ns']);
  });

  it('follows a flipped, turned and raised piece', () => {
    const piece = makePlacedPiece('switch_left', {
      x: 100,
      y: 50,
      z: 64,
      rotation: 1.1,
      flipped: true,
      switchState: 'diverge',
    });
    const mark = switchDirectionMark(piece)!;
    const ends = worldConnectors(piece, geometryOf(piece));
    near(
      mark.active!.points[0]!,
      ends.find((end) => end.connectorId === 'stem')!.position,
    );
    near(
      mark.active!.points.at(-1)!,
      ends.find((end) => end.connectorId === 'diverge')!.position,
    );
    for (const point of mark.active!.points) expect(point.z).toBeCloseTo(64, 4);
  });

  it('moves to the branch a train springs a trailing switch to', () => {
    const piece = makePlacedPiece('switch_left', { x: 0, y: 0, switchState: 'main' });
    expect(activeRoute(piece)!.id).toBe('main');
    const sprung = trailingSwitchState(piece, 'diverge')!;
    expect(activeRoute(set(piece, sprung))!.id).toBe('diverge');
  });

  it('is listed for each switch in a layout and no other piece', () => {
    const layout = layoutOf([
      makePlacedPiece('straight_long', { id: 's', x: 0, y: 0 }),
      makePlacedPiece('switch_y', { id: 'y', x: 400, y: 0 }),
      makePlacedPiece('crossing', { id: 'c', x: -400, y: 0 }),
    ]);
    expect(switchDirectionMarks(layout).map((mark) => mark.pieceId)).toEqual(['y']);
  });
});

function switchLayout(): Layout {
  return layoutOf([
    makePlacedPiece('switch_left', { id: 'a', x: 0, y: 0, switchState: 'main' }),
    makePlacedPiece('switch_t', { id: 't', x: 400, y: 0, switchState: 'left' }),
    makePlacedPiece('straight_long', { id: 's', x: -400, y: 0 }),
  ]);
}

function withPiece(layout: Layout, id: string, change: Partial<PlacedPiece>): Layout {
  return {
    ...layout,
    pieces: layout.pieces.map((piece) =>
      piece.id === id ? { ...piece, ...change } : piece,
    ),
  };
}

describe('the switch direction layer', () => {
  it('builds nothing while off', () => {
    const layer = new SwitchDirectionLayer();
    expect(layer.sync(switchLayout(), 'warm', false)).toBe(false);
    expect(layer.root.visible).toBe(false);
    expect(layer.root.children).toHaveLength(0);
  });

  it('marks each switch when on, and drops every mark when turned off', () => {
    const layer = new SwitchDirectionLayer();
    expect(layer.sync(switchLayout(), 'warm', true)).toBe(true);
    expect(layer.root.visible).toBe(true);
    expect(layer.shownRoutes()).toEqual({ a: 'main', t: 'left' });
    expect(layer.sync(switchLayout(), 'warm', false)).toBe(true);
    expect(layer.root.children).toHaveLength(0);
    expect(layer.shownRoutes()).toEqual({});
  });

  it('builds again only the piece that changed', () => {
    const layer = new SwitchDirectionLayer();
    const layout = switchLayout();
    layer.sync(layout, 'warm', true);
    const [a, t] = layer.root.children;
    expect(layer.sync(layout, 'warm', true)).toBe(false);
    expect(layer.sync(withPiece(layout, 's', { x: -300 }), 'warm', true)).toBe(false);

    const dispose = vi.spyOn((a!.children[0] as THREE.Mesh).geometry, 'dispose');
    const toggled = withPiece(layout, 'a', { switchState: 'diverge' });
    expect(layer.sync(toggled, 'warm', true)).toBe(true);
    expect(layer.shownRoutes().a).toBe('diverge');
    expect(dispose).toHaveBeenCalled();
    expect(layer.root.children).toContain(t);
    expect(layer.root.children).not.toContain(a);
  });

  it('follows pieces that are moved, flipped, turned, added and removed', () => {
    const layer = new SwitchDirectionLayer();
    let layout = switchLayout();
    layer.sync(layout, 'warm', true);
    for (const change of [{ x: 10 }, { flipped: true }, { rotation: 0.5 }, { z: 64 }]) {
      const before = layer.root.children.find((node) => node.name.endsWith(':a'));
      layout = withPiece(layout, 'a', change);
      expect(layer.sync(layout, 'warm', true), JSON.stringify(change)).toBe(true);
      expect(layer.root.children).not.toContain(before);
    }
    layout = { ...layout, pieces: layout.pieces.filter((piece) => piece.id !== 't') };
    expect(layer.sync(layout, 'warm', true)).toBe(true);
    expect(layer.shownRoutes()).toEqual({ a: 'main' });
    layout = {
      ...layout,
      pieces: [
        ...layout.pieces,
        makePlacedPiece('turntable_4way', { id: 'tt', x: 0, y: 400 }),
      ],
    };
    expect(layer.sync(layout, 'warm', true)).toBe(true);
    expect(layer.shownRoutes()).toEqual({ a: 'main', tt: 'we' });
  });

  it('uses the colours of the theme', () => {
    const layer = new SwitchDirectionLayer();
    layer.sync(switchLayout(), 'warm', true);
    const colorOf = () =>
      (
        (layer.root.children[0]!.children[2] as THREE.Mesh)
          .material as THREE.MeshBasicMaterial
      ).color.getHex();
    const warm = colorOf();
    expect(layer.sync(switchLayout(), 'dusk', true)).toBe(true);
    expect(colorOf()).not.toBe(warm);
  });

  it('is never hit by the raycaster', () => {
    const layer = new SwitchDirectionLayer();
    layer.sync(switchLayout(), 'warm', true);
    layer.root.updateMatrixWorld(true);
    const ray = new THREE.Raycaster(
      new THREE.Vector3(0, 0, 500),
      new THREE.Vector3(0, 0, -1),
    );
    expect(layer.root.children[0]!.children.length).toBeGreaterThan(0);
    expect(ray.intersectObject(layer.root, true)).toEqual([]);
  });

  it('keeps the inactive routes thinner and see-through', () => {
    const layer = new SwitchDirectionLayer();
    layer.sync(switchLayout(), 'warm', true);
    const [muted, casing, fill, arrows] = layer.root.children[0]!
      .children as THREE.Mesh[];
    expect(arrows).toBeDefined();
    const mutedMaterial = muted!.material as THREE.MeshBasicMaterial;
    expect(mutedMaterial.transparent).toBe(true);
    expect(mutedMaterial.opacity).toBeLessThan(1);
    expect((fill!.material as THREE.MeshBasicMaterial).opacity).toBe(1);
    const width = (mesh: THREE.Mesh) => {
      mesh.geometry.computeBoundingBox();
      return mesh.geometry.boundingBox!.max.y - mesh.geometry.boundingBox!.min.y;
    };
    // Piece `a` points along x, so its straight (active) route is as wide as its band.
    expect(width(casing!)).toBeGreaterThan(10);
  });
});

describe('the views', () => {
  class FakeCanvas extends EventTarget {
    readonly style = {};
    clientWidth = 1200;
    clientHeight = 800;
    readonly ownerDocument = new EventTarget();
    setPointerCapture = vi.fn();
    releasePointerCapture = vi.fn();
    getRootNode(): EventTarget {
      return this.ownerDocument;
    }
  }

  beforeEach(() => {
    vi.stubGlobal('window', { devicePixelRatio: 1 });
    vi.stubGlobal('document', {
      documentElement: { dataset: {} },
      createElement: () => ({}),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('draws the marks in 2D only while they are on', () => {
    const canvas = { clientWidth: 800, clientHeight: 600 };
    const scene = new TrackScene(canvas as unknown as HTMLCanvasElement);
    const layout = switchLayout();
    scene.render(layout, [], null, false, []);
    expect(scene.shownSwitchRoutes()).toEqual({});
    scene.showSwitchDirections = true;
    scene.render(layout, [], null, false, []);
    expect(scene.shownSwitchRoutes()).toEqual({ a: 'main', t: 'left' });
    scene.render(withPiece(layout, 't', { switchState: 'right' }), [], null, false, []);
    expect(scene.shownSwitchRoutes()).toEqual({ a: 'main', t: 'right' });
    scene.showSwitchDirections = false;
    scene.render(layout, [], null, false, []);
    expect(scene.shownSwitchRoutes()).toEqual({});
  });

  it('draws the marks in 3D only while they are on, lying on the track', () => {
    const view = new TrackView3D(new FakeCanvas() as unknown as HTMLCanvasElement);
    const layout = switchLayout();
    view.render(layout, []);
    expect(view.shownSwitchRoutes()).toEqual({});
    view.render(layout, [], { switchDirections: true });
    expect(view.shownSwitchRoutes()).toEqual({ a: 'main', t: 'left' });
    const root = view.scene.getObjectByName('switch-directions')!;
    root.updateWorldMatrix(true, true);
    const box = new THREE.Box3().setFromObject(root);
    // Three is Y-up: the marks sit just over the 12 mm top of the track.
    expect(box.min.y).toBeGreaterThan(12);
    expect(box.max.y).toBeLessThan(14);
    view.render(withPiece(layout, 'a', { switchState: 'diverge' }), [], {
      switchDirections: true,
    });
    expect(view.shownSwitchRoutes().a).toBe('diverge');
    view.render(layout, [], { switchDirections: false });
    expect(view.shownSwitchRoutes()).toEqual({});
    view.dispose();
  });
});

describe('the setting', () => {
  const memory = () => {
    const store = new Map<string, string>();
    return {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
    };
  };

  it('is off by default and for settings saved before it existed', () => {
    expect(DEFAULT_PREFS.showSwitchDirections).toBe(false);
    const storage = memory();
    expect(loadPrefs(storage, 'warm').showSwitchDirections).toBe(false);
    storage.setItem('train-table.ui-prefs', JSON.stringify({ showHints: true }));
    expect(loadPrefs(storage, 'warm').showSwitchDirections).toBe(false);
  });

  it('is remembered', () => {
    const storage = memory();
    savePrefs({ ...DEFAULT_PREFS, showSwitchDirections: true }, storage);
    expect(loadPrefs(storage, 'warm').showSwitchDirections).toBe(true);
    savePrefs({ ...DEFAULT_PREFS, showSwitchDirections: false }, storage);
    expect(loadPrefs(storage, 'warm').showSwitchDirections).toBe(false);
  });
});
