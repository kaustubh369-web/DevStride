import { it, expect } from 'vitest';
import { readRoute } from './route';
it('handles reloads and malformed shortcuts', () => {
  expect(readRoute('#page=Calendar').page).toBe('Calendar');
  expect(readRoute('#page=Tracker&id=123').page).toBe('Today');
  expect(readRoute('#page=Analytics&tab=invalid').tab).toBe('Tasks');
});
