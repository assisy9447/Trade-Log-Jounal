import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Copy,
  Info,
  Loader2,
  NotebookPen,
  RefreshCw,
  Share2,
  Sparkles,
  X,
} from 'lucide-react';
import { JournalReview, Trade } from '../types';
import {
  copyTextToClipboard,
  formatSuggestionCopyText,
  JarvisReviewSuggestion,
  requestJarvisReviewSuggestion,
} from '../utils/reviewSuggestionApi';

export type CalendarModalSelection =
  | { kind: 'daily'; dateKey: string }
  | { kind: 'weekly'; startDate: string; endDate: string; weekNumber: number };

interface CalendarDayModalProps {
  selection: CalendarModalSelection;
  trades: Trade[];
  reviews: JournalReview[];
  onClose: () => void;
  onSelectTrade: (tradeId: string) => void;
  onSaveCalendarNote: (
    kind: 'daily' | 'weekly',
    startDate: string,
    endDate: string,
    text: string
  ) => void;
  onNotify?: (msg: string) => void;
}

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

function parseIso(isoDate: string): Date | null {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return null;
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function formatFullWeekdayDate(isoDate: string): string {
  const dt = parseIso(isoDate);
  if (!dt) return isoDate;
  return dt.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
}

function formatWeekRangeHeading(startIso: string, endIso: string): string {
  const s = parseIso(startIso);
  const e = parseIso(endIso);
  if (!s || !e) return `${startIso} – ${endIso}`;
  if (startIso === endIso) return formatFullWeekdayDate(startIso);
  const sameYear = s.getFullYear() === e.getFullYear();
  const sameMonth = sameYear && s.getMonth() === e.getMonth();
  const startLabel = s.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    ...(sameYear ? {} : { year: 'numeric' }),
  });
  const endLabel = sameMonth
    ? `${e.getDate()}, ${e.getFullYear()}`
    : e.toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      });
  return `${startLabel} – ${endLabel}`;
}

function formatLocalDateTime(isoDate: string, timeStr: string): string {
  if (!isoDate || isoDate.length < 10) return '—';
  const [, m, d] = isoDate.slice(0, 10).split('-').map(Number);
  const mon = MONTHS_SHORT[(m || 1) - 1] || '';
  const parts = (timeStr || '00:00:00').split(':').map(Number);
  const h24 = Number.isFinite(parts[0]) ? parts[0] : 0;
  const min = Number.isFinite(parts[1]) ? parts[1] : 0;
  const sec = Number.isFinite(parts[2]) ? parts[2] : 0;
  const period = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${mon} ${d}, ${h12}:${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')} ${period}`;
}

function formatSignedNetPnl(val: number): string {
  const num = Number(val || 0);
  const sign = num > 0 ? '+' : num < 0 ? '-' : '';
  return `${sign}$${Math.abs(num).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatCompactSigned(val: number): string {
  const num = Number(val || 0);
  const sign = num > 0 ? '+' : num < 0 ? '-' : '';
  return `${sign}$${Math.abs(Math.round(num)).toLocaleString('en-US')}`;
}

function formatDetailedDuration(seconds: number): string {
  const s = Math.max(0, Math.round(Number(seconds || 0)));
  if (s === 0) return '0s';
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const remSec = s % 60;
  if (hrs > 0) {
    return mins > 0 ? `${hrs}h ${mins}m` : `${hrs}h`;
  }
  if (mins > 0) {
    return `${mins}m ${remSec}s`;
  }
  return `${remSec}s`;
}

function formatPrice(val: number): string {
  const num = Number(val || 0);
  if (!num) return '—';
  return num.toFixed(2);
}

function extractNoteText(review?: JournalReview): string {
  if (!review) return '';
  const primaryTextBlock = (review.blocks || []).find(
    (b) => b.type === 'text' && typeof b.content === 'string'
  );
  if (primaryTextBlock) return primaryTextBlock.content;
  const fallback = (review.blocks || [])
    .filter((b) => b.type !== 'divider' && b.type !== 'image' && b.content)
    .map((b) => b.content.trim())
    .filter(Boolean)
    .join('\n');
  return fallback || review.title || '';
}

export function CalendarDayModal({
  selection,
  trades,
  reviews,
  onClose,
  onSelectTrade,
  onSaveCalendarNote,
  onNotify,
}: CalendarDayModalProps) {
  const isWeekly = selection.kind === 'weekly';
  const startDate = isWeekly ? selection.startDate : selection.dateKey;
  const endDate = isWeekly ? selection.endDate : selection.dateKey;
  const selectionKey = `${selection.kind}:${startDate}:${endDate}`;

  const [page, setPage] = useState(1);
  const [rowsPerPage, setRowsPerPage] = useState(10);
  const [pageInput, setPageInput] = useState('1');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Match existing daily or weekly review
  const existingReview = useMemo(() => {
    if (!isWeekly) {
      return reviews.find((r) => r.kind === 'daily' && r.startDate === startDate);
    }
    const exact = reviews.find(
      (r) =>
        r.kind === 'weekly' &&
        r.startDate === startDate &&
        r.endDate === endDate
    );
    if (exact) return exact;
    return reviews.find(
      (r) =>
        r.kind === 'weekly' &&
        r.startDate <= endDate &&
        (r.endDate || r.startDate) >= startDate
    );
  }, [reviews, isWeekly, startDate, endDate]);

  const initialNote = useMemo(
    () => extractNoteText(existingReview),
    [existingReview]
  );
  const [journalText, setJournalText] = useState(initialNote);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [aiSuggestion, setAiSuggestion] = useState<JarvisReviewSuggestion | null>(
    null
  );
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [copiedAi, setCopiedAi] = useState(false);
  const lastSavedRef = useRef(initialNote);
  const saveTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setJournalText(initialNote);
    lastSavedRef.current = initialNote;
    setSaveState('idle');
    setAiSuggestion(null);
    setAiError(null);
    setCopiedAi(false);
  }, [selectionKey, initialNote]);

  // ESC closes the popup
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
      }
    };
  }, []);

  const persistNote = (nextText: string) => {
    if (nextText === lastSavedRef.current) return;
    lastSavedRef.current = nextText;
    onSaveCalendarNote(selection.kind, startDate, endDate, nextText);
    setSaveState('saved');
  };

  const handleJournalChange = (val: string) => {
    setJournalText(val);
    setSaveState('saving');
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
    }
    saveTimerRef.current = window.setTimeout(() => {
      persistNote(val);
    }, 650);
  };

  const handleJournalBlur = () => {
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    persistNote(journalText);
  };

  // Trades in this day or week, sorted newest-first
  const scopedTrades = useMemo(
    () =>
      trades
        .filter((t) =>
          isWeekly
            ? t.date >= startDate && t.date <= endDate
            : t.date === startDate
        )
        .sort(
          (a, b) =>
            (b.date || '').localeCompare(a.date || '') ||
            (b.entryTime || '').localeCompare(a.entryTime || '')
        ),
    [trades, isWeekly, startDate, endDate]
  );

  const summary = useMemo(() => {
    let netPnl = 0;
    let grossWin = 0;
    let grossLoss = 0;
    let wins = 0;
    let losses = 0;
    let be = 0;
    const byDay: Record<string, number> = {};

    scopedTrades.forEach((t) => {
      const p = Number(t.netPnl || 0);
      netPnl += p;
      byDay[t.date] = (byDay[t.date] || 0) + p;
      if (p > 2) {
        wins += 1;
        grossWin += p;
      } else if (p < -2) {
        losses += 1;
        grossLoss += Math.abs(p);
      } else {
        be += 1;
      }
    });

    const dayValues = Object.values(byDay);
    const tradingDays = dayValues.length;
    const winDays = dayValues.filter((v) => v > 2).length;
    const lossDays = dayValues.filter((v) => v < -2).length;
    const bestDay = dayValues.length > 0 ? Math.max(...dayValues) : 0;
    const worstDay = dayValues.length > 0 ? Math.min(...dayValues) : 0;
    const winRate =
      scopedTrades.length > 0 ? (wins / scopedTrades.length) * 100 : 0;
    const profitFactor =
      grossLoss > 0 ? grossWin / grossLoss : grossWin > 0 ? 99 : 0;

    return {
      netPnl,
      wins,
      losses,
      be,
      tradingDays,
      winDays,
      lossDays,
      bestDay,
      worstDay,
      winRate,
      profitFactor,
    };
  }, [scopedTrades]);

  const totalPages = Math.max(1, Math.ceil(scopedTrades.length / rowsPerPage));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const paginatedTrades = useMemo(() => {
    const start = (safePage - 1) * rowsPerPage;
    return scopedTrades.slice(start, start + rowsPerPage);
  }, [scopedTrades, safePage, rowsPerPage]);

  useEffect(() => {
    setPage(1);
    setPageInput('1');
  }, [selectionKey, rowsPerPage]);

  useEffect(() => {
    setPageInput(String(safePage));
  }, [safePage]);

  const handleShareTrade = (e: React.MouseEvent, t: Trade) => {
    e.stopPropagation();
    const side = t.dir === 'LONG' ? 'Long' : 'Short';
    const text = `${t.date} · ${t.account} · ${t.instrument} ${side} (${t.qty}) | Entry ${formatPrice(t.avgEntry)} → Exit ${formatPrice(t.avgExit)} | ${formatDetailedDuration(t.holdSeconds)} | Net P&L: ${formatSignedNetPnl(t.netPnl)}`;
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(text);
    }
    setCopiedId(t.id);
    onNotify?.('Trade summary copied to clipboard');
    window.setTimeout(() => {
      setCopiedId((prev) => (prev === t.id ? null : prev));
    }, 1500);
  };

  const headingTitle = isWeekly
    ? `Week ${selection.weekNumber} · ${formatWeekRangeHeading(startDate, endDate)}`
    : formatFullWeekdayDate(startDate);

  const handleGenerateAiSuggestion = async () => {
    setAiLoading(true);
    setAiError(null);
    setCopiedAi(false);
    try {
      const suggestion = await requestJarvisReviewSuggestion({
        kind: isWeekly ? 'weekly' : 'daily',
        periodLabel: headingTitle,
        startDate,
        endDate,
        trades: scopedTrades,
        currentDraft: {
          notesPreview: journalText.slice(0, 600),
        },
      });
      setAiSuggestion(suggestion);
    } catch (err) {
      setAiError(
        err instanceof Error
          ? err.message
          : 'Unable to generate AI suggestion right now.'
      );
    } finally {
      setAiLoading(false);
    }
  };

  const handleCopyAiSuggestion = async () => {
    if (!aiSuggestion) return;
    const text = formatSuggestionCopyText(aiSuggestion);
    const ok = await copyTextToClipboard(text);
    if (ok) {
      setCopiedAi(true);
      onNotify?.('AI review suggestion copied to clipboard');
      window.setTimeout(() => setCopiedAi(false), 1800);
    }
  };

  const handleUseAiSuggestion = () => {
    if (!aiSuggestion) return;
    const text = formatSuggestionCopyText(aiSuggestion);
    const next = journalText.trim()
      ? `${journalText.trim()}\n\n${text}`
      : text;
    setJournalText(next);
    persistNote(next);
    onNotify?.('Applied AI suggestion to journal');
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Trades and summary for ${headingTitle}`}
      onClick={onClose}
      className="fixed inset-0 z-[60] bg-black/75 backdrop-blur-[2px] flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[940px] max-h-[86vh] flex flex-col bg-[var(--bg-card)] border border-[var(--border-card)] rounded-xl shadow-[0_24px_80px_rgba(0,0,0,0.65)] overflow-hidden"
      >
        {/* TOP HEADER: Full Date / Week Range + Inline Summary + Close X */}
        <div className="px-5 py-3.5 border-b border-[var(--border-card)] flex items-center justify-between gap-3 shrink-0">
          <div className="flex flex-wrap items-baseline gap-2.5 min-w-0">
            <h2 className="text-[15px] font-semibold text-slate-100 tracking-tight truncate">
              {headingTitle}
            </h2>
            <div className="flex items-center gap-1.5 text-xs font-mono tabular-nums text-slate-400">
              <span>
                {scopedTrades.length}{' '}
                {scopedTrades.length === 1 ? 'trade' : 'trades'}
              </span>
              <span>·</span>
              <span
                className={`font-semibold ${
                  summary.netPnl > 0
                    ? 'text-teal-400'
                    : summary.netPnl < 0
                      ? 'text-rose-400'
                      : 'text-slate-200'
                }`}
              >
                {formatSignedNetPnl(summary.netPnl)}
              </span>
              <span>
                ({summary.wins}W / {summary.losses}L
                {summary.be > 0 ? ` / ${summary.be}BE` : ''})
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={isWeekly ? 'Close week summary' : 'Close day summary'}
            title="Close (Esc)"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-[var(--bg-elevated)] transition cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* WEEKLY TELEMETRY STRIP (Shown only in Weekly popup) */}
        {isWeekly && (
          <div className="px-5 py-2.5 border-b border-[var(--border-card)] bg-[var(--bg-canvas)]/45 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs shrink-0">
            <div className="flex items-center justify-between sm:block">
              <div className="text-[10.5px] text-slate-500">Trading days</div>
              <div className="font-mono tabular-nums text-slate-200 font-semibold mt-0.5">
                {summary.tradingDays}{' '}
                <span className="text-[11px] font-normal text-slate-400">
                  ({summary.winDays}W / {summary.lossDays}L)
                </span>
              </div>
            </div>
            <div className="flex items-center justify-between sm:block">
              <div className="text-[10.5px] text-slate-500">Win rate</div>
              <div className="font-mono tabular-nums text-slate-200 font-semibold mt-0.5">
                {summary.winRate.toFixed(1)}%
              </div>
            </div>
            <div className="flex items-center justify-between sm:block">
              <div className="text-[10.5px] text-slate-500">Profit factor</div>
              <div className="font-mono tabular-nums text-slate-200 font-semibold mt-0.5">
                {summary.profitFactor >= 99
                  ? '∞'
                  : summary.profitFactor.toFixed(2)}
              </div>
            </div>
            <div className="flex items-center justify-between sm:block">
              <div className="text-[10.5px] text-slate-500">Best / Worst day</div>
              <div className="font-mono tabular-nums font-semibold mt-0.5">
                {summary.tradingDays === 0 ? (
                  <span className="text-slate-500">—</span>
                ) : (
                  <>
                    <span
                      className={
                        summary.bestDay >= 0 ? 'text-teal-400' : 'text-rose-400'
                      }
                    >
                      {formatCompactSigned(summary.bestDay)}
                    </span>
                    <span className="text-slate-600 mx-1">/</span>
                    <span
                      className={
                        summary.worstDay >= 0 ? 'text-teal-400' : 'text-rose-400'
                      }
                    >
                      {formatCompactSigned(summary.worstDay)}
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>
        )}

        {/* DAY JOURNAL / WEEKLY SUMMARY INPUT AREA */}
        <div className="px-5 pt-3.5 pb-3.5 border-b border-[var(--border-card)] shrink-0 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor="calendar-period-journal-input"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-300"
            >
              <NotebookPen className="w-3.5 h-3.5 text-slate-400" />
              <span>{isWeekly ? 'Weekly summary' : 'Day journal'}</span>
            </label>
            <div className="flex items-center gap-2">
              {saveState === 'saving' && (
                <span className="text-[11px] text-slate-500">Saving…</span>
              )}
              {saveState === 'saved' && (
                <span className="text-[11px] text-teal-400">Saved</span>
              )}
              <button
                type="button"
                disabled={aiLoading}
                onClick={() => void handleGenerateAiSuggestion()}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[var(--bg-elevated)] hover:bg-zinc-800 border border-[var(--border-card)] hover:border-teal-500/40 text-[11px] font-medium text-teal-300 transition cursor-pointer disabled:opacity-55"
              >
                {aiLoading ? (
                  <>
                    <Loader2 className="w-3 h-3 animate-spin" />
                    <span>Thinking…</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-3 h-3" />
                    <span>{aiSuggestion ? 'Refresh AI' : 'AI Suggest'}</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {aiError && (
            <div className="px-3 py-2 rounded-lg bg-rose-500/10 border border-rose-500/30 flex items-center justify-between gap-2 text-[11px] text-rose-300">
              <div className="flex items-center gap-1.5 min-w-0">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{aiError}</span>
              </div>
              <button
                type="button"
                disabled={aiLoading}
                onClick={() => void handleGenerateAiSuggestion()}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-500/20 hover:bg-rose-500/30 text-rose-100 shrink-0 cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" />
                <span>Retry</span>
              </button>
            </div>
          )}

          {aiSuggestion && (
            <div className="p-2.5 rounded-lg bg-[var(--bg-canvas)] border border-teal-500/30 space-y-2 text-[11.5px]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-teal-300 inline-flex items-center gap-1.5">
                  <Sparkles className="w-3 h-3" />
                  <span>Jarvis Suggestion · {aiSuggestion.suggestedTitle}</span>
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleCopyAiSuggestion()}
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded border text-[11px] font-medium transition cursor-pointer ${
                      copiedAi
                        ? 'bg-teal-500/20 border-teal-500/45 text-teal-300'
                        : 'bg-[var(--bg-elevated)] hover:bg-zinc-800 border-[var(--border-card)] text-slate-200'
                    }`}
                  >
                    {copiedAi ? (
                      <>
                        <Check className="w-3 h-3 text-teal-400" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3 text-teal-400" />
                        <span>Copy</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={handleUseAiSuggestion}
                    className="px-2 py-1 rounded bg-teal-500 hover:bg-teal-400 text-slate-950 font-semibold text-[11px] transition cursor-pointer"
                  >
                    Use
                  </button>
                  <button
                    type="button"
                    onClick={() => setAiSuggestion(null)}
                    aria-label="Dismiss AI suggestion"
                    className="p-1 rounded text-slate-500 hover:text-slate-200 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              </div>
              <pre className="whitespace-pre-wrap font-sans text-[11.5px] text-slate-300 leading-relaxed max-h-28 overflow-y-auto select-all">
                {formatSuggestionCopyText(aiSuggestion)}
              </pre>
            </div>
          )}

          <textarea
            id="calendar-period-journal-input"
            rows={2}
            value={journalText}
            onChange={(e) => handleJournalChange(e.target.value)}
            onBlur={handleJournalBlur}
            placeholder={
              isWeekly
                ? 'How did this week go? Key takeaways, best setups, mistakes to eliminate next week...'
                : 'How did today go? Mindset, market conditions, what to repeat or avoid...'
            }
            className="w-full bg-[var(--bg-canvas)] border border-[var(--border-card)] focus:border-[var(--border-card-hover)] rounded-lg px-3.5 py-2.5 text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none resize-y min-h-[46px] leading-relaxed transition"
          />
        </div>

        {/* TRADES TABLE FOR THAT DAY OR WEEK */}
        <div className="flex-1 overflow-y-auto px-5 py-1.5 min-h-[180px]">
          {scopedTrades.length === 0 ? (
            <div className="h-44 flex flex-col items-center justify-center text-center text-xs text-slate-500">
              <span>
                No executions recorded for{' '}
                {isWeekly
                  ? formatWeekRangeHeading(startDate, endDate)
                  : formatFullWeekdayDate(startDate)}
                .
              </span>
              <span className="text-[11px] text-slate-600 mt-1">
                You can still log a{' '}
                {isWeekly ? 'weekly summary' : 'day journal reflection'} above.
              </span>
            </div>
          ) : (
            <div className="w-full overflow-x-auto">
              <table className="w-full text-left text-xs tabular-nums border-collapse">
                <thead>
                  <tr className="text-[11px] font-medium text-slate-400 border-b border-[var(--border-card)]">
                    <th className="py-2.5 pr-3 font-medium whitespace-nowrap">
                      Time (local)
                    </th>
                    <th className="py-2.5 px-2.5 font-medium whitespace-nowrap">
                      Account
                    </th>
                    <th className="py-2.5 px-2.5 font-medium whitespace-nowrap">
                      Contract
                    </th>
                    <th className="py-2.5 px-2.5 font-medium whitespace-nowrap">
                      Side
                    </th>
                    <th className="py-2.5 px-2.5 font-medium whitespace-nowrap">
                      Qty
                    </th>
                    <th className="py-2.5 px-2.5 font-medium whitespace-nowrap">
                      Entry
                    </th>
                    <th className="py-2.5 px-2.5 font-medium whitespace-nowrap">
                      Exit
                    </th>
                    <th className="py-2.5 px-2.5 font-medium whitespace-nowrap">
                      Duration
                    </th>
                    <th className="py-2.5 px-2.5 font-medium whitespace-nowrap">
                      P&amp;L{' '}
                      <span className="text-slate-500 font-normal">(net)</span>
                    </th>
                    <th className="py-2.5 pl-2 text-right font-medium w-[92px]" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-card)]">
                  {paginatedTrades.map((t) => {
                    const isLong = t.dir === 'LONG';
                    const isWin = t.netPnl > 0;
                    const isLoss = t.netPnl < 0;
                    const hasTradeNote =
                      (t.notes || '').trim().length > 0 ||
                      (t.screenshots?.length || 0) > 0;
                    return (
                      <tr
                        key={t.id}
                        onClick={() => onSelectTrade(t.id)}
                        className="hover:bg-[var(--bg-elevated)]/65 cursor-pointer transition-colors group"
                      >
                        <td className="py-3 pr-3 font-mono text-[11.5px] text-slate-300 whitespace-nowrap">
                          {formatLocalDateTime(t.date, t.entryTime)}
                        </td>
                        <td className="py-3 px-2.5 font-mono text-[11.5px] text-slate-300 whitespace-nowrap max-w-[130px] truncate">
                          {t.account}
                        </td>
                        <td className="py-3 px-2.5 font-mono text-[11.5px] font-semibold text-slate-100 whitespace-nowrap">
                          {t.instrument}
                        </td>
                        <td className="py-3 px-2.5 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium ${
                              isLong
                                ? 'bg-teal-500/12 text-teal-400'
                                : 'bg-rose-500/12 text-rose-400'
                            }`}
                          >
                            {isLong ? (
                              <ChevronUp className="w-3 h-3" />
                            ) : (
                              <ChevronDown className="w-3 h-3" />
                            )}
                            <span>{isLong ? 'Long' : 'Short'}</span>
                          </span>
                        </td>
                        <td className="py-3 px-2.5 font-mono text-[11.5px] text-slate-200 whitespace-nowrap">
                          {t.qty}
                        </td>
                        <td className="py-3 px-2.5 font-mono text-[11.5px] text-slate-200 whitespace-nowrap">
                          {formatPrice(t.avgEntry)}
                        </td>
                        <td className="py-3 px-2.5 font-mono text-[11.5px] text-slate-200 whitespace-nowrap">
                          {formatPrice(t.avgExit)}
                        </td>
                        <td className="py-3 px-2.5 font-mono text-[11.5px] text-slate-300 whitespace-nowrap">
                          {formatDetailedDuration(t.holdSeconds)}
                        </td>
                        <td
                          className={`py-3 px-2.5 font-mono text-[11.5px] font-semibold whitespace-nowrap ${
                            isWin
                              ? 'text-teal-400'
                              : isLoss
                                ? 'text-rose-400'
                                : 'text-slate-300'
                          }`}
                        >
                          {formatSignedNetPnl(t.netPnl)}
                        </td>
                        <td
                          className="py-3 pl-2 text-right whitespace-nowrap"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => onSelectTrade(t.id)}
                              title="Inspect trade details"
                              aria-label="Inspect trade details"
                              className="p-1 rounded-md text-slate-400 hover:text-slate-100 hover:bg-[var(--bg-elevated)] transition cursor-pointer"
                            >
                              <Info className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onSelectTrade(t.id)}
                              title={
                                hasTradeNote
                                  ? 'View or edit trade journal notes'
                                  : 'Add trade journal notes'
                              }
                              aria-label="Edit trade journal notes"
                              className={`p-1 rounded-md hover:bg-[var(--bg-elevated)] transition cursor-pointer ${
                                hasTradeNote
                                  ? 'text-teal-400 hover:text-teal-300'
                                  : 'text-slate-400 hover:text-slate-100'
                              }`}
                            >
                              <NotebookPen className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => handleShareTrade(e, t)}
                              title="Copy trade summary"
                              aria-label="Share trade summary"
                              className="p-1 rounded-md text-slate-400 hover:text-slate-100 hover:bg-[var(--bg-elevated)] transition cursor-pointer"
                            >
                              {copiedId === t.id ? (
                                <Check className="w-3.5 h-3.5 text-teal-400" />
                              ) : (
                                <Share2 className="w-3.5 h-3.5" />
                              )}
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
        </div>

        {/* BOTTOM PAGINATION FOOTER */}
        <div className="px-5 py-3 border-t border-[var(--border-card)] flex flex-wrap items-center justify-between gap-3 text-xs text-slate-400 shrink-0">
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              aria-label="Previous page"
              className="p-1.5 rounded-md border border-[var(--border-card)] bg-[var(--bg-elevated)] text-slate-400 hover:text-slate-100 disabled:opacity-35 disabled:cursor-not-allowed transition cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <span className="text-[11.5px] text-slate-400">Page</span>
            <input
              type="text"
              inputMode="numeric"
              aria-label="Current page"
              value={pageInput}
              onChange={(e) => setPageInput(e.target.value)}
              onBlur={() => {
                const parsed = parseInt(pageInput, 10);
                if (Number.isFinite(parsed) && parsed >= 1) {
                  setPage(Math.min(totalPages, parsed));
                } else {
                  setPageInput(String(safePage));
                }
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  const parsed = parseInt(pageInput, 10);
                  if (Number.isFinite(parsed) && parsed >= 1) {
                    setPage(Math.min(totalPages, parsed));
                  } else {
                    setPageInput(String(safePage));
                  }
                }
              }}
              className="w-9 text-center py-0.5 rounded-md bg-[var(--bg-canvas)] border border-[var(--border-card)] text-slate-100 font-mono text-[11.5px] tabular-nums focus:outline-none focus:border-[var(--border-card-hover)]"
            />
            <span className="text-[11.5px] text-slate-400 font-mono tabular-nums">
              of {totalPages}
            </span>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              aria-label="Next page"
              className="p-1.5 rounded-md border border-[var(--border-card)] bg-[var(--bg-elevated)] text-slate-400 hover:text-slate-100 disabled:opacity-35 disabled:cursor-not-allowed transition cursor-pointer"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex items-center gap-3 text-[11.5px]">
            <select
              aria-label="Rows per page"
              value={rowsPerPage}
              onChange={(e) => setRowsPerPage(Number(e.target.value))}
              className="bg-[var(--bg-canvas)] border border-[var(--border-card)] rounded-md px-2.5 py-1 text-[11.5px] text-slate-200 focus:outline-none focus:border-[var(--border-card-hover)] cursor-pointer"
            >
              <option value={10}>10 rows</option>
              <option value={20}>20 rows</option>
              <option value={50}>50 rows</option>
            </select>
            <span className="font-mono tabular-nums text-slate-400">
              {scopedTrades.length}{' '}
              {scopedTrades.length === 1 ? 'record' : 'records'}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
