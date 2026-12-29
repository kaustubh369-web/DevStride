import { useState, useEffect, useRef } from 'react';
import {
  pretty,
  shift,
  clock,
  duration,
  emptyRule,
  type Rule,
  type Block,
  type Preview,
  type Plan,
} from './api';
import { changeOccurrence, minutes, spanOf, stamp } from './timetable';
import { dayCount } from './quickPlans';
type Props = {
  plan: Plan;
  preview: Preview;
  busy: boolean;
  revise: (rules: Rule[]) => Promise<void>;
  undo?: () => void;
};
type Edit = { slot: Rule; date: string; adding: boolean; scope: string };
export function SchedulePreview({ plan: p, preview, busy, revise, undo }: Props) {
  const [page, change] = useState(0),
    [edit, set] = useState<Edit>();
  const editor = useRef<HTMLElement>(null);
  useEffect(() => {
    if (edit) editor.current?.scrollIntoView({ block: 'center' });
  }, [edit?.date, edit?.slot.id]);
  const pages = Math.ceil(dayCount(p.start, p.end!) / 7),
    first = shift(p.start, Math.min(page, pages - 1) * 7);
  const rules = p.rules.filter((x) => !x.id.startsWith('manual-') && !x.id.startsWith('paper-'));
  const conflicts = preview.rows.filter((r) => !r.day);
  const days = Array.from({ length: 7 }, (_, i) => shift(first, i)).filter((d) => d <= p.end!);
  function open(day: string, t?: Block) {
    const slot = t
      ? rules.find((r) => r.id === t.details.id)
      : { ...emptyRule(), on: day, at: '09:00' };
    if (slot) set({ slot: { ...slot, on: day }, date: day, adding: !t, scope: 'one' });
  }
  function apply(remove = false) {
    if (!edit) return;
    const { slot, date, scope, adding } = edit;
    const next = remove ? undefined : slot;
    const updated = adding
      ? [...rules, slot]
      : changeOccurrence(rules, slot.id, date, scope, next, p.start);
    void revise(updated);
    set(undefined);
  }
  function row(t: Block) {
    const day = t.day || t.key.split(':')[1] || t.details.on || p.start;
    const label = (
      <>
        <b>{t.starts ? clock(t.starts, p.timezone) : t.details.at?.slice(0, 5) || 'Exam'}</b>
        <span>
          {t.title}
          {!t.day && ' · ' + pretty(day)}
        </span>
        <small>{t.minutes ? duration(t.minutes) : 'All day'}</small>
      </>
    );
    return t.details.event ? (
      <div className="slot-row" key={t.key}>
        {label}
      </div>
    ) : (
      <button type="button" className="slot-row" key={t.key} onClick={() => open(day, t)}>
        {label}
      </button>
    );
  }
  const r = edit?.slot;
  const patch = (d: Partial<Rule>) => {
    if (edit) set({ ...edit, slot: { ...edit.slot, ...d } });
  };
  return (
    <>
      <div className="time-summary">
        <strong>{p.name}</strong>
        <span>
          {pretty(p.start)} – {pretty(p.end!, true)}
        </span>
      </div>
      {!!preview.preserved && (
        <small>
          {preview.preserved} past, completed or individually edited sessions will stay as they are.
        </small>
      )}
      {conflicts.length > 0 && (
        <div className="stack">
          <p role="alert">
            Time conflict · {conflicts.length} sessions. Choose a new time or remove a session.
          </p>
          {conflicts.slice(0, 3).map(row)}
        </div>
      )}
      <div className="between wrap">
        <b>Tap a session to change it</b>
        {undo && (
          <button type="button" onClick={undo}>
            Undo edit
          </button>
        )}
      </div>
      {edit && r && (
        <section ref={editor} className="time-slot stack edit-slot">
          <label>
            Activity
            <input
              value={r.title}
              maxLength={150}
              onChange={(e) => patch({ title: e.target.value })}
            />
          </label>
          {r.repeat !== 'once' && (
            <label>
              Apply changes to
              <select value={edit.scope} onChange={(e) => set({ ...edit, scope: e.target.value })}>
                <option value="one">This date only</option>
                <option value="future">This and future sessions</option>
                <option value="all">All sessions</option>
              </select>
            </label>
          )}
          {edit.scope === 'one' && (
            <label>
              Move to date
              <input
                type="date"
                min={p.start}
                max={p.end!}
                value={r.on || ''}
                onChange={(e) => patch({ on: e.target.value })}
              />
            </label>
          )}
          <div className="fields">
            <label>
              Starts
              <input
                type="time"
                value={r.at || ''}
                onChange={(e) => patch({ at: e.target.value || null })}
              />
            </label>
            <label>
              Ends
              <input
                type="time"
                value={r.at ? stamp(minutes(r.at) + r.minutes) : ''}
                onChange={(e) => r.at && patch({ minutes: spanOf(r.at, e.target.value) })}
              />
            </label>
          </div>
          <div className="between wrap">
            <button type="button" onClick={() => set(undefined)}>
              Cancel
            </button>
            {!edit.adding && (
              <button type="button" className="danger" onClick={() => apply(true)}>
                Remove
              </button>
            )}
            <button
              type="button"
              className="primary"
              disabled={!r.on || !r.title.trim() || !r.at || r.minutes <= 0 || busy}
              onClick={() => apply()}
            >
              Apply changes
            </button>
          </div>
        </section>
      )}
      <div className="between">
        <button type="button" disabled={page <= 0} onClick={() => change(page - 1)}>
          Previous
        </button>
        <b>
          Week {page + 1} / {pages}
        </b>
        <button type="button" disabled={page >= pages - 1} onClick={() => change(page + 1)}>
          Next
        </button>
      </div>
      {days.map((day) => {
        const rows = preview.rows
          .filter((r) => r.day === day)
          .sort((a, b) => (a.starts || '').localeCompare(b.starts || ''));
        return (
          <section className="time-date" key={day}>
            <div className="between">
              <strong>{pretty(day, true)}</strong>
              <button type="button" aria-label={'Add on ' + day} onClick={() => open(day)}>
                + Add
              </button>
            </div>
            {rows.map(row)}
            {!rows.length && <small>Free</small>}
          </section>
        );
      })}
    </>
  );
}
