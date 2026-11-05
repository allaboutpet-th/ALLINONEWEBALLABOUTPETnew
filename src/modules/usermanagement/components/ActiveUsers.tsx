import { useState, useEffect, useCallback } from 'react';
import { Search, GitBranch, Pencil, Shield, Power, CalendarRange, CalendarOff, Check } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { Avatar, Button, Modal } from '@/components/ui';
import type { Profile, Role, Branch } from '@/lib/types';
import { EditUserModal } from './EditUserModal';

interface Props {
  canEdit: boolean;
  roles: Role[];
  onStatsUpdate: (stats: { total: number; active: number; pending: number; admin: number; faces: { src: string | null; name: string }[] }) => void;
}

interface UserWithRoles extends Profile {
  user_roles?: { role_id: string }[];
  user_branches?: { branch_id: string }[];
}

export function ActiveUsers({ canEdit, roles, onStatsUpdate }: Props) {
  const { profile: currentUser } = useAuth();
  const [users, setUsers] = useState<UserWithRoles[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'active' | 'off' | 'untracked' | 'unlinked'>('all');
  const [selectedUser, setSelectedUser] = useState<UserWithRoles | null>(null);
  const [editingRoles, setEditingRoles] = useState<string[]>([]);
  const [editingBranchIds, setEditingBranchIds] = useState<string[]>([]);
  const [allBranchList, setAllBranchList] = useState<Branch[]>([]);
  const [editingUser, setEditingUser] = useState<Profile | null>(null);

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
    onStatsUpdate({ total: combined.length, active, pending, admin, faces: combined.filter((u) => u.status === 'active').slice(0, 6).map((u) => ({ src: u.avatar_url, name: u.full_name })) });
    setLoading(false);
  }, [roles, onStatsUpdate]);

  useEffect(() => { load(); }, [load]);

  const FILTERS = [
    { k: 'all', label: 'ทั้งหมด', test: () => true },
    { k: 'active', label: 'ใช้งาน', test: (u: UserWithRoles) => u.status === 'active' },
    { k: 'off', label: 'ปิดใช้งาน', test: (u: UserWithRoles) => u.status !== 'active' },
    { k: 'untracked', label: 'ไม่นับเช็คอิน', test: (u: UserWithRoles) => u.track_attendance === false },
    { k: 'unlinked', label: 'ยังไม่ผูกตาราง', test: (u: UserWithRoles) => u.status === 'active' && u.track_attendance !== false && !u.nickname },
  ] as const;
  const filtered = users.filter((u) => {
    if (!FILTERS.find((f) => f.k === filter)!.test(u)) return false;
    if (!search) return true;
    const q = search.toLowerCase();
    const userRoleKeys = (u.user_roles ?? []).map((ur) => roles.find((r) => r.id === ur.role_id)?.key ?? '');
    return (
      u.full_name.toLowerCase().includes(q) ||
      (u.nickname ?? '').toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      (u.position ?? '').toLowerCase().includes(q) ||
      userRoleKeys.some((k) => k.includes(q))
    );
  });

  const roleName = (roleId: string) => roles.find((r) => r.id === roleId);

  const toggleTrack = async (user: UserWithRoles) => {
    const next = user.track_attendance === false;
    setUsers((list) => list.map((x) => (x.id === user.id ? { ...x, track_attendance: next } : x)));
    const { error } = await supabase.from('profiles').update({ track_attendance: next }).eq('id', user.id);
    if (error) { alert(`บันทึกไม่สำเร็จ: ${error.message}`); load(); }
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

  const ROLE_TONE: Record<string, string> = { owner: '#E11D74', super_admin: '#8B5CF6', admin: '#2F7CF6', manager: '#FF6A13' };
  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <label className="relative flex-1">
          <Search size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--ink-3)]" />
          <input type="text" placeholder="ค้นหาชื่อ ชื่อเล่น อีเมล ตำแหน่ง" value={search} onChange={(e) => setSearch(e.target.value)} className="input-field pl-10" />
        </label>
      </div>
      <div className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1">
        {FILTERS.map((f) => {
          const n = users.filter((u) => f.test(u)).length;
          const on = filter === f.k;
          return (
            <button key={f.k} onClick={() => setFilter(f.k)} className={`relative min-h-[40px] shrink-0 rounded-full px-4 text-sm font-semibold transition ${on ? 'text-white' : 'bg-[var(--surface)] text-[var(--ink-2)] shadow-[inset_0_0_0_1px_var(--line)]'}`}>
              {on && <motion.span layoutId="um-filter" className="absolute inset-0 rounded-full" style={{ background: 'var(--brand-grad)' }} transition={{ type: 'spring', stiffness: 480, damping: 36 }} />}
              <span className="relative">{f.label} <span className={on ? 'text-white/80' : 'text-[var(--ink-3)]'}>{n}</span></span>
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{Array.from({ length: 6 }, (_, i) => <div key={i} className="sal-skel h-44" />)}</div>
      ) : filtered.length === 0 ? (
        <div className="m-card grid place-items-center gap-2 p-10 text-center">
          <span className="grid h-14 w-14 place-items-center rounded-2xl bg-[var(--brand-50)] text-[var(--brand)]"><Search size={24} /></span>
          <p className="font-bold text-[var(--ink)]">ไม่พบผู้ใช้</p>
        </div>
      ) : (
        <motion.div layout className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          <AnimatePresence>
            {filtered.map((u, i) => {
              const userRoles = (u.user_roles ?? []).map((ur) => roleName(ur.role_id)).filter(Boolean);
              const active = u.status === 'active';
              const tracked = u.track_attendance !== false;
              return (
                <motion.article key={u.id} layout initial={{ opacity: 0, y: 16, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, scale: 0.95 }}
                  transition={{ delay: Math.min(i * 0.03, 0.3), ease: [0.22, 1, 0.36, 1] }} whileHover={{ y: -3 }}
                  className={`m-card flex flex-col p-4 ${active ? '' : 'opacity-70'}`}>
                  <div className="flex items-start gap-3">
                    <span className="relative">
                      <Avatar src={u.avatar_url} name={u.full_name} size={52} />
                      <span className={`absolute bottom-0 right-0 h-3.5 w-3.5 rounded-full ring-2 ring-[var(--surface)] ${active ? 'bg-[var(--success)]' : u.status === 'pending' ? 'bg-amber-500' : 'bg-slate-400'}`} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="font-bold leading-tight text-[var(--ink)]">{u.full_name}</p>
                      <p className="truncate text-xs text-[var(--ink-3)]">{u.email}</p>
                      <p className="mt-0.5 text-xs text-[var(--ink-2)]">{u.position || 'ไม่ระบุตำแหน่ง'}{u.id === currentUser?.id && ' · คุณ'}</p>
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {u.nickname
                      ? <span className="inline-flex items-center gap-1 rounded-full bg-[var(--brand-50)] px-2.5 py-0.5 text-xs font-bold text-[var(--brand)]"><CalendarRange size={12} />ตาราง: {u.nickname}</span>
                      : tracked && active && <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-xs font-bold text-amber-700 dark:text-amber-300"><CalendarOff size={12} />ยังไม่ผูกตาราง</span>}
                    {userRoles.map((r) => {
                      const c = ROLE_TONE[r!.key] ?? '#64748B';
                      return <span key={r!.id} className="rounded-full px-2.5 py-0.5 text-xs font-bold" style={{ background: `${c}1a`, color: c }}>{r!.name}</span>;
                    })}
                    {userRoles.length === 0 && <span className="rounded-full bg-slate-500/10 px-2.5 py-0.5 text-xs text-[var(--ink-3)]">ไม่มีบทบาท</span>}
                  </div>

                  <div className="mt-auto pt-3">
                    <button type="button" disabled={!canEdit} onClick={() => toggleTrack(u)} aria-pressed={tracked}
                      className="flex w-full items-center gap-2 rounded-xl bg-[var(--bg)] px-3 py-2 text-left text-sm ring-1 ring-inset ring-[var(--line)] disabled:cursor-default">
                      <span className="flex-1 font-semibold text-[var(--ink-2)]">นับเข้าระบบเช็คอิน</span>
                      <span className={`relative h-6 w-10 shrink-0 rounded-full transition-colors ${tracked ? 'bg-[var(--success)]' : 'bg-[var(--line)]'}`}>
                        <motion.span layout className="absolute top-1 h-4 w-4 rounded-full bg-white shadow" style={{ left: tracked ? 20 : 4 }} transition={{ type: 'spring', stiffness: 500, damping: 30 }} />
                      </span>
                    </button>
                    {canEdit && (
                      <div className="mt-2 grid grid-cols-3 gap-1.5">
                        {[
                          { icon: Pencil, label: 'แก้ไข', on: () => setEditingUser(u) },
                          { icon: Shield, label: 'บทบาท', on: () => openRoleEditor(u) },
                          { icon: Power, label: active ? 'ปิด' : 'เปิด', on: () => toggleStatus(u), danger: active },
                        ].map((b) => (
                          <motion.button key={b.label} whileTap={{ scale: 0.94 }} onClick={b.on}
                            className={`inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl text-sm font-semibold transition ${b.danger ? 'text-[var(--ink-3)] hover:bg-red-500/10 hover:text-[var(--danger)]' : 'text-[var(--ink-2)] hover:bg-[var(--brand-50)] hover:text-[var(--brand)]'}`}>
                            <b.icon size={15} />{b.label}
                          </motion.button>
                        ))}
                      </div>
                    )}
                  </div>
                </motion.article>
              );
            })}
          </AnimatePresence>
        </motion.div>
      )}

      {selectedUser && (
        <Modal open onClose={() => setSelectedUser(null)} size="lg" icon={<Shield size={18} />} title={`บทบาทของ ${selectedUser.full_name}`} subtitle="เลือกได้หลายบทบาท สิทธิ์จะรวมกัน"
          footer={<><Button variant="tertiary" onClick={() => setSelectedUser(null)}>ยกเลิก</Button><Button onClick={saveRoles}>บันทึก</Button></>}>
          <div className="grid gap-2 sm:grid-cols-2">
            {roles.map((r, i) => {
              const on = editingRoles.includes(r.key);
              const locked = r.key === 'owner' && selectedUser.id !== currentUser?.id;
              const c = ROLE_TONE[r.key] ?? '#64748B';
              return (
                <motion.button key={r.id} type="button" disabled={locked} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.03 }}
                  onClick={() => setEditingRoles(on ? editingRoles.filter((k) => k !== r.key) : [...editingRoles, r.key])}
                  className={`flex items-center gap-3 rounded-2xl p-3 text-left ring-1 ring-inset transition disabled:opacity-40 ${on ? 'ring-2' : 'ring-[var(--line)] hover:bg-[var(--bg)]'}`}
                  style={on ? { boxShadow: `inset 0 0 0 2px ${c}`, background: `${c}10` } : undefined}>
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl" style={{ background: `${c}1a`, color: c }}><Shield size={18} /></span>
                  <span className="min-w-0 flex-1"><span className="block font-bold text-[var(--ink)]">{r.name}</span><span className="text-xs text-[var(--ink-3)]">{r.key}</span></span>
                  <span className={`grid h-6 w-6 place-items-center rounded-full ${on ? 'text-white' : 'ring-1 ring-inset ring-[var(--line)]'}`} style={on ? { background: c } : undefined}>{on && <Check size={14} />}</span>
                </motion.button>
              );
            })}
          </div>
          <p className="mb-2 mt-5 flex items-center gap-2 font-bold text-[var(--ink)]"><GitBranch size={16} />สาขาที่เข้าถึงได้</p>
          <p className="mb-2 text-xs text-[var(--ink-3)]">ไม่เลือกเลย = ทุกสาขา (เฉพาะ owner/super_admin)</p>
          <div className="flex flex-wrap gap-2">
            {allBranchList.map((b) => {
              const on = editingBranchIds.includes(b.id);
              return (
                <button key={b.id} type="button" onClick={() => setEditingBranchIds(on ? editingBranchIds.filter((x) => x !== b.id) : [...editingBranchIds, b.id])}
                  className={`inline-flex min-h-[40px] items-center gap-2 rounded-full px-4 text-sm font-semibold transition ${on ? 'bg-[var(--brand)] text-white' : 'bg-[var(--bg)] text-[var(--ink-2)] ring-1 ring-inset ring-[var(--line)]'}`}>
                  <span className={`h-2 w-2 rounded-full ${b.is_active ? 'bg-[var(--success)]' : 'bg-slate-400'}`} />{b.name}
                </button>
              );
            })}
          </div>
        </Modal>
      )}

      {editingUser && <EditUserModal user={editingUser} branches={allBranchList} onClose={() => setEditingUser(null)} onSaved={load} />}
    </div>
  );
}
