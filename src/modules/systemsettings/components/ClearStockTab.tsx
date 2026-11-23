import { useState } from 'react';
import { AlertTriangle, Zap, ShieldCheck } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { Card, CardBody, Button, Modal } from '@/components/ui';
import { pushStockNow } from '@/modules/stock/scan/sheetSync';
import { loadSheetUrls, postSheet } from '@/modules/stock/scan/scanDb';

export function ClearStockTab({ canEdit }: { canEdit: boolean }) {
  const { activeBranch, branches, user } = useAuth();
  const [scope, setScope] = useState<'all' | 'single'>('all');
  const [selectedBranchId, setSelectedBranchId] = useState(activeBranch?.id ?? '');
  const [confirmText, setConfirmText] = useState('');
  const [showConfirm, setShowConfirm] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [result, setResult] = useState<{ affected: number; sheet?: { ok: boolean; msg: string }; hist?: string } | null>(null);
  const [affectedCount, setAffectedCount] = useState<number | null>(null);
  const [wipe, setWipe] = useState(false);            // also delete all scan history (web + scan sheets)
  const [histCount, setHistCount] = useState<number | null>(null);
  const [progress, setProgress] = useState('');

  const CONFIRM_PHRASE = 'CLEAR ALL STOCK';

  /** Lots that are not 0 yet (in scope). */
  const scoped = <T,>(q: T): T => (scope === 'single' && selectedBranchId ? (q as unknown as { eq: (c: string, v: string) => T }).eq('branch_id', selectedBranchId) : q);

  const checkAffected = async () => {
    const { count } = await scoped(supabase.from('lots').select('id', { count: 'exact', head: true }).neq('quantity', 0));
    setAffectedCount(count ?? 0);
    if (wipe) { const h = await scoped(supabase.from('stock_movements').select('id', { count: 'exact', head: true })); setHistCount(h.count ?? 0); }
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
      // Scan history first (web, then the scan sheets), so nothing re-applies it.
      let histMsg = '';
      if (wipe) {
        // In batches of 200 ids: one huge delete can run past the database's time limit.
        let gone = 0;
        for (;;) {
          const { data: ids, error: e1 } = await scoped(supabase.from('stock_movements').select('id')).limit(200);
          if (e1) throw e1;
          const list = ((ids ?? []) as { id: string }[]).map((x) => x.id);
          if (!list.length) break;
          const { error: e2 } = await supabase.from('stock_movements').delete().in('id', list);
          if (e2) throw e2;
          gone += list.length; setProgress(`ลบประวัติแล้ว ${gone.toLocaleString('th-TH')} รายการ…`);
        }
        histMsg = `ลบประวัติในเว็บ ${gone.toLocaleString('th-TH')} รายการ`;
        const bname = scope === 'single' ? branches.find((b) => b.id === selectedBranchId)?.name ?? '' : '';
        const urls = await loadSheetUrls();
        for (const [k, label] of [['out', 'เบิกออก'], ['in', 'รับเข้า']] as const) {
          const url = urls[k].trim();
          if (!url) continue;
          try {
            const ping = await postSheet(url, { act: 'ping' });
            if ((ping.version ?? 0) < 12) { histMsg += ` · ชีต${label}: โค้ด Apps Script ยังเก่า (ต้อง v12) ไม่ได้ลบ`; continue; }
            const r = await postSheet(url, { act: 'clearHistory', branch: bname }) as unknown as { removed?: number };
            histMsg += ` · ชีต${label} ลบ ${r.removed ?? 0} แถว`;
          } catch (e) { histMsg += ` · ชีต${label}: ${e instanceof Error ? e.message : 'ลบไม่สำเร็จ'}`; }
        }
        // Sheet scans before now are gone: start taking sheet scans from this moment.
        await supabase.from('app_settings').upsert({ key: 'sheet_scans_since', value: String(Date.now()), updated_at: new Date().toISOString() });
      }
      const { data, error } = await scoped(supabase.from('lots').update({ quantity: 0 }).neq('quantity', 0)).select('id');
      if (error) throw error;
      const n = data?.length ?? 0;
      await supabase.rpc('log_audit', {
        p_table_name: 'lots',
        p_record_id: null,
        p_action: 'clear_stock',
        p_old_value: JSON.stringify({ scope, branch_id: scope === 'single' ? selectedBranchId : null, lots_cleared: n, history_wiped: wipe }),
        p_new_value: JSON.stringify({ cleared_at: new Date().toISOString(), cleared_by: user?.id }),
      });
      // The stock file follows: write the (now 0) counts over it, all branches.
      const sheet = await pushStockNow(branches.filter((b) => b.is_active).map((b) => ({ id: b.id, name: b.name })));
      setResult({ affected: n, sheet, hist: histMsg });
      setShowConfirm(false);
      setConfirmText('');
    } catch (e) {
      setResult({ affected: -1, hist: e instanceof Error ? e.message : (e as { message?: string })?.message ?? '' });
    }
    setProgress('');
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
                ตั้งคงเหลือทุกสินค้าเป็น 0 (รวมตัวที่ติดลบ) และไฟล์สต๊อกใน Google Sheet เป็น 0 ด้วย · สินค้า ราคา รูปยังอยู่ · ประวัติยังอยู่ ถ้าไม่ได้ติ๊กลบประวัติ · ย้อนกลับไม่ได้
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

            <label className="flex items-start gap-2 rounded-card bg-surface-50 p-3 text-sm">
              <input type="checkbox" checked={wipe} onChange={(e) => { setWipe(e.target.checked); setHistCount(null); }} className="mt-0.5 h-5 w-5 rounded" />
              <span><b className="text-error-700">ลบประวัติยิงทั้งหมดด้วย</b> (เบิกออก / รับเข้า / ออดิต / โอน / ที่นำเข้าจากไฟล์) ในเว็บ และแถวประวัติในชีตยิงทุกเคาต์เตอร์<br />
                <span className="text-surface-500">ใช้เมื่ออยากเริ่มใหม่หมด · บิลบัดดี้ / Nikke และไฟล์ Buddy ไม่ถูกลบ · ชีตต้องใช้ Apps Script v12</span></span>
            </label>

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
                {result.hist && <p className="text-sm text-surface-600">ประวัติยิง: {result.hist}</p>}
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
                {wipe && <> และ<strong>ลบประวัติยิง {histCount ?? '…'} รายการ</strong> ทั้งในเว็บและในชีตยิง กู้คืนไม่ได้</>}
              </p>
            </div>
            {clearing && progress && <p className="text-sm font-semibold text-error-700">{progress}</p>}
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
