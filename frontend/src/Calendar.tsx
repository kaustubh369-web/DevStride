import { useState } from 'react';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { pretty, shift, weekdays, type Task } from './api';
import { List, eligible, type Actions } from './tasks';

export function overlaps(tasks: Task[]) {
  const rows = tasks
    .filter((t) => t.starts && eligible(t))
    .sort((a, b) => Date.parse(a.starts!) - Date.parse(b.starts!));
  return rows.some(
    (t, i) =>
      i > 0 && Date.parse(t.starts!) < Date.parse(rows[i - 1].starts!) + 60000 * rows[i - 1].minutes,
  );
}
export function Calendar({ tasks, actions: a }: { tasks: Task[]; actions: Actions }) {
  const [day, select] = useState(a.today),
    [mode, view] = useState('Month');
  const month = day.slice(0, 7) + '-01',
    base = mode === 'Month' ? month : day;
  const first = shift(base, -((new Date(base).getUTCDay() + 6) % 7));
  const next = (d: number) =>
    mode === 'Month'
      ? new Date(Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1 + d, 1)).toISOString().slice(0, 10)
      : shift(day, d * (mode === 'Week' ? 7 : 1));
  const rows = tasks.filter((t) => t.day === day);
  return (
    <section className="card stack">
      <div className="between wrap">
        <div className="row">
          <button className="icon" aria-label="Previous" onClick={() => select(next(-1))}>
            <ChevronLeft />
          </button>
          <input
            aria-label="Jump to date"
            type="date"
            value={day}
            onChange={(e) => e.target.value && select(e.target.value)}
          />
          <button className="icon" aria-label="Next" onClick={() => select(next(1))}>
            <ChevronRight />
          </button>
        </div>
        <div className="row">
          {['Day', 'Week', 'Month'].map((m) => (
            <button key={m} aria-pressed={mode === m} onClick={() => view(m)}>
              {m}
            </button>
          ))}
        </div>
      </div>
      {mode !== 'Day' && (
        <div className="month">
          {weekdays.map((d) => (
            <small key={d}>{d}</small>
          ))}
          {Array.from({ length: mode === 'Month' ? 42 : 7 }, (_, i) => {
            const key = shift(first, i),
              events = tasks.filter((t) => t.day === key);
            return (
              <button
                key={key}
                aria-label={pretty(key, true) + ' ' + events.length + ' tasks'}
                className={key.slice(0, 7) === month.slice(0, 7) ? '' : 'muted'}
                aria-pressed={key === day}
                onClick={() => select(key)}
              >
                <b>{+key.slice(-2)}</b>
                {events.slice(0, 2).map((t) => (
                  <span
                    key={t.id}
                    style={{ borderColor: a.trackers.find((x) => x.id === t.tracker_id)?.config.color }}
                  >
                    {t.title}
                  </span>
                ))}
                {events.length > 2 && <small>+{events.length - 2}</small>}
              </button>
            );
          })}
        </div>
      )}
      <div className="between">
        <h3>{pretty(day, true)}</h3>
        <button onClick={() => a.open(undefined, day)}>
          <Plus />
          Task
        </button>
      </div>
      {overlaps(rows) && (
        <p className="warning">Overlapping sessions. Open a task to move or shorten it.</p>
      )}
      <List tasks={rows} actions={a} />
    </section>
  );
}
