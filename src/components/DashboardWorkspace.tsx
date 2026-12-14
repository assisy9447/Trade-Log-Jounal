import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Download,
  FileText,
  Info,
  SlidersHorizontal,
} from 'lucide-react';
import { TRADING_SESSIONS } from '../constants';
import {
  DashboardLayoutConfig,
  DashboardSectionId,
  JournalReview,
  Metrics,
  PropAccount,
  SummaryRow,
  Trade,
} from '../types';
import {
  formatCurrency,
  formatDuration,
  getAccountLiveStats,
} from '../utils/analytics';
import { DEFAULT_DASHBOARD_LAYOUT } from '../utils/themeEngine';
import { AccountSelectorDropdown } from './AccountSelectorDropdown';
import { CalendarDayModal, CalendarModalSelection } from './CalendarDayModal';
import { SummaryTable } from './CommonUI';
import { AccountViewPrefs } from './PropFirmsWorkspace';

interface DashboardFilters {
  startDate: string;
  endDate: string;
  account: string;
  instrument: string;
  session: string;
  tag: string;
}

interface DashboardWorkspaceProps {
  trades: Trade[];
  filteredTrades: Trade[];
  accounts: PropAccount[];
  reviews: JournalReview[];
  metrics: Metrics;
  filters: DashboardFilters;
  setFilters: React.Dispatch<React.SetStateAction<DashboardFilters>>;
  uniqueAccounts: string[];
  selectedAccounts?: string[];
  onChangeSelectedAccounts?: (next: string[]) => void;
  accountViewPrefs?: AccountViewPrefs;
  showHiddenAccounts: boolean;
  onToggleShowHiddenAccounts: () => void;
  showEndedAccounts?: boolean;
  onToggleShowEndedAccounts?: () => void;
  hiddenAccountCount: number;
  hiddenAccountNameSet: Set<string>;
  uniqueInstruments: string[];
  strategyTags: string[];
  activeExtraFilterCount: number;
  hasAnyActiveFilter: boolean;
  onClearFilters: () => void;
  chartMode: '$' | 'R';
  setChartMode: (mode: '$' | 'R') => void;
  compactTables: boolean;
  layoutConfig?: DashboardLayoutConfig;
  tagRows: SummaryRow[];
  sessionRows: SummaryRow[];
  onSelectTrade: (tradeId: string) => void;
  onSelectCalendarDay: (dateKey: string) => void;
  onSaveCalendarNote: (
    kind: 'daily' | 'weekly',
    startDate: string,
    endDate: string,
    text: string
  ) => void;
  onNotify?: (msg: string) => void;
  onExportCsv: () => void;
  onOpenJournal: () => void;
  onOpenPropFirms: () => void;
  onInspectAccount: (accountId: string) => void;
  onOpenLogTrade: () => void;
  lockedAccount?: boolean;
}

type TimePreset = '7D' | '30D' | '3M' | 'All' | 'Custom';

const MONTHS_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

const MONTHS_LONG = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

function formatShortDate(isoDate: string): string {
  if (!isoDate || isoDate.length < 10) return '—';
  const [y, m, d] = isoDate.slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  return `${MONTHS_SHORT[m - 1] || ''} ${d}, ${y}`;
}

function formatTradeDateTime(dateIso: string, timeStr: string): string {
  if (!dateIso || dateIso.length < 10) return '—';
  const [, m, d] = dateIso.slice(0, 10).split('-').map(Number);
  const mon = MONTHS_SHORT[(m || 1) - 1] || '';
  const parts = (timeStr || '00:00').split(':').map(Number);
  const h24 = Number.isFinite(parts[0]) ? parts[0] : 0;
  const min = Number.isFinite(parts[1]) ? parts[1] : 0;
  const period = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${mon} ${d}, ${h12}:${String(min).padStart(2, '0')} ${period}`;
}

function formatSignedCurrency(val: number, decimals = 2): string {
  const num = Number(val || 0);
  const sign = num > 0 ? '+' : num < 0 ? '-' : '';
  return `${sign}$${Math.abs(num).toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
}

function formatCompactMoney(val: number): string {
  const num = Number(val || 0);
  const sign = num < 0 ? '-' : '';
  return `${sign}$${Math.abs(Math.round(num)).toLocaleString('en-US')}`;
}

function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const d = new Date(`${isoDate.slice(0, 10)}T12:00:00`);
  d.setDate(d.getDate() + deltaDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Build a smooth Catmull-Rom cubic Bezier SVG path string from points */
function buildSmoothPath(pts: { x: number; y: number }[]): string {
  if (pts.length === 0) return '';
  if (pts.length === 1) return `M ${pts[0].x} ${pts[0].y}`;
  if (pts.length === 2) {
    return `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)} L ${pts[1].x.toFixed(1)} ${pts[1].y.toFixed(1)}`;
  }
  let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];
    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }
  return d;
}

/** Semi-circle split gauge matching the reference screenshot */
function SemiCircleGauge({
  ratio,
  centerText,
  hasData,
}: {
  ratio: number; // 0 to 1 (left teal-emerald share vs right crimson share)
  centerText: string;
  hasData: boolean;
}) {
  const uid = useId().replace(/:/g, '');
  const clamped = Math.max(0, Math.min(1, ratio));
  const r = 64;
  const cx = 84;
  const cy = 78;
  const halfCirc = Math.PI * r;
  const greenLen = halfCirc * clamped;
  const redLen = halfCirc * (1 - clamped);
  const pathD = `M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`;

  return (
    <div className="relative flex items-center justify-center my-2">
      <svg viewBox="0 0 168 92" className="w-44 h-24 overflow-visible">
        <defs>
          <linearGradient id={`g-win-${uid}`} x1="0" y1="1" x2="1" y2="0">
            <stop offset="0%" stopColor="var(--profit-color-dark)" stopOpacity="0.28" />
            <stop offset="65%" stopColor="var(--profit-color)" stopOpacity="0.95" />
            <stop offset="100%" stopColor="var(--profit-color-bright)" stopOpacity="1" />
          </linearGradient>
          <linearGradient id={`g-loss-${uid}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="var(--loss-color)" stopOpacity="1" />
            <stop offset="65%" stopColor="var(--loss-color-dark)" stopOpacity="0.88" />
            <stop offset="100%" stopColor="var(--loss-color-dark)" stopOpacity="0.28" />
          </linearGradient>
        </defs>

        {/* Base neutral arc */}
        <path
          d={pathD}
          fill="none"
          stroke="var(--border-card)"
          strokeWidth="12"
          strokeLinecap="butt"
        />

        {hasData && (
          <>
            {/* Right Crimson Loss Arc */}
            {redLen > 0.5 && (
              <path
                d={pathD}
                fill="none"
                stroke={`url(#g-loss-${uid})`}
                strokeWidth="12"
                strokeDasharray={`${redLen} ${halfCirc}`}
                strokeDashoffset={-greenLen}
              />
            )}
            {/* Left Teal-Emerald Win Arc */}
            {greenLen > 0.5 && (
              <path
                d={pathD}
                fill="none"
                stroke={`url(#g-win-${uid})`}
                strokeWidth="12"
                strokeDasharray={`${greenLen} ${halfCirc}`}
                strokeDashoffset={0}
              />
            )}
          </>
        )}

        <text
          x={cx}
          y={cy - 10}
          textAnchor="middle"
          fill="var(--text-base)"
          fontSize="19"
          fontWeight="700"
          className="font-mono tabular-nums"
        >
          {centerText}
        </text>
      </svg>
    </div>
  );
}

export function DashboardWorkspace({
  trades,
  filteredTrades,
  accounts,
  reviews,
  metrics,
  filters,
  setFilters,
  uniqueAccounts,
  selectedAccounts,
  onChangeSelectedAccounts,
  accountViewPrefs = { favoriteIds: [], hiddenOverrides: {} },
  showHiddenAccounts,
  onToggleShowHiddenAccounts,
  showEndedAccounts = false,
  onToggleShowEndedAccounts,
  hiddenAccountCount: _hiddenAccountCount,
  hiddenAccountNameSet: _hiddenAccountNameSet,
  uniqueInstruments,
  strategyTags,
  activeExtraFilterCount,
  hasAnyActiveFilter,
  onClearFilters,
  chartMode,
  setChartMode,
  compactTables,
  layoutConfig = DEFAULT_DASHBOARD_LAYOUT,
  tagRows,
  sessionRows,
  onSelectTrade,
  onSelectCalendarDay: _onSelectCalendarDay,
  onSaveCalendarNote,
  onNotify,
  onExportCsv,
  onOpenJournal,
  onOpenPropFirms,
  onInspectAccount,
  onOpenLogTrade,
  lockedAccount = false,
}: DashboardWorkspaceProps) {
  const uid = useId().replace(/:/g, '');
  const [showFilterPopover, setShowFilterPopover] = useState(false);
  const filterPopoverRef = useRef<HTMLDivElement | null>(null);
  const [activePreset, setActivePreset] = useState<TimePreset>('All');
  const [calendarModal, setCalendarModal] =
    useState<CalendarModalSelection | null>(null);

  // Table states (Bottom Trades Card)
  const [tableAllAccounts, setTableAllAccounts] = useState(false);
  const [tablePage, setTablePage] = useState(1);
  const [rowsPerPage, setRowsPerPage] = useState<number>(
    layoutConfig.defaultRowsPerPage || 20
  );

  useEffect(() => {
    setRowsPerPage(layoutConfig.defaultRowsPerPage || 20);
  }, [layoutConfig.defaultRowsPerPage]);

  const getSectionOrder = (id: DashboardSectionId): number => {
    const idx = layoutConfig.order.indexOf(id);
    return idx === -1 ? 99 : idx + 1;
  };

  const visibleAnalyticsCount =
    (layoutConfig.showPerformanceScore ? 1 : 0) +
    (layoutConfig.showVolume ? 1 : 0) +
    (layoutConfig.showDrawdown ? 1 : 0);
  const analyticsGridCols =
    visibleAnalyticsCount === 1
      ? 'lg:grid-cols-1'
      : visibleAnalyticsCount === 2
        ? 'lg:grid-cols-2'
        : 'lg:grid-cols-3';
  const [showMoreInsights, setShowMoreInsights] = useState(false);

  // Hover states for charts
  const [eqHoverIdx, setEqHoverIdx] = useState<number | null>(null);
  const [ddHoverIdx, setDdHoverIdx] = useState<number | null>(null);
  const [perfHoverIdx, setPerfHoverIdx] = useState<number | null>(null);
  const [volHoverIdx, setVolHoverIdx] = useState<number | null>(null);

  // Close filter popover on outside click / Esc
  useEffect(() => {
    if (!showFilterPopover) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        filterPopoverRef.current &&
        !filterPopoverRef.current.contains(e.target as Node)
      ) {
        setShowFilterPopover(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowFilterPopover(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [showFilterPopover]);

  // Anchor date for timeframe presets (latest trade date or today)
  const latestTradeDate = useMemo(() => {
    if (trades.length === 0) return new Date().toISOString().slice(0, 10);
    return [...trades].sort((a, b) => b.date.localeCompare(a.date))[0].date;
  }, [trades]);

  const applyTimePreset = (preset: TimePreset) => {
    setActivePreset(preset);
    if (preset === 'All') {
      setFilters((prev) => ({ ...prev, startDate: '', endDate: '' }));
    } else if (preset === '7D') {
      setFilters((prev) => ({
        ...prev,
        startDate: shiftIsoDate(latestTradeDate, -6),
        endDate: latestTradeDate,
      }));
    } else if (preset === '30D') {
      setFilters((prev) => ({
        ...prev,
        startDate: shiftIsoDate(latestTradeDate, -29),
        endDate: latestTradeDate,
      }));
    } else if (preset === '3M') {
      setFilters((prev) => ({
        ...prev,
        startDate: shiftIsoDate(latestTradeDate, -89),
        endDate: latestTradeDate,
      }));
    } else if (preset === 'Custom') {
      setShowFilterPopover(true);
    }
  };

  // Date footer labels across all cards
  const dateRangeBounds = useMemo(() => {
    if (filters.startDate || filters.endDate) {
      return {
        start: filters.startDate || (filteredTrades[0]?.date ?? latestTradeDate),
        end: filters.endDate || latestTradeDate,
      };
    }
    if (filteredTrades.length > 0) {
      const sorted = [...filteredTrades].sort((a, b) => a.date.localeCompare(b.date));
      return {
        start: sorted[0].date,
        end: sorted[sorted.length - 1].date,
      };
    }
    const today = new Date().toISOString().slice(0, 10);
    return {
      start: shiftIsoDate(today, -6),
      end: today,
    };
  }, [filters.startDate, filters.endDate, filteredTrades, latestTradeDate]);

  const startLabel = formatShortDate(dateRangeBounds.start);
  const endLabel = formatShortDate(dateRangeBounds.end);

  // Notes count (trades with notes + saved daily/weekly reviews)
  const notesCount = useMemo(() => {
    const notedTrades = filteredTrades.filter(
      (t) => (t.notes || '').trim().length > 0 || (t.screenshots?.length || 0) > 0
    ).length;
    return notedTrades + reviews.length;
  }, [filteredTrades, reviews]);

  // Daily aggregated map for filteredTrades
  const dailyStats = useMemo(() => {
    const map: Record<
      string,
      { date: string; pnl: number; count: number; contracts: number; hasNotes: boolean }
    > = {};
    filteredTrades.forEach((t) => {
      if (!map[t.date]) {
        map[t.date] = { date: t.date, pnl: 0, count: 0, contracts: 0, hasNotes: false };
      }
      map[t.date].pnl += Number(t.netPnl || 0);
      map[t.date].count += 1;
      map[t.date].contracts += Number(t.qty || 0);
      if ((t.notes || '').trim().length > 0 || (t.screenshots?.length || 0) > 0) {
        map[t.date].hasNotes = true;
      }
    });
    reviews.forEach((r) => {
      if (r.kind === 'daily' && map[r.startDate]) {
        map[r.startDate].hasNotes = true;
      }
    });
    const list = Object.values(map).sort((a, b) => a.date.localeCompare(b.date));
    const winDays = list.filter((d) => d.pnl > 2).length;
    const lossDays = list.filter((d) => d.pnl < -2).length;
    const beDays = list.filter((d) => d.pnl >= -2 && d.pnl <= 2).length;
    const totalDays = list.length;
    const dayWinPct = totalDays > 0 ? (winDays / totalDays) * 100 : 0;
    const avgPerTradingDay = totalDays > 0 ? metrics.netPnl / totalDays : 0;
    const totalContracts = list.reduce((s, d) => s + d.contracts, 0);
    return {
      map,
      list,
      winDays,
      lossDays,
      beDays,
      totalDays,
      dayWinPct,
      avgPerTradingDay,
      totalContracts,
    };
  }, [filteredTrades, reviews, metrics.netPnl]);

  // Calendar Month State
  const defaultCalendarMonth = useMemo(() => {
    if (filteredTrades.length > 0) {
      const latest = [...filteredTrades].sort((a, b) => b.date.localeCompare(a.date))[0].date;
      return latest.slice(0, 7);
    }
    return new Date().toISOString().slice(0, 7);
  }, [filteredTrades]);

  const [calendarMonth, setCalendarMonth] = useState(defaultCalendarMonth);

  useEffect(() => {
    setCalendarMonth(defaultCalendarMonth);
  }, [defaultCalendarMonth]);

  const calendarGrid = useMemo(() => {
    const [year, month] = calendarMonth.split('-').map(Number);
    const firstDow = new Date(year, month - 1, 1).getDay();
    const daysInMonth = new Date(year, month, 0).getDate();
    const todayIso = new Date().toISOString().slice(0, 10);

    type DayCell = {
      inMonth: boolean;
      dayNum: number | null;
      dateKey: string | null;
      isWeekend: boolean;
      isToday: boolean;
      info: { pnl: number; count: number; hasNotes: boolean } | null;
    };

    const flat: DayCell[] = [];
    for (let i = 0; i < firstDow; i++) {
      flat.push({
        inMonth: false,
        dayNum: null,
        dateKey: null,
        isWeekend: i === 0 || i === 6,
        isToday: false,
        info: null,
      });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const dateKey = `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const dow = (firstDow + d - 1) % 7;
      const entry = dailyStats.map[dateKey];
      flat.push({
        inMonth: true,
        dayNum: d,
        dateKey,
        isWeekend: dow === 0 || dow === 6,
        isToday: dateKey === todayIso,
        info: entry
          ? { pnl: entry.pnl, count: entry.count, hasNotes: entry.hasNotes }
          : null,
      });
    }
    while (flat.length % 7 !== 0 || flat.length < 35) {
      const idx = flat.length % 7;
      flat.push({
        inMonth: false,
        dayNum: null,
        dateKey: null,
        isWeekend: idx === 0 || idx === 6,
        isToday: false,
        info: null,
      });
    }
    // Keep 6 rows max (or 5 rows if fits cleanly — reference screenshot has 6 rows)
    while (flat.length < 42) {
      const idx = flat.length % 7;
      flat.push({
        inMonth: false,
        dayNum: null,
        dateKey: null,
        isWeekend: idx === 0 || idx === 6,
        isToday: false,
        info: null,
      });
    }

    const weeks: {
      days: DayCell[];
      weekPnl: number;
      weekTrades: number;
      startDate: string | null;
      endDate: string | null;
      weekNumber: number;
      hasNotes: boolean;
    }[] = [];

    let monthPnl = 0;
    let monthWinningDays = 0;
    let monthLosingDays = 0;
    let monthTradingDays = 0;
    let monthTrades = 0;
    let validWeekNum = 0;

    for (let w = 0; w < flat.length; w += 7) {
      const slice = flat.slice(w, w + 7);
      let weekPnl = 0;
      let weekTrades = 0;
      let startDate: string | null = null;
      let endDate: string | null = null;
      slice.forEach((cell) => {
        if (cell.inMonth && cell.dateKey) {
          if (!startDate) startDate = cell.dateKey;
          endDate = cell.dateKey;
        }
        if (cell.inMonth && cell.info) {
          weekPnl += cell.info.pnl;
          weekTrades += cell.info.count;
          monthPnl += cell.info.pnl;
          monthTrades += cell.info.count;
          monthTradingDays += 1;
          if (cell.info.pnl > 2) monthWinningDays += 1;
          else if (cell.info.pnl < -2) monthLosingDays += 1;
        }
      });
      if (startDate) validWeekNum += 1;
      const hasNotes = Boolean(
        startDate &&
          endDate &&
          reviews.some(
            (r) =>
              r.kind === 'weekly' &&
              r.startDate <= (endDate as string) &&
              (r.endDate || r.startDate) >= (startDate as string) &&
              (r.blocks || []).some((b) => (b.content || '').trim().length > 0)
          )
      );
      weeks.push({
        days: slice,
        weekPnl,
        weekTrades,
        startDate,
        endDate,
        weekNumber: validWeekNum,
        hasNotes,
      });
    }

    return {
      year,
      month,
      monthLabel: `${MONTHS_LONG[month - 1] || ''} ${year}`,
      weeks,
      monthPnl,
      monthWinningDays,
      monthLosingDays,
      monthTradingDays,
      monthTrades,
    };
  }, [calendarMonth, dailyStats.map, reviews]);

  const shiftCalendarMonth = (delta: number) => {
    const d = new Date(calendarGrid.year, calendarGrid.month - 1 + delta, 1);
    setCalendarMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  };

  // Selected Account Plan Metrics for Evaluation Card
  const effectiveSelectedAccounts = useMemo(
    () =>
      selectedAccounts !== undefined
        ? selectedAccounts
        : filters.account !== 'ALL'
          ? [filters.account]
          : [],
    [selectedAccounts, filters.account]
  );

  const evaluationAccountPlan = useMemo(() => {
    const selectedAcc =
      effectiveSelectedAccounts.length === 1
        ? accounts.find((a) => a.name === effectiveSelectedAccounts[0]) || null
        : null;

    if (selectedAcc) {
      const stats = getAccountLiveStats(selectedAcc, trades);
      const latestDayPnl =
        dailyStats.list.length > 0
          ? dailyStats.list[dailyStats.list.length - 1].pnl
          : 0;
      const dailyLimit = Number(selectedAcc.dailyLossLimit || 0);
      const dailyLossLeft =
        dailyLimit > 0
          ? Math.max(0, dailyLimit + Math.min(0, latestDayPnl))
          : null;
      return {
        label: selectedAcc.name,
        dailyLossLeft,
        maxLossLeft: stats.ddRemaining,
        accountId: selectedAcc.id,
      };
    }

    if (effectiveSelectedAccounts.length > 1) {
      const nameSet = new Set(effectiveSelectedAccounts);
      const matched = accounts.filter((a) => nameSet.has(a.name));
      if (matched.length > 0) {
        const totalDaily = matched.reduce(
          (s, a) => s + Number(a.dailyLossLimit || 0),
          0
        );
        const totalMaxLeft = matched.reduce(
          (s, a) => s + getAccountLiveStats(a, trades).ddRemaining,
          0
        );
        return {
          label: `${matched.length} Selected`,
          dailyLossLeft: totalDaily > 0 ? totalDaily : null,
          maxLossLeft: totalMaxLeft,
          accountId: null,
        };
      }
    }

    const activeAccounts = accounts.filter(
      (a) => a.status !== 'Breached' && a.status !== 'Passed'
    );
    if (activeAccounts.length > 0) {
      const totalDaily = activeAccounts.reduce(
        (s, a) => s + Number(a.dailyLossLimit || 0),
        0
      );
      const totalMaxLeft = activeAccounts.reduce(
        (s, a) => s + getAccountLiveStats(a, trades).ddRemaining,
        0
      );
      return {
        label: `${activeAccounts.length} Active`,
        dailyLossLeft: totalDaily > 0 ? totalDaily : null,
        maxLossLeft: totalMaxLeft,
        accountId: null,
      };
    }

    return {
      label: null,
      dailyLossLeft: null,
      maxLossLeft: null,
      accountId: null,
    };
  }, [filters.account, accounts, trades, dailyStats.list]);

  // Last 5 Trades (chronological oldest -> newest so rightmost is latest)
  const last5Trades = useMemo(() => {
    return [...filteredTrades]
      .sort(
        (a, b) =>
          a.date.localeCompare(b.date) || a.entryTime.localeCompare(b.entryTime)
      )
      .slice(-5);
  }, [filteredTrades]);

  // Equity & Drawdown Series (relative to 0 for clean visual parity with reference)
  const equitySeries = useMemo(() => {
    const baseEq = metrics.equityCurve[0]?.equity ?? 0;
    return metrics.equityCurve.map((pt) => ({
      label: pt.label,
      relEquity: +(pt.equity - baseEq).toFixed(2),
      cumR: pt.cumR,
      drawdown: pt.drawdown,
    }));
  }, [metrics.equityCurve]);

  // Performance Score (Real mathematical composite 0-100 from Win%, Profit Factor, Win/Loss Ratio)
  const performanceScore = useMemo(() => {
    if (metrics.totalTrades === 0) {
      return { total: 0, winPct: 0, pfScore: 0, wlScore: 0 };
    }
    const winPct = Math.max(0, Math.min(100, metrics.winRate));
    const pfCapped = Math.min(3, Math.max(0, metrics.profitFactor));
    const pfScore = (pfCapped / 3) * 100;
    const wlCapped = Math.min(3, Math.max(0, metrics.winLossRatio));
    const wlScore = (wlCapped / 3) * 100;
    const total = Math.round((winPct + pfScore + wlScore) / 3);
    return { total, winPct, pfScore, wlScore };
  }, [metrics.totalTrades, metrics.winRate, metrics.profitFactor, metrics.winLossRatio]);

  // Bottom Trades Table Data & Pagination
  const tableTrades = useMemo(() => {
    const source = tableAllAccounts
      ? trades.filter((t) => {
          if (filters.startDate && t.date < filters.startDate) return false;
          if (filters.endDate && t.date > filters.endDate) return false;
          if (filters.instrument !== 'ALL' && t.instrument !== filters.instrument)
            return false;
          if (
            filters.session !== 'ALL' &&
            (t.session || 'NY AM') !== filters.session
          )
            return false;
          if (
            filters.tag !== 'ALL' &&
            !(Array.isArray(t.tags) && t.tags.includes(filters.tag))
          )
            return false;
          return true;
        })
      : filteredTrades;

    return [...source].sort(
      (a, b) =>
        b.date.localeCompare(a.date) || b.entryTime.localeCompare(a.entryTime)
    );
  }, [tableAllAccounts, trades, filteredTrades, filters]);

  const totalPages = Math.max(1, Math.ceil(tableTrades.length / rowsPerPage));
  const safePage = Math.min(tablePage, totalPages);

  useEffect(() => {
    setTablePage(1);
  }, [filters, tableAllAccounts, rowsPerPage]);

  const pagedTrades = useMemo(() => {
    const start = (safePage - 1) * rowsPerPage;
    return tableTrades.slice(start, start + rowsPerPage);
  }, [tableTrades, safePage, rowsPerPage]);

  // Equity Curve SVG Geometry
  const eqChartGeom = useMemo(() => {
    const W = 720;
    const H = 175;
    const padX = 12;
    const padY = 18;
    const vals = equitySeries.map((p) => (chartMode === '$' ? p.relEquity : p.cumR));
    const minV = Math.min(0, ...vals);
    const maxV = Math.max(0, ...vals);
    const span = Math.max(1, maxV - minV);
    const toX = (i: number) =>
      equitySeries.length <= 1
        ? padX
        : padX + (i / (equitySeries.length - 1)) * (W - padX * 2);
    const toY = (v: number) => padY + ((maxV - v) / span) * (H - padY * 2);
    const pts = vals.map((v, i) => ({ x: toX(i), y: toY(v) }));
    const zeroY = toY(0);
    const linePath = buildSmoothPath(pts);
    const areaPath =
      pts.length >= 2
        ? `${linePath} L ${pts[pts.length - 1].x.toFixed(1)} ${zeroY.toFixed(1)} L ${pts[0].x.toFixed(1)} ${zeroY.toFixed(1)} Z`
        : '';
    const lastVal = vals[vals.length - 1] ?? 0;
    const isPositive = lastVal >= 0;
    return { W, H, pts, zeroY, linePath, areaPath, isPositive, lastVal };
  }, [equitySeries, chartMode]);

  // Drawdown Curve SVG Geometry
  const ddChartGeom = useMemo(() => {
    const W = 380;
    const H = 160;
    const padX = 10;
    const padY = 16;
    const vals = equitySeries.map((p) => Number(p.drawdown || 0)); // <= 0
    const minDD = Math.min(-1, ...vals);
    const span = Math.max(1, Math.abs(minDD));
    const toX = (i: number) =>
      equitySeries.length <= 1
        ? padX
        : padX + (i / (equitySeries.length - 1)) * (W - padX * 2);
    const toY = (v: number) => padY + (Math.abs(v) / span) * (H - padY * 2);
    const pts = vals.map((v, i) => ({ x: toX(i), y: toY(v) }));
    const topY = padY;
    const linePath = buildSmoothPath(pts);
    const areaPath =
      pts.length >= 2
        ? `${linePath} L ${pts[pts.length - 1].x.toFixed(1)} ${topY.toFixed(1)} L ${pts[0].x.toFixed(1)} ${topY.toFixed(1)} Z`
        : '';
    return { W, H, pts, topY, linePath, areaPath };
  }, [equitySeries]);

  // Radar Triangle SVG Geometry
  const radarGeom = useMemo(() => {
    const cx = 110;
    const cy = 96;
    const maxR = 60;
    // Top (-90deg), Bottom-Right (30deg), Bottom-Left (150deg)
    const angles = [-Math.PI / 2, Math.PI / 6, (5 * Math.PI) / 6];
    const vertex = (angleIdx: number, pct: number) => {
      const r = maxR * (Math.max(8, Math.min(100, pct)) / 100);
      return {
        x: cx + r * Math.cos(angles[angleIdx]),
        y: cy + r * Math.sin(angles[angleIdx]),
      };
    };
    const rings = [25, 50, 75, 100].map((pct) =>
      angles
        .map((_, idx) => {
          const r = maxR * (pct / 100);
          return `${(cx + r * Math.cos(angles[idx])).toFixed(1)},${(cy + r * Math.sin(angles[idx])).toFixed(1)}`;
        })
        .join(' ')
    );
    const dataPts = [
      vertex(0, performanceScore.wlScore),
      vertex(1, performanceScore.winPct),
      vertex(2, performanceScore.pfScore),
    ];
    const dataPoly = dataPts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
    const axes = angles.map((a) => ({
      x: cx + maxR * Math.cos(a),
      y: cy + maxR * Math.sin(a),
    }));
    return { cx, cy, rings, dataPts, dataPoly, axes };
  }, [performanceScore]);

  // Daily Bar Chart Data (Performance & Volume) — keep up to 14 most recent days for clean readability
  const barDays = useMemo(() => dailyStats.list.slice(-14), [dailyStats.list]);
  const maxAbsDailyPnl = useMemo(
    () => Math.max(1, ...barDays.map((d) => Math.abs(d.pnl))),
    [barDays]
  );
  const maxDailyContracts = useMemo(
    () => Math.max(1, ...barDays.map((d) => d.contracts)),
    [barDays]
  );

  // Selected Account Display Label
  const selectedAccountObj = useMemo(
    () => accounts.find((a) => a.name === filters.account) || null,
    [accounts, filters.account]
  );

  // Ratios for gauges
  const winGaugeRatio =
    metrics.wins + metrics.losses > 0
      ? metrics.wins / (metrics.wins + metrics.losses)
      : 0;
  const dayWinGaugeRatio =
    dailyStats.winDays + dailyStats.lossDays > 0
      ? dailyStats.winDays / (dailyStats.winDays + dailyStats.lossDays)
      : 0;
  const pfGaugeRatio =
    metrics.grossWin + metrics.grossLoss > 0
      ? metrics.grossWin / (metrics.grossWin + metrics.grossLoss)
      : 0;
  const maxAvgWL = Math.max(1, metrics.avgWin, metrics.avgLoss);
  const winBarPct = metrics.avgWin > 0 ? Math.max(6, (metrics.avgWin / maxAvgWL) * 100) : 0;
  const lossBarPct = metrics.avgLoss > 0 ? Math.max(6, (metrics.avgLoss / maxAvgWL) * 100) : 0;

  return (
    <div className="flex flex-col gap-4">
      {/* TOP CONTROL BAR: Account Selector + Timeframe Presets | Filters + Notes */}
      <div className="flex flex-wrap items-center justify-between gap-3" style={{ order: 0 }}>
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Account Switcher (hidden when locked to a single account) */}
          {!lockedAccount && (
            <AccountSelectorDropdown
              accounts={accounts}
              uniqueAccounts={uniqueAccounts}
              selectedAccounts={effectiveSelectedAccounts}
              onChangeSelectedAccounts={(next) => {
                if (onChangeSelectedAccounts) {
                  onChangeSelectedAccounts(next);
                } else {
                  setFilters((prev) => ({
                    ...prev,
                    account: next.length === 1 ? next[0] : 'ALL',
                  }));
                }
              }}
              accountViewPrefs={accountViewPrefs}
              showHiddenAccounts={showHiddenAccounts}
              onToggleShowHiddenAccounts={onToggleShowHiddenAccounts}
              showEndedAccounts={showEndedAccounts}
              onToggleShowEndedAccounts={() => onToggleShowEndedAccounts?.()}
              onOpenTradingAccounts={onOpenPropFirms}
              ariaLabel="Switch Account"
            />
          )}

          {/* Timeframe Segmented Selector */}
          <div className="flex items-center bg-[var(--bg-card)] border border-[var(--border-card)] rounded-lg p-0.5">
            {(['7D', '30D', '3M', 'All', 'Custom'] as TimePreset[]).map((preset) => {
              const isActive = activePreset === preset;
              return (
                <button
                  key={preset}
                  type="button"
                  onClick={() => applyTimePreset(preset)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium transition whitespace-nowrap ${
                    isActive
                      ? 'bg-[var(--bg-elevated)] text-slate-100'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {preset}
                </button>
              );
            })}
          </div>

          {hasAnyActiveFilter && (
            <button
              type="button"
              onClick={() => {
                setActivePreset('All');
                onClearFilters();
              }}
              className="text-xs text-slate-400 hover:text-teal-400 transition whitespace-nowrap"
            >
              Reset
            </button>
          )}
        </div>

        {/* Right Controls: Filters Popover + Notes Jump */}
        <div className="flex items-center gap-3 relative" ref={filterPopoverRef}>
          <button
            type="button"
            onClick={() => setShowFilterPopover((v) => !v)}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 transition whitespace-nowrap ${
              showFilterPopover || activeExtraFilterCount > 0
                ? 'bg-[var(--bg-elevated)] text-slate-100 border border-[var(--border-card-hover)]'
                : 'text-slate-400 hover:text-slate-100 border border-transparent'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>
              Filters{activeExtraFilterCount > 0 ? ` (${activeExtraFilterCount})` : ''}
            </span>
          </button>

          <button
            type="button"
            onClick={onOpenJournal}
            className="px-2 py-1.5 rounded-lg text-xs font-medium text-slate-300 hover:text-white transition whitespace-nowrap flex items-center gap-1.5"
          >
            <span>Notes</span>
            <span className="text-slate-500">·</span>
            <span className="font-mono tabular-nums text-slate-200">{notesCount}</span>
          </button>

          {showFilterPopover && (
            <div className="absolute right-0 top-full mt-2 z-40 w-80 glass-card rounded-xl p-4 shadow-2xl space-y-3 font-mono text-xs">
              <div className="flex items-center justify-between pb-2 border-b border-slate-800">
                <span className="text-[11px] font-sans font-semibold text-slate-200">
                  Dashboard Filters
                </span>
                {hasAnyActiveFilter && (
                  <button
                    type="button"
                    onClick={() => {
                      setActivePreset('All');
                      onClearFilters();
                    }}
                    className="text-[11px] text-teal-400 hover:underline"
                  >
                    Clear All
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">
                    Start Date
                  </label>
                  <input
                    type="date"
                    value={filters.startDate}
                    onChange={(e) => {
                      setActivePreset('Custom');
                      setFilters((prev) => ({ ...prev, startDate: e.target.value }));
                    }}
                    className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2 py-1.5 text-slate-200 focus:outline-none focus:border-teal-500"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">
                    End Date
                  </label>
                  <input
                    type="date"
                    value={filters.endDate}
                    onChange={(e) => {
                      setActivePreset('Custom');
                      setFilters((prev) => ({ ...prev, endDate: e.target.value }));
                    }}
                    className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2 py-1.5 text-slate-200 focus:outline-none focus:border-teal-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[10px] text-slate-400 mb-1">
                  Instrument
                </label>
                <select
                  value={filters.instrument}
                  onChange={(e) =>
                    setFilters((prev) => ({ ...prev, instrument: e.target.value }))
                  }
                  className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-slate-200 focus:outline-none focus:border-teal-500"
                >
                  <option value="ALL">All Symbols</option>
                  {uniqueInstruments.map((inst) => (
                    <option key={inst} value={inst}>
                      {inst}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">
                    Session
                  </label>
                  <select
                    value={filters.session}
                    onChange={(e) =>
                      setFilters((prev) => ({ ...prev, session: e.target.value }))
                    }
                    className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2 py-1.5 text-slate-200 focus:outline-none focus:border-teal-500"
                  >
                    <option value="ALL">All Sessions</option>
                    {TRADING_SESSIONS.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">
                    Strategy Tag
                  </label>
                  <select
                    value={filters.tag}
                    onChange={(e) =>
                      setFilters((prev) => ({ ...prev, tag: e.target.value }))
                    }
                    className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2 py-1.5 text-slate-200 focus:outline-none focus:border-teal-500"
                  >
                    <option value="ALL">All Tags</option>
                    {strategyTags.map((tg) => (
                      <option key={tg} value={tg}>
                        #{tg}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ROW 1: 4-COLUMN GAUGE & AVG WIN/LOSS STRIP */}
      {layoutConfig.showGauges && (
      <div
        className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4"
        style={{ order: getSectionOrder('gauges') }}
      >
        {/* Card 1: Wins */}
        <div className="glass-card rounded-xl p-5 flex flex-col justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-100 mb-3">Wins</h2>
            <div className="text-xs text-slate-500">Trades</div>
            <div className="text-xl font-bold text-slate-100 font-mono tabular-nums mt-0.5">
              {metrics.totalTrades}
            </div>
            <SemiCircleGauge
              ratio={winGaugeRatio}
              centerText={`${Math.round(metrics.winRate)}%`}
              hasData={metrics.totalTrades > 0}
            />
            <div className="space-y-1.5 mt-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-slate-400">
                  <span className="w-1.5 h-1.5 rounded-full bg-teal-400" />
                  Wins
                </span>
                <span className="font-mono tabular-nums flex items-center gap-3">
                  <span className="text-slate-100 font-semibold">{metrics.wins}</span>
                  <span className="text-slate-500 w-9 text-right">
                    {metrics.totalTrades > 0
                      ? `${Math.round((metrics.wins / metrics.totalTrades) * 100)}%`
                      : '0%'}
                  </span>
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-slate-400">
                  <span className="w-1.5 h-1.5 rounded-full bg-slate-600" />
                  Breakeven
                </span>
                <span className="font-mono tabular-nums flex items-center gap-3">
                  <span className="text-slate-100 font-semibold">{metrics.breakeven}</span>
                  <span className="text-slate-500 w-9 text-right">
                    {metrics.totalTrades > 0
                      ? `${Math.round((metrics.breakeven / metrics.totalTrades) * 100)}%`
                      : '0%'}
                  </span>
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-slate-400">
                  <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                  Losses
                </span>
                <span className="font-mono tabular-nums flex items-center gap-3">
                  <span className="text-slate-100 font-semibold">{metrics.losses}</span>
                  <span className="text-slate-500 w-9 text-right">
                    {metrics.totalTrades > 0
                      ? `${Math.round((metrics.losses / metrics.totalTrades) * 100)}%`
                      : '0%'}
                  </span>
                </span>
              </div>
            </div>
          </div>
          <div className="pt-3 mt-4 border-t border-[var(--border-card)] flex items-center justify-between text-[11px] text-slate-500">
            <span>{startLabel}</span>
            <span>{endLabel}</span>
          </div>
        </div>

        {/* Card 2: Day wins */}
        <div className="glass-card rounded-xl p-5 flex flex-col justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-100 mb-3">Day wins</h2>
            <div className="text-xs text-slate-500">Trading days</div>
            <div className="text-xl font-bold text-slate-100 font-mono tabular-nums mt-0.5">
              {dailyStats.totalDays}
            </div>
            <SemiCircleGauge
              ratio={dayWinGaugeRatio}
              centerText={`${Math.round(dailyStats.dayWinPct)}%`}
              hasData={dailyStats.totalDays > 0}
            />
            <div className="space-y-1.5 mt-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-slate-400">
                  <span className="w-1.5 h-1.5 rounded-full bg-teal-400" />
                  Win days
                </span>
                <span className="font-mono tabular-nums flex items-center gap-3">
                  <span className="text-slate-100 font-semibold">{dailyStats.winDays}</span>
                  <span className="text-slate-500 w-9 text-right">
                    {dailyStats.totalDays > 0
                      ? `${Math.round((dailyStats.winDays / dailyStats.totalDays) * 100)}%`
                      : '0%'}
                  </span>
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-slate-400">
                  <span className="w-1.5 h-1.5 rounded-full bg-slate-600" />
                  Breakeven days
                </span>
                <span className="font-mono tabular-nums flex items-center gap-3">
                  <span className="text-slate-100 font-semibold">{dailyStats.beDays}</span>
                  <span className="text-slate-500 w-9 text-right">
                    {dailyStats.totalDays > 0
                      ? `${Math.round((dailyStats.beDays / dailyStats.totalDays) * 100)}%`
                      : '0%'}
                  </span>
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-slate-400">
                  <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                  Loss days
                </span>
                <span className="font-mono tabular-nums flex items-center gap-3">
                  <span className="text-slate-100 font-semibold">{dailyStats.lossDays}</span>
                  <span className="text-slate-500 w-9 text-right">
                    {dailyStats.totalDays > 0
                      ? `${Math.round((dailyStats.lossDays / dailyStats.totalDays) * 100)}%`
                      : '0%'}
                  </span>
                </span>
              </div>
            </div>
          </div>
          <div className="pt-3 mt-4 border-t border-[var(--border-card)] flex items-center justify-between text-[11px] text-slate-500">
            <span>{startLabel}</span>
            <span>{endLabel}</span>
          </div>
        </div>

        {/* Card 3: Profit Factor */}
        <div className="glass-card rounded-xl p-5 flex flex-col justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-100 mb-3">
              Profit Factor
            </h2>
            <div className="text-xs text-slate-500">Factor</div>
            <div className="text-xl font-bold text-slate-100 font-mono tabular-nums mt-0.5">
              {metrics.profitFactor >= 99 ? '∞' : metrics.profitFactor.toFixed(2)}
            </div>
            <SemiCircleGauge
              ratio={pfGaugeRatio}
              centerText={
                metrics.profitFactor >= 99 ? '∞' : metrics.profitFactor.toFixed(2)
              }
              hasData={metrics.grossWin > 0 || metrics.grossLoss > 0}
            />
            <div className="space-y-1.5 mt-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-slate-400">
                  <span className="w-1.5 h-1.5 rounded-full bg-teal-400" />
                  Profits
                </span>
                <span className="font-mono tabular-nums text-slate-100 font-semibold">
                  {formatCompactMoney(metrics.grossWin)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-slate-400">
                  <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                  Losses
                </span>
                <span className="font-mono tabular-nums text-slate-100 font-semibold">
                  {formatCompactMoney(metrics.grossLoss)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-slate-400">
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      metrics.netPnl >= 0 ? 'bg-teal-400' : 'bg-rose-500'
                    }`}
                  />
                  Net
                </span>
                <span className="font-mono tabular-nums text-slate-100 font-semibold">
                  {formatCompactMoney(metrics.netPnl)}
                </span>
              </div>
            </div>
          </div>
          <div className="pt-3 mt-4 border-t border-[var(--border-card)] flex items-center justify-between text-[11px] text-slate-500">
            <span>{startLabel}</span>
            <span>{endLabel}</span>
          </div>
        </div>

        {/* Card 4: Avg Win/Loss */}
        <div className="glass-card rounded-xl p-5 flex flex-col justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-100 mb-3">
              Avg Win/Loss
            </h2>
            <div className="text-xs text-slate-500">Average</div>
            <div
              className={`text-xl font-bold font-mono tabular-nums mt-0.5 ${
                metrics.expectancyDollar >= 0 ? 'text-teal-400' : 'text-rose-400'
              }`}
            >
              {formatCurrency(metrics.expectancyDollar)}
            </div>

            <div className="space-y-4 mt-5">
              <div>
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span className="text-slate-400">Win</span>
                  <span className="font-mono tabular-nums text-teal-400 font-medium">
                    +{formatCurrency(metrics.avgWin)}
                  </span>
                </div>
                <div className="h-7 w-full rounded-md bg-[var(--bg-elevated)] overflow-hidden">
                  <div
                    className="h-full rounded-md bg-gradient-to-r from-teal-400 via-teal-500/80 to-teal-900/20 transition-all duration-300"
                    style={{ width: `${winBarPct}%` }}
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span className="text-slate-400">Loss</span>
                  <span className="font-mono tabular-nums text-rose-400 font-medium">
                    {formatCurrency(-metrics.avgLoss)}
                  </span>
                </div>
                <div className="h-7 w-full rounded-md bg-[var(--bg-elevated)] overflow-hidden">
                  <div
                    className="h-full rounded-md bg-gradient-to-r from-rose-500 via-rose-600/80 to-rose-950/20 transition-all duration-300"
                    style={{ width: `${lossBarPct}%` }}
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-[var(--border-card)] flex items-center justify-between text-xs">
                <span className="text-slate-400">Expectancy / trade</span>
                <span
                  className={`font-mono tabular-nums font-semibold ${
                    metrics.expectancyDollar >= 0 ? 'text-teal-400' : 'text-rose-400'
                  }`}
                >
                  {formatCurrency(metrics.expectancyDollar)}
                </span>
              </div>
            </div>
          </div>

          <div className="pt-3 mt-4 border-t border-[var(--border-card)] flex items-center justify-between text-[11px] text-slate-500">
            <span>{startLabel}</span>
            <span>{endLabel}</span>
          </div>
        </div>
      </div>
      )}

      {/* ROW 2: P&L CALENDAR (8 cols) + EVALUATION PANEL (4 cols) */}
      {(layoutConfig.showCalendar || layoutConfig.showEvaluation) && (
      <div
        className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch"
        style={{ order: getSectionOrder('calendarEval') }}
      >
        {/* P&L Calendar Card */}
        {layoutConfig.showCalendar && (
        <div
          className={`${
            layoutConfig.showEvaluation ? 'xl:col-span-8' : 'xl:col-span-12'
          } glass-card rounded-xl p-5 flex flex-col justify-between`}
        >
          <div>
            <div className="flex flex-wrap items-start justify-between gap-2 mb-4">
              <div>
                <h2 className="text-sm font-semibold text-slate-100">
                  P&amp;L Calendar
                </h2>
                <div className="text-xs text-slate-500 mt-1">Total</div>
                <div
                  className={`text-xl font-bold font-mono tabular-nums ${
                    calendarGrid.monthPnl >= 0 ? 'text-teal-400' : 'text-rose-400'
                  }`}
                >
                  {formatCurrency(calendarGrid.monthPnl)}
                </div>
              </div>
              <div className="flex items-center gap-3 text-xs font-mono tabular-nums pt-4">
                <span className="text-slate-400">
                  Winning:{' '}
                  <span className="text-teal-400 font-semibold">
                    {calendarGrid.monthWinningDays}
                  </span>
                </span>
                <span className="text-slate-400">
                  Losing:{' '}
                  <span className="text-rose-400 font-semibold">
                    {calendarGrid.monthLosingDays}
                  </span>
                </span>
              </div>
            </div>

            {/* Day Headers (8 columns: Sun-Sat + Week) */}
            <div className="grid grid-cols-8 gap-2 text-center text-[11px] font-medium text-slate-400 mb-2">
              {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Week'].map((d) => (
                <div key={d}>{d}</div>
              ))}
            </div>

            {/* Calendar Weeks Grid */}
            <div className="space-y-2">
              {calendarGrid.weeks.map((week, wIdx) => (
                <div key={wIdx} className="grid grid-cols-8 gap-2">
                  {week.days.map((cell, cIdx) => {
                    if (!cell.inMonth) {
                      return (
                        <div
                          key={cIdx}
                          className="h-[64px] rounded-lg calendar-hatch border border-transparent"
                        />
                      );
                    }
                    const info = cell.info;
                    const isPositive = info ? info.pnl > 2 : false;
                    const isNegative = info ? info.pnl < -2 : false;

                    let tileStyle = cell.isWeekend
                      ? 'calendar-hatch border-transparent text-slate-500'
                      : 'bg-[var(--bg-elevated)]/65 border-transparent text-slate-400 hover:border-[var(--border-card-hover)]';

                    if (info) {
                      if (isPositive) {
                        tileStyle =
                          'bg-teal-950/50 border-teal-500/35 text-teal-300 hover:bg-teal-950/75 cursor-pointer';
                      } else if (isNegative) {
                        tileStyle =
                          'bg-rose-950/50 border-rose-500/35 text-rose-300 hover:bg-rose-950/75 cursor-pointer';
                      } else {
                        tileStyle =
                          'bg-slate-800/70 border-slate-600/40 text-slate-200 cursor-pointer';
                      }
                    }

                    const todayRing = cell.isToday
                      ? 'border-blue-500 ring-1 ring-blue-500/50'
                      : '';

                    return (
                      <div
                        key={cIdx}
                        onClick={() => {
                          if (cell.dateKey) {
                            setCalendarModal({
                              kind: 'daily',
                              dateKey: cell.dateKey,
                            });
                          }
                        }}
                        title={
                          info && cell.dateKey
                            ? `${cell.dateKey}: ${formatCurrency(info.pnl)} (${info.count} trade${info.count === 1 ? '' : 's'})`
                            : cell.dateKey
                              ? `${cell.dateKey} — click to open day journal`
                              : ''
                        }
                        className={`relative h-[64px] rounded-lg border px-1.5 py-1.5 flex flex-col items-center justify-center transition cursor-pointer ${tileStyle} ${todayRing}`}
                      >
                        {info?.hasNotes && (
                          <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-slate-300/70" />
                        )}
                        <span
                          className={`text-[11px] font-mono tabular-nums ${
                            info ? 'text-slate-300 mb-0.5' : ''
                          }`}
                        >
                          {cell.dayNum}
                        </span>
                        {info && (
                          <>
                            <span
                              className={`text-[11px] font-mono font-bold tabular-nums leading-tight truncate max-w-full ${
                                isPositive
                                  ? 'text-teal-400'
                                  : isNegative
                                    ? 'text-rose-400'
                                    : 'text-slate-200'
                              }`}
                            >
                              {formatCompactMoney(info.pnl)}
                            </span>
                            <span className="text-[10px] text-slate-400 leading-tight mt-0.5 truncate max-w-full">
                              {info.count} {info.count === 1 ? 'trade' : 'trades'}
                            </span>
                          </>
                        )}
                      </div>
                    );
                  })}

                  {/* Week Summary Column (Clickable to open Weekly Trades & Summary Popup) */}
                  <div
                    onClick={() => {
                      if (week.startDate && week.endDate) {
                        setCalendarModal({
                          kind: 'weekly',
                          startDate: week.startDate,
                          endDate: week.endDate,
                          weekNumber: week.weekNumber,
                        });
                      }
                    }}
                    title={
                      week.startDate && week.endDate
                        ? `Week ${week.weekNumber} (${week.startDate} to ${week.endDate}) — click to view weekly trades & summary`
                        : undefined
                    }
                    className={`relative h-[64px] rounded-lg border border-dashed px-1.5 py-1.5 flex flex-col items-center justify-center text-center transition ${
                      week.startDate
                        ? 'border-[var(--border-card)] bg-[var(--bg-canvas)]/40 hover:border-[var(--border-card-hover)] hover:bg-[var(--bg-elevated)]/65 cursor-pointer'
                        : 'border-[var(--border-card)] bg-[var(--bg-canvas)]/40'
                    }`}
                  >
                    {week.hasNotes && (
                      <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-teal-400/80" />
                    )}
                    {week.weekTrades > 0 ? (
                      <>
                        <span
                          className={`text-[11px] font-mono font-bold tabular-nums truncate max-w-full ${
                            week.weekPnl >= 0 ? 'text-teal-400' : 'text-rose-400'
                          }`}
                        >
                          {formatCompactMoney(week.weekPnl)}
                        </span>
                        <span className="text-[10px] text-slate-500 mt-0.5 truncate max-w-full">
                          {week.weekTrades} {week.weekTrades === 1 ? 'trade' : 'trades'}
                        </span>
                      </>
                    ) : (
                      <span className="text-xs text-slate-600">—</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Calendar Footer Controls */}
          <div className="pt-4 mt-4 border-t border-[var(--border-card)] flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-label="Previous month"
                onClick={() => shiftCalendarMonth(-1)}
                className="p-1 rounded-md border border-[var(--border-card)] bg-[var(--bg-elevated)] text-slate-400 hover:text-slate-100 transition"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <span className="font-medium text-slate-200 min-w-[116px] text-center">
                {calendarGrid.monthLabel}
              </span>
              <button
                type="button"
                aria-label="Next month"
                onClick={() => shiftCalendarMonth(1)}
                className="p-1 rounded-md border border-[var(--border-card)] bg-[var(--bg-elevated)] text-slate-400 hover:text-slate-100 transition"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setCalendarMonth(new Date().toISOString().slice(0, 7))}
                className="px-2.5 py-1 rounded-md border border-[var(--border-card)] bg-[var(--bg-elevated)] text-slate-400 hover:text-slate-100 text-[11px] transition"
              >
                Today
              </button>
            </div>

            <div className="flex items-center gap-3 text-[11px] text-slate-400 font-mono tabular-nums">
              <span>{calendarGrid.monthTradingDays} trading days</span>
              <span>{calendarGrid.monthTrades} trades</span>
            </div>
          </div>
        </div>
        )}

        {/* Evaluation Panel Card */}
        {layoutConfig.showEvaluation && (
        <div
          className={`${
            layoutConfig.showCalendar ? 'xl:col-span-4' : 'xl:col-span-12'
          } glass-card rounded-xl p-5 flex flex-col justify-between`}
        >
          <div className="space-y-5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-100">Evaluation</h2>
              {!lockedAccount && (selectedAccountObj ? (
                <button
                  type="button"
                  onClick={() => onInspectAccount(selectedAccountObj.id)}
                  className="text-[11px] text-slate-400 hover:text-teal-400 transition"
                >
                  Inspect plan
                </button>
              ) : (
                accounts.length > 0 && (
                  <button
                    type="button"
                    onClick={onOpenPropFirms}
                    className="text-[11px] text-slate-400 hover:text-teal-400 transition"
                  >
                    Prop accounts ({accounts.length})
                  </button>
                )
              ))}
            </div>

            {/* ACCOUNT PLAN */}
            <div>
              <div className="text-[10px] font-semibold tracking-wider text-slate-500 mb-2.5">
                ACCOUNT PLAN
              </div>
              <div className="space-y-2.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-400">Daily loss left</span>
                  <span
                    className="font-mono tabular-nums font-semibold text-slate-100 flex items-center gap-1.5"
                    title="Remaining daily loss buffer based on account daily loss limit"
                  >
                    {evaluationAccountPlan.dailyLossLeft !== null
                      ? formatCurrency(evaluationAccountPlan.dailyLossLeft)
                      : '—'}
                    <Info className="w-3 h-3 text-slate-600" />
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-400">Max loss left</span>
                  <span
                    className="font-mono tabular-nums font-semibold text-slate-100 flex items-center gap-1.5"
                    title="Remaining distance above drawdown floor"
                  >
                    {evaluationAccountPlan.maxLossLeft !== null
                      ? formatCurrency(evaluationAccountPlan.maxLossLeft)
                      : '—'}
                    <Info className="w-3 h-3 text-slate-600" />
                  </span>
                </div>
              </div>
            </div>

            {/* PERFORMANCE */}
            <div className="pt-4 border-t border-[var(--border-card)]">
              <div className="text-[10px] font-semibold tracking-wider text-slate-500 mb-2.5">
                PERFORMANCE
              </div>
              <div className="space-y-2.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-slate-400">
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        metrics.expectancyDollar >= 0 ? 'bg-teal-400' : 'bg-rose-500'
                      }`}
                    />
                    Expectancy
                  </span>
                  <span
                    className={`font-mono tabular-nums font-semibold flex items-center gap-1.5 ${
                      metrics.expectancyDollar >= 0 ? 'text-teal-400' : 'text-rose-400'
                    }`}
                    title="Average net P&L per trade"
                  >
                    {formatCurrency(metrics.expectancyDollar)}
                    <Info className="w-3 h-3 text-slate-600" />
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-slate-400">
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        dailyStats.avgPerTradingDay >= 0 ? 'bg-teal-400' : 'bg-rose-500'
                      }`}
                    />
                    Average per trading day
                  </span>
                  <span
                    className={`font-mono tabular-nums font-semibold flex items-center gap-1.5 ${
                      dailyStats.avgPerTradingDay >= 0
                        ? 'text-teal-400'
                        : 'text-rose-400'
                    }`}
                    title="Net P&L divided by active trading days"
                  >
                    {formatCurrency(dailyStats.avgPerTradingDay)}
                    <Info className="w-3 h-3 text-slate-600" />
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-slate-400">
                    <span className="w-1.5 h-1.5 rounded-full bg-teal-400" />
                    Biggest winner
                  </span>
                  <span
                    className="font-mono tabular-nums font-semibold text-teal-400 flex items-center gap-1.5"
                    title="Largest single winning trade"
                  >
                    {formatSignedCurrency(metrics.largestWin)}
                    <Info className="w-3 h-3 text-slate-600" />
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-slate-400">
                    <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                    Biggest loser
                  </span>
                  <span
                    className="font-mono tabular-nums font-semibold text-rose-400 flex items-center gap-1.5"
                    title="Largest single losing trade"
                  >
                    {formatCurrency(metrics.largestLoss)}
                    <Info className="w-3 h-3 text-slate-600" />
                  </span>
                </div>
              </div>
            </div>

            {/* RISK */}
            <div className="pt-4 border-t border-[var(--border-card)]">
              <div className="text-[10px] font-semibold tracking-wider text-slate-500 mb-2.5">
                RISK
              </div>
              <div className="space-y-2.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-slate-400">
                    <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                    Max drawdown
                  </span>
                  <span
                    className="font-mono tabular-nums font-semibold text-rose-400 flex items-center gap-1.5"
                    title="Peak-to-valley maximum equity drawdown"
                  >
                    {formatCurrency(-metrics.maxDrawdownDollar)}
                    <Info className="w-3 h-3 text-slate-600" />
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-slate-400">
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        metrics.recoveryFactor >= 0 ? 'bg-teal-400' : 'bg-rose-500'
                      }`}
                    />
                    Recovery factor
                  </span>
                  <span
                    className={`font-mono tabular-nums font-semibold flex items-center gap-1.5 ${
                      metrics.recoveryFactor >= 0 ? 'text-teal-400' : 'text-rose-400'
                    }`}
                    title="Net P&L divided by max drawdown"
                  >
                    {metrics.recoveryFactor.toFixed(2)}×
                    <Info className="w-3 h-3 text-slate-600" />
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-slate-400">
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        metrics.sharpeRatio >= 0 ? 'bg-teal-400' : 'bg-rose-500'
                      }`}
                    />
                    Sharpe ratio
                  </span>
                  <span
                    className={`font-mono tabular-nums font-semibold flex items-center gap-1.5 ${
                      metrics.sharpeRatio >= 0 ? 'text-teal-400' : 'text-rose-400'
                    }`}
                    title="Annualized risk-adjusted return"
                  >
                    {metrics.sharpeRatio.toFixed(2)}
                    <Info className="w-3 h-3 text-slate-600" />
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-slate-400">
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        metrics.sortinoRatio >= 0 ? 'bg-teal-400' : 'bg-rose-500'
                      }`}
                    />
                    Sortino ratio
                  </span>
                  <span
                    className={`font-mono tabular-nums font-semibold flex items-center gap-1.5 ${
                      metrics.sortinoRatio >= 0 ? 'text-teal-400' : 'text-rose-400'
                    }`}
                    title="Annualized downside-risk-adjusted return"
                  >
                    {metrics.sortinoRatio.toFixed(2)}
                    <Info className="w-3 h-3 text-slate-600" />
                  </span>
                </div>
              </div>
            </div>

            {/* JOURNAL CONSISTENCY */}
            <div className="pt-4 border-t border-[var(--border-card)]">
              <div className="text-[10px] font-semibold tracking-wider text-slate-500 mb-2.5">
                JOURNAL CONSISTENCY
              </div>
              <div className="space-y-2.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-slate-400">
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        dailyStats.winDays >= dailyStats.lossDays
                          ? 'bg-teal-400'
                          : 'bg-rose-500'
                      }`}
                    />
                    Win days / loss days
                  </span>
                  <span className="font-mono tabular-nums font-semibold flex items-center gap-1.5">
                    <span>
                      <span className="text-teal-400">{dailyStats.winDays}</span>
                      <span className="text-slate-500"> / </span>
                      <span className="text-rose-400">{dailyStats.lossDays}</span>
                    </span>
                    <Info className="w-3 h-3 text-slate-600" />
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-400 pl-3.5">
                    Longest streak (W / L)
                  </span>
                  <span className="font-mono tabular-nums font-semibold text-slate-100 flex items-center gap-1.5">
                    {metrics.maxConsecWins}W / {metrics.maxConsecLosses}L
                    <Info className="w-3 h-3 text-slate-600" />
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-slate-400">
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        metrics.currentStreak >= 0 ? 'bg-teal-400' : 'bg-rose-500'
                      }`}
                    />
                    Current streak
                  </span>
                  <span
                    className={`font-mono tabular-nums font-semibold flex items-center gap-1.5 ${
                      metrics.currentStreak >= 0 ? 'text-teal-400' : 'text-rose-400'
                    }`}
                  >
                    {metrics.currentStreak > 0
                      ? `${metrics.currentStreak}W`
                      : metrics.currentStreak < 0
                        ? `${Math.abs(metrics.currentStreak)}L`
                        : '0'}
                    <Info className="w-3 h-3 text-slate-600" />
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-400 pl-3.5">Last 5 trades</span>
                  <div className="flex items-center gap-1.5">
                    {last5Trades.length === 0 ? (
                      <span className="text-slate-600 font-mono">—</span>
                    ) : (
                      last5Trades.map((t) => {
                        const dotCls =
                          t.netPnl > 2
                            ? 'bg-teal-400 hover:ring-teal-400/50'
                            : t.netPnl < -2
                              ? 'bg-rose-500 hover:ring-rose-500/50'
                              : 'bg-slate-500 hover:ring-slate-400/50';
                        return (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() => onSelectTrade(t.id)}
                            title={`${t.instrument} ${t.dir} · ${formatCurrency(t.netPnl)} (${t.date})`}
                            className={`w-2.5 h-2.5 rounded-full transition hover:ring-2 ${dotCls}`}
                          />
                        );
                      })
                    )}
                    <Info className="w-3 h-3 text-slate-600 ml-0.5" />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
        )}
      </div>
      )}

      {/* ROW 3: EQUITY CURVE (8 cols) + PERFORMANCE DAILY BARS (4 cols) */}
      {(layoutConfig.showEquityCurve || layoutConfig.showDailyPerformance) && (
      <div
        className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch"
        style={{ order: getSectionOrder('equityPerf') }}
      >
        {/* Equity Curve Card */}
        {layoutConfig.showEquityCurve && (
        <div
          className={`${
            layoutConfig.showDailyPerformance ? 'xl:col-span-8' : 'xl:col-span-12'
          } glass-card rounded-xl p-5 flex flex-col justify-between`}
        >
          <div>
            <div className="flex flex-wrap items-start justify-between gap-4 mb-4">
              <div>
                <div className="text-xs text-slate-400">Equity curve</div>
                <div
                  className={`text-xl font-bold font-mono tabular-nums mt-0.5 ${
                    eqChartGeom.isPositive ? 'text-teal-400' : 'text-rose-400'
                  }`}
                >
                  {chartMode === '$'
                    ? formatCurrency(metrics.netPnl)
                    : `${eqChartGeom.lastVal >= 0 ? '+' : ''}${eqChartGeom.lastVal.toFixed(2)}R`}
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  {startLabel} – {endLabel}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-5">
                <div className="flex flex-wrap items-center gap-5 text-xs">
                  <div>
                    <div className="text-[10px] tracking-wider text-slate-500">
                      WIN RATE
                    </div>
                    <div className="font-mono tabular-nums font-semibold text-slate-100 mt-0.5">
                      {metrics.winRate.toFixed(1)}%
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] tracking-wider text-slate-500">
                      PROFIT FACTOR
                    </div>
                    <div className="font-mono tabular-nums font-semibold text-slate-100 mt-0.5">
                      {metrics.profitFactor >= 99
                        ? '∞'
                        : metrics.profitFactor.toFixed(2)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] tracking-wider text-slate-500">
                      TRADES
                    </div>
                    <div className="font-mono tabular-nums font-semibold text-slate-100 mt-0.5">
                      {metrics.totalTrades}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] tracking-wider text-slate-500">
                      BEST TRADE
                    </div>
                    <div className="font-mono tabular-nums font-semibold text-teal-400 mt-0.5">
                      {formatSignedCurrency(metrics.largestWin)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] tracking-wider text-slate-500">
                      WORST TRADE
                    </div>
                    <div className="font-mono tabular-nums font-semibold text-rose-400 mt-0.5">
                      {formatCurrency(metrics.largestLoss)}
                    </div>
                  </div>
                </div>

                {/* Compact USD / R toggle preserving existing feature */}
                <div className="flex items-center bg-[var(--bg-elevated)] p-0.5 rounded-md border border-[var(--border-card)] font-mono text-[11px]">
                  <button
                    type="button"
                    onClick={() => setChartMode('$')}
                    className={`px-2 py-0.5 rounded transition ${
                      chartMode === '$'
                        ? 'bg-[var(--bg-card)] text-slate-100 font-semibold'
                        : 'text-slate-500 hover:text-slate-300'
                    }`}
                  >
                    $
                  </button>
                  <button
                    type="button"
                    onClick={() => setChartMode('R')}
                    className={`px-2 py-0.5 rounded transition ${
                      chartMode === 'R'
                        ? 'bg-[var(--bg-card)] text-slate-100 font-semibold'
                        : 'text-slate-500 hover:text-slate-300'
                    }`}
                  >
                    R
                  </button>
                </div>
              </div>
            </div>

            {/* Smooth Bezier Equity Curve SVG */}
            <div className="relative w-full h-[185px]">
              {equitySeries.length < 2 ? (
                <div className="h-full flex flex-col items-center justify-center text-xs text-slate-500 border border-dashed border-[var(--border-card)] rounded-lg">
                  <span>Log or import trades to plot your equity curve.</span>
                  <button
                    type="button"
                    onClick={onOpenLogTrade}
                    className="mt-2 text-teal-400 hover:underline font-medium"
                  >
                    + Log First Trade
                  </button>
                </div>
              ) : (
                <>
                  {eqHoverIdx !== null && equitySeries[eqHoverIdx] && (
                    <div className="absolute top-1 left-2 z-10 px-2.5 py-1 rounded-md bg-[var(--bg-elevated)] border border-[var(--border-card-hover)] text-[11px] font-mono tabular-nums flex items-center gap-2.5 pointer-events-none">
                      <span className="text-slate-400">
                        {equitySeries[eqHoverIdx].label}
                      </span>
                      <span
                        className={
                          (chartMode === '$'
                            ? equitySeries[eqHoverIdx].relEquity
                            : equitySeries[eqHoverIdx].cumR) >= 0
                            ? 'text-teal-400 font-semibold'
                            : 'text-rose-400 font-semibold'
                        }
                      >
                        {chartMode === '$'
                          ? formatCurrency(equitySeries[eqHoverIdx].relEquity)
                          : `${equitySeries[eqHoverIdx].cumR.toFixed(2)}R`}
                      </span>
                    </div>
                  )}
                  <svg
                    viewBox={`0 0 ${eqChartGeom.W} ${eqChartGeom.H}`}
                    preserveAspectRatio="none"
                    className="w-full h-full overflow-visible select-none"
                  >
                    <defs>
                      <linearGradient id={`eqAreaPos-${uid}`} x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="var(--profit-color)" stopOpacity="0.28" />
                        <stop offset="100%" stopColor="var(--profit-color)" stopOpacity="0.02" />
                      </linearGradient>
                      <linearGradient id={`eqAreaNeg-${uid}`} x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="var(--loss-color)" stopOpacity="0.06" />
                        <stop offset="100%" stopColor="var(--loss-color)" stopOpacity="0.32" />
                      </linearGradient>
                    </defs>

                    {/* Dotted Zero Baseline */}
                    <line
                      x1="12"
                      y1={eqChartGeom.zeroY}
                      x2={eqChartGeom.W - 12}
                      y2={eqChartGeom.zeroY}
                      stroke="var(--chart-grid)"
                      strokeDasharray="3 3"
                    />

                    {/* Area Fill */}
                    <path
                      d={eqChartGeom.areaPath}
                      fill={
                        eqChartGeom.isPositive
                          ? `url(#eqAreaPos-${uid})`
                          : `url(#eqAreaNeg-${uid})`
                      }
                    />

                    {/* Smooth Line */}
                    <path
                      d={eqChartGeom.linePath}
                      fill="none"
                      stroke={
                        eqChartGeom.isPositive
                          ? 'var(--profit-color)'
                          : 'var(--loss-color)'
                      }
                      strokeWidth="2"
                      vectorEffect="non-scaling-stroke"
                    />

                    {/* Hover Crosshair */}
                    {eqHoverIdx !== null && eqChartGeom.pts[eqHoverIdx] && (
                      <g>
                        <line
                          x1={eqChartGeom.pts[eqHoverIdx].x}
                          y1={8}
                          x2={eqChartGeom.pts[eqHoverIdx].x}
                          y2={eqChartGeom.H - 8}
                          stroke="var(--chart-divider)"
                          strokeDasharray="3 3"
                        />
                        <circle
                          cx={eqChartGeom.pts[eqHoverIdx].x}
                          cy={eqChartGeom.pts[eqHoverIdx].y}
                          r="4"
                          fill={
                            eqChartGeom.isPositive
                              ? 'var(--profit-color-bright)'
                              : 'var(--loss-color-bright)'
                          }
                          stroke="var(--bg-card)"
                          strokeWidth="2"
                        />
                      </g>
                    )}

                    {/* Hit Zones */}
                    {eqChartGeom.pts.map((pt, i) => {
                      const sliceW = eqChartGeom.W / eqChartGeom.pts.length;
                      return (
                        <rect
                          key={i}
                          x={Math.max(0, pt.x - sliceW / 2)}
                          y={0}
                          width={sliceW}
                          height={eqChartGeom.H}
                          fill="transparent"
                          onMouseEnter={() => setEqHoverIdx(i)}
                          onMouseLeave={() => setEqHoverIdx(null)}
                        />
                      );
                    })}
                  </svg>
                </>
              )}
            </div>
          </div>

          <div className="pt-3 mt-3 border-t border-[var(--border-card)] flex items-center justify-between text-[11px] text-slate-500">
            <span>{startLabel}</span>
            <span>{endLabel}</span>
          </div>
        </div>
        )}

        {/* Performance Daily P&L Bar Card */}
        {layoutConfig.showDailyPerformance && (
        <div
          className={`${
            layoutConfig.showEquityCurve ? 'xl:col-span-4' : 'xl:col-span-12'
          } glass-card rounded-xl p-5 flex flex-col justify-between`}
        >
          <div>
            <h2 className="text-sm font-semibold text-slate-100">Performance</h2>
            <div className="text-xs text-slate-500 mt-3">P&amp;L</div>
            <div
              className={`text-xl font-bold font-mono tabular-nums mt-0.5 ${
                metrics.netPnl >= 0 ? 'text-teal-400' : 'text-rose-400'
              }`}
            >
              {formatCurrency(metrics.netPnl)}
            </div>

            <div className="relative h-[168px] mt-4 flex items-end justify-center gap-2 px-3">
              {perfHoverIdx !== null && barDays[perfHoverIdx] && (
                <div className="absolute top-0 left-0 z-10 px-2.5 py-1 rounded-md bg-[var(--bg-elevated)] border border-[var(--border-card-hover)] text-[11px] font-mono tabular-nums flex items-center gap-2 pointer-events-none">
                  <span className="text-slate-400">
                    {formatShortDate(barDays[perfHoverIdx].date)}
                  </span>
                  <span
                    className={
                      barDays[perfHoverIdx].pnl >= 0
                        ? 'text-teal-400 font-semibold'
                        : 'text-rose-400 font-semibold'
                    }
                  >
                    {formatCurrency(barDays[perfHoverIdx].pnl)}
                  </span>
                </div>
              )}

              {barDays.length === 0 ? (
                <div className="w-full h-full flex items-center justify-center text-xs text-slate-500">
                  No daily performance data yet.
                </div>
              ) : (
                barDays.map((day, idx) => {
                  const pct = Math.max(
                    12,
                    Math.round((Math.abs(day.pnl) / maxAbsDailyPnl) * 86)
                  );
                  const isWin = day.pnl >= 0;
                  return (
                    <div
                      key={day.date}
                      onMouseEnter={() => setPerfHoverIdx(idx)}
                      onMouseLeave={() => setPerfHoverIdx(null)}
                      onClick={() =>
                        setCalendarModal({ kind: 'daily', dateKey: day.date })
                      }
                      title={`${day.date}: ${formatCurrency(day.pnl)} (${day.count} trades)`}
                      className="flex-1 max-w-[44px] h-full flex items-end justify-center cursor-pointer group"
                    >
                      <div
                        className={`w-full rounded-t-md transition-opacity duration-150 group-hover:opacity-100 opacity-90 ${
                          isWin
                            ? 'bg-gradient-to-t from-teal-400 via-teal-500/80 to-teal-950/20'
                            : 'bg-gradient-to-t from-rose-500 via-rose-500/75 to-rose-950/20'
                        }`}
                        style={{ height: `${pct}%` }}
                      />
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <div className="pt-3 mt-3 border-t border-[var(--border-card)] flex items-center justify-between text-[11px] text-slate-500">
            <span>{startLabel}</span>
            <span>{endLabel}</span>
          </div>
        </div>
        )}
      </div>
      )}

      {/* ROW 4: 3-COLUMN ANALYTICS STRIP (Performance Score Radar | Volume | Drawdown) */}
      {visibleAnalyticsCount > 0 && (
      <div
        className={`grid grid-cols-1 ${analyticsGridCols} gap-4`}
        style={{ order: getSectionOrder('analytics') }}
      >
        {/* Card 1: Performance Score (3-Axis Radar) */}
        {layoutConfig.showPerformanceScore && (
        <div className="glass-card rounded-xl p-5 flex flex-col justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">
              Performance score
            </h2>
            <div className="text-xs text-slate-500 mt-3">Score</div>
            <div className="text-xl font-bold text-slate-100 font-mono tabular-nums mt-0.5">
              {performanceScore.total}
            </div>

            <div className="flex items-center justify-center my-2">
              <svg viewBox="0 0 220 170" className="w-full max-w-[240px] h-[165px]">
                <defs>
                  <linearGradient id={`radarFill-${uid}`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--profit-color-bright)" stopOpacity="0.4" />
                    <stop offset="100%" stopColor="var(--profit-color-dark)" stopOpacity="0.1" />
                  </linearGradient>
                </defs>

                {/* Concentric Triangle Grid Rings */}
                {radarGeom.rings.map((pts, i) => (
                  <polygon
                    key={i}
                    points={pts}
                    fill="none"
                    stroke="var(--chart-divider)"
                    strokeWidth="1"
                  />
                ))}

                {/* Radial Axes */}
                {radarGeom.axes.map((pt, i) => (
                  <line
                    key={i}
                    x1={radarGeom.cx}
                    y1={radarGeom.cy}
                    x2={pt.x}
                    y2={pt.y}
                    stroke="var(--chart-divider)"
                    strokeWidth="1"
                  />
                ))}

                {/* Data Polygon */}
                {metrics.totalTrades > 0 && (
                  <>
                    <polygon
                      points={radarGeom.dataPoly}
                      fill={`url(#radarFill-${uid})`}
                      stroke="var(--profit-color)"
                      strokeWidth="1.5"
                    />
                    {radarGeom.dataPts.map((pt, i) => (
                      <circle
                        key={i}
                        cx={pt.x}
                        cy={pt.y}
                        r="2.5"
                        fill="var(--profit-color-bright)"
                      />
                    ))}
                  </>
                )}

                {/* Axis Labels */}
                <text
                  x={radarGeom.cx}
                  y={24}
                  textAnchor="middle"
                  fill="var(--text-base)"
                  fontSize="10.5"
                  fontWeight="500"
                >
                  Win/Loss
                </text>
                <text
                  x={34}
                  y={144}
                  textAnchor="middle"
                  fill="var(--text-base)"
                  fontSize="10.5"
                  fontWeight="500"
                >
                  PF
                </text>
                <text
                  x={186}
                  y={144}
                  textAnchor="middle"
                  fill="var(--text-base)"
                  fontSize="10.5"
                  fontWeight="500"
                >
                  Win %
                </text>
              </svg>
            </div>
          </div>

          <div className="pt-3 mt-2 border-t border-[var(--border-card)] flex items-center justify-between text-[11px] text-slate-500">
            <span>{startLabel}</span>
            <span>{endLabel}</span>
          </div>
        </div>
        )}

        {/* Card 2: Volume */}
        {layoutConfig.showVolume && (
        <div className="glass-card rounded-xl p-5 flex flex-col justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">Volume</h2>
            <div className="text-xs text-slate-500 mt-3">Trades</div>
            <div className="text-xl font-bold text-slate-100 font-mono tabular-nums mt-0.5">
              {metrics.totalTrades}
            </div>
            <div className="text-xs text-slate-400 font-mono tabular-nums mt-0.5">
              {dailyStats.totalContracts.toLocaleString('en-US')} contracts
            </div>

            <div className="relative h-[145px] mt-4 flex items-end justify-center gap-2 px-3">
              {volHoverIdx !== null && barDays[volHoverIdx] && (
                <div className="absolute top-0 left-0 z-10 px-2.5 py-1 rounded-md bg-[var(--bg-elevated)] border border-[var(--border-card-hover)] text-[11px] font-mono tabular-nums flex items-center gap-2 pointer-events-none">
                  <span className="text-slate-400">
                    {formatShortDate(barDays[volHoverIdx].date)}
                  </span>
                  <span className="text-teal-400 font-semibold">
                    {barDays[volHoverIdx].contracts} cts
                  </span>
                  <span className="text-slate-500">
                    ({barDays[volHoverIdx].count}t)
                  </span>
                </div>
              )}

              {barDays.length === 0 ? (
                <div className="w-full h-full flex items-center justify-center text-xs text-slate-500">
                  No volume recorded yet.
                </div>
              ) : (
                barDays.map((day, idx) => {
                  const pct = Math.max(
                    10,
                    Math.round((day.contracts / maxDailyContracts) * 84)
                  );
                  return (
                    <div
                      key={day.date}
                      onMouseEnter={() => setVolHoverIdx(idx)}
                      onMouseLeave={() => setVolHoverIdx(null)}
                      title={`${day.date}: ${day.contracts} contracts (${day.count} trades)`}
                      className="flex-1 max-w-[44px] h-full flex items-end justify-center cursor-pointer group"
                    >
                      <div
                        className="w-full rounded-t-md bg-gradient-to-t from-teal-400 via-teal-500/75 to-teal-950/20 opacity-90 group-hover:opacity-100 transition-opacity duration-150"
                        style={{ height: `${pct}%` }}
                      />
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <div className="pt-3 mt-2 border-t border-[var(--border-card)] flex items-center justify-between text-[11px] text-slate-500">
            <span>{startLabel}</span>
            <span>{endLabel}</span>
          </div>
        </div>
        )}

        {/* Card 3: Drawdown */}
        {layoutConfig.showDrawdown && (
        <div className="glass-card rounded-xl p-5 flex flex-col justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">Drawdown</h2>
            <div className="text-xs text-slate-500 mt-3">Max Drawdown</div>
            <div className="text-xl font-bold text-rose-400 font-mono tabular-nums mt-0.5">
              {formatCurrency(-metrics.maxDrawdownDollar)}
            </div>

            <div className="relative h-[160px] mt-4">
              {equitySeries.length < 2 ? (
                <div className="h-full flex items-center justify-center text-xs text-slate-500">
                  No drawdown curve data yet.
                </div>
              ) : (
                <>
                  {ddHoverIdx !== null && equitySeries[ddHoverIdx] && (
                    <div className="absolute top-0 left-0 z-10 px-2.5 py-1 rounded-md bg-[var(--bg-elevated)] border border-[var(--border-card-hover)] text-[11px] font-mono tabular-nums flex items-center gap-2 pointer-events-none">
                      <span className="text-slate-400">
                        {equitySeries[ddHoverIdx].label}
                      </span>
                      <span className="text-rose-400 font-semibold">
                        {formatCurrency(equitySeries[ddHoverIdx].drawdown)}
                      </span>
                    </div>
                  )}
                  <svg
                    viewBox={`0 0 ${ddChartGeom.W} ${ddChartGeom.H}`}
                    preserveAspectRatio="none"
                    className="w-full h-full overflow-visible select-none"
                  >
                    <defs>
                      <linearGradient id={`ddFill-${uid}`} x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="var(--loss-color)" stopOpacity="0.3" />
                        <stop offset="100%" stopColor="var(--loss-color)" stopOpacity="0.03" />
                      </linearGradient>
                    </defs>

                    <path
                      d={ddChartGeom.areaPath}
                      fill={`url(#ddFill-${uid})`}
                    />
                    <path
                      d={ddChartGeom.linePath}
                      fill="none"
                      stroke="var(--loss-color)"
                      strokeWidth="2"
                      vectorEffect="non-scaling-stroke"
                    />

                    {ddHoverIdx !== null && ddChartGeom.pts[ddHoverIdx] && (
                      <circle
                        cx={ddChartGeom.pts[ddHoverIdx].x}
                        cy={ddChartGeom.pts[ddHoverIdx].y}
                        r="3.5"
                        fill="var(--loss-color-bright)"
                        stroke="var(--bg-card)"
                        strokeWidth="2"
                      />
                    )}

                    {ddChartGeom.pts.map((pt, i) => {
                      const sliceW = ddChartGeom.W / ddChartGeom.pts.length;
                      return (
                        <rect
                          key={i}
                          x={Math.max(0, pt.x - sliceW / 2)}
                          y={0}
                          width={sliceW}
                          height={ddChartGeom.H}
                          fill="transparent"
                          onMouseEnter={() => setDdHoverIdx(i)}
                          onMouseLeave={() => setDdHoverIdx(null)}
                        />
                      );
                    })}
                  </svg>
                </>
              )}
            </div>
          </div>

          <div className="pt-3 mt-2 border-t border-[var(--border-card)] flex items-center justify-between text-[11px] text-slate-500">
            <span>{startLabel}</span>
            <span>{endLabel}</span>
          </div>
        </div>
        )}
      </div>
      )}

      {/* ROW 5: FULL-WIDTH TRADES TABLE CARD (Exact Screenshot Format + Pagination) */}
      {layoutConfig.showTradesTable && (
      <div
        className="glass-card rounded-xl p-5"
        style={{ order: getSectionOrder('tradesTable') }}
      >
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <h2 className="text-sm font-semibold text-slate-100">Trades</h2>
          <div className="flex items-center gap-3">
            {!lockedAccount && (
            <label className="flex items-center gap-2 text-xs text-slate-400 hover:text-slate-200 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={tableAllAccounts}
                onChange={(e) => setTableAllAccounts(e.target.checked)}
                className="rounded border-slate-700 bg-slate-900 text-teal-500 focus:ring-0 focus:ring-offset-0"
              />
              <span>All accounts</span>
            </label>
            )}
            <button
              type="button"
              onClick={onExportCsv}
              className="px-3 py-1.5 rounded-lg bg-[var(--bg-elevated)] hover:bg-slate-800 border border-[var(--border-card)] text-xs font-medium text-slate-200 flex items-center gap-1.5 transition whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>
          </div>
        </div>

        {pagedTrades.length === 0 ? (
          <div className="py-10 rounded-lg border border-dashed border-[var(--border-card)] text-center text-xs text-slate-500">
            No trades match your current view.{' '}
            <button
              type="button"
              onClick={onOpenLogTrade}
              className="text-teal-400 hover:underline font-medium"
            >
              Log a trade
            </button>{' '}
            or upload a statement in Settings.
          </div>
        ) : (
          <div className="w-full overflow-hidden">
            <table className="w-full table-fixed text-left text-xs tabular-nums">
              <colgroup>
                <col className="w-[15%]" />
                <col className="w-[12%]" />
                <col className="w-[9%]" />
                <col className="w-[9%]" />
                <col className="w-[6%]" />
                <col className="w-[10%]" />
                <col className="w-[10%]" />
                <col className="w-[8%]" />
                <col className="w-[7%]" />
                <col className="w-[9%]" />
                <col className="w-[5%]" />
              </colgroup>
              <thead>
                <tr className="text-[11px] font-medium text-slate-400 border-b border-[var(--border-card)]">
                  <th className="py-2.5 px-2 truncate">Time (local)</th>
                  <th className="py-2.5 px-2 truncate">Account</th>
                  <th className="py-2.5 px-2 truncate">Contract</th>
                  <th className="py-2.5 px-2 truncate">Side</th>
                  <th className="py-2.5 px-2 text-right truncate">Qty</th>
                  <th className="py-2.5 px-2 text-right truncate">Entry</th>
                  <th className="py-2.5 px-2 text-right truncate">Exit</th>
                  <th className="py-2.5 px-2 truncate">Duration</th>
                  <th className="py-2.5 px-2 text-right truncate">Fees</th>
                  <th className="py-2.5 px-2 text-right truncate">
                    P&amp;L <span className="text-slate-500 font-normal">(net)</span>
                  </th>
                  <th className="py-2.5 px-1 text-right truncate" aria-label="Actions" />
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-card)]">
                {pagedTrades.map((t) => {
                  const rowPy = compactTables ? 'py-2' : 'py-2.5';
                  return (
                    <tr
                      key={t.id}
                      onClick={() => onSelectTrade(t.id)}
                      className="hover:bg-[var(--bg-elevated)]/70 cursor-pointer transition-colors"
                    >
                      <td className={`${rowPy} px-2 text-slate-300 truncate`}>
                        {formatTradeDateTime(t.date, t.entryTime)}
                      </td>
                      <td
                        className={`${rowPy} px-2 text-slate-300 font-mono truncate`}
                        title={t.account}
                      >
                        {t.account}
                      </td>
                      <td className={`${rowPy} px-2 font-semibold text-slate-100 font-mono truncate`}>
                        {t.instrument}
                      </td>
                      <td className={`${rowPy} px-2 truncate`}>
                        <span
                          className={`inline-flex items-center gap-1 text-[11px] font-medium ${
                            t.dir === 'LONG' ? 'text-teal-400' : 'text-rose-400'
                          }`}
                        >
                          {t.dir === 'LONG' ? (
                            <ChevronUp className="w-3 h-3" />
                          ) : (
                            <ChevronDown className="w-3 h-3" />
                          )}
                          {t.dir === 'LONG' ? 'Long' : 'Short'}
                        </span>
                      </td>
                      <td className={`${rowPy} px-2 text-right font-mono text-slate-200 truncate`}>
                        {t.qty}
                      </td>
                      <td className={`${rowPy} px-2 text-right font-mono text-slate-200 truncate`}>
                        {Number(t.avgEntry || 0).toFixed(2)}
                      </td>
                      <td className={`${rowPy} px-2 text-right font-mono text-slate-200 truncate`}>
                        {Number(t.avgExit || 0).toFixed(2)}
                      </td>
                      <td className={`${rowPy} px-2 text-slate-400 font-mono truncate`}>
                        {formatDuration(t.holdSeconds)}
                      </td>
                      <td className={`${rowPy} px-2 text-right font-mono text-slate-300 truncate`}>
                        {formatCurrency(t.fees)}
                      </td>
                      <td
                        className={`${rowPy} px-2 text-right font-mono font-semibold truncate ${
                          t.netPnl >= 0 ? 'text-teal-400' : 'text-rose-400'
                        }`}
                      >
                        {formatSignedCurrency(t.netPnl)}
                      </td>
                      <td
                        className={`${rowPy} px-1 text-right`}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center justify-end gap-1.5 text-slate-500">
                          <button
                            type="button"
                            onClick={() => onSelectTrade(t.id)}
                            title="Inspect trade details & journal"
                            className="hover:text-slate-200 transition"
                          >
                            <FileText className="w-3.5 h-3.5" />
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

        {/* Table Pagination Footer */}
        <div className="pt-3.5 mt-3 border-t border-[var(--border-card)] flex flex-wrap items-center justify-between gap-3 text-xs text-slate-400">
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setTablePage((p) => Math.max(1, p - 1))}
              className="p-1 rounded border border-[var(--border-card)] bg-[var(--bg-elevated)] disabled:opacity-40 hover:text-slate-100 transition"
              aria-label="Previous page"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <span>Page</span>
            <span className="px-2 py-0.5 rounded border border-[var(--border-card)] bg-[var(--bg-elevated)] font-mono tabular-nums text-slate-200">
              {safePage}
            </span>
            <span>of {totalPages}</span>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setTablePage((p) => Math.min(totalPages, p + 1))}
              className="p-1 rounded border border-[var(--border-card)] bg-[var(--bg-elevated)] disabled:opacity-40 hover:text-slate-100 transition"
              aria-label="Next page"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex items-center gap-3 font-mono tabular-nums">
            <select
              aria-label="Rows per page"
              value={rowsPerPage}
              onChange={(e) => setRowsPerPage(Number(e.target.value))}
              className="bg-[var(--bg-elevated)] border border-[var(--border-card)] rounded-md px-2 py-1 text-xs text-slate-300 focus:outline-none"
            >
              <option value={10}>10 rows</option>
              <option value={20}>20 rows</option>
              <option value={50}>50 rows</option>
            </select>
            <span className="text-slate-500">·</span>
            <span>
              {tableTrades.length} {tableTrades.length === 1 ? 'record' : 'records'}
            </span>
          </div>
        </div>
      </div>
      )}

      {/* COLLAPSIBLE SECONDARY INSIGHTS (Preserves Strategy Tags, Session Breakdown & Running Accounts on Dashboard) */}
      {layoutConfig.showSecondaryInsights && (
      <div
        className="glass-card rounded-xl overflow-hidden"
        style={{ order: getSectionOrder('insights') }}
      >
        <button
          type="button"
          onClick={() => setShowMoreInsights((v) => !v)}
          className="w-full px-5 py-3 flex items-center justify-between text-xs font-medium text-slate-400 hover:text-slate-200 transition"
        >
          <span>
            Strategy Tags, Sessions &amp; Running Prop Accounts ({accounts.length})
          </span>
          {showMoreInsights ? (
            <ChevronUp className="w-4 h-4" />
          ) : (
            <ChevronDown className="w-4 h-4" />
          )}
        </button>

        {showMoreInsights && (
          <div className="px-5 pb-5 pt-2 border-t border-[var(--border-card)] space-y-4">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <SummaryTable
                title="Strategy Tag Performance"
                rows={tagRows}
                compact={compactTables}
              />
              <SummaryTable
                title="Session Performance Breakdown"
                rows={sessionRows}
                compact={compactTables}
              />
            </div>

            {!lockedAccount && (
            <div>
              <div className="flex items-center justify-between mb-2.5">
                <span className="text-xs font-semibold text-slate-200">
                  Running Prop Accounts
                </span>
                <button
                  type="button"
                  onClick={onOpenPropFirms}
                  className="text-xs text-teal-400 hover:underline"
                >
                  Manage all ({accounts.length}) &rarr;
                </button>
              </div>
              {accounts.length === 0 ? (
                <div className="p-4 rounded-lg border border-dashed border-[var(--border-card)] text-center text-xs text-slate-500">
                  No prop accounts configured yet. Add one in Prop Firms or import a CSV.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 font-mono text-xs">
                  {accounts.slice(0, 8).map((acc) => {
                    const st = getAccountLiveStats(acc, trades);
                    return (
                      <div
                        key={acc.id}
                        onClick={() => onInspectAccount(acc.id)}
                        className="p-3 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-card)] hover:border-[var(--border-card-hover)] cursor-pointer transition"
                      >
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <span className="font-semibold text-slate-100 truncate">
                            {acc.name}
                          </span>
                          <span
                            className={
                              st.totalPnl >= 0
                                ? 'text-teal-400 font-semibold'
                                : 'text-rose-400 font-semibold'
                            }
                          >
                            {formatCurrency(st.totalPnl)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-[11px] text-slate-400">
                          <span>{acc.platform || 'Tradovate'}</span>
                          <span>DD Left: {formatCurrency(st.ddRemaining)}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
            )}
          </div>
        )}
      </div>
      )}

      {calendarModal && (
        <CalendarDayModal
          selection={calendarModal}
          trades={filteredTrades}
          reviews={reviews}
          onClose={() => setCalendarModal(null)}
          onSelectTrade={onSelectTrade}
          onSaveCalendarNote={onSaveCalendarNote}
          onNotify={onNotify}
        />
      )}
    </div>
  );
}
