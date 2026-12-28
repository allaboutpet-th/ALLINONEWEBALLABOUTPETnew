import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { loadSchedule, sameName, tabOf, type Branch, type Person, type Schedule } from './scheduleSheet';

/** The month's schedule from the sheet; reloads every minute and when the tab regains focus, so sheet edits appear. */
export function useSchedule(ym: string, enabled = true) {
  const [data, setData] = useState<Schedule | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [at, setAt] = useState<Date | null>(null);
  const ver = useRef('');

  const reload = useCallback(async (quiet = false) => {
    if (!enabled) { setLoading(false); return; }
    if (!quiet) setLoading(true);
    try {
      // a quiet refresh first asks one tiny question ("did any cell change?") and downloads the month only if it did
      if (quiet && ver.current) {
        const { data: v } = await supabase.from('work_cells').select('updated_at').eq('sheet', tabOf(ym)).order('updated_at', { ascending: false }).limit(1);
        if ((v?.[0] as { updated_at?: string } | undefined)?.updated_at === ver.current) { setAt(new Date()); return; }
      }
      const { data: v2 } = await supabase.from('work_cells').select('updated_at').eq('sheet', tabOf(ym)).order('updated_at', { ascending: false }).limit(1);
      ver.current = (v2?.[0] as { updated_at?: string } | undefined)?.updated_at ?? '';
      setData(await loadSchedule(ym)); setError(''); setAt(new Date());
    } catch (e) {
      if (!quiet) { setData(null); setError(e instanceof Error ? e.message : 'โหลดตารางงานไม่สำเร็จ'); }
    } finally {
      setLoading(false);
    }
  }, [ym, enabled]);

  useEffect(() => {
    reload();
    const t = setInterval(() => { if (document.visibilityState === 'visible') void reload(true); }, 300_000);
    const onFocus = () => document.visibilityState === 'visible' && reload(true);
    document.addEventListener('visibilitychange', onFocus);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', onFocus); };
  }, [reload]);

  return { data, setData, error, loading, at, reload };
}

/**
 * Which sheet row is me: the nickname saved on my profile, else a name match.
 * `claim` saves the nickname once; after that only a manager can change it (enforced by the database).
 */
export function useMe(data: Schedule | null): {
  me: { person: Person; branch: Branch } | null; all: Person[]; locked: boolean;
  claim: (name: string) => Promise<string | null>;
} {
  const { profile, refreshProfile } = useAuth();
  const nick = profile?.nickname ?? null;
  const me = useMemo(() => {
    if (!data) return null;
    for (const branch of data.branches) {
      const person = nick
        ? branch.people.find((p) => p.name === nick) ?? branch.people.find((p) => sameName(p.name, nick))
        : branch.people.find((p) => sameName(p.name, profile?.full_name ?? ''));
      if (person) return { person, branch };
    }
    return null;
  }, [data, nick, profile]);
  const claim = async (name: string) => {
    if (!profile) return 'กรุณาเข้าสู่ระบบ';
    const { error } = await supabase.from('profiles').update({ nickname: name }).eq('id', profile.id);
    if (error) return error.message.includes('nickname') && error.message.includes('column') ? 'ระบบยังไม่ได้อัปเดตฐานข้อมูล แจ้งหัวหน้า' : error.message;
    await refreshProfile();
    return null;
  };
  return { me, all: data?.branches.flatMap((b) => b.people) ?? [], locked: !!nick, claim };
}
