import { useState, useEffect, useCallback } from 'react';
import { Building2, Plus, Edit2, Power, AlertTriangle, MapPin, Check } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { Card, CardBody, Badge, Button, EmptyState, Modal } from '@/components/ui';
import type { Branch } from '@/lib/types';

interface Props {
  canEdit: boolean;
}

interface BranchUsage {
  users: number;
  products: number;
  tasks: number;
}

export function BranchCards({ canEdit }: Props) {
  const { branches, activeBranch, setActiveBranchId, refreshProfile } = useAuth();
  const [showForm, setShowForm] = useState(false);
  const [editingBranch, setEditingBranch] = useState<Branch | null>(null);
  const [usageCheck, setUsageCheck] = useState<{ branch: Branch; usage: BranchUsage } | null>(null);
  const [checking, setChecking] = useState(false);

  const checkUsage = async (branch: Branch): Promise<BranchUsage> => {
    const [usersRes, productsRes, tasksRes] = await Promise.all([
      supabase.from('profiles').select('id', { count: 'exact', head: true }).eq('default_branch_id', branch.id),
      supabase.from('products').select('id', { count: 'exact', head: true }),
      supabase.from('tasks').select('id', { count: 'exact', head: true }).eq('branch_id', branch.id),
    ]);
    return {
      users: usersRes.count ?? 0,
      products: productsRes.count ?? 0,
      tasks: tasksRes.count ?? 0,
    };
  };

  const toggleActive = async (branch: Branch) => {
    if (branch.is_active) {
      // Check usage before deactivating
      setChecking(true);
      const usage = await checkUsage(branch);
      setChecking(false);
      if (usage.users > 0 || usage.products > 0 || usage.tasks > 0) {
        setUsageCheck({ branch, usage });
        return;
      }
    }
    await doToggle(branch);
  };

  const doToggle = async (branch: Branch) => {
    await supabase.from('branches').update({ is_active: !branch.is_active }).eq('id', branch.id);
    setUsageCheck(null);
    await refreshProfile();
  };

  const switchTo = (branch: Branch) => {
    if (branch.is_active) setActiveBranchId(branch.id);
  };

  return (
    <div className="space-y-4">
      {canEdit && (
        <div className="flex justify-end">
          <Button size="sm" onClick={() => { setEditingBranch(null); setShowForm(true); }} leftIcon={<Plus className="h-4 w-4" />}>เพิ่มสาขา</Button>
        </div>
      )}

      {branches.length === 0 ? (
        <Card><EmptyState icon={<Building2 className="h-8 w-8" />} title="ยังไม่มีสาขา" /></Card>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
          {branches.map((b) => {
            const isActiveBranch = activeBranch?.id === b.id;
            return (
              <Card key={b.id} animate hover>
                <CardBody>
                  <div className="flex items-start justify-between">
                    <div className="flex items-center gap-3">
                      <div className={`flex h-10 w-10 items-center justify-center rounded-pill ${b.is_active ? 'bg-primary-100 text-primary-700' : 'bg-surface-100 text-surface-400'}`}>
                        <Building2 className="h-5 w-5" />
                      </div>
                      <div>
                        <p className="font-display text-lg text-primary-900">{b.name}</p>
                        <p className="font-mono text-xs text-surface-400">{b.short_code}</p>
                      </div>
                    </div>
                    <Badge tone={b.is_active ? 'success' : 'neutral'} dot>
                      {b.is_active ? 'ใช้งาน' : 'ปิด'}
                    </Badge>
                  </div>

                  {b.address && (
                    <p className="mt-3 flex items-center gap-1.5 text-sm text-surface-500">
                      <MapPin className="h-3.5 w-3.5" /> {b.address}
                    </p>
                  )}

                  {isActiveBranch && (
                    <p className="mt-2 flex items-center gap-1.5 text-xs font-medium text-primary-700">
                      <Check className="h-3.5 w-3.5" /> กำลังใช้งานอยู่
                    </p>
                  )}

                  {canEdit && (
                    <div className="mt-4 flex flex-wrap gap-2">
                      <Button size="sm" variant="tertiary" onClick={() => { setEditingBranch(b); setShowForm(true); }} leftIcon={<Edit2 className="h-3.5 w-3.5" />}>แก้ไข</Button>
                      {!isActiveBranch && b.is_active && (
                        <Button size="sm" variant="tertiary" onClick={() => switchTo(b)}>สลับมาใช้</Button>
                      )}
                      <Button
                        size="sm"
                        variant={b.is_active ? 'tertiary' : 'secondary'}
                        onClick={() => toggleActive(b)}
                        loading={checking}
                        leftIcon={<Power className="h-3.5 w-3.5" />}
                      >
                        {b.is_active ? 'ปิดใช้งาน' : 'เปิดใช้งาน'}
                      </Button>
                    </div>
                  )}
                </CardBody>
              </Card>
            );
          })}
        </div>
      )}

      {showForm && (
        <BranchFormModal
          branch={editingBranch}
          onClose={() => { setShowForm(false); setEditingBranch(null); }}
          onSaved={() => { setShowForm(false); setEditingBranch(null); refreshProfile(); }}
        />
      )}

      {usageCheck && (
        <Modal
          open
          onClose={() => setUsageCheck(null)}
          title="ยืนยันการปิดใช้งานสาขา"
          size="md"
          footer={<><Button variant="tertiary" onClick={() => setUsageCheck(null)}>ยกเลิก</Button><Button variant="danger" onClick={() => doToggle(usageCheck.branch)}>ปิดใช้งานทั้งสิ้น</Button></>}
        >
          <div className="space-y-3">
            <div className="flex items-center gap-2 rounded-card bg-error-50 p-3">
              <AlertTriangle className="h-5 w-5 text-error-600 shrink-0" />
              <p className="text-sm text-error-700">
                สาขา "{usageCheck.branch.name}" ยังมีข้อมูลผูกอยู่ การปิดใช้งานอาจส่งผลต่อการทำงาน
              </p>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div className="rounded-card border border-surface-200 p-3 text-center">
                <p className="label-mono">ผู้ใช้</p>
                <p className="font-display text-xl text-primary-900">{usageCheck.usage.users}</p>
              </div>
              <div className="rounded-card border border-surface-200 p-3 text-center">
                <p className="label-mono">สินค้า</p>
                <p className="font-display text-xl text-primary-900">{usageCheck.usage.products}</p>
              </div>
              <div className="rounded-card border border-surface-200 p-3 text-center">
                <p className="label-mono">งาน</p>
                <p className="font-display text-xl text-primary-900">{usageCheck.usage.tasks}</p>
              </div>
            </div>
            <p className="text-xs text-surface-400">หากยืนยัน สาขาจะถูกปิดใช้งาน แต่ข้อมูลทั้งหมดยังคงอยู่</p>
          </div>
        </Modal>
      )}
    </div>
  );
}

interface BranchFormModalProps {
  branch: Branch | null;
  onClose: () => void;
  onSaved: () => void;
}

function BranchFormModal({ branch, onClose, onSaved }: BranchFormModalProps) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [name, setName] = useState(branch?.name ?? '');
  const [shortCode, setShortCode] = useState(branch?.short_code ?? '');
  const [address, setAddress] = useState(branch?.address ?? '');
  const [isActive, setIsActive] = useState(branch?.is_active ?? true);

  const autoCode = (n: string) => {
    if (branch) return;
    const code = n.trim().slice(0, 5).toUpperCase().replace(/\s/g, '');
    setShortCode(code);
  };

  const submit = async () => {
    if (!name || !shortCode) { setError('กรุณากรอกชื่อและรหัสย่อ'); return; }
    setSaving(true);
    setError('');
    try {
      if (branch) {
        const { error: updErr } = await supabase
          .from('branches')
          .update({ name, short_code: shortCode, address: address || null, is_active: isActive })
          .eq('id', branch.id);
        if (updErr) throw updErr;
      } else {
        const { error: insErr } = await supabase
          .from('branches')
          .insert({ name, short_code: shortCode, address: address || null, is_active: isActive });
        if (insErr) throw insErr;
      }
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'เกิดข้อผิดพลาด');
    }
    setSaving(false);
  };

  return (
    <Modal open onClose={onClose} title={branch ? 'แก้ไขสาขา' : 'เพิ่มสาขา'}
      footer={<><Button variant="tertiary" onClick={onClose}>ยกเลิก</Button><Button onClick={submit} loading={saving}>บันทึก</Button></>}>
      <div className="space-y-4">
        {error && <div className="rounded-card bg-error-50 p-3 text-sm text-error-700">{error}</div>}
        <div>
          <label className="label-mono">ชื่อสาขา *</label>
          <input type="text" value={name} onChange={(e) => { setName(e.target.value); autoCode(e.target.value); }} className="input-field mt-1" />
        </div>
        <div>
          <label className="label-mono">รหัสย่อ *</label>
          <input type="text" value={shortCode} onChange={(e) => setShortCode(e.target.value.toUpperCase())} className="input-field mt-1" maxLength={10} />
        </div>
        <div>
          <label className="label-mono">ที่อยู่</label>
          <textarea value={address} onChange={(e) => setAddress(e.target.value)} className="input-field mt-1" rows={2} />
        </div>
        <label className="flex items-center gap-2 text-sm text-surface-600">
          <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} className="rounded" />
          เปิดใช้งานสาขา
        </label>
      </div>
    </Modal>
  );
}
