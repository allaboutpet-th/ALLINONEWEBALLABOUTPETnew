import { useState, type DragEvent } from 'react';
import { Pin, Star, Clock, Calendar, Repeat, Bell } from 'lucide-react';
import { Badge } from '@/components/ui';
import type { Task, TaskStatus } from '@/lib/types';

interface KanbanBoardProps {
  tasks: Task[];
  onTaskClick: (task: Task) => void;
  onTaskDrop: (taskId: string, newStatus: TaskStatus) => void;
}

const COLUMNS: { key: TaskStatus; label: string; accent: string }[] = [
  { key: 'todo', label: 'รอทำ', accent: 'border-surface-300' },
  { key: 'doing', label: 'กำลังทำ', accent: 'border-info-400' },
  { key: 'review', label: 'รอตรวจ', accent: 'border-accent-400' },
  { key: 'done', label: 'เสร็จแล้ว', accent: 'border-success-400' },
];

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

const CATEGORY_COLORS: Record<string, string> = {
  general: 'bg-surface-200',
  sales: 'bg-primary-200',
  stock: 'bg-success-200',
  marketing: 'bg-accent-200',
  hr: 'bg-info-200',
  finance: 'bg-error-200',
};

function isOverdue(dueDate: string | null): boolean {
  if (!dueDate) return false;
  return new Date(dueDate) < new Date(new Date().toDateString());
}

export function KanbanBoard({ tasks, onTaskClick, onTaskDrop }: KanbanBoardProps) {
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dragOverCol, setDragOverCol] = useState<TaskStatus | null>(null);

  const handleDragStart = (e: DragEvent<HTMLDivElement>, taskId: string) => {
    setDraggedId(taskId);
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>, col: TaskStatus) => {
    e.preventDefault();
    setDragOverCol(col);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>, col: TaskStatus) => {
    e.preventDefault();
    if (draggedId) {
      onTaskDrop(draggedId, col);
    }
    setDraggedId(null);
    setDragOverCol(null);
  };

  const handleDragEnd = () => {
    setDraggedId(null);
    setDragOverCol(null);
  };

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
      {COLUMNS.map((col) => {
        const colTasks = tasks
          .filter((t) => t.status === col.key)
          .sort((a, b) => {
            if (a.is_pinned !== b.is_pinned) return a.is_pinned ? -1 : 1;
            if (a.is_starred !== b.is_starred) return a.is_starred ? -1 : 1;
            const priRank: Record<string, number> = { urgent: 0, high: 1, medium: 2, low: 3 };
            return priRank[a.priority] - priRank[b.priority];
          });

        return (
          <div
            key={col.key}
            onDragOver={(e) => handleDragOver(e, col.key)}
            onDrop={(e) => handleDrop(e, col.key)}
            onDragLeave={() => setDragOverCol(null)}
            className={`flex flex-col rounded-card border-t-4 bg-surface-soft p-3 transition ${
              col.accent
            } ${dragOverCol === col.key ? 'ring-2 ring-primary-300' : ''}`}
          >
            <div className="mb-3 flex items-center justify-between">
              <h3 className="font-display text-sm text-primary-900">{col.label}</h3>
              <span className="font-mono text-xs text-surface-400">{colTasks.length}</span>
            </div>

            <div className="flex-1 space-y-2 overflow-y-auto" style={{ maxHeight: '60vh' }}>
              {colTasks.length === 0 ? (
                <p className="py-8 text-center text-xs text-surface-300">ไม่มีงาน</p>
              ) : (
                colTasks.map((task) => {
                  const overdue = task.status !== 'done' && isOverdue(task.due_date);
                  return (
                    <div
                      key={task.id}
                      draggable
                      onDragStart={(e) => handleDragStart(e, task.id)}
                      onDragEnd={handleDragEnd}
                      onClick={() => onTaskClick(task)}
                      className={`cursor-pointer rounded-card bg-white p-3 shadow-card transition hover:shadow-[0_8px_40px_rgba(0,0,0,0.08)] ${
                        draggedId === task.id ? 'opacity-40' : ''
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            {task.is_pinned && <Pin className="h-3 w-3 shrink-0 text-primary-500" />}
                            {task.is_starred && <Star className="h-3 w-3 shrink-0 text-accent-500" fill="currentColor" />}
                            <p className={`text-sm font-medium ${task.status === 'done' ? 'text-surface-400 line-through' : 'text-primary-900'}`}>
                              {task.title}
                            </p>
                          </div>
                          {task.description && (
                            <p className="mt-1 line-clamp-2 text-xs text-surface-500">{task.description}</p>
                          )}
                        </div>
                      </div>

                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        <Badge tone={PRIORITY_TONES[task.priority]}>
                          {PRIORITY_LABELS[task.priority]}
                        </Badge>
                        <span className={`h-2 w-2 rounded-full ${CATEGORY_COLORS[task.category] ?? 'bg-surface-200'}`} />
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

                      {task.task_assignees && task.task_assignees.length > 0 && (
                        <div className="mt-2 flex -space-x-2">
                          {task.task_assignees.slice(0, 3).map((a) => (
                            <div
                              key={a.id}
                              className="flex h-6 w-6 items-center justify-center rounded-full border-2 border-white bg-primary-100 font-mono text-[9px] text-primary-700"
                              title={a.profile?.full_name ?? ''}
                            >
                              {(a.profile?.full_name ?? '?')[0]}
                            </div>
                          ))}
                          {task.task_assignees.length > 3 && (
                            <div className="flex h-6 w-6 items-center justify-center rounded-full border-2 border-white bg-surface-100 font-mono text-[9px] text-surface-500">
                              +{task.task_assignees.length - 3}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
