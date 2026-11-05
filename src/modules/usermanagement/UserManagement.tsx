import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { motion } from 'framer-motion';
import { Users, UserCheck, Clock, Shield } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { NoAccess } from '@/components/NoAccess';
import { Avatar } from '@/components/ui';
import { CountUp, SubSwitch } from '@/modules/dashboard/exec';
import { ActiveUsers } from './components/ActiveUsers';
import { PendingApproval } from './components/PendingApproval';
import { BulkCreate } from './components/BulkCreate';
import { RoleManager } from './components/RoleManager';
import { setHash } from '@/lib/hash';

type TabKey = 'active' | 'pending' | 'bulk' | 'roles';
type Stats = { total: number; active: number; pending: number; admin: number; faces: { src: string | null; name: string }[] };

export function UserManagement() {
  const { access, allRoles } = useAuth();
  const [tab, setTab] = useState<TabKey>(() => {
    const h = window.location.hash.replace('#um-', '') as TabKey;
    return ['active', 'pending', 'bulk', 'roles'].includes(h) ? h : 'active';
  });
  const [stats, setStats] = useState<Stats>({ total: 0, active: 0, pending: 0, admin: 0, faces: [] });

  // Header numbers on every tab, not only after the user list has loaded.
  useEffect(() => {
    Promise.all([
      supabase.from('profiles').select('id, full_name, avatar_url, status'),
      supabase.from('user_roles').select('user_id, role_id'),
    ]).then(([p, ur]) => {
      const people = (p.data ?? []) as { id: string; full_name: string; avatar_url: string | null; status: string }[];
      const adminIds = new Set(allRoles.filter((r) => ['owner', 'super_admin', 'admin'].includes(r.key)).map((r) => r.id));
      const active = people.filter((x) => x.status === 'active');
      setStats({
        total: people.length, active: active.length, pending: people.filter((x) => x.status === 'pending').length,
        admin: new Set((ur.data ?? []).filter((x: { role_id: string }) => adminIds.has(x.role_id)).map((x: { user_id: string }) => x.user_id)).size,
        faces: active.slice(0, 6).map((x) => ({ src: x.avatar_url, name: x.full_name })),
      });
    });
  }, [allRoles]);

  if (access.user_management === 'none') return <NoAccess moduleName="จัดการผู้ใช้" />;
  const canEdit = access.user_management === 'full';
  const go = (k: TabKey) => { setTab(k); setHash(`um-${k}`); };

  return (
    <div className="space-y-5">
      <motion.section initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} className="relative overflow-hidden rounded-[28px] p-5 text-white shadow-[0_18px_40px_rgb(var(--brand-rgb)/.3)] sm:p-7" style={{ background: 'var(--brand-grad)' }}>
        <div aria-hidden className="absolute inset-0 opacity-50 [mask-image:linear-gradient(110deg,transparent_30%,#000)]" style={{ backgroundImage: 'radial-gradient(rgb(255 255 255/.25) 1.2px, transparent 1.3px)', backgroundSize: '11px 11px' }} />
        <motion.div aria-hidden className="absolute -right-10 -top-12 h-48 w-48 rounded-[44px] border border-white/30 bg-white/10" animate={{ rotate: [10, 22, 10], y: [0, 10, 0] }} transition={{ duration: 9, repeat: Infinity, ease: 'easeInOut' }} />
        <div className="relative flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-sm font-semibold text-white/85">จัดการผู้ใช้</p>
            <h2 className="text-[30px] font-extrabold leading-tight sm:text-[38px]">ทีมของเรา</h2>
            <div className="mt-3 flex -space-x-3">
              {stats.faces.map((f, i) => (
                <motion.span key={i} initial={{ opacity: 0, x: -12, scale: 0.6 }} animate={{ opacity: 1, x: 0, scale: 1 }} transition={{ delay: 0.2 + i * 0.07, type: 'spring' }}>
                  <Avatar src={f.src} name={f.name} size={40} className="ring-[3px] ring-white/70" />
                </motion.span>
              ))}
              {stats.active > stats.faces.length && <span className="grid h-10 w-10 place-items-center rounded-full bg-white/25 text-sm font-bold ring-[3px] ring-white/70">+{stats.active - stats.faces.length}</span>}
            </div>
          </div>
          <div className="grid grid-cols-4 gap-2">
            {[
              { icon: Users, label: 'ทั้งหมด', v: stats.total },
              { icon: UserCheck, label: 'ใช้งาน', v: stats.active },
              { icon: Clock, label: 'รออนุมัติ', v: stats.pending },
              { icon: Shield, label: 'แอดมิน', v: stats.admin },
            ].map((k) => (
              <div key={k.label} className="min-w-[4.5rem] rounded-2xl bg-white/15 px-3 py-2 backdrop-blur-sm">
                <k.icon size={16} className="text-white/80" />
                <p className="num text-2xl font-extrabold leading-tight"><CountUp value={k.v} format={(n) => String(Math.round(n))} /></p>
                <p className="text-xs text-white/80">{k.label}</p>
              </div>
            ))}
          </div>
        </div>
      </motion.section>

      <SubSwitch id="um" label="เมนูจัดการผู้ใช้" active={tab} onChange={go} views={[
        { key: 'active', label: 'ผู้ใช้' },
        { key: 'pending', label: `รออนุมัติ${stats.pending ? ` (${stats.pending})` : ''}` },
        { key: 'bulk', label: 'สร้างล่วงหน้า' },
        { key: 'roles', label: 'บทบาทและสิทธิ์' },
      ]} />

      {tab === 'active' && <ActiveUsers canEdit={canEdit} roles={allRoles} onStatsUpdate={setStats} />}
      {tab === 'pending' && <PendingApproval canEdit={canEdit} roles={allRoles} />}
      {tab === 'bulk' && <BulkCreate canEdit={canEdit} roles={allRoles} />}
      {tab === 'roles' && <RoleManager canEdit={canEdit} />}
    </div>
  );
}
