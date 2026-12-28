import { useState } from 'react';
import type { Task, Tracker } from './api';
import { Badge, Modal } from './Fields';
import { List, type Actions } from './tasks';
import type { Entry } from './Workspace';

export function Finder({
  tasks,
  trackers,
  entries,
  actions,
  visit,
  openEntry,
  close,
}: {
  tasks: Task[];
  trackers: Tracker[];
  entries: Entry[];
  actions: Actions;
  visit: (t: Tracker) => void;
  openEntry: (e: Entry) => void;
  close: () => void;
}) {
  const [query, search] = useState('');
  const term = query.toLowerCase().trim();
  const matches = (...values: (string | undefined)[]) =>
    values.some((v) => v?.toLowerCase().includes(term));
  const plans = trackers.filter((t) => matches(t.config.name, t.config.description));
  const rows = term
    ? tasks.filter((t) =>
        matches(
          t.title,
          t.details.notes,
          t.details.milestone,
          t.details.category,
          ...t.details.items,
        ),
      )
    : [];
  const notes = term
    ? entries.filter((e) =>
        matches(e.data.text, e.data.problem, e.data.topic, e.data.blockers, e.data.next_action),
      )
    : [];
  const [limit, more] = useState(15);
  return (
    <Modal title="Search workspace" close={close}>
      <div className="body stack">
        <input
          autoFocus
          aria-label="Search"
          placeholder="Trackers, tasks, checklists and notes"
          value={query}
          onChange={(e) => {
            search(e.target.value);
            more(15);
          }}
        />
        {term && (
          <small role="status">
            {plans.length + rows.length + notes.length === 0
              ? 'No matches. Try another word.'
              : plans.length +
                ' trackers · ' +
                rows.length +
                ' tasks · ' +
                notes.length +
                ' entries'}
          </small>
        )}
        {plans.slice(0, limit).map((t) => (
          <button key={t.id} onClick={() => visit(t)}>
            <Badge {...t.config} />
            {t.config.name}
          </button>
        ))}
        {notes.slice(0, limit).map((e) => (
          <button className="wrap" key={e.id} onClick={() => openEntry(e)}>
            <small>
              {e.day} · {e.kind}
            </small>
            {e.data.text.slice(0, 100)}
          </button>
        ))}
        {!!rows.length && <List actions={actions} dates tasks={rows.slice(0, limit)} />}
        {Math.max(plans.length, rows.length, notes.length) > limit && (
          <button onClick={() => more(limit + 20)}>Show more</button>
        )}
      </div>
    </Modal>
  );
}
