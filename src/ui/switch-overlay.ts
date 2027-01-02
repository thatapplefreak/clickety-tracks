// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import * as THREE from 'three';
import {
  showsSwitchDirection,
  switchDirectionMark,
  type RoutePoint,
  type SwitchDirectionMark,
} from '../layout/switch-routes';
import type { Layout, PlacedPiece } from '../layout/types';
import type { ThemeName } from './prefs';

/** Colours of the marks in each theme. The track is wood in both, so they stay close. */
export const SWITCH_DIRECTION_COLORS: Record<
  ThemeName,
  { active: number; arrow: number; casing: number; muted: number; mutedOpacity: number }
> = {
  warm: {
    active: 0x17b3a6,
    arrow: 0xffffff,
    casing: 0x0b3936,
    muted: 0x4a3a2b,
    mutedOpacity: 0.55,
  },
  dusk: {
    active: 0x46e0cf,
    arrow: 0xf2fffd,
    casing: 0x06201e,
    muted: 0x2a2018,
    mutedOpacity: 0.6,
  },
};

/** Widths and lengths of the marks, millimetres. Track is 40 mm wide. */
const ACTIVE_WIDTH = 9;
const CASING = 2.2;
const MUTED_WIDTH = 3;
const DASH = 7;
const GAP = 6;
const CHEVRON_LENGTH = 17;
const CHEVRON_WIDTH = 26;
/** Chevrons along a route that trains choose at one end, as shares of its length. */
const ONE_WAY_AT = [0.4, 0.82];
/** Chevrons on a route chosen the same from both ends: one pointing out at each. */
const TWO_WAY_AT = [0.18, 0.82];

/** Height over the track's base of each layer, millimetres, bottom first. */
interface Lifts {
  muted: number;
  casing: number;
  active: number;
}

/** The 2D plan draws marks just over the wood; 3D lays them on the top of the track. */
export const PLAN_LIFTS: Lifts = { muted: 2, casing: 2.6, active: 3.2 };

interface Materials {
  active: THREE.MeshBasicMaterial;
  arrow: THREE.MeshBasicMaterial;
  casing: THREE.MeshBasicMaterial;
  muted: THREE.MeshBasicMaterial;
}

function makeMaterials(theme: ThemeName): Materials {
  const colors = SWITCH_DIRECTION_COLORS[theme];
  const base = {
    side: THREE.DoubleSide,
    // Kept just in front of the wood, so the marks never flicker with it.
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  } as const;
  return {
    active: new THREE.MeshBasicMaterial({ ...base, color: colors.active }),
    arrow: new THREE.MeshBasicMaterial({ ...base, color: colors.arrow }),
    casing: new THREE.MeshBasicMaterial({ ...base, color: colors.casing }),
    muted: new THREE.MeshBasicMaterial({
      ...base,
      color: colors.muted,
      transparent: true,
      opacity: colors.mutedOpacity,
      depthWrite: false,
    }),
  };
}

function normalAt(points: RoutePoint[], i: number): { nx: number; ny: number } {
  const prev = points[Math.max(0, i - 1)]!;
  const next = points[Math.min(points.length - 1, i + 1)]!;
  const dx = next.x - prev.x;
  const dy = next.y - prev.y;
  const len = Math.hypot(dx, dy) || 1;
  return { nx: -dy / len, ny: dx / len };
}

/** A flat band of `width` along the points, as triangles, appended to `out`. */
function strip(points: RoutePoint[], width: number, lift: number, out: number[]): void {
  const half = width / 2;
  for (let i = 0; i < points.length - 1; i += 1) {
    const a = points[i]!;
    const b = points[i + 1]!;
    const na = normalAt(points, i);
    const nb = normalAt(points, i + 1);
    const a1 = [a.x + na.nx * half, a.y + na.ny * half, a.z + lift];
    const a2 = [a.x - na.nx * half, a.y - na.ny * half, a.z + lift];
    const b1 = [b.x + nb.nx * half, b.y + nb.ny * half, b.z + lift];
    const b2 = [b.x - nb.nx * half, b.y - nb.ny * half, b.z + lift];
    out.push(...a1, ...a2, ...b1, ...a2, ...b2, ...b1);
  }
}

function lengthOf(points: RoutePoint[]): number[] {
  const at = [0];
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1]!;
    const b = points[i]!;
    at.push(at[i - 1]! + Math.hypot(b.x - a.x, b.y - a.y));
  }
  return at;
}

/** Point and heading at `share` of the way along. */
function pointAt(
  points: RoutePoint[],
  share: number,
): { x: number; y: number; z: number; dx: number; dy: number } {
  const at = lengthOf(points);
  const target = share * at[at.length - 1]!;
  let i = 1;
  while (i < points.length - 1 && at[i]! < target) i += 1;
  const a = points[i - 1]!;
  const b = points[i]!;
  const span = at[i]! - at[i - 1]! || 1;
  const t = Math.min(1, Math.max(0, (target - at[i - 1]!) / span));
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    z: a.z + (b.z - a.z) * t,
    dx: (b.x - a.x) / len,
    dy: (b.y - a.y) / len,
  };
}

/** Pieces of the points, each `DASH` long with a `GAP` between. */
function dashes(points: RoutePoint[]): RoutePoint[][] {
  const at = lengthOf(points);
  const total = at[at.length - 1]!;
  const runs: RoutePoint[][] = [];
  for (let start = GAP / 2; start < total; start += DASH + GAP) {
    const end = Math.min(total, start + DASH);
    const run: RoutePoint[] = [pointAt(points, start / total)];
    for (let i = 0; i < points.length; i += 1) {
      if (at[i]! > start && at[i]! < end) run.push(points[i]!);
    }
    run.push(pointAt(points, end / total));
    runs.push(run);
  }
  return runs;
}

/** An arrowhead with a notch at the back, pointing along (dx, dy), as triangles. */
function chevron(
  at: { x: number; y: number; z: number; dx: number; dy: number },
  grow: number,
  lift: number,
  out: number[],
): void {
  const length = CHEVRON_LENGTH + grow * 2;
  const half = CHEVRON_WIDTH / 2 + grow;
  const { x, y, dx, dy } = at;
  const nx = -dy;
  const ny = dx;
  const z = at.z + lift;
  const tip = [x + dx * (length / 2), y + dy * (length / 2), z];
  const left = [x - dx * (length / 2) + nx * half, y - dy * (length / 2) + ny * half, z];
  const right = [x - dx * (length / 2) - nx * half, y - dy * (length / 2) - ny * half, z];
  const notch = [x - dx * (length * 0.05), y - dy * (length * 0.05), z];
  out.push(...tip, ...left, ...notch, ...tip, ...notch, ...right);
}

function mesh(positions: number[], material: THREE.Material, order: number): THREE.Mesh {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  const node = new THREE.Mesh(geometry, material);
  node.renderOrder = order;
  // The marks are only a picture: clicks go to the track underneath.
  node.raycast = () => {};
  return node;
}

/** Meshes for one piece's marks, in layout millimetres with z up. */
export function buildSwitchDirectionGroup(
  mark: SwitchDirectionMark,
  materials: Materials,
  lifts: Lifts,
): THREE.Group {
  const group = new THREE.Group();
  group.name = `switch-direction:${mark.pieceId}`;
  group.userData.switchDirection = mark.active?.routeId ?? null;
  const muted: number[] = [];
  for (const route of mark.inactive) {
    for (const run of dashes(route.points)) strip(run, MUTED_WIDTH, lifts.muted, muted);
  }
  if (muted.length > 0) group.add(mesh(muted, materials.muted, 1));
  const active = mark.active;
  if (!active) return group;
  const casing: number[] = [];
  const fill: number[] = [];
  const arrows: number[] = [];
  strip(active.points, ACTIVE_WIDTH + CASING * 2, lifts.casing, casing);
  strip(active.points, ACTIVE_WIDTH, lifts.active, fill);
  const shares = active.oneWay ? ONE_WAY_AT : TWO_WAY_AT;
  shares.forEach((share) => {
    const at = pointAt(active.points, share);
    // On a two-way route the first chevron points back, out of the near end.
    const back = !active.oneWay && share < 0.5;
    const facing = back ? { ...at, dx: -at.dx, dy: -at.dy } : at;
    chevron(facing, CASING, lifts.casing + 0.02, casing);
    chevron(facing, 0, lifts.active + 0.02, arrows);
  });
  group.add(
    mesh(casing, materials.casing, 2),
    mesh(fill, materials.active, 3),
    mesh(arrows, materials.arrow, 4),
  );
  return group;
}

function pieceKey(piece: PlacedPiece): string {
  return [
    piece.typeId,
    piece.x,
    piece.y,
    piece.z,
    piece.rotation,
    piece.pitch,
    piece.flipped,
    piece.switchState ?? '',
  ].join(':');
}

function disposeGroup(group: THREE.Group): void {
  group.traverse((node) => {
    if (node instanceof THREE.Mesh) node.geometry.dispose();
  });
}

/**
 * The marks that show which way each switch is set. Each piece's meshes are kept until
 * that piece changes, so toggling one switch builds only its own. Nothing is built or
 * drawn while the marks are off.
 */
export class SwitchDirectionLayer {
  readonly root = new THREE.Group();
  private readonly pieces = new Map<string, { key: string; group: THREE.Group }>();
  private materials: Materials | null = null;
  private theme: ThemeName | null = null;

  constructor(private readonly lifts: Lifts = PLAN_LIFTS) {
    this.root.name = 'switch-directions';
    this.root.visible = false;
    this.root.raycast = () => {};
  }

  /** Bring the marks up to date. True when anything drawn changed. */
  sync(layout: Layout, theme: ThemeName, enabled: boolean): boolean {
    if (!enabled) {
      if (!this.root.visible && this.pieces.size === 0) return false;
      this.clear();
      return true;
    }
    let changed = !this.root.visible;
    this.root.visible = true;
    if (theme !== this.theme) {
      this.clear();
      this.root.visible = true;
      this.theme = theme;
      this.materials = makeMaterials(theme);
      changed = true;
    }
    const materials = this.materials!;
    const seen = new Set<string>();
    for (const piece of layout.pieces) {
      if (!showsSwitchDirection(piece)) continue;
      seen.add(piece.id);
      const key = pieceKey(piece);
      const held = this.pieces.get(piece.id);
      if (held?.key === key) continue;
      if (held) {
        this.root.remove(held.group);
        disposeGroup(held.group);
      }
      const mark = switchDirectionMark(piece);
      if (!mark) continue;
      const group = buildSwitchDirectionGroup(mark, materials, this.lifts);
      this.root.add(group);
      this.pieces.set(piece.id, { key, group });
      changed = true;
    }
    for (const [id, held] of this.pieces) {
      if (seen.has(id)) continue;
      this.root.remove(held.group);
      disposeGroup(held.group);
      this.pieces.delete(id);
      changed = true;
    }
    return changed;
  }

  /** The route each marked piece shows, by piece id. For tests. */
  shownRoutes(): Record<string, string | null> {
    const shown: Record<string, string | null> = {};
    for (const [id, { group }] of this.pieces) {
      shown[id] = (group.userData.switchDirection as string | null) ?? null;
    }
    return shown;
  }

  /** Drop every mark and free their GPU memory. */
  clear(): void {
    for (const { group } of this.pieces.values()) disposeGroup(group);
    this.pieces.clear();
    this.root.clear();
    this.root.visible = false;
    if (this.materials) {
      for (const material of Object.values(this.materials)) material.dispose();
    }
    this.materials = null;
    this.theme = null;
  }

  dispose(): void {
    this.clear();
  }
}
