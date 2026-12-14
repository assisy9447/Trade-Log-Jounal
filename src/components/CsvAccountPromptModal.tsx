import React, { useState } from 'react';
import { PROP_FIRMS_LIST, TRADING_PLATFORMS } from '../constants';
import { CsvImportQueue, FinalizeCsvOptions, PropAccount } from '../types';

interface CsvAccountPromptModalProps {
  queue: CsvImportQueue;
  accounts: PropAccount[];
  onClose: () => void;
  onConfirm: (options: FinalizeCsvOptions) => void;
}

export function CsvAccountPromptModal({
  queue,
  accounts,
  onClose,
  onConfirm,
}: CsvAccountPromptModalProps) {
  const [targetMode, setTargetMode] = useState<'EXISTING' | 'NEW'>(
    accounts.length > 0 ? 'EXISTING' : 'NEW'
  );
  const [selectedAccount, setSelectedAccount] = useState(
    accounts[0]?.name || ''
  );
  const [newAccountName, setNewAccountName] = useState(
    queue.detectedCsvAccounts?.[0] || `PROP-ACC-${accounts.length + 1}`
  );
  const [newAccountFirm, setNewAccountFirm] = useState('MyFundedFutures');
  const [newAccountPlatform, setNewAccountPlatform] = useState(
    queue.detectedPlatform && TRADING_PLATFORMS.includes(queue.detectedPlatform)
      ? queue.detectedPlatform
      : 'Tradovate'
  );
  const [newAccountSize, setNewAccountSize] = useState(50000);
  const [skipExactSameAccountDups, setSkipExactSameAccountDups] = useState(true);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onConfirm({
      fileName: queue.fileName,
      parsedRows: queue.parsedRows,
      targetAccountMode: targetMode,
      selectedAccount,
      newAccountName,
      newAccountFirm,
      newAccountPlatform,
      newAccountSize,
      skipExactSameAccountDups,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm p-4">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-lg glass-card rounded-2xl p-6 border border-amber-500/40 font-mono text-xs"
      >
        <div className="flex items-center justify-between pb-3 mb-4 border-b border-slate-800">
          <h3 className="font-bold text-sm text-amber-300">
            Assign Prop Firm Account for Statement
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-white"
          >
            ✕
          </button>
        </div>

        <p className="text-slate-300 mb-3">
          Parsed{' '}
          <strong className="text-sky-400">{queue.parsedRows.length}</strong>{' '}
          consolidated trade(s) from{' '}
          <span className="text-slate-200">{queue.fileName}</span>
          {queue.detectedPlatform && (
            <span className="ml-1.5 inline-block px-1.5 py-0.5 rounded bg-sky-500/20 border border-sky-500/40 text-sky-300 text-[10px] font-bold">
              {queue.detectedPlatform}
            </span>
          )}
          .
          {queue.crossAccountDupCount > 0 && (
            <span className="block mt-1.5 text-amber-300">
              ⚠ {queue.crossAccountDupCount} execution(s) match timestamps
              already logged on another account (copy-trade detected). Choose
              which Prop Firm account to assign them to:
            </span>
          )}
        </p>

        <div className="space-y-3 mb-4">
          {accounts.length > 0 && (
            <label className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-950 border border-slate-800 cursor-pointer">
              <input
                type="radio"
                checked={targetMode === 'EXISTING'}
                onChange={() => setTargetMode('EXISTING')}
                className="mt-1 accent-sky-400"
              />
              <div className="flex-1">
                <div className="font-bold text-slate-100 mb-1.5">
                  Assign to Existing Prop Firm Account
                </div>
                <select
                  value={selectedAccount}
                  onChange={(e) => {
                    setTargetMode('EXISTING');
                    setSelectedAccount(e.target.value);
                  }}
                  className="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-slate-100"
                >
                  {accounts.map((a) => (
                    <option key={a.id} value={a.name}>
                      {a.name} ({a.firm} · {a.platform || 'Tradovate'})
                    </option>
                  ))}
                </select>
              </div>
            </label>
          )}

          <label className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-950 border border-slate-800 cursor-pointer">
            <input
              type="radio"
              checked={targetMode === 'NEW'}
              onChange={() => setTargetMode('NEW')}
              className="mt-1 accent-sky-400"
            />
            <div className="flex-1 space-y-2">
              <div className="font-bold text-slate-100">
                Create &amp; Link New Prop Firm Account
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  value={newAccountName}
                  onFocus={() => setTargetMode('NEW')}
                  onChange={(e) => {
                    setTargetMode('NEW');
                    setNewAccountName(e.target.value);
                  }}
                  placeholder="Account Name (e.g. MFF-50K-01)"
                  className="bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-slate-100"
                  required={targetMode === 'NEW'}
                />
                <select
                  value={newAccountFirm}
                  onFocus={() => setTargetMode('NEW')}
                  onChange={(e) => {
                    setTargetMode('NEW');
                    setNewAccountFirm(e.target.value);
                  }}
                  className="bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-slate-100"
                >
                  {PROP_FIRMS_LIST.map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>
                <select
                  value={newAccountPlatform}
                  onFocus={() => setTargetMode('NEW')}
                  onChange={(e) => {
                    setTargetMode('NEW');
                    setNewAccountPlatform(e.target.value);
                  }}
                  className="bg-slate-900 border border-sky-500/40 rounded px-2.5 py-1.5 text-sky-300"
                >
                  {TRADING_PLATFORMS.filter((p) => p !== 'Custom').map((pl) => (
                    <option key={pl} value={pl}>
                      {pl}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  value={newAccountSize}
                  onFocus={() => setTargetMode('NEW')}
                  onChange={(e) => {
                    setTargetMode('NEW');
                    setNewAccountSize(Number(e.target.value) || 50000);
                  }}
                  placeholder="Account Size ($)"
                  className="bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-slate-100"
                />
              </div>
            </div>
          </label>

          <label className="flex items-center gap-2 text-slate-400 pt-1">
            <input
              type="checkbox"
              checked={skipExactSameAccountDups}
              onChange={(e) => setSkipExactSameAccountDups(e.target.checked)}
              className="accent-sky-400"
            />
            <span>
              Skip exact duplicate rows already imported into the same target
              account
            </span>
          </label>
        </div>

        <div className="flex justify-end gap-2 pt-3 border-t border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded bg-slate-900 text-slate-300"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="px-4 py-1.5 rounded bg-sky-500 text-slate-950 cta-solid-ink font-bold"
          >
            Import &amp; Link Account
          </button>
        </div>
      </form>
    </div>
  );
}
