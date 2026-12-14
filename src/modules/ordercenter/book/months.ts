import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { addMonth } from './model';

/**
 * Month tabs of a workbook: from `first` up to next month, any later month that already holds data,
 * and months added with the + tab (kept on this device until a day of it is saved, then everyone sees it).
 */
export function useMonthTabs(first: string, today: string, table: string, dateCol: string, lsKey: string) {
  const [extra, setExtra] = useState<string[]>(() => { try { return JSON.parse(localStorage.getItem(lsKey) ?? '[]') as string[]; } catch { return []; } });
  const [lastSaved, setLastSaved] = useState('');
  useEffect(() => {
    void supabase.from(table).select(dateCol).order(dateCol, { ascending: false }).limit(1)
      .then(({ data }) => { const d = (data?.[0] as Record<string, string> | undefined)?.[dateCol]; if (d) setLastSaved(d.slice(0, 7)); });
  }, [table, dateCol]);
  const months = useMemo(() => {
    const end = [addMonth(today.slice(0, 7), 1), lastSaved, ...extra].filter(Boolean).sort().pop()!;
    const out: string[] = [];
    for (let m = first; m <= end; m = addMonth(m, 1)) out.push(m);
    return out;
  }, [first, today, lastSaved, extra]);
  /** The month after the last tab, and adding it as a tab. */
  const next = addMonth(months[months.length - 1], 1);
  const addNext = useCallback(() => {
    setExtra((x) => { const v = [...x.filter((m) => m > today.slice(0, 7)), next]; try { localStorage.setItem(lsKey, JSON.stringify(v)); } catch { /* private mode */ } return v; });
  }, [next, today, lsKey]);
  return { months, next, addNext };
}
