import { useState, useRef, useEffect } from 'react';
import {
  api,
  duration,
  pretty,
  range,
  shift,
  weekdays,
  type Tracker,
  type Preview,
  type Rule,
  type Plan,
} from './api';
import { Modal } from './Fields';
import { Starters } from './QuickStart';
import { colors, starters, type Kind, type Setup } from './quickPlans';
import type { SavedDraft } from './useDrafts';
import { addSubject, compile, examDate, setup, session, endOf, stamp, minutes, spanOf, isRoutine } from './timetable';
import { SchedulePreview } from './SchedulePreview';
import './timetable.css';
type Props = {
  starter?: Kind;
  pending?: SavedDraft;
  draftError: string;
  remember: (s?: Setup) => void | Promise<void>;
  timezone: string;
  edit?: Tracker;
  close: () => void;
  saved: (id: string) => Promise<void>;
};
export function Builder({
  starter,
  edit,
  timezone,
  close,
  saved,
  pending,
  remember,
  draftError,
}: Props) {
  const original = edit?.config;
  const kind = original
    ? Object.hasOwn(starters, original.kind)
      ? (original.kind as Kind)
      : 'Custom'
    : starter;
  const [s, set] = useState<Setup | undefined>(() =>
    kind ? setup(kind, timezone, original) : undefined,
  );
  const [step, go] = useState(pending ? 'resume' : kind ? 'goal' : 'choose');
  const [error, warn] = useState(''),
    [busy, wait] = useState(false);
  const [result, show] = useState<{ preview: Preview; plan: Plan }>();
  const [history, store] = useState<Setup[]>([]);
  const top = useRef<HTMLDivElement>(null);
  useEffect(() => {
    top.current?.closest('dialog')?.scrollTo(0, 0);
  }, [step]);
  function change(patch: Partial<Setup>) {
    if (!s) return;
    const next = { ...s, ...patch };
    store([]);
    if (
      !edit &&
      patch.hours !== undefined &&
      s.slots?.length === 1 &&
      !s.slots[0].title &&
      s.slots[0].at === '09:00'
    ) {
      const n = Math.round(next.hours * 60);
      next.slots = [{ ...s.slots[0], minutes: Math.max(1, Math.min(n, 900)) }];
    }
    set(next);
    remember(next);
    warn('');
  }
  const color = s && (s.color || original?.color || starters[s.kind].color);
  // Keep a starter's or an older tracker's own colour as the first choice.
  const palette = Object.entries(colors);
  if (s && !palette.some(([, value]) => value === (original?.color || starters[s.kind].color)))
    palette.unshift(['Default', original?.color || starters[s.kind].color]);
  const slots = s?.slots || [];
  const routine = s && isRoutine(s.kind);
  const end = s && endOf(s);
  const target = Math.round((s?.hours || 0) * 60);
  const total = slots.filter((r) => r.repeat === 'daily').reduce((a, r) => a + r.minutes, 0);
  function update(i: number, d: Partial<Rule>) {
    change({ slots: slots.map((r, j) => (i === j ? { ...r, ...d } : r)) });
  }
  async function preview(next: Setup, undo = false) {
    if (busy) return;
    wait(true);
    warn('');
    try {
      const plan = compile(next, original);
      const preview = await api<Preview>('/planner/preview', 'POST', {
        plan,
        tracker_id: edit?.id,
      });
      if (!preview.rows.length && !preview.preserved && plan.rules.length)
        throw Error('No sessions fit these dates. Check the days you selected.');
      if (next !== s && s) {
        store(undo ? history.slice(0, -1) : [...history.slice(-14), s]);
        set(next);
        remember(next);
      }
      show({ preview, plan });
      go('review');
    } catch (e) {
      warn((e as Error).message);
    } finally {
      wait(false);
    }
  }
  async function submit() {
    if (!s || busy) return;
    if (step === 'review' && top.current?.closest('dialog')?.querySelector('.edit-slot')) {
      warn('Apply or cancel the open edit first.');
      return;
    }
    if (step === 'goal') {
      go('times');
      warn('');
      return;
    }
    if (step === 'times') {
      await preview(s);
      return;
    }
    if (step !== 'review' || !result) return;
    wait(true);
    try {
      const tracker = await api<Tracker>('/trackers', 'POST', {
        plan: result.plan,
        tracker_id: edit?.id,
        fingerprint: result.preview.fingerprint,
      });
      // Keep the submit button disabled until the saved plan is ready.
      await Promise.all([pending && remember(), saved(tracker.id)]);
    } catch (e) {
      warn((e as Error).message);
    } finally {
      wait(false);
    }
  }
  return (
    <Modal
      wide
      title={edit ? 'Edit timetable' : s ? starters[s.kind].name : 'New tracker'}
      close={close}
    >
      <div ref={top} />
      {step === 'choose' ? (
        <div className="body stack">
          <h3>What are you planning?</h3>
          <Starters
            select={(k) => {
              set(setup(k, timezone));
              go('goal');
            }}
          />
        </div>
      ) : step === 'resume' && pending ? (
        <div className="body stack">
          <h3>{pending.setup.name || starters[pending.setup.kind].name}</h3>
          <small>
            {edit ? 'Edit' : 'New tracker'} ·{' '}
            {pending.saved ? new Date(pending.saved).toLocaleString() : 'Saving…'}
          </small>
          <button
            className="primary"
            onClick={() => {
              const d = pending.setup;
              set(d.slots ? d : setup(d.kind, timezone, original));
              go('goal');
            }}
          >
            Resume {starters[pending.setup.kind].name} draft
          </button>
          <button
            onClick={() => {
              remember();
              go(s ? 'goal' : 'choose');
            }}
          >
            Discard draft
          </button>
        </div>
      ) : (
        s && (
          <form
            className="time-form"
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
          >
            <div className="steps">
              {['goal', 'times', 'review'].map((x, i) => (
                <span className={step === x ? 'active' : ''} key={x}>
                  {['Plan', 'Timetable', 'Review'][i]}
                </span>
              ))}
            </div>
            <div className="body stack">
              {step === 'goal' && (
                <>
                  <div className="fields">
                    <label>
                      How many days?
                      <input
                        type="number"
                        min={1}
                        max={366}
                        required
                        value={s.span || ''}
                        onChange={(e) => change({ span: +e.target.value })}
                      />
                    </label>
                    <label>
                      Start date
                      <input
                        type="date"
                        required
                        value={s.start}
                        onChange={(e) => {
                          const start = e.target.value;
                          change({
                            start,
                            slots: slots.map((r) =>
                              r.on === s.start && !edit ? { ...r, on: start } : r,
                            ),
                          });
                        }}
                      />
                    </label>
                  </div>
                  {!routine && (
                    <div>
                      <h3>How much time each day?</h3>
                      <div className="fields mt-2">
                        <label>
                          Hours
                          <input
                            type="number"
                            min="0"
                            max="24"
                            required
                            value={Math.floor(target / 60)}
                            onChange={(e) =>
                              change({ hours: +e.target.value + (target % 60) / 60 })
                            }
                          />
                        </label>
                        <label>
                          Minutes
                          <input
                            type="number"
                            min="0"
                            max="59"
                            required
                            value={target % 60}
                            onChange={(e) =>
                              change({
                                hours: Math.floor(target / 60) + Number(e.target.value) / 60,
                              })
                            }
                          />
                        </label>
                      </div>
                    </div>
                  )}
                  <label>
                    {s.kind === 'Project'
                      ? 'Project name'
                      : s.kind === 'Habit'
                        ? 'What habit?'
                        : 'Tracker name'}
                    <input
                      value={s.name}
                      maxLength={100}
                      required={['Project', 'Habit', 'Custom'].includes(s.kind)}
                      placeholder={s.kind === 'Project' ? 'FinSight' : starters[s.kind].name}
                      onChange={(e) => change({ name: e.target.value })}
                    />
                  </label>
                  <fieldset className="swatches">
                    <legend>Colour</legend>
                    {palette.map(([name, value]) => (
                      <input
                        type="radio"
                        name="color"
                        key={value}
                        aria-label={name}
                        title={name}
                        checked={color === value}
                        style={{ background: value }}
                        onChange={() => change({ color: value })}
                      />
                    ))}
                  </fieldset>
                  {s.kind === 'DSA' && (
                    <label>
                      Problems to solve
                      <input
                        type="number"
                        required
                        min={1}
                        max={100000}
                        value={s.goal || ''}
                        onChange={(e) => change({ goal: +e.target.value })}
                      />
                    </label>
                  )}
                  {end && (
                    <div className="time-summary">
                      <strong>
                        {range(s.start, end)}
                      </strong>
                      <span>
                        {s.span} days {routine ? '' : ' · ' + duration(target) + ' a day'}
                      </span>
                    </div>
                  )}
                </>
              )}
              {step === 'times' && (
                <>
                  {!routine && (
                    <>
                      <div className="between wrap">
                        <h3>When are you free?</h3>
                        <small>Goal · {duration(target)} per day</small>
                      </div>
                      <div className="row wrap">
                        {[
                          ['Every day', 0, 1, 2, 3, 4, 5, 6],
                          ['Weekdays', 0, 1, 2, 3, 4],
                          ['Weekends', 5, 6],
                        ].map(([name, ...days]) => (
                          <button
                            type="button"
                            key={name}
                            aria-pressed={days.join() === s.weekdays.join()}
                            onClick={() => change({ weekdays: days as number[] })}
                          >
                            {name}
                          </button>
                        ))}
                      </div>
                      <div className="time-days">
                        {weekdays.map((d, i) => (
                          <button
                            type="button"
                            key={d}
                            aria-pressed={s.weekdays.includes(i)}
                            onClick={() =>
                              change({
                                weekdays: s.weekdays.includes(i)
                                  ? s.weekdays.filter((x) => x !== i)
                                  : [...s.weekdays, i].sort(),
                              })
                            }
                          >
                            {d}
                          </button>
                        ))}
                      </div>
                      <details>
                        <summary>Days off {s.rest.length || ''}</summary>
                        <input
                          aria-label="Add day off"
                          type="date"
                          min={s.start}
                          max={end}
                          onChange={(e) => {
                            if (e.target.value && !s.rest.includes(e.target.value))
                              change({ rest: [...s.rest, e.target.value] });
                            e.target.value = '';
                          }}
                        />
                        {s.rest.map((d) => (
                          <button
                            key={d}
                            type="button"
                            onClick={() => change({ rest: s.rest.filter((x) => x !== d) })}
                          >
                            {pretty(d)} ×
                          </button>
                        ))}
                      </details>
                    </>
                  )}
                  {slots.map((r, i) => (
                    <div className="time-slot stack" key={r.id}>
                      <div className="between">
                        <strong>
                          {routine ? (s.kind === 'Class' ? 'Class' : 'Exam') : 'Session'} {i + 1} ·{' '}
                          {duration(r.minutes)}
                        </strong>
                        <button
                          type="button"
                          aria-label={'Remove session ' + (i + 1)}
                          onClick={() => change({ slots: slots.filter((x) => x.id !== r.id) })}
                        >
                          Remove
                        </button>
                      </div>
                      <label>
                        {s.kind === 'Exam' || routine ? 'Subject name' : 'Activity'}
                        <input
                          required={routine || s.kind === 'Exam'}
                          maxLength={150}
                          placeholder={s.name || starters[s.kind].name}
                          value={r.title}
                          onChange={(e) => update(i, { title: e.target.value })}
                        />
                      </label>
                      {r.repeat !== 'daily' && (
                        <label>
                          {r.repeat === 'weekly' ? 'First class · repeats weekly' : 'Date'}
                          <input
                            type="date"
                            required
                            min={s.start}
                            max={s.kind === 'ExamRoutine' ? shift(s.start, 365) : end}
                            value={r.on || ''}
                            onChange={(e) =>
                              s.kind === 'ExamRoutine'
                                ? change(examDate(s, r.id, 'on', e.target.value))
                                : update(i, { on: e.target.value })
                            }
                          />
                        </label>
                      )}
                      {!r.event && (
                        <div className="fields">
                          <label>
                            From
                            <input
                              type="time"
                              required
                              value={r.at || ''}
                              onChange={(e) => {
                                const at = e.target.value;
                                update(i, { at: at || null });
                              }}
                            />
                          </label>
                          <label>
                            Until
                            <input
                              type="time"
                              required
                              value={r.at ? stamp(minutes(r.at) + r.minutes) : ''}
                              onChange={(e) => {
                                if (r.at && e.target.value)
                                  update(i, { minutes: spanOf(r.at, e.target.value) });
                              }}
                            />
                          </label>
                        </div>
                      )}
                      {s.kind === 'Exam' && r.repeat === 'daily' && (
                        <label>
                          Exam date
                          <input
                            type="date"
                            min={shift(s.start, 1)}
                            max={shift(s.start, 365)}
                            required
                            value={r.due || ''}
                            onChange={(e) => change(examDate(s, r.id, 'due', e.target.value))}
                          />
                        </label>
                      )}
                      {!r.event && (
                        <details open={s.kind === 'Exam'}>
                          <summary>
                            {s.kind === 'Exam' ? 'Syllabus' : 'Checklist'} · optional
                          </summary>
                          <textarea
                            aria-label={s.kind === 'Exam' ? 'Syllabus' : 'Checklist'}
                            placeholder="One item per line"
                            defaultValue={r.items.join('\n')}
                            onChange={(e) =>
                              update(i, {
                                items: e.target.value
                                  .split('\n')
                                  .map((x) => x.trim())
                                  .filter(Boolean),
                              })
                            }
                          />
                        </details>
                      )}
                    </div>
                  ))}
                  <button type="button" onClick={() =>
                      change({ slots: s.kind === 'Exam' ? addSubject(s, !edit) : [...slots, session(s)] })
                    }>
                    + Add{' '}
                    {s.kind === 'Class'
                      ? 'class'
                      : s.kind === 'ExamRoutine'
                        ? 'exam'
                        : s.kind === 'Exam'
                          ? 'subject'
                          : 'session'}
                  </button>
                  {end && ['Exam', 'ExamRoutine'].includes(s.kind) && (
                    <small role="status">
                      Plan runs {range(s.start, end)}. A later exam date extends it.
                    </small>
                  )}
                  {!routine && (
                    <div className="time-summary">
                      <strong>{duration(total)} scheduled</strong>
                      <span>
                        {total === target
                          ? 'Daily goal met'
                          : duration(Math.abs(target - total)) +
                            (total > target ? ' over goal' : ' left to plan')}
                      </span>
                    </div>
                  )}
                </>
              )}
              {step === 'review' && result && (
                <SchedulePreview
                  {...result}
                  busy={busy}
                  revise={(slots) => preview({ ...s, slots })}
                  undo={history.length ? () => preview(history.at(-1)!, true) : undefined}
                />
              )}
              {pending && (
                <small role="status">
                  {pending.saved
                    ? 'Draft saved · ' + new Date(pending.saved).toLocaleTimeString()
                    : 'Saving draft…'}
                </small>
              )}
            </div>
            <footer className="wrap">
              {(error || draftError) && (
                <p role="alert" className="w-full">
                  {error || draftError}
                </p>
              )}
              {step !== 'goal' || !edit ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    warn('');
                    go(step === 'review' ? 'times' : step === 'times' ? 'goal' : 'choose');
                  }}
                >
                  Back
                </button>
              ) : (
                <span />
              )}
              <button
                className="primary"
                disabled={busy || (step === 'review' && !!result?.preview.warnings.length)}
              >
                {busy
                  ? 'Checking…'
                  : step === 'goal'
                    ? 'Set timetable'
                    : step === 'times'
                      ? 'Preview plan'
                      : edit
                        ? 'Save changes'
                        : 'Create tracker'}
              </button>
            </footer>
          </form>
        )
      )}
    </Modal>
  );
}
