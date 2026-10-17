import { useState, useEffect } from 'react';
import { Modal, Button } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { CustomerPhoneInput, ensureCustomer } from '@/components/customers/CustomerPhoneInput';
import type { SalesRecord } from '@/lib/types';
import { bangkokToday } from '@/lib/timezone';

interface RecordSalesModalProps {
  editRecord: SalesRecord | null;
  onClose: () => void;
  onSaved: () => void;
}

export function RecordSalesModal({ editRecord, onClose, onSaved }: RecordSalesModalProps) {
  const { activeBranch, branches, user } = useAuth();
  const [saving, setSaving] = useState(false);
  const [branchId, setBranchId] = useState(editRecord?.branch_id ?? activeBranch?.id ?? '');
  const [date, setDate] = useState(editRecord?.date ?? bangkokToday());
  const [storefront, setStorefront] = useState(String(editRecord?.amount_storefront ?? ''));
  const [lineBranch, setLineBranch] = useState(String(editRecord?.amount_line_branch ?? ''));
  const [lineOa, setLineOa] = useState(String(editRecord?.amount_line_oa ?? ''));
  const [billCount, setBillCount] = useState(String(editRecord?.bill_count ?? ''));
  const [target, setTarget] = useState(String(editRecord?.target_amount ?? ''));
  const [note, setNote] = useState(editRecord?.note ?? '');
  const [customerPhone, setCustomerPhone] = useState((editRecord as Record<string, unknown> & SalesRecord)?.customer_phone as string ?? '');

  const total = (parseFloat(storefront) || 0) + (parseFloat(lineBranch) || 0) + (parseFloat(lineOa) || 0);
  const bills = parseInt(billCount) || 0;
  const avg = bills > 0 ? total / bills : 0;
  const targetNum = parseFloat(target) || 0;
  const targetPct = targetNum > 0 ? (total / targetNum) * 100 : 0;

  // Auto-remember last target
  useEffect(() => {
    if (!editRecord && branchId && date) {
      supabase
        .from('sales_records')
        .select('target_amount')
        .eq('branch_id', branchId)
        .order('date', { ascending: false })
        .limit(1)
        .maybeSingle()
        .then(({ data }) => {
          if (data && Number((data as SalesRecord).target_amount) > 0 && !target) {
            setTarget(String((data as SalesRecord).target_amount));
          }
        });
    }
  }, [branchId, date, editRecord, target]);

  const submit = async () => {
    if (!branchId || !date) return;
    setSaving(true);
    const payload = {
      branch_id: branchId,
      date,
      total_amount: total,
      bill_count: bills,
      amount_storefront: parseFloat(storefront) || 0,
      amount_line_branch: parseFloat(lineBranch) || 0,
      amount_line_oa: parseFloat(lineOa) || 0,
      target_amount: targetNum,
      note: note || null,
      created_by: user?.id,
      updated_by: user?.id,
    };

    if (customerPhone) {
      await ensureCustomer(customerPhone, undefined, branchId);
      payload.customer_phone = customerPhone;
    }

    if (editRecord) {
      const { error } = await supabase.from('sales_records').update(payload).eq('id', editRecord.id);
      if (!error) {
        await supabase.rpc('log_audit', {
          p_table_name: 'sales_records', p_record_id: editRecord.id, p_action: 'update',
          p_old_value: JSON.stringify(editRecord), p_new_value: JSON.stringify(payload),
        });
      }
    } else {
      const { error } = await supabase.from('sales_records').insert(payload);
      if (error && error.code === '23505') {
        // Duplicate — update existing for that branch+date
        const { data: existing } = await supabase.from('sales_records')
          .select('id').eq('branch_id', branchId).eq('date', date).maybeSingle();
        if (existing) {
          await supabase.from('sales_records').update({ ...payload, created_by: undefined }).eq('id', (existing as { id: string }).id);
        }
      }
    }
    setSaving(false);
    onSaved();
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={editRecord ? 'แก้ไขยอดขาย' : 'บันทึกยอดขาย'}
      size="lg"
      footer={
        <>
          <Button variant="tertiary" onClick={onClose}>ยกเลิก</Button>
          <Button onClick={submit} loading={saving}>บันทึก</Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="label-mono">สาขา</label>
            <select value={branchId} onChange={(e) => setBranchId(e.target.value)} className="input-field mt-1" disabled={!!editRecord}>
              <option value="">เลือกสาขา...</option>
              {branches.filter((b) => b.is_active).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </div>
          <div>
            <label className="label-mono">วันที่</label>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="input-field mt-1" />
          </div>
        </div>

        <div className="grid grid-cols-3 gap-4">
          <div>
            <label className="label-mono">หน้าร้าน</label>
            <input type="number" value={storefront} onChange={(e) => setStorefront(e.target.value)} className="input-field mt-1" placeholder="0" />
          </div>
          <div>
            <label className="label-mono">LINE สาขา</label>
            <input type="number" value={lineBranch} onChange={(e) => setLineBranch(e.target.value)} className="input-field mt-1" placeholder="0" />
          </div>
          <div>
            <label className="label-mono">LINE OA</label>
            <input type="number" value={lineOa} onChange={(e) => setLineOa(e.target.value)} className="input-field mt-1" placeholder="0" />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="label-mono">จำนวนบิล</label>
            <input type="number" value={billCount} onChange={(e) => setBillCount(e.target.value)} className="input-field mt-1" placeholder="0" min="0" />
          </div>
          <div>
            <label className="label-mono">เป้าหมาย (บันทึกค่าล่าสุดอัตโนมัติ)</label>
            <input type="number" value={target} onChange={(e) => setTarget(e.target.value)} className="input-field mt-1" placeholder="0" />
          </div>
        </div>

        <CustomerPhoneInput phone={customerPhone} onPhoneChange={setCustomerPhone} onCustomerResolved={() => {}} />

        <div>
          <label className="label-mono">หมายเหตุ</label>
          <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} className="input-field mt-1 resize-none" />
        </div>

        {/* Live calculation preview */}
        <div className="rounded-card bg-primary-900 p-4 text-primary-50">
          <div className="flex justify-between"><span className="text-sm">ยอดรวม</span><span className="font-display text-lg">฿{total.toLocaleString('th-TH', { maximumFractionDigits: 0 })}</span></div>
          <div className="mt-1 flex justify-between text-xs text-primary-200"><span>เฉลี่ย/บิล</span><span>฿{avg.toLocaleString('th-TH', { maximumFractionDigits: 0 })}</span></div>
          {targetNum > 0 && (
            <div className="mt-1 flex justify-between text-xs text-primary-200"><span>% สำเร็จ</span><span className={targetPct >= 100 ? 'text-success-300' : ''}>{targetPct.toFixed(1)}%</span></div>
          )}
        </div>
      </div>
    </Modal>
  );
}
