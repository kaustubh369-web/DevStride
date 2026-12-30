import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import { runInNewContext } from 'node:vm';

// Exercise the shipped worker without contacting a phone or push provider.
test('alerts stay distinct, request audible delivery and handle all notification actions', async () => {
  const handlers: Record<string, (e: any) => void> = {};
  const shown: any[] = [];
  const opened: string[] = [];
  const writes: any[] = [];
  let ok = true;
  const worker = {
    addEventListener(name: string, fn: (e: any) => void) {
      handlers[name] = fn;
    },
    Notification: { maxActions: 3 },
    clients: { openWindow: (url: string) => opened.push(url), matchAll: async () => [] },
    registration: {
      showNotification: async (title: string, options: object) => shown.push({ title, ...options }),
    },
  };
  runInNewContext(readFileSync('public/sw.js', 'utf8'), {
    self: worker,
    fetch: async (url: string, args: RequestInit) => {
      writes.push({ url, ...args });
      return { ok };
    },
  });
  function fire(name: string, event: object) {
    return new Promise<void>((resolve, reject) =>
      handlers[name]({
        ...event,
        waitUntil: (job: Promise<void>) => job.then(() => resolve(), reject),
      }),
    );
  }
  const id = randomUUID(),
    task = randomUUID();
  const upcoming = {
    id,
    task,
    kind: 'block',
    title: 'Build chart',
    tracker: 'FinSight',
    work: true,
    start: new Date(Date.now() + 600000).toISOString(),
    minutes: 60,
  };
  const push = (msg: object) => fire('push', { data: { json: () => msg } });
  await push(upcoming);
  expect(shown[0]).toMatchObject({
    requireInteraction: true,
    renotify: true,
    silent: false,
    vibrate: [250, 100, 250],
  });
  expect(shown[0].body).toContain('FinSight · Build chart');
  expect(shown[0].body).toContain('Starts in 10 min');
  expect(shown[0].actions.map((a: any) => a.action)).toEqual(['start', 'snooze', 'move']);
  worker.Notification.maxActions = 2;
  await push({ ...upcoming, id: randomUUID(), task: randomUUID() });
  expect(shown[1].tag).not.toBe(shown[0].tag);
  expect(shown[1].actions).toHaveLength(2);
  await push({ ...upcoming, kind: 'finish', id: randomUUID() });
  expect(shown[2].tag).toEqual(shown[0].tag);
  await push({ kind: 'test' });
  expect(shown[3].title).toContain('Test notification');
  expect(shown[3].actions).toHaveLength(0);
  const click = (action: string) =>
    fire('notificationclick', { action, notification: { ...shown[0], close() {} } });
  await click('snooze');
  expect(writes[0].url).toBe('/api/inbox/' + id);
  expect(JSON.parse(writes[0].body)).toEqual({ state: 'snoozed', minutes: 15 });
  expect(opened).toHaveLength(0);
  await click('start');
  expect(writes[1].url).toBe('/api/inbox/' + id + '/start');
  expect(opened.pop()).toBe('/#page=Focus');
  await click('move');
  expect(opened.pop()).toBe('/#page=Inbox&notice=' + id + '&edit=1');
  ok = false;
  await click('start');
  expect(opened.pop()).toContain('&retry=1');
  await click('');
  expect(opened.pop()).toBe('/#page=Inbox&notice=' + id);
});

test('mobile inbox tests only this device and gives actionable feedback', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  // Headless shells differ in permission handling and PushManager availability.
  // Supply a local browser subscription without sending a test to an external provider.
  await page.addInitScript(() => {
    const permission = {
      permission: sessionStorage.granted ? 'granted' : 'default',
      requestPermission: async () => {
        if (sessionStorage.granted) throw Error('Permission was requested twice');
        sessionStorage.granted = 'yes';
        return (permission.permission = 'granted');
      },
    };
    const subscription = {
      endpoint: 'https://fcm.googleapis.com/fcm/send/synthetic',
      unsubscribe: async () => {
        throw Error('A working subscription was discarded');
      },
      toJSON: () => ({ keys: { p256dh: 'A'.repeat(87), auth: 'a'.repeat(22) } }),
    };
    Object.defineProperty(window, 'Notification', {
      value: permission,
    });
    Object.defineProperty(window, 'PushManager', { value: class {} });
    Object.defineProperty(navigator, 'serviceWorker', {
      value: {
        register: async () => {},
        addEventListener() {},
        removeEventListener() {},
        ready: Promise.resolve({
          pushManager: {
            getSubscription: async () => (sessionStorage.connected ? subscription : null),
            subscribe: async ({ applicationServerKey }: PushSubscriptionOptionsInit) => {
              if (!(applicationServerKey instanceof Uint8Array)) throw Error('Expected bytes');
              if (!sessionStorage.attempted) {
                sessionStorage.attempted = 'yes';
                throw new DOMException('Registration failed - push service error', 'AbortError');
              }
              sessionStorage.connected = 'yes';
              return subscription;
            },
          },
        }),
      },
    });
  });
  const registrations: boolean[] = [];
  await page.route('**/api/push', (route) => {
    if (route.request().method() === 'PUT')
      registrations.push(route.request().postDataJSON().details);
    return route.fulfill({
      json: {
        public: 'B' + 'A'.repeat(86),
        enabled: registrations.length > 0,
        details: registrations.at(-1) ?? false,
        endpoint_hash: registrations.length
          ? createHash('sha256')
              .update('https://fcm.googleapis.com/fcm/send/synthetic')
              .digest('hex')
          : null,
      },
    });
  });
  let calls = 0;
  await page.route('**/api/push/test', (route) => {
    expect(route.request().method()).toBe('POST');
    calls++;
    return route.fulfill(
      calls === 1
        ? { json: { accepted: true } }
        : { status: 503, json: { detail: 'Try again later.' } },
    );
  });
  await page.goto('/');
  const button = (name: string) => page.getByRole('button', { name, exact: true }).first();
  await button('Create a free account').click();
  await page.getByLabel('Name', { exact: true }).fill('Alex');
  await page.getByLabel('Email').fill(randomUUID() + '@example.org');
  await page.getByLabel('Password').fill(randomUUID());
  await button('Create account').click();
  await page.getByText('What are you planning?').waitFor();
  await page.getByRole('button', { name: /Inbox ·/ }).click();
  await button('Enable device alerts').click();
  await expect(page.getByText('Permission allowed · Disconnected')).toBeVisible();
  await expect(button('Enable device alerts')).toHaveCount(0);
  await expect(page.getByText('Use Google services for push messaging')).toBeVisible();
  await button('Retry connection').click();
  await expect(page.getByText('On for this device')).toBeVisible();
  await expect(page.getByLabel(/Show task names/)).not.toBeChecked();
  await page.getByLabel(/Show task names/).click();
  await expect(page.getByLabel(/Show task names/)).toBeChecked();
  expect(registrations).toEqual([false, true]);
  await page.reload();
  await expect(page.getByText('On for this device')).toBeVisible();
  await expect(page.getByLabel(/Show task names/)).toBeChecked();
  await button('Test notification').click();
  await expect(page.getByText(/Test sent/)).toBeVisible();
  await button('Test notification').click();
  await expect(page.getByText(/Try again later/)).toBeVisible();
  expect(calls).toBe(2);
  await expect(page.getByText('On for this device')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});
