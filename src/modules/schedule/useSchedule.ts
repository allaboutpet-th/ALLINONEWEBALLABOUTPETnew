import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/lib/auth';
import { loadSchedule, sameName, type Branch, type Person, type Schedule } from './scheduleSheet';

/** The month's schedule from the sheet; reloads every minute and when the tab regains focus, so sheet edits appear. */
export function useSchedule(ym: string) {
  const [data, setData] = useState<Schedule | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [at, setAt] = useState<Date | null>(null);

  const reload = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    try {
      setData(await loadSchedule(ym)); setError(''); setAt(new Date());
    } catch (e) {
      if (!quiet) { setData(null); setError(e instanceof Error ? e.message : 'โหลดตารางงานไม่สำเร็จ'); }
    } finally {
      setLoading(false);
    }
  }, [ym]);

  useEffect(() => {
    reload();
    const t = setInterval(() => reload(true), 60_000);
    const onFocus = () => document.visibilityState === 'visible' && reload(true);
    document.addEventListener('visibilitychange', onFocus);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', onFocus); };
  }, [reload]);

  return { data, setData, error, loading, at, reload };
}

/**
 * Which sheet row is me: picked by hand on this device, else matched by name.
 * shortcut: the pick lives in localStorage; move it to the profile if staff switch devices a lot.
 */
export function useMe(data: Schedule | null): { me: { person: Person; branch: Branch } | null; pick: (name: string | null) => void; all: Person[] } {
  const { profile } = useAuth();
  const key = `aap:sched-me:${profile?.id}`;
  const [picked, setPicked] = useState<string | null>(() => { try { return localStorage.getItem(key); } catch { return null; } });
  const me = useMemo(() => {
    if (!data) return null;
    for (const branch of data.branches) {
      const person = branch.people.find((p) => (picked ? p.name === picked : sameName(p.name, profile?.full_name ?? '')));
      if (person) return { person, branch };
    }
    return null;
  }, [data, picked, profile]);
  const pick = (name: string | null) => {
    setPicked(name);
    try { if (name) localStorage.setItem(key, name); else localStorage.removeItem(key); } catch { /* private mode */ }
  };
  return { me, pick, all: data?.branches.flatMap((b) => b.people) ?? [] };
}
