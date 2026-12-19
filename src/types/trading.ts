export type Language = 'en' | 'it' | 'es';

export type ActiveTab = 'dashboard' | 'backtest' | 'live' | 'missed' | 'projection';

export type TradeCategory = 'backtest' | 'live' | 'missed';

export type AccountId = 'prop-100k-phase1' | 'prop-25k-fundednext-archived';

export type SelectedAccountId = AccountId | 'all';

export type ExecutionClassification =
  | 'aligned'
  | 'outperformance'
  | 'feed_variance'
  | 'error';

export function normalizeExecutionClassification(
  raw: unknown,
): ExecutionClassification | undefined {
  const val = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (!val) return undefined;
  if (
    val === 'aligned' ||
    val === 'none' ||
    val === 'exact match' ||
    val === 'none / exact match' ||
    val === 'normale' ||
    val === 'normale (esecuzione standard)'
  ) {
    return 'aligned';
  }
  if (val === 'outperformance') return 'outperformance';
  if (
    val === 'feed_variance' ||
    val === 'feed variance' ||
    val === 'feed variance (prop fill)' ||
    val === 'broker tick / spread variance' ||
    val === 'broker tick/spread variance' ||
    val === 'broker_tick_variance' ||
    val === 'tick variance' ||
    val === 'spread variance'
  ) {
    return 'feed_variance';
  }
  if (
    val === 'error' ||
    val === 'human error' ||
    val === 'human_error' ||
    val === 'errore umano' ||
    val === 'operational error'
  ) {
    return 'error';
  }
  return undefined;
}

export interface TradingAccountConfig {
  id: AccountId;
  label: string;
  status: 'active' | 'archived';
  startDate?: string; // YYYY-MM-DD
}

export const DEFAULT_ACTIVE_ACCOUNT_ID: AccountId = 'prop-100k-phase1';
export const ARCHIVED_ACCOUNT_ID: AccountId = 'prop-25k-fundednext-archived';
export const PROP_100K_START_DATE = '2026-12-16';
export const DEFAULT_ACCOUNT_CUTOFF_TIMESTAMP = '2026-12-16T00:00:00';

export const TRADING_ACCOUNTS: readonly TradingAccountConfig[] = [
  {
    id: 'prop-100k-phase1',
    label: '100k - Phase 1',
    status: 'active',
    startDate: PROP_100K_START_DATE,
  },
  {
    id: 'prop-25k-fundednext-archived',
    label: 'Prop 25k FundedNext (Archived)',
    status: 'archived',
  },
] as const;

export function parseExplicitAccountId(raw: unknown): AccountId | null {
  const val = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (!val) return null;
  if (
    val === 'prop-100k-phase1' ||
    val === '100k - phase 1' ||
    val === '100k-phase1' ||
    val === '100k phase 1' ||
    val === '100k' ||
    val === 'phase 1' ||
    val === 'phase1' ||
    val.includes('100k') ||
    val.includes('phase 1') ||
    val.includes('phase1')
  ) {
    return 'prop-100k-phase1';
  }
  if (
    val === 'prop-25k-fundednext-archived' ||
    val === 'prop-25k-archived' ||
    val === 'prop 25k fundednext (archived)' ||
    val === '25k' ||
    val === 'fundednext' ||
    val.includes('25k') ||
    val.includes('fundednext') ||
    val.includes('archived')
  ) {
    return 'prop-25k-fundednext-archived';
  }
  return null;
}

export function normalizeAccountCutoffTimestamp(raw: unknown): string {
  const s = typeof raw === 'string' ? raw.trim() : '';
  if (!s) return DEFAULT_ACCOUNT_CUTOFF_TIMESTAMP;
  const fullMatch = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?/.exec(s);
  if (fullMatch) {
    const [, d, hh, mm, ss] = fullMatch;
    const hNum = Number(hh);
    const mNum = Number(mm);
    const sNum = Number(ss ?? '00');
    if (hNum <= 23 && mNum <= 59 && sNum <= 59) {
      return `${d}T${hh}:${mm}:${String(sNum).padStart(2, '0')}`;
    }
  }
  const dateOnlyMatch = /^(\d{4}-\d{2}-\d{2})$/.exec(s);
  if (dateOnlyMatch) {
    return `${dateOnlyMatch[1]}T00:00:00`;
  }
  return DEFAULT_ACCOUNT_CUTOFF_TIMESTAMP;
}

export function buildTradeComparableTimestamp(
  date?: string,
  entryTime?: string,
): string | null {
  const cleanDate = String(date ?? '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) return null;
  const rawTime = String(entryTime ?? '').trim();
  if (!rawTime) return `${cleanDate}T00:00:00`;
  const timeMatch = /^(\d{1,2})[:.](\d{2})(?:[:.](\d{2}))?/.exec(rawTime);
  if (!timeMatch) return `${cleanDate}T00:00:00`;
  const hh = Number(timeMatch[1]);
  const mm = Number(timeMatch[2]);
  const ss = Number(timeMatch[3] ?? '0');
  if (!Number.isFinite(hh) || !Number.isFinite(mm) || hh > 23 || mm > 59 || ss > 59) {
    return `${cleanDate}T00:00:00`;
  }
  return `${cleanDate}T${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
}

export function resolveAccountIdByCutoffTimestamp(
  date?: string,
  entryTime?: string,
  cutoffTimestamp: string = DEFAULT_ACCOUNT_CUTOFF_TIMESTAMP,
): AccountId {
  const tradeTs = buildTradeComparableTimestamp(date, entryTime);
  if (!tradeTs) return ARCHIVED_ACCOUNT_ID;
  const normalizedCutoff = normalizeAccountCutoffTimestamp(cutoffTimestamp);
  return tradeTs < normalizedCutoff
    ? ARCHIVED_ACCOUNT_ID
    : DEFAULT_ACTIVE_ACCOUNT_ID;
}

export function normalizeExistingAccountId(raw: unknown): AccountId {
  return parseExplicitAccountId(raw) ?? ARCHIVED_ACCOUNT_ID;
}

export function normalizeSelectedAccountId(raw: unknown): SelectedAccountId {
  const val = typeof raw === 'string' ? raw.trim() : '';
  if (val === 'prop-100k-phase1') return 'prop-100k-phase1';
  if (val === 'prop-25k-fundednext-archived' || val === 'prop-25k-archived') {
    return 'prop-25k-fundednext-archived';
  }
  if (val === 'all') return 'all';
  return 'all';
}

export type BiasType = 'LONG' | 'SHORT';

export type OutcomeType = 'TP' | 'STOP LOSS' | 'BE' | 'PARZIALE' | 'UNFILLED';

export const COMPACT_SETUPS = [
  'S1',
  'SSA',
  'MUT',
  'SBIL DOMINANCE REALE',
  'SBIL INTRADOMINANCE',
] as const;

export const MISSED_REASONS = [
  'Esitazione / Paura',
  'Distrazione',
  'Spread Alto',
  'Ordine Non Fillato',
  'Fuori Orario',
] as const;

export type MissedReason = (typeof MISSED_REASONS)[number];

export interface TradeRecord {
  id: string;
  category: TradeCategory;
  accountId?: AccountId;
  date: string; // YYYY-MM-DD
  day?: string;
  session?: string;
  entryTime?: string;
  exitTime?: string;
  asset: string;
  setup: string;
  strategy?: string; // Synced alias for compatibility with trade.strategy filters
  isMissed?: boolean;
  bias: BiasType;
  riskPct: number;
  entryPrice?: number | null;
  slPrice?: number | null;
  tpPrice?: number | null;
  targetRR?: number | null;
  outcome: OutcomeType;
  netR: number; // # R realized (e.g. +2.5, -1.0, 0)
  rrMax?: number | null;
  netReturnPct: number; // # R * riskPct
  executionClassification?: ExecutionClassification;
  outperformanceDeltaR?: number | null;
  missedReason?: string;
  notes?: string;
  tradingViewUrl?: string;
  extraColumns?: Record<string, string>;
  createdAt: number;
}

export interface WeeklyAssetSummary {
  weekKey: string; // e.g. 2025-W08
  weekStart: string; // YYYY-MM-DD (Monday)
  weekEnd: string; // YYYY-MM-DD (Sunday)
  assetNetR: Record<string, number>;
  allAssetsBelowThreshold: boolean;
  worstAssetR: number;
  totalWeekR: number;
  tradeCount: number;
}

export interface AkinatorStreak {
  id: string;
  length: number;
  startDate: string;
  endDate: string;
  weeks: WeeklyAssetSummary[];
}

export interface AkinatorScanResult {
  totalWeeksScanned: number;
  trackedAssets: string[];
  qualifyingWeeksCount: number;
  maxConsecutiveStreak: number;
  latestStreakStatus: string;
  latestStreakLength: number;
  streaks: AkinatorStreak[];
  qualifyingWeeks: WeeklyAssetSummary[];
}

export type AkinatorTimeframe = '1M' | '3M';

export type AkinatorScopeFilter = 'all' | 'titolari' | 'panchina';

export type PersistenceRegime = 'positive' | 'negative' | 'neutral';

export interface AssetMonthBucket {
  monthKey: string; // YYYY-MM
  label: string; // e.g. Ott 26 / Oct 26
  netR: number;
  tradeCount: number;
  executedCount: number;
  wins: number;
  winRatePct: number;
}

export interface PropKeyFollowThroughWeek {
  offset: number; // 1, 2, 3, 4
  weekStart: string;
  weekEnd: string;
  netR: number | null; // null if beyond latest recorded week
  tradeCount: number;
}

export interface AssetPropKeyTrigger {
  id: string;
  asset: string;
  isTitolare: boolean;
  week1Start: string;
  week1End: string;
  week1NetR: number;
  week2Start: string;
  week2End: string;
  week2NetR: number;
  combinedTriggerR: number;
  monthKeyAtTrigger: string; // YYYY-MM of week2
  regimeAtTrigger: PersistenceRegime;
  priorMonthRAtTrigger: number | null;
  followThroughWeeks: PropKeyFollowThroughWeek[];
  followThroughTotalR: number;
  followThroughWeeksObserved: number;
}

export interface ContinuationRateStats {
  positiveOpportunities: number;
  positiveContinuations: number;
  positiveRatePct: number | null;
  negativeOpportunities: number;
  negativeContinuations: number;
  negativeRatePct: number | null;
}

export interface AkinatorAssetRankingRow {
  rank: number;
  asset: string;
  isTitolare: boolean;
  windowNetR: number;
  tradeCount: number;
  executedCount: number;
  winRatePct: number;
  maxDrawdownR: number;
  monthlyBreakdown: AssetMonthBucket[];
  priorMonthR: number | null; // month immediately preceding window (or M-1 in 1M)
  priorMonthKey: string | null;
  currentMonthNetR: number | null;
  prevMonthNetR: number | null;
  rolling3MNetR: number;
  consecutiveRedMonths: number;
  isPhysiologicalDrawdown1Of2: boolean;
  regime: PersistenceRegime;
  promotionCandidate: boolean; // Panchina + positive regime
  benchCandidate: boolean; // Titolare + negative regime (strictly 2 consecutive red months)
  continuationStats: ContinuationRateStats;
  triggersInWindow: number;
  triggersAllHistory: number;
  allHistoryNetR: number;
}

export interface AkinatorRegimeFollowThroughSummary {
  triggerCount: number;
  observedTriggerCount: number;
  avgWeek1R: number | null;
  avgTotal4WR: number | null;
  positiveFollowThroughPct: number | null;
}

export interface AkinatorFullAnalytics {
  timeframe: AkinatorTimeframe;
  referenceDate: string;
  referenceMonthKey: string; // e.g. 2026-12
  windowMonthKeys: string[]; // ['2026-12'] for 1M, ['2026-10','2026-11','2026-12'] for 3M
  windowMonthLabels: string[];
  allBacktestAssets: string[];
  titolariCount: number;
  panchinaCount: number;
  rankings: AkinatorAssetRankingRow[];
  positiveCount: number;
  negativeCount: number;
  neutralCount: number;
  promotionCandidates: string[];
  benchCandidates: string[];
  globalContinuationStats: ContinuationRateStats;
  triggersInWindow: AssetPropKeyTrigger[];
  triggersAllHistory: AssetPropKeyTrigger[];
  followThroughByRegime: {
    positive: AkinatorRegimeFollowThroughSummary;
    negative: AkinatorRegimeFollowThroughSummary;
    neutral: AkinatorRegimeFollowThroughSummary;
    all: AkinatorRegimeFollowThroughSummary;
  };
  portfolioScan: AkinatorScanResult;
}

export type PnlDistributionMode = 'monthly' | 'weekly' | 'daily';

export interface PeriodRPoint {
  period: string;
  label: string;
  netR: number;
  tradesCount: number;
}

export type WeekdayPerformanceStatus =
  | 'top'
  | 'worst'
  | 'underperforming'
  | 'lowest'
  | 'neutral'
  | 'empty';

export interface WeekdayBreakdownItem {
  dayIndex: 1 | 2 | 3 | 4 | 5; // 1=Mon .. 5=Fri
  totalTrades: number;
  executedTrades: number;
  wins: number;
  losses: number;
  breakevens: number;
  unfilled: number;
  netR: number;
  avgR: number; // Average R excluding UNFILLED
  winRatePct: number;
  status: WeekdayPerformanceStatus;
}

export interface AssetSetupStat {
  asset: string;
  setup: string;
  netR: number;
  avgR: number;
  totalTrades: number;
  executedTrades: number;
  wins: number;
  losses: number;
  winRatePct: number;
}

export interface WeekdayInsightsResult {
  minExecutedApplied: number;
  weakestDayIndex: (1 | 2 | 3 | 4 | 5) | null;
  weakestOnWeakestDay: AssetSetupStat | null;
  weakestDayFallbackMax: number | null;
  topDayIndex: (1 | 2 | 3 | 4 | 5) | null;
  bestOnTopDay: AssetSetupStat | null;
  topDayFallbackMax: number | null;
  overallBest: AssetSetupStat | null;
  overallWorst: AssetSetupStat | null;
  overallFallbackMax: number | null;
}

export interface PerformanceStats {
  totalTrades: number;
  executedTradesCount: number;
  wins: number;
  partials: number;
  winningPartials: number;
  losingPartials: number;
  losses: number;
  breakevens: number;
  unfilled: number;
  winRatePct: number;
  netR: number;
  grossWinR: number;
  grossLossR: number;
  avgWinR: number;
  avgLossR: number;
  payoffRatio: number | null;
  bestTradeR: number;
  worstTradeR: number;
  maxConsecutiveWins: number;
  maxConsecutiveLosses: number;
  expectancyR: number;
  avgRExcludingUf: number;
  netReturnPct: number;
  profitFactor: number;
  profitFactorInfinite: boolean;
  maxDrawdownR: number;
  maxDrawdownPct: number;
  daysSpan: number;
  calendarWeeksCount: number;
  avgExecutedTradesPerWeek: number;
  avgTotalTradesPerWeek: number;
  cagrPct: number | null;
  sharpeRatio: number | null;
  sortinoRatio: number | null;
  sortinoInfinite: boolean;
  calmarRatio: number | null;
  recoveryFactor: number | null;
  riskOfRuinPct: number;
  monthlyBuckets: PeriodRPoint[];
  weeklyBuckets: PeriodRPoint[];
  dailyBuckets: PeriodRPoint[];
  equityPoints: {
    index: number;
    date: string;
    label: string;
    deltaR: number;
    cumulativeR: number;
    drawdownR: number;
    trade: TradeRecord | null;
  }[];
}

export interface MissedStats {
  totalMissed: number;
  theoreticalWins: number;
  avoidedLosses: number;
  theoreticalBE: number;
  theoreticalUnfilled: number;
  theoreticalWinRatePct: number;
  theoreticalNetR: number;
  missedWinR: number;
  avoidedLossR: number;
  reasonBreakdown: {
    reason: string;
    count: number;
    impactR: number;
  }[];
}

export type MappingField =
  | 'ignore'
  | 'date'
  | 'day'
  | 'session'
  | 'entryTime'
  | 'exitTime'
  | 'asset'
  | 'setup'
  | 'bias'
  | 'riskPct'
  | 'entryPrice'
  | 'slPrice'
  | 'tpPrice'
  | 'outcome'
  | 'netR'
  | 'rrMax'
  | 'accountId'
  | 'targetRR'
  | 'outperformanceDeltaR'
  | 'executionClassification'
  | 'missedReason'
  | 'notes'
  | 'tradingViewUrl';

export interface ParsedSheetData {
  sheetName: string;
  headers: string[];
  rows: Record<string, string>[];
  detectedFiveBlocks: boolean;
  blockCounts: number[];
  isExcelSheet?: boolean;
}

export interface GoogleSheetSource {
  id: string;
  asset: string;
  sheetUrl: string;
  spreadsheetId: string;
  category: TradeCategory;
  lastSyncedAt?: number;
  lastSyncSummary?: string;
  createdAt: number;
}

export type ProjectionDataSourceMode = 'manual' | 'dashboard';

export interface ProjectionSettings {
  dataSourceMode: ProjectionDataSourceMode;
  dashboardIncludeUf: boolean;
  initialPropSizeUsd: number;
  accountSizeUsd: number;
  fixedRiskOnInitialBase: boolean;
  riskPct: number;
  phase1TargetPct: number;
  phase2TargetPct: number;
  maxTotalDrawdownPct: number;
  historicalMaxDdR: number;
  avgExpectancyR: number;
  commissionSpreadEnabled: boolean;
  commissionSpreadPct: 10 | 15;
  executionDragR: number;
  avgTradesPerWeek: number;
  startDate: string; // YYYY-MM-DD
  targetDate: string; // YYYY-MM-DD
}

