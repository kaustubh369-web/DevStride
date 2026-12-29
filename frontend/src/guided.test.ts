import { expect, it } from 'vitest';
import { restoreSetup, applySetup } from './guided';
import { newSetup } from './quickPlans';
import { shift, emptyRule } from './api';
it('moves deadlines without transferring completion between subjects or losing custom tasks', () => {
  const s = newSetup('Exam', 'UTC');
  s.groups = ['English', 'Maths'].map((name, i) => ({
    name,
    list: 'Paper',
    date: shift(s.start, 3 + i),
  }));
  const p = applySetup(s);
  p.rules.push({ ...emptyRule(), id: 'manual-1', title: 'Call school' });
  const input = restoreSetup(p)!;
  input.groups[0].date = shift(s.start, 6);
  const next = applySetup(input, p);
  expect(next.rules[0].id).toBe(p.rules[1].id);
  expect(next.rules.at(-1)?.title).toBe('Call school');
  expect(next.end).toBe(shift(s.start, 6));
});
it('keeps the exact lesson when an earlier one is renamed', () => {
  const s = newSetup('Exam', 'UTC');
  s.groups = [{ name: 'A', date: shift(s.start, 5), list: 'Reading\nQuiz' }];
  const p = applySetup(s);
  s.groups[0].list = 'Reading basics\nQuiz';
  expect(applySetup(s, p).rules.map((r) => r.id)).toEqual(p.rules.map((r) => r.id));
  expect(applySetup(s, p, false).rules[0].id).not.toBe(p.rules[0].id);
});
it('remembers custom roadmap minutes and days off', () => {
  const s = newSetup('Roadmap', 'UTC');
  s.groups[0].list = 'Learn\nBuild';
  s.lengths = [120, 240];
  s.name = 'Summer';
  s.rest = [shift(s.start, 3)];
  const recovered = restoreSetup(applySetup(s))!;
  expect(recovered.lengths).toEqual(s.lengths);
  expect(recovered.rest).toEqual(s.rest);
  s.hours = 1;
  expect(() => applySetup(s)).toThrow(/minutes/);
});
