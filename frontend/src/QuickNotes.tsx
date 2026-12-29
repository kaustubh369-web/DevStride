import { useState } from 'react';
import { api, pretty, type Tracker } from './api';
import { Modal } from './Fields';
import type { Entry } from './Workspace';
import type { Actions } from './tasks';
export function QuickNotes({
  entries,
  tracker,
  day,
  actions: a,
}: {
  entries: Entry[];
  tracker?: Tracker;
  day?: string;
  actions: Actions;
}) {
  const [editing, pick] = useState<Entry | null>(),
    [busy, wait] = useState(false),
    [error, warn] = useState('');
  const notes = entries.filter(
    (e) =>
      e.kind === 'note' && (!day || e.day === day) && (!tracker || e.tracker_id === tracker.id),
  );
  async function save(form: HTMLFormElement) {
    wait(true);
    try {
      await api('/entries' + (editing ? '/' + editing.id : ''), editing ? 'PUT' : 'POST', {
        ...Object.fromEntries(new FormData(form)),
        kind: 'note',
        tracker_id: editing ? editing.tracker_id : tracker?.id,
      });
      pick(undefined);
      await a.mutate('', '');
    } catch (e) {
      warn((e as Error).message);
    } finally {
      wait(false);
    }
  }
  return (
    <section className={day ? 'stack' : 'card stack'}>
      <div className="between">
        <h3>Notes</h3>
        <button
          onClick={() => {
            warn('');
            pick(null);
          }}
        >
          Add note
        </button>
      </div>
      {notes.length === 0 && !day && <p>Keep ideas, questions and reminders with this tracker.</p>}
      {notes.map((e) => (
        <button
          className="line between wrap note-card"
          key={e.id}
          id={'entry-' + e.id}
          onClick={() => {
            warn('');
            pick(e);
          }}
        >
          <span>{e.data.text}</span>
          <small>
            {pretty(e.day)} {e.data.remind_at && ' · Reminder ' + e.data.remind_at}{' '}
            {day && a.trackers.find((t) => t.id === e.tracker_id)?.config.name}
          </small>
        </button>
      ))}
      {editing !== undefined && (
        <Modal title={editing ? 'Edit note' : 'Quick note'} close={() => pick(undefined)}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void save(e.currentTarget);
            }}
          >
            <div className="body stack">
              <label>
                Note
                <textarea
                  autoFocus
                  name="text"
                  maxLength={6000}
                  required
                  defaultValue={editing?.data.text}
                  placeholder="Remember to…"
                />
              </label>
              <div className="fields">
                <label>
                  Date
                  <input
                    required
                    type="date"
                    name="day"
                    defaultValue={editing?.day || day || a.today}
                  />
                </label>
                <label>
                  Remind me · optional
                  <input type="time" name="remind_at" defaultValue={editing?.data.remind_at} />
                </label>
              </div>
              <small>
                Reminders appear in the bell inbox. Enable device alerts there for push
                notifications.
              </small>
              {error && <p role="alert">{error}</p>}
            </div>
            <footer>
              {editing && (
                <button
                  type="button"
                  className="danger"
                  onClick={async () => {
                    if (confirm('Delete this note?')) {
                      await a.mutate('/entries/' + editing.id, 'DELETE');
                      pick(undefined);
                    }
                  }}
                >
                  Delete note
                </button>
              )}
              <button disabled={busy} className="primary">
                Save note
              </button>
            </footer>
          </form>
        </Modal>
      )}
    </section>
  );
}
