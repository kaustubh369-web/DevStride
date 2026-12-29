import { useState, useEffect } from 'react';
import { Play, Pause, Timer as Stopwatch, Check, RotateCcw } from 'lucide-react';
import { Modal } from './Fields';
import { api, type Task } from './api';
import type { Actions } from './tasks';
export type Timer = {
  id: string;
  started: string | null;
  tracker_id: string;
  task_id?: string;
  day: string;
  spans: [string, string][];
};
export type Log = {
  spans?: [string, string][];
  id: string;
  tracker_id: string;
  task_id?: string;
  minutes: number;
  day: string;
};
export function elapsed(timer: Timer, now: number) {
  return Math.max(
    0,
    Math.floor(
      (timer.spans.reduce((n, [a, b]) => n + Date.parse(b) - Date.parse(a), 0) +
        (timer.started ? now - Date.parse(timer.started) : 0)) /
        1000,
    ),
  );
}
export function Focus({
  timer,
  tasks,
  actions: a,
  defaultId,
}: {
  timer: Timer | null;
  tasks: Task[];
  actions: Actions;
  defaultId?: string;
}) {
  const [now, tick] = useState(Date.now()),
    [pick, choose] = useState(''),
    [target, edit] = useState(() => Number(sessionStorage.getItem('focusGoal') || 0));
  useEffect(() => {
    tick(Date.now());
    if (timer?.started) {
      const id = setInterval(() => tick(Date.now()), 500);
      return () => clearInterval(id);
    }
  }, [timer]);
  const options = a.trackers.filter((t) => t.status === 'active');
  const selected = options.find((t) => t.id === pick)?.id || defaultId || options[0]?.id;
  const seconds = timer ? elapsed(timer, now) : 0;
  const total = target * 60,
    left = total ? Math.abs(total - seconds) : seconds;
  const send = (action: string, minutes?: number) =>
    a.mutate('/timer', 'POST', { action, minutes });
  const [review, set] = useState(false),
    [busy, wait] = useState(false),
    [error, warn] = useState('');
  const max = Math.min(1440, Math.floor(seconds / 60));
  return (
    <section className="card focus stack">
      <div className="between">
        <h3 className="row">
          <Stopwatch />
          {target ? 'Focus timer' : 'Stopwatch'}
        </h3>
        <select
          aria-label="Session target"
          className="compact"
          disabled={!!timer}
          value={target}
          onChange={(e) => {
            edit(+e.target.value);
            sessionStorage.setItem('focusGoal', e.target.value);
          }}
        >
          <option value={0}>Stopwatch</option>
          {[15, 25, 45, 60, 90].map((n) => (
            <option key={n} value={n}>
              {n} min
            </option>
          ))}
        </select>
      </div>
      <div
        className="dial"
        style={{
          background:
            'conic-gradient(var(--accent) ' +
            (timer && total ? Math.min(100, (seconds / total) * 100) : 100) +
            '%,var(--line) 0)',
        }}
      >
        <div>
          <strong>
            {total > 0 && seconds > total ? '+' : ''}
            {String(Math.floor(left / 60)).padStart(2, '0')}:{String(left % 60).padStart(2, '0')}
          </strong>
          <small>{timer ? (timer.started ? 'Focusing' : 'Paused') : 'Ready to focus'}</small>
        </div>
      </div>
      {timer ? (
        <>
          <p>
            {tasks.find((t) => t.id === timer.task_id)?.title ||
              a.trackers.find((t) => t.id === timer.tracker_id)?.config.name}{' '}
            · {Math.floor(seconds / 60)}m active
          </p>
          <div className="row justify-center">
            <button
              className="icon"
              aria-label="Discard timer"
              onClick={() => confirm('Discard unlogged time?') && send('discard')}
            >
              <RotateCcw />
            </button>
            <button className="primary" onClick={() => send(timer.started ? 'pause' : 'resume')}>
              {timer.started ? (
                <>
                  <Pause />
                  Pause
                </>
              ) : (
                <>
                  <Play />
                  Resume
                </>
              )}
            </button>
            <button
              title="Log after one full minute"
              disabled={seconds < 60}
              onClick={() => {
                warn('');
                set(true);
              }}
            >
              <Check />
              Log
            </button>
          </div>
          {seconds < 60 && <small>Log becomes available after one active minute.</small>}
          {review && (
            <Modal title="Finish session" close={() => set(false)}>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const data = new FormData(e.currentTarget);
                  wait(true);
                  try {
                    await api('/timer', 'POST', {
                      action: 'finish',
                      minutes: Number(data.get('minutes')),
                    });
                    set(false);
                    if (timer.task_id && data.has('done'))
                      await a.mutate('/tasks/' + timer.task_id, 'PATCH', { status: 'done' });
                    await a.mutate('', '');
                  } catch (e) {
                    warn((e as Error).message);
                  } finally {
                    wait(false);
                  }
                }}
              >
                <div className="body stack">
                  <label>
                    Active minutes
                    <input
                      type="number"
                      min={1}
                      max={max}
                      required
                      name="minutes"
                      defaultValue={max}
                    />
                  </label>
                  {timer.task_id && (
                    <label className="row">
                      <input type="checkbox" name="done" />
                      Complete task and checklist
                    </label>
                  )}
                  {error && <p role="alert">{error}</p>}
                </div>
                <footer>
                  <button type="button" onClick={() => set(false)}>
                    Cancel
                  </button>
                  <button className="primary" disabled={busy}>
                    Finish and log
                  </button>
                </footer>
              </form>
            </Modal>
          )}
        </>
      ) : (
        <>
          <select
            aria-label="Focus tracker"
            value={selected || ''}
            onChange={(e) => choose(e.target.value)}
          >
            {!selected && <option>Create a tracker first</option>}
            {options.map((t) => (
              <option value={t.id} key={t.id}>
                {t.config.name}
              </option>
            ))}
          </select>
          <button className="primary" disabled={!selected} onClick={() => a.start(selected)}>
            <Play fill="currentColor" />
            Start focus
          </button>
        </>
      )}
    </section>
  );
}
