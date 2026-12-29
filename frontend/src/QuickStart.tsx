import { useState, useRef } from 'react';
import {
  BookOpen,
  ChevronRight,
  CodeXml,
  GraduationCap,
  Heart,
  Layers,
  Plus,
  Rocket,
  SlidersHorizontal,
  Trash2,
  Upload,
  CalendarDays,
} from 'lucide-react';
import {
  blank,
  emptyRule,
  type Rule,
  duration,
  shift,
  weekdays,
  type Plan,
  type Preview,
  type Library,
  api,
} from './api';
import {
  starters,
  group,
  lines,
  finalDate,
  dayCount,
  type Setup,
  type Kind,
  type Group,
} from './quickPlans';
import './quick.css';

const symbols = {
  Exam: GraduationCap,
  Project: Rocket,
  Roadmap: Layers,
  Learning: BookOpen,
  DSA: CodeXml,
  Habit: Heart,
};
export function Starters({ select }: { select: (kind: Kind) => void }) {
  return (
    <div className="starter-grid">
      {(Object.keys(starters) as Kind[]).map((kind) => {
        const { name, hint, color } = starters[kind],
          Icon = symbols[kind];
        return (
          <button type="button" className="starter" key={kind} onClick={() => select(kind)}>
            <span className="starter-symbol" style={{ background: color + '1a', color }}>
              <Icon size={22} />
            </span>
            <span>
              <strong>{name}</strong>
              <small>{hint}</small>
            </span>
            <ChevronRight size={16} />
          </button>
        );
      })}
    </div>
  );
}

export function ImportPlan({ loaded }: { loaded: (plan: Plan, preview: Preview) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const [busy, wait] = useState(false),
    [error, warn] = useState('');
  return (
    <div className="import-plan">
      <input
        hidden
        ref={ref}
        type="file"
        aria-label="Tracker file"
        accept=".json,application/json"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (!file) return;
          warn('');
          wait(true);
          try {
            if (file.size > 1900000) throw Error('Choose a file under 1.9 MB.');
            const raw = JSON.parse(await file.text());
            if (!Array.isArray(raw?.rules) || !raw.start || raw.rules.length > 750)
              throw Error('Choose a DevStride plan exported as JSON.');
            const plan: Plan = {
              ...blank('UTC'),
              ...raw,
              rules: raw.rules.map((rule: Rule) => ({ ...emptyRule(), ...rule })),
            };
            const preview = await api<Preview>('/planner/preview', 'POST', { plan });
            loaded(plan, preview);
          } catch (err) {
            warn('Could not open the plan. ' + (err as Error).message);
          } finally {
            wait(false);
          }
        }}
      />
      <button className="link" disabled={busy} type="button" onClick={() => ref.current?.click()}>
        <Upload />
        {busy ? 'Checking file…' : 'Import a plan (.json)'}
      </button>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}

export function StartMenu({
  library,
  select,
  custom,
  loaded,
}: {
  library: Library;
  select: (kind: Kind) => void;
  custom: (source: Partial<Plan>) => void;
  loaded: (plan: Plan, preview: Preview) => void;
}) {
  return (
    <div className="body stack simple-start">
      <h3>What are you planning?</h3>
      <Starters select={select} />
      <div className="starter-links">
        <button className="link" type="button" onClick={() => custom({})}>
          <Plus />
          Blank tracker · Advanced
        </button>
        <ImportPlan loaded={loaded} />
      </div>
      {library.personal.length > 0 && (
        <>
          <h3>Your saved plans</h3>
          {library.personal.map((t) => (
            <button type="button" key={t.id} onClick={() => custom(t.config)}>
              {t.name}
              <ChevronRight />
            </button>
          ))}
        </>
      )}
      {library.builtins
        .filter((t) => !(t.kind && t.kind in starters))
        .map(({ duration, ...t }) => (
          <button type="button" key={t.name} onClick={() => custom(t)}>
            {t.name}
          </button>
        ))}
    </div>
  );
}

export function QuickFields({
  s,
  editing,
  set,
  loaded,
  budget,
}: {
  s: Setup;
  editing?: boolean;
  set: (s: Setup) => void;
  loaded: (p: Plan, preview: Preview) => void;
  budget: number;
}) {
  const patch = (v: Partial<Setup>) => set({ ...s, ...v });
  const change = (i: number, v: Partial<Group>) =>
    patch({ groups: s.groups.map((g, j) => (i === j ? { ...g, ...v } : g)) });
  const { kind } = s,
    exam = kind === 'Exam',
    project = kind === 'Project',
    habit = kind === 'Habit',
    road = kind === 'Roadmap';
  const repeated = habit || road || kind === 'DSA',
    end = finalDate(s);
  const count = dayCount(s.start, end),
    total = s.groups.reduce((n, g) => n + lines(g.list).length, 0);
  const unit = exam ? 'lesson' : project ? 'task' : repeated ? 'activity' : 'topic';
  const captions = {
    Exam: 'Syllabus or lesson plan',
    Project: 'What needs to get done?',
    Learning: 'What do you want to learn?',
    Habit: 'What habit are you building?',
    DSA: 'Daily practice',
    Roadmap: 'What will you work on each day?',
  };
  const examples = {
    Exam: 'Unit 1 · Probability\nUnit 2 · Distributions\nPast paper',
    Project: 'Design the home page\nBuild the login form\nTest on mobile',
    Learning: 'Introduction\nFirst exercise\nBuild a small example',
    Habit: 'Read before bed',
    DSA: 'Solve problems\nReview mistakes',
    Roadmap: 'Coding practice\nLearn a skill\nBuild a project\nReview the day',
  };
  return (
    <div className="body stack quick-fields">
      {editing && (
        <small>
          Change the plan here. Completed and pinned sessions stay in place. Edit a task directly to
          change just that session.
        </small>
      )}
      {road && !editing && (
        <div className="private-plan">
          <div>
            <strong>Already have your 90-day plan?</strong>
            <small>Keep your exact dates, exams and overnight sessions.</small>
          </div>
          <ImportPlan loaded={loaded} />
        </div>
      )}
      {(project || kind === 'Learning' || road) && (
        <label>
          {project ? 'Project name' : road ? 'Roadmap name' : 'Course or skill'}
          <input
            autoFocus
            required
            maxLength={100}
            value={s.name}
            onChange={(e) => patch({ name: e.target.value })}
            placeholder={
              project ? 'e.g. Student portal' : road ? 'e.g. My next 90 days' : 'e.g. Learn Python'
            }
          />
        </label>
      )}
      {s.groups.map((g, i) => {
        const grouped = exam || (project && (s.groups.length > 1 || !!g.date || !!g.name));
        return (
          <section className={grouped ? 'topic-card' : 'stack'} key={i}>
            {grouped && (
              <div className="between">
                <strong className="group-title">
                  {exam ? 'Subject' : 'Milestone'} {i + 1}
                </strong>
                {s.groups.length > 1 && (
                  <button
                    type="button"
                    className="icon"
                    aria-label={'Remove ' + (exam ? 'subject ' : 'milestone ') + (i + 1)}
                    onClick={() => patch({ groups: s.groups.filter((_, j) => i !== j) })}
                  >
                    <Trash2 />
                  </button>
                )}
              </div>
            )}
            {grouped && (
              <div className="fields">
                <label>
                  {exam ? 'Subject name' : 'Milestone name'}
                  <input
                    required
                    autoFocus={exam && i === 0}
                    maxLength={80}
                    value={g.name}
                    placeholder={exam ? 'e.g. Statistics' : 'e.g. Prototype'}
                    onChange={(e) => change(i, { name: e.target.value })}
                  />
                </label>
                <label>
                  {exam ? 'Exam date' : 'Due date (optional)'}
                  <input
                    required={exam}
                    type="date"
                    value={g.date}
                    min={s.start ? (exam ? shift(s.start, 1) : s.start) : undefined}
                    max={s.end || undefined}
                    onChange={(e) => change(i, { date: e.target.value })}
                  />
                </label>
              </div>
            )}
            <label>
              {captions[kind]}
              {habit ? (
                <input
                  required
                  maxLength={100}
                  value={g.list}
                  onChange={(e) => change(i, { list: e.target.value })}
                  placeholder={examples[kind]}
                />
              ) : (
                <textarea
                  required
                  rows={3}
                  placeholder={examples[kind]}
                  value={g.list}
                  onChange={(e) => change(i, { list: e.target.value })}
                />
              )}
            </label>
            {exam && (
              <button
                type="button"
                disabled={!g.list.trim() || lines(g.list).includes('Final revision')}
                onClick={() => change(i, { list: g.list.trimEnd() + '\nFinal revision' })}
              >
                + Add final revision
              </button>
            )}
            {!habit && (
              <small>
                Paste one {unit} per line.
                {repeated
                  ? s.lengths.length
                    ? ' Adjust each activity in Options.'
                    : ' Daily time is split evenly.'
                  : s.hours > 0
                    ? ' Allow ' +
                      duration(Math.min(s.session, Math.round(s.hours * 60))).trim() +
                      ' per ' +
                      unit +
                      '.'
                    : ''}
              </small>
            )}
          </section>
        );
      })}
      {(exam || project) && (
        <button
          type="button"
          className="add-group"
          onClick={() => patch({ groups: [...s.groups, group()] })}
        >
          <Plus />
          {exam ? 'Add subject' : 'Add milestone'}
        </button>
      )}
      {!editing && s.start === shift(blank(s.timezone).start, 1) && (
        <small>
          Starting tomorrow. To begin today, change the date and choose a later time in Options.
        </small>
      )}
      <div className="timing">
        <label>
          Start date
          <input
            type="date"
            required
            value={s.start}
            onChange={(e) => {
              const start = e.target.value;
              patch({ start, ...(road && start && count === 90 ? { end: shift(start, 89) } : {}) });
            }}
          />
        </label>
        <label>
          {project ? 'Project deadline' : habit ? 'End date (optional)' : 'End date'}
          <input
            type="date"
            required={!habit}
            value={end}
            min={s.start}
            onChange={(e) => patch({ end: e.target.value })}
          />
        </label>
        <label>
          {exam ? 'Study hours per day' : project ? 'Work hours per day' : 'Hours per day'}
          <input
            type="number"
            required
            step="0.25"
            min={0.25}
            max={24}
            value={s.hours || ''}
            onChange={(e) => patch({ hours: Number(e.target.value) })}
          />
        </label>
      </div>
      {exam && (
        <small>
          Study ends before each exam. Exam days stay free.{' '}
          {s.end ? '' : 'Your last exam sets the end date unless you change it.'}
        </small>
      )}
      {kind === 'DSA' && (
        <label>
          Problems to solve
          <input
            type="number"
            min={1}
            max={100000}
            required
            value={s.goal || ''}
            onChange={(e) => patch({ goal: Number(e.target.value) })}
          />
        </label>
      )}
      <details className="quick-options">
        <summary>
          <SlidersHorizontal size={16} />
          Options · days, breaks, start time{road ? ' and activity minutes' : ''}
          {!repeated ? ' and session length' : ''}
        </summary>
        <div className="steps">
          {weekdays.map((d, i) => (
            <button
              key={d}
              type="button"
              aria-label={d}
              aria-pressed={s.weekdays.includes(i)}
              onClick={() =>
                patch({
                  weekdays: s.weekdays.includes(i)
                    ? s.weekdays.filter((v) => v !== i)
                    : [...s.weekdays, i],
                })
              }
            >
              {d.slice(0, 2)}
            </button>
          ))}
        </div>
        <div className="fields">
          <label>
            Start at
            <input
              required
              type="time"
              value={s.opens}
              onChange={(e) => patch({ opens: e.target.value })}
            />
          </label>
          {!repeated && (
            <label>
              Time per {unit}
              <select
                value={s.session}
                onChange={(e) => patch({ session: Number(e.target.value) })}
              >
                {[15, 30, 45, 60, 90, 120].map((v) => (
                  <option key={v} value={v}>
                    {duration(v)}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
        <label>
          Add a rest day
          <input
            type="date"
            min={s.start}
            max={end || undefined}
            value=""
            onChange={(e) => {
              const day = e.target.value;
              if (day && !s.rest.includes(day)) patch({ rest: [...s.rest, day].sort() });
            }}
          />
        </label>
        <div className="row wrap">
          {s.rest.map((d) => (
            <button
              type="button"
              key={d}
              aria-label={'Remove rest day ' + d}
              onClick={() => patch({ rest: s.rest.filter((x) => x !== d) })}
            >
              {d} ×
            </button>
          ))}
        </div>
        {road && total > 0 && (
          <>
            <button
              type="button"
              onClick={() =>
                patch({
                  lengths: s.lengths.length
                    ? []
                    : lines(s.groups[0].list).map(
                        (_, i) =>
                          Math.floor((s.hours * 60) / total) + Number(i < (s.hours * 60) % total),
                      ),
                })
              }
            >
              {s.lengths.length ? 'Split time evenly' : 'Set minutes per activity'}
            </button>
            {s.lengths.length > 0 && (
              <div className="fields">
                {lines(s.groups[0].list).map((title, i) => (
                  <label key={i}>
                    {title} · minutes
                    <input
                      type="number"
                      min="1"
                      value={s.lengths[i] || ''}
                      onChange={(e) =>
                        patch({
                          lengths: lines(s.groups[0].list).map((_, j) =>
                            j === i ? Number(e.target.value) : s.lengths[j] || 0,
                          ),
                        })
                      }
                    />
                  </label>
                ))}
              </div>
            )}
          </>
        )}
        {exam && (
          <label>
            Tracker name (optional)
            <input
              value={s.name}
              maxLength={100}
              placeholder="Exam prep"
              onChange={(e) => patch({ name: e.target.value })}
            />
          </label>
        )}
      </details>
      {s.hours * 60 > budget && (
        <p className="warning">
          Your daily limit across trackers is {duration(budget)}. Adjust it in Settings to fit
          longer days.
        </p>
      )}
      <div className="plan-summary">
        <CalendarDays size={17} />
        {total} {total === 1 ? unit : unit === 'activity' ? 'activities' : unit + 's'}
        {count > 0 ? ' · ' + count + (count === 1 ? ' day' : ' days') : ''}
        {s.hours > 0
          ? (repeated ? ' · ' : ' · up to ') + duration(Math.round(s.hours * 60)).trim() + '/day'
          : ''}
      </div>
    </div>
  );
}
