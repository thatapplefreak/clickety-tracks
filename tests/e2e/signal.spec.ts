import type { Page } from '@playwright/test';
import { expect, test } from './app';

// Machines without a GPU draw 3D slowly, so this uses a small window.
test.use({ viewport: { width: 1000, height: 560 } });

const atStop = (page: Page) =>
  page.evaluate(() => window.__trainTable!.layout().pieces[0]!.raised === true);

test('turns the Stop & Go signal in 2D and 3D, with undo', async ({ page, table }) => {
  test.slow();
  await table.pause();
  await table.clearTable();
  await table.pickPiece('Stop & Go station');
  await table.clickTable(0, 0);
  await page.keyboard.press('Escape');
  expect(await atStop(page)).toBe(false);

  const at = await table.toScreen(0, 0);
  await page.mouse.dblclick(at.x, at.y);
  await expect.poll(() => atStop(page)).toBe(true);
  await page.getByRole('button', { name: 'Set to go', exact: true }).click();
  await expect.poll(() => atStop(page)).toBe(false);
  await page.getByRole('button', { name: 'Set to stop', exact: true }).click();
  await expect.poll(() => atStop(page)).toBe(true);
  await page.keyboard.press('t');
  await expect.poll(() => atStop(page)).toBe(false);
  await page.keyboard.press('Control+z');
  await expect.poll(() => atStop(page)).toBe(true);

  await table.open3d();
  const click = async (x: number, y: number, z: number) => {
    const point = await page.evaluate(
      ([px, py, pz]) => window.__trainTable!.worldToScreen(px, py, pz),
      [x, y, z] as const,
    );
    await page.mouse.click(point.x, point.y);
  };
  // The house, beside the track.
  await click(0, 46, 50);
  await expect.poll(() => atStop(page)).toBe(false);
});
