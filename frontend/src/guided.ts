import { newSetup, starters, createPlan, type Setup, type Kind } from './quickPlans';
import type { Plan } from './api';

// Recover inputs from the previous quick builder as well as new plans. Rules
// with advanced dependencies or custom recurrences stay in the full editor.
export function restoreSetup(p?: Plan): Setup | undefined {
  if (!p || !Object.hasOwn(starters, p.kind)) return;
  const rules = p.rules.filter((r) => !r.id.startsWith('manual-'));
  if (
    !rules.length ||
    rules.some(
      (r) =>
        !r.id.startsWith('step-') ||
        r.after ||
        r.at ||
        r.until ||
        r.exceptions.length ||
        r.repeat === 'weekly',
    )
  )
    return;
  const kind = p.kind as Kind;
  const setup = {
    ...newSetup(kind, p.timezone),
    name: p.name,
    start: p.start,
    end: p.end || '',
    opens: p.opens.slice(0, 5),
    hours: p.target / 60,
    goal: p.goal,
    weekdays: p.days,
    rest: p.excluded,
  };
  const work = rules.filter((r) => !r.event);
  if (!work.length || p.target % 15 || work.some((r) => r.milestone && r.milestone !== r.category))
    return;
  if (['DSA', 'Roadmap', 'Habit'].includes(kind)) {
    if (!work.every((r) => r.repeat === 'daily')) return;
    setup.groups[0].list = work.map((r) => r.title).join('\n');
    if (
      kind === 'Roadmap' &&
      Math.max(...work.map((r) => r.minutes)) - Math.min(...work.map((r) => r.minutes)) > 1
    )
      setup.lengths = work.map((r) => r.minutes);
    return setup;
  }
  if (work.some((r) => r.minutes !== work[0].minutes || r.repeat !== 'once')) return;
  setup.session = work[0].minutes;
  const categories = [...new Set(work.map((r) => r.category))];
  if (
    kind === 'Exam' &&
    categories.some((name) => !rules.some((r) => r.event && r.category === name))
  )
    return;
  setup.groups = categories.map((name) => {
    const part = work.filter((r) => r.category === name);
    const exam = kind === 'Exam';
    const date = exam ? rules.find((r) => r.event && r.category === name)?.on : part[0].due;
    return {
      name: exam || (kind === 'Project' && name !== 'Project') ? name : '',
      date: exam || date !== p.end ? date || '' : '',
      list: part.map((r) => (exam ? r.title.replace(name + ' · ', '') : r.title)).join('\n'),
    };
  });
  if (kind === 'Exam' && setup.groups.some((g) => g.date === p.end)) setup.end = '';
  return setup;
}

// Keep identity independent of deadline order. Otherwise postponing one exam
// could attach its completed lesson to another subject.
export function applySetup(setup: Setup, old?: Plan, rename = true) {
  const plan = createPlan(setup);
  if (!old) return plan;
  const pool = [...old.rules.filter((r) => !r.id.startsWith('manual-'))];
  const manual = old.rules.filter((r) => r.id.startsWith('manual-'));
  // Reserve exact matches first. Only pair leftover names within the same
  // subject when the number of removed and added lessons agrees.
  const exact = plan.rules.map((r) => {
    const index = pool.findIndex(
      (x) =>
        (x.title === r.title || plan.kind === 'Habit') &&
        x.event === r.event &&
        x.category === r.category,
    );
    return index < 0 ? undefined : pool.splice(index, 1)[0];
  });
  const missing = plan.rules.filter((_, i) => !exact[i]);
  const candidates = pool.filter(
    (x) =>
      !x.event &&
      pool.filter((y) => y.category === x.category && !y.event).length ===
        missing.filter((y) => y.category === x.category && !y.event).length,
  );
  const matched = plan.rules.map((r, i) => {
    const index = rename && !r.event ? candidates.findIndex((v) => v.category === r.category) : -1;
    const prior = exact[i] ?? (index < 0 ? undefined : candidates.splice(index, 1)[0]);
    if (!prior) return { ...r, id: 'step-' + crypto.randomUUID().replaceAll('-', '').slice(0, 22) };
    const retainDate =
      plan.kind === 'Exam' &&
      !r.event &&
      prior.due === r.due &&
      plan.start === old.start &&
      prior.on &&
      (!plan.end || prior.on <= plan.end) &&
      !plan.rules.some((e) => e.event && e.on === prior.on);

    return {
      ...prior,
      title: r.title,
      category: r.category,
      milestone: r.milestone,
      on: retainDate ? prior.on : r.on,
      due: r.due,
      minutes: r.minutes,
    };
  });
  return {
    ...old,
    ...plan,
    description: plan.kind === 'Exam' ? plan.description : old.description,
    alerts: old.alerts,
    today: old.today,
    color: old.color,
    icon: old.icon,
    closes: old.closes,
    quiet_from: old.quiet_from,
    quiet_to: old.quiet_to,
    rules: [...matched, ...manual],
  };
}
