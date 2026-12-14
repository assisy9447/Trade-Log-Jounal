import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowUpRight,
  CornerDownLeft,
  Loader2,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Target,
  TrendingUp,
  X,
} from 'lucide-react';
import { DisciplineRule, GroupSummary, Metrics, SummaryRow } from '../types';
import { formatCurrency } from '../utils/analytics';

export interface RuleMatrixItem {
  rule: DisciplineRule;
  yesStats: GroupSummary;
  noStats: GroupSummary;
}

export interface BreakdownDataBundle {
  tagRows: SummaryRow[];
  sessionRows: SummaryRow[];
  instRows: SummaryRow[];
  dirRows: SummaryRow[];
  hourRows: SummaryRow[];
  weekdayRows: SummaryRow[];
  holdRows: SummaryRow[];
  sizeRows: SummaryRow[];
  ruleMatrix: RuleMatrixItem[];
}

export interface JarvisSummaryResult {
  headline: string;
  coreEdge: string;
  primaryLeak: string;
  riskNote: string;
  actionPlan: string[];
}

interface DataEvidenceChip {
  label: string;
  value: string;
  sub: string;
  tone: 'profit' | 'loss' | 'neutral';
}

interface DataEvidenceBlock {
  heading: string;
  items: DataEvidenceChip[];
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  evidence?: DataEvidenceBlock;
  error?: boolean;
  retryPrompt?: string;
}

interface SampleQuestion {
  id: string;
  category: string;
  prompt: string;
  hint: string;
}

export interface JarvisBreakdownProps {
  accountLabel: string;
  metrics: Metrics;
  periodGroup: 'Daily' | 'Weekly' | 'Monthly' | 'Yearly';
  periodRows: SummaryRow[];
  breakdownData: BreakdownDataBundle;
  totalTrades: number;
}

function compactRows(rows: SummaryRow[], limit = 12) {
  return rows
    .filter((r) => r.trades > 0)
    .slice(0, limit)
    .map((r) => ({
      segment: r.label,
      trades: r.trades,
      wins: r.wins,
      losses: r.losses,
      winRatePct: Number(r.winRate.toFixed(1)),
      netPnl: Number(r.netPnl.toFixed(2)),
      avgWin: Number(r.avgWin.toFixed(2)),
      avgLoss: Number(r.avgLoss.toFixed(2)),
      expectancy: Number(r.expectancy.toFixed(2)),
      profitFactor: r.profitFactor >= 99 ? 'inf' : Number(r.profitFactor.toFixed(2)),
      maxDD: Number(r.maxDD.toFixed(2)),
    }));
}

function buildBreakdownSnapshot(
  metrics: Metrics,
  periodGroup: string,
  periodRows: SummaryRow[],
  breakdownData: BreakdownDataBundle
) {
  return {
    overview: {
      totalTrades: metrics.totalTrades,
      wins: metrics.wins,
      losses: metrics.losses,
      breakeven: metrics.breakeven,
      winRatePct: Number(metrics.winRate.toFixed(2)),
      grossPnl: Number(metrics.grossPnl.toFixed(2)),
      totalCommissions: Number(metrics.totalFees.toFixed(2)),
      netPnl: Number(metrics.netPnl.toFixed(2)),
      avgWin: Number(metrics.avgWin.toFixed(2)),
      avgLoss: Number(metrics.avgLoss.toFixed(2)),
      winLossRatio: Number(metrics.winLossRatio.toFixed(2)),
      profitFactor:
        metrics.profitFactor >= 99 ? 'inf' : Number(metrics.profitFactor.toFixed(2)),
      expectancyDollar: Number(metrics.expectancyDollar.toFixed(2)),
      expectancyR: Number(metrics.expectancyR.toFixed(2)),
      largestWin: Number(metrics.largestWin.toFixed(2)),
      largestLoss: Number(metrics.largestLoss.toFixed(2)),
      maxConsecWins: metrics.maxConsecWins,
      maxConsecLosses: metrics.maxConsecLosses,
      maxDrawdownDollar: Number(metrics.maxDrawdownDollar.toFixed(2)),
      maxDrawdownPct: Number(metrics.maxDrawdownPct.toFixed(2)),
      sharpeRatio: Number(metrics.sharpeRatio.toFixed(2)),
      sortinoRatio: Number(metrics.sortinoRatio.toFixed(2)),
      kellyPct: Number(metrics.kellyPct.toFixed(2)),
      riskOfRuinPct: Number(metrics.riskOfRuinPct.toFixed(2)),
    },
    periods: {
      grouping: periodGroup,
      recent: compactRows(periodRows, 14),
    },
    breakdowns: {
      byStrategyTag: compactRows(breakdownData.tagRows, 12),
      bySession: compactRows(breakdownData.sessionRows, 10),
      byInstrument: compactRows(breakdownData.instRows, 12),
      byDirection: compactRows(breakdownData.dirRows, 4),
      byEntryHour: compactRows(breakdownData.hourRows, 24),
      byWeekday: compactRows(breakdownData.weekdayRows, 7),
      byHoldingDuration: compactRows(breakdownData.holdRows, 8),
      byContractSize: compactRows(breakdownData.sizeRows, 10),
    },
    disciplineRules: breakdownData.ruleMatrix
      .filter((r) => r.yesStats.trades > 0 || r.noStats.trades > 0)
      .slice(0, 14)
      .map(({ rule, yesStats, noStats }) => ({
        rule: rule.label,
        category: rule.category,
        yesTrades: yesStats.trades,
        yesWinRatePct: Number(yesStats.winRate.toFixed(1)),
        yesNetPnl: Number(yesStats.netPnl.toFixed(2)),
        noTrades: noStats.trades,
        noWinRatePct: Number(noStats.winRate.toFixed(1)),
        noNetPnl: Number(noStats.netPnl.toFixed(2)),
      })),
  };
}

function buildSampleQuestions(
  metrics: Metrics,
  breakdownData: BreakdownDataBundle
): SampleQuestion[] {
  const activeSessions = breakdownData.sessionRows.filter((r) => r.trades > 0);
  const activeHours = breakdownData.hourRows.filter((r) => r.trades > 0);
  const activeDays = breakdownData.weekdayRows.filter((r) => r.trades > 0);
  const activeInsts = breakdownData.instRows.filter((r) => r.trades > 0);
  const activeTags = breakdownData.tagRows.filter((r) => r.trades > 0);
  const activeSizes = breakdownData.sizeRows.filter((r) => r.trades > 0);
  const activeRules = breakdownData.ruleMatrix.filter(
    (r) => r.yesStats.trades > 0 && r.noStats.trades > 0
  );

  const bestSession = [...activeSessions].sort((a, b) => b.netPnl - a.netPnl)[0];
  const bestInst = [...activeInsts].sort((a, b) => b.netPnl - a.netPnl)[0];
  const bestTag = [...activeTags].sort((a, b) => b.netPnl - a.netPnl)[0];

  const worstHour = [...activeHours].sort((a, b) => a.netPnl - b.netPnl)[0];
  const worstDay = [...activeDays].sort((a, b) => a.netPnl - b.netPnl)[0];
  const worstRule = [...activeRules].sort(
    (a, b) => a.noStats.netPnl - b.noStats.netPnl
  )[0];

  const questions: SampleQuestion[] = [];

  // 1. Leak Audit
  if (worstHour && worstHour.netPnl < 0) {
    questions.push({
      id: 'leak-hour',
      category: 'Leak Audit',
      prompt: `Why am I losing money around ${worstHour.label} (${formatCurrency(worstHour.netPnl)}) and what else is leaking P&L?`,
      hint: `${worstHour.trades} trades · ${worstHour.winRate.toFixed(0)}% WR`,
    });
  } else if (worstDay && worstDay.netPnl < 0) {
    questions.push({
      id: 'leak-day',
      category: 'Leak Audit',
      prompt: `Audit my losing ${worstDay.label} sessions (${formatCurrency(worstDay.netPnl)}) and tell me how to plug my biggest leaks.`,
      hint: `${worstDay.trades} trades · ${worstDay.winRate.toFixed(0)}% WR`,
    });
  } else {
    questions.push({
      id: 'leak-general',
      category: 'Leak Audit',
      prompt: 'Where is my biggest hidden P&L leak across entry hours, weekdays, and holding durations?',
      hint: 'Full segment leak scan',
    });
  }

  // 2. Strongest Edge Scaler
  if (bestSession && bestSession.netPnl > 0) {
    questions.push({
      id: 'scale-edge',
      category: 'Scale Edge',
      prompt: `How can I press my edge during ${bestSession.label} (${formatCurrency(bestSession.netPnl)}, ${bestSession.winRate.toFixed(0)}% WR) without raising drawdown?`,
      hint: `${bestSession.trades} trades · PF ${bestSession.profitFactor >= 99 ? '∞' : bestSession.profitFactor.toFixed(1)}`,
    });
  } else if (bestInst && bestInst.netPnl > 0) {
    questions.push({
      id: 'scale-inst',
      category: 'Scale Edge',
      prompt: `Break down why ${bestInst.label} (${formatCurrency(bestInst.netPnl)}) works best for me and how to replicate it.`,
      hint: `${bestInst.trades} trades · ${bestInst.winRate.toFixed(0)}% WR`,
    });
  } else if (bestTag && bestTag.netPnl > 0) {
    questions.push({
      id: 'scale-tag',
      category: 'Scale Edge',
      prompt: `Analyze my top strategy ${bestTag.label} (${formatCurrency(bestTag.netPnl)}) and show how to focus more on it.`,
      hint: `${bestTag.trades} trades · ${bestTag.winRate.toFixed(0)}% WR`,
    });
  } else {
    questions.push({
      id: 'find-edge',
      category: 'Edge Finder',
      prompt: 'Which strategy tags, sessions, and instruments show the clearest positive expectancy in my data?',
      hint: 'Best segment identification',
    });
  }

  // 3. Long vs Short Bias
  const longRow = breakdownData.dirRows.find((r) => r.label === 'LONG');
  const shortRow = breakdownData.dirRows.find((r) => r.label === 'SHORT');
  if (longRow && shortRow && (longRow.trades > 0 || shortRow.trades > 0)) {
    questions.push({
      id: 'dir-bias',
      category: 'Direction',
      prompt: `Compare my Long (${formatCurrency(longRow.netPnl)}) vs Short (${formatCurrency(shortRow.netPnl)}) execution and diagnose the gap.`,
      hint: `L: ${longRow.winRate.toFixed(0)}% WR · S: ${shortRow.winRate.toFixed(0)}% WR`,
    });
  } else {
    questions.push({
      id: 'dir-general',
      category: 'Direction',
      prompt: 'Compare my Long vs Short performance and recommend any directional filter.',
      hint: 'Directional edge analysis',
    });
  }

  // 4. Sizing & Hold Time
  if (activeSizes.length > 1) {
    questions.push({
      id: 'size-hold',
      category: 'Sizing & Hold',
      prompt: 'Which contract size and holding duration deliver my highest expectancy and lowest drawdown?',
      hint: `${activeSizes.length} contract size tiers`,
    });
  } else {
    questions.push({
      id: 'hold-opt',
      category: 'Hold Time',
      prompt: 'Compare my winning vs losing hold durations — am I cutting winners early or holding losers too long?',
      hint: `Avg W ${formatCurrency(metrics.avgWin)} / L ${formatCurrency(-metrics.avgLoss)}`,
    });
  }

  // 5. Discipline Rules
  if (worstRule) {
    questions.push({
      id: 'discipline-rule',
      category: 'Discipline',
      prompt: `How much is breaking "${worstRule.rule.label}" costing me, and which discipline rules matter most?`,
      hint: `No: ${formatCurrency(worstRule.noStats.netPnl)} vs Yes: ${formatCurrency(worstRule.yesStats.netPnl)}`,
    });
  } else {
    questions.push({
      id: 'discipline-general',
      category: 'Discipline',
      prompt: 'Evaluate my Discipline Rules matrix and highlight which rule compliance drives the biggest win rate jump.',
      hint: 'Yes vs No edge attribution',
    });
  }

  // 6. Concrete Playbook
  questions.push({
    id: 'playbook',
    category: 'Game Plan',
    prompt: 'Build a strict 3-rule risk and execution checklist for my next trading session based on all my breakdown data.',
    hint: `PF ${metrics.profitFactor >= 99 ? '∞' : metrics.profitFactor.toFixed(2)} · Max DD ${formatCurrency(-metrics.maxDrawdownDollar)}`,
  });

  return questions.slice(0, 6);
}

function rowsToEvidenceChips(
  rows: SummaryRow[],
  limit = 4
): DataEvidenceChip[] {
  return rows
    .filter((r) => r.trades > 0)
    .sort((a, b) => Math.abs(b.netPnl) - Math.abs(a.netPnl))
    .slice(0, limit)
    .map((r) => ({
      label: r.label,
      value: formatCurrency(r.netPnl),
      sub: `${r.trades}t · ${r.winRate.toFixed(0)}% WR`,
      tone: r.netPnl > 0 ? 'profit' : r.netPnl < 0 ? 'loss' : 'neutral',
    }));
}

function extractRealDataEvidence(
  question: string,
  metrics: Metrics,
  periodRows: SummaryRow[],
  breakdownData: BreakdownDataBundle
): DataEvidenceBlock {
  const q = question.toLowerCase();

  if (q.includes('hour') || q.includes(':00') || q.includes('time of day')) {
    const chips = rowsToEvidenceChips(breakdownData.hourRows, 4);
    if (chips.length > 0) {
      return { heading: 'Real Data · Entry Hours', items: chips };
    }
  }
  if (
    q.includes('monday') ||
    q.includes('tuesday') ||
    q.includes('wednesday') ||
    q.includes('thursday') ||
    q.includes('friday') ||
    q.includes('weekday') ||
    q.includes('day of week')
  ) {
    const chips = rowsToEvidenceChips(breakdownData.weekdayRows, 5);
    if (chips.length > 0) {
      return { heading: 'Real Data · Weekdays', items: chips };
    }
  }
  if (q.includes('long') || q.includes('short') || q.includes('direction') || q.includes('bias')) {
    const chips = rowsToEvidenceChips(breakdownData.dirRows, 2);
    if (chips.length > 0) {
      return { heading: 'Real Data · Direction (Long vs Short)', items: chips };
    }
  }
  if (q.includes('session') || q.includes('ny am') || q.includes('ny pm') || q.includes('london') || q.includes('asia')) {
    const chips = rowsToEvidenceChips(breakdownData.sessionRows, 4);
    if (chips.length > 0) {
      return { heading: 'Real Data · Trading Sessions', items: chips };
    }
  }
  if (q.includes('size') || q.includes('contract') || q.includes('lot') || q.includes('qty')) {
    const chips = rowsToEvidenceChips(breakdownData.sizeRows, 4);
    if (chips.length > 0) {
      return { heading: 'Real Data · Contract Size', items: chips };
    }
  }
  if (q.includes('hold') || q.includes('duration') || q.includes('early') || q.includes('cutting')) {
    const chips = rowsToEvidenceChips(breakdownData.holdRows, 4);
    if (chips.length > 0) {
      return { heading: 'Real Data · Holding Duration', items: chips };
    }
  }
  if (q.includes('instrument') || q.includes('symbol') || q.includes('nq') || q.includes('es') || q.includes('mnq')) {
    const chips = rowsToEvidenceChips(breakdownData.instRows, 4);
    if (chips.length > 0) {
      return { heading: 'Real Data · Instruments', items: chips };
    }
  }
  if (q.includes('strategy') || q.includes('tag') || q.includes('setup')) {
    const chips = rowsToEvidenceChips(breakdownData.tagRows, 4);
    if (chips.length > 0) {
      return { heading: 'Real Data · Strategy Tags', items: chips };
    }
  }
  if (q.includes('discipline') || q.includes('rule') || q.includes('breaking')) {
    const ruleChips = breakdownData.ruleMatrix
      .filter((r) => r.yesStats.trades > 0 || r.noStats.trades > 0)
      .sort(
        (a, b) =>
          Math.abs(b.yesStats.netPnl - b.noStats.netPnl) -
          Math.abs(a.yesStats.netPnl - a.noStats.netPnl)
      )
      .slice(0, 3)
      .map(({ rule, yesStats, noStats }): DataEvidenceChip => ({
        label: rule.label,
        value: `Y ${formatCurrency(yesStats.netPnl)}`,
        sub: `N ${formatCurrency(noStats.netPnl)} (${noStats.trades}t)`,
        tone: yesStats.netPnl >= noStats.netPnl ? 'profit' : 'loss',
      }));
    if (ruleChips.length > 0) {
      return { heading: 'Real Data · Discipline Rules Impact', items: ruleChips };
    }
  }
  if (q.includes('period') || q.includes('week') || q.includes('month') || q.includes('daily')) {
    const chips = rowsToEvidenceChips(periodRows, 4);
    if (chips.length > 0) {
      return { heading: 'Real Data · Top Periods', items: chips };
    }
  }

  // Default: Real Core Portfolio Snapshot
  return {
    heading: 'Real Data · Portfolio Snapshot',
    items: [
      {
        label: 'Net P&L',
        value: formatCurrency(metrics.netPnl),
        sub: `${metrics.totalTrades} trades`,
        tone: metrics.netPnl >= 0 ? 'profit' : 'loss',
      },
      {
        label: 'Win Rate',
        value: `${metrics.winRate.toFixed(1)}%`,
        sub: `${metrics.wins}W / ${metrics.losses}L`,
        tone: metrics.winRate >= 50 ? 'profit' : 'neutral',
      },
      {
        label: 'Profit Factor',
        value: metrics.profitFactor >= 99 ? '∞' : metrics.profitFactor.toFixed(2),
        sub: `Exp ${formatCurrency(metrics.expectancyDollar)}`,
        tone: metrics.profitFactor >= 1.5 ? 'profit' : 'neutral',
      },
      {
        label: 'Max Drawdown',
        value: formatCurrency(-metrics.maxDrawdownDollar),
        sub: `${metrics.maxDrawdownPct.toFixed(1)}%`,
        tone: metrics.maxDrawdownDollar > 0 ? 'loss' : 'neutral',
      },
    ],
  };
}

/** Safe, clean Markdown renderer for Jarvis replies (bold, inline code, bullet lists) */
function JarvisFormattedText({ text }: { text: string }) {
  const lines = text.split('\n');

  const renderInline = (line: string) => {
    const tokens = line.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
    return tokens.map((tok, i) => {
      if (tok.startsWith('**') && tok.endsWith('**') && tok.length > 4) {
        return (
          <strong key={i} className="font-semibold text-slate-100">
            {tok.slice(2, -2)}
          </strong>
        );
      }
      if (tok.startsWith('`') && tok.endsWith('`') && tok.length > 2) {
        return (
          <code
            key={i}
            className="px-1.5 py-0.5 rounded bg-[var(--bg-canvas)] border border-[var(--border-card)] font-mono text-[11px] text-teal-300"
          >
            {tok.slice(1, -1)}
          </code>
        );
      }
      return <React.Fragment key={i}>{tok}</React.Fragment>;
    });
  };

  return (
    <div className="space-y-1.5 text-[12.5px] leading-relaxed text-slate-300">
      {lines.map((rawLine, idx) => {
        const line = rawLine.trim();
        if (!line) return <div key={idx} className="h-1" />;

        if (line.startsWith('### ') || line.startsWith('## ')) {
          return (
            <div
              key={idx}
              className="text-xs font-semibold text-slate-100 pt-1 tracking-tight"
            >
              {renderInline(line.replace(/^#{2,3}\s+/, ''))}
            </div>
          );
        }

        if (/^[-*•]\s+/.test(line)) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-0.5">
              <span className="w-1.5 h-1.5 rounded-full bg-teal-400 mt-[7px] shrink-0" />
              <span className="flex-1">
                {renderInline(line.replace(/^[-*•]\s+/, ''))}
              </span>
            </div>
          );
        }

        const numMatch = line.match(/^(\d+)\.\s+(.*)$/);
        if (numMatch) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-0.5">
              <span className="font-mono text-[11px] font-semibold text-teal-400 mt-0.5 shrink-0">
                {numMatch[1]}.
              </span>
              <span className="flex-1">{renderInline(numMatch[2])}</span>
            </div>
          );
        }

        return <p key={idx}>{renderInline(line)}</p>;
      })}
    </div>
  );
}

/** Animated Holographic Jarvis Core Emblem */
function JarvisOrbCore({
  size = 'md',
  thinking = false,
}: {
  size?: 'sm' | 'md' | 'lg';
  thinking?: boolean;
}) {
  const dims =
    size === 'sm'
      ? 'w-7 h-7'
      : size === 'lg'
        ? 'w-14 h-14'
        : 'w-10 h-10';
  const innerDims =
    size === 'sm'
      ? 'w-2.5 h-2.5'
      : size === 'lg'
        ? 'w-5 h-5'
        : 'w-3.5 h-3.5';

  return (
    <div
      className={`relative ${dims} rounded-full flex items-center justify-center shrink-0`}
    >
      {/* Ambient Pulse Glow */}
      <motion.span
        aria-hidden="true"
        animate={{
          scale: thinking ? [1, 1.35, 1] : [1, 1.15, 1],
          opacity: thinking ? [0.45, 0.85, 0.45] : [0.22, 0.45, 0.22],
        }}
        transition={{
          duration: thinking ? 1.1 : 2.8,
          repeat: Infinity,
          ease: 'easeInOut',
        }}
        className="absolute inset-0 rounded-full blur-md"
        style={{ backgroundColor: 'var(--profit-color)' }}
      />

      {/* Outer Rotating Tech Arc */}
      <motion.svg
        viewBox="0 0 48 48"
        className="absolute inset-0 w-full h-full"
        animate={{ rotate: 360 }}
        transition={{
          duration: thinking ? 2.2 : 9,
          repeat: Infinity,
          ease: 'linear',
        }}
      >
        <circle
          cx="24"
          cy="24"
          r="21"
          fill="none"
          stroke="var(--profit-color)"
          strokeWidth="1.6"
          strokeDasharray="24 12 8 12"
          strokeLinecap="round"
          opacity="0.85"
        />
      </motion.svg>

      {/* Inner Counter-Rotating Ring */}
      <motion.svg
        viewBox="0 0 48 48"
        className="absolute inset-1 w-[calc(100%-8px)] h-[calc(100%-8px)]"
        animate={{ rotate: -360 }}
        transition={{
          duration: thinking ? 1.6 : 6,
          repeat: Infinity,
          ease: 'linear',
        }}
      >
        <circle
          cx="24"
          cy="24"
          r="18"
          fill="none"
          stroke="var(--profit-color-bright)"
          strokeWidth="1.2"
          strokeDasharray="10 14"
          strokeLinecap="round"
          opacity="0.65"
        />
      </motion.svg>

      {/* Center Core Sphere */}
      <div className="relative rounded-full bg-[var(--bg-canvas)] border border-teal-400/50 p-1.5 flex items-center justify-center shadow-inner">
        <motion.span
          animate={{
            scale: thinking ? [0.85, 1.25, 0.85] : [0.95, 1.08, 0.95],
          }}
          transition={{
            duration: thinking ? 0.8 : 2.2,
            repeat: Infinity,
            ease: 'easeInOut',
          }}
          className={`${innerDims} rounded-full`}
          style={{
            background:
              'radial-gradient(circle at 35% 35%, var(--profit-color-bright), var(--profit-color))',
          }}
        />
      </div>
    </div>
  );
}

export function JarvisBreakdownAssistant({
  accountLabel,
  metrics,
  periodGroup,
  periodRows,
  breakdownData,
  totalTrades,
}: JarvisBreakdownProps) {
  // Inline AI Summary State
  const [summary, setSummary] = useState<JarvisSummaryResult | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [summaryError, setSummaryError] = useState<string | null>(null);

  // Floating Corner Bubble -> Center Modal State
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputValue, setInputValue] = useState('');
  const [chatLoading, setChatLoading] = useState(false);
  const [showQuickPrompts, setShowQuickPrompts] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const snapshot = useMemo(
    () =>
      buildBreakdownSnapshot(metrics, periodGroup, periodRows, breakdownData),
    [metrics, periodGroup, periodRows, breakdownData]
  );

  const sampleQuestions = useMemo(
    () => buildSampleQuestions(metrics, breakdownData),
    [metrics, breakdownData]
  );

  // Reset cached summary when account scope or trade count changes
  useEffect(() => {
    setSummary(null);
    setSummaryError(null);
  }, [accountLabel, totalTrades]);

  // ESC closes the center Jarvis console back to corner bubble
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setIsOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen]);

  // Auto-scroll chat to bottom
  useEffect(() => {
    if (isOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, chatLoading, isOpen]);

  // Focus input slightly after modal animates to center
  useEffect(() => {
    if (!isOpen) return;
    const t = window.setTimeout(() => inputRef.current?.focus(), 220);
    return () => window.clearTimeout(t);
  }, [isOpen]);

  const handleGenerateSummary = async () => {
    if (totalTrades === 0) {
      setSummaryError(
        'Log or import trades first so Jarvis can analyze your real breakdown data.'
      );
      return;
    }
    setSummaryLoading(true);
    setSummaryError(null);
    try {
      const res = await fetch('/api/jarvis/summary', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accountLabel, snapshot }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(
          data.error || `Jarvis summary request failed (${res.status})`
        );
      }
      if (!data.summary) {
        throw new Error('Jarvis returned an invalid summary payload.');
      }
      setSummary(data.summary as JarvisSummaryResult);
    } catch (err) {
      setSummaryError(
        err instanceof Error
          ? err.message
          : 'Unable to generate Jarvis summary right now.'
      );
    } finally {
      setSummaryLoading(false);
    }
  };

  const handleSendQuestion = async (rawPrompt?: string) => {
    const prompt = (rawPrompt ?? inputValue).trim();
    if (!prompt || chatLoading) return;

    const userMsg: ChatMessage = {
      id: `u_${Date.now()}`,
      role: 'user',
      content: prompt,
    };
    const evidence = extractRealDataEvidence(
      prompt,
      metrics,
      periodRows,
      breakdownData
    );

    const historyForApi = messages
      .filter((m) => !m.error)
      .slice(-8)
      .map((m) => ({ role: m.role, content: m.content }));

    setMessages((prev) => [...prev, userMsg]);
    setInputValue('');
    setShowQuickPrompts(false);
    setChatLoading(true);

    try {
      const res = await fetch('/api/jarvis/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accountLabel,
          snapshot,
          history: historyForApi,
          message: prompt,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(
          data.error || `Jarvis chat request failed (${res.status})`
        );
      }
      const replyText = String(data.reply || '').trim();
      if (!replyText) {
        throw new Error('Jarvis returned an empty answer.');
      }
      setMessages((prev) => [
        ...prev,
        {
          id: `a_${Date.now()}`,
          role: 'assistant',
          content: replyText,
          evidence,
        },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `e_${Date.now()}`,
          role: 'assistant',
          content:
            err instanceof Error
              ? err.message
              : 'Jarvis could not complete this request. Please try again.',
          evidence,
          error: true,
          retryPrompt: prompt,
        },
      ]);
    } finally {
      setChatLoading(false);
    }
  };

  const openJarvisWithPrompt = (prompt?: string) => {
    setIsOpen(true);
    if (prompt) {
      window.setTimeout(() => {
        void handleSendQuestion(prompt);
      }, 260);
    }
  };

  return (
    <>
      {/* 1. INLINE AI SUMMARY CARD INSIDE BREAKDOWNS TAB */}
      <div className="glass-card rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <JarvisOrbCore size="sm" thinking={summaryLoading} />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-semibold text-slate-100">
                  Jarvis AI Breakdown Summary
                </h2>
                <span className="text-[11px] font-mono text-slate-400">
                  {accountLabel} · {totalTrades}{' '}
                  {totalTrades === 1 ? 'trade' : 'trades'}
                </span>
              </div>
              <p className="text-xs text-slate-400 truncate mt-0.5">
                Real-data performance diagnosis across your metrics, periods, breakdowns &amp; discipline rules.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => openJarvisWithPrompt()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--bg-elevated)] hover:bg-zinc-800 border border-[var(--border-card)] hover:border-[var(--border-card-hover)] text-slate-200 font-medium transition cursor-pointer whitespace-nowrap"
            >
              <Sparkles className="w-3.5 h-3.5 text-teal-400" />
              <span>Ask Jarvis</span>
            </button>
            <button
              type="button"
              disabled={summaryLoading}
              onClick={handleGenerateSummary}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal-500 hover:bg-teal-400 disabled:opacity-60 text-slate-950 font-semibold transition cursor-pointer whitespace-nowrap"
            >
              {summaryLoading ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Analyzing…</span>
                </>
              ) : (
                <>
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>{summary ? 'Refresh Summary' : 'Generate AI Summary'}</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Error State */}
        {summaryError && (
          <div className="p-3.5 rounded-lg bg-rose-500/10 border border-rose-500/30 flex items-center justify-between gap-3 text-xs text-rose-300">
            <div className="flex items-start gap-2.5 min-w-0">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{summaryError}</span>
            </div>
            <button
              type="button"
              disabled={summaryLoading}
              onClick={handleGenerateSummary}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-rose-100 font-medium transition cursor-pointer shrink-0 disabled:opacity-50"
            >
              <RefreshCw className="w-3 h-3" />
              <span>Retry</span>
            </button>
          </div>
        )}

        {/* Generated Structured Summary */}
        {summary ? (
          <div className="space-y-3.5 pt-1">
            <div className="p-3.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-card)] text-xs sm:text-[13px] text-slate-100 font-medium leading-relaxed">
              {summary.headline}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
              <div className="p-3.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-card)] space-y-1.5">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-teal-400">
                  <TrendingUp className="w-3.5 h-3.5" />
                  <span>Core Edge</span>
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">
                  {summary.coreEdge}
                </p>
              </div>

              <div className="p-3.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-card)] space-y-1.5">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-rose-400">
                  <ShieldAlert className="w-3.5 h-3.5" />
                  <span>Primary Leak</span>
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">
                  {summary.primaryLeak}
                </p>
              </div>

              <div className="p-3.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-card)] space-y-1.5">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-400">
                  <Target className="w-3.5 h-3.5" />
                  <span>Risk &amp; Drawdown</span>
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">
                  {summary.riskNote}
                </p>
              </div>
            </div>

            {Array.isArray(summary.actionPlan) && summary.actionPlan.length > 0 && (
              <div className="p-3.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-card)]">
                <div className="text-[11px] font-medium uppercase tracking-[0.1em] text-slate-500 mb-2">
                  Next-Session Action Plan
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                  {summary.actionPlan.slice(0, 3).map((step, i) => (
                    <div
                      key={i}
                      className="flex items-start gap-2 text-xs text-slate-200 leading-snug"
                    >
                      <span className="w-5 h-5 rounded-md bg-teal-500/15 text-teal-400 font-mono text-[11px] font-semibold flex items-center justify-center shrink-0 mt-0.5">
                        {i + 1}
                      </span>
                      <span>{step}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : (
          !summaryLoading &&
          !summaryError && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className="text-[11px] text-slate-500 mr-1">
                Quick ask Jarvis:
              </span>
              {sampleQuestions.slice(0, 3).map((q) => (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => openJarvisWithPrompt(q.prompt)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[var(--bg-canvas)] hover:bg-[var(--bg-elevated)] border border-[var(--border-card)] hover:border-[var(--border-card-hover)] text-[11.5px] text-slate-300 hover:text-slate-100 transition cursor-pointer max-w-full"
                >
                  <span className="text-teal-400 font-mono text-[10px] shrink-0">
                    {q.category}
                  </span>
                  <span className="truncate max-w-[260px]">{q.prompt}</span>
                  <ArrowUpRight className="w-3 h-3 text-slate-500 shrink-0" />
                </button>
              ))}
            </div>
          )
        )}
      </div>

      {/* 2. FLOATING CORNER JARVIS BUBBLE -> ANIMATES TO CENTER OF SCREEN */}
      <AnimatePresence>
        {!isOpen && (
          <motion.button
            key="jarvis-corner-orb"
            layoutId="jarvis-command-shell"
            type="button"
            onClick={() => setIsOpen(true)}
            initial={{ opacity: 0, scale: 0.75, y: 24 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.85 }}
            whileHover={{ scale: 1.05, y: -2 }}
            whileTap={{ scale: 0.95 }}
            transition={{ type: 'spring', stiffness: 320, damping: 24 }}
            aria-label="Open Jarvis AI Trading Coach"
            className="fixed bottom-6 right-6 z-40 group flex items-center gap-3 pl-2.5 pr-4 py-2 rounded-full bg-[var(--bg-card)]/95 backdrop-blur-md border border-teal-500/40 hover:border-teal-400/75 shadow-[0_14px_40px_rgba(0,0,0,0.65)] cursor-pointer"
          >
            <JarvisOrbCore size="md" thinking={chatLoading} />
            <div className="text-left pr-0.5">
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-semibold text-slate-100 tracking-wide">
                  Jarvis
                </span>
                <span className="w-1.5 h-1.5 rounded-full bg-teal-400 animate-pulse" />
              </div>
              <div className="text-[10.5px] text-slate-400 group-hover:text-slate-200 transition-colors">
                Ask about your data
              </div>
            </div>
          </motion.button>
        )}
      </AnimatePresence>

      {/* 3. CENTERED JARVIS COMMAND CONSOLE (SPRING MORPH FROM CORNER ORB) */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            key="jarvis-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.22 }}
            onClick={() => setIsOpen(false)}
            className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          >
            {/* Radial Holographic Aura Behind Center Console */}
            <motion.div
              aria-hidden="true"
              initial={{ opacity: 0, scale: 0.5 }}
              animate={{ opacity: 0.24, scale: 1 }}
              exit={{ opacity: 0, scale: 0.6 }}
              transition={{ duration: 0.4 }}
              className="pointer-events-none fixed w-[520px] h-[520px] rounded-full blur-[120px]"
              style={{ backgroundColor: 'var(--profit-color)' }}
            />

            <motion.div
              layoutId="jarvis-command-shell"
              role="dialog"
              aria-modal="true"
              aria-label="Jarvis AI Trading Assistant"
              onClick={(e) => e.stopPropagation()}
              initial={{ opacity: 0, scale: 0.82, y: 40 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.84, y: 36 }}
              transition={{
                type: 'spring',
                stiffness: 290,
                damping: 26,
                mass: 0.88,
              }}
              className="relative w-full max-w-[780px] h-[82vh] max-h-[700px] flex flex-col bg-[var(--bg-card)] border border-[var(--border-card-hover)] rounded-2xl shadow-[0_30px_90px_rgba(0,0,0,0.75)] overflow-hidden"
            >
              {/* Top Console Header */}
              <div className="px-5 py-3.5 border-b border-[var(--border-card)] flex items-center justify-between gap-3 shrink-0 bg-[var(--bg-card)]">
                <div className="flex items-center gap-3 min-w-0">
                  <JarvisOrbCore size="sm" thinking={chatLoading} />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h2 className="text-sm font-semibold text-slate-100 tracking-tight">
                        Jarvis
                      </h2>
                      <span className="text-[11px] font-mono text-teal-400">
                        · Breakdown Intelligence
                      </span>
                    </div>
                    <div className="text-[11px] font-mono tabular-nums text-slate-400 truncate">
                      {accountLabel} · {totalTrades}{' '}
                      {totalTrades === 1 ? 'trade' : 'trades'} · Net{' '}
                      <span
                        className={
                          metrics.netPnl >= 0 ? 'text-teal-400' : 'text-rose-400'
                        }
                      >
                        {formatCurrency(metrics.netPnl)}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {messages.length > 0 && (
                    <>
                      <button
                        type="button"
                        onClick={() => setShowQuickPrompts((v) => !v)}
                        className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-medium transition cursor-pointer ${
                          showQuickPrompts
                            ? 'bg-teal-500/15 border-teal-500/40 text-teal-300'
                            : 'bg-[var(--bg-elevated)] border-[var(--border-card)] text-slate-300 hover:text-white'
                        }`}
                      >
                        Prompts
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setMessages([]);
                          setShowQuickPrompts(false);
                        }}
                        title="Reset conversation"
                        aria-label="Reset conversation"
                        className="p-1.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-card)] text-slate-400 hover:text-slate-100 transition cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => setIsOpen(false)}
                    aria-label="Minimize Jarvis to corner"
                    title="Minimize (Esc)"
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[var(--bg-elevated)] hover:bg-zinc-800 border border-[var(--border-card)] text-slate-300 hover:text-white transition cursor-pointer"
                  >
                    <span className="hidden sm:inline font-mono text-[10px] text-slate-500">
                      ESC
                    </span>
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Optional Collapsible Prompts Strip During Active Conversation */}
              <AnimatePresence>
                {messages.length > 0 && showQuickPrompts && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: 'auto', opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.2 }}
                    className="overflow-hidden border-b border-[var(--border-card)] bg-[var(--bg-canvas)]/70 shrink-0"
                  >
                    <div className="p-3.5 grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {sampleQuestions.map((q) => (
                        <button
                          key={q.id}
                          type="button"
                          disabled={chatLoading}
                          onClick={() => void handleSendQuestion(q.prompt)}
                          className="text-left p-2.5 rounded-lg bg-[var(--bg-card)] hover:bg-[var(--bg-elevated)] border border-[var(--border-card)] hover:border-[var(--border-card-hover)] transition cursor-pointer disabled:opacity-50"
                        >
                          <div className="text-[10px] font-mono text-teal-400 mb-0.5">
                            {q.category} · {q.hint}
                          </div>
                          <div className="text-xs text-slate-200 leading-snug line-clamp-2">
                            {q.prompt}
                          </div>
                        </button>
                      ))}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Main Conversation / Predetermined Questions Canvas */}
              <div className="flex-1 overflow-y-auto px-5 py-5 space-y-4">
                {messages.length === 0 ? (
                  <motion.div
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.08, duration: 0.26 }}
                    className="h-full flex flex-col justify-between gap-5"
                  >
                    {/* Centerpiece Jarvis Intro */}
                    <div className="flex flex-col items-center text-center pt-2">
                      <JarvisOrbCore size="lg" thinking={chatLoading} />
                      <h3 className="text-base font-semibold text-slate-100 mt-4">
                        Hello, I&apos;m Jarvis.
                      </h3>
                      <p className="text-xs text-slate-400 max-w-md mt-1 leading-relaxed">
                        Connected to your real breakdown telemetry ({totalTrades}{' '}
                        {totalTrades === 1 ? 'trade' : 'trades'} in{' '}
                        <span className="text-slate-200 font-medium">
                          {accountLabel}
                        </span>
                        ). Pick a tailored question below or ask anything to sharpen your edge.
                      </p>
                    </div>

                    {/* Predetermined Sample Questions Tailored to Breakdown Data */}
                    <div>
                      <div className="text-[11px] font-medium uppercase tracking-[0.1em] text-slate-500 mb-2.5">
                        Suggested Questions From Your Data
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {sampleQuestions.map((q, idx) => (
                          <motion.button
                            key={q.id}
                            type="button"
                            initial={{ opacity: 0, y: 10 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ delay: 0.1 + idx * 0.04, duration: 0.22 }}
                            onClick={() => void handleSendQuestion(q.prompt)}
                            className="group text-left p-3.5 rounded-xl bg-[var(--bg-canvas)] hover:bg-[var(--bg-elevated)] border border-[var(--border-card)] hover:border-teal-500/45 transition cursor-pointer flex flex-col justify-between gap-2"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[10.5px] font-mono font-semibold text-teal-400">
                                {q.category}
                              </span>
                              <span className="text-[10px] font-mono text-slate-500 truncate">
                                {q.hint}
                              </span>
                            </div>
                            <div className="flex items-end justify-between gap-2">
                              <span className="text-xs text-slate-200 group-hover:text-white leading-snug">
                                {q.prompt}
                              </span>
                              <ArrowUpRight className="w-3.5 h-3.5 text-slate-500 group-hover:text-teal-400 shrink-0 transition" />
                            </div>
                          </motion.button>
                        ))}
                      </div>
                    </div>
                  </motion.div>
                ) : (
                  <>
                    {messages.map((msg) => (
                      <motion.div
                        key={msg.id}
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.2 }}
                        className={
                          msg.role === 'user'
                            ? 'flex justify-end'
                            : 'flex items-start gap-3'
                        }
                      >
                        {msg.role === 'user' ? (
                          <div className="max-w-[82%] px-3.5 py-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-card-hover)] text-xs sm:text-[13px] text-slate-100 leading-relaxed">
                            {msg.content}
                          </div>
                        ) : (
                          <>
                            <div className="mt-0.5">
                              <JarvisOrbCore size="sm" />
                            </div>
                            <div className="flex-1 min-w-0 space-y-2.5">
                              {/* Real Data Evidence Strip Pulls Directly From Breakdowns */}
                              {msg.evidence && msg.evidence.items.length > 0 && (
                                <div className="p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-card)]">
                                  <div className="text-[10px] font-mono uppercase tracking-[0.1em] text-slate-500 mb-2">
                                    {msg.evidence.heading}
                                  </div>
                                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                                    {msg.evidence.items.map((item, i) => (
                                      <div
                                        key={i}
                                        className="px-2.5 py-2 rounded-lg bg-[var(--bg-card)] border border-[var(--border-card)] min-w-0"
                                      >
                                        <div
                                          className="text-[10.5px] text-slate-400 truncate"
                                          title={item.label}
                                        >
                                          {item.label}
                                        </div>
                                        <div
                                          className={`text-xs font-mono font-semibold tabular-nums mt-0.5 truncate ${
                                            item.tone === 'profit'
                                              ? 'text-teal-400'
                                              : item.tone === 'loss'
                                                ? 'text-rose-400'
                                                : 'text-slate-100'
                                          }`}
                                        >
                                          {item.value}
                                        </div>
                                        <div className="text-[10px] font-mono text-slate-500 truncate mt-0.5">
                                          {item.sub}
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              )}

                              {/* Jarvis Analysis Content */}
                              <div
                                className={`p-3.5 rounded-xl border ${
                                  msg.error
                                    ? 'bg-rose-500/10 border-rose-500/35 text-rose-300 text-xs'
                                    : 'bg-[var(--bg-canvas)]/75 border-[var(--border-card)]'
                                }`}
                              >
                                {msg.error ? (
                                  <div className="flex items-center justify-between gap-3">
                                    <div className="flex items-start gap-2 min-w-0">
                                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                                      <span>{msg.content}</span>
                                    </div>
                                    {msg.retryPrompt && (
                                      <button
                                        type="button"
                                        disabled={chatLoading}
                                        onClick={() =>
                                          void handleSendQuestion(msg.retryPrompt)
                                        }
                                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-rose-100 font-medium transition cursor-pointer shrink-0 disabled:opacity-50"
                                      >
                                        <RefreshCw className="w-3 h-3" />
                                        <span>Retry</span>
                                      </button>
                                    )}
                                  </div>
                                ) : (
                                  <JarvisFormattedText text={msg.content} />
                                )}
                              </div>
                            </div>
                          </>
                        )}
                      </motion.div>
                    ))}

                    {chatLoading && (
                      <motion.div
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        className="flex items-center gap-3"
                      >
                        <JarvisOrbCore size="sm" thinking />
                        <div className="px-3.5 py-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-card)] text-xs text-slate-400 flex items-center gap-2 font-mono">
                          <Loader2 className="w-3.5 h-3.5 text-teal-400 animate-spin" />
                          <span>
                            Jarvis is scanning your real breakdown metrics…
                          </span>
                        </div>
                      </motion.div>
                    )}
                    <div ref={messagesEndRef} />
                  </>
                )}
              </div>

              {/* Bottom Input Composer */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleSendQuestion();
                }}
                className="px-4 py-3 border-t border-[var(--border-card)] bg-[var(--bg-card)] shrink-0"
              >
                <div className="flex items-center gap-2 bg-[var(--bg-canvas)] border border-[var(--border-card)] focus-within:border-teal-500/60 rounded-xl px-3 py-2 transition">
                  <input
                    ref={inputRef}
                    type="text"
                    value={inputValue}
                    onChange={(e) => setInputValue(e.target.value)}
                    disabled={chatLoading}
                    placeholder="Ask Jarvis about your win rate, losing hours, sizing, or how to improve…"
                    className="flex-1 bg-transparent text-xs sm:text-[13px] text-slate-100 placeholder:text-slate-500 focus:outline-none disabled:opacity-60"
                  />
                  <button
                    type="submit"
                    disabled={chatLoading || !inputValue.trim()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal-500 hover:bg-teal-400 disabled:opacity-40 text-slate-950 font-semibold text-xs transition cursor-pointer shrink-0"
                  >
                    <span>Send</span>
                    <CornerDownLeft className="w-3.5 h-3.5" />
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
