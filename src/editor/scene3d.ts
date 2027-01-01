import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { geometryOf } from '../catalog/geometry';
import {
  PEG_DIAMETER_MM,
  SOCKET_DIAMETER_MM,
  TRACK_HEIGHT_MM,
  TRACK_WIDTH_MM,
} from '../catalog/dimensions';
import { sampleCenterline } from '../geometry/paths';
import { transformSegments, worldConnectors } from '../geometry/pose';
import type { Layout, TrainState } from '../layout/types';
import { consistPoses, type PathHistory } from '../train/follower';

/** View-only 3D scene. Layout XY maps to Three XZ; elevation maps to Three Y. */
export class TrackScene3D {
  readonly renderer: THREE.WebGLRenderer;
  readonly camera: THREE.PerspectiveCamera;
  readonly scene = new THREE.Scene();
  readonly controls: OrbitControls;
  private readonly root = new THREE.Group();
  private lastKey = '';

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setClearColor(0xd9cbb3, 1);
    this.camera = new THREE.PerspectiveCamera(50, 1, 1, 8000);
    this.camera.position.set(420, 380, 520);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.target.set(0, 20, 0);
    this.scene.add(this.root);
    this.scene.add(new THREE.AmbientLight(0xffffff, 0.7));
    const sun = new THREE.DirectionalLight(0xffffff, 0.8);
    sun.position.set(200, 400, 120);
    this.scene.add(sun);
    this.resize();
  }

  resize(): void {
    const width = this.canvas.clientWidth || 800;
    const height = this.canvas.clientHeight || 600;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  render(
    layout: Layout,
    trains: { train: TrainState; history?: PathHistory; color?: number }[],
  ): void {
    this.controls.update();
    let poseHash = layout.revision + layout.objects.length;
    for (const piece of layout.pieces) {
      poseHash =
        (poseHash * 33 + piece.x + piece.y * 3 + piece.z * 5 + piece.rotation) %
        1_000_000_007;
    }
    const key = `${layout.id}:${poseHash}`;
    if (key !== this.lastKey) {
      this.lastKey = key;
      this.rebuild(layout);
    }
    this.drawTrains(layout, trains);
    this.renderer.render(this.scene, this.camera);
  }

  private rebuild(layout: Layout): void {
    while (this.root.children.length > 0) {
      const child = this.root.children[0]!;
      this.root.remove(child);
    }
    const table = new THREE.Mesh(
      new THREE.BoxGeometry(layout.table.widthMm, 8, layout.table.depthMm),
      new THREE.MeshLambertMaterial({ color: 0xcbb892 }),
    );
    table.position.set(0, -6, 0);
    this.root.add(table);

    for (const piece of layout.pieces) {
      this.root.add(trackMesh(piece));
      for (const connector of worldConnectors(piece, geometryOf(piece))) {
        this.root.add(endMesh(connector));
      }
    }
    for (const object of layout.objects) {
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(70, 48, 48),
        new THREE.MeshLambertMaterial({
          color: object.kind === 'destination' ? 0x3d6ea8 : 0x8b5a3c,
        }),
      );
      mesh.position.set(object.x, 24, -object.y);
      this.root.add(mesh);
    }
  }

  private drawTrains(
    layout: Layout,
    trains: { train: TrainState; history?: PathHistory; color?: number }[],
  ): void {
    const existing = this.scene.getObjectByName('trains');
    if (existing) this.scene.remove(existing);
    const group = new THREE.Group();
    group.name = 'trains';
    for (const item of trains) {
      for (const pose of consistPoses(layout, item.train, item.history)) {
        const length = pose.kind === 'engine' ? 78 : 62;
        const body = new THREE.Mesh(
          new THREE.BoxGeometry(length, 28, 32),
          new THREE.MeshLambertMaterial({
            color: pose.kind === 'engine' ? (item.color ?? 0x3d6ea8) : 0xc45c4a,
          }),
        );
        body.position.set(pose.x, pose.z + 22 - (pose.roll ?? 0) * 8, -pose.y);
        body.rotation.y = -pose.heading;
        body.rotation.x = pose.roll ?? 0;
        group.add(body);
        if (pose.kind === 'engine') {
          const nose = new THREE.Mesh(
            new THREE.BoxGeometry(8, 22, 26),
            new THREE.MeshLambertMaterial({ color: 0x9aa0a6 }),
          );
          nose.position.set(
            pose.x + Math.cos(pose.heading) * 36,
            pose.z + 22,
            -(pose.y + Math.sin(pose.heading) * 36),
          );
          nose.rotation.y = -pose.heading;
          group.add(nose);
        }
      }
    }
    this.scene.add(group);
  }
}

function trackMesh(piece: Layout['pieces'][0]): THREE.Group {
  const group = new THREE.Group();
  const ends = worldConnectors(piece, geometryOf(piece));
  const z0 = ends[0]?.z ?? piece.z;
  const z1 = ends[ends.length - 1]?.z ?? piece.z;
  for (const route of geometryOf(piece).routes) {
    const points = sampleCenterline(transformSegments(piece, route.segments), 10);
    for (let i = 0; i < points.length - 1; i += 1) {
      const a = points[i]!;
      const b = points[i + 1]!;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len = Math.hypot(dx, dy) || 1;
      const t = points.length <= 1 ? 0 : i / (points.length - 1);
      const z = z0 + (z1 - z0) * t;
      const segment = new THREE.Mesh(
        new THREE.BoxGeometry(len + 1, TRACK_HEIGHT_MM, TRACK_WIDTH_MM),
        new THREE.MeshLambertMaterial({ color: 0xc9955a }),
      );
      segment.position.set((a.x + b.x) / 2, z + TRACK_HEIGHT_MM / 2, -(a.y + b.y) / 2);
      segment.rotation.y = -Math.atan2(dy, dx);
      group.add(segment);
      for (const offset of [-8, 8]) {
        const groove = new THREE.Mesh(
          new THREE.BoxGeometry(len, 2, 4),
          new THREE.MeshLambertMaterial({ color: 0x5c4030 }),
        );
        const hx = Math.cos(Math.atan2(dy, dx) + Math.PI / 2) * offset;
        const hy = Math.sin(Math.atan2(dy, dx) + Math.PI / 2) * offset;
        groove.position.set(
          (a.x + b.x) / 2 + hx,
          z + TRACK_HEIGHT_MM + 0.4,
          -((a.y + b.y) / 2 + hy),
        );
        groove.rotation.y = -Math.atan2(dy, dx);
        group.add(groove);
      }
    }
  }
  return group;
}

function endMesh(connector: ReturnType<typeof worldConnectors>[0]): THREE.Mesh {
  if (connector.gender === 'male') {
    const peg = new THREE.Mesh(
      new THREE.CylinderGeometry(PEG_DIAMETER_MM / 2, PEG_DIAMETER_MM / 2, 10, 12),
      new THREE.MeshLambertMaterial({ color: 0xd9a441 }),
    );
    peg.rotation.z = Math.PI / 2;
    peg.position.set(
      connector.position.x + Math.cos(connector.heading) * 8,
      connector.z + 6,
      -(connector.position.y + Math.sin(connector.heading) * 8),
    );
    return peg;
  }
  const socket = new THREE.Mesh(
    new THREE.TorusGeometry(SOCKET_DIAMETER_MM / 2, 1.6, 8, 16),
    new THREE.MeshLambertMaterial({ color: 0x6b8cae }),
  );
  socket.rotation.y = -connector.heading;
  socket.position.set(connector.position.x, connector.z + 6, -connector.position.y);
  return socket;
}
