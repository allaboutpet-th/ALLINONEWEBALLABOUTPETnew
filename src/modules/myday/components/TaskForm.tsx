import { useState, useEffect, type FormEvent } from 'react';
import { Modal, Button, Badge } from '@/components/ui';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import type { Task, TaskPriority, TaskStatus, Profile } from '@/lib/types';
import { Star, Pin, Repeat, Bell } from 'lucide-react';
import { formatBangkokDate } from '@/lib/timezone';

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

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={task ? 'แก้ไขงาน' : 'งานใหม่'}
      subtitle={task ? task.title : 'สร้างงานใหม่ในระบบ'}
      size="lg"
      footer={
        <>
          <Button variant="tertiary" onClick={onClose}>ยกเลิก</Button>
          <Button onClick={handleSubmit} loading={saving} leftIcon={<span />}>
            {task ? 'บันทึก' : 'สร้างงาน'}
          </Button>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="rounded-card bg-error-50 p-3 text-sm text-error-700">
            {error}
          </div>
        )}

        <div>
          <label className="label-mono">ชื่องาน</label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="ระบุชื่องาน..."
            className="input-field mt-1"
            autoFocus
          />
        </div>

        <div>
          <label className="label-mono">รายละเอียด</label>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="รายละเอียดเพิ่มเติม..."
            rows={3}
            className="input-field mt-1 resize-none"
          />
        </div>

        <div>
          <label className="label-mono">ผู้รับผิดชอบ</label>
          <select
            multiple
            value={assigneeIds}
            onChange={(e) => setAssigneeIds(Array.from(e.target.selectedOptions).map((o) => o.value))}
            className="input-field mt-1 min-h-[80px]"
          >
            {profiles.map((p) => (
              <option key={p.id} value={p.id}>{p.full_name}</option>
            ))}
          </select>
          <p className="mt-1 text-xs text-surface-400">กด Ctrl/Cmd เพื่อเลือกหลายคน</p>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="label-mono">สถานะ</label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as TaskStatus)}
              className="input-field mt-1"
            >
              <option value="todo">รอทำ</option>
              <option value="doing">กำลังทำ</option>
              <option value="review">รอตรวจ</option>
              <option value="done">เสร็จแล้ว</option>
            </select>
          </div>
          <div>
            <label className="label-mono">ความสำคัญ</label>
            <div className="mt-1 flex gap-1.5">
              {PRIORITIES.map((p) => (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => setPriority(p.key)}
                  className={`flex-1 rounded-pill px-3 py-2 text-xs font-medium transition ${
                    priority === p.key ? p.color + ' ring-2 ring-primary-300' : 'bg-surface-50 text-surface-400 hover:bg-surface-100'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div>
          <label className="label-mono">หมวดหมู่</label>
          <div className="mt-1 flex flex-wrap gap-1.5">
            {CATEGORIES.map((c) => (
              <button
                key={c.key}
                type="button"
                onClick={() => setCategory(c.key)}
                className={`rounded-pill px-3 py-1.5 text-xs font-medium transition ${
                  category === c.key ? c.color + ' text-primary-900 ring-2 ring-primary-300' : 'bg-surface-50 text-surface-400 hover:bg-surface-100'
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="label-mono">กำหนดส่ง (วัน)</label>
            <input
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="input-field mt-1"
            />
          </div>
          <div>
            <label className="label-mono">เวลา</label>
            <input
              type="time"
              value={dueTime}
              onChange={(e) => setDueTime(e.target.value)}
              className="input-field mt-1"
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setIsPinned(!isPinned)}
            className={`flex items-center gap-1.5 rounded-pill px-3 py-2 text-xs font-medium transition ${
              isPinned ? 'bg-primary-900 text-primary-50' : 'bg-surface-50 text-surface-400 hover:bg-surface-100'
            }`}
          >
            <Pin className="h-3.5 w-3.5" />
            ปักหมุด
          </button>
          <button
            type="button"
            onClick={() => setIsStarred(!isStarred)}
            className={`flex items-center gap-1.5 rounded-pill px-3 py-2 text-xs font-medium transition ${
              isStarred ? 'bg-accent-500 text-white' : 'bg-surface-50 text-surface-400 hover:bg-surface-100'
            }`}
          >
            <Star className="h-3.5 w-3.5" />
            ดาว
          </button>
          <button
            type="button"
            onClick={() => setIsRecurring(!isRecurring)}
            className={`flex items-center gap-1.5 rounded-pill px-3 py-2 text-xs font-medium transition ${
              isRecurring ? 'bg-info-500 text-white' : 'bg-surface-50 text-surface-400 hover:bg-surface-100'
            }`}
          >
            <Repeat className="h-3.5 w-3.5" />
            ทำซ้ำ
          </button>
        </div>

        {isRecurring && (
          <div>
            <label className="label-mono">รูปแบบการทำซ้ำ</label>
            <div className="mt-1 flex gap-1.5">
              {RECURRENCE_PATTERNS.map((r) => (
                <button
                  key={r.key}
                  type="button"
                  onClick={() => setRecurrencePattern(r.key)}
                  className={`rounded-pill px-3 py-1.5 text-xs font-medium transition ${
                    recurrencePattern === r.key ? 'bg-info-100 text-info-700 ring-2 ring-primary-300' : 'bg-surface-50 text-surface-400 hover:bg-surface-100'
                  }`}
                >
                  {r.label}
                </button>
              ))}
            </div>
          </div>
        )}

        <div>
          <label className="flex items-center gap-2 text-sm text-surface-600">
            <input
              type="checkbox"
              checked={reminderEnabled}
              onChange={(e) => setReminderEnabled(e.target.checked)}
              className="accent-primary-900"
            />
            <Bell className="h-4 w-4 text-primary-500" />
            ตั้งค่าการแจ้งเตือน
          </label>
          {reminderEnabled && (
            <div className="mt-2 grid grid-cols-2 gap-4">
              <input
                type="date"
                value={reminderDate}
                onChange={(e) => setReminderDate(e.target.value)}
                className="input-field"
              />
              <input
                type="time"
                value={reminderTime}
                onChange={(e) => setReminderTime(e.target.value)}
                className="input-field"
              />
            </div>
          )}
        </div>

        {task && (
          <div className="flex items-center gap-2 border-t border-surface-100 pt-3">
            <Badge tone="neutral">
              สร้างเมื่อ {formatBangkokDate(task.created_at)}
            </Badge>
          </div>
        )}
      </form>
    </Modal>
  );
}
