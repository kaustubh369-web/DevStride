import { api, type Task } from './api';
import { useEffect, useState } from 'react';
import { Bell, BellRing, Check, Clock3, X } from 'lucide-react';
import type { Actions } from './tasks';

type Reminder = {
  id: string;
  task_id?: string;
  key?: string;
  state: string;
  text: string;
  send_at: string;
};
export type InboxData = {
  upcoming?: { id: string; text: string; send_at: string }[];
  unread: number;
  items: Reminder[];
};
type Device = { enabled: boolean; details: boolean; public: string };

export function useAlerts() {
  const [device, update] = useState({ enabled: false, details: false });
  const [notice, explain] = useState('');
  const [busy, wait] = useState(false);
  const supported =
    'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  useEffect(() => {
    if (supported && Notification.permission === 'granted')
      api<Device>('/push')
        .then(update)
        .catch(() => explain('Could not check device alerts.'));
  }, [supported]);

  async function change(action: 'enable' | 'disable' | 'test' | 'details') {
    if (busy) return;
    wait(true);
    explain('');
    try {
      if (action === 'test') {
        explain('Sending a test to this device…');
        await api('/push/test', 'POST');
        explain(
          'Test sent. Check your notification centre. If it was silent, allow notification sounds in your phone settings.',
        );
        return;
      }
      if (action === 'enable' && (await Notification.requestPermission()) !== 'granted')
        throw Error('Allow notifications for DevStride in your browser settings.');
      await navigator.serviceWorker.register('/sw.js');
      const worker = await navigator.serviceWorker.ready;
      const existing = await worker.pushManager.getSubscription();
      if (action === 'disable') {
        await api('/push', 'DELETE');
        update({ enabled: false, details: false });
        if (existing) await existing.unsubscribe();
        return;
      }
      // Replace a subscription left behind by another login on this browser.
      if (action === 'enable' && existing) await existing.unsubscribe();
      const state = await api<Device>('/push');
      const sub =
        (action === 'details' && existing) ||
        (await worker.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: state.public,
        }));
      const details = action === 'details' && !device.details;
      await api('/push', 'PUT', { endpoint: sub.endpoint, keys: sub.toJSON().keys, details });
      update({ enabled: true, details });
    } catch (e) {
      const message = (e as Error).message;
      explain(
        (/permission denied|registration failed/i.test(message)
          ? 'Open DevStride in a regular browser window and allow notifications in your device settings.'
          : message) + ' Your in-app inbox still works.',
      );
      if (Notification.permission === 'granted')
        await api<Device>('/push')
          .then(update)
          .catch(() => {});
    } finally {
      wait(false);
    }
  }
  return { ...device, supported, notice, busy, change };
}

export function Inbox({
  data,
  actions: a,
  alerts,
  tasks,
  reminders,
}: {
  data: InboxData;
  actions: Actions;
  alerts: ReturnType<typeof useAlerts>;
  tasks: Task[];
  reminders: boolean;
}) {
  const params = new URLSearchParams(location.hash.slice(1));
  const target = data.items.find((n) => n.id === params.get('notice'));
  const items = target ? [target, ...data.items.filter((n) => n !== target)] : data.items;
  useEffect(() => {
    // A notification link can select an editor. Only the Save button changes data.
    if (!target || !new URLSearchParams(location.hash.slice(1)).has('edit')) return;
    const task = tasks.find((t) => t.id === target.task_id);
    window.history.replaceState(null, '', '/#page=Inbox&notice=' + target.id);
    if (task && !['done', 'skipped', 'archived'].includes(task.status)) a.move(task);
  }, [target, tasks, a]);

  return (
    <section className="stack">
      <div className="card stack">
        <div className="between wrap">
          <h3 className="row">
            <BellRing />
            Device alerts
          </h3>
          <small>{alerts.enabled ? 'On for this device' : 'Off'}</small>
        </div>
        {alerts.supported ? (
          <>
            <p>
              {alerts.enabled
                ? 'Unanswered sessions get up to two follow-ups, 15 minutes apart. Read or dismiss the reminder here to stop them.'
                : 'Get reminders even when DevStride is closed. Signing out turns them off on this device.'}
            </p>
            {!reminders && (
              <small>
                Timetable reminders are off. Turn them on in Settings to receive scheduled alerts.
              </small>
            )}
            <div className="row wrap">
              {alerts.enabled && (
                <button
                  className="primary"
                  disabled={alerts.busy}
                  onClick={() => alerts.change('test')}
                >
                  Test notification
                </button>
              )}
              <button
                className={alerts.enabled ? '' : 'primary'}
                disabled={alerts.busy}
                onClick={() => alerts.change(alerts.enabled ? 'disable' : 'enable')}
              >
                {alerts.enabled ? 'Turn off device alerts' : 'Enable device alerts'}
              </button>
            </div>
            {alerts.enabled && (
              <label className="row">
                <input
                  type="checkbox"
                  disabled={alerts.busy}
                  checked={alerts.details}
                  onChange={() => alerts.change('details')}
                />
                Show task names and times on my lock screen
              </label>
            )}
            <small>Sound and visibility depend on your phone settings.</small>
          </>
        ) : (
          <small>
            Use a browser that supports push notifications. On iPhone, add DevStride to your Home
            Screen in Safari and open it there.
          </small>
        )}
        {alerts.notice && <p role="status">{alerts.notice}</p>}
      </div>
      <div className="card stack">
        <h3 className="row">
          <Bell />
          {data.unread} unread
        </h3>
        {params.has('retry') && (
          <p role="alert">Couldn’t apply that action. Check your timer or try again here.</p>
        )}
        {!!data.upcoming?.length && (
          <details open={!target}>
            <summary>Next reminders</summary>
            {data.upcoming.map((item) => (
              <div className="between wrap line" key={item.id}>
                <b>{item.text}</b>
                <small>{new Date(item.send_at).toLocaleString()}</small>
              </div>
            ))}
          </details>
        )}
        {!items.length && <div className="empty">Your inbox is clear.</div>}
        {items.map((n) => {
          const task = tasks.find((t) => t.id === n.task_id);
          const available =
            task && !task.details.event && ['todo', 'doing', 'blocked'].includes(task.status);
          const change = (state: string) =>
            a.mutate('/inbox/' + n.id, 'PATCH', { state, minutes: 15 });
          return (
            <div className="between line wrap" key={n.id}>
              <div>
                <b>{n.text}</b>
                <small>{new Date(n.send_at).toLocaleString()}</small>
              </div>
              <div className="row wrap">
                {available && (
                  <>
                    <button onClick={() => a.start(task.tracker_id, task.id)}>Start</button>
                    <button onClick={() => a.move(task)}>Reschedule</button>
                    {n.key?.startsWith('finish:') && (
                      <button
                        onClick={() => a.mutate('/tasks/' + task.id, 'PATCH', { status: 'done' })}
                      >
                        Done
                      </button>
                    )}
                  </>
                )}
                <button onClick={() => change('snoozed')}>
                  <Clock3 /> Snooze 15 min
                </button>
                {n.state === 'sent' && (
                  <button onClick={() => change('read')}>
                    <Check />
                    Read
                  </button>
                )}
                <button className="icon" aria-label="Dismiss" onClick={() => change('dismissed')}>
                  <X />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
