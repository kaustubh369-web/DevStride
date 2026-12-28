import type { Task, Tracker } from './api';
export function needsAttention(t: Task, day: string) {
  return (
    !t.details.event &&
    ['doing', 'blocked', 'todo'].includes(t.status) &&
    (!t.day || t.day < day || (!!t.due && t.due < day))
  );
}
export function projectRows(tasks: Task[], trackers: Tracker[], filter: string) {
  const projects = new Set(
    trackers.filter((t) => t.config.kind === 'Project' && t.status === 'active').map((t) => t.id),
  );
  return tasks.filter(
    (t) =>
      !t.details.event &&
      (filter === 'all' || (filter ? t.tracker_id === filter : projects.has(t.tracker_id))),
  );
}
export function groupedTasks(rows: Task[]) {
  const group = new Map<string, Task>();
  for (const t of rows) {
    const key = t.details.repeat === 'once' ? t.id : t.tracker_id + ':' + t.details.id;
    const last = group.get(key);
    if (!last || (last.status === 'done' && t.status !== 'done')) group.set(key, t);
  }
  return [...group.values()];
}
