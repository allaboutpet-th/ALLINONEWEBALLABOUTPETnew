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
  light: 'border border-surface-200 bg-white text-primary-900 shadow-[0_1px_2px_rgba(30,58,138,0.03)]',
  dark: 'border border-primary-800 bg-primary-900 text-primary-50 shadow-[0_8px_24px_rgba(30,58,138,0.12)]',
  soft: 'border border-surface-200 bg-surface-soft text-primary-900',
};

const radiusClasses: Record<CardRadius, string> = {
  card: 'rounded-xl',
  'card-lg': 'rounded-2xl',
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
          hover ? 'hover:-translate-y-0.5 hover:shadow-[0_2px_20px_rgba(0,0,0,0.06)]' : '',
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
    <div className={`flex items-start justify-between gap-4 px-6 pt-6 ${className}`} {...props}>
      <div className="min-w-0">
        {title && <h3 className="font-display text-base font-semibold leading-tight text-primary-900">{title}</h3>}
        {subtitle && <p className="mt-1 text-sm text-surface-500">{subtitle}</p>}
        {children}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

export function CardBody({ className = '', children, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={`p-6 ${className}`} {...props}>
      {children}
    </div>
  );
}
