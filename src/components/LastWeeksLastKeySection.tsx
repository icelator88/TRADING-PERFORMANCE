import { memo, useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, ExternalLink, LineChart, X } from 'lucide-react';
import type { Language, TradeRecord } from '../types/trading';
import {
  formatDisplayDate,
  formatR,
  type LastWeeksLastKeyResult,
  type PropKeyMethodResult,
  type WeekComparisonPair,
} from '../utils/calculations';
import { InfoTooltip } from './InfoTooltip';

interface LastWeeksLastKeySectionProps {
  data: LastWeeksLastKeyResult;
  lang: Language;
}

function formatWeeksAgoLabel(weeksAgo: number, lang: Language): string {
  if (weeksAgo === 0) {
    return lang === 'en'
      ? '0 weeks ago (W-2 & W-1)'
      : lang === 'es'
        ? '0 semanas (W-2 y W-1)'
        : '0 settimane fa (W-2 e W-1)';
  }
  if (weeksAgo === 1) {
    return lang === 'en'
      ? '1 week ago'
      : lang === 'es'
        ? 'Hace 1 semana'
        : '1 settimana fa';
  }
  return lang === 'en'
    ? `${weeksAgo} weeks ago`
    : lang === 'es'
      ? `Hace ${weeksAgo} semanas`
      : `${weeksAgo} settimane fa`;
}

function formatOutcomeShort(outcome: TradeRecord['outcome']): string {
  if (outcome === 'STOP LOSS') return 'SL';
  if (outcome === 'UNFILLED') return 'UF';
  return outcome;
}

function outcomeColorClass(outcome: TradeRecord['outcome']): string {
  if (outcome === 'TP') return 'text-emerald-400';
  if (outcome === 'PARZIALE') return 'text-cyan-300';
  if (outcome === 'STOP LOSS') return 'text-rose-400';
  if (outcome === 'UNFILLED') return 'text-slate-400';
  return 'text-amber-400';
}

function normAsset(asset: string | undefined): string {
  return (asset ?? '').trim().toUpperCase();
}

function parseMinutes(entryTime: string | undefined): number | null {
  const raw = (entryTime ?? '').trim();
  const match = raw.match(/(\d{1,2}):(\d{2})/);
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (!Number.isFinite(h) || !Number.isFinite(m) || h < 0 || h > 23 || m < 0 || m > 59) {
    return null;
  }
  return h * 60 + m;
}

type DiffReason = 'missing' | 'mismatch';

function computeWeekTradeDiffs(
  btTrades: TradeRecord[],
  liveTrades: TradeRecord[],
): {
  btDiffs: Map<string, DiffReason>;
  liveDiffs: Map<string, DiffReason>;
} {
  const btDiffs = new Map<string, DiffReason>();
  const liveDiffs = new Map<string, DiffReason>();
  const matchedBtIds = new Set<string>();
  const matchedLiveIds = new Set<string>();
  const pairs: Array<{ bt: TradeRecord; live: TradeRecord }> = [];

  // Pass 1: Exact Date + Asset + EntryTime (minutes)
  btTrades.forEach((bt) => {
    const btMin = parseMinutes(bt.entryTime);
    if (btMin === null) return;
    const btAsset = normAsset(bt.asset);
    let bestLive: TradeRecord | null = null;
    let bestScore = Infinity;

    for (const live of liveTrades) {
      if (matchedLiveIds.has(live.id)) continue;
      if (live.date !== bt.date || normAsset(live.asset) !== btAsset) continue;
      const liveMin = parseMinutes(live.entryTime);
      if (liveMin === null || liveMin !== btMin) continue;

      const outcomePenalty = live.outcome === bt.outcome ? 0 : 1;
      const rPenalty = Math.abs((live.netR ?? 0) - (bt.netR ?? 0));
      const score = outcomePenalty * 1000 + rPenalty;
      if (score < bestScore) {
        bestScore = score;
        bestLive = live;
      }
    }

    if (bestLive) {
      matchedBtIds.add(bt.id);
      matchedLiveIds.add(bestLive.id);
      pairs.push({ bt, live: bestLive });
    }
  });

  // Pass 2: Same Date + Asset (within 60 min if both have time, or if either lacks entryTime)
  btTrades.forEach((bt) => {
    if (matchedBtIds.has(bt.id)) return;
    const btMin = parseMinutes(bt.entryTime);
    const btAsset = normAsset(bt.asset);
    let bestLive: TradeRecord | null = null;
    let bestDist = Infinity;

    for (const live of liveTrades) {
      if (matchedLiveIds.has(live.id)) continue;
      if (live.date !== bt.date || normAsset(live.asset) !== btAsset) continue;
      const liveMin = parseMinutes(live.entryTime);
      const dist =
        btMin !== null && liveMin !== null ? Math.abs(btMin - liveMin) : 0;
      if (btMin !== null && liveMin !== null && dist > 60) continue;

      if (dist < bestDist) {
        bestDist = dist;
        bestLive = live;
      }
    }

    if (bestLive) {
      matchedBtIds.add(bt.id);
      matchedLiveIds.add(bestLive.id);
      pairs.push({ bt, live: bestLive });
    }
  });

  pairs.forEach(({ bt, live }) => {
    const btR = Number.isFinite(bt.netR) ? bt.netR : 0;
    const liveR = Number.isFinite(live.netR) ? live.netR : 0;
    const differs = bt.outcome !== live.outcome || Math.abs(btR - liveR) > 0.001;
    if (differs) {
      btDiffs.set(bt.id, 'mismatch');
      liveDiffs.set(live.id, 'mismatch');
    }
  });

  btTrades.forEach((bt) => {
    if (!matchedBtIds.has(bt.id)) {
      btDiffs.set(bt.id, 'missing');
    }
  });

  liveTrades.forEach((live) => {
    if (!matchedLiveIds.has(live.id)) {
      liveDiffs.set(live.id, 'missing');
    }
  });

  return { btDiffs, liveDiffs };
}

function getSafeChartTarget(trade: TradeRecord): {
  href: string | null;
  imageSrc: string | null;
  isSaved: boolean;
} {
  const raw = (trade.tradingViewUrl ?? '').trim();
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(raw)) {
    return { href: null, imageSrc: raw, isSaved: true };
  }
  if (/^https?:\/\//i.test(raw)) {
    return { href: raw, imageSrc: null, isSaved: true };
  }
  const symbol = trade.asset.trim().toUpperCase().replace(/\//g, '').replace(/\s+/g, '');
  return {
    href: `https://www.tradingview.com/chart/?symbol=FX:${encodeURIComponent(symbol)}`,
    imageSrc: null,
    isSaved: false,
  };
}

function WeekComparisonCard({
  title,
  pair,
  isExpanded,
  onToggle,
  lang,
}: {
  title: string;
  pair: WeekComparisonPair | null;
  isExpanded: boolean;
  onToggle: () => void;
  lang: Language;
}) {
  const tradesWord = lang === 'en' ? 'trades' : 'trade';
  const clickHint =
    lang === 'en'
      ? isExpanded
        ? 'Hide trades'
        : 'Click to view trades'
      : lang === 'es'
        ? isExpanded
          ? 'Ocultar trades'
          : 'Clic para ver trades'
        : isExpanded
          ? 'Nascondi trade'
          : 'Click to view trades';

  return (
    <button
      type="button"
      aria-expanded={isExpanded}
      onClick={onToggle}
      className={`group w-full rounded-lg border p-5 text-left shadow-sm transition-colors ${
        isExpanded
          ? 'border-amber-500/60 bg-[#141B27]'
          : 'border-[#1E2634] bg-[#121721] hover:border-amber-500/40 hover:bg-[#141B27]/80'
      }`}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#1E2634] pb-3">
        <h3 className="text-xs font-semibold text-slate-200">{title}</h3>
        <span className="font-mono text-[11px] text-slate-400 tabular-nums">
          {pair
            ? `${formatDisplayDate(pair.weekStart)} – ${formatDisplayDate(pair.weekEnd)}`
            : '—'}
        </span>
      </div>

      {!pair ? (
        <div className="py-5 text-xs text-slate-500">—</div>
      ) : (
        <div className="mt-3.5 space-y-2.5 font-mono tabular-nums">
          <div className="flex items-center justify-between gap-3 rounded-md border border-amber-500/40 bg-amber-500/10 px-2.5 py-2">
            <div className="flex items-center gap-2 text-xs">
              <span className="rounded border border-amber-500/50 bg-amber-500/15 px-1.5 py-0.5 font-sans text-[11px] font-bold text-amber-400">
                Backtest
              </span>
              <span className="text-[10px] text-amber-300/80">
                ({pair.backtest.tradeCount} {tradesWord})
              </span>
            </div>
            <span className="text-sm font-bold text-amber-400">
              {formatR(pair.backtest.netR)}
            </span>
          </div>

          <div className="flex items-center justify-between gap-3 px-1">
            <div className="text-xs text-slate-400">
              <span>Journal Reale</span>
              <span className="ml-1.5 text-[10px] text-slate-500">
                ({pair.live.tradeCount} {tradesWord})
              </span>
            </div>
            <span
              className={`text-sm font-bold ${
                pair.live.netR > 0
                  ? 'text-sky-400'
                  : pair.live.netR < 0
                    ? 'text-rose-400'
                    : 'text-slate-300'
              }`}
            >
              {formatR(pair.live.netR)}
            </span>
          </div>

          <div className="flex items-center justify-between gap-3 border-t border-[#1E2634] px-1 pt-2.5">
            <span className="font-sans text-xs font-medium text-slate-400">
              {lang === 'en'
                ? 'Difference (Real - BT)'
                : lang === 'es'
                  ? 'Diferencia (Real - BT)'
                  : 'Differenza (Reale - BT)'}
            </span>
            <span
              className={`text-sm font-bold ${
                pair.deltaR > 0
                  ? 'text-emerald-400'
                  : pair.deltaR < 0
                    ? 'text-amber-400'
                    : 'text-slate-300'
              }`}
            >
              {formatR(pair.deltaR)}
            </span>
          </div>

          <div className="flex items-center justify-between px-1 pt-1 font-sans text-[11px] text-slate-500 transition-colors group-hover:text-amber-300">
            <span>{clickHint}</span>
            {isExpanded ? (
              <ChevronDown className="h-3.5 w-3.5 text-amber-400" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5" />
            )}
          </div>
        </div>
      )}
    </button>
  );
}

function TradeBreakdownColumn({
  title,
  accentClass,
  trades,
  totalR,
  diffMap,
  forceAmberTotal,
  onPreviewImage,
  lang,
}: {
  title: string;
  accentClass: string;
  trades: TradeRecord[];
  totalR: number;
  diffMap: Map<string, DiffReason>;
  forceAmberTotal?: boolean;
  onPreviewImage: (src: string, label: string) => void;
  lang: Language;
}) {
  const totalColor = forceAmberTotal
    ? 'text-amber-400'
    : totalR > 0
      ? 'text-emerald-400'
      : totalR < 0
        ? 'text-rose-400'
        : 'text-slate-300';

  return (
    <div className="overflow-hidden rounded-md border border-[#1E2634] bg-[#0B0E14]">
      <div className="flex items-center justify-between gap-2 border-b border-[#1E2634] px-3.5 py-2.5">
        <span className={`text-xs font-semibold ${accentClass}`}>
          {title} ({trades.length})
        </span>
        <span className={`font-mono text-xs font-bold tabular-nums ${totalColor}`}>
          {formatR(totalR)}
        </span>
      </div>

      {trades.length === 0 ? (
        <div className="px-3.5 py-5 text-center text-xs text-slate-500">
          {lang === 'en'
            ? 'No trades recorded for this week.'
            : lang === 'es'
              ? 'Sin operaciones registradas en esta semana.'
              : 'Nessun trade registrato in questa settimana.'}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-[11px]">
            <thead>
              <tr className="border-b border-[#1E2634] text-slate-500">
                <th className="px-3 py-2 font-medium whitespace-nowrap">
                  {lang === 'en' ? 'Date / Time' : 'Data / Ora'}
                </th>
                <th className="px-3 py-2 font-medium whitespace-nowrap">Asset</th>
                <th className="px-3 py-2 font-medium whitespace-nowrap">
                  {lang === 'en' ? 'Direction' : 'Dir.'}
                </th>
                <th className="px-3 py-2 font-medium whitespace-nowrap">
                  {lang === 'en' ? 'Outcome' : 'Esito'}
                </th>
                <th className="px-3 py-2 text-right font-medium whitespace-nowrap">
                  Net R
                </th>
                <th className="px-2.5 py-2 text-center font-medium whitespace-nowrap">
                  {lang === 'en' ? 'Chart' : 'Grafico'}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E2634] font-mono tabular-nums">
              {trades.map((tr) => {
                const diffReason = diffMap.get(tr.id);
                const isDiff = Boolean(diffReason);
                const diffTooltip =
                  diffReason === 'missing'
                    ? lang === 'en'
                      ? 'Missing from the other journal'
                      : lang === 'es'
                        ? 'Falta en el otro diario'
                        : 'Mancante nell’altro elenco'
                    : diffReason === 'mismatch'
                      ? lang === 'en'
                        ? 'Outcome or Net R differs between Backtest and Real Journal'
                        : lang === 'es'
                          ? 'El resultado o Net R difiere entre Backtest y Real'
                          : 'Esito o Net R diverso tra Backtest e Journal Reale'
                      : undefined;
                const chartTarget = getSafeChartTarget(tr);
                const chartTitle = chartTarget.isSaved
                  ? lang === 'en'
                    ? 'Open saved chart'
                    : 'Apri grafico salvato'
                  : `TradingView: FX:${tr.asset.trim().toUpperCase().replace(/\//g, '')}`;

                return (
                  <tr
                    key={tr.id}
                    title={diffTooltip}
                    className={
                      isDiff
                        ? 'border-l-2 border-amber-400 bg-amber-500/10 hover:bg-amber-500/15'
                        : 'hover:bg-[#121721]'
                    }
                  >
                    <td className="px-3 py-2 text-slate-300 whitespace-nowrap">
                      <span>{formatDisplayDate(tr.date)}</span>
                      {tr.entryTime ? (
                        <span className="ml-1.5 text-[10px] text-slate-500">
                          {tr.entryTime}
                        </span>
                      ) : null}
                    </td>
                    <td className="px-3 py-2 font-semibold text-slate-100 whitespace-nowrap">
                      {tr.asset}
                    </td>
                    <td
                      className={`px-3 py-2 font-semibold whitespace-nowrap ${
                        tr.bias === 'LONG' ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {tr.bias}
                    </td>
                    <td
                      className={`px-3 py-2 font-semibold whitespace-nowrap ${outcomeColorClass(
                        tr.outcome,
                      )}`}
                    >
                      {formatOutcomeShort(tr.outcome)}
                    </td>
                    <td
                      className={`px-3 py-2 text-right font-semibold whitespace-nowrap ${
                        tr.netR > 0
                          ? 'text-emerald-400'
                          : tr.netR < 0
                            ? 'text-rose-400'
                            : 'text-slate-300'
                      }`}
                    >
                      {formatR(tr.netR)}
                    </td>
                    <td className="px-2.5 py-1.5 text-center whitespace-nowrap">
                      {chartTarget.imageSrc ? (
                        <button
                          type="button"
                          onClick={() =>
                            onPreviewImage(
                              chartTarget.imageSrc!,
                              `${tr.asset} · ${formatDisplayDate(tr.date)}${
                                tr.entryTime ? ` ${tr.entryTime}` : ''
                              }`,
                            )
                          }
                          title={chartTitle}
                          aria-label={chartTitle}
                          className="inline-flex h-6 w-6 items-center justify-center rounded border border-amber-500/40 bg-amber-500/10 text-amber-400 transition-colors hover:border-amber-400 hover:text-amber-300"
                        >
                          <LineChart className="h-3.5 w-3.5" />
                        </button>
                      ) : (
                        <a
                          href={chartTarget.href ?? '#'}
                          target="_blank"
                          rel="noopener noreferrer"
                          title={chartTitle}
                          aria-label={chartTitle}
                          className={`inline-flex h-6 w-6 items-center justify-center rounded border transition-colors ${
                            chartTarget.isSaved
                              ? 'border-amber-500/40 bg-amber-500/10 text-amber-400 hover:border-amber-400 hover:text-amber-300'
                              : 'border-[#263042] bg-[#121721] text-slate-400 hover:border-sky-500/50 hover:text-sky-300'
                          }`}
                        >
                          {chartTarget.isSaved ? (
                            <ExternalLink className="h-3.5 w-3.5" />
                          ) : (
                            <LineChart className="h-3.5 w-3.5" />
                          )}
                        </a>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function PropKeyMethodCard({
  propKey,
  lang,
}: {
  propKey: PropKeyMethodResult;
  lang: Language;
}) {
  const isActive = propKey.status === 'ACTIVE';
  const streak = propKey.latestTwoWeekStreak;
  const latestAsset = propKey.latestAssetTrigger;

  return (
    <div className="flex flex-col justify-between rounded-lg border border-[#1E2634] bg-[#121721] p-5 shadow-sm transition-colors hover:border-[#263042]">
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1E2634] pb-3">
          <div className="flex items-center gap-1.5">
            <h3 className="text-xs font-semibold text-slate-200">
              Prop Key Method
            </h3>
            <InfoTooltip
              align="right"
              text={
                lang === 'en'
                  ? 'Turns ACTIVE when ALL Backtest assets (Titolari + Panchina) close strictly below -3.0 R across 2 consecutive Mon–Fri weeks. Also tracks individual per-asset triggers and W+1..W+4 follow-through.'
                  : lang === 'es'
                    ? 'Se activa (ACTIVE) cuando TODOS los activos Backtest cierran estrictamente < -3.0 R en 2 semanas Lun–Vie consecutivas.'
                    : 'Diventa ACTIVE quando TUTTI gli asset Backtest (Titolari + Panchina) chiudono strettamente < -3.0 R in 2 settimane Lun–Ven consecutive. Traccia anche i trigger per singolo asset e il follow-through W+1..W+4.'
              }
            />
          </div>
          <span
            className={`rounded border px-2 py-0.5 font-mono text-[11px] font-bold tracking-wide ${
              isActive
                ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-400'
                : 'border-[#263042] bg-[#0B0E14] text-slate-300'
            }`}
          >
            {isActive ? 'ACTIVE' : 'WAITING'}
          </span>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <span className="rounded border border-amber-500/40 bg-amber-500/10 px-1.5 py-0.5 font-semibold text-amber-400">
            Backtest Only · {propKey.btTrackedAssetsCount} asset
          </span>
          <span className="text-slate-400">
            {lang === 'en'
              ? '2 consecutive wks < -3.0 R'
              : lang === 'es'
                ? '2 sem. consecutivas < -3.0 R'
                : '2 sett. consecutive < -3.0 R'}
          </span>
        </div>

        <div className="mt-3 space-y-2.5 rounded-md border border-[#1E2634] bg-[#0B0E14] p-3">
          {streak ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-slate-400">
                  {lang === 'en'
                    ? 'Latest All-Asset Streak'
                    : lang === 'es'
                      ? 'Última Racha Global'
                      : 'Ultima Serie Tutti gli Asset'}
                </span>
                <span className="font-mono text-[11px] font-semibold text-amber-400 tabular-nums">
                  {formatWeeksAgoLabel(streak.weeksAgo, lang)}
                </span>
              </div>

              <div className="flex items-baseline justify-between gap-2 font-mono tabular-nums">
                <span className="text-xs font-semibold text-slate-100">
                  {formatDisplayDate(streak.startDate)} –{' '}
                  {formatDisplayDate(streak.endDate)}
                </span>
                <span className="text-sm font-bold text-rose-400">
                  {formatR(streak.totalR)}
                </span>
              </div>

              {streak.followThroughR !== null ? (
                <div className="flex items-center justify-between gap-2 border-t border-[#1E2634] pt-1.5 font-mono text-[10px] tabular-nums">
                  <span className="text-slate-400">
                    Follow-through (W+1..W+{streak.followThroughWeeksObserved}):
                  </span>
                  <span
                    className={
                      streak.followThroughR > 0
                        ? 'font-semibold text-emerald-400'
                        : streak.followThroughR < 0
                          ? 'font-semibold text-rose-400'
                          : 'text-slate-300'
                    }
                  >
                    {formatR(streak.followThroughR)}
                  </span>
                </div>
              ) : null}
            </div>
          ) : (
            <div className="text-[11px] text-slate-500">
              {propKey.btTrackedAssetsCount === 0
                ? lang === 'en'
                  ? 'No Backtest trades available.'
                  : 'Nessun dato Backtest disponibile.'
                : lang === 'en'
                  ? 'No 2 consecutive weeks < -3.0 R across all Backtest assets simultaneously.'
                  : lang === 'es'
                    ? 'Sin 2 semanas consecutivas < -3.0 R en todos los activos Backtest.'
                    : 'Nessuna serie simultanea di 2 settimane < -3.0 R su tutti gli asset.'}
            </div>
          )}

          {latestAsset ? (
            <div className="border-t border-[#1E2634] pt-2 font-mono text-[10px] tabular-nums">
              <div className="flex items-center justify-between gap-2">
                <span className="font-sans text-slate-400">
                  {lang === 'en'
                    ? `Per-asset triggers (${propKey.perAssetTriggerCount}):`
                    : `Trigger per asset (${propKey.perAssetTriggerCount}):`}
                </span>
                <span className="font-semibold text-amber-300">
                  {latestAsset.asset} ({formatR(latestAsset.combinedR)})
                </span>
              </div>
              <div className="mt-0.5 flex items-center justify-between gap-2 text-slate-500">
                <span>
                  {formatDisplayDate(latestAsset.week1Start)}–
                  {formatDisplayDate(latestAsset.week2End)}
                </span>
                {latestAsset.followThroughR !== null ? (
                  <span
                    className={
                      latestAsset.followThroughR > 0
                        ? 'text-emerald-400'
                        : latestAsset.followThroughR < 0
                          ? 'text-rose-400'
                          : 'text-slate-300'
                    }
                  >
                    4W: {formatR(latestAsset.followThroughR)}
                  </span>
                ) : (
                  <span>4W: —</span>
                )}
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export const LastWeeksLastKeySection = memo(function LastWeeksLastKeySection({
  data,
  lang,
}: LastWeeksLastKeySectionProps) {
  const [weekOffset, setWeekOffset] = useState(0);
  const [expandedWeekOffset, setExpandedWeekOffset] = useState<number | null>(null);
  const [previewImage, setPreviewImage] = useState<{
    src: string;
    label: string;
  } | null>(null);

  useEffect(() => {
    if (!previewImage) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPreviewImage(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [previewImage]);

  const orderedWeeklyCards = useMemo(() => {
    const offsets = [2 + weekOffset, 1 + weekOffset, weekOffset];
    const items = offsets.map((offset, idx) => {
      const fallbackPair =
        offset === 0
          ? data.currentWeek
          : offset === 1
            ? data.w1
            : offset === 2
              ? data.w2
              : null;
      const pair = data.weeksByOffset[offset] ?? fallbackPair;
      const title =
        weekOffset === 0
          ? offset === 2
            ? 'Previous Week (W-2)'
            : offset === 1
              ? 'Last Week (W-1)'
              : 'Current Week'
          : `W-${offset}`;
      return {
        offset,
        fallbackOrder: idx,
        title,
        pair,
      };
    });

    return items.sort((a, b) => {
      if (a.pair?.weekStart && b.pair?.weekStart) {
        const cmp = a.pair.weekStart.localeCompare(b.pair.weekStart);
        if (cmp !== 0) return cmp;
      }
      return a.fallbackOrder - b.fallbackOrder;
    });
  }, [data.weeksByOffset, data.w2, data.w1, data.currentWeek, weekOffset]);

  const activeCard =
    expandedWeekOffset !== null
      ? orderedWeeklyCards.find((card) => card.offset === expandedWeekOffset) ?? null
      : null;
  const activePair = activeCard?.pair ?? null;
  const activeTitle = activeCard?.title ?? '';

  const weekDiffs = useMemo(() => {
    if (!activePair) {
      return {
        btDiffs: new Map<string, DiffReason>(),
        liveDiffs: new Map<string, DiffReason>(),
      };
    }
    return computeWeekTradeDiffs(
      activePair.backtest.trades,
      activePair.live.trades,
    );
  }, [activePair]);

  return (
    <section aria-label="LAST WEEKS & PROP KEY METHOD" className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-bold tracking-tight text-slate-100">
            LAST WEEKS &amp; PROP KEY METHOD
          </h2>
          <InfoTooltip
            align="left"
            text={
              lang === 'en'
                ? 'Compares Mon–Fri Net R between Backtest and Real Journal (excluding PAUSA LAVORO). Difference = Real Net R − Backtest Net R.'
                : lang === 'es'
                  ? 'Compara el Net R Lun–Vie entre Backtest y Journal Reale (sin PAUSA LAVORO). Diferencia = Real Net R − Backtest Net R.'
                  : 'Confronta il Net R Lun–Ven tra Backtest e Journal Reale (esclusa PAUSA LAVORO). Differenza = Reale Net R − Backtest Net R.'
            }
          />
          <div
            role="group"
            aria-label={
              lang === 'en'
                ? 'Shift visible weeks'
                : lang === 'es'
                  ? 'Desplazar semanas visibles'
                  : 'Scorri settimane visibili'
            }
            className="inline-flex items-center gap-0.5 rounded-md border border-[#1E2634] bg-[#0B0E14] p-0.5"
          >
            <button
              type="button"
              disabled={weekOffset >= 3}
              onClick={() => setWeekOffset((prev) => Math.min(3, prev + 1))}
              aria-label={
                lang === 'en'
                  ? 'Previous week'
                  : lang === 'es'
                    ? 'Semana anterior'
                    : 'Settimana precedente'
              }
              title={
                lang === 'en'
                  ? 'Previous week'
                  : lang === 'es'
                    ? 'Semana anterior'
                    : 'Settimana precedente'
              }
              className="inline-flex h-6 w-6 items-center justify-center rounded text-slate-300 transition-colors hover:bg-[#141B27] hover:text-amber-300 disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:bg-transparent disabled:hover:text-slate-300"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              disabled={weekOffset <= 0}
              onClick={() => setWeekOffset((prev) => Math.max(0, prev - 1))}
              aria-label={
                lang === 'en'
                  ? 'Next week'
                  : lang === 'es'
                    ? 'Semana siguiente'
                    : 'Settimana successiva'
              }
              title={
                lang === 'en'
                  ? 'Next week'
                  : lang === 'es'
                    ? 'Semana siguiente'
                    : 'Settimana successiva'
              }
              className="inline-flex h-6 w-6 items-center justify-center rounded text-slate-300 transition-colors hover:bg-[#141B27] hover:text-amber-300 disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:bg-transparent disabled:hover:text-slate-300"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
        <span className="text-xs text-slate-400">
          {lang === 'en'
            ? 'Weekly Mon–Fri net R (Backtest reference) and 2-week drawdown trigger'
            : lang === 'es'
              ? 'Net R semanal Lun–Vie (referencia Backtest) y trigger de 2 semanas'
              : 'Net R settimanale Lun–Ven (riferimento Backtest) e trigger 2 settimane'}
        </span>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {orderedWeeklyCards.map((card) => (
          <WeekComparisonCard
            key={`week_offset_${card.offset}`}
            title={card.title}
            pair={card.pair}
            isExpanded={expandedWeekOffset === card.offset}
            onToggle={() =>
              setExpandedWeekOffset((prev) =>
                prev === card.offset ? null : card.offset,
              )
            }
            lang={lang}
          />
        ))}
        <PropKeyMethodCard propKey={data.propKeyMethod} lang={lang} />
      </div>

      {/* Expandable Weekly Trades Breakdown */}
      {activePair ? (
        <div className="rounded-lg border border-amber-500/40 bg-[#121721] p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[#1E2634] pb-2.5">
            <div className="flex flex-wrap items-center gap-2.5 text-xs">
              <span className="font-semibold text-slate-100">{activeTitle}</span>
              <span className="font-mono text-slate-400 tabular-nums">
                {formatDisplayDate(activePair.weekStart)} –{' '}
                {formatDisplayDate(activePair.weekEnd)}
              </span>
              {(weekDiffs.btDiffs.size > 0 || weekDiffs.liveDiffs.size > 0) && (
                <span className="inline-flex items-center gap-1.5 rounded border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-300">
                  <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
                  {lang === 'en'
                    ? 'Highlighted: missed or differing outcome / R'
                    : lang === 'es'
                      ? 'Resaltado: faltante o distinto resultado / R'
                      : 'Evidenziati: mancati o con esito / R diverso'}
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={() => setExpandedWeekOffset(null)}
              aria-label="Close weekly breakdown"
              className="inline-flex items-center gap-1 rounded border border-[#263042] bg-[#0B0E14] px-2 py-1 text-[11px] font-medium text-slate-300 transition-colors hover:border-slate-500 hover:text-white"
            >
              <X className="h-3 w-3" />
              <span>{lang === 'en' ? 'Close' : 'Chiudi'}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <TradeBreakdownColumn
              title="Backtest Trades"
              accentClass="text-amber-400"
              trades={activePair.backtest.trades}
              totalR={activePair.backtest.netR}
              diffMap={weekDiffs.btDiffs}
              forceAmberTotal
              onPreviewImage={(src, label) => setPreviewImage({ src, label })}
              lang={lang}
            />
            <TradeBreakdownColumn
              title="Real Journal Trades"
              accentClass="text-sky-400"
              trades={activePair.live.trades}
              totalR={activePair.live.netR}
              diffMap={weekDiffs.liveDiffs}
              onPreviewImage={(src, label) => setPreviewImage({ src, label })}
              lang={lang}
            />
          </div>
        </div>
      ) : null}

      {previewImage ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          onClick={() => setPreviewImage(null)}
        >
          <div
            className="max-h-[90vh] max-w-4xl overflow-hidden rounded-lg border border-[#263042] bg-[#121721]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-4 border-b border-[#1E2634] px-4 py-2.5">
              <span className="font-mono text-xs font-semibold text-slate-200">
                {previewImage.label}
              </span>
              <button
                type="button"
                aria-label={lang === 'en' ? 'Close chart preview' : 'Chiudi anteprima grafico'}
                onClick={() => setPreviewImage(null)}
                className="rounded border border-[#263042] bg-[#0B0E14] p-1 text-slate-400 transition-colors hover:border-slate-500 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="max-h-[80vh] overflow-auto bg-[#0B0E14] p-2">
              <img
                src={previewImage.src}
                alt={previewImage.label}
                className="max-h-[75vh] w-auto rounded object-contain"
              />
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
});
