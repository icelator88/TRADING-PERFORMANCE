import type { Language } from '../types/trading';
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

function WeekComparisonCard({
  title,
  pair,
  lang,
}: {
  title: string;
  pair: WeekComparisonPair | null;
  lang: Language;
}) {
  const tradesWord = lang === 'en' ? 'trades' : 'trade';

  return (
    <div className="rounded-lg border border-[#1E2634] bg-[#121721] p-5">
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
        <WeekComparisonCard title="Last Week (W-1)" pair={data.w1} lang={lang} />
        <WeekComparisonCard title="Previous Week (W-2)" pair={data.w2} lang={lang} />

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
    </section>
  );
}
