import { Bell, Check, Clock3, X } from 'lucide-react';
import type { Actions } from './tasks';
export type InboxData = {
  upcoming?: { id: string; text: string; send_at: string }[];
  unread: number;
  items: { id: string; state: string; text: string; send_at: string }[];
};
export function Inbox({ data, actions: a }: { data: InboxData; actions: Actions }) {
  return (
    <section className="card stack">
      <h3 className="row">
        <Bell />
        {data.unread} unread
      </h3>
      <p>
        In-app reminders refresh every 30 seconds while you’re online. Browser push is off. Check
        Settings for quiet hours.
      </p>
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
