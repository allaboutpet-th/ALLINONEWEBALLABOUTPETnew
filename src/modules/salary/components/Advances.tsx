import { useState, useEffect, useCallback, useMemo } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Plus, Check, X, Trash2, ChevronDown, HandCoins, Undo2 } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { toBangkokDate } from '@/lib/timezone';
import { Button, Modal } from '@/components/ui';
import type { Advance, AdvanceInstallment, Profile } from '@/lib/types';
import { ratesOf, type PayDay } from '../payRules';
import { loadPay, monthRange, thisMonth } from '../payData';
import { approveAdvance, rejectAdvance } from '../advanceActions';
import { MonthStepper, NetHero, PayCalendar, Skeleton, StatusPill, baht } from '../ui';

type Adv = Advance & { profile?: Profile };
const dmy = (s: string) => new Date(`${s.slice(0, 10)}T00:00:00`).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: '2-digit' });

export function Advances() {
  const { user, access, hasRole, profile: me } = useAuth();
  const canApprove = access.salary === 'full';
  const isAdmin = hasRole(['owner', 'super_admin']);
  const [list, setList] = useState<Adv[]>([]);
  const [inst, setInst] = useState<Record<string, AdvanceInstallment[]>>({});
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | 'pending' | 'done'>('all');
  const [who, setWho] = useState<Record<string, string>>({});
  const [open, setOpen] = useState<string | null>(null);
  const [form, setForm] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    // no embedded join: advances has two links to profiles (the person and the approver), which makes the embed ambiguous and the list empty
    let q = supabase.from('advances').select('*').order('created_at', { ascending: false }).limit(100);
    if (!canApprove) q = q.eq('user_id', user?.id ?? '');
    const { data, error: loadErr } = await q;
    if (loadErr) setMsg({ ok: false, text: `โหลดรายการเบิกไม่สำเร็จ: ${loadErr.message}` });
    const advs = (data ?? []) as Adv[];
    if (advs.length) {
      const { data: people } = await supabase.from('profiles').select('*').in('id', [...new Set(advs.flatMap((a) => [a.user_id, a.approved_by].filter(Boolean) as string[]))]);
      setWho(Object.fromEntries(((people ?? []) as Profile[]).map((p) => [p.id, p.full_name])));
      const byId = new Map(((people ?? []) as Profile[]).map((p) => [p.id, p]));
      for (const a of advs) a.profile = byId.get(a.user_id);
    }
    const { data: rows } = advs.length ? await supabase.from('advance_installments').select('*').in('advance_id', advs.map((a) => a.id)).order('installment_number') : { data: [] };
    const map: Record<string, AdvanceInstallment[]> = {};
    for (const r of (rows ?? []) as AdvanceInstallment[]) (map[r.advance_id] ??= []).push(r);
    setList(advs); setInst(map);
    if (canApprove) {
      const { data: p } = await supabase.from('profiles').select('*').eq('status', 'active').order('full_name');
      setProfiles((p ?? []) as Profile[]);
    }
    setLoading(false);
  }, [user, canApprove]);
  useEffect(() => { load(); }, [load]);

  const act = async (fn: PromiseLike<{ error: { message: string } | null }>) => {
    const { error } = await fn;
    setMsg(error ? { ok: false, text: `ไม่สำเร็จ: ${error.message}` } : null);
    load();
  };
  // Installments are made on approval: staff may not insert them (RLS), and rejected requests never need them.
  const approve = async (a: Adv) => {
    const err = await approveAdvance(a, user?.id ?? '');
    setMsg(err ? { ok: false, text: err } : { ok: true, text: `อนุมัติแล้ว ${baht(Number(a.amount))} · ${a.profile?.full_name ?? ''}` });
    load();
  };
  const reject = async (id: string) => {
    const err = await rejectAdvance(id, user?.id ?? '');
    setMsg(err ? { ok: false, text: err } : { ok: true, text: 'ไม่อนุมัติรายการนี้แล้ว' });
    load();
  };
  const remove = (id: string) => confirm('ลบคำขอเบิกนี้?') && act(supabase.from('advances').delete().eq('id', id));
  const markPaid = (id: string, undo: boolean) => act(supabase.from('advance_installments').update(undo
    ? { is_paid: false, paid_undo_by: user?.id, paid_undo_at: new Date().toISOString() }
    : { is_paid: true, paid_by: user?.id, paid_at: new Date().toISOString() }).eq('id', id));

  const all = Object.values(inst).flat();
  const live = (a: Adv) => a.status === 'approved' || a.status === 'paid';
  const owed = all.filter((i) => { const p = list.find((a) => a.id === i.advance_id); return !i.is_paid && i.status === 'pending' && !!p && live(p); }).reduce((s, i) => s + Number(i.amount), 0);
  const pendingCount = list.filter((a) => a.status === 'pending').length;
  const schedule = useMemo(() => {
    const byM = new Map<string, { ym: string; total: number; rows: { id: string; who: string; n: number; of: number; reason: string; amount: number; done: boolean }[] }>();
    for (const i of all) {
      const a = list.find((x) => x.id === i.advance_id);
      if (!a || !(a.status === 'approved' || a.status === 'paid')) continue;
      const ym = i.due_date.slice(0, 7), g = byM.get(ym) ?? { ym, total: 0, rows: [] };
      g.total += Number(i.amount);
      g.rows.push({ id: i.id, who: a.profile?.full_name ?? '—', n: i.installment_number, of: a.installment_count || 1, reason: a.reason ?? '', amount: Number(i.amount), done: i.is_paid || i.status === 'deducted' });
      byM.set(ym, g);
    }
    return [...byM.values()].sort((x, y) => y.ym.localeCompare(x.ym));
  }, [all, list]);
  const shown = filter === 'pending' ? list.filter((a) => a.status === 'pending') : filter === 'done' ? list.filter((a) => a.status !== 'pending').sort((x, y) => String(y.approved_at ?? '').localeCompare(String(x.approved_at ?? ''))) : list;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-1 rounded-full bg-[var(--surface)] p-1 shadow-[inset_0_0_0_1px_var(--line)]">
          {([['all', 'ทั้งหมด'], ['pending', `รออนุมัติ${pendingCount ? ` (${pendingCount})` : ''}`], ['done', 'ประวัติอนุมัติ']] as const).map(([k, l]) => (
            <button key={k} onClick={() => setFilter(k)} className={`min-h-[40px] rounded-full px-4 text-sm font-semibold transition ${filter === k ? 'bg-[var(--brand-50)] text-[var(--brand)]' : 'text-[var(--ink-3)]'}`}>{l}</button>
          ))}
        </div>
        <Button onClick={() => setForm(true)} leftIcon={<Plus size={16} />}>ขอเบิกเงิน</Button>
      </div>

      {loading ? <Skeleton rows={3} /> : (
        <>
          <NetHero eyebrow={canApprove ? 'ยอดเบิกที่ยังรอหักทั้งทีม' : 'ยอดเบิกที่ยังรอหักเงินเดือน'} value={owed}
            note="หักจากเงินเดือนเดือนละงวด เริ่มเดือนถัดจากวันเบิก"
            chips={[
              { label: 'คำขอทั้งหมด', value: String(list.length) },
              { label: 'รออนุมัติ', value: String(pendingCount) },
              { label: 'งวดรอหัก', value: String(all.filter((i) => !i.is_paid && i.status === 'pending').length) },
              { label: 'หักแล้ว', value: baht(all.filter((i) => i.status === 'deducted' || i.is_paid).reduce((s, i) => s + Number(i.amount), 0)) },
            ]} />

          {msg && <p className={`rounded-2xl px-4 py-3 text-sm font-semibold ${msg.ok ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300' : 'bg-red-500/12 text-red-700 dark:text-red-300'}`}>{msg.text}</p>}

          {schedule.length > 0 && (
            <section className="m-card p-4">
              <h3 className="text-[15px] font-bold text-[var(--ink)]">ตารางหักเงินเดือน (ประวัติการหัก)</h3>
              <p className="text-xs text-[var(--ink-3)]">แต่ละเดือนหักเท่าไร ของใคร และหักแล้วหรือยัง</p>
              <div className="mt-2 space-y-2">
                {schedule.map((m) => (
                  <div key={m.ym} className="rounded-xl bg-[var(--bg)] px-3 py-2.5">
                    <p className="flex items-center justify-between text-sm font-bold text-[var(--ink)]"><span>{monthRange(m.ym).label}</span><span className="num">{baht(m.total, 2)}</span></p>
                    {m.rows.map((r) => (
                      <p key={r.id} className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[var(--ink-2)]">
                        <span className="min-w-0 flex-1 truncate">{canApprove ? `${r.who} · ` : ''}งวด {r.n}/{r.of}{r.reason ? ` · ${r.reason}` : ''}</span>
                        <span className="num font-semibold">{baht(r.amount, 2)}</span>
                        <span className={`rounded-full px-2 py-0.5 font-bold ${r.done ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' : 'bg-amber-400/25 text-amber-800 dark:text-amber-200'}`}>{r.done ? 'หักแล้ว' : 'รอหัก'}</span>
                      </p>
                    ))}
                  </div>
                ))}
              </div>
            </section>
          )}

          {shown.length === 0 ? (
            <div className="m-card py-12 text-center">
              <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-[var(--brand-50)] text-[var(--brand)]"><HandCoins size={26} /></div>
              <p className="mt-3 font-bold text-[var(--ink)]">{filter === 'pending' ? 'ไม่มีคำขอรออนุมัติ' : filter === 'done' ? 'ยังไม่มีประวัติการอนุมัติ' : 'ยังไม่มีคำขอเบิก'}</p>
            </div>
          ) : (
            <div className="space-y-3">
              {shown.map((a, i) => {
                const rows = inst[a.id] ?? [];
                const done = rows.filter((r) => r.is_paid || r.status === 'deducted').length;
                const isOpen = open === a.id;
                return (
                  <motion.div key={a.id} layout initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i * 0.04, 0.3) }} className="m-card overflow-hidden">
                    <button onClick={() => setOpen(isOpen ? null : a.id)} className="flex w-full items-center gap-3 p-4 text-left">
                      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-[var(--brand-50)] text-[var(--brand)]"><HandCoins size={20} /></span>
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="num text-lg font-extrabold text-[var(--ink)]">{baht(Number(a.amount))}</span>
                          <StatusPill status={a.status} />
                        </span>
                        <span className="block text-sm text-[var(--ink-3)]">{canApprove && `${a.profile?.full_name ?? '—'} · `}{dmy(a.date)} · {a.installment_count} งวด{a.reason ? ` · ${a.reason}` : ''}</span>
                        {a.status !== 'pending' && a.approved_at && <span className="block text-xs text-[var(--ink-3)]">{a.status === 'rejected' ? 'ไม่อนุมัติ' : 'อนุมัติ'}โดย {who[a.approved_by ?? ''] ?? '—'} · {dmy(a.approved_at)}</span>}
                        {rows.length > 0 && (
                          <span className="mt-2 flex gap-1">{rows.map((r) => <span key={r.id} className={`h-1.5 flex-1 rounded-full ${r.is_paid || r.status === 'deducted' ? 'bg-[var(--success)]' : 'bg-[var(--line)]'}`} />)}</span>
                        )}
                      </span>
                      <span className="flex shrink-0 flex-col items-end gap-1 text-xs text-[var(--ink-3)]">{done}/{rows.length}<ChevronDown size={18} className={`transition ${isOpen ? 'rotate-180' : ''}`} /></span>
                    </button>
                    <AnimatePresence initial={false}>
                      {isOpen && (
                        <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
                          <div className="space-y-2 border-t border-[var(--line)] p-4">
                            {rows.map((r) => (
                              <div key={r.id} className="flex flex-wrap items-center gap-2 rounded-2xl bg-[var(--bg)] px-3 py-2.5 text-sm">
                                <span className="font-semibold text-[var(--ink)]">งวด {r.installment_number}</span>
                                <span className="text-[var(--ink-3)]">ครบ {dmy(r.due_date)}</span>
                                <span className="num ml-auto font-bold text-[var(--ink)]">{baht(Number(r.amount), 2)}</span>
                                <StatusPill status={r.is_paid ? 'paid' : r.status} />
                                {canApprove && r.status !== 'deducted' && (
                                  <button onClick={() => markPaid(r.id, r.is_paid)} className="inline-flex min-h-[32px] items-center gap-1 rounded-full px-2 text-xs font-semibold text-[var(--brand)] hover:bg-[var(--brand-50)]">
                                    {r.is_paid ? <><Undo2 size={12} />ยกเลิก</> : <><Check size={12} />จ่ายเงินสดแล้ว</>}
                                  </button>
                                )}
                              </div>
                            ))}
                            {canApprove && (
                              <div className="flex flex-wrap justify-end gap-2 pt-1">
                                {a.status === 'pending' && <>
                                  <Button size="sm" variant="danger" onClick={() => reject(a.id)} leftIcon={<X size={14} />}>ปฏิเสธ</Button>
                                  <Button size="sm" onClick={() => approve(a)} leftIcon={<Check size={14} />}>อนุมัติ</Button>
                                </>}
                                {(a.status === 'pending' || isAdmin) && <Button size="sm" variant="tertiary" onClick={() => remove(a.id)} leftIcon={<Trash2 size={14} />}>ลบ</Button>}
                              </div>
                            )}
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </motion.div>
                );
              })}
            </div>
          )}
        </>
      )}

      {form && <AdvanceForm canApprove={canApprove} isAdmin={isAdmin} me={me} profiles={profiles} onClose={() => setForm(false)} onSaved={(t) => { setForm(false); setFilter('all'); setMsg({ ok: true, text: t }); load(); }} />}
    </div>
  );
}

function AdvanceForm({ canApprove, isAdmin, me, profiles, onClose, onSaved }: {
  canApprove: boolean; isAdmin: boolean; me: Profile | null; profiles: Profile[]; onClose: () => void; onSaved: (text: string) => void;
}) {
  const { user } = useAuth();
  const [who, setWho] = useState<string>(canApprove ? '' : me?.id ?? '');
  const target = canApprove ? profiles.find((p) => p.id === who) ?? null : me;
  const rates = target ? ratesOf(target) : null;
  const daily = rates?.payType === 'daily';
  const [ym, setYm] = useState(thisMonth);
  const [days, setDays] = useState<PayDay[]>([]);
  const [taken, setTaken] = useState<Set<string>>(new Set());
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [amount, setAmount] = useState('');
  const [count, setCount] = useState(1);
  const [reason, setReason] = useState('');
  // owner / super admin recording money already given: the real draw day, and which month the first deduction falls in
  const [drawDate, setDrawDate] = useState(() => toBangkokDate(new Date()));
  const [sameMonth, setSameMonth] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!target || !daily) return;
    loadPay(target.id, target, ym).then((r) => setDays(r.days));
    supabase.from('advances').select('date').eq('user_id', target.id).neq('status', 'rejected')
      .then(({ data }) => setTaken(new Set((data ?? []).map((d: { date: string }) => d.date))));
  }, [target, daily, ym]);

  const earned = useMemo(() => new Map(days.map((d) => [d.date, Math.round(d.base)])), [days]);
  // Daily staff can only draw what they already earned: days they worked and have not drawn yet.
  const blocked = useMemo(() => {
    const { end } = monthRange(ym);
    const all = Array.from({ length: Number(end.slice(8)) }, (_, i) => `${ym}-${String(i + 1).padStart(2, '0')}`);
    return new Set(all.filter((d) => !earned.has(d) || taken.has(d)));
  }, [ym, earned, taken]);
  const total = daily ? [...picked].reduce((s, d) => s + (earned.get(d) ?? 0), 0) : Number(amount) || 0;

  const submit = async () => {
    if (!user || !target) return setError('เลือกพนักงานก่อน');
    if (total <= 0) return setError(daily ? 'แตะเลือกวันที่ทำงานแล้วอย่างน้อย 1 วัน' : 'ใส่จำนวนเงิน');
    if (!reason.trim()) return setError('ใส่เหตุผลการเบิก');
    setSaving(true); setError('');
    const auto = isAdmin && target.id !== user.id;
    const base = { user_id: target.id, reason: reason.trim(), installment_count: count, status: auto ? 'approved' : 'pending', approved_by: auto ? user.id : null, approved_at: auto ? new Date().toISOString() : null };
    const rows = daily ? [...picked].sort().map((d) => ({ ...base, date: d, amount: earned.get(d) ?? 0 })) : [{ ...base, date: drawDate || toBangkokDate(new Date()), amount: total }];
    const { data, error: e } = await supabase.from('advances').insert(rows).select('id, user_id, amount, date');
    if (e || !data) { setSaving(false); return setError(e?.message ?? 'บันทึกไม่สำเร็จ'); }
    if (auto) {
      const insts = (data as { id: string; user_id: string; amount: number; date: string }[]).flatMap((a) => installmentRows('advance_id', a.id, a.user_id, Number(a.amount), count, a.date, sameMonth));
      const { error: e2 } = await supabase.from('advance_installments').insert(insts);
      if (e2) { setSaving(false); return setError(`บันทึกคำขอแล้ว แต่สร้างงวดไม่สำเร็จ: ${e2.message}`); }
    }
    setSaving(false);
    onSaved(`บันทึกแล้ว ${baht(total)} · ${target.full_name} · ${auto ? 'อนุมัติแล้ว หักงวดละ ' + baht(total / count, 2) + ' × ' + count + ' เดือน (ดูตารางหักด้านล่าง)' : 'ส่งคำขอแล้ว รออนุมัติ'}`);
  };

  const firstDue = new Date(`${(daily ? [...picked].sort()[0] : drawDate) || toBangkokDate(new Date())}T12:00:00`); firstDue.setDate(1); firstDue.setMonth(firstDue.getMonth() + (sameMonth ? 0 : 1));
  return (
    <Modal open onClose={onClose} title="ขอเบิกเงินล่วงหน้า" icon={<HandCoins size={20} />} size={daily ? 'lg' : 'md'}
      footer={<><Button variant="tertiary" onClick={onClose}>ยกเลิก</Button><Button onClick={submit} loading={saving}>{canApprove && who && who !== user?.id ? 'บันทึกการเบิก' : 'ส่งคำขอ'} · {baht(total)}</Button></>}>
      <div className="space-y-4">
        {canApprove && (
          <label className="block">
            <span className="text-sm font-semibold text-[var(--ink-2)]">พนักงาน</span>
            <select value={who} onChange={(e) => { setWho(e.target.value); setPicked(new Set()); }} className="input-field mt-1">
              <option value="">เลือกพนักงาน</option>
              {profiles.map((p) => <option key={p.id} value={p.id}>{p.full_name} ({ratesOf(p).payType === 'daily' ? 'รายวัน' : 'รายเดือน'})</option>)}
            </select>
          </label>
        )}

        {target && daily && (
          <div className="rounded-2xl p-3 ring-1 ring-inset ring-[var(--line)]">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm text-[var(--ink-2)]">แตะวันที่ทำงานแล้วเพื่อเบิกค่าแรงวันนั้น</p>
              <MonthStepper value={ym} onChange={(v) => { setYm(v); setPicked(new Set()); }} />
            </div>
            <PayCalendar ym={ym} days={days} pick={{ selected: picked, blocked, onToggle: (d) => setPicked((s) => { const n = new Set(s); if (!n.delete(d)) n.add(d); return n; }) }} />
            <p className="mt-2 text-xs text-[var(--ink-3)]">วันที่จางและขีดฆ่า = ยังไม่ได้ทำงาน หรือเบิกไปแล้ว</p>
          </div>
        )}

        {target && !daily && (
          <label className="block">
            <span className="text-sm font-semibold text-[var(--ink-2)]">จำนวนเงิน</span>
            <input type="number" inputMode="decimal" min={0} value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0" className="input-field num mt-1 text-2xl font-bold" />
            <div className="mt-2 flex flex-wrap gap-2">
              {[500, 1000, 2000, 3000, 5000].map((n) => <button key={n} type="button" onClick={() => setAmount(String(n))} className="rounded-full px-3 py-1.5 text-sm font-semibold ring-1 ring-inset ring-[var(--line)] hover:bg-[var(--brand-50)] hover:text-[var(--brand)]">{baht(n)}</button>)}
            </div>
          </label>
        )}

        {target && (
          <>
            {canApprove && who && (
              <div className="grid gap-3 rounded-2xl bg-amber-400/10 p-3 ring-1 ring-inset ring-amber-400/40 sm:grid-cols-2">
                {!daily && (
                  <label className="block">
                    <span className="text-sm font-semibold text-[var(--ink-2)]">วันที่เบิกจริง</span>
                    <input type="date" value={drawDate} max={toBangkokDate(new Date())} onChange={(e) => setDrawDate(e.target.value)} className="input-field mt-1" />
                  </label>
                )}
                <label className="block">
                  <span className="text-sm font-semibold text-[var(--ink-2)]">เริ่มหักงวดแรก</span>
                  <select value={sameMonth ? 'same' : 'next'} onChange={(e) => setSameMonth(e.target.value === 'same')} className="input-field mt-1">
                    <option value="next">เดือนถัดจากวันที่เบิก</option>
                    <option value="same">เดือนเดียวกับที่เบิก</option>
                  </select>
                </label>
                <p className="text-xs text-[var(--ink-3)] sm:col-span-2">หัวหน้าบันทึกเงินที่เบิกไปแล้วได้ ระบบอนุมัติให้ทันที และปฏิทินเงินเดือนของพนักงานจะขึ้นป้าย “เบิก” ในวันที่เบิก</p>
              </div>
            )}
            <div>
              <span className="text-sm font-semibold text-[var(--ink-2)]">ผ่อนหักกี่เดือน</span>
              <div className="mt-1 flex flex-wrap gap-2">
                {[1, 2, 3, 4, 6].map((n) => (
                  <button key={n} type="button" onClick={() => setCount(n)} className={`min-h-[40px] min-w-[3.25rem] rounded-full px-3 text-sm font-bold ring-1 ring-inset transition ${count === n ? 'bg-[var(--brand)] text-white ring-[var(--brand)]' : 'ring-[var(--line)] text-[var(--ink-2)]'}`}>{n}</button>
                ))}
              </div>
              {total > 0 && <p className="mt-2 rounded-2xl bg-[var(--brand-50)] px-3 py-2 text-sm text-[var(--brand)]">หักเดือนละ <b className="num">{baht(total / count, 2)}</b> × {count} เดือน เริ่ม{monthRange(toBangkokDate(firstDue).slice(0, 7)).label}</p>}
            </div>
            <label className="block">
              <span className="text-sm font-semibold text-[var(--ink-2)]">เหตุผล <span className="text-[var(--danger)]">*</span></span>
              <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={2} className="input-field mt-1 resize-none" placeholder="เช่น ค่าเทอมลูก ค่ารักษา" />
            </label>
          </>
        )}
        {error && <p className="rounded-2xl bg-red-500/10 px-3 py-2 text-sm text-[var(--danger)]">{error}</p>}
      </div>
    </Modal>
  );
}
