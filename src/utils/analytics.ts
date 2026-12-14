import {
  AccountLiveStats,
  EquityPoint,
  GroupSummary,
  Metrics,
  PropAccount,
  Trade,
} from '../types';

export function formatCurrency(val: number | string | null | undefined): string {
  const num = Number(val || 0);
  const sign = num < 0 ? '-' : '';
  return `${sign}$${Math.abs(num).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatDuration(sec: number | null | undefined): string {
  const s = Math.max(0, Math.round(Number(sec || 0)));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${s % 60}s`;
  const h = Math.floor(m / 60);
  return `${h}h ${m % 60}m`;
}

export function summarizeGroup(groupTrades: Trade[]): GroupSummary {
  const trades = groupTrades.length;
  if (trades === 0) {
    return {
      trades: 0,
      wins: 0,
      losses: 0,
      winRate: 0,
      grossPnl: 0,
      commission: 0,
      netPnl: 0,
      avgWin: 0,
      avgLoss: 0,
      avgRR: 0,
      expectancy: 0,
      profitFactor: 0,
      maxDD: 0,
    };
  }
  const winList = groupTrades.filter((t) => t.netPnl > 2);
  const lossList = groupTrades.filter((t) => t.netPnl < -2);
  const wins = winList.length;
  const losses = lossList.length;
  const winRate = (wins / trades) * 100;

  const grossPnl = groupTrades.reduce((s, t) => s + (t.grossPnl || 0), 0);
  const commission = groupTrades.reduce((s, t) => s + (t.fees || 0), 0);
  const netPnl = groupTrades.reduce((s, t) => s + (t.netPnl || 0), 0);

  const grossWin = winList.reduce((s, t) => s + t.netPnl, 0);
  const grossLoss = Math.abs(lossList.reduce((s, t) => s + t.netPnl, 0));

  const avgWin = wins > 0 ? grossWin / wins : 0;
  const avgLoss = losses > 0 ? grossLoss / losses : 0;
  const avgRR = groupTrades.reduce((s, t) => s + (t.rMultiple || 0), 0) / trades;
  const expectancy = netPnl / trades;
  const profitFactor = grossLoss > 0 ? grossWin / grossLoss : grossWin > 0 ? 99 : 0;

  let peak = 0;
  let cum = 0;
  let maxDD = 0;
  [...groupTrades]
    .sort((a, b) => a.date.localeCompare(b.date) || a.entryTime.localeCompare(b.entryTime))
    .forEach((t) => {
      cum += t.netPnl;
      if (cum > peak) peak = cum;
      const dd = peak - cum;
      if (dd > maxDD) maxDD = dd;
    });

  return {
    trades,
    wins,
    losses,
    winRate,
    grossPnl,
    commission,
    netPnl,
    avgWin,
    avgLoss,
    avgRR,
    expectancy,
    profitFactor,
    maxDD,
  };
}

export function computeMetrics(filteredTrades: Trade[], startingCapital = 50000): Metrics {
  const sorted = [...filteredTrades].sort(
    (a, b) => a.date.localeCompare(b.date) || a.entryTime.localeCompare(b.entryTime)
  );
  const totalTrades = sorted.length;
  const winList = sorted.filter((t) => t.netPnl > 2);
  const lossList = sorted.filter((t) => t.netPnl < -2);
  const beList = sorted.filter((t) => t.netPnl >= -2 && t.netPnl <= 2);

  const wins = winList.length;
  const losses = lossList.length;
  const breakeven = beList.length;
  const winRate = totalTrades > 0 ? (wins / totalTrades) * 100 : 0;

  const grossPnl = sorted.reduce((s, t) => s + (t.grossPnl || 0), 0);
  const totalFees = sorted.reduce((s, t) => s + (t.fees || 0), 0);
  const avgFee = totalTrades > 0 ? totalFees / totalTrades : 0;
  const maxFee = totalTrades > 0 ? Math.max(...sorted.map((t) => t.fees || 0)) : 0;
  const netPnl = sorted.reduce((s, t) => s + (t.netPnl || 0), 0);

  const grossWin = winList.reduce((s, t) => s + t.netPnl, 0);
  const grossLoss = Math.abs(lossList.reduce((s, t) => s + t.netPnl, 0));
  const avgWin = wins > 0 ? grossWin / wins : 0;
  const avgLoss = losses > 0 ? grossLoss / losses : 0;
  const winLossRatio = avgLoss > 0 ? avgWin / avgLoss : avgWin > 0 ? 99 : 0;
  const profitFactor = grossLoss > 0 ? grossWin / grossLoss : grossWin > 0 ? 99 : 0;

  const expectancyDollar = totalTrades > 0 ? netPnl / totalTrades : 0;
  const avgR = totalTrades > 0 ? sorted.reduce((s, t) => s + (t.rMultiple || 0), 0) / totalTrades : 0;
  const expectancyR = avgR;

  const largestWin = wins > 0 ? Math.max(...winList.map((t) => t.netPnl)) : 0;
  const largestLoss = losses > 0 ? Math.min(...lossList.map((t) => t.netPnl)) : 0;

  const avgHoldWin =
    wins > 0 ? winList.reduce((s, t) => s + (t.holdSeconds || 0), 0) / wins : 0;
  const avgHoldLoss =
    losses > 0 ? lossList.reduce((s, t) => s + (t.holdSeconds || 0), 0) / losses : 0;

  let maxConsecWins = 0;
  let maxConsecLosses = 0;
  let curW = 0;
  let curL = 0;
  let currentStreak = 0;
  sorted.forEach((t) => {
    if (t.netPnl > 2) {
      curW++;
      curL = 0;
      currentStreak = curW;
      if (curW > maxConsecWins) maxConsecWins = curW;
    } else if (t.netPnl < -2) {
      curL++;
      curW = 0;
      currentStreak = -curL;
      if (curL > maxConsecLosses) maxConsecLosses = curL;
    }
  });

  let equity = startingCapital;
  let peak = startingCapital;
  let cumR = 0;
  let maxDrawdownDollar = 0;
  let maxDrawdownPct = 0;
  let ddSum = 0;
  let ddCount = 0;
  let curDdTrades = 0;
  let longestDdTrades = 0;

  const equityCurve: EquityPoint[] = [
    { label: 'Start', equity: startingCapital, cumR: 0, drawdown: 0 },
  ];

  sorted.forEach((t, idx) => {
    equity += t.netPnl;
    cumR += t.rMultiple || 0;
    if (equity > peak) {
      peak = equity;
      curDdTrades = 0;
    } else {
      curDdTrades++;
      if (curDdTrades > longestDdTrades) longestDdTrades = curDdTrades;
    }
    const dd = peak - equity;
    const ddPct = peak > 0 ? (dd / peak) * 100 : 0;
    if (dd > maxDrawdownDollar) maxDrawdownDollar = dd;
    if (ddPct > maxDrawdownPct) maxDrawdownPct = ddPct;
    if (dd > 0) {
      ddSum += dd;
      ddCount++;
    }
    equityCurve.push({
      label: `#${idx + 1} (${t.date})`,
      equity: +equity.toFixed(2),
      cumR: +cumR.toFixed(2),
      drawdown: +(-dd).toFixed(2),
    });
  });

  const currentDrawdownDollar = Math.max(0, peak - equity);
  const avgDrawdownDollar = ddCount > 0 ? ddSum / ddCount : 0;

  const returns = sorted.map((t) => t.netPnl);
  const mean = totalTrades > 0 ? returns.reduce((a, b) => a + b, 0) / totalTrades : 0;
  const variance =
    totalTrades > 1
      ? returns.reduce((s, r) => s + Math.pow(r - mean, 2), 0) / (totalTrades - 1)
      : 0;
  const stdDev = Math.sqrt(variance);

  const negReturns = returns.filter((r) => r < 0);
  const downVar =
    negReturns.length > 0
      ? negReturns.reduce((s, r) => s + r * r, 0) / negReturns.length
      : 0;
  const downDev = Math.sqrt(downVar);

  const sharpeRatio = stdDev > 0 ? (mean / stdDev) * Math.sqrt(252) : 0;
  const sortinoRatio = downDev > 0 ? (mean / downDev) * Math.sqrt(252) : 0;
  const recoveryFactor = maxDrawdownDollar > 0 ? netPnl / maxDrawdownDollar : netPnl > 0 ? 10 : 0;
  const calmarRatio =
    maxDrawdownPct > 0 && startingCapital > 0
      ? ((netPnl / startingCapital) * 100) / maxDrawdownPct
      : 0;

  const p = winRate / 100;
  const b = winLossRatio;
  const kellyPct = b > 0 ? Math.max(0, (p - (1 - p) / b) * 100) : 0;
  const riskOfRuinPct =
    kellyPct > 0
      ? Math.max(0.1, Math.min(99, Math.pow(1 - p, 8) * 100))
      : totalTrades > 0
        ? 45
        : 0;

  let skewness = 0;
  let kurtosis = 0;
  if (stdDev > 0 && totalTrades > 2) {
    skewness =
      returns.reduce((s, r) => s + Math.pow((r - mean) / stdDev, 3), 0) / totalTrades;
    kurtosis =
      returns.reduce((s, r) => s + Math.pow((r - mean) / stdDev, 4), 0) / totalTrades - 3;
  }

  const sortedReturns = [...returns].sort((a, b) => a - b);
  const varIdx = Math.floor(sortedReturns.length * 0.05);
  const var95 = sortedReturns.length > 0 ? sortedReturns[varIdx] : 0;
  const tailSlice = sortedReturns.slice(0, Math.max(1, varIdx + 1));
  const cvar95 =
    tailSlice.length > 0 ? tailSlice.reduce((a, b) => a + b, 0) / tailSlice.length : 0;

  return {
    totalTrades,
    wins,
    losses,
    breakeven,
    winRate,
    grossPnl,
    totalFees,
    avgFee,
    maxFee,
    netPnl,
    grossWin,
    grossLoss,
    avgWin,
    avgLoss,
    winLossRatio,
    profitFactor,
    expectancyDollar,
    expectancyR,
    avgR,
    largestWin,
    largestLoss,
    avgHoldWin,
    avgHoldLoss,
    maxConsecWins,
    maxConsecLosses,
    currentStreak,
    maxDrawdownDollar,
    maxDrawdownPct,
    currentDrawdownDollar,
    avgDrawdownDollar,
    longestDdTrades,
    sharpeRatio,
    sortinoRatio,
    calmarRatio,
    recoveryFactor,
    kellyPct,
    riskOfRuinPct,
    stdDev,
    skewness,
    kurtosis,
    var95,
    cvar95,
    equityCurve,
  };
}

export function getAccountLiveStats(acc: PropAccount, allTrades: Trade[]): AccountLiveStats {
  const accTrades = allTrades.filter((t) => t.account === acc.name);
  const sorted = [...accTrades].sort(
    (a, b) => a.date.localeCompare(b.date) || a.entryTime.localeCompare(b.entryTime)
  );
  const startBal =
    acc.startingBalance !== undefined && acc.startingBalance !== null
      ? Number(acc.startingBalance)
      : 0;
  const maxDD = Number(acc.maxDrawdown || 0);
  const totalPnl =
    sorted.reduce((s, t) => s + (t.netPnl || 0), 0) + Number(acc.manualBalanceOffset || 0);
  const currentBalance = startBal + totalPnl - Number(acc.payoutsTotal || 0);

  let hwm = startBal;
  let running = startBal;
  sorted.forEach((t) => {
    running += t.netPnl || 0;
    if (running > hwm) hwm = running;
  });

  // Supports both standard balances ($50,000 -> $48,000 floor) and $0-start funded accounts ($0 -> -$2,000 floor)
  const floor =
    acc.drawdownType === 'Static' ? startBal - maxDD : Math.min(startBal, hwm - maxDD);

  const ddRemaining = Math.max(0, currentBalance - floor);
  const ddUsedPct =
    maxDD > 0 ? Math.min(100, Math.max(0, ((maxDD - ddRemaining) / maxDD) * 100)) : 0;
  const profitTarget = Number(acc.profitTarget || 0);
  const distanceToTarget = Math.max(0, profitTarget - totalPnl);
  const targetProgressPct =
    profitTarget > 0 ? Math.min(100, Math.max(0, (totalPnl / profitTarget) * 100)) : 100;
  const wins = accTrades.filter((t) => t.netPnl > 2).length;
  const winRate = accTrades.length > 0 ? (wins / accTrades.length) * 100 : 0;

  return {
    accTradesCount: accTrades.length,
    startBal,
    floor,
    totalPnl,
    currentBalance,
    ddRemaining,
    ddUsedPct,
    distanceToTarget,
    targetProgressPct,
    winRate,
  };
}

export function compressImageToDataUrl(file: File | Blob, maxWidth = 1280, quality = 0.72): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.onload = (e) => {
      const originalDataUrl = String(e.target?.result || '');
      if (originalDataUrl.length <= 260000) {
        resolve(originalDataUrl);
        return;
      }
      const img = new Image();
      img.onerror = () => resolve(originalDataUrl.slice(0, 340000));
      img.onload = () => {
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(originalDataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        let compressed = canvas.toDataURL('image/jpeg', quality);
        if (compressed.length > 320000) {
          compressed = canvas.toDataURL('image/jpeg', 0.5);
        }
        resolve(compressed);
      };
      img.src = originalDataUrl;
    };
    reader.readAsDataURL(file);
  });
}
