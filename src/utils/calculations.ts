import {
  type AkinatorScanResult,
  type AkinatorStreak,
  type AssetSetupStat,
  type BiasType,
  MISSED_REASONS,
  type MissedStats,
  type OutcomeType,
  type PerformanceStats,
  type PeriodRPoint,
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

export function sortTradesChronologically(trades: TradeRecord[]): TradeRecord[] {
  return [...trades].sort((a, b) => {
    const cmp = a.date.localeCompare(b.date);
    if (cmp !== 0) return cmp;
    const ta = a.entryTime || '';
    const tb = b.entryTime || '';
    if (ta !== tb) return ta.localeCompare(tb);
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
 * AKINATOR — FULL SCAN BACKTEST:
 * - Reads ONLY Backtest trades (ignores Live Journaling and Missed Trades).
 * - Groups trades by calendar week (Monday to Sunday).
 * - Qualifying Drawdown Week: EVERY traded asset in the Backtest closed that week with net R <= -3.0 R.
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
    const bounds = getCalendarWeekBounds(trade.date);
    if (!bounds) return;

    let bucket = weekBuckets.get(bounds.weekStart);
    if (!bucket) {
      bucket = {
        weekStart: bounds.weekStart,
        weekEnd: bounds.weekEnd,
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
      if (val > -3.0) {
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
}

export interface PropKeyMethodResult {
  status: 'ACTIVE' | 'WAITING';
  latestTwoWeekStreak: PropKeyStreakInfo | null;
  btTrackedAssetsCount: number;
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
  trackedAssets: string[],
  w1Start: string | null,
  w2Start: string | null,
): PropKeyMethodResult {
  if (trackedAssets.length === 0 || btWeekMap.size === 0) {
    return {
      status: 'WAITING',
      latestTwoWeekStreak: null,
      btTrackedAssetsCount: trackedAssets.length,
    };
  }

  const sortedAsc = Array.from(btWeekMap.values()).sort(
    (a, b) => a.mondayMs - b.mondayMs,
  );

  const qualifyingWeeks = sortedAsc.filter((wk) =>
    trackedAssets.every((asset) => roundTo(wk.assetNetR[asset] ?? 0, 2) <= -3.0),
  );
  const qualifyingSet = new Set(qualifyingWeeks.map((w) => w.weekStart));

  const w1Bounds = w1Start ? getCalendarWeekBounds(w1Start) : null;
  const w1MondayMs = w1Bounds?.mondayMs ?? sortedAsc[sortedAsc.length - 1].mondayMs;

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
      }
    : null;

  return {
    status: isTriggeredOnW1W2 ? 'ACTIVE' : 'WAITING',
    latestTwoWeekStreak,
    btTrackedAssetsCount: trackedAssets.length,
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


