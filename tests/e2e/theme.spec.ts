import { expect, test } from './app';

const theme = (page: import('@playwright/test').Page) =>
  page.evaluate(() => document.documentElement.dataset.theme);
const barColor = (page: import('@playwright/test').Page) =>
  page.evaluate(
    () => document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')?.content,
  );

test('a new visitor follows the device until picking a theme', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/');
  await page.waitForFunction(() => window.__trainTable !== undefined);
  expect(await theme(page)).toBe('dusk');
  expect(await barColor(page)).toBe('#17120e');

  await page.emulateMedia({ colorScheme: 'light' });
  await expect.poll(() => theme(page)).toBe('warm');
  expect(await barColor(page)).toBe('#f6f0e6');

  // Other settings saved along the way do not pin the theme.
  await page
    .getByRole('dialog', { name: 'Welcome to Clickety Tracks' })
    .getByRole('button', { name: 'Start building' })
    .click();
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.reload();
  await page.waitForFunction(() => window.__trainTable !== undefined);
  expect(await theme(page)).toBe('dusk');

  // A pick in Settings wins over the device and is kept.
  await page.evaluate(() => {
    const select = document.querySelector<HTMLSelectElement>('select[data-theme]')!;
    select.value = 'warm';
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
  expect(await theme(page)).toBe('warm');
  await page.reload();
  await page.waitForFunction(() => window.__trainTable !== undefined);
  expect(await theme(page)).toBe('warm');
  await page.emulateMedia({ colorScheme: 'light' });
  await page.emulateMedia({ colorScheme: 'dark' });
  expect(await theme(page)).toBe('warm');
});
