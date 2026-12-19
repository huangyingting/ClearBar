import { test, expect } from './browser-fixtures';

test('the setup page reveals nothing once an administrator exists and strips any token from the address bar', async ({ page }) => {
  await page.goto('/setup#not-a-real-token-but-shaped-like-one-000000000');
  await expect(page.getByRole('heading', { name: 'Set up this ClearBar.' })).toBeVisible();
  await expect(page.getByText('Setup is already complete.')).toBeVisible();
  await expect(page.getByLabel('Create password (12–128 characters)')).toHaveCount(0);
  expect(new URL(page.url()).hash).toBe('');
});
