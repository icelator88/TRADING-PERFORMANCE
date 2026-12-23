import { memo } from 'react';
import { Calendar, GitCompareArrows, Highlighter } from 'lucide-react';
import type { Language } from '../types/trading';
import { InfoTooltip } from './InfoTooltip';

export type BacktestDatePreset = 'ALL' | '6M' | '1Y' | '2Y' | '3Y' | 'CUSTOM';
export type BacktestCompareMode = 'auto' | 'custom';

export interface ResolvedDateRange {
  from: string | null;
  to: string | null;
  isValid: boolean;
  error: string | null;
  months?: number;
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isValidIsoDate(val: string | null | undefined): val is string {
  if (!val || !ISO_DATE_RE.test(val)) return false;
  const [y, m, d] = val.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

function formatUtcIso(dt: Date): string {
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysIso(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return formatUtcIso(dt);
}

/**
 * Shifts an ISO date by deltaMonths with safe month-end clamping
 * (e.g., 2026-08-31 minus 6 months -> 2026-02-28).
 */
export function shiftIsoMonthsClamped(isoDate: string, deltaMonths: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const targetYearMonth = new Date(Date.UTC(y, m - 1 + deltaMonths, 1));
  const targetYear = targetYearMonth.getUTCFullYear();
  const targetMonth = targetYearMonth.getUTCMonth();
  const lastDayOfTarget = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  const clampedDay = Math.min(d, lastDayOfTarget);
  return formatUtcIso(new Date(Date.UTC(targetYear, targetMonth, clampedDay)));
}

function mondayMsUtc(isoDate: string): number {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const dayOffset = (dt.getUTCDay() + 6) % 7; // Mon=0 .. Sun=6
  return dt.getTime() - dayOffset * 86400000;
}

/**
 * Computes Mon–Sun calendar weeks covered by [fromIso, toIso] (minimum 1 week for valid spans).
 */
export function computeSpanCalendarWeeks(
  fromIso: string | null,
  toIso: string | null,
): number {
  if (!isValidIsoDate(fromIso) || !isValidIsoDate(toIso) || fromIso > toIso) {
    return 0;
  }
  const startMon = mondayMsUtc(fromIso);
  const endMon = mondayMsUtc(toIso);
  return Math.max(1, Math.round((endMon - startMon) / (7 * 86400000)) + 1);
}

function daysBetweenInclusive(fromIso: string, toIso: string): number {
  const [y1, m1, d1] = fromIso.split('-').map(Number);
  const [y2, m2, d2] = toIso.split('-').map(Number);
  const t1 = Date.UTC(y1, m1 - 1, d1);
  const t2 = Date.UTC(y2, m2 - 1, d2);
  return Math.max(1, Math.round((t2 - t1) / 86400000) + 1);
}

export function resolveBacktestPrimaryRange(params: {
  preset: BacktestDatePreset;
  customFrom: string;
  customTo: string;
  datasetMinDate: string | null;
  datasetMaxDate: string | null;
  lang: Language;
}): ResolvedDateRange {
  const { preset, customFrom, customTo, datasetMinDate, datasetMaxDate, lang } = params;
  const isEn = lang === 'en';
  const isEs = lang === 'es';

  if (preset === 'ALL') {
    return {
      from: datasetMinDate,
      to: datasetMaxDate,
      isValid: true,
      error: null,
    };
  }

  if (preset === 'CUSTOM') {
    const hasFrom = customFrom.trim() !== '';
    const hasTo = customTo.trim() !== '';
    const validFrom = hasFrom ? isValidIsoDate(customFrom) : true;
    const validTo = hasTo ? isValidIsoDate(customTo) : true;

    if (!validFrom || !validTo) {
      return {
        from: hasFrom ? customFrom : null,
        to: hasTo ? customTo : null,
        isValid: false,
        error: isEn
          ? 'Please enter valid start and end dates.'
          : isEs
            ? 'Introduce fechas válidas de inicio y fin.'
            : 'Inserisci date iniziali e finali valide.',
      };
    }

    if (hasFrom && hasTo && customFrom > customTo) {
      return {
        from: customFrom,
        to: customTo,
        isValid: false,
        error: isEn
          ? 'Start date cannot be after end date.'
          : isEs
            ? 'La fecha inicial no puede ser posterior a la final.'
            : 'La data iniziale non può essere successiva alla data finale.',
      };
    }

    return {
      from: hasFrom ? customFrom : datasetMinDate,
      to: hasTo ? customTo : datasetMaxDate,
      isValid: true,
      error: null,
    };
  }

  // Preset windows relative to the latest trade date in the dataset
  const monthsMap: Record<'6M' | '1Y' | '2Y' | '3Y', number> = {
    '6M': 6,
    '1Y': 12,
    '2Y': 24,
    '3Y': 36,
  };
  const months = monthsMap[preset];
  if (!datasetMaxDate || !isValidIsoDate(datasetMaxDate)) {
    return { from: null, to: null, isValid: true, error: null, months };
  }

  const from = shiftIsoMonthsClamped(datasetMaxDate, -months);
  return {
    from,
    to: datasetMaxDate,
    isValid: true,
    error: null,
    months,
  };
}

export function resolveBacktestCompareRange(params: {
  enabled: boolean;
  mode: BacktestCompareMode;
  primaryPreset: BacktestDatePreset;
  primaryRange: ResolvedDateRange;
  customFrom: string;
  customTo: string;
  lang: Language;
}): ResolvedDateRange | null {
  const {
    enabled,
    mode,
    primaryPreset,
    primaryRange,
    customFrom,
    customTo,
    lang,
  } = params;
  if (!enabled) return null;

  const isEn = lang === 'en';
  const isEs = lang === 'es';

  if (mode === 'custom') {
    const hasFrom = customFrom.trim() !== '';
    const hasTo = customTo.trim() !== '';
    if (!hasFrom || !hasTo) {
      return {
        from: hasFrom ? customFrom : null,
        to: hasTo ? customTo : null,
        isValid: false,
        error: isEn
          ? 'Select both "Compare From" and "Compare To" dates.'
          : isEs
            ? 'Selecciona ambas fechas de comparación.'
            : 'Seleziona sia "Confronta Da" sia "Confronta A".',
      };
    }
    if (!isValidIsoDate(customFrom) || !isValidIsoDate(customTo)) {
      return {
        from: customFrom,
        to: customTo,
        isValid: false,
        error: isEn
          ? 'Invalid comparison dates.'
          : isEs
            ? 'Fechas de comparación no válidas.'
            : 'Date di confronto non valide.',
      };
    }
    if (customFrom > customTo) {
      return {
        from: customFrom,
        to: customTo,
        isValid: false,
        error: isEn
          ? 'Compare start date cannot be after end date.'
          : isEs
            ? 'La fecha inicial de comparación no puede ser posterior a la final.'
            : 'La data iniziale di confronto non può essere successiva alla finale.',
      };
    }
    return {
      from: customFrom,
      to: customTo,
      isValid: true,
      error: null,
    };
  }

  // Auto mode: immediately preceding window of the same length
  if (primaryPreset === 'ALL') {
    return {
      from: null,
      to: null,
      isValid: false,
      error: isEn
        ? 'Select 6M–3Y or Custom to auto-compare with the previous window, or switch to Custom.'
        : isEs
          ? 'Selecciona 6M–3Y o Personalizado para comparar automáticamente, o cambia a Personalizado.'
          : 'Seleziona 6M–3Y o Personalizzato per il confronto automatico con il periodo precedente, oppure passa a Personalizzato.',
    };
  }

  if (!primaryRange.isValid || !primaryRange.from || !primaryRange.to) {
    return {
      from: null,
      to: null,
      isValid: false,
      error: isEn
        ? 'Primary period is incomplete or empty.'
        : isEs
          ? 'El periodo principal está incompleto o vacío.'
          : 'Il periodo principale è incompleto o vuoto.',
    };
  }

  const compareTo = addDaysIso(primaryRange.from, -1);
  if (primaryRange.months) {
    const compareFrom = shiftIsoMonthsClamped(primaryRange.from, -primaryRange.months);
    return {
      from: compareFrom,
      to: compareTo,
      isValid: true,
      error: null,
      months: primaryRange.months,
    };
  }

  const spanDays = daysBetweenInclusive(primaryRange.from, primaryRange.to);
  const compareFrom = addDaysIso(compareTo, -(spanDays - 1));
  return {
    from: compareFrom,
    to: compareTo,
    isValid: true,
    error: null,
  };
}

interface BacktestDateRangeBarProps {
  lang: Language;
  preset: BacktestDatePreset;
  onPresetChange: (next: BacktestDatePreset) => void;
  customFrom: string;
  customTo: string;
  onCustomFromChange: (val: string) => void;
  onCustomToChange: (val: string) => void;
  primaryRange: ResolvedDateRange;
  primaryWeeks: number;
  compareEnabled: boolean;
  onToggleCompare: () => void;
  compareMode: BacktestCompareMode;
  onCompareModeChange: (next: BacktestCompareMode) => void;
  compareFrom: string;
  compareTo: string;
  onCompareFromChange: (val: string) => void;
  onCompareToChange: (val: string) => void;
  compareRange: ResolvedDateRange | null;
  compareWeeks: number;
  datasetMaxDate: string | null;
  highlightFromEnabled: boolean;
  onToggleHighlightFrom: () => void;
  highlightFromDate: string;
  onHighlightFromDateChange: (val: string) => void;
  highlightedCount?: number;
}

export const BacktestDateRangeBar = memo(function BacktestDateRangeBar({
  lang,
  preset,
  onPresetChange,
  customFrom,
  customTo,
  onCustomFromChange,
  onCustomToChange,
  primaryRange,
  primaryWeeks,
  compareEnabled,
  onToggleCompare,
  compareMode,
  onCompareModeChange,
  compareFrom,
  compareTo,
  onCompareFromChange,
  onCompareToChange,
  compareRange,
  compareWeeks,
  datasetMaxDate,
  highlightFromEnabled,
  onToggleHighlightFrom,
  highlightFromDate,
  onHighlightFromDateChange,
  highlightedCount = 0,
}: BacktestDateRangeBarProps) {
  const isEn = lang === 'en';
  const isEs = lang === 'es';

  const presets: { id: BacktestDatePreset; label: string }[] = [
    { id: 'ALL', label: isEn ? 'All Time' : isEs ? 'Todo' : 'All Time' },
    { id: '6M', label: '6M' },
    { id: '1Y', label: '1Y' },
    { id: '2Y', label: '2Y' },
    { id: '3Y', label: '3Y' },
    { id: 'CUSTOM', label: isEn ? 'Custom' : isEs ? 'Personalizado' : 'Custom' },
  ];

  const activeRangeLabel =
    primaryRange.from && primaryRange.to
      ? `${primaryRange.from} → ${primaryRange.to}`
      : primaryRange.from
        ? `≥ ${primaryRange.from}`
        : primaryRange.to
          ? `≤ ${primaryRange.to}`
          : '—';

  const compareRangeLabel =
    compareRange?.isValid && compareRange.from && compareRange.to
      ? `${compareRange.from} → ${compareRange.to}`
      : null;

  return (
    <section
      aria-label={isEn ? 'Backtest date range filter' : 'Filtro periodo Backtest'}
      className="rounded-lg border border-[#1E2634] bg-[#121721] px-4 py-3 shadow-sm space-y-2.5"
    >
      {/* Row 1: Preset buttons + active range badge + Compare Periods toggle */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 text-xs font-medium text-slate-400">
            <Calendar className="h-3.5 w-3.5 text-sky-400" />
            <span>{isEn ? 'Period' : isEs ? 'Periodo' : 'Periodo'}</span>
          </div>

          <div
            role="group"
            aria-label={isEn ? 'Date range presets' : 'Preset intervallo date'}
            className="inline-flex flex-wrap items-center rounded-md border border-[#263042] bg-[#0B0E14] p-0.5 text-xs"
          >
            {presets.map((p) => {
              const active = preset === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onPresetChange(p.id)}
                  className={`rounded px-2.5 py-1 font-mono text-[11px] font-semibold transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-sky-500 text-slate-950 shadow-xs'
                      : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  {p.label}
                </button>
              );
            })}
          </div>

          <span
            title={
              datasetMaxDate
                ? isEn
                  ? `Preset windows anchored to latest Backtest trade date (${datasetMaxDate})`
                  : isEs
                    ? `Ventanas calculadas desde la última fecha de Backtest (${datasetMaxDate})`
                    : `Finestre calcolate rispetto all'ultima data Backtest (${datasetMaxDate})`
                : undefined
            }
            className={`rounded border px-2 py-0.5 font-mono text-[11px] tabular-nums whitespace-nowrap ${
              primaryRange.isValid
                ? 'border-[#263042] bg-[#0B0E14] text-slate-200'
                : 'border-rose-500/45 bg-rose-500/10 text-rose-300'
            }`}
          >
            {activeRangeLabel}
            {primaryRange.isValid && primaryWeeks > 0
              ? ` · ${primaryWeeks} ${isEn ? 'wks' : isEs ? 'sem.' : 'sett.'}`
              : ''}
          </span>

          <span
            aria-hidden="true"
            className="hidden h-5 w-px bg-[#263042] sm:inline-block"
          />

          <div
            className={`inline-flex flex-wrap items-center gap-1.5 rounded-md border p-0.5 transition-colors ${
              highlightFromEnabled && isValidIsoDate(highlightFromDate)
                ? 'border-emerald-500/45 bg-emerald-500/10'
                : 'border-[#263042] bg-[#0B0E14]'
            }`}
          >
            <button
              type="button"
              aria-pressed={highlightFromEnabled}
              onClick={onToggleHighlightFrom}
              title={
                isEn
                  ? 'Highlight all Backtest trades on or after the selected date without filtering them out'
                  : isEs
                    ? 'Resalta todas las operaciones Backtest desde la fecha seleccionada sin filtrarlas'
                    : 'Evidenzia visivamente tutti i trade Backtest dalla data selezionata in poi senza escluderli da metriche o tabella'
              }
              className={`inline-flex items-center gap-1.5 rounded px-2 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                highlightFromEnabled
                  ? 'bg-emerald-500 text-slate-950 shadow-xs'
                  : 'text-slate-300 hover:text-emerald-200'
              }`}
            >
              <Highlighter className="h-3 w-3" />
              <span>
                {isEn
                  ? 'Highlight From Date'
                  : isEs
                    ? 'Resaltar desde Fecha'
                    : 'Evidenzia da Data'}
              </span>
            </button>

            <input
              type="date"
              aria-label={
                isEn
                  ? 'Highlight start date'
                  : isEs
                    ? 'Fecha inicial a resaltar'
                    : 'Data inizio evidenziazione'
              }
              value={highlightFromDate}
              onChange={(e) => onHighlightFromDateChange(e.target.value)}
              className="rounded border border-[#263042] bg-[#121721] px-2 py-0.5 font-mono text-[11px] text-slate-100 [color-scheme:dark] focus:border-emerald-500 focus:outline-none"
            />

            {highlightFromEnabled && isValidIsoDate(highlightFromDate) ? (
              <span
                className="rounded border border-emerald-400/40 bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-300 tabular-nums whitespace-nowrap"
                title={
                  isEn
                    ? `${highlightedCount} trades highlighted from ${highlightFromDate}`
                    : isEs
                      ? `${highlightedCount} operaciones resaltadas desde ${highlightFromDate}`
                      : `${highlightedCount} trade evidenziati dal ${highlightFromDate}`
                }
              >
                Live 100k · {highlightedCount}
              </span>
            ) : null}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-pressed={compareEnabled}
            onClick={onToggleCompare}
            className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
              compareEnabled
                ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300 shadow-xs'
                : 'border-[#263042] bg-[#0B0E14] text-slate-300 hover:border-emerald-500/40 hover:text-emerald-200'
            }`}
          >
            <GitCompareArrows className="h-3.5 w-3.5" />
            <span>
              {isEn
                ? 'Compare Periods'
                : isEs
                  ? 'Comparar Periodos'
                  : 'Confronta Periodi'}
            </span>
          </button>

          <InfoTooltip
            align="right"
            text={
              isEn
                ? 'Presets (6M, 1Y, 2Y, 3Y) are calculated relative to the latest trade date in the filtered Backtest dataset. Enable "Compare Periods" to inspect side-by-side deltas against the previous window of equal length or any custom range.'
                : isEs
                  ? 'Los presets (6M, 1Y, 2Y, 3Y) se calculan respecto a la última fecha del dataset Backtest filtrado. Activa "Comparar Periodos" para ver deltas frente al periodo anterior o un rango personalizado.'
                  : 'I preset (6M, 1Y, 2Y, 3Y) sono calcolati rispetto all’ultima data nel dataset Backtest filtrato. Attiva "Confronta Periodi" per confrontare affiancati Periodo A e Periodo B con i delta sui 6 KPI.'
            }
          />
        </div>
      </div>

      {/* Row 2: Custom Primary Range Inputs */}
      {preset === 'CUSTOM' ? (
        <div className="flex flex-wrap items-center gap-3 border-t border-[#1E2634] pt-2.5 text-xs">
          <label className="flex items-center gap-1.5 text-slate-300">
            <span className="text-[11px] text-slate-400">
              {isEn ? 'From' : isEs ? 'Desde' : 'Da'}
            </span>
            <input
              type="date"
              value={customFrom}
              max={customTo || undefined}
              onChange={(e) => onCustomFromChange(e.target.value)}
              className="rounded-md border border-[#263042] bg-[#0B0E14] px-2.5 py-1 font-mono text-[11px] text-slate-100 focus:border-sky-500 focus:outline-none"
            />
          </label>
          <label className="flex items-center gap-1.5 text-slate-300">
            <span className="text-[11px] text-slate-400">
              {isEn ? 'To' : isEs ? 'Hasta' : 'A'}
            </span>
            <input
              type="date"
              value={customTo}
              min={customFrom || undefined}
              onChange={(e) => onCustomToChange(e.target.value)}
              className="rounded-md border border-[#263042] bg-[#0B0E14] px-2.5 py-1 font-mono text-[11px] text-slate-100 focus:border-sky-500 focus:outline-none"
            />
          </label>
          {!primaryRange.isValid && primaryRange.error ? (
            <span className="text-[11px] font-medium text-rose-400">
              {primaryRange.error}
            </span>
          ) : null}
        </div>
      ) : null}

      {/* Row 3: Period-over-Period Comparison Controls */}
      {compareEnabled ? (
        <div className="flex flex-wrap items-center gap-3 border-t border-[#1E2634] pt-2.5 text-xs">
          <span className="font-mono text-[10px] font-semibold uppercase tracking-wide text-emerald-300">
            {isEn ? 'Period B:' : isEs ? 'Periodo B:' : 'Periodo B:'}
          </span>

          <div
            role="group"
            aria-label={isEn ? 'Comparison mode' : 'Modalità confronto'}
            className="inline-flex items-center rounded-md border border-[#263042] bg-[#0B0E14] p-0.5 text-[11px]"
          >
            <button
              type="button"
              aria-pressed={compareMode === 'auto'}
              onClick={() => onCompareModeChange('auto')}
              className={`rounded px-2 py-0.5 font-medium transition-colors whitespace-nowrap ${
                compareMode === 'auto'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              {isEn
                ? 'Previous Period'
                : isEs
                  ? 'Periodo Anterior'
                  : 'Periodo Precedente'}
            </button>
            <button
              type="button"
              aria-pressed={compareMode === 'custom'}
              onClick={() => onCompareModeChange('custom')}
              className={`rounded px-2 py-0.5 font-medium transition-colors whitespace-nowrap ${
                compareMode === 'custom'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              {isEn ? 'Custom' : isEs ? 'Personalizado' : 'Personalizzato'}
            </button>
          </div>

          {compareMode === 'custom' ? (
            <>
              <label className="flex items-center gap-1.5 text-slate-300">
                <span className="text-[11px] text-slate-400">
                  {isEn ? 'Compare From' : isEs ? 'Comparar Desde' : 'Confronta Da'}
                </span>
                <input
                  type="date"
                  value={compareFrom}
                  max={compareTo || undefined}
                  onChange={(e) => onCompareFromChange(e.target.value)}
                  className="rounded-md border border-[#263042] bg-[#0B0E14] px-2.5 py-1 font-mono text-[11px] text-slate-100 focus:border-emerald-500 focus:outline-none"
                />
              </label>
              <label className="flex items-center gap-1.5 text-slate-300">
                <span className="text-[11px] text-slate-400">
                  {isEn ? 'Compare To' : isEs ? 'Comparar Hasta' : 'Confronta A'}
                </span>
                <input
                  type="date"
                  value={compareTo}
                  min={compareFrom || undefined}
                  onChange={(e) => onCompareToChange(e.target.value)}
                  className="rounded-md border border-[#263042] bg-[#0B0E14] px-2.5 py-1 font-mono text-[11px] text-slate-100 focus:border-emerald-500 focus:outline-none"
                />
              </label>
            </>
          ) : null}

          {compareRangeLabel ? (
            <span className="rounded border border-amber-500/35 bg-amber-500/10 px-2 py-0.5 font-mono text-[11px] text-amber-300 tabular-nums whitespace-nowrap">
              B: {compareRangeLabel}
              {compareWeeks > 0
                ? ` · ${compareWeeks} ${isEn ? 'wks' : isEs ? 'sem.' : 'sett.'}`
                : ''}
            </span>
          ) : compareRange && !compareRange.isValid && compareRange.error ? (
            <span className="text-[11px] font-medium text-amber-300/90">
              {compareRange.error}
            </span>
          ) : null}
        </div>
      ) : null}
    </section>
  );
});
