import { memo, useMemo, useState, type KeyboardEvent } from 'react';
import { Check, ExternalLink, Filter, Pencil, X } from 'lucide-react';
import {
  type AccountId,
  type BiasType,
  DEFAULT_ACTIVE_ACCOUNT_ID,
  type ExecutionClassification,
  type Language,
  type OutcomeType,
  type PnlDistributionMode,
  type TradeCategory,
  type TradeRecord,
} from '../types/trading';
import {
  isConsciousSkipTrade,
  isExecutionVarianceTrade,
  isExplicitHumanErrorTrade,
  isPausaLavoroTrade,
} from '../utils/aiDisciplineCoach';
import {
  formatDisplayDate,
  formatR,
  generateTradeId,
  getWeekMondayIso,
  roundTo,
} from '../utils/calculations';
import { InfoTooltip } from './InfoTooltip';

interface PeriodDiscrepancyPanelProps {
  lang: Language;
  pnlMode: PnlDistributionMode;
  selectedPeriod: string | null;
  periodLabel: string | null;
  defaultAccountId?: AccountId;
  forceCutoffDate?: string | null;
  liveStartDateByAsset?: Map<string, string>;
  backtestTrades: TradeRecord[];
  liveTrades: TradeRecord[];
  missedTrades: TradeRecord[];
  onSaveTrade?: (saved: TradeRecord, previousCategory?: TradeCategory) => Promise<void>;
}

type DiscrepancyKind =
  | 'mancato'
  | 'fuori_piano'
  | 'esito_diverso'
  | 'human_error'
  | 'outperformance'
  | 'feed_variance'
  | 'allineato'
  | 'skip_consapevole'
  | 'unfilled';

interface PeriodComparisonRow {
  rowKey: string;
  date: string;
  entryTime: string;
  asset: string;
  setup: string;
  btBias: string | null;
  liveBias: string | null;
  btTrade: TradeRecord | null;
  liveTrade: TradeRecord | null;
  missedTrade?: TradeRecord | null;
  discrepancyKind: DiscrepancyKind;
  outperformanceDeltaR?: number | null;
  isDiscrepancy: boolean;
  notes: string;
  btUrl: string | null;
  liveUrl: string | null;
}

function normAsset(s: string | undefined): string {
  return (s ?? '').trim().toUpperCase();
}

function normSetup(s: string | undefined): string {
  return (s ?? '').trim().toUpperCase();
}

function normBias(s: string | undefined): string {
  return (s ?? '').trim().toUpperCase();
}

function parseMinutes(entryTime: string | undefined): number | null {
  const raw = (entryTime ?? '').trim();
  const match = raw.match(/(\d{1,2}):(\d{2})/);
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return null;
  return h * 60 + m;
}

function timeDistanceMinutes(a: TradeRecord, b: TradeRecord): number {
  const ma = parseMinutes(a.entryTime);
  const mb = parseMinutes(b.entryTime);
  if (ma === null || mb === null) return 0;
  return Math.abs(ma - mb);
}

function safeTradingViewUrl(url: string | undefined): string | null {
  const trimmed = (url ?? '').trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return null;
}

function formatOutcomeBadge(trade: TradeRecord | null) {
  if (!trade) {
    return <span className="font-mono text-xs text-slate-500">—</span>;
  }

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
      ? 'text-emerald-300'
      : trade.netR < 0
        ? 'text-rose-300'
        : 'text-slate-300';

  return (
    <div className="inline-flex items-center gap-1.5 font-mono text-xs tabular-nums whitespace-nowrap">
      <span className={`font-semibold ${outcomeColor}`}>{trade.outcome}</span>
      <span className={`text-[11px] ${rColor}`}>({formatR(trade.netR)})</span>
    </div>
  );
}

export const PeriodDiscrepancyPanel = memo(function PeriodDiscrepancyPanel({
  lang,
  pnlMode,
  selectedPeriod,
  periodLabel,
  defaultAccountId = DEFAULT_ACTIVE_ACCOUNT_ID,
  forceCutoffDate = null,
  liveStartDateByAsset,
  backtestTrades,
  liveTrades,
  missedTrades,
  onSaveTrade,
}: PeriodDiscrepancyPanelProps) {
  const [filterMode, setFilterMode] = useState<'discrepancies' | 'all'>('discrepancies');
  const [editingRowKey, setEditingRowKey] = useState<string | null>(null);
  const [draftBias, setDraftBias] = useState<BiasType>('LONG');
  const [draftOutcome, setDraftOutcome] = useState<OutcomeType | ''>('');
  const [draftNetR, setDraftNetR] = useState<string>('0');
  const [draftClassification, setDraftClassification] =
    useState<ExecutionClassification>('aligned');
  const [draftNotes, setDraftNotes] = useState<string>('');
  const [draftUrl, setDraftUrl] = useState<string>('');
  const [savingRowKey, setSavingRowKey] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const startEditing = (row: PeriodComparisonRow) => {
    setSaveError(null);
    setEditingRowKey(row.rowKey);
    const initialBias: BiasType =
      row.liveTrade?.bias === 'SHORT' || (!row.liveTrade && row.btTrade?.bias === 'SHORT')
        ? 'SHORT'
        : 'LONG';
    setDraftBias(initialBias);
    if (row.liveTrade) {
      setDraftOutcome(row.liveTrade.outcome);
      setDraftNetR(String(row.liveTrade.netR));
      setDraftClassification(row.liveTrade.executionClassification ?? 'aligned');
      setDraftNotes(row.liveTrade.notes ?? '');
      setDraftUrl(row.liveTrade.tradingViewUrl ?? row.btTrade?.tradingViewUrl ?? '');
    } else {
      setDraftOutcome('');
      setDraftNetR('0');
      setDraftClassification(row.missedTrade?.executionClassification ?? 'aligned');
      setDraftNotes(row.notes ?? '');
      setDraftUrl(row.btTrade?.tradingViewUrl ?? '');
    }
  };

  const cancelEditing = () => {
    setEditingRowKey(null);
    setSaveError(null);
  };

  const handleOutcomeDraftChange = (
    nextVal: OutcomeType | '',
    row: PeriodComparisonRow,
  ) => {
    setDraftOutcome(nextVal);
    if (nextVal === '') {
      setDraftNetR('0');
      return;
    }
    if (nextVal === 'BE' || nextVal === 'UNFILLED') {
      setDraftNetR('0');
      return;
    }
    if (nextVal === 'STOP LOSS') {
      const cur = Number(draftNetR);
      if (!Number.isFinite(cur) || cur >= 0) {
        setDraftNetR('-1');
      }
      return;
    }
    if (nextVal === 'TP') {
      const cur = Number(draftNetR);
      if (!Number.isFinite(cur) || cur <= 0) {
        const fallbackTp =
          row.btTrade && row.btTrade.netR > 0 ? row.btTrade.netR : 2;
        setDraftNetR(String(fallbackTp));
      }
      return;
    }
    if (nextVal === 'PARZIALE') {
      const cur = Number(draftNetR);
      if (!Number.isFinite(cur) || cur === 0) {
        const fallbackPartial =
          row.btTrade && Number.isFinite(row.btTrade.netR) && row.btTrade.netR !== 0
            ? row.btTrade.netR
            : 0.5;
        setDraftNetR(String(fallbackPartial));
      }
    }
  };

  const handleSaveRow = async (row: PeriodComparisonRow) => {
    if (!onSaveTrade || savingRowKey) return;
    setSavingRowKey(row.rowKey);
    setSaveError(null);

    try {
      const trimmedNotes = draftNotes.trim();
      const trimmedUrl = draftUrl.trim();
      const parsedR = Number(draftNetR);
      const cleanNetR =
        draftOutcome === 'BE' || draftOutcome === 'UNFILLED' || draftOutcome === ''
          ? 0
          : Number.isFinite(parsedR)
            ? roundTo(parsedR, 2)
            : 0;

      if (row.liveTrade) {
        const riskPct = Number.isFinite(row.liveTrade.riskPct)
          ? row.liveTrade.riskPct
          : 1;
        const nextOutcome = (draftOutcome || row.liveTrade.outcome) as OutcomeType;
        const updatedLive: TradeRecord = {
          ...row.liveTrade,
          bias: draftBias,
          outcome: nextOutcome,
          netR: cleanNetR,
          netReturnPct: roundTo(cleanNetR * riskPct, 2),
          executionClassification: draftClassification,
          notes: trimmedNotes,
          tradingViewUrl: trimmedUrl,
        };
        await onSaveTrade(updatedLive);
      } else if (row.btTrade) {
        if (draftOutcome !== '') {
          const riskPct = Number.isFinite(row.btTrade.riskPct)
            ? row.btTrade.riskPct
            : 1;
          const newLive: TradeRecord = {
            ...row.btTrade,
            id: generateTradeId('li'),
            category: 'live',
            accountId: defaultAccountId,
            isMissed: false,
            bias: draftBias,
            outcome: draftOutcome,
            netR: cleanNetR,
            netReturnPct: roundTo(cleanNetR * riskPct, 2),
            executionClassification: draftClassification,
            notes: trimmedNotes,
            tradingViewUrl: trimmedUrl,
            createdAt: Date.now(),
          };
          await onSaveTrade(newLive);
        } else if (row.missedTrade) {
          const updatedMissed: TradeRecord = {
            ...row.missedTrade,
            bias: draftBias,
            executionClassification: draftClassification,
            notes: trimmedNotes,
            tradingViewUrl: trimmedUrl,
          };
          await onSaveTrade(updatedMissed);
        } else {
          const updatedBt: TradeRecord = {
            ...row.btTrade,
            bias: draftBias,
            notes: trimmedNotes,
            tradingViewUrl: trimmedUrl,
          };
          await onSaveTrade(updatedBt);
        }
      }

      setEditingRowKey(null);
    } catch (err) {
      setSaveError(
        err instanceof Error
          ? err.message
          : 'Errore durante il salvataggio della modifica.',
      );
    } finally {
      setSavingRowKey(null);
    }
  };

  const computePreviewDiscrepancyKind = (row: PeriodComparisonRow): DiscrepancyKind => {
    if (draftClassification === 'feed_variance') {
      return 'feed_variance';
    }
    if (draftClassification === 'error') {
      return 'human_error';
    }

    const simulatedDraftTrade: TradeRecord = {
      id: 'preview',
      category: 'live',
      date: row.date,
      asset: row.asset,
      setup: row.setup,
      bias: draftBias,
      riskPct: 1,
      outcome: (draftOutcome || 'BE') as OutcomeType,
      netR: 0,
      netReturnPct: 0,
      executionClassification: draftClassification,
      notes: draftNotes,
      createdAt: 0,
    };

    const simulatedIsVariance =
      (row.btTrade ? isExecutionVarianceTrade({ ...row.btTrade, notes: draftNotes }) : false) ||
      isExecutionVarianceTrade(simulatedDraftTrade);
    if (simulatedIsVariance) return 'feed_variance';

    const simulatedHasSkip =
      (row.btTrade ? isConsciousSkipTrade({ ...row.btTrade, notes: draftNotes }) : false) ||
      isConsciousSkipTrade(simulatedDraftTrade);

    if (simulatedHasSkip) return 'skip_consapevole';

    if (row.btTrade && (row.liveTrade || draftOutcome !== '')) {
      const effectiveLiveOutcome = (draftOutcome || row.liveTrade?.outcome || 'BE') as OutcomeType;
      const parsedDraftR = Number(draftNetR);
      const effectiveLiveNetR =
        draftOutcome === 'BE' || draftOutcome === 'UNFILLED'
          ? 0
          : Number.isFinite(parsedDraftR)
            ? parsedDraftR
            : (row.liveTrade?.netR ?? 0);
      const biasDiffers = normBias(row.btTrade.bias) !== normBias(draftBias);
      const isPositiveOutperformance =
        !biasDiffers &&
        row.btTrade.outcome !== 'UNFILLED' &&
        row.btTrade.netR >= 0 &&
        (effectiveLiveOutcome === 'TP' || effectiveLiveOutcome === 'PARZIALE') &&
        roundTo(effectiveLiveNetR - row.btTrade.netR, 2) > 0;
      if (isPositiveOutperformance) return 'outperformance';
      const outcomeDiffers = row.btTrade.outcome !== effectiveLiveOutcome;
      return outcomeDiffers || biasDiffers ? 'esito_diverso' : 'allineato';
    }

    if (row.btTrade && !row.liveTrade && draftOutcome === '') {
      return row.btTrade.outcome === 'UNFILLED' ? 'unfilled' : 'mancato';
    }

    if (!row.btTrade && row.liveTrade) {
      const effectiveOutcome = (draftOutcome || row.liveTrade.outcome) as OutcomeType;
      return effectiveOutcome === 'UNFILLED' ? 'unfilled' : 'fuori_piano';
    }

    return row.discrepancyKind;
  };

  const handleEditKeyDown = (
    e: KeyboardEvent<HTMLInputElement | HTMLSelectElement>,
    row: PeriodComparisonRow,
  ) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      void handleSaveRow(row);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      cancelEditing();
    }
  };

  const { allRows, discrepancyRows, counts, feedVarianceNetR, periodBtNetR, periodLiveNetR } = useMemo(() => {
    const matchesPeriod = (dateStr: string) => {
      if (!selectedPeriod) return false;
      if (pnlMode === 'monthly') return dateStr.slice(0, 7) === selectedPeriod;
      if (pnlMode === 'weekly') return getWeekMondayIso(dateStr) === selectedPeriod;
      return dateStr === selectedPeriod;
    };

    if (!selectedPeriod) {
      return {
        allRows: [] as PeriodComparisonRow[],
        discrepancyRows: [] as PeriodComparisonRow[],
        counts: {
          mancato: 0,
          fuoriPiano: 0,
          esitoDiverso: 0,
          humanError: 0,
          feedVariance: 0,
          allineato: 0,
        },
        feedVarianceNetR: 0,
        periodBtNetR: 0,
        periodLiveNetR: 0,
      };
    }

    const effectiveStartByAsset = new Map<string, string>();
    if (liveStartDateByAsset) {
      liveStartDateByAsset.forEach((d, a) => {
        if (a && /^\d{4}-\d{2}-\d{2}$/.test(d)) {
          effectiveStartByAsset.set(normAsset(a), d);
        }
      });
    }
    liveTrades.forEach((tr) => {
      const a = normAsset(tr.asset);
      if (!a || !/^\d{4}-\d{2}-\d{2}$/.test(tr.date)) return;
      const prev = effectiveStartByAsset.get(a);
      if (!prev || tr.date < prev) {
        effectiveStartByAsset.set(a, tr.date);
      }
    });

    const periodBt = backtestTrades
      .filter((tr) => {
        if (!matchesPeriod(tr.date)) return false;
        if (forceCutoffDate) {
          return /^\d{4}-\d{2}-\d{2}$/.test(tr.date) && tr.date >= forceCutoffDate;
        }
        if (effectiveStartByAsset.size === 0) return false;
        const assetStart = effectiveStartByAsset.get(normAsset(tr.asset));
        if (!assetStart) return false;
        return !/^\d{4}-\d{2}-\d{2}$/.test(tr.date) || tr.date >= assetStart;
      })
      .sort((a, b) => a.date.localeCompare(b.date) || (a.entryTime ?? '').localeCompare(b.entryTime ?? ''));
    const periodLive = liveTrades
      .filter((tr) => matchesPeriod(tr.date))
      .sort((a, b) => a.date.localeCompare(b.date) || (a.entryTime ?? '').localeCompare(b.entryTime ?? ''));
    const periodMissed = missedTrades.filter((tr) => matchesPeriod(tr.date));

    const matchedBtIds = new Set<string>();
    const matchedLiveIds = new Set<string>();
    const rows: PeriodComparisonRow[] = [];

    const pairList: Array<{ bt: TradeRecord; live: TradeRecord }> = [];

    // Pass 1: Exact Date + Asset + Setup + Direction
    periodBt.forEach((bt) => {
      let bestLive: TradeRecord | null = null;
      let bestDist = Infinity;
      for (const live of periodLive) {
        if (matchedLiveIds.has(live.id)) continue;
        if (
          live.date === bt.date &&
          normAsset(live.asset) === normAsset(bt.asset) &&
          normSetup(live.setup) === normSetup(bt.setup) &&
          normBias(live.bias) === normBias(bt.bias)
        ) {
          const dist = timeDistanceMinutes(bt, live);
          if (dist < bestDist) {
            bestDist = dist;
            bestLive = live;
          }
        }
      }
      if (bestLive) {
        matchedBtIds.add(bt.id);
        matchedLiveIds.add(bestLive.id);
        pairList.push({ bt, live: bestLive });
      }
    });

    // Pass 2: Same Date + Asset + Setup (or missing setup), catching wrong direction
    periodBt.forEach((bt) => {
      if (matchedBtIds.has(bt.id)) return;
      let bestLive: TradeRecord | null = null;
      let bestDist = Infinity;
      const btSetup = normSetup(bt.setup);
      for (const live of periodLive) {
        if (matchedLiveIds.has(live.id)) continue;
        const liveSetup = normSetup(live.setup);
        const setupMatch = btSetup === liveSetup || !btSetup || !liveSetup;
        if (
          live.date === bt.date &&
          normAsset(live.asset) === normAsset(bt.asset) &&
          setupMatch
        ) {
          const dist = timeDistanceMinutes(bt, live);
          if (dist < bestDist) {
            bestDist = dist;
            bestLive = live;
          }
        }
      }
      if (bestLive) {
        matchedBtIds.add(bt.id);
        matchedLiveIds.add(bestLive.id);
        pairList.push({ bt, live: bestLive });
      }
    });

    // Build rows for matched pairs
    pairList.forEach(({ bt, live }) => {
      const isExplicitError = isExplicitHumanErrorTrade(live);
      const isFeedVariance =
        !isExplicitError &&
        (isExecutionVarianceTrade(live) || isExecutionVarianceTrade(bt));
      const hasSkip =
        !isFeedVariance &&
        !isExplicitError &&
        (isConsciousSkipTrade(bt) || isConsciousSkipTrade(live));
      const outcomeDiffers = bt.outcome !== live.outcome;
      const biasDiffers = normBias(bt.bias) !== normBias(live.bias);
      const outperfDelta =
        !biasDiffers &&
        bt.outcome !== 'UNFILLED' &&
        bt.netR >= 0 &&
        (live.outcome === 'TP' || live.outcome === 'PARZIALE')
          ? roundTo(live.netR - bt.netR, 2)
          : 0;
      const isPositiveOutperformance =
        !hasSkip && !isFeedVariance && !isExplicitError && outperfDelta > 0;
      const isDiscrepancy =
        isExplicitError ||
        (!hasSkip &&
          !isFeedVariance &&
          !isPositiveOutperformance &&
          (outcomeDiffers || biasDiffers));

      const discrepancyKind: DiscrepancyKind = isFeedVariance
        ? 'feed_variance'
        : isExplicitError
          ? 'human_error'
          : hasSkip
            ? 'skip_consapevole'
            : isPositiveOutperformance
              ? 'outperformance'
              : isDiscrepancy
                ? 'esito_diverso'
                : 'allineato';

      const noteParts = [live.notes?.trim(), bt.notes?.trim()].filter(
        (v, idx, arr): v is string => Boolean(v) && arr.indexOf(v) === idx,
      );

      rows.push({
        rowKey: `pair_${bt.id}_${live.id}`,
        date: bt.date,
        entryTime: live.entryTime || bt.entryTime || '',
        asset: bt.asset || live.asset,
        setup: bt.setup || live.setup,
        btBias: bt.bias,
        liveBias: live.bias,
        btTrade: bt,
        liveTrade: live,
        discrepancyKind,
        outperformanceDeltaR: isPositiveOutperformance ? outperfDelta : null,
        isDiscrepancy,
        notes: noteParts.join(' · '),
        btUrl: safeTradingViewUrl(bt.tradingViewUrl),
        liveUrl: safeTradingViewUrl(live.tradingViewUrl),
      });
    });

    // Build rows for unmatched Backtest trades (missed in Journal Reale)
    const linkedMissedIds = new Set<string>();
    periodBt.forEach((bt) => {
      if (matchedBtIds.has(bt.id)) return;

      const btSetup = normSetup(bt.setup);
      const matchingMissed = periodMissed.find((m) => {
        if (linkedMissedIds.has(m.id)) return false;
        if (m.date !== bt.date || normAsset(m.asset) !== normAsset(bt.asset)) return false;
        const mSetup = normSetup(m.setup);
        return !btSetup || !mSetup || btSetup === mSetup;
      });
      if (matchingMissed) linkedMissedIds.add(matchingMissed.id);

      const isExplicitError = matchingMissed ? isExplicitHumanErrorTrade(matchingMissed) : false;
      const isFeedVariance =
        !isExplicitError &&
        (isExecutionVarianceTrade(bt) ||
          (matchingMissed ? isExecutionVarianceTrade(matchingMissed) : false));
      const isConscious =
        !isFeedVariance &&
        !isExplicitError &&
        (isConsciousSkipTrade(bt) ||
          (matchingMissed ? isConsciousSkipTrade(matchingMissed) : false));
      const isBtUnfilled = bt.outcome === 'UNFILLED';

      const discrepancyKind: DiscrepancyKind = isFeedVariance
        ? 'feed_variance'
        : isExplicitError
          ? 'human_error'
          : isConscious
            ? 'skip_consapevole'
            : isBtUnfilled
              ? 'unfilled'
              : 'mancato';

      const noteText =
        bt.notes?.trim() ||
        matchingMissed?.notes?.trim() ||
        matchingMissed?.missedReason?.trim() ||
        '';

      rows.push({
        rowKey: `bt_${bt.id}`,
        date: bt.date,
        entryTime: bt.entryTime || '',
        asset: bt.asset,
        setup: bt.setup,
        btBias: bt.bias,
        liveBias: null,
        btTrade: bt,
        liveTrade: null,
        missedTrade: matchingMissed ?? null,
        discrepancyKind,
        isDiscrepancy: isExplicitError || (!isConscious && !isFeedVariance && !isBtUnfilled),
        notes: noteText,
        btUrl: safeTradingViewUrl(bt.tradingViewUrl) ?? safeTradingViewUrl(matchingMissed?.tradingViewUrl),
        liveUrl: null,
      });
    });

    // Build rows for unmatched Journal Reale trades (extra unplanned trades)
    periodLive.forEach((live) => {
      if (matchedLiveIds.has(live.id)) return;

      const isExplicitError = isExplicitHumanErrorTrade(live);
      const isFeedVariance = !isExplicitError && isExecutionVarianceTrade(live);
      const isConscious = !isFeedVariance && !isExplicitError && isConsciousSkipTrade(live);
      const isUnfilled = live.outcome === 'UNFILLED';

      const discrepancyKind: DiscrepancyKind = isFeedVariance
        ? 'feed_variance'
        : isExplicitError
          ? 'human_error'
          : isConscious
            ? 'skip_consapevole'
            : isUnfilled
              ? 'unfilled'
              : 'fuori_piano';

      rows.push({
        rowKey: `live_${live.id}`,
        date: live.date,
        entryTime: live.entryTime || '',
        asset: live.asset,
        setup: live.setup,
        btBias: null,
        liveBias: live.bias,
        btTrade: null,
        liveTrade: live,
        discrepancyKind,
        isDiscrepancy: isExplicitError || (!isConscious && !isFeedVariance && !isUnfilled),
        notes: live.notes?.trim() || '',
        btUrl: null,
        liveUrl: safeTradingViewUrl(live.tradingViewUrl),
      });
    });

    rows.sort((a, b) => {
      if (a.date !== b.date) return b.date.localeCompare(a.date);
      if (a.entryTime !== b.entryTime) return b.entryTime.localeCompare(a.entryTime);
      return a.asset.localeCompare(b.asset);
    });

    const discRows = rows.filter((r) => r.isDiscrepancy);
    const feedVarianceRows = rows.filter((r) => r.discrepancyKind === 'feed_variance');
    const feedVarR = feedVarianceRows.reduce(
      (acc, r) => acc + (r.liveTrade && Number.isFinite(r.liveTrade.netR) ? r.liveTrade.netR : 0),
      0,
    );
    const btSum = periodBt.reduce((acc, tr) => acc + (Number.isFinite(tr.netR) ? tr.netR : 0), 0);
    const liveSum = periodLive
      .filter((tr) => !isPausaLavoroTrade(tr))
      .reduce((acc, tr) => acc + (Number.isFinite(tr.netR) ? tr.netR : 0), 0);

    return {
      allRows: rows,
      discrepancyRows: discRows,
      counts: {
        mancato: discRows.filter((r) => r.discrepancyKind === 'mancato').length,
        fuoriPiano: discRows.filter((r) => r.discrepancyKind === 'fuori_piano').length,
        esitoDiverso: discRows.filter((r) => r.discrepancyKind === 'esito_diverso').length,
        humanError: discRows.filter((r) => r.discrepancyKind === 'human_error').length,
        feedVariance: feedVarianceRows.length,
        allineato: rows.filter(
          (r) =>
            r.discrepancyKind === 'allineato' ||
            r.discrepancyKind === 'outperformance',
        ).length,
      },
      feedVarianceNetR: roundTo(feedVarR, 2),
      periodBtNetR: Math.round(btSum * 100) / 100,
      periodLiveNetR: Math.round(liveSum * 100) / 100,
    };
  }, [selectedPeriod, pnlMode, forceCutoffDate, liveStartDateByAsset, backtestTrades, liveTrades, missedTrades]);

  const displayedRows = filterMode === 'discrepancies' ? discrepancyRows : allRows;
  const periodDeltaR = Math.round((periodLiveNetR - periodBtNetR) * 100) / 100;

  const renderBadgeByKind = (kind: DiscrepancyKind, outperformanceDeltaR?: number | null) => {
    switch (kind) {
      case 'mancato':
        return (
          <span className="inline-flex items-center rounded border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-amber-300 whitespace-nowrap">
            {lang === 'en' ? 'Missed' : 'Mancato'}
          </span>
        );
      case 'fuori_piano':
        return (
          <span className="inline-flex items-center rounded border border-violet-500/40 bg-violet-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-violet-300 whitespace-nowrap">
            {lang === 'en' ? 'Extra Trade' : 'Fuori Piano'}
          </span>
        );
      case 'esito_diverso':
        return (
          <span className="inline-flex items-center rounded border border-rose-500/40 bg-rose-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-rose-300 whitespace-nowrap">
            {lang === 'en' ? 'Outcome Diff' : 'Esito Diverso'}
          </span>
        );
      case 'human_error':
        return (
          <span className="inline-flex items-center rounded border border-rose-500/45 bg-rose-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-rose-300 whitespace-nowrap">
            Human Error
          </span>
        );
      case 'outperformance':
        return (
          <span className="inline-flex items-center rounded border border-emerald-500/45 bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-300 whitespace-nowrap">
            {lang === 'en' ? 'Outperformance' : 'Sovraperformance'}
            {typeof outperformanceDeltaR === 'number' && outperformanceDeltaR > 0
              ? ` +${outperformanceDeltaR.toFixed(2)} R`
              : ''}
          </span>
        );
      case 'feed_variance':
        return (
          <span className="inline-flex items-center rounded border border-cyan-500/40 bg-cyan-500/10 px-2 py-0.5 font-mono text-[10px] font-medium text-cyan-300 whitespace-nowrap">
            Broker Tick / Spread Variance
          </span>
        );
      case 'skip_consapevole':
        return (
          <span className="inline-flex items-center rounded border border-sky-500/35 bg-sky-500/10 px-2 py-0.5 font-mono text-[10px] font-medium text-sky-300 whitespace-nowrap">
            {lang === 'en' ? 'Conscious Skip' : 'Skip Consapevole'}
          </span>
        );
      case 'unfilled':
        return (
          <span className="inline-flex items-center rounded border border-[#263042] bg-[#0B0E14] px-2 py-0.5 font-mono text-[10px] text-slate-400 whitespace-nowrap">
            Unfilled
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center rounded border border-emerald-500/35 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] font-medium text-emerald-300 whitespace-nowrap">
            {lang === 'en' ? 'Aligned' : 'Allineato'}
          </span>
        );
    }
  };

  return (
    <section
      aria-label="Dettaglio & Scostamento Periodo"
      className="rounded-lg border border-[#1E2634] bg-[#121721] p-5 shadow-sm"
    >
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#1E2634] pb-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h3 className="text-sm font-semibold text-slate-100">
              {lang === 'en'
                ? 'Period Detail & Execution Discrepancies'
                : 'Dettaglio & Scostamento Periodo'}
            </h3>
            {periodLabel ? (
              <span className="rounded border border-sky-500/40 bg-sky-500/15 px-2 py-0.5 font-mono text-[11px] font-semibold text-sky-300">
                {periodLabel}
              </span>
            ) : null}
          </div>
          <p className="mt-1 text-xs text-slate-400">
            {selectedPeriod
              ? lang === 'en'
                ? 'Click any bar on the PnL Distribution chart above to inspect discrepancies for that period.'
                : 'Clicca su qualsiasi barra del grafico Distribuzione PnL (R) sopra per ispezionare gli scostamenti del periodo.'
              : lang === 'en'
                ? 'No period selected.'
                : 'Nessun periodo disponibile nella selezione corrente.'}
          </p>
        </div>

        {/* Toggle Filter: Solo Scostamenti vs Tutti i Trade del Periodo */}
        <div
          role="group"
          aria-label="Filtro dettaglio periodo"
          className="inline-flex items-center gap-1 rounded-md border border-[#1E2634] bg-[#0B0E14] p-0.5 text-[11px] font-medium"
        >
          <button
            type="button"
            onClick={() => setFilterMode('discrepancies')}
            className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 transition-colors whitespace-nowrap ${
              filterMode === 'discrepancies'
                ? 'bg-sky-600 text-white'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            <Filter className="h-3 w-3" />
            <span>
              {lang === 'en' ? 'Discrepancies Only' : 'Solo Scostamenti'} ({discrepancyRows.length})
            </span>
          </button>
          <button
            type="button"
            onClick={() => setFilterMode('all')}
            className={`rounded px-2.5 py-1 transition-colors whitespace-nowrap ${
              filterMode === 'all'
                ? 'bg-sky-600 text-white'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            {lang === 'en' ? 'All Period Trades' : 'Tutti i Trade del Periodo'} ({allRows.length})
          </button>
        </div>
      </div>

      {/* Compact Period Metrics Summary Strip */}
      {selectedPeriod ? (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-md border border-[#1E2634] bg-[#0B0E14]/80 px-4 py-2.5 font-mono text-xs tabular-nums">
          <div className="flex flex-wrap items-center gap-4">
            <span className="text-slate-400">
              Backtest:{' '}
              <span className={periodBtNetR >= 0 ? 'font-semibold text-emerald-400' : 'font-semibold text-rose-400'}>
                {formatR(periodBtNetR)}
              </span>
            </span>
            <span className="text-slate-400">
              Journal Reale:{' '}
              <span className={periodLiveNetR >= 0 ? 'font-semibold text-[#60A5FA]' : 'font-semibold text-rose-400'}>
                {formatR(periodLiveNetR)}
              </span>
            </span>
            <span className="inline-flex items-center gap-1.5 text-slate-400">
              <span>
                {lang === 'en' ? 'Gap:' : lang === 'es' ? 'Diferencia:' : 'Scostamento:'}{' '}
                <span className={periodDeltaR >= 0 ? 'font-semibold text-emerald-400' : 'font-semibold text-amber-400'}>
                  {formatR(periodDeltaR)}
                </span>
              </span>
              <InfoTooltip
                align="center"
                text={
                  lang === 'en'
                    ? 'Period Gap = Real Journal Net R − Backtest Net R (excluding PAUSA LAVORO and conscious CONSAPEVOLE skips).'
                    : lang === 'es'
                      ? 'Diferencia = Journal Reale Net R − Backtest Net R (excluyendo PAUSA LAVORO y skips CONSAPEVOLE).'
                      : 'Scostamento = Journal Reale Net R − Backtest Net R (esclusi PAUSA LAVORO e skip CONSAPEVOLE).'
                }
              />
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-400">
            <span>
              Mancati: <span className="font-semibold text-amber-300">{counts.mancato}</span>
            </span>
            <span>
              Fuori Piano: <span className="font-semibold text-violet-300">{counts.fuoriPiano}</span>
            </span>
            <span>
              Esito Diverso: <span className="font-semibold text-rose-300">{counts.esitoDiverso}</span>
            </span>
            <span>
              Human Error: <span className="font-semibold text-rose-300">{counts.humanError}</span>
            </span>
            <span>
              Tick/Spread Var:{' '}
              <span className="font-semibold text-cyan-300">
                {counts.feedVariance} ({formatR(feedVarianceNetR)})
              </span>
            </span>
            <span>
              Allineati: <span className="font-semibold text-emerald-300">{counts.allineato}</span>
            </span>
          </div>
        </div>
      ) : null}

      {saveError ? (
        <div
          role="alert"
          className="mt-3 rounded-md border border-rose-500/40 bg-rose-500/10 px-3.5 py-2 text-xs text-rose-200"
        >
          {saveError}
        </div>
      ) : null}

      {/* Comparison Table */}
      {!selectedPeriod ? (
        <div className="mt-4 flex h-28 items-center justify-center rounded-md border border-dashed border-[#263042] bg-[#0B0E14]/70 text-xs text-slate-400">
          {lang === 'en'
            ? 'No trades available for period comparison.'
            : 'Nessun trade disponibile per il confronto del periodo.'}
        </div>
      ) : displayedRows.length === 0 ? (
        <div className="mt-4 flex h-28 items-center justify-center rounded-md border border-dashed border-emerald-500/30 bg-emerald-500/[0.04] px-4 text-center text-xs text-emerald-300">
          {filterMode === 'discrepancies'
            ? lang === 'en'
              ? '100% aligned in this period — no unexplained missed trades, extra trades, or outcome discrepancies.'
              : 'Esecuzione 100% allineata nel periodo selezionato: nessuno scostamento rilevato tra Backtest e Journal Reale (esclusi skip CONSAPEVOLE).'
            : lang === 'en'
              ? 'No trades recorded in this period.'
              : 'Nessun trade registrato nel periodo selezionato.'}
        </div>
      ) : (
        <div className="mt-4 overflow-x-auto rounded-md border border-[#1E2634] bg-[#0B0E14]/60">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#1E2634] bg-[#0B0E14] text-slate-400">
                <th className="px-3.5 py-2.5 whitespace-nowrap">Data</th>
                <th className="px-3.5 py-2.5 whitespace-nowrap">Asset</th>
                <th className="px-3.5 py-2.5 whitespace-nowrap">Setup</th>
                <th className="px-3.5 py-2.5 whitespace-nowrap">Direzione</th>
                <th className="px-3.5 py-2.5 whitespace-nowrap">Esito Backtest (R)</th>
                <th className="px-3.5 py-2.5 whitespace-nowrap">Esito Journal Reale (R)</th>
                <th className="px-3.5 py-2.5 whitespace-nowrap">Scostamento</th>
                <th className="min-w-[180px] px-3.5 py-2.5">Note</th>
                <th className="px-3.5 py-2.5 text-center whitespace-nowrap">Grafico</th>
                {onSaveTrade ? (
                  <th className="px-3.5 py-2.5 text-right whitespace-nowrap">Azioni</th>
                ) : null}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E2634]">
              {displayedRows.map((row) => {
                const isEditing = editingRowKey === row.rowKey;
                const isSaving = savingRowKey === row.rowKey;

                const sameDirection =
                  row.btBias && row.liveBias
                    ? normBias(row.btBias) === normBias(row.liveBias)
                    : true;
                const displayBias = row.btBias ?? row.liveBias ?? '—';
                const dirColor =
                  displayBias === 'LONG'
                    ? 'text-emerald-400'
                    : displayBias === 'SHORT'
                      ? 'text-rose-400'
                      : 'text-slate-300';

                const primaryUrl = row.liveUrl || row.btUrl;
                const hasDistinctSecondUrl = Boolean(row.liveUrl && row.btUrl && row.liveUrl !== row.btUrl);
                const badgeKind = isEditing
                  ? computePreviewDiscrepancyKind(row)
                  : row.discrepancyKind;

                return (
                  <tr
                    key={row.rowKey}
                    className={`transition-colors ${
                      isEditing ? 'bg-sky-500/[0.06]' : 'hover:bg-[#171E2B]'
                    }`}
                  >
                    <td className="px-3.5 py-2.5 font-mono text-slate-200 tabular-nums whitespace-nowrap">
                      <span>{formatDisplayDate(row.date)}</span>
                      {row.entryTime ? (
                        <span className="ml-1.5 text-[10px] text-slate-500">
                          {row.entryTime}
                        </span>
                      ) : null}
                    </td>
                    <td className="px-3.5 py-2.5 font-mono font-semibold text-slate-100 whitespace-nowrap">
                      {row.asset}
                    </td>
                    <td className="px-3.5 py-2.5 font-medium text-sky-300 whitespace-nowrap">
                      {row.setup}
                    </td>

                    {/* Direzione */}
                    <td className="px-3.5 py-2.5 font-mono font-semibold whitespace-nowrap">
                      {isEditing ? (
                        <select
                          aria-label="Direzione"
                          value={draftBias}
                          onChange={(e) => setDraftBias(e.target.value as BiasType)}
                          onKeyDown={(e) => handleEditKeyDown(e, row)}
                          className="rounded border border-[#263042] bg-[#0B0E14] px-2 py-1 font-mono text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
                        >
                          <option value="LONG">LONG</option>
                          <option value="SHORT">SHORT</option>
                        </select>
                      ) : sameDirection ? (
                        <span className={dirColor}>{displayBias}</span>
                      ) : (
                        <span className="text-rose-300">
                          BT {row.btBias} → Reale {row.liveBias}
                        </span>
                      )}
                    </td>

                    {/* Esito Backtest (R) */}
                    <td className="px-3.5 py-2.5 whitespace-nowrap">
                      {formatOutcomeBadge(row.btTrade)}
                    </td>

                    {/* Esito Journal Reale (R) */}
                    <td className="px-3.5 py-2.5 whitespace-nowrap">
                      {isEditing ? (
                        <div className="flex flex-col items-start gap-1">
                          <div className="inline-flex items-center gap-1.5">
                            <select
                              aria-label="Esito Journal Reale"
                              value={draftOutcome}
                              onChange={(e) =>
                                handleOutcomeDraftChange(
                                  e.target.value as OutcomeType | '',
                                  row,
                                )
                              }
                              onKeyDown={(e) => handleEditKeyDown(e, row)}
                              className="rounded border border-[#263042] bg-[#0B0E14] px-2 py-1 font-mono text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
                            >
                              {row.liveTrade === null ? (
                                <option value="">— Non eseguito —</option>
                              ) : null}
                              <option value="TP">TP</option>
                              <option value="PARZIALE">PARZIALE</option>
                              <option value="STOP LOSS">STOP LOSS</option>
                              <option value="BE">BE</option>
                              <option value="UNFILLED">UNFILLED</option>
                            </select>
                            {draftOutcome !== '' ? (
                              <input
                                type="number"
                                step="0.01"
                                aria-label="R netto Journal Reale"
                                value={
                                  draftOutcome === 'BE' || draftOutcome === 'UNFILLED'
                                    ? '0'
                                    : draftNetR
                                }
                                disabled={
                                  draftOutcome === 'BE' || draftOutcome === 'UNFILLED'
                                }
                                onChange={(e) => setDraftNetR(e.target.value)}
                                onKeyDown={(e) => handleEditKeyDown(e, row)}
                                className="w-16 rounded border border-[#263042] bg-[#0B0E14] px-1.5 py-1 text-right font-mono text-xs text-slate-100 tabular-nums focus:border-sky-500 focus:outline-none disabled:opacity-50"
                              />
                            ) : null}
                          </div>
                          {draftOutcome !== '' || row.liveTrade !== null || row.missedTrade !== null ? (
                            <select
                              aria-label="Classificazione Deviazione"
                              value={draftClassification}
                              onChange={(e) =>
                                setDraftClassification(
                                  e.target.value as ExecutionClassification,
                                )
                              }
                              onKeyDown={(e) => handleEditKeyDown(e, row)}
                              className="rounded border border-[#263042] bg-[#0B0E14] px-2 py-1 text-[10px] font-medium text-slate-200 focus:border-sky-500 focus:outline-none"
                            >
                              <option value="aligned">None / Exact Match</option>
                              <option value="feed_variance">Broker Tick / Spread Variance</option>
                              <option value="error">Human Error</option>
                              {draftClassification === 'outperformance' ? (
                                <option value="outperformance">Outperformance (+R)</option>
                              ) : null}
                            </select>
                          ) : null}
                        </div>
                      ) : (
                        formatOutcomeBadge(row.liveTrade)
                      )}
                    </td>

                    {/* Scostamento */}
                    <td className="px-3.5 py-2.5 whitespace-nowrap">
                      {renderBadgeByKind(
                        badgeKind,
                        isEditing && badgeKind === 'outperformance' && row.btTrade
                          ? roundTo(Number(draftNetR) - row.btTrade.netR, 2)
                          : row.outperformanceDeltaR,
                      )}
                    </td>

                    {/* Note */}
                    <td
                      className="max-w-[260px] px-3.5 py-2.5 text-slate-300"
                      title={isEditing ? draftNotes : row.notes || ''}
                    >
                      {isEditing ? (
                        <input
                          type="text"
                          aria-label="Note"
                          value={draftNotes}
                          placeholder="Note o CONSAPEVOLE..."
                          onChange={(e) => setDraftNotes(e.target.value)}
                          onKeyDown={(e) => handleEditKeyDown(e, row)}
                          className="w-full min-w-[160px] rounded border border-[#263042] bg-[#0B0E14] px-2 py-1 text-xs text-slate-100 placeholder:text-slate-600 focus:border-sky-500 focus:outline-none"
                        />
                      ) : (
                        <span className="block truncate">{row.notes || '—'}</span>
                      )}
                    </td>

                    {/* Grafico */}
                    <td className="px-3.5 py-2.5 text-center whitespace-nowrap">
                      {isEditing ? (
                        <input
                          type="url"
                          aria-label="Link Grafico TradingView"
                          value={draftUrl}
                          placeholder="https://www.tradingview.com/..."
                          onChange={(e) => setDraftUrl(e.target.value)}
                          onKeyDown={(e) => handleEditKeyDown(e, row)}
                          className="w-40 rounded border border-[#263042] bg-[#0B0E14] px-2 py-1 font-mono text-[11px] text-slate-100 placeholder:text-slate-600 focus:border-sky-500 focus:outline-none"
                        />
                      ) : primaryUrl ? (
                        <div className="inline-flex items-center justify-center gap-2">
                          <a
                            href={primaryUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center justify-center text-sky-400 transition-colors hover:text-sky-300"
                            title={
                              hasDistinctSecondUrl
                                ? `Grafico Journal Reale: ${primaryUrl}`
                                : primaryUrl
                            }
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                          {hasDistinctSecondUrl && row.btUrl ? (
                            <a
                              href={row.btUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center justify-center text-emerald-400 transition-colors hover:text-emerald-300"
                              title={`Grafico Backtest: ${row.btUrl}`}
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                            </a>
                          ) : null}
                        </div>
                      ) : (
                        <span className="text-slate-600">—</span>
                      )}
                    </td>

                    {/* Azioni */}
                    {onSaveTrade ? (
                      <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                        {isEditing ? (
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              disabled={isSaving}
                              onClick={() => void handleSaveRow(row)}
                              className="inline-flex items-center gap-1 rounded border border-emerald-500/40 bg-emerald-500/15 px-2 py-1 text-[11px] font-semibold text-emerald-300 transition-colors hover:bg-emerald-500/25 disabled:opacity-50"
                              title="Salva modifiche"
                            >
                              <Check className="h-3 w-3" />
                              <span>{isSaving ? '...' : 'Salva'}</span>
                            </button>
                            <button
                              type="button"
                              disabled={isSaving}
                              onClick={cancelEditing}
                              className="inline-flex items-center rounded border border-[#263042] bg-[#0B0E14] p-1 text-slate-400 transition-colors hover:border-slate-500 hover:text-slate-200 disabled:opacity-50"
                              title="Annulla"
                              aria-label="Annulla modifica"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => startEditing(row)}
                            className="inline-flex items-center gap-1 rounded border border-[#263042] bg-[#0B0E14] px-2 py-1 text-[11px] font-medium text-sky-300 transition-colors hover:border-sky-500/50 hover:text-sky-200"
                            title="Modifica riga inline"
                          >
                            <Pencil className="h-3 w-3" />
                            <span>{lang === 'en' ? 'Edit' : 'Modifica'}</span>
                          </button>
                        )}
                      </td>
                    ) : null}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
});
