import { ReviewKind, Trade } from '../types';

export interface JarvisReviewSuggestion {
  suggestedTitle: string;
  suggestedGrade: string;
  suggestedMindset: string;
  summary: string;
  whatWentWell: string[];
  areasToImprove: string[];
  nextSessionFocus: string;
  copyableReview: string;
}

export async function requestJarvisReviewSuggestion(params: {
  kind: ReviewKind;
  periodLabel: string;
  startDate: string;
  endDate: string;
  trades: Trade[];
  currentDraft?: {
    title?: string;
    mindset?: string;
    grade?: string;
    notesPreview?: string;
  };
}): Promise<JarvisReviewSuggestion> {
  const { kind, periodLabel, startDate, endDate, trades, currentDraft } = params;

  const winsList = trades.filter((t) => t.netPnl > 2);
  const lossesList = trades.filter((t) => t.netPnl < -2);
  const breakeven = trades.length - winsList.length - lossesList.length;
  const netPnl = trades.reduce((s, t) => s + Number(t.netPnl || 0), 0);
  const grossPnl = trades.reduce((s, t) => s + Number(t.grossPnl || 0), 0);
  const totalFees = trades.reduce((s, t) => s + Number(t.fees || 0), 0);
  const avgWin =
    winsList.length > 0
      ? winsList.reduce((s, t) => s + Number(t.netPnl || 0), 0) / winsList.length
      : 0;
  const avgLoss =
    lossesList.length > 0
      ? Math.abs(
          lossesList.reduce((s, t) => s + Number(t.netPnl || 0), 0) /
            lossesList.length
        )
      : 0;
  const largestWin =
    winsList.length > 0 ? Math.max(...winsList.map((t) => Number(t.netPnl || 0))) : 0;
  const largestLoss =
    lossesList.length > 0
      ? Math.min(...lossesList.map((t) => Number(t.netPnl || 0)))
      : 0;

  const compactTrades = trades.slice(0, 50).map((t) => ({
    date: t.date,
    time: t.entryTime,
    account: t.account,
    instrument: t.instrument,
    dir: t.dir,
    qty: t.qty,
    holdSec: Math.round(Number(t.holdSeconds || 0)),
    session: t.session,
    netPnl: Number(Number(t.netPnl || 0).toFixed(2)),
    fees: Number(Number(t.fees || 0).toFixed(2)),
    tags: Array.isArray(t.tags) ? t.tags.slice(0, 5) : [],
    rating: t.rating || 0,
    notes: (t.notes || '').slice(0, 180),
  }));

  const res = await fetch('/api/jarvis/review-suggestion', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      kind,
      periodLabel,
      startDate,
      endDate,
      stats: {
        tradeCount: trades.length,
        wins: winsList.length,
        losses: lossesList.length,
        breakeven,
        winRatePct:
          trades.length > 0
            ? Number(((winsList.length / trades.length) * 100).toFixed(1))
            : 0,
        netPnl: Number(netPnl.toFixed(2)),
        grossPnl: Number(grossPnl.toFixed(2)),
        totalFees: Number(totalFees.toFixed(2)),
        avgWin: Number(avgWin.toFixed(2)),
        avgLoss: Number(avgLoss.toFixed(2)),
        largestWin: Number(largestWin.toFixed(2)),
        largestLoss: Number(largestLoss.toFixed(2)),
      },
      trades: compactTrades,
      currentDraft: currentDraft || {},
    }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(
      data.error || `Jarvis review suggestion request failed (${res.status})`
    );
  }
  if (!data.suggestion) {
    throw new Error('Jarvis returned an empty review suggestion.');
  }
  return data.suggestion as JarvisReviewSuggestion;
}

export function formatSuggestionCopyText(s: JarvisReviewSuggestion): string {
  if (s.copyableReview && s.copyableReview.trim().length > 0) {
    return s.copyableReview.trim();
  }
  const lines: string[] = [];
  if (s.suggestedTitle) lines.push(s.suggestedTitle);
  if (s.summary) {
    lines.push('', s.summary);
  }
  if (Array.isArray(s.whatWentWell) && s.whatWentWell.length > 0) {
    lines.push('', 'What Went Well:', ...s.whatWentWell.map((x) => `- ${x}`));
  }
  if (Array.isArray(s.areasToImprove) && s.areasToImprove.length > 0) {
    lines.push('', 'Areas to Improve:', ...s.areasToImprove.map((x) => `- ${x}`));
  }
  if (s.nextSessionFocus) {
    lines.push('', `Next Focus: ${s.nextSessionFocus}`);
  }
  return lines.join('\n').trim();
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}
