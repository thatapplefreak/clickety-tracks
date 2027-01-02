// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { newId } from '../layout/ids';
import type {
  DesignVehicle,
  Layout,
  TrainCar,
  TrainDef,
  TrainDesign,
  WorkspaceDocument,
} from '../layout/types';
import { hexToColor } from '../vehicles/parts';
import { catalogKind, getCatalogVehicle } from '../vehicles/registry';
import type { CatalogVehicle } from '../vehicles/types';

/**
 * Trains built in the train builder. A design is saved on the workspace, so every
 * layout can use it. A train placed from one keeps its own copy of the cars, so it
 * runs the same after its design is changed or deleted.
 */

export const ENGINE_BODIES = ['tank', 'tender_engine', 'diesel'] as const;
export const CAR_BODIES = ['log', 'coal', 'coach', 'tanker', 'brake_van'] as const;
export type EngineBody = (typeof ENGINE_BODIES)[number];
export type CarBody = (typeof CAR_BODIES)[number];
/** Every body a vehicle can have. The tender only comes with a tender engine. */
export type VehicleBody = EngineBody | CarBody | 'tender';

export interface BodyInfo {
  label: string;
  kind: TrainCar['kind'];
  lengthMm: number;
  /** Colour it is given when first picked. */
  color: number;
}

export const BODIES: Record<VehicleBody, BodyInfo> = {
  tank: { label: 'Tank engine', kind: 'engine', lengthMm: 78, color: 0x3d8a5a },
  tender_engine: {
    label: 'Tender engine',
    kind: 'engine',
    lengthMm: 78,
    color: 0x3d6ea8,
  },
  diesel: { label: 'Diesel', kind: 'engine', lengthMm: 84, color: 0xd8a623 },
  tender: { label: 'Tender', kind: 'car', lengthMm: 46, color: 0x3d6ea8 },
  log: { label: 'Log wagon', kind: 'car', lengthMm: 62, color: 0xc8412f },
  coal: { label: 'Coal truck', kind: 'car', lengthMm: 62, color: 0x6b5b4b },
  coach: { label: 'Passenger coach', kind: 'car', lengthMm: 84, color: 0xa33a2c },
  tanker: { label: 'Tanker', kind: 'car', lengthMm: 62, color: 0x2f3b45 },
  brake_van: { label: 'Brake van', kind: 'car', lengthMm: 56, color: 0x8a5a3c },
};

export const MAX_DESIGN_CARS = 10;
export const MAX_DESIGNS = 50;
export const MAX_DESIGN_NAME = 40;

/** The body of a saved car, or null for one this version does not know. */
export function knownBody(body: string | undefined): VehicleBody | null {
  return body && Object.hasOwn(BODIES, body) ? (body as VehicleBody) : null;
}

export function isEngineBody(body: string): body is EngineBody {
  return (ENGINE_BODIES as readonly string[]).includes(body);
}

export function isCarBody(body: string): body is CarBody {
  return (CAR_BODIES as readonly string[]).includes(body);
}

export function newDesign(name = 'My train'): TrainDesign {
  return {
    id: newId('design'),
    name,
    engine: { body: 'tank', color: BODIES.tank.color },
    cars: [
      { body: 'coal', color: BODIES.coal.color },
      { body: 'coach', color: BODIES.coach.color },
    ],
  };
}

/** Problems that keep a design from being saved, in plain words. Empty when it is fine. */
export function designProblems(design: TrainDesign): string[] {
  const problems: string[] = [];
  const name = design.name.trim();
  if (!name) problems.push('Give the train a name.');
  if (name.length > MAX_DESIGN_NAME) {
    problems.push(`Keep the name under ${MAX_DESIGN_NAME + 1} letters.`);
  }
  if (!isEngineBody(design.engine.body)) problems.push('Pick an engine.');
  if (design.cars.length > MAX_DESIGN_CARS) {
    problems.push(`A train can pull at most ${MAX_DESIGN_CARS} cars.`);
  }
  if (design.cars.some((car) => !isCarBody(car.body))) {
    problems.push('One of the cars is of an unknown type.');
  }
  const colors = [design.engine.color, ...design.cars.map((car) => car.color)];
  if (colors.some((color) => !isColor(color))) problems.push('A colour is not valid.');
  return problems;
}

export function isColor(value: number): boolean {
  return Number.isInteger(value) && value >= 0 && value <= 0xffffff;
}

/**
 * The catalog vehicle a design vehicle is, when this version knows it and it fits the
 * place: an engine at the front, anything else behind.
 */
export function designCatalogVehicle(
  item: DesignVehicle,
  kind: TrainCar['kind'],
): CatalogVehicle | undefined {
  const found = getCatalogVehicle(item.vehicleId);
  return found && catalogKind(found.role) === kind ? found : undefined;
}

/** A design vehicle for a catalog vehicle, in its own colour. */
export function catalogDesignVehicle(vehicle: CatalogVehicle): DesignVehicle {
  return {
    body: vehicle.baseBody,
    color: hexToColor(vehicle.defaultColor, BODIES[vehicle.baseBody].color),
    vehicleId: vehicle.id,
  };
}

/**
 * The vehicles of a design as they run on the table, with a tender behind a tender
 * engine. A catalog engine brings no tender: its own tender is added as a car.
 */
export function designCars(design: TrainDesign): TrainCar[] {
  const engine = knownBody(design.engine.body) ?? 'tank';
  const catalogEngine = designCatalogVehicle(design.engine, 'engine');
  const cars: TrainCar[] = [vehicle(engine, design.engine.color, catalogEngine)];
  if (engine === 'tender_engine' && !catalogEngine) {
    cars.push(vehicle('tender', design.engine.color));
  }
  for (const car of design.cars) {
    cars.push(
      vehicle(knownBody(car.body) ?? 'log', car.color, designCatalogVehicle(car, 'car')),
    );
  }
  return cars;
}

function vehicle(body: VehicleBody, color: number, catalog?: CatalogVehicle): TrainCar {
  const info = BODIES[body];
  if (!catalog) return { kind: info.kind, lengthMm: info.lengthMm, body, color };
  return {
    kind: info.kind,
    lengthMm: catalog.lengthMm,
    body,
    color,
    vehicleId: catalog.id,
  };
}

/** Add a design, or replace the one with the same id. */
export function saveDesign(
  doc: WorkspaceDocument,
  design: TrainDesign,
): WorkspaceDocument {
  const problems = designProblems(design);
  if (problems.length > 0) throw new Error(problems[0]);
  const clean: TrainDesign = {
    id: design.id,
    name: design.name.trim(),
    engine: { ...design.engine },
    cars: design.cars.map((car) => ({ ...car })),
  };
  const designs = doc.trainDesigns ?? [];
  const exists = designs.some((item) => item.id === design.id);
  if (!exists && designs.length >= MAX_DESIGNS) {
    throw new Error(`You can keep at most ${MAX_DESIGNS} trains.`);
  }
  return {
    ...doc,
    revision: doc.revision + 1,
    trainDesigns: exists
      ? designs.map((item) => (item.id === design.id ? clean : item))
      : [...designs, clean],
  };
}

export function deleteDesign(
  doc: WorkspaceDocument,
  designId: string,
): WorkspaceDocument {
  const designs = doc.trainDesigns ?? [];
  if (!designs.some((item) => item.id === designId)) return doc;
  return {
    ...doc,
    revision: doc.revision + 1,
    trainDesigns: designs.filter((item) => item.id !== designId),
  };
}

/** The design's name, or with a number after it when the layout has a train of that name. */
export function placedName(layout: Layout, name: string): string {
  const names = new Set(layout.trains.map((train) => train.name));
  if (!names.has(name)) return name;
  let number = 2;
  while (names.has(`${name} ${number}`)) number += 1;
  return `${name} ${number}`;
}

/** A train definition for a design, ready to add to a layout. */
export function trainFromDesign(
  layout: Layout,
  design: TrainDesign,
  speedMmS?: number,
): TrainDef {
  const def: TrainDef = {
    id: newId('train'),
    name: placedName(layout, design.name.trim() || 'My train'),
    cars: designCars(design),
    designId: design.id,
  };
  if (speedMmS !== undefined) def.speedMmS = speedMmS;
  return def;
}

/** Move the car at `from` to `to`, both positions in the list of cars. */
export function moveCar(design: TrainDesign, from: number, to: number): TrainDesign {
  if (from === to || from < 0 || to < 0) return design;
  if (from >= design.cars.length || to >= design.cars.length) return design;
  const cars = [...design.cars];
  const [car] = cars.splice(from, 1);
  cars.splice(to, 0, car!);
  return { ...design, cars };
}
