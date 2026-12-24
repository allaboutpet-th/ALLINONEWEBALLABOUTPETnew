import type { AttendanceRecord } from '@/lib/types';

/** Shop pay rules. Change numbers here, every salary screen follows. */
export const RULES = {
  dayHours: 8,          // a full day of pay = 8 hours on the clock
  monthDays: 30,        // monthly hourly rate = salary / 30 / 8
  lateFinePer5Min: 10,  // ฿10 per full 5 minutes late (lateness itself starts after 5 min, set at check-in)
  dailyDefault: 400,
  monthlyDefault: 15000,
  otDefaultMultiplier: 1.5,
};

export interface PayProfile {
  salary_pay_type?: string | null;
  employment_type?: string | null;
  base_salary_rate?: number | string | null;
  salary_ot_type?: string | null;
  salary_ot_value?: number | string | null;
}

export interface Rates { payType: 'daily' | 'monthly'; baseRate: number; hourly: number; otType: 'fixed' | 'multiplier'; otValue: number }

export function ratesOf(p: PayProfile): Rates {
  const payType = (p.salary_pay_type ?? p.employment_type) === 'daily' ? 'daily' : 'monthly';
  const baseRate = Number(p.base_salary_rate) || (payType === 'daily' ? RULES.dailyDefault : RULES.monthlyDefault);
  const otType = p.salary_ot_type === 'fixed' ? 'fixed' : 'multiplier';
  const otValue = Number(p.salary_ot_value) || (otType === 'fixed' ? 0 : RULES.otDefaultMultiplier);
  const hourly = payType === 'daily' ? baseRate / RULES.dayHours : baseRate / RULES.monthDays / RULES.dayHours;
  return { payType, baseRate, hourly, otType, otValue };
}

export interface PayDay {
  date: string;
  att: AttendanceRecord;
  hours: number;
  base: number;        // daily pay for this day (0 for monthly staff)
  ot: number;          // OT pay counted
  otPending: number;   // OT pay waiting for approval (not counted)
  late: number;
  early: number;       // always 0: kept so saved records and screens keep their shape
}

export interface Installment { id: string; amount: number | string; date?: string; label?: string }

export interface PayResult extends Rates {
  days: PayDay[];
  workDays: number;
  base: number;
  ot: number;
  otPending: number;
  late: number;
  early: number;
  advance: number;
  loan: number;
  net: number;
  advanceIds: string[];
  loanIds: string[];
  advanceItems: Installment[];
  loanItems: Installment[];
  /** advances taken out on each day (date → amount), for the calendar */
  drawn?: Record<string, { amount: number; pending: boolean }>;
}

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Hours on the clock for one attendance row. Missing check-out counts as a full day. */
export function hoursOf(a: AttendanceRecord): number {
  if (Number(a.work_hours) > 0) return Number(a.work_hours);
  if (a.check_in_at && a.check_out_at) return Math.max(0, (Date.parse(a.check_out_at) - Date.parse(a.check_in_at)) / 3600000);
  return RULES.dayHours;
}

/** One day's pay pieces. `otOk` = the OT request was approved (or the row has none). */
export function payDay(rates: Rates, a: AttendanceRecord, date: string, otOk: boolean): PayDay {
  const hours = hoursOf(a);
  const base = rates.payType === 'daily' ? rates.baseRate * Math.min(1, hours / RULES.dayHours) : 0;
  const otHours = (Number(a.ot_minutes) || 0) / 60;
  const otPay = rates.otType === 'fixed' ? otHours * rates.otValue : otHours * rates.hourly * rates.otValue;
  const late = Math.floor((Number(a.late_minutes) || 0) / 5) * RULES.lateFinePer5Min;
  const early = 0; // shop rule: leaving early is never fined (daily staff simply earn fewer hours)
  return { date, att: a, hours, base, ot: otOk ? otPay : 0, otPending: otOk ? 0 : otPay, late, early };
}

export function calcPay(p: PayProfile, days: { date: string; att: AttendanceRecord; otOk: boolean }[], adv: Installment[], loans: Installment[]): PayResult {
  const rates = ratesOf(p);
  const list = days.filter((d) => d.att.check_in_at).map((d) => payDay(rates, d.att, d.date, d.otOk));
  const sum = (k: 'base' | 'ot' | 'otPending' | 'late' | 'early') => r2(list.reduce((s, d) => s + d[k], 0));
  const base = rates.payType === 'daily' ? sum('base') : rates.baseRate;
  const advance = r2(adv.reduce((s, i) => s + Number(i.amount), 0));
  const loan = r2(loans.reduce((s, i) => s + Number(i.amount), 0));
  const ot = sum('ot'), late = sum('late'), early = sum('early');
  return {
    ...rates, days: list, workDays: new Set(list.map((d) => d.date)).size,
    base: r2(base), ot, otPending: sum('otPending'), late, early, advance, loan,
    net: r2(base + ot - late - early - advance - loan),
    advanceIds: adv.map((i) => i.id), loanIds: loans.map((i) => i.id), advanceItems: adv, loanItems: loans,
  };
}

/** What-if calculator for staff: same rules, typed-in numbers. */
export function estimate(p: PayProfile, input: { days: number; hoursPerDay: number; otHours: number; lateMinutes: number; deductions: number }) {
  const rates = ratesOf(p);
  const base = rates.payType === 'daily' ? input.days * rates.baseRate * Math.min(1, input.hoursPerDay / RULES.dayHours) : rates.baseRate;
  const ot = rates.otType === 'fixed' ? input.otHours * rates.otValue : input.otHours * rates.hourly * rates.otValue;
  const late = Math.floor(input.lateMinutes / 5) * RULES.lateFinePer5Min;
  return { ...rates, base: r2(base), ot: r2(ot), late, net: r2(base + ot - late - input.deductions) };
}
