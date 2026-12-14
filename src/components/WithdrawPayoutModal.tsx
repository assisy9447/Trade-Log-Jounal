import React, { useMemo, useState } from 'react';
import { ACCOUNT_PHASES, PROP_FIRMS_LIST, TRADING_PLATFORMS } from '../constants';
import { PropAccount } from '../types';
import { formatCurrency } from '../utils/analytics';

export interface WithdrawPayoutPayload {
  mode: 'EXISTING' | 'NEW_OLD';
  existingAccountId?: string;
  newAccount?: {
    name: string;
    firm: string;
    platform: string;
    phase: string;
    accountSize: number;
  };
  amount: number;
  date: string;
  note: string;
  markCashOut: boolean;
}

interface WithdrawPayoutModalProps {
  accounts: PropAccount[];
  initialAccountId?: string | null;
  totalGrossSpends: number;
  totalCashOuts: number;
  onClose: () => void;
  onConfirm: (payload: WithdrawPayoutPayload) => void;
}

export function WithdrawPayoutModal({
  accounts,
  initialAccountId = null,
  totalGrossSpends,
  totalCashOuts,
  onClose,
  onConfirm,
}: WithdrawPayoutModalProps) {
  const defaultMode: 'EXISTING' | 'NEW_OLD' =
    accounts.length > 0 ? 'EXISTING' : 'NEW_OLD';
  const [mode, setMode] = useState<'EXISTING' | 'NEW_OLD'>(defaultMode);
  const [selectedAccountId, setSelectedAccountId] = useState<string>(
    initialAccountId || accounts[0]?.id || ''
  );

  // Inline old/unloaded account fields
  const [newAccName, setNewAccName] = useState('');
  const [newAccFirm, setNewAccFirm] = useState(PROP_FIRMS_LIST[0]);
  const [customFirm, setCustomFirm] = useState('');
  const [newAccPlatform, setNewAccPlatform] = useState('Tradovate');
  const [newAccPhase, setNewAccPhase] = useState('Sim Funded / PA');
  const [newAccSize, setNewAccSize] = useState('50000');

  // Withdrawal details
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [note, setNote] = useState('');
  const [markCashOut, setMarkCashOut] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const selectedAccount = useMemo(
    () => accounts.find((a) => a.id === selectedAccountId) || null,
    [accounts, selectedAccountId]
  );

  const parsedAmount = parseFloat(amount);
  const validAmount = !isNaN(parsedAmount) && parsedAmount > 0 ? parsedAmount : 0;

  const spendPreview = useMemo(() => {
    const currentRemainingSpend = Math.max(0, totalGrossSpends - totalCashOuts);
    const projectedTotalCashOuts = totalCashOuts + validAmount;
    const projectedRemainingSpend = Math.max(
      0,
      totalGrossSpends - projectedTotalCashOuts
    );
    const projectedNetRoi = projectedTotalCashOuts - totalGrossSpends;
    return {
      currentRemainingSpend,
      projectedTotalCashOuts,
      projectedRemainingSpend,
      projectedNetRoi,
    };
  }, [totalGrossSpends, totalCashOuts, validAmount]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!validAmount || validAmount <= 0) {
      setErrorMsg('Enter a valid payout amount greater than $0.00.');
      return;
    }

    if (mode === 'EXISTING') {
      if (!selectedAccountId || !selectedAccount) {
        setErrorMsg('Select a loaded account or switch to Add Old Account.');
        return;
      }
      onConfirm({
        mode: 'EXISTING',
        existingAccountId: selectedAccount.id,
        amount: +validAmount.toFixed(2),
        date,
        note: note.trim(),
        markCashOut,
      });
      return;
    }

    const resolvedFirm =
      newAccFirm === 'Custom' ? customFirm.trim() : newAccFirm;
    if (!newAccName.trim()) {
      setErrorMsg('Enter a name for the old/unloaded account.');
      return;
    }
    if (!resolvedFirm) {
      setErrorMsg('Specify the prop firm name.');
      return;
    }

    onConfirm({
      mode: 'NEW_OLD',
      newAccount: {
        name: newAccName.trim(),
        firm: resolvedFirm,
        platform: newAccPlatform,
        phase: newAccPhase,
        accountSize: Math.max(0, Number(newAccSize) || 50000),
      },
      amount: +validAmount.toFixed(2),
      date,
      note: note.trim(),
      markCashOut,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 overflow-y-auto">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-xl glass-card rounded-2xl p-6 border border-emerald-500/40 my-auto"
      >
        <div className="flex items-start justify-between gap-3 pb-3 mb-4 border-b border-slate-800">
          <div>
            <h3 className="font-mono font-bold text-sm uppercase tracking-wider text-emerald-400">
              Withdraw Payout · Cash Out
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Records a green Cash Out payout, deducts from your prop spends, and updates account status.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-white font-mono text-xs px-2 py-1"
          >
            ✕
          </button>
        </div>

        {/* Account Source Selector: Loaded Account vs Add Old Account */}
        <div className="mb-4">
          <label className="block font-mono text-[11px] text-slate-400 mb-1.5">
            Account Source
          </label>
          <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-950 border border-slate-800 font-mono text-xs">
            <button
              type="button"
              onClick={() => setMode('EXISTING')}
              disabled={accounts.length === 0}
              className={`py-2 px-3 rounded-lg font-semibold transition whitespace-nowrap ${
                mode === 'EXISTING'
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                  : 'text-slate-400 hover:text-slate-200 disabled:opacity-40 border border-transparent'
              }`}
            >
              Loaded Account ({accounts.length})
            </button>
            <button
              type="button"
              onClick={() => setMode('NEW_OLD')}
              className={`py-2 px-3 rounded-lg font-semibold transition whitespace-nowrap ${
                mode === 'NEW_OLD'
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                  : 'text-slate-400 hover:text-slate-200 border border-transparent'
              }`}
            >
              + Add Old / Unloaded Account
            </button>
          </div>
        </div>

        <div className="space-y-4 font-mono text-xs mb-5">
          {mode === 'EXISTING' ? (
            <div>
              <label className="block text-slate-400 mb-1">Select Account *</label>
              <select
                value={selectedAccountId}
                onChange={(e) => setSelectedAccountId(e.target.value)}
                className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 focus:outline-none focus:border-emerald-500"
              >
                {accounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.name} — {acc.firm} · {acc.platform || 'Tradovate'} ({acc.status}
                    {acc.payoutsTotal > 0
                      ? ` · ${formatCurrency(acc.payoutsTotal)} cashed out`
                      : ''}
                    )
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => setMode('NEW_OLD')}
                className="mt-1.5 text-[11px] text-emerald-400 hover:text-emerald-300 underline underline-offset-2"
              >
                Account not loaded? Add an old account to log this payout
              </button>
            </div>
          ) : (
            <div className="p-3.5 rounded-xl bg-slate-950/75 border border-slate-800 space-y-3">
              <div className="text-[11px] font-bold text-emerald-300">
                Add Old / Unloaded Account for Payout
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-400 mb-1">Account Name *</label>
                  <input
                    type="text"
                    placeholder="e.g., Topstep 50K XFA #01 (Old)"
                    value={newAccName}
                    onChange={(e) => setNewAccName(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 focus:outline-none focus:border-emerald-500"
                    required={mode === 'NEW_OLD'}
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Prop Firm *</label>
                  <select
                    value={newAccFirm}
                    onChange={(e) => setNewAccFirm(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 focus:outline-none focus:border-emerald-500"
                  >
                    {PROP_FIRMS_LIST.map((f) => (
                      <option key={f} value={f}>
                        {f}
                      </option>
                    ))}
                  </select>
                </div>

                {newAccFirm === 'Custom' && (
                  <div className="sm:col-span-2">
                    <label className="block text-slate-400 mb-1">Custom Firm Name *</label>
                    <input
                      type="text"
                      placeholder="Enter prop firm name"
                      value={customFirm}
                      onChange={(e) => setCustomFirm(e.target.value)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-100"
                      required
                    />
                  </div>
                )}

                <div>
                  <label className="block text-slate-400 mb-1">Trading Platform</label>
                  <select
                    value={newAccPlatform}
                    onChange={(e) => setNewAccPlatform(e.target.value)}
                    className="w-full bg-slate-900 border border-sky-500/40 rounded-lg px-3 py-2 text-slate-100"
                  >
                    {TRADING_PLATFORMS.filter((p) => p !== 'Custom').map((pl) => (
                      <option key={pl} value={pl}>
                        {pl}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Account Size ($)</label>
                  <input
                    type="number"
                    min="0"
                    step="1000"
                    value={newAccSize}
                    onChange={(e) => setNewAccSize(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 tabular-nums"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-slate-400 mb-1">Account Phase</label>
                  <select
                    value={newAccPhase}
                    onChange={(e) => setNewAccPhase(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-100"
                  >
                    {ACCOUNT_PHASES.map((ph) => (
                      <option key={ph} value={ph}>
                        {ph}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          )}

          {/* Payout Amount & Date */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-slate-400 mb-1">Payout Amount (USD) *</label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                placeholder="e.g., 2000.00"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-full bg-slate-900 border border-emerald-500/40 rounded-lg px-3 py-2 text-emerald-300 text-sm font-bold tabular-nums focus:outline-none focus:border-emerald-400"
                required
              />
            </div>

            <div>
              <label className="block text-slate-400 mb-1">Payout Date *</label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 tabular-nums focus:outline-none focus:border-emerald-500"
                required
              />
            </div>
          </div>

          <div>
            <label className="block text-slate-400 mb-1">Payout Reference / Note</label>
            <input
              type="text"
              placeholder='e.g., "Payout #1 via Rise", "Historical PA Payout"'
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 focus:outline-none focus:border-emerald-500"
            />
          </div>

          {/* Mark Cash Out Checkbox */}
          <label className="flex items-center gap-2.5 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 cursor-pointer">
            <input
              type="checkbox"
              checked={markCashOut}
              onChange={(e) => setMarkCashOut(e.target.checked)}
              className="accent-emerald-500 w-4 h-4 rounded"
            />
            <div>
              <span className="text-emerald-300 font-bold">
                Mark account as Cash Out (Green)
              </span>
              <span className="block text-[11px] text-slate-400">
                Updates account status to Cash Out and highlights payouts in green.
              </span>
            </div>
          </label>

          {/* Live Spend Deduction Preview */}
          <div className="p-3.5 rounded-xl bg-slate-950/80 border border-slate-800 space-y-1.5 tabular-nums">
            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <span>Gross Prop Spends (Ledger)</span>
              <span className="text-rose-400 font-semibold">
                {formatCurrency(-totalGrossSpends)}
              </span>
            </div>
            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <span>Total Cash Out (After Withdrawal)</span>
              <span className="text-emerald-400 font-bold">
                +{formatCurrency(spendPreview.projectedTotalCashOuts)}
              </span>
            </div>
            <div className="pt-1.5 mt-1 border-t border-slate-800 flex items-center justify-between text-xs font-bold">
              <span className="text-slate-300">
                {spendPreview.projectedRemainingSpend > 0
                  ? 'Remaining Spends to Recover'
                  : 'Spends Covered · Net Cash ROI'}
              </span>
              <span
                className={
                  spendPreview.projectedRemainingSpend > 0
                    ? 'text-amber-300'
                    : 'text-emerald-400'
                }
              >
                {spendPreview.projectedRemainingSpend > 0
                  ? formatCurrency(-spendPreview.projectedRemainingSpend)
                  : `+${formatCurrency(spendPreview.projectedNetRoi)}`}
              </span>
            </div>
          </div>

          {errorMsg && (
            <div className="p-2.5 rounded-lg bg-rose-500/15 border border-rose-500/40 text-rose-300 text-xs">
              {errorMsg}
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2 pt-3 border-t border-slate-800 font-mono text-xs">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 cta-solid-ink font-bold transition shadow-[0_0_15px_rgba(16,185,129,0.3)]"
          >
            Confirm Cash Out {validAmount > 0 ? `(${formatCurrency(validAmount)})` : ''}
          </button>
        </div>
      </form>
    </div>
  );
}
