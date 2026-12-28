import { useState } from 'react';
import { Play, CalendarClock, ArrowRight, Sun } from 'lucide-react';
import { api, clock, duration, pretty, shift, type Task } from './api';
import type { Actions } from './tasks';
import { Modal } from './Fields';

export function QuickAdd({
  actions: a,
  day,
  trackerId,
  title,
  close,
  refresh,
  detail,
}: {
  actions: Actions;
  day: string;
  trackerId?: string;
  title?: string;
  close: () => void;
  refresh: () => Promise<void>;
  detail: (title: string, id: string, day: string) => void;
}) {
  const active = a.trackers.filter((t) => t.status === 'active');
  const [id, choose] = useState(
    active.find((t) => t.id === trackerId)?.id ||
      (trackerId === undefined && active.length === 1 ? active[0].id : ''),
  );
  const [name, set] = useState(title || ''),
    [preferredDate, pick] = useState(day),
    [busy, wait] = useState(false),
    [error, warn] = useState('');
  const p = active.find((t) => t.id === id)?.config;
  const date = p && preferredDate && preferredDate < p.start ? p.start : preferredDate;
  async function save() {
    wait(true);
    try {
      if (id)
        await api('/tasks', 'POST', { title: name.trim(), tracker_id: id, on: date, minutes: 30 });
      else await api('/entries', 'POST', { kind: 'capture', text: name.trim(), day: a.today });
      await refresh();
      close();
    } catch (e) {
      warn((e as Error).message);
    } finally {
      wait(false);
    }
  }
  return (
    <Modal title="Quick add" close={close}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <div className="body stack">
          <label>
            What do you need to do?
            <input
              required
              autoFocus
              maxLength={160}
              placeholder="e.g. Finish the lab report"
              value={name}
              onChange={(e) => set(e.target.value)}
            />
          </label>
          <label>
            Save to
            <select value={id} onChange={(e) => choose(e.target.value)}>
              <option value="">Quick capture · sort later</option>
              {active.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.config.name}
                </option>
              ))}
            </select>
          </label>
          {p ? (
            <>
              <div className="row wrap">
                {[a.today, shift(a.today, 1)].map((value, i) => (
                  <button
                    key={value}
                    type="button"
                    disabled={value < p.start || (!!p.end && value > p.end)}
                    aria-pressed={date === value}
                    onClick={() => pick(value)}
                  >
                    {i ? 'Tomorrow' : 'Today'}
                  </button>
                ))}
                <input
                  className="compact"
                  type="date"
                  aria-label="Task date"
                  required
                  min={p.start}
                  max={p.end || undefined}
                  value={date}
                  onChange={(e) => pick(e.target.value)}
                />
              </div>
              <small>
                Any time · 30 min by default
                {date !== preferredDate ? ' · Starts ' + pretty(date) : ''}
              </small>
              {p.end && date > p.end && (
                <small className="warning">
                  Choose a date by {pretty(p.end)} or extend your tracker.
                </small>
              )}
            </>
          ) : (
            <p>Keep this idea in Quick capture until you choose a tracker.</p>
          )}
          {error && <p role="alert">{error}</p>}
        </div>
        <footer>
          <button type="button" disabled={!id} onClick={() => detail(name, id, date)}>
            More details
          </button>
          <button className="primary" disabled={busy || !name.trim()}>
            {busy ? 'Saving…' : id ? 'Save task' : 'Save idea'}
          </button>
        </footer>
      </form>
    </Modal>
  );
}

export function CatchUp({
  task: t,
  actions: a,
  close,
}: {
  task: Task;
  actions: Actions;
  close: () => void;
}) {
  const [day, choose] = useState(a.today),
    [busy, wait] = useState(false),
    [error, warn] = useState('');
  const [slot, set] = useState<{ day: string; at: string }>();
  const p = a.trackers.find((x) => x.id === t.tracker_id)!.config;
  async function find(from: string) {
    wait(true);
    warn('');
    set(undefined);
    try {
      set(await api('/tasks/' + t.id + '/slot?start=' + from));
    } catch (e) {
      warn((e as Error).message);
    } finally {
      wait(false);
    }
  }
  const change = (data: object) => {
    void a.mutate('/tasks/' + t.id, 'PATCH', data);
    close();
  };
  return (
    <Modal title="Reschedule" close={close}>
      <div className="body stack">
        <h3>{t.title}</h3>
        <p>
          {duration(t.minutes)} · {p.name} {t.due ? ' · Due ' + pretty(t.due) : ''}
        </p>
        <div className="row wrap">
          <button disabled={busy} onClick={() => find(a.today)}>
            Next free slot
          </button>
          <button disabled={busy} onClick={() => find(shift(a.today, 1))}>
            From tomorrow
          </button>
        </div>
        <label>
          Find time on or after
          <input
            type="date"
            min={a.today}
            value={day}
            onChange={(e) => {
              set(undefined);
              choose(e.target.value);
            }}
          />
        </label>
        <button disabled={!day || busy} onClick={() => find(day)}>
          {busy ? 'Checking your schedule…' : 'Check availability'}
        </button>
        {slot && (
          <button className="primary" onClick={() => change(slot)}>
            Move to {pretty(slot.day)} · {slot.at} <ArrowRight />
          </button>
        )}
        {error && <p role="alert">{error}</p>}
        <small>
          Checks active trackers, daily limits and the next 180 days. Your deadline stays the same.
        </small>
        <div className="between">
          <button
            onClick={() => {
              close();
              a.open(t);
            }}
          >
            Edit manually
          </button>
          <button onClick={() => change({ status: 'skipped' })}>Skip session</button>
        </div>
      </div>
    </Modal>
  );
}

export function NextAction({
  rows,
  missed,
  actions: a,
}: {
  rows: Task[];
  missed: Task[];
  actions: Actions;
}) {
  const [all, show] = useState(false);
  const first = rows.find(
    (t) => t.status !== 'done' && t.status !== 'blocked' && !missed.includes(t),
  );
  const plan = a.trackers.find((v) => v.id === first?.tracker_id)?.config;
  if (!first && !missed.length) return null;
  return (
    <section className="card stack next-action">
      {first && plan && (
        <div className="between wrap">
          <div>
            <small className="eyebrow">
              Up next · {first.starts ? clock(first.starts, plan.timezone) : 'Any time'} ·{' '}
              {duration(first.minutes)}
            </small>
            <h2>{first.title}</h2>
            <small>{plan.name}</small>
          </div>
          <div className="row">
            <button className="primary" onClick={() => a.start(first.tracker_id, first.id)}>
              <Play />
              Start session
            </button>
            <button onClick={() => a.move(first)}>Move</button>
          </div>
        </div>
      )}
      {missed.length > 0 && (
        <>
          <h3 className="row warning">
            <Sun />
            Needs attention · {missed.length}
          </h3>
          {missed.slice(0, all ? undefined : 3).map((t) => (
            <div key={t.id} className="between wrap catch-row">
              <button className="plain" onClick={() => a.open(t)}>
                {t.title}
              </button>
              <small>
                {!t.day
                  ? 'Unscheduled'
                  : t.day < a.today
                    ? 'Missed ' + pretty(t.day)
                    : 'Scheduled ' + pretty(t.day)}
                {t.due ? ' · Due ' + pretty(t.due) : ''}
              </small>
              <div className="row">
                <button onClick={() => a.start(t.tracker_id, t.id)}>Start now</button>
                <button onClick={() => a.move(t)}>
                  <CalendarClock />
                  Reschedule
                </button>
              </div>
            </div>
          ))}
          {missed.length > 3 && (
            <button className="link" onClick={() => show(!all)}>
              {all ? 'Show less' : 'Review all ' + missed.length}
            </button>
          )}
        </>
      )}
    </section>
  );
}
