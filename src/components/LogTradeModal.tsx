import React, { useMemo, useState } from 'react';
import { DISCIPLINE_RULES, TRADING_SESSIONS } from '../constants';
import { CopyStack, FeeSchedule, PropAccount, RuleValue, Trade } from '../types';

interface LogTradeModalProps {
  accounts: PropAccount[];
  stacks: CopyStack[];
  feeSchedule: FeeSchedule;
  strategyTags: string[];
  onCreateTag: (tag: string) => void;
  onClose: () => void;
  onSave: (batch: Trade[], message: string) => void;
}

export function LogTradeModal({
  accounts,
  stacks,
  feeSchedule,
  strategyTags = [],
  onCreateTag,
  onClose,
  onSave,
}: LogTradeModalProps) {
  const [targetMode, setTargetMode] = useState<'STACK' | 'ACCOUNT'>(
    stacks.length > 0 ? 'STACK' : 'ACCOUNT'
  );
  const [selectedStackId, setSelectedStackId] = useState(stacks[0]?.id || '');
  const [selectedAccountName, setSelectedAccountName] = useState(
    accounts[0]?.name || 'DEFAULT-ACCOUNT'
  );
  const [newTagInput, setNewTagInput] = useState('');

  const [form, setForm] = useState({
    date: new Date().toISOString().slice(0, 10),
    instrument: 'MNQ',
    dir: 'LONG' as 'LONG' | 'SHORT',
    qty: '4',
    outcome: 'WIN' as 'WIN' | 'LOSS',
    pnlAmount: '250',
    holdValue: '15',
    holdUnit: 'm' as 's' | 'm' | 'h',
    session: 'NY AM',
    tags: [] as string[],
    notes: '',
  });

  const toggleTag = (tag: string) => {
    setForm((prev) => ({
      ...prev,
      tags: prev.tags.includes(tag)
        ? prev.tags.filter((t) => t !== tag)
        : [...prev.tags, tag],
    }));
  };

  const handleCreateAndAttachTag = () => {
    const clean = newTagInput.trim();
    if (!clean) return;
    onCreateTag(clean);
    setForm((prev) => ({
      ...prev,
      tags: prev.tags.includes(clean) ? prev.tags : [...prev.tags, clean],
    }));
    setNewTagInput('');
  };

  const activeStack = useMemo(
    () => stacks.find((s) => s.id === selectedStackId),
    [stacks, selectedStackId]
  );

  const stackPreviewTargets = useMemo(() => {
    if (!activeStack) return [];
    const leader = accounts.find((a) => a.id === activeStack.leaderAccountId);
    const list: {
      account: PropAccount;
      role: 'Leader' | 'Follower';
      mult: number;
      scaledQty: number;
    }[] = [];
    if (leader) {
      list.push({
        account: leader,
        role: 'Leader',
        mult: 1.0,
        scaledQty: parseFloat(form.qty) || 1,
      });
    }
    activeStack.followers
      .filter((f) => f.active)
      .forEach((f) => {
        const acc = accounts.find((a) => a.id === f.accountId);
        if (acc) {
          const baseQty = parseFloat(form.qty) || 1;
          const scaledQty = +(baseQty * f.multiplier).toFixed(2);
          list.push({
            account: acc,
            role: 'Follower',
            mult: f.multiplier,
            scaledQty,
          });
        }
      });
    return list;
  }, [activeStack, accounts, form.qty]);

  const buildTradeObject = (
    accName: string,
    qtyVal: number,
    multVal: number,
    stackTitle: string | null,
    idxSuffix: number
  ): Trade => {
    const rawPnl = Math.abs(parseFloat(form.pnlAmount) || 0);
    const signedGross = +(
      rawPnl *
      (form.outcome === 'LOSS' ? -1 : 1) *
      multVal
    ).toFixed(2);
    const instKey = form.instrument.trim().toUpperCase();
    const fees = +(qtyVal * (feeSchedule[instKey] || 0)).toFixed(2);
    const netPnl = +(signedGross - fees).toFixed(2);

    const hVal = Math.max(0, parseFloat(form.holdValue) || 0);
    const holdSeconds = Math.round(
      form.holdUnit === 'h'
        ? hVal * 3600
        : form.holdUnit === 'm'
          ? hVal * 60
          : hVal
    );

    const entryTime = '09:30:00';
    const exitDateObj = new Date(1970, 0, 1, 9, 30, holdSeconds);
    const exitTime = exitDateObj.toTimeString().slice(0, 8);

    const rules: Record<string, RuleValue> = {};
    DISCIPLINE_RULES.forEach((r) => {
      rules[r.id] = 'NA';
    });

    return {
      id: `TRD-${Date.now()}-${idxSuffix}`,
      date: form.date,
      entryTime,
      exitTime,
      holdSeconds,
      session: form.session,
      tags: form.tags,
      account: accName,
      ...(stackTitle ? { stackName: stackTitle, copyMultiplier: multVal } : {}),
      instrument: instKey,
      dir: form.dir,
      qty: qtyVal,
      avgEntry: 0,
      avgExit: 0,
      grossPnl: signedGross,
      fees,
      netPnl,
      mae: netPnl < 0 ? netPnl : 0,
      mfe: netPnl > 0 ? netPnl : 0,
      plannedSl: 0,
      plannedTp: 0,
      plannedRisk: 0,
      plannedReward: 0,
      plannedRR: 0,
      rMultiple: 0,
      rating: form.outcome === 'WIN' ? 4 : 2,
      rules,
      notes: stackTitle
        ? `[Copy-Stack: ${stackTitle} @ ${multVal}x] ${form.notes}`.trim()
        : form.notes,
      screenshots: [],
    };
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (
      targetMode === 'STACK' &&
      activeStack &&
      stackPreviewTargets.length > 0
    ) {
      const batch = stackPreviewTargets.map((tgt, idx) =>
        buildTradeObject(
          tgt.account.name,
          tgt.scaledQty,
          tgt.mult,
          activeStack.name,
          idx
        )
      );
      onSave(
        batch,
        `Replicated trade across ${batch.length} accounts in "${activeStack.name}"`
      );
    } else {
      const single = buildTradeObject(
        selectedAccountName,
        parseFloat(form.qty) || 1,
        1.0,
        null,
        0
      );
      onSave([single], `Trade logged to ${selectedAccountName}`);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 overflow-y-auto">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-lg glass-card rounded-2xl p-6 border border-sky-500/30 my-auto"
      >
        <div className="flex items-center justify-between pb-3 mb-4 border-b border-slate-800">
          <h3 className="font-mono font-bold text-sm uppercase tracking-wider text-sky-400">
            + Quick Log Trade
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-white font-mono text-xs"
          >
            ✕
          </button>
        </div>

        {/* Execution Target Selector: Single Account vs Copy-Trading Stack */}
        <div className="mb-4 p-3 rounded-xl bg-slate-950/90 border border-slate-800 font-mono text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
            <span className="text-slate-400 uppercase text-[11px]">Target:</span>
            <div className="flex items-center bg-slate-900 p-0.5 rounded-lg border border-slate-800">
              <button
                type="button"
                onClick={() => setTargetMode('STACK')}
                disabled={stacks.length === 0}
                className={`px-2.5 py-1 rounded-md transition ${
                  targetMode === 'STACK'
                    ? 'bg-purple-500/25 text-purple-200 border border-purple-400/50'
                    : 'text-slate-400 hover:text-slate-200 disabled:opacity-40'
                }`}
              >
                Copy Stack ({stacks.length})
              </button>
              <button
                type="button"
                onClick={() => setTargetMode('ACCOUNT')}
                className={`px-2.5 py-1 rounded-md transition ${
                  targetMode === 'ACCOUNT'
                    ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Single Account
              </button>
            </div>
          </div>

          {targetMode === 'STACK' && stacks.length > 0 ? (
            <div>
              <select
                value={selectedStackId}
                onChange={(e) => setSelectedStackId(e.target.value)}
                className="w-full bg-slate-900 border border-purple-500/40 rounded px-2.5 py-1.5 text-purple-200 font-semibold mb-2"
              >
                {stacks.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>

              <div className="flex flex-wrap gap-1.5">
                {stackPreviewTargets.map((t, i) => (
                  <span
                    key={i}
                    className={`px-2 py-0.5 rounded text-[10px] border ${
                      t.role === 'Leader'
                        ? 'bg-sky-500/15 text-sky-300 border-sky-500/30'
                        : 'bg-purple-500/15 text-purple-300 border-purple-500/30'
                    }`}
                  >
                    {t.account.name}: <strong>{t.scaledQty}</strong> ({t.mult}x)
                  </span>
                ))}
              </div>
            </div>
          ) : (
            <select
              value={selectedAccountName}
              onChange={(e) => setSelectedAccountName(e.target.value)}
              className="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-slate-100"
            >
              {accounts.length === 0 ? (
                <option value="DEFAULT-ACCOUNT">DEFAULT-ACCOUNT</option>
              ) : (
                accounts.map((a) => (
                  <option key={a.id} value={a.name}>
                    {a.name} ({a.firm})
                  </option>
                ))
              )}
            </select>
          )}
        </div>

        {/* Streamlined Core Fields */}
        <div className="grid grid-cols-2 gap-3.5 font-mono text-xs mb-4">
          <div>
            <label className="block text-slate-400 mb-1">Instrument *</label>
            <input
              type="text"
              list="instrument-presets"
              value={form.instrument}
              onChange={(e) =>
                setForm({ ...form, instrument: e.target.value.toUpperCase() })
              }
              placeholder="MNQ, NQ, XAUUSD..."
              className="w-full bg-slate-900 border border-slate-700 rounded px-3 py-2 text-slate-100 font-bold"
              required
            />
            <datalist id="instrument-presets">
              {Object.keys(feeSchedule).map((inst) => (
                <option key={inst} value={inst} />
              ))}
            </datalist>
          </div>

          <div>
            <label className="block text-slate-400 mb-1">Long or Short *</label>
            <div className="grid grid-cols-2 gap-1.5 bg-slate-950 p-1 rounded border border-slate-800">
              <button
                type="button"
                onClick={() => setForm({ ...form, dir: 'LONG' })}
                className={`py-1.5 rounded font-bold transition ${
                  form.dir === 'LONG'
                    ? 'bg-emerald-500/25 text-emerald-300 border border-emerald-500/50'
                    : 'text-slate-500 hover:text-slate-300'
                }`}
              >
                LONG
              </button>
              <button
                type="button"
                onClick={() => setForm({ ...form, dir: 'SHORT' })}
                className={`py-1.5 rounded font-bold transition ${
                  form.dir === 'SHORT'
                    ? 'bg-rose-500/25 text-rose-300 border border-rose-500/50'
                    : 'text-slate-500 hover:text-slate-300'
                }`}
              >
                SHORT
              </button>
            </div>
          </div>

          <div>
            <label className="block text-slate-400 mb-1">
              Contract Size (Qty) *
            </label>
            <input
              type="number"
              step="0.01"
              min="0.01"
              value={form.qty}
              onChange={(e) => setForm({ ...form, qty: e.target.value })}
              className="w-full bg-slate-900 border border-slate-700 rounded px-3 py-2 text-slate-100 font-bold"
              required
            />
          </div>

          <div>
            <label className="block text-slate-400 mb-1">Holding Time *</label>
            <div className="flex gap-1.5">
              <input
                type="number"
                step="0.1"
                min="0"
                value={form.holdValue}
                onChange={(e) => setForm({ ...form, holdValue: e.target.value })}
                className="w-full bg-slate-900 border border-slate-700 rounded px-3 py-2 text-slate-100 font-bold"
                required
              />
              <select
                value={form.holdUnit}
                onChange={(e) =>
                  setForm({
                    ...form,
                    holdUnit: e.target.value as 's' | 'm' | 'h',
                  })
                }
                className="bg-slate-900 border border-slate-700 rounded px-2 py-2 text-sky-300 font-semibold"
              >
                <option value="s">sec</option>
                <option value="m">min</option>
                <option value="h">hrs</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-slate-400 mb-1">Win or Loss *</label>
            <div className="grid grid-cols-2 gap-1.5 bg-slate-950 p-1 rounded border border-slate-800">
              <button
                type="button"
                onClick={() => setForm({ ...form, outcome: 'WIN' })}
                className={`py-1.5 rounded font-bold transition ${
                  form.outcome === 'WIN'
                    ? 'bg-emerald-500/25 text-emerald-300 border border-emerald-500/50'
                    : 'text-slate-500 hover:text-slate-300'
                }`}
              >
                WIN (+)
              </button>
              <button
                type="button"
                onClick={() => setForm({ ...form, outcome: 'LOSS' })}
                className={`py-1.5 rounded font-bold transition ${
                  form.outcome === 'LOSS'
                    ? 'bg-rose-500/25 text-rose-300 border border-rose-500/50'
                    : 'text-slate-500 hover:text-slate-300'
                }`}
              >
                LOSS (-)
              </button>
            </div>
          </div>

          <div>
            <label className="block text-slate-400 mb-1">P/L Amount ($) *</label>
            <input
              type="number"
              step="0.01"
              min="0"
              placeholder="250.00"
              value={form.pnlAmount}
              onChange={(e) => setForm({ ...form, pnlAmount: e.target.value })}
              className={`w-full bg-slate-900 border rounded px-3 py-2 font-bold ${
                form.outcome === 'WIN'
                  ? 'border-emerald-500/40 text-emerald-400'
                  : 'border-rose-500/40 text-rose-400'
              }`}
              required
            />
          </div>

          <div>
            <label className="block text-slate-400 mb-1">Trading Session *</label>
            <select
              value={form.session}
              onChange={(e) => setForm({ ...form, session: e.target.value })}
              className="w-full bg-slate-900 border border-slate-700 rounded px-3 py-1.5 text-sky-300 font-semibold"
            >
              {TRADING_SESSIONS.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-slate-400 mb-1">Trade Date</label>
            <input
              type="date"
              value={form.date}
              onChange={(e) => setForm({ ...form, date: e.target.value })}
              className="w-full bg-slate-900 border border-slate-700 rounded px-3 py-1.5 text-slate-200"
              required
            />
          </div>
        </div>

        {/* Strategy Tags Selector & Inline Tag Creator */}
        <div className="mb-4 p-3 rounded-xl bg-slate-950/90 border border-purple-500/25 font-mono text-xs">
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
                    handleCreateAndAttachTag();
                  }
                }}
                placeholder="New tag name..."
                className="bg-slate-900 border border-slate-700 rounded px-2 py-1 text-[11px] text-slate-200 w-32"
              />
              <button
                type="button"
                onClick={handleCreateAndAttachTag}
                className="px-2 py-1 rounded bg-purple-500/20 hover:bg-purple-500/30 text-purple-200 border border-purple-400/40 text-[11px] font-bold"
              >
                + Create Tag
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {strategyTags.map((tag) => {
              const selected = form.tags.includes(tag);
              return (
                <button
                  key={tag}
                  type="button"
                  onClick={() => toggleTag(tag)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] border transition ${
                    selected
                      ? 'bg-purple-500/25 text-purple-200 border-purple-400/60 font-bold'
                      : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-slate-200'
                  }`}
                >
                  {selected ? '✓ ' : '+ '}#{tag}
                </button>
              );
            })}
          </div>
        </div>

        <div className="mb-4">
          <label className="block font-mono text-xs text-slate-400 mb-1">
            Quick Note (Optional)
          </label>
          <input
            type="text"
            value={form.notes}
            onChange={(e) => setForm({ ...form, notes: e.target.value })}
            className="w-full bg-slate-900 border border-slate-700 rounded px-3 py-1.5 text-xs text-slate-100"
            placeholder="Setup tag or quick comment..."
          />
        </div>

        <div className="flex justify-end gap-2 pt-3 border-t border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded bg-slate-900 text-slate-300 font-mono text-xs"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="px-4 py-1.5 rounded bg-sky-500 hover:bg-sky-400 text-slate-950 cta-solid-ink font-mono font-bold text-xs"
          >
            {targetMode === 'STACK' && stackPreviewTargets.length > 0
              ? `Save Across ${stackPreviewTargets.length} Stacked Accounts`
              : 'Save Trade'}
          </button>
        </div>
      </form>
    </div>
  );
}
