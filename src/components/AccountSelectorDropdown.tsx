import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronsUpDown } from 'lucide-react';
import { PropAccount } from '../types';
import {
  AccountViewPrefs,
  isAccountHiddenWithPrefs,
} from './PropFirmsWorkspace';

export interface AccountSelectorDropdownProps {
  accounts: PropAccount[];
  uniqueAccounts: string[];
  selectedAccounts: string[];
  onChangeSelectedAccounts: (next: string[]) => void;
  accountViewPrefs: AccountViewPrefs;
  showHiddenAccounts: boolean;
  onToggleShowHiddenAccounts: () => void;
  showEndedAccounts: boolean;
  onToggleShowEndedAccounts: () => void;
  onOpenTradingAccounts?: () => void;
  ariaLabel?: string;
}

function isAccountEnded(acc: PropAccount | undefined): boolean {
  if (!acc) return false;
  return acc.status === 'Passed' || acc.status === 'Breached';
}

function getAccountBadgeStyle(
  acc: PropAccount | undefined,
  name: string
): { bg: string; label: string } {
  const n = name.toLowerCase();
  const firm = (acc?.firm || '').toLowerCase();
  const platform = (acc?.platform || '').toLowerCase();

  if (n.startsWith('practice') || firm.includes('practice')) {
    return {
      bg: 'bg-indigo-500 text-white',
      label: 'PR',
    };
  }
  if (firm.includes('hyper') || platform.includes('hyperprop') || n.startsWith('hp')) {
    return {
      bg: 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40',
      label: 'HP',
    };
  }
  if (firm.includes('myfunded') || firm.includes('mff') || n.startsWith('mff')) {
    return {
      bg: 'bg-amber-500/20 text-amber-300 border border-amber-500/40',
      label: 'MF',
    };
  }
  if (firm.includes('topstep')) {
    return {
      bg: 'bg-sky-500/20 text-sky-300 border border-sky-500/40',
      label: 'TS',
    };
  }
  if (firm.includes('apex')) {
    return {
      bg: 'bg-teal-500/20 text-teal-300 border border-teal-500/40',
      label: 'AP',
    };
  }
  if (platform.includes('tradovate')) {
    return {
      bg: 'bg-blue-500/20 text-blue-300 border border-blue-500/40',
      label: 'TV',
    };
  }
  const clean = (acc?.firm || name || 'AC').replace(/[^a-zA-Z0-9]/g, '');
  return {
    bg: 'bg-slate-700/80 text-slate-200 border border-slate-600/60',
    label: clean.slice(0, 2).toUpperCase() || 'AC',
  };
}

function CheckboxBox({ checked }: { checked: boolean }) {
  return (
    <span
      className={`w-[18px] h-[18px] rounded-[5px] flex items-center justify-center shrink-0 transition ${
        checked
          ? 'bg-blue-600 border border-blue-500 text-white'
          : 'bg-transparent border border-slate-600/80 text-transparent'
      }`}
    >
      <Check className="w-3 h-3 stroke-[3]" />
    </span>
  );
}

export function AccountSelectorDropdown({
  accounts,
  uniqueAccounts,
  selectedAccounts,
  onChangeSelectedAccounts,
  accountViewPrefs,
  showHiddenAccounts,
  onToggleShowHiddenAccounts,
  showEndedAccounts,
  onToggleShowEndedAccounts,
  onOpenTradingAccounts,
  ariaLabel = 'Select accounts',
}: AccountSelectorDropdownProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [open]);

  const accountByName = useMemo(() => {
    const map = new Map<string, PropAccount>();
    accounts.forEach((a) => {
      map.set(a.name, a);
    });
    return map;
  }, [accounts]);

  const favoriteAccountNames = useMemo(() => {
    const favSet = new Set(accountViewPrefs.favoriteIds);
    return accounts.filter((a) => favSet.has(a.id)).map((a) => a.name);
  }, [accounts, accountViewPrefs.favoriteIds]);

  const { visibleAccountNames, hiddenCount, endedCount } = useMemo(() => {
    const selectedSet = new Set(selectedAccounts);
    let hCount = 0;
    let eCount = 0;
    const list: string[] = [];

    uniqueAccounts.forEach((name) => {
      const acc = accountByName.get(name);
      const hidden = acc ? isAccountHiddenWithPrefs(acc, accountViewPrefs) : false;
      const ended = isAccountEnded(acc);

      if (hidden) hCount += 1;
      if (ended) eCount += 1;

      const shouldShow =
        selectedSet.has(name) ||
        (!hidden && !ended) ||
        (ended && showEndedAccounts) ||
        (hidden && showHiddenAccounts);

      if (shouldShow) {
        list.push(name);
      }
    });

    return {
      visibleAccountNames: list,
      hiddenCount: hCount,
      endedCount: eCount,
    };
  }, [
    uniqueAccounts,
    accountByName,
    accountViewPrefs,
    showHiddenAccounts,
    showEndedAccounts,
    selectedAccounts,
  ]);

  const isAllSelected = selectedAccounts.length === 0;

  const isFavoritesSelected = useMemo(() => {
    if (favoriteAccountNames.length === 0 || selectedAccounts.length === 0) {
      return false;
    }
    if (selectedAccounts.length !== favoriteAccountNames.length) return false;
    const set = new Set(selectedAccounts);
    return favoriteAccountNames.every((name) => set.has(name));
  }, [favoriteAccountNames, selectedAccounts]);

  const toggleFavoritesGroup = () => {
    if (favoriteAccountNames.length === 0) return;
    if (isFavoritesSelected) {
      onChangeSelectedAccounts([]);
    } else {
      onChangeSelectedAccounts(favoriteAccountNames);
    }
  };

  const toggleSingleAccount = (accName: string) => {
    const exists = selectedAccounts.includes(accName);
    if (exists) {
      onChangeSelectedAccounts(selectedAccounts.filter((n) => n !== accName));
    } else {
      onChangeSelectedAccounts([...selectedAccounts, accName]);
    }
  };

  const triggerLabel = useMemo(() => {
    if (selectedAccounts.length === 0) return 'All Accounts';
    if (isFavoritesSelected) return `Favorites (${selectedAccounts.length})`;
    if (selectedAccounts.length === 1) {
      const name = selectedAccounts[0];
      const acc = accountByName.get(name);
      if (!acc) return name;
      const sizeK = acc.accountSize
        ? ` $${Math.round(acc.accountSize / 1000)}K`
        : '';
      const phaseShort = acc.phase ? ` ${acc.phase}` : '';
      return `${acc.name} · ${acc.firm}${phaseShort}${sizeK}`;
    }
    return `${selectedAccounts.length} Accounts`;
  }, [selectedAccounts, isFavoritesSelected, accountByName]);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-haspopup="listbox"
        onClick={() => setOpen((v) => !v)}
        className={`inline-flex items-center justify-between gap-2.5 bg-[var(--bg-card)] border rounded-lg px-3 py-1.5 text-xs font-medium text-slate-100 transition cursor-pointer min-w-[210px] max-w-[300px] ${
          open
            ? 'border-[var(--border-card-hover)] ring-1 ring-slate-600/50'
            : 'border-[var(--border-card)] hover:border-[var(--border-card-hover)]'
        }`}
      >
        <span className="truncate text-left">{triggerLabel}</span>
        <ChevronsUpDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
      </button>

      {open && (
        <div
          role="listbox"
          aria-multiselectable="true"
          className="absolute left-0 top-full mt-1.5 z-50 w-[308px] rounded-xl bg-[var(--bg-card)] border border-[var(--border-card-hover)] shadow-2xl overflow-hidden divide-y divide-[var(--border-card)]"
        >
          {/* SECTION 1: GROUPS */}
          <div className="p-3 space-y-2.5">
            <div className="text-[11px] font-medium text-slate-400 px-0.5">
              Groups
            </div>
            <button
              type="button"
              onClick={toggleFavoritesGroup}
              disabled={favoriteAccountNames.length === 0}
              className="w-full flex items-center justify-between gap-2.5 px-0.5 py-1 rounded-md hover:bg-[var(--bg-elevated)]/70 transition text-left disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <CheckboxBox checked={isFavoritesSelected} />
                <span className="text-[13px] font-medium text-slate-100 truncate">
                  Favorites
                </span>
              </span>
              <span className="text-xs font-mono tabular-nums text-slate-400">
                {favoriteAccountNames.length}
              </span>
            </button>
            <div className="text-xs text-slate-400 px-0.5 pt-0.5">
              {onOpenTradingAccounts ? (
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    onOpenTradingAccounts();
                  }}
                  className="text-left text-slate-400 hover:text-slate-200 transition cursor-pointer"
                >
                  Make groups on the trading accounts page.
                </button>
              ) : (
                <span>Make groups on the trading accounts page.</span>
              )}
            </div>
          </div>

          {/* SECTION 2: ACCOUNTS */}
          <div className="p-3 space-y-2">
            <div className="text-[11px] font-medium text-slate-400 px-0.5">
              Accounts
            </div>
            <div className="max-h-[240px] overflow-y-auto space-y-1 pr-0.5">
              <button
                type="button"
                onClick={() => onChangeSelectedAccounts([])}
                className="w-full flex items-center gap-2.5 px-1 py-1.5 rounded-lg hover:bg-[var(--bg-elevated)]/70 transition text-left cursor-pointer"
              >
                <CheckboxBox checked={isAllSelected} />
                <span className="text-[13px] font-medium text-slate-100 truncate">
                  All Accounts
                </span>
              </button>

              {visibleAccountNames.length === 0 ? (
                <div className="px-1 py-2 text-xs text-slate-500">
                  No accounts match current visibility toggles.
                </div>
              ) : (
                visibleAccountNames.map((accName) => {
                  const acc = accountByName.get(accName);
                  const checked = selectedAccounts.includes(accName);
                  const badge = getAccountBadgeStyle(acc, accName);
                  const ended = isAccountEnded(acc);
                  return (
                    <button
                      key={accName}
                      type="button"
                      onClick={() => toggleSingleAccount(accName)}
                      className="w-full flex items-center justify-between gap-2 px-1 py-1.5 rounded-lg hover:bg-[var(--bg-elevated)]/70 transition text-left cursor-pointer"
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <CheckboxBox checked={checked} />
                        <span
                          className={`w-5 h-5 rounded-md flex items-center justify-center text-[9px] font-bold tracking-tight shrink-0 ${badge.bg}`}
                        >
                          {badge.label}
                        </span>
                        <span className="text-[13px] font-medium text-slate-100 truncate">
                          {accName}
                        </span>
                      </span>
                      {ended && (
                        <span className="text-[10px] font-mono text-slate-500 shrink-0">
                          {acc?.status === 'Breached' ? 'Failed' : acc?.status}
                        </span>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* SECTION 3: SHOW HIDDEN ACCOUNTS TOGGLE */}
          <div className="px-3.5 py-2.5">
            <button
              type="button"
              role="switch"
              aria-checked={showHiddenAccounts}
              onClick={onToggleShowHiddenAccounts}
              className="w-full flex items-center gap-3 text-left cursor-pointer group"
            >
              <span
                className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                  showHiddenAccounts ? 'bg-blue-600' : 'bg-slate-700/80'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${
                    showHiddenAccounts ? 'translate-x-[18px]' : 'translate-x-0.5'
                  }`}
                />
              </span>
              <span className="text-xs font-medium text-slate-300 group-hover:text-slate-100 transition">
                Show hidden accounts ({hiddenCount})
              </span>
            </button>
          </div>

          {/* SECTION 4: SHOW ENDED ACCOUNTS TOGGLE */}
          <div className="px-3.5 py-2.5">
            <button
              type="button"
              role="switch"
              aria-checked={showEndedAccounts}
              onClick={onToggleShowEndedAccounts}
              className="w-full flex items-center gap-3 text-left cursor-pointer group"
            >
              <span
                className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                  showEndedAccounts ? 'bg-blue-600' : 'bg-slate-700/80'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${
                    showEndedAccounts ? 'translate-x-[18px]' : 'translate-x-0.5'
                  }`}
                />
              </span>
              <span className="text-xs font-medium text-slate-300 group-hover:text-slate-100 transition">
                Show ended accounts ({endedCount})
              </span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
