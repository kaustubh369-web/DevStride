import { useState } from 'react';
import { api, duration, type Tracker } from './api';
import type { Actions } from './tasks';
import type { Log } from './Focus';
import { Modal } from './Fields';

export function TimeEntry({
  tracker,
  actions,
  log,
  close,
}: {
  tracker?: Tracker;
  actions: Actions;
  log?: Log;
  close: () => void;
}) {
  const [error, warn] = useState(''),
    [busy, wait] = useState(false);
  return (
    <Modal title={log ? 'Correct focus time' : 'Log focus time'} close={close}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          wait(true);
          const data = Object.fromEntries(new FormData(e.currentTarget));
          try {
            await api(log ? '/logs/' + log.id : '/logs', log ? 'PATCH' : 'POST', {
              ...data,
              minutes: Number(data.minutes),
            });
            await actions.mutate('', '');
            close();
          } catch (e) {
            warn((e as Error).message);
          } finally {
            wait(false);
          }
        }}
      >
        <div className="body stack">
          {!log && (
            <>
              <label>
                Tracker
                <select name="tracker_id" required defaultValue={tracker?.id || ''}>
                  <option value="">Choose a tracker</option>
                  {actions.trackers
                    .filter((t) => t.status === 'active' || tracker?.id === t.id)
                    .map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.config.name}
                      </option>
                    ))}
                </select>
              </label>
              <label>
                Session date
                <input
                  type="date"
                  name="day"
                  max={actions.today}
                  required
                  defaultValue={actions.today}
                />
              </label>
            </>
          )}
          <label>
            Active minutes
            <input
              type="number"
              min={1}
              max={1440}
              required
              name="minutes"
              defaultValue={log?.minutes || 25}
            />
          </label>
          <p>
            {log?.spans?.length
              ? 'Corrections cannot exceed measured time.'
              : 'Manual time counts toward your focus goal. Tasks stay unchanged.'}
          </p>
          {error && <p role="alert">{error}</p>}
        </div>
        <footer>
          <button type="button" onClick={close}>
            Cancel
          </button>
          <button className="primary" disabled={busy}>
            Save time
          </button>
        </footer>
      </form>
    </Modal>
  );
}
