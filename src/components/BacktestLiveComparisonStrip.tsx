import { memo, useMemo, useState } from 'react';
import { GitCompareArrows } from 'lucide-react';
import type { Language, TradeRecord } from '../types/trading';
import { isPausaLavoroTrade } from '../utils/aiDisciplineCoach';
import {
  calculateContinuationStatsFromTrades,
  calculatePerformanceStats,
  countMonFriCalendarWeeks,
  formatDisplayDate,
  formatR,
} from '../utils/calculations';
import { InfoTooltip } from './InfoTooltip';

interface BacktestLiveComparisonStripProps {
  backtestTrades: TradeRecord[];
  liveTrades: TradeRecord[];
  lang: Language;
  selectedSetup: string;
  assetFilter: string;
}

function formatContRate(
  pct: number | null,
  hits: number,
  opps: number,
): string {
  if (pct === null || !Number.isFinite(pct) || opps <= 0) return '—';
  return `${pct.toFixed(0)}% (${hits}/${opps})`;
}

export const BacktestLiveComparisonStrip = memo(
  function BacktestLiveComparisonStrip({
    backtestTrades,
    liveTrades,
    lang,
    selectedSetup,
    assetFilter,
  }: BacktestLiveComparisonStripProps) {
    // Default OFF so the strip stays collapsed to a single slim bar
    const [enabled, setEnabled] = useState(false);

    const isEn = lang === 'en';
    const isEs = lang === 'es';

    // Earliest valid ISO date in Journal Reale (respecting active filters, ignoring empty/invalid/deleted records)
    const startDate = useMemo<string | null>(() => {
      let minDate: string | null = null;
      for (const tr of liveTrades) {
        if (tr.category !== 'live') continue;
        if (!/^\d{4}-\d{2}-\d{2}$/.test(tr.date)) continue;
        if (minDate === null || tr.date < minDate) {
          minDate = tr.date;
        }
      }
      return minDate;
    }, [liveTrades]);

    const isActive = enabled && startDate !== null;

    const comparison = useMemo(() => {
      if (!isActive || !startDate) return null;

      const btAligned = backtestTrades.filter(
        (tr) =>
          tr.category === 'backtest' &&
          /^\d{4}-\d{2}-\d{2}$/.test(tr.date) &&
          tr.date >= startDate,
      );
      const liveAligned = liveTrades.filter(
        (tr) =>
          tr.category === 'live' &&
          !isPausaLavoroTrade(tr) &&
          /^\d{4}-\d{2}-\d{2}$/.test(tr.date) &&
          tr.date >= startDate,
      );

      let maxDate = startDate;
      btAligned.forEach((tr) => {
        if (tr.date > maxDate) maxDate = tr.date;
      });
      liveAligned.forEach((tr) => {
        if (tr.date > maxDate) maxDate = tr.date;
      });

      const weeksCount = countMonFriCalendarWeeks(startDate, maxDate);

      return {
        btStats: calculatePerformanceStats(btAligned),
        liveStats: calculatePerformanceStats(liveAligned),
        btCont: calculateContinuationStatsFromTrades(btAligned),
        liveCont: calculateContinuationStatsFromTrades(liveAligned),
        endDate: maxDate,
        weeksCount,
      };
    }, [isActive, startDate, backtestTrades, liveTrades]);

    const toggleLabel = isEn
      ? 'Compare from Live'
      : isEs
        ? 'Comparar desde Live'
        : 'Confronta dal Reale';

    const activeBadge = startDate
      ? isEn
        ? `From ${formatDisplayDate(startDate)}`
        : isEs
          ? `Desde ${formatDisplayDate(startDate)}`
          : `Dal ${formatDisplayDate(startDate)}`
      : null;

    const noLiveText = isEn
      ? 'No valid trades in Live Journal'
      : isEs
        ? 'Sin trades válidos en Journal Reale'
        : 'Nessun trade valido in Journal Reale';

    const weekUnit = isEn ? '/ wk' : isEs ? '/ sem' : '/ sett';
    const formatPerWeek = (count: number, weeks: number) =>
      weeks > 0 && Number.isFinite(count / weeks)
        ? `${(count / weeks).toFixed(1)} ${weekUnit}`
        : '—';

    const activeFilterTag = [
      selectedSetup !== 'ALL' ? selectedSetup : null,
      assetFilter !== 'ALL' ? assetFilter : null,
    ]
      .filter(Boolean)
      .join(' · ');

    return (
      <section
        aria-label={toggleLabel}
        className="overflow-hidden rounded-lg border border-[#1E2634] bg-[#121721] shadow-sm"
      >
        {/* Slim header bar (single row when OFF) */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 px-4 py-2.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <GitCompareArrows className="h-3.5 w-3.5 text-emerald-400" />
            <span className="text-xs font-semibold text-slate-200">
              {isEn
                ? 'Backtest vs Live Journal'
                : isEs
                  ? 'Backtest vs Journal Reale'
                  : 'Confronto Backtest vs Journal Reale'}
            </span>

            <button
              type="button"
              disabled={!startDate}
              aria-pressed={isActive}
              title={!startDate ? noLiveText : activeBadge ?? undefined}
              onClick={() => {
                if (!startDate) return;
                setEnabled((prev) => !prev);
              }}
              className={`rounded-md border px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                !startDate
                  ? 'cursor-not-allowed border-[#263042] bg-[#0B0E14] text-slate-500 opacity-70'
                  : isActive
                    ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300 shadow-xs'
                    : 'border-[#263042] bg-[#0B0E14] text-slate-300 hover:border-emerald-500/40 hover:text-emerald-200'
              }`}
            >
              {toggleLabel}
            </button>

            {isActive && activeBadge ? (
              <span
                title={
                  comparison?.endDate
                    ? `${formatDisplayDate(startDate)} → ${formatDisplayDate(comparison.endDate)}`
                    : undefined
                }
                className="rounded border border-emerald-500/35 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] font-medium text-emerald-300 tabular-nums whitespace-nowrap"
              >
                {activeBadge}
              </span>
            ) : !startDate ? (
              <span className="rounded border border-amber-500/35 bg-amber-500/10 px-2 py-0.5 font-mono text-[10px] text-amber-300/90 whitespace-nowrap">
                {noLiveText}
              </span>
            ) : null}
          </div>

          <div className="flex items-center gap-2 text-[11px] text-slate-400">
            {isActive && comparison ? (
              <span className="font-mono tabular-nums">
                {comparison.weeksCount > 0
                  ? isEn
                    ? `${comparison.weeksCount} Mon–Fri ${comparison.weeksCount === 1 ? 'wk' : 'wks'}`
                    : isEs
                      ? `${comparison.weeksCount} sem. Lun–Vie`
                      : `${comparison.weeksCount} sett. Lun–Ven`
                  : '—'}
                {activeFilterTag ? ` · ${activeFilterTag}` : ''}
              </span>
            ) : activeFilterTag ? (
              <span className="font-mono text-slate-500">{activeFilterTag}</span>
            ) : null}
            <InfoTooltip
              align="right"
              text={
                isEn
                  ? 'Aligns Backtest and Live Journal starting strictly from the earliest valid Live Journal trade date (respecting active Strategy, Asset, and Portfolio filters). Does not modify the full Backtest cards below or Akinator.'
                  : isEs
                    ? 'Alinea Backtest y Journal Reale desde la primera fecha válida en Journal Reale (respetando filtros de Estrategia, Activo y Portfolio). No modifica las tarjetas inferiores ni Akinator.'
                    : 'Allinea Backtest e Journal Reale partendo dalla prima data valida in Journal Reale (rispettando Strategia, Asset e Portfolio attivi). Non modifica le card storiche sottostanti né Akinator.'
              }
            />
          </div>
        </div>

        {/* Expanded compact single-row comparison grid (shown only when toggle is ON) */}
        {isActive && comparison ? (
          <div className="border-t border-[#1E2634] bg-[#0B0E14]/70 px-4 py-3">
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 xl:grid-cols-7">
              {/* 1. Trade Totali */}
              <div className="rounded-md border border-[#1E2634] bg-[#121721] px-3 py-2">
                <div className="text-[10px] font-medium uppercase tracking-wide text-slate-400">
                  {isEn ? 'Total Trades' : isEs ? 'Trades Totales' : 'Trade Totali'}
                </div>
                <div className="mt-1.5 space-y-1 font-mono text-xs tabular-nums">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-sans text-[10px] text-emerald-400/90">BT</span>
                    <span className="font-bold text-slate-100">
                      {comparison.btStats.totalTrades}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-sans text-[10px] text-sky-400/90">Live</span>
                    <span className="font-bold text-slate-100">
                      {comparison.liveStats.totalTrades}
                    </span>
                  </div>
                </div>
              </div>

              {/* 2. Win Rate % */}
              <div className="rounded-md border border-[#1E2634] bg-[#121721] px-3 py-2">
                <div className="text-[10px] font-medium uppercase tracking-wide text-slate-400">
                  Win Rate %
                </div>
                <div className="mt-1.5 space-y-1 font-mono text-xs tabular-nums">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-sans text-[10px] text-emerald-400/90">BT</span>
                    <span className="font-bold text-slate-100">
                      {comparison.btStats.executedTradesCount > 0
                        ? `${comparison.btStats.winRatePct.toFixed(1)}%`
                        : '—'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-sans text-[10px] text-sky-400/90">Live</span>
                    <span className="font-bold text-slate-100">
                      {comparison.liveStats.executedTradesCount > 0
                        ? `${comparison.liveStats.winRatePct.toFixed(1)}%`
                        : '—'}
                    </span>
                  </div>
                </div>
              </div>

              {/* 3. R:R Medio */}
              <div className="rounded-md border border-[#1E2634] bg-[#121721] px-3 py-2">
                <div className="text-[10px] font-medium uppercase tracking-wide text-slate-400">
                  {isEn ? 'Avg R:R' : 'R:R Medio'}
                </div>
                <div className="mt-1.5 space-y-1 font-mono text-xs tabular-nums">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-sans text-[10px] text-emerald-400/90">BT</span>
                    <span className="font-bold text-slate-100">
                      {comparison.btStats.executedTradesCount === 0
                        ? '—'
                        : comparison.btStats.payoffRatio === null
                          ? 'Max'
                          : `${comparison.btStats.payoffRatio.toFixed(2)} : 1`}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-sans text-[10px] text-sky-400/90">Live</span>
                    <span className="font-bold text-slate-100">
                      {comparison.liveStats.executedTradesCount === 0
                        ? '—'
                        : comparison.liveStats.payoffRatio === null
                          ? 'Max'
                          : `${comparison.liveStats.payoffRatio.toFixed(2)} : 1`}
                    </span>
                  </div>
                </div>
              </div>

              {/* 4. Profit Factor */}
              <div className="rounded-md border border-[#1E2634] bg-[#121721] px-3 py-2">
                <div className="text-[10px] font-medium uppercase tracking-wide text-slate-400">
                  Profit Factor
                </div>
                <div className="mt-1.5 space-y-1 font-mono text-xs tabular-nums">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-sans text-[10px] text-emerald-400/90">BT</span>
                    <span className="font-bold text-slate-100">
                      {comparison.btStats.executedTradesCount === 0
                        ? '—'
                        : comparison.btStats.profitFactorInfinite
                          ? 'Max'
                          : comparison.btStats.profitFactor.toFixed(2)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-sans text-[10px] text-sky-400/90">Live</span>
                    <span className="font-bold text-slate-100">
                      {comparison.liveStats.executedTradesCount === 0
                        ? '—'
                        : comparison.liveStats.profitFactorInfinite
                          ? 'Max'
                          : comparison.liveStats.profitFactor.toFixed(2)}
                    </span>
                  </div>
                </div>
              </div>

              {/* 5. Expectancy (Avg R) */}
              <div className="rounded-md border border-[#1E2634] bg-[#121721] px-3 py-2">
                <div className="text-[10px] font-medium uppercase tracking-wide text-slate-400">
                  Expectancy (Avg R)
                </div>
                <div className="mt-1.5 space-y-1 font-mono text-xs tabular-nums">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-sans text-[10px] text-emerald-400/90">BT</span>
                    <span
                      className={`font-bold ${
                        comparison.btStats.executedTradesCount === 0
                          ? 'text-slate-400'
                          : comparison.btStats.avgRExcludingUf >= 0
                            ? 'text-emerald-400'
                            : 'text-rose-400'
                      }`}
                    >
                      {comparison.btStats.executedTradesCount > 0
                        ? formatR(comparison.btStats.avgRExcludingUf)
                        : '—'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-sans text-[10px] text-sky-400/90">Live</span>
                    <span
                      className={`font-bold ${
                        comparison.liveStats.executedTradesCount === 0
                          ? 'text-slate-400'
                          : comparison.liveStats.avgRExcludingUf >= 0
                            ? 'text-sky-400'
                            : 'text-rose-400'
                      }`}
                    >
                      {comparison.liveStats.executedTradesCount > 0
                        ? formatR(comparison.liveStats.avgRExcludingUf)
                        : '—'}
                    </span>
                  </div>
                </div>
              </div>

              {/* 6. Trade / Settimana (Mon–Fri calendar weeks from start date) */}
              <div className="rounded-md border border-[#1E2634] bg-[#121721] px-3 py-2">
                <div className="text-[10px] font-medium uppercase tracking-wide text-slate-400">
                  {isEn
                    ? 'Trades / Week'
                    : isEs
                      ? 'Trades / Sem.'
                      : 'Trade / Settimana'}
                </div>
                <div className="mt-1.5 space-y-1 font-mono text-xs tabular-nums">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-sans text-[10px] text-emerald-400/90">BT</span>
                    <span className="font-bold text-slate-100">
                      {formatPerWeek(
                        comparison.btStats.totalTrades,
                        comparison.weeksCount,
                      )}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-sans text-[10px] text-sky-400/90">Live</span>
                    <span className="font-bold text-slate-100">
                      {formatPerWeek(
                        comparison.liveStats.totalTrades,
                        comparison.weeksCount,
                      )}
                    </span>
                  </div>
                </div>
              </div>

              {/* 7. Continuità (exact same logic as Akinator) */}
              <div className="rounded-md border border-[#1E2634] bg-[#121721] px-3 py-2">
                <div className="text-[10px] font-medium uppercase tracking-wide text-slate-400">
                  {isEn ? 'Continuity' : isEs ? 'Continuidad' : 'Continuità'}
                </div>
                <div className="mt-1.5 space-y-1 font-mono text-xs tabular-nums">
                  <div
                    className="flex items-center justify-between gap-1.5"
                    title={`BT +→+: ${formatContRate(
                      comparison.btCont.positiveRatePct,
                      comparison.btCont.positiveContinuations,
                      comparison.btCont.positiveOpportunities,
                    )} · −→−: ${formatContRate(
                      comparison.btCont.negativeRatePct,
                      comparison.btCont.negativeContinuations,
                      comparison.btCont.negativeOpportunities,
                    )}`}
                  >
                    <span className="font-sans text-[10px] text-emerald-400/90">BT</span>
                    <span className="font-bold whitespace-nowrap">
                      <span className="text-emerald-400">
                        {comparison.btCont.positiveRatePct !== null
                          ? `+${comparison.btCont.positiveRatePct.toFixed(0)}%`
                          : '+—'}
                      </span>
                      <span className="mx-0.5 text-slate-600">/</span>
                      <span className="text-rose-400">
                        {comparison.btCont.negativeRatePct !== null
                          ? `−${comparison.btCont.negativeRatePct.toFixed(0)}%`
                          : '−—'}
                      </span>
                    </span>
                  </div>
                  <div
                    className="flex items-center justify-between gap-1.5"
                    title={`Live +→+: ${formatContRate(
                      comparison.liveCont.positiveRatePct,
                      comparison.liveCont.positiveContinuations,
                      comparison.liveCont.positiveOpportunities,
                    )} · −→−: ${formatContRate(
                      comparison.liveCont.negativeRatePct,
                      comparison.liveCont.negativeContinuations,
                      comparison.liveCont.negativeOpportunities,
                    )}`}
                  >
                    <span className="font-sans text-[10px] text-sky-400/90">Live</span>
                    <span className="font-bold whitespace-nowrap">
                      <span className="text-emerald-400">
                        {comparison.liveCont.positiveRatePct !== null
                          ? `+${comparison.liveCont.positiveRatePct.toFixed(0)}%`
                          : '+—'}
                      </span>
                      <span className="mx-0.5 text-slate-600">/</span>
                      <span className="text-rose-400">
                        {comparison.liveCont.negativeRatePct !== null
                          ? `−${comparison.liveCont.negativeRatePct.toFixed(0)}%`
                          : '−—'}
                      </span>
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        ) : null}
      </section>
    );
  },
);
