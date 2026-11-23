import { useState } from 'react';
import { AlertTriangle, Zap, ShieldCheck } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { Card, CardBody, Button, Modal } from '@/components/ui';
import { pushStockNow } from '@/modules/stock/scan/sheetSync';

export function ClearStockTab({ canEdit }: { canEdit: boolean }) {
  const { activeBranch, branches, user } = useAuth();
  const [scope, setScope] = useState<'all' | 'single'>('all');
  const [selectedBranchId, setSelectedBranchId] = useState(activeBranch?.id ?? '');
  const [confirmText, setConfirmText] = useState('');
  const [showConfirm, setShowConfirm] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [result, setResult] = useState<{ affected: number; sheet?: { ok: boolean; msg: string } } | null>(null);
  const [affectedCount, setAffectedCount] = useState<number | null>(null);

  const CONFIRM_PHRASE = 'CLEAR ALL STOCK';

  /** Lots that are not 0 yet (in scope). */
  const scoped = <T,>(q: T): T => (scope === 'single' && selectedBranchId ? (q as unknown as { eq: (c: string, v: string) => T }).eq('branch_id', selectedBranchId) : q);

  const checkAffected = async () => {
    const { count } = await scoped(supabase.from('lots').select('id', { count: 'exact', head: true }).neq('quantity', 0));
    setAffectedCount(count ?? 0);
  };

  const openConfirm = async () => {
    await checkAffected();
    setShowConfirm(true);
  };

  /**
   * One filtered update (no id list in the URL, which broke with thousands of lots):
   * every lot in scope that is not 0 (including negative) becomes 0. Products, prices and history stay.
   */
  const doClear = async () => {
    if (confirmText !== CONFIRM_PHRASE) return;
    setClearing(true);
    try {
      const { data, error } = await scoped(supabase.from('lots').update({ quantity: 0 }).neq('quantity', 0)).select('id');
      if (error) throw error;
      const n = data?.length ?? 0;
      await supabase.rpc('log_audit', {
        p_table_name: 'lots',
        p_record_id: null,
        p_action: 'clear_stock',
        p_old_value: JSON.stringify({ scope, branch_id: scope === 'single' ? selectedBranchId : null, lots_cleared: n }),
        p_new_value: JSON.stringify({ cleared_at: new Date().toISOString(), cleared_by: user?.id }),
      });
      // The stock file follows: write the (now 0) counts over it, all branches.
      const sheet = await pushStockNow(branches.filter((b) => b.is_active).map((b) => ({ id: b.id, name: b.name })));
      setResult({ affected: n, sheet });
      setShowConfirm(false);
      setConfirmText('');
    } catch {
      setResult({ affected: -1 });
    }
    setClearing(false);
  };

  if (!canEdit) {
    return <Card><CardBody><p className="text-sm text-surface-500 text-center py-8">ไม่มีสิทธิ์</p></CardBody></Card>;
  }

  return (
    <div className="space-y-4">
      <Card className="border-error-200">
        <CardBody>
          <div className="flex items-start gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-pill bg-error-100 text-error-600 shrink-0">
              <AlertTriangle className="h-6 w-6" />
            </div>
            <div>
              <h3 className="font-display text-lg text-error-700">Danger Zone — ล้างสต๊อก</h3>
              <p className="text-sm text-surface-500 mt-1">
                ตั้งคงเหลือทุกสินค้าเป็น 0 (รวมตัวที่ติดลบ) · สินค้า ราคา รูป และประวัติยังอยู่ครบ · ย้อนกลับไม่ได้
              </p>
            </div>
          </div>

          <div className="mt-6 space-y-4">
            <div>
              <label className="label-mono">ขอบเขต</label>
              <div className="mt-1 flex gap-2">
                <button
                  onClick={() => setScope('all')}
                  className={`rounded-pill px-4 py-2 text-sm font-medium transition ${scope === 'all' ? 'bg-error-500 text-white' : 'bg-surface-100 text-surface-600'}`}
                >
                  ทุกสาขา
                </button>
                <button
                  onClick={() => setScope('single')}
                  className={`rounded-pill px-4 py-2 text-sm font-medium transition ${scope === 'single' ? 'bg-error-500 text-white' : 'bg-surface-100 text-surface-600'}`}
                >
                  สาขาเดียว
                </button>
              </div>
            </div>

            {scope === 'single' && (
              <div>
                <label className="label-mono">สาขา</label>
                <select value={selectedBranchId} onChange={(e) => setSelectedBranchId(e.target.value)} className="input-field mt-1">
                  {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                </select>
              </div>
            )}

            {affectedCount !== null && (
              <div className="rounded-card bg-error-50 p-3 text-sm text-error-700">
                จะล้าง <span className="font-bold">{affectedCount}</span> ล็อตที่ยังไม่เป็น 0 (รวมติดลบ)
              </div>
            )}

            <Button variant="danger" onClick={openConfirm} leftIcon={<Zap className="h-4 w-4" />}>
              ล้างสต๊อก
            </Button>
          </div>
        </CardBody>
      </Card>

      {result && (
        <Card>
          <CardBody>
            <div className="flex items-center gap-3">
              <ShieldCheck className="h-6 w-6 text-success-500" />
              <div>
                <p className="font-display text-lg text-primary-900">
                  {result.affected >= 0 ? `ล้างสต๊อกเรียบร้อย — ตั้งเป็น 0 แล้ว ${result.affected} ล็อต` : 'เกิดข้อผิดพลาด ลองใหม่อีกครั้ง'}
                </p>
                <p className="text-sm text-surface-400">บันทึก audit log แล้ว</p>
                {result.sheet && <p className={`text-sm ${result.sheet.ok ? 'text-success-600' : 'text-error-600'}`}>Google Sheet: {result.sheet.msg}</p>}
              </div>
            </div>
          </CardBody>
        </Card>
      )}

      {/* Confirm modal */}
      {showConfirm && (
        <Modal
          open
          onClose={() => { setShowConfirm(false); setConfirmText(''); }}
          title="ยืนยันการล้างสต๊อก"
          footer={<><Button variant="tertiary" onClick={() => { setShowConfirm(false); setConfirmText(''); }}>ยกเลิก</Button><Button variant="danger" onClick={doClear} loading={clearing} disabled={confirmText !== CONFIRM_PHRASE}>ยืนยันล้าง</Button></>}
        >
          <div className="space-y-4">
            <div className="flex items-center gap-2 rounded-card bg-error-50 p-3">
              <AlertTriangle className="h-5 w-5 text-error-600 shrink-0" />
              <p className="text-sm text-error-700">
                จะตั้งจำนวน <strong>{affectedCount}</strong> ล็อตเป็นศูนย์ ({scope === 'all' ? 'ทุกสาขา' : branches.find((b) => b.id === selectedBranchId)?.name})
              </p>
            </div>
            <div>
              <label className="label-mono">พิมพ์เพื่อยืนยัน: <code className="text-error-600">{CONFIRM_PHRASE}</code></label>
              <input
                type="text"
                value={confirmText}
                onChange={(e) => setConfirmText(e.target.value)}
                className="input-field mt-1"
                placeholder={CONFIRM_PHRASE}
              />
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
