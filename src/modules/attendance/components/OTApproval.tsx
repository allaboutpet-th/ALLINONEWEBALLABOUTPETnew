import { useState, useEffect, useCallback } from 'react';
import { Check, X, Clock } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { Card, CardBody, Badge, Button, EmptyState } from '@/components/ui';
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

  const statusTone = (s: string) => s === 'approved' ? 'success' : s === 'rejected' ? 'error' : 'warning';
  const statusLabel = (s: string) => s === 'approved' ? 'อนุมัติ' : s === 'rejected' ? 'ปฏิเสธ' : 'รออนุมัติ';

  return (
    <Card animate>
      <CardBody>
        <h3 className="mb-4 font-display text-lg text-primary-900">อนุมัติ OT</h3>

        {loading ? (
          <p className="py-8 text-center text-sm text-surface-400">กำลังโหลด...</p>
        ) : requests.length === 0 ? (
          <EmptyState icon={<Clock className="h-6 w-6" />} title="ไม่มีคำขอ OT" description="คำขอ OT ที่รออนุมัติจะแสดงที่นี่" />
        ) : (
          <div className="space-y-2">
            {requests.map((r) => (
              <div key={r.id} className="flex items-center justify-between rounded-card bg-surface-soft p-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium text-primary-900">{r.profile?.full_name ?? '—'}</span>
                    <Badge tone={statusTone(r.status)} dot>{statusLabel(r.status)}</Badge>
                  </div>
                  <p className="mt-1 font-mono text-xs text-surface-500">
                    {new Date(r.date).toLocaleDateString('th-TH', { day: '2-digit', month: 'short' })} · {r.start_time}—{r.end_time}
                  </p>
                  {r.reason && <p className="mt-0.5 text-xs text-surface-500">{r.reason}</p>}
                </div>

                {r.status === 'pending' && (
                  <div className="flex shrink-0 gap-2">
                    <Button size="sm" variant="secondary" onClick={() => approve(r.id)} loading={processing === r.id} leftIcon={<Check className="h-3.5 w-3.5" />}>
                      อนุมัติ
                    </Button>
                    <Button size="sm" variant="danger" onClick={() => reject(r.id)} loading={processing === r.id} leftIcon={<X className="h-3.5 w-3.5" />}>
                      ปฏิเสธ
                    </Button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </CardBody>
    </Card>
  );
}
