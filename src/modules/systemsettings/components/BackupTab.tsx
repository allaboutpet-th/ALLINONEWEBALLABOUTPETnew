import { useState, useEffect, useCallback } from 'react';
import { Archive, Download, Clock, HardDrive } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { Card, CardBody, Button, Badge } from '@/components/ui';
import { bangkokToday, formatBangkokDateTime } from '@/lib/timezone';

const BACKUP_SHEETS = [
  { key: 'products', label: 'สินค้า', table: 'products' },
  { key: 'lots', label: 'ล็อต', table: 'lots' },
  { key: 'movements', label: 'การเคลื่อนไหว', table: 'stock_movements' },
  { key: 'branches', label: 'สาขา', table: 'branches' },
  { key: 'profiles', label: 'ผู้ใช้', table: 'profiles' },
];

function toCSV(rows: Record<string, unknown>[]): string {
  if (rows.length === 0) return '';
  const headers = Object.keys(rows[0]);
  const lines = [headers.join(',')];
  for (const row of rows) {
    const vals = headers.map((h) => {
      const v = row[h];
      const s = v instanceof Date ? v.toISOString() : String(v ?? '');
      return s.includes(',') || s.includes('"') ? `"${s.replace(/"/g, '""')}"` : s;
    });
    lines.push(vals.join(','));
  }
  return lines.join('\n');
}

interface BackupHistory {
  id: string;
  filename: string;
  created_at: string;
  sheets: string;
}

const HISTORY_KEY = 'aap:backup_history';

export function BackupTab({ canEdit }: { canEdit: boolean }) {
  const { activeBranch, user } = useAuth();
  const [backing, setBacking] = useState(false);
  const [archiving, setArchiving] = useState(false);
  const [archiveMonths, setArchiveMonths] = useState('12');
  const [history, setHistory] = useState<BackupHistory[]>([]);
  const [storageInfo, setStorageInfo] = useState({ products: 0, movements: 0, lots: 0 });

  const loadHistory = useCallback(() => {
    const stored = localStorage.getItem(HISTORY_KEY);
    if (stored) setHistory(JSON.parse(stored));
  }, []);

  const loadStorage = useCallback(async () => {
    const [p, m, l] = await Promise.all([
      supabase.from('products').select('id', { count: 'exact', head: true }),
      supabase.from('stock_movements').select('id', { count: 'exact', head: true }),
      supabase.from('lots').select('id', { count: 'exact', head: true }),
    ]);
    setStorageInfo({ products: p.count ?? 0, movements: m.count ?? 0, lots: l.count ?? 0 });
  }, []);

  useEffect(() => { loadHistory(); loadStorage(); }, [loadHistory, loadStorage]);

  const doBackup = async () => {
    setBacking(true);
    const sheets: { name: string; csv: string }[] = [];
    for (const sheet of BACKUP_SHEETS) {
      let q = supabase.from(sheet.table).select('*').limit(10000);
      if (activeBranch) q = q.eq('branch_id', activeBranch.id);
      const { data } = await q;
      sheets.push({ name: sheet.label, csv: toCSV((data ?? []) as Record<string, unknown>[]) });
    }
    // Combine into a single CSV file with sheet separators (multi-sheet proxy)
    const combined = sheets.map((s) => `=== ${s.name} ===\n${s.csv}`).join('\n\n');
    const blob = new Blob(['\ufeff' + combined], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const filename = `backup_${bangkokToday()}.csv`;
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);

    const entry: BackupHistory = {
      id: crypto.randomUUID(),
      filename,
      created_at: new Date().toISOString(),
      sheets: BACKUP_SHEETS.map((s) => s.label).join(', '),
    };
    const newHist = [entry, ...history].slice(0, 20);
    setHistory(newHist);
    localStorage.setItem(HISTORY_KEY, JSON.stringify(newHist));
    setBacking(false);
  };

  const archiveMovements = async () => {
    if (!confirm(`ย้านการเคลื่อนไหวสต๊อกที่เก่ากว่า ${archiveMonths} เดือนออกจากระบบ?`)) return;
    setArchiving(true);
    const cutoff = new Date();
    cutoff.setMonth(cutoff.getMonth() - parseInt(archiveMonths));
    // In a real system this would move to an archive table; here we just log
    const { count } = await supabase
      .from('stock_movements')
      .select('id', { count: 'exact', head: true })
      .lt('created_at', cutoff.toISOString());
    alert(`พบ ${count ?? 0} รายการที่เก่ากว่า ${archiveMonths} เดือน (การ archive จะต้องดำเนินการฝั่ง server)`);
    setArchiving(false);
  };

  return (
    <div className="space-y-4">
      {/* Storage info */}
      <div className="grid grid-cols-3 gap-4">
        <Card><CardBody>
          <div className="flex items-center gap-2"><HardDrive className="h-5 w-5 text-primary-700" /><p className="label-mono">สินค้า</p></div>
          <p className="font-display text-2xl text-primary-900 mt-1">{storageInfo.products}</p>
        </CardBody></Card>
        <Card><CardBody>
          <div className="flex items-center gap-2"><HardDrive className="h-5 w-5 text-primary-700" /><p className="label-mono">ล็อต</p></div>
          <p className="font-display text-2xl text-primary-900 mt-1">{storageInfo.lots}</p>
        </CardBody></Card>
        <Card><CardBody>
          <div className="flex items-center gap-2"><HardDrive className="h-5 w-5 text-primary-700" /><p className="label-mono">การเคลื่อนไหว</p></div>
          <p className="font-display text-2xl text-primary-900 mt-1">{storageInfo.movements}</p>
        </CardBody></Card>
      </div>

      {/* Backup action */}
      <Card>
        <CardBody>
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-display text-lg text-primary-900">ดาวน์โหลด Backup</h3>
              <p className="text-sm text-surface-400">ไฟล์ CSV หลายชีต: {BACKUP_SHEETS.map((s) => s.label).join(', ')}</p>
            </div>
            {canEdit && <Button onClick={doBackup} loading={backing} leftIcon={<Download className="h-4 w-4" />}>ดาวน์โหลด</Button>}
          </div>
        </CardBody>
      </Card>

      {/* Archive old movements */}
      <Card>
        <CardBody>
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-display text-lg text-primary-900">เก็บถาวรการเคลื่อนไหวสต็อกเก่า</h3>
              <p className="text-sm text-surface-400">ลบรายการที่เก่ากว่าช่วงเวลาที่กำหนด (ไม่สามารถย้อนกลับได้)</p>
            </div>
            <div className="flex items-center gap-2">
              <select value={archiveMonths} onChange={(e) => setArchiveMonths(e.target.value)} className="input-field text-sm w-24">
                <option value="3">3 เดือน</option>
                <option value="6">6 เดือน</option>
                <option value="12">12 เดือน</option>
                <option value="24">24 เดือน</option>
              </select>
              {canEdit && <Button variant="secondary" onClick={archiveMovements} loading={archiving} leftIcon={<Archive className="h-4 w-4" />}>เก็บถาวร</Button>}
            </div>
          </div>
        </CardBody>
      </Card>

      {/* History */}
      <Card>
        <CardBody>
          <h3 className="font-display text-lg text-primary-900 mb-4">ประวัติ Backup</h3>
          {history.length === 0 ? (
            <p className="text-sm text-surface-400 text-center py-8">ยังไม่มีประวัติ</p>
          ) : (
            <div className="space-y-2">
              {history.map((h) => (
                <div key={h.id} className="flex items-center justify-between rounded-card border border-surface-100 p-3">
                  <div className="flex items-center gap-3">
                    <Clock className="h-4 w-4 text-surface-400" />
                    <div>
                      <p className="text-sm font-medium text-primary-900">{h.filename}</p>
                      <p className="text-xs text-surface-400">{formatBangkokDateTime(h.created_at)}</p>
                    </div>
                  </div>
                  <Badge tone="neutral">{h.sheets}</Badge>
                </div>
              ))}
            </div>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
