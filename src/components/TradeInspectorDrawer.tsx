import React, { useEffect, useState } from 'react';
import { DISCIPLINE_RULES, TRADING_SESSIONS } from '../constants';
import { RuleValue, Trade } from '../types';
import { compressImageToDataUrl, formatCurrency } from '../utils/analytics';

interface TradeInspectorDrawerProps {
  trade: Trade;
  strategyTags: string[];
  onCreateTag: (tag: string) => void;
  onClose: () => void;
  onUpdate: (updated: Trade) => void;
  onDelete: (id: string) => void;
  onZoomImage: (src: string) => void;
}

export function TradeInspectorDrawer({
  trade,
  strategyTags = [],
  onCreateTag,
  onClose,
  onUpdate,
  onDelete,
  onZoomImage,
}: TradeInspectorDrawerProps) {
  const [notes, setNotes] = useState(trade.notes || '');
  const [rating, setRating] = useState(trade.rating || 3);
  const [session, setSession] = useState(trade.session || 'NY AM');
  const [tags, setTags] = useState<string[]>(
    Array.isArray(trade.tags) ? trade.tags : []
  );
  const [newTagInput, setNewTagInput] = useState('');
  const [rules, setRules] = useState<Record<string, RuleValue>>(trade.rules || {});
  const [screenshots, setScreenshots] = useState<string[]>(trade.screenshots || []);

  useEffect(() => {
    setNotes(trade.notes || '');
    setRating(trade.rating || 3);
    setSession(trade.session || 'NY AM');
    setTags(Array.isArray(trade.tags) ? trade.tags : []);
    setRules(trade.rules || {});
    setScreenshots(trade.screenshots || []);
  }, [trade]);

  const persistChanges = (patch: Partial<Trade>) => {
    onUpdate({
      ...trade,
      notes,
      rating,
      session,
      tags,
      rules,
      screenshots,
      ...patch,
    });
  };

  const toggleTag = (tg: string) => {
    const next = tags.includes(tg) ? tags.filter((x) => x !== tg) : [...tags, tg];
    setTags(next);
    persistChanges({ tags: next });
  };

  const handleAddCustomTag = () => {
    const clean = newTagInput.trim();
    if (!clean) return;
    onCreateTag(clean);
    const next = tags.includes(clean) ? tags : [...tags, clean];
    setTags(next);
    setNewTagInput('');
    persistChanges({ tags: next });
  };

  const toggleRule = (ruleId: string, val: RuleValue) => {
    const next = { ...rules, [ruleId]: val };
    setRules(next);
    persistChanges({ rules: next });
  };

  const handleImageFiles = async (files: FileList | Blob[]) => {
    const list = Array.from(files);
    const additions: string[] = [];
    for (const file of list) {
      if (!file.type.startsWith('image/')) continue;
      try {
        const dataUrl = await compressImageToDataUrl(file);
        additions.push(dataUrl);
      } catch {
        // skip unreadable image
      }
    }
    if (additions.length === 0) return;
    const next = [...screenshots, ...additions].slice(0, 2);
    setScreenshots(next);
    persistChanges({ screenshots: next });
  };

  const handlePaste = (e: React.ClipboardEvent) => {
    const items = e.clipboardData?.items || [];
    const blobs: Blob[] = [];
    for (let i = 0; i < items.length; i++) {
      if (items[i].type.indexOf('image') !== -1) {
        const blob = items[i].getAsFile();
        if (blob) blobs.push(blob);
      }
    }
    if (blobs.length > 0) {
      void handleImageFiles(blobs);
    }
  };

  const removeScreenshot = (idx: number) => {
    const next = screenshots.filter((_, i) => i !== idx);
    setScreenshots(next);
    persistChanges({ screenshots: next });
  };

  return (
    <div
      onPaste={handlePaste}
      className="fixed inset-0 z-50 flex justify-end bg-black/75 backdrop-blur-xs"
    >
      <div className="w-full max-w-2xl bg-[var(--bg-drawer)] border-l border-sky-500/30 h-full overflow-y-auto p-6 flex flex-col justify-between">
        <div>
          {/* Drawer Header */}
          <div className="flex items-start justify-between gap-3 pb-4 mb-5 border-b border-slate-800">
            <div>
              <div className="flex items-center gap-2 font-mono text-xs text-slate-400">
                <span>{trade.account}</span>
                <span>•</span>
                <span>
                  {trade.date} ({trade.entryTime} &rarr; {trade.exitTime})
                </span>
              </div>
              <h2 className="text-xl font-mono font-bold text-slate-100 flex items-center gap-2.5 mt-1">
                <span>{trade.instrument}</span>
                <span
                  className={`px-2 py-0.5 rounded text-xs ${
                    trade.dir === 'LONG'
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'bg-rose-500/20 text-rose-300'
                  }`}
                >
                  {trade.dir} {trade.qty}x
                </span>
                <span
                  className={
                    trade.netPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
                  }
                >
                  {formatCurrency(trade.netPnl)}
                </span>
              </h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1 rounded-lg bg-slate-900 border border-slate-700 text-slate-300 hover:text-white font-mono text-xs"
            >
              ✕ Close
            </button>
          </div>

          {/* Session, Rating & Strategy Tags */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-5 font-mono text-xs">
            <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
              <label className="block text-slate-400 mb-1">Trading Session</label>
              <select
                value={session}
                onChange={(e) => {
                  setSession(e.target.value);
                  persistChanges({ session: e.target.value });
                }}
                className="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-sky-300 font-semibold"
              >
                {TRADING_SESSIONS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
              <label className="block text-slate-400 mb-1">
                Execution Quality Rating
              </label>
              <div className="flex items-center gap-1.5 pt-1">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    onClick={() => {
                      setRating(star);
                      persistChanges({ rating: star });
                    }}
                    className={`text-lg ${
                      star <= rating ? 'text-amber-400' : 'text-slate-700'
                    }`}
                  >
                    ★
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Strategy Tags Manager */}
          <div className="p-3.5 rounded-xl bg-slate-950 border border-purple-500/30 mb-5 font-mono text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <span className="text-purple-300 font-bold uppercase text-[11px]">
                Strategy Tags
              </span>
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={newTagInput}
                  onChange={(e) => setNewTagInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddCustomTag();
                    }
                  }}
                  placeholder="New tag..."
                  className="bg-slate-900 border border-slate-700 rounded px-2 py-1 text-[11px] text-slate-200 w-32"
                />
                <button
                  type="button"
                  onClick={handleAddCustomTag}
                  className="px-2 py-1 rounded bg-purple-500/20 text-purple-200 border border-purple-400/40 text-[11px] font-bold"
                >
                  + Create Tag
                </button>
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {strategyTags.map((tg) => {
                const active = tags.includes(tg);
                return (
                  <button
                    key={tg}
                    type="button"
                    onClick={() => toggleTag(tg)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] border transition ${
                      active
                        ? 'bg-purple-500/25 text-purple-200 border-purple-400/60 font-bold'
                        : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-slate-200'
                    }`}
                  >
                    {active ? '✓ ' : '+ '}#{tg}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Trade Notes */}
          <div className="mb-5">
            <label className="block font-mono text-xs text-slate-400 mb-1.5">
              Post-Trade Commentary &amp; Notes
            </label>
            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              onBlur={() => persistChanges({ notes })}
              placeholder="Document HTF bias, entry confirmation, and psychological state..."
              className="w-full bg-slate-950 border border-slate-800 rounded-xl p-3 text-xs text-slate-100 focus:outline-none focus:border-sky-500"
            />
          </div>

          {/* Chart Screenshots (Drag/Drop or Ctrl+V Paste) */}
          <div className="mb-5 font-mono text-xs">
            <div className="flex items-center justify-between mb-2">
              <span className="text-slate-400">
                Chart Screenshots (Up to 2 • Ctrl+V anywhere in drawer to paste)
              </span>
              <label className="px-2.5 py-1 rounded bg-sky-500/15 text-sky-300 border border-sky-500/30 cursor-pointer">
                + Upload Image
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files) {
                      void handleImageFiles(e.target.files);
                      e.target.value = '';
                    }
                  }}
                />
              </label>
            </div>

            {screenshots.length > 0 && (
              <div className="grid grid-cols-2 gap-3">
                {screenshots.map((src, idx) => (
                  <div
                    key={idx}
                    className="relative group rounded-xl overflow-hidden border border-slate-800"
                  >
                    <img
                      src={src}
                      alt={`Chart ${idx + 1}`}
                      onClick={() => onZoomImage(src)}
                      className="w-full h-36 object-cover cursor-zoom-in"
                    />
                    <button
                      type="button"
                      onClick={() => removeScreenshot(idx)}
                      className="absolute top-2 right-2 px-2 py-0.5 rounded bg-rose-500 text-slate-950 font-bold text-[10px] opacity-0 group-hover:opacity-100 transition"
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Discipline & Rule Checklist */}
          <div className="mb-6">
            <h3 className="text-xs font-mono uppercase tracking-wider text-amber-400 font-bold mb-2.5">
              Discipline &amp; Execution Checklist
            </h3>
            <div className="space-y-1.5 font-mono text-xs">
              {DISCIPLINE_RULES.map((rule) => {
                const current = rules[rule.id] || 'NA';
                return (
                  <div
                    key={rule.id}
                    className="flex items-center justify-between p-2 rounded-lg bg-slate-950/80 border border-slate-800/80"
                  >
                    <span className="text-slate-300">{rule.label}</span>
                    <div className="flex items-center gap-1">
                      {(['Yes', 'No', 'NA'] as RuleValue[]).map((opt) => (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => toggleRule(rule.id, opt)}
                          className={`px-2 py-0.5 rounded text-[10px] font-bold transition ${
                            current === opt
                              ? opt === 'Yes'
                                ? 'bg-emerald-500/25 text-emerald-300 border border-emerald-500/50'
                                : opt === 'No'
                                  ? 'bg-rose-500/25 text-rose-300 border border-rose-500/50'
                                  : 'bg-slate-700 text-slate-200'
                              : 'bg-slate-900 text-slate-500 hover:text-slate-300'
                          }`}
                        >
                          {opt}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Footer Delete */}
        <div className="pt-4 border-t border-slate-800 flex items-center justify-between font-mono text-xs">
          <button
            type="button"
            onClick={() => onDelete(trade.id)}
            className="px-3 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-rose-400 font-bold"
          >
            Delete Execution
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-sky-500 text-slate-950 cta-solid-ink font-bold"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
