import { useState } from 'react';
import { duration, pretty, range, shift, type Tracker, type Task } from './api';
import { eligible, List, percent, type Actions } from './tasks';
import { TimeEntry } from './TimeEntry';
import { Journal, type Entry } from './Workspace';
import type { Log } from './Focus';
export const sum = (rows: { minutes: number }[]) => rows.reduce((n, r) => n + r.minutes, 0);
import { dayCount } from './quickPlans';
export function periods(start: string, end: string) {
  const count = dayCount(start, end);
  if (!Number.isFinite(count) || count < 1) return [];
  const size = count <= 7 ? 1 : 7 * Math.ceil(count / 91);
  return Array.from({ length: Math.ceil(count / size) }, (_, i) => ({
    day: shift(start, i * size),
    through: shift(start, Math.min(count, (i + 1) * size) - 1),
  }));
}
export function Trend({
  logs,
  tasks,
  end,
  start = shift(end, -6),
}: {
  logs: Log[];
  tasks: Task[];
  end: string;
  start?: string;
}) {
  const days = periods(start, end).map(({ day, through }) => {
    const inside = (d?: string | null) => !!d && d >= day && d <= through;
    const work = tasks.filter((t) => inside(t.day) && eligible(t));
    return {
      day,
      through,
      planned: sum(work),
      actual: sum(logs.filter((l) => inside(l.day))),
      count: work.length,
      done: work.filter((t) => t.status === 'done').length,
    };
  });
  const max = Math.max(1, ...days.flatMap((d) => [d.planned, d.actual]));
  return (
    <div className="stack">
      <div className="between">
        <h3>
          {dayCount(start, end) <= 7
            ? 'Daily'
            : dayCount(start, end) <= 91
              ? 'Weekly'
              : 'Multi-week'}{' '}
          totals
        </h3>
        <small className="row">
          <i className="planned" />
          Planned
          <i className="actual" />
          Focused
        </small>
      </div>
      <div className="chart" role="list" aria-label="Time by period">
        {days.map((d) => (
          <div
            role="listitem"
            key={d.day}
            aria-label={
              d.day +
              ' through ' +
              d.through +
              ' ' +
              d.done +
              ' of ' +
              d.count +
              ' done, planned ' +
              d.planned +
              ' focused ' +
              d.actual +
              ' minutes'
            }
            title={duration(d.actual) + ' of ' + duration(d.planned)}
          >
            <div>
              <span className="planned" style={{ height: (100 * d.planned) / max + '%' }} />
              <span className="actual" style={{ height: (100 * d.actual) / max + '%' }} />
            </div>
            <small>{pretty(d.day)}</small>
            <br />
            <small>
              {d.done}/{d.count}
            </small>
          </div>
        ))}
      </div>
      <small>Each bar starts on the date shown. Counts show completed / scheduled sessions.</small>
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
  const monday = shift(a.today, -((new Date(a.today).getUTCDay() + 6) % 7));
  const [offset, week] = useState(0);
  const [selection, choose] = useState('all');
  const start = shift(monday, offset * 7),
    end = shift(start, 6);
  const dates = Array.from({ length: 7 }, (_, i) => shift(start, i));
  const rows = tasks.filter((t) => eligible(t) && t.day && t.day >= start && t.day <= end);
  const history = logs.filter((l) => l.day >= start && l.day <= end);
  const completed = rows.filter((t) => t.status === 'done');
  const open = rows.filter((t) => t.status !== 'done');
  const progress = rows.length ? Math.round((completed.length * 100) / rows.length) : 0;
  const due = rows.filter((t) => t.day! <= a.today);
  const bars = dates.map((date) => {
    const planned = rows.filter((t) => t.day === date);
    return {
      date,
      planned: sum(planned),
      completed: sum(planned.filter((t) => t.status === 'done')),
      logged: sum(history.filter((l) => l.day === date)),
    };
  });
  const maximum = Math.max(1, ...bars.flatMap((d) => [d.planned, d.logged]));
  const selected = bars.find((d) => d.date === selection);
  const subset = selected
    ? rows.filter((t) => t.day === selection)
    : selection === 'open'
      ? open
      : selection === 'done'
        ? completed
        : rows;
  const previous = sum(logs.filter((l) => l.day >= shift(start, -7) && l.day < start));
  const delta = sum(history) - previous;
  const move = (n: number) => {
    week(n);
    choose('all');
  };
  return (
    <>
      <section className="card stack weekly">
        <div className="between wrap">
          <div>
            <small>
              {offset === 0 ? 'This week' : offset === -1 ? 'Last week' : 'Weekly report'}
            </small>
            <h2>
              {range(start, end)}
            </h2>
          </div>
          <div className="row">
            <button aria-label="Previous week" onClick={() => move(offset - 1)}>
              ‹
            </button>
            <button onClick={() => move(0)}>This week</button>
            <button aria-label="Next week" onClick={() => move(offset + 1)}>
              ›
            </button>
          </div>
        </div>
        <div className="report-grid">
          <div className="report-split stack">
            <button
              className="donut"
              aria-label={'Show all sessions · ' + progress + '% complete'}
              onClick={() => choose('all')}
              style={{ background: 'conic-gradient(var(--mint) ' + progress + '%,var(--line) 0)' }}
            >
              <span>
                <b>{rows.length ? progress + '%' : '—'}</b>
                <small>{rows.length ? 'completed' : 'No sessions'}</small>
              </span>
            </button>
            {due.length > 0 && due.length < rows.length && (
              <p>
                <strong>
                  {due.filter((t) => t.status === 'done').length} of {due.length}
                </strong>{' '}
                done so far
              </p>
            )}
            <div className="row wrap">
              <button aria-pressed={selection === 'done'} onClick={() => choose('done')}>
                Done {completed.length}
              </button>
              <button aria-pressed={selection === 'open'} onClick={() => choose('open')}>
                Open {open.length}
              </button>
            </div>
          </div>
          <div className="stack">
            <div className="between wrap">
              <strong>Time by day</strong>
              <small>Tap a day to see details</small>
            </div>
            <div className="week-bars">
              {bars.map((d, i) => (
                <button
                  key={d.date}
                  aria-pressed={selection === d.date}
                  aria-label={
                    pretty(d.date, true) +
                    ' · ' +
                    d.completed +
                    ' minutes of completed sessions · ' +
                    d.logged +
                    ' minutes logged'
                  }
                  onClick={() => choose(selection === d.date ? 'all' : d.date)}
                >
                  <span className="columns">
                    <span
                      className="week-plan"
                      style={{ height: (100 * d.planned) / maximum + '%' }}
                    >
                      <i
                        style={{ height: d.planned ? (100 * d.completed) / d.planned + '%' : '0%' }}
                      />
                    </span>
                    <span
                      className="week-focus"
                      style={{ height: (100 * d.logged) / maximum + '%' }}
                    />
                  </span>
                  <span>{['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][i]}</span>
                </button>
              ))}
            </div>
            <div className="row wrap key-colors">
              <small>Planned</small>
              <small>Done</small>
              <small>Logged</small>
            </div>
            <p aria-live="polite">
              {selected ? pretty(selected.date, true) : 'Week'} ·{' '}
              {duration(selected?.planned ?? sum(rows))} planned ·{' '}
              {duration(selected?.completed ?? sum(completed))} completed ·{' '}
              {duration(selected?.logged ?? sum(history))} logged
            </p>
          </div>
        </div>
        <div className="time-summary">
          <strong>{duration(sum(history))} logged this period</strong>
          <span>
            {delta === 0
              ? 'Same as the previous week'
              : duration(Math.abs(delta)) +
                (delta > 0 ? ' more' : ' less') +
                ' than the previous week'}
          </span>
        </div>
        <small>
          Done counts finished sessions at their planned length. Logged time comes from your
          stopwatch and manual entries. Skipped tasks and all-day events are excluded.
        </small>
        {rows.length === 0 && history.length === 0 && (
          <p>No activity planned for these dates. Pick another week or add a session.</p>
        )}
      </section>
      <section className="card stack">
        <div className="between wrap">
          <h3>
            {selected
              ? pretty(selected.date, true)
              : selection === 'open'
                ? 'Open tasks'
                : selection === 'done'
                  ? 'Completed tasks'
                  : 'Weekly sessions'}{' '}
            · {subset.length}
          </h3>
          {selection !== 'all' && <button onClick={() => choose('all')}>Show week</button>}
        </div>
        {subset.length ? <List tasks={subset} actions={a} dates /> : <p>No matching sessions.</p>}
      </section>
      <section className="card stack">
        <div className="between wrap">
          <h3>Focus history</h3>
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
        {!history.length && <small>No focus time logged.</small>}
        {history.map((l) => (
          <div className="between" key={l.id}>
            <span>
              {pretty(l.day)} · {duration(l.minutes)} ·{' '}
              {a.trackers.find((t) => t.id === l.tracker_id)?.config.name}
            </span>
            <button onClick={() => set(l)}>Correct</button>
          </div>
        ))}
      </section>
    </>
  );
}
