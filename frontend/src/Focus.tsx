import { useState, useEffect } from 'react';
import { Play, Pause, Timer as Stopwatch, Check, RotateCcw } from 'lucide-react';
import { type Task } from './api';
import type { Actions } from './tasks';
export type Timer = {
  id: string;
  started: string | null;
  tracker_id: string;
  task_id?: string;
  day: string;
  spans: [string, string][];
};
export type Log = { id: string; tracker_id: string; task_id?: string; minutes: number; day: string };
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
    [target, edit] = useState(() => Number(sessionStorage.getItem('focusGoal') || 25));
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
    left = Math.abs(total - seconds);
  const send = (action: string, minutes?: number) => a.mutate('/timer', 'POST', { action, minutes });
  function finish() {
    const max = Math.floor(seconds / 60);
    const n = prompt('Confirm active minutes · up to ' + max, String(max));
    if (n) void send('finish', +n);
  }
  return (
    <section className="card focus stack">
      <div className="between">
        <h3 className="row">
          <Stopwatch />
          Focus timer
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
            (timer ? Math.min(100, (seconds / total) * 100) : 100) +
            '%,var(--line) 0)',
        }}
      >
        <div>
          <strong>
            {seconds > total ? '+' : ''}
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
            <button title="Log after one full minute" disabled={seconds < 60} onClick={finish}>
              <Check />
              Log
            </button>
          </div>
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
