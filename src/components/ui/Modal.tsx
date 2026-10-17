import { useEffect, type ReactNode } from 'react';
import { X } from 'lucide-react';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  subtitle?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  closeOnBackdrop?: boolean;
  inline?: boolean;
}

const sizeClasses = {
  sm: 'max-w-md',
  md: 'max-w-lg',
  lg: 'max-w-2xl',
  xl: 'max-w-4xl',
};

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
  size = 'md',
  closeOnBackdrop = true,
  inline = false,
}: ModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    if (inline) {
      return () => document.removeEventListener('keydown', onKey);
    }
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className={inline ? 'relative w-full' : 'fixed inset-0 z-[60] flex items-end justify-center sm:items-center sm:p-4'}>
      {!inline && <div
        className="absolute inset-0 bg-primary-900/40 backdrop-blur-sm"
        onClick={closeOnBackdrop ? onClose : undefined}
      />}
      <div
        role="dialog"
        aria-modal="true"
        className={[
          inline ? 'relative w-full bg-transparent animate-fade-in-up' : 'relative z-10 w-full bg-white shadow-card animate-fade-in-up max-h-[95vh] overflow-y-auto rounded-t-card-lg sm:rounded-card-lg sm:max-h-[90vh]',
          inline ? '' : sizeClasses[size],
        ].join(' ')}
      >
        {(title || subtitle) && (
          <div className="flex items-start justify-between gap-4 p-4 pb-0 sm:p-6 sm:pb-0">
            <div className="min-w-0">
              {title && <h2 className="font-display text-xl leading-tight text-primary-900">{title}</h2>}
              {subtitle && <p className="mt-1 text-sm text-surface-500">{subtitle}</p>}
            </div>
            {!inline && <button
              onClick={onClose}
              className="shrink-0 rounded-pill p-2 text-surface-500 transition hover:bg-surface-100 hover:text-primary-900"
              aria-label="Close"
            >
              <X className="h-5 w-5" />
            </button>}
          </div>
        )}
        <div className="p-4 sm:p-6">{children}</div>
        {footer && (
          <div className="flex items-center justify-end gap-3 border-t border-surface-100 px-4 py-3 sm:px-6 sm:py-4">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
