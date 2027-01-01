/**
 * Side profile of a piece: its height along a route, millimetres. Real ascending track
 * is a smooth S, level at both ends, and a hill is a smooth bump. Trains, the 3D wood,
 * and the 2D shading all use this one curve.
 */
export interface SideProfile {
  /** Heights of the two ends. */
  startMm: number;
  endMm: number;
  /** Extra height in the middle of a hill. */
  peakMm?: number;
}

/** S-curve from 0 to 1 that is level at both ends. */
function ease(t: number): number {
  return t * t * (3 - 2 * t);
}

function easeSlope(t: number): number {
  return 6 * t * (1 - t);
}

function clamp01(t: number): number {
  return Math.min(1, Math.max(0, t));
}

/** Height at `t`, a share of the route's length from 0 to 1. */
export function profileHeight(profile: SideProfile, t: number): number {
  const at = clamp01(t);
  const { startMm, endMm, peakMm = 0 } = profile;
  const bump = peakMm === 0 ? 0 : peakMm * ease(1 - Math.abs(2 * at - 1));
  return startMm + (endMm - startMm) * ease(at) + bump;
}

/** Climb at `t` as an angle in radians, for a route of this length. */
export function profilePitch(profile: SideProfile, t: number, lengthMm: number): number {
  if (lengthMm <= 0) return 0;
  const at = clamp01(t);
  const { startMm, endMm, peakMm = 0 } = profile;
  const bump = peakMm * 2 * (at < 0.5 ? 1 : -1) * easeSlope(1 - Math.abs(2 * at - 1));
  return Math.atan2((endMm - startMm) * easeSlope(at) + bump, lengthMm);
}
