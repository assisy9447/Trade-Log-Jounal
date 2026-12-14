import * as XLSX from 'xlsx';
import { LedgerEntry } from '../types';

export type LedgerImportMode = 'AUTO' | 'ALL_SPENDS' | 'ALL_CASHOUT';

export interface ParsedLedgerImportRow {
  tempId: string;
  firm: string;
  platform: string;
  date: string;
  productPlan: string;
  rawAmount: number;
  flow: 'SPEND' | 'CASH_OUT';
  type: string;
  amount: number;
  isDuplicate: boolean;
  include: boolean;
}

export interface LedgerImportResult {
  rows: ParsedLedgerImportRow[];
  detectedColumns: {
    firm: string | null;
    platform: string | null;
    date: string | null;
    productPlan: string | null;
    total: string | null;
    type: string | null;
  };
  sheetName: string;
  skippedCount: number;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function normalizeSpreadsheetDate(raw: unknown): string {
  if (raw instanceof Date && !isNaN(raw.getTime())) {
    const y = raw.getFullYear();
    const m = pad2(raw.getMonth() + 1);
    const d = pad2(raw.getDate());
    return `${y}-${m}-${d}`;
  }

  if (typeof raw === 'number' && isFinite(raw) && raw > 20000 && raw < 90000) {
    // Excel serial date number (1900 date system)
    const parsed = XLSX.SSF.parse_date_code(raw);
    if (parsed && parsed.y && parsed.m && parsed.d) {
      return `${parsed.y}-${pad2(parsed.m)}-${pad2(parsed.d)}`;
    }
    const utcMs = Math.round((raw - 25569) * 86400 * 1000);
    const dt = new Date(utcMs);
    if (!isNaN(dt.getTime())) {
      return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
    }
  }

  const str = String(raw ?? '').trim();
  if (!str) return new Date().toISOString().slice(0, 10);

  // YYYY-MM-DD or YYYY/MM/DD
  const isoMatch = str.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (isoMatch) {
    return `${isoMatch[1]}-${pad2(Number(isoMatch[2]))}-${pad2(Number(isoMatch[3]))}`;
  }

  // MM/DD/YYYY or DD/MM/YYYY or M/D/YY
  const slashMatch = str.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/);
  if (slashMatch) {
    let p1 = Number(slashMatch[1]);
    let p2 = Number(slashMatch[2]);
    let year = Number(slashMatch[3]);
    if (year < 100) year += year >= 70 ? 1900 : 2000;
    // If first part > 12, it must be DD/MM/YYYY
    if (p1 > 12 && p2 <= 12) {
      const tmp = p1;
      p1 = p2;
      p2 = tmp;
    }
    if (p1 >= 1 && p1 <= 12 && p2 >= 1 && p2 <= 31) {
      return `${year}-${pad2(p1)}-${pad2(p2)}`;
    }
  }

  // Natural date strings like "Jan 15, 2025" or "15 Jan 2025"
  const nativeParsed = new Date(str);
  if (!isNaN(nativeParsed.getTime())) {
    return `${nativeParsed.getFullYear()}-${pad2(nativeParsed.getMonth() + 1)}-${pad2(nativeParsed.getDate())}`;
  }

  return new Date().toISOString().slice(0, 10);
}

export function parseUsdAmount(raw: unknown): number {
  if (typeof raw === 'number') {
    return isFinite(raw) ? +raw.toFixed(2) : NaN;
  }
  const str = String(raw ?? '').trim();
  if (!str) return NaN;
  const isParenNeg = /^\(.*\)$/.test(str);
  const cleaned = str
    .replace(/[()$,\s]/g, '')
    .replace(/USD/gi, '')
    .replace(/[^\d.+-]/g, '');
  const val = parseFloat(cleaned);
  if (isNaN(val)) return NaN;
  return +(isParenNeg ? -Math.abs(val) : val).toFixed(2);
}

function classifyRow(
  productPlan: string,
  explicitType: string,
  rawAmount: number,
  mode: LedgerImportMode
): { flow: 'SPEND' | 'CASH_OUT'; type: string; amount: number } {
  const absVal = Math.abs(rawAmount);
  const combined = `${productPlan} ${explicitType}`.toLowerCase();

  if (mode === 'ALL_CASHOUT') {
    return { flow: 'CASH_OUT', type: 'Cash Out', amount: absVal };
  }

  if (mode === 'ALL_SPENDS') {
    if (/reset/.test(combined)) {
      return { flow: 'SPEND', type: 'Reset Fee', amount: -absVal };
    }
    if (/activation|funded\s*fee|pa\s*fee/.test(combined)) {
      return { flow: 'SPEND', type: 'Activation Fee', amount: -absVal };
    }
    return { flow: 'SPEND', type: 'Challenge / Eval Fee', amount: -absVal };
  }

  // AUTO mode: detect Cash Out / Payouts vs Spends
  if (/(cash\s*out|cashout|payout|profit\s*split|withdraw|refund|rebate)/.test(combined)) {
    return { flow: 'CASH_OUT', type: 'Cash Out', amount: absVal };
  }
  if (/reset/.test(combined)) {
    return { flow: 'SPEND', type: 'Reset Fee', amount: -absVal };
  }
  if (/activation|funded\s*fee|pa\s*fee/.test(combined)) {
    return { flow: 'SPEND', type: 'Activation Fee', amount: -absVal };
  }
  if (/deposit/.test(combined)) {
    return { flow: 'CASH_OUT', type: 'Deposit', amount: absVal };
  }
  // Standard prop firm ledger sheet row (Firm | Date | Product / Plan | Total (USD)) is a Spend / Eval Plan purchase
  return { flow: 'SPEND', type: 'Challenge / Eval Fee', amount: -absVal };
}

function normalizeHeader(h: unknown): string {
  return String(h ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function detectHeaderColumns(headerCells: unknown[]) {
  const normalized = headerCells.map(normalizeHeader);

  const findIdx = (patterns: RegExp[]): number =>
    normalized.findIndex((cell) => patterns.some((rx) => rx.test(cell)));

  const firmIdx = findIdx([
    /^firm$/,
    /prop\s*firm/,
    /^account$/,
    /^broker$/,
    /^company$/,
    /^provider$/,
    /firm/,
  ]);
  const dateIdx = findIdx([/^date$/, /purchase\s*date/, /tx\s*date/, /^day$/, /date/, /time/]);
  const productIdx = findIdx([
    /product\s*\/\s*plan/,
    /product/,
    /plan/,
    /description/,
    /^item$/,
    /package/,
    /note/,
    /detail/,
  ]);
  const totalIdx = findIdx([
    /total\s*\(\s*usd\s*\)/,
    /^total$/,
    /^usd$/,
    /amount/,
    /price/,
    /cost/,
    /spend/,
    /spent/,
    /^fee$/,
    /payout/,
    /total/,
  ]);
  const typeIdx = findIdx([/^type$/, /^category$/, /^flow$/, /^kind$/]);
  const platformIdx = findIdx([/^platform$/, /trading\s*platform/, /terminal/, /execution\s*platform/]);

  const hasRecognizedHeader =
    [firmIdx, dateIdx, productIdx, totalIdx].filter((i) => i >= 0).length >= 2;

  return {
    hasRecognizedHeader,
    firmIdx,
    platformIdx,
    dateIdx,
    productIdx,
    totalIdx,
    typeIdx,
  };
}

function isDuplicateLedgerRow(
  existingLedger: LedgerEntry[],
  date: string,
  firm: string,
  amount: number,
  note: string
): boolean {
  const targetFirm = firm.trim().toLowerCase();
  const targetNote = note.trim().toLowerCase();
  const targetCents = Math.round(amount * 100);
  return existingLedger.some(
    (entry) =>
      entry.date === date &&
      entry.account.trim().toLowerCase() === targetFirm &&
      Math.round(entry.amount * 100) === targetCents &&
      (entry.note || '').trim().toLowerCase() === targetNote
  );
}

function parseMatrixToLedgerRows(
  matrix: unknown[][],
  sheetName: string,
  existingLedger: LedgerEntry[],
  mode: LedgerImportMode,
  defaultPlatform = ''
): LedgerImportResult {
  // Trim completely empty rows
  const nonEmptyRows = matrix.filter(
    (r) => Array.isArray(r) && r.some((cell) => String(cell ?? '').trim() !== '')
  );

  if (nonEmptyRows.length === 0) {
    return {
      rows: [],
      detectedColumns: {
        firm: null,
        platform: null,
        date: null,
        productPlan: null,
        total: null,
        type: null,
      },
      sheetName,
      skippedCount: 0,
    };
  }

  // Locate header row within the first 5 non-empty rows
  let headerRowIdx = -1;
  let colMap = {
    hasRecognizedHeader: false,
    firmIdx: 0,
    platformIdx: -1,
    dateIdx: 1,
    productIdx: 2,
    totalIdx: 3,
    typeIdx: -1,
  };

  for (let r = 0; r < Math.min(5, nonEmptyRows.length); r++) {
    const candidate = detectHeaderColumns(nonEmptyRows[r]);
    if (candidate.hasRecognizedHeader) {
      headerRowIdx = r;
      colMap = candidate;
      break;
    }
  }

  const startDataIdx = headerRowIdx >= 0 ? headerRowIdx + 1 : 0;
  const headerRow = headerRowIdx >= 0 ? nonEmptyRows[headerRowIdx] : [];

  // Fallback indices if some columns weren't explicitly matched
  const firmIdx = colMap.firmIdx >= 0 ? colMap.firmIdx : 0;
  const platformIdx = colMap.platformIdx;
  const dateIdx = colMap.dateIdx >= 0 ? colMap.dateIdx : 1;
  const productIdx = colMap.productIdx >= 0 ? colMap.productIdx : 2;
  const totalIdx = colMap.totalIdx >= 0 ? colMap.totalIdx : 3;
  const typeIdx = colMap.typeIdx;

  const parsedRows: ParsedLedgerImportRow[] = [];
  let skippedCount = 0;

  for (let i = startDataIdx; i < nonEmptyRows.length; i++) {
    const row = nonEmptyRows[i];
    const firmRaw = String(row[firmIdx] ?? '').trim();
    const platformRaw =
      platformIdx >= 0 ? String(row[platformIdx] ?? '').trim() : '';
    const dateRaw = row[dateIdx];
    const productRaw = String(row[productIdx] ?? '').trim();
    const totalRaw = row[totalIdx];
    const explicitType = typeIdx >= 0 ? String(row[typeIdx] ?? '').trim() : '';

    // Skip footer total/summary rows
    const lowerFirm = firmRaw.toLowerCase();
    const lowerProduct = productRaw.toLowerCase();
    if (
      lowerFirm === 'total' ||
      lowerFirm === 'grand total' ||
      lowerFirm === 'subtotal' ||
      lowerProduct === 'total' ||
      lowerProduct === 'grand total' ||
      (!firmRaw && !productRaw)
    ) {
      skippedCount++;
      continue;
    }

    const rawAmount = parseUsdAmount(totalRaw);
    if (isNaN(rawAmount) || Math.abs(rawAmount) === 0) {
      skippedCount++;
      continue;
    }

    const date = normalizeSpreadsheetDate(dateRaw);
    const firm = (firmRaw || 'Prop Firm').slice(0, 120);
    const productPlan = productRaw.slice(0, 500);

    const classified = classifyRow(productPlan, explicitType, rawAmount, mode);
    const isDuplicate = isDuplicateLedgerRow(
      existingLedger,
      date,
      firm,
      classified.amount,
      productPlan
    );

    parsedRows.push({
      tempId: `imp-row-${i}-${Date.now()}`,
      firm,
      platform: (platformRaw || defaultPlatform || '').slice(0, 60),
      date,
      productPlan,
      rawAmount,
      flow: classified.flow,
      type: classified.type,
      amount: classified.amount,
      isDuplicate,
      include: !isDuplicate,
    });
  }

  return {
    rows: parsedRows,
    detectedColumns: {
      firm: headerRowIdx >= 0 && colMap.firmIdx >= 0 ? String(headerRow[colMap.firmIdx]) : 'Col 1 (Firm)',
      platform:
        headerRowIdx >= 0 && colMap.platformIdx >= 0
          ? String(headerRow[colMap.platformIdx])
          : null,
      date: headerRowIdx >= 0 && colMap.dateIdx >= 0 ? String(headerRow[colMap.dateIdx]) : 'Col 2 (Date)',
      productPlan:
        headerRowIdx >= 0 && colMap.productIdx >= 0
          ? String(headerRow[colMap.productIdx])
          : 'Col 3 (Product / Plan)',
      total:
        headerRowIdx >= 0 && colMap.totalIdx >= 0
          ? String(headerRow[colMap.totalIdx])
          : 'Col 4 (Total USD)',
      type: headerRowIdx >= 0 && colMap.typeIdx >= 0 ? String(headerRow[colMap.typeIdx]) : null,
    },
    sheetName,
    skippedCount,
  };
}

export async function parseLedgerSpreadsheetFile(
  file: File,
  existingLedger: LedgerEntry[],
  mode: LedgerImportMode = 'AUTO',
  defaultPlatform = ''
): Promise<LedgerImportResult> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array', cellDates: true });
  const sheetName = workbook.SheetNames[0] || 'Sheet1';
  const sheet = workbook.Sheets[sheetName];
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    raw: true,
    defval: '',
  });
  return parseMatrixToLedgerRows(matrix, sheetName, existingLedger, mode, defaultPlatform);
}

export function parseLedgerPastedText(
  text: string,
  existingLedger: LedgerEntry[],
  mode: LedgerImportMode = 'AUTO',
  defaultPlatform = ''
): LedgerImportResult {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) {
    return {
      rows: [],
      detectedColumns: {
        firm: null,
        platform: null,
        date: null,
        productPlan: null,
        total: null,
        type: null,
      },
      sheetName: 'Pasted Data',
      skippedCount: 0,
    };
  }

  const delimiter = lines[0].includes('\t') ? '\t' : ',';
  const matrix: unknown[][] = lines.map((line) => {
    if (delimiter === '\t') return line.split('\t').map((c) => c.trim());
    // CSV line parser respecting quoted commas
    const cells: string[] = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        cells.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    cells.push(cur.trim());
    return cells;
  });

  return parseMatrixToLedgerRows(matrix, 'Pasted Sheet', existingLedger, mode, defaultPlatform);
}

export function reclassifyImportRows(
  rows: ParsedLedgerImportRow[],
  mode: LedgerImportMode,
  existingLedger: LedgerEntry[]
): ParsedLedgerImportRow[] {
  return rows.map((row) => {
    const classified = classifyRow(row.productPlan, '', row.rawAmount, mode);
    const isDuplicate = isDuplicateLedgerRow(
      existingLedger,
      row.date,
      row.firm,
      classified.amount,
      row.productPlan
    );
    return {
      ...row,
      flow: classified.flow,
      type: classified.type,
      amount: classified.amount,
      isDuplicate,
      include: !isDuplicate,
    };
  });
}

export function downloadLedgerTemplateXlsx(): void {
  const sampleRows = [
    {
      Firm: 'MyFundedFutures',
      Platform: 'Tradovate',
      Date: '2026-01-12',
      'Product / Plan': '50K Starter Plan',
      'Total (USD)': 97.0,
    },
    {
      Firm: 'Topstep',
      Platform: 'HyperProp',
      Date: '2026-01-18',
      'Product / Plan': '50K Trading Combine Reset',
      'Total (USD)': 49.0,
    },
    {
      Firm: 'Apex Trader Funding',
      Platform: 'Tradovate',
      Date: '2026-02-02',
      'Product / Plan': 'PA Activation Fee',
      'Total (USD)': 105.0,
    },
    {
      Firm: 'MyFundedFutures',
      Platform: 'HyperProp',
      Date: '2026-02-14',
      'Product / Plan': 'Cash Out Payout #1',
      'Total (USD)': 1500.0,
    },
  ];
  const ws = XLSX.utils.json_to_sheet(sampleRows);
  ws['!cols'] = [{ wch: 22 }, { wch: 14 }, { wch: 14 }, { wch: 28 }, { wch: 14 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Ledger');
  XLSX.writeFile(wb, 'aether-ledger-template.xlsx');
}

export function exportLedgerToXlsx(ledger: LedgerEntry[]): void {
  const sorted = [...ledger].sort((a, b) => a.date.localeCompare(b.date));
  const exportRows = sorted.map((entry) => ({
    Firm: entry.account,
    Platform: entry.platform || '',
    Date: entry.date,
    'Product / Plan': entry.note || entry.type,
    Type: entry.type,
    Status: entry.amount >= 0 ? 'Cash Out / Inflow' : 'Spend / Outflow',
    'Total (USD)': entry.amount,
  }));
  const ws = XLSX.utils.json_to_sheet(exportRows);
  ws['!cols'] = [
    { wch: 24 },
    { wch: 14 },
    { wch: 14 },
    { wch: 30 },
    { wch: 20 },
    { wch: 18 },
    { wch: 14 },
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'CashFlowLedger');
  XLSX.writeFile(
    wb,
    `aether-cashflow-ledger-${new Date().toISOString().slice(0, 10)}.xlsx`
  );
}
