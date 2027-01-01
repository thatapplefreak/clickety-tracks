import * as THREE from 'three';
import { geometryOf } from '../catalog/geometry';
import {
  PEG_DIAMETER_MM,
  PEG_LENGTH_MM,
  PEG_NECK_MM,
  SOCKET_DIAMETER_MM,
  TRACK_WIDTH_MM,
} from '../catalog/dimensions';
import { sampleCenterline } from '../geometry/paths';
import { transformSegments, worldConnectors } from '../geometry/pose';
import {
  connectorKey,
  nearbyLikeGenderPairs,
  occupiedConnectors,
} from '../layout/connections';
import type { Layout, PlacedPiece } from '../layout/types';
import { consistPoses, type PathHistory } from '../train/follower';

const WOOD = 0xc9955a;
const WOOD_DARK = 0x8a6234;
const GROOVE = 0x5c4030;
const SELECT = 0x2f6fed;
const SNAP = 0x2e9d57;
const PEG = 0xd9a441;
const SOCKET = 0x6b8cae;
const CLASH = 0xb42318;

export class TrackScene {
  readonly renderer: THREE.WebGLRenderer;
  readonly camera: THREE.OrthographicCamera;
  readonly scene = new THREE.Scene();
  private readonly trackRoot = new THREE.Group();
  private readonly trainRoot = new THREE.Group();
  private readonly ghostRoot = new THREE.Group();
  private readonly pieceGroups = new Map<string, THREE.Group>();
  private grid: THREE.LineSegments | null = null;
  private viewHeight = 900;
  private panX = 80;
  private panY = 40;
  private lastTrackKey = '';

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setClearColor(0xe7dcc8, 1);
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
    this.camera.position.set(0, 0, 20);
    this.scene.add(this.trackRoot, this.trainRoot, this.ghostRoot);
    this.scene.add(new THREE.AmbientLight(0xffffff, 1));
    this.resize();
  }

  resize(): void {
    const width = this.canvas.clientWidth || 800;
    const height = this.canvas.clientHeight || 600;
    this.renderer.setSize(width, height, false);
    const aspect = width / height;
    const halfH = this.viewHeight / 2;
    const halfW = halfH * aspect;
    this.camera.left = -halfW;
    this.camera.right = halfW;
    this.camera.top = halfH;
    this.camera.bottom = -halfH;
    this.camera.updateProjectionMatrix();
    this.camera.position.set(this.panX, this.panY, 20);
    this.camera.lookAt(this.panX, this.panY, 0);
  }

  screenToWorld(clientX: number, clientY: number): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ndcY = -(((clientY - rect.top) / rect.height) * 2 - 1);
    const vector = new THREE.Vector3(ndcX, ndcY, 0).unproject(this.camera);
    return { x: vector.x, y: vector.y };
  }

  panByPixels(dx: number, dy: number): void {
    const rect = this.canvas.getBoundingClientRect();
    const worldPerPixel = this.viewHeight / rect.height;
    this.panX -= dx * worldPerPixel;
    this.panY += dy * worldPerPixel;
    this.resize();
  }

  zoomAt(clientX: number, clientY: number, factor: number): void {
    const before = this.screenToWorld(clientX, clientY);
    this.viewHeight = Math.min(4000, Math.max(180, this.viewHeight * factor));
    this.resize();
    const after = this.screenToWorld(clientX, clientY);
    this.panX += before.x - after.x;
    this.panY += before.y - after.y;
    this.resize();
  }

  fitLayout(layout: Layout): void {
    if (layout.pieces.length === 0) {
      this.panX = 0;
      this.panY = 0;
      this.viewHeight = 900;
      this.resize();
      return;
    }
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const piece of layout.pieces) {
      for (const connector of worldConnectors(piece, geometryOf(piece))) {
        minX = Math.min(minX, connector.position.x);
        minY = Math.min(minY, connector.position.y);
        maxX = Math.max(maxX, connector.position.x);
        maxY = Math.max(maxY, connector.position.y);
      }
    }
    this.panX = (minX + maxX) / 2;
    this.panY = (minY + maxY) / 2;
    this.viewHeight = Math.max(420, (maxY - minY) * 1.8, (maxX - minX) * 1.2);
    this.resize();
  }

  focusJoint(layout: Layout): void {
    const connection = layout.connections[0];
    if (!connection) return;
    const piece = layout.pieces.find((item) => item.id === connection.aPieceId);
    if (!piece) return;
    const connector = worldConnectors(piece, geometryOf(piece)).find(
      (item) => item.connectorId === connection.aConnectorId,
    );
    if (!connector) return;
    this.panX = connector.position.x;
    this.panY = connector.position.y;
    this.viewHeight = 90;
    this.resize();
  }

  render(
    layout: Layout,
    selectedId: string | null,
    ghost: PlacedPiece | null,
    snapOk: boolean,
    trainPose: Layout['pieces'] extends never
      ? never
      : Parameters<typeof consistPoses>[1] | null,
    history?: PathHistory,
  ): void {
    this.syncTrack(layout, selectedId);
    this.clear(this.ghostRoot);
    this.clear(this.trainRoot);
    if (ghost) this.drawPiece(this.ghostRoot, ghost, snapOk, true);
    if (trainPose) this.drawTrain(layout, trainPose, history);
    this.renderer.render(this.scene, this.camera);
  }

  hitPiece(layout: Layout, x: number, y: number): PlacedPiece | null {
    let best: PlacedPiece | null = null;
    let bestDist = TRACK_WIDTH_MM * 0.7;
    for (const piece of layout.pieces) {
      for (const route of geometryOf(piece).routes) {
        const points = sampleCenterline(transformSegments(piece, route.segments), 8);
        for (const point of points) {
          const dist = Math.hypot(point.x - x, point.y - y);
          if (dist < bestDist) {
            best = piece;
            bestDist = dist;
          }
        }
      }
    }
    return best;
  }

  private syncTrack(layout: Layout, selectedId: string | null): void {
    const key = JSON.stringify({
      selectedId,
      connections: layout.connections.map((connection) => connection.id),
      pieces: layout.pieces.map((piece) => [
        piece.id,
        piece.x,
        piece.y,
        piece.z,
        piece.rotation,
        piece.flipped,
        piece.switchState,
      ]),
    });
    if (key === this.lastTrackKey) return;
    this.lastTrackKey = key;
    this.clear(this.trackRoot);
    this.pieceGroups.clear();
    this.drawGrid();
    const occupied = occupiedConnectors(layout.connections);
    for (const piece of layout.pieces) {
      const group = new THREE.Group();
      this.drawPiece(group, piece, piece.id === selectedId, false);
      this.drawConnectors(group, piece, occupied);
      this.trackRoot.add(group);
      this.pieceGroups.set(piece.id, group);
    }
    for (const pair of nearbyLikeGenderPairs(layout.pieces)) {
      this.trackRoot.add(clashMarker(pair.a.position.x, pair.a.position.y));
      this.trackRoot.add(clashMarker(pair.b.position.x, pair.b.position.y));
    }
  }

  private drawGrid(): void {
    const size = 2400;
    const step = 54;
    const points: number[] = [];
    for (let x = -size; x <= size; x += step) {
      points.push(x, -size, -0.2, x, size, -0.2);
    }
    for (let y = -size; y <= size; y += step) {
      points.push(-size, y, -0.2, size, y, -0.2);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    this.grid = new THREE.LineSegments(
      geometry,
      new THREE.LineBasicMaterial({ color: 0xd3c4aa }),
    );
    this.trackRoot.add(this.grid);
  }

  private drawPiece(
    parent: THREE.Group,
    piece: PlacedPiece,
    selected: boolean,
    ghost: boolean,
  ): void {
    const type = geometryOf(piece);
    const color = ghost ? (selected ? SNAP : 0xb7c7b0) : WOOD;
    for (const route of type.routes) {
      const segments = transformSegments(piece, route.segments);
      const points = sampleCenterline(segments, 5);
      parent.add(
        ribbonMesh(points, TRACK_WIDTH_MM, color, ghost ? 0.55 : 1, selected && !ghost),
      );
      parent.add(grooveLines(points));
    }
    if (type.category === 'ramp') {
      parent.add(heightTick(piece, 'a'));
      parent.add(heightTick(piece, 'b'));
    }
    if (type.switchable) {
      parent.add(makeMarker(piece.x, piece.y, 0x8b3a3a));
    }
  }

  private drawConnectors(
    parent: THREE.Group,
    piece: PlacedPiece,
    occupied: Set<string>,
  ): void {
    for (const connector of worldConnectors(piece, geometryOf(piece))) {
      const joined = occupied.has(connectorKey(piece.id, connector.connectorId));
      parent.add(drawEnd(connector, joined));
    }
  }

  private drawTrain(
    layout: Layout,
    train: NonNullable<Parameters<typeof consistPoses>[1]>,
    history?: PathHistory,
  ): void {
    for (const pose of consistPoses(layout, train, history)) {
      const length = pose.kind === 'engine' ? 78 : 62;
      const width = 32;
      const shape = new THREE.Shape();
      shape.moveTo(-length / 2, -width / 2);
      shape.lineTo(length / 2 - 8, -width / 2);
      shape.lineTo(length / 2, 0);
      shape.lineTo(length / 2 - 8, width / 2);
      shape.lineTo(-length / 2, width / 2);
      shape.closePath();
      const body = new THREE.Mesh(
        new THREE.ShapeGeometry(shape),
        new THREE.MeshBasicMaterial({
          color: pose.kind === 'engine' ? 0x3d6ea8 : 0xc45c4a,
        }),
      );
      body.position.set(pose.x, pose.y, 1.2);
      body.rotation.z = pose.heading;
      this.trainRoot.add(body);
      if (pose.kind === 'engine') {
        const nose = new THREE.Mesh(
          new THREE.CircleGeometry(7, 12),
          new THREE.MeshBasicMaterial({ color: 0x9aa0a6 }),
        );
        nose.position.set(
          pose.x + Math.cos(pose.heading) * 34,
          pose.y + Math.sin(pose.heading) * 34,
          1.3,
        );
        this.trainRoot.add(nose);
      }
    }
  }

  private clear(group: THREE.Group): void {
    while (group.children.length > 0) {
      const child = group.children[0]!;
      group.remove(child);
      child.traverse((node) => {
        if (node instanceof THREE.Mesh || node instanceof THREE.Line) {
          node.geometry.dispose();
          const material = node.material;
          if (Array.isArray(material)) material.forEach((item) => item.dispose());
          else material.dispose();
        }
      });
    }
  }
}

function drawEnd(
  connector: ReturnType<typeof worldConnectors>[0],
  _joined: boolean,
): THREE.Group {
  const group = new THREE.Group();
  const hx = Math.cos(connector.heading);
  const hy = Math.sin(connector.heading);
  if (connector.gender === 'male') {
    const neck = new THREE.Mesh(
      new THREE.PlaneGeometry(PEG_LENGTH_MM * 0.45, PEG_NECK_MM),
      new THREE.MeshBasicMaterial({ color: PEG }),
    );
    neck.position.set(
      connector.position.x + hx * (PEG_LENGTH_MM * 0.22),
      connector.position.y + hy * (PEG_LENGTH_MM * 0.22),
      0.45,
    );
    neck.rotation.z = connector.heading;
    const peg = new THREE.Mesh(
      new THREE.CircleGeometry(PEG_DIAMETER_MM / 2, 18),
      new THREE.MeshBasicMaterial({ color: PEG }),
    );
    peg.position.set(
      connector.position.x + hx * PEG_LENGTH_MM * 0.7,
      connector.position.y + hy * PEG_LENGTH_MM * 0.7,
      0.5,
    );
    group.add(neck, peg);
  } else {
    const socket = new THREE.Mesh(
      new THREE.RingGeometry(SOCKET_DIAMETER_MM / 2 - 2.2, SOCKET_DIAMETER_MM / 2, 18),
      new THREE.MeshBasicMaterial({
        color: SOCKET,
        side: THREE.DoubleSide,
      }),
    );
    socket.position.set(
      connector.position.x - hx * 4,
      connector.position.y - hy * 4,
      0.5,
    );
    group.add(socket);
  }
  return group;
}

function clashMarker(x: number, y: number): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.RingGeometry(8, 11, 16),
    new THREE.MeshBasicMaterial({ color: CLASH, side: THREE.DoubleSide }),
  );
  mesh.position.set(x, y, 0.8);
  return mesh;
}

function heightTick(piece: PlacedPiece, connectorId: string): THREE.Mesh {
  const connector = worldConnectors(piece, geometryOf(piece)).find(
    (item) => item.connectorId === connectorId,
  )!;
  const mesh = new THREE.Mesh(
    new THREE.CircleGeometry(4 + connector.z / 16, 12),
    new THREE.MeshBasicMaterial({ color: connector.z > 1 ? 0x2f6fed : 0x3d5c4a }),
  );
  mesh.position.set(connector.position.x, connector.position.y, 0.7);
  return mesh;
}

function ribbonMesh(
  points: { x: number; y: number }[],
  width: number,
  color: number,
  opacity: number,
  selected = false,
): THREE.Mesh {
  const half = width / 2;
  const vertices: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i < points.length; i += 1) {
    const prev = points[Math.max(0, i - 1)]!;
    const next = points[Math.min(points.length - 1, i + 1)]!;
    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = (-dy / len) * half;
    const ny = (dx / len) * half;
    const point = points[i]!;
    vertices.push(point.x + nx, point.y + ny, 0.1, point.x - nx, point.y - ny, 0.1);
    if (i < points.length - 1) {
      const a = i * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setIndex(indices);
  const material = new THREE.MeshBasicMaterial({
    color,
    transparent: opacity < 1,
    opacity,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.add(
    new THREE.LineSegments(
      new THREE.EdgesGeometry(geometry),
      new THREE.LineBasicMaterial({ color: selected ? SELECT : WOOD_DARK }),
    ),
  );
  return mesh;
}

function grooveLines(points: { x: number; y: number }[]): THREE.LineSegments {
  const positions: number[] = [];
  for (const offset of [-13, 13]) {
    for (let i = 0; i < points.length - 1; i += 1) {
      const a = points[i]!;
      const b = points[i + 1]!;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len = Math.hypot(dx, dy) || 1;
      const nx = (-dy / len) * offset;
      const ny = (dx / len) * offset;
      positions.push(a.x + nx, a.y + ny, 0.25, b.x + nx, b.y + ny, 0.25);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  return new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ color: GROOVE }));
}

function makeMarker(x: number, y: number, color: number): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.CircleGeometry(6, 12),
    new THREE.MeshBasicMaterial({ color }),
  );
  mesh.position.set(x, y, 0.5);
  return mesh;
}
