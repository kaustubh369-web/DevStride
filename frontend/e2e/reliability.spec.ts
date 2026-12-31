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

test('study timetable, subject checklist, exam and paused stopwatch switch', async ({
  page: p,
}) => {
  await p.getByText('Exam prep', { exact: true }).click();
  const d = p.getByRole('dialog'),
    start = await d.getByLabel('Start date').inputValue();
  await click(p, 'Set timetable');
  await d.getByLabel('Subject name').fill('Physics');
  await d.getByLabel('Exam date').fill(shift(start, 4));
  await d.getByLabel('Syllabus').fill('Light\nSound\nMotion');
  await click(p, 'Preview plan');
  await expect(d.getByText('Physics exam')).toHaveCount(1);
  await click(p, 'Create tracker');
  await expect(d).toHaveCount(0);
  await click(p, 'Focus on Physics');
  await click(p, 'Pause');
  await expect(p.getByRole('button', { name: 'Resume' })).toBeVisible();
  await p.goBack();
  await click(p, 'Next session day');
  await click(p, 'Focus on Physics');
  await expect(d).toContainText('Switch focus');
  await click(p, 'Finish and switch');
  await expect(p.getByRole('button', { name: 'Pause' })).toBeVisible();
});
test('two exams share study time and a later date extends the plan', async ({ page: p }) => {
  await p.setViewportSize({ width: 390, height: 844 });
  await p.getByText('Exam prep', { exact: true }).click();
  const d = p.getByRole('dialog'),
    start = await d.getByLabel('Start date').inputValue();
  await click(p, 'Set timetable');
  await d.getByLabel('Subject name').fill('Physics');
  await d.getByLabel('Exam date').fill(shift(start, 30));
  await click(p, '+ Add subject');
  await d.getByLabel('Subject name').last().fill('Maths');
  await d.getByLabel('Exam date').last().fill(shift(start, 33));
  await expect(d.getByText('Daily goal met')).toBeVisible();
  await click(p, 'Preview plan');
  await expect(d.getByText('Week 1 / 5')).toBeVisible();
  await expect(d.locator('.slot-row').first()).toContainText('1h');
  await click(p, 'Create tracker');
  await expect(d).toHaveCount(0);
});
test('new project saves drafts and detects a conflict', async ({ page: p }) => {
  await p.getByText('Project', { exact: true }).click();
  await p.getByLabel('Project name').fill('Campus');
  await click(p, 'Set timetable');
  await click(p, '+ Add session');
  await p.getByLabel('From', { exact: true }).last().fill('09:00');
  await click(p, 'Preview plan');
  await expect(p.getByRole('dialog').getByText(/Time conflict/)).toBeVisible();
  await expect(p.getByRole('button', { name: 'Create tracker' })).toBeDisabled();
});
test('calendar note persists on the date and appears in reminders', async ({ page: p }) => {
  await p.setViewportSize({ width: 390, height: 844 });
  await click(p, 'Open Calendar');
  await click(p, 'Next');
  const date = await p.getByLabel('Jump to date').inputValue();
  await p.getByLabel('Jump to date').fill(shift(date, -6));
  await click(p, 'Add note');
  const d = p.getByRole('dialog');
  await d.getByLabel('Note', { exact: true }).fill('Pack calculator');
  await d.getByLabel('Remind me').fill('10:15');
  await click(p, 'Save note');
  await expect(p.getByText('Pack calculator')).toBeVisible();
  await p.reload();
  await expect(p.getByText('Pack calculator')).toBeVisible();
  await p.getByRole('button', { name: /Inbox ·/ }).click();
  await expect(p.getByText('Pack calculator')).toBeVisible();
});
test('weekly charts respond to task progress, filters and week navigation', async ({ page: p }) => {
  await p.setViewportSize({ width: 360, height: 780 });
  await p.getByText('Daily habit', { exact: true }).click();
  await p.getByLabel('How many days?').fill('1');
  await p.getByLabel('Start date').fill(new Date().toISOString().slice(0, 10));
  await p.getByLabel('What habit').fill('Guitar');
  await click(p, 'Set timetable');
  await click(p, 'Preview plan');
  await click(p, 'Create tracker');
  await expect(p.getByRole('dialog')).toHaveCount(0);
  await click(p, 'Complete Guitar');
  await expect(p.getByRole('button', { name: 'Reopen Guitar' })).toBeVisible();
  await click(p, 'Analytics');
  await expect(p.locator('.donut')).toContainText('100%');
  await expect(p.locator('.week-bars button')).toHaveCount(7);
  await p.locator('.week-bars button').first().click();
  await expect(p.getByText('Show week')).toBeVisible();
  await click(p, 'Previous week');
  await expect(p.getByText(/No activity planned/)).toBeVisible();
  await click(p, 'Next week');
  await click(p, 'Done 1');
  await expect(p.getByText('Completed tasks · 1')).toBeVisible();
  expect(await p.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(360);
});

test('a slow inbox does not block a saved timetable', async ({ page }) => {
  await page.getByText('Daily habit', { exact: true }).click();
  await page.getByLabel('What habit').fill('Sketch');
  await click(page, 'Set timetable');
  await click(page, 'Preview plan');
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  await page.route('**/api/inbox', async (route) => {
    await gate;
    await route.continue();
  });
  try {
    await click(page, 'Create tracker');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Complete Sketch' })).toBeVisible();
  } finally {
    release();
    await page.unrouteAll({ behavior: 'wait' });
  }
});

test('idle workspace skips repeated inbox reads and the bell refreshes immediately', async ({
  page,
}) => {
  await page.clock.install();
  let requests = 0;
  page.on('request', (request) => {
    if (request.url().endsWith('/api/inbox')) requests++;
  });
  const inbox = () => page.waitForResponse((r) => r.url().endsWith('/api/inbox') && r.ok());
  await Promise.all([inbox(), page.reload()]);
  const bell = page.getByRole('button', { name: /Inbox ·/ });
  await expect(bell).toBeVisible();
  const initial = requests;
  await page.clock.fastForward(10 * 60 * 1000);
  await page.request.get('/api/live');
  expect(requests).toBe(initial);
  await Promise.all([inbox(), bell.click()]);
  expect(requests).toBe(initial + 1);
});
