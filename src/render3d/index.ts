// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
export {
  consistCenterHeight,
  headingToYaw,
  layoutToThree,
  pieceToMesh,
  poseToMesh,
  threeToLayout,
  yawToHeading,
} from './coords';
export {
  deckHeightMm,
  elevationAt,
  localHeightAt,
  pitchAt,
  sampleElevatedRoute,
  sampleLocalRoute,
} from '../geometry/elevatedRoute';
export {
  applyImpactToRoll,
  impactRollScale,
  rememberImpacts,
  type ViewSimEvent,
} from './events';
export { GROOVE_DEPTH_MM, trackProfile } from './profile';
export {
  TrackView3D,
  mountTrackView3D,
  type DrawnTrain,
  type TrackView3DEditor,
  type TrackView3DState,
} from './view';
/** Compatibility alias used by the editor shell. */
export { TrackView3D as TrackScene3D } from './view';
