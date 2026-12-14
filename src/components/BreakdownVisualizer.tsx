import { useEffect, useState } from 'react';
import { BreakdownMetric, BreakdownViewMode, SummaryRow } from '../types';
import { formatCurrency } from '../utils/analytics';
import { SummaryTable } from './CommonUI';

interface BreakdownVisualizerProps {
  title: string;
  rows: SummaryRow[];
  globalMode: BreakdownViewMode;
  metric: BreakdownMetric;
  compact?: boolean;
}

const PIE_PALETTE = [
  '#14B8A6',
  '#3B82F6',
  '#6366F1',
  '#F59E0B',
  '#EF4444',
  '#10B981',
  '#8B5CF6',
  '#EC4899',
  '#FB923C',
  '#94A3B8',
];

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeDonutSlice(
  cx: number,
  cy: number,
  rOuter: number,
  rInner: number,
  startAngle: number,
  endAngle: number
) {
  const sweep = Math.min(359.99, Math.max(0.1, endAngle - startAngle));
  const adjustedEnd = startAngle + sweep;
  const p1 = polarToCartesian(cx, cy, rOuter, adjustedEnd);
  const p2 = polarToCartesian(cx, cy, rOuter, startAngle);
  const p3 = polarToCartesian(cx, cy, rInner, startAngle);
  const p4 = polarToCartesian(cx, cy, rInner, adjustedEnd);
  const largeArc = sweep > 180 ? 1 : 0;

  return [
    `M ${p1.x} ${p1.y}`,
    `A ${rOuter} ${rOuter} 0 ${largeArc} 0 ${p2.x} ${p2.y}`,
    `L ${p3.x} ${p3.y}`,
    `A ${rInner} ${rInner} 0 ${largeArc} 1 ${p4.x} ${p4.y}`,
    'Z',
  ].join(' ');
}

export function BreakdownVisualizer({
  title,
  rows,
  globalMode,
  metric,
  compact = false,
}: BreakdownVisualizerProps) {
  const [localMode, setLocalMode] = useState<BreakdownViewMode>(globalMode);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  useEffect(() => {
    setLocalMode(globalMode);
    setHoveredIdx(null);
  }, [globalMode]);

  const headerControls = (
    <div className="flex items-center bg-[var(--bg-canvas)] p-0.5 rounded-lg border border-[var(--border-card)] text-[11px] shrink-0">
      {(['table', 'bar', 'pie'] as BreakdownViewMode[]).map((modeOpt) => (
        <button
          key={modeOpt}
          type="button"
          onClick={() => {
            setLocalMode(modeOpt);
            setHoveredIdx(null);
          }}
          className={`px-2 py-0.5 rounded-md capitalize font-medium transition whitespace-nowrap ${
            localMode === modeOpt
              ? 'bg-[var(--bg-elevated)] text-slate-100'
              : 'text-slate-500 hover:text-slate-200'
          }`}
        >
          {modeOpt}
        </button>
      ))}
    </div>
  );

  if (localMode === 'table') {
    return (
      <SummaryTable
        title={title}
        rows={rows}
        compact={compact}
        headerRight={headerControls}
      />
    );
  }

  const getMetricValue = (r: SummaryRow) => {
    if (metric === 'trades') return r.trades;
    if (metric === 'winRate') return r.winRate;
    return r.netPnl;
  };

  const formatMetricValue = (val: number) => {
    if (metric === 'trades') return `${Math.round(val)} trades`;
    if (metric === 'winRate') return `${val.toFixed(1)}%`;
    return formatCurrency(val);
  };

  const formatCompactMetric = (val: number) => {
    if (metric === 'trades') return `${Math.round(val)}`;
    if (metric === 'winRate') return `${val.toFixed(0)}%`;
    return formatCurrency(val);
  };

  const activeRow =
    hoveredIdx !== null && rows[hoveredIdx] ? rows[hoveredIdx] : null;

  // Bar Chart View
  if (localMode === 'bar') {
    const values = rows.map(getMetricValue);
    const maxAbs = Math.max(1, ...values.map((v) => Math.abs(v)));
    const hasNegatives = metric === 'netPnl' && values.some((v) => v < 0);

    return (
      <div className="glass-card rounded-xl p-5 flex flex-col">
        <div className="flex items-center justify-between gap-2 mb-4">
          <h3 className="text-sm font-semibold text-slate-100 truncate">
            {title}
          </h3>
          {headerControls}
        </div>

        {rows.length === 0 ? (
          <div className="text-xs text-slate-500 py-6 text-center rounded-lg border border-dashed border-[var(--border-card)]">
            No executions in this category yet.
          </div>
        ) : (
          <div className="space-y-2.5 flex-1">
            {activeRow && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-card-hover)] font-mono text-[11px] tabular-nums">
                <span className="font-semibold text-slate-100 truncate">
                  {activeRow.label}
                </span>
                <div className="flex items-center gap-3">
                  <span className="text-slate-400">
                    {activeRow.trades}t ({activeRow.wins}W/{activeRow.losses}L)
                  </span>
                  <span className="text-slate-200">
                    {activeRow.winRate.toFixed(1)}%
                  </span>
                  <span
                    className={
                      activeRow.netPnl >= 0
                        ? 'text-teal-400 font-semibold'
                        : 'text-rose-400 font-semibold'
                    }
                  >
                    {formatCurrency(activeRow.netPnl)}
                  </span>
                </div>
              </div>
            )}

            <div className="space-y-2">
              {rows.map((r, idx) => {
                const val = getMetricValue(r);
                const pct =
                  metric === 'winRate'
                    ? Math.min(100, Math.max(0, val))
                    : Math.min(100, (Math.abs(val) / maxAbs) * 100);
                const isPos = val >= 0;
                const barColor =
                  metric === 'netPnl'
                    ? isPos
                      ? 'bg-gradient-to-r from-teal-500 to-teal-400'
                      : 'bg-gradient-to-r from-rose-600 to-rose-400'
                    : metric === 'winRate'
                      ? val >= 50
                        ? 'bg-gradient-to-r from-teal-500 to-teal-400'
                        : 'bg-gradient-to-r from-amber-500 to-amber-400'
                      : 'bg-gradient-to-r from-indigo-500 to-blue-400';

                return (
                  <div
                    key={r.label}
                    onMouseEnter={() => setHoveredIdx(idx)}
                    onMouseLeave={() => setHoveredIdx(null)}
                    className={`grid grid-cols-12 items-center gap-2 text-xs tabular-nums px-2 py-1.5 rounded-lg transition cursor-default ${
                      hoveredIdx === idx ? 'bg-[var(--bg-elevated)]/80' : ''
                    }`}
                  >
                    <div
                      className="col-span-3 font-medium text-slate-200 truncate"
                      title={r.label}
                    >
                      {r.label}
                    </div>

                    <div className="col-span-6">
                      {hasNegatives ? (
                        <div className="grid grid-cols-2 items-center h-4 bg-[var(--bg-elevated)] rounded overflow-hidden">
                          <div className="flex justify-end h-full border-r border-[var(--border-card-hover)] pr-0.5">
                            {!isPos && (
                              <div
                                className="h-full bg-gradient-to-l from-rose-500 to-rose-700/80 rounded-l-sm transition-all duration-200"
                                style={{ width: `${Math.max(4, pct)}%` }}
                              />
                            )}
                          </div>
                          <div className="flex justify-start h-full pl-0.5">
                            {isPos && (
                              <div
                                className="h-full bg-gradient-to-r from-teal-500 to-teal-400 rounded-r-sm transition-all duration-200"
                                style={{ width: `${Math.max(4, pct)}%` }}
                              />
                            )}
                          </div>
                        </div>
                      ) : (
                        <div className="w-full h-4 bg-[var(--bg-elevated)] rounded overflow-hidden">
                          <div
                            className={`h-full rounded-sm transition-all duration-200 ${barColor}`}
                            style={{ width: `${Math.max(3, pct)}%` }}
                          />
                        </div>
                      )}
                    </div>

                    <div
                      className={`col-span-3 text-right font-mono font-semibold truncate ${
                        metric === 'netPnl'
                          ? isPos
                            ? 'text-teal-400'
                            : 'text-rose-400'
                          : 'text-slate-200'
                      }`}
                    >
                      {formatCompactMetric(val)}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    );
  }

  // Pie / Donut Chart View
  const sliceData = rows.map((r, idx) => {
    const raw = getMetricValue(r);
    const weight =
      metric === 'netPnl'
        ? Math.max(0.01, Math.abs(raw))
        : Math.max(0.01, raw);
    return {
      row: r,
      raw,
      weight,
      color: PIE_PALETTE[idx % PIE_PALETTE.length],
    };
  });

  const totalWeight = sliceData.reduce((s, d) => s + d.weight, 0) || 1;
  const totalTrades = rows.reduce((s, r) => s + r.trades, 0);
  const totalNetPnl = rows.reduce((s, r) => s + r.netPnl, 0);

  let currentAngle = 0;
  const slices = sliceData.map((d) => {
    const angle = (d.weight / totalWeight) * 360;
    const start = currentAngle;
    const end = currentAngle + angle;
    currentAngle = end;
    return {
      ...d,
      startAngle: start,
      endAngle: end,
      sharePct: (d.weight / totalWeight) * 100,
    };
  });

  const activeSlice =
    hoveredIdx !== null && slices[hoveredIdx] ? slices[hoveredIdx] : null;

  return (
    <div className="glass-card rounded-xl p-5 flex flex-col">
      <div className="flex items-center justify-between gap-2 mb-4">
        <h3 className="text-sm font-semibold text-slate-100 truncate">
          {title}
        </h3>
        {headerControls}
      </div>

      {rows.length === 0 ? (
        <div className="text-xs text-slate-500 py-6 text-center rounded-lg border border-dashed border-[var(--border-card)]">
          No executions in this category yet.
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center flex-1">
          {/* Donut SVG */}
          <div className="sm:col-span-5 flex flex-col items-center justify-center">
            <svg viewBox="0 0 200 200" className="w-40 h-40 select-none">
              {slices.map((sl, idx) => {
                const isHover = hoveredIdx === idx;
                const dPath = describeDonutSlice(
                  100,
                  100,
                  isHover ? 90 : 84,
                  54,
                  sl.startAngle,
                  sl.endAngle
                );
                return (
                  <path
                    key={sl.row.label}
                    d={dPath}
                    fill={sl.color}
                    fillOpacity={hoveredIdx === null || isHover ? 0.92 : 0.32}
                    stroke="var(--bg-card)"
                    strokeWidth="2"
                    className="transition-all duration-150 cursor-pointer"
                    onMouseEnter={() => setHoveredIdx(idx)}
                    onMouseLeave={() => setHoveredIdx(null)}
                  />
                );
              })}

              {/* Center Readout */}
              <text
                x="100"
                y="93"
                textAnchor="middle"
                fill="var(--chart-axis)"
                fontSize="9"
                fontFamily="JetBrains Mono"
              >
                {activeSlice
                  ? activeSlice.row.label.slice(0, 14)
                  : metric === 'trades'
                    ? 'TRADES'
                    : metric === 'winRate'
                      ? 'SEGMENTS'
                      : 'NET P&L'}
              </text>
              <text
                x="100"
                y="110"
                textAnchor="middle"
                fill="var(--text-base)"
                fontSize="13"
                fontWeight="700"
                fontFamily="JetBrains Mono"
              >
                {activeSlice
                  ? formatCompactMetric(activeSlice.raw)
                  : metric === 'trades'
                    ? `${totalTrades}`
                    : metric === 'winRate'
                      ? `${rows.length}`
                      : formatCurrency(totalNetPnl)}
              </text>
              {activeSlice && (
                <text
                  x="100"
                  y="124"
                  textAnchor="middle"
                  fill={activeSlice.color}
                  fontSize="9"
                  fontWeight="700"
                  fontFamily="JetBrains Mono"
                >
                  {activeSlice.sharePct.toFixed(1)}% share
                </text>
              )}
            </svg>
          </div>

          {/* Interactive Legend */}
          <div className="sm:col-span-7 space-y-1.5 max-h-52 overflow-y-auto pr-1 text-xs tabular-nums">
            {slices.map((sl, idx) => (
              <div
                key={sl.row.label}
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                className={`flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg transition cursor-default ${
                  hoveredIdx === idx
                    ? 'bg-[var(--bg-elevated)] border border-[var(--border-card-hover)]'
                    : 'border border-transparent'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: sl.color }}
                  />
                  <span
                    className="text-slate-200 font-medium truncate"
                    title={sl.row.label}
                  >
                    {sl.row.label}
                  </span>
                </div>
                <div className="flex items-center gap-2.5 shrink-0 font-mono text-[11px]">
                  <span className="text-slate-500">
                    {sl.sharePct.toFixed(0)}%
                  </span>
                  <span
                    className={`font-semibold ${
                      metric === 'netPnl'
                        ? sl.raw >= 0
                          ? 'text-teal-400'
                          : 'text-rose-400'
                        : 'text-slate-200'
                    }`}
                  >
                    {formatMetricValue(sl.raw)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
