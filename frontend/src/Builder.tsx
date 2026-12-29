import { QuickFields, StartMenu } from './QuickStart';
import { SchedulePreview } from './SchedulePreview';
import { newSetup, starters, type Kind, type Setup } from './quickPlans';
import { useRef, useEffect, useState } from 'react';
import { Plus, Trash2, ArrowRight, CheckCircle2 } from 'lucide-react';
import {
  api,
  blank,
  emptyRule,
  shift,
  weekdays,
  type Plan,
  type Tracker,
  type Preview,
  type Library,
} from './api';
import { restoreSetup, applySetup } from './guided';
import { Check, icons, Modal, Zone } from './Fields';
import { dates, RuleForm } from './RuleForm';

const advancedSteps = ['Details', 'Schedule', 'Tasks', 'Preview'] as const;
type Step = 'Start' | 'Quick' | (typeof advancedSteps)[number];

import type { SavedDraft } from './useDrafts';
type Props = {
  pending?: SavedDraft;
  draftError: string;
  remember: (s?: Setup) => void | Promise<void>;
  starter?: Kind;
  budget: number;
  timezone: string;
  library: Library;
  initial?: Plan;
  edit?: Tracker;
  extend?: boolean;
  close: () => void;
  saved: (id: string, kind: string) => void;
};
export function Builder({
  starter,
  pending: record,
  draftError,
  remember,
  budget,
  timezone,
  library,
  initial,
  edit,
  extend,
  close,
  saved,
}: Props) {
  const pending = record?.setup;
  const [resuming, resume] = useState(false);
  const [recovered] = useState(() => (extend ? undefined : restoreSetup(edit?.config || initial)));
  const needsDecision = !!pending && !resuming && (!edit || recovered);
  const [p, set] = useState(initial || edit?.config || blank(timezone)),
    [step, go] = useState<Step>(
      starter || recovered ? 'Quick' : extend ? 'Tasks' : initial || edit ? 'Details' : 'Start',
    );
  const [selected, pick] = useState(0),
    [preview, show] = useState<Preview>(),
    [error, warn] = useState(''),
    [busy, wait] = useState(false);
  const [quick, setQuick] = useState<Setup | undefined>(() =>
    starter ? newSetup(starter, timezone) : recovered,
  );
  const [imported, setImported] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    form.current?.closest('dialog')?.scrollTo(0, 0);
  }, [step]);
  useEffect(() => {
    if (error) form.current?.querySelector('[role="alert"]')?.scrollIntoView({ block: 'center' });
  }, [error]);
  function select(kind: Kind) {
    setQuick(quick?.kind === kind ? quick : newSetup(kind, timezone));
    setImported(false);
    warn('');
    go('Quick');
  }
  function loaded(plan: Plan, result: Preview) {
    set(plan);
    show(result);
    setImported(true);
    pick(0);
    warn('');
    go('Preview');
  }
  const patch = (data: Partial<Plan>) => set({ ...p, ...data });
  function choose(source: Partial<Plan>) {
    setQuick(undefined);
    setImported(false);
    pick(0);
    const plan = { ...blank(timezone), ...source };
    plan.rules = plan.rules.map((r) => ({ ...emptyRule(), ...r }));
    set(plan);
    go('Details');
    warn('');
  }
  async function adjust(key: string, minutes: number) {
    if (busy) return;
    wait(true);
    warn('');
    const next = { ...p, adjustments: { ...p.adjustments, [key]: minutes } };
    try {
      const result = await api<Preview>('/planner/preview', 'POST', {
        plan: next,
        tracker_id: edit?.id,
      });
      set(next);
      show(result);
    } catch (e) {
      warn((e as Error).message);
    } finally {
      wait(false);
    }
  }
  async function submit(rename = true) {
    warn('');
    if (busy || needsDecision || step === 'Start') return;
    if (step === 'Details' || step === 'Schedule') {
      go(step === 'Details' ? 'Schedule' : 'Tasks');
      return;
    }
    wait(true);
    const data = { plan: p, tracker_id: edit?.id, extend };
    try {
      if ((step === 'Quick' || !rename) && quick) {
        data.plan = applySetup(quick, edit?.config || initial, rename);
        set(data.plan);
        pick(0);
        setImported(false);
      }
      if (step === 'Tasks' || step === 'Quick' || !rename) {
        show(await api<Preview>('/planner/preview', 'POST', data));
        go('Preview');
      } else {
        const t = await api<Tracker>('/trackers', 'POST', {
          ...data,
          fingerprint: preview?.fingerprint,
        });
        if (!initial && quick && !imported && record) await remember();
        saved(t.id, t.config.kind);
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
      title={
        step === 'Preview'
          ? 'Review schedule'
          : step === 'Quick' && quick
            ? starters[quick.kind].name
            : edit
              ? extend
                ? 'Extend schedule'
                : 'Edit tracker'
              : 'New tracker'
      }
      close={close}
    >
      {step !== 'Start' && step !== 'Quick' && !(step === 'Preview' && (quick || imported)) && (
        <div className="steps">
          {advancedSteps.map((s) => (
            <span key={s} className={step === s ? 'active' : ''}>
              {s}
            </span>
          ))}
        </div>
      )}
      {draftError && <p role="alert">{draftError}</p>}
      {pending && (
        <small className="body" role="status">
          {edit ? 'Edit · ' + edit.config.name : 'New tracker'} ·{' '}
          {record?.saved
            ? 'Draft saved ' + new Date(record.saved).toLocaleString()
            : 'Saving draft…'}
        </small>
      )}
      <form
        ref={form}
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        {(step === 'Start' || needsDecision) && pending && (
          <div className="body between wrap">
            <button
              type="button"
              onClick={() => {
                resume(true);
                setQuick(pending);
                go('Quick');
              }}
            >
              Resume {starters[pending.kind].name} draft
              {edit && record?.revision !== edit.revision
                ? ' over newer plan · review before saving'
                : ''}
            </button>
            <button
              type="button"
              onClick={() => {
                remember();
                resume(false);
                setQuick(edit ? recovered : starter ? newSetup(starter, timezone) : undefined);
              }}
            >
              Discard draft
            </button>
          </div>
        )}
        {!needsDecision && (
          <>
            {step === 'Start' && <StartMenu {...{ library, select, loaded }} custom={choose} />}
            {step === 'Quick' && quick && (
              <QuickFields
                s={quick}
                editing={!!edit}
                set={(v) => {
                  setQuick(v);
                  if (!initial) {
                    resume(true);
                    remember(v);
                  }
                }}
                {...{ budget, loaded }}
              />
            )}
            <div className={step === 'Start' || step === 'Quick' ? '' : 'body stack'} key={step}>
              {step === 'Details' && (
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
                    <input
                      type="color"
                      value={p.color}
                      onChange={(e) => patch({ color: e.target.value })}
                    />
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
                  <Check
                    label="Enable reminders"
                    value={p.alerts}
                    set={(alerts) => patch({ alerts })}
                  />
                </div>
              )}
              {step === 'Schedule' && (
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
                            days: p.days.includes(i)
                              ? p.days.filter((v) => v !== i)
                              : [...p.days, i],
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
                      An earlier closing time continues into the next day. Equal quiet times disable
                      quiet hours.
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
                    {(p.kind === 'DSA' || p.rules.some((r) => r.category?.includes('DSA'))) && (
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
                    )}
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
              {step === 'Tasks' && (
                <>
                  <div className="between">
                    <h3>
                      {extend ? 'Continue with current rules' : p.rules.length + ' task rules'}
                    </h3>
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
                        set={(r) =>
                          patch({ rules: p.rules.map((item, i) => (i === selected ? r : item)) })
                        }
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
              {step === 'Preview' && preview && (
                <>
                  {quick &&
                    edit &&
                    p.rules.some((r) =>
                      edit.config.rules.some((x) => x.id === r.id && x.title !== r.title),
                    ) && (
                      <section className="card stack">
                        <b>Renamed lessons keep their progress</b>
                        {p.rules.map((r) => {
                          const old = edit.config.rules.find((x) => x.id === r.id);
                          return old && old.title !== r.title ? (
                            <small key={r.id}>
                              {old.title} → {r.title}
                            </small>
                          ) : null;
                        })}
                        <button type="button" disabled={busy} onClick={() => void submit(false)}>
                          Treat changed names as new tasks
                        </button>
                      </section>
                    )}
                  <SchedulePreview
                    adjust={extend ? undefined : adjust}
                    previous={edit?.config}
                    p={p}
                    preview={preview}
                    customize={quick || imported ? () => choose(p) : undefined}
                  />
                </>
              )}
            </div>
            {error && <p role="alert">{error}</p>}
            {step !== 'Start' && (
              <footer>
                {!extend && (
                  <button
                    type="button"
                    onClick={() => {
                      if (step === 'Preview' && quick) go('Quick');
                      else if (step === 'Preview' && imported) go('Start');
                      else if (step === 'Preview') go('Tasks');
                      else if (step === 'Tasks') go('Schedule');
                      else if (step === 'Schedule') go('Details');
                      else if (edit || initial) close();
                      else go('Start');
                      warn('');
                    }}
                    disabled={busy || (!!edit && step === 'Details')}
                  >
                    {step === 'Quick' && (edit || initial) ? 'Cancel' : 'Back'}
                  </button>
                )}
                <button
                  className="primary"
                  disabled={
                    busy ||
                    (step === 'Schedule' && !p.days.length) ||
                    (step === 'Tasks' && p.rules.some((r) => !r.title.trim()))
                  }
                >
                  {busy
                    ? 'Working…'
                    : step === 'Preview'
                      ? edit
                        ? 'Save changes'
                        : 'Create tracker'
                      : step === 'Tasks' || step === 'Quick'
                        ? 'Preview plan'
                        : 'Continue'}
                  {step === 'Preview' ? <CheckCircle2 /> : <ArrowRight />}
                </button>
              </footer>
            )}
          </>
        )}
      </form>
    </Modal>
  );
}
