import { activeLayout, expect, test } from './app';

test('a first visit opens a running train beside the welcome card', async ({ page }) => {
  await page.goto('/');
  const card = page.getByRole('dialog', { name: 'Welcome to Clickety Tracks' });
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

test('adds an unconfirmed set from the picker', async ({ page, table }) => {
  await table.moreCommand('Load a set');
  const dialog = page.getByRole('dialog', { name: 'Load a boxed set' });
  await dialog.getByLabel('Search boxed sets').fill('e3777');
  await expect(dialog.getByText(/^Unconfirmed .*no radius/)).toBeVisible();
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

for (const width of [1920, 1480, 1440, 1400, 1100, 768, 390]) {
  test(`keeps every control inside a ${width} px window`, async ({ page, table }) => {
    await page.setViewportSize({ width, height: 844 });
    await expect
      .poll(async () => (await table.canvas2d.boundingBox())!.width)
      .toBeLessThanOrEqual(width);
    const outside = () =>
      page.evaluate(() =>
        [...document.querySelectorAll('.topbar button, .topbar select, .train-dock > *')]
          .filter((node) => node.checkVisibility())
          .filter((node) => {
            const box = node.getBoundingClientRect();
            const dock = node.closest('.train-dock')?.getBoundingClientRect();
            return box.left < 0 || box.right > (dock?.right ?? window.innerWidth) + 0.5;
          })
          .map((node) => node.textContent),
      );
    await expect.poll(outside).toEqual([]);
    if (width !== 390) return;
    // One side panel at a time.
    await page.getByRole('button', { name: 'Inspect', exact: true }).click();
    await expect(table.inspector).toBeVisible();
    await expect(page.getByRole('complementary', { name: 'Piece palette' })).toBeHidden();
  });
}

test('keeps focus on the menu button after its commands', async ({
  page,
  table: _table,
}) => {
  // Too narrow for the More menu's commands to fit in the toolbar.
  await page.setViewportSize({ width: 1100, height: 844 });
  const toggle = (name: string) => page.getByRole('button', { name, exact: true });
  const choose = async (menu: string, item: string) => {
    await toggle(menu).focus();
    await page.keyboard.press('Enter');
    await toggle(item).focus();
    await page.keyboard.press('Enter');
  };
  await choose('Layout', 'Duplicate');
  await expect(toggle('Layout')).toBeFocused();
  await choose('Layout', 'Clear table');
  await page.getByRole('dialog', { name: 'Clear table' }).getByText('Cancel').click();
  await expect(toggle('Layout')).toBeFocused();
  await choose('More', 'Settings');
  await page.getByRole('dialog', { name: 'Settings' }).getByText('Done').click();
  await expect(toggle('More')).toBeFocused();
});

test('reaches the welcome card first, and closes it with Escape', async ({ page }) => {
  await page.goto('/');
  const card = page.getByRole('dialog', { name: 'Welcome to Clickety Tracks' });
  await expect(card).toBeVisible();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await expect(card.getByRole('button', { name: 'Load a set' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(card).toBeHidden();
  await expect(page.getByLabel('2D table view')).toBeFocused();
});

for (const [width, height] of [
  [1920, 1080],
  [1480, 900],
  [1400, 900],
  [1400, 600],
  [1100, 844],
  [768, 844],
  [390, 844],
  [390, 667],
] as const) {
  test(`keeps the welcome card off the controls at ${width}x${height}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await page.goto('/');
    const card = page.getByRole('dialog', { name: 'Welcome to Clickety Tracks' });
    await expect(card.getByRole('button', { name: 'Start building' })).toBeInViewport();
    const covered = () =>
      page.evaluate(() => {
        const box = document.querySelector('.welcome')!.getBoundingClientRect();
        return [
          ...document.querySelectorAll(
            '.topbar button, .topbar select, .train-dock > *, .palette input, .palette button, .inspect button, .inspect input, .inspect select',
          ),
        ]
          .filter((node) => node.checkVisibility())
          .filter((node) => {
            const it = node.getBoundingClientRect();
            return (
              it.left < box.right &&
              it.right > box.left &&
              it.top < box.bottom &&
              it.bottom > box.top
            );
          })
          .map((node) => node.textContent || node.getAttribute('aria-label'));
      });
    await expect.poll(covered).toEqual([]);
    await page.getByRole('button', { name: 'Inspect', exact: true }).click();
    await expect.poll(covered).toEqual([]);
    await expect(card.getByRole('button', { name: 'Start building' })).toBeInViewport({
      ratio: 1,
    });
  });
}

test('opens a ready-made layout from the Layout menu and runs it', async ({
  page,
  table,
}) => {
  await table.layoutCommand('Ready-made layouts');
  const dialog = page.getByRole('dialog', { name: 'Ready-made layouts' });
  for (const [name, count] of [
    ['Official set layouts', 21],
    ['Destination layouts', 15],
  ] as const) {
    const group = dialog.getByRole('region', { name });
    await expect(group.getByRole('article')).toHaveCount(count);
  }
  const sideways = await dialog.evaluate((node) => node.scrollWidth - node.clientWidth);
  expect(sideways).toBeLessThanOrEqual(0);
  await dialog.getByRole('button', { name: 'Load Classic Sodor logging line' }).click();
  await expect(dialog).toBeHidden();
  const { workspace } = await table.exportWorkspace();
  expect(activeLayout(workspace).name).toBe('Classic Sodor logging line');
  expect(workspace.layouts.length).toBe(2);
  const before = await table.train();
  await expect.poll(async () => (await table.train()).x).not.toBe(before.x);
  await expect(table.motionLabels).toHaveText(['running']);
});

test('closes a dialog from its backdrop, but not from a drag or a click inside', async ({
  page,
  table,
}) => {
  await page.keyboard.press('?');
  const help = page.getByRole('dialog', { name: 'Keyboard shortcuts' });
  await expect(help).toBeVisible();
  await expect(help.getByRole('button', { name: 'Done' })).toBeVisible();
  await expect(help.getByRole('button', { name: 'Close dialog' })).toBeVisible();
  const box = (await help.boundingBox())!;
  const inside = { x: box.x + 4, y: box.y + box.height / 2 };
  const outside = { x: 4, y: 4 };
  // On the dialog's own padding.
  await page.mouse.click(inside.x, inside.y);
  await expect(help).toBeVisible();
  // A selection started inside and released on the backdrop, and the reverse.
  for (const [from, to] of [
    [inside, outside],
    [outside, inside],
  ]) {
    await page.mouse.move(from!.x, from!.y);
    await page.mouse.down();
    await page.mouse.move(to!.x, to!.y, { steps: 4 });
    await page.mouse.up();
    await expect(help).toBeVisible();
  }
  await page.mouse.click(outside.x, outside.y);
  await expect(help).toBeHidden();

  await table.layoutCommand('Clear table');
  const clear = page.getByRole('dialog', { name: 'Clear table' });
  await page.mouse.click(outside.x, outside.y);
  await expect(clear).toBeHidden();
  const { workspace } = await table.exportWorkspace();
  expect(activeLayout(workspace).pieces.length).toBeGreaterThan(0);
});
