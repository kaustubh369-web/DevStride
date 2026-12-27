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
import {
  api,
  localDate,
  shift,
  emptyRule,
  blank,
  type Plan,
  type Task,
  type User,
  type Tracker,
  type Library,
} from './api';
import { Auth, Account, Brand, download, VerifyAccount } from './Account';
import { Today, TrackerCard } from './Today';
import { Builder } from './Builder';
import { List, TaskEditor, type Actions } from './tasks';
import { Calendar } from './Calendar';
import { type Timer, type Log, Focus } from './Focus';
import { Board, Journal, Milestones, type Entry } from './Workspace';
import { Inbox, type InboxData } from './Inbox';
import { Analytics } from './Analytics';
import { Modal, Badge } from './Fields';

const nav = {
  Today: LayoutDashboard,
  'My trackers': Layers,
  Calendar: CalendarDays,
  Projects: Columns3,
  Analytics: ChartNoAxesCombined,
  'Quick capture': NotebookPen,
  Templates: LayoutTemplate,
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
  if (!user) return <Auth ready={login} />;
  if (
    user.verification_required ||
    (!user.verified && user.mail_mode === 'brevo' && user.verification_sent !== undefined)
  )
    return <VerifyAccount user={user} update={login} exit={() => login(null)} />;
  return <Shell user={user} update={login} exit={() => login(null)} />;
}
type Editor = { task?: Task; day?: string; trackerId?: string; title?: string };
type Draft = { initial?: Plan; edit?: Tracker; extend?: boolean };
function Shell({
  user,
  update,
  exit,
}: {
  user: User;
  update: (u: User) => void;
  exit: () => void;
}) {
  const [page, go] = useState('Today'),
    [data, set] = useState<Data>(),
    [error, warn] = useState(''),
    [toast, message] = useState('');
  const [drawer, menu] = useState(false),
    [collapsed, collapse] = useState(false),
    [query, search] = useState<string | null>(null);
  const [editor, edit] = useState<Editor>(),
    [draft, build] = useState<Draft>(),
    [id, pick] = useState(''),
    [tab, view] = useState('Tasks'),
    [filter, change] = useState('active');
  const [inbox, notify] = useState<InboxData>({ items: [], unread: 0 });
  const today = localDate(user.settings.timezone);
  const refresh = useCallback(async () => {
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
      notify(await api('/inbox', 'POST'));
    } catch (e) {
      if ((e as Error).message.includes('sign in')) exit();
      else warn((e as Error).message);
    }
  }, []);
  useEffect(() => {
    void refresh();
    const poll = setInterval(() => {
      if (!document.hidden)
        api<InboxData>('/inbox', 'POST')
          .then(notify)
          .catch(() => warn('Inbox offline. Refresh to reconnect.'));
    }, 30000);
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'k' && !document.querySelector('dialog')) {
        e.preventDefault();
        search('');
      }
      if (e.key === 'Escape') menu(false);
    };
    window.addEventListener('keydown', key);
    return () => {
      clearInterval(poll);
      window.removeEventListener('keydown', key);
    };
  }, [refresh]);
  function navigate(name: string, tracker = '') {
    go(name);
    pick(tracker);
    view('Tasks');
    menu(false);
    search(null);
    change('active');
    window.scrollTo(0, 0);
  }
  async function mutate(path: string, method: string, body?: unknown) {
    try {
      if (path) await api(path, method, body);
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
        {error && <button onClick={refresh}>Retry</button>}
      </div>
    );
  const { trackers, tasks, logs, timer, library, entries } = data;
  const selected = trackers.find((t) => t.id === id);
  const active = trackers.filter((t) => t.status === 'active');
  const match = (row: { tracker_id: string }) =>
    id ? row.tracker_id === id : active.some((t) => t.id === row.tracker_id);
  const rows = tasks.filter(match),
    history = logs.filter(match);
  const actions: Actions = {
    trackers,
    today,
    open: (task, day, trackerId, title) => {
      search(null);
      if (!active.length && !task && !selected) {
        build({});
        return;
      }
      edit({ task, day, trackerId: trackerId || id || undefined, title });
    },
    mutate,
    start: (tracker_id, task_id) => {
      if (timer) {
        navigate('Focus');
        return;
      }
      void mutate('/timer', 'POST', { action: 'start', tracker_id, task_id });
      navigate('Focus');
    },
  };
  const visit = (t: Tracker) => navigate('Tracker', t.id);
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
      onChange={(e) => pick(e.target.value)}
    >
      <option value="">All active trackers</option>
      {trackers.map((t) => (
        <option key={t.id} value={t.id}>
          {t.config.name}
        </option>
      ))}
    </select>
  );
  const openTasks = (subset: Task[]) => (
    <section className="card">
      <div className="between">
        <h3>Tasks · {subset.length}</h3>
        <button onClick={() => actions.open()}>
          <Plus />
          Add task
        </button>
      </div>
      <List tasks={subset} actions={actions} dates />
    </section>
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
              onClick={() => navigate('Inbox')}
            >
              <Bell />
              {inbox.unread > 0 && <sup>{inbox.unread}</sup>}
            </button>
          </div>
        </header>
        <div className="content stack">
          {page === 'Today' ? (
            <Today
              {...{ tasks, logs, user, timer, actions, visit }}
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
                <button onClick={() => build({ edit: selected })}>Edit plan</button>
                {(!selected.config.end || selected.through < selected.config.end) && (
                  <button onClick={() => build({ edit: selected, extend: true })}>
                    Plan next dates
                  </button>
                )}
                <button
                  onClick={() =>
                    build({ initial: { ...selected.config, name: selected.config.name + ' copy' } })
                  }
                >
                  Duplicate
                </button>
                <button onClick={() => mutate('/trackers/' + id + '/template', 'POST')}>
                  Save template
                </button>
                <button onClick={() => download('template', selected.config)}>Export plan</button>
                <select
                  aria-label="Tracker status"
                  className="compact"
                  value={selected.status}
                  onChange={(e) => mutate('/trackers/' + id, 'PATCH', { status: e.target.value })}
                >
                  {['active', 'paused', 'archived'].map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </div>
              <p>{selected.config.description}</p>
              <small>
                {selected.config.start} – {selected.config.end || 'Ongoing'} · Planned through{' '}
                {selected.through} · {selected.config.timezone}
              </small>
              <div className="tabs">
                {[
                  'Tasks',
                  'Calendar',
                  'Milestones',
                  'Projects',
                  'Notes',
                  'DSA',
                  'Analytics',
                  'Focus',
                ].map((s) => (
                  <button key={s} onClick={() => view(s)} aria-pressed={s === tab}>
                    {s}
                  </button>
                ))}
              </div>
            </>
          )}
          {screen === 'Tasks' && openTasks(rows)}
          {screen === 'Milestones' && <Milestones tasks={rows} />}
          {screen === 'Projects' && (
            <>
              <button className="self-start" onClick={() => actions.open()}>
                <Plus />
                Add task
              </button>
              <Board tasks={rows} actions={actions} />
            </>
          )}
          {screen === 'Calendar' && <Calendar tasks={rows} actions={actions} />}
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
          {['Quick capture', 'Notes', 'DSA'].includes(screen) && (
            <Journal
              key={screen}
              entries={entries}
              kind={screen === 'Notes' ? 'note' : screen === 'DSA' ? 'problem' : 'capture'}
              tracker={selected}
              actions={actions}
            />
          )}
          {page === 'Inbox' && <Inbox data={inbox} actions={actions} />}
          {page === 'Settings' && <Account {...{ user, update, exit }} />}
          {page === 'Templates' && (
            <>
              <p>Select a starting point. Adjust dates and tasks before saving.</p>
              <div className="cards">
                {library.builtins.map(({ duration, ...p }) => (
                  <button
                    className="card tracker stack"
                    key={p.name}
                    onClick={() =>
                      build({
                        initial: {
                          ...blank(user.settings.timezone),
                          ...p,
                          end: duration ? shift(today, duration - 1) : null,
                          rules: p.rules!.map((r) => ({ ...emptyRule(), ...r })),
                        },
                      })
                    }
                  >
                    <Badge {...p} />
                    <h3>{p.name}</h3>
                    <p>{p.description}</p>
                    <small>{duration ? duration + ' days suggested' : 'Ongoing'}</small>
                  </button>
                ))}
              </div>
              <h2>Private templates</h2>
              {library.personal.map((t) => (
                <div className="between card" key={t.id}>
                  <button onClick={() => build({ initial: t.config })}>{t.name}</button>
                  <button
                    onClick={() =>
                      confirm('Delete this template?') && mutate('/templates/' + t.id, 'DELETE')
                    }
                  >
                    Delete
                  </button>
                </div>
              ))}
              <button className="self-start" onClick={builder}>
                Blank or import JSON
              </button>
            </>
          )}
        </div>
      </main>
      {draft && (
        <Builder
          {...draft}
          library={library}
          timezone={user.settings.timezone}
          close={() => build(undefined)}
          saved={async (identity) => {
            build(undefined);
            await refresh();
            navigate('Tracker', identity);
          }}
        />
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
        <Modal title="Search workspace" close={() => search(null)}>
          <div className="body stack">
            <input
              autoFocus
              aria-label="Search"
              placeholder="Find a tracker or task"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
            {trackers
              .filter((t) => t.config.name.toLowerCase().includes(query.toLowerCase()))
              .map((t) => (
                <button key={t.id} onClick={() => visit(t)}>
                  <Badge {...t.config} />
                  {t.config.name}
                </button>
              ))}
            <List
              actions={actions}
              dates
              tasks={tasks
                .filter((t) => t.title.toLowerCase().includes(query.toLowerCase()))
                .slice(0, 20)}
            />
          </div>
        </Modal>
      )}
      {(error || toast) && (
        <div className="toast row" role="alert">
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
