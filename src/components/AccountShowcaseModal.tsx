import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  Upload,
  Wallet,
  X,
} from 'lucide-react';
import { TRADING_SESSIONS } from '../constants';
import {
  DashboardLayoutConfig,
  JournalReview,
  LedgerEntry,
  PropAccount,
  SummaryRow,
  Trade,
} from '../types';
import { detectAccountAnomalies } from '../utils/accountAnomalies';
import {
  computeMetrics,
  formatCurrency,
  getAccountLiveStats,
  summarizeGroup,
} from '../utils/analytics';
import {
  ClearAccountDataModal,
  ClearAccountDataOptions,
} from './ClearAccountDataModal';
import { DashboardWorkspace } from './DashboardWorkspace';

interface AccountShowcaseModalProps {
  account: PropAccount;
  trades: Trade[];
  ledger: LedgerEntry[];
  reviews: JournalReview[];
  strategyTags: string[];
  compactTables: boolean;
  layoutConfig?: DashboardLayoutConfig;
  defaultChartMode?: '$' | 'R';
  onSaveCalendarNote: (
    kind: 'daily' | 'weekly',
    startDate: string,
    endDate: string,
    text: string
  ) => void;
  onNotify?: (msg: string) => void;
  onOpenJournal: () => void;
  onOpenLogTrade: () => void;
  onClose: () => void;
  onImportTradovate: (file: File) => void;
  onSyncHyperPropHistory?: () => Promise<void> | void;
  syncingHyperProp?: boolean;
  onInspectTrade: (tradeId: string) => void;
  onEditAccount: () => void;
  onWithdrawPayout: () => void;
  onClearAccountData: (acc: PropAccount, options: ClearAccountDataOptions) => void;
}

const EMPTY_SET = new Set<string>();

export function AccountShowcaseModal({
  account,
  trades,
  ledger,
  reviews,
  strategyTags,
  compactTables,
  layoutConfig,
  defaultChartMode = '$',
  onSaveCalendarNote,
  onNotify,
  onOpenJournal,
  onOpenLogTrade,
  onClose,
  onImportTradovate,
  onSyncHyperPropHistory,
  syncingHyperProp = false,
  onInspectTrade,
  onEditAccount,
  onWithdrawPayout,
  onClearAccountData,
}: AccountShowcaseModalProps) {
  const [chartMode, setChartMode] = useState<'$' | 'R'>(defaultChartMode);
  const [showClearModal, setShowClearModal] = useState(false);
  const [filters, setFilters] = useState({
    startDate: '',
    endDate: '',
    account: account.name,
    instrument: 'ALL',
    session: 'ALL',
    tag: 'ALL',
  });

  // Sync locked account filter if the inspected account changes
  useEffect(() => {
    setFilters({
      startDate: '',
      endDate: '',
      account: account.name,
      instrument: 'ALL',
      session: 'ALL',
      tag: 'ALL',
    });
  }, [account.id, account.name]);

  // ESC key minimizes/closes the full-window account view & lock body scroll while open
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !showClearModal) {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClose, showClearModal]);

  const accountTrades = useMemo(
    () =>
      trades
        .filter((t) => t.account === account.name)
        .sort(
          (a, b) =>
            b.date.localeCompare(a.date) || b.entryTime.localeCompare(a.entryTime)
        ),
    [trades, account.name]
  );

  const filteredAccountTrades = useMemo(
    () =>
      accountTrades.filter((t) => {
        if (filters.startDate && t.date < filters.startDate) return false;
        if (filters.endDate && t.date > filters.endDate) return false;
        if (filters.instrument !== 'ALL' && t.instrument !== filters.instrument) {
          return false;
        }
        if (filters.session !== 'ALL' && t.session !== filters.session) {
          return false;
        }
        if (filters.tag !== 'ALL' && !t.tags.includes(filters.tag)) {
          return false;
        }
        return true;
      }),
    [accountTrades, filters]
  );

  const live = useMemo(
    () => getAccountLiveStats(account, trades),
    [account, trades]
  );

  const accMetrics = useMemo(
    () => computeMetrics(filteredAccountTrades, live.startBal),
    [filteredAccountTrades, live.startBal]
  );

  const anomaly = useMemo(
    () => detectAccountAnomalies(account, trades, live),
    [account, trades, live]
  );

  const accountLedgerCount = useMemo(
    () => ledger.filter((l) => l.account === account.name).length,
    [ledger, account.name]
  );

  const uniqueInstruments = useMemo(
    () =>
      Array.from(new Set(accountTrades.map((t) => t.instrument).filter(Boolean))).sort(),
    [accountTrades]
  );

  const tagRows: SummaryRow[] = useMemo(() => {
    const tagSet = new Set(strategyTags);
    filteredAccountTrades.forEach((t) => t.tags.forEach((tg) => tagSet.add(tg)));
    return Array.from(tagSet)
      .map((tg) => ({
        label: tg,
        ...summarizeGroup(
          filteredAccountTrades.filter((t) => t.tags.includes(tg))
        ),
      }))
      .filter((r) => r.trades > 0)
      .sort((a, b) => b.netPnl - a.netPnl);
  }, [filteredAccountTrades, strategyTags]);

  const sessionRows: SummaryRow[] = useMemo(
    () =>
      TRADING_SESSIONS.map((s) => ({
        label: s,
        ...summarizeGroup(filteredAccountTrades.filter((t) => t.session === s)),
      }))
        .filter((r) => r.trades > 0)
        .sort((a, b) => b.netPnl - a.netPnl),
    [filteredAccountTrades]
  );

  const activeExtraFilterCount =
    (filters.instrument !== 'ALL' ? 1 : 0) +
    (filters.session !== 'ALL' ? 1 : 0) +
    (filters.tag !== 'ALL' ? 1 : 0);

  const hasAnyActiveFilter =
    Boolean(filters.startDate) ||
    Boolean(filters.endDate) ||
    activeExtraFilterCount > 0;

  const handleClearFilters = () => {
    setFilters({
      startDate: '',
      endDate: '',
      account: account.name,
      instrument: 'ALL',
      session: 'ALL',
      tag: 'ALL',
    });
  };

  const handleExportAccountCsv = () => {
    const headers = [
      'Date',
      'EntryTime',
      'ExitTime',
      'HoldSeconds',
      'Session',
      'Account',
      'Instrument',
      'Direction',
      'Qty',
      'AvgEntry',
      'AvgExit',
      'GrossPnL',
      'Fees',
      'NetPnL',
      'RMultiple',
      'Tags',
      'Rating',
      'Notes',
    ];
    const rows = filteredAccountTrades.map((t) =>
      [
        t.date,
        t.entryTime,
        t.exitTime,
        t.holdSeconds,
        t.session,
        t.account,
        t.instrument,
        t.dir,
        t.qty,
        t.avgEntry,
        t.avgExit,
        t.grossPnl,
        t.fees,
        t.netPnl,
        t.rMultiple,
        t.tags.join('|'),
        t.rating,
        `"${(t.notes || '').replace(/"/g, '""')}"`,
      ].join(',')
    );
    const blob = new Blob([[headers.join(','), ...rows].join('\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${account.name.replace(/[^a-zA-Z0-9_-]/g, '_')}_trades_${new Date()
      .toISOString()
      .slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify?.(`Exported ${filteredAccountTrades.length} trades for ${account.name}`);
  };

  const scopedAccounts = useMemo(() => [account], [account]);
  const scopedUniqueAccounts = useMemo(() => [account.name], [account.name]);

  const platformLabel = account.platform || 'Tradovate';
  const statusPillClass =
    account.status === 'Breached'
      ? 'bg-rose-500/15 text-rose-300 border-rose-500/35'
      : account.status === 'Passed'
        ? 'bg-teal-500/15 text-teal-300 border-teal-500/35'
        : account.status === 'Cash Out' || Number(account.payoutsTotal || 0) > 0
          ? 'bg-teal-500/15 text-teal-300 border-teal-500/35'
          : account.status === 'Funded'
            ? 'bg-indigo-500/15 text-indigo-300 border-indigo-500/35'
            : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${account.name} full account overview`}
      className="fixed inset-0 z-50 bg-[var(--bg-canvas)] text-slate-100 flex flex-col overflow-hidden"
    >
      {/* Full-Window Top Bar */}
      <header className="shrink-0 border-b border-[var(--border-card)] bg-[var(--bg-card)]/95 backdrop-blur-md px-5 sm:px-6 py-3.5">
        <div className="max-w-[1600px] mx-auto flex flex-wrap items-center justify-between gap-3">
          {/* Left: Account Identity & Badges */}
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
              <span className="font-medium text-slate-300">{account.firm}</span>
              <span className="text-slate-600">·</span>
              <span className="px-2 py-0.5 rounded-md bg-[var(--bg-elevated)] border border-[var(--border-card)] text-slate-200 font-medium text-[11px]">
                {platformLabel}
              </span>
              <span className="text-slate-600">·</span>
              <span>{account.phase}</span>
              <span
                className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold ${statusPillClass}`}
              >
                {account.status === 'Breached' ? 'Failed / Breached' : account.status}
              </span>
              {Number(account.payoutsTotal || 0) > 0 && (
                <span className="text-teal-400 font-mono font-semibold tabular-nums">
                  · {formatCurrency(account.payoutsTotal)} cashed out
                </span>
              )}
            </div>
            <h2 className="text-lg sm:text-xl font-bold text-slate-100 tracking-tight mt-0.5 truncate">
              {account.name}
            </h2>
          </div>

          {/* Right: Actions + Dedicated Corner Close (X) Button */}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <button
              type="button"
              onClick={onWithdrawPayout}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal-500 hover:bg-teal-400 text-slate-950 font-semibold transition whitespace-nowrap cursor-pointer"
            >
              <Wallet className="w-3.5 h-3.5" />
              <span>Withdraw Payout</span>
            </button>
            {platformLabel.toLowerCase() === 'hyperprop' &&
              onSyncHyperPropHistory && (
                <button
                  type="button"
                  disabled={syncingHyperProp}
                  onClick={() => void onSyncHyperPropHistory()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-violet-500/20 hover:bg-violet-500/30 border border-violet-500/40 text-violet-200 font-medium transition whitespace-nowrap cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${
                      syncingHyperProp ? 'animate-spin' : ''
                    }`}
                  />
                  <span>
                    {syncingHyperProp
                      ? 'Syncing History...'
                      : 'Sync HyperProp History'}
                  </span>
                </button>
              )}
            <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--bg-elevated)] hover:bg-zinc-800 border border-[var(--border-card)] hover:border-[var(--border-card-hover)] text-slate-200 font-medium cursor-pointer transition whitespace-nowrap">
              <Upload className="w-3.5 h-3.5 text-teal-400" />
              <span>Import {platformLabel} CSV</span>
              <input
                type="file"
                accept=".csv,.tsv,.txt"
                className="hidden"
                onChange={(e) => {
                  if (e.target.files?.[0]) {
                    onImportTradovate(e.target.files[0]);
                    e.target.value = '';
                  }
                }}
              />
            </label>
            <button
              type="button"
              onClick={onEditAccount}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--bg-elevated)] hover:bg-zinc-800 border border-[var(--border-card)] hover:border-[var(--border-card-hover)] text-slate-200 font-medium transition whitespace-nowrap cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-slate-400" />
              <span>Edit Rules</span>
            </button>
            <button
              type="button"
              onClick={() => setShowClearModal(true)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border font-medium transition whitespace-nowrap cursor-pointer ${
                anomaly.hasAnomaly
                  ? anomaly.severity === 'critical'
                    ? 'bg-rose-500/15 hover:bg-rose-500/25 border-rose-500/40 text-rose-200'
                    : 'bg-amber-500/15 hover:bg-amber-500/25 border-amber-500/40 text-amber-200'
                  : 'bg-[var(--bg-elevated)] hover:bg-zinc-800 border-[var(--border-card)] hover:border-amber-500/40 text-amber-300'
              }`}
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Clear Data</span>
            </button>

            <div className="hidden sm:block h-5 w-px bg-[var(--border-card)] mx-1" />

            <button
              type="button"
              onClick={onClose}
              aria-label="Close account window"
              title="Close (Esc)"
              className="inline-flex items-center gap-1.5 h-9 px-2.5 rounded-lg bg-[var(--bg-elevated)] hover:bg-zinc-800 border border-[var(--border-card)] hover:border-[var(--border-card-hover)] text-slate-300 hover:text-white transition cursor-pointer"
            >
              <span className="hidden sm:inline font-mono text-[10px] text-slate-500">
                ESC
              </span>
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Full-Window Scrollable Content (Exact Same Dashboard Design & Charts) */}
      <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-5">
        <div className="max-w-[1600px] mx-auto space-y-4">
          {anomaly.hasAnomaly && (
            <div
              className={`rounded-xl border p-4 flex flex-wrap items-center justify-between gap-3 text-xs ${
                anomaly.severity === 'critical'
                  ? 'bg-rose-500/10 border-rose-500/35 text-rose-200'
                  : 'bg-amber-500/10 border-amber-500/35 text-amber-200'
              }`}
            >
              <div className="flex items-start gap-2.5 min-w-0">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <div className="space-y-0.5 min-w-0">
                  <div className="font-semibold">
                    Account Data Anomaly Detected ({anomaly.issues.length})
                  </div>
                  <div className="text-[11.5px] opacity-90">
                    {anomaly.issues
                      .map((i) => `${i.title} — ${i.detail}`)
                      .join(' · ')}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowClearModal(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold transition cursor-pointer shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Clear Account Data</span>
              </button>
            </div>
          )}

          <DashboardWorkspace
            lockedAccount
            trades={accountTrades}
            filteredTrades={filteredAccountTrades}
            accounts={scopedAccounts}
            reviews={reviews}
            metrics={accMetrics}
            filters={filters}
            setFilters={(updater) =>
              setFilters((prev) => {
                const next =
                  typeof updater === 'function' ? updater(prev) : updater;
                return { ...next, account: account.name };
              })
            }
            uniqueAccounts={scopedUniqueAccounts}
            showHiddenAccounts={false}
            onToggleShowHiddenAccounts={() => {}}
            hiddenAccountCount={0}
            hiddenAccountNameSet={EMPTY_SET}
            uniqueInstruments={uniqueInstruments}
            strategyTags={strategyTags}
            activeExtraFilterCount={activeExtraFilterCount}
            hasAnyActiveFilter={hasAnyActiveFilter}
            onClearFilters={handleClearFilters}
            chartMode={chartMode}
            setChartMode={setChartMode}
            compactTables={compactTables}
            layoutConfig={layoutConfig}
            tagRows={tagRows}
            sessionRows={sessionRows}
            onSelectTrade={onInspectTrade}
            onSelectCalendarDay={(dateKey) =>
              setFilters((prev) => ({
                ...prev,
                startDate: dateKey,
                endDate: dateKey,
                account: account.name,
              }))
            }
            onSaveCalendarNote={onSaveCalendarNote}
            onNotify={onNotify}
            onExportCsv={handleExportAccountCsv}
            onOpenJournal={onOpenJournal}
            onOpenPropFirms={onClose}
            onInspectAccount={() => {}}
            onOpenLogTrade={onOpenLogTrade}
          />
        </div>
      </div>

      {showClearModal && (
        <ClearAccountDataModal
          account={account}
          tradeCount={accountTrades.length}
          ledgerCount={accountLedgerCount}
          anomaly={anomaly}
          onClose={() => setShowClearModal(false)}
          onConfirm={(options) => {
            onClearAccountData(account, options);
            setShowClearModal(false);
          }}
        />
      )}
    </div>
  );
}
