import { useState, useEffect, useMemo } from 'react';
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react';

interface PaginationProps {
  totalItems: number;
  currentPage: number;
  itemsPerPage: number;
  onPageChange: (page: number) => void;
  onItemsPerPageChange: (n: number) => void;
  pageSizeOptions?: number[];
  label?: string;
}

export function Pagination({
  totalItems,
  currentPage,
  itemsPerPage,
  onPageChange,
  onItemsPerPageChange,
  pageSizeOptions = [25, 50, 100, 200],
  label = 'รายการ',
}: PaginationProps) {
  const totalPages = Math.max(1, Math.ceil(totalItems / itemsPerPage));
  const safePage = Math.min(Math.max(1, currentPage), totalPages);

  const startItem = totalItems === 0 ? 0 : (safePage - 1) * itemsPerPage + 1;
  const endItem = Math.min(safePage * itemsPerPage, totalItems);

  const [jumpValue, setJumpValue] = useState('');

  useEffect(() => {
    setJumpValue('');
  }, [safePage, totalPages]);

  const pageButtons = useMemo(() => {
    const pages: (number | '...')[] = [];
    const add = (p: number | '...') => pages.push(p);
    if (totalPages <= 7) {
      for (let i = 1; i <= totalPages; i++) add(i);
      return pages;
    }
    add(1);
    if (safePage > 3) add('...');
    const from = Math.max(2, safePage - 1);
    const to = Math.min(totalPages - 1, safePage + 1);
    for (let i = from; i <= to; i++) add(i);
    if (safePage < totalPages - 2) add('...');
    add(totalPages);
    return pages;
  }, [safePage, totalPages]);

  const handleJump = (e: React.FormEvent) => {
    e.preventDefault();
    const n = parseInt(jumpValue, 10);
    if (!isNaN(n) && n >= 1 && n <= totalPages) {
      onPageChange(n);
    }
    setJumpValue('');
  };

  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-center gap-3 text-xs text-surface-500">
        <span>
          แสดง {startItem.toLocaleString('th-TH')}-{endItem.toLocaleString('th-TH')} จาก {totalItems.toLocaleString('th-TH')} {label}
        </span>
        <div className="flex items-center gap-1.5">
          <select
            value={itemsPerPage}
            onChange={(e) => onItemsPerPageChange(Number(e.target.value))}
            className="input-field w-24 py-1 text-xs"
          >
            {pageSizeOptions.map((n) => (
              <option key={n} value={n}>{n} / หน้า</option>
            ))}
          </select>
        </div>
      </div>

      <div className="flex items-center gap-1.5">
        <button
          onClick={() => onPageChange(1)}
          disabled={safePage === 1}
          className="rounded-pill p-1.5 text-surface-500 transition hover:bg-surface-100 disabled:opacity-40 disabled:hover:bg-transparent"
          title="หน้าแรก"
        >
          <ChevronsLeft className="h-4 w-4" />
        </button>
        <button
          onClick={() => onPageChange(safePage - 1)}
          disabled={safePage === 1}
          className="rounded-pill p-1.5 text-surface-500 transition hover:bg-surface-100 disabled:opacity-40 disabled:hover:bg-transparent"
          title="ก่อนหน้า"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>

        {pageButtons.map((p, i) =>
          p === '...' ? (
            <span key={`ellipsis-${i}`} className="px-1 text-xs text-surface-400">...</span>
          ) : (
            <button
              key={p}
              onClick={() => onPageChange(p)}
              className={`min-w-[2rem] rounded-pill px-2 py-1.5 text-xs font-medium transition ${
                p === safePage
                  ? 'bg-primary-900 text-primary-50 shadow-sm'
                  : 'bg-surface-soft text-surface-600 hover:bg-surface-100'
              }`}
            >
              {p}
            </button>
          ),
        )}

        <button
          onClick={() => onPageChange(safePage + 1)}
          disabled={safePage === totalPages}
          className="rounded-pill p-1.5 text-surface-500 transition hover:bg-surface-100 disabled:opacity-40 disabled:hover:bg-transparent"
          title="ถัดไป"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
        <button
          onClick={() => onPageChange(totalPages)}
          disabled={safePage === totalPages}
          className="rounded-pill p-1.5 text-surface-500 transition hover:bg-surface-100 disabled:opacity-40 disabled:hover:bg-transparent"
          title="หน้าสุดท้าย"
        >
          <ChevronsRight className="h-4 w-4" />
        </button>

        <form onSubmit={handleJump} className="ml-1 flex items-center gap-1.5">
          <span className="text-xs text-surface-400">ไปหน้า</span>
          <input
            type="number"
            min={1}
            max={totalPages}
            value={jumpValue}
            onChange={(e) => setJumpValue(e.target.value)}
            className="input-field w-14 py-1 text-xs"
            placeholder={String(safePage)}
          />
        </form>
      </div>
    </div>
  );
}
