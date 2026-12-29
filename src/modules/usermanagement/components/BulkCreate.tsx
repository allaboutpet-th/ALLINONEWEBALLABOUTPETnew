import { useState } from 'react';
import { UserPlus, Plus, Trash2, CheckCircle, XCircle, Eye, EyeOff, Sparkles, Lock } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { useSchedule } from '@/modules/schedule/useSchedule';
import { thisMonth } from '@/modules/salary/payData';
import { useAuth } from '@/lib/auth';
import { ON_CLOUDFLARE, passwordProof, supabase } from '@/lib/supabase';
import { Button, Avatar } from '@/components/ui';
import type { Role } from '@/lib/types';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from '@/lib/supabase';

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
  nickname: string;
  track_attendance: boolean;
}

interface ResultRow {
  full_name: string;
  email: string;
  success: boolean;
  error?: string;
}

const emptyRow: BulkRow = { full_name: '', email: '', password: '', phone: '', roles: ['employee'], employment_type: 'monthly', nickname: '', track_attendance: true };

export function BulkCreate({ canEdit, roles }: Props) {
  const { activeBranch } = useAuth();
  const [rows, setRows] = useState<BulkRow[]>([{ ...emptyRow }]);
  const [results, setResults] = useState<ResultRow[] | null>(null);
  const [creating, setCreating] = useState(false);

  const addRow = () => setRows([...rows, { ...emptyRow }]);
  const removeRow = (idx: number) => setRows(rows.filter((_, i) => i !== idx));
  const [show, setShow] = useState<number | null>(null);
  const sheet = useSchedule(thisMonth());
  const sheetNames = sheet.data?.branches.flatMap((b) => b.people.map((p) => p.name)) ?? [];
  const updateRow = (idx: number, field: keyof BulkRow, value: string | string[] | boolean) => {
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

      const data: { results: ResultRow[] } = { results: [] };
      // a few people per request: the free Cloudflare plan limits the work one request may do
      for (let i = 0; i < validRows.length; i += 8) {
      const response = await fetch(
        `${SUPABASE_URL}/functions/v1/create-user`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`,
            'apikey': SUPABASE_ANON_KEY,
          },
          body: JSON.stringify({
            users: await Promise.all(validRows.slice(i, i + 8).map(async (r) => ({
              full_name: r.full_name,
              email: r.email,
              ...(ON_CLOUDFLARE ? { proof: await passwordProof(r.password) } : { password: r.password }),
              phone: r.phone,
              roles: r.roles,
              employment_type: r.employment_type,
              default_branch_id: activeBranch?.id ?? null,
            }))),
          }),
        },
      );

      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error ?? `เกิดข้อผิดพลาด (${response.status})`);
      }

      data.results.push(...((await response.json() as { results?: ResultRow[] }).results ?? []));
      }
      // The create-user function does not know these fields; set them on the new profiles by email.
      for (const r of validRows) {
        if (!data.results?.some((x) => x.email === r.email && x.success)) continue;
        if (r.nickname || !r.track_attendance) {
          await supabase.from('profiles').update({ nickname: r.nickname || null, track_attendance: r.track_attendance }).eq('email', r.email);
        }
      }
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
    return <div className="m-card grid place-items-center gap-2 p-10 text-center"><Lock className="text-[var(--brand)]" /><p className="font-bold text-[var(--ink)]">ไม่มีสิทธิ์สร้างผู้ใช้</p></div>;
  }

  const successCount = results?.filter((r) => r.success).length ?? 0;
  const failCount = results ? results.length - successCount : 0;
  const ready = rows.filter((r) => r.full_name && r.email && r.password).length;

  return (
    <div className="space-y-4">
      <div className="relative overflow-hidden rounded-[24px] p-5 text-white" style={{ background: 'var(--brand-grad)' }}>
        <div aria-hidden className="absolute inset-0 opacity-50" style={{ backgroundImage: 'radial-gradient(rgb(255 255 255/.22) 1.2px, transparent 1.3px)', backgroundSize: '10px 10px' }} />
        <motion.div aria-hidden className="absolute -right-6 -top-6 grid h-32 w-32 place-items-center rounded-[36px] bg-white/15" animate={{ rotate: [8, 20, 8] }} transition={{ duration: 8, repeat: Infinity }}><UserPlus size={48} /></motion.div>
        <div className="relative">
          <p className="flex items-center gap-1.5 text-sm font-semibold text-white/85"><Sparkles size={16} />สร้างบัญชีล่วงหน้า</p>
          <p className="mt-1 text-2xl font-extrabold">เพิ่มทีมทีละหลายคน</p>
          <p className="mt-1 text-sm text-white/85">กรอกชื่อ อีเมล รหัสผ่าน แล้วเลือกชื่อในตารางงานให้เลย พนักงานล็อกอินแล้วเห็นตารางของตัวเองทันที</p>
        </div>
      </div>

      <AnimatePresence initial={false}>
        {rows.map((row, idx) => (
          <motion.section key={idx} layout initial={{ opacity: 0, y: 16, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, x: -40 }} className="m-card p-4">
            <div className="mb-3 flex items-center gap-3">
              <Avatar name={row.nickname || row.full_name || String(idx + 1)} size={44} />
              <div className="min-w-0 flex-1">
                <p className="truncate font-bold text-[var(--ink)]">{row.full_name || `คนที่ ${idx + 1}`}</p>
                <p className="truncate text-xs text-[var(--ink-3)]">{row.email || 'ยังไม่ใส่อีเมล'}</p>
              </div>
              {rows.length > 1 && <button onClick={() => removeRow(idx)} aria-label="ลบแถวนี้" className="grid h-10 w-10 place-items-center rounded-full text-[var(--ink-3)] hover:bg-red-500/10 hover:text-[var(--danger)]"><Trash2 size={18} /></button>}
            </div>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              <input placeholder="ชื่อ-นามสกุล *" value={row.full_name} onChange={(e) => updateRow(idx, 'full_name', e.target.value)} className="input-field" />
              <input type="email" placeholder="อีเมล *" value={row.email} onChange={(e) => updateRow(idx, 'email', e.target.value)} className="input-field" />
              <label className="relative">
                <input type={show === idx ? 'text' : 'password'} placeholder="รหัสผ่าน *" value={row.password} onChange={(e) => updateRow(idx, 'password', e.target.value)} className="input-field pr-10" />
                <button type="button" onClick={() => setShow(show === idx ? null : idx)} aria-label="แสดงรหัสผ่าน" className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-[var(--ink-3)]">{show === idx ? <EyeOff size={16} /> : <Eye size={16} />}</button>
              </label>
              <input type="tel" placeholder="เบอร์โทร" value={row.phone} onChange={(e) => updateRow(idx, 'phone', e.target.value)} className="input-field" />
              <select value={row.nickname} onChange={(e) => updateRow(idx, 'nickname', e.target.value)} className="input-field">
                <option value="">ชื่อในตารางงาน (ชื่อเล่น)</option>
                {sheetNames.map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
              <div className="flex rounded-2xl bg-[var(--bg)] p-1 ring-1 ring-inset ring-[var(--line)]">
                {(['monthly', 'daily'] as const).map((t) => (
                  <button key={t} type="button" onClick={() => updateRow(idx, 'employment_type', t)} className={`flex-1 rounded-xl text-sm font-semibold transition ${row.employment_type === t ? 'bg-[var(--surface)] text-[var(--brand)] shadow' : 'text-[var(--ink-3)]'}`}>{t === 'monthly' ? 'ประจำ' : 'รายวัน'}</button>
                ))}
              </div>
              <button type="button" onClick={() => updateRow(idx, 'track_attendance', !row.track_attendance)}
                className={`rounded-2xl px-3 text-sm font-semibold ring-1 ring-inset transition sm:col-span-2 ${row.track_attendance ? 'bg-green-500/10 text-[var(--success)] ring-green-500/30' : 'text-[var(--ink-3)] ring-[var(--line)]'}`}>
                {row.track_attendance ? '✓ นับเข้าระบบเช็คอิน' : 'ไม่นับเช็คอิน (บัญชีร้าน/ทดสอบ)'}
              </button>
            </div>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {roles.map((r) => {
                const on = row.roles.includes(r.key);
                return (
                  <button key={r.id} type="button" onClick={() => updateRow(idx, 'roles', on ? row.roles.filter((k) => k !== r.key) : [...row.roles, r.key])}
                    className={`min-h-[34px] rounded-full px-3 text-xs font-bold transition ${on ? 'bg-[var(--brand)] text-white' : 'bg-[var(--bg)] text-[var(--ink-2)] ring-1 ring-inset ring-[var(--line)]'}`}>{r.name}</button>
                );
              })}
            </div>
          </motion.section>
        ))}
      </AnimatePresence>

      <div className="flex flex-wrap justify-between gap-2">
        <Button variant="secondary" onClick={addRow} leftIcon={<Plus size={16} />}>เพิ่มอีกคน</Button>
        <Button onClick={createAll} loading={creating} disabled={!ready} leftIcon={<UserPlus size={16} />}>สร้าง {ready} บัญชี</Button>
      </div>

      {results && (
        <motion.section initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="m-card p-4">
          <p className="mb-3 font-bold text-[var(--ink)]">ผลการสร้าง · <span className="text-[var(--success)]">{successCount} สำเร็จ</span>{failCount > 0 && <span className="text-[var(--danger)]"> · {failCount} ไม่สำเร็จ</span>}</p>
          <ul className="space-y-2">
            {results.map((r, i) => (
              <motion.li key={i} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.05 }}
                className={`flex items-center gap-3 rounded-2xl p-3 ${r.success ? 'bg-green-500/10' : 'bg-red-500/10'}`}>
                {r.success ? <CheckCircle size={18} className="text-[var(--success)]" /> : <XCircle size={18} className="text-[var(--danger)]" />}
                <span className="min-w-0 flex-1"><span className="block font-semibold text-[var(--ink)]">{r.full_name}</span><span className="text-xs text-[var(--ink-3)]">{r.email}</span></span>
                {!r.success && <span className="text-xs text-[var(--danger)]">{r.error}</span>}
              </motion.li>
            ))}
          </ul>
        </motion.section>
      )}
    </div>
  );
}
