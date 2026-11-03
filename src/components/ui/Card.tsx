import { forwardRef, type HTMLAttributes, type ReactNode } from 'react';

type CardVariant = 'light' | 'dark' | 'soft';
type CardRadius = 'card' | 'card-lg';

interface CardProps extends HTMLAttributes<HTMLDivElement> {
  variant?: CardVariant;
  radius?: CardRadius;
  animate?: boolean;
  hover?: boolean;
}

const variantClasses: Record<CardVariant, string> = {
  light: 'm-card text-[var(--ink)]',
  dark: 'text-white shadow-[0_10px_24px_rgb(var(--brand-rgb)/.25)] [background:var(--brand-grad)]',
  soft: 'bg-[var(--bg)] text-[var(--ink)]',
};

const radiusClasses: Record<CardRadius, string> = {
  card: '!rounded-[18px]',
  'card-lg': '!rounded-[24px]',
};

export const Card = forwardRef<HTMLDivElement, CardProps>(
  (
    {
      variant = 'light',
      radius = 'card',
      animate = false,
      hover = false,
      className = '',
      children,
      ...props
    },
    ref,
  ) => {
    return (
      <div
        ref={ref}
        className={[
          'transition-all duration-200',
          radiusClasses[radius],
          variantClasses[variant],
          hover ? 'hover:-translate-y-0.5 hover:shadow-[0_10px_28px_rgba(17,24,39,0.10)]' : '',
          animate ? 'animate-fade-in-up' : '',
          className,
        ].join(' ')}
        {...props}
      >
        {children}
      </div>
    );
  },
);

Card.displayName = 'Card';

interface CardHeaderProps extends Omit<HTMLAttributes<HTMLDivElement>, 'title'> {
  title?: ReactNode;
  subtitle?: ReactNode;
  action?: ReactNode;
}

export function CardHeader({ title, subtitle, action, className = '', children, ...props }: CardHeaderProps) {
  return (
    <div className={`flex items-start justify-between gap-4 px-4 pt-4 sm:px-6 sm:pt-6 ${className}`} {...props}>
      <div className="min-w-0">
        {title && <h3 className="text-lg font-bold leading-tight text-[var(--ink)]">{title}</h3>}
        {subtitle && <p className="mt-1 text-sm text-[var(--ink-3)]">{subtitle}</p>}
        {children}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

export function CardBody({ className = '', children, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={`p-4 sm:p-6 ${className}`} {...props}>
      {children}
    </div>
  );
}
