import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { RAMP_RISE_MM, TRACK_HEIGHT_MM } from '../src/catalog/dimensions';
import { worldConnectors } from '../src/geometry/pose';
import { geometryOf } from '../src/catalog/geometry';
import { makePlacedPiece } from '../src/layout/piece';
import { buildBridgeLayout, buildOverUnderLayout } from '../src/layout/samples';
import { layoutToThree } from '../src/render3d/coords';
import { sampleElevatedRoute } from '../src/render3d/elevation';
import {
  hitPiece,
  hitPlane,
  hitWreckedVehicle,
  placementPoint,
} from '../src/render3d/picking';
import {
  createSupports,
  createTrackMesh,
  disposeSupports,
  sharedTrackGeometry,
  trackBodyMaterial,
} from '../src/render3d/trackMesh';
import { syncVehicleMeshes, type VehicleMeshSpec } from '../src/render3d/trainMesh';
import { vehiclePitches } from '../src/render3d/vehiclePitch';
import { createTrainOnLayout, PathHistory } from '../src/train/follower';

function cameraAt(x: number, y: number, z: number): THREE.PerspectiveCamera {
  const camera = new THREE.PerspectiveCamera(46, 1, 2, 12000);
  camera.position.set(x, y, z);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld(true);
  return camera;
}

function ndcOf(camera: THREE.Camera, x: number, y: number, z: number): THREE.Vector2 {
  const at = layoutToThree(x, y, z);
  const point = new THREE.Vector3(at.x, at.y, at.z).project(camera);
  return new THREE.Vector2(point.x, point.y);
}

function elevatedTrack(): THREE.Group {
  const root = new THREE.Group();
  const mesh = createTrackMesh(
    makePlacedPiece('straight_long', { id: 'high', x: 0, y: 0, z: 64 }),
    trackBodyMaterial(),
  );
  mesh.position.set(0, 64, 0);
  root.add(mesh);
  root.updateMatrixWorld(true);
  return root;
}

describe('3D pointer picking', () => {
  const camera = cameraAt(300, 260, 400);

  it('keeps an elevated drag under the pointer', () => {
    const from = hitPlane(camera, ndcOf(camera, 10, 5, 64), 64)!;
    const to = hitPlane(camera, ndcOf(camera, 90, -35, 64), 64)!;
    expect(to.x - from.x).toBeCloseTo(80);
    expect(to.y - from.y).toBeCloseTo(-40);
  });

  it('places at the point the ray strikes on elevated track', () => {
    const ndc = ndcOf(camera, 30, 4, 64 + TRACK_HEIGHT_MM);
    const root = elevatedTrack();
    const hit = hitPiece(camera, ndc, root)!;
    expect(hit.id).toBe('high');
    expect(hit.z).toBeCloseTo(64 + TRACK_HEIGHT_MM);
    const place = placementPoint(camera, ndc, root)!;
    expect(place.x).toBeCloseTo(30);
    expect(place.y).toBeCloseTo(4);
  });

  it('falls back to the table when no track is hit', () => {
    const place = placementPoint(camera, ndcOf(camera, 120, -150, 0), elevatedTrack())!;
    expect(place.x).toBeCloseTo(120);
    expect(place.y).toBeCloseTo(-150);
  });

  it('reports the simulation position of a clicked wreck only', () => {
    const root = new THREE.Group();
    const [mesh] = syncVehicleMeshes(root, [{ trainId: 'a', kind: 'engine', color: 1 }]);
    root.updateMatrixWorld(true);
    const ndc = ndcOf(camera, 0, 0, 20);
    mesh!.userData.wreckAt = { x: 5, y: -40 };
    expect(hitWreckedVehicle(camera, ndc, root)).toEqual({ x: 5, y: -40 });
    mesh!.userData.wreckAt = null;
    expect(hitWreckedVehicle(camera, ndc, root)).toBeNull();
  });
});

describe('vehicle mesh sync', () => {
  const specs: VehicleMeshSpec[] = [
    { trainId: 'a', kind: 'engine', color: 1 },
    { trainId: 'a', kind: 'car', color: 2 },
    { trainId: 'b', kind: 'engine', color: 3 },
  ];

  it('replaces a mismatch in place and keeps later meshes', () => {
    const root = new THREE.Group();
    const before = [...syncVehicleMeshes(root, specs)];
    const after = syncVehicleMeshes(root, [
      { ...specs[0]!, color: 9 },
      ...specs.slice(1),
    ]);
    expect(after[0]).not.toBe(before[0]);
    expect(after.slice(1)).toEqual(before.slice(1));
    expect(root.children).toEqual(after);
    expect(root.children.every((child) => child.parent === root)).toBe(true);
    expect(before[0]!.parent).toBeNull();
  });

  it('drops surplus meshes', () => {
    const root = new THREE.Group();
    const before = [...syncVehicleMeshes(root, specs)];
    syncVehicleMeshes(root, specs.slice(0, 1));
    expect(root.children).toEqual([before[0]]);
    expect(before[2]!.parent).toBeNull();
  });
});

describe('track mesh resources', () => {
  it('builds separate meshes for different geometry snapshots of one type', () => {
    const current = makePlacedPiece('straight_long');
    const saved = makePlacedPiece('straight_long');
    saved.geometry = {
      ...saved.geometry,
      routes: saved.geometry.routes.map((route) => ({
        ...route,
        segments: [{ kind: 'line', x1: -50, y1: 0, x2: 50, y2: 0 }],
      })),
    };
    expect(sharedTrackGeometry(saved)).not.toBe(sharedTrackGeometry(current));
    expect(sharedTrackGeometry(saved).boundingBox!.max.x).toBeCloseTo(50);
    expect(sharedTrackGeometry(makePlacedPiece('straight_long'))).toBe(
      sharedTrackGeometry(current),
    );
  });

  it('shares end materials between rebuilds', () => {
    const body = trackBodyMaterial();
    const materials = (): unknown[] =>
      createTrackMesh(makePlacedPiece('straight_long'), body).children.map(
        (child) => (child as THREE.Mesh).material,
      );
    const first = materials();
    materials().forEach((material, index) => expect(material).toBe(first[index]));
  });

  it('disposes support geometry but not shared track geometry', () => {
    const piece = makePlacedPiece('bridge_arch', { x: 0, y: 0, z: 64 });
    const track = createTrackMesh(piece, trackBodyMaterial());
    const supports = createSupports(piece)!;
    const root = new THREE.Group().add(track, supports);
    const disposed = vi.fn();
    for (const post of supports.children as THREE.Mesh[]) {
      post.geometry.addEventListener('dispose', disposed);
    }
    const shared = vi.fn();
    (track.children[0] as THREE.Mesh).geometry.addEventListener('dispose', shared);
    disposeSupports(root);
    expect(supports.children).toHaveLength(3);
    expect(disposed).toHaveBeenCalledTimes(3);
    expect(shared).not.toHaveBeenCalled();
  });
});

describe('ramps and two-level samples', () => {
  it.each([
    ['ramp to bridge', buildBridgeLayout()],
    ['over and under', buildOverUnderLayout()],
  ])('meets every joint at the connector height on %s', (_name, layout) => {
    expect(layout.pieces.some((piece) => piece.flipped)).toBe(true);
    for (const piece of layout.pieces) {
      const geometry = geometryOf(piece);
      const ends = worldConnectors(piece, geometry);
      const route = geometry.routes[0]!;
      const samples = sampleElevatedRoute(piece, route.segments, 8, route);
      const from = ends.find((end) => end.connectorId === route.from)!;
      const to = ends.find((end) => end.connectorId === route.to)!;
      expect(samples[0]!.z).toBeCloseTo(from.z);
      expect(samples[samples.length - 1]!.z).toBeCloseTo(to.z);
    }
  });

  it('draws a descending ramp high at its first end', () => {
    const ramp = makePlacedPiece('ramp_ascending', { x: 0, y: 0, flipped: true });
    const position = sharedTrackGeometry(ramp).getAttribute('position');
    const top = (sign: number): number => {
      let best = -Infinity;
      for (let i = 0; i < position.count; i += 1) {
        if (position.getX(i) * sign > 100) best = Math.max(best, position.getY(i));
      }
      return best;
    };
    expect(top(-1)).toBeGreaterThan(RAMP_RISE_MM);
    expect(top(1)).toBeLessThan(TRACK_HEIGHT_MM + 5);
  });

  it('keeps bridge posts off the track underneath', () => {
    const layout = buildOverUnderLayout();
    const bridge = layout.pieces.find((piece) => piece.typeId === 'bridge_arch')!;
    const posts = createSupports(bridge, layout.pieces)!.children;
    expect(posts).toHaveLength(2);
    for (const post of posts) expect(Math.abs(post.position.z)).toBeGreaterThan(27);
  });

  it('sizes the posts of a raised ramp to the deck above each one', () => {
    const ramp = makePlacedPiece('ramp_ascending', { x: 0, y: 0, z: 64, flipped: true });
    const posts = createSupports(ramp)!.children;
    const tops = posts.map((post) => post.position.y * 2);
    expect(tops[0]).toBeGreaterThan(tops[1]!);
    expect(tops[1]).toBeGreaterThan(64);
    expect(tops[0]).toBeLessThan(64 + RAMP_RISE_MM);
  });

  it('pitches each vehicle by the track under it', () => {
    const layout = buildBridgeLayout();
    const train = createTrainOnLayout(layout, undefined, 1)!;
    train.distanceMm = 90;
    const history = new PathHistory();
    history.seed(layout, train);
    const [engine, , lastCar] = vehiclePitches(layout, train, history);
    expect(engine).toBeCloseTo(0);
    expect(lastCar).toBeCloseTo(Math.atan2(64, 216), 1);
  });
});
