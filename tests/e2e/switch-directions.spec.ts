import type { Page } from '@playwright/test';
import { expect, test } from './app';

// Machines without a GPU draw 3D slowly, so this uses a small window.
test.use({ viewport: { width: 1000, height: 560 } });

const shown = (page: Page) =>
  page.evaluate(() => window.__trainTable!.shownSwitchRoutes());
const switchState = (page: Page) =>
  page.evaluate(() => window.__trainTable!.layout().pieces[0]?.switchState);
const pieceId = (page: Page) =>
  page.evaluate(() => window.__trainTable!.layout().pieces[0]!.id);
const toggle = (page: Page) =>
  page.getByRole('button', { name: 'Show switch directions', exact: true });

test('shows the way a switch is set in 2D and 3D', async ({ page, table }) => {
  test.slow();
  await table.pause();
  await table.clearTable();
  await table.pickPiece('Y switch');
  await table.clickTable(0, 0);
  await page.keyboard.press('Escape');
  const id = await pieceId(page);

  expect(await switchState(page)).toBe('left');
  // Off by default: nothing is drawn.
  await expect(toggle(page)).toHaveAttribute('aria-pressed', 'false');
  expect(await shown(page)).toEqual({});

  await toggle(page).click();
  await expect(toggle(page)).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => shown(page)).toEqual({ [id]: 'left' });

  // The marks take no clicks: the switch under them is still selected and toggled.
  const at = await table.toScreen(0, 0);
  await page.mouse.click(at.x, at.y);
  await expect(
    table.inspector.getByRole('button', { name: /^Toggle switch \(left\)/ }),
  ).toBeVisible();
  await page.keyboard.press('t');
  await expect.poll(() => switchState(page)).toBe('right');
  await expect.poll(() => shown(page)).toEqual({ [id]: 'right' });
  await page.keyboard.press('Control+z');
  await expect.poll(() => shown(page)).toEqual({ [id]: 'left' });
  await page.keyboard.press('Control+Shift+z');
  await expect.poll(() => shown(page)).toEqual({ [id]: 'right' });

  // Kept after a reload, with the Settings box in step.
  await page.reload();
  await expect(toggle(page)).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => shown(page)).toEqual({ [id]: 'right' });
  await table.moreCommand('Settings');
  const setting = page.getByRole('checkbox', { name: 'Show switch directions' });
  await expect(setting).toBeChecked();
  await page.getByRole('button', { name: 'Done', exact: true }).click();

  await table.open3d();
  await expect.poll(() => shown(page)).toEqual({ [id]: 'right' });
  // A click on the switch in 3D still reaches it through the marks.
  await page.keyboard.press('Escape');
  const point = await page.evaluate(() => window.__trainTable!.worldToScreen(0, 0, 12));
  await page.mouse.click(point.x, point.y);
  await expect(
    table.inspector.getByRole('button', { name: /^Toggle switch \(right\)/ }),
  ).toBeVisible();
  await page.keyboard.press('t');
  await expect.poll(() => shown(page)).toEqual({ [id]: 'left' });

  await toggle(page).click();
  await expect(toggle(page)).toHaveAttribute('aria-pressed', 'false');
  await expect.poll(() => shown(page)).toEqual({});
  await table.moreCommand('Settings');
  await expect(setting).not.toBeChecked();
  await setting.check();
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(toggle(page)).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => shown(page)).toEqual({ [id]: 'left' });
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('keeps the button in a toolbar that does not overflow', async ({
    page,
    table,
  }) => {
    await expect(table.canvas2d).toBeVisible();
    await expect(toggle(page)).toBeVisible();
    const overflow = await page.evaluate(() => {
      const bar = document.querySelector<HTMLElement>('.topbar')!;
      return bar.scrollWidth - bar.clientWidth;
    });
    expect(overflow).toBeLessThanOrEqual(0);
    const box = await toggle(page).boundingBox();
    expect(box!.x + box!.width).toBeLessThanOrEqual(390);
    await toggle(page).tap();
    await expect(toggle(page)).toHaveAttribute('aria-pressed', 'true');
  });
});

test.describe('in a laptop window', () => {
  for (const width of [1100, 1000, 961]) {
    test(`keeps the button in reach at ${width} px`, async ({ page, table }) => {
      await page.setViewportSize({ width, height: 700 });
      await expect(table.canvas2d).toBeVisible();
      await expect(toggle(page)).toBeInViewport({ ratio: 1 });
      // It may show its icon alone, but keeps its name and tooltip.
      await expect(toggle(page)).toHaveAttribute('title', 'Show switch directions');
      await expect
        .poll(() =>
          page.evaluate(() => {
            const bar = document.querySelector<HTMLElement>('.topbar')!;
            return bar.scrollWidth - bar.clientWidth;
          }),
        )
        .toBeLessThanOrEqual(0);
      await toggle(page).click();
      await expect(toggle(page)).toHaveAttribute('aria-pressed', 'true');
    });
  }
});
