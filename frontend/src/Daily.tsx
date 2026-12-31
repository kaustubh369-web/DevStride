import { useState } from 'react';
import { Play, CalendarClock, ArrowRight, ChevronDown, Sun } from 'lucide-react';
import { api, clock, duration, pretty, shift, type Task } from './api';
import { ended } from './planning';
import type { Actions } from './tasks';
import { Modal } from './Fields';

export function QuickAdd({
  actions: a,
  day,
  trackerId,
  title,
  captureId,
  close,
  refresh,
  detail,
}: {
  actions: Actions;
  day: string;
  trackerId?: string;
  title?: string;
  captureId?: string;
  close: () => void;
  refresh: (destination: string) => Promise<void>;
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
        await api('/tasks', 'POST', {
          capture_id: captureId,
          title: name.trim(),
          tracker_id: id,
          on: date,
          minutes: 30,
        });
      else await api('/entries', 'POST', { kind: 'capture', text: name.trim(), day: date });
      await refresh(p?.name || 'Quick capture');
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
              <option value="">
                {captureId ? 'Choose a tracker' : 'Quick capture · sort later'}
              </option>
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
            <>
              <label>
                Planned date
                <input
                  aria-label="Idea date"
                  type="date"
                  required
                  value={date}
                  onChange={(e) => pick(e.target.value)}
                />
              </label>
              <p>
                {captureId
                  ? 'Choose where to save this task.'
                  : 'Find this in Quick capture until you assign a tracker.'}
              </p>
            </>
          )}
          {error && <p role="alert">{error}</p>}
        </div>
        <footer>
          <button type="button" disabled={!id} onClick={() => detail(name, id, date)}>
            More details
          </button>
          <button className="primary" disabled={busy || !name.trim() || (!!captureId && !id)}>
            {busy ? 'Saving…' : id || captureId ? 'Save task' : 'Save idea'}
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
          Finds free time across your active trackers{p.timetable ? ', outside overnight hours' : ''}.
          Your deadline stays the same.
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
  now,
  actions: a,
}: {
  rows: Task[];
  missed: Task[];
  now: number;
  actions: Actions;
}) {
  const [all, show] = useState(false);
  const [recover, setRecover] = useState(false);
  const movable = missed
    .filter((t) => t.status !== 'blocked' && (!t.day || t.day < a.today || ended(t, now)))
    .slice(0, 12);
  const first = rows.find(
    (t) => t.status !== 'done' && t.status !== 'blocked' && !missed.includes(t) && !ended(t, now),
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
            {first.title !== plan.name && <small>{plan.name}</small>}
          </div>
          <div className="row wrap action-buttons">
            <button
              className="primary"
              onClick={() => a.mutate('/tasks/' + first.id, 'PATCH', { status: 'done' })}
            >
              ✓ Done
            </button>
            <button onClick={() => a.start(first.tracker_id, first.id)}>
              <Play />
              Start session
            </button>
            <button onClick={() => a.move(first)}>Move</button>
          </div>
        </div>
      )}
      {missed.length > 0 && (
        <>
          <div className="between catch-summary">
            <button className="plain warning" aria-expanded={all} onClick={() => show(!all)}>
              <Sun />
              {missed.length} {missed.length === 1 ? 'needs' : 'need'} attention
              <ChevronDown size={16} />
            </button>
            {movable.length > 1 && (
              <button onClick={() => setRecover(true)}>Plan catch-up</button>
            )}
          </div>
          {(all ? missed : []).map((t) => (
            <div key={t.id} className="between wrap catch-row">
              <button className="plain" onClick={() => a.open(t)}>
                {t.title}
              </button>
              <small>
                {!t.day
                  ? 'Unscheduled'
                  : t.day < a.today
                    ? 'Missed ' + pretty(t.day)
                    : ended(t, now)
                      ? 'Ended earlier today'
                      : 'Scheduled ' + pretty(t.day)}
                {t.due ? ' · Due ' + pretty(t.due) : ''}
              </small>
              <div className="row">
                <button onClick={() => a.mutate('/tasks/' + t.id, 'PATCH', { status: 'done' })}>
                  Done
                </button>
                <button onClick={() => a.start(t.tracker_id, t.id)}>Start now</button>
                <button onClick={() => a.move(t)}>
                  <CalendarClock />
                  Reschedule
                </button>
              </div>
            </div>
          ))}
          {recover && <Recovery tasks={movable} actions={a} close={() => setRecover(false)} />}
        </>
      )}
    </section>
  );
}
type Suggestion = { id: string; title: string; day?: string; at?: string; reason?: string };
function Recovery({
  tasks,
  actions,
  close,
}: {
  tasks: Task[];
  actions: Actions;
  close: () => void;
}) {
  const [start, setStart] = useState(actions.today),
    [rows, show] = useState<Suggestion[]>([]),
    [error, warn] = useState(''),
    [busy, wait] = useState(false);
  async function request(confirm = false) {
    wait(true);
    warn('');
    try {
      const next = await api<Suggestion[]>('/recovery', 'POST', {
        start,
        tasks: tasks.map((t) => t.id),
        confirm: confirm ? rows : undefined,
      });
      if (confirm) {
        await actions.mutate('', '');
        close();
      } else show(next);
    } catch (e) {
      warn((e as Error).message);
      show([]);
    } finally {
      wait(false);
    }
  }
  return (
    <Modal title="Plan catch-up" close={close}>
      <div className="body stack">
        <p>
          Spread up to 12 missed tasks over the coming days, nearest deadline first. Each day gets
          at most two extra sessions. Classes, blocked work and deadlines stay as they are.
        </p>
        <label>
          Start looking from
          <input
            type="date"
            min={actions.today}
            value={start}
            disabled={busy}
            onChange={(e) => {
              setStart(e.target.value);
              show([]);
            }}
          />
        </label>
        {rows.map((row) => (
          <div className="line" key={row.id}>
            <b>{row.title}</b>
            <p>{row.day ? pretty(row.day) + ' · ' + row.at : row.reason}</p>
          </div>
        ))}
        {error && <p role="alert">{error}</p>}
      </div>
      <footer>
        <button disabled={busy} onClick={close}>
          Cancel
        </button>
        {rows.some((r) => r.day) ? (
          <button disabled={busy} className="primary" onClick={() => request(true)}>
            Move {rows.filter((r) => r.day).length}{' '}
            {rows.filter((r) => r.day).length === 1 ? 'task' : 'tasks'}
          </button>
        ) : (
          <button className="primary" disabled={busy || !start} onClick={() => request()}>
            Preview moves
          </button>
        )}
      </footer>
    </Modal>
  );
}
