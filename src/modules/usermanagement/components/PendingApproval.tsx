import { useState, useEffect, useCallback } from 'react';
import { Clock, CheckCircle, XCircle } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { Avatar, Button, Modal } from '@/components/ui';
import { motion } from 'framer-motion';
import type { Profile, Role } from '@/lib/types';
import { formatBangkokDate } from '@/lib/timezone';

interface Props {
  canEdit: boolean;
  roles: Role[];
}

export function PendingApproval({ canEdit, roles }: Props) {
  const [pending, setPending] = useState<Profile[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedUser, setSelectedUser] = useState<Profile | null>(null);
  const [selectedRole, setSelectedRole] = useState<string>('employee');

  const load = useCallback(async () => {
    setLoading(true);
    const { data } = await supabase
      .from('profiles')
      .select('*')
      .eq('status', 'pending')
      .order('created_at', { ascending: false });
    if (data) setPending(data as Profile[]);
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const approve = async (user: Profile) => {
    await supabase.rpc('set_user_roles', { p_user_id: user.id, p_role_keys: [selectedRole] });
    setSelectedUser(null);
    load();
  };

  const reject = async (user: Profile) => {
    await supabase.rpc('set_user_status', { p_user_id: user.id, p_status: 'inactive' });
    load();
  };

  const openApprove = (user: Profile) => {
    setSelectedUser(user);
    setSelectedRole('employee');
  };

  return (
    <div className="space-y-3">
      {loading ? <div className="grid gap-3 sm:grid-cols-2">{[0, 1].map((i) => <div key={i} className="sal-skel h-32" />)}</div>
        : pending.length === 0 ? (
          <div className="m-card grid place-items-center gap-2 p-10 text-center">
            <motion.span animate={{ rotate: [0, 10, -10, 0] }} transition={{ duration: 2.5, repeat: Infinity }} className="grid h-14 w-14 place-items-center rounded-2xl bg-green-500/10 text-[var(--success)]"><CheckCircle size={26} /></motion.span>
            <p className="font-bold text-[var(--ink)]">ไม่มีใครรออนุมัติ</p>
            <p className="text-sm text-[var(--ink-3)]">คนที่สมัครเองจะขึ้นที่นี่</p>
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {pending.map((u, i) => (
              <motion.article key={u.id} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }} className="m-card p-4">
                <div className="flex items-center gap-3">
                  <Avatar src={u.avatar_url} name={u.full_name} size={48} />
                  <div className="min-w-0 flex-1">
                    <p className="font-bold text-[var(--ink)]">{u.full_name}</p>
                    <p className="truncate text-xs text-[var(--ink-3)]">{u.email}{u.phone ? ` · ${u.phone}` : ''}</p>
                    <p className="mt-0.5 inline-flex items-center gap-1 text-xs text-amber-700 dark:text-amber-300"><Clock size={12} />สมัครเมื่อ {formatBangkokDate(u.created_at)}</p>
                  </div>
                </div>
                {canEdit && (
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <Button size="sm" variant="tertiary" onClick={() => reject(u)} leftIcon={<XCircle size={16} />}>ปฏิเสธ</Button>
                    <Button size="sm" onClick={() => openApprove(u)} leftIcon={<CheckCircle size={16} />}>อนุมัติ</Button>
                  </div>
                )}
              </motion.article>
            ))}
          </div>
        )}

      {selectedUser && (
        <Modal open onClose={() => setSelectedUser(null)} tone="ok" icon={<CheckCircle size={18} />} title={`อนุมัติ ${selectedUser.full_name}`} subtitle="เลือกบทบาทแรก แก้เพิ่มได้ภายหลัง"
          footer={<><Button variant="tertiary" onClick={() => setSelectedUser(null)}>ยกเลิก</Button><Button onClick={() => approve(selectedUser)}>อนุมัติ</Button></>}>
          <div className="grid gap-2 sm:grid-cols-2">
            {roles.map((r) => (
              <button key={r.id} type="button" onClick={() => setSelectedRole(r.key)}
                className={`rounded-2xl p-3 text-left ring-1 ring-inset transition ${selectedRole === r.key ? 'bg-[var(--brand-50)] ring-2 ring-[var(--brand)]' : 'ring-[var(--line)] hover:bg-[var(--bg)]'}`}>
                <span className="block font-bold text-[var(--ink)]">{r.name}</span><span className="text-xs text-[var(--ink-3)]">{r.key}</span>
              </button>
            ))}
          </div>
        </Modal>
      )}
    </div>
  );
}
