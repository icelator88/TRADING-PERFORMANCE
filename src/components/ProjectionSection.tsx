import {
  memo,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Compass,
  Lock,
  RotateCcw,
  ShieldAlert,
  TrendingUp,
} from 'lucide-react';
import type {
  Language,
  PerformanceStats,
  ProjectionDataSourceMode,
  ProjectionSettings,
} from '../types/trading';
import { formatDisplayDate, roundTo } from '../utils/calculations';
import {
  getDefaultProjectionSettings,
  loadProjectionSettings,
  saveProjectionSettings,
} from '../utils/storage';

interface ProjectionSectionProps {
  lang: Language;
  dashboardStats?: PerformanceStats;
}

interface ProjectionTooltipProps {
  text: string;
  label: string;
}

function ProjectionTooltip({ text, label }: ProjectionTooltipProps) {
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [clickedOpen, setClickedOpen] = useState(false);
  const [coords, setCoords] = useState<{
    top: number;
    left: number;
    placeBelow: boolean;
  } | null>(null);

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const tooltipRef = useRef<HTMLDivElement | null>(null);
  const tooltipId = useId();

  const isOpen = clickedOpen || hovered || focused;

  const updatePosition = useCallback(() => {
    const triggerEl = triggerRef.current;
    if (!triggerEl) return;

    const rect = triggerEl.getBoundingClientRect();
    const viewportW = window.innerWidth;
    const viewportH = window.innerHeight;
    const margin = 12;
    const tooltipEl = tooltipRef.current;
    const tooltipW = Math.min(260, tooltipEl?.offsetWidth ?? 260);
    const tooltipH = tooltipEl?.offsetHeight ?? 90;

    const centerX = rect.left + rect.width / 2;
    const rawLeft = centerX - tooltipW / 2;
    const left = Math.max(
      margin,
      Math.min(rawLeft, viewportW - tooltipW - margin),
    );

    const spaceAbove = rect.top - margin;
    const spaceBelow = viewportH - rect.bottom - margin;
    const placeBelow = spaceAbove < tooltipH + 10 && spaceBelow > spaceAbove;

    const top = placeBelow ? rect.bottom + 8 : rect.top - 8;
    setCoords({ top, left, placeBelow });
  }, []);

  useLayoutEffect(() => {
    if (!isOpen) {
      setCoords(null);
      return;
    }
    updatePosition();
    const rafId = window.requestAnimationFrame(updatePosition);
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [isOpen, updatePosition]);

  useEffect(() => {
    if (!isOpen) return;

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (triggerRef.current?.contains(target)) return;
      if (tooltipRef.current?.contains(target)) return;
      setClickedOpen(false);
      setHovered(false);
      setFocused(false);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setClickedOpen(false);
        setHovered(false);
        setFocused(false);
        triggerRef.current?.blur();
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-label={`Info: ${label}`}
        aria-expanded={isOpen}
        aria-describedby={isOpen ? tooltipId : undefined}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (clickedOpen) {
            setClickedOpen(false);
            setHovered(false);
            setFocused(false);
            e.currentTarget.blur();
          } else {
            setClickedOpen(true);
          }
        }}
        className={`inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full border font-sans text-[10px] leading-none font-bold transition-colors focus:outline-none ${
          isOpen
            ? 'border-cyan-400/80 bg-cyan-500/20 text-cyan-300'
            : 'border-emerald-500/35 bg-[#0B0E14] text-slate-300 hover:border-cyan-400/70 hover:text-cyan-300 focus-visible:border-cyan-400/70 focus-visible:text-cyan-300'
        }`}
      >
        ?
      </button>

      {isOpen && typeof document !== 'undefined'
        ? createPortal(
            <div
              ref={tooltipRef}
              id={tooltipId}
              role="tooltip"
              style={{
                position: 'fixed',
                top: coords ? `${coords.top}px` : '-9999px',
                left: coords ? `${coords.left}px` : '-9999px',
                transform: coords?.placeBelow ? 'none' : 'translateY(-100%)',
                zIndex: 9999,
              }}
              className="pointer-events-auto w-max max-w-[260px] rounded-md border border-cyan-400/45 bg-[#090D14]/98 px-3 py-2 font-sans text-[11px] leading-relaxed font-normal normal-case tracking-normal text-white shadow-2xl backdrop-blur-sm"
            >
              {text}
            </div>,
            document.body,
          )
        : null}
    </>
  );
}

const QUICK_RISK_PRESETS = [0.3, 0.4, 0.5] as const;

function parseIsoDateUtcMs(iso: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utc = Date.UTC(year, month - 1, day);
  const check = new Date(utc);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return utc;
}

function addUtcDaysIso(startIso: string, daysToAdd: number): string | null {
  const startMs = parseIsoDateUtcMs(startIso);
  if (startMs === null || !Number.isFinite(daysToAdd)) return null;
  const targetMs = startMs + Math.round(daysToAdd) * 86_400_000;
  const d = new Date(targetMs);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatUsd(value: number): string {
  if (!Number.isFinite(value)) return '$0';
  const absVal = Math.abs(value);
  const hasCents = Math.abs(absVal - Math.round(absVal)) >= 0.005;
  const formatted = new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: hasCents ? 2 : 0,
    maximumFractionDigits: hasCents ? 2 : 0,
  }).format(absVal);
  return value < 0 ? `-${formatted}` : formatted;
}

function formatSignedR(value: number): string {
  if (!Number.isFinite(value)) return '0.00 R';
  const rounded = roundTo(value, 2);
  const sign = rounded > 0 ? '+' : rounded < 0 ? '-' : '';
  return `${sign}${Math.abs(rounded).toFixed(2)} R`;
}

export const ProjectionSection = memo(function ProjectionSection({
  lang,
  dashboardStats,
}: ProjectionSectionProps) {
  const [settings, setSettings] = useState<ProjectionSettings>(() =>
    loadProjectionSettings(),
  );
  const baseId = useId();

  useEffect(() => {
    saveProjectionSettings(settings);
  }, [settings]);

  const updateNumberField = (
    field: Exclude<
      keyof ProjectionSettings,
      | 'startDate'
      | 'targetDate'
      | 'dataSourceMode'
      | 'dashboardIncludeUf'
      | 'fixedRiskOnInitialBase'
      | 'commissionSpreadEnabled'
      | 'commissionSpreadPct'
    >,
    rawValue: string,
    allowNegative = false,
  ) => {
    const normalized = rawValue.replace(',', '.');
    const parsed = normalized === '' || normalized === '-' ? 0 : Number(normalized);
    if (!Number.isFinite(parsed)) return;
    const clamped = allowNegative ? parsed : Math.max(0, parsed);
    setSettings((prev) => ({ ...prev, [field]: clamped }));
  };

  const handleDataSourceChange = (mode: ProjectionDataSourceMode) => {
    setSettings((prev) => ({ ...prev, dataSourceMode: mode }));
  };

  const handleResetDefaults = () => {
    setSettings(getDefaultProjectionSettings());
  };

  const isDashboardMode = settings.dataSourceMode === 'dashboard';

  const dashboardDerived = useMemo(() => {
    if (!dashboardStats) {
      return {
        hasData: false,
        usedTradesCount: 0,
        expectancyR: null as number | null,
        historicalMaxDdR: null as number | null,
      };
    }

    const usedTradesCount = settings.dashboardIncludeUf
      ? dashboardStats.totalTrades
      : dashboardStats.executedTradesCount;

    const rawExpectancy = settings.dashboardIncludeUf
      ? dashboardStats.expectancyR
      : dashboardStats.avgRExcludingUf;
    const rawMaxDdR = Math.abs(dashboardStats.maxDrawdownR);

    const valid =
      usedTradesCount > 0 &&
      Number.isFinite(rawExpectancy) &&
      Number.isFinite(rawMaxDdR);

    if (!valid) {
      return {
        hasData: false,
        usedTradesCount: 0,
        expectancyR: null,
        historicalMaxDdR: null,
      };
    }

    return {
      hasData: true,
      usedTradesCount,
      expectancyR: rawExpectancy,
      historicalMaxDdR: rawMaxDdR,
    };
  }, [dashboardStats, settings.dashboardIncludeUf]);

  const effectiveHistoricalMaxDdR =
    isDashboardMode &&
    dashboardDerived.hasData &&
    dashboardDerived.historicalMaxDdR !== null
      ? dashboardDerived.historicalMaxDdR
      : settings.historicalMaxDdR;

  const effectiveExpectancyR =
    isDashboardMode &&
    dashboardDerived.hasData &&
    dashboardDerived.expectancyR !== null
      ? dashboardDerived.expectancyR
      : settings.avgExpectancyR;

  const effectiveAvgTradesPerWeek = settings.avgTradesPerWeek;

  const metrics = useMemo(() => {
    const initialPropSizeUsd = Math.max(0, settings.initialPropSizeUsd);
    const accountSizeUsd = Math.max(0, settings.accountSizeUsd);
    const fixedRiskOnInitialBase = settings.fixedRiskOnInitialBase;
    const riskPct = Math.max(0, settings.riskPct);
    const phase1TargetPct = Math.max(0, settings.phase1TargetPct);
    const phase2TargetPct = Math.max(0, settings.phase2TargetPct);
    const maxTotalDrawdownPct = Math.max(0, settings.maxTotalDrawdownPct);
    const historicalMaxDdR = Math.max(0, effectiveHistoricalMaxDdR);
    const feeFactor = settings.commissionSpreadEnabled
      ? 1 - settings.commissionSpreadPct / 100
      : 1;
    const avgExpectancyR =
      effectiveExpectancyR > 0
        ? effectiveExpectancyR * feeFactor
        : effectiveExpectancyR;
    const executionDragR = Math.max(0, settings.executionDragR);
    const avgTradesPerWeek = Math.max(0, effectiveAvgTradesPerWeek);

    const riskBaseUsd = fixedRiskOnInitialBase
      ? initialPropSizeUsd
      : accountSizeUsd;
    const oneRUsd = riskBaseUsd * (riskPct / 100);
    const hasValidRisk = riskPct > 0;

    const phase1TargetUsd = riskBaseUsd * (phase1TargetPct / 100);
    const phase2TargetUsd = riskBaseUsd * (phase2TargetPct / 100);
    const maxTotalDrawdownUsd = riskBaseUsd * (maxTotalDrawdownPct / 100);

    const rPhase1Full = hasValidRisk ? phase1TargetPct / riskPct : 0;
    const rPhase2 = hasValidRisk ? phase2TargetPct / riskPct : 0;
    const totalRFull = rPhase1Full + rPhase2;

    const realizedUsd = fixedRiskOnInitialBase
      ? accountSizeUsd - initialPropSizeUsd
      : 0;
    const realizedR =
      fixedRiskOnInitialBase && oneRUsd > 0 ? realizedUsd / oneRUsd : 0;

    const remainingPhase1Usd = fixedRiskOnInitialBase
      ? Math.max(0, phase1TargetUsd - realizedUsd)
      : phase1TargetUsd;
    const remainingPhase1R = fixedRiskOnInitialBase
      ? oneRUsd > 0
        ? remainingPhase1Usd / oneRUsd
        : rPhase1Full
      : rPhase1Full;

    const totalRRequired = remainingPhase1R + rPhase2;

    const estimatedHistDdPct = historicalMaxDdR * riskPct;
    const remainingDdBufferPct = maxTotalDrawdownPct - estimatedHistDdPct;
    const isDdBufferDanger = remainingDdBufferPct <= 0;

    const startMs = parseIsoDateUtcMs(settings.startDate);
    const targetMs = parseIsoDateUtcMs(settings.targetDate);
    const availableDays =
      startMs !== null && targetMs !== null
        ? Math.max(0, (targetMs - startMs) / 86_400_000)
        : 0;
    const availableWeeks = availableDays / 7;

    const expectedTrades = availableWeeks * avgTradesPerWeek;
    const expectedNetR = expectedTrades * avgExpectancyR - executionDragR;
    const expectedNetUsd = expectedNetR * oneRUsd;

    const effectiveProgressBeforeForecastR = fixedRiskOnInitialBase
      ? Math.min(rPhase1Full, realizedR)
      : 0;
    const projectedCumulativeR = effectiveProgressBeforeForecastR + expectedNetR;

    const minAvgRNeeded =
      hasValidRisk && expectedTrades > 0
        ? (totalRRequired + executionDragR) / expectedTrades
        : null;

    let projectedStatus: 'In Phase 1' | 'In Phase 2' | 'P1 + P2 Completed' =
      'In Phase 1';
    if (hasValidRisk) {
      if (expectedNetR >= totalRRequired) {
        projectedStatus = 'P1 + P2 Completed';
      } else if (expectedNetR >= remainingPhase1R) {
        projectedStatus = 'In Phase 2';
      } else {
        projectedStatus = 'In Phase 1';
      }
    }

    const weeklyGrossR = avgTradesPerWeek * avgExpectancyR;
    let estimatedPhase1CompletionIso: string | null = null;
    let weeksNeededPhase1: number | null = null;
    let estimatedCompletionIso: string | null = null;
    let weeksNeededTotal: number | null = null;

    if (hasValidRisk && weeklyGrossR > 0) {
      weeksNeededPhase1 = Math.max(
        0,
        (remainingPhase1R + executionDragR) / weeklyGrossR,
      );
      estimatedPhase1CompletionIso = addUtcDaysIso(
        settings.startDate,
        Math.ceil(weeksNeededPhase1 * 7),
      );
      weeksNeededTotal = Math.max(
        0,
        (totalRRequired + executionDragR) / weeklyGrossR,
      );
      estimatedCompletionIso = addUtcDaysIso(
        settings.startDate,
        Math.ceil(weeksNeededTotal * 7),
      );
    }

    const phase1MarkerPct =
      totalRFull > 0
        ? Math.min(100, Math.max(0, (rPhase1Full / totalRFull) * 100))
        : 50;
    const progressFillPct =
      totalRFull > 0
        ? Math.min(100, Math.max(0, (projectedCumulativeR / totalRFull) * 100))
        : 0;
    const rawCompletionPct =
      totalRFull > 0 ? (projectedCumulativeR / totalRFull) * 100 : 0;

    return {
      riskBaseUsd,
      oneRUsd,
      hasValidRisk,
      phase1TargetUsd,
      phase2TargetUsd,
      maxTotalDrawdownUsd,
      rPhase1Full,
      remainingPhase1Usd,
      remainingPhase1R,
      rPhase2,
      totalRFull,
      totalRRequired,
      realizedUsd,
      realizedR,
      projectedCumulativeR,
      estimatedHistDdPct,
      remainingDdBufferPct,
      isDdBufferDanger,
      availableDays,
      availableWeeks,
      expectedTrades,
      expectedNetR,
      expectedNetUsd,
      minAvgRNeeded,
      projectedStatus,
      estimatedPhase1CompletionIso,
      weeksNeededPhase1,
      estimatedCompletionIso,
      weeksNeededTotal,
      phase1MarkerPct,
      progressFillPct,
      rawCompletionPct,
      surplusR: expectedNetR - totalRRequired,
      netExpectancyR: avgExpectancyR,
    };
  }, [
    settings.initialPropSizeUsd,
    settings.accountSizeUsd,
    settings.fixedRiskOnInitialBase,
    settings.riskPct,
    settings.phase1TargetPct,
    settings.phase2TargetPct,
    settings.maxTotalDrawdownPct,
    settings.executionDragR,
    settings.commissionSpreadEnabled,
    settings.commissionSpreadPct,
    settings.startDate,
    settings.targetDate,
    effectiveHistoricalMaxDdR,
    effectiveExpectancyR,
    effectiveAvgTradesPerWeek,
  ]);

  const isUfToggleActive = isDashboardMode
    ? settings.dashboardIncludeUf
    : Math.abs(settings.avgExpectancyR - 0.34) < 0.0001;
  const isBaseExpectancyActive =
    !isDashboardMode && Math.abs(settings.avgExpectancyR - 0.46) < 0.0001;

  const isIt = lang === 'it';
  const isEs = lang === 'es';

  const copy = {
    title: 'Prop Challenge Projection',
    subtitle: isIt
      ? 'Simulatore dinamico Fase 1 + Fase 2, margine di drawdown e passo atteso fino alla data target.'
      : isEs
        ? 'Simulador dinámico Fase 1 + Fase 2, margen de drawdown y ritmo esperado hasta la fecha objetivo.'
        : 'Dynamic Phase 1 + Phase 2 simulator, drawdown buffer check, and pace projection by target date.',
    reset: isIt ? 'Ripristina Default' : isEs ? 'Restablecer' : 'Reset Defaults',
    autoSaved: isIt ? 'Salvato in locale' : isEs ? 'Guardado local' : 'Auto-saved',
    ddWarningTitle: isIt
      ? 'Allerta Drawdown: Buffer Esaurito (≤ 0%)'
      : isEs
        ? 'Alerta de Drawdown: Margen Agotado (≤ 0%)'
        : 'Drawdown Alert: Remaining Buffer Exhausted (≤ 0%)',
    ddWarningBody: isIt
      ? `Il Max DD storico stimato (${metrics.estimatedHistDdPct.toFixed(2)}%) raggiunge o supera il Max Total Drawdown (${settings.maxTotalDrawdownPct.toFixed(2)}%). Riduci il rischio per trade per ripristinare un margine di sicurezza.`
      : isEs
        ? `El Max DD histórico estimado (${metrics.estimatedHistDdPct.toFixed(2)}%) iguala o supera el Max Total Drawdown (${settings.maxTotalDrawdownPct.toFixed(2)}%). Reduce el riesgo por operación.`
        : `Estimated historical drawdown (${metrics.estimatedHistDdPct.toFixed(2)}%) meets or exceeds your Max Total Drawdown (${settings.maxTotalDrawdownPct.toFixed(2)}%). Lower risk per trade to restore safety margin.`,
    inputsTitle: isIt
      ? 'Parametri Conto & Strategia'
      : isEs
        ? 'Parámetros de Cuenta y Estrategia'
        : 'Account & Strategy Parameters',
    dashboardOptionLabel: isIt ? 'Lettura Dashboard' : 'Dashboard',
    manualOptionLabel: isIt ? 'Parametri Manuali' : 'Manual',
    progressTitle: isIt
      ? 'Progresso Atteso vs Soglie Fase 1 & P1 + P2'
      : isEs
        ? 'Progreso Esperado vs Umbrales Fase 1 y P1 + P2'
        : 'Expected Net R vs Phase 1 & P1 + P2 Thresholds',
    statusLabel: isIt
      ? 'Stato Proiettato alla Data Target'
      : isEs
        ? 'Estado Proyectado en Fecha Objetivo'
        : 'Projected Status on Target Date',
    estCompletionLabel: isIt
      ? 'Data Stimata Completamento (passo costante)'
      : isEs
        ? 'Fecha Estimada de Finalización'
        : 'Estimated Completion Date (steady pace)',
    unreachable: isIt
      ? 'Non raggiungibile al passo attuale'
      : isEs
        ? 'Inalcanzable al ritmo actual'
        : 'Unreachable at current pace',
  };

  const statusBadgeStyle =
    metrics.projectedStatus === 'P1 + P2 Completed'
      ? 'border-emerald-500/45 bg-emerald-500/15 text-emerald-300'
      : metrics.projectedStatus === 'In Phase 2'
        ? 'border-cyan-500/45 bg-cyan-500/15 text-cyan-300'
        : 'border-amber-500/45 bg-amber-500/15 text-amber-300';

  const expectedNetRColor =
    metrics.expectedNetR >= metrics.totalRRequired && metrics.hasValidRisk
      ? 'text-emerald-400'
      : metrics.expectedNetR >= metrics.remainingPhase1R && metrics.hasValidRisk
        ? 'text-cyan-400'
        : metrics.expectedNetR < 0
          ? 'text-rose-400'
          : 'text-slate-100';

  const ddBufferColor = metrics.isDdBufferDanger
    ? 'text-rose-400'
    : metrics.remainingDdBufferPct <= 1.5
      ? 'text-amber-300'
      : 'text-emerald-400';

  const syncedInputClass =
    'w-full cursor-not-allowed rounded-md border border-cyan-500/30 bg-[#0B0E14]/55 px-3 py-2 font-mono text-xs text-cyan-200 focus:outline-none tabular-nums';
  const editableInputClass =
    'w-full rounded-md border border-[#263042] bg-[#0B0E14] px-3 py-2 font-mono text-xs text-slate-100 focus:border-cyan-500 focus:outline-none tabular-nums';

  return (
    <div className="space-y-6">
      {/* Section Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Compass className="h-5 w-5 text-cyan-400" />
            <h1 className="text-lg font-semibold text-slate-100">{copy.title}</h1>
            <span className="rounded border border-cyan-500/35 bg-cyan-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-cyan-300">
              {copy.autoSaved}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-slate-400">{copy.subtitle}</p>
        </div>

        <button
          type="button"
          onClick={handleResetDefaults}
          className="inline-flex items-center gap-1.5 rounded-md border border-[#263042] bg-[#121721] px-3 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:border-cyan-500/50 hover:text-slate-100"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          <span>{copy.reset}</span>
        </button>
      </div>

      {/* Red Warning Banner if Remaining DD Buffer <= 0% */}
      {metrics.isDdBufferDanger ? (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-lg border border-rose-500/50 bg-rose-500/10 px-4 py-3 text-xs text-rose-200"
        >
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
          <div>
            <p className="font-semibold text-rose-300">{copy.ddWarningTitle}</p>
            <p className="mt-0.5 text-rose-200/90">{copy.ddWarningBody}</p>
          </div>
        </div>
      ) : null}

      {/* 4 Main KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {/* Card 1: 1R in $ */}
        <div className="rounded-lg border border-[#1E2634] bg-[#121721] p-4 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
              1R in $
            </span>
            <ProjectionTooltip
              label="1R IN $"
              text={
                settings.fixedRiskOnInitialBase
                  ? 'Importo fisso rischiato su ogni stop loss pieno: Initial Prop Size × Fixed Risk %. Rimane invariato anche quando il saldo corrente cresce o scende.'
                  : "È l'importo in dollari che rischi su uno stop loss pieno, calcolato direttamente su Account Size (USD) × Fixed Risk %."
              }
            />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-cyan-300 tabular-nums">
            {formatUsd(metrics.oneRUsd)}
          </p>
          <p className="mt-1.5 font-mono text-[11px] text-slate-400 tabular-nums">
            {formatUsd(metrics.riskBaseUsd)} × {settings.riskPct.toFixed(2)}%
            {settings.fixedRiskOnInitialBase ? ' · Base Iniziale' : ''}
          </p>
          {settings.fixedRiskOnInitialBase && metrics.realizedUsd !== 0 ? (
            <p className="mt-0.5 font-mono text-[11px] text-slate-400 tabular-nums">
              Saldo: {formatUsd(settings.accountSizeUsd)} (
              <span
                className={
                  metrics.realizedUsd >= 0 ? 'text-emerald-400' : 'text-rose-400'
                }
              >
                {formatSignedR(metrics.realizedR)}
              </span>
              )
            </p>
          ) : null}
        </div>

        {/* Card 2: Total R P1+P2 */}
        <div className="rounded-lg border border-[#1E2634] bg-[#121721] p-4 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
              Total R P1+P2
            </span>
            <ProjectionTooltip
              label="TOTAL R P1+P2"
              text={
                settings.fixedRiskOnInitialBase
                  ? 'R residui necessari da oggi per completare Fase 1 + Fase 2, calcolati sulla Base Iniziale sottraendo il profitto/perdita già realizzato in Fase 1.'
                  : 'È il guadagno netto totale espresso in R necessario per superare sia la Fase 1 sia la Fase 2 sommate insieme.'
              }
            />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-slate-100 tabular-nums">
            {metrics.hasValidRisk
              ? `${roundTo(metrics.totalRRequired, 2).toFixed(2)} R`
              : '—'}
          </p>
          <p className="mt-1.5 font-mono text-[11px] text-slate-400 tabular-nums">
            {metrics.hasValidRisk
              ? `P1: ${metrics.remainingPhase1R.toFixed(2)} R (${formatUsd(metrics.remainingPhase1Usd)}) · P2: ${metrics.rPhase2.toFixed(2)} R (${formatUsd(metrics.phase2TargetUsd)})`
              : 'Risk % > 0 required'}
          </p>
          {settings.fixedRiskOnInitialBase &&
          metrics.hasValidRisk &&
          metrics.realizedUsd !== 0 ? (
            <p className="mt-0.5 font-mono text-[11px] text-slate-500 tabular-nums">
              Target P1+P2: {metrics.totalRFull.toFixed(2)} R (P1{' '}
              {formatUsd(metrics.phase1TargetUsd)})
            </p>
          ) : null}
        </div>

        {/* Card 3: Expected Net R by Target Date */}
        <div className="rounded-lg border border-[#1E2634] bg-[#121721] p-4 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
              Expected Net R by Target Date
            </span>
            <ProjectionTooltip
              label="EXPECTED NET R BY TARGET DATE"
              text="È il profitto netto stimato in R tra la data di inizio e la data obiettivo, moltiplicando i trade attesi per la tua media Avg R e sottraendo gli eventuali R persi per errori."
            />
          </div>
          <p
            className={`mt-2 font-mono text-2xl font-bold tabular-nums ${expectedNetRColor}`}
          >
            {formatSignedR(metrics.expectedNetR)}
          </p>
          <p className="mt-1.5 font-mono text-[11px] text-slate-400 tabular-nums">
            {formatUsd(metrics.expectedNetUsd)} · {metrics.expectedTrades.toFixed(1)}{' '}
            {isIt ? 'trade' : isEs ? 'ops' : 'trades'}
          </p>
          {settings.commissionSpreadEnabled ? (
            <p className="mt-0.5 font-mono text-[11px] font-medium text-amber-300/90 tabular-nums">
              Netto -{settings.commissionSpreadPct}% comm./spread
            </p>
          ) : null}
          {settings.fixedRiskOnInitialBase && metrics.realizedUsd !== 0 ? (
            <p className="mt-0.5 font-mono text-[11px] text-slate-500 tabular-nums">
              Cumulato con saldo: {formatSignedR(metrics.projectedCumulativeR)}
            </p>
          ) : null}
        </div>

        {/* Card 4: Remaining DD Buffer */}
        <div
          className={`rounded-lg border p-4 shadow-sm ${
            metrics.isDdBufferDanger
              ? 'border-rose-500/50 bg-rose-500/10'
              : 'border-[#1E2634] bg-[#121721]'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
              Remaining DD Buffer
            </span>
            <ProjectionTooltip
              label="REMAINING DD BUFFER"
              text="È il margine di sicurezza che ti resta tra il drawdown storico stimato (Max DD in R moltiplicato per il rischio %) e il drawdown massimo consentito dalla prop firm."
            />
          </div>
          <div className="mt-2 flex items-center gap-2">
            <p className={`font-mono text-2xl font-bold tabular-nums ${ddBufferColor}`}>
              {`${roundTo(metrics.remainingDdBufferPct, 2).toFixed(2)}%`}
            </p>
            {metrics.isDdBufferDanger ? (
              <span className="inline-flex items-center gap-1 rounded border border-rose-500/50 bg-rose-500/20 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-rose-300">
                <AlertTriangle className="h-3 w-3" />
                ≤ 0%
              </span>
            ) : null}
          </div>
          <p className="mt-1.5 font-mono text-[11px] text-slate-400 tabular-nums">
            Est. DD: {metrics.estimatedHistDdPct.toFixed(2)}% / Max{' '}
            {settings.maxTotalDrawdownPct.toFixed(2)}% ({formatUsd(metrics.maxTotalDrawdownUsd)})
          </p>
        </div>
      </div>

      {/* Single Progress Bar: Expected Net R vs Phase 1 & Combined P1 + P2 Threshold */}
      <section className="rounded-lg border border-[#1E2634] bg-[#121721] p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <TrendingUp className="h-4 w-4 text-emerald-400" />
            <h2 className="text-sm font-semibold text-slate-100">
              {copy.progressTitle}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] text-slate-400">{copy.statusLabel}:</span>
            <span
              className={`inline-flex items-center gap-1.5 rounded border px-2.5 py-0.5 font-mono text-xs font-semibold ${statusBadgeStyle}`}
            >
              {metrics.projectedStatus === 'P1 + P2 Completed' ? (
                <CheckCircle2 className="h-3.5 w-3.5" />
              ) : null}
              {metrics.projectedStatus}
            </span>
          </div>
        </div>

        {/* Progress Bar Track */}
        <div className="mt-5">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] tabular-nums">
            <span className="text-slate-400">
              {settings.fixedRiskOnInitialBase && metrics.realizedUsd !== 0
                ? `Saldo attuale: ${formatSignedR(metrics.realizedR)} (${formatUsd(metrics.realizedUsd)})`
                : '0.00 R'}
            </span>
            <span className="font-semibold text-cyan-300">
              Expected: {formatSignedR(metrics.expectedNetR)}
              {settings.fixedRiskOnInitialBase && metrics.realizedUsd !== 0
                ? ` → Cum. ${formatSignedR(metrics.projectedCumulativeR)}`
                : ''}{' '}
              (
              {metrics.hasValidRisk && metrics.totalRFull > 0
                ? `${Math.max(0, metrics.rawCompletionPct).toFixed(1)}%`
                : '0.0%'}
              {metrics.surplusR > 0 && metrics.hasValidRisk
                ? ` · +${metrics.surplusR.toFixed(2)} R buffer`
                : ''}
              )
            </span>
            <span className="text-emerald-300">
              P1 + P2: {metrics.totalRFull.toFixed(2)} R
              {settings.fixedRiskOnInitialBase && metrics.realizedUsd !== 0
                ? ` (Rim. ${metrics.totalRRequired.toFixed(2)} R)`
                : ''}
            </span>
          </div>

          <div className="relative h-6 w-full overflow-hidden rounded-md border border-[#263042] bg-[#0B0E14]">
            {/* Fill */}
            <div
              className={`h-full transition-all duration-300 ${
                metrics.projectedCumulativeR < 0
                  ? 'bg-rose-500/70'
                  : metrics.projectedStatus === 'P1 + P2 Completed'
                    ? 'bg-gradient-to-r from-cyan-500 to-emerald-400'
                    : metrics.projectedStatus === 'In Phase 2'
                      ? 'bg-gradient-to-r from-sky-500 to-cyan-400'
                      : 'bg-sky-500/85'
              }`}
              style={{ width: `${metrics.progressFillPct}%` }}
            />

            {/* Phase 1 Vertical Threshold Line */}
            {metrics.hasValidRisk && metrics.totalRFull > 0 ? (
              <div
                aria-label={`Phase 1 threshold: ${metrics.rPhase1Full.toFixed(2)} R`}
                style={{ left: `${metrics.phase1MarkerPct}%` }}
                className="absolute top-0 bottom-0 w-0.5 bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.75)]"
              />
            ) : null}
          </div>

          {/* Threshold Legend Row */}
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-3 text-[11px] text-slate-400">
            <div className="flex flex-wrap items-center gap-4 font-mono tabular-nums">
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block h-2.5 w-0.5 bg-amber-400" />
                <span>
                  Phase 1 ({settings.phase1TargetPct}% · {formatUsd(metrics.phase1TargetUsd)}):{' '}
                  <strong className="text-amber-300">
                    {metrics.rPhase1Full.toFixed(2)} R
                  </strong>
                  {settings.fixedRiskOnInitialBase && metrics.realizedUsd !== 0 ? (
                    <span className="text-slate-300">
                      {' '}
                      (Rim. {metrics.remainingPhase1R.toFixed(2)} R /{' '}
                      {formatUsd(metrics.remainingPhase1Usd)})
                    </span>
                  ) : null}
                </span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block h-2.5 w-2.5 rounded-xs bg-emerald-400" />
                <span>
                  Phase 1 + 2 ({(settings.phase1TargetPct + settings.phase2TargetPct).toFixed(1)}% ·{' '}
                  {formatUsd(metrics.phase1TargetUsd + metrics.phase2TargetUsd)}):{' '}
                  <strong className="text-emerald-300">
                    {metrics.totalRFull.toFixed(2)} R
                  </strong>
                </span>
              </span>
            </div>

            <div className="inline-flex flex-wrap items-center gap-2 rounded-[8px] border border-[#38bdf8]/[0.34] border-l-[3px] border-l-[#38bdf8] bg-[linear-gradient(90deg,rgba(56,189,248,0.14),rgba(16,185,129,0.10))] px-[14px] py-[8px] font-mono text-[13.5px] tracking-[0.01em] tabular-nums">
              <Calendar className="h-4 w-4 shrink-0 text-[#38bdf8]" />
              <span className="font-medium text-[#cbd5e1]">
                {copy.estCompletionLabel}:
              </span>
              {settings.fixedRiskOnInitialBase && metrics.estimatedPhase1CompletionIso ? (
                <span className="inline-flex items-center gap-1.5 rounded-md border border-amber-400/30 bg-[#0B0E14]/65 px-2 py-0.5 font-bold text-[#f8fafc]">
                  <span className="text-amber-300">P1:</span>
                  <span>{formatDisplayDate(metrics.estimatedPhase1CompletionIso)}</span>
                  <span className="font-medium text-[#94a3b8]">
                    (~{metrics.weeksNeededPhase1?.toFixed(1)} w)
                  </span>
                </span>
              ) : null}
              {metrics.estimatedCompletionIso ? (
                <span className="inline-flex items-center gap-1.5 rounded-md border border-emerald-400/30 bg-[#0B0E14]/65 px-2 py-0.5 font-bold text-[#f8fafc]">
                  {settings.fixedRiskOnInitialBase ? (
                    <span className="text-emerald-300">P1+P2:</span>
                  ) : null}
                  <span>{formatDisplayDate(metrics.estimatedCompletionIso)}</span>
                  <span className="font-medium text-[#94a3b8]">
                    (~{metrics.weeksNeededTotal?.toFixed(1)} w)
                  </span>
                </span>
              ) : (
                <strong className="font-bold text-rose-400">
                  {copy.unreachable}
                </strong>
              )}
            </div>
          </div>
        </div>

        {/* Secondary Calculated Metrics Strip */}
        <div className="mt-5 grid grid-cols-2 gap-3 border-t border-[#1E2634] pt-4 sm:grid-cols-3 lg:grid-cols-6">
          <div className="rounded-md border border-[#1E2634] bg-[#0B0E14]/70 px-3 py-2">
            <div className="flex items-center justify-between gap-1.5 text-[10px] uppercase tracking-wider text-slate-400">
              <span>
                {settings.fixedRiskOnInitialBase && metrics.realizedUsd !== 0
                  ? 'Phase 1 Rim.'
                  : 'Phase 1 R'}
              </span>
              <ProjectionTooltip
                label="PHASE 1 R"
                text={
                  settings.fixedRiskOnInitialBase
                    ? 'R netti ancora necessari per completare la Fase 1 a partire dal saldo attuale (Target Fase 1 $ − P/L già realizzato).'
                    : 'Quanti R netti devi accumulare per raggiungere il target percentuale della Fase 1.'
                }
              />
            </div>
            <div className="mt-0.5 font-mono text-sm font-semibold text-slate-100 tabular-nums">
              {metrics.hasValidRisk ? `${metrics.remainingPhase1R.toFixed(2)} R` : '—'}
            </div>
            <div className="mt-0.5 font-mono text-[10px] text-slate-400 tabular-nums">
              {formatUsd(metrics.remainingPhase1Usd)}
              {settings.fixedRiskOnInitialBase && metrics.realizedUsd !== 0
                ? ` / ${formatUsd(metrics.phase1TargetUsd)}`
                : ''}
            </div>
          </div>

          <div className="rounded-md border border-[#1E2634] bg-[#0B0E14]/70 px-3 py-2">
            <div className="flex items-center justify-between gap-1.5 text-[10px] uppercase tracking-wider text-slate-400">
              <span>Phase 2 R</span>
              <ProjectionTooltip
                label="PHASE 2 R"
                text="Quanti R netti devi accumulare per raggiungere il target percentuale della Fase 2 (calcolato sulla Base Iniziale quando il toggle è attivo)."
              />
            </div>
            <div className="mt-0.5 font-mono text-sm font-semibold text-slate-100 tabular-nums">
              {metrics.hasValidRisk ? `${metrics.rPhase2.toFixed(2)} R` : '—'}
            </div>
            <div className="mt-0.5 font-mono text-[10px] text-slate-400 tabular-nums">
              {formatUsd(metrics.phase2TargetUsd)}
            </div>
          </div>

          <div className="rounded-md border border-[#1E2634] bg-[#0B0E14]/70 px-3 py-2">
            <div className="flex items-center justify-between gap-1.5 text-[10px] uppercase tracking-wider text-slate-400">
              <span>Est. Hist. DD %</span>
              <ProjectionTooltip
                label="EST. HIST. DD %"
                text="Quanto peserebbe in percentuale sul conto il tuo peggior drawdown storico in R con il rischio fisso attuale."
              />
            </div>
            <div
              className={`mt-0.5 font-mono text-sm font-semibold tabular-nums ${
                metrics.isDdBufferDanger ? 'text-rose-400' : 'text-slate-100'
              }`}
            >
              {metrics.estimatedHistDdPct.toFixed(2)}%
            </div>
          </div>

          <div className="rounded-md border border-[#1E2634] bg-[#0B0E14]/70 px-3 py-2">
            <div className="flex items-center justify-between gap-1.5 text-[10px] uppercase tracking-wider text-slate-400">
              <span>Available Weeks</span>
              <ProjectionTooltip
                label="AVAILABLE WEEKS"
                text="Numero di settimane di calendario comprese tra la data di inizio e la data obiettivo."
              />
            </div>
            <div className="mt-0.5 font-mono text-sm font-semibold text-slate-100 tabular-nums">
              {metrics.availableWeeks.toFixed(1)} w
            </div>
          </div>

          <div className="rounded-md border border-[#1E2634] bg-[#0B0E14]/70 px-3 py-2">
            <div className="flex items-center justify-between gap-1.5 text-[10px] uppercase tracking-wider text-slate-400">
              <span>Expected Trades</span>
              <ProjectionTooltip
                label="EXPECTED TRADES"
                text="Numero totale di operazioni stimate nel periodo, calcolato moltiplicando le settimane disponibili per la media di trade a settimana."
              />
            </div>
            <div className="mt-0.5 font-mono text-sm font-semibold text-slate-100 tabular-nums">
              {metrics.expectedTrades.toFixed(1)}
            </div>
          </div>

          <div className="rounded-md border border-[#1E2634] bg-[#0B0E14]/70 px-3 py-2">
            <div className="flex items-center justify-between gap-1.5 text-[10px] uppercase tracking-wider text-slate-400">
              <span>Min Avg R Needed</span>
              <ProjectionTooltip
                label="MIN AVG R NEEDED"
                text="Media minima in R per trade che devi mantenere nel periodo per chiudere Fase 1 e Fase 2 entro la data obiettivo, inclusi gli errori stimati."
              />
            </div>
            <div
              className={`mt-0.5 font-mono text-sm font-semibold tabular-nums ${
                metrics.minAvgRNeeded === null
                  ? 'text-slate-400'
                  : metrics.netExpectancyR >= metrics.minAvgRNeeded
                    ? 'text-emerald-400'
                    : 'text-amber-300'
              }`}
            >
              {metrics.minAvgRNeeded !== null
                ? `${metrics.minAvgRNeeded.toFixed(3)} R`
                : '—'}
            </div>
          </div>
        </div>
      </section>

      {/* Editable Inputs Grid */}
      <section className="rounded-lg border border-[#1E2634] bg-[#121721] p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-sm font-semibold text-slate-100">{copy.inputsTitle}</h2>

            {isDashboardMode ? (
              dashboardDerived.hasData ? (
                <span className="inline-flex items-center gap-1.5 rounded border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 font-mono text-[11px] font-medium text-emerald-300 tabular-nums">
                  <Lock className="h-3 w-3 shrink-0" />
                  <span>
                    Sincronizzato da Backtest ({dashboardDerived.usedTradesCount} trade)
                  </span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded border border-amber-500/45 bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-300">
                  <AlertTriangle className="h-3 w-3 shrink-0" />
                  <span>
                    Nessun trade Backtest disponibile: mantenuti i valori
                    precedenti
                  </span>
                </span>
              )
            ) : null}
          </div>

          <div
            role="group"
            aria-label={isIt ? 'Modalità sorgente dati' : 'Data source mode'}
            className="inline-flex items-center rounded-md border border-[#263042] bg-[#0B0E14] p-0.5 text-xs"
          >
            <button
              type="button"
              aria-pressed={!isDashboardMode}
              onClick={() => handleDataSourceChange('manual')}
              className={`rounded px-2.5 py-1 font-medium transition-colors whitespace-nowrap ${
                !isDashboardMode
                  ? 'bg-cyan-600 text-white shadow-xs'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              {copy.manualOptionLabel}
            </button>
            <button
              type="button"
              aria-pressed={isDashboardMode}
              onClick={() => handleDataSourceChange('dashboard')}
              className={`rounded px-2.5 py-1 font-medium transition-colors whitespace-nowrap ${
                isDashboardMode
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              {copy.dashboardOptionLabel}
            </button>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {/* Initial Prop Size USD */}
          <div className="flex flex-col justify-between gap-1.5">
            <div className="flex items-center gap-1.5">
              <label
                htmlFor={`${baseId}-initial-prop-size`}
                className="text-xs font-medium text-slate-300"
              >
                Initial Prop Size (USD)
              </label>
              <ProjectionTooltip
                label="Initial Prop Size (USD)"
                text="Capitale iniziale nominale del conto prop (es. 100.000 USD). Quando 'Rischio fisso su Base Iniziale' è attivo, viene usato come base fissa per 1 R, Target Fase 1/2 e Max Drawdown."
              />
            </div>
            <input
              id={`${baseId}-initial-prop-size`}
              type="number"
              min={0}
              step={1000}
              value={settings.initialPropSizeUsd}
              onChange={(e) =>
                updateNumberField('initialPropSizeUsd', e.target.value)
              }
              className={editableInputClass}
            />
          </div>

          {/* Account Size USD (Current Live Balance) */}
          <div className="flex flex-col justify-between gap-1.5">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <div className="flex items-center gap-1.5">
                <label
                  htmlFor={`${baseId}-account-size`}
                  className="text-xs font-medium text-slate-300"
                >
                  Account Size (USD)
                </label>
                <ProjectionTooltip
                  label="Account Size (USD)"
                  text={
                    settings.fixedRiskOnInitialBase
                      ? 'Saldo corrente del conto (es. 101.420 USD). La differenza rispetto a Initial Prop Size determina il profitto/perdita già realizzato in Fase 1.'
                      : 'Capitale corrente del conto in dollari, usato direttamente come base di rischio e target quando il toggle Base Iniziale è OFF.'
                  }
                />
              </div>
              {settings.fixedRiskOnInitialBase && metrics.realizedUsd !== 0 ? (
                <span
                  className={`font-mono text-[10px] font-semibold tabular-nums ${
                    metrics.realizedUsd >= 0 ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {metrics.realizedUsd >= 0 ? '+' : ''}
                  {formatUsd(metrics.realizedUsd)} ({formatSignedR(metrics.realizedR)})
                </span>
              ) : null}
            </div>
            <input
              id={`${baseId}-account-size`}
              type="number"
              min={0}
              step={100}
              value={settings.accountSizeUsd}
              onChange={(e) => updateNumberField('accountSizeUsd', e.target.value)}
              className={editableInputClass}
            />
          </div>

          {/* Fixed Risk per Trade % with quick selector & Base Iniziale toggle */}
          <div className="flex flex-col justify-between gap-1.5">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <label
                    htmlFor={`${baseId}-risk-pct`}
                    className="text-xs font-medium text-slate-300"
                  >
                    Fixed Risk / Trade (%)
                  </label>
                  <ProjectionTooltip
                    label="Fixed Risk / Trade (%)"
                    text="Percentuale fissa del conto rischiata su ogni singolo stop loss pieno. I tasti rapidi permettono di confrontare subito 0.3%, 0.4% e 0.5%."
                  />
                </div>
                <div className="flex items-center gap-1">
                  {QUICK_RISK_PRESETS.map((preset) => {
                    const active = Math.abs(settings.riskPct - preset) < 0.0001;
                    return (
                      <button
                        key={preset}
                        type="button"
                        onClick={() =>
                          setSettings((prev) => ({ ...prev, riskPct: preset }))
                        }
                        className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold transition-colors ${
                          active
                            ? 'border-cyan-500/60 bg-cyan-500/20 text-cyan-300'
                            : 'border-[#263042] bg-[#0B0E14] text-slate-400 hover:border-slate-500 hover:text-slate-200'
                        }`}
                      >
                        {preset}%
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  role="switch"
                  aria-checked={settings.fixedRiskOnInitialBase}
                  onClick={() =>
                    setSettings((prev) => ({
                      ...prev,
                      fixedRiskOnInitialBase: !prev.fixedRiskOnInitialBase,
                    }))
                  }
                  className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 font-mono text-[10px] font-semibold transition-colors ${
                    settings.fixedRiskOnInitialBase
                      ? 'border-emerald-500/60 bg-emerald-500/20 text-emerald-300'
                      : 'border-[#263042] bg-[#0B0E14] text-slate-400 hover:border-slate-500 hover:text-slate-200'
                  }`}
                >
                  <span
                    className={`inline-block h-1.5 w-1.5 rounded-full ${
                      settings.fixedRiskOnInitialBase ? 'bg-emerald-400' : 'bg-slate-500'
                    }`}
                  />
                  <span>Rischio fisso su Base Iniziale</span>
                  <span>{settings.fixedRiskOnInitialBase ? 'ON' : 'OFF'}</span>
                </button>
                <ProjectionTooltip
                  label="Rischio fisso su Base Iniziale"
                  text="Se attivo (ON), 1 R in $, i target Fase 1/Fase 2 e il Max Drawdown restano fissi su Initial Prop Size anche se il saldo attuale sale o scende, sottraendo il P/L già realizzato dalla distanza residua della Fase 1. Se OFF, usa Account Size (USD) direttamente."
                />
              </div>
            </div>
            <input
              id={`${baseId}-risk-pct`}
              type="number"
              min={0.01}
              step={0.05}
              value={settings.riskPct}
              onChange={(e) => updateNumberField('riskPct', e.target.value)}
              className={editableInputClass}
            />
          </div>

          {/* Phase 1 Target % */}
          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5">
              <label
                htmlFor={`${baseId}-p1-target`}
                className="text-xs font-medium text-slate-300"
              >
                Phase 1 Target (%)
              </label>
              <ProjectionTooltip
                label="Phase 1 Target (%)"
                text="Obiettivo di profitto percentuale richiesto per superare la Fase 1 della challenge."
              />
            </div>
            <input
              id={`${baseId}-p1-target`}
              type="number"
              min={0}
              step={0.5}
              value={settings.phase1TargetPct}
              onChange={(e) => updateNumberField('phase1TargetPct', e.target.value)}
              className={editableInputClass}
            />
          </div>

          {/* Phase 2 Target % */}
          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5">
              <label
                htmlFor={`${baseId}-p2-target`}
                className="text-xs font-medium text-slate-300"
              >
                Phase 2 Target (%)
              </label>
              <ProjectionTooltip
                label="Phase 2 Target (%)"
                text="Obiettivo di profitto percentuale richiesto per superare la Fase 2 della challenge."
              />
            </div>
            <input
              id={`${baseId}-p2-target`}
              type="number"
              min={0}
              step={0.5}
              value={settings.phase2TargetPct}
              onChange={(e) => updateNumberField('phase2TargetPct', e.target.value)}
              className={editableInputClass}
            />
          </div>

          {/* Max Total Drawdown % */}
          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5">
              <label
                htmlFor={`${baseId}-max-dd-pct`}
                className="text-xs font-medium text-slate-300"
              >
                Max Total Drawdown (%)
              </label>
              <ProjectionTooltip
                label="Max Total Drawdown (%)"
                text="Perdita massima totale consentita dalle regole del conto prima della violazione."
              />
            </div>
            <input
              id={`${baseId}-max-dd-pct`}
              type="number"
              min={0}
              step={0.5}
              value={settings.maxTotalDrawdownPct}
              onChange={(e) =>
                updateNumberField('maxTotalDrawdownPct', e.target.value)
              }
              className={editableInputClass}
            />
          </div>

          {/* Historical Max DD in R */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <label
                  htmlFor={`${baseId}-hist-dd-r`}
                  className="text-xs font-medium text-slate-300"
                >
                  Historical Max DD (R)
                </label>
                <ProjectionTooltip
                  label="Historical Max DD (R)"
                  text="Peggior drawdown storico registrato nel tuo backtest o diario reale, espresso in unità R."
                />
              </div>
              {isDashboardMode ? (
                <Lock
                  aria-label="Sola lettura (Dashboard)"
                  className="h-3 w-3 shrink-0 text-cyan-400/80"
                />
              ) : null}
            </div>
            <input
              id={`${baseId}-hist-dd-r`}
              type="number"
              min={0}
              step={0.5}
              readOnly={isDashboardMode}
              aria-readonly={isDashboardMode}
              value={effectiveHistoricalMaxDdR}
              onChange={(e) => {
                if (isDashboardMode) return;
                updateNumberField('historicalMaxDdR', e.target.value);
              }}
              className={isDashboardMode ? syncedInputClass : editableInputClass}
            />
          </div>

          {/* Backtest Expectancy Avg R + UF toggle */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <label
                  htmlFor={`${baseId}-expectancy-r`}
                  className="text-xs font-medium text-slate-300"
                >
                  Expectancy Avg R
                </label>
                <ProjectionTooltip
                  label="Expectancy Avg R"
                  text="Guadagno medio atteso per singola operazione espresso in R. Il tasto rapido imposta 0.34 R includendo anche i trade UF."
                />
              </div>
              <div className="flex items-center gap-1.5">
                {isDashboardMode ? (
                  <Lock
                    aria-label="Sola lettura (Dashboard)"
                    className="h-3 w-3 shrink-0 text-cyan-400/80"
                  />
                ) : null}
                <button
                  type="button"
                  onClick={() => {
                    if (isDashboardMode) {
                      setSettings((prev) => ({
                        ...prev,
                        dashboardIncludeUf: !prev.dashboardIncludeUf,
                      }));
                    } else {
                      setSettings((prev) => ({
                        ...prev,
                        avgExpectancyR: isUfToggleActive ? 0.46 : 0.34,
                      }));
                    }
                  }}
                  className={`rounded border px-2 py-0.5 font-mono text-[10px] font-semibold transition-colors ${
                    isUfToggleActive
                      ? 'border-emerald-500/60 bg-emerald-500/20 text-emerald-300'
                      : isBaseExpectancyActive
                        ? 'border-[#263042] bg-[#0B0E14] text-slate-300 hover:border-emerald-500/40'
                        : 'border-[#263042] bg-[#0B0E14] text-slate-400 hover:border-emerald-500/40 hover:text-emerald-300'
                  }`}
                >
                  {isDashboardMode
                    ? isUfToggleActive
                      ? 'Incl. UF ✓'
                      : 'Incl. UF'
                    : isUfToggleActive
                      ? '0.34 R (incl. UF) ✓'
                      : '0.34 R (incl. UF)'}
                </button>
              </div>
            </div>
            <input
              id={`${baseId}-expectancy-r`}
              type="number"
              step={0.01}
              readOnly={isDashboardMode}
              aria-readonly={isDashboardMode}
              value={effectiveExpectancyR}
              onChange={(e) => {
                if (isDashboardMode) return;
                updateNumberField('avgExpectancyR', e.target.value, true);
              }}
              className={isDashboardMode ? syncedInputClass : editableInputClass}
            />
          </div>

          {/* Execution Drag / Estimated Errors R */}
          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5">
              <label
                htmlFor={`${baseId}-execution-drag`}
                className="text-xs font-medium text-slate-300"
              >
                Execution Drag / Errors (R)
              </label>
              <ProjectionTooltip
                label="Execution Drag / Errors (R)"
                text="Totale degli R che prevedi di perdere nel periodo per errori di esecuzione, distrazioni o pause lavoro."
              />
            </div>
            <input
              id={`${baseId}-execution-drag`}
              type="number"
              min={0}
              step={0.5}
              value={settings.executionDragR}
              onChange={(e) => updateNumberField('executionDragR', e.target.value)}
              className={editableInputClass}
            />
          </div>

          {/* Average Trades per Week */}
          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5">
              <label
                htmlFor={`${baseId}-trades-week`}
                className="text-xs font-medium text-slate-300"
              >
                Avg Trades / Week
              </label>
              <ProjectionTooltip
                label="Avg Trades / Week"
                text="Numero medio di operazioni che apri in una settimana normale."
              />
            </div>
            <input
              id={`${baseId}-trades-week`}
              type="number"
              min={0}
              step={0.1}
              value={settings.avgTradesPerWeek}
              onChange={(e) => updateNumberField('avgTradesPerWeek', e.target.value)}
              className={editableInputClass}
            />
          </div>

          {/* Start Date */}
          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5">
              <label
                htmlFor={`${baseId}-start-date`}
                className="text-xs font-medium text-slate-300"
              >
                Start Date
              </label>
              <ProjectionTooltip
                label="Start Date"
                text="Data da cui parte il calcolo della proiezione."
              />
            </div>
            <input
              id={`${baseId}-start-date`}
              type="date"
              value={settings.startDate}
              onChange={(e) =>
                setSettings((prev) => ({ ...prev, startDate: e.target.value }))
              }
              className={editableInputClass}
            />
          </div>

          {/* Target Date */}
          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5">
              <label
                htmlFor={`${baseId}-target-date`}
                className="text-xs font-medium text-slate-300"
              >
                Target Date
              </label>
              <ProjectionTooltip
                label="Target Date"
                text="Data entro cui vuoi stimare l'avanzamento (es. prima di un periodo di maggior carico di lavoro)."
              />
            </div>
            <input
              id={`${baseId}-target-date`}
              type="date"
              value={settings.targetDate}
              onChange={(e) =>
                setSettings((prev) => ({ ...prev, targetDate: e.target.value }))
              }
              className={editableInputClass}
            />
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#1E2634] pt-3.5">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              role="switch"
              aria-checked={settings.commissionSpreadEnabled}
              onClick={() =>
                setSettings((prev) => ({
                  ...prev,
                  commissionSpreadEnabled: !prev.commissionSpreadEnabled,
                }))
              }
              className={`inline-flex items-center gap-1.5 rounded border px-2.5 py-1 font-mono text-[11px] font-semibold transition-colors ${
                settings.commissionSpreadEnabled
                  ? 'border-emerald-500/60 bg-emerald-500/20 text-emerald-300'
                  : 'border-[#263042] bg-[#0B0E14] text-slate-400 hover:border-slate-500 hover:text-slate-200'
              }`}
            >
              <span
                className={`inline-block h-1.5 w-1.5 rounded-full ${
                  settings.commissionSpreadEnabled ? 'bg-emerald-400' : 'bg-slate-500'
                }`}
              />
              <span>Commissioni &amp; Spread</span>
              <span>{settings.commissionSpreadEnabled ? 'ON' : 'OFF'}</span>
            </button>

            <div className="flex items-center gap-1">
              {([10, 15] as const).map((pct) => {
                const active = settings.commissionSpreadPct === pct;
                return (
                  <button
                    key={pct}
                    type="button"
                    aria-pressed={active}
                    onClick={() =>
                      setSettings((prev) => ({
                        ...prev,
                        commissionSpreadPct: pct,
                      }))
                    }
                    className={`rounded border px-2 py-1 font-mono text-[11px] font-semibold transition-colors ${
                      active
                        ? 'border-cyan-500/60 bg-cyan-500/20 text-cyan-300'
                        : 'border-[#263042] bg-[#0B0E14] text-slate-400 hover:border-slate-500 hover:text-slate-200'
                    }`}
                  >
                    {pct}%
                  </button>
                );
              })}
            </div>

            <ProjectionTooltip
              label="Commissioni & Spread"
              text="Se attivo (ON), applica una detrazione del 10% o 15% (fattore 0.90 o 0.85) all'Expectancy Avg R positiva e ai R/USD attesi futuri per stimare l'impatto reale di commissioni e spread sulle date di completamento, senza modificare Initial Prop Size, saldo attuale, 1 R in $ o i dati del Backtest."
            />
          </div>

          {settings.commissionSpreadEnabled ? (
            <span className="font-mono text-[11px] text-amber-300/90 tabular-nums">
              Expectancy netta:{' '}
              <span className="text-slate-400">
                {effectiveExpectancyR.toFixed(2)} R
              </span>{' '}
              →{' '}
              <strong className="text-amber-300">
                {metrics.netExpectancyR.toFixed(3)} R
              </strong>{' '}
              (-{settings.commissionSpreadPct}%)
            </span>
          ) : null}
        </div>
      </section>
    </div>
  );
});
