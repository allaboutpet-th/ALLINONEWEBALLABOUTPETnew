import { useState, useMemo } from 'react';
import { TrendingDown, TrendingUp } from 'lucide-react';

interface DailyFlow {
  date: string;
  inflow: number;
  outflow: number;
}

interface StockMovementChartProps {
  data: DailyFlow[];
}

const fmtDate = (d: string) => {
  const date = new Date(d);
  return date.toLocaleDateString('th-TH', { day: '2-digit', month: 'short' });
};

export function StockMovementChart({ data }: StockMovementChartProps) {
  const [hovered, setHovered] = useState<number | null>(null);
  const [animStarted, setAnimStarted] = useState(false);

  useState(() => {
    const t = setTimeout(() => setAnimStarted(true), 50);
    return () => clearTimeout(t);
  });

  const { totalIn, totalOut, maxVal } = useMemo(() => {
    let totalIn = 0;
    let totalOut = 0;
    let maxVal = 0;
    for (const d of data) {
      totalIn += d.inflow;
      totalOut += d.outflow;
      const dayMax = Math.max(d.inflow, d.outflow);
      if (dayMax > maxVal) maxVal = dayMax;
    }
    return { totalIn, totalOut, maxVal: Math.max(maxVal, 1) };
  }, [data]);

  const hasData = totalIn > 0 || totalOut > 0;

  if (!hasData) {
    return (
      <div className="flex flex-col items-center justify-center gap-2 py-8 text-sm text-surface-400">
        <TrendingUp className="h-5 w-5 text-surface-300" />
        <span>ยังไม่มีข้อมูลการเคลื่อนไหว</span>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* Summary labels */}
      <div className="flex flex-wrap items-center gap-4 text-xs">
        <div className="flex items-center gap-1.5 rounded-pill bg-success-50 px-3 py-1.5 text-success-700">
          <TrendingUp className="h-3.5 w-3.5" />
          <span className="font-medium">รับเข้ารวม +{totalIn}</span>
        </div>
        <div className="flex items-center gap-1.5 rounded-pill bg-error-50 px-3 py-1.5 text-error-600">
          <TrendingDown className="h-3.5 w-3.5" />
          <span className="font-medium">ออกรวม -{totalOut}</span>
        </div>
      </div>

      {/* Chart area */}
      <div className="relative">
        <div className="flex items-end gap-[2px] h-28">
          {data.map((d, i) => {
            const inPct = (d.inflow / maxVal) * 100;
            const outPct = (d.outflow / maxVal) * 100;
            const animDelay = `${i * 12}ms`;
            return (
              <div
                key={d.date}
                className="group relative flex h-full flex-1 flex-col justify-end gap-[1px]"
                onMouseEnter={() => setHovered(i)}
                onMouseLeave={() => setHovered(null)}
              >
                {/* Inflow bar (top) */}
                {d.inflow > 0 && (
                  <div
                    className="w-full rounded-t-sm bg-success-400/70 transition-all duration-500 ease-out group-hover:bg-success-500"
                    style={{
                      height: animStarted ? `${Math.max(inPct, 2)}%` : '0%',
                      transitionDelay: animDelay,
                    }}
                  />
                )}
                {/* Outflow bar (below inflow, different color) */}
                {d.outflow > 0 && (
                  <div
                    className="w-full rounded-b-sm bg-error-400/70 transition-all duration-500 ease-out group-hover:bg-error-500"
                    style={{
                      height: animStarted ? `${Math.max(outPct, 2)}%` : '0%',
                      transitionDelay: animDelay,
                    }}
                  />
                )}
                {/* Placeholder bar for empty days */}
                {d.inflow === 0 && d.outflow === 0 && (
                  <div className="h-[2px] w-full bg-surface-100" />
                )}

                {/* Tooltip */}
                {hovered === i && (
                  <div className="animate-tooltip-in absolute -top-14 left-1/2 z-20 -translate-x-1/2 whitespace-nowrap rounded-pill bg-primary-900 px-3 py-1.5 text-[10px] text-white shadow-lg">
                    <p className="font-medium">{fmtDate(d.date)}</p>
                    {d.inflow > 0 && <p className="text-success-200">+{d.inflow} รับเข้า</p>}
                    {d.outflow > 0 && <p className="text-error-200">-{d.outflow} เบิกออก</p>}
                    {d.inflow === 0 && d.outflow === 0 && <p className="text-surface-300">ไม่มีการเคลื่อนไหว</p>}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* X-axis labels */}
        <div className="mt-1.5 flex justify-between text-[9px] text-surface-400">
          <span>{data[0] ? fmtDate(data[0].date) : ''}</span>
          <span>{data[Math.floor(data.length / 2)] ? fmtDate(data[Math.floor(data.length / 2)].date) : ''}</span>
          <span>{data[data.length - 1] ? fmtDate(data[data.length - 1].date) : ''}</span>
        </div>
      </div>

      {/* Legend */}
      <div className="flex items-center gap-4 text-[10px] text-surface-500">
        <div className="flex items-center gap-1.5">
          <div className="h-2.5 w-2.5 rounded-sm bg-success-400/70" />
          <span>รับเข้า</span>
        </div>
        <div className="flex items-center gap-1.5">
          <div className="h-2.5 w-2.5 rounded-sm bg-error-400/70" />
          <span>เบิกออก</span>
        </div>
      </div>
    </div>
  );
}
