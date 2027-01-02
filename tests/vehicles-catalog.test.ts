// @vitest-environment happy-dom
import * as THREE from 'three';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createWorkspace,
  parseWorkspace,
  serializeWorkspace,
} from '../src/layout/document';
import type { TrainDesign } from '../src/layout/types';
import { GREY_FRONT as MATERIALS_GREY_FRONT } from '../src/render3d/materials';
import { PAINT as RENDER_PAINT } from '../src/render3d/paint';
import {
  ball,
  block,
  BODY_WIDTH,
  BRASS,
  buildPartsGroup,
  createCarMesh,
  createEngineMesh,
  createVehicleMesh,
  GREY_FRONT,
  PAINT,
  runningGear,
  syncVehicleMeshes,
  turned,
} from '../src/render3d/trainMesh';
import { VEHICLE_SIZE } from '../src/render3d/vehicleSize';
import {
  BODIES,
  catalogDesignVehicle,
  designCars,
  designProblems,
  saveDesign,
  trainFromDesign,
} from '../src/train/designs';
import {
  designSummary,
  filterCatalog,
  TrainBuilder,
  trainSideView,
} from '../src/ui/train-builder';
import { partKitInstalled } from '../src/vehicles/parts';
import {
  CATALOG_VEHICLES_BY_ID,
  getCatalogVehicle,
  getOwnedCatalogVehicles,
  VEHICLE_BATCHES,
  VEHICLE_CATALOG,
} from '../src/vehicles/registry';
import { buildOvalLayout } from '../src/layout/samples';
import {
  TEST_BUS,
  TEST_CATALOG,
  TEST_COACH,
  TEST_ENGINE,
  TEST_TENDER,
} from './fixtures/catalog-vehicles';

vi.mock('../src/vehicles/batch-1', async () => {
  const { TEST_CATALOG } = await import('./fixtures/catalog-vehicles');
  return { BATCH_1_VEHICLES: TEST_CATALOG };
});
vi.mock('../src/vehicles/batch-2', async () => {
  const { TEST_COACH_DUPLICATE } = await import('./fixtures/catalog-vehicles');
  return { BATCH_2_VEHICLES: [TEST_COACH_DUPLICATE] };
});

function design(overrides: Partial<TrainDesign> = {}): TrainDesign {
  return {
    id: 'design-1',
    name: 'Test train',
    engine: { body: 'tank', color: 0x3d8a5a },
    cars: [{ body: 'coal', color: 0x6b5b4b }],
    ...overrides,
  };
}

/** Every vertex colour of a vehicle mesh, as 0xRRGGBB. */
function meshColors(group: THREE.Group): Set<number> {
  const mesh = group.children[0] as THREE.Mesh;
  const colors = mesh.geometry.getAttribute('color');
  const found = new Set<number>();
  const color = new THREE.Color();
  for (let i = 0; i < colors.count; i += 1) {
    found.add(color.fromBufferAttribute(colors, i).getHex());
  }
  return found;
}

function meshSize(group: THREE.Group): THREE.Vector3 {
  return new THREE.Box3().setFromObject(group).getSize(new THREE.Vector3());
}

describe('vehicle catalog registry', () => {
  it('lists every batch, keeping the first vehicle of a repeated id', () => {
    expect(Object.keys(VEHICLE_BATCHES)).toEqual(
      ['1', '2', '3', '4', '5', '6', '7', '8', '9'].filter((n) => n in VEHICLE_BATCHES),
    );
    expect(VEHICLE_BATCHES[1]).toEqual(TEST_CATALOG);
    expect(VEHICLE_CATALOG.slice(0, 4).map((item) => item.id)).toEqual(
      TEST_CATALOG.map((item) => item.id),
    );
    expect(VEHICLE_CATALOG.filter((item) => item.id === TEST_COACH.id)).toHaveLength(1);
    expect(getCatalogVehicle(TEST_COACH.id)!.name).toBe('Test coach');
    expect(CATALOG_VEHICLES_BY_ID.size).toBe(VEHICLE_CATALOG.length);
  });

  it('looks vehicles up by id', () => {
    expect(getCatalogVehicle('test_tank_engine')).toBe(TEST_ENGINE);
    expect(getCatalogVehicle('test-rail-bus')).toBe(TEST_BUS);
    expect(CATALOG_VEHICLES_BY_ID.get('test_tender')).toBe(TEST_TENDER);
    expect(getCatalogVehicle('no_such_vehicle')).toBeUndefined();
    expect(getCatalogVehicle('')).toBeUndefined();
    expect(getCatalogVehicle(undefined)).toBeUndefined();
  });

  it('lists the owned vehicles', () => {
    const owned = getOwnedCatalogVehicles().map((item) => item.id);
    expect(owned).toContain('test_tank_engine');
    expect(owned).toContain('test_coach');
    expect(owned).not.toContain('test_tender');
    expect(getOwnedCatalogVehicles(TEST_CATALOG)).toEqual([TEST_ENGINE, TEST_COACH]);
    expect(getOwnedCatalogVehicles([])).toEqual([]);
  });
});

describe('catalog vehicles in train designs', () => {
  it('leaves designs without a catalog vehicle as they were', () => {
    const cars = designCars(
      design({
        engine: { body: 'tender_engine', color: 0x112233 },
        cars: [
          { body: 'coach', color: 0x445566 },
          { body: 'mystery', color: 0x778899 },
        ],
      }),
    );
    expect(cars).toEqual([
      { kind: 'engine', lengthMm: 78, body: 'tender_engine', color: 0x112233 },
      { kind: 'car', lengthMm: 46, body: 'tender', color: 0x112233 },
      { kind: 'car', lengthMm: 84, body: 'coach', color: 0x445566 },
      { kind: 'car', lengthMm: 62, body: 'log', color: 0x778899 },
    ]);
    for (const car of cars) expect(car).not.toHaveProperty('vehicleId');
  });

  it('runs a catalog vehicle at its own length, with its id', () => {
    const cars = designCars(
      design({
        engine: catalogDesignVehicle(TEST_ENGINE),
        cars: [catalogDesignVehicle(TEST_TENDER), catalogDesignVehicle(TEST_COACH)],
      }),
    );
    expect(cars).toEqual([
      {
        kind: 'engine',
        lengthMm: 70,
        body: 'tank',
        color: 0x2b7cb3,
        vehicleId: 'test_tank_engine',
      },
      {
        kind: 'car',
        lengthMm: 54,
        body: 'coal',
        color: 0x2b7cb3,
        vehicleId: 'test_tender',
      },
      {
        kind: 'car',
        lengthMm: 72,
        body: 'coach',
        color: 0xa33a2c,
        vehicleId: 'test_coach',
      },
    ]);
  });

  it('brings no tender of its own for a catalog engine on a tender engine body', () => {
    const cars = designCars(
      design({
        engine: { body: 'tender_engine', color: 0x2b7cb3, vehicleId: 'test_tank_engine' },
        cars: [],
      }),
    );
    expect(cars.map((car) => car.body)).toEqual(['tender_engine']);
  });

  it('falls back to the body for an unknown id or one in the wrong place', () => {
    const cars = designCars(
      design({
        engine: { body: 'tender_engine', color: 0x111111, vehicleId: 'from_the_future' },
        cars: [
          { body: 'coach', color: 0x222222, vehicleId: 'test_tank_engine' },
          { body: 'tanker', color: 0x333333, vehicleId: 'also_unknown' },
        ],
      }),
    );
    expect(cars).toEqual([
      { kind: 'engine', lengthMm: 78, body: 'tender_engine', color: 0x111111 },
      { kind: 'car', lengthMm: 46, body: 'tender', color: 0x111111 },
      { kind: 'car', lengthMm: 84, body: 'coach', color: 0x222222 },
      { kind: 'car', lengthMm: 62, body: 'tanker', color: 0x333333 },
    ]);
  });

  it('gives a picked vehicle its fallback body and colour', () => {
    expect(catalogDesignVehicle(TEST_ENGINE)).toEqual({
      body: 'tank',
      color: 0x2b7cb3,
      vehicleId: 'test_tank_engine',
    });
    expect(
      catalogDesignVehicle({ ...TEST_BUS, defaultColor: 'not a colour' }).color,
    ).toBe(BODIES.log.color);
    const picked = design({
      engine: catalogDesignVehicle(TEST_ENGINE),
      cars: [catalogDesignVehicle(TEST_BUS)],
    });
    expect(designProblems(picked)).toEqual([]);
  });

  it('saves, places and reloads the vehicle ids', () => {
    const picked = design({
      engine: catalogDesignVehicle(TEST_ENGINE),
      cars: [catalogDesignVehicle(TEST_COACH), { body: 'coal', color: 0x6b5b4b }],
    });
    const layout = buildOvalLayout();
    let doc = saveDesign(createWorkspace(layout), picked);
    const train = trainFromDesign(layout, picked);
    doc = {
      ...doc,
      layouts: [{ ...doc.layouts[0]!, trains: [...doc.layouts[0]!.trains, train] }],
    };
    const loaded = parseWorkspace(JSON.parse(serializeWorkspace(doc)));
    expect(loaded.trainDesigns![0]!.engine.vehicleId).toBe('test_tank_engine');
    expect(loaded.trainDesigns![0]!.cars.map((car) => car.vehicleId)).toEqual([
      'test_coach',
      undefined,
    ]);
    expect(loaded.layouts[0]!.trains.at(-1)!.cars.map((car) => car.vehicleId)).toEqual([
      'test_tank_engine',
      'test_coach',
      undefined,
    ]);
  });

  it('opens an old save without vehicle ids unchanged', () => {
    const old = design();
    const doc = saveDesign(createWorkspace(buildOvalLayout()), old);
    const loaded = parseWorkspace(JSON.parse(serializeWorkspace(doc)));
    expect(loaded.trainDesigns).toEqual([old]);
    expect(loaded.layouts[0]!.trains).toEqual(doc.layouts[0]!.trains);
  });
});

describe('catalog vehicle meshes', () => {
  it('exports the parts kit, with the kit handed to the catalog', () => {
    expect(partKitInstalled()).toBe(true);
    expect(PAINT).toBe(RENDER_PAINT);
    expect(GREY_FRONT).toBe(MATERIALS_GREY_FRONT);
    expect(BODY_WIDTH).toBe(VEHICLE_SIZE.engine.widthMm);
    expect(BRASS).toBe(0xd9a93f);
    const parts = [
      ...runningGear(60, [-18, 18]),
      block([10, 10, 10], 0x123456),
      turned(4, 8, 0x234567),
      ball(3, 0x345678),
    ];
    const group = buildPartsGroup(parts);
    expect(group.children).toHaveLength(1);
    const colors = meshColors(group);
    expect(colors.size).toBeGreaterThan(3);
    expect(meshSize(group).x).toBeCloseTo(60, 0);
  });

  it('draws a catalog vehicle from its own parts, in its own or a given colour', () => {
    const own = createVehicleMesh('test_tank_engine')!;
    expect(own.userData.vehicleId).toBe('test_tank_engine');
    expect(meshSize(own).x).toBeCloseTo(TEST_ENGINE.lengthMm, 0);
    const tinted = createVehicleMesh('test_coach', 0x00ff00)!;
    expect(meshSize(tinted).x).toBeCloseTo(TEST_COACH.lengthMm, 0);
    const plain = createCarMesh(0x00ff00, false, 'coach');
    expect(meshSize(plain).x).not.toBeCloseTo(meshSize(tinted).x, 0);
    expect(createVehicleMesh('no_such_vehicle')).toBeNull();
  });

  it('shares one model for a vehicle in one colour', () => {
    const a = createEngineMesh(0x2b7cb3, 'tank', 'test_tank_engine');
    const b = createEngineMesh(0x2b7cb3, 'tank', 'test_tank_engine');
    const plain = createEngineMesh(0x2b7cb3, 'tank');
    const geometry = (group: THREE.Group) => (group.children[0] as THREE.Mesh).geometry;
    expect(geometry(a)).toBe(geometry(b));
    expect(geometry(a)).not.toBe(geometry(plain));
  });

  it('draws the plain body for an unknown id or one of the wrong kind', () => {
    const geometry = (group: THREE.Group) => (group.children[0] as THREE.Mesh).geometry;
    expect(geometry(createEngineMesh(0x3d6ea8, 'diesel', 'from_the_future'))).toBe(
      geometry(createEngineMesh(0x3d6ea8, 'diesel')),
    );
    expect(geometry(createCarMesh(0xc8412f, false, 'coach', 'test_tank_engine'))).toBe(
      geometry(createCarMesh(0xc8412f, false, 'coach')),
    );
    expect(geometry(createEngineMesh(0x3d6ea8, 'tank', 'test_coach'))).toBe(
      geometry(createEngineMesh(0x3d6ea8, 'tank')),
    );
  });

  it('swaps a vehicle mesh when its catalog vehicle changes', () => {
    const root = new THREE.Group();
    const [first] = syncVehicleMeshes(root, [
      { trainId: 't', kind: 'engine', color: 0x2b7cb3, body: 'tank' },
    ]);
    expect(first!.userData.vehicleId).toBeUndefined();
    const [second] = syncVehicleMeshes(root, [
      {
        trainId: 't',
        kind: 'engine',
        color: 0x2b7cb3,
        body: 'tank',
        vehicleId: 'test_tank_engine',
      },
    ]);
    expect(second).not.toBe(first);
    expect(second!.userData.vehicleId).toBe('test_tank_engine');
    const [again] = syncVehicleMeshes(root, [
      {
        trainId: 't',
        kind: 'engine',
        color: 0x2b7cb3,
        body: 'tank',
        vehicleId: 'test_tank_engine',
      },
    ]);
    expect(again).toBe(second);
    const [unknown] = syncVehicleMeshes(root, [
      { trainId: 't', kind: 'engine', color: 0x2b7cb3, body: 'tank', vehicleId: 'nope' },
    ]);
    expect(unknown!.userData.vehicleId).toBeUndefined();
  });
});

describe('train builder collection catalog', () => {
  let designs: TrainDesign[];
  let builder: TrainBuilder;

  const host = () => ({
    designs: () => designs,
    save: async (item: TrainDesign) => {
      designs = [...designs.filter((other) => other.id !== item.id), item];
    },
    remove: async () => {},
    place: async () => {},
  });
  const section = () =>
    builder.dialog.querySelector<HTMLElement>('[data-builder-catalog]')!;
  const shownIds = () =>
    [...builder.dialog.querySelectorAll<HTMLElement>('[data-catalog-vehicle]')].map(
      (node) => node.dataset.catalogVehicle,
    );
  const byLabel = <T extends HTMLElement>(label: string): T =>
    builder.dialog.querySelector<T>(`[aria-label="${label}"]`)!;
  const filter = (role: string) =>
    builder.dialog.querySelector<HTMLButtonElement>(`[data-catalog-filter="${role}"]`)!;

  beforeEach(() => {
    designs = [];
    builder = new TrainBuilder(host(), TEST_CATALOG);
    document.body.replaceChildren(builder.dialog);
    builder.open();
  });

  it('hides the catalog while it is empty', () => {
    const empty = new TrainBuilder(host(), []);
    document.body.replaceChildren(empty.dialog);
    empty.open();
    const part = empty.dialog.querySelector<HTMLElement>('[data-builder-catalog]')!;
    expect(part.hidden).toBe(true);
    expect(empty.dialog.querySelectorAll('[data-catalog-vehicle]')).toHaveLength(0);
    // The rest of the builder works as before.
    expect(empty.current().engine).toEqual({ body: 'tank', color: BODIES.tank.color });
  });

  it('uses the whole catalog by default', () => {
    const plain = new TrainBuilder(host());
    document.body.replaceChildren(plain.dialog);
    plain.open();
    const part = plain.dialog.querySelector<HTMLElement>('[data-builder-catalog]')!;
    expect(part.hidden).toBe(VEHICLE_CATALOG.length === 0);
    expect(plain.dialog.querySelectorAll('[data-catalog-vehicle]')).toHaveLength(
      VEHICLE_CATALOG.length,
    );
  });

  it('lists the vehicles, owned first, with their badge and product info', () => {
    expect(section().hidden).toBe(false);
    expect(section().querySelector('h3')!.textContent).toBe('Collection catalog');
    expect(shownIds()).toEqual([
      'test_coach',
      'test_tank_engine',
      'test-rail-bus',
      'test_tender',
    ]);
    const engine = builder.dialog.querySelector(
      '[data-catalog-vehicle="test_tank_engine"]',
    )!;
    expect(engine.querySelector('[data-owned]')!.textContent).toBe('×2 owned');
    expect(engine.textContent).toContain('Test Maker · T-100 · 2020s');
    expect(engine.textContent).toContain('A small blue tank engine for tests.');
    const tender = builder.dialog.querySelector('[data-catalog-vehicle="test_tender"]')!;
    expect(tender.querySelector('[data-owned]')).toBeNull();
  });

  it('filters by role and by what is owned', () => {
    expect(filter('all').getAttribute('aria-pressed')).toBe('true');
    filter('engine').click();
    expect(filter('engine').getAttribute('aria-pressed')).toBe('true');
    expect(filter('all').getAttribute('aria-pressed')).toBe('false');
    expect(shownIds()).toEqual(['test_tank_engine']);
    filter('tender').click();
    expect(shownIds()).toEqual(['test_tender']);
    filter('car').click();
    expect(shownIds()).toEqual(['test_coach']);
    filter('vehicle').click();
    expect(shownIds()).toEqual(['test-rail-bus']);

    const owned = byLabel<HTMLInputElement>('Owned only');
    owned.checked = true;
    owned.dispatchEvent(new Event('change'));
    expect(shownIds()).toEqual([]);
    expect(section().querySelector('.builder-catalog-empty')!.textContent).toBe(
      'No vehicles match.',
    );
    filter('all').click();
    expect(shownIds()).toEqual(['test_coach', 'test_tank_engine']);
    expect(filterCatalog(TEST_CATALOG, 'all', true)).toEqual([TEST_COACH, TEST_ENGINE]);
  });

  it('uses an engine and adds cars from the catalog, and saves them', async () => {
    byLabel<HTMLButtonElement>('Use Test tank engine as the engine').click();
    expect(builder.current().engine).toEqual({
      body: 'tank',
      color: 0x2b7cb3,
      vehicleId: 'test_tank_engine',
    });
    expect(
      builder.dialog.querySelector('[data-builder-engine-vehicle]')!.textContent,
    ).toBe('From the collection: Test tank engine');
    byLabel<HTMLButtonElement>('Add Test tender as a car').click();
    byLabel<HTMLButtonElement>('Add Test rail bus as a car').click();
    const cars = builder.current().cars;
    expect(cars.slice(-2).map((car) => car.vehicleId)).toEqual([
      'test_tender',
      'test-rail-bus',
    ]);
    const rows = [...builder.dialog.querySelectorAll<HTMLElement>('.builder-car')];
    expect(rows.at(-2)!.dataset.vehicleId).toBe('test_tender');
    expect(rows.at(-1)!.querySelector('.builder-car-name')!.textContent).toBe(
      'Test rail bus',
    );
    const preview = builder.dialog.querySelector('[data-builder-preview] svg')!;
    expect(preview.getAttribute('aria-label')).toContain('Test tank engine');
    expect(preview.querySelector('[data-vehicle-id="test_tender"]')).not.toBeNull();

    const save = [...builder.dialog.querySelectorAll('button')].find(
      (node) => node.textContent === 'Save train',
    )!;
    save.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(designs[0]!.engine.vehicleId).toBe('test_tank_engine');
    expect(designSummary(designs[0]!)).toBe(`Test tank engine and ${cars.length} cars`);
  });

  it('goes back to a plain engine when an engine body is picked', () => {
    byLabel<HTMLButtonElement>('Use Test tank engine as the engine').click();
    const select = byLabel<HTMLSelectElement>('Engine');
    select.value = 'diesel';
    select.dispatchEvent(new Event('change'));
    expect(builder.current().engine).toEqual({ body: 'diesel', color: 0x2b7cb3 });
    expect(
      builder.dialog.querySelector<HTMLElement>('[data-builder-engine-vehicle]')!.hidden,
    ).toBe(true);
  });

  it('stops adding catalog cars when the train is full', () => {
    const add = byLabel<HTMLButtonElement>('Add Test coach as a car');
    for (let i = 0; i < 12; i += 1) {
      byLabel<HTMLButtonElement>('Add Test coach as a car').click();
    }
    expect(builder.current().cars).toHaveLength(10);
    expect(byLabel<HTMLButtonElement>('Add Test coach as a car').disabled).toBe(true);
    expect(add).toBeDefined();
    expect(
      byLabel<HTMLButtonElement>('Use Test tank engine as the engine').disabled,
    ).toBe(false);
  });

  it('labels plain designs as before', () => {
    expect(designSummary(design())).toBe('Tank engine and 1 car');
    const svg = trainSideView(design());
    expect(svg.getAttribute('aria-label')).toBe('Preview: Tank engine, Coal truck');
    expect(svg.querySelector('[data-vehicle-id]')).toBeNull();
  });
});
