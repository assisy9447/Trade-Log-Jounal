import { useEffect, useState } from 'react';
import { AlertTriangle, RotateCcw, Trash2, X } from 'lucide-react';
import { PropAccount } from '../types';
import { AccountAnomalyReport } from '../utils/accountAnomalies';
import { formatCurrency } from '../utils/analytics';

export interface ClearAccountDataOptions {
  clearTrades: boolean;
  resetBalanceOffset: boolean;
  clearLedgerEntries: boolean;
}

interface ClearAccountDataModalProps {
  account: PropAccount;
  tradeCount: number;
  ledgerCount: number;
  anomaly: AccountAnomalyReport;
  onClose: () => void;
  onConfirm: (options: ClearAccountDataOptions) => void;
}

export function ClearAccountDataModal({
  account,
  tradeCount,
  ledgerCount,
  anomaly,
  onClose,
  onConfirm,
}: ClearAccountDataModalProps) {
  const hasOffset = Math.abs(Number(account.manualBalanceOffset || 0)) > 0.01;
  const [clearTrades, setClearTrades] = useState(tradeCount > 0);
  const [resetBalanceOffset, setResetBalanceOffset] = useState(hasOffset);
  const [clearLedgerEntries, setClearLedgerEntries] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const nothingSelected =
    (!clearTrades || tradeCount === 0) &&
    (!resetBalanceOffset || !hasOffset) &&
    (!clearLedgerEntries || (ledgerCount === 0 && Number(account.payoutsTotal || 0) === 0));

  const handleConfirm = () => {
    if (nothingSelected) return;
    onConfirm({
      clearTrades: clearTrades && tradeCount > 0,
      resetBalanceOffset: resetBalanceOffset && hasOffset,
      clearLedgerEntries:
        clearLedgerEntries &&
        (ledgerCount > 0 || Number(account.payoutsTotal || 0) > 0),
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Clear data for ${account.name}`}
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-[2px] flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[490px] bg-[var(--bg-card)] border border-[var(--border-card-hover)] rounded-xl shadow-[0_24px_80px_rgba(0,0,0,0.75)] overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[var(--border-card)] flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="p-2 rounded-lg bg-amber-500/15 border border-amber-500/35 text-amber-400 shrink-0 mt-0.5">
              <RotateCcw className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-slate-100 truncate">
                Clear Account Data · {account.name}
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Reset corrupted or duplicate records while keeping this account card and firm rules intact.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close clear data dialog"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-[var(--bg-elevated)] transition cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="px-5 py-4 space-y-4 text-xs">
          {/* Detected Anomalies Summary (if any) */}
          {anomaly.hasAnomaly && (
            <div
              className={`p-3 rounded-lg border space-y-1.5 ${
                anomaly.severity === 'critical'
                  ? 'bg-rose-500/10 border-rose-500/35 text-rose-200'
                  : 'bg-amber-500/10 border-amber-500/35 text-amber-200'
              }`}
            >
              <div className="flex items-center gap-1.5 font-semibold text-[11px] uppercase tracking-wider">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>
                  Detected {anomaly.issues.length === 1 ? 'Anomaly' : 'Anomalies'}
                </span>
              </div>
              <ul className="space-y-1 text-[11.5px] opacity-90">
                {anomaly.issues.map((issue) => (
                  <li key={issue.code} className="leading-snug">
                    <strong className="font-semibold">{issue.title}:</strong>{' '}
                    {issue.detail}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Scope Checkboxes */}
          <div className="space-y-2">
            <div className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
              Select data to clear
            </div>

            <label
              className={`flex items-start gap-3 p-3 rounded-lg border transition cursor-pointer ${
                tradeCount === 0
                  ? 'opacity-50 cursor-not-allowed bg-[var(--bg-canvas)]/50 border-[var(--border-card)]'
                  : clearTrades
                    ? 'bg-[var(--bg-elevated)]/70 border-amber-500/40'
                    : 'bg-[var(--bg-canvas)] border-[var(--border-card)] hover:border-[var(--border-card-hover)]'
              }`}
            >
              <input
                type="checkbox"
                checked={clearTrades && tradeCount > 0}
                disabled={tradeCount === 0}
                onChange={(e) => setClearTrades(e.target.checked)}
                className="mt-0.5 accent-amber-500"
              />
              <div className="min-w-0">
                <div className="font-medium text-slate-100">
                  Clear all trades for this account ({tradeCount}{' '}
                  {tradeCount === 1 ? 'trade' : 'trades'})
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  Removes imported or logged executions under <span className="font-mono text-slate-300">{account.name}</span> so you can re-upload a clean statement.
                </div>
              </div>
            </label>

            <label
              className={`flex items-start gap-3 p-3 rounded-lg border transition cursor-pointer ${
                !hasOffset
                  ? 'opacity-50 cursor-not-allowed bg-[var(--bg-canvas)]/50 border-[var(--border-card)]'
                  : resetBalanceOffset
                    ? 'bg-[var(--bg-elevated)]/70 border-amber-500/40'
                    : 'bg-[var(--bg-canvas)] border-[var(--border-card)] hover:border-[var(--border-card-hover)]'
              }`}
            >
              <input
                type="checkbox"
                checked={resetBalanceOffset && hasOffset}
                disabled={!hasOffset}
                onChange={(e) => setResetBalanceOffset(e.target.checked)}
                className="mt-0.5 accent-amber-500"
              />
              <div className="min-w-0">
                <div className="font-medium text-slate-100">
                  Reset manual balance offset{' '}
                  <span className="font-mono text-slate-400">
                    ({formatCurrency(account.manualBalanceOffset || 0)} → $0.00)
                  </span>
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  Restores equity calculation purely to starting balance + clean trades.
                </div>
              </div>
            </label>

            <label
              className={`flex items-start gap-3 p-3 rounded-lg border transition cursor-pointer ${
                ledgerCount === 0 && Number(account.payoutsTotal || 0) === 0
                  ? 'opacity-50 cursor-not-allowed bg-[var(--bg-canvas)]/50 border-[var(--border-card)]'
                  : clearLedgerEntries
                    ? 'bg-[var(--bg-elevated)]/70 border-rose-500/40'
                    : 'bg-[var(--bg-canvas)] border-[var(--border-card)] hover:border-[var(--border-card-hover)]'
              }`}
            >
              <input
                type="checkbox"
                checked={
                  clearLedgerEntries &&
                  (ledgerCount > 0 || Number(account.payoutsTotal || 0) > 0)
                }
                disabled={
                  ledgerCount === 0 && Number(account.payoutsTotal || 0) === 0
                }
                onChange={(e) => setClearLedgerEntries(e.target.checked)}
                className="mt-0.5 accent-rose-500"
              />
              <div className="min-w-0">
                <div className="font-medium text-slate-100">
                  Also clear payouts &amp; cash flow ledger entries ({ledgerCount}{' '}
                  {ledgerCount === 1 ? 'entry' : 'entries'})
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  Optional — resets payout total ({formatCurrency(account.payoutsTotal || 0)}) and removes ledger rows tied to this account.
                </div>
              </div>
            </label>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-[var(--border-card)] bg-[var(--bg-canvas)]/45 flex items-center justify-end gap-2 text-xs">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 rounded-lg bg-[var(--bg-elevated)] hover:bg-zinc-800 border border-[var(--border-card)] text-slate-300 font-medium transition cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={nothingSelected}
            onClick={handleConfirm}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-slate-950 font-semibold transition cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Clear Selected Data</span>
          </button>
        </div>
      </div>
    </div>
  );
}
