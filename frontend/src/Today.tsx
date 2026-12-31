import { Starters } from './QuickStart';
import type { Kind } from './quickPlans';
import { NextAction } from './Daily';
import { ended, fixedTime, needsAttention } from './planning';
import { useEffect, useState } from 'react';
import {
  Plus,
  ArrowUpRight,
  Clock3,
  CheckCheck,
  Layers,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { clock, localDate, duration, range, shift, pretty, type Task, type User, type Tracker } from './api';
import { Focus, type Timer, type Log } from './Focus';
import { List, eligible, percent, type Actions } from './tasks';
import { Badge } from './Fields';
import { Trend, sum } from './Analytics';
import { overlaps } from './Calendar';

export function TrackerCard({
  tracker: t,
  tasks,
  open,
}: {
  tracker: Tracker;
  tasks: Task[];
  open: () => void;
}) {
  const p = t.config,
    progress = percent(
      p.kind === 'Habit' ? tasks.filter((t) => t.day && t.day <= localDate(p.timezone)) : tasks,
    );
  const next = tasks.find((x) => eligible(x) && x.status !== 'done');
  return (
    <button className="card tracker stack" onClick={open}>
      <div className="between">
        <Badge {...p} />
        <small>
          {t.status} <ArrowUpRight />
        </small>
      </div>
      <h3>{p.name}</h3>
      <small>
        {range(p.start, p.end)}
      </small>
      <div className="between">
        <small>{next ? 'Next · ' + next.title : 'No pending tasks'}</small>
        <b>{progress === null ? '—' : progress + '%'}</b>
      </div>
      <progress
        aria-label={p.name + ' completion'}
        value={progress || 0}
        max={100}
        style={{ '--bar': p.color } as React.CSSProperties}
      />
    </button>
  );
}
export function Today({
  user,
  tasks,
  logs,
  timer,
  actions: a,
  build,
  begin,
  visit,
  all,
}: {
  user: User;
  tasks: Task[];
  logs: Log[];
  timer: Timer | null;
  actions: Actions;
  build: () => void;
  begin: (kind: Kind) => void;
  visit: (t: Tracker) => void;
  all: () => void;
}) {
  const [day, select] = useState(a.today),
    [filter, view] = useState('All');
  const [now, tick] = useState(Date.now());
  useEffect(() => {
    const interval = setInterval(() => tick(Date.now()), 30000);
    return () => clearInterval(interval);
  }, []);
  const active = a.trackers.filter((t) => t.status === 'active' && t.config.today);
  const shown = tasks.filter((t) => active.some((x) => x.id === t.tracker_id) && eligible(t));
  const rows = shown.filter(
    (t) => t.day === day || (!t.day && t.due === day && t.status !== 'done'),
  );
  const missed = shown
    .filter(
      (t) =>
        !fixedTime(active.find((x) => x.id === t.tracker_id)) &&
        t.id !== timer?.task_id &&
        (needsAttention(t, a.today) ||
          (t.day === a.today && t.status !== 'done' && ended(t, now))),
    )
    .sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'));
  const events = tasks.filter(
    (t) => t.details.event && t.day === day && active.some((v) => v.id === t.tracker_id),
  );
  const upcoming = shown.find((t) => t.day && t.day > day && t.status !== 'done');
  const zone = active.find((t) => t.id === upcoming?.tracker_id)?.config.timezone;
  const overdue = shown.filter((t) => t.due && t.due < day && t.status !== 'done');
  const done = rows.filter((t) => t.status === 'done').length;
  const actual = sum(logs.filter((l) => l.day === day));
  const start = shift(day, -((new Date(day).getUTCDay() + 6) % 7));
  const week = Array.from({ length: 7 }, (_, i) => shift(start, i));
  const hours = +new Date().toLocaleTimeString('en-GB', {
    timeZone: user.settings.timezone,
    hour: '2-digit',
    hourCycle: 'h23',
  });
  const [skip, dismiss] = useState(false);
  if (!a.trackers.length && !skip)
    return (
      <>
        <section className="hero">
          <div className="heroContent">
            <div className="eyebrow">Welcome to DevStride</div>
            <h1>What are you planning?</h1>
            <p>Choose a goal. You can review the schedule before saving.</p>
          </div>
        </section>
        <Starters select={begin} />
        <div className="between wrap">
          <button onClick={build}>New tracker</button>
          <button className="link" onClick={() => dismiss(true)}>
            Skip for now
          </button>
        </div>
      </>
    );
  const has = a.trackers.some((t) => t.status === 'active');
  return (
    <>
      <div className="between greeting wrap">
        <div>
          <h1>
            {day === a.today
              ? 'Good ' +
                (hours < 12 ? 'morning' : hours < 18 ? 'afternoon' : 'evening') +
                ', ' +
                user.name.split(' ')[0]
              : pretty(day)}
            <span>.</span>
          </h1>
          <p>{pretty(day, true)}</p>
        </div>
        <button className="primary" onClick={() => (has ? a.open(undefined, day) : build())}>
          <Plus />
          {has ? 'Add task' : 'Create tracker'}
        </button>
      </div>
      <section className="hero compact-summary">
        <div className="heroContent">
          <div className="eyebrow">
            <i />
            {day === a.today ? 'Today’s overview' : 'Day overview'}
          </div>
          <div className="heroStats">
            <div>
              <small>
                <CheckCheck />
                Tasks done
              </small>
              <strong>
                {done} <em>/ {rows.length}</em>
              </strong>
            </div>
            <div>
              <small>
                <Clock3 />
                Logged / planned
              </small>
              <strong>
                {duration(actual)} <em>/ {duration(sum(rows))}</em>
              </strong>
            </div>
            <div>
              <small>
                <Layers />
                Active trackers
              </small>
              <strong>{active.length}</strong>
            </div>
          </div>
          <div className="goal row">
            <progress aria-label="Task completion" max={rows.length || 1} value={done} />
            <small>
              {rows.length
                ? Math.round((100 * done) / rows.length) + '% complete'
                : 'No planned work'}
            </small>
          </div>
        </div>
      </section>
      {day === a.today && <NextAction rows={rows} missed={missed} now={now} actions={a} />}
      {!!events.length && (
        <section className="card">
          <h3>Events</h3>
          <List tasks={events} actions={a} />
        </section>
      )}
      <div className="dashboard">
        <div className="stack">
          <section className="card agenda">
            <div className="between">
              <h2>My schedule</h2>
              <div className="row">
                <button
                  className="icon"
                  aria-label="Previous week"
                  onClick={() => select(shift(day, -7))}
                >
                  <ChevronLeft />
                </button>
                <button className="plain" onClick={() => select(a.today)}>
                  Today
                </button>
                <button
                  className="icon"
                  aria-label="Next week"
                  onClick={() => select(shift(day, 7))}
                >
                  <ChevronRight />
                </button>
              </div>
            </div>
            <div className="week">
              {week.map((d, i) => (
                <button
                  title={
                    new Date(d + 'T12:00').toLocaleDateString('en-US', { weekday: 'short' }) +
                    ' ' +
                    Number(d.slice(-2)) +
                    ' · ' +
                    pretty(d, true)
                  }
                  key={d}
                  aria-pressed={day === d}
                  onClick={() => select(d)}
                >
                  <small>{['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][i]}</small>
                  <b>{+d.slice(-2)}</b>
                  <i className={shown.some((t) => t.day === d) ? 'dot' : ''} />
                </button>
              ))}
            </div>
            <div className="tabs">
              {['All', 'Pending', 'Completed', 'Overdue'].map((x) => (
                <button aria-pressed={filter === x} key={x} onClick={() => view(x)}>
                  {x}
                  {x === 'Overdue' && overdue.length > 0 ? ' ' + overdue.length : ''}
                </button>
              ))}
            </div>
            {overlaps(rows) && (
              <p className="warning">Time conflict · open a task to reschedule.</p>
            )}
            {!has ? (
              <div className="empty">
                <Layers />
                Create your first tracker to plan your day.
                <button onClick={build}>Explore templates</button>
              </div>
            ) : filter === 'All' && !rows.length && upcoming ? (
              <div className="empty">
                Nothing planned for this day.
                <button onClick={() => select(upcoming.day!)}>
                  Next · {upcoming.title} · {pretty(upcoming.day!)}
                  {upcoming.starts && zone ? ', ' + clock(upcoming.starts, zone) : ''}
                </button>
              </div>
            ) : (
              <List
                actions={{ ...a, open: (t) => a.open(t, day) }}
                tasks={
                  filter === 'Overdue'
                    ? overdue
                    : rows.filter(
                        (t) =>
                          filter === 'All' || (filter === 'Completed') === (t.status === 'done'),
                      )
                }
              />
            )}
          </section>
          {(logs.length > 0 || shown.some((t) => t.day && t.day <= day)) && (
            <section className="card">
              <Trend tasks={shown} logs={logs} end={day} />
            </section>
          )}
        </div>
        <div className="stack">
          {(has || timer) && <Focus timer={timer} tasks={tasks} actions={a} />}
          <section className="card stack">
            <div className="between">
              <h3>My trackers</h3>
              <button className="link" onClick={all}>
                View all
              </button>
            </div>
            {active.slice(0, 4).map((t) => {
              const n = percent(
                tasks.filter(
                  (task) =>
                    task.tracker_id === t.id &&
                    (t.config.kind !== 'Habit' || (task.day && task.day <= day)),
                ),
              );
              return (
                <button className="row trackerline" onClick={() => visit(t)} key={t.id}>
                  <Badge {...t.config} />
                  <span className="grow">
                    <b>{t.config.name}</b>
                    <progress
                      aria-label={t.config.name}
                      value={n || 0}
                      max={100}
                      style={{ '--bar': t.config.color } as React.CSSProperties}
                    />
                  </span>
                  {n === null ? '—' : n + '%'}
                </button>
              );
            })}
            {!active.length && (
              <button onClick={build}>
                <Plus />
                New tracker
              </button>
            )}
          </section>
        </div>
      </div>
    </>
  );
}
