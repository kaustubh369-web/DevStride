import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { shift } from '../src/api';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Create a free account' }).click();
  await page.getByLabel('Name', { exact: true }).fill('Casey');
  await page.getByLabel('Email').fill(randomUUID() + '@example.org');
  await page.getByLabel('Password').fill(randomUUID());
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(
    page.getByRole('button', { name: 'New tracker', exact: true }).first(),
  ).toBeVisible();
});

test('exam setup, correct a tight schedule, review and save', async ({ page }) => {
  const dialog = page.getByRole('dialog');
  const click = (name: string) => dialog.getByRole('button', { name, exact: true }).click();
  await page.getByRole('button', { name: 'New tracker', exact: true }).first().click();
  await dialog.getByText('Exam prep', { exact: true }).click();
  await expect(dialog.getByText(/quiet from|problem goal|task rules/i)).toHaveCount(0);
  const start = await dialog.getByLabel('Start date').inputValue();
  await dialog.getByLabel('Subject name').fill('Physics');
  await dialog.getByLabel('Exam date').fill(shift(start, 1));
  await dialog.getByLabel('Syllabus').fill('Light\nWaves\nOptics');
  await click('Preview plan');
  await expect(dialog.getByRole('alert')).toContainText('2 sessions fit');
  await dialog.getByLabel('Exam date').fill(shift(start, 4));
  await click('Add subject');
  await dialog.getByLabel('Subject name').last().fill('Maths');
  await dialog.getByLabel('Exam date').last().fill(shift(start, 7));
  await dialog.getByLabel('Syllabus').last().fill('Series\nCalculus');
  await expect(dialog.getByLabel('End date')).toHaveValue(shift(start, 7));
  await click('Preview plan');
  await expect(dialog.locator('.agenda-item')).toHaveCount(7);
  await expect(dialog.getByText('Physics exam')).toHaveCount(1);
  await click('Back');
  await expect(dialog.getByLabel('Subject name').last()).toHaveValue('Maths');
  await click('Preview plan');
  await click('Create tracker');
  await expect(dialog).toHaveCount(0);
  await page.getByRole('button', { name: 'Subjects', exact: true }).click();
  await expect(page.getByText('0 of 3 tasks', { exact: false })).toBeVisible();
  await expect(page.getByText('0 of 2 tasks', { exact: false })).toBeVisible();
  await page.reload();
  await expect(page.getByText('Exam prep', { exact: true }).first()).toBeVisible();
});

test('project setup on mobile via Templates', async ({ page }) => {
  const dialog = page.getByRole('dialog');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'Open menu' }).click();
  await page.getByRole('button', { name: 'Templates', exact: true }).click();
  await page.getByText('Project', { exact: true }).click();
  await dialog.getByLabel('Project name').fill('Student portal');
  await dialog.getByLabel('What needs').fill('Wireframes\nBuild the site\nTest on mobile');
  await expect(dialog.getByText(/subject|study date|problem goal/i)).toHaveCount(0);
  expect(await dialog.evaluate((d) => d.scrollWidth <= d.clientWidth)).toBe(true);
  await dialog.getByRole('button', { name: 'Preview plan' }).click();
  await expect(dialog.locator('.agenda-item')).toHaveCount(3);
  await expect(dialog.locator('.agenda-item').first()).toContainText('Wireframes');
  await dialog.getByRole('button', { name: 'Create tracker' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Board', exact: true })).toBeVisible();
  await expect(page.getByText('Student portal', { exact: true }).last()).toBeVisible();
});
