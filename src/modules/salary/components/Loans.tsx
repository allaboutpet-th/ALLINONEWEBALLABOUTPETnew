import { useState, useEffect, useCallback } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Plus, Check, X, ChevronDown, Trash2, Landmark, Undo2, CircleCheck } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { toBangkokDate } from '@/lib/timezone';
import { Button, Modal } from '@/components/ui';
import type { Loan, LoanInstallment, Profile } from '@/lib/types';
import { installmentRows, monthRange } from '../payData';
import { NetHero, Skeleton, StatusPill, baht } from '../ui';

type L = Loan & { profile?: Profile };
const dmy = (s: string) => new Date(`${s.slice(0, 10)}T00:00:00`).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: '2-digit' });

export function Loans() {
  const { user, access, hasRole } = useAuth();
  const canApprove = access.salary === 'full';
  const isAdmin = hasRole(['owner', 'super_admin']);
  const [loans, setLoans] = useState<L[]>([]);
  const [inst, setInst] = useState<Record<string, LoanInstallment[]>>({});
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState<string | null>(null);
  const [form, setForm] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    let q = supabase.from('loans').select('*').order('created_at', { ascending: false }).limit(100);
    if (!canApprove) q = q.eq('user_id', user?.id ?? '');
    const { data } = await q;
    const list = (data ?? []) as L[];
    if (list.length) {
      const { data: people } = await supabase.from('profiles').select('id, full_name').in('id', [...new Set(list.map((l) => l.user_id))]);
      const byId = new Map(((people ?? []) as Profile[]).map((p) => [p.id, p]));
      for (const l of list) l.profile = byId.get(l.user_id);
    }
    const { data: rows } = list.length ? await supabase.from('loan_installments').select('*').in('loan_id', list.map((l) => l.id)).order('installment_number') : { data: [] };
    const map: Record<string, LoanInstallment[]> = {};
    for (const r of (rows ?? []) as LoanInstallment[]) (map[r.loan_id] ??= []).push(r);
    setLoans(list); setInst(map);
    if (canApprove) {
      const { data: p } = await supabase.from('profiles').select('id, full_name, status').eq('status', 'active').order('full_name');
      setProfiles((p ?? []) as Profile[]);
    }
    setLoading(false);
  }, [user, canApprove]);
  useEffect(() => { load(); }, [load]);

  const act = async (fn: PromiseLike<unknown>) => { await fn; load(); };
  const setStatus = (id: string, status: string, extra = {}) => act(supabase.from('loans').update({ status, ...extra }).eq('id', id));
  // Installments are made on approval: staff may not insert them (RLS).
  const approve = async (l: L) => {
    await supabase.from('loans').update({ status: 'active', approved_by: user?.id, approved_at: new Date().toISOString() }).eq('id', l.id);
    if (!inst[l.id]?.length) await supabase.from('loan_installments').insert(installmentRows('loan_id', l.id, l.user_id, Number(l.total_payable), l.installment_count || 1));
    load();
  };
  const markPaid = (id: string, undo: boolean) => act(supabase.from('loan_installments').update(undo
    ? { is_paid: false, paid_undo_by: user?.id, paid_undo_at: new Date().toISOString() }
    : { is_paid: true, paid_by: user?.id, paid_at: new Date().toISOString() }).eq('id', id));

  const left = (id: string) => (inst[id] ?? []).filter((i) => !i.is_paid && i.status === 'pending').reduce((s, i) => s + Number(i.amount), 0);
  const running = loans.filter((l) => l.status === 'active' || l.status === 'approved');

  return (
    <div className="space-y-5">
      <div className="flex justify-end"><Button onClick={() => setForm(true)} leftIcon={<Plus size={16} />}>ขอสินเชื่อ</Button></div>

      {loading ? <Skeleton rows={3} /> : (
        <>
          <NetHero eyebrow={canApprove ? 'ยอดสินเชื่อคงค้างทั้งทีม' : 'ยอดสินเชื่อคงค้างของฉัน'} value={running.reduce((s, l) => s + left(l.id), 0)}
            note="หักจากเงินเดือนเดือนละงวด ดอกเบี้ยคิดครั้งเดียวจากเงินต้น"
            chips={[
              { label: 'กำลังผ่อน', value: `${running.length} สัญญา` },
              { label: 'รออนุมัติ', value: String(loans.filter((l) => l.status === 'pending').length) },
              { label: 'เงินต้นรวม', value: baht(running.reduce((s, l) => s + Number(l.principal), 0)) },
              { label: 'ปิดแล้ว', value: String(loans.filter((l) => l.status === 'paid' || l.status === 'closed').length) },
            ]} />

          {loans.length === 0 ? (
            <div className="m-card py-12 text-center">
              <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-[var(--brand-50)] text-[var(--brand)]"><Landmark size={26} /></div>
              <p className="mt-3 font-bold text-[var(--ink)]">ยังไม่มีสินเชื่อ</p>
            </div>
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {loans.map((l, i) => {
                const rows = inst[l.id] ?? [];
                const done = rows.filter((r) => r.is_paid || r.status === 'deducted').length;
                const pct = rows.length ? (done / rows.length) * 100 : 0;
                const isOpen = open === l.id;
                return (
                  <motion.div key={l.id} layout initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i * 0.04, 0.3) }} className="m-card overflow-hidden">
                    <button onClick={() => setOpen(isOpen ? null : l.id)} className="w-full p-4 text-left">
                      <div className="flex items-start gap-3">
                        <Ring pct={pct} />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2"><span className="num text-lg font-extrabold text-[var(--ink)]">{baht(Number(l.total_payable))}</span><StatusPill status={l.status} /></div>
                          <p className="text-sm text-[var(--ink-3)]">{canApprove && `${l.profile?.full_name ?? '—'} · `}ต้น {baht(Number(l.principal))} · ดอก {Number(l.interest_rate)}%</p>
                          <p className="text-sm text-[var(--ink-3)]">งวดละ <b className="num text-[var(--ink)]">{baht(Number(l.installment_amount), 2)}</b> × {l.installment_count} · เหลือ {baht(left(l.id), 2)}</p>
                          {l.reason && <p className="mt-1 text-sm text-[var(--ink-2)]">{l.reason}</p>}
                        </div>
                        <ChevronDown size={18} className={`mt-1 shrink-0 text-[var(--ink-3)] transition ${isOpen ? 'rotate-180' : ''}`} />
                      </div>
                    </button>
                    <AnimatePresence initial={false}>
                      {isOpen && (
                        <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
                          <div className="space-y-2 border-t border-[var(--line)] p-4">
                            {rows.map((r) => (
                              <div key={r.id} className="flex flex-wrap items-center gap-2 rounded-2xl bg-[var(--bg)] px-3 py-2.5 text-sm">
                                <span className="font-semibold text-[var(--ink)]">งวด {r.installment_number}</span>
                                <span className="text-[var(--ink-3)]">{dmy(r.due_date)}</span>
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
                                {l.status === 'pending' && <>
                                  <Button size="sm" variant="danger" onClick={() => setStatus(l.id, 'rejected')} leftIcon={<X size={14} />}>ปฏิเสธ</Button>
                                  <Button size="sm" onClick={() => approve(l)} leftIcon={<Check size={14} />}>อนุมัติ</Button>
                                </>}
                                {(l.status === 'active' || l.status === 'approved') && <Button size="sm" variant="secondary" onClick={() => setStatus(l.id, 'paid')} leftIcon={<CircleCheck size={14} />}>ชำระครบ</Button>}
                                {(l.status === 'pending' || isAdmin) && <Button size="sm" variant="tertiary" onClick={() => confirm('ลบสินเชื่อนี้?') && act(supabase.from('loans').delete().eq('id', l.id))} leftIcon={<Trash2 size={14} />}>ลบ</Button>}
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

      {form && <LoanForm canApprove={canApprove} isAdmin={isAdmin} profiles={profiles} onClose={() => setForm(false)} onSaved={() => { setForm(false); load(); }} />}
    </div>
  );
}

function Ring({ pct }: { pct: number }) {
  const c = 2 * Math.PI * 20;
  return (
    <span className="relative grid h-12 w-12 shrink-0 place-items-center">
      <svg viewBox="0 0 48 48" className="absolute inset-0 -rotate-90"><circle cx="24" cy="24" r="20" fill="none" stroke="var(--line)" strokeWidth="5" />
        <motion.circle cx="24" cy="24" r="20" fill="none" stroke="var(--brand)" strokeWidth="5" strokeLinecap="round" strokeDasharray={c} initial={{ strokeDashoffset: c }} animate={{ strokeDashoffset: c * (1 - pct / 100) }} transition={{ duration: 1, ease: [0.22, 1, 0.36, 1] }} /></svg>
      <span className="num text-xs font-bold text-[var(--ink)]">{Math.round(pct)}%</span>
    </span>
  );
}

function LoanForm({ canApprove, isAdmin, profiles, onClose, onSaved }: { canApprove: boolean; isAdmin: boolean; profiles: Profile[]; onClose: () => void; onSaved: () => void }) {
  const { user } = useAuth();
  const [who, setWho] = useState('');
  const [principal, setPrincipal] = useState('');
  const [rate, setRate] = useState('0');
  const [count, setCount] = useState(3);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const p = Number(principal) || 0;
  const total = Math.round((p + p * (Number(rate) || 0) / 100) * 100) / 100;
  const first = new Date(); first.setDate(1); first.setMonth(first.getMonth() + 1);

  const submit = async () => {
    const target = canApprove ? who : user?.id;
    if (!user || !target) return setError('เลือกพนักงานก่อน');
    if (p <= 0) return setError('ใส่เงินต้น');
    if (!reason.trim()) return setError('ใส่เหตุผล');
    setSaving(true); setError('');
    const auto = isAdmin && target !== user.id;
    const { data, error: e } = await supabase.from('loans').insert({
      user_id: target, principal: p, interest_rate: Number(rate) || 0, installment_count: count,
      installment_amount: Math.round((total / count) * 100) / 100, total_payable: total, reason: reason.trim(),
      status: auto ? 'approved' : 'pending', approved_by: auto ? user.id : null, approved_at: auto ? new Date().toISOString() : null,
    }).select('id').single();
    if (e || !data) { setSaving(false); return setError(e?.message ?? 'บันทึกไม่สำเร็จ'); }
    if (auto) {
      const { error: e2 } = await supabase.from('loan_installments').insert(installmentRows('loan_id', (data as { id: string }).id, target, total, count));
      if (e2) { setSaving(false); return setError(`บันทึกสัญญาแล้ว แต่สร้างงวดไม่สำเร็จ: ${e2.message}`); }
    }
    setSaving(false);
    onSaved();
  };

  return (
    <Modal open onClose={onClose} title="ขอสินเชื่อพนักงาน" icon={<Landmark size={20} />}
      footer={<><Button variant="tertiary" onClick={onClose}>ยกเลิก</Button><Button onClick={submit} loading={saving}>ส่งคำขอ</Button></>}>
      <div className="space-y-4">
        {canApprove && (
          <label className="block"><span className="text-sm font-semibold text-[var(--ink-2)]">พนักงาน</span>
            <select value={who} onChange={(e) => setWho(e.target.value)} className="input-field mt-1">
              <option value="">เลือกพนักงาน</option>
              {profiles.map((x) => <option key={x.id} value={x.id}>{x.full_name}</option>)}
            </select>
          </label>
        )}
        <div className="grid grid-cols-[1fr_7rem] gap-3">
          <label className="block"><span className="text-sm font-semibold text-[var(--ink-2)]">เงินต้น</span>
            <input type="number" inputMode="decimal" min={0} value={principal} onChange={(e) => setPrincipal(e.target.value)} placeholder="0" className="input-field num mt-1 text-2xl font-bold" /></label>
          <label className="block"><span className="text-sm font-semibold text-[var(--ink-2)]">ดอกเบี้ย %</span>
            <input type="number" inputMode="decimal" min={0} value={rate} onChange={(e) => setRate(e.target.value)} className="input-field num mt-1 text-2xl font-bold" /></label>
        </div>
        <div>
          <span className="text-sm font-semibold text-[var(--ink-2)]">ผ่อนกี่เดือน</span>
          <div className="mt-1 flex flex-wrap gap-2">
            {[3, 6, 9, 12].map((n) => (
              <button key={n} type="button" onClick={() => setCount(n)} className={`min-h-[40px] min-w-[3.25rem] rounded-full px-3 text-sm font-bold ring-1 ring-inset transition ${count === n ? 'bg-[var(--brand)] text-white ring-[var(--brand)]' : 'ring-[var(--line)] text-[var(--ink-2)]'}`}>{n}</button>
            ))}
          </div>
        </div>
        {p > 0 && (
          <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="grid grid-cols-3 gap-2 rounded-2xl p-3 text-white" style={{ background: 'var(--brand-grad)' }}>
            <div><p className="text-xs text-white/80">ยอดรวม</p><p className="num font-extrabold">{baht(total, 2)}</p></div>
            <div><p className="text-xs text-white/80">งวดละ</p><p className="num font-extrabold">{baht(total / count, 2)}</p></div>
            <div><p className="text-xs text-white/80">เริ่มหัก</p><p className="font-bold">{monthRange(toBangkokDate(first).slice(0, 7)).label}</p></div>
          </motion.div>
        )}
        <label className="block"><span className="text-sm font-semibold text-[var(--ink-2)]">เหตุผล <span className="text-[var(--danger)]">*</span></span>
          <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={2} className="input-field mt-1 resize-none" /></label>
        {error && <p className="rounded-2xl bg-red-500/10 px-3 py-2 text-sm text-[var(--danger)]">{error}</p>}
      </div>
    </Modal>
  );
}
