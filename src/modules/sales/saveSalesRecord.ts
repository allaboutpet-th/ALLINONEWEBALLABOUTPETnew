import { supabase } from '@/lib/supabase';
import { ensureCustomer } from '@/components/customers/CustomerPhoneInput';
import type { SalesRecord } from '@/lib/types';

export interface SalesRecordPayload {
  branch_id: string;
  date: string;
  total_amount: number;
  bill_count: number;
  amount_storefront: number;
  amount_line_branch: number;
  amount_line_oa: number;
  target_amount: number;
  note: string | null;
  created_by?: string;
  updated_by?: string;
  customer_phone?: string;
}

/** Insert (or update the branch+date row if one exists) and audit edits. */
export async function saveSalesRecord(payload: SalesRecordPayload, editRecord: SalesRecord | null = null) {
  if (payload.customer_phone) await ensureCustomer(payload.customer_phone, undefined, payload.branch_id);

  if (editRecord) {
    const { error } = await supabase.from('sales_records').update(payload).eq('id', editRecord.id);
    if (error) throw error;
    await supabase.rpc('log_audit', {
      p_table_name: 'sales_records', p_record_id: editRecord.id, p_action: 'update',
      p_old_value: JSON.stringify(editRecord), p_new_value: JSON.stringify(payload),
    });
    return;
  }

  const { error } = await supabase.from('sales_records').insert(payload);
  if (error && error.code === '23505') {
    // Duplicate — update existing for that branch+date
    const { data: existing } = await supabase.from('sales_records')
      .select('id').eq('branch_id', payload.branch_id).eq('date', payload.date).maybeSingle();
    if (existing) {
      const { error: upErr } = await supabase.from('sales_records').update({ ...payload, created_by: undefined }).eq('id', (existing as { id: string }).id);
      if (upErr) throw upErr;
    }
  } else if (error) {
    throw error;
  }
}
