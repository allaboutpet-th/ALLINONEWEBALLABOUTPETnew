import { useState, useEffect, useCallback } from 'react';
import { Plus, Check, X, ChevronDown, ChevronUp, Trash2, HandCoins } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { toBangkokDate } from '@/lib/timezone';
import { Card, CardBody, Badge, Button, Modal, EmptyState, ProgressBar } from '@/components/ui';
import type { Loan, LoanInstallment, Profile } from '@/lib/types';

export function Loans() {
  const { user, access, hasRole } = useAuth();
  const [loans, setLoans] = useState<(Loan & { profile?: Profile })[]>([]);
  const [installments, setInstallments] = useState<Record<string, LoanInstallment[]>>({});
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  // form
  const [selectedUser, setSelectedUser] = useState<string | null>(null);
  const [principal, setPrincipal] = useState('');
  const [interestRate, setInterestRate] = useState('0');
  const [installmentCount, setInstallmentCount] = useState('3');
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState(false);

  const canApprove = access.salary === 'full';
  const isAdmin = hasRole(['owner', 'super_admin', 'admin']);

  const loadData = useCallback(async () => {
    setLoading(true);
    let q = supabase.from('loans').select('*, profile:profiles(id, full_name)').order('created_at', { ascending: false }).limit(50);
    if (!canApprove) q = q.eq('user_id', user?.id ?? '');
    const { data } = await q;
    if (data) {
      const loanList = data as (Loan & { profile?: Profile })[];
      setLoans(loanList);

      const instMap: Record<string, LoanInstallment[]> = {};
      for (const l of loanList) {
        const { data: inst } = await supabase.from('loan_installments').select('*').eq('loan_id', l.id).order('installment_number', { ascending: true });
        if (inst) instMap[l.id] = inst as LoanInstallment[];
      }
      setInstallments(instMap);
    }

    if (canApprove) {
      const { data: prof } = await supabase.from('profiles').select('id, full_name, employment_type, status').eq('status', 'active');
      if (prof) setProfiles(prof as Profile[]);
    }
    setLoading(false);
  }, [user, canApprove]);

  useEffect(() => { loadData(); }, [loadData]);

  const submitLoan = async () => {
    if (!user || !principal) return;
    if (!reason.trim()) { setReasonError(true); return; }
    setSaving(true);
    const p = parseFloat(principal);
    const rate = parseFloat(interestRate) || 0;
    const inst = parseInt(installmentCount) || 1;
    const totalPayable = Math.round((p + (p * rate / 100)) * 100) / 100;
    const perInstallment = Math.round((totalPayable / inst) * 100) / 100;
    const targetUserId = canApprove ? selectedUser : user.id;
    const isAdminCreated = isAdmin && selectedUser !== user.id;

    const { data, error } = await supabase.from('loans').insert({
      user_id: targetUserId,
      principal: p,
      interest_rate: rate,
      installment_count: inst,
      installment_amount: perInstallment,
      total_payable: totalPayable,
      reason: reason.trim(),
      status: isAdminCreated ? 'approved' : 'pending',
      approved_by: isAdminCreated ? user.id : null,
      approved_at: isAdminCreated ? new Date().toISOString() : null,
    }).select('*').single();

    if (!error && data) {
      const instRows = [];
      for (let i = 1; i <= inst; i++) {
        const dueDate = new Date();
        dueDate.setMonth(dueDate.getMonth() + i);
        instRows.push({
          loan_id: (data as Loan).id,
          user_id: targetUserId,
          installment_number: i,
          amount: perInstallment,
          due_date: toBangkokDate(dueDate),
          status: 'pending',
          is_paid: false,
        });
      }
      await supabase.from('loan_installments').insert(instRows);

      setModalOpen(false);
      setPrincipal(''); setInterestRate('0'); setInstallmentCount('3'); setReason(''); setReasonError(false);
      loadData();
    }
    setSaving(false);
  };

  const approve = async (id: string) => {
    await supabase.from('loans').update({
      status: 'active',
      approved_by: user?.id,
      approved_at: new Date().toISOString(),
    }).eq('id', id);
    loadData();
  };

  const reject = async (id: string) => {
    await supabase.from('loans').update({ status: 'rejected' }).eq('id', id);
    loadData();
  };

  const markPaid = async (id: string) => {
    await supabase.from('loans').update({ status: 'paid' }).eq('id', id);
    loadData();
  };

  const remove = async (id: string) => {
    if (!confirm('ลบคำขอกู้นี้?')) return;
    await supabase.from('loans').delete().eq('id', id);
    loadData();
  };

  const markInstallmentPaid = async (instId: string, undo = false) => {
    if (!user) return;
    if (undo) {
      await supabase.from('loan_installments').update({
        is_paid: false,
        paid_undo_by: user.id,
        paid_undo_at: new Date().toISOString(),
      }).eq('id', instId);
    } else {
      await supabase.from('loan_installments').update({
        is_paid: true,
        paid_by: user.id,
        paid_at: new Date().toISOString(),
      }).eq('id', instId);
    }
    loadData();
  };

  const toggleExpand = (id: string) => setExpanded(expanded === id ? null : id);

  const statusTone = (s: string) => {
    if (s === 'active') return 'success' as const;
    if (s === 'rejected') return 'error' as const;
    if (s === 'paid' || s === 'closed') return 'neutral' as const;
    return 'warning' as const;
  };
  const statusLabel = (s: string) => {
    const map: Record<string, string> = { pending: 'รออนุมัติ', approved: 'อนุมัติ', active: 'กำลังผ่อน', paid: 'ชำระครบ', closed: 'ปิดบัญชี', rejected: 'ปฏิเสธ' };
    return map[s] ?? s;
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="font-display text-lg text-primary-900">สินเชื่อพนักงาน</h3>
          <p className="text-xs text-surface-500">คำขอกู้และตารางผ่อนชำระ</p>
        </div>
        <Button onClick={() => setModalOpen(true)} leftIcon={<Plus className="h-4 w-4" />}>กู้ใหม่</Button>
      </div>

      {loading ? (
        <p className="py-8 text-center text-sm text-surface-400">กำลังโหลด...</p>
      ) : loans.length === 0 ? (
        <Card><EmptyState icon={<Plus className="h-6 w-6" />} title="ยังไม่มีสินเชื่อ" /></Card>
      ) : (
        <div className="space-y-2">
          {loans.map((l) => {
            const insts = installments[l.id] ?? [];
            const paidCount = insts.filter((i) => i.status === 'deducted').length;
            const progressPct = insts.length > 0 ? (paidCount / insts.length) * 100 : 0;
            const isExpanded = expanded === l.id;

            return (
              <Card key={l.id} animate>
                <CardBody>
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      {canApprove && <span className="text-sm font-medium text-primary-900">{l.profile?.full_name ?? '—'}</span>}
                      <span className="font-display text-lg text-primary-900">฿{Number(l.principal).toLocaleString('th-TH')}</span>
                      {l.interest_rate > 0 && <Badge tone="warning">ดอกเบี้ย {l.interest_rate}%</Badge>}
                      <Badge tone={statusTone(l.status)} dot>{statusLabel(l.status)}</Badge>
                    </div>
                    <div className="flex items-center gap-2">
                      {canApprove && l.status === 'pending' && (
                        <>
                          <Button size="sm" variant="secondary" onClick={() => approve(l.id)} leftIcon={<Check className="h-3.5 w-3.5" />}>อนุมัติ</Button>
                          <Button size="sm" variant="danger" onClick={() => reject(l.id)} leftIcon={<X className="h-3.5 w-3.5" />}>ปฏิเสธ</Button>
                        </>
                      )}
                      {canApprove && l.status === 'active' && (
                        <Button size="sm" variant="secondary" onClick={() => markPaid(l.id)}>ชำระครบ</Button>
                      )}
                      {canApprove && (l.status === 'pending' || isAdmin) && (
                        <button onClick={() => remove(l.id)} className="rounded-pill p-2 text-surface-400 hover:bg-error-50 hover:text-error-600">
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                      <button onClick={() => toggleExpand(l.id)} className="rounded-pill p-1.5 text-surface-400 hover:bg-surface-100">
                        {isExpanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>

                  <div className="mt-3 flex items-center gap-4 text-xs text-surface-500">
                    <span>งวดละ ฿{Number(l.installment_amount).toLocaleString('th-TH')}</span>
                    <span>·</span>
                    <span>{l.installment_count} งวด</span>
                    <span>·</span>
                    <span>รวมชำระ ฿{Number(l.total_payable).toLocaleString('th-TH')}</span>
                  </div>

                  {l.reason && <p className="mt-1 text-xs text-surface-500">{l.reason}</p>}

                  {l.status === 'active' && insts.length > 0 && (
                    <div className="mt-3">
                      <ProgressBar value={progressPct} />
                      <p className="mt-1 font-mono text-xs text-surface-500">{paidCount}/{insts.length} งวด</p>
                    </div>
                  )}

                  {isExpanded && insts.length > 0 && (
                    <div className="mt-4 space-y-1 border-t border-surface-100 pt-3">
                      {insts.map((inst) => (
                        <div key={inst.id} className="flex items-center justify-between rounded-pill bg-surface-soft px-3 py-2">
                          <span className="font-mono text-xs text-surface-500">งวดที่ {inst.installment_number}</span>
                          <span className="font-mono text-xs text-surface-500">ครบ {new Date(inst.due_date).toLocaleDateString('th-TH', { day: '2-digit', month: 'short', year: '2-digit' })}</span>
                          <span className="font-mono text-sm">฿{Number(inst.amount).toLocaleString('th-TH')}</span>
                          <div className="flex items-center gap-2">
                            {inst.is_paid ? (
                              <>
                                <Badge tone="success" dot>จ่ายแล้ว</Badge>
                                {canApprove && (
                                  <button onClick={() => markInstallmentPaid(inst.id, true)} className="text-xs text-surface-400 hover:text-warning-600">
                                    เลิกทำเครื่องหมาย
                                  </button>
                                )}
                              </>
                            ) : (
                              <>
                                <Badge tone={inst.status === 'deducted' ? 'info' : 'neutral'} dot>
                                  {inst.status === 'deducted' ? 'หักแล้ว' : 'รอหัก'}
                                </Badge>
                                {canApprove && (
                                  <button onClick={() => markInstallmentPaid(inst.id, false)} className="flex items-center gap-0.5 text-xs text-surface-400 hover:text-success-600">
                                    <HandCoins className="h-3 w-3" /> ทำเครื่องหมายจ่าย
                                  </button>
                                )}
                              </>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </CardBody>
              </Card>
            );
          })}
        </div>
      )}

      {/* Create modal */}
      <Modal
        open={modalOpen}
        onClose={() => { setModalOpen(false); setReasonError(false); }}
        title="สินเชื่อใหม่"
        footer={
          <>
            <Button variant="tertiary" onClick={() => { setModalOpen(false); setReasonError(false); }}>ยกเลิก</Button>
            <Button onClick={submitLoan} loading={saving}>ส่งคำขอ</Button>
          </>
        }
      >
        <div className="space-y-4">
          {canApprove && (
            <div>
              <label className="label-mono">พนักงาน</label>
              <select value={selectedUser ?? ''} onChange={(e) => setSelectedUser(e.target.value || null)} className="input-field mt-1">
                <option value="">เลือกพนักงาน...</option>
                {profiles.map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}
              </select>
            </div>
          )}

          <div>
            <label className="label-mono">ยอมกู้</label>
            <input type="number" value={principal} onChange={(e) => setPrincipal(e.target.value)} className="input-field mt-1" placeholder="0.00" />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="label-mono">ดอกเบี้ย (%)</label>
              <input type="number" value={interestRate} onChange={(e) => setInterestRate(e.target.value)} className="input-field mt-1" placeholder="0" />
            </div>
            <div>
              <label className="label-mono">จำนวนงวด</label>
              <input type="number" value={installmentCount} onChange={(e) => setInstallmentCount(e.target.value)} className="input-field mt-1" min="1" />
            </div>
          </div>

          {principal && installmentCount && (
            <div className="rounded-card bg-surface-soft p-3 text-sm">
              <div className="flex justify-between"><span className="text-surface-500">เงินต้น</span><span className="font-mono">฿{parseFloat(principal || '0').toLocaleString('th-TH')}</span></div>
              <div className="flex justify-between"><span className="text-surface-500">ดอกเบี้ย</span><span className="font-mono">฿{(parseFloat(principal || '0') * (parseFloat(interestRate) || 0) / 100).toLocaleString('th-TH')}</span></div>
              <div className="flex justify-between border-t border-surface-100 pt-1"><span className="text-surface-500">รวมชำระ</span><span className="font-mono font-medium">฿{(parseFloat(principal || '0') + parseFloat(principal || '0') * (parseFloat(interestRate) || 0) / 100).toLocaleString('th-TH')}</span></div>
              <div className="flex justify-between"><span className="text-surface-500">งวดละ</span><span className="font-mono">฿{((parseFloat(principal || '0') + parseFloat(principal || '0') * (parseFloat(interestRate) || 0) / 100) / (parseInt(installmentCount) || 1)).toLocaleString('th-TH')}</span></div>
            </div>
          )}

          <div>
            <label className="label-mono">เหตุผล <span className="text-error-500">*</span></label>
            <textarea
              value={reason}
              onChange={(e) => { setReason(e.target.value); if (e.target.value.trim()) setReasonError(false); }}
              rows={2}
              className={`input-field mt-1 resize-none ${reasonError ? 'border-error-400' : ''}`}
              placeholder="ระบุเหตุผล (จำเป็นต้องระบุ)"
            />
            {reasonError && <p className="mt-1 text-xs text-error-500">กรุณาระบุเหตุผล</p>}
          </div>
        </div>
      </Modal>
    </div>
  );
}
