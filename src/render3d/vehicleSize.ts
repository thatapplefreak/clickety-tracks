// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import type { ConsistPose } from '../train/follower';

/** Outer size of each vehicle mesh, wheels and chimney included, millimetres. */
export const VEHICLE_SIZE: Record<
  ConsistPose['kind'],
  { lengthMm: number; widthMm: number; heightMm: number }
> = {
  engine: { lengthMm: 78, widthMm: 32, heightMm: 38 },
  car: { lengthMm: 62, widthMm: 32, heightMm: 26 },
};
