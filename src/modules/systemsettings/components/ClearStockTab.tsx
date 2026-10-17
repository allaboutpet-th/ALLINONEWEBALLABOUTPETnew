import { useState } from 'react';
import { AlertTriangle, Zap, ShieldCheck } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { Card, CardBody, Button, Badge, Modal } from '@/components/ui';

export function ClearStockTab({ canEdit }: { canEdit: boolean }) {
  const { activeBranch, branches, user } = useAuth();
  const [scope, setScope] = useState<'all' | 'single'>('all');
  const [selectedBranchId, setSelectedBranchId] = useState(activeBranch?.id ?? '');
  const [confirmText, setConfirmText] = useState('');
  const [showConfirm, setShowConfirm] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [result, setResult] = useState<{ affected: number } | null>(null);
  const [affectedCount, setAffectedCount] = useState<number | null>(null);

  const CONFIRM_PHRASE = 'CLEAR ALL STOCK';

  const checkAffected = async () => {
    const q = supabase.from('products').select('id', { count: 'exact', head: true });
    const { count } = await q;
    setAffectedCount(count ?? 0);
  };

  const openConfirm = async () => {
    await checkAffected();
    setShowConfirm(true);
  };

  const doClear = async () => {
    if (confirmText !== CONFIRM_PHRASE) return;
    setClearing(true);
    try {
      // Get all products in scope
      const q = supabase.from('products').select('id');
      const { data: products } = await q;
      const productIds = (products ?? []).map((p) => p.id);

      if (productIds.length === 0) {
        setResult({ affected: 0 });
        setClearing(false);
        setShowConfirm(false);
        return;
      }

      // Set all lot quantities to 0
      const { data: lots } = await supabase.from('lots').select('id').in('product_id', productIds);
      const lotIds = (lots ?? []).map((l) => l.id);
      if (lotIds.length > 0) {
        await supabase.from('lots').update({ quantity: 0 }).in('id', lotIds);
      }

      // Log audit
      await supabase.rpc('log_audit', {
        p_table_name: 'products',
        p_record_id: null,
        p_action: 'clear_stock',
        p_old_value: JSON.stringify({ scope, branch_id: scope === 'single' ? selectedBranchId : null, product_count: productIds.length }),
        p_new_value: JSON.stringify({ cleared_at: new Date().toISOString(), cleared_by: user?.id }),
      });

      setResult({ affected: productIds.length });
      setShowConfirm(false);
      setConfirmText('');
    } catch (e) {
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
                การดำเนินการนี้จะตั้งจำนวนสินค้าทุกรายการเป็นศูนย์ ไม่สามารถย้อนกลับได้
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
                จะมีผลกระทบ <span className="font-bold">{affectedCount}</span> รายการสินค้า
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
                  {result.affected >= 0 ? `ล้างสต๊อกเรียบร้อย — ${result.affected} รายการ` : 'เกิดข้อผิดพลาด'}
                </p>
                <p className="text-sm text-surface-400">บันทึก audit log แล้ว</p>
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
                จะตั้งจำนวนสินค้า <strong>{affectedCount}</strong> รายการเป็นศูนย์ ({scope === 'all' ? 'ทุกสาขา' : branches.find((b) => b.id === selectedBranchId)?.name})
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
