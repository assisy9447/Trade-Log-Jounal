import { DISCIPLINE_RULES } from '../constants';
import { FeeSchedule, ParsedCsvRow, RuleValue, Trade } from '../types';

export interface ParsedStatementResult {
  parsedRows: ParsedCsvRow[];
  crossAccountDupCount: number;
  detectedCsvAccounts: string[];
  detectedPlatform: string;
}

export function parseStatementText(
  text: string,
  existingTrades: Trade[],
  feeSchedule: FeeSchedule,
  forcedAccountName: string | null = null,
  platformHint: string | null = null
): ParsedStatementResult {
  const cleanText = String(text || '').replace(/^\uFEFF/, '');
  const lines = cleanText.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) {
    return {
      parsedRows: [],
      crossAccountDupCount: 0,
      detectedCsvAccounts: [],
      detectedPlatform: platformHint && platformHint !== 'Auto' ? platformHint : 'Unknown',
    };
  }

  const firstLine = lines[0];
  const delimiter =
    (firstLine.match(/\t/g) || []).length >= (firstLine.match(/,/g) || []).length &&
    firstLine.includes('\t')
      ? '\t'
      : ',';

  const parseDelimitedLine = (line: string): string[] => {
    const result: string[] = [];
    let cur = '';
    let inQuotes = false;
    for (let c = 0; c < line.length; c++) {
      const ch = line[c];
      if (ch === '"') {
        if (inQuotes && line[c + 1] === '"') {
          cur += '"';
          c++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === delimiter && !inQuotes) {
        result.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    result.push(cur.trim());
    return result;
  };

  const parseMoney = (valStr: string | undefined): number => {
    if (!valStr) return NaN;
    const cleaned = String(valStr).replace(/[$,"\s]/g, '');
    if (!cleaned) return NaN;
    if (cleaned.startsWith('(') && cleaned.endsWith(')')) {
      return -parseFloat(cleaned.slice(1, -1));
    }
    return parseFloat(cleaned);
  };

  const normalizeInstrument = (rawSymInput: string): { rawSym: string; instrument: string } => {
    const rawSym = String(rawSymInput || 'MNQ')
      .trim()
      .toUpperCase()
      .replace(/^\/+/, '');
    const firstToken = rawSym.split(/\s+/)[0] || rawSym;
    // Strip standard CME futures month+year code (e.g., MNQH26, NQZ5, MGCJ2026)
    const baseInstMatch = firstToken.match(/^([A-Z]{2,6}?)(?:[FGHJKMNQUVXZ]\d{1,4})?$/);
    const instrument = baseInstMatch ? baseInstMatch[1] : firstToken;
    return { rawSym, instrument };
  };

  const getContractMultiplier = (instrument: string): number => {
    switch (instrument) {
      case 'MNQ':
        return 2;
      case 'NQ':
        return 20;
      case 'MES':
        return 5;
      case 'ES':
        return 50;
      case 'MYM':
        return 0.5;
      case 'YM':
        return 5;
      case 'M2K':
        return 5;
      case 'RTY':
        return 50;
      case 'MGC':
        return 10;
      case 'GC':
        return 100;
      case 'MCL':
        return 100;
      case 'CL':
        return 1000;
      case 'XAUUSD':
        return 100;
      default:
        return 10;
    }
  };

  const parseFlexibleTimestamp = (tsRaw: string | undefined) => {
    const clean = String(tsRaw || '').trim();
    if (!clean) {
      return { date: new Date().toISOString().slice(0, 10), time: '09:30:00', epoch: 0 };
    }

    // Handle ISO format: 2026-02-14T14:32:10Z or 2026-02-14 14:32:10.123+00:00
    const isoMatch = clean.match(
      /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})[T\s]+(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?(?:\s*(AM|PM))?/i
    );
    if (isoMatch) {
      const y = isoMatch[1];
      const mo = isoMatch[2].padStart(2, '0');
      const d = isoMatch[3].padStart(2, '0');
      let hh = parseInt(isoMatch[4], 10);
      const mm = isoMatch[5].padStart(2, '0');
      const ss = (isoMatch[6] || '00').padStart(2, '0');
      const ampm = (isoMatch[7] || '').toUpperCase();
      if (ampm === 'PM' && hh < 12) hh += 12;
      if (ampm === 'AM' && hh === 12) hh = 0;
      const datePart = `${y}-${mo}-${d}`;
      const timePart = `${String(hh).padStart(2, '0')}:${mm}:${ss}`;
      const epoch = Date.parse(clean) || Date.parse(`${datePart}T${timePart}`) || 0;
      return { date: datePart, time: timePart, epoch };
    }

    // Handle slash date formats: MM/DD/YYYY HH:MM:SS [AM/PM] or DD/MM/YYYY
    const parts = clean.split(/\s+/);
    let datePart = parts[0] || '';
    let timePart = parts[1] || '09:30:00';
    const ampm = (parts[2] || '').toUpperCase();

    if (datePart.includes('/')) {
      const segs = datePart.split('/');
      if (segs.length === 3) {
        let p1 = parseInt(segs[0], 10);
        let p2 = parseInt(segs[1], 10);
        let yr = segs[2];
        if (yr.length === 2) yr = `20${yr}`;
        if (p1 > 12 && p2 <= 12) {
          const tmp = p1;
          p1 = p2;
          p2 = tmp;
        }
        datePart = `${yr.padStart(4, '20')}-${String(p1).padStart(2, '0')}-${String(p2).padStart(2, '0')}`;
      }
    }

    timePart = timePart.replace(/\.\d+$/, '').replace(/Z$/i, '');
    if (ampm === 'AM' || ampm === 'PM') {
      const tPieces = timePart.split(':');
      let hh = parseInt(tPieces[0] || '0', 10);
      if (ampm === 'PM' && hh < 12) hh += 12;
      if (ampm === 'AM' && hh === 12) hh = 0;
      timePart = `${String(hh).padStart(2, '0')}:${(tPieces[1] || '00').padStart(2, '0')}:${(tPieces[2] || '00').padStart(2, '0')}`;
    } else {
      const tPieces = timePart.split(':');
      if (tPieces.length >= 2) {
        timePart = `${(tPieces[0] || '09').padStart(2, '0')}:${(tPieces[1] || '30').padStart(2, '0')}:${(tPieces[2] || '00').padStart(2, '0')}`;
      }
    }

    const epoch = Date.parse(`${datePart}T${timePart}`) || Date.parse(clean) || 0;
    return {
      date: /^\d{4}-\d{2}-\d{2}$/.test(datePart)
        ? datePart
        : new Date().toISOString().slice(0, 10),
      time: timePart,
      epoch,
    };
  };

  const parseDurationToSec = (
    durStr: string | undefined,
    startEpoch: number,
    endEpoch: number
  ): number => {
    const clean = String(durStr || '').trim();
    if (clean) {
      // Plain numeric seconds (e.g., "145" or "42.5")
      if (/^\d+(?:\.\d+)?$/.test(clean)) {
        const secs = Math.round(parseFloat(clean));
        if (secs > 0) return secs;
      }
      // Clock format HH:MM:SS or MM:SS
      if (/^\d{1,2}:\d{2}(?::\d{2})?$/.test(clean)) {
        const parts = clean.split(':').map((n) => parseInt(n, 10));
        if (parts.length === 3) {
          const total = parts[0] * 3600 + parts[1] * 60 + parts[2];
          if (total > 0) return total;
        } else if (parts.length === 2) {
          const total = parts[0] * 60 + parts[1];
          if (total > 0) return total;
        }
      }
      // Human format like "1h 12m 5s" or "4m 30s"
      let total = 0;
      const dMatch = clean.match(/(\d+)\s*d/i);
      const hMatch = clean.match(/(\d+)\s*h/i);
      const mMatch = clean.match(/(\d+)\s*m(?!s)/i);
      const sMatch = clean.match(/(\d+)\s*s/i);
      if (dMatch) total += parseInt(dMatch[1], 10) * 86400;
      if (hMatch) total += parseInt(hMatch[1], 10) * 3600;
      if (mMatch) total += parseInt(mMatch[1], 10) * 60;
      if (sMatch) total += parseInt(sMatch[1], 10);
      if (total > 0) return total;
    }
    if (startEpoch && endEpoch && endEpoch >= startEpoch) {
      return Math.max(1, Math.round((endEpoch - startEpoch) / 1000));
    }
    return 60;
  };

  const headers = parseDelimitedLine(lines[0]).map((h) => h.toLowerCase().trim());

  const hasHyperPropColumns =
    headers.includes('entry_time') ||
    headers.includes('entry_time_utc') ||
    headers.includes('pnl_ticks') ||
    (headers.includes('entry_price') &&
      headers.includes('exit_price') &&
      (headers.includes('gross_pnl') || headers.includes('net_pnl')));

  const hasTradovateColumns =
    headers.includes('buyfillid') ||
    headers.includes('sellfillid') ||
    headers.includes('boughttimestamp') ||
    headers.includes('_priceformat');

  const normalizedHint = (platformHint || '').trim();
  const hintLower = normalizedHint.toLowerCase();

  let parserMode: 'HYPERPROP' | 'TRADOVATE' | 'GENERIC' = 'GENERIC';
  let detectedPlatform = 'Generic CSV';

  if (hintLower === 'hyperprop' || (hasHyperPropColumns && hintLower !== 'tradovate')) {
    parserMode = 'HYPERPROP';
    detectedPlatform = 'HyperProp';
  } else if (hintLower === 'tradovate' || hasTradovateColumns) {
    parserMode = 'TRADOVATE';
    detectedPlatform = 'Tradovate';
  } else if (hasHyperPropColumns) {
    parserMode = 'HYPERPROP';
    detectedPlatform = 'HyperProp';
  } else if (normalizedHint && hintLower !== 'auto') {
    detectedPlatform = normalizedHint;
  }

  // If user selected HyperProp explicitly but uploaded a Tradovate CSV (no entry_time/entry_price, has Tradovate headers), fallback gracefully so import still succeeds
  if (parserMode === 'HYPERPROP' && !hasHyperPropColumns && hasTradovateColumns) {
    parserMode = 'TRADOVATE';
    detectedPlatform = 'Tradovate';
  }
  // Vice-versa: if account was Tradovate default but user uploaded a HyperProp CSV, auto-parse HyperProp columns!
  if (parserMode === 'TRADOVATE' && !hasTradovateColumns && hasHyperPropColumns) {
    parserMode = 'HYPERPROP';
    detectedPlatform = 'HyperProp';
  }

  interface RawExecution {
    csvAccount: string;
    date: string;
    entryTime: string;
    exitTime: string;
    holdSeconds: number;
    instrument: string;
    dir: 'LONG' | 'SHORT';
    qty: number;
    avgEntry: number;
    avgExit: number;
    grossPnl: number;
    fees: number;
    explicitNetPnl?: number;
    mae: number;
    mfe: number;
    notes: string;
  }

  const rawExecutions: RawExecution[] = [];
  const detectedCsvAccounts = new Set<string>();
  if (forcedAccountName) detectedCsvAccounts.add(forcedAccountName);

  for (let i = 1; i < lines.length; i++) {
    const cols = parseDelimitedLine(lines[i]);
    if (cols.length < 2) continue;
    const row: Record<string, string> = {};
    headers.forEach((h, idx) => {
      row[h] = cols[idx] || '';
    });

    const { rawSym, instrument } = normalizeInstrument(
      row.contract || row.symbol || row.instrument || 'MNQ'
    );

    const qty = Math.abs(parseFloat(row.quantity || row.qty || row.size || '1')) || 1;
    const csvAccount = (
      forcedAccountName ||
      row.account ||
      row['account name'] ||
      row.account_id ||
      ''
    ).trim();
    if (csvAccount) detectedCsvAccounts.add(csvAccount);

    if (parserMode === 'HYPERPROP') {
      // Exact HyperProp headers:
      // entry_time | exit_time | account | contract | side | quantity | entry_price | exit_price | duration | gross_pnl | fees | commission | net_pnl | pnl_ticks | entry_time_utc | exit_time_utc
      const entryTs = parseFlexibleTimestamp(
        row.entry_time || row.entry_time_utc || row['entry time'] || row.date
      );
      const exitTs = parseFlexibleTimestamp(
        row.exit_time || row.exit_time_utc || row['exit time'] || row.entry_time
      );

      const rawSide = (row.side || row.direction || row.dir || 'LONG').trim().toUpperCase();
      const dir: 'LONG' | 'SHORT' =
        rawSide.includes('SHORT') || rawSide === 'SELL' || rawSide === 'S' || rawSide === '-1'
          ? 'SHORT'
          : 'LONG';

      const avgEntry = parseFloat(row.entry_price || row['entry price'] || row.entry || '0') || 0;
      const avgExit = parseFloat(row.exit_price || row['exit price'] || row.exit || '0') || 0;
      const mult = getContractMultiplier(instrument);

      const rawGross = parseMoney(row.gross_pnl || row['gross pnl'] || row.pnl);
      const rawNet = parseMoney(row.net_pnl || row['net pnl']);
      const rawFees = parseMoney(row.fees);
      const rawComm = parseMoney(row.commission);

      const hasExplicitFeeOrComm = !isNaN(rawFees) || !isNaN(rawComm);
      const summedFees =
        (isNaN(rawFees) ? 0 : Math.abs(rawFees)) + (isNaN(rawComm) ? 0 : Math.abs(rawComm));

      let resolvedFees: number;
      if (hasExplicitFeeOrComm) {
        resolvedFees = +summedFees.toFixed(2);
      } else if (!isNaN(rawGross) && !isNaN(rawNet)) {
        resolvedFees = +Math.abs(rawGross - rawNet).toFixed(2);
      } else {
        resolvedFees = +(qty * (feeSchedule[instrument] || 1.24)).toFixed(2);
      }

      let grossPnl: number;
      if (!isNaN(rawGross)) {
        grossPnl = +rawGross.toFixed(2);
      } else if (!isNaN(rawNet)) {
        grossPnl = +(rawNet + resolvedFees).toFixed(2);
      } else {
        grossPnl = +(
          (dir === 'LONG' ? avgExit - avgEntry : avgEntry - avgExit) *
          qty *
          mult
        ).toFixed(2);
      }

      const holdSeconds = parseDurationToSec(row.duration, entryTs.epoch, exitTs.epoch);
      const ticksRaw = (row.pnl_ticks || '').trim();
      const ticksNote = ticksRaw ? ` · ${ticksRaw} ticks` : '';

      rawExecutions.push({
        csvAccount,
        date: entryTs.date,
        entryTime: entryTs.time,
        exitTime: exitTs.time,
        holdSeconds,
        instrument,
        dir,
        qty,
        avgEntry,
        avgExit,
        grossPnl,
        fees: resolvedFees,
        explicitNetPnl: !isNaN(rawNet) ? +rawNet.toFixed(2) : undefined,
        mae: parseFloat(row.mae) || 0,
        mfe: parseFloat(row.mfe) || 0,
        notes: row.notes || `HyperProp (${rawSym}${ticksNote})`,
      });
    } else if (parserMode === 'TRADOVATE') {
      const buyPrice = parseFloat(row.buyprice) || 0;
      const sellPrice = parseFloat(row.sellprice) || 0;
      const boughtTs = parseFlexibleTimestamp(row.boughttimestamp);
      const soldTs = parseFlexibleTimestamp(row.soldtimestamp);

      const isShort =
        boughtTs.epoch > 0 && soldTs.epoch > 0 && soldTs.epoch < boughtTs.epoch;
      const dir: 'LONG' | 'SHORT' = isShort ? 'SHORT' : 'LONG';
      const entryTs = isShort ? soldTs : boughtTs;
      const exitTs = isShort ? boughtTs : soldTs;
      const avgEntry = isShort ? sellPrice : buyPrice;
      const avgExit = isShort ? buyPrice : sellPrice;

      const rawPnl = parseMoney(row.pnl);
      const mult = getContractMultiplier(instrument);
      const grossPnl = !isNaN(rawPnl)
        ? rawPnl
        : +((dir === 'LONG' ? avgExit - avgEntry : avgEntry - avgExit) * qty * mult).toFixed(2);
      const fees = parseMoney(row.fees || row.commission);
      const resolvedFees = !isNaN(fees)
        ? Math.abs(fees)
        : +(qty * (feeSchedule[instrument] || 1.24)).toFixed(2);
      const holdSeconds = parseDurationToSec(row.duration, entryTs.epoch, exitTs.epoch);

      rawExecutions.push({
        csvAccount,
        date: entryTs.date,
        entryTime: entryTs.time,
        exitTime: exitTs.time,
        holdSeconds,
        instrument,
        dir,
        qty,
        avgEntry,
        avgExit,
        grossPnl,
        fees: resolvedFees,
        mae: 0,
        mfe: 0,
        notes: `Tradovate (${rawSym})`,
      });
    } else {
      const entryTs = parseFlexibleTimestamp(
        row.entry_time || row['entry time'] || (row.date ? `${row.date} ${row.time || '09:30:00'}` : '')
      );
      const exitTs = parseFlexibleTimestamp(
        row.exit_time || row['exit time'] || (row.date ? `${row.date} 09:45:00` : '')
      );
      const date =
        row.date || row['trade date'] || entryTs.date || new Date().toISOString().slice(0, 10);
      const entryTime = row['entry time'] || row.time || entryTs.time || '09:30:00';
      const exitTime = row['exit time'] || exitTs.time || '09:45:00';
      const rawSide = (row.dir || row.direction || row.side || 'LONG').toUpperCase();
      const dir: 'LONG' | 'SHORT' =
        rawSide.includes('SHORT') || rawSide === 'SELL' || rawSide === 'S'
          ? 'SHORT'
          : 'LONG';
      const avgEntry =
        parseFloat(row['avg entry'] || row.entry_price || row.entry || row.buyprice || '0') || 0;
      const avgExit =
        parseFloat(row['avg exit'] || row.exit_price || row.exit || row.sellprice || '0') || 0;
      const mult = getContractMultiplier(instrument);
      const rawGross = parseMoney(row['gross pnl'] || row.gross_pnl || row.pnl);
      const rawNet = parseMoney(row['net pnl'] || row.net_pnl);
      const grossPnl = !isNaN(rawGross)
        ? rawGross
        : +((dir === 'LONG' ? avgExit - avgEntry : avgEntry - avgExit) * qty * mult).toFixed(2);
      const parsedFees = parseMoney(row.fees);
      const parsedComm = parseMoney(row.commission);
      const hasFee = !isNaN(parsedFees) || !isNaN(parsedComm);
      const fees = hasFee
        ? +((isNaN(parsedFees) ? 0 : Math.abs(parsedFees)) + (isNaN(parsedComm) ? 0 : Math.abs(parsedComm))).toFixed(2)
        : +(qty * (feeSchedule[instrument] || 1.5)).toFixed(2);

      rawExecutions.push({
        csvAccount,
        date,
        entryTime,
        exitTime,
        holdSeconds: parseDurationToSec(row.duration, entryTs.epoch, exitTs.epoch),
        instrument,
        dir,
        qty,
        avgEntry,
        avgExit,
        grossPnl,
        fees,
        explicitNetPnl: !isNaN(rawNet) ? +rawNet.toFixed(2) : undefined,
        mae: parseFloat(row.mae) || 0,
        mfe: parseFloat(row.mfe) || 0,
        notes: row.notes || `Imported via ${detectedPlatform}`,
      });
    }
  }

  interface GroupedExecution extends RawExecution {
    _weightedEntrySum: number;
    _weightedExitSum: number;
    _fillLegs: number;
  }

  // Consolidate split fills at identical entry & exit timestamps into one unified trade
  const groupedMap = new Map<string, GroupedExecution>();
  rawExecutions.forEach((exec) => {
    const mergeKey = `${exec.csvAccount}|${exec.date}|${exec.entryTime}|${exec.exitTime}|${exec.instrument}|${exec.dir}`;
    const existing = groupedMap.get(mergeKey);
    if (!existing) {
      groupedMap.set(mergeKey, {
        ...exec,
        _weightedEntrySum: exec.avgEntry * exec.qty,
        _weightedExitSum: exec.avgExit * exec.qty,
        _fillLegs: 1,
      });
    } else {
      existing.qty = +(existing.qty + exec.qty).toFixed(4);
      existing._weightedEntrySum += exec.avgEntry * exec.qty;
      existing._weightedExitSum += exec.avgExit * exec.qty;
      existing.avgEntry = +(existing._weightedEntrySum / existing.qty).toFixed(4);
      existing.avgExit = +(existing._weightedExitSum / existing.qty).toFixed(4);
      existing.grossPnl = +(existing.grossPnl + exec.grossPnl).toFixed(2);
      existing.fees = +(existing.fees + exec.fees).toFixed(2);
      if (existing.explicitNetPnl !== undefined && exec.explicitNetPnl !== undefined) {
        existing.explicitNetPnl = +(existing.explicitNetPnl + exec.explicitNetPnl).toFixed(2);
      } else {
        existing.explicitNetPnl = undefined;
      }
      existing._fillLegs += 1;
    }
  });

  const parsedRows: ParsedCsvRow[] = [];
  let crossAccountDupCount = 0;

  groupedMap.forEach((grp) => {
    const netPnl =
      grp.explicitNetPnl !== undefined
        ? grp.explicitNetPnl
        : +(grp.grossPnl - grp.fees).toFixed(2);
    const matchesExistingTrade = existingTrades.some(
      (t) =>
        t.date === grp.date &&
        t.entryTime === grp.entryTime &&
        t.exitTime === grp.exitTime &&
        t.instrument === grp.instrument &&
        t.qty === grp.qty
    );
    if (matchesExistingTrade) crossAccountDupCount++;

    const emptyRules: Record<string, RuleValue> = {};
    DISCIPLINE_RULES.forEach((r) => {
      emptyRules[r.id] = 'NA';
    });

    const hr = parseInt(grp.entryTime.slice(0, 2), 10);
    const inferredSession =
      hr >= 9 && hr < 12
        ? 'NY AM'
        : hr >= 12 && hr < 17
          ? 'NY PM'
          : hr >= 3 && hr < 8
            ? 'London'
            : hr >= 8 && hr < 9
              ? 'Pre-Market'
              : 'Asian';

    parsedRows.push({
      csvAccount: grp.csvAccount,
      date: grp.date,
      entryTime: grp.entryTime,
      instrument: grp.instrument,
      qty: grp.qty,
      avgEntry: grp.avgEntry,
      tradeObj: {
        date: grp.date,
        entryTime: grp.entryTime,
        exitTime: grp.exitTime,
        holdSeconds: grp.holdSeconds,
        session: inferredSession,
        tags: [],
        instrument: grp.instrument,
        dir: grp.dir,
        qty: grp.qty,
        avgEntry: grp.avgEntry,
        avgExit: grp.avgExit,
        grossPnl: grp.grossPnl,
        fees: grp.fees,
        netPnl,
        mae: grp.mae,
        mfe: grp.mfe,
        plannedSl: 0,
        plannedTp: 0,
        plannedRisk: 0,
        plannedReward: 0,
        plannedRR: 0,
        rMultiple: 0,
        rating: netPnl > 0 ? 4 : 2,
        rules: emptyRules,
        notes:
          grp._fillLegs > 1
            ? `${grp.notes} • Merged ${grp._fillLegs} split fills (${grp.qty} contracts)`
            : grp.notes,
        screenshots: [],
      },
    });
  });

  return {
    parsedRows,
    crossAccountDupCount,
    detectedCsvAccounts: Array.from(detectedCsvAccounts),
    detectedPlatform,
  };
}
