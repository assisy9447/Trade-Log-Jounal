import React, { useMemo, useState } from 'react';
import { TRADING_PLATFORMS } from '../constants';
import { LedgerEntry } from '../types';
import { formatCurrency } from '../utils/analytics';
import {
  downloadLedgerTemplateXlsx,
  LedgerImportMode,
  ParsedLedgerImportRow,
  parseLedgerPastedText,
  parseLedgerSpreadsheetFile,
  reclassifyImportRows,
} from '../utils/ledgerImporter';

interface LedgerExcelImportModalProps {
  existingLedger: LedgerEntry[];
  onClose: () => void;
  onConfirmImport: (entries: Omit<LedgerEntry, 'id'>[]) => void;
}

export function LedgerExcelImportModal({
  existingLedger,
  onClose,
  onConfirmImport,
}: LedgerExcelImportModalProps) {
  const [sourceTab, setSourceTab] = useState<'FILE' | 'PASTE'>('FILE');
  const [importMode, setImportMode] = useState<LedgerImportMode>('AUTO');
  const [defaultPlatform, setDefaultPlatform] = useState<string>('');
  const [pasteText, setPasteText] = useState('');
  const [fileName, setFileName] = useState<string | null>(null);
  const [sheetInfo, setSheetInfo] = useState<string | null>(null);
  const [rows, setRows] = useState<ParsedLedgerImportRow[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [parsing, setParsing] = useState(false);

  const handleFileChange = async (file: File) => {
    setErrorMsg(null);
    setParsing(true);
    try {
      const res = await parseLedgerSpreadsheetFile(
        file,
        existingLedger,
        importMode,
        defaultPlatform
      );
      if (res.rows.length === 0) {
        setErrorMsg(
          'No valid rows with numeric USD totals found. Make sure your sheet has columns like: Firm, Date, Product / Plan, Total (USD).'
        );
        setRows([]);
      } else {
        setFileName(file.name);
        setSheetInfo(
          `Sheet "${res.sheetName}" · Columns matched: ${res.detectedColumns.firm} | ${res.detectedColumns.date} | ${res.detectedColumns.productPlan} | ${res.detectedColumns.total}`
        );
        setRows(res.rows);
      }
    } catch {
      setErrorMsg(
        'Unable to read spreadsheet file. Please upload a valid .xlsx, .xls, .csv, or .tsv file.'
      );
    } finally {
      setParsing(false);
    }
  };

  const handleParsePaste = () => {
    setErrorMsg(null);
    const res = parseLedgerPastedText(
      pasteText,
      existingLedger,
      importMode,
      defaultPlatform
    );
    if (res.rows.length === 0) {
      setErrorMsg(
        'No valid rows detected. Copy cells directly from Excel with columns: Firm, Date, Product / Plan, Total (USD).'
      );
      setRows([]);
      return;
    }
    setFileName('Pasted Excel Rows');
    setSheetInfo(
      `${res.rows.length} rows parsed · Columns: ${res.detectedColumns.firm} | ${res.detectedColumns.date} | ${res.detectedColumns.productPlan} | ${res.detectedColumns.total}`
    );
    setRows(res.rows);
  };

  const handleModeChange = (nextMode: LedgerImportMode) => {
    setImportMode(nextMode);
    if (rows.length > 0) {
      setRows((prev) => reclassifyImportRows(prev, nextMode, existingLedger));
    }
  };

  const toggleRowInclude = (tempId: string) => {
    setRows((prev) =>
      prev.map((r) => (r.tempId === tempId ? { ...r, include: !r.include } : r))
    );
  };

  const toggleRowFlow = (tempId: string) => {
    setRows((prev) =>
      prev.map((r) => {
        if (r.tempId !== tempId) return r;
        const nextFlow = r.flow === 'SPEND' ? 'CASH_OUT' : 'SPEND';
        return {
          ...r,
          flow: nextFlow,
          type: nextFlow === 'CASH_OUT' ? 'Cash Out' : 'Challenge / Eval Fee',
          amount: nextFlow === 'CASH_OUT' ? Math.abs(r.rawAmount) : -Math.abs(r.rawAmount),
        };
      })
    );
  };

  const selectedStats = useMemo(() => {
    const selected = rows.filter((r) => r.include);
    const spendSum = selected
      .filter((r) => r.flow === 'SPEND')
      .reduce((s, r) => s + Math.abs(r.amount), 0);
    const cashOutSum = selected
      .filter((r) => r.flow === 'CASH_OUT')
      .reduce((s, r) => s + Math.abs(r.amount), 0);
    const dupCount = rows.filter((r) => r.isDuplicate).length;
    return {
      count: selected.length,
      spendSum,
      cashOutSum,
      dupCount,
    };
  }, [rows]);

  const handleConfirm = () => {
    const selected = rows.filter((r) => r.include);
    if (selected.length === 0) {
      setErrorMsg('Select at least one row to import.');
      return;
    }
    const entries: Omit<LedgerEntry, 'id'>[] = selected.map((r) => ({
      date: r.date,
      account: r.firm,
      ...(r.platform || defaultPlatform
        ? { platform: r.platform || defaultPlatform }
        : {}),
      type: r.type,
      amount: r.amount,
      note: r.productPlan,
    }));
    onConfirmImport(entries);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 overflow-y-auto">
      <div className="w-full max-w-4xl glass-card rounded-2xl p-6 border border-sky-500/40 my-auto max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-3 pb-3 mb-4 border-b border-slate-800 shrink-0">
          <div>
            <h3 className="font-mono font-bold text-sm uppercase tracking-wider text-sky-400">
              Import Ledger Excel / Spreadsheet
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Upload an Excel (<code className="text-sky-300">.xlsx / .xls</code>), CSV, or TSV sheet—or paste rows directly—with columns{' '}
              <span className="text-slate-200 font-mono">
                Firm · Date · Product / Plan · Total (USD)
              </span>
              .
            </p>
          </div>
          <div className="flex items-center gap-2 font-mono text-xs">
            <button
              type="button"
              onClick={downloadLedgerTemplateXlsx}
              className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 transition whitespace-nowrap"
            >
              ↓ Sample .xlsx
            </button>
            <button
              type="button"
              onClick={onClose}
              className="text-slate-400 hover:text-white px-2 py-1"
            >
              ✕
            </button>
          </div>
        </div>

        {/* Input Source Tabs & Mode Switch */}
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4 font-mono text-xs shrink-0">
          <div className="flex items-center bg-slate-950 p-1 rounded-xl border border-slate-800">
            <button
              type="button"
              onClick={() => setSourceTab('FILE')}
              className={`px-3 py-1 rounded-lg transition whitespace-nowrap ${
                sourceTab === 'FILE'
                  ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40 font-semibold'
                  : 'text-slate-400 hover:text-slate-200 border border-transparent'
              }`}
            >
              Upload Excel / CSV File
            </button>
            <button
              type="button"
              onClick={() => setSourceTab('PASTE')}
              className={`px-3 py-1 rounded-lg transition whitespace-nowrap ${
                sourceTab === 'PASTE'
                  ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40 font-semibold'
                  : 'text-slate-400 hover:text-slate-200 border border-transparent'
              }`}
            >
              Paste From Excel
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5">
              <span className="text-slate-500 text-[11px]">Platform:</span>
              <select
                value={defaultPlatform}
                onChange={(e) => {
                  const nextPlat = e.target.value;
                  setDefaultPlatform(nextPlat);
                  if (rows.length > 0) {
                    setRows((prev) =>
                      prev.map((r) => ({
                        ...r,
                        platform: nextPlat || r.platform,
                      }))
                    );
                  }
                }}
                className="bg-slate-900 border border-sky-500/40 rounded-lg px-2 py-1.5 text-sky-300 focus:outline-none focus:border-sky-500"
              >
                <option value="">From Sheet / Optional</option>
                {TRADING_PLATFORMS.filter((p) => p !== 'Custom').map((pl) => (
                  <option key={pl} value={pl}>
                    {pl}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-1.5">
              <span className="text-slate-500 text-[11px]">Classify:</span>
              <select
                value={importMode}
                onChange={(e) => handleModeChange(e.target.value as LedgerImportMode)}
                className="bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-200 focus:outline-none focus:border-sky-500"
              >
                <option value="AUTO">Auto-Detect (Plans = Spend, Payouts = Cash Out)</option>
                <option value="ALL_SPENDS">All Rows as Prop Spends (- Outflow)</option>
                <option value="ALL_CASHOUT">All Rows as Cash Out Payouts (+ Inflow)</option>
              </select>
            </div>
          </div>
        </div>

        {/* Upload or Paste Input */}
        <div className="mb-4 shrink-0">
          {sourceTab === 'FILE' ? (
            <label className="block w-full p-5 rounded-xl border-2 border-dashed border-sky-500/40 hover:border-sky-400 bg-slate-950/70 text-center cursor-pointer transition">
              <div className="font-mono text-xs font-bold text-slate-100">
                {parsing
                  ? 'Reading spreadsheet...'
                  : fileName
                    ? `Loaded: ${fileName} (Click to replace file)`
                    : 'Click to Select Excel (.xlsx / .xls) or CSV / TSV Ledger Sheet'}
              </div>
              <div className="font-mono text-[11px] text-slate-500 mt-1">
                Expected columns: Firm, Date, Product / Plan, Total (USD)
              </div>
              <input
                type="file"
                accept=".xlsx,.xls,.csv,.tsv,.txt"
                className="hidden"
                onChange={(e) => {
                  if (e.target.files?.[0]) {
                    void handleFileChange(e.target.files[0]);
                    e.target.value = '';
                  }
                }}
              />
            </label>
          ) : (
            <div className="space-y-2">
              <textarea
                rows={4}
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                placeholder={'Firm\tDate\tProduct / Plan\tTotal (USD)\nMyFundedFutures\t2026-01-14\t50K Starter Plan\t97.00\nTopstep\t2026-01-20\t50K Combine Reset\t49.00'}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl p-3 font-mono text-xs text-slate-200 focus:outline-none focus:border-sky-500"
              />
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handleParsePaste}
                  className="px-3.5 py-1.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-500/40 text-sky-300 font-mono text-xs font-semibold transition"
                >
                  Parse Pasted Rows
                </button>
              </div>
            </div>
          )}
        </div>

        {errorMsg && (
          <div className="mb-3 p-2.5 rounded-lg bg-rose-500/15 border border-rose-500/40 text-rose-300 font-mono text-xs shrink-0">
            {errorMsg}
          </div>
        )}

        {/* Parsed Preview Table */}
        {rows.length > 0 && (
          <div className="flex-1 min-h-0 flex flex-col">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2 font-mono text-[11px] shrink-0">
              <span className="text-slate-400 truncate">{sheetInfo}</span>
              <div className="flex items-center gap-3 tabular-nums">
                <span className="text-rose-400 font-semibold">
                  Spends: {formatCurrency(-selectedStats.spendSum)}
                </span>
                {selectedStats.cashOutSum > 0 && (
                  <span className="text-emerald-400 font-semibold">
                    Cash Out: +{formatCurrency(selectedStats.cashOutSum)}
                  </span>
                )}
                {selectedStats.dupCount > 0 && (
                  <span className="text-amber-300">
                    {selectedStats.dupCount} dup(s) unchecked
                  </span>
                )}
              </div>
            </div>

            <div className="flex-1 min-h-[180px] max-h-72 overflow-y-auto overflow-x-hidden rounded-xl border border-slate-800 bg-slate-950/60">
              <table className="w-full table-fixed text-left font-mono text-[11px] tabular-nums">
                <colgroup>
                  <col className="w-[6%]" />
                  <col className="w-[18%]" />
                  <col className="w-[13%]" />
                  <col className="w-[27%]" />
                  <col className="w-[20%]" />
                  <col className="w-[16%]" />
                </colgroup>
                <thead className="sticky top-0 bg-slate-950 border-b border-slate-800 text-slate-400">
                  <tr>
                    <th className="py-2 px-2 text-center">Use</th>
                    <th className="py-2 px-2 truncate">Firm</th>
                    <th className="py-2 px-2 truncate">Date</th>
                    <th className="py-2 px-2 truncate">Product / Plan</th>
                    <th className="py-2 px-2 truncate">Click to Toggle</th>
                    <th className="py-2 px-2 text-right truncate">Total (USD)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/50">
                  {rows.map((row) => (
                    <tr
                      key={row.tempId}
                      className={`hover:bg-slate-900/60 transition ${
                        !row.include ? 'opacity-45' : ''
                      }`}
                    >
                      <td className="py-2 px-2 text-center">
                        <input
                          type="checkbox"
                          checked={row.include}
                          onChange={() => toggleRowInclude(row.tempId)}
                          className="accent-sky-500"
                        />
                      </td>
                      <td
                        className="py-2 px-2 font-semibold text-slate-200 truncate"
                        title={row.firm}
                      >
                        <div className="truncate">{row.firm}</div>
                        {(row.platform || defaultPlatform) && (
                          <div className="text-[9px] text-sky-400 truncate">
                            {row.platform || defaultPlatform}
                          </div>
                        )}
                      </td>
                      <td className="py-2 px-2 text-slate-400 truncate">{row.date}</td>
                      <td
                        className="py-2 px-2 text-slate-300 truncate"
                        title={row.productPlan}
                      >
                        {row.productPlan || '—'}
                        {row.isDuplicate && (
                          <span className="ml-1.5 text-[10px] text-amber-400">
                            (Duplicate)
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-2">
                        <button
                          type="button"
                          onClick={() => toggleRowFlow(row.tempId)}
                          title="Click to switch between Spend and Cash Out"
                          className={`px-2 py-0.5 rounded border text-[10px] font-bold transition whitespace-nowrap ${
                            row.flow === 'CASH_OUT'
                              ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                              : 'bg-rose-500/15 text-rose-300 border-rose-500/35'
                          }`}
                        >
                          {row.flow === 'CASH_OUT' ? 'CASH OUT' : row.type}
                        </button>
                      </td>
                      <td
                        className={`py-2 px-2 text-right font-bold truncate ${
                          row.flow === 'CASH_OUT' ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {row.amount >= 0 ? '+' : ''}
                        {formatCurrency(row.amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-4 mt-4 border-t border-slate-800 font-mono text-xs shrink-0">
          <span className="text-slate-400">
            {rows.length > 0
              ? `${selectedStats.count} of ${rows.length} rows ready to import`
              : 'Upload or paste your Excel sheet to preview rows before importing'}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleConfirm}
              disabled={selectedStats.count === 0}
              className="px-4 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 disabled:opacity-40 text-slate-950 cta-solid-ink font-bold transition"
            >
              Import {selectedStats.count} Ledger {selectedStats.count === 1 ? 'Row' : 'Rows'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
