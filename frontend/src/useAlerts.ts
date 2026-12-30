import { useEffect, useRef, useState } from 'react';
import { api } from './api';

type Device = { enabled: boolean; details: boolean };
type Registration = Device & { public: string; endpoint_hash: string | null };
const off = { enabled: false, details: false };

async function browserPush() {
  const registration = await navigator.serviceWorker.register('/sw.js');
  if (registration?.active) return registration.pushManager;
  const ready = await navigator.serviceWorker.ready;
  return ready.pushManager;
}

async function within<T>(operation: Promise<T>, ms = 15000): Promise<T> {
  let timer: number | undefined;
  try {
    return await Promise.race([
      operation,
      new Promise<never>((_, reject) => {
        timer = window.setTimeout(() => reject(new Error('The connection timed out.')), ms);
      }),
    ]);
  } finally {
    window.clearTimeout(timer);
  }
}

// A browser subscription can outlive a sign-out. Never assume it belongs to this session.
async function matches(state: Registration, sub: PushSubscription | null) {
  if (!state.enabled || !sub || !state.endpoint_hash) return false;
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(sub.endpoint));
  return (
    Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('') ===
    state.endpoint_hash
  );
}

function publicKey(value: string) {
  const binary = atob(value.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(binary, (c) => c.charCodeAt(0));
}

export function useAlerts() {
  const supported =
    'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const [permission, setPermission] = useState(supported ? Notification.permission : 'default');
  const [device, update] = useState<Device>(off);
  const [notice, explain] = useState('');
  const [busy, wait] = useState(false);
  const [checking, check] = useState(supported && permission === 'granted');
  const [failed, setFailed] = useState(false);
  const changing = useRef(false);

  useEffect(() => {
    if (!supported) return;
    // Opening site settings and returning to the tab should immediately update the controls.
    const sync = () => {
      if (!changing.current && Notification.permission !== permission) {
        setPermission(Notification.permission);
        update(off);
        explain('');
        setFailed(false);
      }
    };
    window.addEventListener('focus', sync);
    document.addEventListener('visibilitychange', sync);
    return () => {
      window.removeEventListener('focus', sync);
      document.removeEventListener('visibilitychange', sync);
    };
  }, [supported, permission]);

  useEffect(() => {
    if (!supported || permission !== 'granted' || changing.current) {
      check(false);
      return;
    }
    let active = true;
    check(true);
    async function restore() {
      const state = await within(api<Registration>('/push'));
      if (!active || !state.enabled) return;
      const sub = await within(browserPush().then((manager) => manager.getSubscription()));
      const connected = await matches(state, sub);
      if (!active) return;
      if (connected) update({ enabled: true, details: state.details });
      else explain('Your browser subscription has changed. Reconnect to receive reminders.');
    }
    restore()
      .catch(() => {
        if (active) explain('Could not check this device. Check your connection and try again.');
      })
      .finally(() => {
        if (active) check(false);
      });
    return () => {
      active = false;
    };
  }, [supported, permission]);

  async function change(action: 'enable' | 'disable' | 'test' | 'details') {
    if (changing.current || checking || !supported) return;
    changing.current = true;
    wait(true);
    explain('');
    let connecting = false;
    try {
      if (action === 'disable') {
        await api('/push', 'DELETE');
        update(off);
        setFailed(false);
        const manager = await within(browserPush());
        const sub = await within(manager.getSubscription());
        if (sub) await within(sub.unsubscribe());
        return;
      }
      if (action === 'test') {
        explain('Sending a test to this device…');
        await api('/push/test', 'POST');
        explain(
          'Test sent. Check your notification centre. If it was silent, allow notification sounds in your phone settings.',
        );
        return;
      }
      const allowed =
        Notification.permission === 'default' && action === 'enable'
          ? await Notification.requestPermission()
          : Notification.permission;
      setPermission(allowed);
      if (allowed !== 'granted') {
        update(off);
        if (allowed === 'default') explain('Permission was dismissed. You can decide later.');
        return;
      }

      const state = await within(api<Registration>('/push'));
      connecting = true;
      const manager = await within(browserPush());
      let sub = await within(manager.getSubscription());
      if (sub && !(await matches(state, sub))) {
        await within(sub.unsubscribe());
        sub = null;
      }
      if (!sub) {
        sub = await within(
          manager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: publicKey(state.public),
          }),
          30000,
        );
      }
      connecting = false;
      const details = action === 'details' ? !device.details : state.details;
      const saved = await within(
        api<Device>('/push', 'PUT', { endpoint: sub.endpoint, keys: sub.toJSON().keys, details }),
      );
      if (!saved.enabled) throw Error('Could not save this device. Please retry.');
      update({ enabled: true, details });
      setFailed(false);
    } catch (error) {
      const status = (error as { status?: number }).status;
      if (action === 'test' && (status === 410 || status === 409)) {
        update(off);
        explain('This connection expired. Reconnect to receive reminders.');
      } else if (connecting && Notification.permission === 'granted') {
        update(off);
        setFailed(true);
        explain(
          'Permission is allowed, but the browser could not connect to its push service. Your in-app inbox still works.',
        );
      } else {
        explain((error as Error).message + ' Your in-app inbox still works.');
      }
    } finally {
      changing.current = false;
      wait(false);
    }
  }

  const blocked = permission === 'denied';
  const allowed = permission === 'granted';
  const status = !supported
    ? 'Unavailable'
    : checking
      ? 'Checking…'
      : blocked
        ? 'Blocked'
        : device.enabled
          ? 'On for this device'
          : allowed
            ? 'Permission allowed · Disconnected'
            : 'Off';
  const label = device.enabled
    ? 'Turn off device alerts'
    : busy
      ? 'Connecting…'
      : failed
        ? 'Retry connection'
        : allowed
          ? 'Connect device'
          : 'Enable device alerts';
  return {
    ...device,
    status,
    label,
    blocked,
    supported,
    notice,
    failed,
    busy: busy || checking,
    change,
  };
}
