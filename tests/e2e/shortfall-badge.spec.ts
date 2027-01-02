import type { Page } from '@playwright/test';
import { expect, test, type TrainTable } from './app';

const badge = (page: Page) => page.getByRole('button', { name: /^\d+ pieces? short/ });
const shortGroup = (page: Page) => page.locator('[data-issue-group="shortfall"]');

/** Place one Half straight, which none of the default collection owns. */
async function placeUnowned(
  page: Page,
  table: TrainTable,
  touch: boolean,
): Promise<void> {
  await table.pause();
  const piece = page.getByRole('button', { name: 'Half straight, used' });
  const at = await table.toScreen(0, 0);
  if (touch) {
    await piece.tap();
    await page.touchscreen.tap(at.x, at.y);
  } else {
    await piece.click();
    await page.mouse.click(at.x, at.y);
  }
  await page.keyboard.press('Escape');
}

async function expectShownInChecks(page: Page): Promise<void> {
  const inspect = page.locator('#inspect-panel');
  await expect(inspect).not.toHaveClass(/collapsed/);
  await expect(shortGroup(page)).toHaveAttribute('open', '');
  await expect(shortGroup(page).locator('summary')).toBeFocused();
  await expect(shortGroup(page).locator('summary')).toBeInViewport();
}

test('opens the shortages in Checks from the keyboard', async ({ page, table }) => {
  await placeUnowned(page, table, false);
  const button = badge(page);
  await expect(button).toBeVisible();
  await expect(button).toHaveText(/^\d+ short$/);
  const count = parseInt((await button.textContent())!, 10);
  await expect(shortGroup(page).locator('summary')).toContainText(
    `(${count} ${count === 1 ? 'piece' : 'pieces'} short)`,
  );
  // The old banner is gone.
  await expect(page.locator('.status')).not.toContainText('Using more than you own');

  await page.getByRole('button', { name: 'Inspect', exact: true }).click();
  await expect(page.locator('#inspect-panel')).toHaveClass(/collapsed/);
  await button.focus();
  await page.keyboard.press('Enter');
  await expectShownInChecks(page);
});

test.describe('on an iPad', () => {
  test.use({ viewport: { width: 1024, height: 768 }, hasTouch: true, isMobile: true });

  test('opens the shortages in Checks with a tap', async ({ page, table }) => {
    await placeUnowned(page, table, true);
    const box = (await badge(page).boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(44);
    await badge(page).tap();
    await expectShownInChecks(page);
  });
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('switches to Inspect and opens the shortages with a tap', async ({
    page,
    table,
  }) => {
    await placeUnowned(page, table, true);
    await badge(page).tap();
    await expectShownInChecks(page);
    await expect(page.locator('#palette-panel')).toHaveClass(/collapsed/);
  });
});
