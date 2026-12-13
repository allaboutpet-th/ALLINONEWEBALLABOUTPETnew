import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import { Download, Trash2, ChevronDown, ChevronLeft, ChevronRight, Loader2, Search, ShieldAlert, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { bangkokToday } from '@/lib/timezone';
import { NoAccess } from '@/components/NoAccess';
import { thDay } from '@/modules/ordercenter/book/model';

/**
 * ประวัติการใช้งาน: who did what and when. Written by the database itself on every insert / update / delete,
 * append-only, and readable only by the owner and admins (database rule — not just hidden here).
 */

interface Entry {
  id: string; created_at: string; actor_id: string | null; actor_name: string; table_name: string; record_id: string | null;
  action: 'insert' | 'update' | 'delete'; label: string; changes: Record<string, unknown> | null; old_value: Record<string, unknown> | null; new_value: Record<string, unknown> | null;
}
interface Person { id: string; full_name: string }

const PAGE = 200;
const TABLE_TH: Record<string, string> = {
  oc_daily_order_logs: 'บันทึกออเดอร์รายวัน', oc_problem_cases: 'เคสปัญหาออนไลน์', oc_warehouse_damages: 'ค่าเสียหายคลัง', oc_packing_results: 'แพ็คกระป๋อง',
  cs_chat_logs: 'บันทึกเวลาตอบแชท', cs_returns: 'คืนสินค้า', cs_claims: 'เคลม', cs_complaints: 'ร้องเรียน', cs_followups: 'ติดตามลูกค้า', cs_reviews: 'รีวิว', cs_pending_bills: 'บิลค้าง',
  routine_tasks: 'งานของฉัน (รายการงาน)', routine_checks: 'งานของฉัน (ติ๊กงาน)', tasks: 'งานของฉัน (เดิม)', company_sheets: 'ข้อมูลบริษัท',
  attendance: 'เวลาทำงาน/เช็คอิน', leave_requests: 'ใบลา', ot_requests: 'ขอ OT', shifts: 'กะงาน', shift_assignments: 'จัดกะ', holidays: 'วันหยุด', weekly_offs: 'วันหยุดประจำสัปดาห์',
  sales_records: 'ยอดขาย', sales_issues: 'ปัญหายอดขาย', sales_targets: 'เป้าขาย', returns: 'คืนสินค้า (ขาย)',
  products: 'สินค้า', product_variants: 'ตัวเลือกสินค้า', product_images: 'รูปสินค้า', stock_movements: 'ความเคลื่อนไหวสต๊อก', lots: 'ล็อตสินค้า',
  purchase_requests: 'ใบขอซื้อ', purchase_request_items: 'รายการขอซื้อ', purchase_orders: 'ใบสั่งซื้อ', purchase_order_items: 'รายการสั่งซื้อ', suppliers: 'ซัพพลายเออร์',
  online_orders: 'ออเดอร์ออนไลน์', online_order_items: 'รายการออเดอร์ออนไลน์', online_customers: 'ลูกค้าออนไลน์', customers: 'ลูกค้า',
  campaigns: 'แคมเปญ', content_plans: 'แผนคอนเทนต์', promotions: 'โปรโมชั่น', store_evaluations: 'ประเมินร้าน', evaluated_stores: 'ร้านที่ประเมิน', evaluation_criteria: 'เกณฑ์ประเมิน',
  salary_records: 'เงินเดือน', advances: 'เบิกล่วงหน้า', advance_installments: 'งวดเบิกล่วงหน้า', loans: 'เงินกู้', loan_installments: 'งวดเงินกู้',
  profiles: 'ผู้ใช้', user_roles: 'บทบาทผู้ใช้', user_branches: 'สาขาของผู้ใช้', roles: 'บทบาท', role_permissions: 'สิทธิ์บทบาท', branches: 'สาขา',
  oc_option_lists: 'รายการตัวเลือก', data_tables: 'ตารางข้อมูล', table_rows: 'แถวตารางข้อมูล', table_columns: 'คอลัมน์ตารางข้อมูล', app_settings: 'ตั้งค่าระบบ', platform_settings: 'ตั้งค่าแพลตฟอร์ม',
  partners: 'พาร์ทเนอร์', partner_bills: 'บิลพาร์ทเนอร์',
};
const ACTION: Record<Entry['action'], { label: string; cls: string }> = {
  insert: { label: 'เพิ่ม', cls: 'bg-emerald-100 text-emerald-800' },
  update: { label: 'แก้ไข', cls: 'bg-blue-100 text-blue-800' },
  delete: { label: 'ลบ', cls: 'bg-red-100 text-red-800' },
};
const tableName = (t: string) => TABLE_TH[t] ?? t;
const clock = (iso: string) => new Date(iso).toLocaleTimeString('th-TH', { timeZone: 'Asia/Bangkok', hour: '2-digit', minute: '2-digit', second: '2-digit' });
const short = (v: unknown) => { const s = typeof v === 'string' ? v : JSON.stringify(v); return s.length > 70 ? `${s.slice(0, 70)}…` : s || '(ว่าง)'; };
const addDays = (ymd: string, n: number) => { const d = new Date(`${ymd}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

const csvCell = (v: unknown) => { const t = v == null ? '' : typeof v === 'string' ? v : JSON.stringify(v); return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };

/** Download every log row older than `before` as a CSV (opens in Excel), in pages so big logs still work. */
async function exportBefore(before: string) {
  const out: Entry[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from('audit_logs')
      .select('id, created_at, actor_id, actor_name, table_name, record_id, action, label, changes, old_value, new_value')
      .lt('created_at', before).order('created_at', { ascending: true }).range(from, from + 999);
    if (error) throw new Error(error.message);
    out.push(...((data ?? []) as Entry[]));
    if ((data?.length ?? 0) < 1000) break;
  }
  const head = ['เวลา', 'ใคร', 'ทำอะไร', 'ที่ไหน', 'รายการ', 'รายละเอียด'];
  const lines = out.map((e) => [
    new Date(e.created_at).toLocaleString('sv-SE', { timeZone: 'Asia/Bangkok' }), e.actor_name, ACTION[e.action]?.label ?? e.action, tableName(e.table_name), e.label,
    e.action === 'update' ? e.changes : e.action === 'delete' ? e.old_value : e.new_value,
  ].map(csvCell).join(','));
  const blob = new Blob(['\uFEFF' + [head.join(','), ...lines].join('\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = `ประวัติการใช้งาน_ก่อน_${before.slice(0, 10)}.csv`; a.click();
  URL.revokeObjectURL(a.href);
  return out.length;
}

function Detail({ e }: { e: Entry }) {
  if (e.action === 'update' && e.changes) {
    return (
      <ul className="space-y-0.5">
        {Object.entries(e.changes).map(([k, v]) => (
          <li key={k}><b>{k}</b>: {Array.isArray(v) ? <><span className="text-red-700 line-through">{short(v[0])}</span> → <span className="text-emerald-700">{short(v[1])}</span></> : <span className="text-slate-500">เปลี่ยนแปลง (ข้อมูลยาว)</span>}</li>
        ))}
      </ul>
    );
  }
  const snap = e.action === 'delete' ? e.old_value : e.new_value;
  if (!snap) return <span className="text-slate-500">{e.action === 'delete' ? 'ลบรายการ (ข้อมูลยาวเกินกว่าจะเก็บสำเนา)' : 'เพิ่มรายการใหม่'}</span>;
  return (
    <ul className="space-y-0.5">
      {Object.entries(snap).filter(([, v]) => v !== null && v !== '' && !(Array.isArray(v) && !v.length)).slice(0, 14).map(([k, v]) => <li key={k}><b>{k}</b>: {short(v)}</li>)}
    </ul>
  );
}

export function ActivityLog() {
  const { hasRole } = useAuth();
  const isAdmin = hasRole(['owner', 'super_admin', 'admin']);
  const today = bangkokToday();
  const [day, setDay] = useState(today);
  const [all, setAll] = useState(false);
  const [who, setWho] = useState('');
  const [what, setWhat] = useState('');
  const [act, setAct] = useState('');
  const [q, setQ] = useState('');
  const [rows, setRows] = useState<Entry[]>([]);
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [open, setOpen] = useState('');
  const [people, setPeople] = useState<Person[]>([]);
  const [tick, setTick] = useState(0);
  const [tools, setTools] = useState(false);
  const [keep, setKeep] = useState(90);
  const [busy, setBusy] = useState('');
  const [note, setNote] = useState('');
  const cutoff = () => new Date(Date.now() - keep * 86400000).toISOString();
  const backup = async (andDelete: boolean) => {
    setBusy(andDelete ? 'del' : 'bak'); setNote('');
    try {
      const before = cutoff();
      const n = await exportBefore(before);
      if (!andDelete) { setNote(`ดาวน์โหลดแล้ว ${n.toLocaleString()} รายการ`); return; }
      if (n === 0) { setNote('ไม่มีรายการเก่ากว่านี้'); return; }
      if (!window.confirm(`ดาวน์โหลดไฟล์สำรอง ${n.toLocaleString()} รายการแล้ว\nลบรายการเก่ากว่า ${keep} วันออกจากระบบเลยไหม? (ลบแล้วกู้คืนไม่ได้ นอกจากจากไฟล์ที่เพิ่งโหลด)`)) { setNote('โหลดไฟล์แล้ว แต่ยังไม่ได้ลบ'); return; }
      const { data, error: err } = await supabase.rpc('purge_activity_log', { p_before: before });
      if (err) throw new Error(/purge_activity_log/.test(err.message) ? 'ยังไม่ได้รัน SQL ไฟล์ 20261213130000_activity_log_purge.sql' : err.message);
      setNote(`ลบแล้ว ${Number(data ?? 0).toLocaleString()} รายการ`); setTick((t) => t + 1);
    } catch (e) { setNote(`ไม่สำเร็จ: ${e instanceof Error ? (/failed to fetch/i.test(e.message) ? 'เชื่อมต่อฐานข้อมูลไม่ได้' : e.message) : e}`); }
    finally { setBusy(''); }
  };

  useEffect(() => { void supabase.from('profiles').select('id, full_name').order('full_name').then(({ data }) => setPeople((data ?? []) as Person[])); }, []);

  const query = useCallback((from: number) => {
    let qy = supabase.from('audit_logs')
      .select('id, created_at, actor_id, actor_name, table_name, record_id, action, label, changes, old_value, new_value')
      .order('created_at', { ascending: false }).range(from, from + PAGE - 1);
    if (!all) qy = qy.gte('created_at', `${day}T00:00:00+07:00`).lt('created_at', `${addDays(day, 1)}T00:00:00+07:00`);
    if (who) qy = qy.eq('actor_id', who);
    if (what) qy = qy.eq('table_name', what);
    if (act) qy = qy.eq('action', act);
    return qy;
  }, [day, all, who, what, act]);

  useEffect(() => {
    if (!isAdmin) return;
    let off = false;
    setLoading(true); setError('');
    void query(0).then(({ data, error: err }) => {
      if (off) return;
      if (err) setError(/failed to fetch/i.test(err.message) ? 'เชื่อมต่อฐานข้อมูลไม่ได้ ลองใหม่อีกครั้ง' : err.message);
      setRows((data ?? []) as Entry[]); setMore((data?.length ?? 0) === PAGE); setLoading(false);
    });
    return () => { off = true; };
  }, [query, isAdmin, tick]);

  const loadMore = async () => {
    const { data } = await query(rows.length);
    setRows((r) => [...r, ...((data ?? []) as Entry[])]); setMore((data?.length ?? 0) === PAGE);
  };

  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return t ? rows.filter((r) => `${r.label} ${r.actor_name} ${tableName(r.table_name)}`.toLowerCase().includes(t)) : rows;
  }, [rows, q]);
  const tables = useMemo(() => [...new Set([...Object.keys(TABLE_TH), ...rows.map((r) => r.table_name)])].sort((a, b) => tableName(a).localeCompare(tableName(b), 'th')), [rows]);

  if (!isAdmin) return <NoAccess moduleName="ประวัติการใช้งาน" />;
  const sel = 'h-9 rounded-lg border-0 bg-white px-2 text-sm font-semibold ring-1 ring-slate-300 dark:bg-slate-900 dark:ring-slate-600';

  return (
    <div className="space-y-3">
      <div>
        <p className="text-sm text-[var(--ink-3)]">บริหาร ตั้งค่า</p>
        <h2 className="text-[26px] font-extrabold leading-tight text-[var(--ink)] sm:text-[32px]">ประวัติการใช้งาน</h2>
        <p className="mt-0.5 flex items-center gap-1.5 text-sm text-[var(--ink-3)]"><ShieldAlert size={14} />ใครทำอะไรเมื่อไหร่ · เห็นเฉพาะเจ้าของและแอดมิน · แก้หรือลบประวัติไม่ได้</p>
      </div>

      <div className="flex min-h-[480px] flex-col overflow-hidden rounded-xl bg-white ring-1 ring-slate-300 dark:bg-slate-900 dark:ring-slate-700">
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-slate-800">
          <div className="flex items-center gap-1">
            <button aria-label="วันก่อนหน้า" disabled={all} onClick={() => setDay(addDays(day, -1))} className="grid h-9 w-9 place-items-center rounded-lg ring-1 ring-slate-300 disabled:opacity-40"><ChevronLeft size={16} /></button>
            <input type="date" value={day} max={today} disabled={all} onChange={(e) => e.target.value && setDay(e.target.value)} className={`${sel} w-[150px] disabled:opacity-40`} />
            <button aria-label="วันถัดไป" disabled={all || day >= today} onClick={() => setDay(addDays(day, 1))} className="grid h-9 w-9 place-items-center rounded-lg ring-1 ring-slate-300 disabled:opacity-40"><ChevronRight size={16} /></button>
            {!all && day !== today && <button onClick={() => setDay(today)} className="h-9 rounded-lg bg-[var(--brand)] px-3 text-sm font-bold text-white">วันนี้</button>}
            <label className="ml-1 flex items-center gap-1.5 text-sm font-semibold"><input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} className="h-4 w-4 accent-emerald-700" />ทุกวัน</label>
          </div>
          <select aria-label="ใคร" value={who} onChange={(e) => setWho(e.target.value)} className={sel}><option value="">ทุกคน</option>{people.map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}</select>
          <select aria-label="ที่ไหน" value={what} onChange={(e) => setWhat(e.target.value)} className={`${sel} max-w-[190px]`}><option value="">ทุกส่วนของระบบ</option>{tables.map((t) => <option key={t} value={t}>{tableName(t)}</option>)}</select>
          <select aria-label="ทำอะไร" value={act} onChange={(e) => setAct(e.target.value)} className={sel}><option value="">ทุกการกระทำ</option><option value="insert">เพิ่ม</option><option value="update">แก้ไข</option><option value="delete">ลบ</option></select>
          <button onClick={() => setTools((v) => !v)} className="flex h-9 items-center gap-1.5 rounded-lg bg-white px-3 text-sm font-bold ring-1 ring-slate-300 dark:bg-slate-900"><Download size={15} />สำรอง / ล้างของเก่า</button>
          <label className="flex h-9 min-w-[140px] flex-1 items-center gap-2 rounded-lg bg-white px-3 ring-1 ring-slate-300 dark:bg-slate-900 dark:ring-slate-600">
            <Search size={15} className="text-slate-400" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหาชื่อรายการ" className="min-w-0 flex-1 bg-transparent text-sm outline-none" />
            {q && <button aria-label="ล้าง" onClick={() => setQ('')}><X size={14} className="text-slate-400" /></button>}
          </label>
        </div>

        {tools && (
          <div className="flex flex-wrap items-center gap-2 border-b border-amber-200 bg-amber-50 px-3 py-2 text-sm dark:bg-slate-800">
            <span className="font-semibold">รายการที่เก่ากว่า</span>
            <select value={keep} onChange={(e) => setKeep(Number(e.target.value))} className={sel}>{[30, 60, 90, 180, 365].map((d) => <option key={d} value={d}>{d} วัน</option>)}</select>
            <button disabled={!!busy} onClick={() => void backup(false)} className="flex h-9 items-center gap-1.5 rounded-lg bg-white px-3 font-bold ring-1 ring-slate-300 disabled:opacity-50">{busy === 'bak' ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}โหลดไฟล์สำรอง (Excel)</button>
            <button disabled={!!busy} onClick={() => void backup(true)} className="flex h-9 items-center gap-1.5 rounded-lg bg-red-600 px-3 font-bold text-white disabled:opacity-50">{busy === 'del' ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}โหลดไฟล์สำรองแล้วลบ</button>
            {note && <span className="font-semibold text-slate-700">{note}</span>}
          </div>
        )}
        <div className="min-h-0 flex-1 overflow-auto">
          {error && <p className="m-3 rounded-lg bg-red-50 px-3 py-2 text-sm font-semibold text-red-700">{error}</p>}
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-20 text-[var(--ink-3)]"><Loader2 className="animate-spin" size={18} />กำลังโหลด…</div>
          ) : shown.length === 0 ? (
            <p className="px-4 py-16 text-center text-slate-500">{rows.length ? `ไม่พบ "${q}"` : 'ไม่มีการใช้งานในช่วงนี้'}<br /><span className="text-xs">ถ้ายังไม่เคยมีประวัติเลย ให้แอดมินรัน SQL ไฟล์ 20261213120000_open_access_activity_log.sql หนึ่งครั้ง</span></p>
          ) : (
            <table className="w-full border-separate border-spacing-0 text-[13px]">
              <thead className="sticky top-0 z-10 bg-[#D9EAD3] text-left text-xs font-black">
                <tr>{['เวลา', 'ใคร', 'ทำอะไร', 'ที่ไหน', 'รายการ', ''].map((h, i) => <th key={i} className="border-b border-r border-slate-300 px-2 py-1.5">{h}</th>)}</tr>
              </thead>
              <tbody>
                {shown.map((e, i) => {
                  const on = open === e.id, newDay = all && (i === 0 || shown[i - 1].created_at.slice(0, 10) !== e.created_at.slice(0, 10));
                  return (
                    <Fragment key={e.id}>
                      {newDay && <tr key={`d${e.id}`}><td colSpan={6} className="border-b border-slate-300 bg-[#93C47D] px-2 py-1 text-sm font-black">{thDay(new Date(e.created_at).toLocaleDateString('sv-SE', { timeZone: 'Asia/Bangkok' }))}</td></tr>}
                      <tr key={e.id} onClick={() => setOpen(on ? '' : e.id)} className="cursor-pointer align-top hover:bg-slate-50 dark:hover:bg-slate-800">
                        <td className="whitespace-nowrap border-b border-r border-slate-200 px-2 py-1.5 tabular-nums">{clock(e.created_at)}</td>
                        <td className="whitespace-nowrap border-b border-r border-slate-200 px-2 py-1.5 font-semibold">{e.actor_name || 'ไม่ทราบ'}</td>
                        <td className="border-b border-r border-slate-200 px-2 py-1.5"><span className={`rounded px-1.5 py-0.5 text-xs font-bold ${ACTION[e.action].cls}`}>{ACTION[e.action].label}</span></td>
                        <td className="border-b border-r border-slate-200 px-2 py-1.5">{tableName(e.table_name)}</td>
                        <td className="max-w-[320px] truncate border-b border-r border-slate-200 px-2 py-1.5">{e.label || <span className="text-slate-400">—</span>}</td>
                        <td className="border-b border-slate-200 px-1"><ChevronDown size={15} className={`text-slate-400 transition ${on ? 'rotate-180' : ''}`} /></td>
                      </tr>
                      {on && <tr key={`x${e.id}`}><td colSpan={6} className="border-b border-slate-300 bg-slate-50 px-3 py-2 text-[12px] leading-relaxed dark:bg-slate-800"><Detail e={e} /></td></tr>}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          )}
          {more && !loading && <div className="p-3 text-center"><button onClick={() => void loadMore()} className="rounded-lg px-4 py-2 text-sm font-bold ring-1 ring-slate-300">โหลดเพิ่ม</button></div>}
        </div>
      </div>
    </div>
  );
}
