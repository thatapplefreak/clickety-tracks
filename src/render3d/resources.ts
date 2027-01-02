// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { disposeLiftSpans } from './liftSpan';
import { disposeSharedMaterials } from './materials';
import { disposeSawmillMoves } from './sawmillMoves';
import { disposeSceneryModels } from './scenery';
import { disposeSignalArms } from './signalArms';
import { disposeStructures } from './structures';
import { disposeTrackResources } from './trackMesh';
import { disposeVehicleModels } from './trainMesh';

/**
 * Free every shared geometry, model, and material cache across all 3D views.
 * Three.js uploads them again if another view still draws.
 */
export function disposeSharedRenderCaches(): void {
  disposeTrackResources();
  disposeStructures();
  disposeLiftSpans();
  disposeSawmillMoves();
  disposeSignalArms();
  disposeSceneryModels();
  disposeVehicleModels();
  disposeSharedMaterials();
}
