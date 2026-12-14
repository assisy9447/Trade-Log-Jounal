import { useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  GitFork,
  Pencil,
  Play,
  Plus,
  Trash2,
  Zap,
} from 'lucide-react';
import { CopyStack, PropAccount, Trade } from '../types';
import { formatCurrency, getAccountLiveStats } from '../utils/analytics';

interface CopyTradingWorkspaceProps {
  accounts: PropAccount[];
  stacks: CopyStack[];
  trades: Trade[];
  onOpenNewStack: () => void;
  onEditStack: (stk: CopyStack) => void;
  onDeleteStack: (stackId: string) => void;
  onToggleFollowerActive: (stackId: string, followerAccId: string) => void;
  onUpdateFollowerMult: (
    stackId: string,
    followerAccId: string,
    newMult: number
  ) => void;
  onLogTradeToStack: () => void;
  onInspectAccount: (acc: PropAccount) => void;
  onOpenNewAccount: () => void;
}

export function CopyTradingWorkspace({
  accounts,
  stacks,
  trades,
  onOpenNewStack,
  onEditStack,
  onDeleteStack,
  onToggleFollowerActive,
  onUpdateFollowerMult,
  onLogTradeToStack,
  onInspectAccount,
  onOpenNewAccount,
}: CopyTradingWorkspaceProps) {
  const [selectedStackId, setSelectedStackId] = useState<string | null>(
    stacks[0]?.id || null
  );
  const [groupMenuOpen, setGroupMenuOpen] = useState(false);

  useEffect(() => {
    if (stacks.length === 0) {
      setSelectedStackId(null);
      return;
    }
    if (!selectedStackId || !stacks.some((s) => s.id === selectedStackId)) {
      setSelectedStackId(stacks[0].id);
    }
  }, [stacks, selectedStackId]);

  const activeStack = useMemo(
    () => stacks.find((s) => s.id === selectedStackId) || stacks[0] || null,
    [stacks, selectedStackId]
  );

  const canCreateGroup = accounts.length >= 2;

  const handleNewGroupClick = () => {
    if (!canCreateGroup) {
      onOpenNewAccount();
      return;
    }
    onOpenNewStack();
  };

  const leaderAcc = activeStack
    ? accounts.find((a) => a.id === activeStack.leaderAccountId) || null
    : null;
  const leaderStats = leaderAcc ? getAccountLiveStats(leaderAcc, trades) : null;

  const activeFollowerCount = activeStack
    ? activeStack.followers.filter((f) => f.active).length
    : 0;
  const totalMultiplier = activeStack
    ? 1 +
      activeStack.followers
        .filter((f) => f.active)
        .reduce((sum, f) => sum + Number(f.multiplier || 0), 0)
    : 0;

  return (
    <div className="flex flex-col min-h-[calc(100vh-7.5rem)] -mx-4 md:-mx-6 -mt-5">
      {/* Top Group Selector Bar (Matches Reference Screenshot) */}
      <div className="border-b border-[var(--border-card)] px-4 md:px-6 py-2.5 flex items-center justify-between gap-3 bg-[var(--bg-canvas)]">
        <div className="flex items-center gap-1.5 relative">
          <button
            type="button"
            onClick={() => stacks.length > 0 && setGroupMenuOpen((v) => !v)}
            className="px-2 py-1 rounded-md hover:bg-[var(--bg-elevated)] text-slate-400 hover:text-slate-100 flex items-center gap-1.5 text-xs font-medium transition"
            aria-label="Switch copy group"
          >
            <ChevronDown className="w-3.5 h-3.5" />
            {activeStack && (
              <span className="text-slate-100 font-semibold">
                {activeStack.name}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={handleNewGroupClick}
            title={
              canCreateGroup
                ? 'Create copy group'
                : 'Add at least 2 accounts first'
            }
            aria-label="Create copy group"
            className="p-1.5 rounded-md hover:bg-[var(--bg-elevated)] text-slate-400 hover:text-slate-100 transition"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>

          {/* Group Switcher Popover */}
          {groupMenuOpen && stacks.length > 0 && (
            <div className="absolute left-0 top-full mt-1.5 z-30 w-64 glass-card rounded-xl p-1.5 shadow-2xl">
              {stacks.map((stk) => {
                const isSelected = stk.id === activeStack?.id;
                return (
                  <button
                    key={stk.id}
                    type="button"
                    onClick={() => {
                      setSelectedStackId(stk.id);
                      setGroupMenuOpen(false);
                    }}
                    className={`w-full text-left px-3 py-2 rounded-lg text-xs flex items-center justify-between transition ${
                      isSelected
                        ? 'bg-[var(--bg-elevated)] text-slate-100 font-semibold'
                        : 'text-slate-400 hover:text-slate-200 hover:bg-[var(--bg-elevated)]/50'
                    }`}
                  >
                    <span className="truncate">{stk.name}</span>
                    <span className="font-mono text-[10px] text-slate-500 ml-2 shrink-0">
                      {stk.followers.length} fol
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Horizontal group tabs when multiple stacks exist */}
          {stacks.length > 1 && (
            <div className="hidden sm:flex items-center gap-1 ml-2 pl-2 border-l border-[var(--border-card)]">
              {stacks.map((stk) => {
                const isSelected = stk.id === activeStack?.id;
                return (
                  <button
                    key={stk.id}
                    type="button"
                    onClick={() => setSelectedStackId(stk.id)}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium transition whitespace-nowrap ${
                      isSelected
                        ? 'bg-[var(--bg-elevated)] text-slate-100 border border-[var(--border-card-hover)]'
                        : 'text-slate-400 hover:text-slate-200 border border-transparent'
                    }`}
                  >
                    {stk.name}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {stacks.length > 0 && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onLogTradeToStack}
              className="px-3 py-1.5 rounded-lg bg-[var(--bg-elevated)] hover:bg-slate-800 border border-[var(--border-card)] text-teal-400 text-xs font-semibold flex items-center gap-1.5 transition whitespace-nowrap"
            >
              <Zap className="w-3.5 h-3.5" />
              <span>Execute Stack Trade</span>
            </button>
            <button
              type="button"
              onClick={handleNewGroupClick}
              className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold flex items-center gap-1.5 transition whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New group</span>
            </button>
          </div>
        )}
      </div>

      {/* Sub-strip Status Line (Matches Reference Screenshot) */}
      <div className="border-b border-[var(--border-card)] px-4 md:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
        {stacks.length === 0 ? (
          <div className="flex items-center gap-3">
            <span className="text-slate-400">No copy groups yet</span>
            <button
              type="button"
              onClick={handleNewGroupClick}
              className="text-slate-100 hover:text-blue-400 font-semibold transition"
            >
              Create a group
            </button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-3 text-slate-400">
            <span className="text-slate-200 font-medium">
              {stacks.length} {stacks.length === 1 ? 'copy group' : 'copy groups'}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {activeFollowerCount} active{' '}
              {activeFollowerCount === 1 ? 'follower' : 'followers'}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums text-slate-300">
              Combined scale {totalMultiplier.toFixed(2)}×
            </span>
          </div>
        )}

        {!canCreateGroup && (
          <div className="text-[11px] text-slate-500">
            Requires at least 2 accounts ({accounts.length}/2 added)
          </div>
        )}
      </div>

      {/* Main Content Area */}
      {stacks.length === 0 ? (
        /* Centered Empty State — Exact Match to Reference Screenshot */
        <div className="flex-1 flex flex-col items-center justify-center px-6 py-20 text-center">
          <h2 className="text-sm font-semibold text-slate-100">
            Copy one account&apos;s trades to others
          </h2>
          <p className="text-xs text-slate-400 mt-1.5 max-w-xs leading-relaxed">
            Create a group, pick a leader, then add followers with a multiplier
            each.
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
            {canCreateGroup ? (
              <button
                type="button"
                onClick={onOpenNewStack}
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition shadow-sm"
              >
                New group
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={onOpenNewAccount}
                  className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition shadow-sm"
                >
                  Add accounts ({accounts.length}/2)
                </button>
              </>
            )}
          </div>
        </div>
      ) : (
        /* Populated Copy Group Detail Workspace */
        <div className="flex-1 p-4 md:p-6 space-y-5 max-w-[1400px] w-full mx-auto">
          {activeStack && (
            <div className="glass-card rounded-xl overflow-hidden">
              {/* Group Header */}
              <div className="px-5 py-4 border-b border-[var(--border-card)] flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-lg bg-blue-500/15 border border-blue-500/30 flex items-center justify-center text-blue-400 shrink-0">
                    <GitFork className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-sm font-semibold text-slate-100 truncate">
                      {activeStack.name}
                    </h2>
                    <p className="text-xs text-slate-400 truncate mt-0.5">
                      {activeStack.description ||
                        `Created ${activeStack.createdAt} · ${activeStack.followers.length} follower accounts linked`}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onLogTradeToStack}
                    className="px-3 py-1.5 rounded-lg bg-[var(--bg-elevated)] hover:bg-slate-800 border border-[var(--border-card)] text-teal-400 text-xs font-medium flex items-center gap-1.5 transition"
                  >
                    <Play className="w-3 h-3" />
                    <span>Log Stack Execution</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onEditStack(activeStack)}
                    className="px-2.5 py-1.5 rounded-lg bg-[var(--bg-elevated)] hover:bg-slate-800 border border-[var(--border-card)] text-slate-300 hover:text-white text-xs flex items-center gap-1.5 transition"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    <span>Edit</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteStack(activeStack.id)}
                    className="px-2.5 py-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/25 text-rose-400 text-xs flex items-center gap-1.5 transition"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete</span>
                  </button>
                </div>
              </div>

              <div className="p-5 space-y-5">
                {/* Master Leader Section */}
                <div>
                  <div className="text-[10px] font-semibold tracking-wider text-slate-500 mb-2">
                    LEADER ACCOUNT
                  </div>
                  {leaderAcc && leaderStats ? (
                    <div
                      onClick={() => onInspectAccount(leaderAcc)}
                      className="p-4 rounded-xl bg-[var(--bg-elevated)] border border-blue-500/30 hover:border-blue-400/50 cursor-pointer transition flex flex-wrap items-center justify-between gap-4"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold text-slate-100 truncate">
                            {leaderAcc.name}
                          </span>
                          <span className="text-[11px] font-mono text-blue-400 font-semibold">
                            1.00× Base
                          </span>
                        </div>
                        <div className="text-xs text-slate-400 mt-0.5">
                          {leaderAcc.firm} · {leaderAcc.phase} ·{' '}
                          {leaderAcc.platform || 'Tradovate'}
                        </div>
                      </div>
                      <div className="flex items-center gap-6 font-mono text-xs tabular-nums">
                        <div className="text-right">
                          <div className="text-[10px] text-slate-500">Balance</div>
                          <div className="font-semibold text-slate-100">
                            {formatCurrency(leaderStats.currentBalance)}
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="text-[10px] text-slate-500">Net P&amp;L</div>
                          <div
                            className={`font-semibold ${
                              leaderStats.totalPnl >= 0
                                ? 'text-teal-400'
                                : 'text-rose-400'
                            }`}
                          >
                            {formatCurrency(leaderStats.totalPnl)}
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="text-[10px] text-slate-500">Max Loss Left</div>
                          <div className="font-semibold text-slate-200">
                            {formatCurrency(leaderStats.ddRemaining)}
                          </div>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="p-4 rounded-xl border border-dashed border-[var(--border-card)] text-xs text-slate-500">
                      Leader account no longer exists. Click Edit to assign a new leader.
                    </div>
                  )}
                </div>

                {/* Followers Section */}
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <div className="text-[10px] font-semibold tracking-wider text-slate-500">
                      FOLLOWER ACCOUNTS ({activeStack.followers.length})
                    </div>
                    <button
                      type="button"
                      onClick={() => onEditStack(activeStack)}
                      className="text-xs text-blue-400 hover:underline"
                    >
                      + Manage followers
                    </button>
                  </div>

                  {activeStack.followers.length === 0 ? (
                    <div className="p-6 rounded-xl border border-dashed border-[var(--border-card)] text-center text-xs text-slate-500">
                      No follower accounts added to this group yet. Click Edit to add followers.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {activeStack.followers.map((f) => {
                        const fAcc = accounts.find((a) => a.id === f.accountId);
                        if (!fAcc) return null;
                        const fStats = getAccountLiveStats(fAcc, trades);
                        return (
                          <div
                            key={f.accountId}
                            className="p-3.5 rounded-xl bg-[var(--bg-canvas)]/60 border border-[var(--border-card)] hover:border-[var(--border-card-hover)] transition flex flex-wrap items-center justify-between gap-4"
                          >
                            <div
                              onClick={() => onInspectAccount(fAcc)}
                              className="min-w-0 cursor-pointer"
                            >
                              <div className="text-xs font-semibold text-slate-100 truncate hover:text-blue-400 transition">
                                {fAcc.name}
                              </div>
                              <div className="text-[11px] text-slate-400 mt-0.5">
                                {fAcc.firm} · {fAcc.phase} ·{' '}
                                {fAcc.platform || 'Tradovate'}
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-5 font-mono text-xs tabular-nums">
                              <div className="text-right">
                                <div className="text-[10px] text-slate-500">Balance</div>
                                <div className="text-slate-200 font-semibold">
                                  {formatCurrency(fStats.currentBalance)}
                                </div>
                              </div>
                              <div className="text-right">
                                <div className="text-[10px] text-slate-500">Net P&amp;L</div>
                                <div
                                  className={`font-semibold ${
                                    fStats.totalPnl >= 0
                                      ? 'text-teal-400'
                                      : 'text-rose-400'
                                  }`}
                                >
                                  {formatCurrency(fStats.totalPnl)}
                                </div>
                              </div>

                              <div className="flex items-center gap-1.5">
                                <span className="text-[11px] text-slate-500">Mult</span>
                                <input
                                  type="number"
                                  step="0.25"
                                  min="0.05"
                                  aria-label={`Multiplier for ${fAcc.name}`}
                                  value={f.multiplier}
                                  onChange={(e) =>
                                    onUpdateFollowerMult(
                                      activeStack.id,
                                      f.accountId,
                                      parseFloat(e.target.value) || 1
                                    )
                                  }
                                  className="w-16 bg-[var(--bg-elevated)] border border-[var(--border-card-hover)] rounded-md px-2 py-1 text-slate-100 text-right focus:outline-none focus:border-blue-500"
                                />
                                <span className="text-slate-500">×</span>
                              </div>

                              <button
                                type="button"
                                onClick={() =>
                                  onToggleFollowerActive(activeStack.id, f.accountId)
                                }
                                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border transition whitespace-nowrap ${
                                  f.active
                                    ? 'bg-teal-500/15 text-teal-300 border-teal-500/35'
                                    : 'bg-[var(--bg-elevated)] text-slate-500 border-[var(--border-card)]'
                                }`}
                              >
                                {f.active ? 'Sync On' : 'Paused'}
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Overview of all other groups if > 1 */}
          {stacks.length > 1 && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {stacks.map((stk) => {
                const isSelected = stk.id === activeStack?.id;
                const ldr = accounts.find((a) => a.id === stk.leaderAccountId);
                const activeCount = stk.followers.filter((f) => f.active).length;
                return (
                  <button
                    key={stk.id}
                    type="button"
                    onClick={() => setSelectedStackId(stk.id)}
                    className={`text-left p-4 rounded-xl border transition ${
                      isSelected
                        ? 'bg-[var(--bg-elevated)] border-blue-500/40'
                        : 'glass-card hover:border-[var(--border-card-hover)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-100 truncate">
                        {stk.name}
                      </span>
                      <span className="text-[11px] font-mono text-slate-400">
                        {activeCount}/{stk.followers.length} active
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-1 truncate">
                      Leader: {ldr ? ldr.name : 'Unassigned'}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
