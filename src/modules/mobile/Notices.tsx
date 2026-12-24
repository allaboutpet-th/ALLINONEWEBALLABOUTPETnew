import { useCallback, useEffect, useState } from 'react';
import { Bell, HandCoins } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { useNav } from '@/components/mobile/Layout';
import { setHash } from '@/lib/hash';
import type { Notification } from '@/lib/types';

/** Home card: unread notifications, and (owner / super_admin) the advance requests waiting for approval. */
export function Notices() {
  const { user, hasRole } = useAuth();
  const { go } = useNav();
  const top = hasRole(['owner', 'super_admin']);
  const [items, setItems] = useState<Notification[]>([]);
  const [pending, setPending] = useState(0);

  const load = useCallback(async () => {
    if (!user) return;
    const [n, p] = await Promise.all([
      supabase.from('notifications').select('*').eq('user_id', user.id).eq('is_read', false).order('created_at', { ascending: false }).limit(6),
      top ? supabase.from('advances').select('id', { count: 'exact', head: true }).eq('status', 'pending') : Promise.resolve({ count: 0 }),
    ]);
    if (!n.error) setItems((n.data ?? []) as Notification[]);
    setPending((p as { count: number | null }).count ?? 0);
  }, [user, top]);
  useEffect(() => {
    void load();
    const t = window.setInterval(() => { if (document.visibilityState === 'visible') void load(); }, 60000);
    return () => window.clearInterval(t);
  }, [load]);

  const open = (link: string | null) => {
    const [page, tab] = (link ?? '').split(':');
    if (page === 'salary') setHash(`sal-${tab || 'advances'}`);
    if (page) go(page);
  };
  const read = async (n: Notification) => {
    setItems((l) => l.filter((x) => x.id !== n.id));
    await supabase.from('notifications').update({ is_read: true }).eq('id', n.id);
    open(n.link);
  };

  // the pending count already says it for owners; skip the same message twice
  const list = items.filter((n) => !(top && n.event_type === 'advance_requested'));
  if (!list.length && !pending) return null;
  return (
    <section className="m-card space-y-2 p-4" aria-label="การแจ้งเตือน">
      <p className="flex items-center gap-2 text-[15px] font-bold text-[var(--ink)]"><Bell size={18} className="text-[var(--brand)]" />การแจ้งเตือน</p>
      {pending > 0 && (
        <button onClick={() => open('salary:advances')} className="flex w-full items-center gap-3 rounded-xl bg-amber-400/20 px-3 py-2.5 text-left ring-1 ring-inset ring-amber-400/50">
          <HandCoins size={20} className="shrink-0 text-amber-700 dark:text-amber-300" />
          <span className="min-w-0 flex-1"><span className="block text-sm font-bold text-[var(--ink)]">มีคำขอเบิกเงินล่วงหน้า {pending} รายการรออนุมัติ</span><span className="block text-xs text-[var(--ink-3)]">แตะเพื่ออนุมัติ / ไม่อนุมัติ</span></span>
        </button>
      )}
      {list.map((n) => (
        <button key={n.id} onClick={() => void read(n)} className="flex w-full items-start gap-3 rounded-xl bg-[var(--bg)] px-3 py-2.5 text-left">
          <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-[var(--brand)]" />
          <span className="min-w-0 flex-1"><span className="block text-sm font-bold text-[var(--ink)]">{n.title}</span>{n.body && <span className="block text-xs text-[var(--ink-3)]">{n.body}</span>}</span>
        </button>
      ))}
    </section>
  );
}
