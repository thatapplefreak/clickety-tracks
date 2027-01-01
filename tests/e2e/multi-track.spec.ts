// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { activeLayout, expect, test } from './app';

// Machines without a GPU draw 3D slowly, so this test uses a small window.
test.use({ viewport: { width: 1000, height: 560 } });

test('places, picks, copies, saves and drags the crane and the sawmill', async ({
  page,
  table,
}) => {
  test.slow();
  const objects = page.locator('[data-object]');
  await expect(objects.filter({ hasText: 'Yellow water tower' })).toHaveCount(1);
  await expect(objects.filter({ hasText: /^(Cargo crane|Sawmill)$/ })).toHaveCount(0);

  await table.clearTable();
  const pieces = async () =>
    (await page.evaluate(() => window.__trainTable!.layout())).pieces;
  await table.pickPiece('Two-level sawmill');
  await table.clickTable(-200, 0);
  await table.pickPiece('Double-track cargo crane');
  await table.clickTable(200, 0);
  await expect.poll(async () => (await pieces()).length).toBe(2);
  await page.keyboard.press('Escape');

  // Between the two tracks of the sawmill there is only its building to click.
  const [mill] = await pieces();
  await table.clickTable(mill!.x, mill!.y - 20);
  await expect(table.inspector).toContainText('Two-level sawmill');
  await page.keyboard.press('d');
  await expect.poll(async () => (await pieces()).length).toBe(3);
  await page.keyboard.press('Delete');
  await expect.poll(async () => (await pieces()).length).toBe(2);

  const { path, workspace } = await table.exportWorkspace();
  expect(activeLayout(workspace).pieces.map((piece) => piece.typeId)).toEqual([
    'dest_sawmill',
    'dest_crane',
  ]);
  await table.importWorkspace(path);
  expect((await pieces()).map((piece) => piece.geometry.routes.length)).toEqual([3, 2]);

  await table.open3d();
  const crane = async () =>
    (await pieces()).find((piece) => piece.typeId === 'dest_crane')!;
  const before = await crane();
  // Wait for the frames that fit the camera to the layout, until the crane stays in place.
  let last = { x: NaN, y: NaN };
  await expect
    .poll(
      async () => {
        const box = (await table.canvas3d.boundingBox())!;
        const at = await table.toScreen(before.x, before.y);
        const still = Math.hypot(at.x - last.x, at.y - last.y) < 0.5;
        last = at;
        return still && at.x > box.x && at.x < box.x + box.width && at.y > box.y;
      },
      { intervals: [250] },
    )
    .toBe(true);
  const from = await table.toScreen(before.x, before.y);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 20, from.y + 10);
  await page.mouse.move(from.x + 40, from.y + 20);
  await page.mouse.up();
  await expect.poll(async () => (await crane()).x).toBeGreaterThan(before.x + 10);
  await expect(table.inspector).toContainText('Double-track cargo crane');
});

test('tips a log through the sawmill in 2D and in 3D', async ({ page, table }) => {
  // CI runners have no GPU, so 3D frames are slow.
  test.slow();
  await table.pause();
  await table.clearTable();
  await table.pickPiece('Two-level sawmill');
  await table.clickTable(0, 0);
  await page.keyboard.press('Escape');
  const time = () =>
    page.evaluate(() => {
      const table = window.__trainTable!;
      return table.sawmillTime(table.layout().pieces[0]!.id);
    });
  expect(await time()).toBeNull();
  const at = await table.toScreen(60, -63);
  await page.mouse.dblclick(at.x, at.y);
  await expect.poll(time).toBeGreaterThan(0);
  await expect.poll(time, { timeout: 40_000 }).toBeNull();
  await page.getByRole('button', { name: 'Tip a log', exact: true }).click();
  await expect.poll(time).toBeGreaterThan(0);
  await expect.poll(time, { timeout: 40_000 }).toBeNull();

  await table.open3d();
  const spot = await page.evaluate(() => window.__trainTable!.worldToScreen(60, -63, 45));
  await page.mouse.click(spot.x, spot.y);
  await expect.poll(time).toBeGreaterThan(0);
});
