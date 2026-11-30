import { useState } from 'react';
import { ChevronDown, ChevronRight, X } from 'lucide-react';
import type { Language, TradeRecord } from '../types/trading';
import {
  formatDisplayDate,
  formatR,
  type LastKeyWeekInfo,
  type LastWeeksLastKeyResult,
  type WeekComparisonPair,
} from '../utils/calculations';

interface LastWeeksLastKeySectionProps {
  data: LastWeeksLastKeyResult;
  lang: Language;
}

function formatWeeksAgoLabel(weeksAgo: number, lang: Language): string {
  if (weeksAgo === 0) {
    return lang === 'en'
      ? 'This week (0w ago)'
      : lang === 'es'
        ? 'Esta semana (0 sem.)'
        : 'Settimana corrente (0 sett. fa)';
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
  if (outcome === 'STOP LOSS') return 'text-rose-400';
  if (outcome === 'UNFILLED') return 'text-slate-500';
  return 'text-amber-400';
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
      className={`group w-full rounded-lg border p-5 text-left transition-colors ${
        isExpanded
          ? 'border-sky-500/60 bg-[#141B27]'
          : 'border-[#1E2634] bg-[#121721] hover:border-sky-500/40 hover:bg-[#141B27]/80'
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
          <div className="flex items-center justify-between gap-3">
            <div className="text-xs text-slate-400">
              <span>Backtest</span>
              <span className="ml-1.5 text-[10px] text-slate-500">
                ({pair.backtest.tradeCount} {tradesWord})
              </span>
            </div>
            <span
              className={`text-sm font-bold ${
                pair.backtest.netR > 0
                  ? 'text-emerald-400'
                  : pair.backtest.netR < 0
                    ? 'text-rose-400'
                    : 'text-slate-300'
              }`}
            >
              {formatR(pair.backtest.netR)}
            </span>
          </div>

          <div className="flex items-center justify-between gap-3">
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

          <div className="flex items-center justify-between gap-3 border-t border-[#1E2634] pt-2.5">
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

          <div className="flex items-center justify-between pt-1 font-sans text-[11px] text-slate-500 transition-colors group-hover:text-sky-300">
            <span>{clickHint}</span>
            {isExpanded ? (
              <ChevronDown className="h-3.5 w-3.5 text-sky-400" />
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
  lang,
}: {
  title: string;
  accentClass: string;
  trades: TradeRecord[];
  totalR: number;
  lang: Language;
}) {
  return (
    <div className="overflow-hidden rounded-md border border-[#1E2634] bg-[#0B0E14]">
      <div className="flex items-center justify-between gap-2 border-b border-[#1E2634] px-3.5 py-2.5">
        <span className={`text-xs font-semibold ${accentClass}`}>
          {title} ({trades.length})
        </span>
        <span
          className={`font-mono text-xs font-bold tabular-nums ${
            totalR > 0
              ? 'text-emerald-400'
              : totalR < 0
                ? 'text-rose-400'
                : 'text-slate-300'
          }`}
        >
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
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E2634] font-mono tabular-nums">
              {trades.map((tr) => (
                <tr key={tr.id} className="hover:bg-[#121721]">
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
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function LastKeyRow({
  label,
  accentClass,
  info,
  hasData,
  lang,
}: {
  label: string;
  accentClass: string;
  info: LastKeyWeekInfo | null;
  hasData: boolean;
  lang: Language;
}) {
  return (
    <div className="rounded-md border border-[#1E2634] bg-[#0B0E14] px-3 py-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className={`text-[11px] font-semibold ${accentClass}`}>{label}</span>
        {info ? (
          <span className="font-mono text-[11px] font-semibold text-amber-300 tabular-nums">
            {formatWeeksAgoLabel(info.weeksAgo, lang)}
          </span>
        ) : null}
      </div>

      {info ? (
        <div className="mt-1 flex items-baseline justify-between gap-2 font-mono text-xs tabular-nums">
          <span className="text-slate-200">
            {formatDisplayDate(info.weekStart)} – {formatDisplayDate(info.weekEnd)}
          </span>
          <span className="font-bold text-rose-400">
            {formatR(info.totalWeekR)}
          </span>
        </div>
      ) : (
        <div className="mt-1 text-[11px] text-slate-500">
          {!hasData
            ? lang === 'en'
              ? 'No trades available'
              : 'Nessun dato disponibile'
            : lang === 'en'
              ? 'No week ≤ -3.0 R across all active assets'
              : lang === 'es'
                ? 'Sin semana ≤ -3.0 R en todos los activos'
                : 'Nessuna settimana ≤ -3.0 R su tutti gli asset'}
        </div>
      )}
    </div>
  );
}

export function LastWeeksLastKeySection({
  data,
  lang,
}: LastWeeksLastKeySectionProps) {
  const [expandedWeek, setExpandedWeek] = useState<'w1' | 'w2' | null>(null);

  const activePair =
    expandedWeek === 'w1' ? data.w1 : expandedWeek === 'w2' ? data.w2 : null;
  const activeTitle =
    expandedWeek === 'w1' ? 'Last Week (W-1)' : 'Previous Week (W-2)';

  return (
    <section aria-label="LAST WEEKS & LAST KEY" className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-bold tracking-tight text-slate-100">
          LAST WEEKS &amp; LAST KEY
        </h2>
        <span className="text-xs text-slate-400">
          {lang === 'en'
            ? 'Weekly Mon–Sun net R and most recent ≤ -3.0 R drawdown week across all active assets'
            : lang === 'es'
              ? 'Net R semanal Lun–Dom y última semana ≤ -3.0 R en todos los activos activos'
              : 'Net R settimanale Lun–Dom e ultima settimana ≤ -3.0 R su tutti gli asset attivi'}
        </span>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <WeekComparisonCard
          title="Last Week (W-1)"
          pair={data.w1}
          isExpanded={expandedWeek === 'w1'}
          onToggle={() =>
            setExpandedWeek((prev) => (prev === 'w1' ? null : 'w1'))
          }
          lang={lang}
        />
        <WeekComparisonCard
          title="Previous Week (W-2)"
          pair={data.w2}
          isExpanded={expandedWeek === 'w2'}
          onToggle={() =>
            setExpandedWeek((prev) => (prev === 'w2' ? null : 'w2'))
          }
          lang={lang}
        />

        <div className="rounded-lg border border-[#1E2634] bg-[#121721] p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#1E2634] pb-3">
            <h3 className="text-xs font-semibold text-slate-200">
              Last Key (Drawdown &lt;= -3.0 R)
            </h3>
            <span className="font-mono text-[10px] text-slate-500">
              {lang === 'en' ? 'All active assets' : 'Tutti gli asset attivi'}
            </span>
          </div>

          <div className="mt-3 space-y-2">
            <LastKeyRow
              label="Backtest"
              accentClass="text-emerald-400"
              info={data.lastKeyBacktest}
              hasData={data.btTrackedAssetsCount > 0}
              lang={lang}
            />
            <LastKeyRow
              label="Journal Reale"
              accentClass="text-sky-400"
              info={data.lastKeyLive}
              hasData={data.liveTrackedAssetsCount > 0}
              lang={lang}
            />
          </div>
        </div>
      </div>

      {/* Expandable Weekly Trades Breakdown */}
      {activePair ? (
        <div className="rounded-lg border border-sky-500/40 bg-[#121721] p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[#1E2634] pb-2.5">
            <div className="flex flex-wrap items-center gap-2.5 text-xs">
              <span className="font-semibold text-slate-100">{activeTitle}</span>
              <span className="font-mono text-slate-400 tabular-nums">
                {formatDisplayDate(activePair.weekStart)} –{' '}
                {formatDisplayDate(activePair.weekEnd)}
              </span>
            </div>

            <button
              type="button"
              onClick={() => setExpandedWeek(null)}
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
              accentClass="text-emerald-400"
              trades={activePair.backtest.trades}
              totalR={activePair.backtest.netR}
              lang={lang}
            />
            <TradeBreakdownColumn
              title="Real Journal Trades"
              accentClass="text-sky-400"
              trades={activePair.live.trades}
              totalR={activePair.live.netR}
              lang={lang}
            />
          </div>
        </div>
      ) : null}
    </section>
  );
}
