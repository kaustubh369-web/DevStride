import { blank, emptyRule, shift, type Plan, type Rule } from './api';

export const starters = {
  Custom: {
    name: 'Blank tracker',
    hint: 'Make your own timetable',
    days: 30,
    color: '#75dcd9',
    icon: 'layers',
  },
  Class: {
    name: 'Class routine',
    hint: 'Weekly classes and labs',
    days: 90,
    color: '#87b5ff',
    icon: 'book',
  },
  ExamRoutine: {
    name: 'Exam routine',
    hint: 'One date and time for each paper',
    days: 14,
    color: '#ffb876',
    icon: 'target',
  },
  Growth: {
    name: 'Personal growth',
    hint: 'Time for a skill or a daily practice',
    days: 30,
    color: '#d3a4ff',
    icon: 'heart',
  },
  Exam: {
    name: 'Exam prep',
    icon: 'target',
    color: '#b09aff',
    hint: 'Subjects, exam dates and your syllabus',
    days: 14,
  },
  Project: {
    name: 'Project',
    icon: 'rocket',
    color: '#ffa970',
    hint: 'Reserve time to build and test',
    days: 30,
  },
  Roadmap: {
    name: '90-day roadmap',
    icon: 'layers',
    color: '#69d4ef',
    hint: 'Split your day across different goals',
    days: 90,
  },
  Learning: {
    name: 'Personal learning',
    icon: 'book',
    color: '#79aaff',
    hint: 'Plan lessons for a course or skill',
    days: 28,
  },
  DSA: {
    name: 'DSA practice',
    icon: 'code',
    color: '#51dcb6',
    hint: 'Practice coding and track problems solved',
    days: 84,
  },
  Habit: {
    name: 'Daily habit',
    icon: 'heart',
    color: '#ff91b6',
    hint: 'Repeat a routine on days you choose',
    days: 0,
  },
} as const;
export type Kind = keyof typeof starters;
export type Group = { name: string; date: string; list: string };
export const group = (): Group => ({ name: '', date: '', list: '' });
export function newSetup(kind: Kind, timezone: string) {
  const { days } = starters[kind];
  const today = blank(timezone).start;
  const hour = Number(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: timezone,
      hour: '2-digit',
      hourCycle: 'h23',
    }).format(new Date()),
  );
  const start = hour >= 9 ? shift(today, 1) : today;
  return {
    kind,
    timezone,
    start,
    end: days && kind !== 'Exam' ? shift(start, days - 1) : '',
    name: '',
    groups: [group()],
    hours: kind === 'Habit' ? 0.5 : kind === 'DSA' ? 1.5 : kind === 'Roadmap' ? 6 : 2,
    session: 60,
    goal: 100,
    weekdays: [0, 1, 2, 3, 4, 5, 6],
    rest: [] as string[],
    lengths: [] as number[],
    opens: '09:00',
  };
}
export type Setup = ReturnType<typeof newSetup> & {
  slots?: Rule[];
  span?: number;
  target_minutes?: number;
  color?: string;
};
export const colors = {
  Blue: '#87b5ff',
  Cyan: '#69d4ef',
  Green: '#51dcb6',
  Yellow: '#f2d36b',
  Orange: '#ffa970',
  Red: '#ff8585',
  Pink: '#ff91b6',
  Purple: '#b09aff',
};
export function lines(text: string) {
  return text
    .split(/\r?\n/)
    .map((s) =>
      s
        .trim()
        .replace(/^(?:[-*•]|\d+[.)])\s+/, '')
        .trim(),
    )
    .filter(Boolean);
}
export const finalDate = (s: Setup) =>
  s.end ||
  (s.kind === 'Exam'
    ? s.groups
        .map((g) => g.date)
        .sort()
        .at(-1) || ''
    : '');
export function dayCount(start: string, end: string) {
  return 1 + (Date.parse(end) - Date.parse(start)) / 86400000;
}
function makeRule(props: Partial<Rule>, i: number): Rule {
  return { ...emptyRule(), ...props, id: 'step-' + String(i).padStart(4, '0') };
}

// Reserve enough slots for every earlier deadline before spreading the remaining
// work. An exam date itself is always a rest day for study sessions.
function schedule(s: Setup, end: string, target: number) {
  const exam = s.kind === 'Exam',
    project = s.kind === 'Project';
  const groups = s.groups.map((g) => ({
    ...g,
    name: g.name.trim(),
    topics: lines(g.list),
    date: g.date || end,
  }));
  const examDays = new Set(exam ? groups.map((g) => g.date) : []);
  if (exam && new Set(groups.map((g) => g.name.toLowerCase())).size !== groups.length)
    throw Error('Use a different subject name for each exam.');
  const days: string[] = [];
  const count = dayCount(s.start, end);
  if (count > 3653) throw Error('For plans longer than ten years, choose the custom builder.');
  for (let i = 0; i < count; i++) {
    const d = shift(s.start, i);
    if (
      !s.rest.includes(d) &&
      !examDays.has(d) &&
      s.weekdays.includes((new Date(d).getUTCDay() + 6) % 7)
    )
      days.push(d);
  }
  const minutes = Math.min(s.session, target);
  const perDay = Math.floor(target / minutes);
  const tasks: Partial<Rule>[] = [];
  const events: Partial<Rule>[] = [];
  for (const g of groups.sort((a, b) => a.date.localeCompare(b.date))) {
    if (!g.topics.length)
      throw Error(
        exam ? 'Add at least one lesson for each subject.' : 'Add at least one item to each list.',
      );
    if (exam && (!g.name || g.date <= s.start))
      throw Error('Give each subject a name and an exam date after your start date.');
    if (g.date > end || g.date < s.start)
      throw Error('Include every deadline in your tracker dates.');
    const due = exam ? shift(g.date, -1) : g.date;
    const label = g.name || (project ? 'Project' : 'Learning');
    for (const topic of g.topics) {
      const title = exam ? g.name + ' · ' + topic : topic;
      if (title.length > 160)
        throw Error(
          'Keep each task under 161 characters, including the subject. Split a long lesson across lines.',
        );
      tasks.push({ title, minutes, category: label, milestone: label, due });
    }
    if (exam)
      events.push({
        title: g.name + ' exam',
        category: g.name,
        milestone: g.name,
        on: g.date,
        due: g.date,
        event: true,
        lead: 1440,
      });
    if (tasks.length + events.length > 750)
      throw Error('Use up to 750 tasks and exams. Split a larger plan into trackers.');
    const available = days.filter((d) => d <= due).length * perDay;
    if (tasks.length > available)
      throw Error(
        'Only ' +
          available +
          ' sessions fit by ' +
          due +
          ' for ' +
          tasks.length +
          ' items. Start earlier, allow more hours or shorten sessions in Options.',
      );
  }
  // Spread ordered work evenly up to its deadline, with at least one slot
  // left for each subsequent item. The backend checks actual busy intervals.
  const latest: number[] = [];
  let next = days.length * perDay;
  for (let i = tasks.length - 1; i >= 0; i--) {
    const limit = days.filter((d) => d <= tasks[i].due!).length * perDay;
    next = latest[i] = Math.min(next, limit) - 1;
  }
  let first = 0;
  for (let i = 0; i < tasks.length;) {
    let j = i + 1;
    while (j < tasks.length && tasks[j].due === tasks[i].due) j++;
    const last = latest[j - 1];
    const nextMorning = Math.ceil(first / perDay) * perDay;
    if (nextMorning + j - i - 1 <= last) first = nextMorning;
    let slot = first;
    for (let k = i; k < j; k++) {
      slot = j - i === 1 ? first : first + Math.floor(((k - i) * (last - first)) / (j - i - 1));
      tasks[k].on = days[Math.floor(slot / perDay)];
    }
    first = slot + 1;
    i = j;
  }
  return [...tasks, ...events].map(makeRule);
}

export function createPlan(s: Setup): Plan {
  const { kind } = s;
  const { name, icon, color } = starters[kind];
  const end = finalDate(s);
  const target = Math.round(s.hours * 60);
  if (!s.start || (!end && kind !== 'Habit') || (end && end < s.start))
    throw Error('Check the start and end dates.');
  if (!s.weekdays.length) throw Error('Select at least one available day.');
  if (target < 1 || target > 1440) throw Error('Enter your available hours per day.');
  if (kind === 'Exam' && s.groups.some((g) => !g.date))
    throw Error('Add an exam date for each subject.');
  if (['Project', 'Learning', 'Roadmap'].includes(kind) && !s.name.trim())
    throw Error('Give your plan a name.');
  if (kind === 'Project' && s.groups.length > 1 && s.groups.some((g) => !g.name.trim()))
    throw Error('Name each milestone.');
  const plan = {
    ...blank(s.timezone),
    kind,
    icon,
    color,
    name: s.name.trim() || name,
    start: s.start,
    end: end || null,
    target,
    goal: s.goal,
    opens: s.opens,
    closes: '00:00',
    days: s.weekdays,
    excluded: s.rest,
  };
  if (['Habit', 'Roadmap', 'DSA'].includes(kind)) {
    const routines = lines(s.groups[0].list);
    if (
      !routines.length ||
      routines.length > Math.min(16, target) ||
      routines.some((t) => t.length > 160)
    )
      throw Error('Enter 1–16 short activities, one per line. Allow at least a minute for each.');
    if (
      s.lengths.length &&
      (s.lengths.length !== routines.length ||
        s.lengths.some((v) => !Number.isInteger(v) || v < 1) ||
        s.lengths.reduce((sum, v) => sum + v, 0) !== target)
    )
      throw Error(
        'Set minutes for each activity in Options. They must add up to ' + target + ' minutes.',
      );
    plan.rules = routines.map((title, i) =>
      makeRule(
        {
          title,
          category: kind,
          minutes:
            s.lengths[i] ??
            Math.floor(target / routines.length) + (i < target % routines.length ? 1 : 0),
          repeat: 'daily',
        },
        i,
      ),
    );
    if (kind === 'Habit') plan.name = routines[0].slice(0, 100);
  } else {
    plan.rules = schedule(s, end, target);
  }
  if (kind === 'Exam')
    plan.description = s.groups
      .map((g) => g.name.trim() + ' · ' + g.date)
      .join('   /   ')
      .slice(0, 3000);
  return plan;
}
