import { useEffect, useMemo, useState } from 'react';
import { Trade } from '../types';
import { formatCurrency } from '../utils/analytics';

interface CalendarHeatmapProps {
  trades: Trade[];
  onSelectDay: (dateKey: string) => void;
}

export function CalendarHeatmap({ trades, onSelectDay }: CalendarHeatmapProps) {
  const dailyMap = useMemo(() => {
    const map: Record<string, { pnl: number; count: number }> = {};
    trades.forEach((t) => {
      if (!map[t.date]) map[t.date] = { pnl: 0, count: 0 };
      map[t.date].pnl += t.netPnl;
      map[t.date].count += 1;
    });
    return map;
  }, [trades]);

  const defaultMonth = useMemo(() => {
    if (trades.length > 0) {
      const latest = [...trades].sort((a, b) => b.date.localeCompare(a.date))[0].date;
      return latest.slice(0, 7);
    }
    return new Date().toISOString().slice(0, 7);
  }, [trades]);

  const [monthStr, setMonthStr] = useState(defaultMonth);

  useEffect(() => {
    setMonthStr(defaultMonth);
  }, [defaultMonth]);

  const [year, month] = monthStr.split('-').map(Number);
  const firstDay = new Date(year, month - 1, 1).getDay();
  const daysInMonth = new Date(year, month, 0).getDate();

  const changeMonth = (delta: number) => {
    const d = new Date(year, month - 1 + delta, 1);
    setMonthStr(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  };

  const cells: ({ day: number; dateKey: string; info: { pnl: number; count: number } | null } | null)[] = [];
  for (let i = 0; i < firstDay; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) {
    const dateKey = `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    cells.push({ day: d, dateKey, info: dailyMap[dateKey] || null });
  }

  return (
    <div className="h-full flex flex-col justify-between">
      <div className="flex items-center justify-between mb-3">
        <span className="text-xs uppercase tracking-wider text-slate-400 font-semibold">
          PnL Calendar Heatmap
        </span>
        <div className="flex items-center gap-1.5 font-mono text-xs">
          <button
            type="button"
            onClick={() => changeMonth(-1)}
            className="px-2 py-0.5 rounded bg-slate-900 border border-slate-800 hover:border-sky-500/40"
          >
            &lt;
          </button>
          <span className="text-sky-300 font-semibold px-1">{monthStr}</span>
          <button
            type="button"
            onClick={() => changeMonth(1)}
            className="px-2 py-0.5 rounded bg-slate-900 border border-slate-800 hover:border-sky-500/40"
          >
            &gt;
          </button>
        </div>
      </div>

      <div className="grid grid-cols-7 gap-1 text-center font-mono text-[10px] text-slate-500 mb-1">
        {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map((d) => (
          <div key={d}>{d}</div>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-1.5 flex-1">
        {cells.map((cell, idx) => {
          if (!cell) return <div key={idx} className="rounded-lg bg-slate-950/30" />;
          const info = cell.info;
          let bg = 'bg-slate-950/70 border-slate-800/70 text-slate-500';
          if (info) {
            if (info.pnl > 0)
              bg =
                'bg-emerald-500/20 border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/30 cursor-pointer';
            else if (info.pnl < 0)
              bg =
                'bg-rose-500/20 border-rose-500/40 text-rose-300 hover:bg-rose-500/30 cursor-pointer';
            else bg = 'bg-amber-500/20 border-amber-500/40 text-amber-300 cursor-pointer';
          }
          return (
            <div
              key={idx}
              onClick={() => info && onSelectDay(cell.dateKey)}
              title={
                info
                  ? `${cell.dateKey}: ${formatCurrency(info.pnl)} (${info.count} trades)`
                  : cell.dateKey
              }
              className={`rounded-lg border p-1 flex flex-col justify-between min-h-[44px] transition ${bg}`}
            >
              <span className="text-[10px] font-mono opacity-80">{cell.day}</span>
              {info && (
                <span className="text-[9px] font-mono font-bold truncate">
                  {info.pnl >= 0 ? '+' : '-'}${Math.abs(Math.round(info.pnl))}
                </span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
