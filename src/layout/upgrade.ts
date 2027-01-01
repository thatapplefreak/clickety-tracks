// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { geometryFromTypeId } from '../catalog/geometry';
import { detachObjectsForPiece } from './objects';
import type { Layout } from './types';

const SAWMILL = 'dest_sawmill';
/** The peg the first sawmill had at the right end of its front track. The toy has none. */
const OLD_RIGHT_PEG = 'b_lower';

/**
 * Give sawmills saved with a track along their front the shape they have now. Joints at
 * the peg that is gone are dropped; the track that was there stays where it is. Objects
 * with magnets held on to that front track, so they now stand there by themselves.
 */
export function upgradeSawmills(layout: Layout): Layout {
  const old = new Set(
    layout.pieces
      .filter(
        ({ typeId, geometry }) =>
          typeId === SAWMILL &&
          geometry.connectors.some(({ id }) => id === OLD_RIGHT_PEG),
      )
      .map(({ id }) => id),
  );
  if (old.size === 0) return layout;
  const onOldPeg = (pieceId: string, connectorId: string) =>
    connectorId === OLD_RIGHT_PEG && old.has(pieceId);
  const upgraded = {
    ...layout,
    pieces: layout.pieces.map((piece) =>
      old.has(piece.id) ? { ...piece, geometry: geometryFromTypeId(SAWMILL) } : piece,
    ),
    connections: layout.connections.filter(
      (joint) =>
        !onOldPeg(joint.aPieceId, joint.aConnectorId) &&
        !onOldPeg(joint.bPieceId, joint.bConnectorId),
    ),
  };
  return [...old].reduce(detachObjectsForPiece, upgraded);
}
