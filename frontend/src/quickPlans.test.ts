import { describe, expect, it } from 'vitest';
import { createPlan, lines, newSetup } from './quickPlans';
import { shift } from './api';

describe('quick plans', () => {
  it('turns a pasted list into individual topics', () => {
    expect(lines('1. Trees\r\n\n- Graphs \n• Recursion')).toEqual(['Trees', 'Graphs', 'Recursion']);
  });
  it('respects each exam date, even if added out of order', () => {
    const s = newSetup('Exam', 'UTC');
    const day = (n: number) => shift(s.start, n);
    s.groups = [
      { name: 'Physics', date: day(4), list: 'Heat\nWaves\nSound' },
      { name: 'Maths', date: day(1), list: 'Sets\nLimits' },
    ];
    const p = createPlan(s);
    expect(p.end).toBe(day(4));
    expect(p.rules.map((t) => t.on)).toEqual([
      s.start,
      s.start,
      day(2),
      day(2),
      day(3),
      day(1),
      day(4),
    ]);
    expect(p.rules.filter((t) => t.event).map((t) => t.title)).toEqual([
      'Maths exam',
      'Physics exam',
    ]);
    expect(p.rules[0].title).toBe('Maths · Sets');
    expect(p.rules[0].due).toBe(s.start);
    expect(p.rules[2].due).toBe(day(3));
    s.end = day(2);
    expect(() => createPlan(s)).toThrow(/deadline/);
  });
  it('checks total demand before overlapping deadlines', () => {
    const s = newSetup('Exam', 'UTC');
    s.groups = ['A', 'B'].map((name) => ({ name, date: shift(s.start, 1), list: 'One\nTwo' }));
    expect(() => createPlan(s)).toThrow(/2 sessions/);
    s.session = 30;
    expect(createPlan(s).rules.filter((r) => !r.event)).toHaveLength(4);
  });
  it('reserves a slot for a later exam even on consecutive exam dates', () => {
    const s = newSetup('Exam', 'UTC');
    s.groups = [
      { name: 'A', date: shift(s.start, 2), list: 'One\nTwo' },
      { name: 'B', date: shift(s.start, 3), list: 'Three\nFour' },
    ];
    expect(
      createPlan(s)
        .rules.slice(0, 4)
        .map((t) => t.on),
    ).toEqual([s.start, s.start, shift(s.start, 1), shift(s.start, 1)]);
  });
  it('keeps milestone order, deadlines, fractional hours and available days', () => {
    const s = newSetup('Project', 'UTC');
    s.name = 'Site';
    s.start = '2030-04-01';
    s.end = '2030-04-08';
    s.weekdays = [0, 2, 4];
    s.hours = 0.75;
    s.groups = [
      { name: 'Design', list: 'Sketch\nPolish', date: '2030-04-04' },
      { name: 'Build', list: 'Code\nTest', date: '' },
    ];
    const p = createPlan(s);
    expect(p.rules.map((r) => r.on)).toEqual([
      '2030-04-01',
      '2030-04-03',
      '2030-04-05',
      '2030-04-08',
    ]);
    expect(p.rules.every((r) => r.minutes === 45)).toBe(true);
    expect(p.rules[3].milestone).toBe('Build');
  });
  it('keeps the 90 day preset editable and divides daily time without rounding loss', () => {
    const s = newSetup('Roadmap', 'UTC');
    s.name = 'My plan';
    s.groups[0].list = 'A\nB\nC\nD';
    s.hours = 1.25;
    const p = createPlan(s);
    expect(p.end).toBe(shift(p.start, 89));
    expect(p.rules.every((r) => r.repeat === 'daily')).toBe(true);
    expect(p.rules.reduce((n, r) => n + r.minutes, 0)).toBe(75);
  });
});
