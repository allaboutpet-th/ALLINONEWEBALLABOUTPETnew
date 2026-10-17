import { useEffect, useRef, useState } from 'react';
import { ChevronDown, GitBranch, Plus } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import type { Branch } from '@/lib/types';

interface BranchSwitcherProps {
  onManageBranches?: () => void;
}

export function BranchSwitcher({ onManageBranches }: BranchSwitcherProps) {
  const { branches, activeBranch, setActiveBranchId } = useAuth();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, []);

  if (branches.length === 0) return null;

  const label = activeBranch ? activeBranch.name : 'ทุกสาขา';

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-2 rounded-pill bg-white px-4 py-2 text-sm font-medium text-primary-900 shadow-card transition hover:bg-surface-soft"
      >
        <GitBranch className="h-4 w-4 text-primary-500" />
        <span className="max-w-[140px] truncate">{label}</span>
        <ChevronDown className={`h-4 w-4 text-surface-400 transition ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div className="absolute left-0 top-full z-40 mt-2 w-64 animate-fade-in-up rounded-card bg-white p-2 shadow-card">
          <button
            onClick={() => {
              setActiveBranchId(null);
              setOpen(false);
            }}
            className={`flex w-full items-center gap-2 rounded-pill px-3 py-2 text-sm transition hover:bg-surface-soft ${
              !activeBranch ? 'bg-surface-soft font-medium text-primary-900' : 'text-surface-600'
            }`}
          >
            <GitBranch className="h-4 w-4" />
            ทุกสาขา
          </button>
          {branches.map((b: Branch) => (
            <button
              key={b.id}
              onClick={() => {
                setActiveBranchId(b.id);
                setOpen(false);
              }}
              className={`flex w-full items-center justify-between gap-2 rounded-pill px-3 py-2 text-sm transition hover:bg-surface-soft ${
                activeBranch?.id === b.id ? 'bg-surface-soft font-medium text-primary-900' : 'text-surface-600'
              }`}
            >
              <span className="flex items-center gap-2">
                <span
                  className={`h-2 w-2 rounded-full ${b.is_active ? 'bg-success-500' : 'bg-surface-300'}`}
                />
                <span className="truncate">{b.name}</span>
              </span>
              <span className="font-mono text-xs text-surface-400">{b.short_code}</span>
            </button>
          ))}
          {onManageBranches && (
            <>
              <div className="my-1 h-px bg-surface-100" />
              <button
                onClick={() => {
                  onManageBranches();
                  setOpen(false);
                }}
                className="flex w-full items-center gap-2 rounded-pill px-3 py-2 text-sm text-primary-600 transition hover:bg-surface-soft"
              >
                <Plus className="h-4 w-4" />
                จัดการสาขา
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
