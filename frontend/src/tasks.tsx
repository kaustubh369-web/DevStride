import { useState } from 'react';
import { CalendarClock, Circle, CheckCircle2, Play, Plus, Trash2, Clock3 } from 'lucide-react';
import { api, clock, duration, pretty, type Task, type Tracker } from './api';
import { Badge, Check, Modal } from './Fields';

export const states: Record<string, string> = {
  todo: 'To do',
  doing: 'In progress',
  blocked: 'Blocked',
  done: 'Complete',
  skipped: 'Skipped',
};
export function eligible(t: Task) {
  return !t.details?.event && !['archived', 'skipped'].includes(t.status);
}
export function percent(tasks: Task[]) {
  let total = 0,
    done = 0;
  for (const t of tasks.filter(eligible)) {
    const d = t.details;
    total += Math.max(1, d.items.length) * d.weight;
    done += (d.items.length ? d.checked.length : Number(t.status === 'done')) * d.weight;
  }
  return total ? Math.round((100 * done) / total) : null;
}
export type Actions = {
  trackers: Tracker[];
  today: string;
  open: (t?: Task, day?: string, trackerId?: string, title?: string, captureId?: string) => void;
  mutate: (url: string, method: string, data?: unknown) => Promise<void>;
  move: (task: Task) => void;
  start: (tracker: string, t?: string) => void;
};
export function List({
  tasks,
  actions: a,
  dates = false,
}: {
  tasks: Task[];
  actions: Actions;
  dates?: boolean;
}) {
  if (!tasks.length)
    return (
      <div className="empty">
        No tasks here yet.
        <button onClick={() => a.open()}>
          <Plus />
          Add task
        </button>
      </div>
    );
  return (
    <div>
      {tasks.map((t) => {
        const p = a.trackers.find((x) => x.id === t.tracker_id)?.config;
        if (!p) return null;
        if (t.details.event)
          return (
            <div className="task row" key={t.id}>
              <span className="badge">◆</span>
              <button className="taskbody" onClick={() => a.open(t)}>
                <strong>{t.title}</strong>
                <small>{dates && t.day ? pretty(t.day) + ' · ' : ''}All day</small>
              </button>
            </div>
          );
        const complete = t.status === 'done';
        const late = !complete && t.due && t.due < a.today && eligible(t);
        return (
          <div className={'task row ' + (complete ? 'complete' : '')} key={t.id}>
            <button
              aria-label={(complete ? 'Reopen ' : 'Complete ') + t.title}
              className="icon check"
              onClick={() =>
                a.mutate('/tasks/' + t.id, 'PATCH', { status: complete ? 'todo' : 'done' })
              }
            >
              {complete ? <CheckCircle2 /> : <Circle />}
            </button>
            <button className="taskbody" onClick={() => a.open(t)}>
              <span>
                <strong>{t.title}</strong>
                <small className="row">
                  <i style={{ background: p.color }} />
                  {p.name}
                  {t.details.items.length > 0 &&
                    ' · ' + t.details.checked.length + '/' + t.details.items.length}
                  {t.status !== 'todo' && !complete && ' · ' + states[t.status]}
                </small>
              </span>
              <span className="right">
                <small className={late ? 'warning' : ''}>
                  {late
                    ? 'Overdue'
                    : dates && t.day
                      ? pretty(t.day)
                      : t.day
                        ? t.starts
                          ? clock(t.starts, p.timezone)
                          : 'Any time'
                        : 'Unscheduled'}
                </small>
                <small>{t.minutes > 0 && duration(t.minutes)}</small>
              </span>
            </button>
            {!complete && (
              <button
                className="icon"
                aria-label={'Reschedule ' + t.title}
                title="Reschedule"
                onClick={() => a.move(t)}
              >
                <CalendarClock />
              </button>
            )}
            <button
              className="icon play"
              aria-label={'Focus on ' + t.title}
              onClick={() => a.start(t.tracker_id, t.id)}
            >
              <Play size={15} />
            </button>
          </div>
        );
      })}
    </div>
  );
}
type Editor = { task?: Task; day?: string; trackerId?: string; title?: string; captureId?: string };
export function TaskEditor({
  editor,
  actions: a,
  close,
  reload,
}: {
  editor: Editor;
  actions: Actions;
  close: () => void;
  reload: () => Promise<void>;
}) {
  const t = editor.task,
    d = t?.details;
  const [status, setStatus] = useState(t?.status);
  const [id, track] = useState(
    t?.tracker_id || editor.trackerId || a.trackers.find((x) => x.status === 'active')?.id || '',
  );
  const p = a.trackers.find((v) => v.id === id)?.config;
  const [items, set] = useState(d?.items || []),
    [checked, check] = useState(d?.checked || []),
    [extra, write] = useState(''),
    [error, warn] = useState(''),
    [busy, wait] = useState(false);
  const time =
    t?.starts && p
      ? new Date(t.starts).toLocaleTimeString('en-GB', {
          timeZone: p.timezone,
          hour: '2-digit',
          minute: '2-digit',
        })
      : '';
  const [allow, confirmOverlap] = useState(false);
  async function save(form: HTMLFormElement) {
    const data = Object.fromEntries(new FormData(form)) as Record<string, string>;
    const work = {
      title: data.title,
      minutes: +data.minutes || 1,
      at: data.at || null,
      due: data.due || null,
      items: extra.trim() ? [...items, extra.trim()] : items,
      category: data.category,
      milestone: data.milestone,
      weight: +data.weight,
      lead: data.lead === '' ? null : +data.lead,
      allow_overlap: allow,
    };
    wait(true);
    try {
      if (!t)
        await api('/tasks', 'POST', {
          ...work,
          capture_id: editor.captureId,
          on: data.day || null,
          tracker_id: id,
        });
      else {
        const changes: Record<string, unknown> = {
          ...work,
          day: data.day || null,
          checked,
          owner: data.owner,
          blocker: data.blocker,
          stage: data.stage,
          evidence: data.evidence,
          notes: data.notes,
          confidence: data.confidence ? +data.confidence : undefined,
        };
        if (t.minutes === 0) delete changes.minutes;
        if (t.status !== data.status) changes.status = data.status;
        if (
          changes.day === t.day &&
          data.at === time &&
          (+data.minutes === t.minutes || !t.minutes)
        ) {
          delete changes.day;
          delete changes.at;
          delete changes.minutes;
        }
        if (t.title === data.title) delete changes.title;
        if (t.due === changes.due) delete changes.due;
        await api('/tasks/' + t.id, 'PATCH', changes);
      }
      await reload();
      close();
    } catch (e) {
      warn((e as Error).message);
    } finally {
      wait(false);
    }
  }
  return (
    <Modal title={t ? 'Task details' : 'New task'} close={close}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void save(e.currentTarget);
        }}
      >
        <div className="body stack">
          <label>
            Task name
            <input
              name="title"
              required
              autoFocus
              defaultValue={t?.title || editor.title}
              maxLength={160}
            />
          </label>
          <label>
            Tracker
            <select required value={id} disabled={!!t} onChange={(e) => track(e.target.value)}>
              <option value="">Select tracker</option>
              {a.trackers
                .filter((v) => v.status === 'active' || v.id === id)
                .map((v) => (
                  <option value={v.id} key={v.id}>
                    {v.config.name}
                  </option>
                ))}
            </select>
          </label>
          <div className="fields">
            <label>
              Scheduled date
              <input
                type="date"
                name="day"
                defaultValue={t ? t.day || '' : editor.day || a.today}
              />
            </label>
            {t && (
              <label>
                Status
                <select
                  name="status"
                  defaultValue={t.status}
                  onChange={(e) => setStatus(e.target.value)}
                >
                  {Object.entries(states).map(([v, s]) => (
                    <option key={v} value={v}>
                      {s}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
          {t && (
            <label hidden={status !== 'blocked' && !d?.blocker}>
              Blocker and next step
              <input name="blocker" maxLength={300} defaultValue={d?.blocker} />
            </label>
          )}
          <details>
            <summary>
              Time, deadline and milestone · {t?.minutes ?? 30} min {t?.due && ' · Due ' + t.due}
            </summary>
            <div className="fields mt-4">
              {' '}
              <label>
                Start · {p?.timezone}
                <input type="time" name="at" defaultValue={time} />
              </label>
              <label>
                Minutes
                <input
                  type="number"
                  name="minutes"
                  disabled={t?.minutes === 0}
                  required
                  min="1"
                  max="1440"
                  defaultValue={t?.minutes ?? 30}
                />
              </label>
              <label>
                Due date
                <input type="date" name="due" defaultValue={t?.due || ''} />
              </label>
              <label>
                Milestone
                <input name="milestone" defaultValue={d?.milestone} />
              </label>
            </div>
          </details>
          {t?.original_due && <small>Original deadline · {t.original_due}</small>}
          <b>Checklist</b>
          {items.map((item, i) => (
            <div className="between" key={i}>
              <Check
                label={item}
                value={checked.includes(item)}
                set={(v) => check(v ? [...checked, item] : checked.filter((k) => k !== item))}
              />
              <button
                type="button"
                className="icon"
                aria-label="Remove item"
                onClick={() => {
                  set(items.filter((x) => x !== item));
                  check(checked.filter((k) => k !== item));
                }}
              >
                <Trash2 />
              </button>
            </div>
          ))}
          <div className="row">
            <input
              aria-label="Checklist item"
              value={extra}
              placeholder="Add a checklist item"
              onChange={(e) => write(e.target.value)}
            />
            <button
              type="button"
              aria-label="Add checklist item"
              onClick={() => {
                if (extra.trim()) {
                  set([...items, extra.trim()]);
                  write('');
                }
              }}
            >
              <Plus />
            </button>
          </div>
          <details>
            <summary>More options {t ? '· notes and evidence' : ''}</summary>
            <div className="fields mt-4">
              <label>
                Weight
                <input
                  name="weight"
                  type="number"
                  min="1"
                  max="100"
                  required
                  defaultValue={d?.weight || 1}
                />
              </label>
              <label>
                Category
                <input name="category" defaultValue={d?.category} />
              </label>
              <label>
                Reminder lead · minutes
                <input
                  name="lead"
                  type="number"
                  min="-1"
                  max="10080"
                  placeholder="Default · −1 disables"
                  defaultValue={d?.lead ?? ''}
                />
              </label>
              {t && (
                <>
                  <label>
                    Confidence · 1 to 5
                    <input
                      type="number"
                      name="confidence"
                      min={1}
                      max={5}
                      defaultValue={d?.confidence}
                    />
                  </label>
                  <label>
                    Owner
                    <input name="owner" defaultValue={d?.owner} />
                  </label>

                  <label>
                    Evidence link
                    <input type="url" name="evidence" defaultValue={d?.evidence} />
                  </label>
                  <label>
                    Stage
                    <select name="stage" defaultValue={d?.stage}>
                      <option value="">None</option>
                      {['learning', 'practised', 'demonstrated'].map((s) => (
                        <option key={s}>{s}</option>
                      ))}
                    </select>
                  </label>
                  <label className="full">
                    Notes
                    <textarea name="notes" defaultValue={d?.notes} />
                  </label>
                </>
              )}
            </div>
          </details>
          {error && <p role="alert">{error}</p>}
          {error.includes('conflict') && (
            <Check label="Allow this overlap" value={allow} set={confirmOverlap} />
          )}
        </div>
        <footer>
          {t && (
            <button
              type="button"
              className="danger"
              onClick={async () => {
                if (confirm('Archive this task? Logs are preserved.')) {
                  await a.mutate('/tasks/' + t.id, 'DELETE');
                  close();
                }
              }}
            >
              Archive
            </button>
          )}
          <button className="primary" disabled={busy}>
            Save task
          </button>
        </footer>
      </form>
    </Modal>
  );
}
