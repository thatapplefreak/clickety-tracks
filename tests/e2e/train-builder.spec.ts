import { expect, test } from './app';

// Machines without a GPU draw 3D slowly, so this test uses a small window.
test.use({ viewport: { width: 1200, height: 800 } });

test('builds a train, saves it, places it, and sees it run', async ({ page, table }) => {
  // CI runners have no GPU, so 3D frames are slow.
  test.slow();
  await table.pause();
  const before = (await page.evaluate(() => window.__trainTable!.layout())).trains.length;

  await table.inspector.getByRole('button', { name: 'Train builder' }).click();
  const builder = page.getByRole('dialog', { name: 'Train builder' });
  await expect(builder).toBeVisible();
  await builder.getByLabel('Train name').fill('Night mail');
  await builder.getByLabel('Engine', { exact: true }).selectOption('diesel');
  await builder.getByLabel('Engine colour').fill('#224488');
  await builder.getByLabel('Car to add').selectOption('brake_van');
  await builder.getByRole('button', { name: 'Add car' }).click();
  await builder.getByRole('button', { name: 'Remove car 1' }).click();
  await builder.getByLabel('Colour of car 1').fill('#884422');
  await expect(
    builder.getByRole('img', { name: 'Preview: Diesel, Passenger coach, Brake van' }),
  ).toBeVisible();

  await builder.getByRole('button', { name: 'Save train' }).click();
  await expect(builder.getByRole('status')).toHaveText('Saved Night mail.');
  await builder.getByRole('button', { name: 'Place Night mail on the table' }).click();
  await expect(builder.getByRole('status')).toHaveText('Put Night mail on the table.');
  await builder.getByRole('button', { name: 'Done' }).click();
  await expect(builder).toBeHidden();

  const layout = await page.evaluate(() => window.__trainTable!.layout());
  expect(layout.trains).toHaveLength(before + 1);
  const placed = layout.trains.at(-1)!;
  expect(placed.name).toBe('Night mail');
  expect(placed.cars.map((car) => [car.body, car.color])).toEqual([
    ['diesel', 0x224488],
    ['coach', 0x884422],
    ['brake_van', expect.any(Number)],
  ]);
  await expect(table.inspector.getByText('Night mail', { exact: true })).toBeVisible();

  // It runs with the other trains.
  const where = () =>
    page.evaluate(
      (id) => window.__trainTable!.trains().find((train) => train.id === id)!,
      placed.id,
    );
  const start = await where();
  expect(start.position).not.toBeNull();
  await table.play();
  await expect
    .poll(async () => {
      const now = await where();
      return Math.hypot(
        now.position!.x - start.position!.x,
        now.position!.y - start.position!.y,
      );
    })
    .toBeGreaterThan(40);
  expect((await where()).motion).toBe('running');

  // The 3D view draws its bodies.
  await table.open3d();
  await expect
    .poll(async () =>
      (await page.evaluate(() => window.__trainTable!.vehicles3d()))
        ?.filter((vehicle) => vehicle.trainId === placed.id)
        .map((vehicle) => vehicle.body),
    )
    .toEqual(['diesel', 'coach', 'brake_van']);

  // The saved train is still there after a reload.
  await page.reload();
  await page.waitForFunction(() => window.__trainTable !== undefined);
  await table.inspector.getByRole('button', { name: 'Train builder' }).click();
  await expect(
    builder.getByRole('button', { name: 'Place Night mail on the table' }),
  ).toBeVisible();
});
