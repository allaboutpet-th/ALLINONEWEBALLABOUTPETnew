import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { animate, motion, useMotionValue, useSpring, useTransform, useReducedMotion } from 'framer-motion';
import { ArrowDownRight, ArrowUpRight } from 'lucide-react';

/** Executive dashboard building blocks: tilt cards, counting numbers, sparklines, panels. */

/** Card that leans toward the pointer with a soft glare (desktop only; still on touch and reduced motion). */
export function TiltCard({ children, className = '', onClick, delay = 0 }: { children: ReactNode; className?: string; onClick?: () => void; delay?: number }) {
  const reduce = useReducedMotion();
  const mx = useMotionValue(0.5);
  const my = useMotionValue(0.5);
  const rx = useSpring(useTransform(my, [0, 1], [6, -6]), { stiffness: 220, damping: 20 });
  const ry = useSpring(useTransform(mx, [0, 1], [-8, 8]), { stiffness: 220, damping: 20 });
  const glare = useTransform([mx, my] as never, ([x, y]: number[]) => `radial-gradient(420px circle at ${x * 100}% ${y * 100}%, rgb(255 255 255 / .22), transparent 45%)`);
  const Tag = onClick ? motion.button : motion.div;
  return (
    <Tag
      onClick={onClick}
      initial={{ opacity: 0, y: 18 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay, duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
      onPointerMove={(e: React.PointerEvent<HTMLElement>) => {
        if (reduce || e.pointerType !== 'mouse') return;
        const r = e.currentTarget.getBoundingClientRect();
        mx.set((e.clientX - r.left) / r.width);
        my.set((e.clientY - r.top) / r.height);
      }}
      onPointerLeave={() => { mx.set(0.5); my.set(0.5); }}
      style={reduce ? undefined : { rotateX: rx, rotateY: ry, transformPerspective: 900 }}
      className={`group relative overflow-hidden text-left ${className}`}
    >
      {children}
      {!reduce && <motion.span aria-hidden className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300 group-hover:opacity-100" style={{ background: glare }} />}
    </Tag>
  );
}

/** Number that counts up from 0 when it first appears or changes. */
export function CountUp({ value, format }: { value: number; format: (n: number) => string }) {
  const reduce = useReducedMotion();
  const [shown, setShown] = useState(reduce ? value : 0);
  const from = useRef(0);
  useEffect(() => {
    if (reduce) { setShown(value); return; }
    const c = animate(from.current, value, { duration: 1.1, ease: [0.22, 1, 0.36, 1], onUpdate: setShown });
    from.current = value;
    return () => c.stop();
  }, [value, reduce]);
  return <>{format(shown)}</>;
}

/** Tiny trend line with an area fill; draws itself in. */
export function Sparkline({ values, color = 'currentColor', height = 40 }: { values: number[]; color?: string; height?: number }) {
  const id = useId().replace(/:/g, '');
  if (values.length < 2) return <div style={{ height }} />;
  const w = 120;
  const max = Math.max(...values, 1);
  const min = Math.min(...values, 0);
  const pts = values.map((v, i) => [(i / (values.length - 1)) * w, height - 3 - ((v - min) / (max - min || 1)) * (height - 6)]);
  const line = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  return (
    <motion.svg viewBox={`0 0 ${w} ${height}`} preserveAspectRatio="none" className="block w-full" style={{ height }} aria-hidden
      initial={{ clipPath: 'inset(0 100% 0 0)' }} animate={{ clipPath: 'inset(0 0% 0 0)' }} transition={{ duration: 1.1, ease: [0.22, 1, 0.36, 1] }}>
      <defs>
        <linearGradient id={`sp${id}`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor={color} stopOpacity=".28" />
          <stop offset="1" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${line} L${w},${height} L0,${height} Z`} fill={`url(#sp${id})`} />
      <path d={line} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </motion.svg>
  );
}

/** Up/down chip for a % change; null hides it. */
export function Delta({ pct, label, onDark = false }: { pct: number | null; label?: string; onDark?: boolean }) {
  if (pct === null || !isFinite(pct)) return null;
  const up = pct >= 0;
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  const tone = onDark
    ? 'bg-white/20 text-white'
    : up ? 'bg-green-500/10 text-[var(--success)]' : 'bg-red-500/10 text-[var(--danger)]';
  return (
    <span className={`num inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-xs font-bold ${tone}`}>
      <Icon size={14} />{Math.abs(pct).toFixed(1)}%{label && <span className="ml-1 font-medium opacity-80">{label}</span>}
    </span>
  );
}

/** Standard dashboard panel: eyebrow, title, optional action, body. */
export function Panel({ eyebrow, title, action, children, className = '', delay = 0 }: {
  eyebrow?: string; title: ReactNode; action?: ReactNode; children: ReactNode; className?: string; delay?: number;
}) {
  return (
    <motion.section
      initial={{ opacity: 0, y: 18 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-40px' }}
      transition={{ delay, duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
      className={`m-card p-4 sm:p-5 ${className}`}
    >
      <header className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          {eyebrow && <p className="text-xs font-semibold uppercase tracking-[.08em] text-[var(--brand)]">{eyebrow}</p>}
          <h3 className="mt-0.5 flex items-center gap-1.5 text-[17px] font-bold text-[var(--ink)]">{title}</h3>
        </div>
        {action}
      </header>
      {children}
    </motion.section>
  );
}

/** Pill-style sub view switch with a sliding highlight. */
export function SubSwitch<K extends string>({ id, views, active, onChange, label }: {
  id: string; views: { key: K; label: string }[]; active: K; onChange: (k: K) => void; label: string;
}) {
  if (views.length < 2) return null;
  return (
    <div role="tablist" aria-label={label} className="no-scrollbar mx-auto flex w-fit max-w-full gap-1 overflow-x-auto rounded-full bg-[var(--surface)] p-1 shadow-[inset_0_0_0_1px_var(--line)]">
      {views.map((v) => {
        const on = v.key === active;
        return (
          <button key={v.key} role="tab" aria-selected={on} onClick={() => onChange(v.key)}
            className={`relative min-h-[40px] shrink-0 whitespace-nowrap rounded-full px-4 text-sm font-semibold transition-colors ${on ? 'text-[var(--brand)]' : 'text-[var(--ink-3)] hover:text-[var(--ink)]'}`}>
            {on && <motion.span layoutId={`sub-${id}`} className="absolute inset-0 rounded-full bg-[var(--brand-50)]" transition={{ type: 'spring', stiffness: 520, damping: 40 }} />}
            <span className="relative">{v.label}</span>
          </button>
        );
      })}
    </div>
  );
}
