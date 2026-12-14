import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownToLine,
  Check,
  Copy,
  Loader2,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import { JournalReview, ReviewKind, Trade } from '../types';
import { formatCurrency } from '../utils/analytics';
import {
  copyTextToClipboard,
  formatSuggestionCopyText,
  JarvisReviewSuggestion,
  requestJarvisReviewSuggestion,
} from '../utils/reviewSuggestionApi';
import { createBlock, NotionBlockEditor } from './NotionBlockEditor';

interface ReviewWorkspaceProps {
  kind: ReviewKind;
  reviews: JournalReview[];
  trades: Trade[];
  strategyTags: string[];
  onSaveReview: (review: JournalReview, isNew: boolean) => void;
  onDeleteReview: (reviewId: string) => void;
  onInspectTrade: (tradeId: string) => void;
  onZoomImage: (src: string) => void;
  onNotify?: (msg: string) => void;
}

const MINDSET_OPTIONS = [
  'Calm & Focused',
  'In The Zone',
  'Cautious',
  'Impatient',
  'Tilted / FOMO',
  'Exhausted',
];

const GRADE_OPTIONS = ['A+', 'A', 'B', 'C', 'D'];

export function hasReviewContent(review: JournalReview): boolean {
  if (review.title.trim().length > 0) return true;
  if (review.mindset.trim().length > 0) return true;
  if (Array.isArray(review.blocks)) {
    for (const b of review.blocks) {
      if (b.content && b.content.trim().length > 0) return true;
      if (b.details && b.details.trim().length > 0) return true;
      if (b.caption && b.caption.trim().length > 0) return true;
      if (b.imageData && b.imageData.length > 0) return true;
    }
  }
  return false;
}

function parseIsoDate(iso: string): Date | null {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function toIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getWeekBounds(isoDate: string): { startDate: string; endDate: string } {
  const d = parseIsoDate(isoDate) || new Date();
  const day = d.getDay(); // 0=Sun, 1=Mon...
  const diffToMonday = day === 0 ? -6 : 1 - day;
  const monday = new Date(d.getFullYear(), d.getMonth(), d.getDate() + diffToMonday);
  const sunday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6);
  return {
    startDate: toIsoDate(monday),
    endDate: toIsoDate(sunday),
  };
}

function formatSingleDayLabel(iso: string): string {
  const d = parseIsoDate(iso);
  if (!d) return iso;
  return d.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function formatWeekRangeLabel(startIso: string, endIso: string): string {
  const s = parseIsoDate(startIso);
  const e = parseIsoDate(endIso || startIso);
  if (!s || !e) return `${startIso} – ${endIso || startIso}`;
  const sameYear = s.getFullYear() === e.getFullYear();
  const startPart = s.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    ...(sameYear ? {} : { year: 'numeric' }),
  });
  const endPart = e.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
  return `${startPart} – ${endPart}`;
}

function getReviewPreviewText(review: JournalReview): string {
  for (const b of review.blocks || []) {
    if (b.type === 'divider') continue;
    const text = (b.content || b.details || b.caption || '').trim();
    if (text) return text;
  }
  return '';
}

function getReviewCoverImage(review: JournalReview): { src: string; count: number } | null {
  const imgs = (review.blocks || []).filter((b) => b.type === 'image' && b.imageData);
  if (imgs.length === 0) return null;
  return { src: imgs[0].imageData || '', count: imgs.length };
}

function getGradeBadgeClass(grade: string): string {
  if (grade === 'A+' || grade === 'A') {
    return 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40';
  }
  if (grade === 'B') {
    return 'bg-sky-500/20 text-sky-300 border-sky-500/40';
  }
  if (grade === 'C') {
    return 'bg-amber-500/20 text-amber-300 border-amber-500/40';
  }
  if (grade === 'D') {
    return 'bg-rose-500/20 text-rose-300 border-rose-500/40';
  }
  return 'bg-slate-800 text-slate-300 border-slate-700';
}

export const ReviewWorkspace: React.FC<ReviewWorkspaceProps> = ({
  kind,
  reviews,
  trades,
  strategyTags,
  onSaveReview,
  onDeleteReview,
  onInspectTrade,
  onZoomImage,
  onNotify,
}) => {
  const todayIso = useMemo(() => toIsoDate(new Date()), []);
  const defaultWeek = useMemo(() => getWeekBounds(todayIso), [todayIso]);

  const [searchQuery, setSearchQuery] = useState('');
  const [showNewPicker, setShowNewPicker] = useState(false);
  const [newStartDate, setNewStartDate] = useState(
    kind === 'weekly' ? defaultWeek.startDate : todayIso
  );
  const [newEndDate, setNewEndDate] = useState(
    kind === 'weekly' ? defaultWeek.endDate : todayIso
  );

  // Active editor draft state
  const [editingReview, setEditingReview] = useState<JournalReview | null>(null);
  const [isNewDraft, setIsNewDraft] = useState(false);
  const [isDirty, setIsDirty] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [customTagInput, setCustomTagInput] = useState('');

  // Built-in Jarvis AI Review Suggestion state
  const [aiSuggestion, setAiSuggestion] = useState<JarvisReviewSuggestion | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [copiedSuggestion, setCopiedSuggestion] = useState(false);

  const activeReviewKey = editingReview
    ? `${editingReview.id}:${editingReview.startDate}:${editingReview.endDate}`
    : '';

  useEffect(() => {
    setAiSuggestion(null);
    setAiError(null);
    setCopiedSuggestion(false);
  }, [activeReviewKey]);

  // Strictly show ONLY journaled reviews matching this kind
  const journaledReviews = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return reviews
      .filter((r) => r.kind === kind && hasReviewContent(r))
      .filter((r) => {
        if (!q) return true;
        const rangeLabel =
          kind === 'weekly'
            ? formatWeekRangeLabel(r.startDate, r.endDate)
            : formatSingleDayLabel(r.startDate);
        const blockText = (r.blocks || [])
          .map((b) => `${b.content || ''} ${b.caption || ''} ${b.details || ''}`)
          .join(' ');
        const haystack =
          `${r.title} ${r.mindset} ${r.grade} ${r.startDate} ${r.endDate} ${rangeLabel} ${(r.tags || []).join(' ')} ${blockText}`.toLowerCase();
        return haystack.includes(q);
      })
      .sort((a, b) => b.startDate.localeCompare(a.startDate));
  }, [reviews, kind, searchQuery]);

  // Quick-pick recent unjournaled trade dates / trade weeks for creating a new review
  const recentUnjournaledPeriods = useMemo(() => {
    const existingKeys = new Set(
      reviews
        .filter((r) => r.kind === kind && hasReviewContent(r))
        .map((r) => (kind === 'weekly' ? `${r.startDate}_${r.endDate}` : r.startDate))
    );

    const map = new Map<
      string,
      { startDate: string; endDate: string; netPnl: number; count: number }
    >();

    for (const t of trades) {
      if (!t.date) continue;
      const bounds =
        kind === 'weekly'
          ? getWeekBounds(t.date)
          : { startDate: t.date, endDate: t.date };
      const key =
        kind === 'weekly'
          ? `${bounds.startDate}_${bounds.endDate}`
          : bounds.startDate;
      if (existingKeys.has(key)) continue;
      const prev = map.get(key) || {
        startDate: bounds.startDate,
        endDate: bounds.endDate,
        netPnl: 0,
        count: 0,
      };
      prev.netPnl += t.netPnl || 0;
      prev.count += 1;
      map.set(key, prev);
    }

    return Array.from(map.values())
      .sort((a, b) => b.startDate.localeCompare(a.startDate))
      .slice(0, 6);
  }, [trades, reviews, kind]);

  const getLinkedTrades = (startDate: string, endDate: string) => {
    const end = kind === 'weekly' ? endDate || startDate : startDate;
    return trades
      .filter((t) => t.date >= startDate && t.date <= end)
      .sort(
        (a, b) =>
          b.date.localeCompare(a.date) || b.entryTime.localeCompare(a.entryTime)
      );
  };

  const openExistingReview = (review: JournalReview) => {
    setEditingReview({
      ...review,
      blocks:
        review.blocks && review.blocks.length > 0
          ? review.blocks.map((b) => ({ ...b }))
          : [createBlock('text')],
      tags: [...(review.tags || [])],
    });
    setIsNewDraft(false);
    setIsDirty(false);
    setConfirmDelete(false);
    setShowNewPicker(false);
  };

  const startOrOpenReviewForRange = (startDate: string, endDate: string) => {
    const cleanStart = startDate || todayIso;
    const cleanEnd =
      kind === 'weekly'
        ? endDate && endDate >= cleanStart
          ? endDate
          : getWeekBounds(cleanStart).endDate
        : cleanStart;

    const existing = reviews.find(
      (r) =>
        r.kind === kind &&
        r.startDate === cleanStart &&
        (kind === 'daily' || r.endDate === cleanEnd)
    );

    if (existing) {
      openExistingReview(existing);
      onNotify?.('Opened existing journaled review for this period');
      return;
    }

    const fresh: JournalReview = {
      id: `rev-${kind}-${Date.now()}`,
      kind,
      startDate: cleanStart,
      endDate: cleanEnd,
      title: '',
      mindset: '',
      grade: '',
      tags: [],
      blocks: [createBlock('text')],
      updatedDate: new Date().toISOString().slice(0, 16),
    };
    setEditingReview(fresh);
    setIsNewDraft(true);
    setIsDirty(false);
    setConfirmDelete(false);
    setShowNewPicker(false);
  };

  const handleSaveCurrent = (returnToBoard = false) => {
    if (!editingReview) return;
    if (!hasReviewContent(editingReview)) {
      if (returnToBoard) {
        setEditingReview(null);
        setIsNewDraft(false);
        setIsDirty(false);
        return;
      }
      onNotify?.(
        'Add a title, note, chart screenshot, or experiment before saving so unjournaled periods stay hidden.'
      );
      return;
    }

    const cleanEnd =
      editingReview.kind === 'weekly'
        ? editingReview.endDate >= editingReview.startDate
          ? editingReview.endDate
          : editingReview.startDate
        : editingReview.startDate;

    const saved: JournalReview = {
      ...editingReview,
      endDate: cleanEnd,
      updatedDate: new Date().toISOString().slice(0, 16),
    };
    onSaveReview(saved, isNewDraft);
    setEditingReview(returnToBoard ? null : saved);
    setIsNewDraft(false);
    setIsDirty(false);
  };

  const handleBackToBoard = () => {
    if (editingReview && isDirty && hasReviewContent(editingReview)) {
      handleSaveCurrent(true);
      return;
    }
    setEditingReview(null);
    setIsNewDraft(false);
    setIsDirty(false);
    setConfirmDelete(false);
  };

  const updateDraft = (patch: Partial<JournalReview>) => {
    setEditingReview((prev) => (prev ? { ...prev, ...patch } : prev));
    setIsDirty(true);
  };

  const toggleDraftTag = (tag: string) => {
    if (!editingReview) return;
    const exists = editingReview.tags.includes(tag);
    const nextTags = exists
      ? editingReview.tags.filter((t) => t !== tag)
      : [...editingReview.tags, tag].slice(0, 15);
    updateDraft({ tags: nextTags });
  };

  const addCustomDraftTag = () => {
    const clean = customTagInput.trim();
    if (!clean || !editingReview) return;
    if (!editingReview.tags.includes(clean)) {
      updateDraft({ tags: [...editingReview.tags, clean].slice(0, 15) });
    }
    setCustomTagInput('');
  };

  // ==================== NOTION EDITOR VIEW ====================
  if (editingReview) {
    const linkedTrades = getLinkedTrades(editingReview.startDate, editingReview.endDate);
    const linkedNetPnl = linkedTrades.reduce((s, t) => s + (t.netPnl || 0), 0);
    const linkedWins = linkedTrades.filter((t) => t.netPnl > 2).length;
    const linkedWinRate =
      linkedTrades.length > 0 ? (linkedWins / linkedTrades.length) * 100 : 0;

    const periodHeadline =
      kind === 'weekly'
        ? formatWeekRangeLabel(editingReview.startDate, editingReview.endDate)
        : formatSingleDayLabel(editingReview.startDate);

    const handleGenerateAiSuggestion = async () => {
      setAiLoading(true);
      setAiError(null);
      setCopiedSuggestion(false);
      try {
        const draftNotes = (editingReview.blocks || [])
          .filter((b) => b.type !== 'divider' && b.type !== 'image')
          .map((b) => `${b.content || ''} ${b.details || ''}`.trim())
          .filter(Boolean)
          .join(' ')
          .slice(0, 600);

        const suggestion = await requestJarvisReviewSuggestion({
          kind,
          periodLabel: periodHeadline,
          startDate: editingReview.startDate,
          endDate: editingReview.endDate,
          trades: linkedTrades,
          currentDraft: {
            title: editingReview.title,
            mindset: editingReview.mindset,
            grade: editingReview.grade,
            notesPreview: draftNotes,
          },
        });
        setAiSuggestion(suggestion);
      } catch (err) {
        setAiError(
          err instanceof Error
            ? err.message
            : 'Unable to generate AI review suggestion right now.'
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
        setCopiedSuggestion(true);
        onNotify?.('AI review suggestion copied to clipboard');
        window.setTimeout(() => setCopiedSuggestion(false), 2000);
      } else {
        onNotify?.('Could not access clipboard — please copy the text manually');
      }
    };

    const handleInsertAiSuggestionIntoReview = () => {
      if (!aiSuggestion) return;
      const existingBlocks = (editingReview.blocks || []).filter(
        (b) =>
          b.type === 'divider' ||
          b.type === 'image' ||
          Boolean(b.content?.trim()) ||
          Boolean(b.details?.trim())
      );

      const newBlocks = [
        { ...createBlock('h2'), content: 'Session Review Summary' },
        { ...createBlock('text'), content: aiSuggestion.summary || '' },
      ];

      if (aiSuggestion.whatWentWell?.length) {
        newBlocks.push({ ...createBlock('h2'), content: 'What Went Well' });
        aiSuggestion.whatWentWell.forEach((item) => {
          newBlocks.push({ ...createBlock('bullet'), content: item });
        });
      }

      if (aiSuggestion.areasToImprove?.length) {
        newBlocks.push({ ...createBlock('h2'), content: 'Areas to Improve' });
        aiSuggestion.areasToImprove.forEach((item) => {
          newBlocks.push({ ...createBlock('bullet'), content: item });
        });
      }

      if (aiSuggestion.nextSessionFocus) {
        newBlocks.push({
          ...createBlock('callout'),
          tone: 'cyan',
          content: `Next Focus: ${aiSuggestion.nextSessionFocus}`,
        });
      }

      const validGrade = GRADE_OPTIONS.includes(aiSuggestion.suggestedGrade)
        ? aiSuggestion.suggestedGrade
        : '';
      const validMindset = MINDSET_OPTIONS.includes(aiSuggestion.suggestedMindset)
        ? aiSuggestion.suggestedMindset
        : '';

      updateDraft({
        title: editingReview.title.trim()
          ? editingReview.title
          : aiSuggestion.suggestedTitle || editingReview.title,
        grade: editingReview.grade || validGrade,
        mindset: editingReview.mindset || validMindset,
        blocks: [...existingBlocks, ...newBlocks],
      });
      onNotify?.('Inserted AI review suggestion into your review canvas');
    };

    return (
      <div className="space-y-4">
        {/* Editor Sticky Control Bar */}
        <div className="glass-card rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleBackToBoard}
              className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 font-mono text-xs text-slate-200 transition"
            >
              ← {kind === 'weekly' ? 'Weekly Board' : 'Daily Board'}
            </button>
            <div className="font-mono text-xs text-sky-300 font-semibold">
              {periodHeadline}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
            {kind === 'daily' ? (
              <input
                type="date"
                aria-label="Review date"
                value={editingReview.startDate}
                onChange={(e) =>
                  updateDraft({ startDate: e.target.value, endDate: e.target.value })
                }
                className="bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100 focus:outline-none focus:border-sky-500"
              />
            ) : (
              <div className="flex flex-wrap items-center gap-1.5">
                <input
                  type="date"
                  aria-label="Week start date"
                  value={editingReview.startDate}
                  onChange={(e) => {
                    const nextStart = e.target.value;
                    const suggestedEnd =
                      editingReview.endDate && editingReview.endDate >= nextStart
                        ? editingReview.endDate
                        : getWeekBounds(nextStart).endDate;
                    updateDraft({ startDate: nextStart, endDate: suggestedEnd });
                  }}
                  className="bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-slate-100 focus:outline-none focus:border-sky-500"
                />
                <span className="text-slate-500">to</span>
                <input
                  type="date"
                  aria-label="Week end date"
                  value={editingReview.endDate}
                  onChange={(e) => updateDraft({ endDate: e.target.value })}
                  className="bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-slate-100 focus:outline-none focus:border-sky-500"
                />
              </div>
            )}

            <span className="text-[10px] text-slate-400 px-1">
              {isDirty ? 'Unsaved changes' : isNewDraft ? 'Draft' : 'Saved'}
            </span>

            <button
              type="button"
              onClick={() => handleSaveCurrent(false)}
              className="px-3.5 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold transition cta-solid-ink"
            >
              Save Review
            </button>

            {!isNewDraft && (
              <>
                {confirmDelete ? (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        onDeleteReview(editingReview.id);
                        setEditingReview(null);
                        setConfirmDelete(false);
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-rose-500 hover:bg-rose-400 text-slate-950 font-semibold transition cta-solid-ink"
                    >
                      Confirm Delete
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-300"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    className="px-2.5 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/35 text-rose-300 transition"
                  >
                    Delete
                  </button>
                )}
              </>
            )}
          </div>
        </div>

        {/* Notion Page Canvas */}
        <div className="glass-card rounded-2xl p-5 sm:p-7 space-y-5">
          {/* Page Title */}
          <div className="space-y-1.5">
            <div className="font-mono text-[10px] uppercase tracking-widest text-sky-400">
              {kind === 'weekly' ? 'WEEKLY REVIEW CANVAS' : 'DAILY REVIEW CANVAS'} ·{' '}
              {periodHeadline}
            </div>
            <input
              type="text"
              value={editingReview.title}
              onChange={(e) => updateDraft({ title: e.target.value })}
              placeholder={
                kind === 'weekly'
                  ? `Untitled Week — ${periodHeadline}`
                  : `Untitled Day — ${periodHeadline}`
              }
              className="w-full bg-transparent text-2xl sm:text-3xl font-bold text-slate-100 tracking-tight focus:outline-none placeholder:text-slate-600"
            />
          </div>

          {/* Notion-Style Properties Bar */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2 pb-3 border-y border-slate-800/80">
            {/* Mindset Property */}
            <div className="space-y-1.5">
              <div className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
                Mindset / State
              </div>
              <div className="flex flex-wrap gap-1">
                {MINDSET_OPTIONS.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() =>
                      updateDraft({ mindset: editingReview.mindset === m ? '' : m })
                    }
                    className={`px-2 py-0.5 rounded font-mono text-[10px] border transition ${
                      editingReview.mindset === m
                        ? 'bg-sky-500/20 text-sky-300 border-sky-500/40'
                        : 'bg-slate-900/70 text-slate-400 border-slate-800 hover:text-slate-200'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>

            {/* Execution Grade Property */}
            <div className="space-y-1.5">
              <div className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
                Execution Grade
              </div>
              <div className="flex items-center gap-1.5">
                {GRADE_OPTIONS.map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() =>
                      updateDraft({ grade: editingReview.grade === g ? '' : g })
                    }
                    className={`w-9 py-1 rounded-lg font-mono text-xs font-bold border transition ${
                      editingReview.grade === g
                        ? getGradeBadgeClass(g)
                        : 'bg-slate-900/70 text-slate-400 border-slate-800 hover:text-slate-200'
                    }`}
                  >
                    {g}
                  </button>
                ))}
              </div>
            </div>

            {/* Focus Tags Property */}
            <div className="space-y-1.5">
              <div className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
                Focus Tags
              </div>
              <div className="flex flex-wrap items-center gap-1">
                {strategyTags.slice(0, 6).map((tag) => {
                  const active = editingReview.tags.includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => toggleDraftTag(tag)}
                      className={`px-2 py-0.5 rounded font-mono text-[10px] border transition ${
                        active
                          ? 'bg-purple-500/20 text-purple-300 border-purple-500/40'
                          : 'bg-slate-900/70 text-slate-400 border-slate-800 hover:text-slate-200'
                      }`}
                    >
                      #{tag}
                    </button>
                  );
                })}
                {editingReview.tags
                  .filter((t) => !strategyTags.slice(0, 6).includes(t))
                  .map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => toggleDraftTag(tag)}
                      className="px-2 py-0.5 rounded font-mono text-[10px] border bg-purple-500/20 text-purple-300 border-purple-500/40"
                    >
                      #{tag} ×
                    </button>
                  ))}
                <input
                  type="text"
                  value={customTagInput}
                  onChange={(e) => setCustomTagInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addCustomDraftTag();
                    }
                  }}
                  placeholder="+ tag"
                  className="w-20 bg-slate-900/70 border border-slate-800 rounded px-2 py-0.5 font-mono text-[10px] text-slate-200 focus:outline-none focus:border-sky-500"
                />
              </div>
            </div>
          </div>

          {/* Auto-Linked Trades Strip for this Day / Week */}
          <div className="rounded-xl bg-slate-950/60 border border-slate-800/80 p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-xs">
              <span className="text-slate-400 uppercase text-[10px] tracking-wider">
                Linked Trades ({periodHeadline})
              </span>
              {linkedTrades.length > 0 ? (
                <div className="flex flex-wrap items-center gap-3 tabular-nums">
                  <span className="text-slate-300">{linkedTrades.length} trades</span>
                  <span className="text-sky-300">{linkedWinRate.toFixed(1)}% WR</span>
                  <span
                    className={`font-bold ${
                      linkedNetPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {formatCurrency(linkedNetPnl)}
                  </span>
                </div>
              ) : (
                <span className="text-[11px] text-slate-500">
                  No executed trades recorded in this period (reflection-only entry)
                </span>
              )}
            </div>

            {linkedTrades.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {linkedTrades.slice(0, 12).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => onInspectTrade(t.id)}
                    className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 font-mono text-[11px] flex items-center gap-2 transition"
                  >
                    <span className="text-slate-200 font-semibold">{t.instrument}</span>
                    <span
                      className={
                        t.dir === 'LONG' ? 'text-emerald-400' : 'text-rose-400'
                      }
                    >
                      {t.dir}
                    </span>
                    <span
                      className={`font-bold tabular-nums ${
                        t.netPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {formatCurrency(t.netPnl)}
                    </span>
                  </button>
                ))}
                {linkedTrades.length > 12 && (
                  <span className="px-2 py-1 font-mono text-[10px] text-slate-500">
                    +{linkedTrades.length - 12} more
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Built-In Jarvis AI Review Suggestion with Copy Button */}
          <div className="rounded-xl bg-[var(--bg-canvas)]/80 border border-[var(--border-card)] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex items-center gap-2 min-w-0">
                <Sparkles className="w-4 h-4 text-teal-400 shrink-0" />
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold text-slate-100">
                      Jarvis AI Review Suggestion
                    </span>
                    <span className="font-mono text-[10px] text-slate-500">
                      {linkedTrades.length}{' '}
                      {linkedTrades.length === 1 ? 'trade' : 'trades'} analyzed
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Draft a structured {kind} review from your real executions, then copy or insert it directly.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                {aiSuggestion && (
                  <>
                    <button
                      type="button"
                      onClick={() => void handleCopyAiSuggestion()}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border font-medium transition cursor-pointer ${
                        copiedSuggestion
                          ? 'bg-teal-500/20 border-teal-500/50 text-teal-300'
                          : 'bg-[var(--bg-elevated)] hover:bg-zinc-800 border-[var(--border-card)] hover:border-[var(--border-card-hover)] text-slate-100'
                      }`}
                    >
                      {copiedSuggestion ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-teal-400" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5 text-teal-400" />
                          <span>Copy Suggestion</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={handleInsertAiSuggestionIntoReview}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--bg-elevated)] hover:bg-zinc-800 border border-[var(--border-card)] hover:border-[var(--border-card-hover)] text-slate-200 font-medium transition cursor-pointer"
                    >
                      <ArrowDownToLine className="w-3.5 h-3.5 text-sky-400" />
                      <span>Insert into Review</span>
                    </button>
                  </>
                )}

                <button
                  type="button"
                  disabled={aiLoading}
                  onClick={() => void handleGenerateAiSuggestion()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal-500 hover:bg-teal-400 disabled:opacity-60 text-slate-950 font-semibold transition cursor-pointer"
                >
                  {aiLoading ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Generating…</span>
                    </>
                  ) : (
                    <>
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>
                        {aiSuggestion ? 'Regenerate' : 'Generate AI Suggestion'}
                      </span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {aiError && (
              <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 flex items-center justify-between gap-3 text-xs text-rose-300">
                <div className="flex items-start gap-2 min-w-0">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{aiError}</span>
                </div>
                <button
                  type="button"
                  disabled={aiLoading}
                  onClick={() => void handleGenerateAiSuggestion()}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-rose-100 font-medium transition cursor-pointer shrink-0"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Retry</span>
                </button>
              </div>
            )}

            {aiSuggestion && (
              <div className="rounded-lg bg-[var(--bg-card)] border border-[var(--border-card)] p-3.5 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--border-card)]">
                  <div className="font-semibold text-slate-100">
                    {aiSuggestion.suggestedTitle}
                  </div>
                  <div className="flex items-center gap-2 font-mono text-[10px]">
                    {aiSuggestion.suggestedMindset && (
                      <span className="px-2 py-0.5 rounded bg-sky-500/15 border border-sky-500/30 text-sky-300">
                        {aiSuggestion.suggestedMindset}
                      </span>
                    )}
                    {aiSuggestion.suggestedGrade && (
                      <span
                        className={`px-2 py-0.5 rounded border font-bold ${getGradeBadgeClass(
                          aiSuggestion.suggestedGrade
                        )}`}
                      >
                        Grade {aiSuggestion.suggestedGrade}
                      </span>
                    )}
                  </div>
                </div>

                <pre className="whitespace-pre-wrap font-sans text-xs text-slate-200 leading-relaxed select-all">
                  {formatSuggestionCopyText(aiSuggestion)}
                </pre>
              </div>
            )}
          </div>

          {/* Notion-Style Free-Form Block Editor */}
          <NotionBlockEditor
            kind={kind}
            blocks={editingReview.blocks}
            onChange={(nextBlocks) => updateDraft({ blocks: nextBlocks })}
            onZoomImage={onZoomImage}
            onNotify={onNotify}
          />
        </div>
      </div>
    );
  }

  // ==================== BOARD VIEW (ONLY JOURNALED DAYS / WEEKS) ====================
  return (
    <div className="space-y-4">
      {/* Header + Search + New Review Trigger */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-100">
            {kind === 'weekly' ? 'Weekly Review Board' : 'Daily Review Board'} (
            {journaledReviews.length})
          </h2>
          <p className="text-xs text-slate-400">
            {kind === 'weekly'
              ? 'Only journaled weeks are showcased here by date range. Open any week to paste charts, write your thoughts, and run trading experiments.'
              : 'Only journaled days are showcased here by date. Open any day to paste chart screenshots, capture your mind, and log experiments.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
          <input
            type="text"
            aria-label={`Search ${kind} reviews`}
            placeholder={
              kind === 'weekly' ? 'Search weeks, notes, experiments...' : 'Search days, notes, experiments...'
            }
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-slate-100 w-56 focus:outline-none focus:border-sky-500"
          />
          <button
            type="button"
            onClick={() => {
              if (kind === 'weekly') {
                setNewStartDate(defaultWeek.startDate);
                setNewEndDate(defaultWeek.endDate);
              } else {
                setNewStartDate(todayIso);
                setNewEndDate(todayIso);
              }
              setShowNewPicker((prev) => !prev);
            }}
            className="px-3.5 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold transition cta-solid-ink"
          >
            {kind === 'weekly' ? '+ New Weekly Review' : '+ New Daily Review'}
          </button>
        </div>
      </div>

      {/* Inline New Daily / Weekly Picker Panel */}
      {showNewPicker && (
        <div className="glass-card rounded-2xl p-4 border border-sky-500/35 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-100">
                {kind === 'weekly'
                  ? 'Select Week Range (Date This to That)'
                  : 'Select Date to Journal'}
              </h3>
              <p className="text-[11px] text-slate-400">
                Empty drafts are never added to the board until you write notes, paste a chart, or log an experiment.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowNewPicker(false)}
              className="font-mono text-xs text-slate-400 hover:text-slate-200 px-2 py-1"
            >
              Close
            </button>
          </div>

          <div className="flex flex-wrap items-end gap-3 font-mono text-xs">
            {kind === 'daily' ? (
              <label className="space-y-1">
                <span className="block text-[10px] uppercase text-slate-400">Date</span>
                <input
                  type="date"
                  value={newStartDate}
                  onChange={(e) => {
                    setNewStartDate(e.target.value);
                    setNewEndDate(e.target.value);
                  }}
                  className="bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-slate-100 focus:outline-none focus:border-sky-500"
                />
              </label>
            ) : (
              <>
                <label className="space-y-1">
                  <span className="block text-[10px] uppercase text-slate-400">
                    From Date
                  </span>
                  <input
                    type="date"
                    value={newStartDate}
                    onChange={(e) => {
                      const val = e.target.value;
                      setNewStartDate(val);
                      const bounds = getWeekBounds(val);
                      setNewEndDate(bounds.endDate >= val ? bounds.endDate : val);
                    }}
                    className="bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-slate-100 focus:outline-none focus:border-sky-500"
                  />
                </label>
                <label className="space-y-1">
                  <span className="block text-[10px] uppercase text-slate-400">
                    To Date
                  </span>
                  <input
                    type="date"
                    value={newEndDate}
                    onChange={(e) => setNewEndDate(e.target.value)}
                    className="bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-slate-100 focus:outline-none focus:border-sky-500"
                  />
                </label>
                <div className="pb-1.5 text-[11px] text-sky-300">
                  {formatWeekRangeLabel(newStartDate, newEndDate)}
                </div>
              </>
            )}

            <button
              type="button"
              onClick={() => startOrOpenReviewForRange(newStartDate, newEndDate)}
              className="px-4 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold transition cta-solid-ink"
            >
              Open Notion Canvas →
            </button>
          </div>

          {recentUnjournaledPeriods.length > 0 && (
            <div className="pt-2 border-t border-slate-800/80 space-y-1.5">
              <div className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
                Quick-Pick Recent Unjournaled{' '}
                {kind === 'weekly' ? 'Trading Weeks' : 'Trading Days'}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {recentUnjournaledPeriods.map((p) => (
                  <button
                    key={`${p.startDate}_${p.endDate}`}
                    type="button"
                    onClick={() => startOrOpenReviewForRange(p.startDate, p.endDate)}
                    className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 font-mono text-[11px] flex items-center gap-2 transition"
                  >
                    <span className="text-slate-200">
                      {kind === 'weekly'
                        ? formatWeekRangeLabel(p.startDate, p.endDate)
                        : formatSingleDayLabel(p.startDate)}
                    </span>
                    <span
                      className={`font-semibold tabular-nums ${
                        p.netPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {formatCurrency(p.netPnl)}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Board Grid of Journaled Cards */}
      {journaledReviews.length === 0 ? (
        <div className="glass-card rounded-2xl p-10 text-center space-y-3">
          <div className="text-sm font-semibold text-slate-200">
            {searchQuery.trim()
              ? `No journaled ${kind} reviews match "${searchQuery.trim()}".`
              : kind === 'weekly'
                ? 'No weekly reviews journaled yet.'
                : 'No daily reviews journaled yet.'}
          </div>
          <p className="font-mono text-xs text-slate-500 max-w-md mx-auto">
            {kind === 'weekly'
              ? 'Unjournaled weeks stay hidden automatically. Click "+ New Weekly Review" to open a Notion-style canvas for any week range.'
              : 'Unjournaled days stay hidden automatically. Click "+ New Daily Review" to open a Notion-style canvas for any date.'}
          </p>
          {!searchQuery.trim() && (
            <button
              type="button"
              onClick={() =>
                startOrOpenReviewForRange(
                  kind === 'weekly' ? defaultWeek.startDate : todayIso,
                  kind === 'weekly' ? defaultWeek.endDate : todayIso
                )
              }
              className="px-4 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-mono text-xs font-semibold transition cta-solid-ink"
            >
              Start {kind === 'weekly' ? 'This Week’s' : 'Today’s'} Review
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {journaledReviews.map((review) => {
            const cover = getReviewCoverImage(review);
            const preview = getReviewPreviewText(review);
            const linked = getLinkedTrades(review.startDate, review.endDate);
            const netPnl = linked.reduce((s, t) => s + (t.netPnl || 0), 0);
            const wins = linked.filter((t) => t.netPnl > 2).length;
            const winRate = linked.length > 0 ? (wins / linked.length) * 100 : 0;
            const experimentCount = (review.blocks || []).filter(
              (b) => b.type === 'experiment'
            ).length;
            const todoBlocks = (review.blocks || []).filter((b) => b.type === 'todo');
            const doneTodos = todoBlocks.filter((b) => b.checked).length;

            const cardDateLabel =
              kind === 'weekly'
                ? formatWeekRangeLabel(review.startDate, review.endDate)
                : formatSingleDayLabel(review.startDate);

            return (
              <div
                key={review.id}
                onClick={() => openExistingReview(review)}
                className="glass-card glass-card-hover rounded-2xl overflow-hidden flex flex-col justify-between cursor-pointer transition group"
              >
                <div>
                  {/* Cover Chart Screenshot (if pasted) */}
                  {cover && (
                    <div className="relative h-36 bg-slate-950 border-b border-slate-800/80 overflow-hidden">
                      <img
                        src={cover.src}
                        alt={review.title || cardDateLabel}
                        className="w-full h-full object-cover group-hover:scale-[1.02] transition duration-300"
                      />
                      {cover.count > 1 && (
                        <span className="absolute bottom-2 right-2 px-2 py-0.5 rounded bg-slate-950/85 border border-slate-700 font-mono text-[10px] text-sky-300">
                          {cover.count} charts
                        </span>
                      )}
                    </div>
                  )}

                  <div className="p-4 space-y-2.5">
                    {/* Showcase Date / Week Range Header */}
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-mono text-xs font-bold text-sky-300">
                          {cardDateLabel}
                        </div>
                        <div className="font-mono text-[10px] text-slate-500">
                          {kind === 'weekly'
                            ? `${review.startDate} → ${review.endDate}`
                            : review.startDate}
                        </div>
                      </div>
                      {review.grade && (
                        <span
                          className={`px-2 py-0.5 rounded border font-mono text-[10px] font-bold shrink-0 ${getGradeBadgeClass(
                            review.grade
                          )}`}
                        >
                          {review.grade}
                        </span>
                      )}
                    </div>

                    {/* Title */}
                    <h3 className="text-sm font-bold text-slate-100 line-clamp-2 leading-snug">
                      {review.title.trim() ||
                        (kind === 'weekly' ? 'Weekly Trading Reflection' : 'Daily Trading Reflection')}
                    </h3>

                    {/* Linked Trades Performance Bar */}
                    {linked.length > 0 && (
                      <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-slate-950/70 border border-slate-800/80 font-mono text-[11px] tabular-nums">
                        <span className="text-slate-400">
                          {linked.length} {linked.length === 1 ? 'trade' : 'trades'} ·{' '}
                          {winRate.toFixed(0)}% WR
                        </span>
                        <span
                          className={`font-bold ${
                            netPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          {formatCurrency(netPnl)}
                        </span>
                      </div>
                    )}

                    {/* Free-form Preview */}
                    {preview && (
                      <p className="text-xs text-slate-300 line-clamp-3 leading-relaxed">
                        {preview}
                      </p>
                    )}

                    {/* Mindset & Tags */}
                    {(review.mindset || (review.tags && review.tags.length > 0)) && (
                      <div className="flex flex-wrap gap-1 pt-0.5">
                        {review.mindset && (
                          <span className="px-2 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-500/30 font-mono text-[9px]">
                            {review.mindset}
                          </span>
                        )}
                        {(review.tags || []).slice(0, 3).map((tag) => (
                          <span
                            key={tag}
                            className="px-1.5 py-0.5 rounded bg-purple-500/15 text-purple-300 border border-purple-500/30 font-mono text-[9px]"
                          >
                            #{tag}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Card Footer Metrics */}
                <div className="px-4 py-2.5 border-t border-slate-800/80 flex items-center justify-between gap-2 font-mono text-[10px] text-slate-400">
                  <div className="flex items-center gap-2.5">
                    {experimentCount > 0 && (
                      <span className="text-purple-300">
                        {experimentCount} {experimentCount === 1 ? 'exp' : 'exps'}
                      </span>
                    )}
                    {todoBlocks.length > 0 && (
                      <span>
                        {doneTodos}/{todoBlocks.length} tasks
                      </span>
                    )}
                    {cover && <span>{cover.count} img</span>}
                    {experimentCount === 0 && todoBlocks.length === 0 && !cover && (
                      <span>{(review.blocks || []).length} blocks</span>
                    )}
                  </div>
                  <span className="text-sky-400 group-hover:translate-x-0.5 transition">
                    Open →
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
