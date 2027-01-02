import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  createWorkspace,
  parseWorkspace,
  serializeWorkspace,
} from '../src/layout/document';
import { buildOvalLayout } from '../src/layout/samples';
import type { TrainDesign, WorkspaceDocument } from '../src/layout/types';
import { createCarMesh, createEngineMesh } from '../src/render3d/trainMesh';
import { GREY_FRONT } from '../src/render3d/materials';
import {
  BODIES,
  CAR_BODIES,
  deleteDesign,
  designCars,
  designProblems,
  ENGINE_BODIES,
  MAX_DESIGN_CARS,
  moveCar,
  newDesign,
  placedName,
  saveDesign,
  trainFromDesign,
} from '../src/train/designs';
import { consistLength, PathHistory } from '../src/train/follower';
import { placeTrain } from '../src/train/roster';
import { stepSimulation } from '../src/train/sim';

function design(overrides: Partial<TrainDesign> = {}): TrainDesign {
  return {
    id: 'design_1',
    name: 'Green goods',
    engine: { body: 'tender_engine', color: 0x3d8a5a },
    cars: [
      { body: 'coal', color: 0x222222 },
      { body: 'coach', color: 0xaa3322 },
    ],
    ...overrides,
  };
}

/** A workspace file as saved by the app before the train builder. */
function oldSave(): Record<string, unknown> {
  const doc = JSON.parse(serializeWorkspace(createWorkspace(buildOvalLayout())));
  delete doc.trainDesigns;
  return doc;
}

describe('train designs', () => {
  it('puts a tender behind a tender engine, in the engine colour', () => {
    const cars = designCars(design());
    expect(cars.map((car) => car.body)).toEqual([
      'tender_engine',
      'tender',
      'coal',
      'coach',
    ]);
    expect(cars.map((car) => car.kind)).toEqual(['engine', 'car', 'car', 'car']);
    expect(cars[1]!.color).toBe(0x3d8a5a);
    expect(cars.map((car) => car.lengthMm)).toEqual([
      BODIES.tender_engine.lengthMm,
      BODIES.tender.lengthMm,
      BODIES.coal.lengthMm,
      BODIES.coach.lengthMm,
    ]);
  });

  it('gives every body a kind and a length in the wooden-railway range', () => {
    for (const body of ENGINE_BODIES) expect(BODIES[body].kind).toBe('engine');
    for (const body of CAR_BODIES) expect(BODIES[body].kind).toBe('car');
    for (const info of Object.values(BODIES)) {
      expect(info.lengthMm).toBeGreaterThanOrEqual(40);
      expect(info.lengthMm).toBeLessThanOrEqual(90);
    }
  });

  it('reorders cars and ignores moves out of range', () => {
    const start = design();
    const moved = moveCar(start, 0, 1);
    expect(moved.cars.map((car) => car.body)).toEqual(['coach', 'coal']);
    expect(start.cars.map((car) => car.body)).toEqual(['coal', 'coach']);
    expect(moveCar(start, 0, 5)).toBe(start);
    expect(moveCar(start, -1, 0)).toBe(start);
  });

  it('explains what keeps a design from being saved', () => {
    expect(designProblems(design())).toEqual([]);
    expect(designProblems(design({ name: '  ' }))).toEqual(['Give the train a name.']);
    expect(designProblems(design({ name: 'x'.repeat(41) }))[0]).toMatch(/name/);
    expect(designProblems(design({ engine: { body: 'coach', color: 0 } }))).toEqual([
      'Pick an engine.',
    ]);
    expect(designProblems(design({ cars: [{ body: 'rocket', color: 0 }] }))).toEqual([
      'One of the cars is of an unknown type.',
    ]);
    expect(
      designProblems(design({ engine: { body: 'tank', color: 0x1000000 } })),
    ).toEqual(['A colour is not valid.']);
    const many = Array.from({ length: MAX_DESIGN_CARS + 1 }, () => ({
      body: 'coal',
      color: 0,
    }));
    expect(designProblems(design({ cars: many }))[0]).toMatch(/at most/);
  });

  it('saves, replaces and deletes designs on the workspace', () => {
    const doc = createWorkspace(buildOvalLayout());
    expect(doc.trainDesigns).toBeUndefined();
    const saved = saveDesign(doc, design({ name: '  Green goods  ' }));
    expect(saved.trainDesigns).toHaveLength(1);
    expect(saved.trainDesigns![0]!.name).toBe('Green goods');
    expect(saved.revision).toBe(doc.revision + 1);
    const renamed = saveDesign(saved, design({ name: 'Night mail' }));
    expect(renamed.trainDesigns!.map((item) => item.name)).toEqual(['Night mail']);
    expect(() => saveDesign(doc, design({ name: '' }))).toThrow('Give the train a name.');
    expect(deleteDesign(renamed, 'design_1').trainDesigns).toEqual([]);
    expect(deleteDesign(renamed, 'missing')).toBe(renamed);
  });

  it('names a placed train after its design, with a number when taken', () => {
    const layout = buildOvalLayout();
    const first = trainFromDesign(layout, design(), 120);
    expect(first.name).toBe('Green goods');
    expect(first.designId).toBe('design_1');
    expect(first.speedMmS).toBe(120);
    const withOne = { ...layout, trains: [...layout.trains, first] };
    expect(placedName(withOne, 'Green goods')).toBe('Green goods 2');
  });

  it('starts new designs with an engine and two cars', () => {
    const fresh = newDesign();
    expect(designProblems(fresh)).toEqual([]);
    expect(fresh.cars).toHaveLength(2);
  });
});

describe('saving trains', () => {
  it('round-trips designs and the bodies and colours of placed trains', () => {
    const layout = buildOvalLayout();
    const doc = saveDesign(createWorkspace(layout), design());
    const placed = placeTrain(layout, [], trainFromDesign(layout, design()));
    const withTrain: WorkspaceDocument = {
      ...doc,
      layouts: [placed.layout],
      activeLayoutId: placed.layout.id,
    };
    const loaded = parseWorkspace(JSON.parse(serializeWorkspace(withTrain)));
    expect(loaded.trainDesigns).toEqual([design()]);
    const train = loaded.layouts[0]!.trains.at(-1)!;
    expect(train.designId).toBe('design_1');
    expect(train.cars).toEqual(designCars(design()));
  });

  it('opens a save from before the train builder', () => {
    const loaded = parseWorkspace(oldSave());
    expect(loaded.trainDesigns).toBeUndefined();
    for (const train of loaded.layouts[0]!.trains) {
      for (const car of train.cars) {
        expect(car.body).toBeUndefined();
        expect(car.color).toBeUndefined();
      }
    }
  });

  it('keeps a body from a newer version instead of failing the file', () => {
    const raw = oldSave() as { layouts: { trains: { cars: object[] }[] }[] };
    raw.layouts[0]!.trains[0]!.cars[0] = {
      kind: 'engine',
      lengthMm: 90,
      body: 'electric',
      color: 0x123456,
    };
    const loaded = parseWorkspace({
      ...raw,
      trainDesigns: [{ ...design(), cars: [{ body: 'crane', color: 1 }] }],
    });
    expect(loaded.layouts[0]!.trains[0]!.cars[0]!.body).toBe('electric');
    expect(loaded.trainDesigns![0]!.cars[0]!.body).toBe('crane');
  });

  it('rejects colours that are not 0xRRGGBB', () => {
    const raw = oldSave() as { layouts: { trains: { cars: object[] }[] }[] };
    raw.layouts[0]!.trains[0]!.cars[0] = { kind: 'engine', lengthMm: 78, color: -1 };
    expect(() => parseWorkspace(raw)).toThrow(/not a valid/);
  });

  it('leaves fields it does not know out, as an older version does with ours', () => {
    const loaded = parseWorkspace({ ...oldSave(), futureThing: { a: 1 } });
    expect('futureThing' in loaded).toBe(false);
  });
});

describe('running a built train', () => {
  it('runs round the oval with its own length and keeps its bodies', () => {
    const layout = buildOvalLayout();
    const def = trainFromDesign({ ...layout, trains: [] }, design(), 90);
    const placed = placeTrain({ ...layout, trains: [] }, [], def);
    let trains = placed.trains;
    expect(trains).toHaveLength(1);
    expect(consistLength(trains[0]!.cars)).toBe(
      designCars(design()).reduce((sum, car) => sum + car.lengthMm, 0) + 3 * 6,
    );
    const histories = trains.map((train) => {
      const history = new PathHistory();
      history.seed(placed.layout, train);
      return history;
    });
    let current = placed.layout;
    const start = trains[0]!.pieceId;
    const seen = new Set<string>([start]);
    for (let frame = 0; frame < 30 * 10; frame += 1) {
      const next = stepSimulation(current, trains, histories, 3, 1 / 30);
      current = next.layout;
      trains = next.trains;
      seen.add(trains[0]!.pieceId);
    }
    expect(trains[0]!.motion ?? 'running').toBe('running');
    expect(seen.size).toBeGreaterThan(3);
    expect(trains[0]!.cars.map((car) => car.body)).toEqual([
      'tender_engine',
      'tender',
      'coal',
      'coach',
    ]);
  });
});

describe('3D bodies', () => {
  const colors = (group: THREE.Group): Set<number> => {
    const mesh = group.children[0] as THREE.Mesh;
    const attr = mesh.geometry.getAttribute('color');
    const found = new Set<number>();
    const color = new THREE.Color();
    for (let i = 0; i < attr.count; i += 1) {
      color.setRGB(attr.getX(i), attr.getY(i), attr.getZ(i));
      found.add(color.getHex());
    }
    return found;
  };
  const size = (group: THREE.Group) =>
    new THREE.Box3().setFromObject(group).getSize(new THREE.Vector3());

  it('draws each body with its own shape and length', () => {
    const shapes = new Set<string>();
    for (const body of [...ENGINE_BODIES, ...CAR_BODIES, 'tender'] as const) {
      const info = BODIES[body];
      const mesh =
        info.kind === 'engine'
          ? createEngineMesh(0x3366cc, body)
          : createCarMesh(0x3366cc, false, body);
      const geometry = (mesh.children[0] as THREE.Mesh).geometry;
      const box = size(mesh);
      shapes.add(
        [geometry.getAttribute('position').count, ...box.toArray()]
          .map((n) => n.toFixed(1))
          .join(),
      );
      expect(box.x).toBeCloseTo(info.lengthMm, -1);
    }
    expect(shapes.size).toBe(ENGINE_BODIES.length + CAR_BODIES.length + 1);
  });

  it('gives every engine a plain grey front', () => {
    const grey = new THREE.Color(GREY_FRONT);
    const hex = grey.getHex();
    for (const body of ENGINE_BODIES) {
      expect([...colors(createEngineMesh(0x3366cc, body))]).toContain(hex);
    }
  });

  it('draws an unknown body, or one of the wrong kind, as the plain model', () => {
    const plain = (createEngineMesh(0x3366cc).children[0] as THREE.Mesh).geometry;
    const unknown = (createEngineMesh(0x3366cc, 'electric').children[0] as THREE.Mesh)
      .geometry;
    const wrongKind = (createEngineMesh(0x3366cc, 'coach').children[0] as THREE.Mesh)
      .geometry;
    expect(unknown).toBe(plain);
    expect(wrongKind).toBe(plain);
  });
});
