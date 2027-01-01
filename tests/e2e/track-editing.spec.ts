import { expect, test } from './app';

test('duplicates and deletes track with the keyboard', async ({ page, table }) => {
  await table.pause();
  await table.clearTable();
  const pieces = async () =>
    (await page.evaluate(() => window.__trainTable!.layout())).pieces;
  const count = async () => (await pieces()).length;

  await table.pickPiece('Long straight');
  await table.clickTable(0, 0);
  await table.clickTable(0, 150);
  await page.keyboard.press('Escape');
  await expect.poll(count).toBe(2);

  await table.clickTable(0, 0);
  await expect(
    table.inspector.getByRole('button', { name: 'Duplicate piece' }),
  ).toBeVisible();
  await page.keyboard.press('Control+d');
  await expect.poll(count).toBe(3);
  await page.keyboard.press('Delete');
  await expect.poll(count).toBe(2);

  await table.clickTable(0, 0);
  await page.keyboard.down('Control');
  await table.clickTable(0, 150);
  await page.keyboard.up('Control');
  await expect(table.inspector.getByText('2 pieces selected')).toBeVisible();
  await page.keyboard.press('d');
  await expect.poll(count).toBe(4);
  await page.keyboard.press('Backspace');
  await expect.poll(count).toBe(2);
  await page.keyboard.press('Control+z');
  await expect.poll(count).toBe(4);
  await page.keyboard.press('Control+z');
  await expect.poll(count).toBe(2);
});
