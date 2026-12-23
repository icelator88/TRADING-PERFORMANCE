import { memo, useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Sparkles,
} from 'lucide-react';
import type { Language, PerformanceStats, TradeRecord } from '../types/trading';
import {
  computeDisciplineMetrics,
  type DisciplineErrorEntry,
  type LastMistakeInfo,
  requestAiDisciplineCoachFeedback,
} from '../utils/aiDisciplineCoach';
import { formatDisplayDate, formatR, roundTo, todayIsoDate } from '../utils/calculations';
import { InfoTooltip } from './InfoTooltip';

interface AiDisciplineCoachCardProps {
  lang: Language;
  assetFilter: string;
  selectedSetup: string;
  rangeMode: 'live_period' | 'all_backtest';
  liveStartDate: string | null;
  liveStartDateByAsset?: Map<string, string>;
  liveStats: PerformanceStats;
  backtestStats: PerformanceStats;
  liveTrades: TradeRecord[];
  backtestTrades: TradeRecord[];
  missedTrades: TradeRecord[];
  onLastMistakeClick?: (mistake: LastMistakeInfo) => void;
}

export const AiDisciplineCoachCard = memo(function AiDisciplineCoachCard({
  lang,
  assetFilter,
  selectedSetup,
  rangeMode,
  liveStartDate,
  liveStartDateByAsset,
  liveStats,
  backtestStats,
  liveTrades,
  backtestTrades,
  missedTrades,
  onLastMistakeClick,
}: AiDisciplineCoachCardProps) {
  const [loading, setLoading] = useState(false);
  const [bullets, setBullets] = useState<string[]>([]);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [errorLogOpen, setErrorLogOpen] = useState(true);
  const [errorLogScope, setErrorLogScope] = useState<'current_month' | 'all'>(
    'current_month',
  );
  const [activeErrorBadgeKey, setActiveErrorBadgeKey] = useState<string | null>(
    null,
  );

  const metrics = useMemo(
    () =>
      computeDisciplineMetrics({
        liveTrades,
        backtestTrades,
        missedTrades,
        liveStats,
        backtestStats,
        liveStartDateByAsset,
      }),
    [liveTrades, backtestTrades, missedTrades, liveStats, backtestStats, liveStartDateByAsset],
  );

  const currentMonthKey = useMemo(() => todayIsoDate().slice(0, 7), []);
  const currentMonthLabel = useMemo(() => {
    const [y, m] = currentMonthKey.split('-').map(Number);
    const dt = new Date(Date.UTC(y, (m || 1) - 1, 1));
    const locale = lang === 'en' ? 'en-GB' : lang === 'es' ? 'es-ES' : 'it-IT';
    try {
      const formatted = dt.toLocaleDateString(locale, {
        month: 'long',
        year: 'numeric',
        timeZone: 'UTC',
      });
      return formatted.charAt(0).toUpperCase() + formatted.slice(1);
    } catch {
      return currentMonthKey;
    }
  }, [currentMonthKey, lang]);

  const currentMonthErrors = useMemo(
    () =>
      metrics.errorLog.filter((entry) =>
        entry.date.startsWith(currentMonthKey),
      ),
    [metrics.errorLog, currentMonthKey],
  );

  const displayedErrors =
    errorLogScope === 'current_month' ? currentMonthErrors : metrics.errorLog;

  const humanErrorSummary = useMemo(() => {
    let netR = 0;
    let negativeR = 0;
    let positiveR = 0;
    for (const entry of metrics.errorLog) {
      netR = roundTo(netR + entry.rImpact, 2);
      if (entry.rImpact < 0) negativeR = roundTo(negativeR + entry.rImpact, 2);
      else if (entry.rImpact > 0) positiveR = roundTo(positiveR + entry.rImpact, 2);
    }
    return { netR, negativeR, positiveR };
  }, [metrics.errorLog]);

  interface ErrorBreakdownBadge {
    key: string;
    kind: DisciplineErrorEntry['kind'];
    label: string;
    count: number;
    rTotal: number;
    entries: DisciplineErrorEntry[];
  }

  const errorBreakdownBadges = useMemo<ErrorBreakdownBadge[]>(() => {
    const groups = new Map<DisciplineErrorEntry['kind'], ErrorBreakdownBadge>();
    const addToGroup = (
      kind: DisciplineErrorEntry['kind'],
      entry: DisciplineErrorEntry,
    ) => {
      const existing = groups.get(kind);
      if (existing) {
        existing.count += 1;
        existing.rTotal = roundTo(existing.rTotal + entry.rImpact, 2);
        existing.entries.push(entry);
      } else {
        groups.set(kind, {
          key: kind,
          kind,
          label: '',
          count: 1,
          rTotal: roundTo(entry.rImpact, 2),
          entries: [entry],
        });
      }
    };

    for (const entry of metrics.errorLog) {
      if (
        entry.kind === 'missed' ||
        entry.kind === 'discrepancy' ||
        entry.kind === 'extra'
      ) {
        addToGroup(entry.kind, entry);
      } else {
        addToGroup('note_error', entry);
      }
    }

    const order: DisciplineErrorEntry['kind'][] = [
      'missed',
      'discrepancy',
      'extra',
      'note_error',
    ];

    const labelsByLang: Record<
      Language,
      Record<DisciplineErrorEntry['kind'], string>
    > = {
      it: {
        missed: 'Non Presi',
        discrepancy: 'Discrepanze Esito',
        extra: 'Extra',
        note_error: 'Note / Altro',
      },
      en: {
        missed: 'Missed',
        discrepancy: 'Outcome Discrepancies',
        extra: 'Extra',
        note_error: 'Notes / Other',
      },
      es: {
        missed: 'No Tomadas',
        discrepancy: 'Discrepancias',
        extra: 'Extra',
        note_error: 'Notas / Otro',
      },
    };

    const labels = labelsByLang[lang] ?? labelsByLang.it;

    const formatBadgeImpact = (
      kind: DisciplineErrorEntry['kind'],
      rTotal: number,
    ): string => {
      if (rTotal === 0) return '0.00 R';
      const absStr = Math.abs(rTotal).toFixed(2);
      const posStr = `+${rTotal.toFixed(2)}`;

      if (lang === 'en') {
        if (rTotal > 0) {
          return kind === 'extra'
            ? `${posStr} R gained`
            : `${posStr} R saved`;
        }
        return kind === 'missed'
          ? `${absStr} R missed`
          : `${absStr} R lost`;
      }

      if (lang === 'es') {
        if (rTotal > 0) {
          return kind === 'extra'
            ? `${posStr} R ganados`
            : `${posStr} R ahorrados`;
        }
        return kind === 'missed'
          ? `${absStr} R perdidos`
          : `${absStr} R perdido`;
      }

      if (rTotal > 0) {
        return kind === 'extra'
          ? `${posStr} R guadagnati`
          : `${posStr} R risparmiati`;
      }
      if (kind === 'missed') {
        return `${absStr} R mancati`;
      }
      return Math.abs(rTotal) > 1 ? `${absStr} R persi` : `${absStr} R perso`;
    };

    return order
      .map((kind) => groups.get(kind))
      .filter((g): g is ErrorBreakdownBadge => Boolean(g && g.count > 0))
      .map((g) => ({
        ...g,
        label: `${g.count} ${labels[g.kind]} (${formatBadgeImpact(g.kind, g.rTotal)})`,
      }));
  }, [metrics.errorLog, lang]);

  const highlightedErrorIdSet = useMemo(() => {
    if (!activeErrorBadgeKey) return new Set<string>();
    const found = errorBreakdownBadges.find((b) => b.key === activeErrorBadgeKey);
    if (!found) return new Set<string>();
    return new Set(found.entries.map((e) => `${e.category}_${e.id}_${e.kind}`));
  }, [activeErrorBadgeKey, errorBreakdownBadges]);

  const handleToggleBreakdownBadge = (badge: ErrorBreakdownBadge) => {
    if (activeErrorBadgeKey === badge.key) {
      setActiveErrorBadgeKey(null);
      return;
    }
    setActiveErrorBadgeKey(badge.key);
    setErrorLogOpen(true);
    const hasOutsideCurrentMonth = badge.entries.some(
      (entry) => !entry.date.startsWith(currentMonthKey),
    );
    if (hasOutsideCurrentMonth) {
      setErrorLogScope('all');
    }
  };

  const getErrorBadgeClasses = (kind: DisciplineErrorEntry['kind']): string => {
    if (kind === 'discrepancy') {
      return 'border-amber-500/40 bg-amber-500/15 text-amber-200';
    }
    if (kind === 'missed') {
      return 'border-sky-500/40 bg-sky-500/15 text-sky-200';
    }
    return 'border-rose-500/40 bg-rose-500/15 text-rose-200';
  };

  const scopeKey = `${assetFilter}|${selectedSetup}|${rangeMode}|${backtestTrades.length}|${liveTrades.length}|${missedTrades.length}`;
  useEffect(() => {
    setBullets([]);
    setErrorMessage(null);
    setActiveErrorBadgeKey(null);
  }, [scopeKey]);

  const handleAnalyzeWithAi = async () => {
    if (loading || !metrics.hasData) return;
    setLoading(true);
    setErrorMessage(null);

    try {
      const result = await requestAiDisciplineCoachFeedback({
        assetFilter,
        selectedSetup,
        rangeMode,
        liveStartDate,
        liveStats,
        backtestStats,
        liveTrades,
        backtestTrades,
        missedTrades,
        metrics,
      });
      setBullets(result);
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Impossibile completare l’analisi con Gemini AI.',
      );
    } finally {
      setLoading(false);
    }
  };

  const scoreColorClass = !metrics.hasData
    ? 'text-slate-400'
    : metrics.adherenceScore >= 85
      ? 'text-emerald-400'
      : metrics.adherenceScore >= 70
        ? 'text-sky-400'
        : metrics.adherenceScore >= 50
          ? 'text-amber-400'
          : 'text-rose-400';

  const probColorClass = !metrics.hasData
    ? 'text-slate-400'
    : metrics.mistakeProbabilityPct <= 20
      ? 'text-emerald-400'
      : metrics.mistakeProbabilityPct <= 45
        ? 'text-amber-400'
        : 'text-rose-400';

  return (
    <section
      aria-label="AI Discipline & Execution Coach"
      className="rounded-lg border border-sky-500/35 bg-[#121721] p-6 shadow-sm"
    >
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#1E2634] pb-4">
        <div>
          <h2 className="text-base font-bold tracking-tight text-slate-100 sm:text-lg">
            AI Discipline &amp; Execution Coach
          </h2>
          <p className="mt-0.5 text-xs text-slate-400">
            {lang === 'en'
              ? 'Mechanical adherence diagnostics across Journal Reale vs Backtest (excludes conscious skips like CONSAPEVOLE, PAUSA LAVORO, FESTIVO).'
              : 'Analisi di aderenza meccanica su Journal Reale vs Backtest (esclude skip consapevoli: CONSAPEVOLE, NON PRESO CONSAPEVOLE, PAUSA LAVORO, FESTIVO).'}
          </p>
        </div>

        <button
          type="button"
          disabled={loading || !metrics.hasData}
          onClick={() => void handleAnalyzeWithAi()}
          className="inline-flex items-center gap-2 rounded-md bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-sky-500 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          <Sparkles className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>{loading ? 'Analisi Gemini in corso...' : 'Analizza con AI'}</span>
        </button>
      </div>

      <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-3">
        {/* KPI 1: Mechanical Adherence Score */}
        <div className="rounded-md border border-[#1E2634] bg-[#0B0E14] p-4">
          <div className="flex items-center gap-1.5 text-xs font-medium text-slate-400">
            <span>Mechanical Adherence Score</span>
            <InfoTooltip
              align="left"
              text={
                lang === 'en'
                  ? 'Starts at 100 and penalizes only Human Error trades (missed entries due to distraction/delays, unplanned extra trades, early manual exits, or error tags). Broker Tick / Spread Variance trades and conscious skips are excluded.'
                  : lang === 'es'
                    ? 'Parte de 100 y penaliza solo trades de Human Error. Excluye Broker Tick / Spread Variance y skips conscientes.'
                    : 'Parte da 100 e penalizza solo gli Human Error (ritardi, uscite anticipate, extra fuori piano). Esclude Broker Tick / Spread Variance e skip consapevoli.'
              }
            />
          </div>
          <div className="mt-2 flex items-baseline gap-2.5">
            <span
              className={`font-mono text-2xl font-bold tabular-nums ${scoreColorClass}`}
            >
              {metrics.hasData ? `${metrics.adherenceScore}/100` : '--'}
            </span>
            {metrics.hasData ? (
              <span className="text-2xl leading-none" aria-label="Adherence mood">
                {metrics.emoji}
              </span>
            ) : null}
          </div>
          <div className="mt-1.5 font-mono text-[11px] text-slate-500 tabular-nums">
            {metrics.hasData
              ? `${metrics.unforcedErrorsCount} Human Error (${metrics.behavioralMissedCount} non presi · ${metrics.unplannedExtraCount} extra · ${metrics.discrepancyCount} discrepanze · ${metrics.noteDeviationsCount} note)${
                  metrics.consciousSkipsExcludedCount > 0
                    ? ` · ${metrics.consciousSkipsExcludedCount} skip consapevoli esclusi`
                    : ''
                }${
                  metrics.brokerVarianceCount > 0
                    ? ` · ${metrics.brokerVarianceCount} tick/spread variance esclusi`
                    : ''
                }`
              : 'Registra trade reali o non presi per il punteggio'}
          </div>
        </div>

        {/* KPI 2: Consecutive Days Streak */}
        <div className="rounded-md border border-[#1E2634] bg-[#0B0E14] p-4">
          <div className="text-xs font-medium text-slate-400">
            Consecutive Days Streak
          </div>
          <div className="mt-2 font-mono text-2xl font-bold text-emerald-400 tabular-nums">
            {metrics.hasData
              ? `${metrics.consecutiveCleanDays} ${
                  metrics.consecutiveCleanDays === 1 ? 'giorno' : 'giorni'
                }`
              : '--'}
          </div>
          <div className="mt-1.5 font-mono text-[11px] text-slate-500 tabular-nums">
            {metrics.hasData
              ? `Piano meccanico rispettato senza errori non forzati (${metrics.totalTrackedDays} gg attivi)`
              : 'Nessuna sessione live tracciata'}
          </div>
          {metrics.hasData && metrics.lastMistake ? (
            <button
              type="button"
              onClick={() => onLastMistakeClick?.(metrics.lastMistake!)}
              className="mt-2.5 inline-flex flex-wrap items-center gap-1.5 rounded border border-rose-500/35 bg-rose-500/10 px-2 py-1 text-left font-mono text-[11px] font-medium text-rose-300 transition-colors hover:border-rose-400/70 hover:bg-rose-500/20 hover:text-rose-200 focus:outline-none focus:ring-1 focus:ring-rose-400"
              title={
                metrics.lastMistake.category === 'live'
                  ? 'Apri e evidenzia in Journal Reale'
                  : metrics.lastMistake.category === 'backtest'
                    ? 'Apri e evidenzia in Backtest (non preso in Live)'
                    : 'Apri e evidenzia in Trade Non Presi'
              }
            >
              <span>
                {lang === 'en'
                  ? 'Last mistake:'
                  : lang === 'es'
                    ? 'Último error:'
                    : 'Ultimo errore:'}{' '}
                <span className="font-semibold underline decoration-rose-400/60 underline-offset-2">
                  {formatDisplayDate(metrics.lastMistake.date)}
                </span>
              </span>
              <span className="text-[10px] text-rose-400/90">
                (
                {metrics.lastMistake.category === 'live'
                  ? 'Journal Reale'
                  : metrics.lastMistake.category === 'backtest'
                    ? 'Backtest Non Preso'
                    : 'Trade Non Presi'}
                )
              </span>
              <ArrowUpRight className="h-3 w-3 shrink-0 text-rose-400" />
            </button>
          ) : metrics.hasData ? (
            <div className="mt-2 font-mono text-[11px] text-emerald-400/80">
              {lang === 'en'
                ? 'No mistakes recorded'
                : lang === 'es'
                  ? 'Sin errores registrados'
                  : 'Nessun errore rilevato'}
            </div>
          ) : null}
        </div>

        {/* KPI 3: Estimated Mistake Probability */}
        <div className="rounded-md border border-[#1E2634] bg-[#0B0E14] p-4">
          <div className="flex items-center gap-1.5 text-xs font-medium text-slate-400">
            <span>Probabilità Errore Esecutivo</span>
            <InfoTooltip
              align="right"
              text={
                lang === 'en'
                  ? 'Weighted risk estimate combining global error rate, recent unforced errors, and recurring operational mistake tags.'
                  : lang === 'es'
                    ? 'Estimación ponderada que combina la tasa global de errores, los errores recientes y las etiquetas operativas detectadas.'
                    : 'Stima ponderata basata su tasso di errore complessivo, errori recenti non forzati e tag di errore nelle note.'
              }
            />
          </div>
          <div
            className={`mt-2 font-mono text-2xl font-bold tabular-nums ${probColorClass}`}
          >
            {metrics.hasData ? `${metrics.mistakeProbabilityPct}%` : '--'}
          </div>
          <div className="mt-1.5 font-mono text-[11px] text-slate-500 tabular-nums">
            {metrics.hasData
              ? 'Stima basata su pattern recenti, skip e note operative'
              : 'In attesa di dati operativi'}
          </div>
        </div>
      </div>

      {metrics.hasData ? (
        <div className="mt-4 grid grid-cols-1 gap-3 border-t border-[#1E2634] pt-3.5 sm:grid-cols-2">
          <div className="flex flex-col gap-2.5 rounded-md border border-[#1E2634] bg-[#0B0E14] px-3.5 py-2.5 text-xs sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0 flex-1">
              <div className="font-semibold text-rose-300">
                Human Error (Discipline Penalty)
              </div>
              {errorBreakdownBadges.length > 0 ? (
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  {errorBreakdownBadges.map((badge) => {
                    const isActive = activeErrorBadgeKey === badge.key;
                    return (
                      <button
                        key={badge.key}
                        type="button"
                        aria-pressed={isActive}
                        onClick={() => handleToggleBreakdownBadge(badge)}
                        className={`inline-flex items-center rounded border px-2 py-0.5 font-mono text-[10px] font-semibold transition-all whitespace-nowrap cursor-pointer ${getErrorBadgeClasses(
                          badge.kind,
                        )} ${
                          isActive
                            ? 'ring-1 ring-white/70 brightness-110'
                            : 'hover:brightness-115'
                        }`}
                      >
                        {badge.label}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="mt-0.5 text-[11px] text-slate-400">
                  {lang === 'en'
                    ? 'No discipline errors detected'
                    : lang === 'es'
                      ? 'Sin errores de disciplina detectados'
                      : 'Nessun errore disciplinare rilevato'}
                </div>
              )}
            </div>
            <div className="min-w-0 text-left font-mono tabular-nums sm:max-w-[58%] sm:text-right">
              <div className="font-bold text-rose-300">
                {metrics.unforcedErrorsCount}{' '}
                {lang === 'en'
                  ? metrics.unforcedErrorsCount === 1
                    ? 'error detected'
                    : 'errors detected'
                  : lang === 'es'
                    ? metrics.unforcedErrorsCount === 1
                      ? 'error detectado'
                      : 'errores detectados'
                    : metrics.unforcedErrorsCount === 1
                      ? 'errore rilevato'
                      : 'errori rilevati'}
              </div>
              <div
                className={`mt-0.5 text-[11px] font-semibold leading-snug ${
                  humanErrorSummary.netR > 0
                    ? 'text-emerald-400'
                    : humanErrorSummary.netR < 0
                      ? 'text-rose-400'
                      : 'text-slate-400'
                }`}
              >
                {humanErrorSummary.netR < 0
                  ? lang === 'en'
                    ? `${humanErrorSummary.netR.toFixed(2)} R impact (without errors: +${Math.abs(humanErrorSummary.netR).toFixed(2)} R more)`
                    : lang === 'es'
                      ? `${humanErrorSummary.netR.toFixed(2)} R de impacto (sin errores: +${Math.abs(humanErrorSummary.netR).toFixed(2)} R más)`
                      : `${humanErrorSummary.netR.toFixed(2)} R di impatto (senza errori: +${Math.abs(humanErrorSummary.netR).toFixed(2)} R in più)`
                  : humanErrorSummary.netR > 0
                    ? lang === 'en'
                      ? `+${humanErrorSummary.netR.toFixed(2)} R saved by oversight`
                      : lang === 'es'
                        ? `+${humanErrorSummary.netR.toFixed(2)} R ahorrados por descuido`
                        : `+${humanErrorSummary.netR.toFixed(2)} R risparmiati per svista`
                    : lang === 'en'
                      ? '0.00 R net impact'
                      : lang === 'es'
                        ? '0.00 R de impacto neto'
                        : '0.00 R di impatto netto'}
              </div>
              {metrics.errorLog.length > 0 &&
              (humanErrorSummary.negativeR < 0 ||
                humanErrorSummary.positiveR > 0) ? (
                <div className="mt-0.5 text-[10px] leading-snug text-slate-400">
                  {humanErrorSummary.negativeR < 0 ? (
                    <span className="text-rose-300/90">
                      {Math.abs(humanErrorSummary.negativeR).toFixed(2)} R{' '}
                      {lang === 'en'
                        ? 'missed profits'
                        : lang === 'es'
                          ? 'de beneficios perdidos'
                          : 'di profitti mancati'}
                    </span>
                  ) : null}
                  {humanErrorSummary.negativeR < 0 &&
                  humanErrorSummary.positiveR > 0 ? (
                    <span className="mx-1 text-slate-500">&bull;</span>
                  ) : null}
                  {humanErrorSummary.positiveR > 0 ? (
                    <span className="text-emerald-300/90">
                      {humanErrorSummary.positiveR.toFixed(2)} R{' '}
                      {lang === 'en'
                        ? 'stops avoided by oversight'
                        : lang === 'es'
                          ? 'de stops evitados por descuido'
                          : 'di stop evitati per svista'}
                    </span>
                  ) : null}
                </div>
              ) : null}
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 rounded-md border border-cyan-500/25 bg-[#0B0E14] px-3.5 py-2.5 text-xs">
            <div>
              <div className="font-semibold text-cyan-300">
                Broker Tick / Spread Variance (Rule-Compliant)
              </div>
              <div className="mt-0.5 text-[11px] text-slate-400">
                {lang === 'en'
                  ? 'Included in real P&L & R · excluded from human error penalties'
                  : 'Inclusi in P&L e R reali · esclusi da errori umani (TP o SL)'}
              </div>
            </div>
            <div className="text-right font-mono tabular-nums whitespace-nowrap">
              <div className="font-bold text-cyan-300">
                {metrics.brokerVarianceCount} trade ·{' '}
                <span
                  className={
                    metrics.brokerVarianceNetR > 0
                      ? 'text-emerald-400'
                      : metrics.brokerVarianceNetR < 0
                        ? 'text-rose-400'
                        : 'text-slate-200'
                  }
                >
                  {formatR(metrics.brokerVarianceNetR)}
                </span>
              </div>
              <div className="text-[11px] text-slate-400">
                {metrics.brokerVarianceWins} TP · {metrics.brokerVarianceLosses} SL
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {metrics.hasData ? (
        <div className="mt-3 rounded-md border border-[#1E2634] bg-[#0B0E14]">
          <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5">
            <button
              type="button"
              onClick={() => setErrorLogOpen((prev) => !prev)}
              aria-expanded={errorLogOpen}
              className="inline-flex items-center gap-2 text-left text-xs font-semibold text-slate-200 hover:text-white"
            >
              <span>
                {lang === 'en'
                  ? `Errors Log · ${errorLogScope === 'current_month' ? currentMonthLabel : 'All History'}`
                  : lang === 'es'
                    ? `Registro de Errores · ${errorLogScope === 'current_month' ? currentMonthLabel : 'Todo el Historial'}`
                    : `Registro Errori · ${errorLogScope === 'current_month' ? currentMonthLabel : 'Tutto lo Storico'}`}
              </span>
              <span
                className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums ${
                  displayedErrors.length > 0
                    ? 'border-rose-500/40 bg-rose-500/15 text-rose-300'
                    : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                }`}
              >
                {displayedErrors.length}
              </span>
              {errorLogOpen ? (
                <ChevronUp className="h-3.5 w-3.5 text-slate-400" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
              )}
            </button>

            {metrics.errorLog.length > 0 ? (
              <div
                role="group"
                aria-label={
                  lang === 'en'
                    ? 'Error log scope'
                    : lang === 'es'
                      ? 'Alcance del registro de errores'
                      : 'Periodo registro errori'
                }
                className="inline-flex items-center rounded border border-[#263042] bg-[#121721] p-0.5 text-[11px]"
              >
                <button
                  type="button"
                  aria-pressed={errorLogScope === 'current_month'}
                  onClick={() => {
                    setErrorLogScope('current_month');
                    setErrorLogOpen(true);
                  }}
                  className={`rounded px-2 py-0.5 font-medium transition-colors whitespace-nowrap ${
                    errorLogScope === 'current_month'
                      ? 'bg-sky-500/20 text-sky-200'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {lang === 'en'
                    ? `Current Month (${currentMonthErrors.length})`
                    : lang === 'es'
                      ? `Mes Actual (${currentMonthErrors.length})`
                      : `Mese Corrente (${currentMonthErrors.length})`}
                </button>
                <button
                  type="button"
                  aria-pressed={errorLogScope === 'all'}
                  onClick={() => {
                    setErrorLogScope('all');
                    setErrorLogOpen(true);
                  }}
                  className={`rounded px-2 py-0.5 font-medium transition-colors whitespace-nowrap ${
                    errorLogScope === 'all'
                      ? 'bg-sky-500/20 text-sky-200'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {lang === 'en'
                    ? `All (${metrics.errorLog.length})`
                    : lang === 'es'
                      ? `Todos (${metrics.errorLog.length})`
                      : `Tutti (${metrics.errorLog.length})`}
                </button>
              </div>
            ) : null}
          </div>

          {errorLogOpen ? (
            <div className="border-t border-[#1E2634] px-3.5 py-2.5">
              {displayedErrors.length === 0 ? (
                <div className="inline-flex items-center gap-2 rounded border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-300">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    {errorLogScope === 'current_month'
                      ? lang === 'en'
                        ? 'No errors detected in the current month'
                        : lang === 'es'
                          ? 'Sin errores detectados en el mes actual'
                          : 'Nessun errore rilevato nel mese corrente'
                      : lang === 'en'
                        ? 'No errors detected'
                        : lang === 'es'
                          ? 'Sin errores detectados'
                          : 'Nessun errore rilevato'}
                  </span>
                </div>
              ) : (
                <ul className="max-h-72 divide-y divide-[#1E2634] overflow-y-auto pr-1">
                  {displayedErrors.map((entry) => {
                    const rColor =
                      entry.rImpact > 0
                        ? 'text-emerald-400'
                        : entry.rImpact < 0
                          ? 'text-rose-400'
                          : 'text-slate-300';
                    const contextLabel =
                      entry.rImpactContext === 'saved'
                        ? lang === 'en'
                          ? 'saved'
                          : lang === 'es'
                            ? 'ahorrado'
                            : 'risparmiato'
                        : entry.rImpactContext === 'missed'
                          ? lang === 'en'
                            ? 'missed'
                            : lang === 'es'
                              ? 'perdido'
                              : 'mancato'
                          : '';

                    const rowKey = `${entry.category}_${entry.id}_${entry.kind}`;
                    const isRowHighlighted = highlightedErrorIdSet.has(rowKey);

                    return (
                      <li
                        key={rowKey}
                        data-highlighted-error-row={isRowHighlighted ? 'true' : undefined}
                        className={`flex flex-wrap items-center justify-between gap-2.5 px-1.5 py-2 text-xs transition-colors ${
                          isRowHighlighted
                            ? 'rounded bg-amber-500/10 shadow-[inset_3px_0_0_#fbbf24]'
                            : ''
                        }`}
                      >
                        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                          <span className="font-mono text-[11px] text-slate-300 tabular-nums whitespace-nowrap">
                            {formatDisplayDate(entry.date)}
                            {entry.entryTime ? (
                              <span className="ml-1 text-slate-500">
                                {entry.entryTime}
                              </span>
                            ) : null}
                          </span>
                          <span className="font-mono text-[11px] font-semibold text-slate-100 whitespace-nowrap">
                            {entry.asset}
                            {entry.setup ? (
                              <span className="ml-1 font-normal text-slate-400">
                                / {entry.setup}
                              </span>
                            ) : null}
                          </span>
                          <span
                            className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold whitespace-nowrap ${getErrorBadgeClasses(entry.kind)}`}
                          >
                            {entry.badgeLabel}
                          </span>
                          {entry.note ? (
                            <span
                              title={entry.note}
                              className="min-w-0 max-w-xs truncate text-[11px] text-slate-400"
                            >
                              “{entry.note}”
                            </span>
                          ) : null}
                        </div>

                        <div className="flex items-center gap-2 font-mono text-[11px] tabular-nums whitespace-nowrap shrink-0">
                          <span className={`font-semibold ${rColor}`}>
                            {formatR(entry.rImpact)}
                            {contextLabel ? (
                              <span className="ml-1 font-normal text-slate-500">
                                {contextLabel}
                              </span>
                            ) : null}
                          </span>
                          {onLastMistakeClick ? (
                            <button
                              type="button"
                              onClick={() =>
                                onLastMistakeClick({
                                  date: entry.date,
                                  category: entry.category,
                                  primaryTradeId: entry.id,
                                  tradeIds: [entry.id],
                                })
                              }
                              aria-label={
                                lang === 'en'
                                  ? `Open ${entry.asset} on ${formatDisplayDate(entry.date)}`
                                  : `Apri ${entry.asset} del ${formatDisplayDate(entry.date)}`
                              }
                              className="rounded border border-[#263042] p-0.5 text-slate-400 transition-colors hover:border-sky-500/50 hover:text-sky-300"
                            >
                              <ArrowUpRight className="h-3 w-3" />
                            </button>
                          ) : null}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          ) : null}
        </div>
      ) : null}

      {metrics.detectedTags.length > 0 ? (
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[#1E2634] pt-3.5 text-[11px]">
          <span className="font-medium text-slate-400">
            Pattern NOTE / Non Presi rilevati:
          </span>
          {metrics.detectedTags.map((tag) => (
            <span
              key={tag.label}
              className="rounded border border-[#263042] bg-[#0B0E14] px-2 py-0.5 font-mono text-slate-200 tabular-nums"
            >
              {tag.label} ({tag.count})
            </span>
          ))}
        </div>
      ) : null}

      {errorMessage ? (
        <div
          role="alert"
          className="mt-4 rounded-md border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200"
        >
          {errorMessage}
        </div>
      ) : null}

      {bullets.length > 0 ? (
        <div className="mt-4 rounded-md border border-sky-500/30 bg-[#0B0E14] p-4">
          <div className="text-xs font-semibold text-sky-300">
            Feedback Coach Gemini AI ({assetFilter} · {selectedSetup})
          </div>
          <ul className="mt-2.5 space-y-2 text-xs leading-relaxed text-slate-200">
            {bullets.map((bullet, idx) => (
              <li key={idx} className="flex items-start gap-2.5">
                <span className="mt-0.5 font-mono font-bold text-sky-400">
                  {idx + 1}.
                </span>
                <span>{bullet}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
});
