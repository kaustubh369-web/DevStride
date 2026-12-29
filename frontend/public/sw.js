// A new worker can serve the recovery page without closing an older tab.
self.addEventListener('install', (event) => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

// Render can return an HTML gateway error before any React code loads.
// Keep this page self-contained. Never cache an account page or replay a write.
function recoveryPage(offline = false) {
  const html = `<!doctype html>
<html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>DevStride · Reconnecting</title>
<style>
  *{box-sizing:border-box}body{margin:0;color:#f3f7ff;background:radial-gradient(ellipse at top,#142e5b,#090f1c 65%);min-height:100vh;padding:10vh 16px;font:16px/1.55 system-ui}
  main{max-width:460px;margin:auto;padding:clamp(22px,5vw,36px);background:#111a2b;border:1px solid #2e4262;border-radius:22px}
  strong{color:#91c3ff;font-size:20px}h1{font-size:26px;line-height:1.2;margin-bottom:10px}
  p,small{color:#b5c6e0}a{display:block;background:#325ed4;padding:12px;color:white;text-align:center;text-decoration:none;border-radius:10px;font-weight:600}
  details{border-top:1px solid #334463;margin-top:24px;padding-top:18px}summary,label{cursor:pointer;padding:8px 0}summary{color:#96c4ff}
  label{display:flex;gap:10px;align-items:center}input{width:20px;height:20px;accent-color:#6ae3be}input:checked+span{text-decoration:line-through;color:#9cb0cd}
  progress{width:100%;accent-color:#6ae3be}output{display:block;margin:8px 0}
</style>
<main>
  <strong>DevStride</strong>
  <h1>${offline ? 'DevStride is offline' : 'Reconnecting to your workspace'}</h1>
  <p role="status">${offline ? 'Check your internet connection.' : 'The server is temporarily unavailable.'} We'll check again for about a minute.</p>
  <a href="/">Try again</a>
  <details>
    <summary>Try a sample plan</summary>
    <small>Exam prep · These checkmarks reset when you leave.</small>
    <label><input type="checkbox"><span>Review light and waves</span></label>
    <label><input type="checkbox"><span>Practise calculus</span></label>
    <label><input type="checkbox"><span>Complete a mock paper</span></label>
    <output>0 of 3 lessons done</output>
    <progress value="0" max="3" aria-label="Sample progress"></progress>
  </details>
</main>
<script>
  const sample = document.querySelector('details');
  const message = document.querySelector('[role=status]');
  sample.onchange = () => {
    const done = sample.querySelectorAll(':checked').length;
    sample.querySelector('output').textContent = done + ' of 3 lessons done';
    sample.querySelector('progress').value = done;
  };
  // Only check while this page is open. Never poll in the background indefinitely.
  const deadline = Date.now() + 75000;
  async function reconnect() {
    for (const delay of [3000, 7000, 12000, 18000, 20000]) {
      await new Promise(resolve => setTimeout(resolve, delay));
      const remaining = deadline - Date.now();
      if (remaining <= 0) break;
      try {
        const response = await fetch('/api/health', {
          credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(remaining)
        });
        if (!response.ok || (await response.json()).status !== 'ok') continue;
        // Guard against a loop if the API recovers before the homepage.
        try {
          const last = Number(sessionStorage.getItem('devstride-retry') || 0);
          if (!sample.open && Date.now() - last > 120000) {
            sessionStorage.setItem('devstride-retry', String(Date.now()));
            location.reload();
            return;
          }
        } catch {} // When storage is unavailable, offer a manual return.
        document.querySelector('h1').textContent = 'Your workspace is ready';
        document.querySelector('a').textContent = 'Open DevStride';
        message.textContent = 'The connection is back. Open DevStride when you are ready.';
        return;
      } catch {}
    }
    message.textContent = 'Still unable to connect. Check your connection and try again in a few minutes.';
  }
  reconnect();
</script></html>`;
  return new Response(html, {
    status: 503,
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (
    event.request.mode !== 'navigate' ||
    url.origin !== self.location.origin ||
    url.pathname !== '/' ||
    event.request.method !== 'GET'
  )
    return;
  event.respondWith(
    fetch(event.request)
      .then((response) => ([502, 503, 504].includes(response.status) ? recoveryPage() : response))
      .catch(() => recoveryPage(true)),
  );
});
self.addEventListener('push', (event) => {
  event.waitUntil(
    self.registration.showNotification('DevStride', {
      body: 'A reminder is ready. Open your inbox.',
      icon: '/icon-192.png',
      tag: 'devstride',
    }),
  );
});
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(self.clients.openWindow('/#page=Inbox'));
});
