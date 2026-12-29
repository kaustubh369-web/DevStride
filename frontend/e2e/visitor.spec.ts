import { test, expect } from '@playwright/test';
import { AxeBuilder } from '@axe-core/playwright';
import { randomUUID } from 'node:crypto';
for (const width of [360, 1440])
  test('sample and first goal at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 360 ? 780 : 900 });
    await page.goto('/');
    await expect(page.getByText('Try a sample plan')).toBeInViewport();
    await expect(page.getByText('Create a free account')).toBeInViewport();
    expect(await page.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(width);
    const scan = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(scan.violations.map((v) => [v.id, v.nodes[0].target])).toEqual([]);
    await page.getByText('Try a sample plan').click();
    await page.getByText('Build my own plan').click();
    await page.getByLabel('What would you like').selectOption('Project');
    await page.getByLabel('Name', { exact: true }).fill('Sky');
    await page.getByLabel('Email').fill(randomUUID() + '@example.org');
    await page.getByLabel('Password').fill(randomUUID());
    await page.getByRole('button', { name: 'Create account' }).click();
    await expect(page.getByLabel('Project name')).toBeVisible();
  });
test('offline landing page and online retry', async ({ page, context }) => {
  await page.goto('/');
  await page.evaluate(async () => {
    await navigator.serviceWorker.register('/sw.js');
    await navigator.serviceWorker.ready;
  });
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByText('DevStride is offline')).toBeVisible();
  await context.setOffline(false);
  await page.getByText('Try again').click();
  await expect(page.getByText('Welcome back')).toBeVisible();
});
