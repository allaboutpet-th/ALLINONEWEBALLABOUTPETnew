import { useEffect, useState, useCallback, useMemo } from 'react';
import { Plus, LayoutGrid, List as ListIcon, Calendar as CalendarIcon, Star, Pin, Users } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { Button, Card, Badge, EmptyState } from '@/components/ui';
import type { Task, TaskStatus, AttendanceRecord, LeaveRequest, Profile } from '@/lib/types';
import { KanbanBoard } from './components/KanbanBoard';
import { TaskList } from './components/TaskList';
import { TaskForm } from './components/TaskForm';
import { MyCalendar } from './components/MyCalendar';
import { bangkokToday, toBangkokDate } from '@/lib/timezone';

type TabKey = 'today' | 'week' | 'month' | 'overdue' | 'pending' | 'done' | 'all' | 'mine';
type ViewMode = 'kanban' | 'list' | 'calendar';

const TABS: { key: TabKey; label: string }[] = [
  { key: 'today', label: 'วันนี้' },
  { key: 'mine', label: 'ของฉัน' },
  { key: 'pending', label: 'รอดำเนินการ' },
  { key: 'overdue', label: 'ค้าง' },
  { key: 'done', label: 'เสร็จแล้ว' },
];

function startOfWeek(d: Date): Date {
  const r = new Date(d);
  const day = r.getDay();
  r.setDate(r.getDate() - day);
  r.setHours(0, 0, 0, 0);
  return r;
}

function endOfWeek(d: Date): Date {
  const r = startOfWeek(d);
  r.setDate(r.getDate() + 6);
  r.setHours(23, 59, 59, 999);
  return r;
}

export function MyDay() {
  const { user, activeBranch, access, hasRole, userBranchIds } = useAuth();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [leaveRequests, setLeaveRequests] = useState<LeaveRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<TabKey>('mine');
  const [viewMode, setViewMode] = useState<ViewMode>('kanban');
  const [formOpen, setFormOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [selectedUserId, setSelectedUserId] = useState('');

  const isSuperAdmin = hasRole(['super_admin', 'owner']);
  const canViewOthers = access.my_day === 'full';
  const canViewAll = isSuperAdmin;
  const targetUserId = selectedUserId || user?.id || '';

  const loadData = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setLoadError(null);

    let taskQuery = supabase
      .from('tasks')
      .select('*, task_assignees(user_id, profile:profiles(id, full_name))')
      .eq('is_active', true)
      .order('created_at', { ascending: false });

    const [tasksRes, attRes, leaveRes] = await Promise.all([
      taskQuery,
      supabase
        .from('attendance')
        .select('*')
        .eq('user_id', targetUserId)
        .order('check_in_at', { ascending: false })
        .limit(90),
      supabase
        .from('leave_requests')
        .select('*')
        .eq('user_id', targetUserId)
        .eq('status', 'approved')
        .order('start_date', { ascending: false })
        .limit(30),
    ]);

    if (tasksRes.data) setTasks(tasksRes.data as unknown as Task[]);
    if (tasksRes.error) setLoadError(`โหลดงานไม่สำเร็จ: ${tasksRes.error.message}`);
    if (attRes.data) setAttendance(attRes.data as AttendanceRecord[]);
    if (leaveRes.data) setLeaveRequests(leaveRes.data as LeaveRequest[]);
    setLoading(false);
  }, [user, targetUserId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (!canViewOthers) return;
    const loadProfiles = async () => {
      let q = supabase.from('profiles').select('*').eq('status', 'active').order('full_name');
      if (!canViewAll && userBranchIds && userBranchIds.length > 0) {
        const { data: branchUsers } = await supabase
          .from('user_branches')
          .select('user_id')
          .in('branch_id', userBranchIds);
        const userIds = (branchUsers ?? []).map((ub: { user_id: string }) => ub.user_id);
        if (userIds.length > 0) {
          q = q.in('id', userIds);
        } else {
          setProfiles([]);
          return;
        }
      }
      const { data } = await q;
      setProfiles((data ?? []) as Profile[]);
    };
    loadProfiles();
  }, [canViewOthers, canViewAll, userBranchIds]);

  const today = bangkokToday();
  const _todayBD = new Date(today + 'T00:00:00+07:00');
  const weekStart = toBangkokDate(startOfWeek(_todayBD));
  const weekEnd = toBangkokDate(endOfWeek(_todayBD));
  const monthStart = toBangkokDate(new Date(_todayBD.getFullYear(), _todayBD.getMonth(), 1));
  const monthEnd = toBangkokDate(new Date(_todayBD.getFullYear(), _todayBD.getMonth() + 1, 0));

  const filteredTasks = useMemo(() => {
    let result = tasks;

    if (activeTab === 'today') {
      result = result.filter((t) => t.due_date === today || (t.status !== 'done' && !t.due_date));
    } else if (activeTab === 'week') {
      result = result.filter((t) =>
        t.due_date && t.due_date >= weekStart && t.due_date <= weekEnd,
      );
    } else if (activeTab === 'month') {
      result = result.filter((t) =>
        t.due_date && t.due_date >= monthStart && t.due_date <= monthEnd,
      );
    } else if (activeTab === 'pending') {
      result = result.filter((t) => t.status === 'todo' || t.status === 'in_progress');
    } else if (activeTab === 'overdue') {
      result = result.filter((t) =>
        t.status !== 'done' && t.due_date && t.due_date < today,
      );
    } else if (activeTab === 'mine') {
      result = result.filter((t) =>
        t.created_by === user?.id || (t as unknown as { task_assignees?: { user_id?: string }[] }).task_assignees?.some((a) => a.user_id === user?.id),
      );
    } else if (activeTab === 'done') {
      result = result.filter((t) => t.status === 'done');
    }

    return result.sort((a, b) => {
      if (a.is_pinned !== b.is_pinned) return a.is_pinned ? -1 : 1;
      if (a.is_starred !== b.is_starred) return a.is_starred ? -1 : 1;
      const priRank: Record<string, number> = { urgent: 0, high: 1, medium: 2, low: 3 };
      return priRank[a.priority] - priRank[b.priority];
    });
  }, [tasks, activeTab, today, weekStart, weekEnd, monthStart, monthEnd]);

  const tabCounts = useMemo(() => {
    const counts: Record<TabKey, number> = { today: 0, week: 0, month: 0, overdue: 0, pending: 0, done: 0, all: 0, mine: 0 };
    const myId = user?.id;
    for (const t of tasks) {
      counts.all++;
      const isMine = t.created_by === myId || (t as unknown as { task_assignees?: { user_id?: string }[] }).task_assignees?.some((a) => a.user_id === myId);
      if (isMine) counts.mine++;
      if (t.due_date === today || (t.status !== 'done' && !t.due_date)) counts.today++;
      if (t.due_date && t.due_date >= weekStart && t.due_date <= weekEnd) counts.week++;
      if (t.due_date && t.due_date >= monthStart && t.due_date <= monthEnd) counts.month++;
      if (t.status === 'todo' || t.status === 'in_progress') counts.pending++;
      if (t.status !== 'done' && t.due_date && t.due_date < today) counts.overdue++;
      if (t.status === 'done') counts.done++;
    }
    return counts;
  }, [tasks, today, weekStart, weekEnd, monthStart, monthEnd, user?.id]);

  const handleTaskClick = (task: Task) => {
    setEditingTask(task);
    setFormOpen(true);
  };

  const handleNewTask = () => {
    setEditingTask(null);
    setFormOpen(true);
  };

  const handleTaskDrop = async (taskId: string, newStatus: TaskStatus) => {
    const task = tasks.find((t) => t.id === taskId);
    if (!task || task.status === newStatus) return;

    const { error } = await supabase
      .from('tasks')
      .update({
        status: newStatus,
        completed_at: newStatus === 'done' ? new Date().toISOString() : null,
      })
      .eq('id', taskId);

    if (!error) {
      setTasks((prev) =>
        prev.map((t) =>
          t.id === taskId
            ? { ...t, status: newStatus, completed_at: newStatus === 'done' ? new Date().toISOString() : null }
            : t,
        ),
      );
    }
  };

  const handleToggleStatus = async (task: Task) => {
    const newStatus: TaskStatus = task.status === 'done' ? 'todo' : 'done';
    await handleTaskDrop(task.id, newStatus);
  };

  const handleSaved = () => {
    loadData();
  };

  const branchLabel = activeBranch ? activeBranch.name : 'ทุกสาขา';

  return (
    <div className="myday-page space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between gap-4">
        <div>
          <p className="label-mono">งานของฉัน</p>
          <h2 className="section-heading">
            <span className="font-display">งาน</span>ของฉัน
          </h2>
          <p className="mt-1 text-sm text-surface-500">{branchLabel}</p>
        </div>
        <div className="flex items-center gap-3">
          {canViewOthers && (
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-surface-400" />
              <select
                value={selectedUserId}
                onChange={(e) => setSelectedUserId(e.target.value)}
                className="input-field text-sm w-48"
              >
                <option value="">งานของฉัน</option>
                {profiles.filter((p) => p.id !== user?.id).map((p) => (
                  <option key={p.id} value={p.id}>{p.full_name}</option>
                ))}
              </select>
            </div>
          )}
          <Button onClick={handleNewTask} leftIcon={<Plus className="h-4 w-4" />}>
            งานใหม่
          </Button>
        </div>
      </div>

      {/* Tab bar with live counts */}
      <div className="flex items-center gap-1 overflow-x-auto border-b border-surface-200 pb-px">
        {TABS.map((tab) => (
          <button
            key={tab.key}
            onClick={() => setActiveTab(tab.key)}
            className={`flex items-center gap-2 whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-medium transition ${
              activeTab === tab.key
                ? 'border-primary-900 text-primary-900'
                : 'border-transparent text-surface-500 hover:text-primary-700'
            }`}
          >
            {tab.label}
            <span className={`flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 font-mono text-[10px] ${
              activeTab === tab.key ? 'bg-primary-900 text-primary-50' : 'bg-surface-100 text-surface-400'
            }`}>
              {tabCounts[tab.key]}
            </span>
          </button>
        ))}
      </div>

      {/* View mode toggle */}
      <div className="flex items-center justify-between">
        <div className="flex rounded-pill bg-surface-soft p-1">
          {[
            { key: 'kanban' as const, icon: LayoutGrid, label: 'คอลัมน์งาน' },
            { key: 'list' as const, icon: ListIcon, label: 'รายการ' },
            { key: 'calendar' as const, icon: CalendarIcon, label: 'ปฏิทิน' },
          ].map((v) => (
            <button
              key={v.key}
              onClick={() => setViewMode(v.key)}
              className={`flex items-center gap-1.5 rounded-pill px-4 py-1.5 text-xs font-medium transition ${
                viewMode === v.key ? 'bg-primary-900 text-primary-50 shadow-primary-btn' : 'text-surface-600 hover:text-primary-700'
              }`}
            >
              <v.icon className="h-3.5 w-3.5" />
              {v.label}
            </button>
          ))}
        </div>

        {viewMode !== 'calendar' && (
          <div className="flex items-center gap-2">
            <Badge tone="neutral" dot>{filteredTasks.length} งาน</Badge>
          </div>
        )}
      </div>

      {/* Content */}
      {loading ? (
        <div className="flex items-center justify-center py-16">
          <div className="h-6 w-6 animate-spin rounded-full border-2 border-primary-900 border-t-transparent" />
        </div>
      ) : loadError ? (
        <Card className="border-error-200 bg-error-50/40 p-6">
          <p className="text-sm font-medium text-error-700">{loadError}</p>
          <button onClick={loadData} className="mt-3 text-xs font-semibold text-error-700 underline">ลองโหลดอีกครั้ง</button>
        </Card>
      ) : viewMode === 'kanban' ? (
        <KanbanBoard tasks={filteredTasks} onTaskClick={handleTaskClick} onTaskDrop={handleTaskDrop} />
      ) : viewMode === 'list' ? (
        <Card>
          {filteredTasks.length === 0 ? (
            <EmptyState
              icon={<Star className="h-8 w-8" />}
              title="ยังไม่มีงาน"
              description="สร้างงานใหม่เพื่อเริ่มจัดการงานประจำวันของคุณ"
              action={<Button onClick={handleNewTask} leftIcon={<Plus className="h-4 w-4" />}>งานใหม่</Button>}
            />
          ) : (
            <TaskList tasks={filteredTasks} onTaskClick={handleTaskClick} onToggleStatus={handleToggleStatus} />
          )}
        </Card>
      ) : (
        <Card className="p-6">
          <MyCalendar
            tasks={tasks}
            attendance={attendance}
            leaveRequests={leaveRequests}
            onTaskClick={handleTaskClick}
          />
        </Card>
      )}

      {/* Task form modal */}
      <TaskForm
        open={formOpen}
        onClose={() => setFormOpen(false)}
        onSaved={handleSaved}
        task={editingTask}
      />
    </div>
  );
}
