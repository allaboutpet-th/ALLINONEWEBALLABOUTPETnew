import { useState, useEffect, useCallback } from 'react';
import { Check, X, Clock, CheckSquare } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { Section, StatusPill, DateTile, Empty, Loading, Item } from './kit';
import type { OTRequest, Profile } from '@/lib/types';

export function OTApproval() {
  const { user } = useAuth();
  const [requests, setRequests] = useState<(OTRequest & { profile?: Profile })[]>([]);
  const [loading, setLoading] = useState(true);
  const [processing, setProcessing] = useState<string | null>(null);

  const loadRequests = useCallback(async () => {
    setLoading(true);
    const { data } = await supabase
      .from('ot_requests')
      .select('*, profile:profiles(id, full_name)')
      .order('created_at', { ascending: false })
      .limit(50);
    if (data) setRequests(data as (OTRequest & { profile?: Profile })[]);
    setLoading(false);
  }, []);

  useEffect(() => { loadRequests(); }, [loadRequests]);

  const approve = async (id: string) => {
    setProcessing(id);
    await supabase.from('ot_requests').update({
      status: 'approved',
      approver_id: user?.id,
      approved_at: new Date().toISOString(),
    }).eq('id', id);
    await supabase.rpc('log_audit', {
      p_table_name: 'ot_requests', p_record_id: id, p_action: 'approve',
      p_old_value: JSON.stringify({ status: 'pending' }), p_new_value: JSON.stringify({ status: 'approved' }),
    });
    setProcessing(null);
    loadRequests();
  };

  const reject = async (id: string) => {
    setProcessing(id);
    await supabase.from('ot_requests').update({
      status: 'rejected',
      approver_id: user?.id,
      approved_at: new Date().toISOString(),
    }).eq('id', id);
    await supabase.rpc('log_audit', {
      p_table_name: 'ot_requests', p_record_id: id, p_action: 'reject',
      p_old_value: JSON.stringify({ status: 'pending' }), p_new_value: JSON.stringify({ status: 'rejected' }),
    });
    setProcessing(null);
    loadRequests();
  };

  const pending = requests.filter((r) => r.status === 'pending').length;

  return (
    <Section icon={<CheckSquare size={22} />} title="อนุมัติ OT" sub={pending ? `รออนุมัติ ${pending} รายการ` : 'ไม่มีรายการค้าง'}>
      {loading ? <Loading /> : requests.length === 0 ? (
        <Empty icon={<Clock size={28} />} title="ไม่มีคำขอ OT" sub="คำขอ OT ที่รออนุมัติจะแสดงที่นี่" />
      ) : (
        <ul className="divide-y divide-[var(--line)]">
          {requests.map((r, i) => (
            <Item key={r.id} i={i}>
              <DateTile date={r.date} />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="truncate font-semibold text-[var(--ink)]">{r.profile?.full_name ?? '—'}</span>
                  <StatusPill status={r.status} />
                </div>
                <p className="num mt-0.5 text-sm text-[var(--ink-2)]">{r.start_time.slice(0, 5)} – {r.end_time.slice(0, 5)}</p>
                {r.reason && <p className="truncate text-sm text-[var(--ink-3)]">{r.reason}</p>}
              </div>
              {r.status === 'pending' && (
                <div className="flex shrink-0 flex-col gap-2 sm:flex-row">
                  <button disabled={processing === r.id} onClick={() => approve(r.id)} aria-label="อนุมัติ" className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-full bg-[var(--success)] px-4 text-sm font-semibold text-white transition active:scale-95 disabled:opacity-50">
                    <Check size={16} /> <span className="hidden sm:inline">อนุมัติ</span>
                  </button>
                  <button disabled={processing === r.id} onClick={() => reject(r.id)} aria-label="ไม่อนุมัติ" className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-full px-4 text-sm font-semibold text-[var(--danger)] shadow-[inset_0_0_0_1.5px_currentColor] transition active:scale-95 disabled:opacity-50">
                    <X size={16} /> <span className="hidden sm:inline">ไม่อนุมัติ</span>
                  </button>
                </div>
              )}
            </Item>
          ))}
        </ul>
      )}
    </Section>
  );
}
