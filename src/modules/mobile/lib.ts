import { useEffect, useState } from 'react';
import { useAuth } from '@/lib/auth';
import { isBuddy } from '@/lib/branchKind';
/** Local calendar date YYYY-MM-DD (shops run on Thai devices, so local = Bangkok). */
export const isoDate = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Branch the user records sales for — remembered per account on this device. */
export function useSalesBranch(): [string, (id: string) => void] {
  const { user, branches, activeBranch } = useAuth();
  const key = `aap:sales_branch:${user?.id}`;
  const [id, setId] = useState(() => {
    try {
      return localStorage.getItem(key) || '';
    } catch {
      return '';
    }
  });
  useEffect(() => {
    if (!id || (branches.length > 0 && !branches.some((b) => b.id === id && !isBuddy(b)))) {
      setId((activeBranch && !isBuddy(activeBranch) ? activeBranch.id : '') || branches.find((b) => b.is_active && !isBuddy(b))?.id || '');
    }
  }, [id, branches, activeBranch]);
  const set = (v: string) => {
    setId(v);
    try {
      localStorage.setItem(key, v);
    } catch {
      // private mode: remembered for this session only
    }
  };
  return [id, set];
}

/** Monday-start week containing d (local calendar days). */
export function weekDays(d: Date): Date[] {
  const start = new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7));
  return Array.from({ length: 7 }, (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i));
}

export const baht = (n: number) =>
  '฿ ' + n.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
