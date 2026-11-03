import { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Plus, Search, X, Copy, Check, CalendarDays, Trash2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { Button, Modal } from '@/components/ui';
import { LEGEND_COLORS } from '../types';
import { SheetSync } from './SheetSync';

/** Shared screen for the order-center record tabs: readable cards (no clipped text), filters, edit sheet, Google Sheet sync. */

type Rec = Record<string, string | number | null> & { id: string };

export interface FieldDef { key: string; label: string; type?: 'text' | 'textarea' | 'number' | 'date' | 'color'; options?: string[]; wide?: boolean }

export interface RecordsConfig {
  table: string;
  sheetTab: string;
  noun: string;
  dateKey: string;
  titleKey: string;
  subKey?: string;
  bodyKey?: string;
  metaKeys: string[];
  tagKeys: string[];
  statusKey: string;
  amountKey?: string;
  colorKey?: string;
  fields: FieldDef[];
  defaults: Record<string, string | number>;
  parse: (rows: string[][]) => Record<string, string | number>[];
  keyOf: (r: Record<string, string | number>) => string;
}

const COLOR_HEX: Record<string, string> = { แดง: '#EF4444', ชมพู: '#EC4899', ม่วง: '#8B5CF6', ส้ม: '#F97316', เหลือง: '#F59E0B', เทา: '#94A3B8', ฟ้า: '#0EA5E9' };

export function statusTone(s: string): 'ok' | 'bad' | 'wait' | 'none' {
  if (/ยังไม่|ไม่ตอบ|ไม่ครบ|ไม่สำเร็จ/.test(s)) return 'bad';
  if (/ปิดเคส|จ่ายแล้ว|ตอบแล้ว|สำเร็จ|ครบ|เรียบร้อย/.test(s)) return 'ok';
  if (/รอ|กำลัง|ตรวจสอบ/.test(s)) return 'wait';
  return 'none';
}
const TONE = {
  ok: 'bg-green-500/10 text-[var(--success)]',
  bad: 'bg-red-500/10 text-[var(--danger)]',
  wait: 'bg-amber-500/15 text-amber-700 dark:text-amber-400',
  none: 'bg-[var(--bg)] text-[var(--ink-2)]',
};
const splitStatus = (s: string) => s.split(/,\s*/).map((x) => x.trim()).filter(Boolean);
const baht = (n: number) => `฿${n.toLocaleString('th-TH', { maximumFractionDigits: 2 })}`;
const thDate = (d: string) => (d ? new Date(`${d}T12:00:00+07:00`).toLocaleDateString('th-TH', { timeZone: 'Asia/Bangkok', day: 'numeric', month: 'short', year: '2-digit' }) : '–');

export function RecordsView({ cfg }: { cfg: RecordsConfig }) {
  const { activeBranch, user } = useAuth();
  const [rows, setRows] = useState<Rec[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [month, setMonth] = useState('');
  const [limit, setLimit] = useState(30);
  const [editing, setEditing] = useState<Rec | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const { data } = await supabase.from(cfg.table).select('*').order(cfg.dateKey, { ascending: false }).order('created_at', { ascending: false });
    setRows((data ?? []) as Rec[]);
    setLoading(false);
  }, [cfg.table, cfg.dateKey]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => setLimit(30), [q, status, month]);

  const statusCounts = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of rows) for (const s of splitStatus(String(r[cfg.statusKey] ?? ''))) m.set(s, (m.get(s) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
  }, [rows, cfg.statusKey]);

  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return rows.filter((r) => {
      if (month && !String(r[cfg.dateKey] ?? '').startsWith(month)) return false;
      if (status && !splitStatus(String(r[cfg.statusKey] ?? '')).includes(status)) return false;
      if (s && !cfg.fields.some((f) => String(r[f.key] ?? '').toLowerCase().includes(s))) return false;
      return true;
    });
  }, [rows, q, status, month, cfg]);

  const total = cfg.amountKey ? shown.reduce((t, r) => t + Number(r[cfg.amountKey!] || 0), 0) : 0;

  const add = async () => {
    const { data, error } = await supabase.from(cfg.table)
      .insert({ ...cfg.defaults, [cfg.dateKey]: new Date().toISOString().slice(0, 10), branch_id: activeBranch?.id ?? null, created_by: user?.id ?? null })
      .select().single();
    if (!error && data) { setRows((p) => [data as Rec, ...p]); setEditing(data as Rec); }
  };

  return (
    <div className="space-y-4">
      <SheetSync table={cfg.table} tab={cfg.sheetTab} parse={cfg.parse} keyOf={cfg.keyOf} onDone={load} />

      {/* Toolbar */}
      <div className="m-card space-y-3 p-3 sm:p-4">
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex min-h-[46px] min-w-[12rem] flex-1 items-center gap-2 rounded-full bg-[var(--bg)] px-4">
            <Search size={17} className="text-[var(--ink-3)]" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`ค้นหา${cfg.noun}… รหัส ร้าน สินค้า รายละเอียด`} aria-label="ค้นหา" className="min-w-0 flex-1 bg-transparent text-sm text-[var(--ink)] outline-none" />
            {q && <button onClick={() => setQ('')} aria-label="ล้างคำค้นหา"><X size={16} /></button>}
          </label>
          <label className="flex min-h-[46px] items-center gap-2 rounded-full bg-[var(--bg)] px-4 text-sm text-[var(--ink-2)]">
            <CalendarDays size={16} />
            <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} aria-label="เลือกเดือน" className="num bg-transparent outline-none" />
            {month && <button onClick={() => setMonth('')} aria-label="ทุกเดือน"><X size={15} /></button>}
          </label>
          <Button onClick={add} leftIcon={<Plus className="h-4 w-4" />}>เพิ่ม{cfg.noun}</Button>
        </div>
        {statusCounts.length > 0 && (
          <div className="no-scrollbar -mx-3 flex gap-2 overflow-x-auto px-3 sm:mx-0 sm:flex-wrap sm:px-0">
            {[['', rows.length] as [string, number], ...statusCounts].map(([s, n]) => {
              const on = status === s;
              return (
                <button key={s || 'all'} onClick={() => setStatus(s)} aria-pressed={on}
                  className={`relative inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-full px-3.5 text-sm font-semibold transition ${on ? 'text-white' : 'text-[var(--ink-2)] shadow-[inset_0_0_0_1px_var(--line)] hover:text-[var(--ink)]'}`}>
                  {on && <motion.span layoutId={`rec-status-${cfg.table}`} className="absolute inset-0 rounded-full bg-[var(--brand)]" transition={{ type: 'spring', stiffness: 500, damping: 38 }} />}
                  <span className="relative">{s || 'ทั้งหมด'}</span>
                  <span className={`num relative rounded-full px-1.5 text-xs ${on ? 'bg-white/25' : 'bg-[var(--bg)]'}`}>{n}</span>
                </button>
              );
            })}
          </div>
        )}
        <p className="text-sm text-[var(--ink-3)]">
          แสดง <span className="num font-bold text-[var(--ink)]">{shown.length}</span> รายการ
          {cfg.amountKey && <> · ค่าเสียหายรวม <span className="num font-bold text-[var(--danger)]">{baht(total)}</span></>}
        </p>
      </div>

      {loading ? (
        <div className="grid gap-3 xl:grid-cols-2">{[0, 1, 2, 3].map((i) => <div key={i} className="m-card h-40 animate-pulse" />)}</div>
      ) : shown.length === 0 ? (
        <div className="m-card px-6 py-14 text-center">
          <p className="text-lg font-semibold text-[var(--ink)]">{rows.length ? 'ไม่พบรายการที่ตรงกัน' : `ยังไม่มี${cfg.noun}`}</p>
          <p className="mt-1 text-sm text-[var(--ink-3)]">{rows.length ? 'ลองเปลี่ยนคำค้นหา เดือน หรือสถานะ' : 'กด "ซิงก์จาก Sheet" ด้านบนเพื่อดึงข้อมูลเดิมเข้ามา'}</p>
        </div>
      ) : (
        <>
          <div className="grid items-start gap-3 xl:grid-cols-2">
            <AnimatePresence initial={false}>
              {shown.slice(0, limit).map((r, i) => <RecordCard key={r.id} r={r} cfg={cfg} i={i} onOpen={() => setEditing(r)} />)}
            </AnimatePresence>
          </div>
          {shown.length > limit && (
            <div className="text-center">
              <button onClick={() => setLimit((l) => l + 30)} className="min-h-[44px] rounded-full px-6 text-sm font-bold text-[var(--brand)] shadow-[inset_0_0_0_1.5px_var(--brand)]">
                แสดงเพิ่ม ({shown.length - limit} รายการ)
              </button>
            </div>
          )}
        </>
      )}

      {editing && (
        <Editor cfg={cfg} rec={editing} onClose={() => setEditing(null)}
          onSaved={(r) => { setRows((p) => p.map((x) => (x.id === r.id ? r : x))); setEditing(null); }}
          onDeleted={(id) => { setRows((p) => p.filter((x) => x.id !== id)); setEditing(null); }} />
      )}
    </div>
  );
}

function RecordCard({ r, cfg, i, onOpen }: { r: Rec; cfg: RecordsConfig; i: number; onOpen: () => void }) {
  const [copied, setCopied] = useState(false);
  const color = cfg.colorKey ? COLOR_HEX[String(r[cfg.colorKey] ?? '')] : undefined;
  const sub = cfg.subKey ? String(r[cfg.subKey] ?? '') : '';
  const amount = cfg.amountKey ? Number(r[cfg.amountKey] || 0) : 0;
  const statuses = splitStatus(String(r[cfg.statusKey] ?? ''));
  return (
    <motion.article layout initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.97 }}
      transition={{ delay: Math.min(i, 8) * 0.03, duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
      whileHover={{ y: -3 }}
      className="m-card group relative cursor-pointer overflow-hidden p-4 pl-5 transition-shadow hover:shadow-[0_14px_34px_rgba(17,24,39,.10)]"
      onClick={onOpen} role="button" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && onOpen()}>
      <span className="absolute inset-y-0 left-0 w-1.5" style={{ background: color ?? 'var(--brand)' }} aria-hidden />
      <div className="flex flex-wrap items-center gap-1.5 text-xs">
        <span className="num rounded-full bg-[var(--brand-50)] px-2.5 py-1 font-bold text-[var(--brand)]">{thDate(String(r[cfg.dateKey] ?? ''))}</span>
        {cfg.metaKeys.map((k) => r[k] ? <span key={k} className="rounded-full bg-[var(--bg)] px-2.5 py-1 font-medium text-[var(--ink-2)]">{String(r[k])}</span> : null)}
        {amount > 0 && <span className="num ml-auto rounded-full bg-red-500/10 px-2.5 py-1 font-bold text-[var(--danger)]">{baht(amount)}</span>}
      </div>
      <h4 className="mt-2.5 whitespace-pre-wrap break-words text-[15px] font-bold leading-snug text-[var(--ink)]">{String(r[cfg.titleKey] || '— ยังไม่ระบุ —')}</h4>
      {sub && (
        <button onClick={(e) => { e.stopPropagation(); void navigator.clipboard?.writeText(sub); setCopied(true); setTimeout(() => setCopied(false), 1200); }}
          className="num mt-1 inline-flex items-center gap-1.5 rounded-lg px-1 text-sm text-[var(--ink-2)] hover:bg-[var(--bg)]" title="คัดลอก">
          {sub} {copied ? <Check size={13} className="text-[var(--success)]" /> : <Copy size={13} className="opacity-50" />}
        </button>
      )}
      {cfg.bodyKey && r[cfg.bodyKey] && <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-relaxed text-[var(--ink-2)]">{String(r[cfg.bodyKey])}</p>}
      {(cfg.tagKeys.some((k) => r[k]) || statuses.length > 0) && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {cfg.tagKeys.map((k) => r[k] ? (
            <span key={k} className="rounded-lg px-2.5 py-1 text-xs font-semibold" style={k === 'request_type' && color ? { background: `${color}1F`, color } : { background: 'var(--bg)', color: 'var(--ink-2)' }}>
              {String(r[k])}
            </span>
          ) : null)}
          {statuses.map((s) => <span key={s} className={`rounded-lg px-2.5 py-1 text-xs font-bold ${TONE[statusTone(s)]}`}>{s}</span>)}
        </div>
      )}
    </motion.article>
  );
}

function Editor({ cfg, rec, onClose, onSaved, onDeleted }: { cfg: RecordsConfig; rec: Rec; onClose: () => void; onSaved: (r: Rec) => void; onDeleted: (id: string) => void }) {
  const [form, setForm] = useState<Rec>(rec);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const set = (k: string, v: string | number) => setForm((f) => ({ ...f, [k]: v }));

  const save = async () => {
    setBusy(true); setErr('');
    const patch = Object.fromEntries(cfg.fields.map((f) => [f.key, f.type === 'number' ? Number(form[f.key] || 0) : form[f.key] ?? '']));
    const { data, error } = await supabase.from(cfg.table).update(patch).eq('id', rec.id).select().maybeSingle();
    setBusy(false);
    if (error || !data) return setErr(error?.message ?? 'บันทึกไม่ได้ (แก้ได้เฉพาะรายการที่ตัวเองสร้าง)');
    onSaved(data as Rec);
  };
  const remove = async () => {
    if (!confirm(`ลบ${cfg.noun}นี้?`)) return;
    const { data, error } = await supabase.from(cfg.table).delete().eq('id', rec.id).select('id');
    if (error || !data?.length) return setErr(error?.message ?? 'ลบไม่ได้ (ลบได้เฉพาะรายการที่ตัวเองสร้าง)');
    onDeleted(rec.id);
  };

  return (
    <Modal open onClose={onClose} title={`แก้ไข${cfg.noun}`} subtitle={String(rec[cfg.subKey ?? cfg.titleKey] ?? '')} size="lg"
      footer={<>
        <button onClick={remove} className="mr-auto inline-flex min-h-[44px] items-center gap-1.5 rounded-full px-3 text-sm font-semibold text-[var(--danger)] hover:bg-red-500/10"><Trash2 size={16} /> ลบ</button>
        <Button variant="tertiary" onClick={onClose}>ยกเลิก</Button>
        <Button onClick={save} loading={busy}>บันทึก</Button>
      </>}>
      <div className="grid gap-3 sm:grid-cols-2">
        {cfg.fields.map((f) => {
          const v = form[f.key] ?? '';
          const id = `f-${f.key}`;
          return (
            <label key={f.key} htmlFor={id} className={f.wide || f.type === 'textarea' ? 'sm:col-span-2' : ''}>
              <span className="mb-1 block text-sm font-medium text-[var(--ink-2)]">{f.label}</span>
              {f.type === 'textarea' ? (
                <textarea id={id} rows={3} value={String(v)} onChange={(e) => set(f.key, e.target.value)} className="m-input !min-h-[88px] resize-y py-2" />
              ) : f.type === 'color' ? (
                <div className="flex flex-wrap gap-2">
                  {Object.keys(LEGEND_COLORS).map((c) => (
                    <button key={c} type="button" onClick={() => set(f.key, c)} aria-pressed={v === c}
                      className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-full px-3 text-sm font-semibold ${v === c ? 'ring-2 ring-[var(--ink)]' : ''}`}
                      style={{ background: `${COLOR_HEX[c]}22`, color: COLOR_HEX[c] }}>
                      <span className="h-3 w-3 rounded-full" style={{ background: COLOR_HEX[c] }} /> {c}
                    </button>
                  ))}
                </div>
              ) : (
                <>
                  <input id={id} type={f.type ?? 'text'} value={String(v)} list={f.options?.length ? `${id}-list` : undefined}
                    onChange={(e) => set(f.key, e.target.value)} className="m-input" />
                  {f.options?.length ? <datalist id={`${id}-list`}>{f.options.map((o) => <option key={o} value={o} />)}</datalist> : null}
                </>
              )}
            </label>
          );
        })}
      </div>
      {err && <p className="mt-3 text-sm text-[var(--danger)]">{err}</p>}
    </Modal>
  );
}
