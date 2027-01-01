import { expect, test } from './app';

test('opens the legal pages from the welcome card and the More menu', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const card = page.getByRole('dialog', { name: 'Welcome to Clickety Tracks' });
  await expect(card.getByText('Not affiliated with Mattel or BRIO')).toBeInViewport();
  await card.getByRole('link', { name: 'Privacy' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Privacy');

  const nav = page.getByRole('navigation', { name: 'Legal pages' });
  for (const [link, heading] of [
    ['Legal', 'Legal'],
    ['Terms', 'Terms of use'],
    ['Trademarks', 'Trademarks'],
    ['Copyright', 'Copyright and takedown requests'],
    ['Licenses', 'Open source licenses'],
  ] as const) {
    await nav.getByRole('link', { name: link, exact: true }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(heading);
    const overflow = () =>
      page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(await overflow()).toBeLessThanOrEqual(0);
  }

  await page.getByRole('link', { name: 'Open Clickety Tracks' }).click();
  await card.getByRole('button', { name: 'Start building' }).click();
  await page.getByRole('button', { name: 'More', exact: true }).click();
  await page
    .getByRole('group', { name: 'More', exact: true })
    .getByRole('link', { name: 'Legal' })
    .click();
  await expect(page).toHaveURL(/\/legal\/$/);
});
