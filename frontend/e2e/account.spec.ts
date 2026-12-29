import { test, expect } from '@playwright/test';
import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';

test('verify the account and recover access with a new password', async ({ page }) => {
  const email = randomUUID() + '@example.org';
  const hash = createHash('sha256').update(email).digest('hex');
  const password = randomUUID();
  const click = (name: string) => page.getByRole('button', { name, exact: true }).first().click();
  async function localCode(purpose: string) {
    const path = '../backend/outbox/' + hash + '.' + purpose;
    // Recovery runs after the API has replied.
    await expect
      .poll(async () => (await readFile(path, 'utf8').catch(() => '')).length)
      .toBeGreaterThan(19);
    return readFile(path, 'utf8');
  }

  await page.goto('/');
  await click('Create a free account');
  await page.getByLabel('Name', { exact: true }).fill('Test');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(randomUUID());
  await click('Create account');
  await click('Settings');
  await page.locator('summary').filter({ hasText: 'Verify email' }).click();
  await page.getByLabel('Verification code').fill(await localCode('verify'));
  await click('Verify email');
  await expect(page.getByText(/Email verified/)).toBeVisible();
  await click('Sign out');
  await page.setViewportSize({ width: 390, height: 844 });
  await click('Forgot password?');
  await page.getByLabel('Email').fill(email);
  await click('Request code');
  await page.getByLabel('Recovery code').fill(await localCode('reset'));
  await page.getByLabel('New password').fill(password);
  await click('Reset password');
  await expect(page.getByText(/Password updated/)).toBeVisible();
  await expect(page.getByLabel('Email')).toHaveValue(email);
  await page.getByLabel('Password').fill(password);
  await click('Sign in');
  await expect(page.getByRole('button', { name: 'Open menu' })).toBeVisible();
});
