import { useState, useEffect, type FormEvent } from 'react';
import { Modal, Button, Callout } from '@/components/ui';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import type { Task, TaskPriority, TaskStatus, Profile } from '@/lib/types';
import { Star, Pin, Repeat, Bell, Pencil, ListPlus, CalendarDays, Flag, Users, CircleDot, Tag, Sparkles, Check } from 'lucide-react';
import { formatBangkokDate, bangkokToday } from '@/lib/timezone';

const PRI_HEX: Record<TaskPriority, string> = { low: '#94A3B8', medium: '#2F7CF6', high: '#F59E0B', urgent: '#E5383B' };
const STATUSES: [TaskStatus, string][] = [['todo', 'รอทำ'], ['doing', 'กำลังทำ'], ['review', 'รอตรวจ'], ['done', 'เสร็จแล้ว']];

interface TaskFormProps {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  task?: Task | null;
}

const PRIORITIES: { key: TaskPriority; label: string; color: string }[] = [
  { key: 'low', label: 'ต่ำ', color: 'bg-surface-100 text-surface-600' },
  { key: 'medium', label: 'ปานกลาง', color: 'bg-info-100 text-info-700' },
  { key: 'high', label: 'สูง', color: 'bg-accent-100 text-accent-800' },
  { key: 'urgent', label: 'ด่วน', color: 'bg-error-100 text-error-700' },
];

const CATEGORIES = [
  { key: 'general', label: 'ทั่วไป', color: 'bg-surface-100' },
  { key: 'sales', label: 'ยอดขาย', color: 'bg-primary-100' },
  { key: 'stock', label: 'สต๊อก', color: 'bg-success-100' },
  { key: 'marketing', label: 'การตลาด', color: 'bg-accent-100' },
  { key: 'hr', label: 'พนักงาน', color: 'bg-info-100' },
  { key: 'finance', label: 'การเงิน', color: 'bg-error-100' },
];

const RECURRENCE_PATTERNS = [
  { key: 'daily', label: 'ทุกวัน' },
  { key: 'weekly', label: 'ทุกสัปดาห์' },
  { key: 'monthly', label: 'ทุกเดือน' },
];

export function TaskForm({ open, onClose, onSaved, task }: TaskFormProps) {
  const { activeBranch, user } = useAuth();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [assigneeIds, setAssigneeIds] = useState<string[]>([]);

  const [title, setTitle] = useState(task?.title ?? '');
  const [description, setDescription] = useState(task?.description ?? '');
  const [status, setStatus] = useState<TaskStatus>(task?.status ?? 'todo');
  const [priority, setPriority] = useState<TaskPriority>(task?.priority ?? 'medium');
  const [category, setCategory] = useState(task?.category ?? 'general');
  const [dueDate, setDueDate] = useState(task?.due_date ?? '');
  const [dueTime, setDueTime] = useState(task?.due_time ?? '');
  const [isRecurring, setIsRecurring] = useState(task?.is_recurring ?? false);
  const [recurrencePattern, setRecurrencePattern] = useState(task?.recurrence_pattern ?? 'daily');
  const [isPinned, setIsPinned] = useState(task?.is_pinned ?? false);
  const [isStarred, setIsStarred] = useState(task?.is_starred ?? false);
  const [reminderEnabled, setReminderEnabled] = useState(!!task?.reminder_at);
  const [reminderDate, setReminderDate] = useState(
    task?.reminder_at ? task.reminder_at.split('T')[0] : '',
  );
  const [reminderTime, setReminderTime] = useState(
    task?.reminder_at ? task.reminder_at.split('T')[1]?.slice(0, 5) ?? '' : '',
  );

  useEffect(() => {
    if (!open) return;
    setTitle(task?.title ?? '');
    setDescription(task?.description ?? '');
    setStatus(task?.status ?? 'todo');
    setPriority(task?.priority ?? 'medium');
    setCategory(task?.category ?? 'general');
    setDueDate(task?.due_date ?? '');
    setDueTime(task?.due_time ?? '');
    setIsRecurring(task?.is_recurring ?? false);
    setRecurrencePattern(task?.recurrence_pattern ?? 'daily');
    setIsPinned(task?.is_pinned ?? false);
    setIsStarred(task?.is_starred ?? false);
    setReminderEnabled(!!task?.reminder_at);
    setReminderDate(task?.reminder_at ? task.reminder_at.split('T')[0] : '');
    setReminderTime(task?.reminder_at ? task.reminder_at.split('T')[1]?.slice(0, 5) ?? '' : '');
    setError(null);
    const loadProfiles = async () => {
      const { data, error: profilesError } = await supabase.from('profiles').select('*').eq('status', 'active').order('full_name');
      if (profilesError) setError('โหลดรายชื่อผู้รับผิดชอบไม่สำเร็จ แต่ยังสร้างงานได้');
      setProfiles((data ?? []) as Profile[]);
    };
    loadProfiles();
    setAssigneeIds(task?.task_assignees?.map((a) => a.user_id) ?? (user ? [user.id] : []));
  }, [open, task, user]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSaving(true);
    setError(null);

    const reminderAt = reminderEnabled && reminderDate
      ? new Date(`${reminderDate}T${reminderTime || '09:00'}`).toISOString()
      : null;

    const payload = {
      title: title.trim(),
      description: description.trim() || null,
      status,
      priority,
      category,
      due_date: dueDate || null,
      due_time: dueTime || null,
      reminder_at: reminderAt,
      is_recurring: isRecurring,
      recurrence_pattern: isRecurring ? recurrencePattern : null,
      is_pinned: isPinned,
      is_starred: isStarred,
      created_by: user?.id,
      branch_id: activeBranch?.id ?? null,
      completed_at: status === 'done' ? (task?.completed_at ?? new Date().toISOString()) : null,
    };

    try {
      let taskId = task?.id;
      if (task) {
        const { error: updateError } = await supabase
          .from('tasks')
          .update(payload)
          .eq('id', task.id);
        if (updateError) throw updateError;
      } else {
        const { data: inserted, error: insertError } = await supabase
          .from('tasks')
          .insert(payload)
          .select('id')
          .single();
        if (insertError) throw insertError;
        taskId = inserted.id;
      }
      if (taskId) {
        const { error: deleteAssigneesError } = await supabase.from('task_assignees').delete().eq('task_id', taskId);
        if (deleteAssigneesError) throw deleteAssigneesError;
        if (assigneeIds.length > 0) {
          const { error: assigneeError } = await supabase.from('task_assignees').insert(
            assigneeIds.map((uid) => ({ task_id: taskId, user_id: uid })),
          );
          if (assigneeError) throw assigneeError;
        }
      }
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'เกิดข้อผิดพลาด');
    } finally {
      setSaving(false);
    }
  };

  const today = bangkokToday();
  const plus = (n: number) => { const d = new Date(`${today}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const quickDates: [string, string][] = [['วันนี้', today], ['พรุ่งนี้', plus(1)], ['สัปดาห์หน้า', plus(7)], ['ไม่กำหนด', '']];
  const [who, setWho] = useState('');
  const people = [...profiles].sort((a, b) => Number(b.id === user?.id) - Number(a.id === user?.id))
    .filter((p) => !who.trim() || (p.full_name ?? '').toLowerCase().includes(who.trim().toLowerCase()));
  const toggleWho = (id: string) => setAssigneeIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));
  const chip = (on: boolean) => `inline-flex min-h-[38px] items-center gap-1.5 rounded-full px-3.5 text-sm font-semibold transition active:scale-95 ${on ? 'text-white shadow-[0_6px_14px_rgb(var(--brand-rgb)/.28)]' : 'bg-[var(--bg)] text-[var(--ink-2)] hover:text-[var(--ink)]'}`;
  const onStyle = (on: boolean) => (on ? { background: 'var(--brand-grad)' } : undefined);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={task ? 'แก้ไขงาน' : 'งานใหม่'}
      subtitle={task ? `สร้างเมื่อ ${formatBangkokDate(task.created_at)}` : 'ใส่แค่ชื่องานก็สร้างได้ ที่เหลือไม่บังคับ'}
      icon={task ? <Pencil className="h-6 w-6" /> : <ListPlus className="h-6 w-6" />}
      size="lg"
      footer={
        <>
          <Button variant="tertiary" onClick={onClose}>ยกเลิก</Button>
          <Button onClick={handleSubmit} loading={saving} disabled={!title.trim()}>
            {task ? 'บันทึก' : 'สร้างงาน'}
          </Button>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        {error && <Callout tone="danger">{error}</Callout>}

        {/* What */}
        <div className="rounded-2xl bg-[var(--bg)] p-4 focus-within:ring-2 focus-within:ring-[var(--brand)]">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="ต้องทำอะไร?"
            aria-label="ชื่องาน"
            className="w-full !border-0 bg-transparent p-0 text-[20px] font-bold text-[var(--ink)] !shadow-none !outline-none !ring-0 placeholder:text-[var(--ink-3)]"
            autoFocus
          />
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="รายละเอียดเพิ่มเติม (ไม่บังคับ)"
            aria-label="รายละเอียด"
            rows={2}
            className="mt-2 w-full resize-none !border-0 bg-transparent p-0 text-[15px] leading-relaxed text-[var(--ink-2)] !shadow-none !outline-none !ring-0 placeholder:text-[var(--ink-3)]"
          />
        </div>

        <Field icon={CalendarDays} label="กำหนดส่ง">
          <div className="flex flex-wrap gap-2">
            {quickDates.map(([label, v]) => (
              <button key={label} type="button" onClick={() => setDueDate(v)} className={chip(dueDate === v)} style={onStyle(dueDate === v)}>{label}</button>
            ))}
          </div>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} aria-label="วันที่" className="m-input num" />
            <input type="time" value={dueTime} onChange={(e) => setDueTime(e.target.value)} aria-label="เวลา" className="m-input num" />
          </div>
        </Field>

        <Field icon={Flag} label="ความสำคัญ">
          <div className="grid grid-cols-4 gap-2">
            {PRIORITIES.map((p) => {
              const on = priority === p.key;
              return (
                <button key={p.key} type="button" onClick={() => setPriority(p.key)} aria-pressed={on}
                  className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-2xl text-sm font-bold transition active:scale-95"
                  style={on ? { background: PRI_HEX[p.key], color: '#fff', boxShadow: `0 6px 14px ${PRI_HEX[p.key]}55` } : { background: 'var(--bg)', color: PRI_HEX[p.key] }}>
                  <Flag size={14} /> {p.label}
                </button>
              );
            })}
          </div>
        </Field>

        <Field icon={Users} label={`ผู้รับผิดชอบ${assigneeIds.length ? ` · เลือกแล้ว ${assigneeIds.length} คน` : ''}`}>
          {profiles.length > 8 && (
            <input value={who} onChange={(e) => setWho(e.target.value)} placeholder="ค้นหาชื่อ" aria-label="ค้นหาผู้รับผิดชอบ" className="m-input mb-2" />
          )}
          <div className="flex max-h-[148px] flex-wrap gap-2 overflow-y-auto p-0.5">
            {people.map((p) => {
              const on = assigneeIds.includes(p.id);
              return (
                <button key={p.id} type="button" onClick={() => toggleWho(p.id)} aria-pressed={on} className={chip(on)} style={onStyle(on)}>
                  <span className={`grid h-6 w-6 place-items-center rounded-full text-[11px] font-bold ${on ? 'bg-white/25' : 'bg-[var(--surface)] text-[var(--brand)]'}`}>
                    {on ? <Check size={13} strokeWidth={3} /> : (p.full_name ?? '?').charAt(0)}
                  </span>
                  {p.id === user?.id ? 'ฉัน' : p.full_name}
                </button>
              );
            })}
            {people.length === 0 && <p className="text-sm text-[var(--ink-3)]">ไม่พบรายชื่อ</p>}
          </div>
        </Field>

        <div className="grid gap-5 sm:grid-cols-2">
          <Field icon={CircleDot} label="สถานะ">
            <div className="grid grid-cols-2 gap-2">
              {STATUSES.map(([k, label]) => (
                <button key={k} type="button" onClick={() => setStatus(k)} className={`${chip(status === k)} justify-center`} style={onStyle(status === k)}>{label}</button>
              ))}
            </div>
          </Field>
          <Field icon={Tag} label="หมวดหมู่">
            <div className="flex flex-wrap gap-2">
              {CATEGORIES.map((c) => (
                <button key={c.key} type="button" onClick={() => setCategory(c.key)} className={chip(category === c.key)} style={onStyle(category === c.key)}>{c.label}</button>
              ))}
            </div>
          </Field>
        </div>

        <Field icon={Sparkles} label="ตัวเลือกเพิ่มเติม">
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setIsPinned(!isPinned)} aria-pressed={isPinned} className={chip(isPinned)} style={onStyle(isPinned)}><Pin size={15} /> ปักหมุด</button>
            <button type="button" onClick={() => setIsStarred(!isStarred)} aria-pressed={isStarred} className={chip(isStarred)} style={onStyle(isStarred)}><Star size={15} /> ติดดาว</button>
            <button type="button" onClick={() => setIsRecurring(!isRecurring)} aria-pressed={isRecurring} className={chip(isRecurring)} style={onStyle(isRecurring)}><Repeat size={15} /> ทำซ้ำ</button>
            <button type="button" onClick={() => setReminderEnabled(!reminderEnabled)} aria-pressed={reminderEnabled} className={chip(reminderEnabled)} style={onStyle(reminderEnabled)}><Bell size={15} /> แจ้งเตือน</button>
          </div>
          {isRecurring && (
            <div className="mt-3 rounded-2xl bg-[var(--bg)] p-3">
              <p className="mb-2 text-sm text-[var(--ink-2)]">ทำซ้ำทุก… (กดเสร็จแล้วจะสร้างรอบถัดไปให้อัตโนมัติ)</p>
              <div className="flex gap-2">
                {RECURRENCE_PATTERNS.map((r) => (
                  <button key={r.key} type="button" onClick={() => setRecurrencePattern(r.key)} className={`${chip(recurrencePattern === r.key)} ${recurrencePattern === r.key ? '' : '!bg-[var(--surface)]'}`} style={onStyle(recurrencePattern === r.key)}>{r.label}</button>
                ))}
              </div>
            </div>
          )}
          {reminderEnabled && (
            <div className="mt-3 grid grid-cols-2 gap-2 rounded-2xl bg-[var(--bg)] p-3">
              <input type="date" value={reminderDate} onChange={(e) => setReminderDate(e.target.value)} aria-label="วันแจ้งเตือน" className="m-input num" />
              <input type="time" value={reminderTime} onChange={(e) => setReminderTime(e.target.value)} aria-label="เวลาแจ้งเตือน" className="m-input num" />
            </div>
          )}
        </Field>
      </form>
    </Modal>
  );
}

function Field({ icon: Icon, label, children }: { icon: typeof Flag; label: string; children: React.ReactNode }) {
  return (
    <section>
      <p className="mb-2 flex items-center gap-1.5 text-sm font-bold text-[var(--ink)]"><Icon size={16} className="text-[var(--brand)]" /> {label}</p>
      {children}
    </section>
  );
}
