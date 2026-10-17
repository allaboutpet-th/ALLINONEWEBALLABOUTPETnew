import {
  LineChart as RLineChart, Line, AreaChart as RAreaChart, Area, BarChart as RBarChart, Bar,
  PieChart as RPieChart, Pie, Cell, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
} from 'recharts';
import { useState, type CSSProperties } from 'react';

export const CHART_PALETTE = [
  '#6366F1', // indigo
  '#3B82F6', // blue
  '#10B981', // emerald
  '#F59E0B', // amber
  '#EC4899', // pink
  '#EF4444', // red
  '#06B6D4', // cyan
  '#84CC16', // lime
];

const tooltipStyle: CSSProperties = {
  backgroundColor: 'rgba(30, 30, 30, 0.95)',
  border: '1px solid rgba(255,255,255,0.1)',
  borderRadius: '8px',
  fontSize: '12px',
  color: '#F9FAFB',
  padding: '8px 12px',
  boxShadow: '0 4px 16px rgba(0,0,0,0.15)',
  lineHeight: '1.5',
  whiteSpace: 'nowrap',
  zIndex: 9999,
};

const tooltipLabelStyle: CSSProperties = {
  color: '#9CA3AF',
  fontSize: '11px',
  fontFamily: '"Noto Sans Thai", "Noto Sans", sans-serif',
  marginBottom: '4px',
  fontWeight: 500,
};

const tooltipItemStyle: CSSProperties = {
  color: '#F9FAFB',
  fontSize: '12px',
  fontFamily: '"Noto Sans Thai", "Noto Sans", sans-serif',
  padding: '0',
  display: 'flex',
  alignItems: 'center',
  gap: '6px',
};

const axisTick = { fontSize: 10, fill: '#9CA3AF', fontFamily: '"Noto Sans Thai", "Noto Sans", sans-serif' };

function buildNiceTicks(maxVal: number, count = 5): number[] {
  if (maxVal <= 0) return [0];
  const step = maxVal / count;
  const magnitude = Math.pow(10, Math.floor(Math.log10(step)));
  const normalized = step / magnitude;
  let niceStep: number;
  if (normalized <= 1) niceStep = 1;
  else if (normalized <= 2) niceStep = 2;
  else if (normalized <= 5) niceStep = 5;
  else niceStep = 10;
  niceStep *= magnitude;
  const ticks: number[] = [];
  for (let v = 0; v <= maxVal + niceStep * 0.5; v += niceStep) {
    ticks.push(Math.round(v * 100) / 100);
  }
  return ticks.sort((a, b) => a - b);
}

function fmtBahtShort(v: number): string {
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M`;
  if (v >= 1_000) return `${(v / 1_000).toFixed(0)}K`;
  return String(Math.round(v));
}

interface LinePoint { label: string; value: number }

export function LineChart({ data, height = 160, color = '#6366F1', valueFormatter }: {
  data: LinePoint[]; height?: number; color?: string;
  valueFormatter?: (v: number) => string;
}) {
  if (data.length === 0) return null;
  const maxVal = Math.max(...data.map((d) => d.value), 1);
  const ticks = buildNiceTicks(maxVal);
  const fmt = valueFormatter ?? ((v: number) => `฿${Number(v).toLocaleString('th-TH', { maximumFractionDigits: 0 })}`);
  const gradId = `lineGrad-${color.replace('#', '')}`;

  return (
    <ResponsiveContainer width="100%" height={height}>
      <RLineChart data={data} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity={0.15} />
            <stop offset="100%" stopColor={color} stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid strokeDasharray="3 3" stroke="#F3F4F6" vertical={false} />
        <XAxis dataKey="label" tick={axisTick} axisLine={false} tickLine={false} />
        <YAxis tick={axisTick} axisLine={false} tickLine={false} width={48} ticks={ticks} domain={[0, ticks[ticks.length - 1]]} tickFormatter={fmtBahtShort} />
        <Tooltip contentStyle={tooltipStyle} labelStyle={tooltipLabelStyle} itemStyle={tooltipItemStyle} wrapperStyle={{ zIndex: 9999 }} formatter={(v: number) => [fmt(Number(v)), '']} />
        <Line type="monotone" dataKey="value" stroke={color} strokeWidth={2} dot={{ r: 2, fill: color, strokeWidth: 0 }} activeDot={{ r: 4, strokeWidth: 2, stroke: '#fff' }} animationDuration={900} animationEasing="ease-out" />
      </RLineChart>
    </ResponsiveContainer>
  );
}

interface MultiLineSeries { label: string; color: string; points: { label: string; value: number }[] }

export function MultiLineChart({ series, height = 220, valueFormatter, labelFormatter }: {
  series: MultiLineSeries[]; height?: number;
  valueFormatter?: (v: number) => string;
  labelFormatter?: (label: string) => string;
}) {
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  if (series.length === 0) return null;
  const visibleSeries = series.filter((s) => !hidden.has(s.label));
  const labels = series[0]?.points.map((p) => p.label) ?? [];
  const chartData = labels.map((label, i) => {
    const row: Record<string, number | string> = { label };
    for (const s of visibleSeries) row[s.label] = s.points[i]?.value ?? 0;
    return row;
  });
  const allVals = visibleSeries.flatMap((s) => s.points.map((p) => p.value));
  const maxVal = Math.max(...allVals, 1);
  const ticks = buildNiceTicks(maxVal);
  const fmt = valueFormatter ?? ((v: number) => `${Number(v).toLocaleString('th-TH', { maximumFractionDigits: 0 })}`);
  const fmtLabel = labelFormatter ?? ((l: string) => l);
  const colorMap = new Map(series.map((s) => [s.label, s.color]));

  const toggleSeries = (label: string) => {
    setHidden((prev) => {
      const next = new Set(prev);
      if (next.has(label)) next.delete(label);
      else next.add(label);
      return next;
    });
  };

  const seriesByDataKey = new Map(series.map((s) => [s.label, s]));

  const CustomTooltip = ({ active, payload, label }: any) => {
    if (!active || !payload || payload.length === 0) return null;
    return (
      <div style={tooltipStyle}>
        <div style={{ ...tooltipLabelStyle, marginBottom: '6px', fontWeight: 600, color: '#F9FAFB' }}>
          {fmtLabel(label)}
        </div>
        {payload.map((entry: any, idx: number) => {
          const key = String(entry.dataKey ?? entry.name ?? '');
          const s = seriesByDataKey.get(key);
          const displayName = s?.label ?? entry.name ?? key;
          const color = s?.color ?? colorMap.get(key) ?? '#6366F1';
          return (
            <div key={idx} style={{ ...tooltipItemStyle, marginBottom: '2px' }}>
              <span style={{ display: 'inline-block', width: '8px', height: '8px', borderRadius: '50%', background: color, flexShrink: 0 }} />
              <span style={{ color: '#D1D5DB' }}>{displayName}:</span>
              <span style={{ color: '#F9FAFB', fontWeight: 600 }}>{fmt(Number(entry.value))}</span>
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <div>
      <ResponsiveContainer width="100%" height={height}>
        <RLineChart data={chartData} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#F3F4F6" vertical={false} />
          <XAxis dataKey="label" tick={axisTick} axisLine={false} tickLine={false} />
          <YAxis tick={axisTick} axisLine={false} tickLine={false} width={48} ticks={ticks} domain={[0, ticks[ticks.length - 1]]} tickFormatter={(v: number) => v >= 1000 ? `${(v / 1000).toFixed(0)}K` : String(v)} />
          <Tooltip content={<CustomTooltip />} cursor={{ stroke: '#9CA3AF', strokeWidth: 1, strokeDasharray: '3 3' }} wrapperStyle={{ zIndex: 9999 }} />
          {visibleSeries.map((s) => (
            <Line key={s.label} type="natural" dataKey={s.label} name={s.label} stroke={s.color} strokeWidth={2.25} dot={false} activeDot={{ r: 5, strokeWidth: 2, stroke: '#fff' }} animationDuration={900} animationEasing="ease-out" />
          ))}
        </RLineChart>
      </ResponsiveContainer>
      <div className="mt-3 flex flex-wrap justify-center gap-x-4 gap-y-1.5">
        {series.map((s) => {
          const isHidden = hidden.has(s.label);
          return (
            <button
              key={s.label}
              onClick={() => toggleSeries(s.label)}
              className="flex items-center gap-1.5 transition hover:opacity-80"
              style={{ opacity: isHidden ? 0.4 : 1 }}
            >
              <span className="h-2.5 w-2.5 rounded-full transition" style={{ background: isHidden ? '#D1D5DB' : s.color }} />
              <span className={`text-xs transition ${isHidden ? 'text-surface-400 line-through' : 'text-surface-600'}`}>
                {s.label}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function JaggedLineChart({ data, height = 200, color = '#1F2937', valueFormatter, barShadowColor = '#E5E7EB', metricLabel = 'ค่า' }: {
  data: LinePoint[]; height?: number; color?: string;
  valueFormatter?: (v: number) => string;
  barShadowColor?: string;
  metricLabel?: string;
}) {
  if (data.length === 0) return null;
  const maxVal = Math.max(...data.map((d) => d.value), 1);
  const ticks = buildNiceTicks(maxVal);
  const fmt = valueFormatter ?? ((v: number) => `฿${Number(v).toLocaleString('th-TH', { maximumFractionDigits: 0 })}`);
  const barId = `barShadow-${color.replace('#', '')}`;

  return (
    <ResponsiveContainer width="100%" height={height}>
      <RLineChart data={data} margin={{ top: 8, right: 12, left: -8, bottom: 0 }}>
        <defs>
          <pattern id={barId} patternUnits="userSpaceOnUse" width="8" height={height}>
            <rect width="3" height={height} fill={barShadowColor} opacity={0.5} />
          </pattern>
        </defs>
        <CartesianGrid strokeDasharray="3 3" stroke="#F3F4F6" vertical={false} horizontal={false} />
        <XAxis dataKey="label" tick={axisTick} axisLine={{ stroke: '#E5E7EB', strokeWidth: 1 }} tickLine={false} />
        <YAxis tick={axisTick} axisLine={false} tickLine={false} width={40} ticks={ticks} domain={[0, ticks[ticks.length - 1]]} tickFormatter={fmtBahtShort} />
        <Tooltip
          content={<JaggedTooltip valueFormatter={fmt} metricLabel={metricLabel} />}
          wrapperStyle={{ zIndex: 9999 }}
          cursor={{ stroke: '#9CA3AF', strokeWidth: 1, strokeDasharray: '3 3' }}
        />
        <Bar dataKey="value" fill={`url(#${barId})`} barSize={4} radius={[2, 2, 0, 0]} animationDuration={0} />
        <Line type="linear" dataKey="value" stroke={color} strokeWidth={1.5} dot={false} activeDot={false} animationDuration={600} animationEasing="ease-out" />
      </RLineChart>
    </ResponsiveContainer>
  );
}

function JaggedTooltip({ active, payload, label, valueFormatter, metricLabel }: any) {
  if (!active || !payload || payload.length === 0) return null;
  const value = Number(payload[0]?.value ?? 0);
  return (
    <div style={tooltipStyle}>
      <div style={{ ...tooltipLabelStyle, color: '#F9FAFB', fontWeight: 600 }}>{label}</div>
      <div style={{ ...tooltipItemStyle, marginTop: '4px' }}>
        <span style={{ display: 'inline-block', width: '8px', height: '8px', borderRadius: '50%', background: '#C5738E', flexShrink: 0 }} />
        <span style={{ color: '#D1D5DB' }}>{metricLabel}:</span>
        <span style={{ color: '#F9FAFB', fontWeight: 600 }}>{valueFormatter(value)}</span>
      </div>
    </div>
  );
}

interface AreaPoint { label: string; value: number }

export function AreaChart({ data, height = 160, color = '#6366F1', valueFormatter }: {
  data: AreaPoint[]; height?: number; color?: string;
  valueFormatter?: (v: number) => string;
}) {
  if (data.length === 0) return null;
  const maxVal = Math.max(...data.map((d) => d.value), 1);
  const ticks = buildNiceTicks(maxVal);
  const fmt = valueFormatter ?? ((v: number) => `฿${Number(v).toLocaleString('th-TH', { maximumFractionDigits: 0 })}`);
  const gradId = `areaGrad-${color.replace('#', '')}`;

  return (
    <ResponsiveContainer width="100%" height={height}>
      <RAreaChart data={data} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity={0.25} />
            <stop offset="100%" stopColor={color} stopOpacity={0.02} />
          </linearGradient>
        </defs>
        <CartesianGrid strokeDasharray="3 3" stroke="#F3F4F6" vertical={false} />
        <XAxis dataKey="label" tick={axisTick} axisLine={false} tickLine={false} />
        <YAxis tick={axisTick} axisLine={false} tickLine={false} width={48} ticks={ticks} domain={[0, ticks[ticks.length - 1]]} tickFormatter={fmtBahtShort} />
        <Tooltip contentStyle={tooltipStyle} labelStyle={tooltipLabelStyle} itemStyle={tooltipItemStyle} wrapperStyle={{ zIndex: 9999 }} formatter={(v: number) => [fmt(Number(v)), '']} />
        <Area type="monotone" dataKey="value" stroke={color} strokeWidth={2} fill={`url(#${gradId})`} animationDuration={1000} animationEasing="ease-out" />
      </RAreaChart>
    </ResponsiveContainer>
  );
}

interface BarPair { label: string; values: { value: number; color: string; name?: string }[] }

export function BarChart({ data, height = 220, valueFormatter }: {
  data: BarPair[]; height?: number;
  valueFormatter?: (v: number) => string;
}) {
  const [hidden, setHidden] = useState<Set<number>>(new Set());
  if (data.length === 0) return null;
  const seriesNames = data[0]?.values.map((v, i) => v.name ?? `val${i}`) ?? [];
  const visibleIndices = data[0]?.values.map((_, i) => i).filter((i) => !hidden.has(i)) ?? [];
  const chartData = data.map((d) => {
    const row: Record<string, number | string> = { label: d.label };
    visibleIndices.forEach((vi) => { row[`val${vi}`] = d.values[vi].value; });
    return row;
  });
  const allVals = data.flatMap((d) => d.values.map((v) => v.value));
  const maxVal = Math.max(...allVals, 1);
  const ticks = buildNiceTicks(maxVal);
  const fmt = valueFormatter ?? ((v: number) => `฿${Number(v).toLocaleString('th-TH', { maximumFractionDigits: 0 })}`);

  const toggleSeries = (idx: number) => {
    setHidden((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      return next;
    });
  };

  return (
    <div>
      <ResponsiveContainer width="100%" height={height}>
        <RBarChart data={chartData} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#F3F4F6" vertical={false} />
          <XAxis dataKey="label" tick={axisTick} axisLine={false} tickLine={false} />
          <YAxis tick={axisTick} axisLine={false} tickLine={false} width={48} ticks={ticks} domain={[0, ticks[ticks.length - 1]]} tickFormatter={fmtBahtShort} />
          <Tooltip contentStyle={tooltipStyle} labelStyle={tooltipLabelStyle} itemStyle={tooltipItemStyle} wrapperStyle={{ zIndex: 9999 }} formatter={(v: number, name: string) => [fmt(Number(v)), name]} cursor={{ fill: 'rgba(99,102,241,0.04)' }} />
          {visibleIndices.map((vi) => (
            <Bar key={vi} dataKey={`val${vi}`} name={data[0].values[vi].name ?? seriesNames[vi]} fill={data[0].values[vi].color} radius={[6, 6, 0, 0]} animationDuration={800} animationEasing="ease-out" />
          ))}
        </RBarChart>
      </ResponsiveContainer>
      {data[0].values.length > 1 && (
        <div className="mt-3 flex flex-wrap justify-center gap-x-4 gap-y-1.5">
          {data[0].values.map((v, i) => {
            const isHidden = hidden.has(i);
            return (
              <button
                key={i}
                onClick={() => toggleSeries(i)}
                className="flex items-center gap-1.5 transition hover:opacity-80"
                style={{ opacity: isHidden ? 0.4 : 1 }}
              >
                <span className="h-2.5 w-2.5 rounded-full transition" style={{ background: isHidden ? '#D1D5DB' : v.color }} />
                <span className={`text-xs transition ${isHidden ? 'text-surface-400 line-through' : 'text-surface-600'}`}>
                  {v.name ?? `val${i}`}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

interface DonutSlice { label: string; value: number; color: string }

export function DonutChart({ data, size = 200, centerLabel, centerValue, valueFormatter }: {
  data: DonutSlice[]; size?: number;
  centerLabel?: string; centerValue?: string;
  valueFormatter?: (v: number) => string;
}) {
  const [activeIdx, setActiveIdx] = useState<number | null>(null);
  const [hidden, setHidden] = useState<Set<number>>(new Set());
  const total = data.reduce((s, d) => s + d.value, 0);
  if (data.length === 0 || total === 0) return null;

  const visibleData = data.filter((_, i) => !hidden.has(i));
  const visibleTotal = visibleData.reduce((s, d) => s + d.value, 0);

  const threshold = visibleTotal * 0.02;
  const big = visibleData.filter((d) => d.value >= threshold);
  const small = visibleData.filter((d) => d.value < threshold);
  const otherValue = small.reduce((s, d) => s + d.value, 0);
  const grouped = otherValue > 0
    ? [...big, { label: 'อื่นๆ', value: otherValue, color: '#D1D5DB' }]
    : big;

  const chartData = grouped.map((d) => ({ name: d.label, value: d.value, fill: d.color }));
  const fmt = valueFormatter ?? ((v: number) => `฿${Number(v).toLocaleString('th-TH', { maximumFractionDigits: 0 })}`);
  const computedCenterValue = centerValue ?? (total >= 1000 ? `฿${(total / 1000).toFixed(1)}K` : fmt(total));
  const computedCenterLabel = centerLabel ?? 'รวมทั้งหมด';

  return (
    <div className="flex flex-col items-center gap-6 sm:flex-row sm:gap-8">
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <ResponsiveContainer width={size} height={size}>
          <RPieChart>
            <Pie
              data={chartData}
              dataKey="value"
              nameKey="name"
              cx="50%"
              cy="50%"
              innerRadius={size * 0.3}
              outerRadius={size * 0.45}
              paddingAngle={3}
              cornerRadius={4}
              animationDuration={900}
              animationEasing="ease-out"
              onMouseEnter={(_, i) => setActiveIdx(i)}
              onMouseLeave={() => setActiveIdx(null)}
            >
              {chartData.map((d, i) => (
                <Cell key={i} fill={d.fill} stroke="#fff" strokeWidth={2} opacity={activeIdx === null || activeIdx === i ? 1 : 0.5} />
              ))}
            </Pie>
            <Tooltip
              contentStyle={tooltipStyle}
              labelStyle={tooltipLabelStyle}
              itemStyle={tooltipItemStyle}
              allowEscapeViewBox={{ x: true, y: true }}
              offset={8}
              wrapperStyle={{ zIndex: 9999 }}
              formatter={(v: number, name: string) => [
                `${((Number(v) / total) * 100).toFixed(1)}% · ${fmt(Number(v))}`,
                name,
              ]}
            />
          </RPieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <p className="font-display text-lg font-bold text-primary-900 leading-none">{computedCenterValue}</p>
          <p className="mt-1 text-[10px] text-surface-400">{computedCenterLabel}</p>
        </div>
      </div>
      <div className="flex flex-col gap-2">
        {data.map((slice, i) => {
          const isActive = activeIdx === i;
          const isHidden = hidden.has(i);
          return (
            <button
              key={i}
              onClick={() => setHidden((prev) => {
                const next = new Set(prev);
                if (next.has(i)) next.delete(i);
                else next.add(i);
                return next;
              })}
              className={`flex items-center gap-2.5 rounded-lg px-2 py-1 transition ${isActive ? 'bg-surface-soft' : ''} ${isHidden ? 'opacity-40' : ''}`}
              onMouseEnter={() => setActiveIdx(i)}
              onMouseLeave={() => setActiveIdx(null)}
            >
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: isHidden ? '#D1D5DB' : slice.color }} />
              <div className="flex items-center gap-2">
                <span className={`text-xs font-medium ${isHidden ? 'text-surface-400 line-through' : 'text-surface-700'}`}>{slice.label}</span>
                <span className="font-mono text-[11px] text-surface-400">
                  {total > 0 ? `${((slice.value / total) * 100).toFixed(1)}%` : '—'}
                </span>
                <span className="font-mono text-[11px] font-medium text-surface-600">
                  {fmt(slice.value)}
                </span>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
