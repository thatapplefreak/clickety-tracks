import type { Page } from '@playwright/test';
import { expect, test } from './app';

// Machines without a GPU draw 3D slowly, so these tests use a small window.
test.use({ viewport: { width: 1000, height: 560 } });

const navHint = (page: Page) => page.getByText(/scroll to zoom/);
const closeButton = (page: Page) =>
  page.getByRole('button', { name: 'Dismiss navigation hint' });

test('hides the hint after a pan, remembers it, and brings it back from Settings', async ({
  page,
  table,
}) => {
  await table.pause();
  await expect(navHint(page)).toBeVisible();
  const close = (await closeButton(page).boundingBox())!;
  // The visible button is smaller, but its touch area is 44 px.
  expect(close.width).toBeGreaterThanOrEqual(28);

  // Selecting a piece is not a pan.
  await table.clickTable(0, 0);
  await expect(navHint(page)).toBeVisible();

  const box = (await table.canvas2d.boundingBox())!;
  await page.mouse.move(box.x + box.width - 40, box.y + box.height - 160, {
    steps: 1,
  });
  await page.mouse.down({ button: 'right' });
  await page.mouse.move(box.x + box.width - 100, box.y + box.height - 180, {
    steps: 5,
  });
  await page.mouse.up({ button: 'right' });
  await expect(navHint(page)).toBeHidden();

  await page.reload();
  await page.waitForFunction(() => window.__trainTable !== undefined);
  await expect(navHint(page)).toBeHidden();

  await table.moreCommand('Settings');
  const settings = page.getByRole('dialog', { name: 'Settings' });
  const hints = settings.getByRole('checkbox', { name: 'Show table hints' });
  await expect(hints).not.toBeChecked();
  await hints.check();
  await settings.getByText('Done').click();
  await expect(navHint(page)).toBeVisible();
});

test('closes the hint with its button in 3D, and hides it after a 3D zoom', async ({
  page,
  table,
}) => {
  test.slow();
  await table.pause();
  await table.open3d();
  await expect(navHint(page)).toBeVisible();
  await closeButton(page).click();
  await expect(navHint(page)).toBeHidden();

  await table.moreCommand('Settings');
  const settings = page.getByRole('dialog', { name: 'Settings' });
  await settings.getByRole('checkbox', { name: 'Show table hints' }).check();
  await settings.getByText('Done').click();
  await expect(navHint(page)).toBeVisible();

  const box = (await table.canvas3d.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, -200);
  await expect(navHint(page)).toBeHidden();
});
