import { useState, useEffect } from 'react';
import { AlertCircle } from 'lucide-react';

interface LoadingStateProps {
  loading: boolean;
  timeoutMs?: number;
  label?: string;
  progress?: number;
  total?: number;
}

export function LoadingState({
  loading,
  timeoutMs = 10000,
  label = 'กำลังโหลดข้อมูล...',
  progress,
  total,
}: LoadingStateProps) {
  const [timedOut, setTimedOut] = useState(false);

  useEffect(() => {
    if (!loading) {
      setTimedOut(false);
      return;
    }
    const timer = setTimeout(() => setTimedOut(true), timeoutMs);
    return () => clearTimeout(timer);
  }, [loading, timeoutMs]);

  if (!loading && !timedOut) return null;

  if (timedOut) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 py-12">
        <AlertCircle className="h-10 w-10 text-warning-500" />
        <p className="text-sm font-medium text-surface-600 dark:text-surface-400">
          การโหลดใช้เวลานานกว่าปกติ
        </p>
        <p className="text-xs text-surface-400">
          อาจเกิดจากการเชื่อมต่อหรือปริมาณข้อมูลมาก กรุณารอสักครู่ หรือรีเฟรชหน้าถ้ายังค้าง
        </p>
      </div>
    );
  }

  const pct = progress != null && total != null && total > 0
    ? Math.round((progress / total) * 100)
    : null;

  return (
    <div className="flex flex-col items-center justify-center gap-3 py-12">
      <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary-900 border-t-transparent" />
      {pct != null ? (
        <>
          <p className="text-sm text-surface-500">{label} {pct}%</p>
          <div className="h-1.5 w-48 overflow-hidden rounded-full bg-surface-100 dark:bg-surface-800">
            <div
              className="h-full rounded-full bg-primary-900 transition-all duration-300"
              style={{ width: `${pct}%` }}
            />
          </div>
          {progress != null && total != null && (
            <p className="text-xs text-surface-400">{progress.toLocaleString('th-TH')} / {total.toLocaleString('th-TH')} รายการ</p>
          )}
        </>
      ) : (
        <p className="text-sm text-surface-500">{label}</p>
      )}
    </div>
  );
}
