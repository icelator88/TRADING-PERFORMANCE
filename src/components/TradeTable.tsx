import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, ExternalLink } from 'lucide-react';
import type { TranslationSet } from '../i18n/translations';
import type {
  AccountId,
  ExecutionClassification,
  TradeCategory,
  TradeRecord,
} from '../types/trading';
import { normalizeExistingAccountId, TRADING_ACCOUNTS } from '../types/trading';
import {
  formatDisplayDate,
  formatPct,
  formatR,
  isProgressiveRColumnKey,
  type LiveOutperformanceInfo,
  roundTo,
  sortTradesChronologically,
} from '../utils/calculations';
import {
  isExecutionVarianceTrade,
  isExplicitHumanErrorTrade,
} from '../utils/aiDisciplineCoach';
import { InfoTooltip } from './InfoTooltip';

interface TradeTableProps {
  trades: TradeRecord[];
  category: TradeCategory;
  t: TranslationSet;
  emptyMessage: string;
  showProgressiveR?: boolean;
  showAccountBadge?: boolean;
  outperformanceMap?: Map<string, LiveOutperformanceInfo>;
  highlightedTradeIds?: string[];
  highlightDate?: string | null;
  highlightFromDate?: string | null;
  accountUpdatingId?: string | null;
  executionClassificationUpdatingId?: string | null;
  onAddFirst: () => void;
  onLoadDemo?: () => void;
  onEdit: (trade: TradeRecord) => void;
  onDelete: (trade: TradeRecord) => void;
  onAccountChange?: (trade: TradeRecord, nextAccountId: AccountId) => void | Promise<void>;
  onExecutionClassificationChange?: (
    trade: TradeRecord,
    nextClassification: ExecutionClassification,
  ) => void | Promise<void>;
}

function getSafeTradeLinkHref(raw?: string): string | null {
  const trimmed = String(raw ?? '').replace(/\u00A0/g, ' ').trim();
  if (!trimmed) return null;
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return trimmed;
  }
  if (/^https?:\/\/\S+/i.test(trimmed)) {
    return trimmed;
  }
  if (/^\/\/\S+/i.test(trimmed)) {
    return `https:${trimmed}`;
  }
  if (/^(?:www\.\S+\.\S+|(?:[a-z0-9-]+\.)?tradingview\.com\/\S+)/i.test(trimmed)) {
    return `https://${trimmed}`;
  }
  return null;
}

export const TradeTable = memo(function TradeTable({
  trades,
  category,
  t,
  emptyMessage,
  showProgressiveR = false,
  showAccountBadge = false,
  outperformanceMap,
  highlightedTradeIds,
  highlightDate,
  highlightFromDate = null,
  accountUpdatingId = null,
  executionClassificationUpdatingId = null,
  onAddFirst,
  onLoadDemo,
  onEdit,
  onDelete,
  onAccountChange,
  onExecutionClassificationChange,
}: TradeTableProps) {
  const ordered = useMemo(
    () => sortTradesChronologically(trades).reverse(),
    [trades],
  );
  const tableContainerRef = useRef<HTMLDivElement | null>(null);
  const topScrollRef = useRef<HTMLDivElement | null>(null);
  const tableScrollRef = useRef<HTMLDivElement | null>(null);
  const tableElRef = useRef<HTMLTableElement | null>(null);
  const syncSourceRef = useRef<'top' | 'table' | null>(null);

  const [topSpacerWidth, setTopSpacerWidth] = useState<number>(0);
  const [canScrollLeft, setCanScrollLeft] = useState<boolean>(false);
  const [canScrollRight, setCanScrollRight] = useState<boolean>(false);

  const highlightedSet = useMemo(
    () => new Set(highlightedTradeIds ?? []),
    [highlightedTradeIds],
  );

  const highlightSignature = `${highlightDate ?? ''}|${(highlightedTradeIds ?? []).join(',')}`;

  // Discover dynamic extra column keys present across visible rows, ignoring any imported/legacy R PROGRESSIVI
  const extraKeys = useMemo(() => {
    return Array.from(
      new Set(
        ordered.flatMap((tr) =>
          tr.extraColumns
            ? Object.keys(tr.extraColumns).filter((k) => !isProgressiveRColumnKey(k))
            : [],
        ),
      ),
    );
  }, [ordered]);

  // Dynamic chronological cumulative sum of # R from oldest to newest (only when a single asset is filtered)
  const cumulativeRById = useMemo(() => {
    const map = new Map<string, number>();
    if (!showProgressiveR) return map;
    const chronological = sortTradesChronologically(trades);
    let running = 0;
    for (const tr of chronological) {
      const delta = Number.isFinite(tr.netR) ? tr.netR : 0;
      running = roundTo(running + delta, 2);
      map.set(tr.id, running);
    }
    return map;
  }, [trades, showProgressiveR]);

  const updateScrollButtons = useCallback(() => {
    const tableEl = tableScrollRef.current;
    if (!tableEl) return;
    const maxScroll = Math.max(0, tableEl.scrollWidth - tableEl.clientWidth);
    const nextLeft = tableEl.scrollLeft > 2;
    const nextRight = maxScroll > 2 && tableEl.scrollLeft < maxScroll - 2;
    setCanScrollLeft((prev) => (prev === nextLeft ? prev : nextLeft));
    setCanScrollRight((prev) => (prev === nextRight ? prev : nextRight));
  }, []);

  const syncDimensions = useCallback(() => {
    const tableEl = tableScrollRef.current;
    const topEl = topScrollRef.current;
    if (!tableEl) return;

    const maxScroll = Math.max(0, tableEl.scrollWidth - tableEl.clientWidth);
    const topClientW = topEl ? topEl.clientWidth : tableEl.clientWidth;
    const nextWidth = topClientW + maxScroll;
    setTopSpacerWidth((prev) => (prev === nextWidth ? prev : nextWidth));

    const nextLeft = tableEl.scrollLeft > 2;
    const nextRight = maxScroll > 2 && tableEl.scrollLeft < maxScroll - 2;
    setCanScrollLeft((prev) => (prev === nextLeft ? prev : nextLeft));
    setCanScrollRight((prev) => (prev === nextRight ? prev : nextRight));

    if (topEl && Math.abs(topEl.scrollLeft - tableEl.scrollLeft) > 1) {
      syncSourceRef.current = 'table';
      topEl.scrollLeft = tableEl.scrollLeft;
      requestAnimationFrame(() => {
        if (syncSourceRef.current === 'table') {
          syncSourceRef.current = null;
        }
      });
    }
  }, []);

  useEffect(() => {
    if (ordered.length === 0) return;
    syncDimensions();
    const rafId = requestAnimationFrame(syncDimensions);

    const observer =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            syncDimensions();
          })
        : null;

    if (observer) {
      if (tableScrollRef.current) observer.observe(tableScrollRef.current);
      if (tableElRef.current) observer.observe(tableElRef.current);
      if (topScrollRef.current) observer.observe(topScrollRef.current);
    }

    window.addEventListener('resize', syncDimensions);
    return () => {
      cancelAnimationFrame(rafId);
      observer?.disconnect();
      window.removeEventListener('resize', syncDimensions);
    };
  }, [ordered.length, extraKeys.length, showProgressiveR, category, syncDimensions]);

  const handleTopScroll = () => {
    if (syncSourceRef.current === 'table') return;
    const topEl = topScrollRef.current;
    const tableEl = tableScrollRef.current;
    if (!topEl || !tableEl) return;
    syncSourceRef.current = 'top';
    tableEl.scrollLeft = topEl.scrollLeft;
    updateScrollButtons();
    requestAnimationFrame(() => {
      if (syncSourceRef.current === 'top') {
        syncSourceRef.current = null;
      }
    });
  };

  const handleTableScroll = () => {
    if (syncSourceRef.current === 'top') return;
    const topEl = topScrollRef.current;
    const tableEl = tableScrollRef.current;
    if (!topEl || !tableEl) return;
    syncSourceRef.current = 'table';
    topEl.scrollLeft = tableEl.scrollLeft;
    updateScrollButtons();
    requestAnimationFrame(() => {
      if (syncSourceRef.current === 'table') {
        syncSourceRef.current = null;
      }
    });
  };

  const scrollByStep = (direction: 'left' | 'right') => {
    const tableEl = tableScrollRef.current;
    if (!tableEl) return;
    const step = Math.max(240, Math.round(tableEl.clientWidth * 0.45));
    tableEl.scrollBy({
      left: direction === 'right' ? step : -step,
      behavior: 'smooth',
    });
  };

  useEffect(() => {
    if (!highlightDate && highlightedSet.size === 0) return;
    const timer = window.setTimeout(() => {
      const container = tableContainerRef.current;
      if (!container) return;
      const targetRow = container.querySelector<HTMLTableRowElement>(
        'tr[data-highlighted-mistake="true"]',
      );
      if (targetRow) {
        targetRow.scrollIntoView({ behavior: 'smooth', block: 'center' });
      } else {
        container.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }, 80);
    return () => window.clearTimeout(timer);
  }, [highlightSignature, highlightDate, highlightedSet.size, ordered.length]);

  if (ordered.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-lg border border-[#1E2634] bg-[#121721] px-6 py-14 text-center">
        <p className="text-sm font-medium text-slate-200">{emptyMessage}</p>
        <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={onAddFirst}
            className="rounded-md bg-sky-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-sky-500"
          >
            {t.journal.addFirstTrade}
          </button>
          {onLoadDemo ? (
            <button
              type="button"
              onClick={onLoadDemo}
              className="rounded-md border border-[#263042] bg-[#0B0E14] px-4 py-2 text-xs font-medium text-slate-200 transition-colors hover:border-sky-500/50"
            >
              {t.journal.loadDemoData}
            </button>
          ) : null}
        </div>
      </div>
    );
  }

  return (
    <div
      ref={tableContainerRef}
      className="overflow-hidden rounded-lg border border-[#1E2634] bg-[#121721] shadow-sm"
    >
      {/* Synchronized Top Horizontal Scrollbar + Compact Left/Right Buttons */}
      <div className="flex items-center gap-2 border-b border-[#1E2634] bg-[#0B0E14]/90 px-2.5 py-1.5">
        <button
          type="button"
          onClick={() => scrollByStep('left')}
          disabled={!canScrollLeft}
          aria-label="Scorri tabella a sinistra"
          title="Scorri a sinistra"
          className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded border border-[#263042] bg-[#121721] text-slate-300 transition-colors hover:border-sky-500/50 hover:text-white disabled:cursor-not-allowed disabled:opacity-35"
        >
          <ChevronLeft className="h-3.5 w-3.5" />
        </button>

        <div
          ref={topScrollRef}
          onScroll={handleTopScroll}
          aria-label="Barra di scorrimento orizzontale tabella"
          className="top-sync-scrollbar flex-1 overflow-x-auto overflow-y-hidden"
        >
          <div
            style={{ width: topSpacerWidth > 0 ? `${topSpacerWidth}px` : '100%', height: '1px' }}
          />
        </div>

        <button
          type="button"
          onClick={() => scrollByStep('right')}
          disabled={!canScrollRight}
          aria-label="Scorri tabella a destra"
          title="Scorri a destra"
          className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded border border-[#263042] bg-[#121721] text-slate-300 transition-colors hover:border-sky-500/50 hover:text-white disabled:cursor-not-allowed disabled:opacity-35"
        >
          <ChevronRight className="h-3.5 w-3.5" />
        </button>
      </div>

      <div
        ref={tableScrollRef}
        onScroll={handleTableScroll}
        className="overflow-x-auto"
      >
        <table ref={tableElRef} className="w-full border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-[#1E2634] bg-[#0B0E14] text-xs font-semibold text-slate-400">
              <th className="px-3.5 py-3 whitespace-nowrap">{t.table.date}</th>
              {category === 'live' || category === 'missed' ? (
                <>
                  <th className="px-3.5 py-3 whitespace-nowrap">Conto</th>
                  {onExecutionClassificationChange ? (
                    <th className="px-3.5 py-3 whitespace-nowrap">
                      <span className="inline-flex items-center gap-1">
                        <span>Deviazione</span>
                        <InfoTooltip
                          align="left"
                          text="Classificazione Backtest vs Live: None / Exact Match, Broker Tick / Spread Variance (conforme alle regole, escluso da errori umani) o Human Error (penalizza disciplina)."
                        />
                      </span>
                    </th>
                  ) : null}
                </>
              ) : null}
              <th className="px-3.5 py-3 whitespace-nowrap">{t.table.asset}</th>
              <th className="px-3.5 py-3 whitespace-nowrap">{t.table.setup}</th>
              <th className="px-3.5 py-3 whitespace-nowrap">{t.table.bias}</th>
              <th className="px-3.5 py-3 text-right whitespace-nowrap">{t.table.risk}</th>
              <th className="px-3.5 py-3 whitespace-nowrap">{t.table.outcome}</th>
              <th className="px-3.5 py-3 text-right whitespace-nowrap">{t.table.netR}</th>
              <th className="px-3.5 py-3 text-right whitespace-nowrap">
                <span className="inline-flex items-center justify-end gap-1">
                  <span>{t.table.rrMax}</span>
                  <InfoTooltip
                    align="right"
                    text="Massimo Risk-Reward favorevole raggiunto dal trade (usato dal simulatore Target R Fissi)."
                  />
                </span>
              </th>
              <th className="px-3.5 py-3 text-right whitespace-nowrap">{t.table.netPct}</th>
              {category === 'missed' ? (
                <th className="px-3.5 py-3 whitespace-nowrap">{t.table.missedReason}</th>
              ) : null}
              {showProgressiveR ? (
                <th className="px-3.5 py-3 text-right whitespace-nowrap">
                  <span className="inline-flex items-center justify-end gap-1">
                    <span>R PROGRESSIVI</span>
                    <InfoTooltip
                      align="right"
                      text="Somma cumulativa cronologica dinamica di # R (dal trade più vecchio al più recente) per il singolo asset selezionato."
                    />
                  </span>
                </th>
              ) : null}
              {extraKeys.map((k) => (
                <th key={k} className="px-3.5 py-3 whitespace-nowrap">
                  {k}
                </th>
              ))}
              <th className="min-w-[160px] px-3.5 py-3">{t.table.notes}</th>
              <th className="px-3.5 py-3 text-center whitespace-nowrap">{t.table.link}</th>
              <th className="px-3.5 py-3 text-right whitespace-nowrap">{t.table.actions}</th>
            </tr>
          </thead>
          <tbody>
            {ordered.map((trade) => {
              const dirColor =
                trade.bias === 'LONG' ? 'text-emerald-400' : 'text-rose-400';
              const outcomeColor =
                trade.outcome === 'TP'
                  ? 'text-emerald-400'
                  : trade.outcome === 'PARZIALE'
                    ? 'text-cyan-300'
                    : trade.outcome === 'STOP LOSS'
                      ? 'text-rose-400'
                      : trade.outcome === 'UNFILLED'
                        ? 'text-slate-400'
                        : 'text-amber-400';
              const rColor =
                trade.netR > 0
                  ? 'text-emerald-400'
                  : trade.netR < 0
                    ? 'text-rose-400'
                    : 'text-slate-300';

              const isHighlighted =
                highlightedSet.has(trade.id) ||
                (highlightedSet.size === 0 &&
                  Boolean(highlightDate && trade.date === highlightDate));
              const isFromDateHighlighted =
                !isHighlighted &&
                Boolean(
                  highlightFromDate &&
                    /^\d{4}-\d{2}-\d{2}$/.test(trade.date) &&
                    trade.date >= highlightFromDate,
                );

              const outperformanceInfo =
                category === 'live' ? outperformanceMap?.get(trade.id) : undefined;
              const fallbackDelta =
                category === 'live' &&
                !outperformanceInfo &&
                trade.executionClassification === 'outperformance' &&
                typeof trade.outperformanceDeltaR === 'number' &&
                trade.outperformanceDeltaR > 0
                  ? roundTo(trade.outperformanceDeltaR, 2)
                  : null;
              const positiveDeltaR = outperformanceInfo?.deltaR ?? fallbackDelta;
              const expectedTargetR = outperformanceInfo?.expectedTargetR ?? null;

              const resolvedAccountId = normalizeExistingAccountId(trade.accountId);
              const accountLabelShort =
                resolvedAccountId === 'prop-100k-phase1'
                  ? '100k'
                  : category !== 'backtest'
                    ? '25k Arch.'
                    : null;

              return (
                <tr
                  key={trade.id}
                  data-highlighted-mistake={isHighlighted ? 'true' : undefined}
                  data-highlighted-from-date={isFromDateHighlighted ? 'true' : undefined}
                  className={
                    isHighlighted
                      ? 'h-11 border-b border-rose-500/40 bg-rose-500/15 ring-1 ring-inset ring-rose-400/60 transition-colors hover:bg-rose-500/20'
                      : isFromDateHighlighted
                        ? 'h-11 border-b border-emerald-500/25 bg-emerald-500/[0.07] shadow-[inset_3px_0_0_#10b981] transition-colors hover:bg-emerald-500/[0.12]'
                        : 'h-11 border-b border-[#1E2634] transition-colors hover:bg-[#171E2B]'
                  }
                >
                  <td className="px-3.5 py-2 font-mono text-slate-200 tabular-nums whitespace-nowrap">
                    <span className="inline-flex items-center gap-1.5">
                      <span>{formatDisplayDate(trade.date)}</span>
                      {showAccountBadge && !onAccountChange && accountLabelShort ? (
                        <span
                          className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
                            resolvedAccountId === 'prop-100k-phase1'
                              ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300'
                              : 'border-amber-500/30 bg-amber-500/10 text-amber-300'
                          }`}
                        >
                          {accountLabelShort}
                        </span>
                      ) : null}
                      {isHighlighted ? (
                        <span className="rounded bg-rose-500/25 px-1.5 py-0.5 text-[10px] font-semibold text-rose-200 ring-1 ring-rose-400/40">
                          Errore
                        </span>
                      ) : null}
                      {isFromDateHighlighted ? (
                        <span className="rounded border border-emerald-400/40 bg-emerald-500/15 px-1.5 py-0.5 font-sans text-[10px] font-semibold text-emerald-300 whitespace-nowrap">
                          Live 100k
                        </span>
                      ) : null}
                    </span>
                  </td>
                  {category === 'live' || category === 'missed' ? (
                    <>
                      <td className="px-3.5 py-2 whitespace-nowrap">
                        {onAccountChange ? (
                          <select
                            aria-label={`Conto per ${trade.asset} ${formatDisplayDate(trade.date)}`}
                            value={resolvedAccountId}
                            disabled={accountUpdatingId === trade.id}
                            onChange={(e) => {
                              const nextAccount = normalizeExistingAccountId(e.target.value);
                              if (nextAccount !== resolvedAccountId) {
                                void onAccountChange(trade, nextAccount);
                              }
                            }}
                            className={`cursor-pointer rounded border px-2 py-1 font-mono text-[11px] font-semibold transition-colors focus:outline-none disabled:cursor-not-allowed disabled:opacity-50 ${
                              resolvedAccountId === 'prop-100k-phase1'
                                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300 hover:border-emerald-400'
                                : 'border-amber-500/35 bg-amber-500/10 text-amber-300 hover:border-amber-400'
                            }`}
                          >
                            {TRADING_ACCOUNTS.map((acc) => (
                              <option
                                key={acc.id}
                                value={acc.id}
                                className="bg-[#0B0E14] text-slate-100"
                              >
                                {acc.label}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span
                            className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                              resolvedAccountId === 'prop-100k-phase1'
                                ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300'
                                : 'border-amber-500/30 bg-amber-500/10 text-amber-300'
                            }`}
                          >
                            {resolvedAccountId === 'prop-100k-phase1'
                              ? '100k - Phase 1'
                              : 'Prop 25k FundedNext (Archived)'}
                          </span>
                        )}
                      </td>
                      {onExecutionClassificationChange ? (
                        <td className="px-3.5 py-2 whitespace-nowrap">
                          {(() => {
                            const currentClassification: ExecutionClassification =
                              trade.executionClassification ?? 'aligned';
                            const selectStyle =
                              currentClassification === 'feed_variance'
                                ? 'border-cyan-500/40 bg-cyan-500/10 text-cyan-300 hover:border-cyan-400'
                                : currentClassification === 'error'
                                  ? 'border-rose-500/40 bg-rose-500/10 text-rose-300 hover:border-rose-400'
                                  : currentClassification === 'outperformance'
                                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300 hover:border-emerald-400'
                                    : 'border-[#263042] bg-[#0B0E14] text-slate-300 hover:border-slate-500';
                            return (
                              <select
                                aria-label={`Deviazione per ${trade.asset} ${formatDisplayDate(trade.date)}`}
                                value={currentClassification}
                                disabled={executionClassificationUpdatingId === trade.id}
                                onChange={(e) => {
                                  const nextClass = e.target.value as ExecutionClassification;
                                  if (nextClass !== currentClassification) {
                                    void onExecutionClassificationChange(trade, nextClass);
                                  }
                                }}
                                className={`cursor-pointer rounded border px-2 py-1 text-[11px] font-medium transition-colors focus:outline-none disabled:cursor-not-allowed disabled:opacity-50 ${selectStyle}`}
                              >
                                <option value="aligned" className="bg-[#0B0E14] text-slate-100">
                                  None / Exact Match
                                </option>
                                <option value="feed_variance" className="bg-[#0B0E14] text-slate-100">
                                  Broker Tick / Spread Variance
                                </option>
                                <option value="error" className="bg-[#0B0E14] text-slate-100">
                                  Human Error
                                </option>
                                {currentClassification === 'outperformance' ? (
                                  <option value="outperformance" className="bg-[#0B0E14] text-slate-100">
                                    Outperformance (+R)
                                  </option>
                                ) : null}
                              </select>
                            );
                          })()}
                        </td>
                      ) : null}
                    </>
                  ) : null}
                  <td className="px-3.5 py-2 font-mono font-semibold text-slate-100 whitespace-nowrap">
                    {trade.asset}
                  </td>
                  <td className="px-3.5 py-2 font-medium text-sky-300 whitespace-nowrap">
                    {trade.setup}
                  </td>
                  <td className={`px-3.5 py-2 font-mono font-semibold ${dirColor} whitespace-nowrap`}>
                    {trade.bias}
                  </td>
                  <td className="px-3.5 py-2 text-right font-mono text-slate-300 tabular-nums whitespace-nowrap">
                    {trade.riskPct.toFixed(2)}%
                  </td>
                  <td className={`px-3.5 py-2 font-semibold ${outcomeColor} whitespace-nowrap`}>
                    {trade.outcome === 'PARZIALE' ? (
                      <span className="inline-flex items-center rounded border border-cyan-500/40 bg-cyan-500/15 px-2 py-0.5 text-[11px] font-semibold tracking-wide text-cyan-300">
                        PARZIALE
                      </span>
                    ) : (
                      trade.outcome
                    )}
                  </td>
                  <td
                    className={`px-3.5 py-2 text-right font-mono font-semibold ${rColor} tabular-nums whitespace-nowrap`}
                  >
                    <span className="inline-flex items-center justify-end gap-1.5">
                      <span>{formatR(trade.netR)}</span>
                      {category !== 'backtest' && isExecutionVarianceTrade(trade) ? (
                        <span
                          title="Broker Tick / Spread Variance"
                          className="rounded border border-cyan-500/40 bg-cyan-500/10 px-1.5 py-0.5 text-[10px] font-medium text-cyan-300"
                        >
                          Tick/Spread Var.
                        </span>
                      ) : null}
                      {category !== 'backtest' && isExplicitHumanErrorTrade(trade) ? (
                        <span
                          title="Human Error"
                          className="rounded border border-rose-500/40 bg-rose-500/15 px-1.5 py-0.5 text-[10px] font-medium text-rose-300"
                        >
                          Human Error
                        </span>
                      ) : null}
                      {positiveDeltaR !== null && positiveDeltaR > 0 ? (
                        <span
                          title={
                            expectedTargetR !== null
                              ? `Sovraperformance positiva vs Backtest (+${positiveDeltaR.toFixed(2)} R rispetto al target ${expectedTargetR.toFixed(2)} R)`
                              : `Sovraperformance positiva (+${positiveDeltaR.toFixed(2)} R oltre target)`
                          }
                          className="rounded border border-emerald-500/40 bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300"
                        >
                          +{positiveDeltaR.toFixed(2)} R
                        </span>
                      ) : null}
                    </span>
                  </td>
                  <td className="px-3.5 py-2 text-right font-mono text-slate-300 tabular-nums whitespace-nowrap">
                    {trade.rrMax != null ? trade.rrMax.toFixed(2) : '—'}
                  </td>
                  <td
                    className={`px-3.5 py-2 text-right font-mono font-medium ${rColor} tabular-nums whitespace-nowrap`}
                  >
                    {formatPct(trade.netReturnPct)}
                  </td>
                  {category === 'missed' ? (
                    <td className="px-3.5 py-2 font-medium text-amber-300 whitespace-nowrap">
                      {trade.missedReason || '—'}
                    </td>
                  ) : null}
                  {showProgressiveR ? (
                    (() => {
                      const progVal = cumulativeRById.get(trade.id) ?? 0;
                      const progColor =
                        progVal > 0
                          ? 'text-emerald-400'
                          : progVal < 0
                            ? 'text-rose-400'
                            : 'text-slate-300';
                      return (
                        <td
                          className={`px-3.5 py-2 text-right font-mono font-semibold ${progColor} tabular-nums whitespace-nowrap`}
                        >
                          {formatR(progVal)}
                        </td>
                      );
                    })()
                  ) : null}
                  {extraKeys.map((k) => {
                    const rawExtra = trade.extraColumns?.[k]?.trim() ?? '';
                    return (
                      <td
                        key={k}
                        className="max-w-[140px] truncate px-3.5 py-2 text-slate-300"
                        title={rawExtra}
                      >
                        {rawExtra || '—'}
                      </td>
                    );
                  })}
                  <td
                    className="max-w-[220px] truncate px-3.5 py-2 text-slate-300"
                    title={trade.notes || ''}
                  >
                    {trade.notes || '—'}
                  </td>
                  <td className="px-3.5 py-2 text-center whitespace-nowrap">
                    {(() => {
                      const chartHref = getSafeTradeLinkHref(trade.tradingViewUrl);
                      if (!chartHref) {
                        return <span className="text-slate-600">—</span>;
                      }
                      return (
                        <a
                          href={chartHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`Apri grafico ${trade.asset}`}
                          className="inline-flex h-7 w-7 items-center justify-center rounded border border-sky-500/35 bg-sky-500/10 text-sky-400 transition-colors hover:border-sky-400 hover:bg-sky-500/20 hover:text-sky-300"
                          title={chartHref}
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      );
                    })()}
                  </td>
                  <td className="px-3.5 py-2 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => onEdit(trade)}
                        className="font-medium text-sky-400 hover:text-sky-300 hover:underline"
                      >
                        {t.table.edit}
                      </button>
                      <button
                        type="button"
                        onClick={() => onDelete(trade)}
                        className="font-medium text-rose-400 hover:text-rose-300 hover:underline"
                      >
                        {t.table.delete}
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
});
