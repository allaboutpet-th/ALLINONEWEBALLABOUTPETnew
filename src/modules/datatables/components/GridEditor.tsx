import { useState, useEffect, useCallback, useRef } from 'react';
import { Plus, Trash2, GripVertical, Download, Upload, Lock, Unlock } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { Button, Modal, Badge } from '@/components/ui';
import type { DataTable, TableColumn, TableRow, ColumnType } from '@/lib/types';

interface Props {
  table: DataTable;
  canEdit: boolean;
}

const COL_TYPES: { value: ColumnType; label: string }[] = [
  { value: 'text', label: 'ข้อความ' },
  { value: 'number', label: 'ตัวเลข' },
  { value: 'date', label: 'วันที่' },
  { value: 'select', label: 'ตัวเลือก/แท็ก' },
  { value: 'checkbox', label: 'checkbox' },
  { value: 'formula', label: 'สูตร' },
  { value: 'person', label: 'บุคคล' },
];

export function GridEditor({ table, canEdit }: Props) {
  const { user, profiles } = useAuth() as { user: { id: string } | null; profiles?: { id: string; full_name: string }[] };
  const [columns, setColumns] = useState<TableColumn[]>([]);
  const [rows, setRows] = useState<TableRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [showColForm, setShowColForm] = useState(false);
  const [editingCol, setEditingCol] = useState<TableColumn | null>(null);
  const [colWidths, setColWidths] = useState<Record<string, number>>({});
  const draggingCol = useRef<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const [colsRes, rowsRes] = await Promise.all([
      supabase.from('table_columns').select('*').eq('table_id', table.id).order('sort_order'),
      supabase.from('table_rows').select('*').eq('table_id', table.id).order('sort_order'),
    ]);
    const cols = (colsRes.data ?? []) as TableColumn[];
    setColumns(cols);
    setRows((rowsRes.data ?? []) as TableRow[]);
    const widths: Record<string, number> = {};
    cols.forEach((c) => { widths[c.id] = c.width; });
    setColWidths(widths);
    setLoading(false);
  }, [table.id]);

  useEffect(() => {
    load();

    // Realtime subscription
    const colChannel = supabase.channel(`cols-${table.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'table_columns', filter: `table_id=eq.${table.id}` }, () => load())
      .subscribe();
    const rowChannel = supabase.channel(`rows-${table.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'table_rows', filter: `table_id=eq.${table.id}` }, () => load())
      .subscribe();

    return () => {
      supabase.removeChannel(colChannel);
      supabase.removeChannel(rowChannel);
    };
  }, [table.id, load]);

  // Formula evaluation
  const evalFormula = (formula: string, rowData: Record<string, unknown>): number => {
    if (!formula) return 0;
    let expr = formula;
    // Replace {ColumnName} with values
    for (const col of columns) {
      const val = rowData[col.id];
      const numVal = typeof val === 'number' ? val : parseFloat(String(val ?? '0')) || 0;
      expr = expr.replace(new RegExp(`\\{${col.name}\\}`, 'gi'), String(numVal));
    }
    // Simple SUM and AVERAGE over all number columns
    const sumMatch = expr.match(/SUM\((\w+)\)/i);
    if (sumMatch) {
      const colName = sumMatch[1];
      const col = columns.find((c) => c.name === colName);
      if (col) {
        const total = rows.reduce((s, r) => {
          const v = r.cells[col.id];
          return s + (typeof v === 'number' ? v : parseFloat(String(v ?? '0')) || 0);
        }, 0);
        return total;
      }
    }
    const avgMatch = expr.match(/AVERAGE\((\w+)\)/i);
    if (avgMatch) {
      const colName = avgMatch[1];
      const col = columns.find((c) => c.name === colName);
      if (col) {
        const vals = rows.map((r) => {
          const v = r.cells[col.id];
          return typeof v === 'number' ? v : parseFloat(String(v ?? '0')) || 0;
        });
        return vals.length > 0 ? vals.reduce((s, v) => s + v, 0) / vals.length : 0;
      }
    }
    // Evaluate arithmetic expression
    try {
      const result = Function(`"use strict"; return (${expr})`)();
      return typeof result === 'number' ? result : 0;
    } catch {
      return 0;
    }
  };

  const getCellValue = (row: TableRow, col: TableColumn): unknown => {
    if (col.column_type === 'formula') {
      return evalFormula(col.formula ?? '', row.cells);
    }
    return row.cells[col.id];
  };

  const updateCell = async (row: TableRow, colId: string, value: unknown) => {
    const newCells = { ...row.cells, [colId]: value };
    setRows(rows.map((r) => (r.id === row.id ? { ...r, cells: newCells } : r)));
    await supabase.from('table_rows').update({ cells: newCells }).eq('id', row.id);
  };

  const addRow = async () => {
    const sortOrder = rows.length;
    const { data } = await supabase.from('table_rows').insert({
      table_id: table.id,
      cells: {},
      sort_order: sortOrder,
    }).select().single();
    if (data) setRows([...rows, data as TableRow]);
  };

  const deleteRow = async (rowId: string) => {
    await supabase.from('table_rows').delete().eq('id', rowId);
    setRows(rows.filter((r) => r.id !== rowId));
  };

  const addColumn = async (name: string, type: ColumnType, options: string[], formula: string) => {
    const sortOrder = columns.length;
    const { data } = await supabase.from('table_columns').insert({
      table_id: table.id,
      name,
      column_type: type,
      options: options.length > 0 ? options : [],
      formula: formula || null,
      width: 120,
      sort_order: sortOrder,
      is_frozen: false,
    }).select().single();
    if (data) setColumns([...columns, data as TableColumn]);
  };

  const updateColumn = async (col: TableColumn, patch: Partial<TableColumn>) => {
    await supabase.from('table_columns').update(patch).eq('id', col.id);
    setColumns(columns.map((c) => (c.id === col.id ? { ...c, ...patch } : c)));
  };

  const deleteColumn = async (colId: string) => {
    await supabase.from('table_columns').delete().eq('id', colId);
    setColumns(columns.filter((c) => c.id !== colId));
  };

  const toggleFreezeCol = async (col: TableColumn) => {
    await updateColumn(col, { is_frozen: !col.is_frozen });
  };

  const onColDragStart = (colId: string) => { draggingCol.current = colId; };
  const onColDragOver = (e: React.DragEvent, targetColId: string) => {
    e.preventDefault();
    if (!draggingCol.current || draggingCol.current === targetColId) return;
    const dragged = columns.find((c) => c.id === draggingCol.current);
    const target = columns.find((c) => c.id === targetColId);
    if (!dragged || !target) return;
    const newCols = [...columns];
    const dragIdx = newCols.findIndex((c) => c.id === dragged.id);
    const targetIdx = newCols.findIndex((c) => c.id === target.id);
    newCols.splice(dragIdx, 1);
    newCols.splice(targetIdx, 0, dragged);
    newCols.forEach((c, i) => { c.sort_order = i; });
    setColumns(newCols);
    newCols.forEach((c, i) => supabase.from('table_columns').update({ sort_order: i }).eq('id', c.id));
  };

  const resizeColumn = (colId: string, delta: number) => {
    const newWidth = Math.max(60, (colWidths[colId] ?? 120) + delta);
    setColWidths({ ...colWidths, [colId]: newWidth });
    supabase.from('table_columns').update({ width: newWidth }).eq('id', colId);
  };

  const exportCSV = () => {
    const headers = columns.map((c) => c.name);
    const lines = [headers.join(',')];
    for (const row of rows) {
      const vals = columns.map((c) => {
        const v = getCellValue(row, c);
        const s = String(v ?? '');
        return s.includes(',') ? `"${s}"` : s;
      });
      lines.push(vals.join(','));
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${table.name}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const importCSV = async (file: File) => {
    const text = await file.text();
    const lines = text.split('\n').filter((l) => l.trim());
    if (lines.length < 2) return;
    const headers = lines[0].split(',').map((h) => h.trim().replace(/^"|"$/g, ''));

    // Create missing columns
    const existingNames = new Set(columns.map((c) => c.name));
    const newCols: { name: string; id: string }[] = [];
    for (const h of headers) {
      if (!existingNames.has(h)) {
        const { data } = await supabase.from('table_columns').insert({
          table_id: table.id,
          name: h,
          column_type: 'text' as ColumnType,
          width: 120,
          sort_order: columns.length + newCols.length,
          is_frozen: false,
        }).select().single();
        if (data) newCols.push(data as { name: string; id: string });
      }
    }
    if (newCols.length > 0) {
      const newColObjs = newCols.map((nc) => ({ id: nc.id, name: nc.name, table_id: table.id, column_type: 'text' as ColumnType, options: [], formula: null, width: 120, sort_order: columns.length + newCols.indexOf(nc), is_frozen: false, created_at: '', updated_at: '' }));
      setColumns([...columns, ...newColObjs]);
    }

    const allCols = [...columns, ...newCols];
    // Insert rows
    const newRows: { table_id: string; cells: Record<string, unknown>; sort_order: number }[] = [];
    for (let i = 1; i < lines.length; i++) {
      const vals = lines[i].split(',').map((v) => v.trim().replace(/^"|"$/g, ''));
      const cells: Record<string, unknown> = {};
      headers.forEach((h, idx) => {
        const col = allCols.find((c) => c.name === h);
        if (col) cells[col.id] = vals[idx] ?? '';
      });
      newRows.push({ table_id: table.id, cells, sort_order: rows.length + i - 1 });
    }
    if (newRows.length > 0) {
      await supabase.from('table_rows').insert(newRows);
    }
    load();
  };

  const handlePaste = async (e: React.ClipboardEvent) => {
    const text = e.clipboardData.getData('text');
    if (!text.includes('\t') && !text.includes(',')) return;
    e.preventDefault();
    const lines = text.split('\n').filter((l) => l.trim());
    const delim = text.includes('\t') ? '\t' : ',';
    for (const line of lines) {
      const vals = line.split(delim);
      const cells: Record<string, unknown> = {};
      columns.forEach((c, i) => { if (vals[i] !== undefined) cells[c.id] = vals[i]; });
      const { data } = await supabase.from('table_rows').insert({
        table_id: table.id, cells, sort_order: rows.length,
      }).select().single();
      if (data) setRows((prev) => [...prev, data as TableRow]);
    }
  };

  if (loading) {
    return <div className="flex justify-center py-16"><div className="h-6 w-6 animate-spin rounded-full border-2 border-primary-900 border-t-transparent" /></div>;
  }

  const frozenCols = columns.filter((c) => c.is_frozen);
  const normalCols = columns.filter((c) => !c.is_frozen);
  const orderedCols = [...frozenCols, ...normalCols];

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="font-display text-xl text-primary-900">{table.name}</h3>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="tertiary" onClick={exportCSV} leftIcon={<Download className="h-3.5 w-3.5" />}>CSV</Button>
          {canEdit && (
            <>
              <Button size="sm" variant="tertiary" onClick={() => fileInputRef.current?.click()} leftIcon={<Upload className="h-3.5 w-3.5" />}>นำเข้า</Button>
              <input ref={fileInputRef} type="file" accept=".csv" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) importCSV(f); }} />
              <Button size="sm" onClick={() => { setEditingCol(null); setShowColForm(true); }} leftIcon={<Plus className="h-3.5 w-3.5" />}>คอลัมน์</Button>
              <Button size="sm" variant="secondary" onClick={addRow} leftIcon={<Plus className="h-3.5 w-3.5" />}>แถว</Button>
            </>
          )}
        </div>
      </div>

      <div className="overflow-x-auto rounded-card border border-surface-200 bg-white" onPaste={handlePaste} tabIndex={0}>
        <table className="border-collapse text-sm">
          <thead>
            <tr className="bg-surface-soft border-b border-surface-200">
              <th className="w-10 border-r border-surface-200 px-2 py-2 sticky left-0 z-10 bg-surface-soft" />
              {orderedCols.map((col) => (
                <th
                  key={col.id}
                  draggable={canEdit}
                  onDragStart={() => onColDragStart(col.id)}
                  onDragOver={(e) => onColDragOver(e, col.id)}
                  className="border-r border-surface-200 px-3 py-2 text-left font-medium text-surface-600 select-none"
                  style={{ width: colWidths[col.id] ?? col.width, minWidth: 60 }}
                >
                  <div className="flex items-center gap-1">
                    {canEdit && <GripVertical className="h-3 w-3 text-surface-300 cursor-grab" />}
                    <span className="truncate">{col.name}</span>
                    <Badge tone="neutral" className="text-[10px]">{col.column_type}</Badge>
                    {canEdit && (
                      <div className="ml-auto flex items-center gap-0.5">
                        <button onClick={() => toggleFreezeCol(col)} className="text-surface-400 hover:text-primary-700" title={col.is_frozen ? 'ยกเลิกการตรึง' : 'ตรึง'}>
                          {col.is_frozen ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
                        </button>
                        <button onClick={() => { setEditingCol(col); setShowColForm(true); }} className="text-surface-400 hover:text-primary-700 text-xs">⚙</button>
                        <button onClick={() => deleteColumn(col.id)} className="text-surface-400 hover:text-error-500">
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    )}
                  </div>
                  {canEdit && (
                    <div
                      className="absolute right-0 top-0 h-full w-1 cursor-col-resize hover:bg-primary-300"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        const startX = e.clientX;
                        const startW = colWidths[col.id] ?? col.width;
                        const onMove = (ev: MouseEvent) => resizeColumn(col.id, ev.clientX - startX);
                        const onUp = () => { document.removeEventListener('mousemove', onMove); document.removeEventListener('mouseup', onUp); };
                        document.addEventListener('mousemove', onMove);
                        document.addEventListener('mouseup', onUp);
                      }}
                    />
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={orderedCols.length + 1} className="py-8 text-center text-sm text-surface-400">ยังไม่มีข้อมูล กดเพิ่มแถวหรือวางจาก Excel</td>
              </tr>
            ) : (
              rows.map((row, rowIdx) => (
                <tr key={row.id} className={`border-b border-surface-50 hover:bg-surface-soft/30 ${row.is_frozen ? 'bg-primary-50/30' : ''}`}>
                  <td className="border-r border-surface-200 px-2 py-1 text-center text-xs text-surface-400 sticky left-0 z-10 bg-white">
                    <div className="flex items-center justify-center gap-1">
                      <span>{rowIdx + 1}</span>
                      {canEdit && (
                        <button onClick={() => deleteRow(row.id)} className="text-surface-300 hover:text-error-500">
                          <Trash2 className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  </td>
                  {orderedCols.map((col) => (
                    <td key={col.id} className="border-r border-surface-200 px-1 py-1" style={{ width: colWidths[col.id] ?? col.width, minWidth: 60 }}>
                      <CellEditor
                        col={col}
                        value={getCellValue(row, col)}
                        canEdit={canEdit && col.column_type !== 'formula'}
                        onChange={(val) => updateCell(row, col.id, val)}
                        profiles={profiles ?? []}
                      />
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {showColForm && (
        <ColumnFormModal
          column={editingCol}
          onClose={() => { setShowColForm(false); setEditingCol(null); }}
          onSave={(name, type, options, formula) => {
            if (editingCol) {
              updateColumn(editingCol, { name, column_type: type, options, formula: formula || null });
            } else {
              addColumn(name, type, options, formula);
            }
            setShowColForm(false);
            setEditingCol(null);
          }}
        />
      )}
    </div>
  );
}

interface CellEditorProps {
  col: TableColumn;
  value: unknown;
  canEdit: boolean;
  onChange: (val: unknown) => void;
  profiles: { id: string; full_name: string }[];
}

function CellEditor({ col, value, canEdit, onChange, profiles }: CellEditorProps) {
  const [editing, setEditing] = useState(false);

  if (col.column_type === 'formula') {
    return <span className="block px-2 py-1 text-sm font-medium text-primary-700">{typeof value === 'number' ? value.toFixed(2) : String(value ?? '')}</span>;
  }

  if (col.column_type === 'checkbox') {
    return (
      <input
        type="checkbox"
        checked={Boolean(value)}
        onChange={(e) => onChange(e.target.checked)}
        disabled={!canEdit}
        className="rounded"
      />
    );
  }

  if (col.column_type === 'select') {
    const options = col.options ?? [];
    return (
      <select
        value={String(value ?? '')}
        onChange={(e) => onChange(e.target.value)}
        disabled={!canEdit}
        className="w-full bg-transparent px-2 py-1 text-sm outline-none"
      >
        <option value="">—</option>
        {options.map((o) => <option key={o} value={o}>{o}</option>)}
      </select>
    );
  }

  if (col.column_type === 'person') {
    return (
      <select
        value={String(value ?? '')}
        onChange={(e) => onChange(e.target.value)}
        disabled={!canEdit}
        className="w-full bg-transparent px-2 py-1 text-sm outline-none"
      >
        <option value="">—</option>
        {profiles.map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}
      </select>
    );
  }

  if (col.column_type === 'date') {
    return (
      <input
        type="date"
        value={String(value ?? '')}
        onChange={(e) => onChange(e.target.value)}
        disabled={!canEdit}
        className="w-full bg-transparent px-2 py-1 text-sm outline-none"
      />
    );
  }

  if (col.column_type === 'number') {
    return (
      <input
        type="number"
        value={String(value ?? '')}
        onChange={(e) => onChange(e.target.value === '' ? '' : Number(e.target.value))}
        disabled={!canEdit}
        className="w-full bg-transparent px-2 py-1 text-sm text-right outline-none"
      />
    );
  }

  // text
  return (
    <input
      type="text"
      value={String(value ?? '')}
      onChange={(e) => onChange(e.target.value)}
      disabled={!canEdit}
      onFocus={() => setEditing(true)}
      onBlur={() => setEditing(false)}
      className={`w-full bg-transparent px-2 py-1 text-sm outline-none ${editing ? 'bg-primary-50' : ''}`}
    />
  );
}

interface ColumnFormModalProps {
  column: TableColumn | null;
  onClose: () => void;
  onSave: (name: string, type: ColumnType, options: string[], formula: string) => void;
}

function ColumnFormModal({ column, onClose, onSave }: ColumnFormModalProps) {
  const [name, setName] = useState(column?.name ?? '');
  const [type, setType] = useState<ColumnType>(column?.column_type ?? 'text');
  const [optionsText, setOptionsText] = useState((column?.options ?? []).join(', '));
  const [formula, setFormula] = useState(column?.formula ?? '');

  const save = () => {
    if (!name) return;
    const options = type === 'select' ? optionsText.split(',').map((o) => o.trim()).filter(Boolean) : [];
    onSave(name, type, options, formula);
  };

  return (
    <Modal open onClose={onClose} title={column ? 'แก้ไขคอลัมน์' : 'เพิ่มคอลัมน์'}
      footer={<><Button variant="tertiary" onClick={onClose}>ยกเลิก</Button><Button onClick={save}>บันทึก</Button></>}>
      <div className="space-y-4">
        <div>
          <label className="label-mono">ชื่อคอลัมน์</label>
          <input type="text" value={name} onChange={(e) => setName(e.target.value)} className="input-field mt-1" />
        </div>
        <div>
          <label className="label-mono">ประเภท</label>
          <select value={type} onChange={(e) => setType(e.target.value as ColumnType)} className="input-field mt-1">
            {COL_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
          </select>
        </div>
        {type === 'select' && (
          <div>
            <label className="label-mono">ตัวเลือก (คั่นด้วยจุลภาค)</label>
            <input type="text" value={optionsText} onChange={(e) => setOptionsText(e.target.value)} className="input-field mt-1" placeholder="ทำ, เสร็จ, รอ" />
          </div>
        )}
        {type === 'formula' && (
          <div>
            <label className="label-mono">สูตร</label>
            <input type="text" value={formula} onChange={(e) => setFormula(e.target.value)} className="input-field mt-1" placeholder="{ราคา} * {จำนวน} หรือ SUM(มูลค่า) หรือ AVERAGE(มูลค่า)" />
            <p className="mt-1 text-xs text-surface-400">อ้างอิงคอลัมน์ด้วย {'{ชื่อคอลัมน์}'} รองรับ SUM(), AVERAGE(), และ + - * /</p>
          </div>
        )}
      </div>
    </Modal>
  );
}
