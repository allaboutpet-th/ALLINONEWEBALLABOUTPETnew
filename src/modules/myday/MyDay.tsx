import { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import { AnimatePresence, motion, MotionConfig } from 'framer-motion';
import {
  Plus, Search, X, Star, Pin, Trash2, Pencil, ChevronDown, CalendarDays, Flag, Repeat, Users,
  LayoutList, Columns3, AlertTriangle, Sun, CalendarClock, Inbox, CheckCircle2, ChevronLeft, ChevronRight,
} from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import type { Task, TaskStatus, TaskPriority, Profile } from '@/lib/types';
import { KanbanBoard } from './components/KanbanBoard';
import { TaskForm } from './components/TaskForm';
import { bangkokToday } from '@/lib/timezone';

/** To-do: one page, no tabs. Quick add on top, smart sections below, mini calendar beside on desktop. */

type Row = Task & { task_assignees?: { user_id: string; profile?: Pick<Profile, 'id' | 'full_name'> }[] };
type Scope = 'mine' | 'all' | string; // string = a person's id
type View = 'list' | 'board';

const PRI: Record<TaskPriority, { label: string; color: string; rank: number }> = {
  urgent: { label: 'ด่วน', color: '#E5383B', rank: 0 },
  high: { label: 'สูง', color: '#F59E0B', rank: 1 },
  medium: { label: 'ปกติ', color: '#2F7CF6', rank: 2 },
  low: { label: 'ต่ำ', color: '#94A3B8', rank: 3 },
};

const addDays = (ymd: string, n: number) => {
  const d = new Date(`${ymd}T12:00:00+07:00`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const thShort = (ymd: string) => new Date(`${ymd}T12:00:00+07:00`).toLocaleDateString('th-TH', { timeZone: 'Asia/Bangkok', day: 'numeric', month: 'short' });
const nextDue = (ymd: string, pattern: string | null) => {
  if (pattern === 'weekly') return addDays(ymd, 7);
  if (pattern === 'monthly') { const d = new Date(`${ymd}T12:00:00+07:00`); d.setUTCMonth(d.getUTCMonth() + 1); return d.toISOString().slice(0, 10); }
  return addDays(ymd, 1);
};
const initial = (name?: string | null) => {
  const n = (name || '?').trim().replace(/^(พี่|น้อง|นางสาว|นาย|นาง|คุณ)\s*/, '') || '?';
  return n.match(/^[เแโใไ]?.[ัิ-ฺ็-๎]*/u)?.[0] ?? '?';
};

export function MyDay() {
  const { user, profile, access, hasRole, userBranchIds, activeBranch } = useAuth();
  const [tasks, setTasks] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [scope, setScope] = useState<Scope>('mine');
  const [view, setView] = useState<View>('list');
  const [q, setQ] = useState('');
  const [day, setDay] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Task | null>(null);

  const canViewOthers = access.my_day === 'full';
  const canViewAll = hasRole(['super_admin', 'owner']);
  const today = bangkokToday();

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setLoadError(null);
    const { data, error } = await supabase
      .from('tasks')
      .select('*, task_assignees(user_id, profile:profiles(id, full_name))')
      .eq('is_active', true)
      .order('created_at', { ascending: false });
    if (error) setLoadError(`โหลดงานไม่สำเร็จ: ${error.message}`);
    setTasks((data ?? []) as unknown as Row[]);
    setLoading(false);
  }, [user]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    if (!canViewOthers) return;
    (async () => {
      let qy = supabase.from('profiles').select('*').eq('status', 'active').order('full_name');
      if (!canViewAll && userBranchIds && userBranchIds.length > 0) {
        const { data: ub } = await supabase.from('user_branches').select('user_id').in('branch_id', userBranchIds);
        const ids = (ub ?? []).map((r: { user_id: string }) => r.user_id);
        if (!ids.length) return setProfiles([]);
        qy = qy.in('id', ids);
      }
      const { data } = await qy;
      setProfiles((data ?? []) as Profile[]);
    })();
  }, [canViewOthers, canViewAll, userBranchIds]);

  const involves = (t: Row, id?: string) => !!id && (t.created_by === id || !!t.task_assignees?.some((a) => a.user_id === id));

  // Scope + search + picked day.
  const scoped = useMemo(() => {
    const s = q.trim().toLowerCase();
    return tasks.filter((t) => {
      if (scope === 'mine' && !involves(t, user?.id)) return false;
      if (scope !== 'mine' && scope !== 'all' && !involves(t, scope)) return false;
      if (s && !`${t.title} ${t.description ?? ''}`.toLowerCase().includes(s)) return false;
      if (day && t.due_date !== day) return false;
      return true;
    });
  }, [tasks, scope, q, day, user?.id]);

  const sort = (a: Row, b: Row) =>
    Number(b.is_pinned) - Number(a.is_pinned) ||
    Number(b.is_starred) - Number(a.is_starred) ||
    PRI[a.priority].rank - PRI[b.priority].rank ||
    (a.due_date ?? '9999').localeCompare(b.due_date ?? '9999');

  const open = scoped.filter((t) => t.status !== 'done');
  const sections = [
    { key: 'overdue', label: 'ค้างอยู่', icon: AlertTriangle, tone: 'var(--danger)', rows: open.filter((t) => t.due_date && t.due_date < today) },
    { key: 'today', label: 'วันนี้', icon: Sun, tone: 'var(--brand)', rows: open.filter((t) => t.due_date === today) },
    { key: 'next', label: 'ถัดไป', icon: CalendarClock, tone: 'var(--c-blue)', rows: open.filter((t) => t.due_date && t.due_date > today) },
    { key: 'someday', label: 'ไม่มีกำหนด', icon: Inbox, tone: 'var(--ink-3)', rows: open.filter((t) => !t.due_date) },
    { key: 'done', label: 'เสร็จแล้ว', icon: CheckCircle2, tone: 'var(--success)', rows: scoped.filter((t) => t.status === 'done').sort((a, b) => (b.completed_at ?? '').localeCompare(a.completed_at ?? '')).slice(0, 30), collapsed: true },
  ].map((s) => ({ ...s, rows: s.key === 'done' ? s.rows : [...s.rows].sort(sort) }));

  const todayAll = scoped.filter((t) => t.due_date === today);
  const todayDone = todayAll.filter((t) => t.status === 'done').length;
  const overdue = sections[0].rows.length;

  const patch = (id: string, p: Partial<Row>) => setTasks((prev) => prev.map((t) => (t.id === id ? { ...t, ...p } : t)));

  const setStatus = async (t: Row, status: TaskStatus) => {
    const completed_at = status === 'done' ? new Date().toISOString() : null;
    patch(t.id, { status, completed_at });
    const { error } = await supabase.from('tasks').update({ status, completed_at }).eq('id', t.id);
    if (error) { patch(t.id, { status: t.status, completed_at: t.completed_at }); return; }
    // Finishing a repeating task queues the next one.
    if (status === 'done' && t.is_recurring && t.due_date) {
      const { data } = await supabase.from('tasks').insert({
        title: t.title, description: t.description, priority: t.priority, category: t.category,
        due_date: nextDue(t.due_date, t.recurrence_pattern), due_time: t.due_time,
        is_recurring: true, recurrence_pattern: t.recurrence_pattern, branch_id: t.branch_id, created_by: user?.id,
      }).select('id').single();
      if (data && t.task_assignees?.length) {
        await supabase.from('task_assignees').insert(t.task_assignees.map((a) => ({ task_id: data.id, user_id: a.user_id })));
      }
      void load();
    }
  };

  const toggleFlag = async (t: Row, key: 'is_pinned' | 'is_starred') => {
    patch(t.id, { [key]: !t[key] });
    const { error } = await supabase.from('tasks').update({ [key]: !t[key] }).eq('id', t.id);
    if (error) patch(t.id, { [key]: t[key] });
  };

  const remove = async (t: Row) => {
    if (!confirm(`ลบงาน "${t.title}"?`)) return;
    setTasks((prev) => prev.filter((x) => x.id !== t.id));
    const { error } = await supabase.from('tasks').update({ is_active: false }).eq('id', t.id);
    if (error) void load();
  };

  const openForm = (t: Task | null) => { setEditing(t); setFormOpen(true); };

  const first = (profile?.full_name ?? '').trim().split(/\s+/)[0];
  const pct = todayAll.length ? todayDone / todayAll.length : 0;

  return (
    <MotionConfig reducedMotion="user">
      <div className="space-y-4 lg:grid lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start lg:gap-5 lg:space-y-0">
        <div className="min-w-0 space-y-4">
          {/* Hero */}
          <section className="relative overflow-hidden rounded-[28px] p-5 text-white shadow-[0_16px_40px_rgb(var(--brand-rgb)/.28)] sm:p-6" style={{ background: 'var(--brand-grad)' }}>
            <span className="pointer-events-none absolute -right-12 -top-16 h-48 w-48 rounded-full bg-white/10" />
            <div className="relative flex items-center gap-4">
              <Ring pct={pct} />
              <div className="min-w-0 flex-1">
                <p className="text-sm text-white/80">{first ? `สวัสดี คุณ${first}` : 'สวัสดี'} · {activeBranch?.name ?? 'ทุกสาขา'}</p>
                <h2 className="text-[26px] font-extrabold leading-tight sm:text-[32px]">
                  {todayAll.length === 0 ? 'วันนี้ยังว่าง' : todayDone === todayAll.length ? 'วันนี้เสร็จครบ!' : `เหลือ ${todayAll.length - todayDone} งานวันนี้`}
                </h2>
                <p className="mt-0.5 text-sm text-white/85">
                  {overdue > 0 ? `ค้าง ${overdue} งาน · ` : ''}ทั้งหมดที่ยังไม่เสร็จ {open.length} งาน
                </p>
              </div>
            </div>
          </section>

          <QuickAdd userId={user?.id} branchId={activeBranch?.id ?? null} onAdded={load} onDetail={() => openForm(null)} />

          {/* Toolbar: scope, search, view */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex gap-1 rounded-full bg-[var(--surface)] p-1 shadow-[inset_0_0_0_1px_var(--line)]">
              {(['mine', 'all'] as const).filter((s) => s === 'mine' || canViewOthers).map((s) => (
                <button key={s} onClick={() => setScope(s)} className={`relative min-h-[38px] rounded-full px-4 text-sm font-semibold ${scope === s ? 'text-[var(--brand)]' : 'text-[var(--ink-3)]'}`}>
                  {scope === s && <motion.span layoutId="todo-scope" className="absolute inset-0 rounded-full bg-[var(--brand-50)]" />}
                  <span className="relative">{s === 'mine' ? 'ของฉัน' : 'ทุกคน'}</span>
                </button>
              ))}
            </div>
            {canViewOthers && profiles.length > 0 && (
              <label className="flex min-h-[46px] items-center gap-1.5 rounded-full bg-[var(--surface)] pl-3 pr-1 shadow-[inset_0_0_0_1px_var(--line)]">
                <Users size={16} className="text-[var(--ink-3)]" />
                <select aria-label="ดูงานของ" value={scope !== 'mine' && scope !== 'all' ? scope : ''} onChange={(e) => setScope(e.target.value || 'mine')}
                  className="max-w-[9rem] bg-transparent py-2 pr-2 text-sm font-semibold text-[var(--ink-2)] outline-none">
                  <option value="">รายคน</option>
                  {profiles.filter((p) => p.id !== user?.id).map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}
                </select>
              </label>
            )}
            <label className="flex min-h-[46px] min-w-[10rem] flex-1 items-center gap-2 rounded-full bg-[var(--surface)] px-4 shadow-[inset_0_0_0_1px_var(--line)]">
              <Search size={16} className="text-[var(--ink-3)]" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหางาน" aria-label="ค้นหางาน" className="min-w-0 flex-1 bg-transparent text-sm text-[var(--ink)] outline-none" />
              {q && <button onClick={() => setQ('')} aria-label="ล้าง"><X size={16} /></button>}
            </label>
            <div className="flex gap-1 rounded-full bg-[var(--surface)] p-1 shadow-[inset_0_0_0_1px_var(--line)]">
              {([['list', LayoutList, 'รายการ'], ['board', Columns3, 'บอร์ด']] as const).map(([k, Icon, label]) => (
                <button key={k} onClick={() => setView(k)} aria-label={label} title={label} aria-pressed={view === k}
                  className={`grid h-[38px] w-[42px] place-items-center rounded-full ${view === k ? 'bg-[var(--brand-50)] text-[var(--brand)]' : 'text-[var(--ink-3)]'}`}>
                  <Icon size={18} />
                </button>
              ))}
            </div>
          </div>

          {day && (
            <button onClick={() => setDay(null)} className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full bg-[var(--brand-50)] px-3 text-sm font-semibold text-[var(--brand)]">
              <CalendarDays size={15} /> เฉพาะ {thShort(day)} <X size={15} />
            </button>
          )}

          {loading ? (
            <div className="space-y-3" aria-busy="true">{[0, 1, 2, 3].map((i) => <div key={i} className="m-card h-16 animate-pulse" />)}</div>
          ) : loadError ? (
            <div className="m-card p-5 text-sm text-[var(--danger)]">{loadError} <button onClick={load} className="ml-2 font-bold underline">ลองใหม่</button></div>
          ) : view === 'board' ? (
            <KanbanBoard tasks={scoped} onTaskClick={(t) => openForm(t)} onTaskDrop={(id, s) => { const t = tasks.find((x) => x.id === id); if (t && t.status !== s) void setStatus(t, s); }} />
          ) : scoped.length === 0 ? (
            <div className="m-card flex flex-col items-center px-6 py-14 text-center">
              <span className="grid h-16 w-16 place-items-center rounded-full bg-[var(--brand-50)] text-[var(--brand)]"><CheckCircle2 size={30} /></span>
              <p className="mt-4 text-lg font-semibold text-[var(--ink)]">{q || day ? 'ไม่พบงานที่ตรงกัน' : 'ไม่มีงาน สบายๆ'}</p>
              <p className="mt-1 text-sm text-[var(--ink-3)]">พิมพ์ในช่องด้านบนแล้วกด Enter เพื่อเพิ่มงาน</p>
            </div>
          ) : (
            sections.map((s) => s.rows.length > 0 && (
              <Section key={s.key} label={s.label} icon={s.icon} tone={s.tone} count={s.rows.length} defaultOpen={!s.collapsed}>
                <AnimatePresence initial={false}>
                  {s.rows.map((t) => (
                    <TaskRow key={t.id} t={t} today={today} showOwner={scope !== 'mine'}
                      onToggle={() => setStatus(t, t.status === 'done' ? 'todo' : 'done')}
                      onOpen={() => openForm(t)} onPin={() => toggleFlag(t, 'is_pinned')} onStar={() => toggleFlag(t, 'is_starred')} onDelete={() => remove(t)} />
                  ))}
                </AnimatePresence>
              </Section>
            ))
          )}
        </div>

        {/* Side: calendar + breakdown (below the list on phones) */}
        <aside className="space-y-4 lg:sticky lg:top-[calc(3.5rem+1.5rem)]">
          <MiniCalendar tasks={scoped.filter((t) => t.status !== 'done' || t.due_date === day)} today={today} picked={day} onPick={(d) => setDay(d === day ? null : d)} />
          <div className="m-card p-4">
            <p className="mb-3 text-sm font-bold text-[var(--ink)]">ความสำคัญของงานที่ยังไม่เสร็จ</p>
            {(Object.keys(PRI) as TaskPriority[]).map((k) => {
              const n = open.filter((t) => t.priority === k).length;
              return (
                <div key={k} className="mb-2 last:mb-0">
                  <div className="flex justify-between text-xs"><span className="text-[var(--ink-2)]">{PRI[k].label}</span><span className="num font-bold text-[var(--ink)]">{n}</span></div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-[var(--bg)]">
                    <motion.div className="h-full rounded-full" style={{ background: PRI[k].color }} initial={{ width: 0 }} animate={{ width: `${open.length ? (n / open.length) * 100 : 0}%` }} transition={{ duration: 0.7 }} />
                  </div>
                </div>
              );
            })}
          </div>
        </aside>
      </div>

      <TaskForm open={formOpen} onClose={() => setFormOpen(false)} onSaved={load} task={editing} />
    </MotionConfig>
  );
}

function Ring({ pct }: { pct: number }) {
  const r = 30, c = 2 * Math.PI * r;
  return (
    <div className="relative h-[76px] w-[76px] shrink-0">
      <svg viewBox="0 0 76 76" className="h-full w-full -rotate-90" aria-hidden>
        <circle cx="38" cy="38" r={r} fill="none" stroke="rgb(255 255 255 / .25)" strokeWidth="8" />
        <motion.circle cx="38" cy="38" r={r} fill="none" stroke="#fff" strokeWidth="8" strokeLinecap="round" strokeDasharray={c}
          initial={{ strokeDashoffset: c }} animate={{ strokeDashoffset: c * (1 - pct) }} transition={{ duration: 1, ease: [0.22, 1, 0.36, 1] }} />
      </svg>
      <span className="num absolute inset-0 grid place-items-center text-lg font-extrabold">{Math.round(pct * 100)}%</span>
    </div>
  );
}

/** Type and press Enter. Chips set the due day and priority without opening a form. */
function QuickAdd({ userId, branchId, onAdded, onDetail }: { userId?: string; branchId: string | null; onAdded: () => void; onDetail: () => void }) {
  const today = bangkokToday();
  const [title, setTitle] = useState('');
  const [due, setDue] = useState<string | null>(today);
  const [priority, setPriority] = useState<TaskPriority>('medium');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const ref = useRef<HTMLInputElement>(null);
  const dates: [string, string | null][] = [['วันนี้', today], ['พรุ่งนี้', addDays(today, 1)], ['ไม่กำหนด', null]];

  const add = async () => {
    const t = title.trim();
    if (!t || !userId) return;
    setBusy(true);
    setErr('');
    const { error } = await supabase.from('tasks').insert({ title: t, due_date: due, priority, branch_id: branchId, created_by: userId });
    setBusy(false);
    if (error) return setErr('เพิ่มงานไม่สำเร็จ');
    setTitle('');
    ref.current?.focus();
    onAdded();
  };

  return (
    <div className="m-card p-3 sm:p-4">
      <form onSubmit={(e) => { e.preventDefault(); void add(); }} className="flex items-center gap-2">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl text-white" style={{ background: 'var(--brand-grad)' }}><Plus size={20} /></span>
        <input ref={ref} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="เพิ่มงานใหม่… แล้วกด Enter" aria-label="ชื่องานใหม่"
          className="min-w-0 flex-1 bg-transparent text-[16px] text-[var(--ink)] outline-none placeholder:text-[var(--ink-3)]" />
        <button type="submit" disabled={!title.trim() || busy} className="m-btn min-h-[40px] shrink-0 px-4 text-sm disabled:opacity-40">{busy ? '…' : 'เพิ่ม'}</button>
      </form>
      <div className="no-scrollbar -mx-3 mt-2.5 flex items-center gap-1.5 overflow-x-auto px-3 sm:mx-0 sm:flex-wrap sm:px-0 sm:pl-12 [&>*]:shrink-0">
        {dates.map(([label, v]) => (
          <button key={label} type="button" onClick={() => setDue(v)}
            className={`min-h-[32px] rounded-full px-3 text-xs font-semibold transition ${due === v ? 'bg-[var(--brand)] text-white' : 'bg-[var(--bg)] text-[var(--ink-2)]'}`}>{label}</button>
        ))}
        <input type="date" value={due ?? ''} onChange={(e) => setDue(e.target.value || null)} aria-label="เลือกวันครบกำหนด"
          className="num min-h-[32px] rounded-full bg-[var(--bg)] px-3 text-xs text-[var(--ink-2)] outline-none" />
        <span className="mx-1 h-4 w-px bg-[var(--line)]" />
        {(['urgent', 'high', 'medium'] as TaskPriority[]).map((p) => (
          <button key={p} type="button" onClick={() => setPriority(p)} aria-pressed={priority === p}
            className="inline-flex min-h-[32px] items-center gap-1 rounded-full px-3 text-xs font-semibold transition"
            style={priority === p ? { background: PRI[p].color, color: '#fff' } : { background: 'var(--bg)', color: PRI[p].color }}>
            <Flag size={12} /> {PRI[p].label}
          </button>
        ))}
        <button type="button" onClick={onDetail} className="ml-auto min-h-[32px] px-2 text-xs font-semibold text-[var(--link)]">ใส่รายละเอียด / มอบหมาย</button>
      </div>
      {err && <p className="mt-2 pl-12 text-xs text-[var(--danger)]">{err}</p>}
    </div>
  );
}

function Section({ label, icon: Icon, tone, count, defaultOpen, children }: {
  label: string; icon: typeof Sun; tone: string; count: number; defaultOpen: boolean; children: React.ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section>
      <button onClick={() => setOpen((v) => !v)} aria-expanded={open} className="mb-2 flex w-full items-center gap-2 px-1 text-left">
        <Icon size={18} style={{ color: tone }} />
        <span className="text-[15px] font-bold text-[var(--ink)]">{label}</span>
        <span className="num rounded-full bg-[var(--surface)] px-2 text-xs font-bold text-[var(--ink-3)] shadow-[inset_0_0_0_1px_var(--line)]">{count}</span>
        <motion.span animate={{ rotate: open ? 0 : -90 }} className="ml-auto text-[var(--ink-3)]"><ChevronDown size={18} /></motion.span>
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.25 }} className="overflow-hidden">
            <div className="m-card divide-y divide-[var(--line)] overflow-hidden">{children}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}

function TaskRow({ t, today, showOwner, onToggle, onOpen, onPin, onStar, onDelete }: {
  t: Row; today: string; showOwner: boolean; onToggle: () => void; onOpen: () => void; onPin: () => void; onStar: () => void; onDelete: () => void;
}) {
  const done = t.status === 'done';
  const late = !done && t.due_date && t.due_date < today;
  const people = t.task_assignees ?? [];
  return (
    <motion.div layout initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 24, height: 0 }} transition={{ duration: 0.22 }}
      className="group relative flex items-center gap-3 bg-[var(--surface)] py-3 pl-4 pr-2">
      <span className="absolute inset-y-2 left-0 w-1 rounded-r-full" style={{ background: PRI[t.priority].color }} aria-hidden />
      <button onClick={onToggle} aria-label={done ? 'ทำเครื่องหมายว่ายังไม่เสร็จ' : 'ทำเครื่องหมายว่าเสร็จ'}
        className="grid h-11 w-11 shrink-0 place-items-center">
        <motion.span whileTap={{ scale: 0.8 }} className={`grid h-6 w-6 place-items-center rounded-full border-2 transition-colors ${done ? 'border-[var(--success)] bg-[var(--success)] text-white' : 'border-[var(--ink-3)] group-hover:border-[var(--brand)]'}`}>
          <AnimatePresence>{done && <motion.svg initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={3.2}><motion.path d="M5 12.5l4.5 4.5L19 7.5" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.3 }} /></motion.svg>}</AnimatePresence>
        </motion.span>
      </button>
      <button onClick={onOpen} className="min-w-0 flex-1 text-left">
        <p className={`truncate text-[15px] font-semibold transition ${done ? 'text-[var(--ink-3)] line-through' : 'text-[var(--ink)]'}`}>{t.title}</p>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-[var(--ink-3)]">
          {t.due_date && (
            <span className={`num inline-flex items-center gap-1 ${late ? 'font-bold text-[var(--danger)]' : t.due_date === today ? 'font-semibold text-[var(--brand)]' : ''}`}>
              <CalendarDays size={12} /> {t.due_date === today ? 'วันนี้' : thShort(t.due_date)}{t.due_time ? ` ${t.due_time.slice(0, 5)}` : ''}
            </span>
          )}
          {t.is_recurring && <span className="inline-flex items-center gap-1"><Repeat size={12} /> ทำซ้ำ</span>}
          {t.description && <span className="max-w-[16rem] truncate">{t.description}</span>}
        </div>
      </button>
      {showOwner && people.length > 0 && (
        <div className="hidden -space-x-2 sm:flex">
          {people.slice(0, 3).map((a) => (
            <span key={a.user_id} title={a.profile?.full_name ?? ''} className="grid h-7 w-7 place-items-center rounded-full bg-[var(--brand-50)] text-[11px] font-bold text-[var(--brand)] ring-2 ring-[var(--surface)]">{initial(a.profile?.full_name)}</span>
          ))}
        </div>
      )}
      <div className="flex items-center">
        <IconBtn label={t.is_starred ? 'เลิกติดดาว' : 'ติดดาว'} on={t.is_starred} onClick={onStar}><Star size={17} fill={t.is_starred ? 'currentColor' : 'none'} /></IconBtn>
        <IconBtn label={t.is_pinned ? 'เลิกปักหมุด' : 'ปักหมุด'} on={t.is_pinned} onClick={onPin} hideOnMobile><Pin size={17} fill={t.is_pinned ? 'currentColor' : 'none'} /></IconBtn>
        <IconBtn label="แก้ไข" onClick={onOpen} hideOnMobile><Pencil size={16} /></IconBtn>
        <IconBtn label="ลบ" onClick={onDelete} danger hideOnMobile><Trash2 size={16} /></IconBtn>
      </div>
    </motion.div>
  );
}

function IconBtn({ label, on, danger, hideOnMobile, onClick, children }: { label: string; on?: boolean; danger?: boolean; hideOnMobile?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button onClick={onClick} aria-label={label} title={label}
      className={`${hideOnMobile ? 'hidden sm:grid' : 'grid'} h-10 w-10 place-items-center rounded-full transition hover:bg-[var(--bg)] ${on ? 'text-[var(--c-amber)]' : danger ? 'text-[var(--ink-3)] hover:text-[var(--danger)]' : 'text-[var(--ink-3)] sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100'}`}>
      {children}
    </button>
  );
}

function MiniCalendar({ tasks, today, picked, onPick }: { tasks: Row[]; today: string; picked: string | null; onPick: (d: string) => void }) {
  const [ym, setYm] = useState(today.slice(0, 7));
  const [y, m] = ym.split('-').map(Number);
  const first = new Date(Date.UTC(y, m - 1, 1));
  const offset = (first.getUTCDay() + 6) % 7;
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const count = new Map<string, number>();
  for (const t of tasks) if (t.due_date?.startsWith(ym)) count.set(t.due_date, (count.get(t.due_date) ?? 0) + 1);
  const shift = (d: number) => { const n = new Date(Date.UTC(y, m - 1 + d, 1)); setYm(n.toISOString().slice(0, 7)); };
  return (
    <div className="m-card p-4">
      <div className="mb-2 flex items-center justify-between">
        <button onClick={() => shift(-1)} aria-label="เดือนก่อน" className="grid h-9 w-9 place-items-center rounded-full hover:bg-[var(--bg)]"><ChevronLeft size={18} /></button>
        <p className="text-sm font-bold text-[var(--ink)]">{first.toLocaleDateString('th-TH', { month: 'long', year: 'numeric', timeZone: 'UTC' })}</p>
        <button onClick={() => shift(1)} aria-label="เดือนถัดไป" className="grid h-9 w-9 place-items-center rounded-full hover:bg-[var(--bg)]"><ChevronRight size={18} /></button>
      </div>
      <div className="grid grid-cols-7 text-center text-[11px] text-[var(--ink-3)]">{['จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส', 'อา'].map((d) => <span key={d} className="py-1">{d}</span>)}</div>
      <div className="grid grid-cols-7 gap-0.5">
        {Array.from({ length: offset }, (_, i) => <span key={`b${i}`} />)}
        {Array.from({ length: days }, (_, i) => {
          const d = `${ym}-${String(i + 1).padStart(2, '0')}`;
          const n = count.get(d) ?? 0;
          const on = picked === d;
          return (
            <button key={d} onClick={() => onPick(d)} aria-label={`${thShort(d)} ${n} งาน`} aria-pressed={on}
              className={`num relative grid aspect-square place-items-center rounded-xl text-sm transition ${on ? 'bg-[var(--brand)] font-bold text-white' : d === today ? 'font-bold text-[var(--brand)] ring-2 ring-[var(--brand)]' : 'text-[var(--ink-2)] hover:bg-[var(--bg)]'}`}>
              {i + 1}
              {n > 0 && <span className={`absolute bottom-1 h-1.5 w-1.5 rounded-full ${on ? 'bg-white' : d < today ? 'bg-[var(--danger)]' : 'bg-[var(--brand)]'}`} />}
            </button>
          );
        })}
      </div>
    </div>
  );
}
