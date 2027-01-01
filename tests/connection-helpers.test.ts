import { describe, expect, it } from 'vitest';
import { geometryOf } from '../src/catalog/geometry';
import { worldConnectors, type WorldConnector } from '../src/geometry/pose';
import {
  connectorKey,
  gendersMate,
  likeGenderClash,
  otherEnd,
} from '../src/layout/connections';
import { emptyLayout } from '../src/layout/document';
import { exitConnector, findRoute, isClosedLoop } from '../src/layout/graph';
import { buildFigureEightLayout, buildOvalLayout } from '../src/layout/samples';
import type { Connection, Layout, PlacedPiece } from '../src/layout/types';
import { piece } from './helpers';

function connectorOf(placed: PlacedPiece, connectorId: string): WorldConnector {
  const found = worldConnectors(placed, geometryOf(placed)).find(
    (item) => item.connectorId === connectorId,
  );
  if (!found) {
    throw new Error(`Connector ${connectorId} not found on ${placed.id}`);
  }
  return found;
}

describe('connection helpers', () => {
  describe('gendersMate', () => {
    it('returns true when connector genders differ and false when they match', () => {
      const p1 = piece({ id: 'p1', typeId: 'straight_long' });
      const p2 = piece({ id: 'p2', typeId: 'straight_long' });
      const p1Female = connectorOf(p1, 'a');
      const p1Male = connectorOf(p1, 'b');
      const p2Female = connectorOf(p2, 'a');
      const p2Male = connectorOf(p2, 'b');

      expect(gendersMate(p1Female, p2Male)).toBe(true);
      expect(gendersMate(p1Male, p2Female)).toBe(true);
      expect(gendersMate(p1Female, p2Female)).toBe(false);
      expect(gendersMate(p1Male, p2Male)).toBe(false);
    });
  });

  describe('likeGenderClash', () => {
    it('returns true only when genders match on different pieces', () => {
      const p1 = piece({ id: 'p1', typeId: 'straight_long' });
      const p2 = piece({ id: 'p2', typeId: 'straight_long' });
      const p1Female = connectorOf(p1, 'a');
      const p1Male = connectorOf(p1, 'b');
      const p2Female = connectorOf(p2, 'a');
      const p2Male = connectorOf(p2, 'b');

      expect(likeGenderClash(p1Male, p2Male)).toBe(true);
      expect(likeGenderClash(p1Female, p2Female)).toBe(true);
      expect(likeGenderClash(p1Male, p2Female)).toBe(false);
      expect(likeGenderClash(p1Female, p2Male)).toBe(false);
      expect(likeGenderClash(p1Male, p1Female)).toBe(false);
    });

    it('returns false when both same-gender connectors belong to the same piece', () => {
      const mm = piece({ id: 'mm', typeId: 'adapter_male_male' });
      const ff = piece({ id: 'ff', typeId: 'adapter_female_female' });

      expect(likeGenderClash(connectorOf(mm, 'a'), connectorOf(mm, 'b'))).toBe(false);
      expect(likeGenderClash(connectorOf(mm, 'a'), connectorOf(mm, 'a'))).toBe(false);
      expect(likeGenderClash(connectorOf(ff, 'a'), connectorOf(ff, 'b'))).toBe(false);
    });
  });

  describe('connectorKey', () => {
    it('formats piece and connector ids as pieceId:connectorId', () => {
      expect(connectorKey('p1', 'a')).toBe('p1:a');
      expect(connectorKey('switch-2', 'diverge')).toBe('switch-2:diverge');
    });
  });

  describe('otherEnd', () => {
    it('returns the opposite end of a joint from either side', () => {
      const joint: Connection = {
        id: 'c1',
        aPieceId: 'p1',
        aConnectorId: 'b',
        bPieceId: 'p2',
        bConnectorId: 'a',
        flexMm: 0,
        flexRad: 0,
      };

      expect(otherEnd(joint, 'p1', 'b')).toEqual({ pieceId: 'p2', connectorId: 'a' });
      expect(otherEnd(joint, 'p2', 'a')).toEqual({ pieceId: 'p1', connectorId: 'b' });
    });

    it('distinguishes ends by connector id even when both ends share a piece id', () => {
      const selfJoint: Connection = {
        id: 'c2',
        aPieceId: 'loop',
        aConnectorId: 'a',
        bPieceId: 'loop',
        bConnectorId: 'b',
        flexMm: 0,
        flexRad: 0,
      };

      expect(otherEnd(selfJoint, 'loop', 'a')).toEqual({
        pieceId: 'loop',
        connectorId: 'b',
      });
      expect(otherEnd(selfJoint, 'loop', 'b')).toEqual({
        pieceId: 'loop',
        connectorId: 'a',
      });
    });
  });
});

describe('graph helpers', () => {
  describe('exitConnector', () => {
    it('returns route.to when forward and route.from when reversed', () => {
      const straight = piece({ id: 's1', typeId: 'straight_long' });
      const through = findRoute(straight, 'through');
      expect(exitConnector(through, false)).toBe('b');
      expect(exitConnector(through, true)).toBe('a');

      const sw = piece({ id: 'sw1', typeId: 'switch_left' });
      const diverge = findRoute(sw, 'diverge');
      expect(exitConnector(diverge, false)).toBe('diverge');
      expect(exitConnector(diverge, true)).toBe('stem');
    });
  });

  describe('isClosedLoop', () => {
    it('returns false for an empty layout', () => {
      expect(isClosedLoop(emptyLayout('Empty'))).toBe(false);
    });

    it('returns false when pieces have unused connectors', () => {
      const lone: Layout = {
        ...emptyLayout('Single'),
        pieces: [piece({ id: 'p1', typeId: 'straight_long' })],
      };
      expect(isClosedLoop(lone)).toBe(false);

      const pair: Layout = {
        ...emptyLayout('Pair'),
        pieces: [
          piece({ id: 'p1', typeId: 'straight_long', x: 0, y: 0 }),
          piece({ id: 'p2', typeId: 'straight_long', x: 216, y: 0 }),
        ],
        connections: [
          {
            id: 'c1',
            aPieceId: 'p1',
            aConnectorId: 'b',
            bPieceId: 'p2',
            bConnectorId: 'a',
            flexMm: 0,
            flexRad: 0,
          },
        ],
      };
      expect(isClosedLoop(pair)).toBe(false);

      const brokenOval = buildOvalLayout();
      brokenOval.connections = brokenOval.connections.slice(1);
      expect(isClosedLoop(brokenOval)).toBe(false);
    });

    it('returns true when the layout has pieces and no unused connectors', () => {
      expect(isClosedLoop(buildOvalLayout())).toBe(true);
      expect(isClosedLoop(buildFigureEightLayout())).toBe(true);
    });
  });
});
