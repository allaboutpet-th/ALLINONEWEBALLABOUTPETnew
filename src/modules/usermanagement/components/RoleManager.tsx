import { useState, useEffect, useCallback } from 'react';
import { Shield, Save, RotateCcw, Search, Lock, Eye, Check, AlertCircle } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { Card, CardBody, Badge, Button, EmptyState, Modal } from '@/components/ui';
import type { Role, ModuleDef, AccessLevel, ModuleKey } from '@/lib/types';

interface RolePermission {
  role_id: string;
  module_id: string;
  access_level: AccessLevel;
}

interface RoleWithPermissions extends Role {
  permissions: Map<string, AccessLevel>;
}

const ACCESS_LEVELS: AccessLevel[] = ['none', 'view', 'full'];

const ACCESS_LABEL: Record<AccessLevel, string> = {
  none: 'ไม่มีสิทธิ์',
  view: 'ดูได้',
  full: 'เต็มที่',
};

const ACCESS_SHORT: Record<AccessLevel, string> = {
  none: '—',
  view: 'ดู',
  full: 'เต็ม',
};

function nextLevel(current: AccessLevel): AccessLevel {
  const idx = ACCESS_LEVELS.indexOf(current);
  return ACCESS_LEVELS[(idx + 1) % ACCESS_LEVELS.length];
}

function accessTone(level: AccessLevel): 'neutral' | 'info' | 'success' {
  if (level === 'full') return 'success';
  if (level === 'view') return 'info';
  return 'neutral';
}

const PROTECTED_ROLES = ['owner', 'super_admin'];

export function RoleManager({ canEdit }: { canEdit: boolean }) {
  const { hasRole } = useAuth();
  const isPrivileged = hasRole(['owner', 'super_admin']);

  const [roles, setRoles] = useState<RoleWithPermissions[]>([]);
  const [modules, setModules] = useState<ModuleDef[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState('');
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [confirmReset, setConfirmReset] = useState<RoleWithPermissions | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const [rolesRes, modulesRes, permsRes] = await Promise.all([
      supabase.from('roles').select('*').order('sort_order'),
      supabase.from('modules').select('*').order('sort_order'),
      supabase.from('role_permissions').select('role_id, module_id, access_level'),
    ]);

    if (rolesRes.error) { setError(rolesRes.error.message); setLoading(false); return; }
    if (modulesRes.error) { setError(modulesRes.error.message); setLoading(false); return; }
    if (permsRes.error) { setError(permsRes.error.message); setLoading(false); return; }

    const allRoles = (rolesRes.data as Role[] | null) ?? [];
    const allModules = (modulesRes.data as ModuleDef[] | null) ?? [];
    const allPerms = (permsRes.data as RolePermission[] | null) ?? [];

    setModules(allModules);

    const permMap = new Map<string, Map<string, AccessLevel>>();
    for (const r of allRoles) permMap.set(r.id, new Map());
    for (const p of allPerms) {
      const m = permMap.get(p.role_id);
      if (m) m.set(p.module_id, p.access_level);
    }

    setRoles(allRoles.map((r) => ({ ...r, permissions: permMap.get(r.id) ?? new Map() })));
    setDirty(false);
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const cyclePermission = (roleId: string, moduleId: string) => {
    if (!canEdit || !isPrivileged) return;
    const role = roles.find((r) => r.id === roleId);
    if (role && PROTECTED_ROLES.includes(role.key)) return;

    setRoles((prev) =>
      prev.map((r) => {
        if (r.id !== roleId) return r;
        const current = r.permissions.get(moduleId) ?? 'none';
        const newPerms = new Map(r.permissions);
        newPerms.set(moduleId, nextLevel(current));
        return { ...r, permissions: newPerms };
      }),
    );
    setDirty(true);
  };

  const setEntireRole = (roleId: string, level: AccessLevel) => {
    if (!canEdit || !isPrivileged) return;
    const role = roles.find((r) => r.id === roleId);
    if (role && PROTECTED_ROLES.includes(role.key)) return;

    setRoles((prev) =>
      prev.map((r) => {
        if (r.id !== roleId) return r;
        const newPerms = new Map<string, AccessLevel>();
        for (const m of modules) newPerms.set(m.id, level);
        return { ...r, permissions: newPerms };
      }),
    );
    setDirty(true);
  };

  const save = async () => {
    setSaving(true);
    setError(null);
    setSaved(false);

    try {
      for (const role of roles) {
        if (PROTECTED_ROLES.includes(role.key)) continue;

        const { error: delErr } = await supabase
          .from('role_permissions')
          .delete()
          .eq('role_id', role.id);
        if (delErr) throw delErr;

        const rows = modules
          .map((m) => ({
            role_id: role.id,
            module_id: m.id,
            access_level: role.permissions.get(m.id) ?? 'none',
          }))
          .filter((r) => r.access_level !== 'none');

        if (rows.length > 0) {
          const { error: insErr } = await supabase.from('role_permissions').insert(rows);
          if (insErr) throw insErr;
        }
      }

      setSaved(true);
      setDirty(false);
      setTimeout(() => setSaved(false), 2500);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'บันทึกไม่สำเร็จ');
    } finally {
      setSaving(false);
    }
  };

  const resetRole = async (role: RoleWithPermissions) => {
    setSaving(true);
    setError(null);
    try {
      const { error: delErr } = await supabase
        .from('role_permissions')
        .delete()
        .eq('role_id', role.id);
      if (delErr) throw delErr;

      setRoles((prev) =>
        prev.map((r) =>
          r.id === role.id ? { ...r, permissions: new Map() } : r,
        ),
      );
      setConfirmReset(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'รีเซ็ตไม่สำเร็จ');
    } finally {
      setSaving(false);
    }
  };

  const filteredModules = modules.filter((m) => {
    if (!search) return true;
    const q = search.toLowerCase();
    return m.name.toLowerCase().includes(q) || m.name_en.toLowerCase().includes(q) || m.key.toLowerCase().includes(q);
  });

  if (!isPrivileged) {
    return (
      <Card><CardBody>
        <EmptyState
          icon={<Lock className="h-8 w-8" />}
          title="เฉพาะ Owner / Super Admin"
          description="หน้านี้สำหรับจัดการบทบาทและสิทธิ์เท่านั้น"
        />
      </CardBody></Card>
    );
  }

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-48">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-surface-400" />
          <input
            type="text"
            placeholder="ค้นหาโมดูล..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="input-field pl-10"
          />
        </div>
        <div className="flex items-center gap-2">
          {saved && (
            <span className="flex items-center gap-1.5 text-sm text-success-600">
              <Check className="h-4 w-4" /> บันทึกแล้ว
            </span>
          )}
          {dirty && (
            <span className="flex items-center gap-1.5 text-sm text-warning-600">
              <AlertCircle className="h-4 w-4" /> ยังไม่บันทึก
            </span>
          )}
          <Button
            onClick={save}
            disabled={!canEdit || !dirty || saving}
            loading={saving}
            leftIcon={<Save className="h-4 w-4" />}
          >
            บันทึกสิทธิ์ทั้งหมด
          </Button>
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-card bg-error-50 px-4 py-3 text-sm text-error-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="flex justify-center py-16">
          <div className="h-6 w-6 animate-spin rounded-full border-2 border-primary-900 border-t-transparent" />
        </div>
      ) : roles.length === 0 || modules.length === 0 ? (
        <Card><EmptyState icon={<Shield className="h-8 w-8" />} title="ไม่พบข้อมูลบทบาท" /></Card>
      ) : (
        <>
          {/* Legend */}
          <div className="flex flex-wrap items-center gap-3 rounded-card bg-surface-soft px-4 py-2.5">
            <span className="text-xs font-medium text-surface-500">สัญลักษณ์:</span>
            <span className="flex items-center gap-1.5 text-xs text-surface-600">
              <span className="flex h-5 w-5 items-center justify-center rounded bg-surface-100 text-surface-400">—</span>
              ไม่มีสิทธิ์
            </span>
            <span className="flex items-center gap-1.5 text-xs text-surface-600">
              <span className="flex h-5 w-5 items-center justify-center rounded bg-info-50 text-info-700"><Eye className="h-3 w-3" /></span>
              ดูได้
            </span>
            <span className="flex items-center gap-1.5 text-xs text-surface-600">
              <span className="flex h-5 w-5 items-center justify-center rounded bg-success-50 text-success-700"><Check className="h-3 w-3" /></span>
              เต็มที่
            </span>
            <span className="ml-auto text-xs text-surface-400">คลิกที่ช่องเพื่อสลับสิทธิ์</span>
          </div>

          {/* Permission matrix */}
          <Card>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-surface-100">
                    <th className="sticky left-0 top-0 z-30 bg-white px-4 py-3 text-left text-xs font-medium text-surface-400 border-r border-surface-100">
                      โมดูล \ บทบาท
                    </th>
                    {roles.map((r) => {
                      const isProtected = PROTECTED_ROLES.includes(r.key);
                      return (
                        <th key={r.id} className="sticky top-0 z-20 bg-white px-3 py-3 text-center min-w-28">
                          <div className="flex flex-col items-center gap-1">
                            <span className={`text-xs font-medium ${isProtected ? 'text-primary-900' : 'text-surface-700'}`}>
                              {r.name}
                            </span>
                            <div className="flex items-center gap-1">
                              <span className="font-mono text-[10px] text-surface-400">{r.key}</span>
                              {isProtected && <Lock className="h-3 w-3 text-surface-300" />}
                            </div>
                            {canEdit && !isProtected && (
                              <div className="flex gap-0.5 mt-0.5">
                                <button
                                  onClick={() => setEntireRole(r.id, 'none')}
                                  className="rounded px-1.5 py-0.5 text-[10px] text-surface-400 hover:bg-surface-100 hover:text-surface-600"
                                  title="ตั้งทั้งหมดเป็น ไม่มีสิทธิ์"
                                >ปิดทั้งหมด</button>
                                <button
                                  onClick={() => setEntireRole(r.id, 'full')}
                                  className="rounded px-1.5 py-0.5 text-[10px] text-surface-400 hover:bg-surface-100 hover:text-surface-600"
                                  title="ตั้งทั้งหมดเป็น เต็มที่"
                                >เปิดทั้งหมด</button>
                              </div>
                            )}
                          </div>
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody>
                  {filteredModules.map((m) => (
                    <tr key={m.id} className="group border-b border-surface-50">
                      <td className="sticky left-0 z-10 bg-white group-hover:bg-surface-50 px-4 py-2.5 border-r border-surface-100">
                        <div className="flex flex-col">
                          <span className="text-sm font-medium text-primary-900">{m.name}</span>
                          <span className="font-mono text-[10px] text-surface-400">{m.key}</span>
                        </div>
                      </td>
                      {roles.map((r) => {
                        const level = r.permissions.get(m.id) ?? 'none';
                        const isProtected = PROTECTED_ROLES.includes(r.key);
                        const isFull = isProtected || level === 'full';
                        const canClick = canEdit && !isProtected;

                        return (
                          <td key={r.id} className="px-3 py-2.5 text-center border-r border-surface-50 group-hover:bg-surface-soft/30">
                            <button
                              onClick={() => cyclePermission(r.id, m.id)}
                              disabled={!canClick}
                              className={`flex h-8 w-8 items-center justify-center rounded-lg mx-auto transition ${
                                isProtected
                                  ? 'bg-primary-900 text-white cursor-not-allowed'
                                  : level === 'full'
                                    ? 'bg-success-500 text-white hover:bg-success-600'
                                    : level === 'view'
                                      ? 'bg-info-50 text-info-700 hover:bg-info-100'
                                      : 'bg-surface-100 text-surface-400 hover:bg-surface-200'
                              } ${canClick ? 'cursor-pointer' : 'cursor-default'}`}
                              title={isProtected ? 'บทบาทนี้มีสิทธิ์เต็มที่เสมอ' : ACCESS_LABEL[level]}
                            >
                              {isProtected ? (
                                <Lock className="h-3.5 w-3.5" />
                              ) : level === 'full' ? (
                                <Check className="h-4 w-4" />
                              ) : level === 'view' ? (
                                <Eye className="h-3.5 w-3.5" />
                              ) : (
                                <span className="text-xs">{ACCESS_SHORT[level]}</span>
                              )}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          {/* Per-role summary cards */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {roles.map((r) => {
              const isProtected = PROTECTED_ROLES.includes(r.key);
              const fullCount = modules.filter((m) => (r.permissions.get(m.id) ?? 'none') === 'full').length;
              const viewCount = modules.filter((m) => (r.permissions.get(m.id) ?? 'none') === 'view').length;
              const noneCount = modules.length - fullCount - viewCount;

              return (
                <div
                  key={r.id}
                  className="flex flex-col rounded-card border border-surface-100 p-4"
                >
                  <div className="mb-3 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className={`flex h-8 w-8 items-center justify-center rounded-pill ${
                        isProtected ? 'bg-primary-900 text-white' : 'bg-primary-50 text-primary-700'
                      }`}>
                        <Shield className="h-4 w-4" />
                      </span>
                      <div>
                        <p className="text-sm font-semibold text-primary-900">{r.name}</p>
                        <p className="font-mono text-[10px] text-surface-400">{r.key}</p>
                      </div>
                    </div>
                    {isProtected && <Badge tone="primary" dot>ป้องกัน</Badge>}
                  </div>

                  <div className="flex gap-2 text-xs">
                    <Badge tone="success">{fullCount} เต็มที่</Badge>
                    <Badge tone="info">{viewCount} ดูได้</Badge>
                    <Badge tone="neutral">{noneCount} ปิด</Badge>
                  </div>

                  {canEdit && !isProtected && (
                    <div className="mt-3 flex gap-2 pt-3 border-t border-surface-50">
                      <Button size="sm" variant="tertiary" onClick={() => setEntireRole(r.id, 'full')} leftIcon={<Check className="h-3 w-3" />}>
                        เปิดทั้งหมด
                      </Button>
                      <Button size="sm" variant="tertiary" onClick={() => setConfirmReset(r)}>
                        <RotateCcw className="h-3 w-3" /> รีเซ็ต
                      </Button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* Reset confirmation */}
      {confirmReset && (
        <Modal
          open
          onClose={() => setConfirmReset(null)}
          title={`รีเซ็ตสิทธิ์ — ${confirmReset.name}`}
          footer={
            <>
              <Button variant="tertiary" onClick={() => setConfirmReset(null)}>ยกเลิก</Button>
              <Button variant="danger" onClick={() => resetRole(confirmReset)} loading={saving}>
                รีเซ็ตทั้งหมด
              </Button>
            </>
          }
        >
          <p className="text-sm text-surface-600">
            การรีเซ็ตจะล้างสิทธิ์ทั้งหมดของบทบาท "{confirmReset.name}" ออกจากระบบ
            ผู้ใช้ที่มีบทบาทนี้จะไม่สามารถเข้าถึงโมดูลใดๆ ได้จนกว่าจะกำหนดสิทธิ์ใหม่
          </p>
        </Modal>
      )}
    </div>
  );
}
