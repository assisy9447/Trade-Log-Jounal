import React, { useMemo, useState } from 'react';
import { LEDGER_TYPES, TRADING_PLATFORMS } from '../constants';
import { LedgerEntry, PropAccount } from '../types';
import { formatCurrency } from '../utils/analytics';
import { exportLedgerToXlsx } from '../utils/ledgerImporter';
import { KpiCard } from './CommonUI';
import { LedgerExcelImportModal } from './LedgerExcelImportModal';

interface LedgerTabProps {
  ledger: LedgerEntry[];
  accounts: PropAccount[];
  onSaveLedgerEntry: (entry: Omit<LedgerEntry, 'id'> & { id?: string }) => void;
  onBatchImportLedger: (entries: Omit<LedgerEntry, 'id'>[]) => void;
  onRemoveLedgerEntry: (id: string) => void;
  onOpenWithdrawPayout: () => void;
  notify: (msg: string) => void;
}

interface DraftLedgerEntry {
  id: string | null;
  date: string;
  account: string;
  customAccount: string;
  useCustomAccount: boolean;
  platform: string;
  customPlatform: string;
  type: string;
  sign: 'INFLOW' | 'OUTFLOW';
  amount: string;
  note: string;
}

function isCashOutEntry(item: LedgerEntry): boolean {
  const t = (item.type || '').toLowerCase();
  return (
    item.amount > 0 &&
    (t === 'cash out' || t === 'payout' || t === 'profit split')
  );
}

export function LedgerTab({
  ledger,
  accounts,
  onSaveLedgerEntry,
  onBatchImportLedger,
  onRemoveLedgerEntry,
  onOpenWithdrawPayout,
  notify,
}: LedgerTabProps) {
  const [showModal, setShowModal] = useState(false);
  const [showExcelModal, setShowExcelModal] = useState(false);
  const [editingEntry, setEditingEntry] = useState<DraftLedgerEntry | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [filterAccount, setFilterAccount] = useState('ALL');
  const [filterPlatform, setFilterPlatform] = useState('ALL');
  const [filterType, setFilterType] = useState('ALL');

  const uniqueFilterAccounts = useMemo(() => {
    const set = new Set<string>();
    accounts.forEach((a) => {
      if (a.name) set.add(a.name);
    });
    ledger.forEach((l) => {
      if (l.account) set.add(l.account);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [accounts, ledger]);

  const uniqueFilterPlatforms = useMemo(() => {
    const set = new Set<string>();
    accounts.forEach((a) => {
      if (a.platform) set.add(a.platform);
    });
    ledger.forEach((l) => {
      if (l.platform) set.add(l.platform);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [accounts, ledger]);

  const openNewModal = (presetType = 'Challenge / Eval Fee') => {
    const meta = LEDGER_TYPES.find((t) => t.label === presetType) || LEDGER_TYPES[0];
    const hasAccounts = accounts.length > 0;
    const defaultPlat = hasAccounts ? accounts[0].platform || 'Tradovate' : 'Tradovate';
    const isPreset = TRADING_PLATFORMS.includes(defaultPlat);
    setEditingEntry({
      id: null,
      date: new Date().toISOString().slice(0, 10),
      account: hasAccounts ? accounts[0].name : '',
      customAccount: '',
      useCustomAccount: !hasAccounts,
      platform: isPreset ? defaultPlat : 'Custom',
      customPlatform: isPreset ? '' : defaultPlat,
      type: meta.label,
      sign: meta.defaultSign,
      amount: '',
      note: '',
    });
    setShowModal(true);
  };

  const openEditModal = (entry: LedgerEntry) => {
    const inLoadedAccounts = accounts.some((a) => a.name === entry.account);
    const matchedAcc = accounts.find((a) => a.name === entry.account);
    const resolvedPlat = entry.platform || matchedAcc?.platform || '';
    const isPreset = !resolvedPlat || TRADING_PLATFORMS.includes(resolvedPlat);
    setEditingEntry({
      id: entry.id,
      date: entry.date,
      account: inLoadedAccounts ? entry.account : accounts[0]?.name || '',
      customAccount: inLoadedAccounts ? '' : entry.account,
      useCustomAccount: !inLoadedAccounts,
      platform: resolvedPlat ? (isPreset ? resolvedPlat : 'Custom') : '',
      customPlatform: resolvedPlat && !isPreset ? resolvedPlat : '',
      type: entry.type,
      sign: entry.amount >= 0 ? 'INFLOW' : 'OUTFLOW',
      amount: Math.abs(entry.amount).toString(),
      note: entry.note || '',
    });
    setShowModal(true);
  };

  const handleSaveEntry = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingEntry) return;
    const raw = parseFloat(editingEntry.amount);
    if (isNaN(raw) || raw <= 0) {
      notify('Please enter a valid positive dollar amount');
      return;
    }
    const resolvedAccount = editingEntry.useCustomAccount
      ? editingEntry.customAccount.trim()
      : editingEntry.account.trim();
    if (!resolvedAccount) {
      notify('Please select an account or enter a firm/account name');
      return;
    }
    const resolvedPlatform =
      editingEntry.platform === 'Custom'
        ? editingEntry.customPlatform.trim()
        : editingEntry.platform.trim();
    const signedAmount =
      editingEntry.sign === 'OUTFLOW' ? -Math.abs(raw) : Math.abs(raw);

    onSaveLedgerEntry({
      ...(editingEntry.id ? { id: editingEntry.id } : {}),
      date: editingEntry.date,
      account: resolvedAccount,
      ...(resolvedPlatform ? { platform: resolvedPlatform } : { platform: '' }),
      type: editingEntry.type,
      amount: signedAmount,
      note: editingEntry.note.trim(),
    });
    setShowModal(false);
    setEditingEntry(null);
  };

  const handleRemoveEntry = (id: string) => {
    onRemoveLedgerEntry(id);
    setConfirmDeleteId(null);
  };

  const summary = useMemo(() => {
    let totalCashOuts = 0;
    let cashOutCount = 0;
    let totalSpends = 0;
    let spendCount = 0;

    ledger.forEach((item) => {
      if (isCashOutEntry(item)) {
        totalCashOuts += Math.max(0, item.amount);
        cashOutCount++;
      } else if (item.amount < 0) {
        totalSpends += Math.abs(item.amount);
        spendCount++;
      }
    });

    const remainingSpends = Math.max(0, totalSpends - totalCashOuts);
    const netPropRoi = totalCashOuts - totalSpends;
    const netCashFlow = ledger.reduce((sum, item) => sum + item.amount, 0);

    return {
      totalCashOuts,
      cashOutCount,
      totalSpends,
      spendCount,
      remainingSpends,
      netPropRoi,
      netCashFlow,
    };
  }, [ledger]);

  const chronologicalRows = useMemo(() => {
    const filtered = ledger.filter((item) => {
      if (filterAccount !== 'ALL' && item.account !== filterAccount) return false;
      if (filterPlatform !== 'ALL' && (item.platform || '') !== filterPlatform) return false;
      if (filterType !== 'ALL' && item.type !== filterType) return false;
      return true;
    });

    let running = 0;
    return [...filtered]
      .sort(
        (a, b) =>
          a.date.localeCompare(b.date) || String(a.id).localeCompare(String(b.id))
      )
      .map((item) => {
        running += item.amount;
        return { ...item, running };
      });
  }, [ledger, filterAccount, filterPlatform, filterType]);

  return (
    <div className="space-y-6">
      {/* Top Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          label="Total Cash Out (Payouts)"
          value={formatCurrency(summary.totalCashOuts)}
          sub={`${summary.cashOutCount} green Cash Out payout${summary.cashOutCount === 1 ? '' : 's'}`}
          tone="emerald"
        />
        <KpiCard
          label="Spends Left (After Cash Out)"
          value={
            summary.remainingSpends > 0
              ? formatCurrency(-summary.remainingSpends)
              : '$0.00 Covered'
          }
          sub={`Gross ${formatCurrency(-summary.totalSpends)} − ${formatCurrency(summary.totalCashOuts)} Cash Out`}
          tone={summary.remainingSpends > 0 ? 'crimson' : 'emerald'}
        />
        <KpiCard
          label="Net Prop Cash ROI"
          value={`${summary.netPropRoi >= 0 ? '+' : ''}${formatCurrency(summary.netPropRoi)}`}
          sub="Cash Out minus Gross Spends"
          tone={summary.netPropRoi >= 0 ? 'emerald' : 'crimson'}
        />
        <KpiCard
          label="Net Ledger Balance"
          value={formatCurrency(summary.netCashFlow)}
          sub={`${ledger.length} total records (${summary.spendCount} spends)`}
          tone={summary.netCashFlow >= 0 ? 'cyan' : 'amber'}
        />
      </div>

      {/* Main Ledger Card */}
      <div className="glass-card rounded-xl p-5">
        {/* Header & Action Buttons */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 mb-4 border-b border-slate-800">
          <div>
            <h2 className="text-base font-semibold text-slate-100">
              Capital &amp; Prop Firm Cash Flow Ledger
            </h2>
            <p className="text-xs text-slate-400">
              Import Excel sheets (Firm · Date · Product / Plan · Total USD), take Cash Out payouts that deduct from spends, and track net ROI.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
            <button
              type="button"
              onClick={onOpenWithdrawPayout}
              className="px-3.5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 cta-solid-ink font-bold transition shadow-[0_0_15px_rgba(16,185,129,0.28)] whitespace-nowrap"
            >
              Withdraw Payout
            </button>
            <button
              type="button"
              onClick={() => setShowExcelModal(true)}
              className="px-3.5 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 cta-solid-ink font-bold transition shadow-[0_0_15px_rgba(56,189,248,0.28)] whitespace-nowrap"
            >
              ↑ Import Excel / Sheet
            </button>
            <button
              type="button"
              onClick={() => openNewModal('Challenge / Eval Fee')}
              className="px-3 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-rose-300 font-semibold transition whitespace-nowrap"
            >
              + Spend / Fee
            </button>
            <button
              type="button"
              onClick={() => openNewModal('Cash Out')}
              className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 transition whitespace-nowrap"
            >
              + Manual Entry
            </button>
            {ledger.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  exportLedgerToXlsx(ledger);
                  notify('Exported cash flow ledger to Excel (.xlsx)');
                }}
                className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 transition whitespace-nowrap"
              >
                ↓ Export .xlsx
              </button>
            )}
          </div>
        </div>

        {/* Filter Ribbon */}
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4 font-mono text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-slate-500">Filter:</span>
            <select
              value={filterAccount}
              onChange={(e) => setFilterAccount(e.target.value)}
              className="bg-slate-900 border border-slate-800 rounded px-2.5 py-1.5 text-slate-200 focus:outline-none focus:border-sky-500"
            >
              <option value="ALL">All Firms / Accounts</option>
              {uniqueFilterAccounts.map((accName) => (
                <option key={accName} value={accName}>
                  {accName}
                </option>
              ))}
            </select>
            <select
              value={filterPlatform}
              onChange={(e) => setFilterPlatform(e.target.value)}
              className="bg-slate-900 border border-slate-800 rounded px-2.5 py-1.5 text-slate-200 focus:outline-none focus:border-sky-500"
            >
              <option value="ALL">All Platforms</option>
              {uniqueFilterPlatforms.map((plat) => (
                <option key={plat} value={plat}>
                  {plat}
                </option>
              ))}
            </select>
            <select
              value={filterType}
              onChange={(e) => setFilterType(e.target.value)}
              className="bg-slate-900 border border-slate-800 rounded px-2.5 py-1.5 text-slate-200 focus:outline-none focus:border-sky-500"
            >
              <option value="ALL">All Transaction Types</option>
              {LEDGER_TYPES.map((t) => (
                <option key={t.label} value={t.label}>
                  {t.label}
                </option>
              ))}
            </select>
            {(filterAccount !== 'ALL' || filterPlatform !== 'ALL' || filterType !== 'ALL') && (
              <button
                type="button"
                onClick={() => {
                  setFilterAccount('ALL');
                  setFilterPlatform('ALL');
                  setFilterType('ALL');
                }}
                className="px-2.5 py-1.5 rounded bg-slate-900 text-slate-400 hover:text-white border border-slate-800"
              >
                Reset
              </button>
            )}
          </div>
          <span className="text-slate-500">
            Showing {chronologicalRows.length} entries
          </span>
        </div>

        {/* Cash Flow Table */}
        <div className="w-full overflow-hidden">
          <table className="w-full table-fixed text-left font-mono text-xs tabular-nums">
            <colgroup>
              <col className="w-[9%]" />
              <col className="w-[13%]" />
              <col className="w-[9%]" />
              <col className="w-[12%]" />
              <col className="w-[10%]" />
              <col className="w-[10%]" />
              <col className="w-[10%]" />
              <col className="w-[16%]" />
              <col className="w-[11%]" />
            </colgroup>
            <thead>
              <tr className="text-slate-400 border-b border-slate-800 bg-slate-950/60">
                <th className="py-2.5 px-2 truncate">Date</th>
                <th className="py-2.5 px-2 truncate">Firm / Account</th>
                <th className="py-2.5 px-2 truncate">Platform</th>
                <th className="py-2.5 px-2 truncate">Type</th>
                <th className="py-2.5 px-2 truncate">Status</th>
                <th className="py-2.5 px-2 text-right truncate">Total (USD)</th>
                <th className="py-2.5 px-2 text-right truncate">Net Bal</th>
                <th className="py-2.5 px-2 truncate">Product / Plan</th>
                <th className="py-2.5 px-2 text-right truncate">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/50">
              {chronologicalRows.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-slate-500">
                    No cash flow transactions yet. Click{' '}
                    <strong className="text-sky-400">↑ Import Excel / Sheet</strong>{' '}
                    to upload your spreadsheet or{' '}
                    <strong className="text-emerald-400">Withdraw Payout</strong> to
                    record a Cash Out.
                  </td>
                </tr>
              ) : (
                chronologicalRows.map((row) => {
                  const cashOut = isCashOutEntry(row);
                  const isCredit = row.amount >= 0;
                  return (
                    <tr
                      key={row.id}
                      className={`hover:bg-slate-900/50 transition ${
                        cashOut ? 'bg-emerald-500/[0.04]' : ''
                      }`}
                    >
                      <td className="py-2.5 px-2 text-slate-300 truncate">
                        {row.date}
                      </td>
                      <td
                        className="py-2.5 px-2 font-semibold text-slate-200 truncate"
                        title={row.account}
                      >
                        {row.account}
                      </td>
                      <td className="py-2.5 px-2 truncate" title={row.platform || ''}>
                        {row.platform ? (
                          <span className="inline-block px-1.5 py-0.5 rounded bg-sky-500/15 border border-sky-500/30 text-sky-300 text-[10px] font-semibold truncate max-w-full">
                            {row.platform}
                          </span>
                        ) : (
                          <span className="text-slate-600">—</span>
                        )}
                      </td>
                      <td className="py-2.5 px-2 truncate" title={row.type}>
                        <span
                          className={`text-[11px] ${
                            cashOut ? 'text-emerald-300 font-semibold' : 'text-slate-300'
                          }`}
                        >
                          {row.type}
                        </span>
                      </td>
                      <td className="py-2.5 px-2">
                        {cashOut ? (
                          <span className="inline-block px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-500/45 text-emerald-300 text-[10px] font-bold whitespace-nowrap">
                            CASH OUT
                          </span>
                        ) : (
                          <span
                            className={`text-[10px] font-bold whitespace-nowrap ${
                              isCredit ? 'text-emerald-400' : 'text-rose-400'
                            }`}
                          >
                            {isCredit ? '+ INFLOW' : '- SPEND'}
                          </span>
                        )}
                      </td>
                      <td
                        className={`py-2.5 px-2 text-right font-bold truncate ${
                          isCredit ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {isCredit ? '+' : ''}
                        {formatCurrency(row.amount)}
                      </td>
                      <td
                        className={`py-2.5 px-2 text-right font-semibold truncate ${
                          row.running >= 0 ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {formatCurrency(row.running)}
                      </td>
                      <td
                        className="py-2.5 px-2 text-slate-400 truncate"
                        title={row.note || ''}
                      >
                        {row.note || '—'}
                      </td>
                      <td className="py-2.5 px-2 text-right">
                        {confirmDeleteId === row.id ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleRemoveEntry(row.id)}
                              className="px-2 py-0.5 rounded bg-rose-500 text-slate-950 cta-solid-ink font-bold text-[10px]"
                            >
                              Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 text-[10px]"
                            >
                              No
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEditModal(row)}
                              title="Edit Entry"
                              className="px-2 py-1 rounded bg-slate-900 hover:bg-sky-500/20 border border-slate-700 hover:border-sky-500/40 text-sky-400 text-[11px] transition"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(row.id)}
                              title="Remove Entry"
                              className="px-2 py-1 rounded bg-slate-900 hover:bg-rose-500/20 border border-slate-700 hover:border-rose-500/40 text-rose-400 text-[11px] transition"
                            >
                              Del
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Excel / Spreadsheet Import Modal */}
      {showExcelModal && (
        <LedgerExcelImportModal
          existingLedger={ledger}
          onClose={() => setShowExcelModal(false)}
          onConfirmImport={(entries) => {
            onBatchImportLedger(entries);
            setShowExcelModal(false);
          }}
        />
      )}

      {/* Add / Edit Cash Flow Entry Modal */}
      {showModal && editingEntry && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
          <form
            onSubmit={handleSaveEntry}
            className="w-full max-w-lg glass-card rounded-2xl p-6 border border-sky-500/35"
          >
            <div className="flex items-center justify-between pb-3 mb-4 border-b border-slate-800">
              <h3 className="font-mono font-bold text-sm uppercase tracking-wider text-sky-400">
                {editingEntry.id
                  ? 'Edit Cash Flow Entry'
                  : 'Add Cash Flow Ledger Entry'}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setShowModal(false);
                  setEditingEntry(null);
                }}
                className="text-slate-400 hover:text-white font-mono text-xs"
              >
                ✕
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 font-mono text-xs mb-5">
              <div>
                <label className="block text-slate-400 mb-1">Date *</label>
                <input
                  type="date"
                  value={editingEntry.date}
                  onChange={(e) =>
                    setEditingEntry({ ...editingEntry, date: e.target.value })
                  }
                  className="w-full bg-slate-900 border border-slate-700 rounded px-3 py-2 text-slate-100"
                  required
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-slate-400">Firm / Account *</label>
                  {accounts.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        setEditingEntry({
                          ...editingEntry,
                          useCustomAccount: !editingEntry.useCustomAccount,
                        })
                      }
                      className="text-[10px] text-sky-400 hover:text-sky-300"
                    >
                      {editingEntry.useCustomAccount ? 'Pick Loaded' : '+ Custom Firm'}
                    </button>
                  )}
                </div>
                {!editingEntry.useCustomAccount && accounts.length > 0 ? (
                  <select
                    value={editingEntry.account}
                    onChange={(e) => {
                      const nextName = e.target.value;
                      const found = accounts.find((a) => a.name === nextName);
                      const nextPlat = found?.platform || editingEntry.platform;
                      const isPreset = !nextPlat || TRADING_PLATFORMS.includes(nextPlat);
                      setEditingEntry({
                        ...editingEntry,
                        account: nextName,
                        platform: nextPlat ? (isPreset ? nextPlat : 'Custom') : '',
                        customPlatform: nextPlat && !isPreset ? nextPlat : '',
                      });
                    }}
                    className="w-full bg-slate-900 border border-slate-700 rounded px-3 py-2 text-slate-100"
                  >
                    {accounts.map((a) => (
                      <option key={a.id} value={a.name}>
                        {a.name} ({a.firm} · {a.platform || 'Tradovate'})
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    placeholder="e.g., MyFundedFutures or Old PA #1"
                    value={editingEntry.customAccount}
                    onChange={(e) =>
                      setEditingEntry({
                        ...editingEntry,
                        customAccount: e.target.value,
                      })
                    }
                    className="w-full bg-slate-900 border border-slate-700 rounded px-3 py-2 text-slate-100"
                    required
                  />
                )}
              </div>

              <div>
                <label className="block text-slate-400 mb-1">Trading Platform</label>
                <select
                  value={editingEntry.platform}
                  onChange={(e) =>
                    setEditingEntry({ ...editingEntry, platform: e.target.value })
                  }
                  className="w-full bg-slate-900 border border-sky-500/40 rounded px-3 py-2 text-slate-100"
                >
                  <option value="">None / Unspecified</option>
                  {TRADING_PLATFORMS.map((pl) => (
                    <option key={pl} value={pl}>
                      {pl}
                    </option>
                  ))}
                </select>
              </div>

              {editingEntry.platform === 'Custom' && (
                <div>
                  <label className="block text-slate-400 mb-1">Custom Platform</label>
                  <input
                    type="text"
                    placeholder="Enter platform name"
                    value={editingEntry.customPlatform}
                    onChange={(e) =>
                      setEditingEntry({
                        ...editingEntry,
                        customPlatform: e.target.value,
                      })
                    }
                    className="w-full bg-slate-900 border border-sky-500/50 rounded px-3 py-2 text-slate-100"
                  />
                </div>
              )}

              <div>
                <label className="block text-slate-400 mb-1">Transaction Type *</label>
                <select
                  value={editingEntry.type}
                  onChange={(e) => {
                    const newType = e.target.value;
                    const meta = LEDGER_TYPES.find((t) => t.label === newType);
                    setEditingEntry({
                      ...editingEntry,
                      type: newType,
                      sign: meta ? meta.defaultSign : editingEntry.sign,
                    });
                  }}
                  className="w-full bg-slate-900 border border-slate-700 rounded px-3 py-2 text-slate-100"
                >
                  {LEDGER_TYPES.map((t) => (
                    <option key={t.label} value={t.label}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-slate-400 mb-1">Direction / Sign *</label>
                <select
                  value={editingEntry.sign}
                  onChange={(e) =>
                    setEditingEntry({
                      ...editingEntry,
                      sign: e.target.value as 'INFLOW' | 'OUTFLOW',
                    })
                  }
                  className={`w-full bg-slate-900 border rounded px-3 py-2 font-bold ${
                    editingEntry.sign === 'INFLOW'
                      ? 'border-emerald-500/40 text-emerald-400'
                      : 'border-rose-500/40 text-rose-400'
                  }`}
                >
                  <option value="INFLOW">+ Inflow (Cash Out / Credit)</option>
                  <option value="OUTFLOW">- Outflow (Spend / Fee)</option>
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-slate-400 mb-1">Total (USD) *</label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  placeholder="e.g., 149.00"
                  value={editingEntry.amount}
                  onChange={(e) =>
                    setEditingEntry({ ...editingEntry, amount: e.target.value })
                  }
                  className="w-full bg-slate-900 border border-slate-700 rounded px-3 py-2 text-slate-100 text-sm font-bold tabular-nums"
                  required
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-slate-400 mb-1">Product / Plan / Notes</label>
                <input
                  type="text"
                  placeholder='e.g., "50K Starter Plan", "Cash Out Payout #2"'
                  value={editingEntry.note}
                  onChange={(e) =>
                    setEditingEntry({ ...editingEntry, note: e.target.value })
                  }
                  className="w-full bg-slate-900 border border-slate-700 rounded px-3 py-2 text-slate-100"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-800">
              <button
                type="button"
                onClick={() => {
                  setShowModal(false);
                  setEditingEntry(null);
                }}
                className="px-4 py-1.5 rounded bg-slate-900 text-slate-300 font-mono text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded bg-sky-500 hover:bg-sky-400 text-slate-950 cta-solid-ink font-mono font-bold text-xs"
              >
                {editingEntry.id ? 'Save Changes' : 'Add Entry'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
