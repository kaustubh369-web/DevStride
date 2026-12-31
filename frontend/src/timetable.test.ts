import { test, expect } from 'vitest';
import { addSubject, examDate, setup, compile, session, spanOf, changeOccurrence } from './timetable';
import { shift } from './api';
test('FinSight is 90 inclusive days and 3 hours in two windows', () => {
  const s = setup('Project', 'UTC');
  s.name = 'FinSight';
  s.span = 90;
  s.hours = 3;
  s.slots = [
    { ...session(s), at: '12:00', minutes: spanOf('12:00', '14:00') },
    { ...session(s), at: '21:00', minutes: 60 },
  ];
  const p = compile(s);
  expect(p.end).toBe(shift(s.start, 89));
  expect(p.rules.map((x) => x.minutes)).toEqual([120, 60]);
  expect(p.target).toBe(180);
  const r = p.rules[0],
    date = shift(s.start, 2);
  const edited = changeOccurrence(p.rules, r.id, date, 'one', { ...r, at: '08:00' });
  expect(edited[0].exceptions).toEqual([date]);
  expect(edited.at(1)?.repeat).toBe('once');
  expect(changeOccurrence(p.rules, r.id, date, 'future')[0].until).toBe(shift(s.start, 1));
});
test('classes recur weekly and papers once', () => {
  expect(setup('Class', 'UTC').slots?.[0].repeat).toBe('weekly');
  expect(setup('ExamRoutine', 'UTC').slots?.[0].repeat).toBe('once');
  expect(spanOf('23:00', '00:00')).toBe(60);
});
test('future changes on the first day leave no invalid earlier series', () => {
  const s = setup('Custom', 'UTC');
  const r = s.slots![0];
  const slots = changeOccurrence([r], r.id, s.start, 'future', { ...r, at: '11:00' }, s.start);
  expect(slots).toHaveLength(1);
  expect(slots[0].at).toBe('11:00');
});
test('exam subjects share the daily hours until a session is customised', () => {
  const s = setup('Exam', 'UTC');
  s.slots = addSubject(s);
  expect(s.slots.map((r) => [r.at, r.minutes])).toEqual([
    ['09:00', 60],
    ['10:00', 60],
  ]);
  s.slots = addSubject(s);
  expect(s.slots.map((r) => [r.at, r.minutes])).toEqual([
    ['09:00', 40],
    ['09:40', 40],
    ['10:20', 40],
  ]);
  s.slots[0] = { ...s.slots[0], at: '07:00' };
  const custom = addSubject(s);
  expect(custom.slice(0, 3)).toEqual(s.slots);
  expect(custom[3]).toMatchObject({ at: '11:00', minutes: 30 });
});
test('a later exam extends the plan and an earlier one shortens it again', () => {
  const s = setup('Exam', 'UTC');
  const [first] = s.slots!;
  Object.assign(s, examDate(s, first.id, 'due', shift(s.start, 5)));
  expect(s.span).toBe(14);
  Object.assign(s, examDate(s, first.id, 'due', shift(s.start, 30)));
  expect(s.span).toBe(31);
  Object.assign(s, examDate(s, first.id, 'due', shift(s.start, 20)));
  expect(s.span).toBe(21);
  expect(examDate(s, first.id, 'due', shift(s.start, 400)).span).toBeUndefined();
});
