import { it, expect } from 'vitest';
import { ended, projectRows, groupedTasks, needsAttention } from './planning';
import { percent } from './tasks';
import type { Tracker, Task } from './api';
const task = {
  id: 'a',
  tracker_id: 'study',
  day: '2030-01-02',
  due: '2030-01-07',
  status: 'todo',
  details: { weight: 1, repeat: 'daily', items: [], id: 'x' },
} as unknown as Task;
const exam = { ...task, details: { ...task.details, event: true } };
it('separates missed sessions from future deadlines', () => {
  expect(needsAttention(task, '2030-01-03')).toBe(true);
  expect(needsAttention(exam, '2030-01-03')).toBe(false);
});
it('ignores calendar markers in progress', () =>
  expect(percent([{ ...task, status: 'done' }, exam])).toBe(100));
it('does not put 180 habit instances on a project board', () => {
  const rows = Array.from({ length: 180 }, (_, i) => ({ ...task, id: String(i) }));
  const project = { ...task, tracker_id: 'p' };
  expect(
    projectRows(
      [...rows, project, exam],
      [{ id: 'p', status: 'active', config: { kind: 'Project' } }] as Tracker[],
      '',
    ),
  ).toEqual([project]);
  expect(groupedTasks(rows)).toHaveLength(1);
});
it('knows when a timed session is over', () => {
  const timed = { ...task, starts: '2030-01-02T09:00:00Z', minutes: 60 };
  expect(ended(timed, Date.parse('2030-01-02T09:59:00Z'))).toBe(false);
  expect(ended(timed, Date.parse('2030-01-02T10:00:00Z'))).toBe(true);
  expect(ended({ ...timed, starts: null }, Date.parse('2031-01-01'))).toBe(false);
});
