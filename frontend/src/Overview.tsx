import { useState } from 'react';
import { type Task, type Tracker, localDate, shift, pretty } from './api';
import type { Entry } from './Workspace';
import { type Actions, eligible, percent } from './tasks';
import { dayCount } from './quickPlans';
export function Snapshot({
  tracker,
  tasks,
  actions,
  entries,
}: {
  tracker: Tracker;
  tasks: Task[];
  actions: Actions;
  entries: Entry[];
}) {
  const p = tracker.config,
    today = localDate(p.timezone),
    work = tasks.filter(eligible);
  if (p.kind === 'DSA') {
    const problems = entries.filter((e) => e.tracker_id === tracker.id && e.kind === 'problem');
    const solved = problems.filter((e) => ['independent', 'assisted'].includes(e.data.result));
    const revisit = problems.filter((e) => e.data.revisit && e.data.revisit <= today);
    return (
      <section className="card stack">
        <div className="between wrap">
          <strong>
            {solved.length} / {p.goal} problems solved
          </strong>
          <small>{new Set(problems.map((e) => e.data.topic).filter(Boolean)).size} topics</small>
        </div>
        <progress aria-label="Problems solved" max={p.goal} value={solved.length} />
        <b>Revisit today · {revisit.length}</b>
        {revisit.slice(0, 5).map((e) => (
          <button
            key={e.id}
            onClick={() =>
              actions.open(undefined, today, tracker.id, ('Review ' + e.data.problem).slice(0, 160))
            }
          >
            {e.data.problem} · Add review
          </button>
        ))}
        <small>Use the DSA tab to log solutions and set revisit dates.</small>
      </section>
    );
  }
  if (p.kind === 'Learning') {
    const remaining = work.filter((t) => t.status !== 'done');
    return (
      <section className="card stack">
        <b>
          {work.length - remaining.length} of {work.length} topics learned
        </b>
        <progress max={100} aria-label="Course progress" value={percent(work) || 0} />
        {remaining[0] && (
          <button onClick={() => actions.open(remaining[0])}>
            Continue · {remaining[0].title}
          </button>
        )}
      </section>
    );
  }
  if (p.kind === 'Exam')
    return (
      <div className="cards">
        {tasks
          .filter((t) => t.details.event && t.day && t.day >= today)
          .sort((a, b) => a.day!.localeCompare(b.day!))
          .map((t) => {
            const rows = work.filter((x) => x.details.category === t.details.category);
            const days = dayCount(today, t.day!) - 1;
            return (
              <section className="card stack" key={t.id}>
                <small>
                  {pretty(t.day!)} ·{' '}
                  {days ? (days === 1 ? 'Tomorrow' : days + ' days left') : 'Today'}
                </small>
                <strong>{t.title}</strong>
                <progress aria-label={t.title} max={100} value={percent(rows) ?? 0} />
                <small>
                  {rows.filter((x) => x.status === 'done').length} / {rows.length} lessons complete
                </small>
              </section>
            );
          })}
      </div>
    );
  if (p.kind === 'Habit') {
    const past = work
      .filter((t) => t.day && t.day <= today)
      .sort((a, b) => b.day!.localeCompare(a.day!));
    const recent = past.filter((t) => t.day !== today || t.status === 'done');
    const current = past.find((t) => t.day === today);
    const gap = recent.findIndex((t) => t.status !== 'done');
    return (
      <section className="card stack">
        {current ? (
          <button
            className={current.status === 'done' ? '' : 'primary'}
            onClick={() =>
              actions.mutate('/tasks/' + current.id, 'PATCH', {
                status: current.status === 'done' ? 'todo' : 'done',
              })
            }
          >
            {current.status === 'done' ? '✓ Checked in today · Undo' : 'Check in today'}
          </button>
        ) : (
          <small>{today < p.start ? 'Starts ' + pretty(p.start) : 'Rest day'}</small>
        )}
        <strong>{gap < 0 ? recent.length : gap} consecutive check-in{(gap < 0 ? recent.length : gap) === 1 ? '' : 's'}</strong>
        <div className="consistency" aria-label="Four week history">
          {Array.from({ length: 28 }, (_, i) => {
            const d = shift(today, i - 27),
              row = past.find((x) => x.day === d);
            return (
              <span
                key={d}
                className={row?.status === 'done' ? 'active' : ''}
                title={d + ' ' + (row?.status || 'rest')}
              >
                {d.slice(-2)}
                <br />
                {row?.status === 'done' ? '✓' : row ? '○' : '–'}
              </span>
            );
          })}
        </div>
        <small>Last 28 days · ✓ complete · ○ open · – rest</small>
      </section>
    );
  }
  if (p.kind === 'Roadmap') {
    const week = Math.max(1, Math.ceil(dayCount(p.start, today) / 7)),
      start = shift(p.start, (week - 1) * 7);
    const rows = work.filter((t) => t.day && t.day >= start && t.day < shift(start, 7));
    return (
      <section className="card stack">
        <b>
          {today < p.start
            ? 'Starting soon'
            : p.end && today > p.end
              ? 'Roadmap ended'
              : 'Week ' + week + ' · Day ' + dayCount(p.start, today)}
        </b>
        <small>
          {rows.filter((x) => x.status === 'done').length} / {rows.length} sessions complete this
          week
        </small>
        <progress aria-label="Week progress" max={100} value={percent(rows) ?? 0} />
        {[...new Set(rows.map((t) => t.title))].map((name) => {
          const group = rows.filter((t) => t.title === name);
          return (
            <div className="between wrap" key={name}>
              <span>{name}</span>
              <small>
                {group.filter((t) => t.status === 'done').length} / {group.length} this week
              </small>
            </div>
          );
        })}
        <details>
          <summary>Roadmap phases · 30 days each</summary>
          {Array.from({ length: Math.ceil(dayCount(p.start, tracker.through) / 30) }, (_, i) => {
            const start = shift(p.start, i * 30);
            const phase = work.filter((t) => t.day && t.day >= start && t.day < shift(start, 30));
            return (
              <p key={i}>
                Phase {i + 1} · {pretty(start)} –{' '}
                {pretty([shift(start, 29), tracker.through].sort()[0])} ·{' '}
                {phase.filter((t) => t.status === 'done').length}/{phase.length} sessions
              </p>
            );
          })}
        </details>
      </section>
    );
  }
  return null;
}
export function RoutineList({
  tasks,
  tracker,
  render,
}: {
  tasks: Task[];
  tracker: Tracker;
  render: (rows: Task[]) => React.ReactNode;
}) {
  const [expanded, set] = useState(false);
  const start = [localDate(tracker.config.timezone), tracker.config.start].sort()[1];
  const recent = tasks.filter((t) => !t.day || (t.day >= start && t.day < shift(start, 7)));
  if (tracker.config.kind === 'Habit')
    return (
      <>
        <button onClick={() => set(!expanded)}>
          {expanded ? 'Hide individual sessions' : 'Show individual sessions'}
        </button>
        {expanded && render(tasks)}
      </>
    );
  if (!['Roadmap', 'Habit', 'DSA'].includes(tracker.config.kind) || recent.length === tasks.length)
    return render(tasks);
  return (
    <>
      {render(expanded ? tasks : recent)}
      <button onClick={() => set(!expanded)}>
        {expanded ? 'Show next 7 days' : 'Show full schedule · ' + tasks.length}
      </button>
    </>
  );
}
