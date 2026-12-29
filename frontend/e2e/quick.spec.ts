import { test, expect, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { shift } from '../src/api';
const click = (p: Page, n: string) =>
  p.getByRole('button', { name: n, exact: true }).first().click();
test.beforeEach(async ({ page: p }) => {
  p.setDefaultTimeout(9000);
  await p.goto('/');
  await click(p, 'Create a free account');
  await p.getByLabel('Name', { exact: true }).fill('Taylor');
  await p.getByLabel('Email').fill(randomUUID() + '@example.org');
  await p.getByLabel('Password').fill(randomUUID());
  await click(p, 'Create account');
  await expect(p.getByText('What are you planning?')).toBeVisible();
});

for (const width of [390, 1440])
  test('FinSight split timetable, edit one date and delete at ' + width, async ({ page: p }) => {
    await p.setViewportSize({ width, height: 844 });
    const d = p.getByRole('dialog');
    await p.getByText('Project', { exact: true }).click();
    await d.getByLabel('How many days?').fill('90');
    await d.getByLabel('Hours', { exact: true }).fill('3');
    await d.getByLabel('Project name').fill('FinSight');
    await click(p, 'Set timetable');
    await d.getByLabel('Activity').fill('Build');
    await d.getByLabel('From', { exact: true }).fill('12:00');
    await d.getByLabel('Until', { exact: true }).fill('14:00');
    await click(p, '+ Add session');
    await d.getByLabel('Activity').last().fill('Test');
    await d.getByLabel('From', { exact: true }).last().fill('21:00');
    await d.getByLabel('Until', { exact: true }).last().fill('22:00');
    await expect(d.getByText('Daily goal met')).toBeVisible();
    await click(p, 'Preview plan');
    await expect(d.getByText('Week 1 / 13')).toBeVisible();
    await expect(d.locator('.slot-row')).toHaveCount(14);
    expect(await d.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    await d.locator('.slot-row').first().click();
    await d.getByLabel('Activity').fill('Plan');
    await click(p, 'Apply changes');
    await expect(d.getByText('Plan', { exact: true }).last()).toBeVisible();
    await expect(d.getByText('Build', { exact: true })).toHaveCount(6);
    await click(p, 'Create tracker');
    await expect(d).toHaveCount(0);
    await expect(p.getByRole('button', { name: 'Complete Plan' })).toBeVisible();
    await click(p, 'Complete Plan');
    await expect(p.getByRole('button', { name: 'Reopen Plan' })).toBeVisible();
    await click(p, 'Undo');
    await click(p, 'Reschedule Test');
    await d.getByLabel('Start time').fill('20:00');
    await click(p, 'Save task');
    await expect(p.getByText(/8:00 PM/).first()).toBeVisible();
    await click(p, 'Delete tracker');
    await click(p, 'Delete permanently');
    await expect(p.getByText('No active trackers.')).toBeVisible();
  });
test('classes repeat weekly', async ({ page: p }) => {
  await p.getByText('Class routine', { exact: true }).click();
  await click(p, 'Set timetable');
  await p.getByLabel('Subject name').fill('Database lab');
  await click(p, 'Preview plan');
  await expect(p.locator('.slot-row')).toHaveCount(1);
  await click(p, 'Next');
  await expect(p.locator('.slot-row')).toContainText('Database lab');
});
