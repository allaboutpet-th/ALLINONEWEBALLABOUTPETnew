import { supabase } from '@/lib/supabase';
import { toBangkokDate } from '@/lib/timezone';
import type { AttendanceRecord } from '@/lib/types';
import { calcPay, type PayProfile, type PayResult } from './payRules';

export const TH_MONTHS = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];

/** "2026-11" → first/last day and a Thai label. */
export function monthRange(ym: string) {
  const [y, m] = ym.split('-').map(Number);
  const start = `${ym}-01`;
  const end = `${ym}-${String(new Date(y, m, 0).getDate()).padStart(2, '0')}`;
  return { start, end, label: `${TH_MONTHS[m - 1]} ${y + 543}` };
}

export const shiftMonth = (ym: string, by: number) => {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(y, m - 1 + by, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

export const thisMonth = () => toBangkokDate(new Date()).slice(0, 7);

/** Attendance rows of one person in one month, keyed by Bangkok date. */
export async function loadAttendance(userId: string, ym: string): Promise<AttendanceRecord[]> {
  const { start, end } = monthRange(ym);
  const { data } = await supabase.from('attendance').select('*').eq('user_id', userId)
    .gte('check_in_at', `${start}T00:00:00+07:00`).lte('check_in_at', `${end}T23:59:59+07:00`)
    .order('check_in_at', { ascending: true });
  return (data ?? []) as AttendanceRecord[];
}

/**
 * Everything the pay rules need for one person and month, then the result.
 * `recordId` = the saved salary record of this month, so installments it already deducted count again on a recalc.
 */
export async function loadPay(userId: string, p: PayProfile, ym: string, recordId?: string | null): Promise<PayResult> {
  const { end } = monthRange(ym);
  const attendance = await loadAttendance(userId, ym);
  const otIds = attendance.map((a) => a.ot_request_id).filter(Boolean) as string[];
  const [ot, adv, loan] = await Promise.all([
    otIds.length ? supabase.from('ot_requests').select('id, status').in('id', otIds) : Promise.resolve({ data: [] }),
    supabase.from('advance_installments').select('id, amount, status, is_paid, salary_record_id, advance:advances(status)').eq('user_id', userId).lte('due_date', end),
    supabase.from('loan_installments').select('id, amount, status, is_paid, salary_record_id, loan:loans(status)').eq('user_id', userId).lte('due_date', end),
  ]);
  const approved = new Set(((ot.data ?? []) as { id: string; status: string }[]).filter((o) => o.status === 'approved').map((o) => o.id));
  type Inst = { id: string; amount: number; status: string; is_paid: boolean; salary_record_id: string | null };
  const parentStatus = (i: unknown, k: 'advance' | 'loan') => {
    const v = (i as Record<string, unknown>)[k] as { status?: string } | { status?: string }[] | null;
    return (Array.isArray(v) ? v[0] : v)?.status ?? '';
  };
  // Only approved requests are deducted, never twice: skip installments paid in cash or already taken by another month.
  const due = (i: Inst) => !i.is_paid && (i.status === 'pending' || (!!recordId && i.salary_record_id === recordId));
  const advRows = ((adv.data ?? []) as unknown as Inst[]).filter((i) => due(i) && ['approved', 'paid'].includes(parentStatus(i, 'advance')));
  const loanRows = ((loan.data ?? []) as unknown as Inst[]).filter((i) => due(i) && ['approved', 'active'].includes(parentStatus(i, 'loan')));
  return calcPay(
    p,
    attendance.map((a) => ({ date: toBangkokDate(new Date(a.check_in_at!)), att: a, otOk: !a.ot_request_id || approved.has(a.ot_request_id) })),
    advRows,
    loanRows,
  );
}

/** Due dates for N monthly installments, starting next month. */
export function installmentRows<K extends string>(key: K, parentId: string, userId: string, total: number, count: number) {
  const each = Math.round((total / count) * 100) / 100;
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() + i + 1); // day 1 avoids Jan 31 + 1 month = Mar 3
    // Last installment takes the rounding remainder so the parts add up to the total.
    const amount = i === count - 1 ? Math.round((total - each * (count - 1)) * 100) / 100 : each;
    return { [key]: parentId, user_id: userId, installment_number: i + 1, amount, due_date: toBangkokDate(d), status: 'pending', is_paid: false } as Record<K, string> & Record<string, unknown>;
  });
}
