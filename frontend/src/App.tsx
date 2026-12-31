import { useState, useEffect, useCallback } from 'react';
import {
  LayoutDashboard,
  Layers,
  CalendarDays,
  ChartNoAxesCombined,
  Columns3,
  LayoutTemplate,
  Bell,
  Settings,
  Menu,
  Search,
  Plus,
  X,
  ChevronRight,
  Timer as Watch,
  NotebookPen,
  PanelLeft,
  ArrowLeft,
} from 'lucide-react';
import { api, localDate, type Plan, type Task, type User, type Tracker, type Library } from './api';
import { Auth, Account, Brand, VerifyAccount } from './Account';
import { useRoute } from './route';
import { projectRows } from './planning';
import { QuickAdd, CatchUp } from './Daily';
import './workspace.css';
import { sampleWeek } from './Sample';
import { Today, TrackerCard } from './Today';
import { Starters } from './QuickStart';
import { TrackerDay } from './Overview';
import { useDrafts } from './useDrafts';
import type { Kind } from './quickPlans';
import { Builder } from './Builder';
import { List, TaskEditor, type Actions } from './tasks';
import { QuickNotes } from './QuickNotes';
import { Calendar } from './Calendar';
import { type Timer, type Log, Focus } from './Focus';
import { Board, Journal, Milestones, type Entry } from './Workspace';
import { Inbox, useAlerts, type InboxData } from './Inbox';
import { Analytics } from './Analytics';
import { MoreMenu, Modal } from './Fields';
import { Finder } from './Finder';

const nav = {
  Today: LayoutDashboard,
  'My trackers': Layers,
  Calendar: CalendarDays,
  Analytics: ChartNoAxesCombined,
  'Quick capture': NotebookPen,
};
type Data = {
  trackers: Tracker[];
  tasks: Task[];
  logs: Log[];
  entries: Entry[];
  timer: Timer | null;
  library: Library;
};
async function pages<T>(path: string, size: number) {
  const data: T[] = [];
  for (;;) {
    const rows = await api<T[]>(path + '?limit=' + size + '&offset=' + data.length);
    data.push(...rows);
    if (rows.length < size) return data;
  }
}
export function App() {
  const [goal, pick] = useState<Kind>();
  const [user, login] = useState<User | null>(),
    [failure, fail] = useState(false);
  useEffect(() => {
    api<User>('/me')
      .then(login)
      .catch((e) => (e.message.includes('sign in') ? login(null) : fail(true)));
  }, []);
  useEffect(() => {
    document.documentElement.dataset.theme = user?.settings.theme || 'dark';
  }, [user]);
  if (failure)
    return (
      <div className="empty">
        Server unavailable.<button onClick={() => location.reload()}>Retry</button>
      </div>
    );
  if (user === undefined)
    return (
      <div className="empty" role="status">
        Opening DevStride…
      </div>
    );
  if (!user)
    return (
      <Auth
        ready={(u, g) => {
          pick(g);
          login(u);
        }}
      />
    );
  if (
    user.verification_required ||
    (!user.verified && user.mail_mode === 'mailjet' && user.verification_sent !== undefined)
  )
    return <VerifyAccount user={user} update={login} exit={() => login(null)} />;
  return (
    <Shell
      goal={goal}
      user={user}
      update={login}
      exit={() => {
        window.history.replaceState(null, '', location.pathname);
        login(null);
      }}
    />
  );
}
type Editor = { task?: Task; day?: string; trackerId?: string; title?: string; captureId?: string };
type Draft = { starter?: Kind; initial?: Plan; edit?: Tracker; extend?: boolean };
function Shell({
  goal,
  user,
  update,
  exit,
}: {
  goal?: Kind;
  user: User;
  update: (u: User) => void;
  exit: () => void;
}) {
  const { page, tab, id, push } = useRoute();
  const [data, set] = useState<Data>(),
    [error, warn] = useState(''),
    [toast, message] = useState('');
  const [drawer, menu] = useState(false),
    [collapsed, collapse] = useState(false),
    [query, search] = useState<string | null>(null);
  const [switchTo, requestSwitch] = useState<{ tracker_id: string; task_id?: string }>();
  const drafts = useDrafts();
  const [removing, setRemoving] = useState<Tracker>();
  const [removeError, report] = useState('');
  const [moving, move] = useState<Task>(),
    [quick, quickAdd] = useState<Editor>();
  const [undo, offer] = useState<{ url: string; body: object }>();
  useEffect(() => {
    if (!undo) return;
    const timeout = setTimeout(() => offer(undefined), 12000);
    return () => clearTimeout(timeout);
  }, [undo]);
  const [editor, edit] = useState<Editor>(),
    [draft, build] = useState<Draft | undefined>(goal ? { starter: goal } : undefined),
    [filter, change] = useState('active');
  const [inbox, notify] = useState<InboxData>({ items: [], unread: 0 });
  const alerts = useAlerts();
  const today = localDate(user.settings.timezone);
  const refresh = useCallback(async (onLoaded?: () => void) => {
    try {
      const [trackers, tasks, logs, entries, timer, library] = await Promise.all([
        pages<Tracker>('/trackers', 100),
        pages<Task>('/tasks', 250),
        pages<Log>('/logs', 250),
        pages<Entry>('/entries', 250),
        api<Timer | null>('/timer'),
        api<Library>('/templates'),
      ]);
      set({ trackers, tasks, logs, entries, timer, library });
      // Open the saved timetable as soon as its tasks arrive. Reminder
      // reconciliation can take longer, especially for a long project.
      onLoaded?.();
      notify(await api('/inbox', 'POST'));
    } catch (e) {
      if ((e as Error).message.includes('sign in')) exit();
      else warn((e as Error).message);
    }
  }, []);
  useEffect(() => {
    void refresh();
    const changed = (event: MessageEvent) => {
      if (event.data === 'devstride-reminder-changed') void refresh();
    };
    navigator.serviceWorker?.addEventListener('message', changed);
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'k' && !document.querySelector('dialog')) {
        e.preventDefault();
        search('');
      }
      if (e.key === 'Escape') menu(false);
    };
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('keydown', key);
      navigator.serviceWorker?.removeEventListener('message', changed);
    };
  }, [refresh]);
  useEffect(() => {
    let active = true;
    let timer: number | undefined;
    let checking = false;
    const check = async () => {
      if (checking || document.hidden || !active) return;
      checking = true;
      try {
        const next = await api<InboxData>('/inbox', 'POST');
        if (active) notify(next);
      } catch {
        if (active) {
          warn('Inbox offline. Refresh to reconnect.');
          timer = window.setTimeout(check, 60000);
        }
      } finally {
        checking = false;
      }
    };
    // Reconcile other devices' changes when returning to a tab or opening the bell.
    // When no reminder is due, let Postgres sleep between checks.
    const due = inbox.upcoming?.[0]?.send_at;
    const fallback = 30 * 60 * 1000;
    const delay = due
      ? Math.min(fallback, Math.max(15000, Date.parse(due) - Date.now() + 1000))
      : fallback;
    timer = window.setTimeout(check, delay);
    document.addEventListener('visibilitychange', check);
    return () => {
      active = false;
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', check);
    };
  }, [inbox]);
  function navigate(name: string, tracker = '', section = 'Tasks') {
    push(name, tracker, section);
    menu(false);
    search(null);
    change('active');
    window.scrollTo(0, 0);
  }
  async function mutate(path: string, method: string, body?: unknown) {
    try {
      const previous = data?.tasks.find((t) => path === '/tasks/' + t.id);
      if (path) await api(path, method, body);
      if (
        previous &&
        method === 'PATCH' &&
        body &&
        typeof body === 'object' &&
        ('status' in body || 'day' in body || 'checked' in body)
      ) {
        const config = data?.trackers.find((t) => t.id === previous.tracker_id)?.config;
        const at =
          previous.starts && config
            ? new Date(previous.starts).toLocaleTimeString('en-GB', {
                timeZone: config.timezone,
                hour: '2-digit',
                minute: '2-digit',
              })
            : null;
        offer({
          url: path,
          body:
            'day' in body
              ? { day: previous.day, at, locked: previous.locked }
              : { status: previous.status, checked: previous.details.checked },
        });
      }
      await refresh();
      if (path.endsWith('/template')) {
        message('Private template saved');
        setTimeout(() => message(''), 3000);
      }
    } catch (e) {
      warn((e as Error).message);
    }
  }
  if (!data)
    return (
      <div className="empty" role="status">
        {error || 'Loading workspace…'}
        {error && <button onClick={() => refresh()}>Retry</button>}
      </div>
    );
  const { trackers, tasks, logs, timer, library, entries } = data;
  const selected = trackers.find((t) => t.id === id);
  const active = trackers.filter((t) => t.status === 'active');
  const projects = active.filter((t) => t.config.kind === 'Project');
  const match = (row: { tracker_id: string }) =>
    id && id !== 'all' ? row.tracker_id === id : active.some((t) => t.id === row.tracker_id);
  const rows = tasks.filter(match),
    history = logs.filter(match);
  const actions: Actions = {
    trackers,
    today,
    move: (task) => {
      search(null);
      move(task);
    },
    open: (task, day, trackerId, title, captureId) => {
      if (!task) {
        search(null);
        quickAdd({ captureId, day: day || today, trackerId: trackerId ?? selected?.id, title });
        return;
      }
      search(null);

      edit({ task, day, trackerId: trackerId || selected?.id, title });
    },
    mutate,
    start: (tracker_id, task_id) => {
      if (timer) {
        if (timer.tracker_id !== tracker_id || (timer.task_id || undefined) !== task_id) {
          requestSwitch({ tracker_id, task_id });
          return;
        }
        if (!timer.started) void mutate('/timer', 'POST', { action: 'resume' });
        navigate('Focus');
        return;
      }
      void mutate('/timer', 'POST', { action: 'start', tracker_id, task_id });
      navigate('Focus');
    },
  };
  const visit = (t: Tracker) => {
    navigate('Tracker', t.id, 'Tasks');
  };
  const setStatus = (status: string) => mutate('/trackers/' + id, 'PATCH', { status });
  const builder = () => {
    menu(false);
    build({});
  };
  const subpage = page === 'Tracker' && selected;
  const screen = subpage ? tab : page;
  const summary = () => (
    <select
      aria-label="Filter tracker"
      className="compact"
      value={id}
      onChange={(e) => push(page, e.target.value, tab)}
    >
      <option value="">{page === 'Projects' ? 'Project trackers' : 'All active trackers'}</option>
      {page === 'Projects' && <option value="all">All active trackers</option>}
      {trackers.map((t) => (
        <option key={t.id} value={t.id}>
          {t.config.name}
        </option>
      ))}
    </select>
  );
  return (
    <div className={'shell ' + (collapsed ? 'collapsed ' : '') + (drawer ? 'drawer' : '')}>
      {drawer && <button className="overlay" onClick={() => menu(false)} aria-label="Close menu" />}
      <aside>
        <Brand />
        <button className="new" onClick={builder}>
          <Plus />
          New tracker
        </button>
        <small className="eyebrow">Workspace</small>
        <nav>
          {Object.entries(nav).map(([name, Icon]) => (
            <button
              key={name}
              aria-current={page === name ? 'page' : undefined}
              onClick={() => navigate(name)}
            >
              <Icon />
              {name}
            </button>
          ))}
        </nav>
        <div className="between">
          <small className="eyebrow">My trackers</small>
          <button aria-label="Add tracker" className="icon" onClick={builder}>
            <Plus />
          </button>
        </div>
        <nav>
          {active.slice(0, 6).map((t) => (
            <button
              key={t.id}
              aria-current={subpage && id === t.id ? 'page' : undefined}
              onClick={() => visit(t)}
            >
              <i style={{ background: t.config.color }} />
              <span>{t.config.name}</span>
            </button>
          ))}
          {!active.length && <small>Active trackers appear here.</small>}
        </nav>
        <div className="bottom">
          <button onClick={() => navigate('Settings')}>
            <Settings />
            Settings
          </button>
          <button className="profile" onClick={() => navigate('Settings')}>
            <b>
              {user.name
                .split(/\s+/)
                .slice(0, 2)
                .map((s) => s[0])
                .join('')
                .toUpperCase()}
            </b>
            <span>
              {user.name}
              <small>Personal workspace</small>
            </span>
            <ChevronRight />
          </button>
        </div>
      </aside>
      <main>
        <header>
          <div className="row">
            <button className="icon mobile" aria-label="Open menu" onClick={() => menu(true)}>
              <Menu />
            </button>
            <button
              className="icon desktop"
              aria-label="Toggle sidebar"
              onClick={() => collapse(!collapsed)}
            >
              <PanelLeft />
            </button>
            <span className="crumb">Workspace</span>
            <ChevronRight className="crumb" size={14} />
            <b>{subpage ? 'Tracker' : page}</b>
          </div>
          <div className="row">
            {timer && (
              <button className="link" onClick={() => navigate('Focus')}>
                <Watch />
                {timer.started ? 'Running' : 'Paused'}
              </button>
            )}
            <button aria-label="Search workspace" className="search" onClick={() => search('')}>
              <Search />
              <span>Search</span>
              <kbd>Ctrl K</kbd>
            </button>
            <button
              className="icon bell"
              aria-label={'Inbox · ' + inbox.unread + ' unread'}
              onClick={() => {
                navigate('Inbox');
                api<InboxData>('/inbox', 'POST')
                  .then(notify)
                  .catch(() => warn('Inbox offline. Refresh to reconnect.'));
              }}
            >
              <Bell />
              {inbox.unread > 0 && <sup>{inbox.unread}</sup>}
            </button>
          </div>
        </header>
        <div className="content stack">
          {drafts.error && <p role="alert">{drafts.error}</p>}
          {page === 'Today' && drafts.items.new && (
            <button className="self-start" onClick={builder}>
              Continue unfinished plan ·{' '}
              {drafts.items.new.setup.name || drafts.items.new.setup.kind}
            </button>
          )}
          {page === 'Today' ? (
            <Today
              {...{ tasks, logs, user, timer, actions, visit }}
              begin={(starter) => build({ starter })}
              build={builder}
              all={() => navigate('My trackers')}
            />
          ) : (
            <div className="between wrap">
              <h1>{subpage ? selected.config.name : page}</h1>
              {page === 'My trackers' && (
                <button className="primary" onClick={builder}>
                  <Plus />
                  New tracker
                </button>
              )}
              {['Calendar', 'Analytics', 'Projects'].includes(page) && summary()}
            </div>
          )}
          {page === 'Tracker' && !selected && (
            <button onClick={() => navigate('My trackers')}>
              Tracker unavailable · See my trackers
            </button>
          )}
          {page === 'My trackers' && (
            <>
              <div className="tabs">
                {['active', 'paused', 'archived'].map((s) => (
                  <button key={s} onClick={() => change(s)} aria-pressed={filter === s}>
                    {s}
                  </button>
                ))}
              </div>
              <div className="cards">
                {trackers
                  .filter((t) => t.status === filter)
                  .map((t) => (
                    <TrackerCard
                      key={t.id}
                      tracker={t}
                      tasks={tasks.filter((x) => x.tracker_id === t.id)}
                      open={() => visit(t)}
                    />
                  ))}
              </div>
              {!trackers.some((t) => t.status === filter) && <p>No {filter} trackers.</p>}
            </>
          )}
          {subpage && (
            <>
              <div className="row wrap">
                <button onClick={() => navigate('My trackers')}>
                  <ArrowLeft />
                  Trackers
                </button>
                <button onClick={() => build({ edit: selected })}>Edit timetable</button>
                <MoreMenu label="More options">
                  {selected.status === 'active' ? (
                    <button onClick={() => setStatus('paused')}>Pause tracker</button>
                  ) : (
                    <button onClick={() => setStatus('active')}>
                      {selected.status === 'paused' ? 'Resume tracker' : 'Restore tracker'}
                    </button>
                  )}
                  {selected.status !== 'archived' && (
                    <button onClick={() => setStatus('archived')}>Archive tracker</button>
                  )}
                  <button className="danger" onClick={() => setRemoving(selected)}>
                    Delete tracker
                  </button>
                </MoreMenu>
              </div>
              {selected.status !== 'active' && (
                <div className="time-summary" role="status">
                  <span>
                    <strong>{selected.status === 'paused' ? 'Paused' : 'Archived'}</strong> · Hidden
                    from Today and Calendar, with reminders off. Your tasks and history are kept.
                  </span>
                  <button onClick={() => setStatus('active')}>
                    {selected.status === 'paused' ? 'Resume' : 'Restore'}
                  </button>
                </div>
              )}
              <div className="tabs tracker-tabs">
                {['Tasks', 'Notes', 'Analytics'].map((s) => (
                  <button key={s} onClick={() => push(page, id, s)} aria-pressed={s === tab}>
                    {s}
                  </button>
                ))}
              </div>
            </>
          )}
          {screen === 'Tasks' && selected && (
            <TrackerDay
              key={selected.id}
              tracker={selected}
              tasks={rows}
              actions={actions}
              timer={timer}
              entries={entries}
            />
          )}
          {screen === 'Milestones' && (
            <Milestones
              tasks={selected?.config.kind === 'Exam' ? rows.filter((t) => !t.details.event) : rows}
            />
          )}
          {screen === 'Projects' && (
            <>
              <button
                className="self-start"
                onClick={() =>
                  actions.open(
                    undefined,
                    today,
                    selected?.id ?? (!id && projects.length === 1 ? projects[0].id : ''),
                  )
                }
              >
                <Plus />
                Add task
              </button>
              <Board
                tasks={
                  subpage ? rows.filter((t) => !t.details.event) : projectRows(rows, trackers, id)
                }
                actions={actions}
              />
            </>
          )}
          {screen === 'Calendar' && (
            <Calendar tasks={rows} actions={actions} entries={entries} tracker={selected} />
          )}
          {screen === 'Analytics' && (
            <Analytics
              tasks={rows}
              logs={history}
              actions={actions}
              entries={entries}
              tracker={selected}
            />
          )}
          {screen === 'Focus' && (
            <div className="focuspage">
              <Focus timer={timer} actions={actions} tasks={tasks} defaultId={id} />
            </div>
          )}
          {screen === 'Notes' && (
            <QuickNotes entries={entries} tracker={selected} actions={actions} />
          )}
          {['Quick capture', 'DSA'].includes(screen) && (
            <Journal
              key={screen}
              entries={entries}
              kind={screen === 'Notes' ? 'note' : screen === 'DSA' ? 'problem' : 'capture'}
              tracker={selected}
              actions={actions}
            />
          )}
          {page === 'Inbox' && (
            <Inbox tasks={tasks} data={inbox} actions={actions} alerts={alerts} reminders={user.settings.reminders} />
          )}
          {page === 'Settings' && <Account {...{ user, update, exit }} />}
          {page === 'Templates' && (
            <>
              <p>Select a starting point. Adjust dates and tasks before saving.</p>
              <Starters select={(starter) => build({ starter })} />
              <h2>Editable example</h2>
              <p>Your plans autosave as you type.</p>
            </>
          )}
        </div>
      </main>
      {!drawer && (
        <nav className="dock" aria-label="Quick navigation">
          {(['Today', 'Calendar', 'Add', 'My trackers', 'Analytics'] as const).map((name) => {
            const Icon = name === 'Add' ? Plus : nav[name];
            return (
              <button
                key={name}
                aria-label={name === 'Add' ? 'Quick add' : 'Open ' + name}
                aria-current={name === page ? 'page' : undefined}
                onClick={() => (name === 'Add' ? actions.open() : navigate(name))}
              >
                <Icon size={19} />
                {name === 'My trackers' ? 'Trackers' : name}
              </button>
            );
          })}
        </nav>
      )}
      {draft && !drafts.ready && (
        <Modal title="Drafts" close={() => build(undefined)}>
          <p className="body">{drafts.error || 'Loading saved plans…'}</p>
        </Modal>
      )}
      {draft && drafts.ready && (
        <Builder
          pending={
            draft.initial || draft.extend ? undefined : drafts.items[draft.edit?.id || 'new']
          }
          draftError={drafts.error}
          remember={(s) => drafts.remember(draft.edit, s)}
          {...draft}
          timezone={user.settings.timezone}
          close={() => build(undefined)}
          saved={async (identity) => {
            await refresh(() => {
              build(undefined);
              navigate('Tracker', identity, 'Tasks');
            });
            // The write already succeeded even if reloading the workspace failed.
            build((open) => (open === draft ? undefined : open));
          }}
        />
      )}
      {removing && (
        <Modal
          title="Delete tracker?"
          close={() => {
            setRemoving(undefined);
            report('');
          }}
        >
          <div className="body stack">
            <p>
              Delete {removing.config.name} and its tasks, notes and focus history? This cannot be
              undone.
            </p>
            {removeError && <p role="alert">{removeError}</p>}
            <div className="between">
              <button onClick={() => setRemoving(undefined)}>Cancel</button>
              <button
                className="danger"
                onClick={async () => {
                  try {
                    await api('/trackers/' + removing.id, 'DELETE', {
                      confirm: 'DELETE',
                      revision: removing.revision,
                    });
                    setRemoving(undefined);
                    offer(undefined);
                    await refresh();
                    navigate('My trackers');
                  } catch (e) {
                    report((e as Error).message);
                  }
                }}
              >
                Delete permanently
              </button>
            </div>
          </div>
        </Modal>
      )}
      {timer && switchTo && (
        <Modal title="Switch focus?" close={() => requestSwitch(undefined)}>
          <div className="body stack">
            <p>
              Current session ·{' '}
              {tasks.find((t) => t.id === timer.task_id)?.title ||
                trackers.find((t) => t.id === timer.tracker_id)?.config.name}
            </p>
            <b>
              Start{' '}
              {tasks.find((t) => t.id === switchTo.task_id)?.title ||
                trackers.find((t) => t.id === switchTo.tracker_id)?.config.name}
              ?
            </b>
            <p>
              Switching logs whole active minutes. A session under one minute will be discarded.
            </p>
            <button
              className="primary"
              onClick={async () => {
                try {
                  await api('/timer', 'POST', {
                    action: 'switch',
                    previous_timer: timer.id,
                    ...switchTo,
                  });
                  await refresh();
                  navigate('Focus');
                } catch (e) {
                  warn((e as Error).message);
                } finally {
                  requestSwitch(undefined);
                }
              }}
            >
              Finish and switch
            </button>
            <button
              onClick={() => {
                requestSwitch(undefined);
                navigate('Focus');
              }}
            >
              Return to current timer
            </button>
            <button onClick={() => requestSwitch(undefined)}>Cancel</button>
          </div>
        </Modal>
      )}
      {quick && (
        <QuickAdd
          captureId={quick.captureId}
          actions={actions}
          day={quick.day || today}
          title={quick.title}
          trackerId={quick.trackerId}
          close={() => quickAdd(undefined)}
          refresh={async (destination) => {
            await refresh();
            message('Saved to ' + destination);
            setTimeout(() => message(''), 3200);
          }}
          detail={(title, trackerId, day) => {
            quickAdd(undefined);
            edit({ title, trackerId, day, captureId: quick.captureId });
          }}
        />
      )}
      {moving && <CatchUp task={moving} actions={actions} close={() => move(undefined)} />}
      {undo && !error && !toast && (
        <div className="toast row" role="status">
          Task updated{' '}
          <button
            className="link"
            onClick={async () => {
              offer(undefined);
              try {
                await api(undo.url, 'PATCH', undo.body);
                await refresh();
              } catch (e) {
                warn((e as Error).message);
              }
            }}
          >
            Undo
          </button>
          <button aria-label="Dismiss undo" className="icon" onClick={() => offer(undefined)}>
            <X />
          </button>
        </div>
      )}
      {editor && (
        <TaskEditor
          editor={editor}
          close={() => edit(undefined)}
          actions={actions}
          reload={refresh}
        />
      )}
      {query !== null && (
        <Finder
          {...{ tasks, trackers, entries, actions, visit }}
          close={() => search(null)}
          openEntry={(e) => {
            const section =
              e.kind === 'review'
                ? 'Analytics'
                : e.kind === 'capture'
                  ? 'Quick capture'
                  : e.kind === 'note'
                    ? 'Notes'
                    : 'DSA';
            if (e.tracker_id) navigate('Tracker', e.tracker_id, section);
            else navigate(section);
            setTimeout(() => document.getElementById('entry-' + e.id)?.focus(), 100);
          }}
        />
      )}
      {(error || toast) && (
        <div className="toast row" role={error ? 'alert' : 'status'}>
          {!error && <span aria-hidden="true">✓</span>}
          {error || toast}
          <button
            className="icon"
            aria-label="Dismiss message"
            onClick={() => {
              warn('');
              message('');
            }}
          >
            <X />
          </button>
        </div>
      )}
    </div>
  );
}
