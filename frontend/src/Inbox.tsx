import { useEffect, useRef, useState } from 'react';
import { Bell, Check, Clock3, X } from 'lucide-react';
import type { Actions } from './tasks';
export type InboxData = {
  upcoming?: { id: string; text: string; send_at: string }[];
  unread: number;
  items: { id: string; state: string; text: string; send_at: string }[];
};
// Per-tab opt-in only. Never put names or task content on a device lock screen.
export function useAlerts(data: InboxData) {
  const [enabled, set] = useState(false);
  const [notice, explain] = useState('');
  const seen = useRef(new Set<string>());
  useEffect(() => {
    const unread = data.items.filter((n) => n.state === 'sent').map((n) => n.id);
    if (enabled && unread.some((id) => !seen.current.has(id))) {
      try {
        new Notification('DevStride', {
          body: 'You have a new reminder. Open your inbox.',
          tag: 'devstride',
        });
      } catch {
        explain('Use the in-app inbox on this browser.');
        set(false);
      }
    }
    seen.current = new Set(unread);
  }, [enabled, data]);
  const toggle = async () => {
    if (enabled) {
      set(false);
      return;
    }
    try {
      if ((await Notification.requestPermission()) === 'granted') {
        set(true);
        explain('');
        return;
      }
    } catch {}
    explain('Notifications unavailable. Reminders still appear in your inbox.');
  };
  return { enabled, notice, toggle };
}
export function Inbox({
  data,
  actions: a,
  alerts,
}: {
  data: InboxData;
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
        Reminders refresh every 30 seconds while this tab is visible. Optional browser alerts last
        until reload. Use Settings for quiet hours.
      </p>
      {'Notification' in window && (
        <button className="self-start" onClick={alerts.toggle}>
          {alerts.enabled ? 'Turn off browser alerts' : 'Enable alerts for this visit'}
        </button>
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
          <div className="row">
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
