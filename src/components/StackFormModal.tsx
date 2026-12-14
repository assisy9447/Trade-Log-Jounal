import React, { useState } from 'react';
import { CopyStack, PropAccount, StackFollower } from '../types';

interface StackFormModalProps {
  initialStack: CopyStack | null;
  accounts: PropAccount[];
  onClose: () => void;
  onSave: (stackData: Omit<CopyStack, 'id' | 'createdAt'> & { id?: string; createdAt?: string }) => void;
}

export function StackFormModal({
  initialStack,
  accounts,
  onClose,
  onSave,
}: StackFormModalProps) {
  const [name, setName] = useState(initialStack?.name || 'MNQ 5x 50K Stack');
  const [description, setDescription] = useState(initialStack?.description || '');
  const [leaderAccountId, setLeaderAccountId] = useState(
    initialStack?.leaderAccountId ||
      accounts.find((a) => a.copyRole === 'Leader / Master')?.id ||
      accounts[0]?.id ||
      ''
  );
  const [followers, setFollowers] = useState<StackFollower[]>(() => {
    if (initialStack?.followers) return initialStack.followers;
    const defaultLeader =
      accounts.find((x) => x.copyRole === 'Leader / Master')?.id || accounts[0]?.id;
    return accounts
      .filter((a) => a.id !== defaultLeader)
      .slice(0, 2)
      .map((a) => ({ accountId: a.id, multiplier: 1.0, active: true }));
  });

  const availableFollowerAccounts = accounts.filter(
    (a) => a.id !== leaderAccountId
  );

  const toggleFollowerSelection = (accId: string) => {
    const exists = followers.find((f) => f.accountId === accId);
    if (exists) {
      setFollowers((prev) => prev.filter((f) => f.accountId !== accId));
    } else {
      setFollowers((prev) => [
        ...prev,
        { accountId: accId, multiplier: 1.0, active: true },
      ]);
    }
  };

  const updateFollowerField = <K extends keyof StackFollower>(
    accId: string,
    field: K,
    value: StackFollower[K]
  ) => {
    setFollowers((prev) =>
      prev.map((f) => (f.accountId === accId ? { ...f, [field]: value } : f))
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !leaderAccountId) return;
    onSave({
      ...(initialStack
        ? { id: initialStack.id, createdAt: initialStack.createdAt }
        : {}),
      name: name.trim(),
      description: description.trim(),
      leaderAccountId,
      followers: followers.filter((f) => f.accountId !== leaderAccountId),
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 overflow-y-auto">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-2xl glass-card rounded-2xl p-6 border border-purple-500/40 my-auto"
      >
        <div className="flex items-center justify-between pb-3 mb-4 border-b border-slate-800">
          <h3 className="font-mono font-bold text-sm uppercase tracking-wider text-purple-300">
            {initialStack
              ? `Edit Copy-Trade Stack // ${initialStack.name}`
              : '+ Create Copy-Trade Stack'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-white font-mono text-xs"
          >
            ✕
          </button>
        </div>

        <div className="space-y-4 font-mono text-xs mb-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-slate-400 mb-1">Stack Name *</label>
              <input
                type="text"
                placeholder="e.g. MNQ 5x 50K Stack"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-slate-100"
                required
              />
            </div>
            <div>
              <label className="block text-slate-400 mb-1">
                1. Select Leader (Master) Account *
              </label>
              <select
                value={leaderAccountId}
                onChange={(e) => {
                  const newLeader = e.target.value;
                  setLeaderAccountId(newLeader);
                  setFollowers((prev) =>
                    prev.filter((f) => f.accountId !== newLeader)
                  );
                }}
                className="w-full bg-slate-900 border border-sky-500/50 rounded px-2.5 py-1.5 text-sky-300 font-semibold"
                required
              >
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.firm} - $
                    {(a.accountSize || a.startingBalance).toLocaleString()})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-slate-400 mb-1">
              Stack Strategy / Routing Note
            </label>
            <input
              type="text"
              placeholder="Optional description of copy-trading rules..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-slate-100"
            />
          </div>

          <div>
            <label className="block text-slate-400 mb-2">
              2. Select Follower (Slave) Accounts &amp; Lot/Contract Multipliers:
            </label>
            {availableFollowerAccounts.length === 0 ? (
              <div className="p-3 rounded bg-slate-900/70 text-slate-500">
                Add at least 2 running accounts to link Follower accounts.
              </div>
            ) : (
              <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                {availableFollowerAccounts.map((acc) => {
                  const followerCfg = followers.find((f) => f.accountId === acc.id);
                  const isSelected = Boolean(followerCfg);

                  return (
                    <div
                      key={acc.id}
                      className={`p-3 rounded-xl border flex flex-wrap items-center justify-between gap-3 transition ${
                        isSelected
                          ? 'bg-purple-500/10 border-purple-500/40'
                          : 'bg-slate-950/70 border-slate-800 opacity-75'
                      }`}
                    >
                      <label className="flex items-center gap-2.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleFollowerSelection(acc.id)}
                          className="accent-purple-400 w-4 h-4"
                        />
                        <div>
                          <div className="font-semibold text-slate-100">
                            {acc.name}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            {acc.firm} • {acc.phase} • $
                            {(acc.accountSize || acc.startingBalance).toLocaleString()}
                          </div>
                        </div>
                      </label>

                      {isSelected && followerCfg && (
                        <div className="flex items-center gap-3">
                          <div className="flex items-center gap-1.5">
                            <span className="text-slate-400 text-[11px]">
                              Multiplier:
                            </span>
                            <input
                              type="number"
                              step="0.25"
                              min="0.05"
                              value={followerCfg.multiplier}
                              onChange={(e) =>
                                updateFollowerField(
                                  acc.id,
                                  'multiplier',
                                  parseFloat(e.target.value) || 1
                                )
                              }
                              className="w-16 bg-slate-900 border border-slate-700 rounded px-2 py-1 text-purple-300"
                            />
                            <span className="text-slate-400">x</span>
                          </div>

                          <button
                            type="button"
                            onClick={() =>
                              updateFollowerField(
                                acc.id,
                                'active',
                                !followerCfg.active
                              )
                            }
                            className={`px-2 py-1 rounded text-[10px] font-bold ${
                              followerCfg.active
                                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                                : 'bg-slate-800 text-slate-400 border border-slate-700'
                            }`}
                          >
                            {followerCfg.active ? 'ACTIVE' : 'PAUSED'}
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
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
            className="px-4 py-1.5 rounded bg-purple-500 hover:bg-purple-400 text-slate-950 cta-solid-ink font-mono font-bold text-xs"
          >
            {initialStack ? 'Save Stack Changes' : 'Create Copy-Trade Stack'}
          </button>
        </div>
      </form>
    </div>
  );
}
