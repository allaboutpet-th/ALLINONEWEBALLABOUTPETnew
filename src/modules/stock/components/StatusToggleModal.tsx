import { useState } from 'react';
import { Modal, Button } from '@/components/ui';

interface StatusToggleModalProps {
  open: boolean;
  itemName: string;
  currentReason: string | null;
  onClose: () => void;
  onConfirm: (reason: string) => void;
}

const QUICK_REASONS = ['สินค้าหมด', 'เลิกขาย', 'รอสต็อกใหม่', 'พักการขายชั่วคราว'];

export function StatusToggleModal({ open, itemName, currentReason, onClose, onConfirm }: StatusToggleModalProps) {
  const [reason, setReason] = useState(currentReason ?? '');
  const [error, setError] = useState('');

  const submit = () => {
    if (!reason.trim()) {
      setError('กรุณาระบุเหตุผลในการปิดใช้งาน');
      return;
    }
    onConfirm(reason.trim());
    setReason('');
    setError('');
  };

  const handleClose = () => {
    setReason('');
    setError('');
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title="ปิดใช้งานสินค้า"
      size="sm"
      footer={
        <>
          <Button variant="tertiary" onClick={handleClose}>ยกเลิก</Button>
          <Button variant="secondary" onClick={submit}>ปิดใช้งาน</Button>
        </>
      }
    >
      <div className="space-y-3">
        <p className="text-sm text-surface-600">
          กำลังปิดใช้งาน: <span className="font-medium text-primary-900">{itemName}</span>
        </p>
        <div>
          <label className="label-mono">เหตุผลที่ปิดใช้งาน <span className="text-error-500">*</span></label>
          <textarea
            value={reason}
            onChange={(e) => { setReason(e.target.value); setError(''); }}
            rows={2}
            className="input-field mt-1 resize-none"
            placeholder="เช่น สินค้าหมด, เลิกขาย, รอสต็อกใหม่..."
            autoFocus
          />
          {error && <p className="mt-1 text-xs text-error-500">{error}</p>}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {QUICK_REASONS.map((r) => (
            <button
              key={r}
              onClick={() => { setReason(r); setError(''); }}
              className="rounded-pill bg-surface-soft px-2.5 py-1 text-xs text-surface-600 transition hover:bg-primary-50 hover:text-primary-700"
            >
              {r}
            </button>
          ))}
        </div>
        <p className="rounded-pill bg-surface-soft px-3 py-2 text-xs text-surface-500">
          สินค้าที่ปิดใช้งานจะไม่สามารถเบิกขายได้ จนกว่าจะเปิดใช้งานอีกครั้ง
        </p>
      </div>
    </Modal>
  );
}
