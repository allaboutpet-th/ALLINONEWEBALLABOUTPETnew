import { useState } from 'react';
import { motion } from 'framer-motion';
import { AlertTriangle, UserCheck } from 'lucide-react';
import { Button, Modal, Avatar } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import type { Person } from './scheduleSheet';

/**
 * "Which row is me?" picker. Picking asks for confirmation first, because the link is
 * permanent for staff: afterwards only a manager can change it.
 */
export function ClaimName({ all, claim, className = '', label = 'เลือกชื่อของฉันในตาราง…' }: {
  all: Person[]; claim: (name: string) => Promise<string | null>; className?: string; label?: string;
}) {
  const { profile } = useAuth();
  const [pick, setPick] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const confirm = async () => {
    if (!pick) return;
    setBusy(true); setError('');
    const e = await claim(pick);
    setBusy(false);
    if (e) setError(e); else setPick(null);
  };
  return (
    <>
      <select value="" onChange={(e) => e.target.value && setPick(e.target.value)} aria-label="เลือกชื่อของฉันในตารางงาน" className={className}>
        <option value="">{label}</option>
        {all.map((p) => <option key={p.row} value={p.name}>{p.name}</option>)}
      </select>
      {pick && (
        <Modal open onClose={() => setPick(null)} size="sm" tone="warn" icon={<AlertTriangle size={20} />} title="ยืนยันว่าเป็นคุณ?"
          subtitle="เลือกแล้วเปลี่ยนเองไม่ได้ ต้องให้หัวหน้าแก้"
          footer={<><Button variant="tertiary" onClick={() => setPick(null)}>ยกเลิก</Button><Button onClick={confirm} loading={busy} leftIcon={<UserCheck size={16} />}>ใช่ นี่คือฉัน</Button></>}>
          <div className="flex items-center justify-center gap-4 py-2">
            <motion.div initial={{ x: -30, opacity: 0 }} animate={{ x: 0, opacity: 1 }} className="text-center">
              <Avatar src={profile?.avatar_url} name={profile?.full_name} size={64} ring />
              <p className="mt-1 max-w-[7rem] truncate text-sm font-semibold text-[var(--ink)]">{profile?.full_name}</p>
            </motion.div>
            <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ delay: 0.2, type: 'spring' }} className="text-2xl text-[var(--brand)]">⇄</motion.span>
            <motion.div initial={{ x: 30, opacity: 0 }} animate={{ x: 0, opacity: 1 }} className="text-center">
              <span className="grid h-16 w-16 place-items-center rounded-2xl text-lg font-black text-white" style={{ background: 'var(--brand-grad)' }}>{pick}</span>
              <p className="mt-1 text-sm font-semibold text-[var(--ink)]">ในตารางงาน</p>
            </motion.div>
          </div>
          <p className="rounded-2xl bg-amber-500/10 p-3 text-sm text-amber-900 dark:text-amber-200">
            ระบบจะผูกบัญชีของคุณกับแถว <b>"{pick}"</b> ในตารางงานถาวร เวลางาน วันหยุด และการลาที่เห็นจะเป็นของแถวนี้ ตรวจให้แน่ใจว่าถูกคน
          </p>
          {error && <p className="mt-2 text-sm text-[var(--danger)]">{error}</p>}
        </Modal>
      )}
    </>
  );
}
