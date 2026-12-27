import { useState } from 'react';
import { Plus, Trash2, ArrowRight, CheckCircle2 } from 'lucide-react';
import {
  api,
  blank,
  emptyRule,
  shift,
  clock,
  duration,
  weekdays,
  type Plan,
  type Tracker,
  type Preview,
  type Library,
} from './api';
import { Badge, Check, icons, Modal, Zone } from './Fields';
import { dates, RuleForm } from './RuleForm';

type Props = {
  timezone: string;
  library: Library;
  initial?: Plan;
  edit?: Tracker;
  extend?: boolean;
  close: () => void;
  saved: (id: string) => void;
};
export function Builder({ timezone, library, initial, edit, extend, close, saved }: Props) {
  const [p, set] = useState(initial || edit?.config || blank(timezone)),
    [step, go] = useState(extend ? 3 : initial || edit ? 1 : 0);
  const [selected, pick] = useState(0),
    [preview, show] = useState<Preview>(),
    [error, warn] = useState(''),
    [busy, wait] = useState(false);
  const patch = (data: Partial<Plan>) => set({ ...p, ...data });
  function choose(source: Partial<Plan>) {
    const plan = { ...blank(timezone), ...source };
    plan.rules = plan.rules.map((r) => ({ ...emptyRule(), ...r }));
    set(plan);
    go(1);
    warn('');
  }
  async function submit() {
    warn('');
    if (step < 3) {
      go(step + 1);
      return;
    }
    wait(true);
    const data = { plan: p, tracker_id: edit?.id, extend };
    try {
      if (step === 3) {
        show(await api<Preview>('/planner/preview', 'POST', data));
        go(4);
      } else {
        const t = await api<Tracker>('/trackers', 'POST', {
          ...data,
          fingerprint: preview?.fingerprint,
        });
        saved(t.id);
      }
    } catch (e) {
      warn((e as Error).message);
    } finally {
      wait(false);
    }
  }
  function move() {
    const base = window.prompt(
      'New start date (YYYY-MM-DD). Review all fixed events separately.',
      p.start,
    );
    if (!base || !/^\d{4}-\d{2}-\d{2}$/.test(base) || !isFinite(Date.parse(base))) return;
    const delta = (Date.parse(base) - Date.parse(p.start)) / 86400000;
    const offset = (v: string | null) => (v ? shift(v, delta) : null);
    const keep =
      !p.rules.some((r) => r.event) ||
      confirm('Keep all-day events on their original dates? Cancel removes them from this draft.');
    patch({
      start: base,
      end: offset(p.end),
      excluded: p.excluded.map((d) => shift(d, delta)),
      rules: p.rules
        .filter((r) => keep || !r.event)
        .map((r) =>
          r.event
            ? r
            : {
                ...r,
                on: offset(r.on),
                due: offset(r.due),
                until: offset(r.until),
                exceptions: r.exceptions.map((d) => shift(d, delta)),
              },
        ),
    });
  }
  const current = p.rules[selected];
  return (
    <Modal
      wide
      title={edit ? (extend ? 'Extend schedule' : 'Edit tracker') : 'New tracker'}
      close={close}
    >
      <div className="steps">
        {['Start', 'Details', 'Schedule', 'Tasks', 'Preview'].map((s, i) => (
          <span key={s} className={step === i ? 'active' : ''}>
            {s}
          </span>
        ))}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <div className="body stack" key={step}>
          {step === 0 && (
            <>
              <h3>Choose a starting point</h3>
              <div className="fields">
                <button type="button" className="choice" onClick={() => choose({})}>
                  <Plus />
                  Blank tracker<small>Build your own plan</small>
                </button>
                {library.builtins.map(({ duration, ...t }) => (
                  <button
                    className="choice"
                    type="button"
                    key={t.name}
                    onClick={() => choose({ ...t, end: duration ? shift(p.start, duration - 1) : null })}
                  >
                    <Badge {...t} />
                    {t.name}
                    <small>{duration ? duration + ' days suggested' : 'Open-ended'}</small>
                  </button>
                ))}
                {library.personal.map((t) => (
                  <button key={t.id} className="choice" type="button" onClick={() => choose(t.config)}>
                    <Badge {...t.config} />
                    {t.name}
                    <small>Private template</small>
                  </button>
                ))}
              </div>
              <label>
                Import a tracker template (.json)
                <input
                  type="file"
                  accept=".json"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    try {
                      if (f.size > 1900000) throw Error();
                      const v = JSON.parse(await f.text());
                      if (
                        !Array.isArray(v.rules) ||
                        !v.start ||
                        !(v.days || []).every(Number.isInteger) ||
                        v.rules.length > 750
                      )
                        throw Error();
                      const result = await api<Preview>('/planner/preview', 'POST', { plan: v });
                      if (result) choose(v);
                    } catch (err) {
                      warn('Check the template file. ' + (err as Error).message);
                    }
                  }}
                />
              </label>
            </>
          )}
          {step === 1 && (
            <div className="fields">
              <label className="full">
                Tracker name
                <input
                  autoFocus
                  required
                  maxLength={100}
                  value={p.name}
                  onChange={(e) => patch({ name: e.target.value })}
                  placeholder="What are you working toward?"
                />
              </label>
              <label className="full">
                Description
                <textarea
                  value={p.description}
                  onChange={(e) => patch({ description: e.target.value })}
                />
              </label>
              <label>
                Goal type
                <input value={p.kind} onChange={(e) => patch({ kind: e.target.value })} />
              </label>
              <Zone value={p.timezone} set={(timezone) => patch({ timezone })} />
              <label>
                Start date
                <input
                  required
                  type="date"
                  value={p.start}
                  onChange={(e) => patch({ start: e.target.value })}
                />
              </label>
              <label>
                End date · optional
                <input
                  type="date"
                  min={p.start}
                  value={p.end || ''}
                  onChange={(e) => patch({ end: e.target.value || null })}
                />
              </label>
              {p.rules.some((r) => r.on || r.due) && (
                <button type="button" className="full" onClick={move}>
                  Shift dated tasks to a new start
                </button>
              )}
              <label>
                Accent
                <input type="color" value={p.color} onChange={(e) => patch({ color: e.target.value })} />
              </label>
              <label>
                Icon
                <select value={p.icon} onChange={(e) => patch({ icon: e.target.value })}>
                  {Object.keys(icons).map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </label>
              <Check label="Show on Today" value={p.today} set={(today) => patch({ today })} />
              <Check label="Enable reminders" value={p.alerts} set={(alerts) => patch({ alerts })} />
            </div>
          )}
          {step === 2 && (
            <>
              <h3>Available days</h3>
              <div className="steps">
                {weekdays.map((d, i) => (
                  <button
                    type="button"
                    key={d}
                    aria-pressed={p.days.includes(i)}
                    onClick={() =>
                      patch({
                        days: p.days.includes(i) ? p.days.filter((v) => v !== i) : [...p.days, i],
                      })
                    }
                  >
                    {d.slice(0, 2)}
                  </button>
                ))}
              </div>
              <div className="fields">
                {(['opens', 'closes', 'quiet_from', 'quiet_to'] as const).map((k, i) => (
                  <label key={k}>
                    {['Work from', 'Work until', 'Quiet from', 'Quiet until'][i]}
                    <input
                      type="time"
                      required
                      value={p[k].slice(0, 5)}
                      onChange={(e) => patch({ [k]: e.target.value })}
                    />
                  </label>
                ))}
                <p className="full">
                  An earlier closing time continues into the next day. Equal quiet times disable quiet
                  hours.
                </p>
                <label>
                  Daily minutes
                  <input
                    type="number"
                    required
                    min={1}
                    max={1440}
                    value={p.target || ''}
                    onChange={(e) => patch({ target: +e.target.value })}
                  />
                </label>
                <label>
                  Problem goal
                  <input
                    type="number"
                    required
                    min={1}
                    value={p.goal || ''}
                    onChange={(e) => patch({ goal: +e.target.value })}
                  />
                </label>
                <label className="full">
                  Rest dates · comma separated
                  <input
                    defaultValue={p.excluded.join(', ')}
                    placeholder="YYYY-MM-DD"
                    onBlur={(e) => patch({ excluded: dates(e.target.value) })}
                  />
                </label>
              </div>
            </>
          )}
          {step === 3 && (
            <>
              <div className="between">
                <h3>{extend ? 'Continue with current rules' : p.rules.length + ' task rules'}</h3>
                {!extend && (
                  <button
                    type="button"
                    onClick={() => {
                      pick(p.rules.length);
                      patch({ rules: [...p.rules, emptyRule()] });
                    }}
                  >
                    <Plus />
                    Add task
                  </button>
                )}
              </div>
              {!extend && current ? (
                <>
                  <div className="row">
                    <select
                      aria-label="Edit task rule"
                      value={selected}
                      onChange={(e) => pick(+e.target.value)}
                    >
                      {p.rules.map((r, i) => (
                        <option key={r.id} value={i}>
                          {i + 1}. {r.title || 'New task'} {r.on}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      aria-label="Remove rule"
                      onClick={() => {
                        patch({ rules: p.rules.filter((_, i) => i !== selected) });
                        pick(0);
                      }}
                    >
                      <Trash2 />
                    </button>
                  </div>
                  <RuleForm
                    key={current.id}
                    rule={current}
                    rules={p.rules}
                    set={(r) => patch({ rules: p.rules.map((item, i) => (i === selected ? r : item)) })}
                  />
                </>
              ) : (
                <p>
                  {extend
                    ? 'Plan the next 180 days or until the end date.'
                    : 'You can start with an empty calendar and add tasks later.'}
                </p>
              )}
            </>
          )}
          {step === 4 && preview && (
            <>
              <h3>
                {p.name} · {p.start} – {p.end || 'Open-ended'}
              </h3>
              <p>
                Planning through {preview.through} · {p.timezone} · {preview.preserved} preserved ·{' '}
                {preview.warnings.length} unscheduled
              </p>
              {preview.warnings.length > 0 && (
                <p className="warning">
                  Unscheduled tasks stay in your task list. Go back to adjust hours, move a date or
                  shorten a task.
                </p>
              )}
              {!preview.rows.length && <p>No new work planned.</p>}
              {[...preview.rows]
                .sort((a, b) => (a.starts || a.day || 'z').localeCompare(b.starts || b.day || 'z'))
                .map((t) => (
                  <div className="line" key={t.key}>
                    <b>{t.title}</b>
                    <p>
                      {t.day
                        ? t.day +
                          ' · ' +
                          clock(t.starts, p.timezone) +
                          ' · ' +
                          duration(t.minutes) +
                          ' · day total ' +
                          duration(preview.totals[t.day] || 0)
                        : t.details.reason}
                    </p>
                    {t.details.items.map((x) => (
                      <small key={x}>↳ {x} </small>
                    ))}
                  </div>
                ))}
            </>
          )}
        </div>
        {error && <p role="alert">{error}</p>}
        {step > 0 && (
          <footer>
            {!extend && (
              <button
                type="button"
                onClick={() => {
                  go(step - 1);
                  warn('');
                }}
                disabled={!!edit && step === 1}
              >
                Back
              </button>
            )}
            <button
              className="primary"
              disabled={
                busy ||
                (step === 2 && !p.days.length) ||
                (step === 3 && p.rules.some((r) => !r.title.trim()))
              }
            >
              {busy
                ? 'Working…'
                : step === 4
                  ? edit
                    ? 'Save changes'
                    : 'Create tracker'
                  : step === 3
                    ? 'Preview plan'
                    : 'Continue'}
              {step === 4 ? <CheckCircle2 /> : <ArrowRight />}
            </button>
          </footer>
        )}
      </form>
    </Modal>
  );
}
