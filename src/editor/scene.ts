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
  isElevated,
  levelMarks,
  pieceHeightMm,
  supportingRisers,
} from '../layout/elevation';
import { tunnelsOverTrack } from '../layout/cover';
import { objectsBackToFront, presetOf } from '../layout/objects';
import {
  connectorKey,
  nearbyLikeGenderPairs,
  occupiedConnectors,
} from '../layout/connections';
import type { Layout, PlacedPiece } from '../layout/types';
import { consistPoses, type PathHistory } from '../train/follower';
import { fitView } from './fit';
import { drawLabel } from './label';

const WOOD = 0xc9955a;
const WOOD_DARK = 0x8a6234;
const GROOVE = 0x5c4030;
const SELECT = 0x2f6fed;
const SNAP = 0x2e9d57;
const PEG = 0xd9a441;
const SOCKET = 0x6b8cae;
const CLASH = 0xb42318;
/** Drawing height of table objects, and how far raised track is lifted to cover them. */
const OBJECT_Z = 0.6;
const RAISED_Z = 0.56;

/** Table colours for each theme in style.css. */
const SURFACES = {
  warm: { floor: 0xd9ccb4, table: 0xeee4d2, grid: 0xddd0b8, edge: 0x8a7057 },
  dusk: { floor: 0x1f1813, table: 0x463a2f, grid: 0x54473a, edge: 0x8a735c },
};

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
  /** Pixels at the bottom of the canvas that the train controls cover. */
  coveredPx: () => number = () => 0;
  /** Canvas size at the last fit. Null once the view has been panned or zoomed. */
  private fittedSize: { width: number; height: number } | null = null;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setClearColor(SURFACES.warm.floor, 1);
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
    if (dx !== 0 || dy !== 0) this.fittedSize = null;
    this.resize();
  }

  zoomAt(clientX: number, clientY: number, factor: number): void {
    const before = this.screenToWorld(clientX, clientY);
    this.viewHeight = Math.min(4000, Math.max(180, this.viewHeight * factor));
    this.resize();
    const after = this.screenToWorld(clientX, clientY);
    this.panX += before.x - after.x;
    this.panY += before.y - after.y;
    this.fittedSize = null;
    this.resize();
  }

  fitLayout(layout: Layout): void {
    const aspect = (this.canvas.clientWidth || 800) / (this.canvas.clientHeight || 600);
    const covered = this.coveredPx() / (this.canvas.clientHeight || 600);
    const view = fitView(layout, aspect, Math.min(0.4, covered));
    this.panX = view.centerX;
    this.panY = view.centerY;
    this.viewHeight = view.viewHeight;
    this.fittedSize = {
      width: this.canvas.clientWidth,
      height: this.canvas.clientHeight,
    };
    this.resize();
  }

  /**
   * Call when the canvas may have changed size. Fits the layout again, unless the
   * view has been panned or zoomed since the last fit.
   */
  refitOnResize(layout: Layout): void {
    const { clientWidth: width, clientHeight: height } = this.canvas;
    const fitted = this.fittedSize;
    // The canvas has no size while the 3D view is showing.
    const resized = width > 0 && (fitted?.width !== width || fitted.height !== height);
    if (fitted && resized) this.fitLayout(layout);
    else this.resize();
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
    this.fittedSize = null;
    this.resize();
  }

  render(
    layout: Layout,
    selectedId: string | null,
    ghost: PlacedPiece | null,
    snapOk: boolean,
    trains: {
      train: NonNullable<Parameters<typeof consistPoses>[1]>;
      history?: PathHistory;
      color?: number;
    }[],
  ): void {
    this.syncTrack(layout, selectedId);
    this.clear(this.ghostRoot);
    this.clear(this.trainRoot);
    if (ghost) this.drawPiece(this.ghostRoot, ghost, snapOk, true);
    for (const item of trains) {
      this.drawTrain(layout, item.train, item.history, item.color ?? 0x3d6ea8);
    }
    this.renderer.render(this.scene, this.camera);
  }

  private syncTrack(layout: Layout, selectedId: string | null): void {
    let poseHash = layout.revision;
    for (const piece of layout.pieces) {
      poseHash =
        (poseHash * 33 +
          piece.x +
          piece.y * 3 +
          piece.rotation * 10 +
          piece.z * 5 +
          (piece.flipped ? 1 : 0)) %
        1_000_000_007;
    }
    const objects = layout.objects
      .map((item) => `${item.id}:${item.name}:${item.x}:${item.y}:${item.rotation}`)
      .join('|');
    const theme = document.documentElement.dataset.theme === 'dusk' ? 'dusk' : 'warm';
    const key = `${theme}:${layout.table.widthMm}x${layout.table.depthMm}:${layout.id}:${selectedId ?? ''}:${poseHash}:${layout.connections.length}:${objects}`;
    if (key === this.lastTrackKey) return;
    this.lastTrackKey = key;
    this.clear(this.trackRoot);
    this.pieceGroups.clear();
    const surface = SURFACES[theme];
    this.renderer.setClearColor(surface.floor, 1);
    this.drawTable(layout, surface);
    this.drawGrid(layout, surface.grid);
    this.drawObjects(layout, selectedId);
    const occupied = occupiedConnectors(layout.connections);
    for (const piece of layout.pieces) {
      const group = new THREE.Group();
      this.drawPiece(group, piece, piece.id === selectedId, false);
      this.drawConnectors(group, piece, occupied);
      // Objects are drawn over track on the table, but under raised track.
      if (isElevated(piece)) group.position.z = RAISED_Z;
      this.trackRoot.add(group);
      this.pieceGroups.set(piece.id, group);
    }
    this.drawJoinedJoints(layout);
    this.drawSupports(layout);
    this.drawLevelHelper(layout);
    const covers = tunnelsOverTrack(layout);
    for (const pair of nearbyLikeGenderPairs(layout.pieces)) {
      if (covers.has(pair.a.pieceId) || covers.has(pair.b.pieceId)) continue;
      this.trackRoot.add(clashMarker(pair.a.position.x, pair.a.position.y));
      this.trackRoot.add(clashMarker(pair.b.position.x, pair.b.position.y));
    }
  }

  private drawTable(layout: Layout, surface: (typeof SURFACES)['warm']): void {
    const hw = layout.table.widthMm / 2;
    const hd = layout.table.depthMm / 2;
    const top = new THREE.Mesh(
      new THREE.PlaneGeometry(hw * 2, hd * 2),
      new THREE.MeshBasicMaterial({ color: surface.table }),
    );
    top.position.z = -0.3;
    this.trackRoot.add(top);
    const points = [
      -hw,
      -hd,
      -0.15,
      hw,
      -hd,
      -0.15,
      hw,
      -hd,
      -0.15,
      hw,
      hd,
      -0.15,
      hw,
      hd,
      -0.15,
      -hw,
      hd,
      -0.15,
      -hw,
      hd,
      -0.15,
      -hw,
      -hd,
      -0.15,
    ];
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    this.trackRoot.add(
      new THREE.LineSegments(
        geometry,
        new THREE.LineBasicMaterial({ color: surface.edge }),
      ),
    );
  }

  private drawObjects(layout: Layout, selectedId: string | null): void {
    objectsBackToFront(layout).forEach((object, index, all) => {
      const preset = presetOf(object);
      const group = new THREE.Group();
      const body = new THREE.Mesh(
        new THREE.PlaneGeometry(preset.widthMm, preset.depthMm),
        new THREE.MeshBasicMaterial({ color: preset.color }),
      );
      // Just above track on the table, each object a little over the one behind it.
      body.position.set(object.x, object.y, OBJECT_Z + (index / all.length) * 0.05);
      body.rotation.z = object.rotation;
      group.add(body);
      if (object.id === selectedId) {
        const outline = new THREE.Mesh(
          new THREE.PlaneGeometry(preset.widthMm + 8, preset.depthMm + 8),
          new THREE.MeshBasicMaterial({ color: SELECT }),
        );
        // Under its own object but over the one behind, so a tree on a hill shows it.
        outline.position.copy(body.position);
        outline.position.z -= Math.min(0.01, 0.025 / all.length);
        outline.rotation.z = object.rotation;
        group.add(outline);
      }
      group.add(heightLabelAt(object.x, object.y + preset.depthMm / 2 + 8, object.name));
      this.trackRoot.add(group);
    });
  }

  private drawGrid(layout: Layout, color: number): void {
    const hw = layout.table.widthMm / 2;
    const hd = layout.table.depthMm / 2;
    const step = 54;
    const points: number[] = [];
    for (let x = -Math.floor(hw / step) * step; x <= hw; x += step) {
      points.push(x, -hd, -0.2, x, hd, -0.2);
    }
    for (let y = -Math.floor(hd / step) * step; y <= hd; y += step) {
      points.push(-hw, y, -0.2, hw, y, -0.2);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    this.grid = new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ color }));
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
    if (type.category === 'buffer') {
      const bumper = outlinedRect(8, TRACK_WIDTH_MM + 6, 0x5c4030);
      bumper.position.set(
        piece.x + Math.cos(piece.rotation) * 24,
        piece.y + Math.sin(piece.rotation) * 24,
        0.7,
      );
      bumper.rotation.z = piece.rotation + Math.PI / 2;
      parent.add(bumper);
    }
    const height = pieceHeightMm(piece);
    if (height > 8 || type.category === 'ramp' || type.category === 'riser') {
      parent.add(heightLabelAt(piece.x, piece.y + 22, `${Math.round(height)} mm`));
    }
    if (type.category === 'ramp') {
      parent.add(heightTick(piece, 'a'));
      parent.add(heightTick(piece, 'b'));
      for (const connector of worldConnectors(piece, type)) {
        parent.add(
          heightLabel(piece, connector.connectorId, `${Math.round(connector.z)} mm`),
        );
      }
      parent.add(rampShade(piece));
    }
    if (type.category === 'tunnel') {
      parent.add(tunnelMark(piece));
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
      if (occupied.has(connectorKey(piece.id, connector.connectorId))) continue;
      parent.add(drawEnd(connector, false));
    }
  }

  private drawLevelHelper(layout: Layout): void {
    const marks = levelMarks(layout);
    if (!marks.some((mark) => mark.elevated)) return;
    const levels = [...new Set(marks.map((mark) => Math.round(mark.heightMm)))].sort(
      (a, b) => a - b,
    );
    this.trackRoot.add(
      heightLabelAt(
        layout.table.widthMm / 2 - 70,
        -layout.table.depthMm / 2 + 24,
        levels.map((level) => `${level}`).join(' / ') + ' mm',
      ),
    );
    for (const mark of marks) {
      if (mark.supported) continue;
      const piece = layout.pieces.find((item) => item.id === mark.pieceId);
      if (!piece) continue;
      this.trackRoot.add(clashMarker(piece.x, piece.y));
    }
  }

  private drawSupports(layout: Layout): void {
    for (const piece of layout.pieces) {
      for (const riser of supportingRisers(layout, piece)) {
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute(
          'position',
          new THREE.Float32BufferAttribute(
            [piece.x, piece.y, 0.4, riser.x, riser.y, 0.4],
            3,
          ),
        );
        this.trackRoot.add(
          new THREE.Line(geometry, new THREE.LineBasicMaterial({ color: 0x6b5344 })),
        );
      }
    }
  }

  private drawJoinedJoints(layout: Layout): void {
    for (const connection of layout.connections) {
      const aPiece = layout.pieces.find((piece) => piece.id === connection.aPieceId);
      const bPiece = layout.pieces.find((piece) => piece.id === connection.bPieceId);
      if (!aPiece || !bPiece) continue;
      const a = worldConnectors(aPiece, geometryOf(aPiece)).find(
        (connector) => connector.connectorId === connection.aConnectorId,
      );
      const b = worldConnectors(bPiece, geometryOf(bPiece)).find(
        (connector) => connector.connectorId === connection.bConnectorId,
      );
      if (!a || !b) continue;
      this.trackRoot.add(drawJoinedJoint(a, b));
    }
  }

  private drawTrain(
    layout: Layout,
    train: NonNullable<Parameters<typeof consistPoses>[1]>,
    history?: PathHistory,
    bodyColor = 0x3d6ea8,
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
          color: pose.kind === 'engine' ? bodyColor : 0xc45c4a,
        }),
      );
      body.position.set(pose.x, pose.y, 1.2);
      body.rotation.z = pose.heading;
      const squash = pose.squash ?? 1;
      body.scale.set(1, squash, 1);
      this.trainRoot.add(body);
      if ((pose.roll ?? 0) > 0.2) {
        const side = new THREE.Mesh(
          new THREE.PlaneGeometry(length * 0.92, 10 + (pose.roll ?? 0) * 8),
          new THREE.MeshBasicMaterial({ color: 0x2b241c }),
        );
        side.position.set(
          pose.x + Math.cos(pose.heading + Math.PI / 2) * 10,
          pose.y + Math.sin(pose.heading + Math.PI / 2) * 10,
          1.15,
        );
        side.rotation.z = pose.heading;
        this.trainRoot.add(side);
      }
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
        if (node instanceof THREE.Sprite) {
          node.material.map?.dispose();
          node.material.dispose();
        }
      });
    }
  }
}

function drawEnd(
  connector: ReturnType<typeof worldConnectors>[0],
  joined: boolean,
): THREE.Group {
  const group = new THREE.Group();
  const hx = Math.cos(connector.heading);
  const hy = Math.sin(connector.heading);
  if (connector.gender === 'male') {
    const neckLen = joined ? PEG_LENGTH_MM * 0.7 : 20;
    const neck = outlinedRect(neckLen, PEG_NECK_MM + 3.5, PEG);
    neck.position.set(
      connector.position.x + hx * (neckLen * 0.5),
      connector.position.y + hy * (neckLen * 0.5),
      0.62,
    );
    neck.rotation.z = connector.heading;
    const peg = outlinedCircle(PEG_DIAMETER_MM / 2 + 1.4, PEG);
    const pegOut = joined ? neckLen : 20;
    peg.position.set(
      connector.position.x + hx * pegOut,
      connector.position.y + hy * pegOut,
      0.8,
    );
    group.add(neck, peg);
  } else {
    const hole = new THREE.Mesh(
      new THREE.CircleGeometry(SOCKET_DIAMETER_MM / 2 + 0.2, 22),
      new THREE.MeshBasicMaterial({ color: 0x2a1c12 }),
    );
    const rim = new THREE.Mesh(
      new THREE.RingGeometry(
        SOCKET_DIAMETER_MM / 2 + 0.4,
        SOCKET_DIAMETER_MM / 2 + 5.4,
        22,
      ),
      new THREE.MeshBasicMaterial({ color: SOCKET, side: THREE.DoubleSide }),
    );
    const inset = joined ? 0 : 6;
    hole.position.set(
      connector.position.x - hx * inset,
      connector.position.y - hy * inset,
      0.58,
    );
    rim.position.copy(hole.position);
    rim.position.z = 0.74;
    group.add(hole, rim);
  }
  return group;
}

function drawJoinedJoint(
  a: ReturnType<typeof worldConnectors>[0],
  b: ReturnType<typeof worldConnectors>[0],
): THREE.Group {
  const male = a.gender === 'male' ? a : b;
  const female = a.gender === 'female' ? a : b;
  const group = new THREE.Group();
  const hx = Math.cos(male.heading);
  const hy = Math.sin(male.heading);
  const jointX = (male.position.x + female.position.x) / 2;
  const jointY = (male.position.y + female.position.y) / 2;
  const neck = outlinedRect(22, PEG_NECK_MM + 3.5, PEG);
  neck.position.set(jointX - hx * 14, jointY - hy * 14, 0.88);
  neck.rotation.z = male.heading;
  const socket = new THREE.Mesh(
    new THREE.RingGeometry(
      SOCKET_DIAMETER_MM / 2 + 1.2,
      SOCKET_DIAMETER_MM / 2 + 5.2,
      24,
    ),
    new THREE.MeshBasicMaterial({ color: SOCKET, side: THREE.DoubleSide }),
  );
  socket.position.set(jointX, jointY, 0.82);
  const hole = new THREE.Mesh(
    new THREE.CircleGeometry(SOCKET_DIAMETER_MM / 2 + 1, 24),
    new THREE.MeshBasicMaterial({ color: 0x2a1c12 }),
  );
  hole.position.set(jointX, jointY, 0.78);
  const peg = outlinedCircle(PEG_DIAMETER_MM / 2 + 0.6, PEG);
  peg.position.set(jointX, jointY, 0.92);
  group.add(hole, socket, neck, peg);
  return group;
}

function outlinedCircle(radius: number, color: number): THREE.Group {
  const group = new THREE.Group();
  group.add(
    new THREE.Mesh(
      new THREE.CircleGeometry(radius + 1.1, 18),
      new THREE.MeshBasicMaterial({ color: 0x3a2a1c }),
    ),
  );
  const fill = new THREE.Mesh(
    new THREE.CircleGeometry(radius, 18),
    new THREE.MeshBasicMaterial({ color }),
  );
  fill.position.z = 0.02;
  group.add(fill);
  return group;
}

function outlinedRect(width: number, height: number, color: number): THREE.Group {
  const group = new THREE.Group();
  group.add(
    new THREE.Mesh(
      new THREE.PlaneGeometry(width + 1.6, height + 1.6),
      new THREE.MeshBasicMaterial({ color: 0x3a2a1c }),
    ),
  );
  const fill = new THREE.Mesh(
    new THREE.PlaneGeometry(width, height),
    new THREE.MeshBasicMaterial({ color }),
  );
  fill.position.z = 0.02;
  group.add(fill);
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

function tunnelMark(piece: PlacedPiece): THREE.Group {
  const group = new THREE.Group();
  const body = outlinedRect(28, TRACK_WIDTH_MM + 10, 0x5c5348);
  body.position.set(piece.x, piece.y, 0.55);
  body.rotation.z = piece.rotation;
  group.add(body);
  return group;
}

function rampShade(piece: PlacedPiece): THREE.Mesh {
  const a = worldConnectors(piece, geometryOf(piece)).find(
    (item) => item.connectorId === 'a',
  )!;
  const b = worldConnectors(piece, geometryOf(piece)).find(
    (item) => item.connectorId === 'b',
  )!;
  const geometry = new THREE.BufferGeometry();
  const nx = -(b.position.y - a.position.y);
  const ny = b.position.x - a.position.x;
  const len = Math.hypot(nx, ny) || 1;
  const ox = (nx / len) * 16;
  const oy = (ny / len) * 16;
  geometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      [
        a.position.x + ox,
        a.position.y + oy,
        0.35,
        a.position.x - ox,
        a.position.y - oy,
        0.35,
        b.position.x + ox,
        b.position.y + oy,
        0.35,
        b.position.x - ox,
        b.position.y - oy,
        0.35,
      ],
      3,
    ),
  );
  geometry.setAttribute(
    'color',
    new THREE.Float32BufferAttribute(
      [0.45, 0.32, 0.18, 0.45, 0.32, 0.18, 0.95, 0.82, 0.45, 0.95, 0.82, 0.45],
      3,
    ),
  );
  geometry.setIndex([0, 1, 2, 1, 3, 2]);
  return new THREE.Mesh(
    geometry,
    new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.55 }),
  );
}

function heightLabel(
  piece: PlacedPiece,
  connectorId: string,
  text: string,
): THREE.Sprite {
  const connector = worldConnectors(piece, geometryOf(piece)).find(
    (item) => item.connectorId === connectorId,
  )!;
  return heightLabelAt(connector.position.x, connector.position.y + 18, text);
}

function heightLabelAt(x: number, y: number, text: string): THREE.Sprite {
  const canvas = document.createElement('canvas');
  const size = drawLabel(canvas, text);
  const texture = new THREE.CanvasTexture(canvas);
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture }));
  sprite.position.set(x, y, 1.1);
  sprite.scale.set(size.widthMm, size.heightMm, 1);
  return sprite;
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
