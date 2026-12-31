export async function api<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const res = await fetch('/api' + path, {
    method,
    headers: { 'content-type': 'application/json', 'x-devstride': '1' },
    body: method === 'GET' ? undefined : JSON.stringify(body ?? {}),
  }).catch(() => {
    throw Error('Could not reach DevStride. Check your connection and try again.');
  });
  const data = await res.json().catch(() => null);
  if (!res.ok)
    throw Object.assign(Error(data?.detail || 'Something went wrong. Refresh and try again.'), {
      status: res.status,
    });
  return data as T;
}
export type Settings = {
  timezone: string;
  target: number;
  budget: number;
  theme: string;
  reminders: boolean;
  quiet_start: string;
  quiet_end: string;
  lead: number;
  all_day: string;
  digest: boolean;
  review_day: number;
  review_time: string;
};
export type User = {
  name: string;
  email: string;
  verified: boolean;
  verification_required: boolean;
  verification_sent?: boolean;
  mail_mode: 'local' | 'mailjet' | 'unavailable';
  settings: Settings;
  tier: string;
  limits: { active_trackers: number | null; private_templates: boolean };
};
export type Rule = {
  id: string;
  title: string;
  category: string;
  milestone: string;
  minutes: number;
  weight: number;
  priority: number;
  items: string[];
  repeat: string;
  on: string | null;
  until: string | null;
  due: string | null;
  at: string | null;
  due_time: string | null;
  exceptions: string[];
  after: string;
  event: boolean;
  lead: number | null;
};
export type Plan = {
  timetable?: boolean;
  adjustments?: Record<string, number>;
  name: string;
  description: string;
  kind: string;
  icon: string;
  color: string;
  timezone: string;
  start: string;
  end: string | null;
  days: number[];
  opens: string;
  closes: string;
  quiet_from: string;
  quiet_to: string;
  excluded: string[];
  target: number;
  goal: number;
  today: boolean;
  alerts: boolean;
  rules: Rule[];
};
export type Tracker = {
  id: string;
  config: Plan;
  status: string;
  through: string;
  revision: number;
};
export type Library = {
  builtins: (Partial<Plan> & { duration: number | null })[];
  personal: { id: string; name: string; config: Plan }[];
};
export type Block = {
  key: string;
  title: string;
  day: string | null;
  due: string | null;
  minutes: number;
  starts: string | null;
  details: Rule & { reason: string; checked: string[] };
};
export type Task = Block & {
  id: string;
  tracker_id: string;
  status: string;
  locked: boolean;
  original_due: string | null;
  original_minutes: number;
  details: Rule & {
    reason: string;
    checked: string[];
    notes?: string;
    owner?: string;
    blocker?: string;
    evidence?: string;
    stage?: string;
    confidence?: number;
  };
};
export type Preview = {
  rows: Block[];
  through: string;
  warnings: string[];
  totals: Record<string, number>;
  fingerprint: string;
  preserved: number;
  updates?: {
    key: string;
    title: string;
    old_title: string;
    due: string | null;
    old_due: string | null;
  }[];
};
export function localDate(timezone: string, now = new Date()) {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: timezone }).format(now);
}
export function shift(d: string, n: number) {
  return new Date(Date.parse(d) + 86400000 * n).toISOString().slice(0, 10);
}
export function clock(t: string | null, timezone: string) {
  return t
    ? new Date(t).toLocaleTimeString('en-US', {
        timeZone: timezone,
        hour: 'numeric',
        minute: '2-digit',
      })
    : 'All day';
}
export function pretty(d: string, long = false) {
  return new Date(d + 'T12:00').toLocaleDateString(
    'en-US',
    long
      ? { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }
      : { month: 'short', day: 'numeric' },
  );
}
export function range(start: string, end: string | null) {
  if (!end) return pretty(start) + ' – Ongoing';
  if (start.slice(0, 4) === end.slice(0, 4)) return pretty(start) + ' – ' + pretty(end);
  return pretty(start) + ', ' + start.slice(0, 4) + ' – ' + pretty(end) + ', ' + end.slice(0, 4);
}
export function moment(iso: string) {
  return new Date(iso).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}
export function duration(n: number) {
  return (n >= 60 ? Math.floor(n / 60) + 'h ' : '') + (n % 60 || n === 0 ? (n % 60) + 'm' : '');
}
export const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const emptyRule = (): Rule => ({
  id: crypto.randomUUID(),
  title: '',
  minutes: 30,
  repeat: 'once',
  on: null,
  due: null,
  at: null,
  until: null,
  due_time: null,
  exceptions: [],
  priority: 2,
  category: '',
  milestone: '',
  items: [],
  weight: 1,
  after: '',
  event: false,
  lead: null,
});
export function blank(timezone: string): Plan {
  return {
    name: '',
    description: '',
    kind: 'Custom',
    icon: 'layers',
    color: '#568aff',
    timezone,
    start: localDate(timezone),
    end: null,
    opens: '09:00',
    closes: '18:00',
    quiet_from: '00:00',
    quiet_to: '00:00',
    days: [0, 1, 2, 3, 4, 5, 6],
    excluded: [],
    target: 120,
    goal: 100,
    alerts: true,
    today: true,
    rules: [],
  };
}
