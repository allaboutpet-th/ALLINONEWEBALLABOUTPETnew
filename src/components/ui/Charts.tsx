import {
  AreaChart as RAreaChart, Area, BarChart as RBarChart, Bar,
  PieChart as RPieChart, Pie, Cell, ReferenceLine, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
} from 'recharts';
import { useId, useState, type ReactNode } from 'react';

/** Brand-first categorical order (validated: lightness band, chroma floor, normal-vision separation). */
// Slot 0 follows the chosen theme colour; the rest are fixed.
export const CHART_PALETTE = ['var(--brand)', 'var(--c-blue)', 'var(--c-green)', 'var(--c-violet)', 'var(--c-amber)', 'var(--c-pink)', 'var(--c-teal)'];
const BRAND = CHART_PALETTE[0];

// Neutral greys that read on both the light and the dark surface.
const AXIS = '#9AA0AC';
const GRID = 'rgba(154,160,172,.22)';
const axisTick = { fontSize: 11, fill: AXIS, fontFamily: '"Inter", "Noto Sans Thai", sans-serif' };
const EASE = 'ease-out' as const;
const DURATION = 1100;

function buildNiceTicks(maxVal: number, count = 4): number[] {
  if (maxVal <= 0) return [0];
  const step = maxVal / count;
  const magnitude = Math.pow(10, Math.floor(Math.log10(step)));
  const normalized = step / magnitude;
  const niceStep = (normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10) * magnitude;
  const ticks: number[] = [];
  for (let v = 0; v <= maxVal + niceStep * 0.5; v += niceStep) ticks.push(Math.round(v * 100) / 100);
  return ticks;
}

function fmtShort(v: number): string {
  const a = Math.abs(v);
  if (a >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M`;
  if (a >= 1_000) return `${(v / 1_000).toFixed(a >= 10_000 ? 0 : 1)}K`;
  return String(Math.round(v));
}

const baht = (v: number) => `฿${Number(v).toLocaleString('th-TH', { maximumFractionDigits: 0 })}`;

/* ---------------- tooltip + legend ---------------- */

function TipCard({ title, rows }: { title?: ReactNode; rows: { color: string; name?: string; value: string }[] }) {
  return (
    <div className="min-w-[140px] rounded-2xl border border-[var(--line)] bg-[var(--surface)]/95 px-3 py-2.5 text-[var(--ink)] shadow-[0_12px_32px_rgba(0,0,0,.16)] backdrop-blur">
      {title !== undefined && <p className="mb-1.5 text-xs font-semibold text-[var(--ink-3)]">{title}</p>}
      {rows.map((r, i) => (
        <div key={i} className="flex items-center gap-2 text-sm">
          <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: r.color }} />
          {r.name && <span className="text-[var(--ink-2)]">{r.name}</span>}
          <span className="num ml-auto pl-3 font-semibold">{r.value}</span>
        </div>
      ))}
    </div>
  );
}

function makeTooltip(fmt: (v: number) => string, colorOf: (key: string, entry: { color?: string }) => string, nameOf?: (key: string) => string | undefined, fmtLabel?: (l: string) => string) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return function ChartTip({ active, payload, label }: any) {
    if (!active || !payload?.length) return null;
    return (
      <TipCard
        title={fmtLabel ? fmtLabel(String(label)) : label}
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        rows={payload.map((p: any) => {
          const key = String(p.dataKey ?? p.name ?? '');
          return { color: colorOf(key, p), name: nameOf?.(key) ?? (payload.length > 1 ? p.name : undefined), value: fmt(Number(p.value)) };
        })}
      />
    );
  };
}

function Legend({ items, hidden, onToggle }: { items: { name: string; color: string }[]; hidden: Set<number>; onToggle: (i: number) => void }) {
  return (
    <div className="mt-3 flex flex-wrap justify-center gap-1.5">
      {items.map((it, i) => {
        const off = hidden.has(i);
        return (
          <button
            key={i}
            onClick={() => onToggle(i)}
            aria-pressed={!off}
            className={`flex min-h-[32px] items-center gap-1.5 rounded-full px-3 text-xs font-medium transition ${off ? 'text-[var(--ink-3)] line-through opacity-60' : 'bg-[var(--bg)] text-[var(--ink-2)] hover:text-[var(--ink)]'}`}
          >
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: off ? AXIS : it.color }} />
            {it.name}
          </button>
        );
      })}
    </div>
  );
}

const useToggleSet = () => {
  const [hidden, setHidden] = useState<Set<number>>(new Set());
  const toggle = (i: number) => setHidden((prev) => {
    const next = new Set(prev);
    if (next.has(i)) next.delete(i); else next.add(i);
    return next;
  });
  return [hidden, toggle] as const;
};

const cursorLine = { stroke: AXIS, strokeWidth: 1, strokeDasharray: '4 4' };
const halo = (color: string) => ({ r: 5, fill: color, stroke: 'var(--surface, #fff)', strokeWidth: 3 });

/* ---------------- single line (with soft area) ---------------- */

interface LinePoint { label: string; value: number }

export function LineChart({ data, height = 180, color = BRAND, valueFormatter }: {
  data: LinePoint[]; height?: number; color?: string;
  valueFormatter?: (v: number) => string;
}) {
  const gid = useId().replace(/:/g, '');
  if (data.length === 0) return null;
  const ticks = buildNiceTicks(Math.max(...data.map((d) => d.value), 1));
  const fmt = valueFormatter ?? baht;
  const Tip = makeTooltip(fmt, () => color);

  return (
    <ResponsiveContainer width="100%" height={height}>
      <RAreaChart data={data} margin={{ top: 10, right: 8, left: -12, bottom: 0 }}>
        <defs>
          <linearGradient id={`l${gid}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity={0.28} />
            <stop offset="100%" stopColor={color} stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid stroke={GRID} vertical={false} />
        <XAxis dataKey="label" tick={axisTick} axisLine={false} tickLine={false} minTickGap={12} />
        <YAxis tick={axisTick} axisLine={false} tickLine={false} width={44} ticks={ticks} domain={[0, ticks[ticks.length - 1]]} tickFormatter={fmtShort} />
        <Tooltip content={<Tip />} cursor={cursorLine} wrapperStyle={{ zIndex: 50, outline: 'none' }} />
        <Area type="monotone" dataKey="value" stroke={color} strokeWidth={2.5} fill={`url(#l${gid})`} dot={false} activeDot={halo(color)} animationDuration={DURATION} animationEasing={EASE} />
      </RAreaChart>
    </ResponsiveContainer>
  );
}

/* ---------------- multi line ---------------- */

interface MultiLineSeries { label: string; color: string; points: { label: string; value: number }[] }

export function MultiLineChart({ series, height = 240, valueFormatter, labelFormatter }: {
  series: MultiLineSeries[]; height?: number;
  valueFormatter?: (v: number) => string;
  labelFormatter?: (label: string) => string;
}) {
  const [hidden, toggle] = useToggleSet();
  const gid = useId().replace(/:/g, '');
  if (series.length === 0) return null;
  const visible = series.filter((_, i) => !hidden.has(i));
  const labels = series[0]?.points.map((p) => p.label) ?? [];
  const chartData = labels.map((label, i) => {
    const row: Record<string, number | string> = { label };
    for (const s of visible) row[s.label] = s.points[i]?.value ?? 0;
    return row;
  });
  const ticks = buildNiceTicks(Math.max(...visible.flatMap((s) => s.points.map((p) => p.value)), 1));
  const fmt = valueFormatter ?? ((v: number) => Number(v).toLocaleString('th-TH', { maximumFractionDigits: 0 }));
  const colorOf = new Map(series.map((s) => [s.label, s.color]));
  const Tip = makeTooltip(fmt, (k) => colorOf.get(k) ?? BRAND, (k) => k, labelFormatter);

  return (
    <div>
      <ResponsiveContainer width="100%" height={height}>
        <RAreaChart data={chartData} margin={{ top: 10, right: 8, left: -12, bottom: 0 }}>
          <defs>
            {series.map((s, i) => (
              <linearGradient key={i} id={`m${gid}${i}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={s.color} stopOpacity={visible.length > 2 ? 0.08 : 0.18} />
                <stop offset="100%" stopColor={s.color} stopOpacity={0} />
              </linearGradient>
            ))}
          </defs>
          <CartesianGrid stroke={GRID} vertical={false} />
          <XAxis dataKey="label" tick={axisTick} axisLine={false} tickLine={false} minTickGap={12} tickFormatter={labelFormatter} />
          <YAxis tick={axisTick} axisLine={false} tickLine={false} width={44} ticks={ticks} domain={[0, ticks[ticks.length - 1]]} tickFormatter={fmtShort} />
          <Tooltip content={<Tip />} cursor={cursorLine} wrapperStyle={{ zIndex: 50, outline: 'none' }} />
          {series.map((s, i) => hidden.has(i) ? null : (
            <Area key={s.label} type="monotone" dataKey={s.label} name={s.label} stroke={s.color} strokeWidth={2.25} fill={`url(#m${gid}${i})`} dot={false} activeDot={halo(s.color)}
              animationBegin={i * 120} animationDuration={DURATION} animationEasing={EASE} />
          ))}
        </RAreaChart>
      </ResponsiveContainer>
      <Legend items={series.map((s) => ({ name: s.label, color: s.color }))} hidden={hidden} onToggle={toggle} />
    </div>
  );
}

/* ---------------- daily trend line (name kept for callers) ---------------- */

export function JaggedLineChart({ data, height = 200, color = BRAND, valueFormatter, metricLabel = 'ค่า' }: {
  data: LinePoint[]; height?: number; color?: string;
  valueFormatter?: (v: number) => string;
  barShadowColor?: string;
  metricLabel?: string;
}) {
  const gid = useId().replace(/:/g, '');
  if (data.length === 0) return null;
  const ticks = buildNiceTicks(Math.max(...data.map((d) => d.value), 1));
  const fmt = valueFormatter ?? baht;
  const Tip = makeTooltip(fmt, () => color, () => metricLabel);
  const avg = data.reduce((t, d) => t + d.value, 0) / data.length;

  return (
    <ResponsiveContainer width="100%" height={height}>
      <RAreaChart data={data} margin={{ top: 10, right: 8, left: -12, bottom: 0 }}>
        <defs>
          <linearGradient id={`j${gid}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity={0.35} />
            <stop offset="100%" stopColor={color} stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid stroke={GRID} vertical={false} />
        <XAxis dataKey="label" tick={axisTick} axisLine={false} tickLine={false} minTickGap={12} />
        <YAxis tick={axisTick} axisLine={false} tickLine={false} width={44} ticks={ticks} domain={[0, ticks[ticks.length - 1]]} tickFormatter={fmtShort} />
        <ReferenceLine y={avg} stroke={AXIS} strokeDasharray="4 4" label={{ value: `เฉลี่ย ${fmtShort(avg)}`, position: 'insideTopRight', fill: AXIS, fontSize: 11 }} />
        <Tooltip content={<Tip />} cursor={cursorLine} wrapperStyle={{ zIndex: 50, outline: 'none' }} />
        <Area type="monotone" dataKey="value" stroke={color} strokeWidth={2.5} fill={`url(#j${gid})`}
          dot={data.length <= 31 ? { r: 3, fill: color, stroke: 'var(--surface, #fff)', strokeWidth: 2 } : false}
          activeDot={halo(color)} animationDuration={DURATION} animationEasing={EASE} />
      </RAreaChart>
    </ResponsiveContainer>
  );
}

/* ---------------- area ---------------- */

interface AreaPoint { label: string; value: number }

export function AreaChart({ data, height = 180, color = BRAND, valueFormatter }: {
  data: AreaPoint[]; height?: number; color?: string;
  valueFormatter?: (v: number) => string;
}) {
  const gid = useId().replace(/:/g, '');
  if (data.length === 0) return null;
  const ticks = buildNiceTicks(Math.max(...data.map((d) => d.value), 1));
  const fmt = valueFormatter ?? baht;
  const Tip = makeTooltip(fmt, () => color);

  return (
    <ResponsiveContainer width="100%" height={height}>
      <RAreaChart data={data} margin={{ top: 10, right: 8, left: -12, bottom: 0 }}>
        <defs>
          <linearGradient id={`a${gid}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity={0.45} />
            <stop offset="100%" stopColor={color} stopOpacity={0.03} />
          </linearGradient>
        </defs>
        <CartesianGrid stroke={GRID} vertical={false} />
        <XAxis dataKey="label" tick={axisTick} axisLine={false} tickLine={false} minTickGap={12} />
        <YAxis tick={axisTick} axisLine={false} tickLine={false} width={44} ticks={ticks} domain={[0, ticks[ticks.length - 1]]} tickFormatter={fmtShort} />
        <Tooltip content={<Tip />} cursor={cursorLine} wrapperStyle={{ zIndex: 50, outline: 'none' }} />
        <Area type="monotone" dataKey="value" stroke={color} strokeWidth={2.5} fill={`url(#a${gid})`} activeDot={halo(color)} animationDuration={DURATION} animationEasing={EASE} />
      </RAreaChart>
    </ResponsiveContainer>
  );
}

/* ---------------- grouped bars ---------------- */

interface BarPair { label: string; values: { value: number; color: string; name?: string }[] }

export function BarChart({ data, height = 240, valueFormatter }: {
  data: BarPair[]; height?: number;
  valueFormatter?: (v: number) => string;
}) {
  const [hidden, toggle] = useToggleSet();
  const gid = useId().replace(/:/g, '');
  if (data.length === 0) return null;
  const series = data[0].values.map((v, i) => ({ name: v.name ?? `ชุด ${i + 1}`, color: v.color }));
  const visibleIdx = series.map((_, i) => i).filter((i) => !hidden.has(i));
  const chartData = data.map((d) => {
    const row: Record<string, number | string> = { label: d.label };
    visibleIdx.forEach((i) => { row[`v${i}`] = d.values[i]?.value ?? 0; });
    return row;
  });
  const ticks = buildNiceTicks(Math.max(...data.flatMap((d) => d.values.map((v) => v.value)), 1));
  const fmt = valueFormatter ?? baht;
  // Per-bar colours: a single-series chart may colour each category differently.
  const perBar = series.length === 1 && new Set(data.map((d) => d.values[0]?.color)).size > 1;
  const Tip = makeTooltip(fmt, (k, e) => e.color ?? series[Number(k.slice(1))]?.color ?? BRAND, (k) => (series.length > 1 ? series[Number(k.slice(1))]?.name : undefined));

  return (
    <div>
      <ResponsiveContainer width="100%" height={height}>
        <RBarChart data={chartData} margin={{ top: 10, right: 8, left: -12, bottom: 0 }} barGap={4} barCategoryGap="22%">
          <defs>
            {series.map((s, i) => (
              <linearGradient key={i} id={`b${gid}${i}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={s.color} stopOpacity={1} />
                <stop offset="100%" stopColor={s.color} stopOpacity={0.55} />
              </linearGradient>
            ))}
          </defs>
          <CartesianGrid stroke={GRID} vertical={false} />
          <XAxis dataKey="label" tick={axisTick} axisLine={false} tickLine={false} interval="preserveStartEnd" minTickGap={8} />
          <YAxis tick={axisTick} axisLine={false} tickLine={false} width={44} ticks={ticks} domain={[0, ticks[ticks.length - 1]]} tickFormatter={fmtShort} />
          <Tooltip content={<Tip />} cursor={{ fill: 'rgb(var(--brand-rgb)/.07)', radius: 8 } as never} wrapperStyle={{ zIndex: 50, outline: 'none' }} />
          {visibleIdx.map((i) => (
            <Bar key={i} dataKey={`v${i}`} name={series[i].name} fill={`url(#b${gid}${i})`} radius={[8, 8, 2, 2]} maxBarSize={36}
              animationBegin={i * 120} animationDuration={DURATION} animationEasing={EASE}>
              {perBar && data.map((d, j) => <Cell key={j} fill={d.values[0].color} />)}
            </Bar>
          ))}
        </RBarChart>
      </ResponsiveContainer>
      {series.length > 1 && <Legend items={series} hidden={hidden} onToggle={toggle} />}
    </div>
  );
}

/* ---------------- donut ---------------- */

interface DonutSlice { label: string; value: number; color: string }

export function DonutChart({ data, size = 200, centerLabel, centerValue, valueFormatter }: {
  data: DonutSlice[]; size?: number;
  centerLabel?: string; centerValue?: string;
  valueFormatter?: (v: number) => string;
}) {
  const [activeIdx, setActiveIdx] = useState<number | undefined>(undefined);
  const [hidden, toggle] = useToggleSet();
  const total = data.reduce((s, d) => s + d.value, 0);
  if (data.length === 0 || total === 0) return null;

  const visible = data.map((d, i) => ({ ...d, i })).filter((d) => !hidden.has(d.i) && d.value > 0);
  const visibleTotal = visible.reduce((s, d) => s + d.value, 0);
  const fmt = valueFormatter ?? baht;
  const active = activeIdx !== undefined ? visible[activeIdx] : undefined;
  const shownValue = active ? fmt(active.value) : centerValue ?? (visibleTotal >= 1000 ? `฿${fmtShort(visibleTotal)}` : fmt(visibleTotal));
  const shownLabel = active ? `${active.label} · ${((active.value / visibleTotal) * 100).toFixed(1)}%` : centerLabel ?? 'รวมทั้งหมด';

  return (
    // Wraps on the card's own width (not the screen), so the legend drops below the ring in narrow cards.
    <div className="flex flex-wrap items-center justify-center gap-x-8 gap-y-4">
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <ResponsiveContainer width={size} height={size}>
          <RPieChart>
            <Pie
              data={visible}
              dataKey="value"
              nameKey="label"
              cx="50%"
              cy="50%"
              innerRadius={size * 0.31}
              outerRadius={size * 0.42}
              paddingAngle={visible.length > 1 ? 2.5 : 0}
              cornerRadius={6}
              startAngle={90}
              endAngle={-270}
              stroke="none"
              animationDuration={DURATION}
              animationEasing={EASE}
              onMouseEnter={(_, i) => setActiveIdx(i)}
              onMouseLeave={() => setActiveIdx(undefined)}
              onClick={(_, i) => setActiveIdx((cur) => (cur === i ? undefined : i))}
            >
              {visible.map((d, k) => <Cell key={d.i} fill={d.color} opacity={activeIdx === undefined || activeIdx === k ? 1 : 0.35} style={{ transition: 'opacity .2s' }} />)}
            </Pie>
          </RPieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-8 text-center">
          <p className="num text-lg font-bold leading-none text-[var(--ink)] sm:text-xl">{shownValue}</p>
          <p className="mt-1 line-clamp-2 text-[11px] text-[var(--ink-3)]">{shownLabel}</p>
        </div>
      </div>
      <div className="flex min-w-[14rem] max-w-full flex-1 flex-col gap-1">
        {data.map((slice, i) => {
          const off = hidden.has(i);
          const vi = visible.findIndex((v) => v.i === i);
          const pct = total > 0 ? (slice.value / total) * 100 : 0;
          return (
            <button
              key={i}
              onClick={() => toggle(i)}
              onMouseEnter={() => setActiveIdx(vi >= 0 ? vi : undefined)}
              onMouseLeave={() => setActiveIdx(undefined)}
              aria-pressed={!off}
              className={`flex min-h-[36px] items-center gap-2.5 rounded-xl px-2.5 text-left transition ${vi >= 0 && vi === activeIdx ? 'bg-[var(--bg)]' : ''} ${off ? 'opacity-40' : ''}`}
            >
              <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: off ? AXIS : slice.color }} />
              <span className={`min-w-0 flex-1 truncate text-sm ${off ? 'line-through text-[var(--ink-3)]' : 'text-[var(--ink)]'}`}>{slice.label}</span>
              <span className="num shrink-0 text-xs text-[var(--ink-3)]">{pct.toFixed(1)}%</span>
              <span className="num shrink-0 text-sm font-semibold text-[var(--ink-2)]">{fmt(slice.value)}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
