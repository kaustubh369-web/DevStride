import { useState } from 'react';
import { duration, pretty, shift, type Tracker, type Task } from './api';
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
          chart covers {pretty(start)} – {pretty(end)}.
        </small>
        {(rows.length > 0 || history.length > 0) && (
          <Trend tasks={rows} logs={history} start={start} end={end} />
        )}
        <p>
          {duration(sum(pending))} remaining ·{' '}
          {pending.filter((t) => t.due && t.due < a.today).length} overdue ·{' '}
          {pending.filter((t) => (t.details.confidence || 5) <= 2).length} with confidence below 3/5
        </p>
      </section>
      {pending.some((t) => t.day && t.day < a.today) && (
        <section className="card stack">
          <h3>Reschedule missed work</h3>
          {pending
            .filter((t) => t.day && t.day < a.today)
            .slice(0, 3)
            .map((t) => (
              <button key={t.id} onClick={() => a.move(t)}>
                Move · {t.title}
              </button>
            ))}
        </section>
      )}
      <section className="card between wrap">
        <div>
          <h3>Next seven days</h3>
          <small>
            {duration(
              sum(
                tasks.filter(
                  (t) =>
                    eligible(t) &&
                    t.day &&
                    t.day > a.today &&
                    t.day <= shift(a.today, 7) &&
                    t.status !== 'done',
                ),
              ),
            )}{' '}
            still planned
          </small>
        </div>
        <button onClick={() => a.open(undefined, shift(a.today, 1), tracker?.id)}>
          Plan tomorrow
        </button>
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
