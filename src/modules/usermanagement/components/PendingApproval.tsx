import { useState, useEffect, useCallback } from 'react';
import { Clock, CheckCircle, XCircle } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { Card, CardBody, Badge, Button, EmptyState, Modal } from '@/components/ui';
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
    <div className="space-y-4">
      {loading ? (
        <div className="flex justify-center py-16"><div className="h-6 w-6 animate-spin rounded-full border-2 border-primary-900 border-t-transparent" /></div>
      ) : pending.length === 0 ? (
        <Card><EmptyState icon={<Clock className="h-8 w-8" />} title="ไม่มีผู้ใช้รออนุมัติ" /></Card>
      ) : (
        <div className="space-y-2">
          {pending.map((u) => (
            <Card key={u.id} animate>
              <CardBody>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    {u.avatar_url ? (
                      <img src={u.avatar_url} alt="" className="h-10 w-10 rounded-full object-cover" />
                    ) : (
                      <div className="flex h-10 w-10 items-center justify-center rounded-full bg-accent-100 text-sm font-medium text-accent-800">
                        {u.full_name.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div>
                      <p className="text-sm font-medium text-primary-900">{u.full_name}</p>
                      <p className="text-xs text-surface-400">{u.email}{u.phone ? ` · ${u.phone}` : ''}</p>
                      <p className="text-xs text-surface-400 mt-0.5">สมัครเมื่อ {formatBangkokDate(u.created_at)}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge tone="warning" dot>รออนุมัติ</Badge>
                    {canEdit && (
                      <>
                        <Button size="sm" onClick={() => openApprove(u)} leftIcon={<CheckCircle className="h-4 w-4" />}>อนุมัติ</Button>
                        <Button size="sm" variant="tertiary" onClick={() => reject(u)} leftIcon={<XCircle className="h-4 w-4" />}>ปฏิเสธ</Button>
                      </>
                    )}
                  </div>
                </div>
              </CardBody>
            </Card>
          ))}
        </div>
      )}

      {selectedUser && (
        <Modal
          open
          onClose={() => setSelectedUser(null)}
          title={`อนุมัติ — ${selectedUser.full_name}`}
          footer={<><Button variant="tertiary" onClick={() => setSelectedUser(null)}>ยกเลิก</Button><Button onClick={() => approve(selectedUser)}>อนุมัติและกำหนดบทบาท</Button></>}
        >
          <div className="space-y-3">
            <p className="text-sm text-surface-600">เลือกบทบาทสำหรับ {selectedUser.email}</p>
            <select value={selectedRole} onChange={(e) => setSelectedRole(e.target.value)} className="input-field">
              {roles.map((r) => (
                <option key={r.id} value={r.key}>{r.name} ({r.key})</option>
              ))}
            </select>
          </div>
        </Modal>
      )}
    </div>
  );
}
