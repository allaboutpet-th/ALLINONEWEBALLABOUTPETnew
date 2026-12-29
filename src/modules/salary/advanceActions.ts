import { supabase } from '@/lib/supabase';
import { installmentRows } from './payData';

interface Req { id: string; user_id: string; amount: number | string; date: string; installment_count: number | null }

/** Approve an advance request: mark who / when, then make its monthly installments (counted from the day it was drawn). */
export async function approveAdvance(a: Req, by: string): Promise<string | null> {
  const up = await supabase.from('advances').update({ status: 'approved', approved_by: by, approved_at: new Date().toISOString() }).eq('id', a.id);
  if (up.error) return `อนุมัติไม่สำเร็จ: ${up.error.message}`;
  const have = await supabase.from('advance_installments').select('id', { count: 'exact', head: true }).eq('advance_id', a.id);
  if (!have.count) {
    const ins = await supabase.from('advance_installments').insert(installmentRows('advance_id', a.id, a.user_id, Number(a.amount), a.installment_count || 1, a.date));
    if (ins.error) return `อนุมัติแล้ว แต่สร้างงวดหักไม่สำเร็จ: ${ins.error.message}`;
  }
  return null;
}

/** Reject keeps who decided and when, so the history shows it. */
export async function rejectAdvance(id: string, by: string): Promise<string | null> {
  const { error } = await supabase.from('advances').update({ status: 'rejected', approved_by: by, approved_at: new Date().toISOString() }).eq('id', id);
  return error ? `ไม่สำเร็จ: ${error.message}` : null;
}
