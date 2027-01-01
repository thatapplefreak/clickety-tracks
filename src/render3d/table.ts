import * as THREE from 'three';
import type { Layout, SceneObject } from '../layout/types';
import { layoutToThree } from './coords';
import { WOOD_TABLE, WOOD_TABLE_EDGE, woodMaterial } from './materials';

const TABLE_THICKNESS_MM = 18;

export function createTable(layout: Layout): THREE.Group {
  const group = new THREE.Group();
  group.name = 'table';
  const top = new THREE.Mesh(
    new THREE.BoxGeometry(layout.table.widthMm, TABLE_THICKNESS_MM, layout.table.depthMm),
    woodMaterial(WOOD_TABLE),
  );
  top.position.set(0, -TABLE_THICKNESS_MM / 2, 0);
  top.receiveShadow = true;
  top.castShadow = true;
  const edge = new THREE.Mesh(
    new THREE.BoxGeometry(layout.table.widthMm + 8, 6, layout.table.depthMm + 8),
    woodMaterial(WOOD_TABLE_EDGE),
  );
  edge.position.set(0, -TABLE_THICKNESS_MM - 2, 0);
  edge.receiveShadow = true;
  group.add(top, edge);
  return group;
}

export function createSceneObject(object: SceneObject): THREE.Group {
  const group = new THREE.Group();
  const pose = layoutToThree(object.x, object.y, object.z);
  group.position.set(pose.x, pose.y, pose.z);
  group.rotation.y = object.rotation;
  if (object.kind === 'destination') {
    const post = new THREE.Mesh(
      new THREE.CylinderGeometry(3, 3, 36, 10),
      woodMaterial(0x6b5344),
    );
    post.position.y = 18;
    const board = new THREE.Mesh(
      new THREE.BoxGeometry(28, 16, 3),
      woodMaterial(0x3d6ea8),
    );
    board.position.set(0, 34, 0);
    post.castShadow = true;
    board.castShadow = true;
    group.add(post, board);
    return group;
  }
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(70, 42, 48),
    woodMaterial(object.name === 'Engine shed' ? 0x8b5a3c : 0xa56b45),
  );
  body.position.y = 21;
  body.castShadow = true;
  body.receiveShadow = true;
  const roof = new THREE.Mesh(new THREE.BoxGeometry(76, 8, 54), woodMaterial(0x6b3f2a));
  roof.position.y = 46;
  roof.castShadow = true;
  group.add(body, roof);
  return group;
}

export function tableTopY(): number {
  return 0;
}
