import { describe, it, expect } from 'vitest';
import { percent } from './tasks';
import { overlaps } from './Calendar';
import { shift, type Task } from './api';
describe('daily planning', () => {
  it('uses weighted leaves only', () => {
    expect(percent([])).toBeNull();
    expect(
      percent([
        { status: 'doing', details: { items: ['a', 'b'], checked: ['a'], weight: 2 } },
        { status: 'todo', details: { items: [], weight: 1 } },
      ] as Task[]),
    ).toBe(40);
  });
  it('detects overnight conflicts', () => {
    expect(
      overlaps([
        { starts: '2026-01-01T23:45Z', minutes: 30 },
        { starts: '2026-01-02T00:00Z', minutes: 10 },
      ] as Task[]),
    ).toBe(true);
  });
  it('rolls through leap days', () => expect(shift('2028-02-28', 1)).toBe('2028-02-29'));
});
