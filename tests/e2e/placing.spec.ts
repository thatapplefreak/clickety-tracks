import type { Page } from '@playwright/test';
import { expect, test, type TrainTable } from './app';

const PLACING = 'Placing Medium straight. Click to place. Esc or Done to stop.';

const doneButton = (page: Page) =>
  page.getByRole('button', { name: 'Done placing', exact: true });
const card = (page: Page) => page.getByRole('button', { name: 'Medium straight, used' });
const count = (page: Page) =>
  page.evaluate(() => {
    const { pieces, objects } = window.__trainTable!.layout();
    return pieces.length + objects.length;
  });

/** Right-click a layout point. Returns whether the browser menu was held back. */
async function rightClick(
  page: Page,
  table: TrainTable,
  x: number,
  y: number,
): Promise<boolean> {
  await page.evaluate(() => {
    window.addEventListener(
      'contextmenu',
      (event) => (document.body.dataset.menuHeld = String(event.defaultPrevented)),
      { once: true },
    );
  });
  const at = await table.toScreen(x, y);
  await page.mouse.click(at.x, at.y, { button: 'right' });
  return page.evaluate(() => document.body.dataset.menuHeld === 'true');
}

test('stops placing with Done, the palette, Escape and a right-click', async ({
  page,
  table,
}) => {
  await table.pause();
  await table.clearTable();
  const done = doneButton(page);
  await expect(done).toBeHidden();

  await table.pickPiece('Medium straight');
  await expect(page.getByText(PLACING)).toBeVisible();
  await table.clickTable(0, 0);
  await table.clickTable(0, 200);
  await expect.poll(() => count(page)).toBe(2);
  await done.click();
  await expect(done).toBeHidden();
  await expect(card(page)).toHaveAttribute('aria-pressed', 'false');

  // Back to selecting: a click on track picks it and adds nothing.
  await table.clickTable(0, 0);
  await expect(table.inspector.getByRole('button', { name: 'Duplicate' })).toBeVisible();
  await table.clickTable(200, 100);
  expect(await count(page)).toBe(2);

  await table.pickPiece('Medium straight');
  await card(page).click();
  await expect(card(page)).toHaveAttribute('aria-pressed', 'false');
  await expect(done).toBeHidden();

  const tree = page.getByRole('button', { name: 'Pine tree', exact: true });
  await tree.click();
  await expect(done).toBeVisible();
  await tree.click();
  await expect(tree).toHaveAttribute('aria-pressed', 'false');
  await expect(done).toBeHidden();

  await table.pickPiece('Medium straight');
  await page.keyboard.press('Escape');
  await expect(done).toBeHidden();

  await table.pickPiece('Medium straight');
  expect(await rightClick(page, table, 200, 100)).toBe(true);
  await expect(done).toBeHidden();
  expect(await count(page)).toBe(2);
});

test('stops placing in 3D with Done and a right-click', async ({ page, table }) => {
  // CI runners have no GPU, so 3D frames are slow.
  test.slow();
  await page.setViewportSize({ width: 1000, height: 560 });
  await table.pause();
  await table.open3d();
  const before = await count(page);
  const done = doneButton(page);

  await table.pickPiece('Medium straight');
  await expect(page.getByText(PLACING)).toBeVisible();
  await done.click();
  await expect(done).toBeHidden();

  for (const name of ['Medium straight', 'Pine tree']) {
    await page.getByRole('button', { name: new RegExp(`^${name}(, used|$)`) }).click();
    await expect(done).toBeVisible();
    expect(await rightClick(page, table, 40, 30)).toBe(true);
    await expect(done).toBeHidden();
  }
  expect(await count(page)).toBe(before);
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('keeps Done in reach while the hint is hidden', async ({ page, table }) => {
    await table.pause();
    const done = doneButton(page);
    // None of these are owned, so placing one shows the shortfall badge.
    await page.getByRole('button', { name: 'Half straight, used' }).tap();
    await expect(page.getByText('Placing Half straight.')).toBeHidden();
    await expect(done).toBeInViewport({ ratio: 1 });

    // The badge must not cover Done.
    const before = await count(page);
    const at = await table.toScreen(0, 0);
    await page.touchscreen.tap(at.x, at.y);
    await expect.poll(() => count(page)).toBe(before + 1);
    const warning = page.getByRole('button', { name: /^\d+ pieces? short/ });
    await expect(warning).toBeVisible();
    const button = (await done.boundingBox())!;
    expect(button.height).toBeGreaterThanOrEqual(44);
    expect((await warning.boundingBox())!.y).toBeGreaterThanOrEqual(
      button.y + button.height,
    );

    await done.tap();
    await expect(done).toBeHidden();
    await page.touchscreen.tap(at.x, at.y);
    expect(await count(page)).toBe(before + 1);
  });
});
