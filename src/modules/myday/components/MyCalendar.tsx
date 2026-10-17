import { useState, useMemo } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Badge } from '@/components/ui';
import type { Task, AttendanceRecord, LeaveRequest } from '@/lib/types';
import { bangkokToday, toBangkokDate } from '@/lib/timezone';

interface MyCalendarProps {
  tasks: Task[];
  attendance: AttendanceRecord[];
  leaveRequests: LeaveRequest[];
  onTaskClick: (task: Task) => void;
}

const WEEKDAYS = ['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'];
const MONTHS = [
  'มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน',
  'กรกฎาคม', 'สสิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม',
];

const LEAVE_COLORS: Record<string, string> = {
  sick: 'bg-error-100 text-error-700',
  personal: 'bg-accent-100 text-accent-800',
  vacation: 'bg-success-100 text-success-700',
};

const LEAVE_LABELS: Record<string, string> = {
  sick: 'ลาป่วย',
  personal: 'ลากิจ',
  vacation: 'ลาพักร้อน',
};

const CATEGORY_COLORS: Record<string, string> = {
  general: 'bg-surface-100 text-surface-600',
  sales: 'bg-primary-100 text-primary-700',
  stock: 'bg-success-100 text-success-700',
  marketing: 'bg-accent-100 text-accent-800',
  hr: 'bg-info-100 text-info-700',
  finance: 'bg-error-100 text-error-700',
  cs: 'bg-warning-100 text-warning-700',
  admin: 'bg-neutral-100 text-neutral-700',
};

const CATEGORY_LABELS: Record<string, string> = {
  general: 'ทั่วไป',
  sales: 'ยอดขาย',
  stock: 'สต็อก',
  marketing: 'การตลาด',
  hr: 'พนักงาน',
  finance: 'การเงิน',
  cs: 'บริการลูกค้า',
  admin: 'ธุรการ',
};

export function MyCalendar({ tasks, attendance, leaveRequests, onTaskClick }: MyCalendarProps) {
  const [currentDate, setCurrentDate] = useState(new Date());

  const year = currentDate.getFullYear();
  const month = currentDate.getMonth();

  const daysInMonth = useMemo(() => {
    const firstDay = new Date(year, month, 1);
    const lastDay = new Date(year, month + 1, 0);
    const startOffset = firstDay.getDay();
    const totalDays = lastDay.getDate();
    const cells: (Date | null)[] = [];
    for (let i = 0; i < startOffset; i++) cells.push(null);
    for (let d = 1; d <= totalDays; d++) cells.push(new Date(year, month, d));
    return cells;
  }, [year, month]);

  const tasksByDate = useMemo(() => {
    const map = new Map<string, Task[]>();
    for (const t of tasks) {
      if (!t.due_date) continue;
      const key = t.due_date;
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(t);
    }
    return map;
  }, [tasks]);

  const attendanceByDate = useMemo(() => {
    const map = new Map<string, AttendanceRecord>();
    for (const a of attendance) {
      if (!a.check_in_at) continue;
      const dateStr = a.check_in_at.split('T')[0];
      map.set(dateStr, a);
    }
    return map;
  }, [attendance]);

  const leaveByDateRange = useMemo(() => {
    const ranges: { start: string; end: string; type: string; status: string }[] = [];
    for (const lr of leaveRequests) {
      if (lr.status === 'approved') {
        ranges.push({ start: lr.start_date, end: lr.end_date, type: lr.leave_type, status: lr.status });
      }
    }
    return ranges;
  }, [leaveRequests]);

  const isOnLeave = (date: Date): { type: string } | null => {
    const dateStr = toBangkokDate(date);
    for (const r of leaveByDateRange) {
      if (dateStr >= r.start && dateStr <= r.end) {
        return { type: r.type };
      }
    }
    return null;
  };

  const prevMonth = () => setCurrentDate(new Date(year, month - 1, 1));
  const nextMonth = () => setCurrentDate(new Date(year, month + 1, 1));
  const goToday = () => setCurrentDate(new Date());

  const today = bangkokToday();

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <button onClick={prevMonth} className="rounded-pill p-2 text-surface-500 transition hover:bg-surface-100">
            <ChevronLeft className="h-4 w-4" />
          </button>
          <h3 className="font-display text-lg text-primary-900">
            {MONTHS[month]} {year + 543}
          </h3>
          <button onClick={nextMonth} className="rounded-pill p-2 text-surface-500 transition hover:bg-surface-100">
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
        <button onClick={goToday} className="rounded-pill bg-surface-100 px-4 py-1.5 text-xs font-medium text-surface-600 transition hover:bg-surface-200">
          วันนี้
        </button>
      </div>

      <div className="grid grid-cols-7 gap-1">
        {WEEKDAYS.map((d) => (
          <div key={d} className="py-2 text-center font-mono text-[10px] uppercase tracking-wider text-surface-400">
            {d}
          </div>
        ))}

        {daysInMonth.map((date, i) => {
          if (!date) return <div key={i} className="min-h-[80px] rounded-card bg-surface-50/50" />;
          const dateStr = toBangkokDate(date);
          const dayTasks = tasksByDate.get(dateStr) ?? [];
          const att = attendanceByDate.get(dateStr);
          const leave = isOnLeave(date);
          const isToday = dateStr === today;

          return (
            <div
              key={i}
              className={`min-h-[80px] rounded-card border p-1.5 transition hover:shadow-card ${
                isToday ? 'border-primary-400 bg-primary-50/20' : 'border-surface-100 bg-white'
              }`}
            >
              <div className="mb-1 flex items-center justify-between">
                <span className={`font-mono text-[10px] ${isToday ? 'font-bold text-primary-700' : 'text-surface-400'}`}>
                  {date.getDate()}
                </span>
                {att && (
                  <span className={`h-1.5 w-1.5 rounded-full ${att.is_late ? 'bg-error-500' : 'bg-success-500'}`} />
                )}
              </div>

              {leave && (
                <div className={`mb-1 rounded-pill px-1.5 py-0.5 text-center font-mono text-[8px] ${LEAVE_COLORS[leave.type] ?? ''}`}>
                  {LEAVE_LABELS[leave.type] ?? leave.type}
                </div>
              )}

              {att && (
                <div className="mb-1 rounded-pill bg-surface-100 px-1.5 py-0.5 text-center font-mono text-[8px] text-surface-600">
                  {att.check_in_at ? new Date(att.check_in_at).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' }) : ''}
                  {att.check_out_at && `-${new Date(att.check_out_at).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' })}`}
                </div>
              )}

              {dayTasks.slice(0, 2).map((t) => (
                <div
                  key={t.id}
                  onClick={() => onTaskClick(t)}
                  className={`mb-0.5 cursor-pointer truncate rounded-pill px-1.5 py-0.5 text-[9px] transition hover:opacity-80 ${CATEGORY_COLORS[t.category ?? 'general'] ?? CATEGORY_COLORS.general}`}
                >
                  {t.is_pinned && '📌 '}{t.title}
                </div>
              ))}
              {dayTasks.length > 2 && (
                <p className="font-mono text-[8px] text-surface-400">+{dayTasks.length - 2} งาน</p>
              )}
            </div>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-3 border-t border-surface-100 pt-3">
        <span className="label-mono">สัญลักษณ์:</span>
        <div className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-primary-400" />
          <span className="text-xs text-surface-500">มีกะ</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-surface-300" />
          <span className="text-xs text-surface-500">วันหยุด</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="h-1.5 w-1.5 rounded-full bg-success-500" />
          <span className="text-xs text-surface-500">เข้าออกงาน</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="h-1.5 w-1.5 rounded-full bg-error-500" />
          <span className="text-xs text-surface-500">มาสาย</span>
        </div>
        <Badge tone="error" className="text-[10px]">ลาป่วย</Badge>
        <Badge tone="warning" className="text-[10px]">ลากิจ</Badge>
        <Badge tone="success" className="text-[10px]">ลาพักร้อน</Badge>
        <Badge tone="neutral" className="text-[10px]">รออนุมัติ</Badge>
      </div>

      <div className="border-t border-surface-100 pt-3">
        <p className="label-mono mb-2">หมวดหมู่งาน:</p>
        <div className="flex flex-wrap items-center gap-2">
          {Object.entries(CATEGORY_LABELS).map(([key, label]) => (
            <div key={key} className="flex items-center gap-1.5">
              <span className={`h-3 w-3 rounded-pill ${CATEGORY_COLORS[key]?.split(' ')[0] ?? 'bg-surface-100'}`} />
              <span className="text-xs text-surface-500">{label}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
