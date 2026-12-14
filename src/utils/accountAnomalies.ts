import { PropAccount, Trade } from '../types';
import { formatCurrency, getAccountLiveStats } from './analytics';

export interface AccountAnomalyIssue {
  code:
    | 'duplicate_trades'
    | 'invalid_values'
    | 'negative_balance'
    | 'extreme_outlier'
    | 'drawdown_mismatch'
    | 'orphan_offset';
  severity: 'warning' | 'critical';
  title: string;
  detail: string;
}

export interface AccountAnomalyReport {
  hasAnomaly: boolean;
  severity: 'none' | 'warning' | 'critical';
  issues: AccountAnomalyIssue[];
  summaryLabel: string;
  duplicateCount: number;
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Scans an individual trading account's trades & balance telemetry for data anomalies
 * (duplicate CSV imports, NaN/corrupted fields, negative balance, extreme outliers,
 * breached-while-running drawdown mismatch, or orphan manual balance offsets).
 */
export function detectAccountAnomalies(
  account: PropAccount,
  allTrades: Trade[],
  liveStats?: ReturnType<typeof getAccountLiveStats>
): AccountAnomalyReport {
  const stats = liveStats ?? getAccountLiveStats(account, allTrades);
  const accTrades = allTrades.filter((t) => t.account === account.name);
  const issues: AccountAnomalyIssue[] = [];

  // 1. Duplicate execution check (common after accidental double CSV import)
  const seen = new Map<string, number>();
  let duplicateCount = 0;
  let invalidCount = 0;
  let maxAbsPnl = 0;

  for (const t of accTrades) {
    const net = Number(t.netPnl);
    const gross = Number(t.grossPnl);
    const qty = Number(t.qty);
    const validDate = typeof t.date === 'string' && ISO_DATE_RE.test(t.date);

    if (
      !Number.isFinite(net) ||
      !Number.isFinite(gross) ||
      !Number.isFinite(qty) ||
      qty <= 0 ||
      !validDate
    ) {
      invalidCount += 1;
    }

    if (Number.isFinite(net) && Math.abs(net) > maxAbsPnl) {
      maxAbsPnl = Math.abs(net);
    }

    const fp = [
      t.date || '',
      t.entryTime || '',
      t.exitTime || '',
      (t.instrument || '').toUpperCase(),
      t.dir || '',
      Number.isFinite(qty) ? qty.toFixed(4) : 'NaN',
      Number.isFinite(net) ? net.toFixed(2) : 'NaN',
    ].join('|');

    const prev = seen.get(fp) || 0;
    if (prev >= 1) {
      duplicateCount += 1;
    }
    seen.set(fp, prev + 1);
  }

  if (duplicateCount > 0) {
    issues.push({
      code: 'duplicate_trades',
      severity: 'critical',
      title: `${duplicateCount} duplicate ${duplicateCount === 1 ? 'trade' : 'trades'} detected`,
      detail: 'Identical execution rows were found (likely from overlapping CSV imports).',
    });
  }

  if (invalidCount > 0) {
    issues.push({
      code: 'invalid_values',
      severity: 'critical',
      title: `${invalidCount} malformed ${invalidCount === 1 ? 'record' : 'records'}`,
      detail: 'One or more trades have invalid dates, zero quantity, or corrupted P&L values.',
    });
  }

  // 2. Negative balance check
  if (!Number.isFinite(stats.currentBalance) || stats.currentBalance < 0) {
    issues.push({
      code: 'negative_balance',
      severity: 'critical',
      title: 'Negative balance detected',
      detail: `Computed equity is ${formatCurrency(stats.currentBalance)}, which indicates corrupted P&L or wrong starting balance.`,
    });
  }

  // 3. Extreme single-trade P&L outlier check
  const startBal = Math.max(0, Number(stats.startBal || 0));
  const maxDD = Math.max(0, Number(account.maxDrawdown || 0));
  const outlierThreshold = Math.max(startBal * 0.5, maxDD * 3, 25000);
  if (accTrades.length > 0 && maxAbsPnl > outlierThreshold) {
    issues.push({
      code: 'extreme_outlier',
      severity: 'warning',
      title: 'Extreme P&L outlier trade',
      detail: `A single execution shows ${formatCurrency(maxAbsPnl)} swing, far above account size/drawdown bounds.`,
    });
  }

  // 4. Drawdown limit exhausted while account is still marked Running
  if (
    accTrades.length > 0 &&
    account.status === 'Running' &&
    maxDD > 0 &&
    stats.ddRemaining <= 0
  ) {
    issues.push({
      code: 'drawdown_mismatch',
      severity: 'warning',
      title: 'Drawdown breached on active account',
      detail: 'Max loss limit reached $0 left while status is Running — verify trades or clear bad imports.',
    });
  }

  // 5. Orphan manual balance offset with 0 trades
  const offset = Number(account.manualBalanceOffset || 0);
  if (accTrades.length === 0 && Math.abs(offset) > 0.01) {
    issues.push({
      code: 'orphan_offset',
      severity: 'warning',
      title: 'Residual balance offset',
      detail: `Manual balance offset of ${formatCurrency(offset)} remains on an account with 0 trades.`,
    });
  }

  const hasCritical = issues.some((i) => i.severity === 'critical');
  const severity: 'none' | 'warning' | 'critical' =
    issues.length === 0 ? 'none' : hasCritical ? 'critical' : 'warning';

  const summaryLabel =
    issues.length === 0
      ? ''
      : issues.length === 1
        ? issues[0].title
        : `${issues[0].title} (+${issues.length - 1} more)`;

  return {
    hasAnomaly: issues.length > 0,
    severity,
    issues,
    summaryLabel,
    duplicateCount,
  };
}
