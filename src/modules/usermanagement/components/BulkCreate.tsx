import { useState } from 'react';
import { UserPlus, Plus, Trash2, CheckCircle, XCircle, Loader2 } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { Card, CardBody, Button, Badge } from '@/components/ui';
import type { Role } from '@/lib/types';

interface Props {
  canEdit: boolean;
  roles: Role[];
}

interface BulkRow {
  full_name: string;
  email: string;
  password: string;
  phone: string;
  roles: string[];
  employment_type: 'daily' | 'monthly';
}

interface ResultRow {
  full_name: string;
  email: string;
  success: boolean;
  error?: string;
}

const emptyRow: BulkRow = { full_name: '', email: '', password: '', phone: '', roles: ['employee'], employment_type: 'monthly' };

export function BulkCreate({ canEdit, roles }: Props) {
  const { activeBranch } = useAuth();
  const [rows, setRows] = useState<BulkRow[]>([{ ...emptyRow }]);
  const [results, setResults] = useState<ResultRow[] | null>(null);
  const [creating, setCreating] = useState(false);

  const addRow = () => setRows([...rows, { ...emptyRow }]);
  const removeRow = (idx: number) => setRows(rows.filter((_, i) => i !== idx));
  const updateRow = (idx: number, field: keyof BulkRow, value: string | string[]) => {
    setRows(rows.map((r, i) => (i === idx ? { ...r, [field]: value } : r)));
  };

  const createAll = async () => {
    setCreating(true);
    setResults(null);
    const validRows = rows.filter((r) => r.full_name && r.email && r.password);
    if (validRows.length === 0) {
      setCreating(false);
      return;
    }

    try {
      const { data: { session } } = await supabase.auth.getSession();
      const token = session?.access_token;
      if (!token) throw new Error('ไม่พบข้อมูล session กรุณาเข้าสู่ระบบใหม่');

      const response = await fetch(
        `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/create-user`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`,
            'apikey': import.meta.env.VITE_SUPABASE_ANON_KEY,
          },
          body: JSON.stringify({
            users: validRows.map((r) => ({
              full_name: r.full_name,
              email: r.email,
              password: r.password,
              phone: r.phone,
              roles: r.roles,
              employment_type: r.employment_type,
              default_branch_id: activeBranch?.id ?? null,
            })),
          }),
        },
      );

      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error ?? `เกิดข้อผิดพลาด (${response.status})`);
      }

      const data = await response.json() as { results: ResultRow[] };
      setResults(data.results ?? []);

      if ((data.results ?? []).every((r) => r.success)) {
        setRows([{ ...emptyRow }]);
      }
    } catch (e) {
      setResults(validRows.map((r) => ({
        full_name: r.full_name,
        email: r.email,
        success: false,
        error: e instanceof Error ? e.message : 'เกิดข้อผิดพลาดในการเชื่อมต่อ',
      })));
    } finally {
      setCreating(false);
    }
  };

  if (!canEdit) {
    return (
      <Card>
        <CardBody>
          <p className="text-sm text-surface-500 text-center py-8">ไม่มีสิทธิ์สร้างผู้ใช้</p>
        </CardBody>
      </Card>
    );
  }

  const successCount = results?.filter((r) => r.success).length ?? 0;
  const failCount = results ? results.length - successCount : 0;

  return (
    <div className="space-y-4">
      <Card>
        <CardBody>
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-display text-lg text-primary-900">สร้างผู้ใช้หลายคน</h3>
            <Button size="sm" variant="secondary" onClick={addRow} leftIcon={<Plus className="h-4 w-4" />}>เพิ่มแถว</Button>
          </div>

          <div className="space-y-2">
            {rows.map((row, idx) => (
              <div key={idx} className="grid grid-cols-1 gap-2 rounded-card border border-surface-200 p-3 sm:grid-cols-5">
                <input
                  type="text"
                  placeholder="ชื่อ-นามสกุล"
                  value={row.full_name}
                  onChange={(e) => updateRow(idx, 'full_name', e.target.value)}
                  className="input-field text-sm"
                />
                <input
                  type="email"
                  placeholder="อีเมล"
                  value={row.email}
                  onChange={(e) => updateRow(idx, 'email', e.target.value)}
                  className="input-field text-sm"
                />
                <input
                  type="password"
                  placeholder="รหัสผ่าน"
                  value={row.password}
                  onChange={(e) => updateRow(idx, 'password', e.target.value)}
                  className="input-field text-sm"
                />
                <input
                  type="text"
                  placeholder="เบอร์โทร"
                  value={row.phone}
                  onChange={(e) => updateRow(idx, 'phone', e.target.value)}
                  className="input-field text-sm"
                />
                <div className="flex items-center gap-2">
                  <select value={row.employment_type} onChange={(e) => updateRow(idx, 'employment_type', e.target.value)} className="input-field text-sm flex-1">
                    <option value="monthly">เดือน</option>
                    <option value="daily">รายวัน</option>
                  </select>
                  {rows.length > 1 && (
                    <button onClick={() => removeRow(idx)} className="text-surface-400 hover:text-error-500 shrink-0">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
                <div className="sm:col-span-5">
                  <p className="label-mono mb-1">บทบาท</p>
                  <div className="flex flex-wrap gap-1.5">
                    {roles.map((r) => (
                      <button
                        key={r.id}
                        onClick={() => {
                          const has = row.roles.includes(r.key);
                          updateRow(idx, 'roles', has ? row.roles.filter((k) => k !== r.key) : [...row.roles, r.key]);
                        }}
                        className={`rounded-pill px-2.5 py-1 text-xs font-medium transition ${row.roles.includes(r.key) ? 'bg-primary-900 text-primary-50' : 'bg-surface-100 text-surface-600 hover:bg-surface-200'}`}
                      >
                        {r.name}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="mt-4 flex justify-end">
            <Button onClick={createAll} loading={creating} leftIcon={<UserPlus className="h-4 w-4" />}>
              สร้างทั้งหมด ({rows.filter((r) => r.full_name && r.email && r.password).length} คน)
            </Button>
          </div>
        </CardBody>
      </Card>

      {results && (
        <Card>
          <CardBody>
            <div className="mb-4 flex items-center gap-4">
              <h3 className="font-display text-lg text-primary-900">ผลการสร้าง</h3>
              <Badge tone="success">{successCount} สำเร็จ</Badge>
              {failCount > 0 && <Badge tone="error">{failCount} ไม่สำเร็จ</Badge>}
            </div>
            <div className="space-y-2">
              {results.map((r, i) => (
                <div key={i} className={`flex items-center justify-between rounded-card p-3 ${r.success ? 'bg-success-50' : 'bg-error-50'}`}>
                  <div className="flex items-center gap-2">
                    {r.success ? <CheckCircle className="h-4 w-4 text-success-600" /> : <XCircle className="h-4 w-4 text-error-600" />}
                    <div>
                      <p className="text-sm font-medium text-primary-900">{r.full_name}</p>
                      <p className="text-xs text-surface-400">{r.email}</p>
                    </div>
                  </div>
                  {!r.success && <span className="text-xs text-error-600">{r.error}</span>}
                </div>
              ))}
            </div>
          </CardBody>
        </Card>
      )}
    </div>
  );
}
