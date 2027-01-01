import { expect, test } from './app';

test('a first visit opens a running train beside the welcome card', async ({ page }) => {
  await page.goto('/');
  const card = page.getByRole('dialog', { name: 'Welcome to Train Table' });
  await expect(card).toBeVisible();
  await page.waitForFunction(() => window.__trainTable !== undefined);
  const x = () => page.evaluate(() => window.__trainTable!.trains()[0]?.position?.x ?? 0);
  const start = await x();
  await expect.poll(async () => Math.abs((await x()) - start)).toBeGreaterThan(10);

  await card.getByRole('button', { name: 'Start building' }).click();
  await expect(card).toBeHidden();
  await page.reload();
  await expect(page.getByLabel('2D table view')).toBeVisible();
  await expect(card).toBeHidden();
});

test('adds an unconfirmed set from the picker', async ({ page, table: _table }) => {
  await page.getByRole('button', { name: 'Load a set', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Load a boxed set' });
  await dialog.getByLabel('Search boxed sets').fill('e3777');
  await expect(dialog.getByText('Unconfirmed')).toHaveAttribute('title', /no radius/);
  await dialog.getByRole('button', { name: /^Add Curve Four-Pack/ }).click();
  await expect(dialog.getByRole('status')).toHaveText(/^Added Curve Four-Pack/);
});

test('opens the shortcuts panel with the keyboard', async ({ page, table: _table }) => {
  await page.keyboard.press('?');
  const help = page.getByRole('dialog', { name: 'Keyboard shortcuts' });
  await expect(help.getByText('Play or pause the trains')).toBeInViewport();
  await page.keyboard.press('?');
  await expect(help).toBeHidden();
});

for (const width of [1440, 1100, 768, 390]) {
  test(`keeps every control inside a ${width} px window`, async ({ page, table }) => {
    await page.setViewportSize({ width, height: 844 });
    await expect
      .poll(async () => (await table.canvas2d.boundingBox())!.width)
      .toBeLessThanOrEqual(width);
    const outside = await page.evaluate(() =>
      [...document.querySelectorAll('.topbar button, .topbar select, .train-dock > *')]
        .filter((node) => node.checkVisibility())
        .filter((node) => {
          const box = node.getBoundingClientRect();
          const dock = node.closest('.train-dock')?.getBoundingClientRect();
          return box.left < 0 || box.right > (dock?.right ?? window.innerWidth) + 0.5;
        })
        .map((node) => node.textContent),
    );
    expect(outside).toEqual([]);
    if (width !== 390) return;
    // One side panel at a time.
    await page.getByRole('button', { name: 'Inspect', exact: true }).click();
    await expect(table.inspector).toBeVisible();
    await expect(page.getByRole('complementary', { name: 'Piece palette' })).toBeHidden();
  });
}
