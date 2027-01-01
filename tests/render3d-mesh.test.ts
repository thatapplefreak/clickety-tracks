import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { listPieceTypes } from '../src/catalog/catalog';
import { TRACK_HEIGHT_MM } from '../src/catalog/dimensions';
import { geometryOf } from '../src/catalog/geometry';
import { worldConnectors } from '../src/geometry/pose';
import { makePlacedPiece } from '../src/layout/piece';
import { layoutToThree } from '../src/render3d/coords';
import type { ElevatedSample } from '../src/geometry/elevatedRoute';
import { EDGE_BEVEL_MM, trackProfile } from '../src/render3d/profile';
import { sweepTrack } from '../src/render3d/sweep';
import {
  applyPieceTransform,
  createTrackMesh,
  trackBodyMaterial,
} from '../src/render3d/trackMesh';

function forward(heading: number, pitch: number): THREE.Vector3 {
  return new THREE.Vector3(
    Math.cos(heading) * Math.cos(pitch),
    Math.sin(pitch),
    -Math.sin(heading) * Math.cos(pitch),
  );
}

describe('track end caps', () => {
  it.each([
    ['flat', 0, 0],
    ['turned', 2.1, 0],
    ['climbing', -0.7, 0.28],
  ])(
    'face outward and stand upright at both ends of a %s run',
    (_name, heading, pitch) => {
      const along = forward(heading, pitch);
      const samples = [0, 50].map((distanceMm): ElevatedSample => {
        const at = along.clone().multiplyScalar(distanceMm);
        return { x: at.x, y: -at.z, z: at.y, heading, pitch, distanceMm };
      });
      const geometry = sweepTrack(samples);
      const position = geometry.getAttribute('position');
      const normal = geometry.getAttribute('normal');
      const index = geometry.getIndex()!;
      const ring = trackProfile().length;
      const area = [0, 0];
      for (let i = 0; i < index.count; i += 3) {
        const ids = [0, 1, 2].map((k) => index.getX(i + k));
        if (ids[0]! < ring * 2) continue; // Side walls come first.
        const end = ids[0]! < ring * 3 ? 0 : 1;
        const [a, b, c] = ids.map((id) =>
          new THREE.Vector3().fromBufferAttribute(position, id),
        );
        const face = new THREE.Triangle(a, b, c);
        const out = forward(heading, 0).multiplyScalar(end === 0 ? -1 : 1);
        expect(face.getNormal(new THREE.Vector3()).dot(out)).toBeCloseTo(1);
        for (const id of ids) {
          const shade = new THREE.Vector3().fromBufferAttribute(normal, id);
          expect(shade.dot(out)).toBeCloseTo(1);
        }
        area[end]! += face.getArea();
      }
      // 40 x 12 mm section less two 6 x 3 mm grooves and the two softened edges.
      // An upright cut through climbing track is a little taller.
      const section = (444 - EDGE_BEVEL_MM ** 2) / Math.cos(pitch);
      expect(area[0]).toBeCloseTo(section, 2);
      expect(area[1]).toBeCloseTo(section, 2);
    },
  );
});

describe('track mesh ends', () => {
  const poses = [0, Math.PI / 4, 2.3, -1.1].flatMap((rotation) =>
    [false, true].map((flipped) => ({ rotation, flipped })),
  );

  it.each(
    ['curve_large', 'switch_left', 'ramp_ascending'].flatMap((typeId) =>
      poses.map((pose) => ({ typeId, ...pose })),
    ),
  )(
    'meet the connectors of $typeId at $rotation rad, flipped $flipped',
    ({ typeId, rotation, flipped }) => {
      const piece = makePlacedPiece(typeId, { x: 70, y: -35, z: 64, rotation, flipped });
      const group = createTrackMesh(piece, trackBodyMaterial());
      applyPieceTransform(group, piece);
      group.updateMatrixWorld(true);
      const body = group.children[0] as THREE.Mesh;
      const position = body.geometry.getAttribute('position');
      const corners: THREE.Vector3[] = [];
      for (let i = 0; i < position.count; i += 1) {
        corners.push(
          new THREE.Vector3()
            .fromBufferAttribute(position, i)
            .applyMatrix4(body.matrixWorld),
        );
      }
      const nearest = (point: THREE.Vector3): number =>
        Math.min(...corners.map((corner) => corner.distanceTo(point)));

      const ends = worldConnectors(piece, geometryOf(piece));
      expect(ends.length).toBeGreaterThan(1);
      for (const end of ends) {
        const at = layoutToThree(end.position.x, end.position.y, end.z);
        const foot = new THREE.Vector3(at.x, at.y, at.z);
        const side = forward(end.heading + Math.PI / 2, 0).multiplyScalar(20);
        // Both bottom corners of the end face sit square to the connector heading.
        expect(nearest(foot.clone().add(side))).toBeLessThan(0.01);
        expect(nearest(foot.clone().sub(side))).toBeLessThan(0.01);
        // The peg sticks out of a male end, and the socket sits inside a female one.
        const reach = end.gender === 'male' ? 1 : -1;
        const fittings = group.children.slice(1).filter((child) => {
          const offset = child.getWorldPosition(new THREE.Vector3()).sub(foot).setY(0);
          return (
            offset.length() < 30 &&
            offset.normalize().dot(forward(end.heading, 0)) * reach > 0.999
          );
        });
        expect(fittings.length).toBe(end.gender === 'male' ? 2 : 1);
        expect(fittings[0]!.getWorldPosition(new THREE.Vector3()).y).toBeCloseTo(
          end.z + TRACK_HEIGHT_MM / 2,
        );
      }
    },
  );
});

describe('pegs and sockets', () => {
  /** Boxes around each peg, neck, and socket, as placed on the table. */
  function fittingBoxes(typeId: string, flipped: boolean, z = 0): THREE.Box3[] {
    const piece = makePlacedPiece(typeId, { x: 0, y: 0, z, flipped });
    const group = createTrackMesh(piece, trackBodyMaterial());
    applyPieceTransform(group, piece);
    group.updateMatrixWorld(true);
    return group.children
      .slice(1)
      .map((fitting) => new THREE.Box3().setFromObject(fitting, true));
  }

  it.each(listPieceTypes().map((type) => type.id))(
    'of %s stay out of the table, flipped or not',
    (typeId) => {
      for (const flipped of [false, true]) {
        const boxes = fittingBoxes(typeId, flipped);
        expect(boxes.length).toBeGreaterThan(0);
        // The peg of a hill ramp leans with its slope, which lowers one edge by 0.01 mm.
        for (const box of boxes) expect(box.min.y).toBeGreaterThan(-0.02);
      }
    },
  );

  it.each(['straight_long', 'curve_large', 'switch_left', 'bridge_arch', 'riser_64'])(
    'of %s run from the underside of the wood to just above its top',
    (typeId) => {
      for (const flipped of [false, true]) {
        const deck = typeId === 'riser_64' ? 64 : 0;
        for (const box of fittingBoxes(typeId, flipped)) {
          expect(box.min.y).toBeCloseTo(deck + 0.05);
          const lift = box.max.y - deck - TRACK_HEIGHT_MM;
          // A socket is 0.7 mm above the wood, and the peg in it shows above that.
          expect([0.7, 1.1]).toContain(Math.round(lift * 100) / 100);
        }
      }
    },
  );

  it.each(['straight_long', 'ramp_ascending', 'ramp_hill_end_female', 'bridge_stone'])(
    'of %s show a hole on top of the wood at each female end',
    (typeId) => {
      for (const flipped of [false, true]) {
        const piece = makePlacedPiece(typeId, { x: 0, y: 0, flipped });
        const group = createTrackMesh(piece, trackBodyMaterial());
        applyPieceTransform(group, piece);
        group.updateMatrixWorld(true);
        const ends = worldConnectors(piece, geometryOf(piece));
        const holes = ends.filter((end) => end.gender === 'female');
        expect(holes.length).toBeGreaterThan(0);
        for (const { position, heading } of holes) {
          for (const inMm of [6, 10, 14]) {
            const at = layoutToThree(
              position.x - Math.cos(heading) * inMm,
              position.y - Math.sin(heading) * inMm,
              500,
            );
            const ray = new THREE.Raycaster(
              new THREE.Vector3(at.x, at.y, at.z),
              new THREE.Vector3(0, -1, 0),
            );
            const first = ray.intersectObjects(group.children)[0]!;
            const where = `flipped ${flipped}, ${inMm} mm in`;
            expect(first.object, where).not.toBe(group.children[0]);
          }
        }
      }
    },
  );

  it('rise with a piece on a higher level', () => {
    const low = fittingBoxes('ramp_ascending', false);
    const high = fittingBoxes('ramp_ascending', false, 64);
    high.forEach((box, i) => {
      expect(box.min.y).toBeCloseTo(low[i]!.min.y + 64);
      expect(box.max.y).toBeCloseTo(low[i]!.max.y + 64);
    });
  });
});
