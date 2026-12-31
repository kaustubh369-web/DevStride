import { blank, emptyRule, shift, type Plan, type Rule } from './api';
import { newSetup, starters, dayCount, type Setup, type Kind } from './quickPlans';

export const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
export const stamp = (n: number) =>
  String(Math.floor(n / 60) % 24).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0');
export const spanOf = (start: string, end: string) => (minutes(end) || 1440) - minutes(start);
export const endOf = (s: Setup) =>
  s.start && s.span && Number.isInteger(s.span) && s.span >= 1 && s.span <= 366
    ? shift(s.start, s.span - 1)
    : '';
export const isRoutine = (kind: Kind) => kind === 'Class' || kind === 'ExamRoutine';
export function session(s: Setup, day?: string): Rule {
  const previous = s.slots?.at(-1);
  const at = previous?.at ? stamp(minutes(previous.at) + previous.minutes) : '09:00';
  const total = (s.slots || []).reduce((n, r) => n + r.minutes, 0);
  const duration = isRoutine(s.kind) ? 60 : Math.max(15, Math.round(s.hours * 60) - total);
  return {
    ...emptyRule(),
    title: '',
    repeat: day || s.kind === 'ExamRoutine' ? 'once' : s.kind === 'Class' ? 'weekly' : 'daily',
    on: day || (isRoutine(s.kind) ? s.start : null),
    at,
    minutes: Math.min(1440 - minutes(at), duration),
  };
}
// Share the daily hours between subjects. Leave sessions alone once they are customised.
export function addSubject(s: Setup, rebalance = true): Rule[] {
  const slots = s.slots || [];
  const share = (n: number) => Math.max(30, Math.floor((s.hours * 60) / n / 5) * 5);
  const first = slots[0]?.at ? minutes(slots[0].at) : 540;
  const total = Math.round(s.hours * 60);
  const count = slots.length + 1;
  const length = share(count);
  const even = slots.every(
    (r, i) =>
      r.repeat === 'daily' &&
      r.at === stamp(first + i * slots[0].minutes) &&
      r.minutes === (slots.length === 1 ? total : share(slots.length)),
  );
  const added = session(s);
  if (rebalance && even && first + count * length <= 1440)
    return [...slots, added].map((r, i) => ({
      ...r,
      at: stamp(first + i * length),
      minutes: length,
    }));
  return [...slots, { ...added, minutes: Math.min(length, 1440 - minutes(added.at!)) }];
}
// Picking a later exam extends the plan. Pulling the last exam back shortens it again.
export function examDate(s: Setup, id: string, field: 'due' | 'on', date: string): Partial<Setup> {
  const slots = (s.slots || []).map((r) =>
    r.id === id ? { ...r, [field]: date, ...(field === 'due' ? { until: null } : {}) } : r,
  );
  const end = endOf(s);
  const before = s.slots?.find((r) => r.id === id)?.[field];
  const last = slots
    .map((r) => r[field] || '')
    .sort()
    .at(-1)!;
  if (!date || !end || date <= s.start || (last <= end && before !== end)) return { slots };
  const span = dayCount(s.start, last);
  return span >= 1 && span <= 366 ? { slots, span } : { slots };
}
export function setup(kind: Kind, zone: string, plan?: Plan): Setup {
  // A new plan starts tomorrow once today's first session would already be over.
  const start = plan?.start || newSetup(kind, zone).start;
  const s: Setup = {
    ...newSetup(kind, plan?.timezone || zone),
    start,
    name: plan?.name || '',
    span: plan?.end ? Math.min(366, dayCount(start, plan.end)) : starters[kind].days || 30,
    hours: (plan?.target ?? (kind === 'Habit' ? 30 : 120)) / 60,
    weekdays: plan?.days || [0, 1, 2, 3, 4, 5, 6],
    rest: plan?.excluded || [],
    goal: plan?.goal || 100,
    color: plan?.color || starters[kind].color,
  };
  s.slots = plan
    ? plan.rules
        .filter((r) => !r.id.startsWith('paper-') && !r.id.startsWith('manual-'))
        .map((r) => ({ ...r, at: r.at?.slice(0, 5) || null }))
    : [session(s)];
  return s;
}
export function compile(s: Setup, old?: Plan): Plan {
  const end = endOf(s),
    base = starters[s.kind];
  if (!s.start || !end || !Number.isInteger(s.span) || s.span! < 1 || s.span! > 366)
    throw Error('Choose a start date and 1 to 366 days.');
  const rules: Rule[] = [];
  for (const slot of s.slots || []) {
    const r = { ...slot, title: slot.title.trim() || s.name.trim() || base.name };
    if (r.minutes < 1 || r.minutes > 1440 || (r.at && minutes(r.at) + r.minutes > 1440))
      throw Error('Choose an end time for ' + r.title + ' after its start, up to midnight.');
    if ((r.repeat !== 'daily' && !r.on) || (r.on && (r.on < s.start || r.on > end)))
      throw Error('Pick a date within your timetable for ' + r.title + '.');
    if (r.repeat === 'weekly' && r.on && !s.weekdays.includes((new Date(r.on).getUTCDay() + 6) % 7))
      throw Error('Include the day of ' + r.title + ' in your available days.');
    if (s.kind === 'Exam' && !r.event && r.repeat === 'daily' && r.due) {
      if (r.due <= s.start || r.due > end)
        throw Error('Choose an exam date after the first study day and inside the plan.');
      const last = shift(r.due, -1);
      if (!r.until || r.until > last) r.until = last;
      if (r.until === last)
        rules.push({
          ...emptyRule(),
          id: 'paper-' + r.id.slice(0, 58),
          title: (r.title + ' exam').slice(0, 160),
          on: r.due,
          event: true,
          due: r.due,
          lead: 0,
        });
    }
    rules.push(r);
  }
  const target = Math.round(s.hours * 60);
  if (!s.weekdays.length || target < 1 || target > 1440)
    throw Error('Choose at least one day and a daily goal up to 24 hours.');
  return {
    ...blank(s.timezone),
    ...old,
    adjustments: {},
    timetable: true,
    kind: s.kind,
    name: s.name.trim() || base.name,
    color: s.color || old?.color || base.color,
    icon: base.icon,
    start: s.start,
    end,
    days: s.weekdays,
    excluded: s.rest,
    opens: '00:00',
    closes: '00:00',
    quiet_from: '00:00',
    quiet_to: '00:00',
    goal: s.goal,
    target,
    rules: [...rules, ...(old?.rules.filter((r) => r.id.startsWith('manual-')) || [])],
  };
}
export function changeOccurrence(
  rules: Rule[],
  id: string,
  day: string,
  scope: string,
  next?: Rule,
  start = '0001-01-01',
) {
  return rules.flatMap((r) => {
    if (r.id !== id) return [r];
    if (scope === 'all' || r.repeat === 'once')
      return next
        ? [{ ...r, ...next, id: r.id, repeat: r.repeat, on: r.repeat === 'once' ? next.on : r.on }]
        : [];
    // Split the original sequence without duplicating the selected date.
    const before =
      scope === 'future'
        ? day > (r.on || start)
          ? [{ ...r, until: shift(day, -1) }]
          : []
        : [{ ...r, exceptions: [...r.exceptions, day] }];
    if (!next) return before;
    return [
      ...before,
      {
        ...next,
        id: crypto.randomUUID(),
        repeat: scope === 'future' ? r.repeat : 'once',
        on: scope === 'future' ? day : next.on || day,
        exceptions: scope === 'future' ? r.exceptions.filter((d) => d > day) : [],
        until: scope === 'future' ? r.until : null,
      },
    ];
  });
}
