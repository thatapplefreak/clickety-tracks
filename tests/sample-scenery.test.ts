import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  coversTrack,
  footprint,
  insideTable,
  objectsOverlap,
} from '../src/layout/objects';
import {
  buildBridgeLayout,
  buildFigureEightLayout,
  buildOvalLayout,
  buildOverUnderLayout,
  buildRampDemoLayout,
  buildTunnelLayout,
} from '../src/layout/samples';
import { createSceneObject } from '../src/render3d/scenery';
import { createStructure } from '../src/render3d/structures';
import { applyPieceTransform } from '../src/render3d/trackMesh';
import { buildWelcomeLayout } from '../src/ui/first-run';

describe('sample scenery', () => {
  it.each([
    ['oval', buildOvalLayout()],
    ['figure-8', buildFigureEightLayout()],
    ['ramp rise', buildRampDemoLayout()],
    ['ramp to bridge', buildBridgeLayout()],
    ['over and under', buildOverUnderLayout()],
    ['tunnel under bridge', buildTunnelLayout()],
    ['first run', buildWelcomeLayout()],
  ])('stands clear of the track in the %s sample', (_name, layout) => {
    const names = layout.objects.map((item) => item.name);
    expect(names).toContain('Station');
    expect(names.filter((name) => /tree/i.test(name)).length).toBeGreaterThan(2);
    layout.objects.forEach((object, index) => {
      // Platforms and piers reach a little past the wood.
      expect(coversTrack(layout, object, 10), `${object.name} ${index}`).toBe(false);
      for (const corner of footprint(object)) {
        expect(insideTable(layout, corner.x, corner.y)).toBe(true);
      }
      for (const other of layout.objects.slice(index + 1)) {
        expect(objectsOverlap(object, other), `${object.name}, ${other.name}`).toBe(
          false,
        );
      }
    });
  });

  // Track in these runs straight along the table sides, so plain boxes are exact.
  it.each([
    ['ramp rise', buildRampDemoLayout()],
    ['ramp to bridge', buildBridgeLayout()],
    ['over and under', buildOverUnderLayout()],
    ['tunnel under bridge', buildTunnelLayout()],
  ])('keeps the models clear of bridges and tunnels in %s', (_name, layout) => {
    const structures = layout.pieces.flatMap((piece) => {
      const mesh = createStructure(piece, layout.pieces);
      if (!mesh) return [];
      const group = new THREE.Group().add(mesh);
      applyPieceTransform(group, piece);
      return [new THREE.Box3().setFromObject(group)];
    });
    for (const object of layout.objects) {
      const model = createSceneObject(object);
      // A box of one child uses the place of its parent as last updated.
      model.updateMatrixWorld(true);
      const body = new THREE.Box3().setFromObject(model.children[0]!);
      expect(body.getCenter(new THREE.Vector3()).x).toBeCloseTo(object.x, -2);
      const hit = structures.some((box) => box.intersectsBox(body));
      expect(hit, `${object.name} at ${object.x}, ${object.y}`).toBe(false);
    }
  });
});
