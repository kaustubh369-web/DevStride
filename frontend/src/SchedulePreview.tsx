import { ChevronDown, Settings2 } from 'lucide-react';
import { clock, duration, pretty, type Plan, type Preview, type Block } from './api';

export function SchedulePreview({
  p,
  preview,
  customize,
}: {
  p: Plan;
  preview: Preview;
  customize?: () => void;
}) {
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
            <strong>{count}</strong> {count === 1 ? 'task' : 'tasks'}
          </span>
          <span>
            <strong>{duration(minutes)}</strong> planned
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
      {!days.size && <p>No new work planned.</p>}
      <div className="agenda">
        {[...days.keys()].sort().map((day, i) => {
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
