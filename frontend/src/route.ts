import { useEffect, useState } from 'react';
const home = { page: 'Today', id: '', tab: 'Tasks' };
const pages = [
  'Today',
  'My trackers',
  'Calendar',
  'Projects',
  'Analytics',
  'Quick capture',
  'Templates',
  'Inbox',
  'Settings',
  'Focus',
  'Tracker',
];
const tabs = ['Tasks', 'Calendar', 'Projects', 'Analytics', 'Focus', 'Milestones', 'Notes', 'DSA'];
export function readRoute(hash: string) {
  const params = new URLSearchParams(hash.slice(1));
  const page = params.get('page') || '',
    id = params.get('id') || '',
    tab = params.get('tab') || '';
  if (
    !pages.includes(page) ||
    (page === 'Tracker' && !id) ||
    (id && id !== 'all' && !/^[a-f0-9-]{36}$/i.test(id))
  )
    return home;
  return { page, id, tab: tabs.includes(tab) ? tab : 'Tasks' };
}
export function useRoute() {
  const [route, set] = useState(() => readRoute(location.hash));
  useEffect(() => {
    const restore = () => set(readRoute(location.hash));
    window.addEventListener('popstate', restore);
    return () => window.removeEventListener('popstate', restore);
  }, []);
  function push(page: string, id = '', tab = 'Tasks') {
    const next = { page, id, tab };
    const hash = '#' + new URLSearchParams(next);
    if (location.hash !== hash) window.history.pushState(null, '', hash);
    set(next);
  }
  return { ...route, push };
}
