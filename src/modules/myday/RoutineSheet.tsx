import { useCallback, useEffect, useMemo, useState } from 'react';
import { FullscreenButton } from '@/modules/ordercenter/book/FullscreenButton';
import { Check, ChevronLeft, ChevronRight, Loader2, Pencil, Plus, Trash2, TriangleAlert, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { bangkokToday } from '@/lib/timezone';
import { NoAccess } from '@/components/NoAccess';
import { addMonth, dayList, daysIn, monthName, thDay, TH_MONTH_LONG } from '@/modules/ordercenter/book/model';

/**
 * ตารางงานประจำ: one shared sheet. Rows are tasks (daily / weekly / monthly / one-off), columns are the days of the month.
 * Leaders add and edit tasks; everyone ticks their own — the tick stamps who and when.
 */

type Freq = 'daily' | 'weekly' | 'monthly' | 'once' | 'singleMonth';
type Pri = 'urgent' | 'normal' | 'low';
interface Task {
  id: string; title: string; group_name: string; freq: Freq; weekdays: number[]; month_day: number | null; month_days?: number[] | null; due_date: string | null;
  start_date: string; assignee_id: string | null; created_by?: string | null; priority: Pri; note: string; position: number; is_active: boolean;
}
interface Check { task_id: string; check_date: string; done_by: string | null; done_by_name: string; done_at: string }
interface Person { id: string; full_name: string }
type Draft = Omit<Task, 'id' | 'position' | 'is_active'> & { id?: string };

const WD = ['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'];
const FREQ: Record<Freq, string> = { daily: 'ทุกวัน', weekly: 'ทุกสัปดาห์', monthly: 'ทุกเดือน', singleMonth: 'เฉพาะเดือน', once: 'ครั้งเดียว' };
const PRI: Record<Pri, { label: string; dot: string }> = { urgent: { label: 'ด่วน', dot: '#E5383B' }, normal: { label: 'ปกติ', dot: '#94A3B8' }, low: { label: 'ไม่ด่วน', dot: '#CBD5E1' } };
const HEADS = ['#B6D7A8', '#9FC5E8', '#FFE599', '#F4B6B6', '#D5A6BD', '#B4A7D6', '#A2C4C9'];
const ROWS = ['#D9EAD3', '#CFE2F3', '#FFF2CC', '#F4CCCC', '#EAD1DC', '#D9D2E9', '#D0E0E3'];
const SQL_HINT = 'ให้แอดมินรัน SQL ไฟล์ 20261213100000_routine_sheet.sql หนึ่งครั้ง';
const wday = (d: string) => new Date(`${d}T12:00:00Z`).getUTCDay();
const time = (iso: string) => new Date(iso).toLocaleTimeString('th-TH', { timeZone: 'Asia/Bangkok', hour: '2-digit', minute: '2-digit' });
/** Note text with web addresses made clickable. */
const Note = ({ text, className = '' }: { text: string; className?: string }) => (
  <p className={`whitespace-pre-wrap break-words ${className}`}>
    {text.split(/(https?:\/\/\S+)/g).map((part, i) => (/^https?:\/\//.test(part)
      ? <a key={i} href={part} target="_blank" rel="noopener noreferrer" className="font-semibold text-blue-600 underline">{part}</a>
      : part))}
  </p>
);
const firstName = (n: string) => n.trim().split(/\s+/)[0] || n;

/** Does the task fall on this day? */
function applies(t: Task, d: string): boolean {
  if (!t.is_active) return false;
  if (t.freq === 'singleMonth') return t.due_date?.slice(0, 7) === d.slice(0, 7) && !!t.month_days?.includes(Number(d.slice(8)));
  if (t.freq === 'once') return t.due_date === d;
  if (d < t.start_date) return false;
  if (t.freq === 'daily') return true;
  if (t.freq === 'weekly') return t.weekdays.includes(wday(d));
  const day = Number(d.slice(8)), last = daysIn(d.slice(0, 7));
  return monthDays(t).some((x) => day === Math.min(x, last));
}
/** the days of the month a monthly task falls on (older tasks have one day in month_day) */
const monthDays = (t: Pick<Task, 'month_day' | 'month_days'>) => (t.month_days?.length ? t.month_days : [t.month_day ?? 1]);
/** 1,2,3,4,5,6,7,15 → "1-7, 15" */
function dayRanges(ds: number[]): string {
  const s = [...new Set(ds)].sort((a, b) => a - b), out: string[] = [];
  for (let i = 0; i < s.length; i++) {
    let j = i;
    while (j + 1 < s.length && s[j + 1] === s[j] + 1) j++;
    out.push(j - i >= 2 ? `${s[i]}-${s[j]}` : j > i ? `${s[i]}, ${s[j]}` : `${s[i]}`);
    i = j;
  }
  return out.join(', ');
}

const BLANK = (today: string, me: string | null = null): Draft => ({ title: '', group_name: '', freq: 'daily', weekdays: [], month_day: null, month_days: [], due_date: today, start_date: today, assignee_id: me, priority: 'normal', note: '' });

export function RoutineSheet() {
  const { user, profile, access, hasRole } = useAuth();
  const today = bangkokToday();
  // Only owner and super admin see / change other people's work (and who was given what). Everyone else, admins included,
  // sees and edits only their own tasks and the ones for everybody; the database enforces the same (20261224100000_routine_privacy.sql).
  const senior = hasRole(['owner', 'super_admin']);
  const canManage = senior || access.my_day === 'full' || hasRole(['admin', 'manager']);
  const canEdit = (t: Task) => senior || (canManage && t.assignee_id === user?.id);
  const [ym, setYm] = useState(today.slice(0, 7));
  const [view, setView] = useState<'day' | 'month'>(() => (typeof window !== 'undefined' && window.innerWidth < 640 ? 'day' : 'month'));
  const [day, setDay] = useState(today);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [checks, setChecks] = useState<Check[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  const [who, setWho] = useState<'all' | 'mine' | string>('mine');
  const [loading, setLoading] = useState(true);
  const [missing, setMissing] = useState(false);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const days = useMemo(() => dayList(ym), [ym]);

  const fail = useCallback((m: string) => {
    const gone = /routine_|does not exist|schema cache/i.test(m);
    if (gone) setMissing(true);
    setMsg({ kind: 'err', text: gone ? SQL_HINT : /failed to fetch|networkerror|load failed/i.test(m) ? 'เชื่อมต่อฐานข้อมูลไม่ได้ — ตรวจอินเทอร์เน็ตแล้วลองใหม่' : /row-level/i.test(m) ? 'บัญชีนี้ไม่มีสิทธิ์ทำรายการนี้' : m });
  }, []);

  const loadTasks = useCallback(async () => {
    const { data, error } = await supabase.from('routine_tasks').select('*').eq('is_active', true).order('position').order('created_at');
    if (error) fail(error.message);
    // Store a single-month schedule as a one-off with the first due date and all selected days.
    setTasks(((data ?? []) as Task[]).map((t): Task =>
      t.freq === 'once' && t.month_days?.length ? { ...t, freq: 'singleMonth' } : t));
  }, [fail]);
  const loadChecks = useCallback(async () => {
    const { data, error } = await supabase.from('routine_checks').select('task_id, check_date, done_by, done_by_name, done_at').gte('check_date', days[0]).lte('check_date', days[days.length - 1]);
    if (error) fail(error.message); else setChecks((data ?? []) as Check[]);
  }, [days, fail]);
  useEffect(() => { void (async () => { setLoading(true); setMsg((m) => (m?.kind === 'err' ? null : m)); await Promise.all([loadTasks(), loadChecks()]); setLoading(false); })(); }, [loadTasks, loadChecks]);
  useEffect(() => { // pick up other people's ticks when coming back to the tab
    const on = () => { if (document.visibilityState === 'visible') void loadChecks(); };
    document.addEventListener('visibilitychange', on);
    return () => document.removeEventListener('visibilitychange', on);
  }, [loadChecks]);
  useEffect(() => {
    void supabase.from('profiles').select('id, full_name').eq('status', 'active').order('full_name').then(({ data }) => setPeople((data ?? []) as Person[]));
  }, []);

  const nameOf = useCallback((id: string | null) => people.find((p) => p.id === id)?.full_name ?? '', [people]);
  const done = useMemo(() => new Map(checks.map((c) => [`${c.task_id}|${c.check_date}`, c])), [checks]);

  const visible = useMemo(() => tasks.filter((t) => {
    const mine = t.assignee_id === user?.id || !t.assignee_id;
    if (!senior) return mine;
    return who === 'all' || (who === 'mine' ? mine : t.assignee_id === who);
  }), [tasks, who, user?.id, senior]);
  const groups = useMemo(() => {
    // "everyone" view: one block per person (then per category) so nobody's tasks mix with another's
    const split = senior && who === 'all';
    const owners = split ? [...new Set(visible.map((t) => t.assignee_id ?? ''))].sort((a, b) => (a ? nameOf(a) : '').localeCompare(b ? nameOf(b) : '', 'th')) : [''];
    const out: { name: string; items: Task[]; ci: number }[] = [];
    for (const t of visible) {
      if (t.freq === 'singleMonth' && t.due_date?.slice(0, 7) !== ym) continue;
      const ow = split ? (t.assignee_id ?? '') : '';
      const label = split ? `${ow ? nameOf(ow) || 'พนักงาน' : 'ทุกคน'} · ${t.group_name || 'ทั่วไป'}` : t.group_name;
      const g = out.find((x) => x.name === label);
      if (g) g.items.push(t); else out.push({ name: label, items: [t], ci: owners.indexOf(ow) });
    }
    if (split) out.sort((a, b) => a.ci - b.ci);
    return out;
  }, [visible, ym, senior, who, nameOf]);
  const assignTag = (t: Task) => (t.assignee_id && t.created_by && t.created_by !== t.assignee_id ? `สั่งโดย ${firstName(nameOf(t.created_by)) || 'หัวหน้า'}` : '');

  const canTick = (t: Task, d: string) => d <= today && (senior || !t.assignee_id || t.assignee_id === user?.id);
  const toggle = async (t: Task, d: string) => {
    const key = `${t.id}|${d}`, was = done.get(key);
    if (was && !senior && was.done_by !== user?.id) return;
    if (was) {
      setChecks((c) => c.filter((x) => !(x.task_id === t.id && x.check_date === d)));
      const { error } = await supabase.from('routine_checks').delete().eq('task_id', t.id).eq('check_date', d);
      if (error) { setChecks((c) => [...c, was]); fail(error.message); }
    } else {
      const row: Check = { task_id: t.id, check_date: d, done_by: user?.id ?? null, done_by_name: profile?.full_name ?? '', done_at: new Date().toISOString() };
      setChecks((c) => [...c, row]);
      const { error } = await supabase.from('routine_checks').upsert(row, { onConflict: 'task_id,check_date' });
      if (error) { setChecks((c) => c.filter((x) => !(x.task_id === t.id && x.check_date === d))); fail(error.message); }
    }
  };

  const saveDraft = async () => {
    if (!draft || !draft.title.trim()) return;
    setBusy(true);
    const { id, ...f } = draft;
    const single = f.freq === 'singleMonth';
    const md = single || f.freq === 'monthly' ? [...new Set(monthDays(f))].sort((a, b) => a - b) : [];
    const due = single ? `${ym}-${String(md[0]).padStart(2, '0')}` : f.due_date ?? today;
    const row = { ...f, freq: single ? 'once' : f.freq, title: f.title.trim(), group_name: f.group_name.trim(), weekdays: f.freq === 'weekly' ? f.weekdays : [], month_day: f.freq === 'monthly' ? md[0] : null, month_days: md, due_date: single || f.freq === 'once' ? due : null };
    const send = (r: Partial<typeof row>) => (id
      ? supabase.from('routine_tasks').update(r).eq('id', id)
      : supabase.from('routine_tasks').insert({ ...r, position: (tasks[tasks.length - 1]?.position ?? 0) + 1, created_by: user?.id ?? null }));
    let res = await send(row);
    // the month_days column comes with 20261215130000_routine_month_days.sql; until it is run, one day still saves
    if (res.error && /month_days/.test(res.error.message)) {
      if (single) { setBusy(false); fail('ต้องเพิ่มคอลัมน์ month_days ก่อนบันทึกงานเฉพาะเดือน'); return; }
      const { month_days: _skip, ...old } = row; // eslint-disable-line @typescript-eslint/no-unused-vars
      res = await send(old);
      if (!res.error && md.length > 1) { setBusy(false); fail('บันทึกได้แค่วันที่ ' + md[0] + ' · ให้แอดมินรัน SQL ไฟล์ 20261215130000_routine_month_days.sql เพื่อเลือกหลายวัน'); await loadTasks(); return; }
    }
    setBusy(false);
    if (res.error) { fail(res.error.message); return; }
    setDraft(null);
    await loadTasks();
  };
  const removeDraft = async () => {
    if (!draft?.id || !window.confirm(`ลบงาน "${draft.title}" และประวัติการติ๊กทั้งหมด?`)) return;
    setBusy(true);
    const { error } = await supabase.from('routine_tasks').delete().eq('id', draft.id);
    setBusy(false);
    if (error) { fail(error.message); return; }
    setDraft(null);
    await loadTasks();
  };
  // today / month numbers for the header
  const stats = useMemo(() => {
    const on = (d: string) => visible.filter((t) => applies(t, d));
    const dayTasks = on(day), dayDone = dayTasks.filter((t) => done.has(`${t.id}|${day}`)).length;
    let all = 0, ok = 0, missed = 0;
    for (const d of days) { if (d > today) break; for (const t of on(d)) { all++; if (done.has(`${t.id}|${d}`)) ok++; else if (d < today) missed++; } }
    return { dayTotal: dayTasks.length, dayDone, all, ok, missed };
  }, [visible, done, days, day, today]);

  if (access.my_day === 'none') return <NoAccess moduleName="งานของฉัน" />;
  const pctMonth = stats.all ? Math.round((stats.ok / stats.all) * 100) : 0;
  const shiftDay = (n: number) => { const d = new Date(`${day}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); const v = d.toISOString().slice(0, 10); setDay(v); setYm(v.slice(0, 7)); };

  return (
    <div className="space-y-3">
      <div>
        <p className="text-sm text-[var(--ink-3)]">งานประจำวัน</p>
        <h2 className="text-[26px] font-extrabold leading-tight text-[var(--ink)] sm:text-[32px]">งานของฉัน</h2>
      </div>

      <div data-sheet-root className="flex min-h-[480px] flex-col overflow-hidden rounded-xl bg-white ring-1 ring-slate-300 dark:bg-slate-900 dark:ring-slate-700">
        {/* title bar */}
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-300 bg-emerald-700 px-3 py-2 text-white">
          <span className="text-[15px] font-black sm:text-base">งานของฉัน</span>
          <FullscreenButton variant="bar" />
          <span className="flex items-center rounded bg-white/15 text-sm font-bold">
            <button aria-label="เดือนก่อนหน้า" onClick={() => setYm(addMonth(ym, -1))} className="px-1.5 py-0.5"><ChevronLeft size={16} /></button>
            <span className="px-1">{monthName(ym)}</span>
            <button aria-label="เดือนถัดไป" onClick={() => setYm(addMonth(ym, 1))} className="px-1.5 py-0.5"><ChevronRight size={16} /></button>
          </span>
          {ym !== today.slice(0, 7) && <button onClick={() => { setYm(today.slice(0, 7)); setDay(today); }} className="rounded bg-white px-2 py-0.5 text-sm font-bold text-emerald-800">เดือนนี้</button>}
          <span className="ml-auto flex items-center gap-2 text-sm">
            {msg && <span className={`flex items-center gap-1 rounded px-2 py-0.5 ${msg.kind === 'err' ? 'bg-red-600' : 'bg-white/15'}`}>{msg.kind === 'err' ? <TriangleAlert size={14} /> : <Check size={14} />}{msg.text}{msg.kind === 'err' && <button onClick={() => { setMsg(null); void loadTasks(); void loadChecks(); }} className="rounded bg-white/25 px-1.5 font-bold hover:bg-white/40">ลองใหม่</button>}<button aria-label="ปิด" onClick={() => setMsg(null)}><X size={13} /></button></span>}
            <span className="rounded bg-white/15 px-2 py-0.5 font-bold">วันนี้ {visibleToday(visible, done, today)}</span>
            <span className="hidden rounded bg-white/15 px-2 py-0.5 font-bold sm:inline">เดือนนี้ {pctMonth}%{stats.missed > 0 && ` · ค้าง ${stats.missed}`}</span>
          </span>
        </div>

        {/* toolbar */}
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-slate-800">
          <div className="flex rounded-lg bg-white p-0.5 ring-1 ring-slate-300 dark:bg-slate-900 dark:ring-slate-600">
            {([['day', 'รายวัน'], ['month', 'ทั้งเดือน']] as const).map(([k, l]) => (
              <button key={k} onClick={() => setView(k)} aria-pressed={view === k} className={`h-8 rounded-md px-3 text-sm font-bold ${view === k ? 'bg-emerald-700 text-white' : 'text-slate-600 dark:text-slate-300'}`}>{l}</button>
            ))}
          </div>
          {senior && <select aria-label="กรองตามคน" value={who} onChange={(e) => setWho(e.target.value)} className="h-9 rounded-lg border-0 bg-white px-2 text-sm font-semibold ring-1 ring-slate-300 dark:bg-slate-900 dark:ring-slate-600">
            <option value="all">ทุกคน</option>
            <option value="mine">ของฉัน</option>
            {people.filter((p) => p.id !== user?.id).map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}
          </select>}
          {canManage && !missing && (
            <button onClick={() => { setMsg(null); setDraft(BLANK(today, user?.id ?? null)); }} className="ml-auto inline-flex h-9 items-center gap-1 rounded-lg bg-emerald-700 px-3 text-sm font-bold text-white"><Plus size={15} />เพิ่มงาน</button>
          )}
        </div>

        <div className="min-h-0 flex-1 overflow-auto">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-20 text-[var(--ink-3)]"><Loader2 className="animate-spin" size={18} />กำลังโหลด…</div>
          ) : missing ? (
            <div className="mx-auto max-w-md px-4 py-16 text-center text-sm text-[var(--ink-2)]"><p className="text-lg font-bold">ยังไม่มีตารางงานประจำ</p><p className="mt-2">{SQL_HINT} แล้วกลับมาที่หน้านี้</p></div>
          ) : tasks.length === 0 ? (
            <div className="mx-auto max-w-md space-y-3 px-4 py-16 text-center text-[var(--ink-2)]">
              <p className="text-lg font-bold">ยังไม่มีงานในตาราง</p>
              {canManage ? (
                <>
                  <p className="text-sm">กด <b>เพิ่มงาน</b> เพื่อสร้างงานทุกวัน ทุกสัปดาห์ ทุกเดือน หรือครั้งเดียว</p>
                  <button onClick={() => setDraft(BLANK(today, user?.id ?? null))} className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-emerald-700 px-4 text-sm font-bold text-white"><Plus size={15} />เพิ่มงานแรก</button>
                </>
              ) : <p className="text-sm">ให้หัวหน้าเพิ่มงานก่อน</p>}
            </div>
          ) : view === 'day' ? (
            <div className="p-3">
              <div className="mb-3 flex items-center gap-2">
                <button aria-label="วันก่อนหน้า" onClick={() => shiftDay(-1)} className="grid h-10 w-10 place-items-center rounded-lg ring-1 ring-slate-300"><ChevronLeft size={18} /></button>
                <div className="flex-1 rounded-lg bg-[#93C47D] py-1.5 text-center font-black">{thDay(day)}{day === today && <span className="ml-2 rounded bg-[var(--brand)] px-1.5 text-[11px] text-white">วันนี้</span>}</div>
                <button aria-label="วันถัดไป" onClick={() => shiftDay(1)} className="grid h-10 w-10 place-items-center rounded-lg ring-1 ring-slate-300"><ChevronRight size={18} /></button>
                {day !== today && <button onClick={() => { setDay(today); setYm(today.slice(0, 7)); }} className="h-10 rounded-lg bg-[var(--brand)] px-3 text-sm font-bold text-white">วันนี้</button>}
              </div>
              <p className="mb-2 text-sm font-semibold text-slate-600">ทำแล้ว {stats.dayDone} / {stats.dayTotal} งาน</p>
              <div className="mb-3 h-2 overflow-hidden rounded-full bg-slate-200"><div className="h-full bg-emerald-600 transition-all" style={{ width: `${stats.dayTotal ? (stats.dayDone / stats.dayTotal) * 100 : 0}%` }} /></div>
              {groups.map((g, gi0) => {
                const gi = g.ci > 0 ? g.ci : gi0;
                const items = g.items.filter((t) => applies(t, day));
                if (!items.length) return null;
                return (
                  <div key={g.name} className="mb-3 overflow-hidden rounded-xl ring-1 ring-slate-300">
                    <p className="px-3 py-1.5 text-sm font-black" style={{ background: HEADS[gi % HEADS.length] }}>{g.name || 'ทั่วไป'}</p>
                    {items.map((t) => {
                      const c = done.get(`${t.id}|${day}`), ok = canTick(t, day) && (!c || senior || c.done_by === user?.id);
                      return (
                        <div key={t.id} className="flex items-center gap-3 border-t border-slate-200 px-3 py-2.5" style={{ background: c ? ROWS[gi % ROWS.length] : '#fff' }}>
                          <button role="checkbox" aria-checked={!!c} aria-label={t.title} disabled={!ok} onClick={() => void toggle(t, day)}
                            className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg border-2 ${c ? 'border-emerald-700 bg-emerald-700 text-white' : 'border-slate-400 bg-white'} disabled:opacity-40`}>{c && <Check size={20} strokeWidth={3} />}</button>
                          <div className="min-w-0 flex-1">
                            <p className={`text-[15px] font-semibold ${c ? 'text-slate-500 line-through' : ''}`}>{t.priority !== 'normal' && <i className="mr-1.5 inline-block h-2 w-2 rounded-full align-middle" style={{ background: PRI[t.priority].dot }} />}{assignTag(t) && <span className="mr-1.5 rounded bg-amber-200 px-1.5 py-px align-middle text-[10px] font-black text-amber-900 no-underline">★ {assignTag(t)}</span>}{t.title}</p>
                            <p className="text-xs text-slate-500">{t.freq === 'singleMonth' ? `เฉพาะ ${monthName(ym)} วันที่ ${dayRanges(monthDays(t))}` : t.freq === 'monthly' ? `ทุกเดือน วันที่ ${dayRanges(monthDays(t))}` : FREQ[t.freq]}{t.assignee_id ? ` · ${firstName(nameOf(t.assignee_id))}` : ''}{c ? ` · ${firstName(c.done_by_name) || 'ทำแล้ว'} ${time(c.done_at)}` : ''}</p>
                            {t.note && <Note text={t.note} className="mt-0.5 text-[13px] leading-snug text-slate-700" />}
                          </div>
                          {canEdit(t) && <button aria-label={`แก้ ${t.title}`} onClick={() => setDraft({ ...t })} className="text-slate-400 hover:text-emerald-700"><Pencil size={15} /></button>}
                        </div>
                      );
                    })}
                  </div>
                );
              })}
              {stats.dayTotal === 0 && <p className="py-10 text-center text-slate-500">วันนี้ไม่มีงานที่ต้องทำ</p>}
            </div>
          ) : (
            <table className="border-separate border-spacing-0 text-[13px]">
              <thead className="sticky top-0 z-20">
                <tr>
                  <th className="sticky left-0 z-30 min-w-[170px] max-w-[280px] border-b border-r border-slate-300 bg-[#93C47D] px-2 py-1.5 text-left text-[14px] font-black sm:min-w-[260px]">งาน · {TH_MONTH_LONG[Number(ym.slice(5, 7)) - 1]} {Number(ym.slice(0, 4)) + 543}</th>
                  {days.map((d) => {
                    const wk = wday(d), now = d === today;
                    return (
                      <th key={d} className={`w-[34px] min-w-[34px] border-b border-r border-slate-300 p-0 ${now ? 'bg-pink-600 text-white' : wk === 0 || wk === 6 ? 'bg-[#EFEFEF]' : 'bg-[#D9EAD3]'}`}>
                        <button onClick={() => { setDay(d); setView('day'); }} title={thDay(d)} className="block w-full py-0.5 leading-tight">
                          <span className={`block text-[9px] font-semibold ${now ? '' : wk === 0 ? 'text-red-500' : wk === 6 ? 'text-violet-600' : 'text-slate-500'}`}>{WD[wk]}</span>
                          <span className="block text-[13px] font-black">{Number(d.slice(8))}</span>
                        </button>
                      </th>
                    );
                  })}
                  <th className="sticky right-0 z-30 min-w-[54px] border-b border-l border-slate-300 bg-[#D9EAD3] px-1 text-xs font-black">รวม</th>
                </tr>
              </thead>
              <tbody>
                {groups.map((g, gi) => (
                  <GroupRows key={g.name} g={g} head={HEADS[(g.ci > 0 ? g.ci : gi) % HEADS.length]} row={ROWS[(g.ci > 0 ? g.ci : gi) % ROWS.length]} days={days} today={today} done={done} nameOf={nameOf}
                    canManage={senior} canEdit={canEdit} tagOf={assignTag} canTick={canTick} toggle={toggle} edit={(t) => setDraft({ ...t })} userId={user?.id} />
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {draft && <TaskModal ym={ym} err={msg?.kind === 'err' ? msg.text : ''} d={draft} set={setDraft} people={senior ? people : people.filter((p) => p.id === user?.id)} lockSelf={!senior} groups={[...new Set(tasks.map((t) => t.group_name).filter(Boolean))]} busy={busy} onSave={() => void saveDraft()} onDelete={() => void removeDraft()} />}
    </div>
  );
}

const visibleToday = (tasks: Task[], done: Map<string, Check>, today: string) => {
  const t = tasks.filter((x) => applies(x, today));
  return `${t.filter((x) => done.has(`${x.id}|${today}`)).length}/${t.length}`;
};

function GroupRows({ g, head, row, days, today, done, nameOf, canManage, canEdit, tagOf, canTick, toggle, edit, userId }: {
  canEdit: (t: Task) => boolean; tagOf: (t: Task) => string;
  g: { name: string; items: Task[] }; head: string; row: string; days: string[]; today: string; done: Map<string, Check>; nameOf: (id: string | null) => string;
  canManage: boolean; canTick: (t: Task, d: string) => boolean; toggle: (t: Task, d: string) => void; edit: (t: Task) => void; userId?: string;
}) {
  return (
    <>
      <tr><td colSpan={days.length + 2} className="sticky left-0 border-b border-slate-300 px-2 py-1 text-[14px] font-black" style={{ background: head }}>{g.name || 'ทั่วไป'}</td></tr>
      {g.items.map((t) => {
        let due = 0, ok = 0;
        for (const d of days) if (applies(t, d) && d <= today) { due++; if (done.has(`${t.id}|${d}`)) ok++; }
        return (
          <tr key={t.id} className="group/row">
            <td className="sticky left-0 z-10 max-w-[280px] border-b border-r border-slate-300 px-2 py-1" style={{ background: row }}>
              <div className="flex items-start gap-1.5">
                {t.priority !== 'normal' && <i className="mt-1.5 h-2 w-2 shrink-0 rounded-full" style={{ background: PRI[t.priority].dot }} title={PRI[t.priority].label} />}
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-semibold leading-snug">{tagOf(t) && <span className="mr-1 rounded bg-amber-200 px-1 py-px align-middle text-[9px] font-black text-amber-900">★ {tagOf(t)}</span>}{t.title}</p>
                  <p className="text-[11px] text-slate-500">{t.freq === 'weekly' ? `ทุกวัน${t.weekdays.map((w) => WD[w]).join(' ')}` : t.freq === 'singleMonth' ? `เฉพาะ ${monthName(days[0].slice(0, 7))} วันที่ ${dayRanges(monthDays(t))}` : t.freq === 'monthly' ? `ทุกวันที่ ${dayRanges(monthDays(t))}` : FREQ[t.freq]}{t.assignee_id ? ` · ${firstName(nameOf(t.assignee_id))}` : ''}</p>
                  {t.note && <Note text={t.note} className="mt-0.5 text-[12px] leading-snug text-slate-700" />}
                </div>
                {canEdit(t) && <button aria-label={`แก้ ${t.title}`} onClick={() => edit(t)} className="text-slate-400 hover:text-emerald-700 sm:opacity-0 sm:group-hover/row:opacity-100"><Pencil size={13} /></button>}
              </div>
            </td>
            {days.map((d) => {
              const wk = wday(d), now = d === today;
              if (!applies(t, d)) return <td key={d} className={`border-b border-r border-slate-200 ${now ? 'bg-pink-50' : wk === 0 || wk === 6 ? 'bg-slate-200/70' : 'bg-slate-100'}`} />;
              const c = done.get(`${t.id}|${d}`), missed = !c && d < today;
              const can = canTick(t, d) && (!c || canManage || c.done_by === userId);
              return (
                <td key={d} className={`border-b border-r border-slate-200 p-0 ${c ? 'bg-emerald-100' : missed ? 'bg-red-100' : now ? 'bg-pink-50' : 'bg-white'}`}>
                  <button role="checkbox" aria-checked={!!c} disabled={!can} onClick={() => toggle(t, d)} title={c ? `${c.done_by_name || 'ทำแล้ว'} ${time(c.done_at)}` : missed ? 'ยังไม่ได้ทำ' : thDay(d)}
                    className="grid h-8 w-full place-items-center disabled:cursor-default">
                    {c ? <Check size={17} strokeWidth={3} className="text-emerald-700" /> : <span className={`h-[18px] w-[18px] rounded border ${missed ? 'border-red-400' : 'border-slate-300'} ${can ? '' : 'opacity-40'}`} />}
                  </button>
                </td>
              );
            })}
            <td className="sticky right-0 z-10 border-b border-l border-slate-300 px-1 text-center text-xs font-bold tabular-nums" style={{ background: row }}>{ok}/{due}</td>
          </tr>
        );
      })}
    </>
  );
}

function TaskModal({ ym, err, d, set, people, lockSelf, groups, busy, onSave, onDelete }: { lockSelf?: boolean; ym: string; err: string; d: Draft; set: (d: Draft | null) => void; people: Person[]; groups: string[]; busy: boolean; onSave: () => void; onDelete: () => void }) {
  const up = (p: Partial<Draft>) => set({ ...d, ...p });
  const field = 'h-10 w-full rounded-lg border-0 bg-white px-3 text-sm ring-1 ring-slate-300 outline-none focus:ring-2 focus:ring-emerald-600 dark:bg-slate-800 dark:ring-slate-600';
  return (
    <div className="fixed inset-0 z-50 grid place-items-end bg-black/40 sm:place-items-center" onMouseDown={(e) => { if (e.target === e.currentTarget) set(null); }}>
      <div role="dialog" aria-label={d.id ? 'แก้งาน' : 'เพิ่มงาน'} className="max-h-[92dvh] w-full max-w-md space-y-3 overflow-auto rounded-t-2xl bg-white p-4 shadow-2xl sm:rounded-2xl dark:bg-slate-900">
        <div className="flex items-center justify-between"><h3 className="text-lg font-black">{d.id ? 'แก้งาน' : 'เพิ่มงาน'}</h3><button aria-label="ปิด" onClick={() => set(null)}><X size={20} /></button></div>
        <label className="block text-sm font-semibold">ชื่องาน<input autoFocus value={d.title} onChange={(e) => up({ title: e.target.value })} className={`${field} mt-1`} placeholder="เช่น ปริ้นออเดอร์ รอบเช้า" /></label>
        <div className="grid grid-cols-2 gap-3">
          <label className="block text-sm font-semibold">หมวด<input list="rt-groups" value={d.group_name} onChange={(e) => up({ group_name: e.target.value })} className={`${field} mt-1`} placeholder="เช่น ปิดร้าน" /><datalist id="rt-groups">{groups.map((g) => <option key={g} value={g} />)}</datalist></label>
          <label className="block text-sm font-semibold">ผู้รับผิดชอบ
            <select value={d.assignee_id ?? ''} onChange={(e) => up({ assignee_id: e.target.value || null })} className={`${field} mt-1`}>{!lockSelf && <option value="">ทุกคน</option>}{people.map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}</select>
          </label>
        </div>
        <div>
          <p className="mb-1 text-sm font-semibold">ความถี่</p>
          <div className="grid grid-cols-3 sm:grid-cols-5 gap-1">{(Object.keys(FREQ) as Freq[]).map((f) => (
            <button key={f} onClick={() => up(f === 'singleMonth'
                ? { freq: f, month_days: d.month_days?.filter((n) => n <= daysIn(ym)) ?? [], month_day: null }
                : { freq: f })} aria-pressed={d.freq === f} className={`h-9 rounded-lg text-sm font-bold ${d.freq === f ? 'bg-emerald-700 text-white' : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'}`}>{FREQ[f]}</button>
          ))}</div>
        </div>
        {d.freq === 'weekly' && (
          <div className="flex gap-1">{WD.map((w, i) => {
            const on = d.weekdays.includes(i);
            return <button key={w} onClick={() => up({ weekdays: on ? d.weekdays.filter((x) => x !== i) : [...d.weekdays, i].sort() })} aria-pressed={on} className={`h-9 flex-1 rounded-lg text-sm font-bold ${on ? 'bg-emerald-700 text-white' : 'bg-slate-100 text-slate-600 dark:bg-slate-800'}`}>{w}</button>;
          })}</div>
        )}
        {d.freq === 'singleMonth' && (
          <div>
            <p className="mb-2 text-sm font-bold text-emerald-700">เฉพาะ {monthName(ym)} · ไม่ทำซ้ำเดือนถัดไป</p>
            <MonthDays last={daysIn(ym)} value={d.month_days ?? []} onChange={(month_days) => up({ month_days })} />
          </div>
        )}
        {d.freq === 'monthly' && <MonthDays value={d.month_days?.length ? d.month_days : d.month_day ? [d.month_day] : []} onChange={(v) => up({ month_days: v, month_day: v[0] ?? null })} />}
        {d.freq === 'once' && <label className="block text-sm font-semibold">วันที่ทำ<input type="date" value={d.due_date ?? ''} onChange={(e) => up({ due_date: e.target.value })} className={`${field} mt-1`} /></label>}
        {d.freq !== 'singleMonth' && d.freq !== 'once' && <label className="block text-sm font-semibold">เริ่มนับตั้งแต่<input type="date" value={d.start_date} onChange={(e) => up({ start_date: e.target.value })} className={`${field} mt-1`} /></label>}
        <div className="grid grid-cols-3 gap-1">{(Object.keys(PRI) as Pri[]).map((p) => (
          <button key={p} onClick={() => up({ priority: p })} aria-pressed={d.priority === p} className={`flex h-9 items-center justify-center gap-1.5 rounded-lg text-sm font-bold ${d.priority === p ? 'bg-slate-800 text-white' : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'}`}><i className="h-2 w-2 rounded-full" style={{ background: PRI[p].dot }} />{PRI[p].label}</button>
        ))}</div>
        <label className="block text-sm font-semibold">หมายเหตุ<input value={d.note} onChange={(e) => up({ note: e.target.value })} className={`${field} mt-1`} placeholder="ลิงก์ หรือรายละเอียดเพิ่มเติม" /></label>
        {err && <p className="flex items-start gap-1.5 rounded-lg bg-red-50 px-3 py-2 text-sm font-semibold text-red-700"><TriangleAlert size={16} className="mt-0.5 shrink-0" />{err}</p>}
        <div className="flex items-center gap-2 pt-1">
          {d.id && <button disabled={busy} onClick={onDelete} className="grid h-10 w-10 place-items-center rounded-lg text-red-600 ring-1 ring-red-200" aria-label="ลบงาน"><Trash2 size={17} /></button>}
          <button onClick={() => set(null)} className="ml-auto h-10 rounded-lg px-4 text-sm font-bold text-slate-600 ring-1 ring-slate-300">ยกเลิก</button>
          <button disabled={busy || (d.freq === 'singleMonth' && !d.month_days?.length) || !d.title.trim() || (d.freq === 'weekly' && !d.weekdays.length) || (d.freq === 'monthly' && !(d.month_days?.length || d.month_day))} onClick={onSave} className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-emerald-700 px-5 text-sm font-bold text-white disabled:opacity-50">{busy && <Loader2 size={14} className="animate-spin" />}บันทึก</button>
        </div>
      </div>
    </div>
  );
}

/** tick the days of the month a monthly task is done on; quick picks for common ranges */
function MonthDays({ last, value, onChange }: { last?: number; value: number[]; onChange: (v: number[]) => void }) {
  const end = last ?? 31;
  const set = new Set(value);
  const put = (v: number[]) => onChange([...new Set(v)].sort((a, b) => a - b));
  const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
  const quick: [string, number[]][] = [['1-7', range(1, 7)], ['1-15', range(1, 15)], [`16-${end}`, range(16, end)], ['วันสุดท้าย', [end]]];
  return (
    <div>
      <p className="mb-1 flex items-baseline justify-between text-sm font-semibold">
        <span>{last ? 'วันที่ทำ' : 'ทำทุกเดือน วันที่'} <span className="font-normal text-slate-500">(แตะเลือกได้หลายวัน)</span></span>
        {value.length > 0 && <button type="button" onClick={() => onChange([])} className="text-xs font-bold text-red-600">ล้าง</button>}
      </p>
      <div className="mb-2 flex flex-wrap gap-1">{quick.map(([l, v]) => {
        const on = v.every((x) => set.has(x));
        return <button key={l} type="button" onClick={() => put(on ? value.filter((x) => !v.includes(x)) : [...value, ...v])} aria-pressed={on} className={`h-8 rounded-full px-3 text-xs font-bold ${on ? 'bg-emerald-700 text-white' : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'}`}>{l}</button>;
      })}</div>
      <div className="grid grid-cols-7 gap-1">{range(1, end).map((n) => {
        const on = set.has(n);
        return <button key={n} type="button" onClick={() => put(on ? value.filter((x) => x !== n) : [...value, n])} aria-pressed={on} className={`h-9 rounded-lg text-sm font-bold ${on ? 'bg-emerald-700 text-white' : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'}`}>{n}</button>;
      })}</div>
      <p className="mt-1 text-xs text-slate-500">{value.length ? `วันที่ ${dayRanges(value)}` : 'ยังไม่ได้เลือกวัน'}{!last && ' · เดือนที่ไม่มีวันที่ 29-31 จะไปทำวันสุดท้ายของเดือน'}</p>
    </div>
  );
}
