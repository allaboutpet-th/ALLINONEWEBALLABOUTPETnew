import { useState, useEffect } from 'react';
import { Table, Plus, Copy, Trash2, Edit2, ChevronRight, ArrowLeft } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { NoAccess } from '@/components/NoAccess';
import { Card, CardBody, Button, EmptyState, Modal, Badge } from '@/components/ui';
import { supabase } from '@/lib/supabase';
import type { DataTable, TableColumn, TableRow, ColumnType } from '@/lib/types';
import { GridEditor } from './components/GridEditor';

export function DataTables() {
  const { access, activeBranch, user } = useAuth();
  const [tables, setTables] = useState<DataTable[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editingTable, setEditingTable] = useState<DataTable | null>(null);
  const [selectedTable, setSelectedTable] = useState<DataTable | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<DataTable | null>(null);

  const canEdit = access.data_tables === 'full';

  const load = async () => {
    setLoading(true);
    let q = supabase.from('data_tables').select('*').eq('is_active', true).order('created_at', { ascending: false });
    if (activeBranch) q = q.eq('branch_id', activeBranch.id);
    const { data } = await q;
    if (data) setTables(data as DataTable[]);
    setLoading(false);
  };

  useEffect(() => { load(); }, [activeBranch]);

  if (access.data_tables === 'none') return <NoAccess moduleName="ตารางข้อมูล" />;

  const createTable = async (name: string, description: string) => {
    const { data, error } = await supabase.from('data_tables').insert({
      name,
      description: description || null,
      branch_id: activeBranch?.id ?? null,
      created_by: user?.id ?? null,
      is_active: true,
    }).select().single();
    if (error || !data) return;

    const tableId = (data as DataTable).id;
    // Create default columns
    await supabase.from('table_columns').insert([
      { table_id: tableId, name: 'ชื่อ', column_type: 'text' as ColumnType, sort_order: 0, width: 160 },
      { table_id: tableId, name: 'สถานะ', column_type: 'select' as ColumnType, options: ['ทำ', 'เสร็จ', 'รอ'], sort_order: 1, width: 100 },
      { table_id: tableId, name: 'มูลค่า', column_type: 'number' as ColumnType, sort_order: 2, width: 100 },
    ]);
    load();
    return data as DataTable;
  };

  const duplicateTable = async (table: DataTable) => {
    // Fetch columns and rows
    const [colsRes, rowsRes] = await Promise.all([
      supabase.from('table_columns').select('*').eq('table_id', table.id).order('sort_order'),
      supabase.from('table_rows').select('*').eq('table_id', table.id).order('sort_order'),
    ]);

    const { data: newTableData, error } = await supabase.from('data_tables').insert({
      name: `${table.name} (สำเนา)`,
      description: table.description,
      branch_id: table.branch_id,
      created_by: user?.id ?? null,
      is_active: true,
    }).select().single();
    if (error || !newTableData) return;

    const newTableId = (newTableData as DataTable).id;
    const oldCols = (colsRes.data ?? []) as TableColumn[];
    const colIdMap = new Map<string, string>();

    // Copy columns
    if (oldCols.length > 0) {
      const newCols = oldCols.map((c) => ({
        table_id: newTableId,
        name: c.name,
        column_type: c.column_type,
        options: c.options,
        formula: c.formula,
        width: c.width,
        sort_order: c.sort_order,
        is_frozen: c.is_frozen,
      }));
      const { data: insertedCols } = await supabase.from('table_columns').insert(newCols).select();
      (insertedCols ?? []).forEach((nc: TableColumn, i: number) => {
        colIdMap.set(oldCols[i].id, nc.id);
      });
    }

    // Copy rows with remapped column IDs
    const oldRows = (rowsRes.data ?? []) as TableRow[];
    if (oldRows.length > 0) {
      const newRows = oldRows.map((r) => {
        const newCells: Record<string, unknown> = {};
        for (const [oldColId, value] of Object.entries(r.cells)) {
          const newColId = colIdMap.get(oldColId);
          if (newColId) newCells[newColId] = value;
        }
        return {
          table_id: newTableId,
          cells: newCells,
          sort_order: r.sort_order,
          row_color: r.row_color,
          is_frozen: r.is_frozen,
        };
      });
      await supabase.from('table_rows').insert(newRows);
    }

    load();
  };

  const deleteTable = async (table: DataTable) => {
    await supabase.from('table_columns').delete().eq('table_id', table.id);
    await supabase.from('table_rows').delete().eq('table_id', table.id);
    await supabase.from('data_tables').delete().eq('id', table.id);
    setConfirmDelete(null);
    load();
  };

  // Grid editor view
  if (selectedTable) {
    return (
      <div className="space-y-4">
        <button onClick={() => setSelectedTable(null)} className="flex items-center gap-1 text-sm text-surface-500 hover:text-primary-700">
          <ArrowLeft className="h-4 w-4" /> กลับไปรายการตาราง
        </button>
        <GridEditor table={selectedTable} canEdit={canEdit} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <p className="label-mono">ตารางข้อมูล</p>
          <h2 className="section-heading">
            <span className="font-display">ตารางข้อมูล</span>
          </h2>
        </div>
        {canEdit && (
          <Button size="sm" onClick={() => { setEditingTable(null); setShowForm(true); }} leftIcon={<Plus className="h-4 w-4" />}>สร้างตาราง</Button>
        )}
      </div>

      {loading ? (
        <div className="flex justify-center py-16"><div className="h-6 w-6 animate-spin rounded-full border-2 border-primary-900 border-t-transparent" /></div>
      ) : tables.length === 0 ? (
        <Card><EmptyState icon={<Table className="h-8 w-8" />} title="ยังไม่มีตารางข้อมูล" description="กดสร้างตารางเพื่อเริ่มใช้งาน" /></Card>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {tables.map((t) => (
            <Card key={t.id} animate hover>
              <CardBody>
                <button onClick={() => setSelectedTable(t)} className="flex w-full items-center justify-between">
                  <div className="flex items-center gap-3 text-left">
                    <div className="flex h-10 w-10 items-center justify-center rounded-pill bg-primary-100 text-primary-700">
                      <Table className="h-5 w-5" />
                    </div>
                    <div>
                      <p className="font-display text-lg text-primary-900">{t.name}</p>
                      {t.description && <p className="text-xs text-surface-400">{t.description}</p>}
                    </div>
                  </div>
                  <ChevronRight className="h-5 w-5 text-surface-300" />
                </button>
                {canEdit && (
                  <div className="mt-3 flex gap-2">
                    <Button size="sm" variant="tertiary" onClick={() => { setEditingTable(t); setShowForm(true); }} leftIcon={<Edit2 className="h-3.5 w-3.5" />}>เปลี่ยนชื่อ</Button>
                    <Button size="sm" variant="tertiary" onClick={() => duplicateTable(t)} leftIcon={<Copy className="h-3.5 w-3.5" />}>สำเนา</Button>
                    <Button size="sm" variant="tertiary" onClick={() => setConfirmDelete(t)} leftIcon={<Trash2 className="h-3.5 w-3.5" />}>ลบ</Button>
                  </div>
                )}
              </CardBody>
            </Card>
          ))}
        </div>
      )}

      {showForm && (
        <TableFormModal
          table={editingTable}
          onClose={() => { setShowForm(false); setEditingTable(null); }}
          onSaved={() => { setShowForm(false); setEditingTable(null); load(); }}
          onCreate={createTable}
        />
      )}

      {confirmDelete && (
        <Modal open onClose={() => setConfirmDelete(null)} title="ลบตาราง"
          footer={<><Button variant="tertiary" onClick={() => setConfirmDelete(null)}>ยกเลิก</Button><Button variant="danger" onClick={() => deleteTable(confirmDelete)}>ลบถาวร</Button></>}>
          <p className="text-sm text-surface-600">ต้องการลบตาราง "{confirmDelete.name}" และข้อมูลทั้งหมดในตารางใช่หรือไม่?</p>
        </Modal>
      )}
    </div>
  );
}

interface TableFormModalProps {
  table: DataTable | null;
  onClose: () => void;
  onSaved: () => void;
  onCreate: (name: string, description: string) => Promise<DataTable | undefined>;
}

function TableFormModal({ table, onClose, onSaved, onCreate }: TableFormModalProps) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [name, setName] = useState(table?.name ?? '');
  const [description, setDescription] = useState(table?.description ?? '');

  const submit = async () => {
    if (!name) { setError('กรุณากรอกชื่อตาราง'); return; }
    setSaving(true);
    setError('');
    try {
      if (table) {
        const { error: updErr } = await supabase.from('data_tables').update({ name, description: description || null }).eq('id', table.id);
        if (updErr) throw updErr;
      } else {
        await onCreate(name, description);
      }
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'เกิดข้อผิดพลาด');
    }
    setSaving(false);
  };

  return (
    <Modal open onClose={onClose} title={table ? 'เปลี่ยนชื่อตาราง' : 'สร้างตารางใหม่'}
      footer={<><Button variant="tertiary" onClick={onClose}>ยกเลิก</Button><Button onClick={submit} loading={saving}>บันทึก</Button></>}>
      <div className="space-y-4">
        {error && <div className="rounded-card bg-error-50 p-3 text-sm text-error-700">{error}</div>}
        <div>
          <label className="label-mono">ชื่อตาราง *</label>
          <input type="text" value={name} onChange={(e) => setName(e.target.value)} className="input-field mt-1" />
        </div>
        <div>
          <label className="label-mono">คำอธิบาย</label>
          <input type="text" value={description} onChange={(e) => setDescription(e.target.value)} className="input-field mt-1" />
        </div>
        {!table && (
          <p className="text-xs text-surface-400">จะสร้างคอลัมน์เริ่มต้นให้อัตโนมัติ: ชื่อ, สถานะ, มูลค่า</p>
        )}
      </div>
    </Modal>
  );
}
