import { useState } from 'react';
import { type Task, type Tracker, localDate, shift, pretty } from './api';
import { eligible, percent } from './tasks';
import { dayCount } from './quickPlans';
export function Snapshot({ tracker, tasks }: { tracker: Tracker; tasks: Task[] }) {
  const p = tracker.config,
    today = localDate(p.timezone),
    work = tasks.filter(eligible);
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
    const gap = recent.findIndex((t) => t.status !== 'done');
    return (
      <section className="card stack">
        <strong>{gap < 0 ? recent.length : gap} consecutive check-ins</strong>
        <div className="steps">
          {Array.from({ length: 7 }, (_, i) => {
            const d = shift(today, i - 6),
              row = past.find((x) => x.day === d);
            return (
              <span
                key={d}
                className={row?.status === 'done' ? 'active' : ''}
                aria-label={d + ' ' + (row?.status || 'rest')}
              >
                {d.slice(-2)}
                <br />
                {row?.status === 'done' ? '✓' : row ? '○' : '–'}
              </span>
            );
          })}
        </div>
        <small>Last seven days · ✓ complete · ○ open · – rest</small>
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
