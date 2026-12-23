import {
  type AkinatorAssetRankingRow,
  type AkinatorFullAnalytics,
  type AkinatorRegimeFollowThroughSummary,
  type AkinatorScanResult,
  type AkinatorStreak,
  type AkinatorTimeframe,
  type AssetMonthBucket,
  type AssetPropKeyTrigger,
  type AssetSetupStat,
  type BiasType,
  type ContinuationRateStats,
  type Language,
  MISSED_REASONS,
  type MissedStats,
  type OutcomeType,
  type PerformanceStats,
  type PeriodRPoint,
  type PersistenceRegime,
  type PropKeyFollowThroughWeek,
  type TradeRecord,
  type WeekdayBreakdownItem,
  type WeekdayInsightsResult,
  type WeekdayPerformanceStatus,
  type WeeklyAssetSummary,
} from '../types/trading';

export function roundTo(value: number, decimals = 2): number {
  if (!Number.isFinite(value)) return 0;
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}

/**
 * Runs the automatic calculation engine on a single trade row:
 * - Bias from Entry vs SL (LONG if Entry > SL; SHORT if Entry < SL)
 * - Net Return (%) = # R * Risk %
 * Preserves existing # R, RR Max, and Outcome if Entry/SL/TP are absent.
 */
export function runRowCalculationEngine(trade: TradeRecord): TradeRecord {
  const entry =
    typeof trade.entryPrice === 'number' && Number.isFinite(trade.entryPrice) && trade.entryPrice > 0
      ? trade.entryPrice
      : null;
  const sl =
    typeof trade.slPrice === 'number' && Number.isFinite(trade.slPrice) && trade.slPrice > 0
      ? trade.slPrice
      : null;
  const tp =
    typeof trade.tpPrice === 'number' && Number.isFinite(trade.tpPrice) && trade.tpPrice > 0
      ? trade.tpPrice
      : null;

  let bias: BiasType = trade.bias === 'SHORT' ? 'SHORT' : 'LONG';

  if (entry !== null && sl !== null && entry !== sl) {
    bias = entry > sl ? 'LONG' : 'SHORT';
  }

  let netR = Number.isFinite(trade.netR) ? roundTo(trade.netR, 2) : 0;
  if ((trade.netR === undefined || trade.netR === null) && trade.outcome === 'STOP LOSS') {
    netR = -1;
  }

  const riskPct = Number.isFinite(trade.riskPct) && trade.riskPct >= 0 ? trade.riskPct : 1;
  const netReturnPct = roundTo(netR * riskPct, 2);

  return {
    ...trade,
    bias,
    entryPrice: entry,
    slPrice: sl,
    tpPrice: tp,
    netR,
    riskPct,
    netReturnPct,
  };
}

export function normalizeOutcome(
  raw: string | undefined | null,
  netR?: number | null,
): OutcomeType {
  const s = String(raw ?? '')
    .replace(/\u00A0/g, ' ')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, ' ');
  const hasNetR = typeof netR === 'number' && Number.isFinite(netR);

  if (!s) {
    if (hasNetR && netR > 0) return 'TP';
    if (hasNetR && netR < 0) return 'STOP LOSS';
    return 'BE';
  }
  if (
    s === 'PARZIALE' ||
    s === 'PARZ' ||
    s === 'PARZ.' ||
    s === 'PARTIAL' ||
    s === 'PARZIALI' ||
    s === 'PZ' ||
    s.startsWith('PARZIAL') ||
    s.includes('PARTIAL')
  ) {
    return 'PARZIALE';
  }
  if (
    s === 'UF' ||
    s === 'U.F.' ||
    s.includes('UNFILLED') ||
    s.includes('UNFIL') ||
    s.includes('NON FILLAT') ||
    s.includes('NO FILL') ||
    s === 'MISSED' ||
    s === 'CANCELLED'
  ) {
    return 'UNFILLED';
  }
  if (
    s.includes('CHIUSURA MANUAL') ||
    s.includes('CHIUSO MANUAL') ||
    s.includes('MANUAL CLOSE') ||
    s.includes('MANUALE')
  ) {
    if (hasNetR) {
      if (netR > 0) return 'TP';
      if (netR < 0) return 'STOP LOSS';
      return 'BE';
    }
    if (s.includes('WIN') || s.includes('PROFIT') || s.includes('TP') || s.includes('POSITIV')) {
      return 'TP';
    }
    if (s.includes('LOSS') || s.includes('SL') || s.includes('NEGATIV')) {
      return 'STOP LOSS';
    }
    return 'BE';
  }
  if (
    s === 'TP' ||
    s.startsWith('TP') ||
    s === 'WIN' ||
    s === 'W' ||
    s === 'PROFIT' ||
    s === 'TAKE PROFIT' ||
    s === 'TARGET'
  ) {
    return 'TP';
  }
  if (s.includes('STOP') || s === 'SL' || s === 'LOSS' || s === 'L') {
    return 'STOP LOSS';
  }
  return 'BE';
}

export function normalizeSetupName(raw: string | undefined | null): string {
  const val = String(raw ?? '').trim();
  if (!val) return 'S1';
  const lower = val.toLowerCase().replace(/\s+/g, ' ');

  if (lower === 's1') return 'S1';

  if (lower === 'ssa' || lower === 's6' || lower === 's66') {
    return 'SSA';
  }

  if (
    lower === 'mut' ||
    lower === 'mutation' ||
    lower === 'mutazione' ||
    lower.includes('mutazion')
  ) {
    return 'MUT';
  }

  if (
    lower === 'sbil dominance reale' ||
    lower === 'sbil. dominance reale' ||
    lower === 'sbilanciamento dominance reale' ||
    lower === 'real dominance imbalance' ||
    lower === 'swell 2000' ||
    lower === 'swell2000' ||
    lower === 'sewell 2000' ||
    lower === 'sewell2000' ||
    lower === 'russell 2000' ||
    lower === 'russell2000' ||
    lower === 'svel domin' ||
    lower.includes('dominance reale')
  ) {
    return 'SBIL DOMINANCE REALE';
  }

  if (
    lower === 'sbil intradominance' ||
    lower === 'sbil. intradominance' ||
    lower === 'sbilanciamento intradominance' ||
    lower === 'sbil. dominance intras. 1candela' ||
    lower === 'sbil dominance intras 1candela' ||
    lower === 'sbil. dominance intras. 1 candela' ||
    lower === 'sbil dominance intras. 1 candela' ||
    lower === 'intra-asian imbalance' ||
    lower === 'seriale bill' ||
    lower === 'seriale è bill' ||
    lower === 'seriale e bill' ||
    lower === 'serialebill' ||
    lower === 'intra dominance' ||
    lower === 'intradominance' ||
    lower.includes('intradominance') ||
    lower.includes('intras') ||
    lower.includes('1candela') ||
    lower.includes('1 candela')
  ) {
    return 'SBIL INTRADOMINANCE';
  }

  return 'S1';
}

function parseSortableDateKey(raw: string): string {
  const s = String(raw ?? '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const isoMatch = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:\s|$|T|,)/.exec(s);
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2].padStart(2, '0')}-${isoMatch[3].padStart(2, '0')}`;
  }
  const itMatch = /^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{2,4})(?:\s|$|T|,)/.exec(s);
  if (itMatch) {
    const y = itMatch[3].length === 2 ? `20${itMatch[3]}` : itMatch[3];
    return `${y}-${itMatch[2].padStart(2, '0')}-${itMatch[1].padStart(2, '0')}`;
  }
  return s;
}

function parseSortableTimeMinutes(raw: string | undefined): number {
  if (!raw) return -1;
  const m = /^(\d{1,2})\s*[:.h]\s*(\d{2})/.exec(raw.trim());
  if (!m) return -1;
  const hh = Number(m[1]);
  const mm = Number(m[2]);
  if (
    !Number.isFinite(hh) ||
    !Number.isFinite(mm) ||
    hh < 0 ||
    hh > 23 ||
    mm < 0 ||
    mm > 59
  ) {
    return -1;
  }
  return hh * 60 + mm;
}

export function sortTradesChronologically(trades: TradeRecord[]): TradeRecord[] {
  return [...trades].sort((a, b) => {
    const da = parseSortableDateKey(a.date);
    const db = parseSortableDateKey(b.date);
    if (da !== db) return da < db ? -1 : 1;
    const ta = parseSortableTimeMinutes(a.entryTime);
    const tb = parseSortableTimeMinutes(b.entryTime);
    if (ta !== tb) return ta - tb;
    const createdDiff = a.createdAt - b.createdAt;
    if (createdDiff !== 0) return createdDiff;
    return a.id.localeCompare(b.id);
  });
}

export function isProgressiveRColumnKey(key: string): boolean {
  const norm = key.trim().toUpperCase().replace(/\s+/g, ' ');
  return (
    norm === 'R PROGRESSIVI' ||
    norm === 'R PROGRESS' ||
    norm === 'R PROGRESSIVO' ||
    norm === 'PROGRESSIVE R' ||
    norm === 'R PROGR' ||
    norm === 'CUMULATIVE R' ||
    norm === 'CUMULATIVE # R' ||
    norm === '# R PROGRESSIVI'
  );
}

export function calculatePerformanceStats(trades: TradeRecord[]): PerformanceStats {
  const ordered = sortTradesChronologically(trades);

  let wins = 0;
  let partials = 0;
  let winningPartials = 0;
  let losingPartials = 0;
  let losses = 0;
  let breakevens = 0;
  let unfilled = 0;
  let netR = 0;
  let executedNetR = 0;
  let netReturnPct = 0;
  let grossWinR = 0;
  let grossLossR = 0;
  let peakR = 0;
  let maxDrawdownR = 0;

  let curWinStreak = 0;
  let curLossStreak = 0;
  let maxConsecutiveWins = 0;
  let maxConsecutiveLosses = 0;
  let bestTradeR = 0;
  let worstTradeR = 0;

  // Compounded account index (starting at 100) for institutional % drawdown, CAGR, Sharpe, Sortino
  let accountEquity = 100;
  let peakAccountEquity = 100;
  let maxDrawdownPct = 0;
  const tradeReturns: number[] = [];

  const monthlyMap = new Map<string, { netR: number; count: number }>();
  const weeklyMap = new Map<string, { netR: number; count: number }>();
  const dailyMap = new Map<string, { netR: number; count: number }>();
  let firstMondayMs: number | null = null;
  let lastMondayMs: number | null = null;

  const equityPoints: PerformanceStats['equityPoints'] = [
    {
      index: 0,
      date: '',
      label: 'Inizio',
      deltaR: 0,
      cumulativeR: 0,
      drawdownR: 0,
      trade: null,
    },
  ];

  ordered.forEach((trade, idx) => {
    const deltaR = Number.isFinite(trade.netR) ? trade.netR : 0;

    if (trade.outcome === 'TP') wins += 1;
    else if (trade.outcome === 'PARZIALE') {
      partials += 1;
      if (deltaR > 0) winningPartials += 1;
      else if (deltaR < 0) losingPartials += 1;
    } else if (trade.outcome === 'STOP LOSS') losses += 1;
    else if (trade.outcome === 'UNFILLED') unfilled += 1;
    else breakevens += 1;

    if (trade.outcome !== 'UNFILLED') {
      executedNetR += deltaR;
    }
    const retPct = Number.isFinite(trade.netReturnPct)
      ? trade.netReturnPct
      : deltaR * (trade.riskPct || 1);

    if (idx === 0 || deltaR > bestTradeR) bestTradeR = deltaR;
    if (idx === 0 || deltaR < worstTradeR) worstTradeR = deltaR;

    if (deltaR > 0) {
      if (trade.outcome !== 'UNFILLED') grossWinR += deltaR;
      curWinStreak += 1;
      curLossStreak = 0;
      if (curWinStreak > maxConsecutiveWins) maxConsecutiveWins = curWinStreak;
    } else if (deltaR < 0) {
      if (trade.outcome !== 'UNFILLED') grossLossR += Math.abs(deltaR);
      curLossStreak += 1;
      curWinStreak = 0;
      if (curLossStreak > maxConsecutiveLosses) maxConsecutiveLosses = curLossStreak;
    } else {
      curWinStreak = 0;
      curLossStreak = 0;
    }

    // Track per-trade decimal return for Sharpe/Sortino and compounded equity for Max DD % / CAGR
    const decRet = retPct / 100;
    if (Number.isFinite(decRet)) {
      tradeReturns.push(decRet);
      accountEquity = Math.max(0, accountEquity * (1 + decRet));
      if (accountEquity > peakAccountEquity) peakAccountEquity = accountEquity;
      if (peakAccountEquity > 0) {
        const ddPct = ((peakAccountEquity - accountEquity) / peakAccountEquity) * 100;
        if (ddPct > maxDrawdownPct) maxDrawdownPct = ddPct;
      }
    }

    // Accumulate unrounded running sums to eliminate stepwise floating-point drift
    netR += deltaR;
    netReturnPct += retPct;

    peakR = Math.max(peakR, netR);
    const drawdownR = roundTo(netR - peakR, 2);
    const ddAbs = peakR - netR;
    if (ddAbs > maxDrawdownR) maxDrawdownR = ddAbs;

    // Aggregate monthly, weekly, and daily buckets without intermediate rounding drift
    if (/^\d{4}-\d{2}-\d{2}$/.test(trade.date)) {
      const mKey = trade.date.slice(0, 7);
      const prevM = monthlyMap.get(mKey) ?? { netR: 0, count: 0 };
      monthlyMap.set(mKey, {
        netR: prevM.netR + deltaR,
        count: prevM.count + 1,
      });

      const wBounds = getCalendarWeekBounds(trade.date);
      if (wBounds) {
        if (firstMondayMs === null || wBounds.mondayMs < firstMondayMs) {
          firstMondayMs = wBounds.mondayMs;
        }
        if (lastMondayMs === null || wBounds.mondayMs > lastMondayMs) {
          lastMondayMs = wBounds.mondayMs;
        }
        const wKey = wBounds.weekStart;
        const prevW = weeklyMap.get(wKey) ?? { netR: 0, count: 0 };
        weeklyMap.set(wKey, {
          netR: prevW.netR + deltaR,
          count: prevW.count + 1,
        });
      }

      const dKey = trade.date;
      const prevD = dailyMap.get(dKey) ?? { netR: 0, count: 0 };
      dailyMap.set(dKey, {
        netR: prevD.netR + deltaR,
        count: prevD.count + 1,
      });
    }

    equityPoints.push({
      index: idx + 1,
      date: trade.date,
      label: formatShortDate(trade.date),
      deltaR,
      cumulativeR: roundTo(netR, 2),
      drawdownR,
      trade,
    });
  });

  netR = roundTo(netR, 2);
  netReturnPct = roundTo(netReturnPct, 2);
  maxDrawdownR = roundTo(maxDrawdownR, 2);

  const executedRelevant = wins + partials + losses + breakevens;
  const totalTrades = ordered.length;
  const totalWinTrades = wins + winningPartials;
  const totalLossTrades = losses + losingPartials;
  const winRatePct =
    executedRelevant > 0 ? roundTo((totalWinTrades / executedRelevant) * 100, 1) : 0;
  const expectancyR = totalTrades > 0 ? roundTo(netR / totalTrades, 2) : 0;
  const avgRExcludingUf =
    executedRelevant > 0 ? roundTo(executedNetR / executedRelevant, 2) : 0;

  const grossWinRounded = roundTo(grossWinR, 2);
  const grossLossRounded = roundTo(grossLossR, 2);
  const profitFactorInfinite = grossLossR === 0 && grossWinR > 0;
  const profitFactor =
    grossLossR > 0 ? roundTo(grossWinR / grossLossR, 2) : grossWinR > 0 ? 99.9 : 0;

  const avgWinR = totalWinTrades > 0 ? roundTo(grossWinR / totalWinTrades, 2) : 0;
  const avgLossR = totalLossTrades > 0 ? roundTo(grossLossR / totalLossTrades, 2) : 0;
  const payoffRatio =
    avgLossR > 0 ? roundTo(avgWinR / avgLossR, 2) : avgWinR > 0 ? null : 0;

  // Calendar span in days and Mon-Sun calendar weeks (minimum 1 week when trades exist)
  let daysSpan = 0;
  if (ordered.length >= 2) {
    const firstDt = parseIsoDateUtc(ordered[0].date);
    const lastDt = parseIsoDateUtc(ordered[ordered.length - 1].date);
    if (firstDt && lastDt) {
      daysSpan = Math.max(1, Math.round((lastDt.getTime() - firstDt.getTime()) / 86400000));
    }
  } else if (ordered.length === 1) {
    daysSpan = 1;
  }

  const calendarWeeksCount =
    firstMondayMs !== null && lastMondayMs !== null
      ? Math.max(1, Math.round((lastMondayMs - firstMondayMs) / (7 * 86400000)) + 1)
      : totalTrades > 0
        ? 1
        : 0;
  const avgExecutedTradesPerWeek =
    calendarWeeksCount > 0 ? roundTo(executedRelevant / calendarWeeksCount, 2) : 0;
  const avgTotalTradesPerWeek =
    calendarWeeksCount > 0 ? roundTo(totalTrades / calendarWeeksCount, 2) : 0;

  // Compounded Annual Growth Rate (CAGR %) — requires >= 14 days span
  let cagrPct: number | null = null;
  if (totalTrades > 0 && daysSpan >= 14) {
    const years = daysSpan / 365.25;
    if (accountEquity <= 0) {
      cagrPct = -100;
    } else {
      const rawCagr = (Math.pow(accountEquity / 100, 1 / years) - 1) * 100;
      if (Number.isFinite(rawCagr)) {
        cagrPct = roundTo(Math.max(-100, Math.min(999.99, rawCagr)), 2);
      }
    }
  }

  // Sharpe Ratio & Sortino Ratio (Risk-Free = 0)
  const n = tradeReturns.length;
  const yearsForAnn = Math.max(daysSpan / 365.25, 1 / 12);
  const periodsPerYear = n > 0 ? Math.min(252, Math.max(12, n / yearsForAnn)) : 52;
  const meanRet = n > 0 ? tradeReturns.reduce((s, r) => s + r, 0) / n : 0;

  let sharpeRatio: number | null = totalTrades > 0 ? 0 : null;
  if (n > 1) {
    const variance =
      tradeReturns.reduce((s, r) => s + Math.pow(r - meanRet, 2), 0) / (n - 1);
    const stdDev = Math.sqrt(variance);
    if (stdDev > 0 && Number.isFinite(stdDev)) {
      sharpeRatio = roundTo((meanRet / stdDev) * Math.sqrt(periodsPerYear), 2);
    }
  }

  let sortinoRatio: number | null = totalTrades > 0 ? 0 : null;
  let sortinoInfinite = false;
  if (n > 1) {
    const downsideSq =
      tradeReturns.reduce((s, r) => s + Math.pow(Math.min(0, r), 2), 0) / n;
    const downsideDev = Math.sqrt(downsideSq);
    if (downsideDev > 0 && Number.isFinite(downsideDev)) {
      sortinoRatio = roundTo((meanRet / downsideDev) * Math.sqrt(periodsPerYear), 2);
    } else if (meanRet > 0) {
      sortinoRatio = null;
      sortinoInfinite = true;
    }
  }

  // Calmar Ratio (CAGR % / Max Drawdown %)
  let calmarRatio: number | null = null;
  if (cagrPct !== null && maxDrawdownPct > 0) {
    calmarRatio = roundTo(cagrPct / maxDrawdownPct, 2);
  }

  // Recovery Factor (Net R / Max Drawdown R)
  let recoveryFactor: number | null = totalTrades > 0 ? 0 : null;
  if (maxDrawdownR > 0) {
    recoveryFactor = roundTo(netR / maxDrawdownR, 2);
  } else if (netR > 0) {
    recoveryFactor = null;
  }

  // Estimated Risk of Ruin % (20R critical threshold)
  let riskOfRuinPct = 0;
  if (totalTrades > 0 && totalLossTrades > 0 && avgLossR > 0) {
    const activeCount = totalWinTrades + totalLossTrades;
    const p = activeCount > 0 ? totalWinTrades / activeCount : 0;
    const q = 1 - p;
    const rRatio = avgWinR / avgLossR;
    const edgePerUnit = rRatio > 0 ? p - q / rRatio : -1;
    if (edgePerUnit <= 0) {
      riskOfRuinPct = 100;
    } else {
      const u = Math.min(0.99, Math.max(0.0001, edgePerUnit));
      const rawRor = Math.pow((1 - u) / (1 + u), 20) * 100;
      riskOfRuinPct = Number.isFinite(rawRor)
        ? roundTo(Math.min(100, Math.max(0, rawRor)), 2)
        : 0;
    }
  }

  const monthlyBuckets: PeriodRPoint[] = Array.from(monthlyMap.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([period, data]) => ({
      period,
      label: period,
      netR: roundTo(data.netR, 2),
      tradesCount: data.count,
    }));

  const weeklyBuckets: PeriodRPoint[] = Array.from(weeklyMap.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([period, data]) => ({
      period,
      label: formatShortDate(period),
      netR: roundTo(data.netR, 2),
      tradesCount: data.count,
    }));

  const dailyBuckets: PeriodRPoint[] = Array.from(dailyMap.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([period, data]) => ({
      period,
      label: formatShortDate(period),
      netR: roundTo(data.netR, 2),
      tradesCount: data.count,
    }));

  return {
    totalTrades,
    executedTradesCount: executedRelevant,
    wins,
    partials,
    winningPartials,
    losingPartials,
    losses,
    breakevens,
    unfilled,
    winRatePct,
    netR,
    grossWinR: grossWinRounded,
    grossLossR: grossLossRounded,
    avgWinR,
    avgLossR,
    payoffRatio,
    bestTradeR: roundTo(bestTradeR, 2),
    worstTradeR: roundTo(worstTradeR, 2),
    maxConsecutiveWins,
    maxConsecutiveLosses,
    expectancyR,
    avgRExcludingUf,
    netReturnPct,
    profitFactor,
    profitFactorInfinite,
    maxDrawdownR,
    maxDrawdownPct: roundTo(maxDrawdownPct, 2),
    daysSpan,
    calendarWeeksCount,
    avgExecutedTradesPerWeek,
    avgTotalTradesPerWeek,
    cagrPct,
    sharpeRatio,
    sortinoRatio,
    sortinoInfinite,
    calmarRatio,
    recoveryFactor,
    riskOfRuinPct,
    monthlyBuckets,
    weeklyBuckets,
    dailyBuckets,
    equityPoints,
  };
}

export function calculateMissedStats(
  missedTrades: TradeRecord[],
): MissedStats {
  let theoreticalWins = 0;
  let avoidedLosses = 0;
  let theoreticalBE = 0;
  let theoreticalUnfilled = 0;
  let theoreticalNetR = 0;
  let missedWinR = 0;
  let avoidedLossR = 0;

  const reasonMap: Record<string, { reason: string; count: number; impactR: number }> = {};
  MISSED_REASONS.forEach((reason) => {
    reasonMap[reason] = { reason, count: 0, impactR: 0 };
  });

  missedTrades.forEach((trade) => {
    const r = Number.isFinite(trade.netR) ? trade.netR : 0;
    theoreticalNetR += r;

    if (trade.outcome === 'TP') {
      theoreticalWins += 1;
      missedWinR += r;
    } else if (trade.outcome === 'PARZIALE') {
      if (r > 0) {
        theoreticalWins += 1;
        missedWinR += r;
      } else if (r < 0) {
        avoidedLosses += 1;
        avoidedLossR += r;
      } else {
        theoreticalBE += 1;
      }
    } else if (trade.outcome === 'STOP LOSS') {
      avoidedLosses += 1;
      avoidedLossR += r;
    } else if (trade.outcome === 'UNFILLED') {
      theoreticalUnfilled += 1;
    } else {
      theoreticalBE += 1;
    }

    const reasonKey = trade.missedReason?.trim() || MISSED_REASONS[0];
    if (!reasonMap[reasonKey]) {
      reasonMap[reasonKey] = { reason: reasonKey, count: 0, impactR: 0 };
    }
    reasonMap[reasonKey].count += 1;
    reasonMap[reasonKey].impactR += r;
  });

  const totalMissed = missedTrades.length;
  const executedMissedRelevant = theoreticalWins + avoidedLosses + theoreticalBE;
  const theoreticalWinRatePct =
    executedMissedRelevant > 0
      ? roundTo((theoreticalWins / executedMissedRelevant) * 100, 1)
      : 0;

  return {
    totalMissed,
    theoreticalWins,
    avoidedLosses,
    theoreticalBE,
    theoreticalUnfilled,
    theoreticalWinRatePct,
    theoreticalNetR: roundTo(theoreticalNetR, 2),
    missedWinR: roundTo(missedWinR, 2),
    avoidedLossR: roundTo(avoidedLossR, 2),
    reasonBreakdown: Object.values(reasonMap).map((item) => ({
      ...item,
      impactR: roundTo(item.impactR, 2),
    })),
  };
}

// ------------------------- Calendar Week Utilities & Akinator Full Scan -------------------------

function parseIsoDateUtc(isoDate: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]) - 1;
  const d = Number(m[3]);
  const dt = new Date(Date.UTC(y, mo, d));
  if (Number.isNaN(dt.getTime())) return null;
  return dt;
}

function formatUtcDateIso(dt: Date): string {
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Returns Monday (weekStart) and Sunday (weekEnd) for any YYYY-MM-DD date.
 */
function getCalendarWeekBounds(isoDate: string): {
  weekStart: string;
  weekEnd: string;
  mondayMs: number;
} | null {
  const dt = parseIsoDateUtc(isoDate);
  if (!dt) return null;
  // getUTCDay(): 0=Sun, 1=Mon ... 6=Sat -> shift so Mon=0 ... Sun=6
  const dayOffset = (dt.getUTCDay() + 6) % 7;
  const monday = new Date(dt.getTime() - dayOffset * 86400000);
  const sunday = new Date(monday.getTime() + 6 * 86400000);
  return {
    weekStart: formatUtcDateIso(monday),
    weekEnd: formatUtcDateIso(sunday),
    mondayMs: monday.getTime(),
  };
}

export function getWeekMondayIso(isoDate: string): string | null {
  return getCalendarWeekBounds(isoDate)?.weekStart ?? null;
}

/**
 * Counts the number of Monday–Friday calendar weeks overlapping [startIsoDate, endIsoDate] inclusive.
 * Returns 0 safely for invalid dates, inverted spans, or pure weekend-only ranges.
 */
export function countMonFriCalendarWeeks(
  startIsoDate: string,
  endIsoDate: string,
): number {
  const startDt = parseIsoDateUtc(startIsoDate);
  const endDt = parseIsoDateUtc(endIsoDate);
  if (!startDt || !endDt) return 0;
  const startMs = startDt.getTime();
  const endMs = endDt.getTime();
  if (endMs < startMs) return 0;

  const startBounds = getCalendarWeekBounds(startIsoDate);
  const endBounds = getCalendarWeekBounds(endIsoDate);
  if (!startBounds || !endBounds) return 0;

  let count = 0;
  const weekStepMs = 7 * 86400000;
  const fridayOffsetMs = 4 * 86400000;
  for (
    let weekStartMs = startBounds.mondayMs;
    weekStartMs <= endBounds.mondayMs;
    weekStartMs += weekStepMs
  ) {
    const weekEndFriMs = weekStartMs + fridayOffsetMs;
    if (weekStartMs <= endMs && weekEndFriMs >= startMs) {
      count += 1;
    }
  }
  return count;
}

/**
 * AKINATOR — FULL SCAN BACKTEST:
 * - Reads ONLY Backtest trades (ignores Live Journaling and Missed Trades).
 * - Groups trades strictly by Monday–Friday calendar weeks.
 * - Qualifying Drawdown Week: EVERY traded asset in the Backtest closed that week with net R < -3.0 R.
 * - Scans the entire history with no upper limit to detect ALL consecutive qualifying week streaks (2, 3, 4, 5+ weeks).
 */
export function calculateAkinatorBacktestScan(backtestTrades: TradeRecord[]): AkinatorScanResult {
  const pureBacktest = backtestTrades.filter((t) => t.category === 'backtest');
  const trackedAssets = Array.from(
    new Set(pureBacktest.map((t) => t.asset.trim().toUpperCase()).filter(Boolean)),
  ).sort();

  if (pureBacktest.length === 0 || trackedAssets.length === 0) {
    return {
      totalWeeksScanned: 0,
      trackedAssets: [],
      qualifyingWeeksCount: 0,
      maxConsecutiveStreak: 0,
      latestStreakStatus: 'No Backtest Data',
      latestStreakLength: 0,
      streaks: [],
      qualifyingWeeks: [],
    };
  }

  interface Bucket {
    weekStart: string;
    weekEnd: string;
    mondayMs: number;
    assetNetR: Record<string, number>;
    totalWeekR: number;
    tradeCount: number;
  }

  const weekBuckets = new Map<string, Bucket>();

  pureBacktest.forEach((trade) => {
    const dt = parseIsoDateUtc(trade.date);
    if (!dt) return;
    const dayOffset = (dt.getUTCDay() + 6) % 7;
    if (dayOffset > 4) return; // Mon–Fri strictly

    const bounds = getCalendarWeekBounds(trade.date);
    if (!bounds) return;
    const fridayEnd = addDaysToIsoDate(bounds.weekStart, 4);

    let bucket = weekBuckets.get(bounds.weekStart);
    if (!bucket) {
      bucket = {
        weekStart: bounds.weekStart,
        weekEnd: fridayEnd,
        mondayMs: bounds.mondayMs,
        assetNetR: {},
        totalWeekR: 0,
        tradeCount: 0,
      };
      weekBuckets.set(bounds.weekStart, bucket);
    }

    const asset = trade.asset.trim().toUpperCase();
    const r = Number.isFinite(trade.netR) ? trade.netR : 0;
    bucket.assetNetR[asset] = (bucket.assetNetR[asset] ?? 0) + r;
    bucket.totalWeekR += r;
    bucket.tradeCount += 1;
  });

  const sortedWeeks = Array.from(weekBuckets.values()).sort(
    (a, b) => a.mondayMs - b.mondayMs,
  );

  const weeklySummaries: WeeklyAssetSummary[] = sortedWeeks.map((b) => {
    const fullAssetMap: Record<string, number> = {};
    let allAssetsBelow = true;
    let worstAssetR = 0;

    trackedAssets.forEach((asset, i) => {
      const val = roundTo(b.assetNetR[asset] ?? 0, 2);
      fullAssetMap[asset] = val;
      if (!(val < -3.0)) {
        allAssetsBelow = false;
      }
      if (i === 0 || val < worstAssetR) {
        worstAssetR = val;
      }
    });

    return {
      weekKey: b.weekStart,
      weekStart: b.weekStart,
      weekEnd: b.weekEnd,
      assetNetR: fullAssetMap,
      allAssetsBelowThreshold: allAssetsBelow,
      worstAssetR,
      totalWeekR: roundTo(b.totalWeekR, 2),
      tradeCount: b.tradeCount,
    };
  });

  const qualifyingWeeks = weeklySummaries.filter((w) => w.allAssetsBelowThreshold);

  // Detect ALL consecutive qualifying week streaks (2+ weeks, unlimited upper length)
  const streaks: AkinatorStreak[] = [];
  let currentRun: WeeklyAssetSummary[] = [];

  const flushRun = () => {
    if (currentRun.length >= 2) {
      streaks.push({
        id: `streak_${currentRun[0].weekStart}_${currentRun.length}`,
        length: currentRun.length,
        startDate: currentRun[0].weekStart,
        endDate: currentRun[currentRun.length - 1].weekEnd,
        weeks: [...currentRun],
      });
    }
    currentRun = [];
  };

  weeklySummaries.forEach((week) => {
    if (!week.allAssetsBelowThreshold) {
      flushRun();
      return;
    }

    if (currentRun.length === 0) {
      currentRun.push(week);
      return;
    }

    const prev = currentRun[currentRun.length - 1];
    const prevMs = parseIsoDateUtc(prev.weekStart)?.getTime() ?? 0;
    const currMs = parseIsoDateUtc(week.weekStart)?.getTime() ?? 0;
    const diffDays = Math.round((currMs - prevMs) / 86400000);

    if (diffDays === 7) {
      currentRun.push(week);
    } else {
      flushRun();
      currentRun.push(week);
    }
  });
  flushRun();

  const maxConsecutiveStreak = streaks.reduce(
    (max, s) => Math.max(max, s.length),
    0,
  );

  // Determine Latest Streak Status from the chronological end of Backtest history
  let trailingQualifyingCount = 0;
  for (let i = weeklySummaries.length - 1; i >= 0; i--) {
    const w = weeklySummaries[i];
    if (!w.allAssetsBelowThreshold) break;
    if (i === weeklySummaries.length - 1) {
      trailingQualifyingCount = 1;
    } else {
      const next = weeklySummaries[i + 1];
      const currMs = parseIsoDateUtc(w.weekStart)?.getTime() ?? 0;
      const nextMs = parseIsoDateUtc(next.weekStart)?.getTime() ?? 0;
      if (Math.round((nextMs - currMs) / 86400000) === 7) {
        trailingQualifyingCount += 1;
      } else {
        break;
      }
    }
  }

  let latestStreakStatus = 'Nessuna Serie Attiva';
  if (trailingQualifyingCount >= 2) {
    latestStreakStatus = `Attiva (${trailingQualifyingCount} Settimane Consecutive)`;
  } else if (trailingQualifyingCount === 1) {
    latestStreakStatus = 'Attenzione (1 Settimana Qualificante)';
  } else if (streaks.length > 0) {
    const last = streaks[streaks.length - 1];
    latestStreakStatus = `Ultima: ${last.length} Settimane (${formatDisplayDate(last.startDate)} → ${formatDisplayDate(last.endDate)})`;
  }

  return {
    totalWeeksScanned: weeklySummaries.length,
    trackedAssets,
    qualifyingWeeksCount: qualifyingWeeks.length,
    maxConsecutiveStreak,
    latestStreakStatus,
    latestStreakLength: trailingQualifyingCount,
    streaks,
    qualifyingWeeks,
  };
}

// ------------------------- Monthly Persistence, Ranking & Prop Key Follow-Through -------------------------

function shiftMonthKey(monthKey: string, deltaMonths: number): string {
  const m = /^(\d{4})-(\d{2})$/.exec(monthKey);
  if (!m) return monthKey;
  const year = Number(m[1]);
  const monthIdx = Number(m[2]) - 1;
  const dt = new Date(Date.UTC(year, monthIdx + deltaMonths, 1));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function formatMonthShortLabel(monthKey: string, lang: Language): string {
  const m = /^(\d{4})-(\d{2})$/.exec(monthKey);
  if (!m) return monthKey;
  const idx = Number(m[2]) - 1;
  const yy = m[1].slice(2);
  const monthsIt = ['Gen', 'Feb', 'Mar', 'Apr', 'Mag', 'Giu', 'Lug', 'Ago', 'Set', 'Ott', 'Nov', 'Dic'];
  const monthsEn = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const monthsEs = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
  const names = lang === 'en' ? monthsEn : lang === 'es' ? monthsEs : monthsIt;
  return `${names[idx] ?? m[2]} ${yy}`;
}

interface InternalMonthAgg {
  netR: number;
  tradeCount: number;
  executedCount: number;
  wins: number;
}

function computeContinuationStats(
  monthMap: Map<string, InternalMonthAgg>,
): ContinuationRateStats {
  const keys = Array.from(monthMap.keys())
    .filter((k) => (monthMap.get(k)?.tradeCount ?? 0) > 0)
    .sort();

  let positiveOpportunities = 0;
  let positiveContinuations = 0;
  let negativeOpportunities = 0;
  let negativeContinuations = 0;

  keys.forEach((key) => {
    const curr = monthMap.get(key);
    const nextKey = shiftMonthKey(key, 1);
    const next = monthMap.get(nextKey);
    if (!curr || !next || curr.tradeCount === 0 || next.tradeCount === 0) return;

    const currR = roundTo(curr.netR, 2);
    const nextR = roundTo(next.netR, 2);

    if (currR > 0) {
      positiveOpportunities += 1;
      if (nextR > 0) positiveContinuations += 1;
    } else if (currR < 0) {
      negativeOpportunities += 1;
      if (nextR < 0) negativeContinuations += 1;
    }
  });

  return {
    positiveOpportunities,
    positiveContinuations,
    positiveRatePct:
      positiveOpportunities > 0
        ? roundTo((positiveContinuations / positiveOpportunities) * 100, 1)
        : null,
    negativeOpportunities,
    negativeContinuations,
    negativeRatePct:
      negativeOpportunities > 0
        ? roundTo((negativeContinuations / negativeOpportunities) * 100, 1)
        : null,
  };
}

/**
 * Computes monthly continuation rates (+→+ and −→−) for an arbitrary trade list
 * using the exact same logic as Akinator's per-asset computeContinuationStats.
 */
export function calculateContinuationStatsFromTrades(
  trades: TradeRecord[],
): ContinuationRateStats {
  const monthMap = new Map<string, InternalMonthAgg>();
  trades.forEach((tr) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(tr.date)) return;
    const mk = tr.date.slice(0, 7);
    const r = Number.isFinite(tr.netR) ? tr.netR : 0;
    const prev = monthMap.get(mk) ?? {
      netR: 0,
      tradeCount: 0,
      executedCount: 0,
      wins: 0,
    };
    const isExecuted = tr.outcome !== 'UNFILLED';
    const isWin = tr.outcome === 'TP' || (tr.outcome === 'PARZIALE' && r > 0);
    monthMap.set(mk, {
      netR: prev.netR + r,
      tradeCount: prev.tradeCount + 1,
      executedCount: prev.executedCount + (isExecuted ? 1 : 0),
      wins: prev.wins + (isWin ? 1 : 0),
    });
  });
  return computeContinuationStats(monthMap);
}

function computeRegimeAtTrigger(
  monthMap: Map<string, InternalMonthAgg>,
  triggerMonthKey: string,
): { regime: PersistenceRegime; priorMonthR: number | null } {
  const prev1Key = shiftMonthKey(triggerMonthKey, -1);
  const prev2Key = shiftMonthKey(triggerMonthKey, -2);
  const prev1 = monthMap.get(prev1Key);
  const prev2 = monthMap.get(prev2Key);

  if (!prev1 || prev1.tradeCount === 0) {
    return { regime: 'neutral', priorMonthR: null };
  }
  const p1R = roundTo(prev1.netR, 2);
  const hasP2 = Boolean(prev2 && prev2.tradeCount > 0);
  const p2R = hasP2 && prev2 ? roundTo(prev2.netR, 2) : null;

  if (p1R > 0 && (p2R === null || p2R >= 0)) {
    return { regime: 'positive', priorMonthR: p1R };
  }
  if (p1R < 0 && (p2R === null || p2R <= 0)) {
    return { regime: 'negative', priorMonthR: p1R };
  }
  return { regime: 'neutral', priorMonthR: p1R };
}

export function summarizeFollowThrough(
  triggers: AssetPropKeyTrigger[],
): AkinatorRegimeFollowThroughSummary {
  const observed = triggers.filter((t) => t.followThroughWeeksObserved > 0);
  const week1Vals = observed
    .map((t) => t.followThroughWeeks[0]?.netR)
    .filter((v): v is number => v !== null && v !== undefined && Number.isFinite(v));

  const avgWeek1R =
    week1Vals.length > 0
      ? roundTo(week1Vals.reduce((s, v) => s + v, 0) / week1Vals.length, 2)
      : null;

  const avgTotal4WR =
    observed.length > 0
      ? roundTo(
          observed.reduce((s, t) => s + t.followThroughTotalR, 0) / observed.length,
          2,
        )
      : null;

  const posCount = observed.filter((t) => t.followThroughTotalR > 0).length;
  const positiveFollowThroughPct =
    observed.length > 0 ? roundTo((posCount / observed.length) * 100, 1) : null;

  return {
    triggerCount: triggers.length,
    observedTriggerCount: observed.length,
    avgWeek1R,
    avgTotal4WR,
    positiveFollowThroughPct,
  };
}

function computeAssetMaxDrawdownR(trades: TradeRecord[]): number {
  const ordered = sortTradesChronologically(trades);
  let cumR = 0;
  let peakR = 0;
  let maxDd = 0;
  ordered.forEach((tr) => {
    const r = Number.isFinite(tr.netR) ? tr.netR : 0;
    cumR += r;
    if (cumR > peakR) peakR = cumR;
    const dd = peakR - cumR;
    if (dd > maxDd) maxDd = dd;
  });
  return roundTo(maxDd, 2);
}

/**
 * Full Backtest-Only Akinator Analytics Engine:
 * - Strictly excludes all Live / Journal Reale and Missed trades.
 * - Scans ALL Backtest assets (both Titolari and Panchina).
 * - Supports dynamic rolling 1M and 3M windows anchored to referenceDateIso (defaults to todayIsoDate()).
 * - Computes monthly performance persistence, empirical continuation rates, opportunity/avoid flags,
 *   best-to-worst asset ranking, and strict Mon–Fri 2-week < -3R Prop Key Method triggers + W+1..W+4 follow-through.
 */
export function calculateAkinatorFullAnalytics(
  backtestTrades: TradeRecord[],
  titolariAssetSet: Set<string>,
  timeframe: AkinatorTimeframe,
  lang: Language = 'it',
  referenceDateIso: string = todayIsoDate(),
): AkinatorFullAnalytics {
  const pureBacktest = backtestTrades.filter((tr) => tr.category === 'backtest');
  const referenceMonthKey = /^\d{4}-\d{2}-\d{2}$/.test(referenceDateIso)
    ? referenceDateIso.slice(0, 7)
    : todayIsoDate().slice(0, 7);

  const windowMonthKeys =
    timeframe === '1M'
      ? [referenceMonthKey]
      : [
          shiftMonthKey(referenceMonthKey, -2),
          shiftMonthKey(referenceMonthKey, -1),
          referenceMonthKey,
        ];
  const windowMonthSet = new Set(windowMonthKeys);
  const windowMonthLabels = windowMonthKeys.map((mk) =>
    formatMonthShortLabel(mk, lang),
  );
  const priorWindowMonthKey = shiftMonthKey(windowMonthKeys[0], -1);

  const allBacktestAssets = Array.from(
    new Set(
      pureBacktest.map((tr) => tr.asset.trim().toUpperCase()).filter(Boolean),
    ),
  ).sort();

  const portfolioScan = calculateAkinatorBacktestScan(pureBacktest);

  if (pureBacktest.length === 0 || allBacktestAssets.length === 0) {
    const emptySummary = summarizeFollowThrough([]);
    return {
      timeframe,
      referenceDate: referenceDateIso,
      referenceMonthKey,
      windowMonthKeys,
      windowMonthLabels,
      allBacktestAssets: [],
      titolariCount: 0,
      panchinaCount: 0,
      rankings: [],
      positiveCount: 0,
      negativeCount: 0,
      neutralCount: 0,
      promotionCandidates: [],
      benchCandidates: [],
      globalContinuationStats: {
        positiveOpportunities: 0,
        positiveContinuations: 0,
        positiveRatePct: null,
        negativeOpportunities: 0,
        negativeContinuations: 0,
        negativeRatePct: null,
      },
      triggersInWindow: [],
      triggersAllHistory: [],
      followThroughByRegime: {
        positive: emptySummary,
        negative: emptySummary,
        neutral: emptySummary,
        all: emptySummary,
      },
      portfolioScan,
    };
  }

  // Group trades by asset
  const tradesByAsset = new Map<string, TradeRecord[]>();
  const monthMapByAsset = new Map<string, Map<string, InternalMonthAgg>>();
  const weekMapByAsset = new Map<
    string,
    Map<string, { weekStart: string; weekEnd: string; mondayMs: number; netR: number; tradeCount: number }>
  >();

  let maxRecordedMondayMs = -Infinity;

  pureBacktest.forEach((tr) => {
    const asset = tr.asset.trim().toUpperCase();
    if (!asset) return;
    const r = Number.isFinite(tr.netR) ? tr.netR : 0;

    let list = tradesByAsset.get(asset);
    if (!list) {
      list = [];
      tradesByAsset.set(asset, list);
    }
    list.push(tr);

    if (/^\d{4}-\d{2}-\d{2}$/.test(tr.date)) {
      const mKey = tr.date.slice(0, 7);
      let mMap = monthMapByAsset.get(asset);
      if (!mMap) {
        mMap = new Map();
        monthMapByAsset.set(asset, mMap);
      }
      const prevM = mMap.get(mKey) ?? {
        netR: 0,
        tradeCount: 0,
        executedCount: 0,
        wins: 0,
      };
      const isExecuted = tr.outcome !== 'UNFILLED';
      const isWin =
        tr.outcome === 'TP' || (tr.outcome === 'PARZIALE' && r > 0);
      mMap.set(mKey, {
        netR: prevM.netR + r,
        tradeCount: prevM.tradeCount + 1,
        executedCount: prevM.executedCount + (isExecuted ? 1 : 0),
        wins: prevM.wins + (isWin ? 1 : 0),
      });

      // Strict Mon–Fri week grouping for Prop Key Method triggers
      const dt = parseIsoDateUtc(tr.date);
      if (dt) {
        const dayOffset = (dt.getUTCDay() + 6) % 7;
        if (dayOffset <= 4) {
          const bounds = getCalendarWeekBounds(tr.date);
          if (bounds) {
            if (bounds.mondayMs > maxRecordedMondayMs) {
              maxRecordedMondayMs = bounds.mondayMs;
            }
            let wMap = weekMapByAsset.get(asset);
            if (!wMap) {
              wMap = new Map();
              weekMapByAsset.set(asset, wMap);
            }
            const prevW = wMap.get(bounds.weekStart) ?? {
              weekStart: bounds.weekStart,
              weekEnd: addDaysToIsoDate(bounds.weekStart, 4),
              mondayMs: bounds.mondayMs,
              netR: 0,
              tradeCount: 0,
            };
            wMap.set(bounds.weekStart, {
              ...prevW,
              netR: prevW.netR + r,
              tradeCount: prevW.tradeCount + 1,
            });
          }
        }
      }
    }
  });

  // Compute all per-asset Prop Key triggers (2 consecutive Mon–Fri weeks each strictly < -3.0 R)
  const triggersAllHistory: AssetPropKeyTrigger[] = [];
  const triggerCountAllByAsset = new Map<string, number>();
  const triggerCountWindowByAsset = new Map<string, number>();

  allBacktestAssets.forEach((asset) => {
    const isTitolare = titolariAssetSet.has(asset);
    const wMap = weekMapByAsset.get(asset);
    const mMap = monthMapByAsset.get(asset) ?? new Map<string, InternalMonthAgg>();
    if (!wMap || wMap.size === 0) return;

    const sortedWeeks = Array.from(wMap.values())
      .map((w) => ({ ...w, netR: roundTo(w.netR, 2) }))
      .sort((a, b) => a.mondayMs - b.mondayMs);

    for (let i = 1; i < sortedWeeks.length; i++) {
      const prev = sortedWeeks[i - 1];
      const curr = sortedWeeks[i];
      const diffDays = Math.round((curr.mondayMs - prev.mondayMs) / 86400000);
      if (diffDays === 7 && prev.netR < -3.0 && curr.netR < -3.0) {
        const triggerMonthKey = curr.weekStart.slice(0, 7);
        const { regime, priorMonthR } = computeRegimeAtTrigger(mMap, triggerMonthKey);

        const followThroughWeeks: PropKeyFollowThroughWeek[] = [];
        let followThroughTotalR = 0;
        let followThroughWeeksObserved = 0;

        for (let offset = 1; offset <= 4; offset++) {
          const fStart = addDaysToIsoDate(curr.weekStart, offset * 7);
          const fEnd = addDaysToIsoDate(fStart, 4);
          const fMs = parseIsoDateUtc(fStart)?.getTime() ?? Infinity;
          if (fMs <= maxRecordedMondayMs) {
            const fBucket = wMap.get(fStart);
            const fNetR = fBucket ? roundTo(fBucket.netR, 2) : 0;
            followThroughWeeks.push({
              offset,
              weekStart: fStart,
              weekEnd: fEnd,
              netR: fNetR,
              tradeCount: fBucket?.tradeCount ?? 0,
            });
            followThroughTotalR += fNetR;
            followThroughWeeksObserved += 1;
          } else {
            followThroughWeeks.push({
              offset,
              weekStart: fStart,
              weekEnd: fEnd,
              netR: null,
              tradeCount: 0,
            });
          }
        }

        const trigger: AssetPropKeyTrigger = {
          id: `pk_${asset}_${prev.weekStart}_${curr.weekStart}`,
          asset,
          isTitolare,
          week1Start: prev.weekStart,
          week1End: prev.weekEnd,
          week1NetR: prev.netR,
          week2Start: curr.weekStart,
          week2End: curr.weekEnd,
          week2NetR: curr.netR,
          combinedTriggerR: roundTo(prev.netR + curr.netR, 2),
          monthKeyAtTrigger: triggerMonthKey,
          regimeAtTrigger: regime,
          priorMonthRAtTrigger: priorMonthR,
          followThroughWeeks,
          followThroughTotalR: roundTo(followThroughTotalR, 2),
          followThroughWeeksObserved,
        };
        triggersAllHistory.push(trigger);
        triggerCountAllByAsset.set(
          asset,
          (triggerCountAllByAsset.get(asset) ?? 0) + 1,
        );
        if (windowMonthSet.has(triggerMonthKey) || windowMonthSet.has(curr.weekEnd.slice(0, 7))) {
          triggerCountWindowByAsset.set(
            asset,
            (triggerCountWindowByAsset.get(asset) ?? 0) + 1,
          );
        }
      }
    }
  });

  triggersAllHistory.sort((a, b) => b.week2Start.localeCompare(a.week2Start));
  const triggersInWindow = triggersAllHistory.filter(
    (tr) =>
      windowMonthSet.has(tr.monthKeyAtTrigger) ||
      windowMonthSet.has(tr.week2End.slice(0, 7)),
  );

  // Build global continuation stats across all assets
  let globalPosOpp = 0;
  let globalPosCont = 0;
  let globalNegOpp = 0;
  let globalNegCont = 0;

  // Build per-asset ranking rows
  const unsortedRows: Omit<AkinatorAssetRankingRow, 'rank'>[] = allBacktestAssets.map(
    (asset) => {
      const isTitolare = titolariAssetSet.has(asset);
      const assetTrades = tradesByAsset.get(asset) ?? [];
      const mMap = monthMapByAsset.get(asset) ?? new Map<string, InternalMonthAgg>();
      const continuationStats = computeContinuationStats(mMap);

      globalPosOpp += continuationStats.positiveOpportunities;
      globalPosCont += continuationStats.positiveContinuations;
      globalNegOpp += continuationStats.negativeOpportunities;
      globalNegCont += continuationStats.negativeContinuations;

      const allHistoryNetR = roundTo(
        assetTrades.reduce((s, tr) => s + (Number.isFinite(tr.netR) ? tr.netR : 0), 0),
        2,
      );

      const monthlyBreakdown: AssetMonthBucket[] = windowMonthKeys.map((mk) => {
        const agg = mMap.get(mk);
        const netR = roundTo(agg?.netR ?? 0, 2);
        const tradeCount = agg?.tradeCount ?? 0;
        const executedCount = agg?.executedCount ?? 0;
        const wins = agg?.wins ?? 0;
        return {
          monthKey: mk,
          label: formatMonthShortLabel(mk, lang),
          netR,
          tradeCount,
          executedCount,
          wins,
          winRatePct: executedCount > 0 ? roundTo((wins / executedCount) * 100, 1) : 0,
        };
      });

      const windowTrades = assetTrades.filter(
        (tr) => /^\d{4}-\d{2}-\d{2}$/.test(tr.date) && windowMonthSet.has(tr.date.slice(0, 7)),
      );
      const windowNetR = roundTo(
        monthlyBreakdown.reduce((s, b) => s + b.netR, 0),
        2,
      );
      const tradeCount = windowTrades.length;
      const executedCount = windowTrades.filter((t) => t.outcome !== 'UNFILLED').length;
      const wins = windowTrades.filter(
        (t) => t.outcome === 'TP' || (t.outcome === 'PARZIALE' && t.netR > 0),
      ).length;
      const winRatePct = executedCount > 0 ? roundTo((wins / executedCount) * 100, 1) : 0;
      const maxDrawdownR = computeAssetMaxDrawdownR(windowTrades);

      const priorAgg = mMap.get(priorWindowMonthKey);
      const priorMonthR =
        priorAgg && priorAgg.tradeCount > 0 ? roundTo(priorAgg.netR, 2) : null;

      // Cross-window monthly persistence evaluation anchored strictly to M, M-1, M-2
      // from underlying Backtest history so badges stay 100% identical in 1M and 3M modes.
      const m0Key = referenceMonthKey;
      const m1Key = shiftMonthKey(referenceMonthKey, -1);
      const m2Key = shiftMonthKey(referenceMonthKey, -2);
      const m0Agg = mMap.get(m0Key);
      const m1Agg = mMap.get(m1Key);
      const m2Agg = mMap.get(m2Key);

      const m0HasTrades = (m0Agg?.tradeCount ?? 0) > 0;
      const m1HasTrades = (m1Agg?.tradeCount ?? 0) > 0;
      const m2HasTrades = (m2Agg?.tradeCount ?? 0) > 0;

      const currentMonthNetR = m0HasTrades ? roundTo(m0Agg!.netR, 2) : null;
      const prevMonthNetR = m1HasTrades ? roundTo(m1Agg!.netR, 2) : null;
      const m2MonthNetR = m2HasTrades ? roundTo(m2Agg!.netR, 2) : 0;

      const rolling3MNetR = roundTo(
        (currentMonthNetR ?? 0) + (prevMonthNetR ?? 0) + m2MonthNetR,
        2,
      );

      // Count trailing consecutive calendar months ending at M with tradeCount > 0 and netR < 0
      let consecutiveRedMonths = 0;
      for (let offset = 0; offset < 120; offset++) {
        const key = shiftMonthKey(m0Key, -offset);
        const agg = mMap.get(key);
        if (!agg || agg.tradeCount === 0 || agg.netR >= 0) break;
        consecutiveRedMonths += 1;
      }

      // Single negative month is a physiological drawdown (1/2 months), NEVER a bench/avoid signal.
      const isPhysiologicalDrawdown1Of2 =
        m0HasTrades && currentMonthNetR !== null && currentMonthNetR < 0 && consecutiveRedMonths === 1;

      let regime: PersistenceRegime = 'neutral';
      if (consecutiveRedMonths >= 2) {
        // Strictly require 2 consecutive negative calendar months (M-1 < 0 AND M < 0)
        regime = 'negative';
      } else if (
        m0HasTrades &&
        currentMonthNetR !== null &&
        currentMonthNetR > 0 &&
        ((m1HasTrades && prevMonthNetR !== null && prevMonthNetR > 0) || rolling3MNetR > 0)
      ) {
        regime = 'positive';
      } else {
        regime = 'neutral';
      }

      return {
        asset,
        isTitolare,
        windowNetR,
        tradeCount,
        executedCount,
        winRatePct,
        maxDrawdownR,
        monthlyBreakdown,
        priorMonthR,
        priorMonthKey: priorWindowMonthKey,
        currentMonthNetR,
        prevMonthNetR,
        rolling3MNetR,
        consecutiveRedMonths,
        isPhysiologicalDrawdown1Of2,
        regime,
        promotionCandidate: !isTitolare && regime === 'positive',
        benchCandidate: isTitolare && regime === 'negative',
        continuationStats,
        triggersInWindow: triggerCountWindowByAsset.get(asset) ?? 0,
        triggersAllHistory: triggerCountAllByAsset.get(asset) ?? 0,
        allHistoryNetR,
      };
    },
  );

  // Rank best to worst within the selected 1M / 3M window
  unsortedRows.sort((a, b) => {
    if (b.windowNetR !== a.windowNetR) return b.windowNetR - a.windowNetR;
    if (b.winRatePct !== a.winRatePct) return b.winRatePct - a.winRatePct;
    if (b.tradeCount !== a.tradeCount) return b.tradeCount - a.tradeCount;
    return a.asset.localeCompare(b.asset);
  });

  const rankings: AkinatorAssetRankingRow[] = unsortedRows.map((row, idx) => ({
    ...row,
    rank: idx + 1,
  }));

  const positiveCount = rankings.filter((r) => r.regime === 'positive').length;
  const negativeCount = rankings.filter((r) => r.regime === 'negative').length;
  const neutralCount = rankings.filter((r) => r.regime === 'neutral').length;
  const promotionCandidates = rankings
    .filter((r) => r.promotionCandidate)
    .map((r) => r.asset);
  const benchCandidates = rankings
    .filter((r) => r.benchCandidate)
    .map((r) => r.asset);

  const globalContinuationStats: ContinuationRateStats = {
    positiveOpportunities: globalPosOpp,
    positiveContinuations: globalPosCont,
    positiveRatePct:
      globalPosOpp > 0 ? roundTo((globalPosCont / globalPosOpp) * 100, 1) : null,
    negativeOpportunities: globalNegOpp,
    negativeContinuations: globalNegCont,
    negativeRatePct:
      globalNegOpp > 0 ? roundTo((globalNegCont / globalNegOpp) * 100, 1) : null,
  };

  const followThroughByRegime = {
    positive: summarizeFollowThrough(
      triggersAllHistory.filter((t) => t.regimeAtTrigger === 'positive'),
    ),
    negative: summarizeFollowThrough(
      triggersAllHistory.filter((t) => t.regimeAtTrigger === 'negative'),
    ),
    neutral: summarizeFollowThrough(
      triggersAllHistory.filter((t) => t.regimeAtTrigger === 'neutral'),
    ),
    all: summarizeFollowThrough(triggersAllHistory),
  };

  const titolariCount = rankings.filter((r) => r.isTitolare).length;
  const panchinaCount = rankings.length - titolariCount;

  return {
    timeframe,
    referenceDate: referenceDateIso,
    referenceMonthKey,
    windowMonthKeys,
    windowMonthLabels,
    allBacktestAssets,
    titolariCount,
    panchinaCount,
    rankings,
    positiveCount,
    negativeCount,
    neutralCount,
    promotionCandidates,
    benchCandidates,
    globalContinuationStats,
    triggersInWindow,
    triggersAllHistory,
    followThroughByRegime,
    portfolioScan,
  };
}

export interface WeekNetRSummary {
  weekStart: string;
  weekEnd: string;
  netR: number;
  tradeCount: number;
  trades: TradeRecord[];
}

export interface WeekComparisonPair {
  weekStart: string;
  weekEnd: string;
  backtest: WeekNetRSummary;
  live: WeekNetRSummary;
  deltaR: number; // live.netR - backtest.netR
}

export interface PropKeyStreakInfo {
  startDate: string;
  endDate: string;
  week1Start: string;
  week1End: string;
  week2Start: string;
  week2End: string;
  totalR: number;
  weeksAgo: number;
  followThroughR: number | null;
  followThroughWeeksObserved: number;
}

export interface PropKeyMethodResult {
  status: 'ACTIVE' | 'WAITING';
  latestTwoWeekStreak: PropKeyStreakInfo | null;
  btTrackedAssetsCount: number;
  perAssetTriggerCount: number;
  latestAssetTrigger: {
    asset: string;
    week1Start: string;
    week2Start: string;
    week2End: string;
    combinedR: number;
    followThroughR: number | null;
    regimeAtTrigger: PersistenceRegime;
  } | null;
  avgFollowThrough4WR: number | null;
}

export interface LastWeeksLastKeyResult {
  currentWeek: WeekComparisonPair | null;
  w1: WeekComparisonPair | null;
  w2: WeekComparisonPair | null;
  weeksByOffset: (WeekComparisonPair | null)[];
  propKeyMethod: PropKeyMethodResult;
}

function addDaysToIsoDate(isoDate: string, days: number): string {
  const dt = parseIsoDateUtc(isoDate);
  if (!dt) return isoDate;
  return formatUtcDateIso(new Date(dt.getTime() + days * 86400000));
}

function buildWeeklyMap(trades: TradeRecord[]): {
  weekMap: Map<
    string,
    {
      weekStart: string;
      weekEnd: string;
      mondayMs: number;
      netR: number;
      tradeCount: number;
      assetNetR: Record<string, number>;
      trades: TradeRecord[];
    }
  >;
  trackedAssets: string[];
} {
  const weekMap = new Map<
    string,
    {
      weekStart: string;
      weekEnd: string;
      mondayMs: number;
      netR: number;
      tradeCount: number;
      assetNetR: Record<string, number>;
      trades: TradeRecord[];
    }
  >();
  const assetSet = new Set<string>();

  sortTradesChronologically(trades).forEach((tr) => {
    const dt = parseIsoDateUtc(tr.date);
    if (!dt) return;
    const dayOffset = (dt.getUTCDay() + 6) % 7;
    if (dayOffset > 4) return;

    const bounds = getCalendarWeekBounds(tr.date);
    if (!bounds) return;
    const weekEnd = addDaysToIsoDate(bounds.weekStart, 4);
    const asset = tr.asset.trim().toUpperCase();
    if (asset) assetSet.add(asset);

    let bucket = weekMap.get(bounds.weekStart);
    if (!bucket) {
      bucket = {
        weekStart: bounds.weekStart,
        weekEnd,
        mondayMs: bounds.mondayMs,
        netR: 0,
        tradeCount: 0,
        assetNetR: {},
        trades: [],
      };
      weekMap.set(bounds.weekStart, bucket);
    }

    const r = Number.isFinite(tr.netR) ? tr.netR : 0;
    bucket.netR += r;
    bucket.tradeCount += 1;
    bucket.trades.push(tr);
    if (asset) {
      bucket.assetNetR[asset] = (bucket.assetNetR[asset] ?? 0) + r;
    }
  });

  weekMap.forEach((bucket) => {
    bucket.netR = roundTo(bucket.netR, 2);
    Object.keys(bucket.assetNetR).forEach((asset) => {
      bucket.assetNetR[asset] = roundTo(bucket.assetNetR[asset], 2);
    });
  });

  return {
    weekMap,
    trackedAssets: Array.from(assetSet).sort(),
  };
}

function computePropKeyMethod(
  btWeekMap: Map<
    string,
    {
      weekStart: string;
      weekEnd: string;
      mondayMs: number;
      netR: number;
      tradeCount: number;
      assetNetR: Record<string, number>;
      trades: TradeRecord[];
    }
  >,
  pureBacktest: TradeRecord[],
  trackedAssets: string[],
  w1Start: string | null,
  w2Start: string | null,
): PropKeyMethodResult {
  if (trackedAssets.length === 0 || btWeekMap.size === 0) {
    return {
      status: 'WAITING',
      latestTwoWeekStreak: null,
      btTrackedAssetsCount: trackedAssets.length,
      perAssetTriggerCount: 0,
      latestAssetTrigger: null,
      avgFollowThrough4WR: null,
    };
  }

  const sortedAsc = Array.from(btWeekMap.values()).sort(
    (a, b) => a.mondayMs - b.mondayMs,
  );
  const maxMondayMs = sortedAsc[sortedAsc.length - 1].mondayMs;

  // Strict < -3.0 R threshold across ALL Backtest assets
  const qualifyingWeeks = sortedAsc.filter((wk) =>
    trackedAssets.every((asset) => roundTo(wk.assetNetR[asset] ?? 0, 2) < -3.0),
  );
  const qualifyingSet = new Set(qualifyingWeeks.map((w) => w.weekStart));

  const w1Bounds = w1Start ? getCalendarWeekBounds(w1Start) : null;
  const w1MondayMs = w1Bounds?.mondayMs ?? maxMondayMs;

  let latestPair: {
    first: (typeof sortedAsc)[number];
    second: (typeof sortedAsc)[number];
  } | null = null;

  for (let i = 1; i < qualifyingWeeks.length; i++) {
    const prev = qualifyingWeeks[i - 1];
    const curr = qualifyingWeeks[i];
    const diffDays = Math.round((curr.mondayMs - prev.mondayMs) / 86400000);
    if (diffDays === 7) {
      latestPair = { first: prev, second: curr };
    }
  }

  const isTriggeredOnW1W2 = Boolean(
    w1Start && w2Start && qualifyingSet.has(w1Start) && qualifyingSet.has(w2Start),
  );

  // Follow-through (W+1..W+4) for the latest portfolio-wide streak
  let streakFollowThroughR: number | null = null;
  let streakFollowThroughObserved = 0;
  if (latestPair) {
    let sumR = 0;
    for (let offset = 1; offset <= 4; offset++) {
      const fStart = addDaysToIsoDate(latestPair.second.weekStart, offset * 7);
      const fMs = parseIsoDateUtc(fStart)?.getTime() ?? Infinity;
      if (fMs <= maxMondayMs) {
        sumR += btWeekMap.get(fStart)?.netR ?? 0;
        streakFollowThroughObserved += 1;
      }
    }
    streakFollowThroughR =
      streakFollowThroughObserved > 0 ? roundTo(sumR, 2) : null;
  }

  const latestTwoWeekStreak: PropKeyStreakInfo | null = latestPair
    ? {
        startDate: latestPair.first.weekStart,
        endDate: latestPair.second.weekEnd,
        week1Start: latestPair.first.weekStart,
        week1End: latestPair.first.weekEnd,
        week2Start: latestPair.second.weekStart,
        week2End: latestPair.second.weekEnd,
        totalR: roundTo(latestPair.first.netR + latestPair.second.netR, 2),
        weeksAgo: Math.max(
          0,
          Math.round((w1MondayMs - latestPair.second.mondayMs) / (7 * 86400000)),
        ),
        followThroughR: streakFollowThroughR,
        followThroughWeeksObserved: streakFollowThroughObserved,
      }
    : null;

  // Compute per-asset Prop Key trigger summary across ALL Backtest assets
  const fullAnalytics = calculateAkinatorFullAnalytics(
    pureBacktest,
    new Set(trackedAssets),
    '3M',
  );
  const latestTrigger = fullAnalytics.triggersAllHistory[0] ?? null;

  return {
    status: isTriggeredOnW1W2 ? 'ACTIVE' : 'WAITING',
    latestTwoWeekStreak,
    btTrackedAssetsCount: trackedAssets.length,
    perAssetTriggerCount: fullAnalytics.triggersAllHistory.length,
    latestAssetTrigger: latestTrigger
      ? {
          asset: latestTrigger.asset,
          week1Start: latestTrigger.week1Start,
          week2Start: latestTrigger.week2Start,
          week2End: latestTrigger.week2End,
          combinedR: latestTrigger.combinedTriggerR,
          followThroughR:
            latestTrigger.followThroughWeeksObserved > 0
              ? latestTrigger.followThroughTotalR
              : null,
          regimeAtTrigger: latestTrigger.regimeAtTrigger,
        }
      : null,
    avgFollowThrough4WR: fullAnalytics.followThroughByRegime.all.avgTotal4WR,
  };
}

export function calculateLastWeeksAndLastKey(
  backtestTrades: TradeRecord[],
  liveTrades: TradeRecord[],
): LastWeeksLastKeyResult {
  const pureBacktest = backtestTrades.filter((t) => t.category === 'backtest');
  const pureLive = liveTrades.filter((t) => t.category === 'live');

  const btData = buildWeeklyMap(pureBacktest);
  const liveData = buildWeeklyMap(pureLive);

  const todayBounds = getCalendarWeekBounds(todayIsoDate());

  const allWeekStarts = Array.from(
    new Set([...btData.weekMap.keys(), ...liveData.weekMap.keys()]),
  ).sort();

  const latestRecordedWeekStart =
    allWeekStarts.length > 0 ? allWeekStarts[allWeekStarts.length - 1] : null;
  const latestRecordedBounds = latestRecordedWeekStart
    ? getCalendarWeekBounds(latestRecordedWeekStart)
    : null;

  let w1Start: string | null = null;
  let w2Start: string | null = null;

  if (todayBounds && latestRecordedBounds) {
    const diffWeeksFromToday = Math.round(
      (todayBounds.mondayMs - latestRecordedBounds.mondayMs) / (7 * 86400000),
    );
    if (diffWeeksFromToday <= 2) {
      w1Start = addDaysToIsoDate(todayBounds.weekStart, -7);
      w2Start = addDaysToIsoDate(todayBounds.weekStart, -14);
    } else {
      w1Start = latestRecordedBounds.weekStart;
      w2Start = addDaysToIsoDate(latestRecordedBounds.weekStart, -7);
    }
  } else if (todayBounds) {
    w1Start = addDaysToIsoDate(todayBounds.weekStart, -7);
    w2Start = addDaysToIsoDate(todayBounds.weekStart, -14);
  }

  const buildPair = (weekStart: string | null): WeekComparisonPair | null => {
    if (!weekStart) return null;
    const weekEnd = addDaysToIsoDate(weekStart, 4);
    const btWk = btData.weekMap.get(weekStart);
    const liveWk = liveData.weekMap.get(weekStart);
    const btNetR = btWk ? btWk.netR : 0;
    const liveNetR = liveWk ? liveWk.netR : 0;
    return {
      weekStart,
      weekEnd,
      backtest: {
        weekStart,
        weekEnd,
        netR: btNetR,
        tradeCount: btWk ? btWk.tradeCount : 0,
        trades: btWk ? btWk.trades : [],
      },
      live: {
        weekStart,
        weekEnd,
        netR: liveNetR,
        tradeCount: liveWk ? liveWk.tradeCount : 0,
        trades: liveWk ? liveWk.trades : [],
      },
      deltaR: roundTo(liveNetR - btNetR, 2),
    };
  };

  const currentWeekStart = todayBounds?.weekStart ?? null;
  const w3Start = w2Start ? addDaysToIsoDate(w2Start, -7) : null;
  const w4Start = w2Start ? addDaysToIsoDate(w2Start, -14) : null;
  const w5Start = w2Start ? addDaysToIsoDate(w2Start, -21) : null;

  const currentWeek = buildPair(currentWeekStart);
  const w1 = buildPair(w1Start);
  const w2 = buildPair(w2Start);

  return {
    currentWeek,
    w1,
    w2,
    weeksByOffset: [
      currentWeek,
      w1,
      w2,
      buildPair(w3Start),
      buildPair(w4Start),
      buildPair(w5Start),
    ],
    propKeyMethod: computePropKeyMethod(
      btData.weekMap,
      pureBacktest,
      btData.trackedAssets,
      w1Start,
      w2Start,
    ),
  };
}

export function formatR(val: number): string {
  const num = roundTo(val, 2);
  const sign = num > 0 ? '+' : '';
  return `${sign}${num.toFixed(2)} R`;
}

export function formatPct(val: number): string {
  const num = roundTo(val, 2);
  const sign = num > 0 ? '+' : '';
  return `${sign}${num.toFixed(2)}%`;
}

export function formatDisplayDate(isoDate: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!m) return isoDate || '—';
  return `${m[3]}/${m[2]}/${m[1]}`;
}

export function formatShortDate(isoDate: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!m) return isoDate || '';
  return `${m[3]}/${m[2]}`;
}

export function todayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function generateTradeId(prefix = 'tr'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export interface MaxDrawdownPeriod {
  peakDate: string;
  troughDate: string;
  recoveryDate: string | null;
  startDate: string;
  endDate: string;
  durationDays: number;
  isRecovered: boolean;
}

function parseIsoUtcMs(isoDate: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!m) return null;
  const ms = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isFinite(ms) ? ms : null;
}

export function calculateMaxDrawdownPeriod(
  equityPoints: PerformanceStats['equityPoints'],
): MaxDrawdownPeriod | null {
  if (equityPoints.length <= 1) return null;

  let runningPeakR = equityPoints[0].cumulativeR;
  let runningPeakIdx = 0;

  let bestDd = 0;
  let bestPeakIdx = 0;
  let bestTroughIdx = -1;
  let bestPeakR = 0;

  for (let i = 1; i < equityPoints.length; i += 1) {
    const pt = equityPoints[i];
    const prev = equityPoints[i - 1];

    if (pt.cumulativeR > runningPeakR) {
      runningPeakR = pt.cumulativeR;
      runningPeakIdx = i;
    } else if (pt.cumulativeR === runningPeakR && prev.cumulativeR < runningPeakR) {
      runningPeakIdx = i;
    }

    if (pt.drawdownR < bestDd) {
      bestDd = pt.drawdownR;
      bestPeakIdx = runningPeakIdx;
      bestTroughIdx = i;
      bestPeakR = runningPeakR;
    }
  }

  if (bestTroughIdx === -1 || bestDd >= 0) return null;

  const isIsoDate = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d);

  let peakDate =
    bestPeakIdx > 0 && isIsoDate(equityPoints[bestPeakIdx].date)
      ? equityPoints[bestPeakIdx].date
      : '';

  if (!peakDate) {
    for (let k = bestPeakIdx + 1; k <= bestTroughIdx; k += 1) {
      if (isIsoDate(equityPoints[k].date) && equityPoints[k].drawdownR < 0) {
        peakDate = equityPoints[k].date;
        break;
      }
    }
  }
  if (!peakDate) {
    for (let k = bestPeakIdx + 1; k <= bestTroughIdx; k += 1) {
      if (isIsoDate(equityPoints[k].date)) {
        peakDate = equityPoints[k].date;
        break;
      }
    }
  }

  let troughDate = isIsoDate(equityPoints[bestTroughIdx].date)
    ? equityPoints[bestTroughIdx].date
    : '';
  if (!troughDate) {
    for (let k = bestTroughIdx; k > bestPeakIdx; k -= 1) {
      if (isIsoDate(equityPoints[k].date)) {
        troughDate = equityPoints[k].date;
        break;
      }
    }
  }

  let recoveryDate: string | null = null;
  for (let j = bestTroughIdx + 1; j < equityPoints.length; j += 1) {
    const pt = equityPoints[j];
    if (pt.cumulativeR >= bestPeakR || pt.drawdownR >= 0) {
      if (isIsoDate(pt.date)) {
        recoveryDate = pt.date;
      }
      break;
    }
  }

  const startDate = peakDate;
  const endDate = recoveryDate ?? troughDate;
  if (!startDate || !endDate) return null;

  const startMs = parseIsoUtcMs(startDate);
  const endMs = parseIsoUtcMs(endDate);
  const durationDays =
    startMs !== null && endMs !== null
      ? Math.max(0, Math.round((endMs - startMs) / 86_400_000))
      : 0;

  return {
    peakDate,
    troughDate: troughDate || endDate,
    recoveryDate,
    startDate,
    endDate,
    durationDays,
    isRecovered: Boolean(recoveryDate),
  };
}

export function calculateWeekdayBreakdown(
  trades: TradeRecord[],
): WeekdayBreakdownItem[] {
  const weekdays: (1 | 2 | 3 | 4 | 5)[] = [1, 2, 3, 4, 5];

  interface DayAcc {
    dayIndex: 1 | 2 | 3 | 4 | 5;
    totalTrades: number;
    executedTrades: number;
    wins: number;
    losses: number;
    breakevens: number;
    unfilled: number;
    netR: number;
    executedNetR: number;
  }

  const accMap = new Map<1 | 2 | 3 | 4 | 5, DayAcc>();
  weekdays.forEach((d) => {
    accMap.set(d, {
      dayIndex: d,
      totalTrades: 0,
      executedTrades: 0,
      wins: 0,
      losses: 0,
      breakevens: 0,
      unfilled: 0,
      netR: 0,
      executedNetR: 0,
    });
  });

  trades.forEach((trade) => {
    const dt = parseIsoDateUtc(trade.date);
    if (!dt) return;
    const wd = dt.getUTCDay();
    if (wd < 1 || wd > 5) return;
    const acc = accMap.get(wd as 1 | 2 | 3 | 4 | 5);
    if (!acc) return;

    const r = Number.isFinite(trade.netR) ? trade.netR : 0;
    acc.totalTrades += 1;
    acc.netR += r;

    if (trade.outcome === 'UNFILLED') {
      acc.unfilled += 1;
      return;
    }

    acc.executedTrades += 1;
    acc.executedNetR += r;
    if (trade.outcome === 'TP') acc.wins += 1;
    else if (trade.outcome === 'PARZIALE') {
      if (r > 0) acc.wins += 1;
      else if (r < 0) acc.losses += 1;
      else acc.breakevens += 1;
    } else if (trade.outcome === 'STOP LOSS') acc.losses += 1;
    else acc.breakevens += 1;
  });

  const baseItems = weekdays.map((d) => {
    const acc = accMap.get(d)!;
    const avgR =
      acc.executedTrades > 0 ? roundTo(acc.executedNetR / acc.executedTrades, 2) : 0;
    const winRatePct =
      acc.executedTrades > 0 ? roundTo((acc.wins / acc.executedTrades) * 100, 1) : 0;
    return {
      dayIndex: acc.dayIndex,
      totalTrades: acc.totalTrades,
      executedTrades: acc.executedTrades,
      wins: acc.wins,
      losses: acc.losses,
      breakevens: acc.breakevens,
      unfilled: acc.unfilled,
      netR: roundTo(acc.netR, 2),
      avgR,
      winRatePct,
    };
  });

  const activeItems = baseItems.filter((item) => item.executedTrades > 0);
  const maxNetR =
    activeItems.length > 0 ? Math.max(...activeItems.map((i) => i.netR)) : 0;
  const minNetR =
    activeItems.length > 0 ? Math.min(...activeItems.map((i) => i.netR)) : 0;

  return baseItems.map((item) => {
    let status: WeekdayPerformanceStatus = 'neutral';
    if (item.totalTrades === 0) {
      status = 'empty';
    } else if (item.executedTrades === 0) {
      status = 'neutral';
    } else if (maxNetR > 0 && item.netR === maxNetR) {
      status = 'top';
    } else if (minNetR < 0 && item.netR === minNetR) {
      status = 'worst';
    } else if (item.netR < 0) {
      status = 'underperforming';
    } else if (
      activeItems.length >= 2 &&
      minNetR < maxNetR &&
      item.netR === minNetR
    ) {
      status = 'lowest';
    }

    return {
      ...item,
      status,
    };
  });
}

function aggregateAssetSetupStats(list: TradeRecord[]): AssetSetupStat[] {
  interface Acc {
    asset: string;
    setup: string;
    netR: number;
    executedNetR: number;
    totalTrades: number;
    executedTrades: number;
    wins: number;
    losses: number;
  }

  const map = new Map<string, Acc>();
  list.forEach((tr) => {
    const asset = (tr.asset || '—').trim().toUpperCase();
    const setup = (tr.setup || tr.strategy || 'S1').trim() || 'S1';
    const key = `${asset}__${setup}`;
    let acc = map.get(key);
    if (!acc) {
      acc = {
        asset,
        setup,
        netR: 0,
        executedNetR: 0,
        totalTrades: 0,
        executedTrades: 0,
        wins: 0,
        losses: 0,
      };
      map.set(key, acc);
    }

    const r = Number.isFinite(tr.netR) ? tr.netR : 0;
    acc.totalTrades += 1;
    acc.netR += r;
    if (tr.outcome !== 'UNFILLED') {
      acc.executedTrades += 1;
      acc.executedNetR += r;
      if (tr.outcome === 'TP') acc.wins += 1;
      else if (tr.outcome === 'PARZIALE') {
        if (r > 0) acc.wins += 1;
        else if (r < 0) acc.losses += 1;
      } else if (tr.outcome === 'STOP LOSS') acc.losses += 1;
    }
  });

  return Array.from(map.values())
    .filter((a) => a.executedTrades > 0)
    .map((a) => ({
      asset: a.asset,
      setup: a.setup,
      netR: roundTo(a.netR, 2),
      avgR: a.executedTrades > 0 ? roundTo(a.executedNetR / a.executedTrades, 2) : 0,
      totalTrades: a.totalTrades,
      executedTrades: a.executedTrades,
      wins: a.wins,
      losses: a.losses,
      winRatePct:
        a.executedTrades > 0 ? roundTo((a.wins / a.executedTrades) * 100, 1) : 0,
    }));
}

function sortBestAssetSetup(stats: AssetSetupStat[]): AssetSetupStat[] {
  return [...stats].sort((a, b) => {
    if (b.netR !== a.netR) return b.netR - a.netR;
    if (b.avgR !== a.avgR) return b.avgR - a.avgR;
    if (b.winRatePct !== a.winRatePct) return b.winRatePct - a.winRatePct;
    return b.wins - a.wins;
  });
}

function sortWorstAssetSetup(stats: AssetSetupStat[]): AssetSetupStat[] {
  return [...stats].sort((a, b) => {
    if (a.netR !== b.netR) return a.netR - b.netR;
    if (a.avgR !== b.avgR) return a.avgR - b.avgR;
    if (b.losses !== a.losses) return b.losses - a.losses;
    return b.executedTrades - a.executedTrades;
  });
}

function filterPoolByMinExecuted(
  stats: AssetSetupStat[],
  minExecuted: number,
): { pool: AssetSetupStat[]; fallbackMax: number | null } {
  if (stats.length === 0) return { pool: [], fallbackMax: null };
  const qualified = stats.filter((s) => s.executedTrades >= minExecuted);
  if (qualified.length > 0) {
    return { pool: qualified, fallbackMax: null };
  }
  const maxAvail = Math.max(...stats.map((s) => s.executedTrades));
  return {
    pool: stats.filter((s) => s.executedTrades === maxAvail),
    fallbackMax: maxAvail,
  };
}

export function calculateWeekdayInsights(
  trades: TradeRecord[],
  days: WeekdayBreakdownItem[],
  minExecuted = 15,
): WeekdayInsightsResult {
  const safeMin = Math.max(1, Math.floor(minExecuted));
  const activeDays = days.filter((d) => d.executedTrades > 0);

  const topDay =
    activeDays.find((d) => d.status === 'top') ??
    (() => {
      if (activeDays.length === 0) return undefined;
      const best = [...activeDays].sort((a, b) => b.netR - a.netR)[0];
      return best && best.netR > 0 ? best : undefined;
    })();

  const weakestDay =
    activeDays.find((d) => d.status === 'worst') ??
    activeDays.find((d) => d.status === 'lowest') ??
    (() => {
      if (activeDays.length === 0) return undefined;
      const worst = [...activeDays].sort((a, b) => a.netR - b.netR)[0];
      if (!worst) return undefined;
      if (worst.netR < 0) return worst;
      if (activeDays.length >= 2 && worst.dayIndex !== topDay?.dayIndex) return worst;
      return undefined;
    })();

  const tradesOnDay = (dayIdx: 1 | 2 | 3 | 4 | 5) =>
    trades.filter((tr) => {
      const dt = parseIsoDateUtc(tr.date);
      return dt !== null && dt.getUTCDay() === dayIdx;
    });

  const topDayFiltered = topDay
    ? filterPoolByMinExecuted(
        aggregateAssetSetupStats(tradesOnDay(topDay.dayIndex)),
        safeMin,
      )
    : { pool: [], fallbackMax: null };
  const bestOnTopDay = sortBestAssetSetup(topDayFiltered.pool)[0] ?? null;

  const weakestDayFiltered = weakestDay
    ? filterPoolByMinExecuted(
        aggregateAssetSetupStats(tradesOnDay(weakestDay.dayIndex)),
        safeMin,
      )
    : { pool: [], fallbackMax: null };
  const weakestOnWeakestDay =
    sortWorstAssetSetup(weakestDayFiltered.pool)[0] ?? null;

  const overallFiltered = filterPoolByMinExecuted(
    aggregateAssetSetupStats(trades),
    safeMin,
  );
  const overallPool = overallFiltered.pool;

  let overallBest: AssetSetupStat | null = null;
  let overallWorst: AssetSetupStat | null = null;

  if (overallPool.length === 1) {
    if (overallPool[0].netR >= 0) {
      overallBest = overallPool[0];
    } else {
      overallWorst = overallPool[0];
    }
  } else if (overallPool.length >= 2) {
    const desc = sortBestAssetSetup(overallPool);
    const asc = sortWorstAssetSetup(overallPool);
    overallBest = desc[0] ?? null;
    overallWorst =
      asc.find(
        (item) =>
          !overallBest ||
          item.asset !== overallBest.asset ||
          item.setup !== overallBest.setup,
      ) ?? null;
  }

  return {
    minExecutedApplied: safeMin,
    weakestDayIndex: weakestDay?.dayIndex ?? null,
    weakestOnWeakestDay,
    weakestDayFallbackMax: weakestDayFiltered.fallbackMax,
    topDayIndex: topDay?.dayIndex ?? null,
    bestOnTopDay,
    topDayFallbackMax: topDayFiltered.fallbackMax,
    overallBest,
    overallWorst,
    overallFallbackMax: overallFiltered.fallbackMax,
  };
}

export interface LiveOutperformanceInfo {
  expectedTargetR: number;
  deltaR: number;
  matchedBacktestId?: string;
}

function parseEntryTimeMinutes(entryTime: string | undefined): number | null {
  const match = (entryTime ?? '').trim().match(/(\d{1,2}):(\d{2})/);
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : null;
}

function getTimeDistanceMinutes(a: TradeRecord, b: TradeRecord): number {
  const ma = parseEntryTimeMinutes(a.entryTime);
  const mb = parseEntryTimeMinutes(b.entryTime);
  if (ma === null || mb === null) return 0;
  return Math.abs(ma - mb);
}

/**
 * PERMANENT RULE — DO NOT REMOVE, WEAKEN, OR OVERRIDE IN ANY FUTURE REFACTOR:
 * Compares winning Journal Reale trades against matched Backtest target R (or explicit targetRR).
 * Any winning live trade whose realized R exceeds its Backtest target R (even with a different
 * valid riskPct) is classified as positive outperformance (never an execution error).
 */
export function evaluateLiveOutperformanceMap(
  liveTrades: TradeRecord[],
  backtestTrades: TradeRecord[],
): Map<string, LiveOutperformanceInfo> {
  const result = new Map<string, LiveOutperformanceInfo>();
  if (liveTrades.length === 0) return result;

  const sortedBt = sortTradesChronologically(
    backtestTrades.filter((tr) => tr.category === 'backtest'),
  );
  const sortedLive = sortTradesChronologically(
    liveTrades.filter((tr) => tr.category === 'live'),
  );

  const matchedBtIds = new Set<string>();
  const matchedBtByLiveId = new Map<string, TradeRecord>();

  // Pass 1: Date + Asset + Setup + Bias
  sortedBt.forEach((bt) => {
    let bestLive: TradeRecord | null = null;
    let bestDist = Infinity;
    const btAsset = bt.asset.trim().toUpperCase();
    const btSetup = (bt.setup || bt.strategy || '').trim().toUpperCase();

    for (const live of sortedLive) {
      if (matchedBtByLiveId.has(live.id)) continue;
      const liveAsset = live.asset.trim().toUpperCase();
      const liveSetup = (live.setup || live.strategy || '').trim().toUpperCase();
      if (
        live.date === bt.date &&
        liveAsset === btAsset &&
        liveSetup === btSetup &&
        live.bias === bt.bias
      ) {
        const dist = getTimeDistanceMinutes(bt, live);
        if (dist < bestDist) {
          bestDist = dist;
          bestLive = live;
        }
      }
    }

    if (bestLive) {
      matchedBtIds.add(bt.id);
      matchedBtByLiveId.set(bestLive.id, bt);
    }
  });

  // Pass 2: Fallback Date + Asset + Setup (with matching bias)
  sortedBt.forEach((bt) => {
    if (matchedBtIds.has(bt.id)) return;
    let bestLive: TradeRecord | null = null;
    let bestDist = Infinity;
    const btAsset = bt.asset.trim().toUpperCase();
    const btSetup = (bt.setup || bt.strategy || '').trim().toUpperCase();

    for (const live of sortedLive) {
      if (matchedBtByLiveId.has(live.id)) continue;
      const liveAsset = live.asset.trim().toUpperCase();
      const liveSetup = (live.setup || live.strategy || '').trim().toUpperCase();
      const setupMatches = btSetup === liveSetup || !btSetup || !liveSetup;
      if (
        live.date === bt.date &&
        liveAsset === btAsset &&
        setupMatches &&
        live.bias === bt.bias
      ) {
        const dist = getTimeDistanceMinutes(bt, live);
        if (dist < bestDist) {
          bestDist = dist;
          bestLive = live;
        }
      }
    }

    if (bestLive) {
      matchedBtIds.add(bt.id);
      matchedBtByLiveId.set(bestLive.id, bt);
    }
  });

  for (const live of sortedLive) {
    if (live.netR <= 0 || (live.outcome !== 'TP' && live.outcome !== 'PARZIALE')) {
      continue;
    }

    const matchedBt = matchedBtByLiveId.get(live.id);
    let expectedTargetR: number | null = null;

    if (matchedBt && matchedBt.netR > 0) {
      expectedTargetR = roundTo(matchedBt.netR, 2);
    } else if (matchedBt && typeof matchedBt.targetRR === 'number' && matchedBt.targetRR > 0) {
      expectedTargetR = roundTo(matchedBt.targetRR, 2);
    } else if (typeof live.targetRR === 'number' && Number.isFinite(live.targetRR) && live.targetRR > 0) {
      expectedTargetR = roundTo(live.targetRR, 2);
    }

    if (expectedTargetR !== null && expectedTargetR > 0) {
      const deltaR = roundTo(live.netR - expectedTargetR, 2);
      if (deltaR > 0) {
        result.set(live.id, {
          expectedTargetR,
          deltaR,
          matchedBacktestId: matchedBt?.id,
        });
      }
      continue;
    }

    if (
      live.executionClassification === 'outperformance' &&
      typeof live.outperformanceDeltaR === 'number' &&
      Number.isFinite(live.outperformanceDeltaR) &&
      live.outperformanceDeltaR > 0
    ) {
      const delta = roundTo(live.outperformanceDeltaR, 2);
      result.set(live.id, {
        expectedTargetR: roundTo(Math.max(0, live.netR - delta), 2),
        deltaR: delta,
      });
    }
  }

  return result;
}

export interface BacktestWindowKpiSummary {
  tradeCount: number;
  executedCount: number;
  unfilledCount: number;
  winCount: number;
  lossCount: number;
  grossProfitR: number;
  grossLossAbsR: number;
  totalNetR: number;
  avgWinR: number | null;
  avgLossAbsR: number | null;
  avgRR: number | null;
  avgRRInfinite: boolean;
  monFriTradeCount: number;
  activeWeeksCount: number;
  avgTradesPerWeek: number | null;
  profitFactor: number | null;
  profitFactorInfinite: boolean;
  expectancyR: number | null;
  expectancyExclUnfilledR: number | null;
}

/**
 * Computes the 4 core Backtest-only KPI metrics for the primary summary bar
 * directly above Akinator (strictly excluding Live / Journal Reale entries):
 * 1) Avg Risk-Reward (Avg Win R / |Avg Loss R|)
 * 2) Avg Trades per Week (strict Monday–Friday calendar weeks)
 * 3) Profit Factor (Gross Profit R / |Gross Loss R|)
 * 4) Expectancy in R (Total Net R / Total Trades)
 */
export function calculateBacktestWindowKpis(
  trades: TradeRecord[],
): BacktestWindowKpiSummary {
  const pureBacktest = trades.filter((tr) => tr.category === 'backtest');
  let grossProfitR = 0;
  let grossLossAbsR = 0;
  let totalNetR = 0;
  let winCount = 0;
  let lossCount = 0;
  let unfilledCount = 0;
  let monFriTradeCount = 0;
  const activeWeekKeys = new Set<string>();

  pureBacktest.forEach((tr) => {
    const r = Number.isFinite(tr.netR) ? tr.netR : 0;
    totalNetR += r;
    if (r > 0) {
      grossProfitR += r;
      winCount += 1;
    } else if (r < 0) {
      grossLossAbsR += Math.abs(r);
      lossCount += 1;
    }
    if (tr.outcome === 'UNFILLED') {
      unfilledCount += 1;
    }

    if (/^\d{4}-\d{2}-\d{2}$/.test(tr.date)) {
      const dt = parseIsoDateUtc(tr.date);
      if (dt) {
        const dayOffset = (dt.getUTCDay() + 6) % 7;
        if (dayOffset <= 4) {
          const bounds = getCalendarWeekBounds(tr.date);
          if (bounds) {
            activeWeekKeys.add(bounds.weekStart);
            monFriTradeCount += 1;
          }
        }
      }
    }
  });

  const tradeCount = pureBacktest.length;
  const executedCount = tradeCount - unfilledCount;
  const avgWinRaw = winCount > 0 ? grossProfitR / winCount : 0;
  const avgLossRaw = lossCount > 0 ? grossLossAbsR / lossCount : 0;

  const avgRRInfinite = winCount > 0 && lossCount === 0;
  const avgRR =
    winCount > 0 && lossCount > 0 && avgLossRaw > 0
      ? roundTo(avgWinRaw / avgLossRaw, 2)
      : null;

  const profitFactorInfinite = grossProfitR > 0 && grossLossAbsR === 0;
  const profitFactor =
    grossLossAbsR > 0 ? roundTo(grossProfitR / grossLossAbsR, 2) : null;

  const activeWeeksCount = activeWeekKeys.size;
  const avgTradesPerWeek =
    activeWeeksCount > 0 ? roundTo(monFriTradeCount / activeWeeksCount, 1) : null;

  return {
    tradeCount,
    executedCount,
    unfilledCount,
    winCount,
    lossCount,
    grossProfitR: roundTo(grossProfitR, 2),
    grossLossAbsR: roundTo(grossLossAbsR, 2),
    totalNetR: roundTo(totalNetR, 2),
    avgWinR: winCount > 0 ? roundTo(avgWinRaw, 2) : null,
    avgLossAbsR: lossCount > 0 ? roundTo(avgLossRaw, 2) : null,
    avgRR,
    avgRRInfinite,
    monFriTradeCount,
    activeWeeksCount,
    avgTradesPerWeek,
    profitFactor,
    profitFactorInfinite,
    expectancyR: tradeCount > 0 ? roundTo(totalNetR / tradeCount, 2) : null,
    expectancyExclUnfilledR:
      executedCount > 0 ? roundTo(totalNetR / executedCount, 2) : null,
  };
}


