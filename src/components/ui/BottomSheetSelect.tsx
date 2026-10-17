import { useState, useEffect, useCallback, useRef } from 'react';
import { X, Plus, Pencil, Trash2, Check, ArrowLeft, Search } from 'lucide-react';
import { supabase } from '@/lib/supabase';

interface OptionItem {
  id: string;
  label: string;
  sort_order: number;
}

interface BottomSheetSelectProps {
  value: string;
  options: string[];
  onChange: (v: string) => void;
  listKey: string;
  placeholder?: string;
  badgeClass?: string;
  canManage?: boolean;
}

export function BottomSheetSelect({
  value,
  options,
  onChange,
  listKey,
  placeholder = 'เลือก...',
  badgeClass,
  canManage = true,
}: BottomSheetSelectProps) {
  const [open, setOpen] = useState(false);
  const [closing, setClosing] = useState(false);
  const [editMode, setEditMode] = useState(false);
  const [dbOptions, setDbOptions] = useState<OptionItem[]>([]);
  const [draftOptions, setDraftOptions] = useState<OptionItem[]>([]);
  const [newLabel, setNewLabel] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingLabel, setEditingLabel] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const sheetRef = useRef<HTMLDivElement>(null);

  const loadOptions = useCallback(async () => {
    setLoading(true);
    setError('');
    const { data, error } = await supabase
      .from('oc_option_lists')
      .select('*')
      .eq('list_key', listKey)
      .order('sort_order', { ascending: true });
    if (error) setError('ไม่สามารถโหลดตัวเลือกได้');
    setDbOptions((data as OptionItem[]) ?? []);
    setLoading(false);
  }, [listKey]);

  useEffect(() => {
    if (open) {
      void loadOptions();
      setEditMode(false);
      setSearchQuery('');
    }
  }, [open, loadOptions]);

  const doClose = useCallback(() => {
    setClosing(true);
    setEditMode(false);
    setEditingId(null);
    setNewLabel('');
    setSearchQuery('');
    setTimeout(() => {
      setOpen(false);
      setClosing(false);
    }, 200);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') doClose(); };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [open, doClose]);

  const startEditMode = () => {
    setDraftOptions(dbOptions.map((o) => ({ ...o })));
    setEditMode(true);
  };

  const cancelEditMode = () => {
    setEditMode(false);
    setEditingId(null);
    setNewLabel('');
  };

  const saveEditMode = async () => {
    setLoading(true);
    setError('');

    const currentLabels = new Set(dbOptions.map((o) => o.label));
    const draftLabels = new Set(draftOptions.map((o) => o.label));

    const toDelete = dbOptions.filter((o) => !draftLabels.has(o.label));
    const toInsert = draftOptions.filter((o) => !currentLabels.has(o.label));
    const toUpdate = draftOptions.filter((o) => {
      const orig = dbOptions.find((d) => d.id === o.id);
      return orig && orig.label !== o.label;
    });

    try {
      for (const item of toDelete) {
        await supabase.from('oc_option_lists').delete().eq('id', item.id);
      }
      for (const item of toInsert) {
        await supabase.from('oc_option_lists').insert({
          list_key: listKey,
          label: item.label,
          sort_order: item.sort_order,
        });
      }
      for (const item of toUpdate) {
        await supabase.from('oc_option_lists').update({ label: item.label }).eq('id', item.id);
      }

      await loadOptions();
      const savedLabels = draftOptions.map((item) => item.label);
      if (value && !savedLabels.includes(value)) {
        onChange(savedLabels[0] ?? '');
      }
      setEditMode(false);
      setEditingId(null);
      setNewLabel('');
    } catch {
      setError('บันทึกไม่สำเร็จ กรุณาลองอีกครั้ง');
    }
    setLoading(false);
  };

  const addDraftOption = () => {
    const label = newLabel.trim();
    if (!label) return;
    if (draftOptions.some((o) => o.label === label)) return;
    setDraftOptions((prev) => [
      ...prev,
      { id: `new-${Date.now()}`, label, sort_order: prev.length + 1 },
    ]);
    setNewLabel('');
  };

  const removeDraftOption = (id: string) => {
    setDraftOptions((prev) => prev.filter((o) => o.id !== id));
  };

  const renameDraftOption = (id: string, label: string) => {
    setDraftOptions((prev) => prev.map((o) => o.id === id ? { ...o, label } : o));
  };

  const startEditing = (item: OptionItem) => {
    setEditingId(item.id);
    setEditingLabel(item.label);
  };

  const commitEditing = () => {
    if (editingId && editingLabel.trim()) {
      renameDraftOption(editingId, editingLabel.trim());
    }
    setEditingId(null);
    setEditingLabel('');
  };

  const handleSelect = (label: string) => {
    onChange(label);
    doClose();
  };

  const effectiveOptions = editMode
    ? draftOptions.map((o) => o.label)
    : (dbOptions.length > 0 ? dbOptions.map((o) => o.label) : options);
  const filteredOptions = effectiveOptions.filter((o) =>
    !searchQuery || o.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const displayValue = value || placeholder;
  const isBadge = !!badgeClass;

  if (!open) {
    if (isBadge) {
      return (
        <button
          onClick={() => setOpen(true)}
          className={`w-full rounded-full px-2.5 py-1 text-center text-xs font-medium transition ${badgeClass || 'bg-surface-100 text-surface-600 dark:bg-surface-800 dark:text-surface-400'}`}
        >
          {displayValue}
        </button>
      );
    }
    return (
      <button
        onClick={() => setOpen(true)}
        className="w-full rounded-lg border border-surface-200 bg-white px-3 py-2 text-left text-sm text-surface-700 transition hover:border-primary-300 dark:border-surface-700 dark:bg-surface-800 dark:text-surface-300"
      >
        {displayValue}
      </button>
    );
  }

  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center sm:items-center sm:p-4">
      {/* Backdrop */}
      <div
        className={`absolute inset-0 bg-primary-900/40 backdrop-blur-sm ${closing ? '' : 'animate-backdrop-in'}`}
        onClick={doClose}
      />

      {/* Sheet */}
      <div
        ref={sheetRef}
        className={`relative z-10 w-full bg-white shadow-card dark:bg-surface-900 ${
          closing ? 'animate-slide-down-sheet' : 'animate-slide-up-sheet'
        } sm:max-w-lg sm:rounded-card-lg rounded-t-card-lg max-h-[85vh] flex flex-col`}
      >
        {/* Drag handle (mobile) */}
        <div className="flex justify-center pt-2 sm:hidden">
          <div className="h-1.5 w-12 rounded-full bg-surface-200" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b border-surface-100 px-4 py-3 dark:border-surface-800">
          {editMode ? (
            <>
              <button
                onClick={cancelEditMode}
                className="flex items-center gap-1 text-sm text-surface-500 hover:text-surface-700 dark:text-surface-400"
              >
                <ArrowLeft className="h-4 w-4" /> ยกเลิก
              </button>
              <h3 className="text-sm font-semibold text-primary-900 dark:text-primary-50">แก้ไขตัวเลือก</h3>
              <button
                onClick={saveEditMode}
                disabled={loading}
                className="flex items-center gap-1 rounded-lg bg-primary-900 px-3 py-1.5 text-sm font-medium text-primary-50 transition hover:bg-primary-800 disabled:opacity-50"
              >
                <Check className="h-4 w-4" /> บันทึก
              </button>
            </>
          ) : (
            <>
              <h3 className="text-sm font-semibold text-primary-900 dark:text-primary-50">เลือกตัวเลือก</h3>
              <div className="flex items-center gap-2">
                {canManage && (
                  <button
                    onClick={startEditMode}
                    className="flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-surface-500 hover:bg-surface-100 hover:text-primary-700 dark:text-surface-400 dark:hover:bg-surface-800"
                  >
                    <Pencil className="h-3.5 w-3.5" /> แก้ไข
                  </button>
                )}
                <button
                  onClick={doClose}
                  className="rounded-pill p-1.5 text-surface-500 transition hover:bg-surface-100 hover:text-primary-900 dark:hover:bg-surface-800"
                  aria-label="ปิด"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </>
          )}
        </div>

        {/* Search (non-edit mode) */}
        {!editMode && effectiveOptions.length > 8 && (
          <div className="border-b border-surface-100 px-4 py-2 dark:border-surface-800">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-surface-400" />
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="ค้นหา..."
                className="w-full rounded-lg border border-surface-200 py-2 pl-9 pr-3 text-sm dark:border-surface-700 dark:bg-surface-800"
              />
            </div>
          </div>
        )}

        {/* Error message */}
        {error && (
          <div className="px-4 py-2 text-sm text-error-600 dark:text-error-400">
            {error}
          </div>
        )}

        {/* Options list */}
        <div className="flex-1 overflow-y-auto px-2 py-2">
          {loading && !editMode ? (
            <div className="flex items-center justify-center py-8">
              <div className="h-6 w-6 animate-spin rounded-full border-2 border-primary-900 border-t-transparent" />
            </div>
          ) : editMode ? (
            /* Edit mode */
            <div className="space-y-1">
              {draftOptions.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center gap-2 rounded-lg px-2 py-1"
                >
                  {editingId === item.id ? (
                    <>
                      <input
                        value={editingLabel}
                        onChange={(e) => setEditingLabel(e.target.value)}
                        onKeyDown={(e) => { if (e.key === 'Enter') commitEditing(); if (e.key === 'Escape') setEditingId(null); }}
                        autoFocus
                        className="flex-1 rounded-lg border border-primary-300 px-2 py-1.5 text-sm dark:border-primary-700 dark:bg-surface-800"
                      />
                      <button
                        onClick={commitEditing}
                        className="rounded-lg p-2 text-success-600 hover:bg-success-50 dark:hover:bg-success-900/20"
                      >
                        <Check className="h-4 w-4" />
                      </button>
                      <button
                        onClick={() => setEditingId(null)}
                        className="rounded-lg p-2 text-surface-400 hover:bg-surface-100 dark:hover:bg-surface-800"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        onClick={() => startEditing(item)}
                        className="flex-1 truncate py-2 text-left text-sm text-surface-700 dark:text-surface-300"
                        style={{ minHeight: 44 }}
                      >
                        {item.label}
                      </button>
                      <button
                        onClick={() => removeDraftOption(item.id)}
                        disabled={value === item.label}
                        className="rounded-lg p-2 text-surface-400 transition hover:bg-red-50 hover:text-red-500 disabled:opacity-30 dark:hover:bg-red-900/20"
                        title={value === item.label ? 'ไม่สามารถลบตัวเลือกที่กำลังใช้งานอยู่' : 'ลบ'}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </>
                  )}
                </div>
              ))}

              {/* Add new option */}
              <div className="flex items-center gap-2 border-t border-surface-100 pt-2 dark:border-surface-800">
                <input
                  value={newLabel}
                  onChange={(e) => setNewLabel(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') addDraftOption(); }}
                  placeholder="พิมพ์ชื่อตัวเลือกใหม่..."
                  className="flex-1 rounded-lg border border-surface-200 px-3 py-2 text-sm dark:border-surface-700 dark:bg-surface-800"
                  style={{ minHeight: 44 }}
                />
                <button
                  onClick={addDraftOption}
                  disabled={!newLabel.trim()}
                  className="flex items-center gap-1 rounded-lg bg-primary-900 px-3 py-2 text-sm font-medium text-primary-50 transition hover:bg-primary-800 disabled:opacity-50"
                  style={{ minHeight: 44 }}
                >
                  <Plus className="h-4 w-4" /> เพิ่ม
                </button>
              </div>
            </div>
          ) : (
            /* Select mode */
            <div className="space-y-0.5">
              {filteredOptions.length === 0 ? (
                <div className="py-8 text-center text-sm text-surface-400">
                  ไม่พบตัวเลือกที่ตรงกัน
                </div>
              ) : (
                filteredOptions.map((opt) => (
                  <button
                    key={opt}
                    onClick={() => handleSelect(opt)}
                    className={`flex w-full items-center justify-between rounded-lg px-3 py-3 text-left text-sm transition ${
                      value === opt
                        ? 'bg-primary-50 font-semibold text-primary-900 dark:bg-primary-900/20 dark:text-primary-50'
                        : 'text-surface-700 hover:bg-surface-50 dark:text-surface-300 dark:hover:bg-surface-800'
                    }`}
                    style={{ minHeight: 44 }}
                  >
                    {opt}
                    {value === opt && <Check className="h-4 w-4 text-primary-700" />}
                  </button>
                ))
              )}
            </div>
          )}
        </div>

        {/* Footer hint in edit mode */}
        {editMode && (
          <div className="border-t border-surface-100 px-4 py-2 text-xs text-surface-400 dark:border-surface-800">
            แตะที่ชื่อเพื่อแก้ไข กดปุ่มถังขยะเพื่อลด ตัวเลือกที่กำลังใช้งานไม่สามารถลบได้
          </div>
        )}
      </div>
    </div>
  );
}
