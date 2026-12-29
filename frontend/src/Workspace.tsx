import { useState } from 'react';
import { Plus, ArrowUpRight, Trash2 } from 'lucide-react';
import { groupedTasks } from './planning';
import { shift, pretty, api, type Task, type Tracker } from './api';
import { type Actions, states, eligible, percent } from './tasks';
import { Modal } from './Fields';
export type Entry = {
  id: string;
  kind: string;
  tracker_id: string | null;
  day: string;
  data: {
    text: string;
    problem: string;
    attempts: number;
    topic: string;
    difficulty: string;
    result: string;
    revisit: string | null;
    blockers: string;
    next_action: string;
    remind_at?: string;
  };
};
export function Board({ tasks, actions: a }: { tasks: Task[]; actions: Actions }) {
  const [expand, setExpand] = useState(false);
  const [scope, limit] = useState('Any date'),
    [column, choose] = useState('All');
  const filtered = tasks.filter(
    (t) =>
      scope === 'Any date' ||
      (scope === 'Today'
        ? t.day === a.today
        : scope === 'Next 7 days'
          ? t.day && t.day >= a.today && t.day < shift(a.today, 7)
          : !t.day || t.day >= shift(a.today, 7)),
  );
  const visible = expand ? filtered : groupedTasks(filtered);
  const columns = ['todo', 'doing', 'blocked', 'done'];
  const upcoming = tasks
    .filter((t) => t.due && t.details.milestone && eligible(t) && t.status !== 'done')
    .sort((x, y) => x.due!.localeCompare(y.due!))[0];
  return (
    <>
      {groupedTasks(tasks).length < tasks.length && (
        <button className="self-start" onClick={() => setExpand(!expand)}>
          {expand ? 'Group routine sessions' : 'Show all recurring sessions'}
        </button>
      )}
      <div className="between wrap">
        {upcoming && (
          <small>
            Next milestone · {upcoming.details.milestone} · {upcoming.due}
          </small>
        )}
        <select
          className="compact"
          aria-label="Board dates"
          value={scope}
          onChange={(e) => limit(e.target.value)}
        >
          {['Any date', 'Today', 'Next 7 days', 'Later or unscheduled'].map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </div>
      <div className="tabs board-filter">
        {['All', ...columns].map((s) => (
          <button key={s} aria-pressed={column === s} onClick={() => choose(s)}>
            {s === 'All' ? 'All' : states[s] + ' · ' + visible.filter((t) => t.status === s).length}
          </button>
        ))}
      </div>
      <div className="board">
        {columns.map((s) => {
          const rows = visible.filter((t) => t.status === s);
          return (
            <section
              data-hide={column !== 'All' && column !== s}
              className="card stack"
              key={s}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const id = e.dataTransfer.getData('application/devstride-task');
                if (visible.some((t) => t.id === id && s !== t.status))
                  a.mutate('/tasks/' + id, 'PATCH', { status: s });
              }}
            >
              <h3>
                {states[s]} · {rows.length}
              </h3>
              {rows.map((t) => (
                <div
                  className="tile stack"
                  key={t.id}
                  draggable
                  onDragStart={(e) => e.dataTransfer.setData('application/devstride-task', t.id)}
                >
                  <button className="plain" onClick={() => a.open(t)}>
                    {t.title}
                    <ArrowUpRight />
                  </button>
                  <small>
                    {t.details.milestone} {t.details.owner} {t.due && 'Due ' + pretty(t.due)}
                  </small>
                  {s === 'blocked' &&
                    (t.details.blocker ? (
                      <button className="plain" onClick={() => a.open(t)}>
                        <strong>Blocked · </strong>
                        {t.details.blocker}
                      </button>
                    ) : (
                      <form
                        className="stack"
                        onSubmit={(e) => {
                          e.preventDefault();
                          const blocker = String(
                            new FormData(e.currentTarget).get('reason') || '',
                          ).trim();
                          if (blocker) a.mutate('/tasks/' + t.id, 'PATCH', { blocker });
                        }}
                      >
                        <label>
                          What’s blocking this?
                          <textarea
                            required
                            name="reason"
                            maxLength={300}
                            placeholder="Waiting for mockups. Ask Sam on Friday."
                          />
                        </label>
                        <button>Save blocker</button>
                      </form>
                    ))}
                  <select
                    aria-label={'Status of ' + t.title}
                    value={s}
                    onChange={(e) => {
                      const status = e.target.value;
                      if (column !== 'All') choose(status);
                      a.mutate('/tasks/' + t.id, 'PATCH', { status });
                    }}
                  >
                    {Object.entries(states).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
              {!rows.length && <p>No tasks</p>}
            </section>
          );
        })}
      </div>
    </>
  );
}
export function Milestones({ tasks }: { tasks: Task[] }) {
  const groups = [...new Set(tasks.map((t) => t.details.milestone).filter(Boolean))];
  return (
    <div className="cards">
      {groups.map((g) => {
        const group = tasks.filter((t) => t.details.milestone === g && eligible(t));
        return (
          <section className="card stack" key={g}>
            <b>{g}</b>
            <p>
              {group.filter((t) => t.status === 'done').length} of {group.length} tasks ·{' '}
              {percent(group) ?? '–'}%
            </p>
            <progress value={percent(group) ?? 0} max={100} />
          </section>
        );
      })}
      {!groups.length && <p>Set a milestone on a task to group work here.</p>}
    </div>
  );
}
const labels: Record<string, string> = {
  problem: 'problem',
  review: 'weekly review',
  note: 'note',
  capture: 'idea',
};
export function Journal({
  entries,
  kind,
  tracker,
  actions: a,
}: {
  entries: Entry[];
  kind: string;
  tracker?: Tracker;
  actions: Actions;
}) {
  const rows = entries.filter((e) => e.kind === kind && (!tracker || tracker.id === e.tracker_id));
  const [selected, select] = useState<Entry | null | undefined>(),
    [error, warn] = useState('');
  const d = selected?.data;
  async function save(form: HTMLFormElement) {
    const data = Object.fromEntries(new FormData(form));
    try {
      const payload = {
        ...data,
        kind,
        tracker_id: tracker?.id || selected?.tracker_id || null,
        attempts: Number(data.attempts || 1),
        revisit: data.revisit || null,
      };
      await api(
        '/entries' + (selected ? '/' + selected.id : ''),
        selected ? 'PUT' : 'POST',
        payload,
      );
      select(undefined);
      await a.mutate('', '');
    } catch (e) {
      warn((e as Error).message);
    }
  }
  const independent = rows.filter((e) => e.data.result === 'independent').length,
    assisted = rows.filter((e) => e.data.result === 'assisted').length;
  return (
    <section className="card stack">
      <div className="between">
        <h3>
          {
            {
              problem: 'DSA practice',
              review: 'Weekly reviews',
              note: 'Notes',
              capture: 'Quick capture',
            }[kind]
          }
        </h3>
        <button
          onClick={() => {
            warn('');
            select(null);
          }}
        >
          <Plus />
          Add {labels[kind]}
        </button>
      </div>
      {kind === 'problem' && (
        <p>
          {independent + assisted} / {tracker?.config.goal} unique solves · {independent}{' '}
          independent · {assisted} assisted
        </p>
      )}
      {rows.length === 0 && <p>Nothing recorded yet.</p>}
      {rows.map((e) => (
        <div className="line" key={e.id} tabIndex={-1} id={'entry-' + e.id}>
          <div className="between">
            <small>
              {e.day} {e.data.problem}
            </small>
            <div className="row">
              {kind === 'capture' && (
                <button
                  onClick={() =>
                    a.open(undefined, e.day, undefined, e.data.text.slice(0, 160), e.id)
                  }
                >
                  Make task
                </button>
              )}
              <button
                onClick={() => {
                  warn('');
                  select(e);
                }}
              >
                Edit
              </button>
              <button
                className="icon"
                aria-label="Delete entry"
                onClick={() =>
                  confirm('Delete this entry?') && a.mutate('/entries/' + e.id, 'DELETE')
                }
              >
                <Trash2 />
              </button>
            </div>
          </div>
          <p className="whitespace-pre-wrap">{e.data.text}</p>
          {kind === 'problem' && (
            <small>
              {e.data.topic} · {e.data.result} · {e.data.attempts} attempts{' '}
              {e.data.revisit && '· revisit ' + e.data.revisit}
            </small>
          )}
          {kind === 'review' && (
            <p>
              Blockers · {e.data.blockers || 'None'}
              <br />
              Next · {e.data.next_action || 'None'}
            </p>
          )}
        </div>
      ))}
      {selected !== undefined && (
        <Modal title={(selected ? 'Edit ' : 'Add ') + labels[kind]} close={() => select(undefined)}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void save(e.currentTarget);
            }}
          >
            <div className="body stack">
              <label>
                Date
                <input type="date" required name="day" defaultValue={selected?.day || a.today} />
              </label>
              {kind === 'problem' && (
                <div className="fields">
                  <label>
                    Problem ID or URL
                    <input required name="problem" defaultValue={d?.problem} />
                  </label>
                  <label>
                    Topic
                    <input name="topic" defaultValue={d?.topic} />
                  </label>
                  <label>
                    Attempts
                    <input type="number" name="attempts" min={1} defaultValue={d?.attempts || 1} />
                  </label>
                  <label>
                    Difficulty
                    <select name="difficulty" defaultValue={d?.difficulty}>
                      {['easy', 'medium', 'hard'].map((x) => (
                        <option key={x}>{x}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Result
                    <select name="result" defaultValue={d?.result}>
                      {['attempted', 'independent', 'assisted'].map((x) => (
                        <option key={x}>{x}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Revisit
                    <input type="date" name="revisit" defaultValue={d?.revisit || ''} />
                  </label>
                </div>
              )}
              <label>
                {kind === 'review' ? 'Wins' : 'Details'}
                <textarea required name="text" defaultValue={d?.text} />
              </label>
              {kind === 'review' && (
                <>
                  <label>
                    Blockers
                    <textarea name="blockers" defaultValue={d?.blockers} />
                  </label>
                  <label>
                    Next actions
                    <textarea name="next_action" defaultValue={d?.next_action} />
                  </label>
                </>
              )}
              {error && <p role="alert">{error}</p>}
            </div>
            <footer>
              <button className="primary">Save</button>
            </footer>
          </form>
        </Modal>
      )}
    </section>
  );
}
