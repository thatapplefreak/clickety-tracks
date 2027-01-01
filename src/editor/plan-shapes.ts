// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import * as THREE from 'three';

export function rect(width: number, height: number, color: THREE.ColorRepresentation) {
  return new THREE.Mesh(
    new THREE.PlaneGeometry(width, height),
    new THREE.MeshBasicMaterial({ color }),
  );
}

export function circle(radius: number, segments: number, color: number) {
  return new THREE.Mesh(
    new THREE.CircleGeometry(radius, segments),
    new THREE.MeshBasicMaterial({ color }),
  );
}

export function addEdges(mesh: THREE.Mesh, color: number): void {
  mesh.add(
    new THREE.LineSegments(
      new THREE.EdgesGeometry(mesh.geometry),
      new THREE.LineBasicMaterial({ color }),
    ),
  );
}

export function outlinedCircle(radius: number, color: number): THREE.Group {
  const group = new THREE.Group();
  group.add(circle(radius + 1.1, 18, 0x3a2a1c));
  const fill = circle(radius, 18, color);
  fill.position.z = 0.02;
  group.add(fill);
  return group;
}

export function outlinedRect(width: number, height: number, color: number): THREE.Group {
  const group = new THREE.Group();
  group.add(rect(width + 1.6, height + 1.6, 0x3a2a1c));
  const fill = rect(width, height, color);
  fill.position.z = 0.02;
  group.add(fill);
  return group;
}
