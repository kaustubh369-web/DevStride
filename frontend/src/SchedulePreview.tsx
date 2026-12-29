import { useState } from 'react';
import { ChevronDown, Settings2 } from 'lucide-react';
import { shift, clock, duration, pretty, type Plan, type Preview, type Block } from './api';

export function SchedulePreview({
  p,
  previous,
  preview,
  customize,
  adjust,
}: {
  p: Plan;
  previous?: Plan;
  preview: Preview;
  customize?: () => void;
  adjust?: (key: string, minutes: number) => void;
}) {
  const [expanded, toggle] = useState(false);
  const recurring = ['Roadmap', 'Habit', 'DSA'].includes(p.kind);
  const changed = preview.rows.flatMap((row) => {
    const prior = previous?.rules.find((r) => r.id === row.details.id);
    return prior?.on && prior.on !== row.day
      ? [row.title + ' · ' + pretty(prior.on) + ' → ' + (row.day ? pretty(row.day) : 'Unscheduled')]
      : [];
  });
  const days = new Map<string, Block[]>();
  let minutes = 0,
    events = 0;
  for (const row of preview.rows) {
    const key = row.day || '';
    if (!days.has(key)) days.set(key, []);
    days.get(key)!.push(row);
    if (row.day) minutes += row.minutes;
    if (row.details.event && row.day) events++;
  }
  const keys = [...days.keys()].sort();
  const first = keys.find(Boolean) || p.start;
  const week = keys.filter((d) => !d || d < shift(first, 7));
  const short = recurring && week.length < keys.length;
  const through = preview.through;
  const count = preview.rows.length - preview.warnings.length - events;
  return (
    <>
      <div className="review-head">
        <div className="between wrap">
          <h3>{p.name}</h3>
          {customize && (
            <button type="button" className="link" onClick={customize}>
              <Settings2 />
              Advanced edit
            </button>
          )}
        </div>
        <p>
          {pretty(p.start)} {p.start.slice(0, 4)} –{' '}
          {p.end ? pretty(p.end) + ' ' + p.end.slice(0, 4) : 'Ongoing'} · {p.timezone}
        </p>
        <div className="review-stats">
          <span>
            {short ? (
              <>
                <strong>{p.rules.filter((r) => r.repeat === 'daily').length}</strong> daily routines
              </>
            ) : (
              <>
                <strong>{count}</strong> {count === 1 ? 'task' : 'tasks'}
              </>
            )}
          </span>
          <span>
            <strong>{duration(short ? p.target : minutes)}</strong> {short ? 'per day' : 'planned'}
          </span>
          {events > 0 && (
            <span>
              <strong>{events}</strong>{' '}
              {p.kind === 'Exam'
                ? events === 1
                  ? 'exam'
                  : 'exams'
                : events === 1
                  ? 'event'
                  : 'events'}
            </span>
          )}
        </div>
      </div>
      {preview.updates
        ?.filter((c) => c.due !== c.old_due)
        .map((c) => (
          <p key={c.key}>
            {c.title} · Deadline {c.old_due} → {c.due}
          </p>
        ))}
      {changed.length > 0 && (
        <details open>
          <summary>Changed plan dates · {changed.length}</summary>
          {changed.map((line, i) => (
            <p key={i}>{line}</p>
          ))}
        </details>
      )}
      {preview.preserved > 0 && (
        <p>{preview.preserved} existing tasks kept. Only new work is listed below.</p>
      )}
      {(!p.end || p.end > through) && (
        <p>
          Scheduled through {pretty(through, true)}. Choose Plan next dates in your tracker to
          continue.
        </p>
      )}
      {!!preview.warnings.length && (
        <p className="warning" role="status">
          {preview.warnings.length} couldn't fit. These stay in your task list without a time. Go
          back to adjust your dates or hours.
        </p>
      )}
      {short && (
        <div className="between wrap">
          <b>
            {expanded ? 'All planned dates' : 'Your first week'} · {pretty(first)}
          </b>
          <button type="button" onClick={() => toggle(!expanded)}>
            {expanded ? 'Show first week' : 'Show all ' + keys.filter(Boolean).length + ' days'}
          </button>
        </div>
      )}
      {Object.keys(p.adjustments || {}).length > 0 && (
        <small>
          Individual changes · {Object.keys(p.adjustments || {}).length}. Going back to edit the
          routine may reset unsaved changes.
        </small>
      )}
      {!days.size && <p>No new work planned.</p>}
      <div className="agenda">
        {(short && !expanded ? week : keys).map((day, i) => {
          const rows = days.get(day)!;
          const total = preview.totals[day] || 0;
          return (
            <details key={day} open={i < 2 || rows.some((row) => row.details.event)}>
              <summary>
                <ChevronDown size={16} />
                <strong>{day ? pretty(day, true) : 'Unscheduled'}</strong>
                <small>{day ? (total ? duration(total) : 'All day') : rows.length}</small>
              </summary>
              {rows
                .sort((a, b) => (a.starts || '').localeCompare(b.starts || ''))
                .map((t) => (
                  <div key={t.key} className="agenda-item">
                    <small>{day ? clock(t.starts, p.timezone) : 'No slot'}</small>
                    <div>
                      {t.title}
                      {t.details.reason && <p>{t.details.reason}</p>}
                      {!day && t.due && <strong>For {pretty(t.due, true)}</strong>}
                      {!day && adjust && t.details.repeat !== 'once' && (
                        <div className="row wrap">
                          {t.minutes > 1 && (
                            <button
                              type="button"
                              onClick={() => adjust(t.key, Math.floor(t.minutes / 2))}
                            >
                              Try {duration(Math.floor(t.minutes / 2))}
                            </button>
                          )}
                          <button type="button" onClick={() => adjust(t.key, 0)}>
                            Skip this date
                          </button>
                        </div>
                      )}
                      {t.details.items.map((item) => (
                        <small key={item}>• {item}</small>
                      ))}
                    </div>
                    {t.minutes > 0 && <small>{duration(t.minutes)}</small>}
                  </div>
                ))}
            </details>
          );
        })}
      </div>
    </>
  );
}
