import React from 'react';
import { SummaryRow } from '../types';
import { formatCurrency } from '../utils/analytics';

interface TabErrorBoundaryProps {
  tabKey: string;
  children: React.ReactNode;
}

interface TabErrorBoundaryState {
  hasError: boolean;
  errorMsg: string;
}

export class TabErrorBoundary extends React.Component<
  TabErrorBoundaryProps,
  TabErrorBoundaryState
> {
  constructor(props: TabErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, errorMsg: '' };
  }

  static getDerivedStateFromError(error: Error): TabErrorBoundaryState {
    return {
      hasError: true,
      errorMsg: error?.message || 'Unexpected rendering error',
    };
  }

  componentDidUpdate(prevProps: TabErrorBoundaryProps) {
    if (prevProps.tabKey !== this.props.tabKey && this.state.hasError) {
      this.setState({ hasError: false, errorMsg: '' });
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="glass-card rounded-xl p-6 border border-rose-500/40 text-center font-mono">
          <div className="text-rose-400 font-bold text-sm mb-1">
            MODULE RENDER RECOVERY
          </div>
          <div className="text-xs text-slate-400 mb-3">{this.state.errorMsg}</div>
          <button
            onClick={() => this.setState({ hasError: false, errorMsg: '' })}
            className="px-4 py-1.5 rounded bg-sky-500 text-slate-950 font-bold text-xs"
          >
            Reload View
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export type ToneType = 'cyan' | 'emerald' | 'crimson' | 'amber' | 'default';

interface KpiCardProps {
  label: string;
  value: string | number;
  sub?: string;
  tone?: Exclude<ToneType, 'default'>;
}

export function KpiCard({ label, value, sub, tone = 'cyan' }: KpiCardProps) {
  const toneMap: Record<Exclude<ToneType, 'default'>, string> = {
    cyan: 'text-sky-400 border-sky-500/20',
    emerald: 'text-emerald-400 border-emerald-500/20',
    crimson: 'text-rose-400 border-rose-500/20',
    amber: 'text-amber-400 border-amber-500/20',
  };
  const cls = toneMap[tone] || toneMap.cyan;
  return (
    <div className={`glass-card rounded-xl p-3.5 border ${cls}`}>
      <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400 mb-1">
        {label}
      </div>
      <div className={`text-lg font-mono font-bold ${cls.split(' ')[0]}`}>
        {value}
      </div>
      {sub && (
        <div className="text-[10px] font-mono text-slate-500 mt-0.5 truncate">
          {sub}
        </div>
      )}
    </div>
  );
}

interface MetricRowProps {
  label: string;
  value: string | number;
  tone?: ToneType;
}

export function MetricRow({ label, value, tone = 'default' }: MetricRowProps) {
  const color =
    tone === 'emerald'
      ? 'text-teal-400'
      : tone === 'crimson'
        ? 'text-rose-400'
        : tone === 'cyan'
          ? 'text-slate-100'
          : tone === 'amber'
            ? 'text-amber-400'
            : 'text-slate-100';
  const dotColor =
    tone === 'emerald'
      ? 'bg-teal-400'
      : tone === 'crimson'
        ? 'bg-rose-500'
        : tone === 'amber'
          ? 'bg-amber-400'
          : null;

  return (
    <div className="flex items-center justify-between gap-3 py-2.5 text-xs">
      <span className="text-slate-400 flex items-center gap-2 min-w-0 truncate">
        {dotColor && (
          <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${dotColor}`} />
        )}
        <span className="truncate">{label}</span>
      </span>
      <span className={`font-mono tabular-nums font-semibold shrink-0 ${color}`}>
        {value}
      </span>
    </div>
  );
}

interface SummaryTableProps {
  title: string;
  rows: SummaryRow[];
  compact?: boolean;
  headerRight?: React.ReactNode;
}

export function SummaryTable({
  title,
  rows,
  compact = false,
  headerRight,
}: SummaryTableProps) {
  const cellPy = compact ? 'py-2' : 'py-2.5';
  return (
    <div className="glass-card rounded-xl p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <h3 className="text-sm font-semibold text-slate-100 truncate">
          {title}
        </h3>
        {headerRight}
      </div>
      {rows.length === 0 ? (
        <div className="text-xs text-slate-500 py-6 text-center rounded-lg border border-dashed border-[var(--border-card)]">
          No executions in this category yet.
        </div>
      ) : (
        <div className="w-full overflow-hidden">
          <table className="w-full table-fixed text-left text-xs tabular-nums">
            <colgroup>
              <col className="w-[21%]" />
              <col className="w-[11%]" />
              <col className="w-[8%]" />
              <col className="w-[15%]" />
              <col className="w-[17%]" />
              <col className="w-[11%]" />
              <col className="w-[6%]" />
              <col className="w-[11%]" />
            </colgroup>
            <thead>
              <tr className="text-[11px] font-medium text-slate-400 border-b border-[var(--border-card)]">
                <th className="py-2.5 px-2 truncate">Segment</th>
                <th className="py-2.5 px-1.5 text-right truncate">Trades</th>
                <th className="py-2.5 px-1.5 text-right truncate">Win%</th>
                <th className="py-2.5 px-2 text-right truncate">Net P&amp;L</th>
                <th className="py-2.5 px-2 text-right truncate">Avg W / L</th>
                <th className="py-2.5 px-1.5 text-right truncate">Exp.</th>
                <th className="py-2.5 px-1.5 text-right truncate">PF</th>
                <th className="py-2.5 px-2 text-right truncate">Max DD</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-card)]">
              {rows.map((r) => (
                <tr
                  key={r.label}
                  className="hover:bg-[var(--bg-elevated)]/70 transition-colors"
                >
                  <td
                    className={`${cellPy} px-2 font-semibold text-slate-100 truncate`}
                    title={r.label}
                  >
                    {r.label}
                  </td>
                  <td
                    className={`${cellPy} px-1.5 text-right font-mono text-slate-300 truncate`}
                    title={`${r.trades} trades (${r.wins}W / ${r.losses}L)`}
                  >
                    <span>{r.trades}</span>
                    <span className="text-[10px] text-slate-500 ml-1">
                      ({r.wins}/{r.losses})
                    </span>
                  </td>
                  <td className={`${cellPy} px-1.5 text-right font-mono text-slate-200 truncate`}>
                    {r.winRate.toFixed(0)}%
                  </td>
                  <td
                    className={`${cellPy} px-2 text-right font-mono font-semibold truncate ${
                      r.netPnl >= 0 ? 'text-teal-400' : 'text-rose-400'
                    }`}
                    title={formatCurrency(r.netPnl)}
                  >
                    {formatCurrency(r.netPnl)}
                  </td>
                  <td
                    className={`${cellPy} px-2 text-right font-mono text-[11px] truncate`}
                    title={`Avg Win ${formatCurrency(r.avgWin)} / Avg Loss ${formatCurrency(-r.avgLoss)}`}
                  >
                    <span className="text-teal-400">
                      {formatCurrency(r.avgWin)}
                    </span>
                    <span className="text-slate-600 mx-0.5">/</span>
                    <span className="text-rose-400">
                      {formatCurrency(-r.avgLoss)}
                    </span>
                  </td>
                  <td
                    className={`${cellPy} px-1.5 text-right font-mono text-[11px] truncate ${
                      r.expectancy >= 0 ? 'text-teal-400' : 'text-rose-400'
                    }`}
                  >
                    {formatCurrency(r.expectancy)}
                  </td>
                  <td className={`${cellPy} px-1.5 text-right font-mono text-slate-200 truncate`}>
                    {r.profitFactor >= 99 ? '∞' : r.profitFactor.toFixed(1)}
                  </td>
                  <td className={`${cellPy} px-2 text-right font-mono text-rose-400 truncate`}>
                    {formatCurrency(-r.maxDD)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}


