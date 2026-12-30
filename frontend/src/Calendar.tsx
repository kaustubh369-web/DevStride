import { QuickNotes } from './QuickNotes';
import type { Entry } from './Workspace';
import type { Tracker } from './api';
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
      i > 0 &&
      Date.parse(t.starts!) < Date.parse(rows[i - 1].starts!) + 60000 * rows[i - 1].minutes,
  );
}
export function Calendar({
  tasks,
  actions: a,
  entries,
  tracker,
}: {
  tasks: Task[];
  actions: Actions;
  entries: Entry[];
  tracker?: Tracker;
}) {
  const [day, select] = useState<string>(() => window.history.state?.date || a.today),
    [mode, view] = useState<string>(
      () =>
        window.history.state?.mode || (matchMedia('(max-width:760px)').matches ? 'Week' : 'Month'),
    );
  function choose(date: string, nextMode = mode) {
    window.history.replaceState({ date, mode: nextMode }, '');
    select(date);
    view(nextMode);
  }
  const month = day.slice(0, 7) + '-01',
    base = mode === 'Month' ? month : day;
  const first = shift(base, -((new Date(base).getUTCDay() + 6) % 7));
  const next = (d: number) =>
    mode === 'Month'
      ? new Date(Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1 + d, 1)).toISOString().slice(0, 10)
      : shift(day, d * (mode === 'Week' ? 7 : 1));
  const noteDays = new Set(
    entries
      .filter((e) => e.kind === 'note' && (!tracker || e.tracker_id === tracker.id))
      .map((e) => e.day),
  );
  const rows = tasks.filter((t) => t.day === day);
  const examTrackers = new Set(a.trackers.filter((t) => t.config.kind === 'Exam').map((t) => t.id));
  const exams = new Set(a.trackers.filter((t) => t.config.kind === 'ExamRoutine').map((t) => t.id));
  const exam = (t: Task) =>
    (exams.has(t.tracker_id) || (t.details.event && examTrackers.has(t.tracker_id))) &&
    t.status !== 'skipped';
  const nearest = tasks
    .filter((t) => exam(t) && t.day && t.day >= a.today && t.status !== 'done')
    .sort((a, b) => a.day!.localeCompare(b.day!))[0];
  return (
    <section className="card stack">
      <div className="between wrap">
        <div className="row">
          <button className="icon" aria-label="Previous" onClick={() => choose(next(-1))}>
            <ChevronLeft />
          </button>
          <input
            aria-label="Jump to date"
            type="date"
            value={day}
            onChange={(e) => e.target.value && choose(e.target.value)}
          />
          <button className="icon" aria-label="Next" onClick={() => choose(next(1))}>
            <ChevronRight />
          </button>
        </div>
        <div className="row wrap">
          <button onClick={() => choose(a.today)}>Today</button>
          {['Day', 'Week', 'Month'].map((m) => (
            <button key={m} aria-pressed={mode === m} onClick={() => choose(day, m)}>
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
              events = tasks
                .filter((t) => t.day === key)
                .sort((a, b) => Number(b.details.event) - Number(a.details.event));
            const colors = new Set(
              events.map((t) => a.trackers.find((x) => x.id === t.tracker_id)?.config.color),
            );
            return (
              <button
                key={key}
                aria-label={
                  pretty(key, true) +
                  ' ' +
                  events.length +
                  (noteDays.has(key) ? ' items and notes ' : ' items ') +
                  events
                    .slice(0, 2)
                    .map((t) => t.title)
                    .join(', ')
                }
                aria-current={key === a.today ? 'date' : undefined}
                className={
                  (key.slice(0, 7) === month.slice(0, 7) ? '' : 'muted') +
                  (events.some((t) => t.details.event) ? ' exam-day' : '')
                }
                aria-pressed={key === day}
                onClick={() => choose(key)}
              >
                <b>{+key.slice(-2)}</b>
                {noteDays.has(key) && <em className="exam-tag">Note</em>}
                {events.some(exam) && <em className="exam-tag">Exam</em>}
                {events.slice(0, 2).map((t) => (
                  <span
                    key={t.id}
                    style={{
                      borderColor: a.trackers.find((x) => x.id === t.tracker_id)?.config.color,
                    }}
                  >
                    {t.details.event ? '◆ ' : ''}
                    {t.title}
                  </span>
                ))}
                {events.length > 2 && <small>+{events.length - 2}</small>}
                {events.length > 0 && (
                  <div className="day-dots">
                    {[...colors].slice(0, 3).map((color) => (
                      <i key={color} style={{ background: color }} />
                    ))}
                    {events.length}
                  </div>
                )}
              </button>
            );
          })}
        </div>
      )}
      {mode !== 'Day' && (
        <small className="dots-key">Dots show trackers. The number counts tasks that day.</small>
      )}
      {nearest && (
        <button className="between wrap" onClick={() => choose(nearest.day!)}>
          <strong>Next exam · {nearest.title}</strong>
          {pretty(nearest.day!, true)}
        </button>
      )}
      <div className="between">
        <h3>{pretty(day, true)}</h3>
        <button onClick={() => a.open(undefined, day)}>
          <Plus />
          Task
        </button>
      </div>
      <QuickNotes day={day} tracker={tracker} entries={entries} actions={a} />
      {overlaps(rows) && (
        <p className="warning">Overlapping sessions. Open a task to move or shorten it.</p>
      )}
      {rows.length ? (
        <List tasks={rows} actions={{ ...a, open: (t) => a.open(t, day) }} />
      ) : (
        <p>Nothing planned for this day.</p>
      )}
      {mode !== 'Day' && (
        <div className="stack">
          <h3>Coming up</h3>
          {tasks
            .filter(
              (t) =>
                t.day &&
                t.day > day &&
                t.day <= shift(day, 7) &&
                t.status !== 'done' &&
                t.status !== 'skipped',
            )
            .sort((x, y) => x.day!.localeCompare(y.day!))
            .slice(0, 7)
            .map((t) => (
              <button key={t.id} className="between wrap" onClick={() => choose(t.day!)}>
                <span>
                  {t.details.event ? '◆ ' : ''}
                  {t.title}
                </span>
                <small>{pretty(t.day!)}</small>
              </button>
            ))}
          {!tasks.some(
            (t) =>
              t.day &&
              t.day > day &&
              t.day <= shift(day, 7) &&
              t.status !== 'done' &&
              t.status !== 'skipped',
          ) && <small>The following seven days are clear.</small>}
        </div>
      )}
    </section>
  );
}
