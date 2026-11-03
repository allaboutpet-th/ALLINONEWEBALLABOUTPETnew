import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';

type Variant = 'primary' | 'secondary' | 'tertiary' | 'ghost' | 'danger';
type Size = 'sm' | 'md' | 'lg';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
  loading?: boolean;
  fullWidth?: boolean;
}

const variantClasses: Record<Variant, string> = {
  primary:
    'bg-[var(--brand)] text-white shadow-[0_6px_16px_rgb(var(--brand-rgb)/.28)] hover:brightness-105 active:scale-[.97]',
  secondary:
    'bg-[var(--surface)] text-[var(--ink)] shadow-[inset_0_0_0_1px_var(--line)] hover:bg-[var(--bg)] active:scale-[.97]',
  tertiary:
    'bg-transparent text-[var(--ink-2)] hover:bg-[var(--bg)] hover:text-[var(--ink)] active:scale-[.97]',
  ghost:
    'bg-transparent text-[var(--ink-2)] hover:bg-[var(--bg)] hover:text-[var(--ink)]',
  danger:
    'bg-[var(--danger)] text-white shadow-[0_6px_16px_rgba(229,56,59,.25)] hover:brightness-105 active:scale-[.97]',
};

const sizeClasses: Record<Size, string> = {
  sm: 'min-h-[36px] px-4 py-2 text-sm',
  md: 'min-h-[44px] px-5 py-2.5 text-sm',
  lg: 'min-h-[52px] px-7 py-3.5 text-base',
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      variant = 'primary',
      size = 'md',
      leftIcon,
      rightIcon,
      loading = false,
      fullWidth = false,
      disabled,
      className = '',
      children,
      ...props
    },
    ref,
  ) => {
    return (
      <button
        ref={ref}
        disabled={disabled || loading}
        className={[
          'inline-flex items-center justify-center gap-2 rounded-pill font-semibold transition-all duration-200',
          'disabled:cursor-not-allowed disabled:opacity-50',
          variantClasses[variant],
          sizeClasses[size],
          fullWidth ? 'w-full' : '',
          className,
        ].join(' ')}
        {...props}
      >
        {loading && (
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
        )}
        {!loading && leftIcon}
        {children}
        {!loading && rightIcon}
      </button>
    );
  },
);

Button.displayName = 'Button';
