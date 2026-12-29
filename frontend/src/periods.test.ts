import { expect, test } from 'vitest';
import { periods } from './Analytics';
import { shift } from './api';
test('ranges are inclusive and buckets have no gaps or overlaps', () => {
  for (const [days, n] of [
    [1, 1],
    [7, 7],
    [30, 5],
    [90, 13],
    [365, 11],
  ]) {
    const start = '2024-02-26',
      end = shift(start, days - 1);
    const bins = periods(start, end);
    expect(bins).toHaveLength(n);
    expect(bins[0].day).toBe(start);
    expect(bins.at(-1)?.through).toBe(end);
    bins.slice(1).forEach((b, i) => expect(b.day).toBe(shift(bins[i].through, 1)));
  }
});
