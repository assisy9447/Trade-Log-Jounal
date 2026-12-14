import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Award,
  ChevronDown,
  ChevronUp,
  Download,
  Eye,
  EyeOff,
  Info,
  LayoutGrid,
  List,
  MoreHorizontal,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Star,
  Upload,
  Wallet,
} from 'lucide-react';
import { ACCOUNT_STATUSES, TRADING_PLATFORMS } from '../constants';
import {
  AccountStatus,
  FeeSchedule,
  LedgerEntry,
  PropAccount,
  Trade,
} from '../types';
import {
  AccountAnomalyReport,
  detectAccountAnomalies,
} from '../utils/accountAnomalies';
import { formatCurrency, getAccountLiveStats } from '../utils/analytics';
import {
  ClearAccountDataModal,
  ClearAccountDataOptions,
} from './ClearAccountDataModal';

interface PropFirmsWorkspaceProps {
  accounts: PropAccount[];
  trades: Trade[];
  ledger: LedgerEntry[];
  totalGrossSpends: number;
  totalCashOuts: number;
  feeSchedule: FeeSchedule;
  viewPrefs: AccountViewPrefs;
  setViewPrefs: React.Dispatch<React.SetStateAction<AccountViewPrefs>>;
  onUpdateFeeSchedule: (next: FeeSchedule) => void;
  onOpenNewAccount: () => void;
  onOpenWithdrawPayout: (acc?: PropAccount | null) => void;
  onInspectAccount: (acc: PropAccount) => void;
  onImportTradovateForAccount: (acc: PropAccount, file: File) => void;
  onEditAccount: (acc: PropAccount) => void;
  onClearAccountData: (acc: PropAccount, options: ClearAccountDataOptions) => void;
  onDeleteAccount: (accId: string) => void;
  onQuickStatusChange: (accId: string, newStatus: AccountStatus) => void;
  onQuickPlatformChange: (accId: string, newPlatform: string) => void;
  onSyncHyperPropHistory?: (accountNames: string[]) => Promise<void> | void;
  syncingHyperPropAccount?: string | null;
}

type AccountViewTab = 'all' | 'funded' | 'passed' | 'favorites' | 'hidden';
type LayoutMode = 'grid' | 'list';

export const ACCOUNT_VIEW_PREFS_KEY = 'aether_account_view_prefs_v1';

export interface AccountViewPrefs {
  favoriteIds: string[];
  hiddenOverrides: Record<string, boolean>; // explicit hide/unhide override per account id
}

export function loadAccountViewPrefs(): AccountViewPrefs {
  try {
    const raw = localStorage.getItem(ACCOUNT_VIEW_PREFS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        favoriteIds: Array.isArray(parsed.favoriteIds) ? parsed.favoriteIds : [],
        hiddenOverrides:
          parsed.hiddenOverrides && typeof parsed.hiddenOverrides === 'object'
            ? parsed.hiddenOverrides
            : {},
      };
    }
  } catch {
    // ignore storage errors
  }
  return { favoriteIds: [], hiddenOverrides: {} };
}

export function isAccountHiddenWithPrefs(
  acc: PropAccount,
  prefs: AccountViewPrefs
): boolean {
  if (typeof prefs.hiddenOverrides[acc.id] === 'boolean') {
    return prefs.hiddenOverrides[acc.id];
  }
  return acc.status === 'Passed' || acc.status === 'Breached';
}

function getFirmInitials(firm: string): string {
  const clean = (firm || 'PF').trim();
  const words = clean.split(/[\s/-]+/).filter(Boolean);
  if (words.length >= 2) {
    return (words[0][0] + words[1][0]).toUpperCase();
  }
  if (clean.toLowerCase().includes('myfunded')) return 'MFF';
  return clean.slice(0, 3).toUpperCase();
}

function getFirmBadgeAccent(firm: string): string {
  const f = (firm || '').toLowerCase();
  if (f.includes('myfunded') || f.includes('mff')) {
    return 'bg-amber-500/15 text-amber-300 border-amber-500/30';
  }
  if (f.includes('topstep')) {
    return 'bg-sky-500/15 text-sky-300 border-sky-500/30';
  }
  if (f.includes('apex')) {
    return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30';
  }
  if (f.includes('hyper')) {
    return 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30';
  }
  return 'bg-blue-500/15 text-blue-300 border-blue-500/30';
}

function formatWholeCurrency(val: number): string {
  const num = Number(val || 0);
  const sign = num < 0 ? '-' : '';
  return `${sign}$${Math.abs(Math.round(num)).toLocaleString('en-US')}`;
}

export function PropFirmsWorkspace({
  accounts,
  trades,
  ledger,
  totalGrossSpends,
  totalCashOuts,
  feeSchedule,
  viewPrefs,
  setViewPrefs,
  onUpdateFeeSchedule,
  onOpenNewAccount,
  onOpenWithdrawPayout,
  onInspectAccount,
  onImportTradovateForAccount,
  onEditAccount,
  onClearAccountData,
  onDeleteAccount,
  onQuickStatusChange,
  onQuickPlatformChange,
  onSyncHyperPropHistory,
  syncingHyperPropAccount = null,
}: PropFirmsWorkspaceProps) {
  const [viewTab, setViewTab] = useState<AccountViewTab>('all');
  const [statusFilter, setStatusFilter] = useState<'ALL' | AccountStatus>('ALL');
  const [layoutMode, setLayoutMode] = useState<LayoutMode>('grid');
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [clearDataTarget, setClearDataTarget] = useState<PropAccount | null>(null);
  const [showFeeSchedule, setShowFeeSchedule] = useState(false);
  const [newInst, setNewInst] = useState('');
  const [newFee, setNewFee] = useState('');

  const menuContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!openMenuId) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (
        menuContainerRef.current &&
        !menuContainerRef.current.contains(e.target as Node)
      ) {
        setOpenMenuId(null);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenuId(null);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [openMenuId]);

  const isAccountHidden = (acc: PropAccount): boolean =>
    isAccountHiddenWithPrefs(acc, viewPrefs);

  const isAccountFavorite = (accId: string): boolean =>
    viewPrefs.favoriteIds.includes(accId);

  const toggleFavorite = (accId: string) => {
    setViewPrefs((prev) => ({
      ...prev,
      favoriteIds: prev.favoriteIds.includes(accId)
        ? prev.favoriteIds.filter((id) => id !== accId)
        : [...prev.favoriteIds, accId],
    }));
  };

  const toggleHidden = (acc: PropAccount) => {
    const currentlyHidden = isAccountHidden(acc);
    setViewPrefs((prev) => ({
      ...prev,
      hiddenOverrides: {
        ...prev.hiddenOverrides,
        [acc.id]: !currentlyHidden,
      },
    }));
  };

  // When a user explicitly changes status via the dropdown, clear manual hidden override so Passed/Breached moves to Hidden & active statuses move back to All
  const handleStatusChange = (accId: string, nextStatus: AccountStatus) => {
    setViewPrefs((prev) => {
      if (!(accId in prev.hiddenOverrides)) return prev;
      const nextOverrides = { ...prev.hiddenOverrides };
      delete nextOverrides[accId];
      return { ...prev, hiddenOverrides: nextOverrides };
    });
    onQuickStatusChange(accId, nextStatus);
  };

  const visibleAccounts = useMemo(
    () => accounts.filter((a) => !isAccountHidden(a)),
    [accounts, viewPrefs.hiddenOverrides]
  );

  const fundedAccounts = useMemo(
    () =>
      accounts.filter(
        (a) =>
          a.status === 'Funded' ||
          a.status === 'Cash Out' ||
          (a.status !== 'Breached' &&
            (a.phase === 'Sim Funded / PA' || a.phase === 'Live Funded'))
      ),
    [accounts]
  );

  const passedAccounts = useMemo(
    () => accounts.filter((a) => a.status === 'Passed'),
    [accounts]
  );

  const hiddenAccounts = useMemo(
    () => accounts.filter((a) => isAccountHidden(a)),
    [accounts, viewPrefs.hiddenOverrides]
  );

  const favoriteAccounts = useMemo(
    () => accounts.filter((a) => viewPrefs.favoriteIds.includes(a.id)),
    [accounts, viewPrefs.favoriteIds]
  );

  const tabBaseAccounts = useMemo(() => {
    if (viewTab === 'funded') return fundedAccounts;
    if (viewTab === 'passed') return passedAccounts;
    if (viewTab === 'favorites') return favoriteAccounts;
    if (viewTab === 'hidden') return hiddenAccounts;
    return visibleAccounts;
  }, [
    viewTab,
    visibleAccounts,
    fundedAccounts,
    passedAccounts,
    favoriteAccounts,
    hiddenAccounts,
  ]);

  const displayedAccounts = useMemo(() => {
    if (statusFilter === 'ALL') return tabBaseAccounts;
    return tabBaseAccounts.filter((a) => a.status === statusFilter);
  }, [tabBaseAccounts, statusFilter]);

  // Precompute per-account live stats, today/latest Day P&L, ledger count & anomaly scan
  const accountTelemetryMap = useMemo(() => {
    const todayIso = new Date().toISOString().slice(0, 10);
    const map: Record<
      string,
      {
        stats: ReturnType<typeof getAccountLiveStats>;
        dayPnl: number;
        dailyLossLeft: number;
        dailyLimit: number;
        ledgerCount: number;
        anomaly: AccountAnomalyReport;
      }
    > = {};

    accounts.forEach((acc) => {
      const stats = getAccountLiveStats(acc, trades);
      const accTrades = trades.filter((t) => t.account === acc.name);
      const todayTrades = accTrades.filter((t) => t.date === todayIso);
      const dayPnl = todayTrades.reduce((s, t) => s + Number(t.netPnl || 0), 0);
      const dailyLimit = Number(acc.dailyLossLimit || 0);
      const dailyLossLeft =
        dailyLimit > 0 ? Math.max(0, dailyLimit + Math.min(0, dayPnl)) : 0;
      const ledgerCount = ledger.filter((l) => l.account === acc.name).length;
      const anomaly = detectAccountAnomalies(acc, trades, stats);
      map[acc.id] = {
        stats,
        dayPnl,
        dailyLossLeft,
        dailyLimit,
        ledgerCount,
        anomaly,
      };
    });

    return map;
  }, [accounts, trades, ledger]);

  // Overall portfolio telemetry (keeps overall trade data across hidden/archived accounts, no Total DD Cushion)
  const overallTotals = useMemo(() => {
    let totalNetPnl = 0;
    let totalPayouts = 0;
    accounts.forEach((acc) => {
      const t = accountTelemetryMap[acc.id];
      if (t) totalNetPnl += t.stats.totalPnl;
      totalPayouts += Number(acc.payoutsTotal || 0);
    });
    const combinedCashOuts = Math.max(totalPayouts, totalCashOuts);
    const spendsLeft = Math.max(0, totalGrossSpends - totalCashOuts);
    return { totalNetPnl, combinedCashOuts, spendsLeft };
  }, [accounts, accountTelemetryMap, totalCashOuts, totalGrossSpends]);

  const exportAccountCsv = (acc: PropAccount) => {
    const accTrades = trades.filter((t) => t.account === acc.name);
    const headers = [
      'Date',
      'EntryTime',
      'ExitTime',
      'Account',
      'Instrument',
      'Side',
      'Qty',
      'Entry',
      'Exit',
      'GrossPnL',
      'Fees',
      'NetPnL',
    ];
    const rows = accTrades.map((t) =>
      [
        t.date,
        t.entryTime,
        t.exitTime,
        t.account,
        t.instrument,
        t.dir,
        t.qty,
        t.avgEntry,
        t.avgExit,
        t.grossPnl,
        t.fees,
        t.netPnl,
      ].join(',')
    );
    const blob = new Blob([[headers.join(','), ...rows].join('\n')], {
      type: 'text/csv',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${acc.name.replace(/[^a-zA-Z0-9_-]/g, '_')}-trades.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleAddFee = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newInst.trim() || isNaN(parseFloat(newFee))) return;
    onUpdateFeeSchedule({
      ...feeSchedule,
      [newInst.trim().toUpperCase()]: parseFloat(newFee),
    });
    setNewInst('');
    setNewFee('');
  };

  const getStatusVisual = (status: AccountStatus) => {
    if (status === 'Breached') {
      return {
        label: 'Failed',
        glow: 'from-rose-600/20 via-rose-900/5 to-transparent',
        ribbonBg: 'bg-rose-500/20 text-rose-300 border-rose-500/25',
      };
    }
    if (status === 'Passed') {
      return {
        label: 'Passed',
        glow: 'from-blue-600/25 via-indigo-900/5 to-transparent',
        ribbonBg: 'bg-blue-500/25 text-blue-300 border-blue-500/30',
      };
    }
    if (status === 'Cash Out') {
      return {
        label: 'Cash Out',
        glow: 'from-teal-500/22 via-teal-900/5 to-transparent',
        ribbonBg: 'bg-teal-500/20 text-teal-300 border-teal-500/30',
      };
    }
    if (status === 'Funded') {
      return {
        label: 'Funded',
        glow: 'from-emerald-500/20 via-emerald-900/5 to-transparent',
        ribbonBg: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30',
      };
    }
    return {
      label: 'Running',
      glow: 'from-indigo-500/18 via-indigo-900/5 to-transparent',
      ribbonBg: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/30',
    };
  };

  const renderAccountCard = (acc: PropAccount) => {
    const telemetry = accountTelemetryMap[acc.id];
    const st = telemetry.stats;
    const visual = getStatusVisual(acc.status);
    const isFav = isAccountFavorite(acc.id);
    const isHidden = isAccountHidden(acc);
    const isMenuOpen = openMenuId === acc.id;

    const profitTarget = Number(acc.profitTarget || 0);
    const maxDD = Number(acc.maxDrawdown || 0);
    const dailyLimit = telemetry.dailyLimit;
    const dailyPct =
      dailyLimit > 0 ? Math.min(100, Math.max(0, (telemetry.dailyLossLeft / dailyLimit) * 100)) : 0;
    const maxLossPct =
      maxDD > 0 ? Math.min(100, Math.max(0, (st.ddRemaining / maxDD) * 100)) : 0;
    const profitProgress = Math.max(0, st.totalPnl);
    const profitPct =
      profitTarget > 0 ? Math.min(100, Math.max(0, (profitProgress / profitTarget) * 100)) : 0;
    const platformLabel = acc.platform || 'Tradovate';

    return (
      <div
        key={acc.id}
        onClick={() => onInspectAccount(acc)}
        className="relative glass-card rounded-xl flex flex-col justify-between cursor-pointer hover:border-[var(--border-card-hover)] transition group"
      >
        {/* Subtle Top-Right Status Glow (Matching Reference Cards) */}
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute top-0 right-0 w-44 h-28 rounded-tr-xl bg-gradient-to-bl ${visual.glow}`}
        />

        {/* Card Body */}
        <div className="relative p-4 space-y-4">
          {/* Header Row: Firm Emblem + Name/Subtitle + Right Status Ribbon */}
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                className={`w-9 h-9 rounded-lg border flex items-center justify-center font-mono font-bold text-[10px] shrink-0 ${getFirmBadgeAccent(
                  acc.firm
                )}`}
              >
                {getFirmInitials(acc.firm)}
              </div>
              <div className="min-w-0">
                <h3
                  className="text-[13px] font-semibold text-slate-100 truncate leading-snug"
                  title={acc.name}
                >
                  {acc.name}
                </h3>
                <div
                  className="text-[11px] text-slate-400 truncate mt-0.5"
                  title={`${acc.firm} · ${acc.phase} · ${platformLabel}`}
                >
                  {acc.firm} · {acc.phase} · {platformLabel}
                </div>
              </div>
            </div>

            <span
              className={`px-2 py-1 rounded-md border text-[10px] font-semibold shrink-0 whitespace-nowrap ${visual.ribbonBg}`}
            >
              {visual.label}
            </span>
          </div>

          {/* Day P&L and Balance Split */}
          <div className="flex items-end justify-between gap-3 pt-0.5">
            <div>
              <div className="text-[11px] text-slate-400">Day P&amp;L</div>
              <div
                className={`text-base font-bold font-mono tabular-nums mt-0.5 ${
                  telemetry.dayPnl > 0
                    ? 'text-teal-400'
                    : telemetry.dayPnl < 0
                      ? 'text-rose-400'
                      : 'text-slate-100'
                }`}
              >
                {formatCurrency(telemetry.dayPnl)}
              </div>
            </div>

            <div className="text-right">
              <div className="text-[11px] text-slate-400">Balance</div>
              <div
                className={`text-base font-bold font-mono tabular-nums mt-0.5 ${
                  st.currentBalance < 0 ? 'text-rose-400' : 'text-slate-100'
                }`}
              >
                {formatCurrency(st.currentBalance)}
              </div>
            </div>
          </div>

          {/* Progress Bars: Profit Target, Daily Loss Limit, Max Loss Limit */}
          <div className="space-y-3 pt-1">
            {profitTarget > 0 && (
              <div>
                <div className="flex items-center justify-between text-[11px] mb-1.5">
                  <span className="text-slate-400">Profit Target</span>
                  <span className="font-mono tabular-nums text-slate-300">
                    {formatWholeCurrency(profitProgress)} /{' '}
                    {formatWholeCurrency(profitTarget)}
                  </span>
                </div>
                <div className="w-full h-[3px] rounded-full bg-zinc-800/90 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      profitPct >= 100 ? 'bg-indigo-400' : 'bg-indigo-500'
                    }`}
                    style={{ width: `${profitPct}%` }}
                  />
                </div>
              </div>
            )}

            {dailyLimit > 0 && (
              <div>
                <div className="flex items-center justify-between text-[11px] mb-1.5">
                  <span
                    className="text-slate-400 inline-flex items-center gap-1"
                    title="Remaining daily loss buffer"
                  >
                    <span>Daily Loss Limit</span>
                    <Info className="w-3 h-3 text-slate-600" />
                  </span>
                  <span className="font-mono tabular-nums text-slate-300">
                    {formatWholeCurrency(telemetry.dailyLossLeft)} left of{' '}
                    {formatWholeCurrency(dailyLimit)}
                  </span>
                </div>
                <div className="w-full h-[3px] rounded-full bg-zinc-800/90 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      dailyPct <= 25 ? 'bg-rose-500' : 'bg-indigo-500'
                    }`}
                    style={{ width: `${dailyPct}%` }}
                  />
                </div>
              </div>
            )}

            {maxDD > 0 && (
              <div>
                <div className="flex items-center justify-between text-[11px] mb-1.5">
                  <span
                    className="text-slate-400 inline-flex items-center gap-1"
                    title={`${acc.drawdownType} · Floor ${formatCurrency(st.floor)}`}
                  >
                    <span>Max Loss Limit</span>
                    <Info className="w-3 h-3 text-slate-600" />
                  </span>
                  <span className="font-mono tabular-nums text-slate-300">
                    {formatWholeCurrency(st.ddRemaining)} left of{' '}
                    {formatWholeCurrency(maxDD)}
                  </span>
                </div>
                <div className="w-full h-[3px] rounded-full bg-zinc-800/90 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      maxLossPct <= 20
                        ? 'bg-rose-500'
                        : maxLossPct <= 45
                          ? 'bg-amber-400'
                          : 'bg-indigo-500'
                    }`}
                    style={{ width: `${maxLossPct}%` }}
                  />
                </div>
              </div>
            )}

            {/* Subtle Cash Out payout readout if payouts exist */}
            {Number(acc.payoutsTotal || 0) > 0 && (
              <div className="flex items-center justify-between text-[11px] pt-0.5 text-teal-400 font-mono tabular-nums">
                <span>Cash Out Payouts</span>
                <span className="font-semibold">
                  {formatCurrency(acc.payoutsTotal)}
                </span>
              </div>
            )}

            {/* Inline Anomaly Detected Alert with Quick Clear Data Action */}
            {telemetry.anomaly.hasAnomaly && (
              <div
                onClick={(e) => e.stopPropagation()}
                className={`mt-1 px-2.5 py-2 rounded-lg border flex items-center justify-between gap-2 text-[11px] ${
                  telemetry.anomaly.severity === 'critical'
                    ? 'bg-rose-500/10 border-rose-500/35 text-rose-300'
                    : 'bg-amber-500/10 border-amber-500/35 text-amber-300'
                }`}
                title={telemetry.anomaly.issues
                  .map((i) => `${i.title}: ${i.detail}`)
                  .join('\n')}
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate font-medium">
                    {telemetry.anomaly.summaryLabel}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setClearDataTarget(acc)}
                  className={`px-2 py-0.5 rounded font-semibold text-[10.5px] transition cursor-pointer shrink-0 whitespace-nowrap ${
                    telemetry.anomaly.severity === 'critical'
                      ? 'bg-rose-500/25 hover:bg-rose-500/40 text-rose-100 border border-rose-500/40'
                      : 'bg-amber-500/20 hover:bg-amber-500/35 text-amber-100 border border-amber-500/40'
                  }`}
                >
                  Clear Data
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Footer Action Bar (Exact Match to Reference Cards) */}
        <div
          onClick={(e) => e.stopPropagation()}
          className="relative px-4 py-2.5 border-t border-[var(--border-card)] flex items-center justify-between gap-2 text-xs text-slate-400"
        >
          {/* Left: Platform CSV Upload Trigger + HyperProp API History Sync */}
          <div className="flex items-center gap-2.5 min-w-0">
            <label
              title={`Upload ${platformLabel} CSV/TSV trades directly into ${acc.name}`}
              className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-400 hover:text-slate-100 cursor-pointer transition whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{platformLabel} CSV</span>
              <input
                type="file"
                accept=".csv,.tsv,.txt"
                className="hidden"
                onChange={(e) => {
                  if (e.target.files?.[0]) {
                    onImportTradovateForAccount(acc, e.target.files[0]);
                    e.target.value = '';
                  }
                }}
              />
            </label>
            {platformLabel.toLowerCase() === 'hyperprop' &&
              onSyncHyperPropHistory && (
                <button
                  type="button"
                  disabled={Boolean(syncingHyperPropAccount)}
                  onClick={() => void onSyncHyperPropHistory([acc.name])}
                  title={`Fetch historical trades for ${acc.name} from HyperProp API`}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-violet-300 hover:text-violet-200 disabled:opacity-50 transition whitespace-nowrap cursor-pointer"
                >
                  <RefreshCw
                    className={`w-3 h-3 ${
                      syncingHyperPropAccount === acc.name ||
                      syncingHyperPropAccount === 'ALL'
                        ? 'animate-spin'
                        : ''
                    }`}
                  />
                  <span>
                    {syncingHyperPropAccount === acc.name
                      ? 'Syncing...'
                      : 'Sync History'}
                  </span>
                </button>
              )}
          </div>

          {/* Right: More Menu, Star Favorite, Hide/Unhide Eye, Expand Inspect */}
          <div className="flex items-center gap-1 relative" ref={isMenuOpen ? menuContainerRef : undefined}>
            <button
              type="button"
              onClick={() => setOpenMenuId(isMenuOpen ? null : acc.id)}
              title="Account actions (Status, Platform, Withdraw, Edit, Export, Delete)"
              aria-label="Account actions"
              className={`p-1.5 rounded-md transition ${
                isMenuOpen
                  ? 'bg-[var(--bg-elevated)] text-slate-100'
                  : 'text-slate-400 hover:text-slate-100 hover:bg-[var(--bg-elevated)]/70'
              }`}
            >
              <MoreHorizontal className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => toggleFavorite(acc.id)}
              title={isFav ? 'Remove from Favorites' : 'Add to Favorites'}
              aria-label={isFav ? 'Remove from Favorites' : 'Add to Favorites'}
              className={`p-1.5 rounded-md transition ${
                isFav
                  ? 'text-amber-400 hover:bg-[var(--bg-elevated)]/70'
                  : 'text-slate-400 hover:text-slate-100 hover:bg-[var(--bg-elevated)]/70'
              }`}
            >
              <Star className={`w-3.5 h-3.5 ${isFav ? 'fill-amber-400' : ''}`} />
            </button>

            <button
              type="button"
              onClick={() => toggleHidden(acc)}
              title={isHidden ? 'Unhide account (move to All)' : 'Hide account (move to Hidden)'}
              aria-label={isHidden ? 'Unhide account' : 'Hide account'}
              className="p-1.5 rounded-md text-slate-400 hover:text-slate-100 hover:bg-[var(--bg-elevated)]/70 transition"
            >
              {isHidden ? (
                <Eye className="w-3.5 h-3.5" />
              ) : (
                <EyeOff className="w-3.5 h-3.5" />
              )}
            </button>

            <button
              type="button"
              onClick={() => onInspectAccount(acc)}
              title="Open full account details & trade history"
              aria-label="Inspect account"
              className="p-1.5 rounded-md text-slate-400 hover:text-slate-100 hover:bg-[var(--bg-elevated)]/70 transition"
            >
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>

            {/* Quick Actions Popover Menu */}
            {isMenuOpen && (
              <div className="absolute right-0 bottom-full mb-2 z-40 w-60 glass-card rounded-xl p-3 shadow-2xl space-y-2.5 text-xs">
                <div className="space-y-1">
                  <label className="block text-[10px] font-semibold text-slate-500">
                    STATUS
                  </label>
                  <select
                    aria-label="Account status"
                    value={acc.status}
                    onChange={(e) => {
                      handleStatusChange(acc.id, e.target.value as AccountStatus);
                      setOpenMenuId(null);
                    }}
                    className="w-full bg-[var(--bg-elevated)] border border-[var(--border-card-hover)] rounded-md px-2 py-1 text-xs text-slate-100 focus:outline-none"
                  >
                    {ACCOUNT_STATUSES.map((stOpt) => (
                      <option key={stOpt} value={stOpt}>
                        {stOpt}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="block text-[10px] font-semibold text-slate-500">
                    TRADING PLATFORM
                  </label>
                  <select
                    aria-label="Trading platform"
                    value={
                      TRADING_PLATFORMS.includes(platformLabel)
                        ? platformLabel
                        : 'Custom'
                    }
                    onChange={(e) => {
                      const nextPlat = e.target.value;
                      if (nextPlat !== 'Custom') {
                        onQuickPlatformChange(acc.id, nextPlat);
                      }
                      setOpenMenuId(null);
                    }}
                    className="w-full bg-[var(--bg-elevated)] border border-[var(--border-card-hover)] rounded-md px-2 py-1 text-xs text-slate-100 focus:outline-none"
                  >
                    {TRADING_PLATFORMS.filter((p) => p !== 'Custom').map((pl) => (
                      <option key={pl} value={pl}>
                        {pl}
                      </option>
                    ))}
                    {!TRADING_PLATFORMS.includes(platformLabel) && (
                      <option value="Custom">{platformLabel}</option>
                    )}
                  </select>
                </div>

                <div className="pt-2 border-t border-[var(--border-card)] space-y-1">
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenuId(null);
                      onOpenWithdrawPayout(acc);
                    }}
                    className="w-full text-left px-2 py-1.5 rounded-md text-teal-400 hover:bg-[var(--bg-elevated)] font-medium transition"
                  >
                    Withdraw Payout
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenuId(null);
                      exportAccountCsv(acc);
                    }}
                    className="w-full text-left px-2 py-1.5 rounded-md text-slate-200 hover:bg-[var(--bg-elevated)] flex items-center gap-1.5 transition"
                  >
                    <Download className="w-3.5 h-3.5 text-slate-400" />
                    <span>Download Trades CSV</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenuId(null);
                      onEditAccount(acc);
                    }}
                    className="w-full text-left px-2 py-1.5 rounded-md text-slate-200 hover:bg-[var(--bg-elevated)] transition"
                  >
                    Edit Account
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenuId(null);
                      setClearDataTarget(acc);
                    }}
                    className="w-full text-left px-2 py-1.5 rounded-md text-amber-300 hover:bg-amber-500/15 flex items-center justify-between gap-2 transition"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Clear Account Data</span>
                    </span>
                    {telemetry.anomaly.hasAnomaly && (
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          telemetry.anomaly.severity === 'critical'
                            ? 'bg-rose-400'
                            : 'bg-amber-400'
                        }`}
                      />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenuId(null);
                      onDeleteAccount(acc.id);
                    }}
                    className="w-full text-left px-2 py-1.5 rounded-md text-rose-400 hover:bg-rose-500/15 transition"
                  >
                    Delete Account
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {/* TOP SUB-TABS STRIP: All | Funded | Passed | Favorites | Hidden | + */}
      <div className="-mx-4 md:-mx-6 -mt-5 px-4 md:px-6 border-b border-[var(--border-card)] flex flex-wrap items-center justify-between gap-3 bg-[var(--bg-canvas)]">
        <div className="flex flex-wrap items-center gap-1 py-2">
          <button
            type="button"
            onClick={() => setViewTab('all')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-2 transition whitespace-nowrap ${
              viewTab === 'all'
                ? 'bg-[var(--bg-elevated)] text-slate-100 border border-[var(--border-card-hover)]'
                : 'text-slate-400 hover:text-slate-200 border border-transparent'
            }`}
          >
            <Wallet className="w-3.5 h-3.5" />
            <span>All</span>
            <span className="font-mono text-[11px] text-slate-500">
              {visibleAccounts.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setViewTab('funded')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-2 transition whitespace-nowrap ${
              viewTab === 'funded'
                ? 'bg-[var(--bg-elevated)] text-teal-300 border border-teal-500/35'
                : 'text-slate-400 hover:text-slate-200 border border-transparent'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Funded</span>
            <span className="font-mono text-[11px] text-slate-500">
              {fundedAccounts.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setViewTab('passed')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-2 transition whitespace-nowrap ${
              viewTab === 'passed'
                ? 'bg-[var(--bg-elevated)] text-sky-300 border border-sky-500/35'
                : 'text-slate-400 hover:text-slate-200 border border-transparent'
            }`}
          >
            <Award className="w-3.5 h-3.5" />
            <span>Passed</span>
            <span className="font-mono text-[11px] text-slate-500">
              {passedAccounts.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setViewTab('favorites')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-2 transition whitespace-nowrap ${
              viewTab === 'favorites'
                ? 'bg-[var(--bg-elevated)] text-slate-100 border border-[var(--border-card-hover)]'
                : 'text-slate-400 hover:text-slate-200 border border-transparent'
            }`}
          >
            <Star className="w-3.5 h-3.5" />
            <span>Favorites</span>
            <span className="font-mono text-[11px] text-slate-500">
              {favoriteAccounts.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setViewTab('hidden')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-2 transition whitespace-nowrap ${
              viewTab === 'hidden'
                ? 'bg-[var(--bg-elevated)] text-slate-100 border border-[var(--border-card-hover)]'
                : 'text-slate-400 hover:text-slate-200 border border-transparent'
            }`}
          >
            <EyeOff className="w-3.5 h-3.5" />
            <span>Hidden</span>
            <span className="font-mono text-[11px] text-slate-500">
              {hiddenAccounts.length}
            </span>
          </button>

          <button
            type="button"
            onClick={onOpenNewAccount}
            title="Add new trading account"
            aria-label="Add new trading account"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-[var(--bg-elevated)] transition ml-1"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>

          {onSyncHyperPropHistory &&
            accounts.some(
              (a) => (a.platform || '').toLowerCase() === 'hyperprop'
            ) && (
              <button
                type="button"
                disabled={Boolean(syncingHyperPropAccount)}
                onClick={() => {
                  const hpNames = accounts
                    .filter(
                      (a) => (a.platform || '').toLowerCase() === 'hyperprop'
                    )
                    .map((a) => a.name);
                  void onSyncHyperPropHistory(hpNames);
                }}
                title="Pull historical trades from HyperProp API for all HyperProp accounts"
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-violet-500/15 hover:bg-violet-500/25 border border-violet-500/35 text-violet-200 text-[11px] font-medium transition ml-1 disabled:opacity-50 whitespace-nowrap"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${
                    syncingHyperPropAccount === 'ALL' ? 'animate-spin' : ''
                  }`}
                />
                <span>
                  {syncingHyperPropAccount
                    ? 'Syncing HyperProp...'
                    : 'Sync HyperProp History'}
                </span>
              </button>
            )}
        </div>

        {/* Quiet Portfolio Summary (Overall Net PnL incl. Hidden + Cash Out — No Total DD Cushion) */}
        <div className="hidden lg:flex items-center gap-4 text-xs font-mono tabular-nums text-slate-400 py-2">
          <span>
            Overall Net P&amp;L:{' '}
            <strong
              className={
                overallTotals.totalNetPnl >= 0 ? 'text-teal-400' : 'text-rose-400'
              }
            >
              {formatCurrency(overallTotals.totalNetPnl)}
            </strong>
          </span>
          <span aria-hidden="true" className="text-slate-700">
            ·
          </span>
          <span>
            Cash Out:{' '}
            <strong className="text-teal-400">
              {formatCurrency(overallTotals.combinedCashOuts)}
            </strong>
          </span>
          {totalGrossSpends > 0 && (
            <>
              <span aria-hidden="true" className="text-slate-700">
                ·
              </span>
              <span>
                Spends Left:{' '}
                <strong className="text-slate-200">
                  {formatCurrency(overallTotals.spendsLeft)}
                </strong>
              </span>
            </>
          )}
        </div>
      </div>

      {/* FILTER & ACTION TOOLBAR (Matches Reference Screenshot) */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <select
              aria-label="Filter by account status"
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(e.target.value as 'ALL' | AccountStatus)
              }
              className="appearance-none bg-[var(--bg-card)] border border-[var(--border-card)] hover:border-[var(--border-card-hover)] rounded-lg pl-3 pr-8 py-1.5 text-xs font-medium text-slate-200 focus:outline-none cursor-pointer"
            >
              <option value="ALL">All Statuses</option>
              {ACCOUNT_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st === 'Breached' ? 'Failed / Breached' : st}
                </option>
              ))}
            </select>
            <ChevronDown className="w-3.5 h-3.5 text-slate-500 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
          </div>

          <span className="text-xs text-slate-400 font-mono tabular-nums">
            {displayedAccounts.length}{' '}
            {displayedAccounts.length === 1 ? 'account' : 'accounts'}
          </span>

          {viewTab === 'funded' && (
            <span className="text-[11px] text-slate-500 hidden sm:inline">
              Sim Funded / PA, Live Funded &amp; Cash Out accounts
            </span>
          )}
          {viewTab === 'passed' && (
            <span className="text-[11px] text-slate-500 hidden sm:inline">
              Completed evaluations marked as Passed
            </span>
          )}
          {viewTab === 'hidden' && (
            <span className="text-[11px] text-slate-500 hidden sm:inline">
              Passed, Failed &amp; hidden accounts (trade history stays in overall analytics)
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {/* Grid / List View Switcher */}
          <div className="flex items-center bg-[var(--bg-card)] border border-[var(--border-card)] rounded-lg p-0.5">
            <button
              type="button"
              onClick={() => setLayoutMode('grid')}
              title="Grid view"
              aria-label="Grid view"
              className={`p-1.5 rounded-md transition ${
                layoutMode === 'grid'
                  ? 'bg-[var(--bg-elevated)] text-slate-100'
                  : 'text-slate-500 hover:text-slate-300'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setLayoutMode('list')}
              title="List view"
              aria-label="List view"
              className={`p-1.5 rounded-md transition ${
                layoutMode === 'list'
                  ? 'bg-[var(--bg-elevated)] text-slate-100'
                  : 'text-slate-500 hover:text-slate-300'
              }`}
            >
              <List className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => onOpenWithdrawPayout(null)}
            className="px-3 py-1.5 rounded-lg bg-[var(--bg-card)] hover:bg-[var(--bg-elevated)] border border-[var(--border-card)] text-teal-400 text-xs font-semibold transition whitespace-nowrap"
          >
            Withdraw Payout
          </button>

          <button
            type="button"
            onClick={onOpenNewAccount}
            className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold flex items-center gap-1.5 transition whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add account</span>
          </button>
        </div>
      </div>

      {/* ACCOUNTS DISPLAY: GRID OR LIST */}
      {displayedAccounts.length === 0 ? (
        <div className="glass-card rounded-xl py-16 px-6 text-center">
          <div className="text-sm font-semibold text-slate-200">
            {viewTab === 'funded'
              ? 'No funded accounts yet'
              : viewTab === 'passed'
                ? 'No passed evaluations yet'
                : viewTab === 'favorites'
                  ? 'No favorite accounts yet'
                  : viewTab === 'hidden'
                    ? 'No hidden accounts'
                    : 'No active trading accounts'}
          </div>
          <p className="text-xs text-slate-400 mt-1.5 max-w-md mx-auto">
            {viewTab === 'funded'
              ? 'Accounts with status Funded / Cash Out or phase Sim Funded / Live Funded appear here.'
              : viewTab === 'passed'
                ? 'Mark any evaluation account as Passed to track completed challenges here.'
                : viewTab === 'favorites'
                  ? 'Click the star icon on any account card to pin it to Favorites.'
                  : viewTab === 'hidden'
                    ? 'Passed, Failed/Breached, or manually hidden accounts appear here while keeping all trade history in your analytics.'
                    : hiddenAccounts.length > 0
                      ? `You have ${hiddenAccounts.length} hidden account(s) stored in Hidden. Add a new account or switch tabs to view them.`
                      : 'Add your first prop firm or personal trading account, or import a HyperProp / Tradovate CSV.'}
          </p>
          {viewTab === 'all' && (
            <button
              type="button"
              onClick={onOpenNewAccount}
              className="mt-4 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition"
            >
              + Add account
            </button>
          )}
        </div>
      ) : layoutMode === 'grid' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {displayedAccounts.map((acc) => renderAccountCard(acc))}
        </div>
      ) : (
        /* High-Density List View */
        <div className="glass-card rounded-xl overflow-hidden">
          <table className="w-full table-fixed text-left text-xs tabular-nums">
            <colgroup>
              <col className="w-[21%]" />
              <col className="w-[14%]" />
              <col className="w-[9%]" />
              <col className="w-[10%]" />
              <col className="w-[11%]" />
              <col className="w-[11%]" />
              <col className="w-[11%]" />
              <col className="w-[13%]" />
            </colgroup>
            <thead>
              <tr className="text-[11px] font-medium text-slate-400 border-b border-[var(--border-card)]">
                <th className="py-2.5 px-3 truncate">Account</th>
                <th className="py-2.5 px-2 truncate">Firm / Platform</th>
                <th className="py-2.5 px-2 truncate">Status</th>
                <th className="py-2.5 px-2 text-right truncate">Day P&amp;L</th>
                <th className="py-2.5 px-2 text-right truncate">Balance</th>
                <th className="py-2.5 px-2 text-right truncate">Net P&amp;L</th>
                <th className="py-2.5 px-2 text-right truncate">Max Loss Left</th>
                <th className="py-2.5 px-3 text-right truncate">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-card)]">
              {displayedAccounts.map((acc) => {
                const telemetry = accountTelemetryMap[acc.id];
                const st = telemetry.stats;
                const visual = getStatusVisual(acc.status);
                const isFav = isAccountFavorite(acc.id);
                const isHidden = isAccountHidden(acc);
                const platformLabel = acc.platform || 'Tradovate';

                return (
                  <tr
                    key={acc.id}
                    onClick={() => onInspectAccount(acc)}
                    className="hover:bg-[var(--bg-elevated)]/70 cursor-pointer transition"
                  >
                    <td className="py-2.5 px-3 truncate">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="font-semibold text-slate-100 truncate">
                          {acc.name}
                        </span>
                        {telemetry.anomaly.hasAnomaly && (
                          <span
                            title={telemetry.anomaly.summaryLabel}
                            className={`shrink-0 ${
                              telemetry.anomaly.severity === 'critical'
                                ? 'text-rose-400'
                                : 'text-amber-400'
                            }`}
                          >
                            <AlertTriangle className="w-3.5 h-3.5" />
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] text-slate-500 truncate">
                        {acc.phase} · {st.accTradesCount} trades
                      </div>
                    </td>
                    <td className="py-2.5 px-2 truncate">
                      <div className="text-slate-200 truncate">{acc.firm}</div>
                      <div className="text-[10px] text-slate-500 truncate">
                        {platformLabel}
                      </div>
                    </td>
                    <td className="py-2.5 px-2 truncate">
                      <span
                        className={`px-2 py-0.5 rounded border text-[10px] font-semibold ${visual.ribbonBg}`}
                      >
                        {visual.label}
                      </span>
                    </td>
                    <td
                      className={`py-2.5 px-2 text-right font-mono font-semibold truncate ${
                        telemetry.dayPnl > 0
                          ? 'text-teal-400'
                          : telemetry.dayPnl < 0
                            ? 'text-rose-400'
                            : 'text-slate-300'
                      }`}
                    >
                      {formatCurrency(telemetry.dayPnl)}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono font-semibold text-slate-100 truncate">
                      {formatCurrency(st.currentBalance)}
                    </td>
                    <td
                      className={`py-2.5 px-2 text-right font-mono font-semibold truncate ${
                        st.totalPnl >= 0 ? 'text-teal-400' : 'text-rose-400'
                      }`}
                    >
                      {formatCurrency(st.totalPnl)}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono text-slate-300 truncate">
                      {formatWholeCurrency(st.ddRemaining)}
                    </td>
                    <td
                      className="py-2.5 px-3 text-right"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="inline-flex items-center justify-end gap-1">
                        <label
                          title={`Upload ${platformLabel} CSV`}
                          className="p-1.5 rounded text-slate-400 hover:text-slate-100 hover:bg-[var(--bg-elevated)] cursor-pointer transition"
                        >
                          <Upload className="w-3.5 h-3.5" />
                          <input
                            type="file"
                            accept=".csv,.tsv,.txt"
                            className="hidden"
                            onChange={(e) => {
                              if (e.target.files?.[0]) {
                                onImportTradovateForAccount(acc, e.target.files[0]);
                                e.target.value = '';
                              }
                            }}
                          />
                        </label>
                        <button
                          type="button"
                          onClick={() => setClearDataTarget(acc)}
                          className={`p-1.5 rounded transition ${
                            telemetry.anomaly.hasAnomaly
                              ? telemetry.anomaly.severity === 'critical'
                                ? 'text-rose-400 hover:bg-rose-500/15'
                                : 'text-amber-400 hover:bg-amber-500/15'
                              : 'text-slate-400 hover:text-amber-300 hover:bg-[var(--bg-elevated)]'
                          }`}
                          title={
                            telemetry.anomaly.hasAnomaly
                              ? `Clear Account Data (${telemetry.anomaly.summaryLabel})`
                              : 'Clear Account Data'
                          }
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleFavorite(acc.id)}
                          className={`p-1.5 rounded transition ${
                            isFav
                              ? 'text-amber-400'
                              : 'text-slate-400 hover:text-slate-100'
                          }`}
                          title={isFav ? 'Unfavorite' : 'Favorite'}
                        >
                          <Star
                            className={`w-3.5 h-3.5 ${isFav ? 'fill-amber-400' : ''}`}
                          />
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleHidden(acc)}
                          className="p-1.5 rounded text-slate-400 hover:text-slate-100 transition"
                          title={isHidden ? 'Unhide' : 'Hide'}
                        >
                          {isHidden ? (
                            <Eye className="w-3.5 h-3.5" />
                          ) : (
                            <EyeOff className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => onEditAccount(acc)}
                          className="px-2 py-1 rounded text-[11px] text-slate-300 hover:text-white hover:bg-[var(--bg-elevated)] transition"
                        >
                          Edit
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* COLLAPSIBLE ROUND-TURN INSTRUMENT FEE SCHEDULE (Preserves existing feature cleanly) */}
      <section className="glass-card rounded-xl overflow-hidden">
        <button
          type="button"
          onClick={() => setShowFeeSchedule((v) => !v)}
          className="w-full px-5 py-3 flex items-center justify-between text-xs font-medium text-slate-400 hover:text-slate-200 transition"
        >
          <span>
            Round-Turn Instrument Fee Schedule ({Object.keys(feeSchedule).length}{' '}
            instruments)
          </span>
          {showFeeSchedule ? (
            <ChevronUp className="w-4 h-4" />
          ) : (
            <ChevronDown className="w-4 h-4" />
          )}
        </button>

        {showFeeSchedule && (
          <div className="px-5 pb-5 pt-3 border-t border-[var(--border-card)] font-mono text-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-slate-400 text-[11px] font-sans">
                Automatically deducts round-turn commissions per contract when
                logging or importing trades.
              </p>
              <form onSubmit={handleAddFee} className="flex items-center gap-2">
                <input
                  type="text"
                  placeholder="Symbol (e.g. MGC)"
                  value={newInst}
                  onChange={(e) => setNewInst(e.target.value)}
                  className="bg-[var(--bg-elevated)] border border-[var(--border-card)] rounded-lg px-2.5 py-1.5 text-slate-100 w-32 focus:outline-none focus:border-blue-500"
                />
                <input
                  type="number"
                  step="0.01"
                  placeholder="Fee/Qty ($)"
                  value={newFee}
                  onChange={(e) => setNewFee(e.target.value)}
                  className="bg-[var(--bg-elevated)] border border-[var(--border-card)] rounded-lg px-2.5 py-1.5 text-slate-100 w-28 focus:outline-none focus:border-blue-500"
                />
                <button
                  type="submit"
                  className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-semibold transition"
                >
                  + Save Fee
                </button>
              </form>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2.5">
              {Object.entries(feeSchedule).map(([inst, fee]) => (
                <div
                  key={inst}
                  className="p-2.5 rounded-lg bg-[var(--bg-canvas)]/70 border border-[var(--border-card)] flex items-center justify-between"
                >
                  <span className="font-bold text-slate-100">{inst}</span>
                  <span className="text-slate-400">${Number(fee).toFixed(2)}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {clearDataTarget && accountTelemetryMap[clearDataTarget.id] && (
        <ClearAccountDataModal
          account={clearDataTarget}
          tradeCount={accountTelemetryMap[clearDataTarget.id].stats.accTradesCount}
          ledgerCount={accountTelemetryMap[clearDataTarget.id].ledgerCount}
          anomaly={accountTelemetryMap[clearDataTarget.id].anomaly}
          onClose={() => setClearDataTarget(null)}
          onConfirm={(options) => {
            onClearAccountData(clearDataTarget, options);
            setClearDataTarget(null);
          }}
        />
      )}
    </div>
  );
}
