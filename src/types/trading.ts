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
  if (val === 'aligned') return 'aligned';
  if (val === 'outperformance') return 'outperformance';
  if (
    val === 'feed_variance' ||
    val === 'feed variance' ||
    val === 'feed variance (prop fill)'
  ) {
    return 'feed_variance';
  }
  if (val === 'error') return 'error';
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

export function normalizeExistingAccountId(raw: unknown): AccountId {
  const val = typeof raw === 'string' ? raw.trim() : '';
  if (val === 'prop-100k-phase1') return 'prop-100k-phase1';
  if (val === 'prop-25k-fundednext-archived' || val === 'prop-25k-archived') {
    return 'prop-25k-fundednext-archived';
  }
  return ARCHIVED_ACCOUNT_ID;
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
  accountSizeUsd: number;
  riskPct: number;
  phase1TargetPct: number;
  phase2TargetPct: number;
  maxTotalDrawdownPct: number;
  historicalMaxDdR: number;
  avgExpectancyR: number;
  executionDragR: number;
  avgTradesPerWeek: number;
  startDate: string; // YYYY-MM-DD
  targetDate: string; // YYYY-MM-DD
}

