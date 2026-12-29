import { test, expect } from 'vitest';
import { setup, compile, session, spanOf, changeOccurrence } from './timetable';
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
