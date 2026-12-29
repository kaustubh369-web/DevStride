import { useState, useEffect } from 'react';
import { pretty, shift, localDate, duration, type Task, type Tracker } from './api';
import { Focus, type Timer } from './Focus';
import { Journal, type Entry } from './Workspace';
import { List, eligible, type Actions } from './tasks';
import { Modal } from './Fields';
export function TrackerDay({
  tracker,
  tasks,
  actions: a,
  timer,
  entries,
}: {
  tracker: Tracker;
  tasks: Task[];
  actions: Actions;
  timer: Timer | null;
  entries: Entry[];
}) {
  const p = tracker.config,
    today = localDate(p.timezone);
  const days = Array.from(new Set(tasks.map((t) => t.day).filter((d): d is string => !!d))).sort();
  const [day, pick] = useState(days.find((d) => d >= today) || days.at(-1) || p.start);
  const [now, tick] = useState(Date.now()),
    [watch, open] = useState(false);
  useEffect(() => {
    const interval = setInterval(() => tick(Date.now()), 15000);
    return () => clearInterval(interval);
  }, []);
  const rows = tasks
    .filter((t) => t.day === day)
    .sort((a, b) => (a.starts || '').localeCompare(b.starts || ''));
  const work = rows.filter(eligible),
    done = work.filter((t) => t.status === 'done');
  const previous = days.filter((d) => d < day).at(-1),
    next = days.find((d) => d > day);
  const late = tasks.filter(
    (t) =>
      eligible(t) &&
      t.status !== 'done' &&
      t.starts &&
      Date.parse(t.starts) + t.minutes * 60000 <= now &&
      timer?.task_id !== t.id,
  );
  const missed = late.find((t) => t.day === day) || late.at(-1);
  return (
    <>
      <section className="card stack">
        <div className="between wrap">
          <div>
            <small>
              {pretty(p.start)} – {p.end ? pretty(p.end, true) : 'Ongoing'}
            </small>
            <h3>
              {done.length} of {work.length} done ·{' '}
              {duration(work.reduce((n, r) => n + r.minutes, 0))} planned
            </h3>
          </div>
          <button onClick={() => open(true)}>Stopwatch</button>
        </div>
        <div className="between date-rail">
          <button
            aria-label="Previous session day"
            disabled={!previous}
            onClick={() => previous && pick(previous)}
          >
            ‹
          </button>
          <input
            aria-label="Timetable date"
            type="date"
            value={day}
            onChange={(e) => e.target.value && pick(e.target.value)}
          />
          <button aria-label="Next session day" disabled={!next} onClick={() => next && pick(next)}>
            ›
          </button>
        </div>
        {missed && (
          <div className="time-summary">
            <div>
              <strong>
                {missed.title} · {pretty(missed.day!)}
              </strong>
              <p>Session ended. Did you finish or need more time?</p>
            </div>
            <div className="row wrap">
              <button onClick={() => a.mutate('/tasks/' + missed.id, 'PATCH', { status: 'done' })}>
                Done
              </button>
              <button onClick={() => a.open(missed)}>Shift time</button>
            </div>
          </div>
        )}
        <div className="between wrap">
          <h3>{day === today ? 'Today' : pretty(day, true)}</h3>
          <button onClick={() => a.open(undefined, day, tracker.id)}>+ Add task</button>
        </div>
        {rows.length ? (
          <List tasks={rows} actions={a} />
        ) : (
          <p>No sessions for this day. Add a task or choose another date.</p>
        )}
        {work.some((t) => t.details.items.length > 0) && (
          <small>Open a task to tick off its checklist or change its time.</small>
        )}
      </section>
      {tasks.some((t) => !t.day) && (
        <details className="card">
          <summary>Unscheduled tasks</summary>
          <List actions={a} tasks={tasks.filter((t) => !t.day)} />
        </details>
      )}
      {p.kind === 'DSA' && (
        <Journal kind="problem" tracker={tracker} entries={entries} actions={a} />
      )}
      {watch && (
        <Modal title="Track your time" close={() => open(false)}>
          <Focus timer={timer} tasks={tasks} actions={a} defaultId={tracker.id} />
        </Modal>
      )}
    </>
  );
}
