import { useState, useEffect, useCallback } from 'react';
import { Shield, Save, RotateCcw, Search, Lock, Eye, Check, AlertCircle, Crown, Ban } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { Button, Modal } from '@/components/ui';
import type { Role, ModuleDef, AccessLevel } from '@/lib/types';

interface RolePermission {
  role_id: string;
  module_id: string;
  access_level: AccessLevel;
}

interface RoleWithPermissions extends Role {
  permissions: Map<string, AccessLevel>;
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
  const [activeRole, setActiveRole] = useState<string | null>(null);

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

  const setPermission = (roleId: string, moduleId: string, level: AccessLevel) => {
    if (!canEdit || !isPrivileged) return;
    const role = roles.find((r) => r.id === roleId);
    if (role && PROTECTED_ROLES.includes(role.key)) return;
    setRoles((prev) => prev.map((r) => {
      if (r.id !== roleId) return r;
      const next = new Map(r.permissions);
      next.set(moduleId, level);
      return { ...r, permissions: next };
    }));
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
      <div className="m-card grid place-items-center gap-2 p-10 text-center">
        <span className="grid h-14 w-14 place-items-center rounded-2xl bg-[var(--brand-50)] text-[var(--brand)]"><Lock size={26} /></span>
        <p className="font-bold text-[var(--ink)]">เฉพาะ Owner / Super Admin</p>
        <p className="text-sm text-[var(--ink-3)]">หน้านี้ใช้ตั้งสิทธิ์ของแต่ละบทบาท</p>
      </div>
    );
  }

  const role = roles.find((r) => r.id === activeRole) ?? roles.find((r) => !PROTECTED_ROLES.includes(r.key)) ?? roles[0];
  const LEVEL_UI: { v: AccessLevel; label: string; icon: typeof Eye; on: string }[] = [
    { v: 'none', label: 'ปิด', icon: Ban, on: 'bg-slate-500 text-white' },
    { v: 'view', label: 'ดูได้', icon: Eye, on: 'bg-[var(--link)] text-white' },
    { v: 'full', label: 'เต็มที่', icon: Check, on: 'bg-[var(--success)] text-white' },
  ];

  return (
    <div className="space-y-4">
      {error && <p className="flex items-center gap-2 rounded-2xl bg-red-500/10 p-3 text-sm text-[var(--danger)]"><AlertCircle size={16} />{error}</p>}

      {loading ? <div className="space-y-3"><div className="sal-skel h-24" /><div className="sal-skel h-80" /></div> : !role ? (
        <div className="m-card p-10 text-center text-[var(--ink-3)]">ไม่พบข้อมูลบทบาท</div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[17rem_1fr]">
          {/* Roles */}
          <div className="no-scrollbar flex gap-2 overflow-x-auto lg:flex-col lg:overflow-visible">
            {roles.map((r, i) => {
              const prot = PROTECTED_ROLES.includes(r.key);
              const full = modules.filter((m) => prot || r.permissions.get(m.id) === 'full').length;
              const view = prot ? 0 : modules.filter((m) => r.permissions.get(m.id) === 'view').length;
              const on = r.id === role.id;
              return (
                <motion.button key={r.id} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.04 }}
                  onClick={() => setActiveRole(r.id)}
                  className={`relative min-w-[12rem] shrink-0 overflow-hidden rounded-2xl p-3 text-left transition ${on ? 'text-white shadow-[0_10px_24px_rgb(var(--brand-rgb)/.3)]' : 'm-card hover:-translate-y-0.5'}`}>
                  {on && <motion.span layoutId="role-pill" className="absolute inset-0" style={{ background: 'var(--brand-grad)' }} transition={{ type: 'spring', stiffness: 400, damping: 34 }} />}
                  <span className="relative flex items-center gap-2">
                    <span className={`grid h-9 w-9 place-items-center rounded-xl ${on ? 'bg-white/20' : 'bg-[var(--brand-50)] text-[var(--brand)]'}`}>{prot ? <Crown size={18} /> : <Shield size={18} />}</span>
                    <span className="min-w-0">
                      <span className="block font-bold">{r.name}</span>
                      <span className={`block text-xs ${on ? 'text-white/80' : 'text-[var(--ink-3)]'}`}>{prot ? 'สิทธิ์เต็มทุกเมนูเสมอ' : `เต็ม ${full} · ดู ${view}`}</span>
                    </span>
                  </span>
                  <span className={`relative mt-2 block h-1.5 overflow-hidden rounded-full ${on ? 'bg-white/25' : 'bg-[var(--line)]'}`}>
                    <motion.span className={`block h-full rounded-full ${on ? 'bg-white' : 'bg-[var(--brand)]'}`} initial={{ width: 0 }} animate={{ width: `${modules.length ? ((full + view / 2) / modules.length) * 100 : 0}%` }} />
                  </span>
                </motion.button>
              );
            })}
          </div>

          {/* Modules of the selected role */}
          <section className="m-card overflow-hidden">
            <header className="flex flex-wrap items-center gap-2 border-b border-[var(--line)] p-4">
              <div className="min-w-0 flex-1">
                <h3 className="text-[17px] font-bold text-[var(--ink)]">{role.name}</h3>
                <p className="text-xs text-[var(--ink-3)]">เลือกว่าบทบาทนี้เข้าแต่ละเมนูได้แค่ไหน</p>
              </div>
              {canEdit && !PROTECTED_ROLES.includes(role.key) && <>
                <Button size="sm" variant="tertiary" onClick={() => setEntireRole(role.id, 'full')} leftIcon={<Check size={14} />}>เปิดทั้งหมด</Button>
                <Button size="sm" variant="tertiary" onClick={() => setConfirmReset(role)} leftIcon={<RotateCcw size={14} />}>รีเซ็ต</Button>
              </>}
            </header>
            <div className="p-3 sm:p-4">
              <label className="relative mb-3 block">
                <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--ink-3)]" />
                <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="ค้นหาเมนู" className="input-field pl-9" />
              </label>
              <AnimatePresence mode="wait">
                <motion.ul key={role.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="divide-y divide-[var(--line)]">
                  {filteredModules.map((m) => {
                    const prot = PROTECTED_ROLES.includes(role.key);
                    const level = prot ? 'full' : role.permissions.get(m.id) ?? 'none';
                    return (
                      <li key={m.id} className="flex flex-wrap items-center gap-3 py-2.5">
                        <span className="min-w-0 flex-1">
                          <span className="block font-semibold text-[var(--ink)]">{m.name}</span>
                          <span className="text-xs text-[var(--ink-3)]">{m.name_en}</span>
                        </span>
                        {prot ? <span className="inline-flex items-center gap-1 rounded-full bg-[var(--brand-50)] px-3 py-1 text-xs font-bold text-[var(--brand)]"><Lock size={12} />เต็มที่เสมอ</span> : (
                          <span role="radiogroup" aria-label={`สิทธิ์ ${m.name}`} className="relative flex rounded-full bg-[var(--bg)] p-1 ring-1 ring-inset ring-[var(--line)]">
                            {LEVEL_UI.map((l) => {
                              const on = level === l.v;
                              return (
                                <button key={l.v} role="radio" aria-checked={on} disabled={!canEdit} onClick={() => setPermission(role.id, m.id, l.v)}
                                  className={`relative inline-flex min-h-[34px] items-center gap-1 rounded-full px-3 text-xs font-bold transition-colors ${on ? 'text-white' : 'text-[var(--ink-3)] hover:text-[var(--ink)]'}`}>
                                  {on && <motion.span layoutId={`lv-${m.id}`} className={`absolute inset-0 rounded-full ${l.on}`} transition={{ type: 'spring', stiffness: 500, damping: 36 }} />}
                                  <l.icon size={13} className="relative" /><span className="relative">{l.label}</span>
                                </button>
                              );
                            })}
                          </span>
                        )}
                      </li>
                    );
                  })}
                </motion.ul>
              </AnimatePresence>
            </div>
          </section>
        </div>
      )}

      {/* Sticky save bar appears only when something changed */}
      <AnimatePresence>
        {(dirty || saved) && (
          <motion.div initial={{ y: 80, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 80, opacity: 0 }}
            className="fixed inset-x-4 bottom-24 z-40 mx-auto flex max-w-md items-center gap-3 rounded-full bg-[var(--ink)] p-2 pl-5 text-white shadow-2xl lg:bottom-6">
            <span className="flex-1 text-sm font-semibold">{saved ? <span className="inline-flex items-center gap-1.5"><Check size={16} />บันทึกสิทธิ์แล้ว</span> : 'มีสิทธิ์ที่ยังไม่บันทึก'}</span>
            {dirty && <><Button size="sm" variant="tertiary" onClick={load} className="!text-white">ยกเลิก</Button><Button size="sm" onClick={save} loading={saving} leftIcon={<Save size={14} />}>บันทึก</Button></>}
          </motion.div>
        )}
      </AnimatePresence>

      {confirmReset && (
        <Modal open onClose={() => setConfirmReset(null)} tone="danger" icon={<RotateCcw size={18} />} title={`รีเซ็ตสิทธิ์ ${confirmReset.name}?`}
          footer={<><Button variant="tertiary" onClick={() => setConfirmReset(null)}>ยกเลิก</Button><Button variant="danger" onClick={() => resetRole(confirmReset)} loading={saving}>รีเซ็ตทั้งหมด</Button></>}>
          <p className="text-sm text-[var(--ink-2)]">สิทธิ์ทุกเมนูของบทบาท "{confirmReset.name}" จะถูกล้าง คนที่มีบทบาทนี้จะเข้าเมนูไหนไม่ได้จนกว่าจะตั้งใหม่</p>
        </Modal>
      )}
    </div>
  );
}
