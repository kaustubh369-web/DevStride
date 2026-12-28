import { useState } from 'react';
import { duration, pretty, shift, type Tracker, type Task } from './api';
import { eligible, List, percent, type Actions } from './tasks';
import { TimeEntry } from './TimeEntry';
import { Journal, type Entry } from './Workspace';
import type { Log } from './Focus';
export const sum = (rows: { minutes: number }[]) => rows.reduce((n, r) => n + r.minutes, 0);
export function Trend({ logs, tasks, end }: { logs: Log[]; tasks: Task[]; end: string }) {
  const days = Array.from({ length: 7 }, (_, i) => shift(end, i - 6)).map((day) => ({
    day,
    planned: sum(tasks.filter((t) => t.day === day && eligible(t))),
    actual: sum(logs.filter((l) => l.day === day)),
  }));
  const max = Math.max(1, ...days.flatMap((d) => [d.planned, d.actual]));
  return (
    <div className="stack">
      <div className="between">
        <h3>Last seven days</h3>
        <small className="row">
          <i className="planned" />
          Planned
          <i className="actual" />
          Focused
        </small>
      </div>
      <div className="chart" role="list">
        {days.map((d) => (
          <div
            role="listitem"
            key={d.day}
            aria-label={d.day + ' planned ' + d.planned + ' focused ' + d.actual + ' minutes'}
            title={duration(d.actual) + ' of ' + duration(d.planned)}
          >
            <div>
              <span className="planned" style={{ height: (100 * d.planned) / max + '%' }} />
              <span className="actual" style={{ height: (100 * d.actual) / max + '%' }} />
            </div>
            <small>{pretty(d.day)}</small>
          </div>
        ))}
      </div>
    </div>
  );
}
export function Analytics({
  tasks,
  logs,
  entries,
  actions: a,
  tracker,
}: {
  tasks: Task[];
  logs: Log[];
  entries: Entry[];
  actions: Actions;
  tracker?: Tracker;
}) {
  const [edit, set] = useState<Log | null>();
  const [start, from] = useState(shift(a.today, -6)),
    [end, to] = useState(a.today);
  const within = (d: string) => d >= start && d <= end;
  const rows = tasks.filter((t) => eligible(t) && within(t.day || t.due || '')),
    history = logs.filter((l) => within(l.day)),
    planned = sum(rows.filter((t) => t.day)),
    actual = sum(history);
  const pending = rows.filter((t) => t.status !== 'done');
  return (
    <>
      <section className="card stack">
        <div className="between wrap">
          <div className="row wrap">
            {[7, 30, 90].map((n) => (
              <button
                key={n}
                aria-pressed={start === shift(a.today, 1 - n) && end === a.today}
                onClick={() => {
                  from(shift(a.today, 1 - n));
                  to(a.today);
                }}
              >
                {n} days
              </button>
            ))}
          </div>
          <button onClick={() => set(null)} disabled={!a.trackers.length}>
            Log focus time
          </button>
        </div>
        {edit !== undefined && (
          <TimeEntry
            actions={a}
            tracker={tracker}
            log={edit ?? undefined}
            close={() => set(undefined)}
          />
        )}
        <div className="fields">
          <label>
            From
            <input
              type="date"
              max={end}
              value={start}
              onChange={(e) => e.target.value && from(e.target.value)}
            />
          </label>
          <label>
            Through
            <input
              type="date"
              min={start}
              value={end}
              onChange={(e) => e.target.value && to(e.target.value)}
            />
          </label>
        </div>
        <div className="stats">
          {[
            ['Completion', rows.length ? percent(rows) + '%' : 'No planned work'],
            ['Focus logged', actual ? duration(actual) : 'No time logged'],
            ['Current plan', duration(planned)],
            ['Tasks done', rows.length - pending.length + ' / ' + rows.length],
            [
              'Time logged vs plan',
              planned && actual ? Math.round((actual / planned) * 100) + '%' : '—',
            ],
          ].map(([k, v]) => (
            <div key={k}>
              <small>{k}</small>
              <h2>{v}</h2>
            </div>
          ))}
        </div>
        <small>
          Completion includes weighted checklist items. Finishing a task never adds focus time. The
          chart shows seven days ending {pretty(end)}.
        </small>
        {(rows.length > 0 || history.length > 0) && <Trend tasks={rows} logs={history} end={end} />}
        <p>
          {duration(sum(pending))} remaining ·{' '}
          {pending.filter((t) => t.due && t.due < a.today).length} overdue ·{' '}
          {pending.filter((t) => (t.details.confidence || 5) <= 2).length} with confidence below 3/5
        </p>
      </section>
      <Journal kind="review" actions={a} entries={entries} tracker={tracker} />
      <section className="card stack">
        <h3>Focus history</h3>
        {!history.length && <p>No focus logs for these dates.</p>}
        {history.map((l) => (
          <div className="between" key={l.id}>
            <span>
              {l.day} · {duration(l.minutes)} · {l.spans?.length ? 'Timer' : 'Manual'} ·{' '}
              {a.trackers.find((t) => t.id === l.tracker_id)?.config.name}
            </span>
            <button
              onClick={() => {
                set(l);
              }}
            >
              Correct
            </button>
          </div>
        ))}
      </section>
      <section className="card">
        <h3>Incomplete work</h3>
        {pending.length ? (
          <List actions={a} tasks={pending} dates />
        ) : (
          <p>No unfinished tasks in this period.</p>
        )}
      </section>
    </>
  );
}
