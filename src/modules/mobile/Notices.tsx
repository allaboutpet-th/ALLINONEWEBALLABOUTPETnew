import { useCallback, useEffect, useState } from 'react';
import { Bell, Check, HandCoins, X } from 'lucide-react';
import { approveAdvance, rejectAdvance } from '@/modules/salary/advanceActions';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { useNav } from '@/components/mobile/Layout';
import { setHash } from '@/lib/hash';
import type { Notification } from '@/lib/types';

/** Home card: unread notifications, and (owner / super_admin) the advance requests waiting for approval. */
interface Req { id: string; user_id: string; amount: number; date: string; reason: string | null; status: string; installment_count: number | null; approved_by: string | null; approved_at: string | null }
const baht = (n: number) => `฿${Math.round(n).toLocaleString('th-TH')}`;
const dm = (iso: string) => new Date(iso).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', timeZone: 'Asia/Bangkok' });

export function Notices() {
  const { user, hasRole } = useAuth();
  const { go } = useNav();
  const top = hasRole(['owner', 'super_admin']);
  const [items, setItems] = useState<Notification[]>([]);
  const [pending, setPending] = useState<Req[]>([]);
  const [recent, setRecent] = useState<Req[]>([]);
  const [names, setNames] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState('');
  const [showHist, setShowHist] = useState(false);

  const load = useCallback(async () => {
    if (!user) return;
    const n = await supabase.from('notifications').select('*').eq('user_id', user.id).eq('is_read', false).order('created_at', { ascending: false }).limit(6);
    if (!n.error) setItems((n.data ?? []) as Notification[]);
    if (top) {
      // the requests to decide, and the last decisions (who approved what), right on the home page
      const [p, r] = await Promise.all([
        supabase.from('advances').select('*').eq('status', 'pending').order('created_at', { ascending: false }).limit(20),
        supabase.from('advances').select('*').in('status', ['approved', 'rejected']).order('approved_at', { ascending: false, nullsFirst: false }).limit(6),
      ]);
      const pend = (p.data ?? []) as Req[], rec = (r.data ?? []) as Req[];
      setPending(pend); setRecent(rec);
      const ids = [...new Set([...pend, ...rec].flatMap((x) => [x.user_id, x.approved_by].filter(Boolean) as string[]))];
      if (ids.length) {
        const { data } = await supabase.from('profiles').select('id, full_name, nickname').in('id', ids);
        setNames(Object.fromEntries(((data ?? []) as { id: string; full_name: string; nickname: string | null }[]).map((x) => [x.id, x.nickname || x.full_name])));
      }
    }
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

  const decide = async (a: Req, ok: boolean) => {
    if (!user) return;
    setBusy(a.id); setMsg('');
    const err = ok ? await approveAdvance(a, user.id) : await rejectAdvance(a.id, user.id);
    setBusy('');
    setMsg(err ?? `${ok ? 'อนุมัติ' : 'ไม่อนุมัติ'}แล้ว ${baht(a.amount)} · ${names[a.user_id] ?? ''}`);
    void load();
  };

  // the pending list already says it for owners; skip the same message twice
  const list = items.filter((n) => !(top && n.event_type === 'advance_requested'));
  if (!list.length && !pending.length && !recent.length) return null;
  return (
    <section className="m-card space-y-2 p-4" aria-label="การแจ้งเตือน">
      <p className="flex items-center gap-2 text-[15px] font-bold text-[var(--ink)]"><Bell size={18} className="text-[var(--brand)]" />การแจ้งเตือน</p>
      {msg && <p className="rounded-xl bg-[var(--bg)] px-3 py-2 text-sm font-semibold text-[var(--ink)]">{msg}</p>}
      {pending.length > 0 && (
        <div className="space-y-2 rounded-xl bg-amber-400/15 p-2.5 ring-1 ring-inset ring-amber-400/40">
          <p className="flex items-center gap-2 px-1 text-sm font-bold text-[var(--ink)]"><HandCoins size={18} className="text-amber-700 dark:text-amber-300" />คำขอเบิกเงินล่วงหน้ารออนุมัติ {pending.length} รายการ</p>
          {pending.map((a) => (
            <div key={a.id} className="rounded-lg bg-[var(--surface)] px-3 py-2.5">
              <p className="flex items-baseline justify-between gap-2 text-sm font-bold text-[var(--ink)]"><span>{names[a.user_id] ?? 'พนักงาน'}</span><span className="num">{baht(a.amount)}</span></p>
              <p className="text-xs text-[var(--ink-3)]">{dm(a.date)} · {a.installment_count ?? 1} งวด{a.reason ? ` · ${a.reason}` : ''}</p>
              <div className="mt-2 flex gap-2">
                <button disabled={busy === a.id} onClick={() => void decide(a, true)} className="inline-flex h-9 flex-1 items-center justify-center gap-1 rounded-lg bg-[var(--brand)] text-sm font-bold text-white disabled:opacity-50"><Check size={15} />อนุมัติ</button>
                <button disabled={busy === a.id} onClick={() => void decide(a, false)} className="inline-flex h-9 flex-1 items-center justify-center gap-1 rounded-lg text-sm font-bold text-[var(--danger)] ring-1 ring-inset ring-[var(--line)] disabled:opacity-50"><X size={15} />ไม่อนุมัติ</button>
              </div>
            </div>
          ))}
          <button onClick={() => open('salary:advances')} className="w-full text-center text-xs font-semibold text-[var(--link)]">ดูทั้งหมดในหน้าเบิกล่วงหน้า</button>
        </div>
      )}
      {recent.length > 0 && (
        <div>
          <button onClick={() => setShowHist((v) => !v)} className="text-xs font-semibold text-[var(--link)]">{showHist ? 'ซ่อน' : 'ดู'}ประวัติการอนุมัติล่าสุด ({recent.length})</button>
          {showHist && (
            <div className="mt-1.5 space-y-1.5">
              {recent.map((a) => (
                <p key={a.id} className="flex flex-wrap items-center gap-x-2 rounded-lg bg-[var(--bg)] px-3 py-2 text-xs text-[var(--ink-2)]">
                  <b className="text-[var(--ink)]">{names[a.user_id] ?? 'พนักงาน'}</b><span className="num">{baht(a.amount)}</span>
                  <span className={`rounded-full px-2 py-0.5 font-bold ${a.status === 'approved' ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' : 'bg-red-500/15 text-red-700 dark:text-red-300'}`}>{a.status === 'approved' ? 'อนุมัติ' : 'ไม่อนุมัติ'}</span>
                  <span className="text-[var(--ink-3)]">โดย {names[a.approved_by ?? ''] ?? '—'}{a.approved_at ? ` · ${dm(a.approved_at)}` : ''}</span>
                </p>
              ))}
            </div>
          )}
        </div>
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
