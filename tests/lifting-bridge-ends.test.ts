// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { LIFTING_BRIDGE_HUT_MM } from '../src/catalog/dimensions';
import { geometryOf } from '../src/catalog/geometry';
import { worldConnector, worldConnectors } from '../src/geometry/pose';
import { rebuildConnections, validateConnections } from '../src/layout/connections';
import {
  activeLayout,
  createWorkspace,
  emptyLayout,
  parseWorkspace,
  serializeWorkspace,
} from '../src/layout/document';
import { duplicateTrack } from '../src/layout/duplicate';
import { makePlacedPiece } from '../src/layout/piece';
import { poseToMate } from '../src/layout/snap';
import type { Layout, PlacedPiece, WorkspaceDocument } from '../src/layout/types';
import { layoutToThree } from '../src/render3d/coords';
import {
  applyPieceTransform,
  createTrackMesh,
  trackBodyMaterial,
} from '../src/render3d/trackMesh';

/*
 * The real lifting bridge has the peg of its deck at the hut's end and the socket at the
 * small pier. Files saved before the app had it that way round keep the ends they had.
 * The fixtures were written by the app as it was: `lifting-bridge-one-piece.json` by the
 * one-piece bridge with a track underneath, and `lifting-bridge-deck-only.json` by the
 * bridge before that, which had only its deck.
 */

type Raw = Record<string, unknown> & {
  catalogRevision: string;
  catalog?: unknown;
  layouts: { pieces: Record<string, unknown>[]; connections: unknown[] }[];
};

const fixture = (name: string): Raw =>
  JSON.parse(readFileSync(`tests/fixtures/lifting-bridge-${name}.json`, 'utf8')) as Raw;

const load = (raw: unknown): WorkspaceDocument => parseWorkspace(raw);
const reload = (doc: WorkspaceDocument): WorkspaceDocument =>
  load(JSON.parse(serializeWorkspace(doc)));

const deck = (piece: PlacedPiece) =>
  Object.fromEntries(
    geometryOf(piece)
      .connectors.filter(({ id }) => id === 'a' || id === 'b')
      .map(({ id, gender }) => [id, gender]),
  );
const NEW = { a: 'male', b: 'female' };
const OLD = { a: 'female', b: 'male' };

const byId = (layout: Layout, id: string) =>
  layout.pieces.find((piece) => piece.id === id)!;
const joints = (layout: Layout) =>
  layout.connections
    .map((joint) =>
      [
        `${joint.aPieceId}.${joint.aConnectorId}`,
        `${joint.bPieceId}.${joint.bConnectorId}`,
      ]
        .sort()
        .join(' '),
    )
    .sort();
const savedJoints = (raw: Raw) => joints(raw.layouts[0] as unknown as Layout);

/** A straight joined to an end of a piece, by whichever of its ends fits. */
function joinedTo(id: string, target: PlacedPiece, endId: string): PlacedPiece {
  const end = geometryOf(target).connectors.find((item) => item.id === endId)!;
  const moving = makePlacedPiece('straight_long', { id, x: 0, y: 0 });
  const enter = geometryOf(moving).connectors.find((item) => item.gender !== end.gender)!;
  return { ...moving, ...poseToMate(moving, enter, worldConnector(target, end)) };
}

/** Pegs drawn in 3D: the fittings that stick out past each end, by connector id. */
function drawnPegs(piece: PlacedPiece): string[] {
  const group = createTrackMesh(piece, trackBodyMaterial());
  applyPieceTransform(group, piece);
  group.updateMatrixWorld(true);
  return worldConnectors(piece, geometryOf(piece))
    .filter((end) => {
      const at = layoutToThree(end.position.x, end.position.y, end.z);
      const foot = new THREE.Vector3(at.x, at.y, at.z);
      const out = new THREE.Vector3(Math.cos(end.heading), 0, -Math.sin(end.heading));
      return group.children.slice(1).some((child) => {
        const offset = child.getWorldPosition(new THREE.Vector3()).sub(foot).setY(0);
        return offset.length() < 30 && offset.normalize().dot(out) > 0.999;
      });
    })
    .map((end) => end.connectorId);
}

describe('a newly placed lifting bridge', () => {
  it('has the peg of its deck at the hut, and the socket at the small pier', () => {
    const bridge = makePlacedPiece('bridge_lifting');
    expect(deck(bridge)).toEqual(NEW);
    const [a, b] = geometryOf(bridge).connectors;
    const hutX = (LIFTING_BRIDGE_HUT_MM.fromX + LIFTING_BRIDGE_HUT_MM.toX) / 2;
    expect(Math.abs(a!.x - hutX)).toBeLessThan(Math.abs(b!.x - hutX));
    // The lower track keeps a socket at each end.
    expect(
      geometryOf(bridge)
        .connectors.slice(2)
        .map(({ gender }) => gender),
    ).toEqual(['female', 'female']);
  });

  it('draws its pegs in 3D where its male ends are, turned or flipped', () => {
    for (const flipped of [false, true]) {
      for (const rotation of [0, 1, Math.PI]) {
        const bridge = makePlacedPiece('bridge_lifting', {
          x: 50,
          y: -20,
          rotation,
          flipped,
        });
        expect(deck(bridge)).toEqual(NEW);
        expect(drawnPegs(bridge)).toEqual(['a']);
      }
    }
  });

  it('stays new through save, load, duplicating, and a second load', () => {
    const bridge = makePlacedPiece('bridge_lifting', { id: 'bridge', x: 0, y: 0 });
    const pieces = [bridge, joinedTo('west', bridge, 'a'), joinedTo('east', bridge, 'b')];
    const layout = {
      ...emptyLayout('New'),
      pieces,
      connections: rebuildConnections(pieces),
    };
    expect(joints(layout)).toEqual(['bridge.a west.a', 'bridge.b east.b']);
    const once = reload(createWorkspace(layout));
    expect(deck(byId(activeLayout(once), 'bridge'))).toEqual(NEW);
    expect(reload(once)).toEqual(once);

    const copied = duplicateTrack(activeLayout(once), ['bridge']);
    const copy = copied.pieces.at(-1)!;
    expect(deck(copy)).toEqual(NEW);
    expect(validateConnections(copied)).toEqual([]);
  });
});

describe('a file saved before the peg moved to the hut', () => {
  it('keeps the ends and joints of one-piece bridges, and loads the same again', () => {
    const raw = fixture('one-piece');
    const doc = load(raw);
    const layout = activeLayout(doc);
    expect(deck(byId(layout, 'bridge'))).toEqual(OLD);
    expect(deck(byId(layout, 'turned'))).toEqual(OLD);
    expect(byId(layout, 'bridge').raised).toBe(true);
    expect(joints(layout)).toEqual(savedJoints(raw));
    expect(joints(layout)).toContain('bridge.a west.b');
    expect(validateConnections(layout)).toEqual([]);
    expect(rebuildConnections(layout.pieces, layout.connections)).toHaveLength(
      layout.connections.length,
    );
    // Drawn with the ends it was saved with.
    expect(drawnPegs(byId(layout, 'bridge'))).toEqual(['b']);
    expect(drawnPegs(byId(layout, 'turned'))).toEqual(['b']);
    expect(reload(doc)).toEqual(doc);
    expect(reload(reload(doc))).toEqual(doc);
  });

  it('gives deck-only bridges their lower track, with the ends they were saved with', () => {
    const raw = fixture('deck-only');
    const doc = load(raw);
    const layout = activeLayout(doc);
    for (const id of ['bridge', 'turned']) {
      const bridge = byId(layout, id);
      expect(deck(bridge)).toEqual(OLD);
      expect(geometryOf(bridge).connectors.map(({ id: end }) => end)).toEqual([
        'a',
        'b',
        'a_lower',
        'b_lower',
      ]);
    }
    expect(joints(layout)).toEqual(savedJoints(raw));
    expect(validateConnections(layout)).toEqual([]);
    expect(drawnPegs(byId(layout, 'bridge'))).toEqual(['b']);
    // Saved again, it has the whole piece in its snapshot and loads the same.
    expect(reload(doc).layouts).toEqual(doc.layouts);
    expect(reload(reload(doc))).toEqual(reload(doc));
  });

  it('keeps old and new bridges apart when both are saved in one file', () => {
    const old = activeLayout(load(fixture('one-piece')));
    const fresh = makePlacedPiece('bridge_lifting', { id: 'fresh', x: 0, y: 900 });
    for (const pieces of [
      [...old.pieces, fresh],
      [fresh, ...old.pieces],
    ]) {
      const both = { ...old, pieces };
      const loaded = activeLayout(reload(createWorkspace(both)));
      expect(deck(byId(loaded, 'fresh'))).toEqual(NEW);
      expect(deck(byId(loaded, 'bridge'))).toEqual(OLD);
      expect(joints(loaded)).toEqual(joints(old));
    }
  });

  it('copies an old bridge with its own ends', () => {
    const old = activeLayout(load(fixture('one-piece')));
    const copied = duplicateTrack(old, ['bridge', 'west']);
    const copies = copied.pieces.slice(old.pieces.length);
    expect(deck(copies[0]!)).toEqual(OLD);
    expect(copied.connections).toHaveLength(old.connections.length + 1);
    expect(validateConnections(copied)).toEqual([]);
  });

  it('keeps old ends on bridges saved without geometry', () => {
    for (const name of ['one-piece', 'deck-only']) {
      const raw = fixture(name);
      delete raw.catalog;
      const layout = activeLayout(load(raw));
      expect(deck(byId(layout, 'bridge'))).toEqual(OLD);
      expect(joints(layout)).toEqual(savedJoints(fixture(name)));
    }
  });

  it('keeps old ends on bridges in a first-version file', () => {
    const doc = load({
      format: 'train-table-builder',
      version: 1,
      layout: {
        name: 'Old',
        pieces: [{ id: 'bridge', typeId: 'bridge_lifting', x: 0, y: 0, rotation: 0 }],
      },
    });
    expect(deck(byId(activeLayout(doc), 'bridge'))).toEqual(OLD);
    expect(reload(doc).layouts).toEqual(doc.layouts);
  });
});
