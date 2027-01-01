import { TRACK_WIDTH_MM } from '../../src/catalog/dimensions';
import { worldConnectors } from '../../src/geometry/pose';
import { expect, test } from './app';

// Machines without a GPU draw 3D slowly, so these tests use a small window.
test.use({ viewport: { width: 1000, height: 560 } });

test('loads the 3D view the first time it is opened', async ({ page, table }) => {
  // CI runners have no GPU, so 3D frames are slow.
  test.slow();
  let requests = 0;
  let release = (): void => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route(/\/scene3d\b/, async (route) => {
    requests += 1;
    await held;
    await route.continue();
  });
  await table.pause();
  expect(requests).toBe(0);

  const loading = page.getByText('Loading 3D view…');
  await page.getByRole('button', { name: '3D', exact: true }).click();
  await expect(loading).toBeVisible();
  // The rest of the editor still works meanwhile.
  await page.getByRole('button', { name: '2D', exact: true }).click();
  await expect(table.canvas2d).toBeVisible();
  await page.getByRole('button', { name: '3D', exact: true }).click();
  await expect(loading).toBeVisible();

  release();
  await expect(loading).toBeHidden();
  await table.open3d();
  expect(requests).toBe(1);
});

test('places scenery in 3D and fits the view to the window shape', async ({
  page,
  table,
}) => {
  // CI runners have no GPU, so 3D frames are slow.
  test.slow();
  await table.pause();
  await table.open3d();
  const box = async () => (await table.canvas3d.boundingBox())!;
  const start = (await box()).width;

  const layout = () => page.evaluate(() => window.__trainTable!.layout());
  const { pieces, objects: sampleObjects } = await layout();
  // Both corners of the wood at every end. Origins alone would miss a cropped piece.
  const ends = pieces.flatMap((piece) =>
    worldConnectors(piece, piece.geometry).flatMap(({ position, heading, z }) =>
      [-TRACK_WIDTH_MM / 2, TRACK_WIDTH_MM / 2].map((side) => ({
        x: position.x - Math.sin(heading) * side,
        y: position.y + Math.cos(heading) * side,
        z,
      })),
    ),
  );
  expect(ends.length).toBeGreaterThanOrEqual(pieces.length * 4);
  const allInView = async (): Promise<boolean> => {
    const { x, y, width, height } = await box();
    const points = await page.evaluate(
      (list) => list.map((at) => window.__trainTable!.worldToScreen(at.x, at.y, at.z)),
      ends,
    );
    return points.every(
      (at) => at.x >= x && at.x <= x + width && at.y >= y && at.y <= y + height,
    );
  };
  await expect.poll(allInView).toBe(true);

  await page.getByRole('button', { name: 'Pine tree', exact: true }).click();
  const spot = await table.toScreen(40, 30);
  await page.mouse.click(spot.x, spot.y);
  await expect
    .poll(async () => (await layout()).objects.length)
    .toBe(sampleObjects.length + 1);
  const tree = (await layout()).objects.at(-1);
  expect(tree).toMatchObject({ kind: 'scenery', name: 'Pine tree' });
  expect(Math.hypot(tree!.x - 40, tree!.y - 30)).toBeLessThan(6);

  await page.setViewportSize({ width: 480, height: 560 });
  await expect.poll(async () => (await box()).width).not.toBe(start);
  await expect.poll(allInView).toBe(true);
});

test('runs a train through a water tower and over a hill in 3D', async ({
  page,
  table,
}) => {
  // CI runners have no GPU, so 3D frames are slow.
  test.slow();
  await table.pause();
  await table.clearTable();
  // The train starts on the first piece. Each later click is a little off its joint, so
  // the piece has to snap.
  for (const [name, x, y] of [
    ['Long straight', -231, 0],
    ['Red water tower', -68, 4],
    ['Hill end ramp, female low end', 19, 4],
    ['Hill', 163, 4],
    ['Hill end ramp', 307, 4],
  ] as const) {
    await table.pickPiece(name);
    await table.clickTable(x, y);
  }
  await page.keyboard.press('Escape');

  const layout = await page.evaluate(() => window.__trainTable!.layout());
  expect(layout.pieces.map((piece) => piece.typeId)).toEqual([
    'straight_long',
    'dest_water_tower',
    'ramp_hill_end_female',
    'ramp_hill_arch',
    'ramp_hill_end',
  ]);
  expect(layout.connections).toHaveLength(4);
  expect(layout.objects).toEqual([]);
  const [start, tower, , hill] = layout.pieces.map((piece) => piece.id);

  await table.open3d();
  const train = () => page.evaluate(() => window.__trainTable!.trains()[0]!);
  expect((await train()).pieceId).toBe(start);
  await table.play();
  // It stops at the tower for a moment, then goes on.
  await expect.poll(async () => (await train()).pieceId, { timeout: 30_000 }).toBe(tower);
  await expect
    .poll(
      async () => {
        const { pieceId, motion, position } = await train();
        return pieceId === hill && motion === 'running' && position!.z > 20;
      },
      { timeout: process.env.CI ? 60_000 : 30_000 },
    )
    .toBe(true);
});

test('takes removed trains out of the 3D view', async ({ page, table }) => {
  // CI runners have no GPU, so 3D frames are slow.
  test.slow();
  await table.pause();
  await table.open3d();
  const state = () =>
    page.evaluate(() => {
      const hook = window.__trainTable!;
      const listed = hook.layout().trains;
      return {
        listed: listed.length,
        live: hook.trains().length,
        vehicles: hook.vehicles3d()?.length,
        listedVehicles: listed.reduce((sum, train) => sum + train.cars.length, 0),
      };
    });
  const expectTrains = (count: number, vehicles: number) =>
    expect.poll(state, { timeout: 20_000 }).toEqual({
      listed: count,
      live: count,
      vehicles,
      listedVehicles: vehicles,
    });
  await expectTrains(2, 5);
  await table.inspector.getByRole('button', { name: 'Remove Blue train' }).click();
  await expectTrains(1, 2);
  await table.inspector.getByRole('button', { name: 'Remove Green train' }).click();
  await expectTrains(0, 0);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expectTrains(1, 2);
});
