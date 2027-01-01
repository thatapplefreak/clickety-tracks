import { expect, test } from './app';

// Machines without a GPU draw 3D slowly, so these tests use a small window.
test.use({ viewport: { width: 1000, height: 560 } });

test('selects, moves, turns, copies and deletes an object in 2D and 3D', async ({
  page,
  table,
}) => {
  // CI runners have no GPU, so 3D frames are slow.
  test.slow();
  await table.pause();
  const objects = async () =>
    (await page.evaluate(() => window.__trainTable!.layout())).objects;
  const count = (await objects()).length;
  const station = (await objects()).find((item) => item.name === 'Station')!;
  const now = async () => (await objects()).find((item) => item.id === station.id)!;
  const drag = async (dx: number, dy: number): Promise<void> => {
    const { x, y } = await now();
    const from = await table.toScreen(x, y);
    const to = await table.toScreen(x + dx, y + dy);
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2);
    await page.mouse.move(to.x, to.y);
    await page.mouse.up();
  };

  await drag(40, 20);
  await expect(
    table.inspector.getByRole('heading', { name: 'Selected object' }),
  ).toBeVisible();
  const moved = await now();
  expect(moved.x).toBeCloseTo(station.x + 40, 0);
  expect(moved.y).toBeCloseTo(station.y + 20, 0);
  await page.keyboard.press('Control+z');
  await expect.poll(async () => (await now()).x).toBe(station.x);

  await page.getByRole('button', { name: '3D', exact: true }).click();
  await expect(table.canvas3d).toBeVisible();
  // Wait for a frame, which fits the camera to the layout.
  await expect
    .poll(async () => {
      const box = (await table.canvas3d.boundingBox())!;
      const at = await table.toScreen(station.x, station.y);
      return at.x > box.x && at.x < box.x + box.width && at.y > box.y;
    })
    .toBe(true);
  await drag(-30, 10);
  await expect.poll(async () => (await now()).x).toBeLessThan(station.x - 15);

  await table.inspector.getByRole('button', { name: 'Rotate 45°' }).click();
  await expect.poll(async () => (await now()).rotation).toBeCloseTo(Math.PI / 4);
  await table.inspector.getByRole('button', { name: 'Duplicate object' }).click();
  await expect.poll(async () => (await objects()).length).toBe(count + 1);
  await page.keyboard.press('Delete');
  await expect.poll(async () => (await objects()).length).toBe(count);
  expect((await now()).id).toBe(station.id);
});
