import { expect, test } from './app';

// Machines without a GPU draw 3D slowly, so these tests use a small window.
test.use({ viewport: { width: 1000, height: 560 } });

test('places scenery in 3D and fits the view to the window shape', async ({
  page,
  table,
}) => {
  await table.pause();
  await page.getByRole('button', { name: '3D', exact: true }).click();
  await expect(table.canvas3d).toBeVisible();
  const box = async () => (await table.canvas3d.boundingBox())!;
  const start = (await box()).width;

  const layout = () => page.evaluate(() => window.__trainTable!.layout());
  const { pieces } = await layout();
  const allInView = async (): Promise<boolean> => {
    const { x, y, width, height } = await box();
    for (const piece of pieces) {
      const at = await table.toScreen(piece.x, piece.y);
      if (at.x < x || at.x > x + width || at.y < y || at.y > y + height) return false;
    }
    return true;
  };
  await expect.poll(allInView).toBe(true);

  await page.getByRole('button', { name: 'Pine tree', exact: true }).click();
  const spot = await table.toScreen(40, 30);
  await page.mouse.click(spot.x, spot.y);
  await expect.poll(async () => (await layout()).objects.length).toBe(1);
  const [tree] = (await layout()).objects;
  expect(tree).toMatchObject({ kind: 'scenery', name: 'Pine tree' });
  expect(Math.hypot(tree!.x - 40, tree!.y - 30)).toBeLessThan(6);

  await page.setViewportSize({ width: 480, height: 560 });
  await expect.poll(async () => (await box()).width).not.toBe(start);
  await expect.poll(allInView).toBe(true);
});
