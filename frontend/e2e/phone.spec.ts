import { test, expect, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { AxeBuilder } from '@axe-core/playwright';
import { shift } from '../src/api';

const click = (p: Page, name: string) =>
  p.getByRole('button', { name, exact: true }).first().click();

test('phone shows today, readable calendar days and quick rescheduling', async ({ page: p }) => {
  p.setDefaultTimeout(9000);
  await p.setViewportSize({ width: 390, height: 844 });
  await p.goto('/');
  const headers = { 'x-devstride': '1' };
  const post = async (url: string, data: object) => {
    const response = await p.request.post('/api' + url, { headers, data });
    expect(response.ok(), await response.text()).toBe(true);
    return response.json();
  };
  await post('/auth/signup', {
    name: 'Taylor',
    email: randomUUID() + '@example.org',
    password: randomUUID(),
  });
  const today = new Date().toISOString().slice(0, 10);
  const plan = {
    name: 'FinSight',
    kind: 'Project',
    timetable: true,
    start: shift(today, -6),
    end: shift(today, 20),
    opens: '00:00',
    closes: '00:00',
    rules: [
      { id: 'a', title: 'Build', at: '12:00', minutes: 60, repeat: 'daily' },
      { id: 'b', title: 'Test', at: '21:00', minutes: 60, repeat: 'daily' },
    ],
  };
  const { fingerprint } = await post('/planner/preview', { plan });
  await post('/trackers', { plan, fingerprint });
  await p.reload();

  // Missed work stays on one line until opened.
  // Sessions that already ended today join the missed list and never show as next.
  const hour = new Date().getUTCHours();
  const missed = 12 + Number(hour >= 13) + Number(hour >= 22);
  const summary = p.getByRole('button', { name: missed + ' need attention' });
  if (hour >= 13 && hour < 22) await expect(p.locator('.next-action h2')).toHaveText('Test');
  await expect(summary).toBeVisible();
  await expect(p.locator('.catch-row')).toHaveCount(0);
  // The week strip fits above the bottom bar without scrolling.
  const week = (await p.locator('.agenda .week').boundingBox())!;
  const dock = (await p.locator('.dock').boundingBox())!;
  expect(week.y + week.height).toBeLessThan(dock.y);
  await summary.click();
  await expect(p.locator('.catch-row')).toHaveCount(missed);
  await summary.click();

  // Suggest a time first. Only the confirmation changes the task.
  await click(p, 'Reschedule Build');
  const d = p.getByRole('dialog');
  await click(p, 'From tomorrow');
  const move = d.getByRole('button', { name: /^Move to .* 07:00/ });
  await expect(move).toBeVisible();
  await move.click();
  await expect(d).toHaveCount(0);
  await expect(p.getByRole('button', { name: 'Undo', exact: true })).toBeVisible();

  await click(p, 'Open Calendar');
  const dots = p.locator('.month .day-dots');
  await expect(dots).toHaveCount(7);
  await expect(dots.first()).toBeVisible();
  await expect(dots.first()).toHaveText(/^\d+$/);
  expect(await p.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(390);
  const results = await new AxeBuilder({ page: p }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(results.violations.map((v) => v.id)).toEqual([]);
  await p.setViewportSize({ width: 1280, height: 900 });
  await expect(dots.first()).toBeHidden();
  await expect(p.locator('.month span').first()).toBeVisible();
});

test('a task past midnight does not block editing the timetable', async ({ page: p }) => {
  p.setDefaultTimeout(9000);
  await p.goto('/');
  const headers = { 'x-devstride': '1' };
  const account = { name: 'Taylor', email: randomUUID() + '@example.org', password: randomUUID() };
  expect((await p.request.post('/api/auth/signup', { headers, data: account })).ok()).toBe(true);
  await p.reload();
  await p.getByText('Project', { exact: true }).click();
  const d = p.getByRole('dialog');
  await d.getByLabel('Project name').fill('FinSight');
  await click(p, 'Set timetable');
  await click(p, 'Preview plan');
  await click(p, 'Create tracker');
  await expect(d).toHaveCount(0);

  await click(p, '+ Add task');
  await d.getByLabel('What do you need to do?').fill('Late report');
  await click(p, 'More details');
  await d.getByLabel('Start time').fill('23:45');
  await d.getByLabel('Minutes').fill('30');
  await click(p, 'Save task');
  await expect(d).toHaveCount(0);

  await click(p, 'Edit timetable');
  await click(p, 'Set timetable');
  await click(p, 'Preview plan');
  await click(p, 'Save changes');
  await expect(d).toHaveCount(0);
  await expect(p.getByRole('button', { name: 'Complete Late report' })).toBeVisible();
  await expect(p.getByText('11:45 PM')).toBeVisible();
});
