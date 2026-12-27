import { useState } from 'react';
import { ArrowRight, Download, LogOut, ArrowUpRight } from 'lucide-react';
import { api, type User, type Settings } from './api';
import { Check, Zone } from './Fields';
export function Brand() {
  return (
    <div className="brand">
      <svg width="34" height="34" viewBox="0 0 36 36" aria-hidden="true">
        <path fill="#5593ff" d="M2 29 16 5h8L10 29z" />
        <path fill="#75e6ff" d="M14 29 26 9l4 7-8 13z" />
        <path fill="#5593ff" d="m26 29 6-10 4 10z" />
      </svg>
      DevStride
    </div>
  );
}
const names = {
  login: 'Welcome back',
  signup: 'Create your account',
  recover: 'Recover access',
  reset: 'Reset your password',
};
export function Auth({ ready }: { ready: (u: User) => void }) {
  const [mode, view] = useState<keyof typeof names>('login'),
    [error, warn] = useState(''),
    [busy, wait] = useState(false);
  async function submit(form: HTMLFormElement) {
    wait(true);
    warn('');
    const data = Object.fromEntries(new FormData(form));
    if (mode === 'signup') data.timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    try {
      const res = await api<User>('/auth/' + mode, 'POST', data);
      if (mode === 'recover') view('reset');
      else if (mode === 'reset') view('login');
      else ready(res);
    } catch (e) {
      warn((e as Error).message);
    } finally {
      wait(false);
    }
  }
  return (
    <main className="auth">
      <section className="intro">
        <Brand />
        <div>
          <small>YOUR PERSONAL WORKSPACE</small>
          <h1>
            Make every
            <br />
            day count<span>.</span>
          </h1>
          <p>Plan your projects, build lasting habits and see your progress in one place.</p>
        </div>
      </section>
      <section>
        <form
          key={mode}
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            void submit(e.currentTarget);
          }}
        >
          <Brand />
          <h1>{names[mode]}</h1>
          {mode === 'signup' && (
            <label>
              Name
              <input autoComplete="name" name="name" required maxLength={70} placeholder="Your name" />
            </label>
          )}
          {mode !== 'reset' ? (
            <label>
              Email
              <input
                type="email"
                autoComplete="email"
                required
                name="email"
                placeholder="you@example.com"
              />
            </label>
          ) : (
            <label>
              Recovery code
              <input name="code" required />
              <small>Check the local outbox for a code. Codes expire in 20 minutes.</small>
            </label>
          )}
          {mode !== 'recover' && (
            <label>
              Password
              <input
                type="password"
                required
                name="password"
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                minLength={mode === 'login' ? 1 : 12}
                maxLength={256}
                placeholder={mode === 'login' ? 'Enter your password' : 'At least 12 characters'}
              />
            </label>
          )}
          {mode === 'login' && (
            <button
              type="button"
              className="link self-end"
              onClick={() => {
                view('recover');
                warn('');
              }}
            >
              Forgot password?
            </button>
          )}
          {error && <p role="alert">{error}</p>}
          <button className="primary" disabled={busy}>
            {busy
              ? 'Please wait…'
              : mode === 'login'
                ? 'Sign in'
                : mode === 'signup'
                  ? 'Create account'
                  : mode === 'recover'
                    ? 'Request code'
                    : 'Reset password'}
            <ArrowRight />
          </button>
          <button
            type="button"
            className="plain"
            onClick={() => {
              view(mode === 'login' ? 'signup' : 'login');
              warn('');
            }}
          >
            {mode === 'login' ? 'Create a free account' : 'Back to sign in'}
            <ArrowUpRight />
          </button>
        </form>
      </section>
    </main>
  );
}
export function download(name: string, body: unknown) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(body, null, 2)], { type: 'application/json' }),
  );
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name + '.json';
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function Account({
  user,
  update,
  exit,
}: {
  user: User;
  update: (u: User) => void;
  exit: () => void;
}) {
  const [s, set] = useState(user.settings),
    [message, show] = useState(''),
    [error, warn] = useState('');
  function patch(v: Partial<Settings>) {
    set({ ...s, ...v });
    show('');
  }
  async function run(fn: () => Promise<void>) {
    warn('');
    show('');
    try {
      await fn();
    } catch (e) {
      warn((e as Error).message);
    }
  }
  return (
    <div className="settings stack">
      <form
        className="card stack"
        onSubmit={(e) => {
          e.preventDefault();
          void run(async () => {
            update(await api<User>('/me', 'PUT', s));
            show('Preferences saved.');
          });
        }}
      >
        <h3>Preferences</h3>
        <div className="fields">
          <Zone value={s.timezone} set={(timezone) => patch({ timezone })} />
          <label>
            Theme
            <select value={s.theme} onChange={(e) => patch({ theme: e.target.value })}>
              <option>dark</option>
              <option>light</option>
            </select>
          </label>
          <label>
            Daily goal · minutes
            <input
              type="number"
              min={1}
              max={1440}
              required
              value={s.target || ''}
              onChange={(e) => patch({ target: +e.target.value })}
            />
          </label>
          <label>
            Planning limit · minutes per day
            <input
              type="number"
              min={1}
              max={1440}
              required
              value={s.budget || ''}
              onChange={(e) => patch({ budget: +e.target.value })}
            />
          </label>
        </div>
        <h3>Notifications</h3>
        <Check label="In-app reminders" value={s.reminders} set={(reminders) => patch({ reminders })} />
        <Check label="Daily overdue summary" value={s.digest} set={(digest) => patch({ digest })} />
        <div className="fields">
          <label>
            Session lead · minutes
            <input
              type="number"
              min={0}
              max={10080}
              value={s.lead}
              onChange={(e) => patch({ lead: +e.target.value })}
            />
          </label>
          {(['quiet_start', 'quiet_end', 'all_day', 'review_time'] as const).map((k, i) => (
            <label key={k}>
              {
                ['Quiet from', 'Quiet until', 'All-day reminder time · optional', 'Weekly review time'][
                  i
                ]
              }
              <input
                type="time"
                required={k !== 'all_day'}
                value={s[k]}
                onChange={(e) => patch({ [k]: e.target.value })}
              />
            </label>
          ))}
          <label>
            Weekly reminder
            <select value={s.review_day} onChange={(e) => patch({ review_day: +e.target.value })}>
              {['Off', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].map(
                (v, i) => (
                  <option key={v} value={i - 1}>
                    {v}
                  </option>
                ),
              )}
            </select>
          </label>
        </div>
        <button className="primary self-start">Save preferences</button>
      </form>
      {message && <p role="status">{message}</p>}
      {error && <p role="alert">{error}</p>}
      <section className="card stack">
        <h3>
          {user.email} · {user.tier}
        </h3>
        <p>Private account · {user.verified ? 'Verified' : 'Unverified'} · No billing</p>
        <p>
          Active tracker limit · {user.limits?.active_trackers ?? 'Unlimited'} · Private templates{' '}
          {user.limits?.private_templates ? 'enabled' : 'disabled'}
        </p>
        <div className="row wrap">
          {!user.verified && (
            <>
              <button
                onClick={() =>
                  run(async () => {
                    await api('/me/code', 'POST');
                    show('Check the local outbox for your code.');
                  })
                }
              >
                Request code
              </button>
              <button
                onClick={() =>
                  run(async () => {
                    const code = prompt('Verification code from the local outbox');
                    if (code) update(await api<User>('/me/verify', 'POST', { code }));
                  })
                }
              >
                Verify
              </button>
            </>
          )}
          <button onClick={() => run(async () => download('devstride-export', await api('/me/export')))}>
            <Download />
            Export JSON
          </button>
          <button
            onClick={() =>
              run(async () => {
                await api('/auth/logout', 'POST');
                exit();
              })
            }
          >
            <LogOut />
            Sign out
          </button>
        </div>
        <details>
          <summary>Delete account</summary>
          <form
            className="stack mt-4"
            onSubmit={(e) => {
              e.preventDefault();
              const payload = Object.fromEntries(new FormData(e.currentTarget));
              void run(async () => {
                await api('/me', 'DELETE', payload);
                exit();
              });
            }}
          >
            <p>
              Deletion permanently removes your account and its associated data from the running
              database.
            </p>
            <label>
              Type DELETE
              <input required name="confirm" pattern="DELETE" />
            </label>
            <label>
              Current password
              <input required name="password" type="password" />
            </label>
            <button className="danger">Permanently delete account</button>
          </form>
        </details>
      </section>
    </div>
  );
}
