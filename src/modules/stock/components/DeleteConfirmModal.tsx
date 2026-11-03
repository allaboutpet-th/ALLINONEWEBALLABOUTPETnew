import { useState, useEffect } from 'react';
import { Modal, Button } from '@/components/ui';
import { AlertTriangle, Trash2 } from 'lucide-react';

interface DeleteConfirmModalProps {
  open: boolean;
  productName: string;
  refCount: number;
  refDetails: string[];
  onClose: () => void;
  onConfirm: () => void;
  onToggleOff?: () => void;
}

export function DeleteConfirmModal({
  open,
  productName,
  refCount,
  refDetails,
  onClose,
  onConfirm,
  onToggleOff,
}: DeleteConfirmModalProps) {
  const [typed, setTyped] = useState('');
  const [step, setStep] = useState(1);

  useEffect(() => {
    if (open) {
      setTyped('');
      setStep(1);
    }
  }, [open]);

  const canConfirm = step === 2 && typed.trim().toUpperCase() === 'ลบ';

  const handleConfirm = () => {
    if (!canConfirm) return;
    onConfirm();
    setTyped('');
    setStep(1);
  };

  const handleClose = () => {
    setTyped('');
    setStep(1);
    onClose();
  };

  const hasRefs = refCount > 0;

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title="ลบสินค้าถาวร"
      size="sm"
      footer={
        <>
          <Button variant="tertiary" onClick={handleClose}>ยกเลิก</Button>
          {hasRefs && onToggleOff && (
            <Button variant="secondary" onClick={() => { onToggleOff(); handleClose(); }}>
              ปิดใช้งานแทน
            </Button>
          )}
          {step === 1 ? (
            <Button variant="danger" onClick={() => setStep(2)} leftIcon={<Trash2 className="h-3.5 w-3.5" />}>
              ดำเนินการลบต่อ
            </Button>
          ) : (
            <Button variant="danger" onClick={handleConfirm} disabled={!canConfirm}>
              ลบถาวร
            </Button>
          )}
        </>
      }
    >
      <div className="space-y-3">
        <div className="flex items-start gap-2.5 rounded-card bg-error-50 p-3">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-error-500" />
          <div>
            <p className="text-sm font-medium text-error-700">
              การลบนี้ไม่สามารถย้อนกลับได้
            </p>
            <p className="mt-0.5 text-xs text-error-600">
              ข้อมูลของ "{productName}" จะถูกลบออกจากระบบถาวร รวมถึงล็อตและประวัติการเคลื่อนไหวสต็อกที่ผูกอยู่
            </p>
          </div>
        </div>

        {hasRefs && (
          <div className="rounded-card border border-accent-200 bg-accent-50 p-3">
            <p className="text-xs font-medium text-accent-700">
              พบข้อมูลที่เกี่ยวข้อง {refCount} รายการ:
            </p>
            <ul className="mt-1.5 space-y-0.5 text-xs text-accent-600">
              {refDetails.map((d, i) => (
                <li key={i}>• {d}</li>
              ))}
            </ul>
            <p className="mt-2 text-xs text-accent-700">
              ข้อมูลเหล่านี้จะยังคงอยู่แต่จะไม่อ้างถึงสินค้านี้อีก แนะนำให้ "ปิดใช้งานแทน" หากต้องการเก็บประวัติ
            </p>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-1.5">
            <p className="text-sm text-surface-600">
              พิมพ์ <span className="font-mono font-bold text-error-600">ลบ</span> เพื่อยืนยันการลบถาวร:
            </p>
            <input
              type="text"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              className="input-field"
              placeholder="พิมพ์ ลบ"
              autoFocus
            />
          </div>
        )}
      </div>
    </Modal>
  );
}
