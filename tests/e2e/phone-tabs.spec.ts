import { expect, test } from './app';

/** The toolbar's Pieces and Inspect buttons. Wider windows use these. */
const toolbarToggles =
  '.topbar [data-action="toggle-left"], .topbar [data-action="toggle-right"]';

for (const theme of ['warm', 'dusk'] as const) {
  test(`switches panels from the bottom tab bar on a phone (${theme})`, async ({
    page,
  }) => {
    await page.addInitScript((value) => {
      localStorage.setItem(
        'train-table.ui-prefs',
        JSON.stringify({ theme: value, dismissedOnboarding: true }),
      );
    }, theme);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await page.waitForFunction(() => window.__trainTable !== undefined);
    const tabs = page.getByRole('navigation', { name: 'Side panels' });
    const pieces = tabs.getByRole('button', { name: 'Pieces', exact: true });
    const inspect = tabs.getByRole('button', { name: 'Inspect', exact: true });
    const palette = page.getByRole('complementary', { name: 'Piece palette' });
    const inspector = page.getByRole('complementary', {
      name: 'Inspector and collection',
    });

    // One set of panel controls: the toolbar's are hidden on a phone.
    await expect(page.getByRole('button', { name: 'Pieces', exact: true })).toHaveCount(
      1,
    );
    await expect(page.getByRole('button', { name: 'Inspect', exact: true })).toHaveCount(
      1,
    );
    await expect(page.locator(toolbarToggles).first()).toBeHidden();

    for (const target of [pieces, inspect]) {
      const box = (await target.boundingBox())!;
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
    }

    await expect(pieces).toHaveAttribute('aria-expanded', 'true');
    await expect(palette).toBeVisible();
    await inspect.click();
    await expect(inspect).toHaveAttribute('aria-expanded', 'true');
    await expect(pieces).toHaveAttribute('aria-expanded', 'false');
    await expect(inspector).toBeVisible();
    await expect(palette).toBeHidden();

    // The active tab looks different from the other one.
    const fill = (button: typeof pieces) =>
      button.evaluate((node) => getComputedStyle(node).backgroundColor);
    expect(await fill(inspect)).not.toBe(await fill(pieces));

    // Nothing sits under the tab bar: not the train dock, not the open panel.
    const overlaps = () =>
      page.evaluate(() => {
        const bar = document.querySelector('.phone-tabs')!.getBoundingClientRect();
        return [...document.querySelectorAll('.train-dock, .panel')]
          .filter((node) => node.checkVisibility())
          .filter((node) => node.getBoundingClientRect().bottom > bar.top + 0.5)
          .map((node) => node.className);
      });
    expect(await overlaps()).toEqual([]);

    // Tapping the open panel's tab closes it, and leaves the table clear.
    await inspect.click();
    await expect(inspect).toHaveAttribute('aria-expanded', 'false');
    await expect(inspector).toBeHidden();
    await expect(palette).toBeHidden();
    expect(await overlaps()).toEqual([]);

    await pieces.click();
    await expect(palette).toBeVisible();
    await pieces.click();
    await expect(palette).toBeHidden();
    await expect(inspector).toBeHidden();
  });
}

for (const [width, height] of [
  [820, 1180],
  [768, 844],
  [1400, 900],
] as const) {
  test(`keeps the toolbar panel buttons at ${width}x${height}`, async ({
    page,
    table,
  }) => {
    await page.setViewportSize({ width, height });
    await expect(page.getByRole('navigation', { name: 'Side panels' })).toBeHidden();
    await expect(page.locator(toolbarToggles)).toHaveCount(2);
    for (const toggle of await page.locator(toolbarToggles).all()) {
      await expect(toggle).toBeVisible();
    }
    await page
      .getByRole('group', { name: 'Side panels' })
      .getByRole('button', { name: 'Inspect', exact: true })
      .click();
    await expect(table.inspector).toBeHidden();
  });
}
