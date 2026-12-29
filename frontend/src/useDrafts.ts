import { useEffect, useRef, useState } from 'react';
import { api, type Tracker } from './api';
import type { Setup } from './quickPlans';
export type SavedDraft = { setup: Setup; saved?: string; revision?: number };
type Drafts = Record<string, SavedDraft | undefined>;

// Throttle typing, serialize requests, and never let a late save overwrite
// a newer field value or recreate a draft that has just been discarded.
export function useDrafts() {
  const [items, update] = useState<Drafts>({});
  const [ready, enable] = useState(false);
  const [error, warn] = useState('');
  const latest = useRef<Drafts>({});
  const versions = useRef<Record<string, string | undefined>>({});
  const queue = useRef(Promise.resolve());
  const timers = useRef<Record<string, number>>({});
  const mounted = useRef(true);
  useEffect(() => {
    const protect = (event: BeforeUnloadEvent) => {
      if (Object.values(latest.current).some(d => d && !d.saved)) {
        event.preventDefault();
        event.returnValue = true;
      }
    };
    window.addEventListener('beforeunload', protect);
    api<Drafts>('/drafts')
      .then((rows) => {
        latest.current = rows;
        for (const [key, d] of Object.entries(rows)) versions.current[key] = d?.saved;
        update(rows);
        enable(true);
      })
      .catch(() => warn('Drafts unavailable. Reload to reconnect before editing.'));
    return () => {
      window.removeEventListener('beforeunload', protect);
      mounted.current = false;
      Object.values(timers.current).forEach(clearTimeout);
    };
  }, []);
  function remember(tracker?: Tracker, setup?: Setup) {
    const key = tracker?.id || 'new';
    const value = setup ? { setup, revision: tracker?.revision } : undefined;
    latest.current = { ...latest.current, [key]: value };
    update(latest.current);
    clearTimeout(timers.current[key]);
    function write() {
      queue.current = queue.current
        .then(async () => {
          if (!mounted.current || latest.current[key] !== value) return;
          const result = await api<SavedDraft | null>('/drafts', 'PUT', {
            tracker_id: tracker?.id,
            revision: tracker?.revision,
            expected: versions.current[key],
            setup: setup ?? null,
          });
          versions.current[key] = result?.saved;
          if (latest.current[key] === value) {
            latest.current = { ...latest.current, [key]: result || undefined };
            update(latest.current);
            warn('');
          }
        })
        .catch((e) => warn('Draft not saved. ' + e.message));
      return queue.current;
    }
    if (!setup) return write();
    timers.current[key] = window.setTimeout(write, 350);
  }
  return { items, remember, error, ready };
}
