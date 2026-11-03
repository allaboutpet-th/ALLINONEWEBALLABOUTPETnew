import { useState, useEffect, useCallback } from 'react';
import { Search, Eye, ChevronRight, GitBranch, Edit } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { Card, CardBody, Badge, Button, EmptyState, Modal } from '@/components/ui';
import type { Profile, Role, Branch } from '@/lib/types';
import { EditUserModal } from './EditUserModal';

interface Props {
  canEdit: boolean;
  roles: Role[];
  onStatsUpdate: (stats: { total: number; active: number; pending: number; admin: number }) => void;
}

interface UserWithRoles extends Profile {
  user_roles?: { role_id: string }[];
  user_branches?: { branch_id: string }[];
}

export function ActiveUsers({ canEdit, roles, onStatsUpdate }: Props) {
  const { profile: currentUser, branches: allBranches } = useAuth();
  const [users, setUsers] = useState<UserWithRoles[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selectedUser, setSelectedUser] = useState<UserWithRoles | null>(null);
  const [editingRoles, setEditingRoles] = useState<string[]>([]);
  const [editingBranchIds, setEditingBranchIds] = useState<string[]>([]);
  const [allBranchList, setAllBranchList] = useState<Branch[]>([]);
  const [editingUser, setEditingUser] = useState<Profile | null>(null);
  const { hasRole } = useAuth();
  const isSuperAdmin = hasRole(['owner', 'super_admin']);

  const load = useCallback(async () => {
    setLoading(true);
    const [{ data: profiles }, { data: userRoles }, { data: userBranches }, { data: branchList }] = await Promise.all([
      supabase.from('profiles').select('*').order('created_at', { ascending: false }),
      supabase.from('user_roles').select('user_id, role_id'),
      supabase.from('user_branches').select('user_id, branch_id'),
      supabase.from('branches').select('*').order('name'),
    ]);

    if (branchList) setAllBranchList(branchList as Branch[]);

    const roleMap = new Map<string, string[]>();
    for (const ur of userRoles ?? []) {
      if (!roleMap.has(ur.user_id)) roleMap.set(ur.user_id, []);
      roleMap.get(ur.user_id)!.push(ur.role_id);
    }

    const branchMap = new Map<string, string[]>();
    for (const ub of userBranches ?? []) {
      if (!branchMap.has(ub.user_id)) branchMap.set(ub.user_id, []);
      branchMap.get(ub.user_id)!.push(ub.branch_id);
    }

    const combined = (profiles ?? []).map((p) => ({
      ...p,
      user_roles: (roleMap.get(p.id) ?? []).map((rid) => ({ role_id: rid })),
      user_branches: (branchMap.get(p.id) ?? []).map((bid) => ({ branch_id: bid })),
    })) as UserWithRoles[];
    setUsers(combined);

    const active = combined.filter((u) => u.status === 'active').length;
    const pending = combined.filter((u) => u.status === 'pending').length;
    const adminRoles = new Set((roles.filter((r) => ['owner', 'super_admin', 'admin'].includes(r.key)).map((r) => r.id)));
    const admin = combined.filter((u) => u.user_roles?.some((ur) => adminRoles.has(ur.role_id))).length;
    onStatsUpdate({ total: combined.length, active, pending, admin });
    setLoading(false);
  }, [roles, onStatsUpdate]);

  useEffect(() => { load(); }, [load]);

  const filtered = users.filter((u) => {
    if (!search) return true;
    const q = search.toLowerCase();
    const userRoleKeys = (u.user_roles ?? []).map((ur) => roles.find((r) => r.id === ur.role_id)?.key ?? '');
    return (
      u.full_name.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      (u.position ?? '').toLowerCase().includes(q) ||
      userRoleKeys.some((k) => k.includes(q))
    );
  });

  const roleName = (roleId: string) => roles.find((r) => r.id === roleId);
  const roleTone = (key: string) => {
    if (['owner', 'super_admin'].includes(key)) return 'primary' as const;
    if (key === 'admin') return 'info' as const;
    if (key === 'manager') return 'accent' as const;
    return 'neutral' as const;
  };

  const toggleStatus = async (user: UserWithRoles) => {
    const newStatus = user.status === 'active' ? 'inactive' : 'active';
    await supabase.rpc('set_user_status', { p_user_id: user.id, p_status: newStatus });
    load();
  };

  const openRoleEditor = (user: UserWithRoles) => {
    setSelectedUser(user);
    setEditingRoles((user.user_roles ?? []).map((ur) => roles.find((r) => r.id === ur.role_id)?.key ?? '').filter(Boolean));
    setEditingBranchIds((user.user_branches ?? []).map((ub) => ub.branch_id));
  };

  const saveRoles = async () => {
    if (!selectedUser) return;
    await supabase.rpc('set_user_roles', { p_user_id: selectedUser.id, p_role_keys: editingRoles });

    // Save branch assignments
    await supabase.from('user_branches').delete().eq('user_id', selectedUser.id);
    if (editingBranchIds.length > 0) {
      await supabase.from('user_branches').insert(
        editingBranchIds.map((bid) => ({ user_id: selectedUser.id, branch_id: bid })),
      );
    }

    setSelectedUser(null);
    load();
  };

  return (
    <div className="space-y-4">
      {/* Search */}
      <div className="relative">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-surface-400" />
        <input
          type="text"
          placeholder="ค้นหาตามชื่อ, อีเมล, ตำแหน่ง, บทบาท..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="input-field pl-10"
        />
      </div>

      {loading ? (
        <div className="flex justify-center py-16"><div className="h-6 w-6 animate-spin rounded-full border-2 border-primary-900 border-t-transparent" /></div>
      ) : filtered.length === 0 ? (
        <Card><EmptyState icon={<Search className="h-8 w-8" />} title="ไม่พบผู้ใช้" /></Card>
      ) : (
        <Card>
          {/* Phones: one card per user */}
          <ul className="divide-y divide-[var(--line)] md:hidden">
            {filtered.map((u) => {
              const userRoles = (u.user_roles ?? []).map((ur) => roleName(ur.role_id)).filter(Boolean);
              return (
                <li key={u.id} className="p-4">
                  <div className="flex items-start gap-3">
                    {u.avatar_url ? (
                      <img src={u.avatar_url} alt="" className="h-11 w-11 shrink-0 rounded-full object-cover" />
                    ) : (
                      <div className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[var(--brand-50)] text-sm font-bold text-[var(--brand)]">
                        {(u.full_name.trim().replace(/^(พี่|น้อง|นางสาว|นาย|นาง|คุณ)\s*/, '') || u.full_name).match(/^[เแโใไ]?.[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E]*/u)?.[0] ?? '?'}
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <p className="truncate font-semibold text-[var(--ink)]">{u.full_name}</p>
                        <Badge tone={u.status === 'active' ? 'success' : u.status === 'pending' ? 'warning' : 'neutral'} dot>
                          {u.status === 'active' ? 'ใช้งาน' : u.status === 'pending' ? 'รออนุมัติ' : 'ปิดใช้งาน'}
                        </Badge>
                      </div>
                      <p className="truncate text-sm text-[var(--ink-3)]">{u.email}</p>
                      <p className="mt-0.5 text-sm text-[var(--ink-2)]">{u.position ?? 'ไม่ระบุตำแหน่ง'}</p>
                      {userRoles.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1">
                          {userRoles.map((r) => <Badge key={r!.id} tone={roleTone(r!.key)}>{r!.name}</Badge>)}
                        </div>
                      )}
                    </div>
                  </div>
                  {canEdit && (
                    <div className="mt-3 grid grid-cols-3 gap-2">
                      <Button size="sm" variant="secondary" onClick={() => setEditingUser(u)} leftIcon={<Edit className="h-3.5 w-3.5" />}>แก้ไข</Button>
                      <Button size="sm" variant="secondary" onClick={() => openRoleEditor(u)}>บทบาท</Button>
                      <Button size="sm" variant="secondary" onClick={() => toggleStatus(u)}>{u.status === 'active' ? 'ปิด' : 'เปิด'}</Button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>

          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-surface-100 text-left text-xs text-surface-400">
                  <th className="px-4 py-3 font-medium">ผู้ใช้</th>
                  <th className="px-4 py-3 font-medium">ตำแหน่ง</th>
                  <th className="px-4 py-3 font-medium">บทบาท</th>
                  <th className="px-4 py-3 font-medium">สถานะ</th>
                  <th className="px-4 py-3 font-medium text-right">จัดการ</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((u) => {
                  const userRoles = (u.user_roles ?? []).map((ur) => roleName(ur.role_id)).filter(Boolean);
                  return (
                    <tr key={u.id} className="border-b border-surface-50 hover:bg-surface-soft/50">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          {u.avatar_url ? (
                            <img src={u.avatar_url} alt="" className="h-9 w-9 rounded-full object-cover" />
                          ) : (
                            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-primary-100 text-xs font-medium text-primary-700">
                              {u.full_name.slice(0, 2).toUpperCase()}
                            </div>
                          )}
                          <div>
                            <p className="font-medium text-primary-900">{u.full_name}</p>
                            <p className="text-xs text-surface-400">{u.email}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-surface-600">{u.position ?? '—'}</td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1">
                          {userRoles.map((r) => (
                            <Badge key={r!.id} tone={roleTone(r!.key)}>{r!.name}</Badge>
                          ))}
                          {userRoles.length === 0 && <span className="text-xs text-surface-400">—</span>}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <Badge tone={u.status === 'active' ? 'success' : u.status === 'pending' ? 'warning' : 'neutral'} dot>
                          {u.status === 'active' ? 'ใช้งาน' : u.status === 'pending' ? 'รออนุมัติ' : 'ปิดใช้งาน'}
                        </Badge>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-2">
                          {canEdit && (
                            <>
                              <Button size="sm" variant="tertiary" onClick={() => setEditingUser(u)} leftIcon={<Edit className="h-3 w-3" />}>แก้ไข</Button>
                              <Button size="sm" variant="tertiary" onClick={() => openRoleEditor(u)}>บทบาท</Button>
                              <Button size="sm" variant="tertiary" onClick={() => toggleStatus(u)}>
                                {u.status === 'active' ? 'ปิด' : 'เปิด'}
                              </Button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Role editor modal */}
      {selectedUser && (
        <Modal
          open
          onClose={() => setSelectedUser(null)}
          title={`แก้ไขบทบาท — ${selectedUser.full_name}`}
          footer={<><Button variant="tertiary" onClick={() => setSelectedUser(null)}>ยกเลิก</Button><Button onClick={saveRoles}>บันทึก</Button></>}
        >
          <div className="space-y-2">
            <p className="label-mono">บทบาท</p>
            {roles.map((r) => (
              <label key={r.id} className="flex items-center gap-3 rounded-card border border-surface-200 p-3 cursor-pointer hover:bg-surface-soft">
                <input
                  type="checkbox"
                  checked={editingRoles.includes(r.key)}
                  onChange={(e) => {
                    if (e.target.checked) setEditingRoles([...editingRoles, r.key]);
                    else setEditingRoles(editingRoles.filter((k) => k !== r.key));
                  }}
                  className="rounded"
                  disabled={r.key === 'owner' && selectedUser.id !== currentUser?.id}
                />
                <div>
                  <p className="text-sm font-medium text-primary-900">{r.name}</p>
                  <p className="text-xs text-surface-400">{r.key}</p>
                </div>
              </label>
            ))}
          </div>

          <div className="space-y-2 border-t border-surface-100 pt-4 mt-4">
            <p className="label-mono flex items-center gap-2"><GitBranch className="h-4 w-4" /> สาขาที่เข้าถึงได้</p>
            <p className="text-xs text-surface-400">เว้นว่างเพื่อให้เข้าถึงทุกสาขา (เฉพาะ owner/super_admin)</p>
            {allBranchList.map((b) => (
              <label key={b.id} className="flex items-center gap-3 rounded-card border border-surface-200 p-3 cursor-pointer hover:bg-surface-soft">
                <input
                  type="checkbox"
                  checked={editingBranchIds.includes(b.id)}
                  onChange={(e) => {
                    if (e.target.checked) setEditingBranchIds([...editingBranchIds, b.id]);
                    else setEditingBranchIds(editingBranchIds.filter((id) => id !== b.id));
                  }}
                  className="rounded"
                />
                <div className="flex items-center gap-2">
                  <span className={`h-2 w-2 rounded-full ${b.is_active ? 'bg-success-500' : 'bg-surface-300'}`} />
                  <p className="text-sm font-medium text-primary-900">{b.name}</p>
                  <span className="font-mono text-xs text-surface-400">{b.short_code}</span>
                </div>
              </label>
            ))}
          </div>
        </Modal>
      )}

      {editingUser && (
        <EditUserModal
          user={editingUser}
          branches={allBranchList}
          onClose={() => setEditingUser(null)}
          onSaved={load}
        />
      )}
    </div>
  );
}
