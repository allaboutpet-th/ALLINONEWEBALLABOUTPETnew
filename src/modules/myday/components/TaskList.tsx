import { Pin, Star, Calendar, Clock, Repeat, Bell, Check } from 'lucide-react';
import { Badge } from '@/components/ui';
import type { Task } from '@/lib/types';

interface TaskListProps {
  tasks: Task[];
  onTaskClick: (task: Task) => void;
  onToggleStatus: (task: Task) => void;
}

const STATUS_LABELS: Record<string, string> = {
  todo: 'รอทำ',
  doing: 'กำลังทำ',
  review: 'รอตรวจ',
  done: 'เสร็จแล้ว',
};

const STATUS_TONES: Record<string, 'neutral' | 'info' | 'warning' | 'success'> = {
  todo: 'neutral',
  doing: 'info',
  review: 'warning',
  done: 'success',
};

const PRIORITY_LABELS: Record<string, string> = {
  low: 'ต่ำ',
  medium: 'ปานกลาง',
  high: 'สูง',
  urgent: 'ด่วน',
};

const PRIORITY_TONES: Record<string, 'neutral' | 'info' | 'warning' | 'error'> = {
  low: 'neutral',
  medium: 'info',
  high: 'warning',
  urgent: 'error',
};

function isOverdue(dueDate: string | null): boolean {
  if (!dueDate) return false;
  return new Date(dueDate) < new Date(new Date().toDateString());
}

export function TaskList({ tasks, onTaskClick, onToggleStatus }: TaskListProps) {
  return (
    <div className="space-y-2">
      {tasks.length === 0 ? (
        <p className="py-12 text-center text-sm text-surface-400">ไม่มีงานในรายการ</p>
      ) : (
        tasks.map((task) => {
          const overdue = task.status !== 'done' && isOverdue(task.due_date);
          return (
            <div
              key={task.id}
              onClick={() => onTaskClick(task)}
              className="flex cursor-pointer items-center gap-3 rounded-card bg-white p-4 shadow-card transition hover:shadow-[0_8px_40px_rgba(0,0,0,0.06)]"
            >
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleStatus(task);
                }}
                className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 transition ${
                  task.status === 'done'
                    ? 'border-success-500 bg-success-500 text-white'
                    : 'border-surface-300 hover:border-primary-400'
                }`}
              >
                {task.status === 'done' && <Check className="h-3 w-3" />}
              </button>

              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  {task.is_pinned && <Pin className="h-3 w-3 shrink-0 text-primary-500" />}
                  {task.is_starred && <Star className="h-3 w-3 shrink-0 text-accent-500" fill="currentColor" />}
                  <p className={`truncate text-sm font-medium ${task.status === 'done' ? 'text-surface-400 line-through' : 'text-primary-900'}`}>
                    {task.title}
                  </p>
                </div>
                {task.description && (
                  <p className="mt-0.5 truncate text-xs text-surface-500">{task.description}</p>
                )}
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <Badge tone={STATUS_TONES[task.status]}>{STATUS_LABELS[task.status]}</Badge>
                <Badge tone={PRIORITY_TONES[task.priority]}>{PRIORITY_LABELS[task.priority]}</Badge>
                {task.due_date && (
                  <span className={`flex items-center gap-1 font-mono text-[10px] ${overdue ? 'text-error-600' : 'text-surface-400'}`}>
                    <Calendar className="h-3 w-3" />
                    {new Date(task.due_date).toLocaleDateString('th-TH', { day: '2-digit', month: 'short' })}
                  </span>
                )}
                {task.due_time && (
                  <span className="flex items-center gap-1 font-mono text-[10px] text-surface-400">
                    <Clock className="h-3 w-3" />
                    {task.due_time}
                  </span>
                )}
                {task.is_recurring && <Repeat className="h-3 w-3 text-info-400" />}
                {task.reminder_at && <Bell className="h-3 w-3 text-accent-400" />}
              </div>
            </div>
          );
        })
      )}
    </div>
  );
}
