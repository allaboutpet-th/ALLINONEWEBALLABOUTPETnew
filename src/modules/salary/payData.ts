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
  const { start, end } = monthRange(ym);
  const attendance = await loadAttendance(userId, ym);
  const otIds = attendance.map((a) => a.ot_request_id).filter(Boolean) as string[];
  const [ot, adv, taken, loan] = await Promise.all([
    otIds.length ? supabase.from('ot_requests').select('id, status').in('id', otIds) : Promise.resolve({ data: [] }),
    supabase.from('advance_installments').select('id, amount, status, is_paid, salary_record_id, installment_number, due_date, parent:advances(status, reason, date, installment_count)').eq('user_id', userId).lte('due_date', end),
    supabase.from('advances').select('date, amount, status').eq('user_id', userId).gte('date', start).lte('date', end).neq('status', 'rejected'),
    supabase.from('loan_installments').select('id, amount, status, is_paid, salary_record_id, installment_number, due_date, parent:loans(status, reason, installment_count)').eq('user_id', userId).lte('due_date', end),
  ]);
  const approved = new Set(((ot.data ?? []) as { id: string; status: string }[]).filter((o) => o.status === 'approved').map((o) => o.id));
  type Parent = { status?: string; reason?: string | null; date?: string; installment_count?: number };
  type Inst = { id: string; amount: number; status: string; is_paid: boolean; salary_record_id: string | null; installment_number: number; due_date: string; parent: Parent | Parent[] | null };
  const parentOf = (i: Inst): Parent => (Array.isArray(i.parent) ? i.parent[0] : i.parent) ?? {};
  // Only approved requests are deducted, never twice: skip installments paid in cash or already taken by another month.
  const due = (i: Inst) => !i.is_paid && (i.status === 'pending' || (!!recordId && i.salary_record_id === recordId));
  const pick = (rows: unknown, ok: string[]) => ((rows ?? []) as Inst[])
    .filter((i) => due(i) && ok.includes(parentOf(i).status ?? ''))
    .map((i) => {
      const pr = parentOf(i);
      const what = [pr.date && `วันที่เบิก ${pr.date.slice(8, 10)}/${pr.date.slice(5, 7)}`, pr.reason].filter(Boolean).join(' · ');
      return { id: i.id, amount: i.amount, date: i.due_date, label: `${what} (งวด ${i.installment_number}/${pr.installment_count ?? '?'})` };
    });
  const advRows = pick(adv.data, ['approved', 'paid']);
  const loanRows = pick(loan.data, ['approved', 'active']);
  const drawn: NonNullable<PayResult['drawn']> = {};
  for (const a of (taken.data ?? []) as { date: string; amount: number; status: string }[]) {
    const k = a.date.slice(0, 10), cur = drawn[k] ?? { amount: 0, pending: true };
    drawn[k] = { amount: cur.amount + Number(a.amount), pending: cur.pending && a.status === 'pending' };
  }
  return {
    ...calcPay(
      p,
      attendance.map((a) => ({ date: toBangkokDate(new Date(a.check_in_at!)), att: a, otOk: !a.ot_request_id || approved.has(a.ot_request_id) })),
      advRows,
      loanRows,
    ),
    drawn,
  };
}

/** Due dates for N monthly installments, starting next month. */
export function installmentRows<K extends string>(key: K, parentId: string, userId: string, total: number, count: number, from?: string, sameMonth = false) {
  const each = Math.round((total / count) * 100) / 100;
  // `from` = the day the money was drawn: deductions count from the month after it (or that same month when sameMonth)
  const start = from ? new Date(`${from.slice(0, 10)}T12:00:00`) : new Date();
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(start); d.setDate(1); d.setMonth(d.getMonth() + i + (sameMonth ? 0 : 1)); // day 1 avoids Jan 31 + 1 month = Mar 3
    // Last installment takes the rounding remainder so the parts add up to the total.
    const amount = i === count - 1 ? Math.round((total - each * (count - 1)) * 100) / 100 : each;
    return { [key]: parentId, user_id: userId, installment_number: i + 1, amount, due_date: toBangkokDate(d), status: 'pending', is_paid: false } as Record<K, string> & Record<string, unknown>;
  });
}
