import { api } from './api';
import { useEffect, useState } from 'react';
import { Bell, Check, Clock3, X } from 'lucide-react';
import type { Actions } from './tasks';
export type InboxData = {
  upcoming?: { id: string; text: string; send_at: string }[];
  unread: number;
  items: {
    id: string;
    task_id?: string;
    key?: string;
    state: string;
    text: string;
    send_at: string;
  }[];
};
export function useAlerts() {
  const [enabled, set] = useState(false),
    [notice, explain] = useState(''),
    [busy, wait] = useState(false);
  const supported =
    'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  useEffect(() => {
    if (supported && Notification.permission === 'granted')
      api<{ enabled: boolean }>('/push')
        .then((s) => set(s.enabled))
        .catch(() => explain('Could not check device alerts.'));
  }, []);
  async function toggle() {
    wait(true);
    explain('');
    try {
      if (!enabled && (await Notification.requestPermission()) !== 'granted')
        throw Error('Allow notifications in this browser to receive alerts.');
      await navigator.serviceWorker.register('/sw.js');
      const worker = await navigator.serviceWorker.ready;
      const existing = await worker.pushManager.getSubscription();
      if (enabled) {
        await api('/push', 'DELETE');
        if (existing) await existing.unsubscribe();
        set(false);
      } else {
        const state = await api<{ public: string }>('/push');
        const sub =
          existing ||
          (await worker.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: state.public,
          }));
        await api('/push', 'PUT', { endpoint: sub.endpoint, keys: sub.toJSON().keys });
        set(true);
      }
    } catch (e) {
      explain((e as Error).message + ' Your in-app inbox still works.');
    } finally {
      wait(false);
    }
  }
  return { enabled, supported, notice, busy, toggle };
}
export function Inbox({
  data,
  actions: a,
  alerts,
  tasks,
}: {
  data: InboxData;
  tasks: import('./api').Task[];
  actions: Actions;
  alerts: ReturnType<typeof useAlerts>;
}) {
  return (
    <section className="card stack">
      <h3 className="row">
        <Bell />
        {data.unread} unread
      </h3>
      <p>
        Get a private device alert when a reminder arrives. Your browser’s push service delivers it.
        Alerts can be delayed while the free server sleeps. Signing out disconnects this device.
      </p>
      {alerts.supported ? (
        <button disabled={alerts.busy} className="self-start" onClick={alerts.toggle}>
          {alerts.enabled ? 'Turn off device alerts' : 'Enable device alerts'}
        </button>
      ) : (
        <small>Use the in-app inbox on this device.</small>
      )}
      {alerts.notice && <p role="status">{alerts.notice}</p>}
      {!!data.upcoming?.length && (
        <details open>
          <summary>Next reminders</summary>
          {data.upcoming.map((item) => (
            <div className="between wrap line" key={item.id}>
              <b>{item.text}</b>
              <small>{new Date(item.send_at).toLocaleString()}</small>
            </div>
          ))}
        </details>
      )}
      {!data.items.length && <div className="empty">Your inbox is clear.</div>}
      {data.items.map((n) => (
        <div className="between line wrap" key={n.id}>
          <div>
            <b>{n.text}</b>
            <small>{new Date(n.send_at).toLocaleString()}</small>
          </div>
          <div className="row wrap">
            {n.key?.startsWith('finish:') &&
              tasks.some((t) => t.id === n.task_id && t.status !== 'done') && (
                <>
                  <button
                    onClick={() => a.mutate('/tasks/' + n.task_id, 'PATCH', { status: 'done' })}
                  >
                    Done
                  </button>
                  <button onClick={() => a.move(tasks.find((t) => t.id === n.task_id)!)}>
                    Shift time
                  </button>
                </>
              )}
            {n.state === 'sent' && (
              <button onClick={() => a.mutate('/inbox/' + n.id, 'PATCH', { state: 'read' })}>
                <Check />
                Read
              </button>
            )}
            <button
              onClick={() => a.mutate('/inbox/' + n.id, 'PATCH', { state: 'snoozed', minutes: 15 })}
            >
              <Clock3 />
              15 min
            </button>
            <button
              className="icon"
              aria-label="Dismiss"
              onClick={() => a.mutate('/inbox/' + n.id, 'PATCH', { state: 'dismissed' })}
            >
              <X />
            </button>
          </div>
        </div>
      ))}
    </section>
  );
}
