import { starters, type Kind } from './quickPlans';
import { Sample } from './Sample';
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
export function Auth({ ready }: { ready: (u: User, goal?: Kind) => void }) {
  const [goal, pick] = useState<Kind | ''>('');
  const [demo, tryDemo] = useState(false);
  const [mode, view] = useState<keyof typeof names>('login'),
    [notice, inform] = useState(''),
    [address, setAddress] = useState(''),
    [error, warn] = useState(''),
    [busy, wait] = useState(false);
  async function submit(form: HTMLFormElement) {
    wait(true);
    warn('');
    inform('');
    const data = Object.fromEntries(new FormData(form));
    if (mode === 'reset') data.code = String(data.code).trim();
    if (data.email) setAddress(String(data.email));
    if (mode === 'signup') data.timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    try {
      const res = await api<User>('/auth/' + mode, 'POST', data);
      if (mode === 'recover') view('reset');
      else if (mode === 'reset') {
        inform('Password updated. Sign in with your new password.');
        view('login');
      } else ready(res, mode === 'signup' && goal ? goal : undefined);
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
          <p>
            Turn your syllabus into a study week. Plan projects, keep up with habits and move missed
            sessions.
          </p>
          <div className="week-demo">
            <strong>Finals week</strong>
            <small>2 exams · 5 lessons</small>
            <span>Mon · Light</span>
            <span>Tue · Waves</span>
            <span>Wed · Practice paper</span>
            <span>Thu · Physics exam</span>
            <span>Fri · Series</span>
            <span>Sat · Calculus</span>
            <span>Sun · Maths exam</span>
          </div>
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
          {mode === 'login' && (
            <div className="sample-invite stack">
              <strong>Turn your syllabus, project or habit into a daily plan.</strong>
              <button type="button" onClick={() => tryDemo(true)}>
                Try a sample plan <ArrowUpRight />
              </button>
              <small>Explore without signing in. Save your own plans with a free account.</small>
            </div>
          )}
          <h1>{names[mode]}</h1>
          {mode === 'signup' && (
            <label>
              What would you like to plan first?
              <select value={goal} onChange={(e) => pick(e.target.value as Kind | '')}>
                <option value="">Choose after signup</option>
                {Object.entries(starters).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {notice && <p role="status">{notice}</p>}
          {mode === 'recover' && (
            <p>Enter your account email to request a one-time recovery code.</p>
          )}
          {mode === 'reset' && (
            <p role="status">
              If an account matches that email, check your inbox and spam folder. The latest code
              expires in 20 minutes.
            </p>
          )}
          {mode === 'signup' && (
            <label>
              Name
              <input
                autoComplete="name"
                name="name"
                required
                maxLength={70}
                placeholder="Your name"
              />
            </label>
          )}
          {mode !== 'reset' ? (
            <label>
              Email
              <input
                type="email"
                autoComplete="email"
                defaultValue={mode === 'signup' ? '' : address}
                required
                name="email"
                placeholder="you@example.com"
              />
            </label>
          ) : (
            <label>
              Recovery code
              <input
                name="code"
                autoComplete="one-time-code"
                autoCapitalize="none"
                spellCheck={false}
                required
                maxLength={100}
              />
            </label>
          )}
          {mode !== 'recover' && (
            <label>
              {mode === 'reset' ? 'New password' : 'Password'}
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
                inform('');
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
          {mode === 'reset' && (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                warn('');
                view('recover');
              }}
            >
              Request another code
            </button>
          )}
          <button
            type="button"
            disabled={busy}
            className="plain"
            onClick={() => {
              view(mode === 'login' ? 'signup' : 'login');
              warn('');
              inform('');
            }}
          >
            {mode === 'login' ? 'Create a free account' : 'Back to sign in'}
            <ArrowUpRight />
          </button>
        </form>
      </section>
      {demo && (
        <Sample
          close={() => tryDemo(false)}
          signup={() => {
            tryDemo(false);
            view('signup');
            warn('');
            inform('');
          }}
        />
      )}
    </main>
  );
}
type AccountProps = { user: User; update: (u: User) => void; exit: () => void };

function Verification({
  user,
  update,
  exit,
  standalone = false,
}: AccountProps & { standalone?: boolean }) {
  const local = user.mail_mode === 'local';
  const [busy, setBusy] = useState(false);
  const [error, warn] = useState(
    user.verification_sent === false
      ? 'Your account was created, but we could not send the code. Request a new one.'
      : '',
  );
  const [sent, setSent] = useState(user.verification_sent === true);
  async function run(action: () => Promise<void>) {
    setBusy(true);
    warn('');
    try {
      await action();
    } catch (err) {
      warn((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        const code = String(new FormData(e.currentTarget).get('code')).trim();
        void run(async () => update(await api<User>('/me/verify', 'POST', { code })));
      }}
    >
      {standalone && (
        <>
          <Brand />
          <h1>Verify your email</h1>
        </>
      )}
      <p className="break-all">{user.email}</p>
      <p role="status">
        {local
          ? 'Check the local development outbox.'
          : sent
            ? 'Check your inbox and spam folder.'
            : 'Request a code or enter the one you received.'}{' '}
        Only the latest code works for 20 minutes.
      </p>
      <label>
        Verification code
        <input
          required
          name="code"
          autoComplete="one-time-code"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={100}
          placeholder="Paste your code"
        />
      </label>
      {error && <p role="alert">{error}</p>}
      <button disabled={busy} className="primary">
        {busy ? 'Please wait…' : 'Verify email'}
      </button>
      <button
        disabled={busy}
        type="button"
        onClick={(e) => {
          const form = e.currentTarget.form;
          void run(async () => {
            await api('/me/code', 'POST');
            form?.reset();
            setSent(true);
          });
        }}
      >
        {sent ? 'Resend code' : 'Send code'}
      </button>
      {standalone && !user.verification_required && (
        <button
          type="button"
          disabled={busy}
          onClick={() => update({ ...user, verification_sent: undefined })}
        >
          Verify later in Settings
        </button>
      )}
      {standalone && (
        <button
          type="button"
          disabled={busy}
          className="plain"
          onClick={() =>
            void run(async () => {
              await api('/auth/logout', 'POST');
              exit();
            })
          }
        >
          Sign out
        </button>
      )}
    </form>
  );
}

export function VerifyAccount(props: AccountProps) {
  return (
    <main className="auth">
      <section className="intro">
        <Brand />
        <div>
          <h1>
            One last step<span>.</span>
          </h1>
          <p>Confirm your email so you can recover access to your workspace.</p>
        </div>
      </section>
      <section>
        <Verification {...props} standalone />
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
  const [demo, test] = useState(false);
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
      <div className="between wrap">
        <b>Account · {user.name}</b>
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
        <h3>Schedule and appearance</h3>
        <small>
          Your focus goal is a personal target. The planning limit caps scheduled time across active
          trackers.
        </small>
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
        <h3>Reminders · in-app only</h3>
        <small>
          While DevStride is open and online, the inbox checks for reminders every 30 seconds. No
          browser push or email reminders.
        </small>
        <button className="self-start" type="button" onClick={() => test(!demo)}>
          {demo ? 'Hide preview' : 'Preview reminder'}
        </button>
        {demo && (
          <p role="status">
            Sample · Physics starts {s.lead ? 'in ' + s.lead + ' min' : 'now'}. Only you can see
            this preview.
          </p>
        )}
        <Check
          label="In-app reminders"
          value={s.reminders}
          set={(reminders) => patch({ reminders })}
        />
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
                [
                  'Quiet from',
                  'Quiet until',
                  'All-day reminder time · optional',
                  'Weekly review time',
                ][i]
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
              {[
                'Off',
                'Monday',
                'Tuesday',
                'Wednesday',
                'Thursday',
                'Friday',
                'Saturday',
                'Sunday',
              ].map((v, i) => (
                <option key={v} value={i - 1}>
                  {v}
                </option>
              ))}
            </select>
          </label>
        </div>
        <button className="primary self-start">Save preferences</button>
      </form>
      <details className="card">
        <summary>Install DevStride on your device</summary>
        <p>
          In Chrome or Edge, open the browser menu and choose Install app or Add to Home screen. In
          Safari on iPhone, use Share → Add to Home Screen. Your workspace needs an internet
          connection.
        </p>
      </details>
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
        {!user.verified &&
          (user.mail_mode === 'unavailable' ? (
            <p>Email verification is temporarily unavailable.</p>
          ) : (
            <Verification user={user} update={update} exit={exit} />
          ))}
        <div className="row wrap">
          <button
            onClick={() => run(async () => download('devstride-export', await api('/me/export')))}
          >
            <Download />
            Export JSON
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
