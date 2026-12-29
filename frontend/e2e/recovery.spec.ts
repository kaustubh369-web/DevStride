import { test, expect } from '@playwright/test';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { once } from 'node:events';

// A real worker and a disposable origin let us simulate Render errors without
// interrupting the live app, signing in, or mocking service worker internals.
test('recover a returning visitor after a gateway error without intercepting API requests', async ({
  page,
}) => {
  let status = 200;
  let healthy = false;
  const worker = readFileSync('public/sw.js');
  const server = createServer((request, response) => {
    if (request.url === '/sw.js') {
      response.writeHead(200, { 'Content-Type': 'application/javascript' }).end(worker);
    } else if (request.url === '/api/health') {
      response.writeHead(healthy ? 200 : 502).end(healthy ? '{"status":"ok"}' : 'Bad Gateway');
    } else if (request.url === '/') {
      response.writeHead(status, { 'Content-Type': 'text/html', 'Cache-Control': 'no-store' });
      response.end(status === 200 ? '<h1>Online</h1>' : 'Bad Gateway');
    } else {
      response.writeHead(502).end('Upstream error');
    }
  });
  server.listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const address = server.address();
    if (!address || typeof address === 'string') throw Error('Missing test port');
    const home = 'http://127.0.0.1:' + address.port + '/';
    await page.goto(home);
    await page.evaluate(async () => {
      await navigator.serviceWorker.register('/sw.js');
      await navigator.serviceWorker.ready;
    });
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    await page.setViewportSize({ width: 360, height: 780 });
    status = 502;
    expect((await page.reload())?.status()).toBe(503);
    await expect(page.getByRole('heading')).toContainText('Reconnecting');
    await page.getByText('Try a sample plan').click();
    await page.getByLabel('Practise calculus').check();
    await expect(page.locator('output')).toHaveText('1 of 3 lessons done');
    expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBe(true);
    expect(await page.evaluate(async () => (await fetch('/api/me')).text())).toBe('Upstream error');
    healthy = true;
    await expect(page.getByRole('link', { name: 'Open DevStride' })).toBeVisible({
      timeout: 14000,
    });
    await expect(page.getByLabel('Practise calculus')).toBeChecked();
    status = 504;
    await page.goto(home);
    await expect(page.getByRole('heading')).toContainText('Reconnecting');
    status = 200;
    await expect(page.getByRole('heading')).toHaveText('Online', { timeout: 12000 });
    status = 503;
    await page.goto(home);
    await expect(page.getByRole('link', { name: 'Open DevStride' })).toBeVisible({
      timeout: 12000,
    });
    status = 200;
    await page.getByRole('link').click();
    await expect(page.getByRole('heading')).toHaveText('Online');
  } finally {
    server.close();
    server.closeAllConnections();
  }
});
