import { memo, useMemo, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  Minus,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import type { TranslationSet } from '../i18n/translations';
import type {
  AkinatorScopeFilter,
  AkinatorTimeframe,
  Language,
  PersistenceRegime,
  TradeRecord,
} from '../types/trading';
import {
  calculateAkinatorBacktestScan,
  calculateAkinatorFullAnalytics,
  calculateBacktestWindowKpis,
  formatDisplayDate,
  formatMonthShortLabel,
  formatR,
  roundTo,
  summarizeFollowThrough,
} from '../utils/calculations';
import { InfoTooltip } from './InfoTooltip';

interface AkinatorCardProps {
  backtestTrades: TradeRecord[];
  titolariAssetSet: Set<string>;
  assetFilter?: string;
  lang: Language;
  t: TranslationSet;
  onTogglePortfolioAsset?: (asset: string) => void;
}

function formatRate(pct: number | null, hits?: number, opps?: number): string {
  if (pct === null || !Number.isFinite(pct)) return '—';
  const suffix =
    hits !== undefined && opps !== undefined && opps > 0
      ? ` (${hits}/${opps})`
      : '';
  return `${pct.toFixed(0)}%${suffix}`;
}

function rColorClass(val: number): string {
  if (val > 0) return 'text-emerald-400';
  if (val < 0) return 'text-rose-400';
  return 'text-slate-300';
}

function regimeBadgeMeta(regime: PersistenceRegime, lang: Language): {
  label: string;
  shortLabel: string;
  className: string;
} {
  if (regime === 'positive') {
    return {
      label:
        lang === 'en'
          ? 'OPPORTUNITY / POSITIVE CONTINUATION'
          : lang === 'es'
            ? 'OPORTUNIDAD / CONTINUACIÓN POSITIVA'
            : 'OCCASIONE / CONTINUAZIONE POSITIVA',
      shortLabel:
        lang === 'en' ? 'Positive Regime' : lang === 'es' ? 'Régimen Positivo' : 'Regime Positivo',
      className:
        'border-emerald-500/45 bg-emerald-500/15 text-emerald-300',
    };
  }
  if (regime === 'negative') {
    return {
      label:
        lang === 'en'
          ? 'AVOID / PERSISTENT WEAKNESS'
          : lang === 'es'
            ? 'EVITAR / DEBILIDAD PERSISTENTE'
            : 'EVITA / DEBOLEZZA PERSISTENTE',
      shortLabel:
        lang === 'en' ? 'Negative Regime' : lang === 'es' ? 'Régimen Negativo' : 'Regime Negativo',
      className: 'border-rose-500/45 bg-rose-500/15 text-rose-300',
    };
  }
  return {
    label:
      lang === 'en'
        ? 'NEUTRAL / TRANSITION'
        : lang === 'es'
          ? 'NEUTRAL / TRANSICIÓN'
          : 'NEUTRALE / TRANSIZIONE',
    shortLabel:
      lang === 'en' ? 'Neutral' : lang === 'es' ? 'Neutral' : 'Neutrale',
    className: 'border-[#263042] bg-[#141B27] text-slate-300',
  };
}

export const AkinatorCard = memo(function AkinatorCard({
  backtestTrades,
  titolariAssetSet,
  assetFilter = 'ALL',
  lang,
  t,
  onTogglePortfolioAsset,
}: AkinatorCardProps) {
  // Default rolling timeframe: 3M (Oct, Nov, Dec 2026, shifting automatically)
  const [timeframe, setTimeframe] = useState<AkinatorTimeframe>('3M');
  // Default scan scope: Active Titolari assets only (Panchina remains selectable for scouting)
  const [scopeFilter, setScopeFilter] = useState<AkinatorScopeFilter>('titolari');
  // Trigger table view: full history vs selected window
  const [triggerViewMode, setTriggerViewMode] = useState<'window' | 'all'>('all');

  const analytics = useMemo(
    () =>
      calculateAkinatorFullAnalytics(
        backtestTrades,
        titolariAssetSet,
        timeframe,
        lang,
      ),
    [backtestTrades, titolariAssetSet, timeframe, lang],
  );

  // Strictly active Titolari Backtest trades (excludes Panchina completely)
  const titolariBacktestTrades = useMemo(
    () =>
      backtestTrades.filter(
        (tr) =>
          tr.category === 'backtest' &&
          titolariAssetSet.has(tr.asset.trim().toUpperCase()),
      ),
    [backtestTrades, titolariAssetSet],
  );

  // PART 1: Primary 4-card KPI bar strictly aggregates active Titolari assets only,
  // excluding Panchina assets regardless of scouting toggle selection.
  const kpiSummary = useMemo(() => {
    const windowMonthSet = new Set(analytics.windowMonthKeys);
    const normalizedAssetFilter = assetFilter.trim().toUpperCase();
    const hasAssetFilter =
      normalizedAssetFilter !== '' && normalizedAssetFilter !== 'ALL';

    const scopedWindowTrades = titolariBacktestTrades.filter((tr) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(tr.date)) return false;
      if (!windowMonthSet.has(tr.date.slice(0, 7))) return false;
      const assetKey = tr.asset.trim().toUpperCase();
      if (hasAssetFilter && assetKey !== normalizedAssetFilter) return false;
      return true;
    });

    return calculateBacktestWindowKpis(scopedWindowTrades);
  }, [titolariBacktestTrades, analytics.windowMonthKeys, assetFilter]);

  // Simultaneous weekly drawdown scan strictly evaluates active Titolari assets
  const scan = useMemo(
    () => calculateAkinatorBacktestScan(titolariBacktestTrades),
    [titolariBacktestTrades],
  );
  const hasBacktest = analytics.allBacktestAssets.length > 0;
  const isCritical = scan.maxConsecutiveStreak >= 3;

  const visibleRankings = useMemo(() => {
    return analytics.rankings.filter((row) => {
      if (scopeFilter === 'titolari') return row.isTitolare;
      if (scopeFilter === 'panchina') return !row.isTitolare;
      return true;
    });
  }, [analytics.rankings, scopeFilter]);

  const scopedSummary = useMemo(() => {
    let posOpp = 0;
    let posCont = 0;
    let negOpp = 0;
    let negCont = 0;
    let positiveCount = 0;
    let negativeCount = 0;

    visibleRankings.forEach((row) => {
      posOpp += row.continuationStats.positiveOpportunities;
      posCont += row.continuationStats.positiveContinuations;
      negOpp += row.continuationStats.negativeOpportunities;
      negCont += row.continuationStats.negativeContinuations;
      if (row.regime === 'positive') positiveCount += 1;
      else if (row.regime === 'negative') negativeCount += 1;
    });

    const matchesScope = (tr: { isTitolare: boolean }) => {
      if (scopeFilter === 'titolari') return tr.isTitolare;
      if (scopeFilter === 'panchina') return !tr.isTitolare;
      return true;
    };

    const triggersAllHistory = analytics.triggersAllHistory.filter(matchesScope);
    const triggersInWindow = analytics.triggersInWindow.filter(matchesScope);

    return {
      positiveCount,
      negativeCount,
      continuationStats: {
        positiveRatePct: posOpp > 0 ? roundTo((posCont / posOpp) * 100, 1) : null,
        negativeRatePct: negOpp > 0 ? roundTo((negCont / negOpp) * 100, 1) : null,
      },
      triggersInWindow,
      triggersAllHistory,
      followThroughByRegime: {
        positive: summarizeFollowThrough(
          triggersAllHistory.filter((t) => t.regimeAtTrigger === 'positive'),
        ),
        negative: summarizeFollowThrough(
          triggersAllHistory.filter((t) => t.regimeAtTrigger === 'negative'),
        ),
        all: summarizeFollowThrough(triggersAllHistory),
      },
    };
  }, [
    visibleRankings,
    scopeFilter,
    analytics.triggersAllHistory,
    analytics.triggersInWindow,
  ]);

  const activeTriggers =
    triggerViewMode === 'window'
      ? scopedSummary.triggersInWindow
      : scopedSummary.triggersAllHistory;

  const {
    streakLengthByWeekKey,
    sortedStreaks,
    sortedQualifyingWeeks,
    qualifyingTotalsByAsset,
    qualifyingGrandTotal,
  } = useMemo(() => {
    const map = new Map<string, number>();
    scan.streaks.forEach((streak) => {
      streak.weeks.forEach((wk) => {
        map.set(wk.weekKey, streak.length);
      });
    });

    const streaksDesc = [...scan.streaks].sort((a, b) =>
      b.startDate.localeCompare(a.startDate),
    );
    const weeksDesc = [...scan.qualifyingWeeks].sort((a, b) =>
      b.weekStart.localeCompare(a.weekStart),
    );

    const totalsByAsset: Record<string, number> = {};
    scan.trackedAssets.forEach((asset) => {
      totalsByAsset[asset] = 0;
    });
    let grandTotalRaw = 0;
    weeksDesc.forEach((wk) => {
      scan.trackedAssets.forEach((asset) => {
        totalsByAsset[asset] =
          (totalsByAsset[asset] ?? 0) + (wk.assetNetR[asset] ?? 0);
      });
      grandTotalRaw += wk.totalWeekR;
    });
    scan.trackedAssets.forEach((asset) => {
      totalsByAsset[asset] = roundTo(totalsByAsset[asset] ?? 0, 2);
    });

    return {
      streakLengthByWeekKey: map,
      sortedStreaks: streaksDesc,
      sortedQualifyingWeeks: weeksDesc,
      qualifyingTotalsByAsset: totalsByAsset,
      qualifyingGrandTotal: roundTo(grandTotalRaw, 2),
    };
  }, [scan.streaks, scan.qualifyingWeeks, scan.trackedAssets]);

  const priorMonthLabel =
    analytics.windowMonthKeys.length > 0 && analytics.rankings[0]?.priorMonthKey
      ? formatMonthShortLabel(analytics.rankings[0].priorMonthKey, lang)
      : '';

  const isEn = lang === 'en';
  const isEs = lang === 'es';
  const normalizedAssetFilter = assetFilter.trim().toUpperCase();
  const activeAssetLabel =
    normalizedAssetFilter !== '' && normalizedAssetFilter !== 'ALL'
      ? normalizedAssetFilter
      : null;
  const scopeLabel =
    scopeFilter === 'titolari'
      ? 'Titolari'
      : scopeFilter === 'panchina'
        ? 'Panchina'
        : isEn
          ? 'All'
          : isEs
            ? 'Todos'
            : 'Tutti';

  const avgRRDisplay = kpiSummary.avgRRInfinite
    ? '∞'
    : kpiSummary.avgRR !== null
      ? `1 : ${kpiSummary.avgRR.toFixed(2)}`
      : '—';
  const profitFactorDisplay = kpiSummary.profitFactorInfinite
    ? '∞'
    : kpiSummary.profitFactor !== null
      ? kpiSummary.profitFactor.toFixed(2)
      : '—';
  const avgTradesPerWeekDisplay =
    kpiSummary.avgTradesPerWeek !== null
      ? `${kpiSummary.avgTradesPerWeek.toFixed(1)} ${isEn ? '/ wk' : isEs ? '/ sem' : '/ sett'}`
      : '—';
  const expectancyDisplay =
    kpiSummary.expectancyR !== null ? formatR(kpiSummary.expectancyR) : '—';

  return (
    <>
      {/* PART 1: Primary 4-Card KPI Summary Bar Directly Above Akinator (Backtest Only) */}
      <div
        aria-label={isEn ? 'Backtest KPI Summary' : 'Riepilogo KPI Backtest'}
        className="space-y-2"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 px-0.5 text-[11px] text-slate-400">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold uppercase tracking-wider text-slate-300">
              {isEn
                ? 'Backtest Core KPIs'
                : isEs
                  ? 'KPIs Principales Backtest'
                  : 'KPI Principali Backtest'}
            </span>
            <span className="rounded border border-amber-500/35 bg-amber-500/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-300">
              Backtest Only
            </span>
          </div>
          <span className="font-mono text-[11px] text-slate-400 tabular-nums">
            {timeframe} ({analytics.windowMonthLabels.join(' · ')}) · Titolari ({analytics.titolariCount})
            {activeAssetLabel ? ` · ${activeAssetLabel}` : ''} · n={kpiSummary.tradeCount}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {/* 1. RR Medio */}
          <div className="rounded-lg border border-[#1E2634] bg-[#121721] p-4 shadow-sm">
            <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-400">
              <span>
                {isEn
                  ? 'Avg Risk-Reward (R:R)'
                  : isEs
                    ? 'R:R Medio'
                    : 'RR Medio'}
              </span>
              <InfoTooltip
                align="left"
                text={
                  isEn
                    ? 'Average winning trade R divided by the absolute value of average losing trade R (Backtest only, synced with active filters).'
                    : 'Media dei trade vincenti (R > 0) divisa per il valore assoluto della media dei trade perdenti (R < 0). Solo Backtest.'
                }
              />
            </div>
            <div
              className={`mt-1.5 font-mono text-2xl font-bold tabular-nums ${
                kpiSummary.avgRRInfinite || (kpiSummary.avgRR !== null && kpiSummary.avgRR >= 1)
                  ? 'text-emerald-400'
                  : kpiSummary.avgRR !== null
                    ? 'text-amber-300'
                    : 'text-slate-400'
              }`}
            >
              {avgRRDisplay}
            </div>
            <div className="mt-1 font-mono text-[11px] text-slate-400 tabular-nums">
              {kpiSummary.avgWinR !== null ? `W ${formatR(kpiSummary.avgWinR)}` : 'W —'} ·{' '}
              {kpiSummary.avgLossAbsR !== null
                ? `L -${kpiSummary.avgLossAbsR.toFixed(2)} R`
                : 'L —'}
            </div>
          </div>

          {/* 2. Trade Settimanali Medi */}
          <div className="rounded-lg border border-[#1E2634] bg-[#121721] p-4 shadow-sm">
            <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-400">
              <span>
                {isEn
                  ? 'Avg Trades / Week'
                  : isEs
                    ? 'Trades / Semana'
                    : 'Trade Settimanali Medi'}
              </span>
              <InfoTooltip
                align="left"
                text={
                  isEn
                    ? 'Total Backtest trades grouped into Mon–Fri calendar weeks divided by the number of active evaluated Mon–Fri weeks in the selected window.'
                    : 'Totale trade Backtest raggruppati per settimane di calendario Lun–Ven diviso il numero di settimane Lun–Ven attive nella finestra selezionata.'
                }
              />
            </div>
            <div className="mt-1.5 font-mono text-2xl font-bold text-slate-100 tabular-nums">
              {avgTradesPerWeekDisplay}
            </div>
            <div className="mt-1 font-mono text-[11px] text-slate-400 tabular-nums">
              {kpiSummary.monFriTradeCount} trade · {kpiSummary.activeWeeksCount}{' '}
              {isEn ? 'Mon–Fri wks' : isEs ? 'sem. Lun–Vie' : 'sett. Lun–Ven'}
            </div>
          </div>

          {/* 3. Profit Factor */}
          <div className="rounded-lg border border-[#1E2634] bg-[#121721] p-4 shadow-sm">
            <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-400">
              <span>Profit Factor</span>
              <InfoTooltip
                align="right"
                text={
                  isEn
                    ? 'Gross profit in R (sum of trades with R > 0) divided by the absolute value of gross loss in R (sum of trades with R < 0). Backtest only.'
                    : 'Profitto lordo in R (somma trade con R > 0) diviso il valore assoluto della perdita lorda in R (somma trade con R < 0). Solo Backtest.'
                }
              />
            </div>
            <div
              className={`mt-1.5 font-mono text-2xl font-bold tabular-nums ${
                kpiSummary.profitFactorInfinite ||
                (kpiSummary.profitFactor !== null && kpiSummary.profitFactor >= 1)
                  ? 'text-emerald-400'
                  : kpiSummary.profitFactor !== null
                    ? 'text-rose-400'
                    : 'text-slate-400'
              }`}
            >
              {profitFactorDisplay}
            </div>
            <div className="mt-1 font-mono text-[11px] text-slate-400 tabular-nums">
              <span className="text-emerald-400/90">
                +{kpiSummary.grossProfitR.toFixed(2)}R
              </span>{' '}
              /{' '}
              <span className="text-rose-400/90">
                -{kpiSummary.grossLossAbsR.toFixed(2)}R
              </span>
            </div>
          </div>

          {/* 4. Expectancy */}
          <div className="rounded-lg border border-[#1E2634] bg-[#121721] p-4 shadow-sm">
            <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-400">
              <span>
                {isEn
                  ? 'Expectancy (R)'
                  : isEs
                    ? 'Esperanza (R)'
                    : 'Aspettativa (R)'}
              </span>
              <InfoTooltip
                align="right"
                text={
                  isEn
                    ? '(Win Rate × Avg Win R) − (Loss Rate × |Avg Loss R|), equivalent to Total Net R ÷ Total Backtest Trades in the selected window.'
                    : '(Win Rate × Avg Win R) − (Loss Rate × |Avg Loss R|), equivalente al Net R Totale ÷ Trade Backtest totali nella finestra selezionata.'
                }
              />
            </div>
            <div
              className={`mt-1.5 font-mono text-2xl font-bold tabular-nums ${
                kpiSummary.expectancyR !== null
                  ? rColorClass(kpiSummary.expectancyR)
                  : 'text-slate-400'
              }`}
            >
              {expectancyDisplay}
            </div>
            <div className="mt-1 font-mono text-[11px] text-slate-400 tabular-nums">
              Net {formatR(kpiSummary.totalNetR)} · n={kpiSummary.tradeCount}
              {kpiSummary.unfilledCount > 0 && kpiSummary.expectancyExclUnfilledR !== null
                ? ` · ex.UF ${formatR(kpiSummary.expectancyExclUnfilledR)}`
                : ''}
            </div>
          </div>
        </div>
      </div>

      <section
        aria-label={t.akinator.title}
        className="rounded-lg border border-amber-500/45 bg-[#121721] p-6 shadow-sm"
      >
        {/* Header with Rolling 1M/3M Timeframe & Scope Toggle (Default: Titolari) */}
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#1E2634] pb-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-bold tracking-tight text-slate-100">
                {t.akinator.title}
              </h2>
              <span className="rounded border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-amber-300">
                Backtest Only
              </span>
              <InfoTooltip
                align="left"
                text={
                  isEn
                    ? 'Defaults to active Titolari Backtest assets (excluding Panchina and Real Journal). Use Tutti / Panchina toggles to scout benched assets in the ranking table. AVOID / Bench triggers strictly after 2 consecutive negative calendar months.'
                    : isEs
                      ? 'Por defecto evalúa solo los activos Backtest Titolari (excluyendo Panchina y Journal Reale). Usa los filtros Tutti / Panchina para revisar el banquillo. EVITAR se activa solo tras 2 meses negativos consecutivos.'
                      : 'Di default valuta solo gli asset Backtest Titolari (escludendo Panchina e Journal Reale). Usa i pulsanti Tutti / Panchina per monitorare la panchina in classifica. EVITA / Panchina scatta solo dopo 2 mesi negativi consecutivi.'
                }
              />
            </div>
          <p className="mt-1 text-xs text-slate-400">
            {scopeFilter === 'titolari'
              ? isEn
                ? `Titolari Backtest scan (${analytics.titolariCount} active assets · Panchina excluded) · Rolling window: ${analytics.windowMonthLabels.join(' · ')}`
                : isEs
                  ? `Escaneo Backtest Titolari (${analytics.titolariCount} activos) · Ventana: ${analytics.windowMonthLabels.join(' · ')}`
                  : `Scansione Backtest Titolari (${analytics.titolariCount} asset attivi · Panchina esclusa) · Finestra mobile: ${analytics.windowMonthLabels.join(' · ')}`
              : scopeFilter === 'panchina'
                ? isEn
                  ? `Panchina scouting scan (${analytics.panchinaCount} benched assets) · Rolling window: ${analytics.windowMonthLabels.join(' · ')}`
                  : isEs
                    ? `Escaneo Panchina (${analytics.panchinaCount} activos en banquillo) · Ventana: ${analytics.windowMonthLabels.join(' · ')}`
                    : `Scansione scouting Panchina (${analytics.panchinaCount} asset in panchina) · Finestra mobile: ${analytics.windowMonthLabels.join(' · ')}`
                : isEn
                  ? `All-asset Backtest scan (${scopeLabel}) · Rolling window: ${analytics.windowMonthLabels.join(' · ')}`
                  : isEs
                    ? `Escaneo completo Backtest (Titolari + Panchina) · Ventana: ${analytics.windowMonthLabels.join(' · ')}`
                    : `Scansione completa Backtest (Titolari + Panchina) · Finestra mobile: ${analytics.windowMonthLabels.join(' · ')}`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Rolling 1M / 3M Timeframe Selector */}
          <div
            role="group"
            aria-label={isEn ? 'Rolling timeframe' : 'Finestra temporale'}
            className="inline-flex items-center rounded-md border border-[#263042] bg-[#0B0E14] p-0.5 text-xs"
          >
            {(['1M', '3M'] as const).map((tf) => {
              const active = timeframe === tf;
              return (
                <button
                  key={tf}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setTimeframe(tf)}
                  className={`rounded px-2.5 py-1 font-mono font-semibold transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-amber-500 text-slate-950 shadow-xs'
                      : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  {tf}
                </button>
              );
            })}
          </div>

          {/* Scan Scope Selector (Defaults to Tutti) */}
          <div
            role="group"
            aria-label={isEn ? 'Asset scope' : 'Ambito asset'}
            className="inline-flex items-center rounded-md border border-[#263042] bg-[#0B0E14] p-0.5 text-xs"
          >
            {(
              [
                { id: 'all', label: isEn ? 'All' : isEs ? 'Todos' : 'Tutti', count: analytics.allBacktestAssets.length },
                { id: 'titolari', label: 'Titolari', count: analytics.titolariCount },
                { id: 'panchina', label: 'Panchina', count: analytics.panchinaCount },
              ] as const
            ).map((opt) => {
              const active = scopeFilter === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setScopeFilter(opt.id)}
                  className={`rounded px-2.5 py-1 font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  {opt.label}{' '}
                  <span className="font-mono text-[10px] opacity-80">
                    ({opt.count})
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {!hasBacktest ? (
        <div className="py-6 text-xs text-slate-400">
          {t.akinator.noBacktestData}
        </div>
      ) : (
        <div className="mt-5 space-y-6">
          {/* 4 Summary KPI Boxes */}
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <div className="rounded-md border border-[#1E2634] bg-[#0B0E14] p-4">
              <div className="flex items-center gap-1.5 text-xs font-medium text-slate-400">
                <span>{isEn ? 'Backtest Assets Scanned' : 'Asset Backtest Analizzati'}</span>
                <InfoTooltip
                  align="left"
                  text={
                    isEn
                      ? 'Empirical monthly continuation rates computed across all adjacent active calendar months in the loaded Backtest history.'
                      : 'Tassi empirici di continuità mensile calcolati su tutti i mesi di calendario consecutivi presenti nello storico Backtest caricato.'
                  }
                />
              </div>
              <div className="mt-1.5 flex items-baseline gap-2 font-mono tabular-nums">
                <span className="text-2xl font-bold text-slate-100">
                  {visibleRankings.length}
                </span>
                <span className="text-[11px] text-slate-400">
                  {scopeFilter === 'titolari'
                    ? `${analytics.titolariCount} Tit. · ${analytics.panchinaCount} Pan. escl.`
                    : scopeFilter === 'panchina'
                      ? `${analytics.panchinaCount} Pan.`
                      : `${analytics.titolariCount} Tit. · ${analytics.panchinaCount} Pan.`}
                </span>
              </div>
              <div className="mt-1.5 font-mono text-[11px] text-slate-400 tabular-nums">
                <span className="text-emerald-400">
                  +→+: {formatRate(scopedSummary.continuationStats.positiveRatePct)}
                </span>{' '}
                ·{' '}
                <span className="text-rose-400">
                  -→-: {formatRate(scopedSummary.continuationStats.negativeRatePct)}
                </span>
              </div>
            </div>

            <div className="rounded-md border border-emerald-500/30 bg-[#0B0E14] p-4">
              <div className="flex items-center gap-1.5 text-xs font-medium text-emerald-300/90">
                <TrendingUp className="h-3.5 w-3.5" />
                <span>{isEn ? 'Positive Momentum' : 'Occasioni / Cont. +'}</span>
              </div>
              <div className="mt-1.5 flex items-baseline gap-2 font-mono tabular-nums">
                <span className="text-2xl font-bold text-emerald-400">
                  {scopedSummary.positiveCount}
                </span>
                <span className="text-[11px] text-slate-400">
                  {isEn ? 'assets' : 'asset'} ({timeframe})
                </span>
              </div>
              <div className="mt-1.5 font-mono text-[11px] text-slate-400 tabular-nums">
                {analytics.promotionCandidates.length > 0 ? (
                  <span className="text-amber-300">
                    {analytics.promotionCandidates.length}{' '}
                    {isEn ? 'Panchina to promote' : 'in Panchina da promuovere'}
                  </span>
                ) : (
                  <span>
                    {isEn ? 'No Panchina candidates' : 'Nessun candidato in Panchina'}
                  </span>
                )}
              </div>
            </div>

            <div className="rounded-md border border-rose-500/30 bg-[#0B0E14] p-4">
              <div className="flex items-center gap-1.5 text-xs font-medium text-rose-300/90">
                <TrendingDown className="h-3.5 w-3.5" />
                <span>{isEn ? 'Persistent Weakness' : 'Evita / Debolezza −'}</span>
              </div>
              <div className="mt-1.5 flex items-baseline gap-2 font-mono tabular-nums">
                <span className="text-2xl font-bold text-rose-400">
                  {scopedSummary.negativeCount}
                </span>
                <span className="text-[11px] text-slate-400">
                  {isEn ? 'assets (2 red mo.)' : 'asset (2 mesi −)'}
                </span>
              </div>
              <div className="mt-1.5 font-mono text-[11px] text-slate-400 tabular-nums">
                {analytics.benchCandidates.length > 0 ? (
                  <span className="text-rose-300">
                    {analytics.benchCandidates.length}{' '}
                    {isEn ? 'Titolari to bench' : 'Titolari da panchinare'}
                  </span>
                ) : (
                  <span>
                    {isEn ? 'No Titolari warnings' : 'Nessun Titolare in alert'}
                  </span>
                )}
              </div>
            </div>

            <div className="rounded-md border border-[#1E2634] bg-[#0B0E14] p-4">
              <div className="flex items-center gap-1.5 text-xs font-medium text-slate-400">
                <span>Prop Key (2w &lt; -3R)</span>
                <InfoTooltip
                  align="right"
                  text={
                    isEn
                      ? 'Per-asset triggers where 2 consecutive Mon–Fri weeks each closed strictly below -3.0 R (Backtest only).'
                      : 'Trigger per singolo asset in cui 2 settimane Lun–Ven consecutive hanno chiuso entrambe strettamente sotto -3.0 R (solo Backtest).'
                  }
                />
              </div>
              <div className="mt-1.5 flex items-baseline gap-2 font-mono tabular-nums">
                <span
                  className={`text-2xl font-bold ${
                    scopedSummary.triggersInWindow.length > 0
                      ? 'text-amber-300'
                      : 'text-slate-100'
                  }`}
                >
                  {scopedSummary.triggersInWindow.length}
                </span>
                <span className="text-[11px] text-slate-400">
                  {timeframe} · {scopedSummary.triggersAllHistory.length}{' '}
                  {isEn ? 'total' : 'storico'}
                </span>
              </div>
              <div className="mt-1.5 font-mono text-[11px] text-slate-400 tabular-nums">
                {isEn ? 'Avg W+1..W+4:' : 'Media W+1..W+4:'}{' '}
                <span
                  className={
                    scopedSummary.followThroughByRegime.all.avgTotal4WR !== null
                      ? rColorClass(scopedSummary.followThroughByRegime.all.avgTotal4WR)
                      : 'text-slate-400'
                  }
                >
                  {scopedSummary.followThroughByRegime.all.avgTotal4WR !== null
                    ? formatR(scopedSummary.followThroughByRegime.all.avgTotal4WR)
                    : '—'}
                </span>
              </div>
            </div>
          </div>

          {/* Actionable Rotation Candidates Strip */}
          {(analytics.promotionCandidates.length > 0 ||
            analytics.benchCandidates.length > 0) && (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {analytics.promotionCandidates.length > 0 ? (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-emerald-500/35 bg-emerald-500/10 px-3.5 py-2.5 text-xs">
                  <span className="font-medium text-emerald-200">
                    {isEn
                      ? 'Promote from Panchina (Positive Momentum):'
                      : 'Candidati Promozione (Panchina → Titolari):'}{' '}
                    <strong className="font-mono text-emerald-300">
                      {analytics.promotionCandidates.join(', ')}
                    </strong>
                  </span>
                  {onTogglePortfolioAsset ? (
                    <div className="flex flex-wrap gap-1.5">
                      {analytics.promotionCandidates.map((asset) => (
                        <button
                          key={asset}
                          type="button"
                          onClick={() => onTogglePortfolioAsset(asset)}
                          className="rounded border border-emerald-400/50 bg-[#0B0E14]/80 px-2 py-0.5 font-mono text-[11px] font-semibold text-emerald-300 transition-colors hover:bg-emerald-500/20"
                        >
                          + {asset}
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>
              ) : null}

              {analytics.benchCandidates.length > 0 ? (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-rose-500/35 bg-rose-500/10 px-3.5 py-2.5 text-xs">
                  <span className="font-medium text-rose-200">
                    {isEn
                      ? 'Bench Warning (Persistent Weakness):'
                      : 'Candidati Panchina (Titolari in Debolezza −):'}{' '}
                    <strong className="font-mono text-rose-300">
                      {analytics.benchCandidates.join(', ')}
                    </strong>
                  </span>
                  {onTogglePortfolioAsset ? (
                    <div className="flex flex-wrap gap-1.5">
                      {analytics.benchCandidates.map((asset) => (
                        <button
                          key={asset}
                          type="button"
                          onClick={() => onTogglePortfolioAsset(asset)}
                          className="rounded border border-rose-400/50 bg-[#0B0E14]/80 px-2 py-0.5 font-mono text-[11px] font-semibold text-rose-300 transition-colors hover:bg-rose-500/20"
                        >
                          − {asset}
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>
          )}

          {/* Best-Performing Assets Ranking Table (Titolari + Panchina) */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                  {isEn
                    ? `Best-Performing Assets Ranking (${timeframe})`
                    : isEs
                      ? `Ranking de Activos Backtest (${timeframe})`
                      : `Classifica Asset Backtest & Persistenza Mensile (${timeframe})`}
                </h3>
                <InfoTooltip
                  align="left"
                  text={
                    isEn
                      ? 'Ranked best to worst by Net R in the selected window. Status is evaluated consistently from M, M-1, and 3M Backtest history: POSITIVE when M > 0 and (M-1 > 0 or 3M Net R > 0); AVOID only after 2 consecutive negative calendar months; 1 red month is physiological drawdown (1/2 mo).'
                      : 'Ordinati dal migliore al peggiore per Net R nella finestra. Stato identico tra 1M e 3M (calcolato su M, M-1 e 3M Backtest): POSITIVO se M > 0 e (M-1 > 0 o 3M > 0); EVITA solo dopo 2 mesi consecutivi in perdita; 1 mese rosso è drawdown fisiologico (1/2 mesi).'
                  }
                />
              </div>
              <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                {visibleRankings.length} / {analytics.allBacktestAssets.length} asset ·{' '}
                {analytics.windowMonthLabels.join(' → ')}
              </span>
            </div>

            <div className="overflow-x-auto rounded-md border border-[#1E2634] bg-[#0B0E14]">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[#1E2634] bg-[#0F141D] text-slate-400">
                    <th className="px-3 py-2.5 font-medium whitespace-nowrap">#</th>
                    <th className="px-3 py-2.5 font-medium whitespace-nowrap">
                      Asset &amp; Stato
                    </th>
                    {timeframe === '1M' ? (
                      <th className="px-3 py-2.5 text-right font-medium whitespace-nowrap">
                        {priorMonthLabel} ({isEn ? 'Prev' : 'Prec.'})
                      </th>
                    ) : null}
                    {analytics.windowMonthKeys.map((mk, idx) => (
                      <th
                        key={mk}
                        className="px-3 py-2.5 text-right font-mono font-medium whitespace-nowrap"
                      >
                        {analytics.windowMonthLabels[idx]}
                      </th>
                    ))}
                    <th className="px-3 py-2.5 text-right font-medium whitespace-nowrap">
                      Totale Net R
                    </th>
                    <th className="px-3 py-2.5 text-right font-medium whitespace-nowrap">
                      Trade
                    </th>
                    <th className="px-3 py-2.5 text-right font-medium whitespace-nowrap">
                      WR %
                    </th>
                    <th className="px-3 py-2.5 text-right font-medium whitespace-nowrap">
                      Max DD
                    </th>
                    <th className="px-3 py-2.5 font-medium whitespace-nowrap">
                      {isEn ? 'Opportunity / Regime' : 'Stato / Opportunità'}
                    </th>
                    <th className="px-3 py-2.5 text-right font-medium whitespace-nowrap">
                      <span className="inline-flex items-center justify-end gap-1">
                        <span>{isEn ? 'Cont. Rate' : 'Continuità'}</span>
                        <InfoTooltip
                          align="right"
                          widthClass="w-72"
                          label={
                            isEn
                              ? 'Monthly continuation rate explanation'
                              : isEs
                                ? 'Explicación de continuidad mensual'
                                : 'Spiegazione Continuità Mensile (Persistenza)'
                          }
                          content={
                            <div className="space-y-2 whitespace-normal">
                              <div className="font-semibold text-slate-100">
                                {isEn
                                  ? 'Monthly Continuation (Persistence)'
                                  : isEs
                                    ? 'Continuidad Mensual (Persistencia)'
                                    : 'Continuità Mensile (Persistenza)'}
                              </div>
                              <div className="space-y-1.5 text-[11px] leading-snug text-slate-300">
                                <div>
                                  <span className="font-mono font-semibold text-emerald-400">
                                    +68% (15/22)
                                  </span>
                                  :{' '}
                                  {isEn
                                    ? 'Percentage of times a positive month is followed by another positive month (e.g. 15 out of 22 positive months).'
                                    : isEs
                                      ? 'Porcentaje de veces que un mes positivo va seguido de otro mes positivo (ej. 15 de 22 meses positivos).'
                                      : 'Percentuale di volte in cui un mese positivo è seguito da un altro mese positivo (es. 15 volte su 22 mesi positivi).'}
                                </div>
                                <div>
                                  <span className="font-mono font-semibold text-rose-400">
                                    -33% (4/12)
                                  </span>
                                  :{' '}
                                  {isEn
                                    ? 'Percentage of times a negative month is followed by another negative month (e.g. 4 out of 12 negative months).'
                                    : isEs
                                      ? 'Porcentaje de veces que un mes negativo va seguido de otro mes negativo (ej. 4 de 12 meses negativos).'
                                      : 'Percentuale di volte in cui un mese negativo è seguito da un altro mese negativo (es. 4 volte su 12 mesi negativi).'}
                                </div>
                              </div>
                            </div>
                          }
                        />
                      </span>
                    </th>
                    <th className="px-3 py-2.5 text-center font-medium whitespace-nowrap">
                      Trigger PK
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1E2634] font-mono tabular-nums">
                  {visibleRankings.length === 0 ? (
                    <tr>
                      <td
                        colSpan={timeframe === '1M' ? 12 : 13}
                        className="px-4 py-6 text-center font-sans text-xs text-slate-500"
                      >
                        {isEn
                          ? 'No assets in this scope.'
                          : 'Nessun asset in questo filtro.'}
                      </td>
                    </tr>
                  ) : (
                    visibleRankings.map((row) => {
                      const badge = regimeBadgeMeta(row.regime, lang);
                      return (
                        <tr
                          key={row.asset}
                          className={`transition-colors hover:bg-[#171E2B] ${
                            row.promotionCandidate
                              ? 'bg-emerald-500/[0.04]'
                              : row.benchCandidate
                                ? 'bg-rose-500/[0.04]'
                                : ''
                          }`}
                        >
                          <td className="px-3 py-2.5 text-slate-500 whitespace-nowrap">
                            {row.rank}
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap">
                            <div className="flex items-center gap-2">
                              <span className="font-bold text-slate-100">
                                {row.asset}
                              </span>
                              <span
                                className={`rounded border px-1.5 py-0.5 font-sans text-[10px] font-semibold ${
                                  row.isTitolare
                                    ? 'border-sky-500/40 bg-sky-500/15 text-sky-300'
                                    : 'border-slate-600/50 bg-slate-800/70 text-slate-300'
                                }`}
                              >
                                {row.isTitolare ? 'Titolare' : 'Panchina'}
                              </span>
                            </div>
                          </td>
                          {timeframe === '1M' ? (
                            <td
                              className={`px-3 py-2.5 text-right whitespace-nowrap ${
                                row.priorMonthR !== null
                                  ? rColorClass(row.priorMonthR)
                                  : 'text-slate-600'
                              }`}
                            >
                              {row.priorMonthR !== null
                                ? formatR(row.priorMonthR)
                                : '—'}
                            </td>
                          ) : null}
                          {row.monthlyBreakdown.map((mb) => (
                            <td
                              key={mb.monthKey}
                              className={`px-3 py-2.5 text-right whitespace-nowrap ${
                                mb.tradeCount === 0
                                  ? 'text-slate-600'
                                  : rColorClass(mb.netR)
                              }`}
                              title={`${mb.label}: ${mb.tradeCount} trade · WR ${mb.winRatePct.toFixed(1)}%`}
                            >
                              {mb.tradeCount === 0 ? '—' : formatR(mb.netR)}
                            </td>
                          ))}
                          <td
                            className={`px-3 py-2.5 text-right font-bold whitespace-nowrap ${
                              row.tradeCount === 0
                                ? 'text-slate-500'
                                : rColorClass(row.windowNetR)
                            }`}
                          >
                            {formatR(row.windowNetR)}
                          </td>
                          <td className="px-3 py-2.5 text-right text-slate-300 whitespace-nowrap">
                            {row.tradeCount}
                          </td>
                          <td className="px-3 py-2.5 text-right text-slate-200 whitespace-nowrap">
                            {row.executedCount > 0
                              ? `${row.winRatePct.toFixed(1)}%`
                              : '—'}
                          </td>
                          <td className="px-3 py-2.5 text-right text-rose-400 whitespace-nowrap">
                            {row.maxDrawdownR > 0
                              ? `-${row.maxDrawdownR.toFixed(2)} R`
                              : '0.00 R'}
                          </td>
                          <td className="px-3 py-2.5 font-sans whitespace-nowrap">
                            <div className="flex flex-col items-start gap-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span
                                  title={
                                    isEn
                                      ? `M: ${row.currentMonthNetR !== null ? formatR(row.currentMonthNetR) : '—'} · M-1: ${row.prevMonthNetR !== null ? formatR(row.prevMonthNetR) : '—'} · 3M: ${formatR(row.rolling3MNetR)}`
                                      : `M: ${row.currentMonthNetR !== null ? formatR(row.currentMonthNetR) : '—'} · M-1: ${row.prevMonthNetR !== null ? formatR(row.prevMonthNetR) : '—'} · 3M: ${formatR(row.rolling3MNetR)}`
                                  }
                                  className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-bold tracking-wide ${badge.className}`}
                                >
                                  {row.regime === 'positive' ? (
                                    <ArrowUpRight className="h-3 w-3 shrink-0" />
                                  ) : row.regime === 'negative' ? (
                                    <ArrowDownRight className="h-3 w-3 shrink-0" />
                                  ) : (
                                    <Minus className="h-3 w-3 shrink-0" />
                                  )}
                                  <span>{badge.label}</span>
                                </span>
                                {row.promotionCandidate && onTogglePortfolioAsset ? (
                                  <button
                                    type="button"
                                    onClick={() => onTogglePortfolioAsset(row.asset)}
                                    className="rounded border border-amber-400/50 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-200 transition-colors hover:bg-amber-500/25"
                                  >
                                    {isEn ? 'Promote' : 'Promuovi'}
                                  </button>
                                ) : null}
                                {row.benchCandidate && onTogglePortfolioAsset ? (
                                  <button
                                    type="button"
                                    onClick={() => onTogglePortfolioAsset(row.asset)}
                                    className="rounded border border-rose-400/50 bg-rose-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-rose-200 transition-colors hover:bg-rose-500/25"
                                  >
                                    {isEn ? 'Bench' : 'Panchina'}
                                  </button>
                                ) : null}
                              </div>
                              {row.isPhysiologicalDrawdown1Of2 ? (
                                <span className="font-mono text-[10px] text-amber-300/90">
                                  {isEn
                                    ? 'Physiological DD (1/2 mo — no bench)'
                                    : isEs
                                      ? 'Drawdown fisiológico (1/2 meses)'
                                      : 'Drawdown fisiologico (1/2 mesi — non panchinare)'}
                                </span>
                              ) : row.regime === 'negative' ? (
                                <span className="font-mono text-[10px] text-rose-300/90">
                                  {isEn
                                    ? `${row.consecutiveRedMonths} consecutive negative mo.`
                                    : isEs
                                      ? `${row.consecutiveRedMonths} meses negativos consecutivos`
                                      : `${row.consecutiveRedMonths} mesi negativi consecutivi`}
                                </span>
                              ) : null}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-right whitespace-nowrap">
                            <div className="text-[11px] leading-tight">
                              <span
                                className="text-emerald-400"
                                title="Positive month followed by positive month"
                              >
                                +{formatRate(
                                  row.continuationStats.positiveRatePct,
                                  row.continuationStats.positiveContinuations,
                                  row.continuationStats.positiveOpportunities,
                                )}
                              </span>
                              <span className="mx-1 text-slate-600">/</span>
                              <span
                                className="text-rose-400"
                                title="Negative month followed by negative month"
                              >
                                −{formatRate(
                                  row.continuationStats.negativeRatePct,
                                  row.continuationStats.negativeContinuations,
                                  row.continuationStats.negativeOpportunities,
                                )}
                              </span>
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-center whitespace-nowrap">
                            {row.triggersAllHistory > 0 ? (
                              <span
                                className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] font-semibold ${
                                  row.triggersInWindow > 0
                                    ? 'border-amber-500/50 bg-amber-500/15 text-amber-300'
                                    : 'border-[#263042] bg-[#141B27] text-slate-300'
                                }`}
                              >
                                {row.triggersInWindow}
                                <span className="text-[10px] font-normal text-slate-400">
                                  ({row.triggersAllHistory})
                                </span>
                              </span>
                            ) : (
                              <span className="text-slate-600">0</span>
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

          {/* Prop Key Method Weekly Triggers (< -3R x 2 consecutive Mon-Fri weeks) & Follow-Through */}
          <div className="space-y-3 border-t border-[#1E2634] pt-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                  {isEn
                    ? 'Prop Key Method Triggers (2 Consecutive Mon–Fri Weeks < -3R) & Follow-Through'
                    : 'Trigger Prop Key Method (2 Sett. Lun–Ven Consecutive < -3R) & Follow-Through'}
                </h3>
                <InfoTooltip
                  align="left"
                  text={
                    isEn
                      ? 'Shows every 2-week < -3R drawdown cluster per asset and the next 4 consecutive Mon–Fri weeks (W+1..W+4). Monthly regime is evaluated using strictly prior months (no look-ahead bias).'
                      : 'Mostra ogni trigger di 2 settimane consecutive < -3.0 R per asset e l’esito delle 4 settimane Lun–Ven successive (W+1..W+4). Il regime mensile è valutato sui mesi precedenti al trigger (senza look-ahead bias).'
                  }
                />
              </div>

              <div
                role="group"
                aria-label="Filtro storico trigger"
                className="inline-flex items-center rounded-md border border-[#263042] bg-[#0B0E14] p-0.5 text-[11px]"
              >
                <button
                  type="button"
                  onClick={() => setTriggerViewMode('window')}
                  className={`rounded px-2 py-0.5 font-medium transition-colors ${
                    triggerViewMode === 'window'
                      ? 'bg-amber-500 text-slate-950'
                      : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  {timeframe} ({scopedSummary.triggersInWindow.length})
                </button>
                <button
                  type="button"
                  onClick={() => setTriggerViewMode('all')}
                  className={`rounded px-2 py-0.5 font-medium transition-colors ${
                    triggerViewMode === 'all'
                      ? 'bg-amber-500 text-slate-950'
                      : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  {isEn ? 'Full History' : 'Storico Completo'} (
                  {scopedSummary.triggersAllHistory.length})
                </button>
              </div>
            </div>

            {/* Post-Trigger Follow-Through Comparison by Monthly Regime */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {(
                [
                  {
                    key: 'positive',
                    title: isEn
                      ? 'Triggers in Positive Regime'
                      : 'Post-Trigger in Regime Positivo',
                    border: 'border-emerald-500/35',
                    accent: 'text-emerald-400',
                    data: scopedSummary.followThroughByRegime.positive,
                  },
                  {
                    key: 'negative',
                    title: isEn
                      ? 'Triggers in Negative Regime'
                      : 'Post-Trigger in Regime Negativo',
                    border: 'border-rose-500/35',
                    accent: 'text-rose-400',
                    data: scopedSummary.followThroughByRegime.negative,
                  },
                  {
                    key: 'all',
                    title: isEn
                      ? 'All Historical Triggers'
                      : 'Tutti i Trigger Storici',
                    border: 'border-[#1E2634]',
                    accent: 'text-amber-300',
                    data: scopedSummary.followThroughByRegime.all,
                  },
                ] as const
              ).map((item) => (
                <div
                  key={item.key}
                  className={`rounded-md border ${item.border} bg-[#0B0E14] px-3.5 py-2.5`}
                >
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className={`font-semibold ${item.accent}`}>
                      {item.title}
                    </span>
                    <span className="font-mono text-slate-400 tabular-nums">
                      n={item.data.triggerCount}
                    </span>
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-baseline justify-between gap-2 font-mono text-xs tabular-nums">
                    <span className="text-slate-400">
                      W+1:{' '}
                      <strong
                        className={
                          item.data.avgWeek1R !== null
                            ? rColorClass(item.data.avgWeek1R)
                            : 'text-slate-500'
                        }
                      >
                        {item.data.avgWeek1R !== null
                          ? formatR(item.data.avgWeek1R)
                          : '—'}
                      </strong>
                    </span>
                    <span className="text-slate-400">
                      4W:{' '}
                      <strong
                        className={
                          item.data.avgTotal4WR !== null
                            ? rColorClass(item.data.avgTotal4WR)
                            : 'text-slate-500'
                        }
                      >
                        {item.data.avgTotal4WR !== null
                          ? formatR(item.data.avgTotal4WR)
                          : '—'}
                      </strong>
                    </span>
                    <span className="text-[11px] text-slate-300">
                      {item.data.positiveFollowThroughPct !== null
                        ? `${item.data.positiveFollowThroughPct.toFixed(0)}% > 0R`
                        : '—'}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            {activeTriggers.length === 0 ? (
              <div className="rounded-md border border-[#1E2634] bg-[#0B0E14] px-4 py-3 text-xs text-slate-400">
                {isEn
                  ? 'No 2-consecutive-week < -3.0 R triggers detected in this selection.'
                  : 'Nessun trigger (2 settimane consecutive Lun–Ven < -3.0 R) rilevato nella selezione corrente.'}
              </div>
            ) : (
              <div className="overflow-x-auto rounded-md border border-[#1E2634] bg-[#0B0E14]">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#1E2634] bg-[#0F141D] text-slate-400">
                      <th className="px-3 py-2 font-medium whitespace-nowrap">
                        Asset
                      </th>
                      <th className="px-3 py-2 font-medium whitespace-nowrap">
                        W-1 (Lun–Ven)
                      </th>
                      <th className="px-3 py-2 font-medium whitespace-nowrap">
                        W0 (Lun–Ven)
                      </th>
                      <th className="px-3 py-2 text-right font-medium whitespace-nowrap">
                        Trigger Tot
                      </th>
                      <th className="px-3 py-2 font-medium whitespace-nowrap">
                        {isEn ? 'Regime at Trigger' : 'Regime Mensile'}
                      </th>
                      <th className="px-3 py-2 text-right font-medium whitespace-nowrap">
                        W+1
                      </th>
                      <th className="px-3 py-2 text-right font-medium whitespace-nowrap">
                        W+2
                      </th>
                      <th className="px-3 py-2 text-right font-medium whitespace-nowrap">
                        W+3
                      </th>
                      <th className="px-3 py-2 text-right font-medium whitespace-nowrap">
                        W+4
                      </th>
                      <th className="px-3 py-2 text-right font-medium whitespace-nowrap">
                        Tot Follow-Through
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1E2634] font-mono tabular-nums">
                    {activeTriggers.map((tr) => {
                      const regMeta = regimeBadgeMeta(tr.regimeAtTrigger, lang);
                      return (
                        <tr
                          key={tr.id}
                          className="transition-colors hover:bg-[#171E2B]"
                        >
                          <td className="px-3 py-2 whitespace-nowrap">
                            <span className="font-bold text-slate-100">
                              {tr.asset}
                            </span>
                            <span className="ml-1.5 font-sans text-[10px] text-slate-400">
                              {tr.isTitolare ? 'Tit.' : 'Pan.'}
                            </span>
                          </td>
                          <td className="px-3 py-2 text-slate-300 whitespace-nowrap">
                            {formatDisplayDate(tr.week1Start)}{' '}
                            <span className="text-rose-400 font-semibold">
                              ({formatR(tr.week1NetR)})
                            </span>
                          </td>
                          <td className="px-3 py-2 text-slate-300 whitespace-nowrap">
                            {formatDisplayDate(tr.week2Start)}{' '}
                            <span className="text-rose-400 font-semibold">
                              ({formatR(tr.week2NetR)})
                            </span>
                          </td>
                          <td className="px-3 py-2 text-right font-bold text-rose-400 whitespace-nowrap">
                            {formatR(tr.combinedTriggerR)}
                          </td>
                          <td className="px-3 py-2 font-sans whitespace-nowrap">
                            <span
                              className={`inline-flex rounded border px-1.5 py-0.5 text-[10px] font-semibold ${regMeta.className}`}
                            >
                              {regMeta.shortLabel}
                            </span>
                          </td>
                          {tr.followThroughWeeks.map((fw) => (
                            <td
                              key={fw.offset}
                              className={`px-3 py-2 text-right whitespace-nowrap ${
                                fw.netR === null
                                  ? 'text-slate-600'
                                  : fw.tradeCount === 0
                                    ? 'text-slate-500'
                                    : rColorClass(fw.netR)
                              }`}
                              title={`${formatDisplayDate(fw.weekStart)}–${formatDisplayDate(fw.weekEnd)} (${fw.tradeCount} trade)`}
                            >
                              {fw.netR === null ? '—' : formatR(fw.netR)}
                            </td>
                          ))}
                          <td
                            className={`px-3 py-2 text-right font-bold whitespace-nowrap ${
                              tr.followThroughWeeksObserved === 0
                                ? 'text-slate-500'
                                : rColorClass(tr.followThroughTotalR)
                            }`}
                          >
                            {tr.followThroughWeeksObserved === 0
                              ? '—'
                              : formatR(tr.followThroughTotalR)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Simultaneous Portfolio-Wide Drawdown Streaks (Original Akinator Scan, Strict Mon-Fri < -3R) */}
          <div className="space-y-3 border-t border-[#1E2634] pt-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                  {isEn
                    ? 'Simultaneous Titolari Drawdown Scan (Mon–Fri, Every Active Asset < -3.0 R)'
                    : 'Scansione Simultanea Titolari (Lun–Ven, Ogni Asset Attivo < -3.0 R)'}
                </h3>
                <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                  {scan.totalWeeksScanned} {t.akinator.weeksPlural} · Max{' '}
                  <strong
                    className={
                      isCritical
                        ? 'text-rose-400'
                        : scan.maxConsecutiveStreak >= 2
                          ? 'text-amber-400'
                          : 'text-emerald-400'
                    }
                  >
                    {scan.maxConsecutiveStreak}
                  </strong>
                </span>
              </div>
              <span className="font-mono text-[11px] text-slate-400">
                {scan.latestStreakStatus}
              </span>
            </div>

            {sortedStreaks.length > 0 ? (
              <div className="divide-y divide-[#1E2634] rounded-md border border-[#1E2634] bg-[#0B0E14]">
                {sortedStreaks.map((streak) => {
                  const streakCombinedR = roundTo(
                    streak.weeks.reduce((sum, w) => sum + w.totalWeekR, 0),
                    2,
                  );
                  const perAssetStreakSummary = scan.trackedAssets
                    .map((asset) => {
                      const assetSum = roundTo(
                        streak.weeks.reduce(
                          (sum, w) => sum + (w.assetNetR[asset] ?? 0),
                          0,
                        ),
                        2,
                      );
                      return `${asset}: ${formatR(assetSum)}`;
                    })
                    .join(' · ');

                  return (
                    <div
                      key={streak.id}
                      className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 px-4 py-2.5 text-xs font-mono tabular-nums"
                    >
                      <div className="flex flex-wrap items-center gap-2.5">
                        <span
                          className={`font-bold ${
                            streak.length >= 3 ? 'text-rose-400' : 'text-amber-400'
                          }`}
                        >
                          {streak.length} {t.akinator.consecutiveWeeks}
                        </span>
                        <span aria-hidden="true" className="text-slate-600">
                          ·
                        </span>
                        <span className="text-slate-200">
                          {formatDisplayDate(streak.startDate)} →{' '}
                          {formatDisplayDate(streak.endDate)}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-3">
                        <span className="text-[11px] text-slate-400">
                          {perAssetStreakSummary}
                        </span>
                        <span className="font-semibold text-rose-400">
                          {formatR(streakCombinedR)}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="rounded-md border border-[#1E2634] bg-[#0B0E14] px-4 py-2.5 text-xs text-slate-400">
                {sortedQualifyingWeeks.length > 0
                  ? t.akinator.noStreaksFound
                  : t.akinator.noQualifyingWeeksFound}
              </div>
            )}

            {sortedQualifyingWeeks.length > 0 ? (
              <div className="overflow-x-auto rounded-md border border-[#1E2634] bg-[#0B0E14]">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#1E2634] bg-[#0F141D] text-slate-400">
                      <th className="px-3.5 py-2 font-medium whitespace-nowrap">
                        {isEn ? 'Week (Mon–Fri)' : 'Settimana (Lun–Ven)'}
                      </th>
                      <th className="px-3.5 py-2 font-medium whitespace-nowrap">
                        {t.akinator.statusColumn}
                      </th>
                      {scan.trackedAssets.map((asset) => (
                        <th
                          key={asset}
                          className="px-3.5 py-2 text-right font-mono font-medium whitespace-nowrap"
                        >
                          {asset}
                        </th>
                      ))}
                      <th className="px-3.5 py-2 text-right font-medium whitespace-nowrap">
                        {t.akinator.combinedTotalColumn}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1E2634] font-mono tabular-nums">
                    {sortedQualifyingWeeks.map((wk) => {
                      const streakLen = streakLengthByWeekKey.get(wk.weekKey);
                      return (
                        <tr
                          key={wk.weekKey}
                          className="transition-colors hover:bg-[#171E2B]"
                        >
                          <td className="px-3.5 py-2 text-slate-200 whitespace-nowrap">
                            {formatDisplayDate(wk.weekStart)} –{' '}
                            {formatDisplayDate(wk.weekEnd)}
                          </td>
                          <td className="px-3.5 py-2 font-sans whitespace-nowrap">
                            {streakLen ? (
                              <span
                                className={`font-medium ${
                                  streakLen >= 3 ? 'text-rose-400' : 'text-amber-400'
                                }`}
                              >
                                {t.akinator.streakBadgePrefix} {streakLen}{' '}
                                {t.akinator.weeksPlural.toLowerCase()}
                              </span>
                            ) : (
                              <span className="text-slate-400">
                                {t.akinator.singleWeekLabel}
                              </span>
                            )}
                          </td>
                          {scan.trackedAssets.map((asset) => {
                            const val = wk.assetNetR[asset] ?? 0;
                            return (
                              <td
                                key={asset}
                                className="px-3.5 py-2 text-right text-rose-400 whitespace-nowrap"
                              >
                                {formatR(val)}
                              </td>
                            );
                          })}
                          <td className="px-3.5 py-2 text-right font-semibold text-rose-300 whitespace-nowrap">
                            {formatR(wk.totalWeekR)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  {sortedQualifyingWeeks.length > 1 ? (
                    <tfoot>
                      <tr className="border-t border-[#263042] bg-[#121721]/80 font-mono tabular-nums">
                        <td
                          colSpan={2}
                          className="px-3.5 py-2 font-sans text-xs font-semibold text-slate-300 whitespace-nowrap"
                        >
                          {t.akinator.combinedTotalColumn} ({sortedQualifyingWeeks.length}{' '}
                          {t.akinator.weeksPlural})
                        </td>
                        {scan.trackedAssets.map((asset) => (
                          <td
                            key={asset}
                            className="px-3.5 py-2 text-right font-semibold text-rose-300 whitespace-nowrap"
                          >
                            {formatR(qualifyingTotalsByAsset[asset] ?? 0)}
                          </td>
                        ))}
                        <td className="px-3.5 py-2 text-right font-bold text-rose-300 whitespace-nowrap">
                          {formatR(qualifyingGrandTotal)}
                        </td>
                      </tr>
                    </tfoot>
                  ) : null}
                </table>
              </div>
            ) : null}
          </div>
        </div>
      )}
    </section>
    </>
  );
});
