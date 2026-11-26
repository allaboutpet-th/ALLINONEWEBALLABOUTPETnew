import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase';

export interface Person { id: string; name: string; avatar: string | null; tab: string; at: number }
const TAB_TH: Record<string, string> = { scan: 'หน้ายิงสินค้า', sheet: 'หน้าสต๊อก', buddy: 'หน้าบัดดี้', summary: 'หน้าสรุป', plan: 'หน้าวางแผน' };
export const tabLabel = (t: string) => TAB_TH[t] ?? 'สต๊อก';

/**
 * Who has the stock page open (shown as chips) and a "someone changed stock" signal, over one realtime channel (no database setup).
 * When another person saves a change, this screen reloads the stock after a short random wait, at most once every 15 seconds,
 * so many people can work at once without hammering the database.
 */
export function useStockRoom(opts: { on: boolean; me: { id: string; name: string; avatar: string | null } | null; tab: string; reload: () => Promise<void> }) {
  const { on, me, tab, reload } = opts;
  const [people, setPeople] = useState<Person[]>([]);
  const ch = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const ready = useRef(false);
  const last = useRef(0), timer = useRef<number>(0), ping = useRef<number>(0);
  const reloadRef = useRef(reload); reloadRef.current = reload;
  const meRef = useRef(me); meRef.current = me;
  const tabRef = useRef(tab); tabRef.current = tab;

  const refresh = useCallback(() => {
    if (timer.current) return;
    const wait = Math.max(Math.random() * 2500, last.current + 15000 - Date.now());
    timer.current = window.setTimeout(() => {
      timer.current = 0;
      if (document.visibilityState !== 'visible') return;
      last.current = Date.now(); reloadRef.current().catch(() => {});
    }, wait);
  }, []);

  useEffect(() => {
    const id = me?.id;
    if (!on || !id) return;
    const c = supabase.channel('stock-room', { config: { presence: { key: id }, broadcast: { self: false } } });
    ch.current = c;
    c.on('presence', { event: 'sync' }, () => {
      const st = c.presenceState() as Record<string, Person[]>;
      setPeople(Object.values(st).map((v) => v[v.length - 1]).filter(Boolean));
    }).on('broadcast', { event: 'changed' }, () => refresh())
      .subscribe(async (s) => {
        if (s !== 'SUBSCRIBED') return;
        ready.current = true;
        const m = meRef.current; if (m) await c.track({ id: m.id, name: m.name, avatar: m.avatar, tab: tabRef.current, at: Date.now() });
      });
    // coming back to the tab: catch up
    const vis = () => { if (document.visibilityState === 'visible' && Date.now() - last.current > 30000) refresh(); };
    document.addEventListener('visibilitychange', vis);
    return () => { document.removeEventListener('visibilitychange', vis); window.clearTimeout(timer.current); timer.current = 0; ready.current = false; supabase.removeChannel(c); ch.current = null; };
  }, [on, me?.id, refresh]);

  // which page this person is on
  useEffect(() => { const m = meRef.current; if (ready.current && ch.current && m) ch.current.track({ id: m.id, name: m.name, avatar: m.avatar, tab, at: Date.now() }).catch(() => {}); }, [tab]);

  /** Tell the others that stock changed (they reload shortly). Debounced. */
  const changed = useCallback(() => {
    window.clearTimeout(ping.current);
    ping.current = window.setTimeout(() => { ch.current?.send({ type: 'broadcast', event: 'changed', payload: {} }).catch(() => {}); }, 1200);
  }, []);
  return { people, changed };
}

/** "3 คนใช้งานอยู่": photos of the others with where they are; hover or tap for names. */
export function PresenceChips({ people, meId }: { people: Person[]; meId?: string }) {
  const [open, setOpen] = useState(false);
  const list = [...people].sort((a, b) => (a.id === meId ? -1 : b.id === meId ? 1 : a.name.localeCompare(b.name, 'th')));
  if (!list.length) return null;
  const shown = list.slice(0, 5);
  return (
    <div className="relative">
      <button onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-label={`${list.length} คนใช้งานสต๊อกอยู่`} className="flex items-center gap-2 rounded-full bg-[var(--surface)] py-1 pl-1 pr-3 shadow-sm ring-1 ring-inset ring-[var(--line)]">
        <span className="flex -space-x-2">
          {shown.map((p) => (
            <span key={p.id} title={`${p.name} · ${tabLabel(p.tab)}`} className="relative grid h-7 w-7 place-items-center overflow-hidden rounded-full bg-[var(--brand-50)] text-xs font-bold text-[var(--brand)] ring-2 ring-[var(--surface)]">
              {p.avatar ? <img src={p.avatar} alt="" className="h-full w-full object-cover" /> : (p.name || '?').charAt(0)}
            </span>
          ))}
        </span>
        <span className="flex items-center gap-1.5 text-xs font-bold text-[var(--ink-2)]"><span className="h-2 w-2 animate-pulse rounded-full bg-emerald-500" />{list.length} คนใช้งานอยู่</span>
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <ul className="absolute right-0 z-50 mt-2 w-64 overflow-hidden rounded-2xl bg-[var(--surface)] py-1 shadow-xl ring-1 ring-[var(--line)]">
            {list.map((p) => (
              <li key={p.id} className="flex items-center gap-2.5 px-3 py-2">
                <span className="grid h-8 w-8 shrink-0 place-items-center overflow-hidden rounded-full bg-[var(--brand-50)] text-sm font-bold text-[var(--brand)]">{p.avatar ? <img src={p.avatar} alt="" className="h-full w-full object-cover" /> : (p.name || '?').charAt(0)}</span>
                <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold text-[var(--ink)]">{p.name || 'ไม่ทราบชื่อ'}{p.id === meId ? ' (คุณ)' : ''}</span><span className="block truncate text-xs text-[var(--ink-3)]">อยู่ที่{tabLabel(p.tab)}</span></span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
