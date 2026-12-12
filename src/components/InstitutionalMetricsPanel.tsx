import { memo, useMemo, useState } from 'react';
import { BarChart3, ShieldCheck, Sliders, TrendingUp } from 'lucide-react';
import type {
  Language,
  PerformanceStats,
  PnlDistributionMode,
} from '../types/trading';
import { formatDisplayDate, formatPct, formatR } from '../utils/calculations';
import { InfoTooltip } from './InfoTooltip';

interface InstitutionalMetricsPanelProps {
  stats: PerformanceStats;
  pnlPrimaryStats?: PerformanceStats;
  comparisonStats?: PerformanceStats;
  liveStartDate?: string | null;
  primaryLabel?: string;
  comparisonLabel?: string;
  lang: Language;
  titlePrefix?: string;
  pnlMode?: PnlDistributionMode;
  onPnlModeChange?: (mode: PnlDistributionMode) => void;
  selectedPeriod?: string | null;
  onSelectPeriod?: (period: string, mode: PnlDistributionMode) => void;
}

const LABELS = {
  it: {
    metricCol: 'Metrica',
    cardA: 'Redditività & Expectancy',
    grossWin: 'Profitto Lordo (Win)',
    tipGrossWin: 'Somma dei multipli R realizzati su tutte le operazioni chiuse in profitto (> 0 R).',
    grossLoss: 'Perdita Lorda (Loss)',
    tipGrossLoss: 'Valore assoluto dei multipli R persi sulle operazioni chiuse in perdita (< 0 R).',
    profitFactor: 'Profit Factor',
    tipPf: 'Rapporto tra Profitto Lordo R e Perdita Lorda assoluta R. Valori > 1.50 indicano un edge solido.',
    expectancy: 'Expectancy per Trade',
    tipExp: 'Aspettativa matematica media per singola operazione: R Netto / Totale Operazioni.',
    cagr: 'CAGR Stimato (Composto)',
    tipCagr: 'Tasso di crescita annuo composto stimato dai rendimenti % reali su almeno 14 giorni di storico.',
    netReturn: 'Rendimento Composto / Netto',
    tipNetRet: 'Rendimento % complessivo accumulato sul rischio configurato per ciascun trade.',

    cardB: 'Esecuzione & Consistenza',
    avgWin: 'Vincita Media (Avg Win)',
    tipAvgWin: 'Media in R delle sole operazioni chiuse in profitto.',
    avgLoss: 'Perdita Media (Avg Loss)',
    tipAvgLoss: 'Perdita media assoluta in R delle sole operazioni chiuse in perdita.',
    payoff: 'Payoff Ratio (R:R Medio)',
    tipPayoff: 'Rapporto tra Vincita Media R e Perdita Media R (Avg Win / Avg Loss).',
    maxWinStreak: 'Max Serie Positiva',
    tipWinStreak: 'Massimo numero di operazioni consecutive chiuse in profitto.',
    maxLossStreak: 'Max Serie Negativa',
    tipLossStreak: 'Massimo numero di operazioni consecutive chiuse in perdita.',
    bestWorst: 'Miglior / Peggior Trade',
    tipBestWorst: 'Singolo trade migliore e peggiore registrati nello storico filtrato.',

    cardC: 'Ratio Istituzionali Risk-Adjusted',
    sharpe: 'Sharpe Ratio',
    tipSharpe: 'Rendimento medio annualizzato diviso per la deviazione standard campionaria dei rendimenti (Risk-Free = 0).',
    sortino: 'Sortino Ratio',
    tipSortino: 'Come lo Sharpe Ratio, ma penalizza esclusivamente la volatilità negativa (Downside Deviation < 0%).',
    calmar: 'Calmar Ratio',
    tipCalmar: 'Rapporto tra CAGR % annualizzato e Max Drawdown % composto dal picco.',
    recovery: 'Recovery Factor',
    tipRecovery: 'R Netto totale diviso per il Max Drawdown (R). Misura la capacità di recupero dai ribassi.',
    ror: 'Risk of Ruin Stimato (20R)',
    tipRor: 'Probabilità teorica di subire un drawdown critico di 20R basata su Win Rate, Payoff Ratio ed Edge.',
    maxDdPct: 'Max Drawdown (% / R)',
    tipMaxDd: 'Massima flessione dal picco di equity espressa sia in unità R che in % composta.',

    pnlTitle: 'Distribuzione PnL (R)',
    pnlSub: 'Raggruppamento netto in R per periodo temporale.',
    monthly: 'Mensile',
    weekly: 'Settimanale',
    daily: 'Giornaliero',
    emptyPnl: 'Nessun dato disponibile per generare la distribuzione PnL.',
    tradesLabel: 'trade',
  },
  en: {
    metricCol: 'Metric',
    cardA: 'Profitability & Expectancy',
    grossWin: 'Gross Profit (Wins)',
    tipGrossWin: 'Sum of realized R-multiples across all winning trades (> 0 R).',
    grossLoss: 'Gross Loss (Losses)',
    tipGrossLoss: 'Absolute sum of R-multiples lost across all losing trades (< 0 R).',
    profitFactor: 'Profit Factor',
    tipPf: 'Ratio of Gross Profit R to absolute Gross Loss R. Values > 1.50 indicate a strong edge.',
    expectancy: 'Expectancy per Trade',
    tipExp: 'Average mathematical return per trade: Net R / Total Trades.',
    cagr: 'Estimated CAGR',
    tipCagr: 'Compounded Annual Growth Rate estimated from trade % returns (requires >= 14 days span).',
    netReturn: 'Net Return %',
    tipNetRet: 'Total net percentage return accumulated across the filtered trades.',

    cardB: 'Execution & Consistency',
    avgWin: 'Average Win',
    tipAvgWin: 'Mean R-multiple across all winning trades.',
    avgLoss: 'Average Loss',
    tipAvgLoss: 'Absolute mean R-multiple across all losing trades.',
    payoff: 'Payoff Ratio (Avg R:R)',
    tipPayoff: 'Ratio of Average Win R to Average Loss R (Avg Win / Avg Loss).',
    maxWinStreak: 'Max Consecutive Wins',
    tipWinStreak: 'Longest winning streak of consecutive profitable trades.',
    maxLossStreak: 'Max Consecutive Losses',
    tipLossStreak: 'Longest losing streak of consecutive losing trades.',
    bestWorst: 'Best / Worst Trade',
    tipBestWorst: 'Single highest and lowest trade outcomes in the filtered history.',

    cardC: 'Institutional Risk-Adjusted Ratios',
    sharpe: 'Sharpe Ratio',
    tipSharpe: 'Annualized mean return divided by sample standard deviation of returns (Risk-Free = 0).',
    sortino: 'Sortino Ratio',
    tipSortino: 'Risk-adjusted return dividing annualized return strictly by downside deviation (< 0%).',
    calmar: 'Calmar Ratio',
    tipCalmar: 'Annualized CAGR (%) divided by Maximum Compounded Drawdown (%).',
    recovery: 'Recovery Factor',
    tipRecovery: 'Total Net R divided by Maximum Drawdown (R). Measures recovery strength.',
    ror: 'Estimated Risk of Ruin (20R)',
    tipRor: 'Theoretical probability of hitting a 20R drawdown derived from Win Rate, Payoff Ratio, and edge.',
    maxDdPct: 'Max Drawdown (% / R)',
    tipMaxDd: 'Maximum peak-to-trough decline shown in both R units and compounded %.',

    pnlTitle: 'PnL Distribution (R)',
    pnlSub: 'Net R aggregated by calendar period.',
    monthly: 'Monthly',
    weekly: 'Weekly',
    daily: 'Daily',
    emptyPnl: 'No trades available to render the period PnL distribution.',
    tradesLabel: 'trades',
  },
  es: {
    metricCol: 'Métrica',
    cardA: 'Rentabilidad y Expectancy',
    grossWin: 'Beneficio Bruto (Wins)',
    tipGrossWin: 'Suma de múltiplos R realizados en todas las operaciones cerradas en positivo (> 0 R).',
    grossLoss: 'Pérdida Bruta (Losses)',
    tipGrossLoss: 'Valor absoluto de los múltiplos R perdidos en operaciones cerradas en negativo (< 0 R).',
    profitFactor: 'Profit Factor',
    tipPf: 'Relación entre Beneficio Bruto R y Pérdida Bruta absoluta R. Valores > 1.50 indican un edge sólido.',
    expectancy: 'Expectancy por Trade',
    tipExp: 'Expectativa matemática media por operación: R Neto / Operaciones Totales.',
    cagr: 'CAGR Estimado',
    tipCagr: 'Tasa de crecimiento anual compuesta estimada desde los retornos % reales (requiere >= 14 días).',
    netReturn: 'Retorno Neto %',
    tipNetRet: 'Rentabilidad porcentual compuesta acumulada sobre el riesgo configurado por operación.',

    cardB: 'Ejecución y Consistencia',
    avgWin: 'Ganancia Media (Avg Win)',
    tipAvgWin: 'Media en R de todas las operaciones ganadoras.',
    avgLoss: 'Pérdida Media (Avg Loss)',
    tipAvgLoss: 'Media absoluta en R de todas las operaciones perdedoras.',
    payoff: 'Payoff Ratio (R:R Medio)',
    tipPayoff: 'Relación entre Ganancia Media R y Pérdida Media R (Avg Win / Avg Loss).',
    maxWinStreak: 'Máx. Racha Positiva',
    tipWinStreak: 'Mayor número de operaciones consecutivas cerradas en positivo.',
    maxLossStreak: 'Máx. Racha Negativa',
    tipLossStreak: 'Mayor número de operaciones consecutivas cerradas en pérdida.',
    bestWorst: 'Mejor / Peor Trade',
    tipBestWorst: 'Mejor y peor operación individual registrada en el historial filtrado.',

    cardC: 'Ratios Institucionales Risk-Adjusted',
    sharpe: 'Sharpe Ratio',
    tipSharpe: 'Retorno medio anualizado dividido por la desviación estándar muestral (Risk-Free = 0).',
    sortino: 'Sortino Ratio',
    tipSortino: 'Como el Sharpe Ratio, pero penaliza únicamente la volatilidad negativa (< 0%).',
    calmar: 'Calmar Ratio',
    tipCalmar: 'Relación entre CAGR % anualizado y Max Drawdown % compuesto desde el pico.',
    recovery: 'Recovery Factor',
    tipRecovery: 'R Neto total dividido por el Max Drawdown (R). Mide la capacidad de recuperación.',
    ror: 'Risk of Ruin Estimado (20R)',
    tipRor: 'Probabilidad teórica de sufrir un drawdown crítico de 20R según Win Rate, Payoff Ratio y edge.',
    maxDdPct: 'Max Drawdown (% / R)',
    tipMaxDd: 'Máxima caída desde el pico de equity expresada en unidades R y % compuesto.',

    pnlTitle: 'Distribución PnL (R)',
    pnlSub: 'R neto agregado por período.',
    monthly: 'Mensual',
    weekly: 'Semanal',
    daily: 'Diario',
    emptyPnl: 'No hay datos disponibles para mostrar la distribución PnL.',
    tradesLabel: 'trades',
  },
} as const;

const MONTHS_SHORT: Record<Language, string[]> = {
  it: ['Gen', 'Feb', 'Mar', 'Apr', 'Mag', 'Giu', 'Lug', 'Ago', 'Set', 'Ott', 'Nov', 'Dic'],
  en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
  es: ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'],
};

const MONTHS_FULL: Record<Language, string[]> = {
  it: [
    'Gennaio', 'Febbraio', 'Marzo', 'Aprile', 'Maggio', 'Giugno',
    'Luglio', 'Agosto', 'Settembre', 'Ottobre', 'Novembre', 'Dicembre',
  ],
  en: [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
  ],
  es: [
    'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
    'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
  ],
};

const WEEKDAYS_SHORT: Record<Language, string[]> = {
  it: ['Dom', 'Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab'],
  en: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
  es: ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'],
};

export function formatPeriodLabels(
  period: string,
  mode: PnlDistributionMode,
  lang: Language,
): { primary: string; secondary?: string; full: string } {
  const shortMonths = MONTHS_SHORT[lang] ?? MONTHS_SHORT.it;
  const fullMonths = MONTHS_FULL[lang] ?? MONTHS_FULL.it;
  const weekdays = WEEKDAYS_SHORT[lang] ?? WEEKDAYS_SHORT.it;

  if (mode === 'monthly') {
    const m = /^(\d{4})-(\d{2})$/.exec(period.trim());
    if (!m) return { primary: period, full: period };
    const monthIdx = Number(m[2]) - 1;
    const shortName = shortMonths[monthIdx] ?? m[2];
    const fullName = fullMonths[monthIdx] ?? m[2];
    return {
      primary: `${shortName} ${m[1]}`,
      full: `${fullName} ${m[1]}`,
    };
  }

  if (mode === 'weekly') {
    const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(period.trim());
    if (!d) return { primary: period, full: period };
    const startDt = new Date(Date.UTC(Number(d[1]), Number(d[2]) - 1, Number(d[3])));
    if (Number.isNaN(startDt.getTime())) return { primary: period, full: period };
    const endDt = new Date(startDt.getTime() + 4 * 86400000);
    const sDay = String(startDt.getUTCDate()).padStart(2, '0');
    const sMonth = String(startDt.getUTCMonth() + 1).padStart(2, '0');
    const sYear = startDt.getUTCFullYear();
    const eDay = String(endDt.getUTCDate()).padStart(2, '0');
    const eMonth = String(endDt.getUTCMonth() + 1).padStart(2, '0');
    const eYear = endDt.getUTCFullYear();
    return {
      primary: `${sDay}/${sMonth}`,
      secondary: `– ${eDay}/${eMonth}`,
      full: `${sDay}/${sMonth}/${sYear} – ${eDay}/${eMonth}/${eYear}`,
    };
  }

  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(period.trim());
  if (!d) return { primary: period, full: period };
  const year = Number(d[1]);
  const monthIdx = Number(d[2]) - 1;
  const day = Number(d[3]);
  const shortName = shortMonths[monthIdx] ?? d[2];
  const fullName = fullMonths[monthIdx] ?? d[2];
  const dt = new Date(Date.UTC(year, monthIdx, day));
  const wd = weekdays[dt.getUTCDay()] ?? '';
  const dd = String(day).padStart(2, '0');
  return {
    primary: `${dd} ${shortName}`,
    secondary: `${d[1]}`,
    full: `${wd ? `${wd} ` : ''}${dd} ${fullName} ${d[1]}`,
  };
}

function formatStatsDisplay(s: PerformanceStats, compact = false) {
  const pfText = s.profitFactorInfinite
    ? compact
      ? 'Max'
      : 'Max (0 Loss)'
    : s.profitFactor.toFixed(2);

  const payoffText =
    s.payoffRatio === null
      ? compact
        ? 'Max'
        : 'Max (0 Loss)'
      : `${s.payoffRatio.toFixed(2)} : 1`;

  const cagrText =
    s.cagrPct !== null
      ? formatPct(s.cagrPct)
      : s.totalTrades > 0
        ? 'N/A (<14d)'
        : '0.00%';

  const sharpeText = s.sharpeRatio !== null ? s.sharpeRatio.toFixed(2) : '0.00';

  const sortinoText = s.sortinoInfinite
    ? compact
      ? 'Max'
      : 'Max (0 Loss)'
    : s.sortinoRatio !== null
      ? s.sortinoRatio.toFixed(2)
      : '0.00';

  const calmarText =
    s.calmarRatio !== null
      ? s.calmarRatio.toFixed(2)
      : s.cagrPct !== null && s.cagrPct > 0 && s.maxDrawdownPct === 0
        ? compact
          ? 'Max'
          : 'Max (0 DD)'
        : s.totalTrades > 0 && s.cagrPct === null
          ? 'N/A (<14d)'
          : '0.00';

  const recoveryText =
    s.recoveryFactor !== null
      ? s.recoveryFactor.toFixed(2)
      : s.netR > 0
        ? compact
          ? 'Max'
          : 'Max (0 DD)'
        : '0.00';

  return {
    pfText,
    payoffText,
    cagrText,
    sharpeText,
    sortinoText,
    calmarText,
    recoveryText,
  };
}

export const InstitutionalMetricsPanel = memo(function InstitutionalMetricsPanel({
  stats,
  pnlPrimaryStats,
  comparisonStats,
  liveStartDate,
  primaryLabel = 'Backtest',
  comparisonLabel = 'Journal Reale',
  lang,
  titlePrefix,
  pnlMode: controlledPnlMode,
  onPnlModeChange,
  selectedPeriod: controlledSelectedPeriod,
  onSelectPeriod,
}: InstitutionalMetricsPanelProps) {
  const [internalPnlMode, setInternalPnlMode] = useState<PnlDistributionMode>('monthly');
  const [internalSelectedPeriod, setInternalSelectedPeriod] = useState<string | null>(null);
  const pnlMode = controlledPnlMode ?? internalPnlMode;

  const setPnlMode = (nextMode: PnlDistributionMode) => {
    if (onPnlModeChange) {
      onPnlModeChange(nextMode);
    } else {
      setInternalPnlMode(nextMode);
    }
  };

  const [hoveredPeriod, setHoveredPeriod] = useState<{
    period: string;
    displayLabel: string;
    netR: number;
    tradesCount: number;
    comparisonNetR?: number | null;
    comparisonTradesCount?: number;
  } | null>(null);

  const l = LABELS[lang] ?? LABELS.it;
  const isComparison = Boolean(comparisonStats);
  const primaryFmt = formatStatsDisplay(stats, isComparison);
  const compFmt = comparisonStats ? formatStatsDisplay(comparisonStats, true) : null;

  const chartPrimaryStats = pnlPrimaryStats ?? stats;
  const primaryBuckets =
    pnlMode === 'monthly'
      ? chartPrimaryStats.monthlyBuckets
      : pnlMode === 'weekly'
        ? chartPrimaryStats.weeklyBuckets
        : chartPrimaryStats.dailyBuckets;
  const compBuckets = comparisonStats
    ? pnlMode === 'monthly'
      ? comparisonStats.monthlyBuckets
      : pnlMode === 'weekly'
        ? comparisonStats.weeklyBuckets
        : comparisonStats.dailyBuckets
    : [];

  const mergedBuckets = useMemo(() => {
    const primaryMap = new Map(primaryBuckets.map((b) => [b.period, b]));
    const compMap = new Map(compBuckets.map((b) => [b.period, b]));
    const allPeriods = Array.from(
      new Set([...primaryMap.keys(), ...compMap.keys()]),
    ).sort((a, b) => a.localeCompare(b));

    return allPeriods.map((period) => ({
      period,
      primary: primaryMap.get(period) ?? null,
      comparison: compMap.get(period) ?? null,
    }));
  }, [primaryBuckets, compBuckets]);

  const visibleMerged = useMemo(
    () => (pnlMode === 'daily' ? mergedBuckets.slice(-45) : mergedBuckets),
    [pnlMode, mergedBuckets],
  );
  const visiblePeriodKeys = useMemo(
    () => visibleMerged.map((m) => m.period),
    [visibleMerged],
  );
  const requestedSelectedPeriod =
    controlledSelectedPeriod !== undefined ? controlledSelectedPeriod : internalSelectedPeriod;
  const effectiveSelectedPeriod =
    requestedSelectedPeriod && visiblePeriodKeys.includes(requestedSelectedPeriod)
      ? requestedSelectedPeriod
      : (visiblePeriodKeys[visiblePeriodKeys.length - 1] ?? null);

  const handleSelectBar = (period: string) => {
    if (onSelectPeriod) {
      onSelectPeriod(period, pnlMode);
    } else {
      setInternalSelectedPeriod(period);
    }
  };

  const maxAbsR = useMemo(
    () =>
      Math.max(
        1,
        ...visibleMerged.flatMap((item) => [
          Math.abs(item.primary?.netR ?? 0),
          Math.abs(item.comparison?.netR ?? 0),
        ]),
      ),
    [visibleMerged],
  );

  const renderColumnHeaders = () => {
    if (!isComparison) return null;
    return (
      <div className="grid grid-cols-[minmax(0,1fr)_82px_92px] items-center gap-2 border-b border-[#1E2634] bg-[#0B0E14]/70 px-2 py-2 text-[11px] font-semibold text-slate-400 rounded-t">
        <span>{l.metricCol}</span>
        <span className="text-right text-emerald-300/90 whitespace-nowrap">{primaryLabel}</span>
        <span className="text-right text-sky-300/90 whitespace-nowrap">{comparisonLabel}</span>
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {/* 3 Bento Metric Cards */}
      <div
        className={`grid grid-cols-1 gap-4 ${
          isComparison ? 'xl:grid-cols-3' : 'lg:grid-cols-3'
        }`}
      >
        {/* Card A: Profitability & Expectancy */}
        <section className="rounded-lg border border-[#1E2634] bg-[#121721] p-5 shadow-sm transition-colors hover:border-[#263042]">
          <div className="mb-3 flex items-center justify-between border-b border-[#1E2634] pb-3">
            <h3 className="text-sm font-semibold text-slate-100">
              {titlePrefix ? `${titlePrefix} · ` : ''}
              {l.cardA}
            </h3>
            <TrendingUp className="h-4 w-4 text-emerald-400" />
          </div>
          {renderColumnHeaders()}
          {comparisonStats && compFmt ? (
            <dl className="divide-y divide-[#1E2634] text-xs">
              <div className="grid grid-cols-[minmax(0,1fr)_82px_92px] items-center gap-2 py-2.5">
                <dt className="flex items-center gap-1.5 text-slate-400">
                  <span className="truncate">{l.grossWin}</span>
                  <InfoTooltip align="left" text={l.tipGrossWin} />
                </dt>
                <dd className="text-right font-mono font-semibold text-emerald-400 tabular-nums whitespace-nowrap">
                  +{stats.grossWinR.toFixed(2)} R
                </dd>
                <dd className="text-right font-mono font-semibold text-emerald-400 tabular-nums whitespace-nowrap">
                  +{comparisonStats.grossWinR.toFixed(2)} R
                </dd>
              </div>
              <div className="grid grid-cols-[minmax(0,1fr)_82px_92px] items-center gap-2 py-2.5">
                <dt className="flex items-center gap-1.5 text-slate-400">
                  <span className="truncate">{l.grossLoss}</span>
                  <InfoTooltip align="left" text={l.tipGrossLoss} />
                </dt>
                <dd className="text-right font-mono font-semibold text-rose-400 tabular-nums whitespace-nowrap">
                  {stats.grossLossR > 0 ? `-${stats.grossLossR.toFixed(2)} R` : '0.00 R'}
                </dd>
                <dd className="text-right font-mono font-semibold text-rose-400 tabular-nums whitespace-nowrap">
                  {comparisonStats.grossLossR > 0
                    ? `-${comparisonStats.grossLossR.toFixed(2)} R`
                    : '0.00 R'}
                </dd>
              </div>
              <div className="grid grid-cols-[minmax(0,1fr)_82px_92px] items-center gap-2 py-2.5">
                <dt className="flex items-center gap-1.5 text-slate-400">
                  <span className="truncate">{l.profitFactor}</span>
                  <InfoTooltip align="left" text={l.tipPf} />
                </dt>
                <dd
                  className={`text-right font-mono font-semibold tabular-nums whitespace-nowrap ${
                    stats.profitFactorInfinite || stats.profitFactor >= 1.5
                      ? 'text-emerald-400'
                      : stats.profitFactor >= 1
                        ? 'text-sky-400'
                        : 'text-rose-400'
                  }`}
                >
                  {primaryFmt.pfText}
                </dd>
                <dd
                  className={`text-right font-mono font-semibold tabular-nums whitespace-nowrap ${
                    comparisonStats.profitFactorInfinite || comparisonStats.profitFactor >= 1.5
                      ? 'text-emerald-400'
                      : comparisonStats.profitFactor >= 1
                        ? 'text-sky-400'
                        : 'text-rose-400'
                  }`}
                >
                  {compFmt.pfText}
                </dd>
              </div>
              <div className="grid grid-cols-[minmax(0,1fr)_82px_92px] items-center gap-2 py-2.5">
                <dt className="flex items-center gap-1.5 text-slate-400">
                  <span className="truncate">{l.expectancy}</span>
                  <InfoTooltip align="left" text={l.tipExp} />
                </dt>
                <dd
                  className={`text-right font-mono font-semibold tabular-nums whitespace-nowrap ${
                    stats.expectancyR >= 0 ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {formatR(stats.expectancyR)}
                </dd>
                <dd
                  className={`text-right font-mono font-semibold tabular-nums whitespace-nowrap ${
                    comparisonStats.expectancyR >= 0 ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {formatR(comparisonStats.expectancyR)}
                </dd>
              </div>
              <div className="grid grid-cols-[minmax(0,1fr)_82px_92px] items-center gap-2 py-2.5">
                <dt className="flex items-center gap-1.5 text-slate-400">
                  <span className="truncate">{l.cagr}</span>
                  <InfoTooltip align="left" text={l.tipCagr} />
                </dt>
                <dd className="text-right font-mono font-semibold text-slate-100 tabular-nums whitespace-nowrap">
                  {primaryFmt.cagrText}
                </dd>
                <dd className="text-right font-mono font-semibold text-slate-100 tabular-nums whitespace-nowrap">
                  {compFmt.cagrText}
                </dd>
              </div>
              <div className="grid grid-cols-[minmax(0,1fr)_82px_92px] items-center gap-2 py-2.5">
                <dt className="flex items-center gap-1.5 text-slate-400">
                  <span className="truncate">{l.netReturn}</span>
                  <InfoTooltip align="left" text={l.tipNetRet} />
                </dt>
                <dd
                  className={`text-right font-mono font-semibold tabular-nums whitespace-nowrap ${
                    stats.netReturnPct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {formatPct(stats.netReturnPct)}
                </dd>
                <dd
                  className={`text-right font-mono font-semibold tabular-nums whitespace-nowrap ${
                    comparisonStats.netReturnPct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {formatPct(comparisonStats.netReturnPct)}
                </dd>
              </div>
            </dl>
          ) : (
            <dl className="divide-y divide-[#1E2634] text-xs">
              <div className="flex items-center justify-between py-2.5">
                <dt className="flex items-center gap-1.5 text-slate-400">
                  <span>{l.grossWin}</span>
                  <InfoTooltip align="left" text={l.tipGrossWin} />
                </dt>
                <dd className="font-mono font-semibold text-emerald-400 tabular-nums">
                  +{stats.grossWinR.toFixed(2)} R
                </dd>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <dt className="flex items-center gap-1.5 text-slate-400">
                  <span>{l.grossLoss}</span>
                  <InfoTooltip align="left" text={l.tipGrossLoss} />
                </dt>
                <dd className="font-mono font-semibold text-rose-400 tabular-nums">
                  {stats.grossLossR > 0 ? `-${stats.grossLossR.toFixed(2)} R` : '0.00 R'}
                </dd>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <dt className="flex items-center gap-1.5 text-slate-400">
                  <span>{l.profitFactor}</span>
                  <InfoTooltip align="left" text={l.tipPf} />
                </dt>
                <dd
                  className={`font-mono font-semibold tabular-nums ${
                    stats.profitFactorInfinite || stats.profitFactor >= 1.5
                      ? 'text-emerald-400'
                      : stats.profitFactor >= 1
                        ? 'text-sky-400'
                        : 'text-rose-400'
                  }`}
                >
                  {primaryFmt.pfText}
                </dd>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <dt className="flex items-center gap-1.5 text-slate-400">
                  <span>{l.expectancy}</span>
                  <InfoTooltip align="left" text={l.tipExp} />
                </dt>
                <dd
                  className={`font-mono font-semibold tabular-nums ${
                    stats.expectancyR >= 0 ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {formatR(stats.expectancyR)}
                </dd>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <dt className="flex items-center gap-1.5 text-slate-400">
                  <span>{l.cagr}</span>
                  <InfoTooltip align="left" text={l.tipCagr} />
                </dt>
                <dd className="font-mono font-semibold text-slate-100 tabular-nums">
                  {primaryFmt.cagrText}
                </dd>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <dt className="flex items-center gap-1.5 text-slate-400">
                  <span>{l.netReturn}</span>
                  <InfoTooltip align="left" text={l.tipNetRet} />
                </dt>
                <dd
                  className={`font-mono font-semibold tabular-nums ${
                    stats.netReturnPct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {formatPct(stats.netReturnPct)}
                </dd>
              </div>
            </dl>
          )}
        </section>

        {/* Card B: Execution & Consistency */}
        <section className="rounded-lg border border-[#1E2634] bg-[#121721] p-5 shadow-sm transition-colors hover:border-[#263042]">
          <div className="mb-3 flex items-center justify-between border-b border-[#1E2634] pb-3">
            <h3 className="text-sm font-semibold text-slate-100">{l.cardB}</h3>
            <Sliders className="h-4 w-4 text-sky-400" />
          </div>
          {renderColumnHeaders()}
          {comparisonStats && compFmt ? (
            <dl className="divide-y divide-[#1E2634] text-xs">
              <div className="grid grid-cols-[minmax(0,1fr)_82px_92px] items-center gap-2 py-2.5">
                <dt className="flex items-center gap-1.5 text-slate-400">
                  <span className="truncate">{l.avgWin}</span>
                  <InfoTooltip align="left" text={l.tipAvgWin} />
                </dt>
                <dd className="text-right font-mono font-semibold text-emerald-400 tabular-nums whitespace-nowrap">
                  +{stats.avgWinR.toFixed(2)} R
                </dd>
                <dd className="text-right font-mono font-semibold text-emerald-400 tabular-nums whitespace-nowrap">
                  +{comparisonStats.avgWinR.toFixed(2)} R
                </dd>
              </div>
              <div className="grid grid-cols-[minmax(0,1fr)_82px_92px] items-center gap-2 py-2.5">
                <dt className="flex items-center gap-1.5 text-slate-400">
                  <span className="truncate">{l.avgLoss}</span>
                  <InfoTooltip align="left" text={l.tipAvgLoss} />
                </dt>
                <dd className="text-right font-mono font-semibold text-rose-400 tabular-nums whitespace-nowrap">
                  {stats.avgLossR > 0 ? `-${stats.avgLossR.toFixed(2)} R` : '0.00 R'}
                </dd>
                <dd className="text-right font-mono font-semibold text-rose-400 tabular-nums whitespace-nowrap">
                  {comparisonStats.avgLossR > 0
                    ? `-${comparisonStats.avgLossR.toFixed(2)} R`
                    : '0.00 R'}
                </dd>
              </div>
              <div className="grid grid-cols-[minmax(0,1fr)_82px_92px] items-center gap-2 py-2.5">
                <dt className="flex items-center gap-1.5 text-slate-400">
                  <span className="truncate">{l.payoff}</span>
                  <InfoTooltip align="left" text={l.tipPayoff} />
                </dt>
                <dd className="text-right font-mono font-semibold text-slate-100 tabular-nums whitespace-nowrap">
                  {primaryFmt.payoffText}
                </dd>
                <dd className="text-right font-mono font-semibold text-slate-100 tabular-nums whitespace-nowrap">
                  {compFmt.payoffText}
                </dd>
              </div>
              <div className="grid grid-cols-[minmax(0,1fr)_82px_92px] items-center gap-2 py-2.5">
                <dt className="flex items-center gap-1.5 text-slate-400">
                  <span className="truncate">{l.maxWinStreak}</span>
                  <InfoTooltip align="left" text={l.tipWinStreak} />
                </dt>
                <dd className="text-right font-mono font-semibold text-emerald-400 tabular-nums">
                  {stats.maxConsecutiveWins}
                </dd>
                <dd className="text-right font-mono font-semibold text-emerald-400 tabular-nums">
                  {comparisonStats.maxConsecutiveWins}
                </dd>
              </div>
              <div className="grid grid-cols-[minmax(0,1fr)_82px_92px] items-center gap-2 py-2.5">
                <dt className="flex items-center gap-1.5 text-slate-400">
                  <span className="truncate">{l.maxLossStreak}</span>
                  <InfoTooltip align="left" text={l.tipLossStreak} />
                </dt>
                <dd className="text-right font-mono font-semibold text-rose-400 tabular-nums">
                  {stats.maxConsecutiveLosses}
                </dd>
                <dd className="text-right font-mono font-semibold text-rose-400 tabular-nums">
                  {comparisonStats.maxConsecutiveLosses}
                </dd>
              </div>
              <div className="grid grid-cols-[minmax(0,1fr)_82px_92px] items-center gap-2 py-2.5">
                <dt className="flex items-center gap-1.5 text-slate-400">
                  <span className="truncate">{l.bestWorst}</span>
                  <InfoTooltip align="left" text={l.tipBestWorst} />
                </dt>
                <dd className="text-right font-mono text-[11px] leading-tight font-semibold tabular-nums">
                  <div className="text-emerald-400 whitespace-nowrap">{formatR(stats.bestTradeR)}</div>
                  <div className="text-rose-400 whitespace-nowrap">{formatR(stats.worstTradeR)}</div>
                </dd>
                <dd className="text-right font-mono text-[11px] leading-tight font-semibold tabular-nums">
                  <div className="text-emerald-400 whitespace-nowrap">
                    {formatR(comparisonStats.bestTradeR)}
                  </div>
                  <div className="text-rose-400 whitespace-nowrap">
                    {formatR(comparisonStats.worstTradeR)}
                  </div>
                </dd>
              </div>
            </dl>
          ) : (
            <dl className="divide-y divide-[#1E2634] text-xs">
              <div className="flex items-center justify-between py-2.5">
                <dt className="flex items-center gap-1.5 text-slate-400">
                  <span>{l.avgWin}</span>
                  <InfoTooltip align="left" text={l.tipAvgWin} />
                </dt>
                <dd className="font-mono font-semibold text-emerald-400 tabular-nums">
                  +{stats.avgWinR.toFixed(2)} R
                </dd>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <dt className="flex items-center gap-1.5 text-slate-400">
                  <span>{l.avgLoss}</span>
                  <InfoTooltip align="left" text={l.tipAvgLoss} />
                </dt>
                <dd className="font-mono font-semibold text-rose-400 tabular-nums">
                  {stats.avgLossR > 0 ? `-${stats.avgLossR.toFixed(2)} R` : '0.00 R'}
                </dd>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <dt className="flex items-center gap-1.5 text-slate-400">
                  <span>{l.payoff}</span>
                  <InfoTooltip align="left" text={l.tipPayoff} />
                </dt>
                <dd className="font-mono font-semibold text-slate-100 tabular-nums">
                  {primaryFmt.payoffText}
                </dd>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <dt className="flex items-center gap-1.5 text-slate-400">
                  <span>{l.maxWinStreak}</span>
                  <InfoTooltip align="left" text={l.tipWinStreak} />
                </dt>
                <dd className="font-mono font-semibold text-emerald-400 tabular-nums">
                  {stats.maxConsecutiveWins}
                </dd>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <dt className="flex items-center gap-1.5 text-slate-400">
                  <span>{l.maxLossStreak}</span>
                  <InfoTooltip align="left" text={l.tipLossStreak} />
                </dt>
                <dd className="font-mono font-semibold text-rose-400 tabular-nums">
                  {stats.maxConsecutiveLosses}
                </dd>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <dt className="flex items-center gap-1.5 text-slate-400">
                  <span>{l.bestWorst}</span>
                  <InfoTooltip align="left" text={l.tipBestWorst} />
                </dt>
                <dd className="font-mono font-semibold tabular-nums">
                  <span className="text-emerald-400">{formatR(stats.bestTradeR)}</span>
                  <span className="mx-1.5 text-slate-500">/</span>
                  <span className="text-rose-400">{formatR(stats.worstTradeR)}</span>
                </dd>
              </div>
            </dl>
          )}
        </section>

        {/* Card C: Institutional Risk-Adjusted Ratios */}
        <section className="rounded-lg border border-[#1E2634] bg-[#121721] p-5 shadow-sm transition-colors hover:border-[#263042]">
          <div className="mb-3 flex items-center justify-between border-b border-[#1E2634] pb-3">
            <h3 className="text-sm font-semibold text-slate-100">{l.cardC}</h3>
            <ShieldCheck className="h-4 w-4 text-sky-400" />
          </div>
          {renderColumnHeaders()}
          {comparisonStats && compFmt ? (
            <dl className="divide-y divide-[#1E2634] text-xs">
              <div className="grid grid-cols-[minmax(0,1fr)_82px_92px] items-center gap-2 py-2.5">
                <dt className="flex items-center gap-1.5 text-slate-400">
                  <span className="truncate">{l.sharpe}</span>
                  <InfoTooltip align="left" text={l.tipSharpe} />
                </dt>
                <dd
                  className={`text-right font-mono font-semibold tabular-nums whitespace-nowrap ${
                    (stats.sharpeRatio ?? 0) >= 1.5
                      ? 'text-emerald-400'
                      : (stats.sharpeRatio ?? 0) >= 0.8
                        ? 'text-sky-400'
                        : 'text-slate-100'
                  }`}
                >
                  {primaryFmt.sharpeText}
                </dd>
                <dd
                  className={`text-right font-mono font-semibold tabular-nums whitespace-nowrap ${
                    (comparisonStats.sharpeRatio ?? 0) >= 1.5
                      ? 'text-emerald-400'
                      : (comparisonStats.sharpeRatio ?? 0) >= 0.8
                        ? 'text-sky-400'
                        : 'text-slate-100'
                  }`}
                >
                  {compFmt.sharpeText}
                </dd>
              </div>
              <div className="grid grid-cols-[minmax(0,1fr)_82px_92px] items-center gap-2 py-2.5">
                <dt className="flex items-center gap-1.5 text-slate-400">
                  <span className="truncate">{l.sortino}</span>
                  <InfoTooltip align="left" text={l.tipSortino} />
                </dt>
                <dd className="text-right font-mono font-semibold text-slate-100 tabular-nums whitespace-nowrap">
                  {primaryFmt.sortinoText}
                </dd>
                <dd className="text-right font-mono font-semibold text-slate-100 tabular-nums whitespace-nowrap">
                  {compFmt.sortinoText}
                </dd>
              </div>
              <div className="grid grid-cols-[minmax(0,1fr)_82px_92px] items-center gap-2 py-2.5">
                <dt className="flex items-center gap-1.5 text-slate-400">
                  <span className="truncate">{l.calmar}</span>
                  <InfoTooltip align="left" text={l.tipCalmar} />
                </dt>
                <dd className="text-right font-mono font-semibold text-slate-100 tabular-nums whitespace-nowrap">
                  {primaryFmt.calmarText}
                </dd>
                <dd className="text-right font-mono font-semibold text-slate-100 tabular-nums whitespace-nowrap">
                  {compFmt.calmarText}
                </dd>
              </div>
              <div className="grid grid-cols-[minmax(0,1fr)_82px_92px] items-center gap-2 py-2.5">
                <dt className="flex items-center gap-1.5 text-slate-400">
                  <span className="truncate">{l.recovery}</span>
                  <InfoTooltip align="left" text={l.tipRecovery} />
                </dt>
                <dd className="text-right font-mono font-semibold text-slate-100 tabular-nums whitespace-nowrap">
                  {primaryFmt.recoveryText}
                </dd>
                <dd className="text-right font-mono font-semibold text-slate-100 tabular-nums whitespace-nowrap">
                  {compFmt.recoveryText}
                </dd>
              </div>
              <div className="grid grid-cols-[minmax(0,1fr)_82px_92px] items-center gap-2 py-2.5">
                <dt className="flex items-center gap-1.5 text-slate-400">
                  <span className="truncate">{l.ror}</span>
                  <InfoTooltip align="left" text={l.tipRor} />
                </dt>
                <dd
                  className={`text-right font-mono font-semibold tabular-nums whitespace-nowrap ${
                    stats.riskOfRuinPct < 5
                      ? 'text-emerald-400'
                      : stats.riskOfRuinPct < 20
                        ? 'text-amber-400'
                        : 'text-rose-400'
                  }`}
                >
                  {stats.riskOfRuinPct.toFixed(2)}%
                </dd>
                <dd
                  className={`text-right font-mono font-semibold tabular-nums whitespace-nowrap ${
                    comparisonStats.riskOfRuinPct < 5
                      ? 'text-emerald-400'
                      : comparisonStats.riskOfRuinPct < 20
                        ? 'text-amber-400'
                        : 'text-rose-400'
                  }`}
                >
                  {comparisonStats.riskOfRuinPct.toFixed(2)}%
                </dd>
              </div>
              <div className="grid grid-cols-[minmax(0,1fr)_82px_92px] items-center gap-2 py-2.5">
                <dt className="flex items-center gap-1.5 text-slate-400">
                  <span className="truncate">{l.maxDdPct}</span>
                  <InfoTooltip align="left" text={l.tipMaxDd} />
                </dt>
                <dd className="text-right font-mono text-[11px] leading-tight font-semibold text-rose-400 tabular-nums">
                  <div className="whitespace-nowrap">-{stats.maxDrawdownR.toFixed(2)} R</div>
                  <div className="text-rose-300/80 whitespace-nowrap">
                    (-{stats.maxDrawdownPct.toFixed(2)}%)
                  </div>
                </dd>
                <dd className="text-right font-mono text-[11px] leading-tight font-semibold text-rose-400 tabular-nums">
                  <div className="whitespace-nowrap">
                    -{comparisonStats.maxDrawdownR.toFixed(2)} R
                  </div>
                  <div className="text-rose-300/80 whitespace-nowrap">
                    (-{comparisonStats.maxDrawdownPct.toFixed(2)}%)
                  </div>
                </dd>
              </div>
            </dl>
          ) : (
            <dl className="divide-y divide-[#1E2634] text-xs">
              <div className="flex items-center justify-between py-2.5">
                <dt className="flex items-center gap-1.5 text-slate-400">
                  <span>{l.sharpe}</span>
                  <InfoTooltip align="left" text={l.tipSharpe} />
                </dt>
                <dd
                  className={`font-mono font-semibold tabular-nums ${
                    (stats.sharpeRatio ?? 0) >= 1.5
                      ? 'text-emerald-400'
                      : (stats.sharpeRatio ?? 0) >= 0.8
                        ? 'text-sky-400'
                        : 'text-slate-100'
                  }`}
                >
                  {primaryFmt.sharpeText}
                </dd>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <dt className="flex items-center gap-1.5 text-slate-400">
                  <span>{l.sortino}</span>
                  <InfoTooltip align="left" text={l.tipSortino} />
                </dt>
                <dd className="font-mono font-semibold text-slate-100 tabular-nums">
                  {primaryFmt.sortinoText}
                </dd>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <dt className="flex items-center gap-1.5 text-slate-400">
                  <span>{l.calmar}</span>
                  <InfoTooltip align="left" text={l.tipCalmar} />
                </dt>
                <dd className="font-mono font-semibold text-slate-100 tabular-nums">
                  {primaryFmt.calmarText}
                </dd>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <dt className="flex items-center gap-1.5 text-slate-400">
                  <span>{l.recovery}</span>
                  <InfoTooltip align="left" text={l.tipRecovery} />
                </dt>
                <dd className="font-mono font-semibold text-slate-100 tabular-nums">
                  {primaryFmt.recoveryText}
                </dd>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <dt className="flex items-center gap-1.5 text-slate-400">
                  <span>{l.ror}</span>
                  <InfoTooltip align="left" text={l.tipRor} />
                </dt>
                <dd
                  className={`font-mono font-semibold tabular-nums ${
                    stats.riskOfRuinPct < 5
                      ? 'text-emerald-400'
                      : stats.riskOfRuinPct < 20
                        ? 'text-amber-400'
                        : 'text-rose-400'
                  }`}
                >
                  {stats.riskOfRuinPct.toFixed(2)}%
                </dd>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <dt className="flex items-center gap-1.5 text-slate-400">
                  <span>{l.maxDdPct}</span>
                  <InfoTooltip align="left" text={l.tipMaxDd} />
                </dt>
                <dd className="font-mono font-semibold text-rose-400 tabular-nums">
                  -{stats.maxDrawdownR.toFixed(2)} R (-{stats.maxDrawdownPct.toFixed(2)}%)
                </dd>
              </div>
            </dl>
          )}
        </section>
      </div>

      {/* Period PnL Distribution Bar Chart (Monthly / Daily in R) */}
      <section className="rounded-lg border border-[#1E2634] bg-[#121721] p-5 shadow-sm">
        <div className="mb-4 flex min-h-[38px] flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <BarChart3 className="h-4 w-4 text-sky-400" />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-semibold text-slate-100">{l.pnlTitle}</h3>
                {isComparison && liveStartDate ? (
                  <span
                    title={
                      lang === 'en'
                        ? 'Comparison starts dynamically per asset from the first recorded Journal Reale trade date.'
                        : lang === 'es'
                          ? 'Comparativa alineada dinámicamente por activo desde la primera fecha registrada en Journal Reale.'
                          : 'Confronto allineato dinamicamente per singolo asset dalla prima data reale registrata in Journal Reale.'
                    }
                    className="rounded border border-emerald-500/35 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] font-medium text-emerald-300 tabular-nums whitespace-nowrap"
                  >
                    {lang === 'en'
                      ? `Live Start: ${formatDisplayDate(liveStartDate)}`
                      : lang === 'es'
                        ? `Inicio Live: ${formatDisplayDate(liveStartDate)}`
                        : `Inizio Journal Reale: ${formatDisplayDate(liveStartDate)}`}
                  </span>
                ) : null}
              </div>
              <p className="text-xs text-slate-400">{l.pnlSub}</p>
            </div>
          </div>

          <div className="flex min-h-[30px] flex-wrap items-center gap-3">
            {hoveredPeriod ? (
              <div className="rounded border border-[#263042] bg-[#0B0E14] px-2.5 py-1 font-mono text-xs tabular-nums">
                <span className="text-slate-300">{hoveredPeriod.displayLabel}: </span>
                {isComparison ? (
                  <>
                    <span className="text-slate-400">{primaryLabel} </span>
                    <span
                      className={
                        hoveredPeriod.tradesCount === 0
                          ? 'text-slate-500'
                          : hoveredPeriod.netR >= 0
                            ? 'font-bold text-emerald-400'
                            : 'font-bold text-rose-400'
                      }
                    >
                      {hoveredPeriod.tradesCount > 0 ? formatR(hoveredPeriod.netR) : '—'}
                    </span>
                    <span className="mx-1.5 text-slate-600">·</span>
                    <span className="text-slate-400">{comparisonLabel} </span>
                    <span
                      className={
                        (hoveredPeriod.comparisonTradesCount ?? 0) > 0
                          ? 'font-bold text-[#60A5FA]'
                          : 'text-slate-500'
                      }
                    >
                      {(hoveredPeriod.comparisonTradesCount ?? 0) > 0 &&
                      hoveredPeriod.comparisonNetR !== null &&
                      hoveredPeriod.comparisonNetR !== undefined
                        ? formatR(hoveredPeriod.comparisonNetR)
                        : '—'}
                    </span>
                  </>
                ) : (
                  <>
                    <span
                      className={
                        hoveredPeriod.netR >= 0 ? 'font-bold text-emerald-400' : 'font-bold text-rose-400'
                      }
                    >
                      {formatR(hoveredPeriod.netR)}
                    </span>
                    <span className="ml-2 text-slate-500">
                      ({hoveredPeriod.tradesCount} {l.tradesLabel})
                    </span>
                  </>
                )}
              </div>
            ) : isComparison && effectiveSelectedPeriod ? (
              <div className="rounded border border-sky-500/35 bg-sky-500/10 px-2.5 py-1 font-mono text-[11px] text-sky-300 tabular-nums">
                {lang === 'en' ? 'Selected:' : lang === 'es' ? 'Seleccionado:' : 'Selezionato:'}{' '}
                <span className="font-semibold text-sky-200">
                  {formatPeriodLabels(effectiveSelectedPeriod, pnlMode, lang).full}
                </span>
              </div>
            ) : null}

            <div
              role="group"
              aria-label="Raggruppamento PnL"
              className="flex items-center gap-1 rounded-md border border-[#1E2634] bg-[#0B0E14] p-0.5 text-[11px] font-medium"
            >
              <button
                type="button"
                onClick={() => setPnlMode('monthly')}
                className={`rounded px-2.5 py-1 transition-colors ${
                  pnlMode === 'monthly'
                    ? 'bg-sky-600 text-white'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                {l.monthly}
              </button>
              <button
                type="button"
                onClick={() => setPnlMode('weekly')}
                className={`rounded px-2.5 py-1 transition-colors ${
                  pnlMode === 'weekly'
                    ? 'bg-sky-600 text-white'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                {l.weekly}
              </button>
              <button
                type="button"
                onClick={() => setPnlMode('daily')}
                className={`rounded px-2.5 py-1 transition-colors ${
                  pnlMode === 'daily'
                    ? 'bg-sky-600 text-white'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                {l.daily}
              </button>
            </div>
          </div>
        </div>

        {/* Compact Top-Left Legend when comparing Backtest vs Journal Reale */}
        {isComparison ? (
          <div className="mb-3 flex flex-wrap items-center gap-4 text-[11px] font-medium text-slate-300">
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-flex h-2.5 w-3 overflow-hidden rounded-xs">
                <span className="h-full w-1/2 bg-emerald-500" />
                <span className="h-full w-1/2 bg-rose-500" />
              </span>
              <span>{primaryLabel}</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                className="inline-block h-2.5 w-2.5 rounded-xs"
                style={{ backgroundColor: '#3B82F6' }}
              />
              <span>{comparisonLabel}</span>
            </span>
          </div>
        ) : null}

        {visibleMerged.length === 0 ? (
          <div className="flex h-36 items-center justify-center rounded-md border border-dashed border-[#263042] bg-[#0B0E14]/70 text-xs text-slate-400">
            {l.emptyPnl}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <div
              className="relative pt-2 pb-1"
              style={{
                minWidth: `${Math.max(460, visibleMerged.length * (isComparison ? 84 : 64))}px`,
              }}
            >
              <div className="relative flex h-44 items-stretch gap-2">
                {/* Zero baseline */}
                <div className="pointer-events-none absolute inset-x-0 top-1/2 border-t border-dashed border-slate-600/70" />

                {visibleMerged.map((item) => {
                  const p = item.primary;
                  const c = item.comparison;
                  const formatted = formatPeriodLabels(item.period, pnlMode, lang);
                  const isSelected = isComparison && effectiveSelectedPeriod === item.period;

                  if (!isComparison && p) {
                    const pct = Math.max(10, Math.round((Math.abs(p.netR) / maxAbsR) * 82));
                    const positive = p.netR >= 0;
                    return (
                      <div
                        key={item.period}
                        role="button"
                        tabIndex={0}
                        onClick={() => handleSelectBar(item.period)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            handleSelectBar(item.period);
                          }
                        }}
                        onMouseEnter={() =>
                          setHoveredPeriod({
                            ...p,
                            displayLabel: formatted.full,
                          })
                        }
                        onMouseLeave={() => setHoveredPeriod(null)}
                        className="group relative flex flex-1 min-w-[56px] flex-col cursor-pointer rounded-md transition-colors hover:bg-white/[0.03]"
                      >
                        <div className="flex flex-1 flex-col items-center justify-end pb-0.5">
                          {positive ? (
                            <>
                              <span className="mb-0.5 font-mono text-[10px] text-emerald-400 tabular-nums">
                                {p.netR > 0 ? `+${p.netR.toFixed(1)}` : '0.0'}
                              </span>
                              <div
                                style={{ height: `${pct}%` }}
                                className="w-full max-w-[32px] rounded-t bg-emerald-500/85 transition-opacity group-hover:opacity-80"
                              />
                            </>
                          ) : null}
                        </div>

                        <div className="flex flex-1 flex-col items-center justify-start pt-0.5">
                          {!positive ? (
                            <>
                              <div
                                style={{ height: `${pct}%` }}
                                className="w-full max-w-[32px] rounded-b bg-rose-500/85 transition-opacity group-hover:opacity-80"
                              />
                              <span className="mt-0.5 font-mono text-[10px] text-rose-400 tabular-nums">
                                {p.netR.toFixed(1)}
                              </span>
                            </>
                          ) : null}
                        </div>
                      </div>
                    );
                  }

                  const hasP = p !== null && p.tradesCount > 0;
                  const hasC = c !== null && c.tradesCount > 0;
                  const pVal = p?.netR ?? 0;
                  const cVal = c?.netR ?? 0;
                  const pPct = Math.max(8, Math.round((Math.abs(pVal) / maxAbsR) * 80));
                  const cPct = Math.max(8, Math.round((Math.abs(cVal) / maxAbsR) * 80));
                  const pPos = pVal >= 0;
                  const cPos = cVal >= 0;

                  return (
                    <div
                      key={item.period}
                      role="button"
                      tabIndex={0}
                      aria-pressed={isSelected}
                      onClick={() => handleSelectBar(item.period)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          handleSelectBar(item.period);
                        }
                      }}
                      onMouseEnter={() =>
                        setHoveredPeriod({
                          period: item.period,
                          displayLabel: formatted.full,
                          netR: pVal,
                          tradesCount: p?.tradesCount ?? 0,
                          comparisonNetR: hasC ? cVal : null,
                          comparisonTradesCount: c?.tradesCount ?? 0,
                        })
                      }
                      onMouseLeave={() => setHoveredPeriod(null)}
                      className={`group relative flex flex-1 min-w-[76px] flex-col cursor-pointer rounded-md px-0.5 transition-all ${
                        isSelected
                          ? 'bg-sky-500/[0.12] ring-1 ring-sky-400/75'
                          : 'hover:bg-white/[0.04]'
                      }`}
                    >
                      {/* Top half: Positive grouped bars */}
                      <div className="flex flex-1 items-end justify-center gap-1 pb-0.5">
                        <div className="flex h-full flex-1 flex-col items-center justify-end">
                          {hasP && pPos ? (
                            <>
                              <span className="mb-0.5 font-mono text-[10px] text-emerald-400 tabular-nums whitespace-nowrap">
                                {pVal > 0 ? `+${pVal.toFixed(1)}` : '0.0'}
                              </span>
                              <div
                                style={{ height: `${pPct}%` }}
                                className={`w-full max-w-[22px] rounded-t bg-emerald-500 transition-opacity ${
                                  isSelected ? 'opacity-100' : 'opacity-85 group-hover:opacity-100'
                                }`}
                              />
                            </>
                          ) : null}
                        </div>

                        <div className="flex h-full flex-1 flex-col items-center justify-end">
                          {hasC && cPos ? (
                            <>
                              <span className="mb-0.5 font-mono text-[10px] text-[#60A5FA] tabular-nums whitespace-nowrap">
                                {cVal > 0 ? `+${cVal.toFixed(1)}` : '0.0'}
                              </span>
                              <div
                                style={{ height: `${cPct}%`, backgroundColor: '#3B82F6' }}
                                className={`w-full max-w-[22px] rounded-t transition-opacity ${
                                  isSelected ? 'opacity-100' : 'opacity-90 group-hover:opacity-100'
                                }`}
                              />
                            </>
                          ) : null}
                        </div>
                      </div>

                      {/* Bottom half: Negative grouped bars */}
                      <div className="flex flex-1 items-start justify-center gap-1 pt-0.5">
                        <div className="flex h-full flex-1 flex-col items-center justify-start">
                          {hasP && !pPos ? (
                            <>
                              <div
                                style={{ height: `${pPct}%` }}
                                className={`w-full max-w-[22px] rounded-b bg-rose-500 transition-opacity ${
                                  isSelected ? 'opacity-100' : 'opacity-85 group-hover:opacity-100'
                                }`}
                              />
                              <span className="mt-0.5 font-mono text-[10px] text-rose-400 tabular-nums whitespace-nowrap">
                                {pVal.toFixed(1)}
                              </span>
                            </>
                          ) : null}
                        </div>

                        <div className="flex h-full flex-1 flex-col items-center justify-start">
                          {hasC && !cPos ? (
                            <>
                              <div
                                style={{ height: `${cPct}%`, backgroundColor: '#3B82F6' }}
                                className={`w-full max-w-[22px] rounded-b transition-opacity ${
                                  isSelected ? 'opacity-100' : 'opacity-90 group-hover:opacity-100'
                                }`}
                              />
                              <span className="mt-0.5 font-mono text-[10px] text-[#60A5FA] tabular-nums whitespace-nowrap">
                                {cVal.toFixed(1)}
                              </span>
                            </>
                          ) : null}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* X-axis period labels */}
              <div className="mt-2 flex gap-2 border-t border-[#1E2634] pt-2">
                {visibleMerged.map((item) => {
                  const formatted = formatPeriodLabels(item.period, pnlMode, lang);
                  const isSelected = isComparison && effectiveSelectedPeriod === item.period;
                  return (
                    <button
                      key={`lbl_${item.period}`}
                      type="button"
                      onClick={() => handleSelectBar(item.period)}
                      title={formatted.full}
                      className={`flex flex-1 ${
                        isComparison ? 'min-w-[76px]' : 'min-w-[56px]'
                      } flex-col items-center rounded px-1 py-0.5 text-center font-mono text-[10px] leading-tight whitespace-nowrap transition-colors ${
                        isSelected
                          ? 'bg-sky-500/20 font-semibold text-sky-300 ring-1 ring-sky-400/50'
                          : 'text-slate-300 hover:bg-white/[0.04] hover:text-white'
                      }`}
                    >
                      <span>{formatted.primary}</span>
                      {formatted.secondary ? (
                        <span className={`text-[9px] ${isSelected ? 'text-sky-300/80' : 'text-slate-500'}`}>
                          {formatted.secondary}
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
});
