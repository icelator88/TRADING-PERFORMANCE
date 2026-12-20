import * as XLSXModule from 'xlsx';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  type AccountId,
  ARCHIVED_ACCOUNT_ID,
  DEFAULT_ACCOUNT_CUTOFF_TIMESTAMP,
  DEFAULT_ACTIVE_ACCOUNT_ID,
  type ExecutionClassification,
  type MappingField,
  MISSED_REASONS,
  normalizeExecutionClassification,
  normalizeExistingAccountId,
  type OutcomeType,
  parseExplicitAccountId,
  type ParsedSheetData,
  resolveAccountIdByCutoffTimestamp,
  type TradeCategory,
  type TradeRecord,
} from '../types/trading';
import {
  isConsciousSkipTrade,
  isExecutionVarianceTrade,
} from './aiDisciplineCoach';
import {
  generateTradeId,
  isProgressiveRColumnKey,
  normalizeOutcome,
  normalizeSetupName,
  roundTo,
  runRowCalculationEngine,
  sortTradesChronologically,
} from './calculations';

if (typeof pdfWorkerUrl === 'string') {
  pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
}

declare global {
  interface Window {
    XLSX?: typeof XLSXModule;
  }
}

function getXlsxLib(): typeof XLSXModule {
  if (typeof window !== 'undefined' && window.XLSX) {
    return window.XLSX;
  }
  return XLSXModule;
}

export const STACKED_BLOCK_SETUPS = [
  'S1',
  'SSA',
  'MUT',
  'SBIL DOMINANCE REALE',
  'SBIL INTRADOMINANCE',
] as const;

const KNOWN_SHEET_ALIASES = new Set<string>([
  's1',
  'ssa',
  's6',
  's66',
  'mut',
  'mutation',
  'mutazione',
  'sbil dominance reale',
  'sbil. dominance reale',
  'sbilanciamento dominance reale',
  'real dominance imbalance',
  'swell 2000',
  'swell2000',
  'sewell 2000',
  'sewell2000',
  'russell 2000',
  'russell2000',
  'svel domin',
  'sbil intradominance',
  'sbil. intradominance',
  'sbilanciamento intradominance',
  'sbil. dominance intras. 1candela',
  'sbil dominance intras 1candela',
  'sbil. dominance intras. 1 candela',
  'sbil dominance intras. 1 candela',
  'intra-asian imbalance',
  'seriale bill',
  'seriale è bill',
  'seriale e bill',
  'serialebill',
  'intra dominance',
  'intradominance',
]);

const STRICT_HEADERS = [
  'DATA',
  'GIORNO',
  'SESSIONE',
  'ORARIO',
  'BIAS',
  'OVERNIGHT',
  'NOTE',
  'ESITO',
  'R',
  'RR MAX',
  'R PROGRESSIVI',
  'LINK',
] as const;

export function matchKnownSheetStrategy(sheetName: string): string | null {
  const normalizedSpace = sheetName.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!normalizedSpace) return null;
  if (
    KNOWN_SHEET_ALIASES.has(normalizedSpace) ||
    normalizedSpace.includes('mutazion') ||
    normalizedSpace.includes('dominance reale') ||
    normalizedSpace.includes('intradominance') ||
    normalizedSpace.includes('intras') ||
    normalizedSpace.includes('1candela') ||
    normalizedSpace.includes('1 candela')
  ) {
    return normalizeSetupName(normalizedSpace);
  }
  return null;
}

export function deriveAssetFromFilename(filename: string): string {
  const stem = filename.replace(/\.[^/.]+$/, '').trim();
  const base = stem.toUpperCase();

  if (base.includes('CHF') && (base.includes('JPY') || base.includes('GP'))) {
    return 'CHF/JPY';
  }
  if (base.includes('US30') || base.includes('DOW') || base.includes('DJ30')) return 'US30';
  if (base.includes('NAS100') || base.includes('NASDAQ') || base.includes('NDX')) return 'NASDAQ';
  if (base.includes('SPX') || base.includes('US500')) return 'SPX500';
  if (base.includes('DAX') || base.includes('DE40') || base.includes('GER40')) return 'DAX';
  if (base.includes('UK100') || base.includes('FTSE')) return 'UK100';
  if (base.includes('XAU') || base.includes('GOLD')) return 'XAU/USD';
  if (base.includes('XAG') || base.includes('SILVER')) return 'XAG/USD';
  if (base.includes('BTC') || base.includes('BITCOIN')) return 'BTC/USD';
  if (base.includes('ETH') || base.includes('ETHEREUM')) return 'ETH/USD';
  if (base.includes('SOL')) return 'SOL/USD';

  const compact = base.replace(/[^A-Z]/g, '');
  const pairMatch = /(EUR|GBP|USD|CHF|JPY|AUD|NZD|CAD)(EUR|GBP|USD|CHF|JPY|AUD|NZD|CAD)/.exec(
    compact,
  );
  if (pairMatch && pairMatch[1] !== pairMatch[2]) {
    return `${pairMatch[1]}/${pairMatch[2]}`;
  }

  const cleanedStem = base
    .replace(/[_\-]+/g, ' ')
    .replace(/\b(BACKTEST|JOURNAL|REALE|TRADES|EXPORT|BACKUP|DATA|FOGLIO)\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (cleanedStem && cleanedStem.length <= 16) {
    return cleanedStem;
  }

  return 'CHF/JPY';
}

function readFileAsArrayBuffer(file: File): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (reader.result instanceof ArrayBuffer) {
        resolve(reader.result);
      } else {
        reject(new Error('Impossibile leggere il contenuto binario del file.'));
      }
    };
    reader.onerror = () => {
      reject(
        new Error(
          reader.error?.message || 'Errore di lettura del file dal dispositivo.',
        ),
      );
    };
    reader.readAsArrayBuffer(file);
  });
}

function readFileAsText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      resolve(typeof reader.result === 'string' ? reader.result : '');
    };
    reader.onerror = () => {
      reject(
        new Error(
          reader.error?.message || 'Errore di lettura del file CSV dal dispositivo.',
        ),
      );
    };
    reader.readAsText(file);
  });
}

/**
 * Parses row[8] (R), row[9] (RR MAX), row[10] (R PROGRESSIVI) safely:
 * handles Excel numbers, strings with commas ("+4,00"), spaces, or NaN/empty -> null.
 */
export function parseNumericRCell(raw: unknown): number | null {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? raw : null;
  }
  const s = String(raw ?? '').trim();
  if (!s) return null;

  const cleaned = s
    .replace(/\u2212/g, '-')
    .replace(/,/g, '.')
    .replace(/[^\d.+\-]/g, '');

  if (!cleaned || cleaned === '-' || cleaned === '+' || cleaned === '.') {
    return null;
  }

  const parsed = parseFloat(cleaned);
  return Number.isFinite(parsed) ? parsed : null;
}

function formatValidIsoDate(year: number, month: number, day: number): string {
  if (
    !Number.isInteger(year) ||
    !Number.isInteger(month) ||
    !Number.isInteger(day) ||
    year < 1900 ||
    year > 2200 ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31
  ) {
    return '';
  }
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() + 1 !== month ||
    dt.getUTCDate() !== day
  ) {
    return '';
  }
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * Converts Excel numeric serials (e.g. 45672), Date objects, ISO YYYY-MM-DD,
 * or Italian DD/MM/YYYY strictly to YYYY-MM-DD.
 * NEVER interprets ambiguous or non-Italian dates as MM/DD/YYYY; invalid dates return ''.
 */
export function normalizeImportDate(raw: unknown): string {
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    return formatValidIsoDate(
      raw.getFullYear(),
      raw.getMonth() + 1,
      raw.getDate(),
    );
  }

  const numericVal =
    typeof raw === 'number'
      ? raw
      : typeof raw === 'string' && /^\d{5}(\.\d+)?$/.test(raw.trim())
        ? Number(raw.trim())
        : NaN;

  if (Number.isFinite(numericVal) && numericVal > 20000 && numericVal < 90000) {
    // Small epsilon prevents IEEE-754 precision issues (e.g. 45671.99999998) from shifting back 1 day
    const utcDays = Math.floor(numericVal + 1e-6 - 25569);
    const dt = new Date(utcDays * 86400 * 1000);
    if (!Number.isNaN(dt.getTime())) {
      return formatValidIsoDate(
        dt.getUTCFullYear(),
        dt.getUTCMonth() + 1,
        dt.getUTCDate(),
      );
    }
    return '';
  }

  const s = String(raw ?? '')
    .replace(/\u00A0/g, ' ')
    .trim()
    .replace(/\s*([/\-.])\s*/g, '$1')
    .replace(/\s+/g, ' ');
  if (!s) return '';

  // ISO YYYY-MM-DD (or YYYY/MM/DD, YYYY.MM.DD) with optional trailing time
  const isoMatch = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:\s|$|T|,)/.exec(s);
  if (isoMatch) {
    return formatValidIsoDate(
      Number(isoMatch[1]),
      Number(isoMatch[2]),
      Number(isoMatch[3]),
    );
  }

  // Strictly Italian DD/MM/YYYY (supports 1- or 2-digit day/month, 2- or 4-digit year, optional trailing time).
  // Never swaps day and month to parse MM/DD/YYYY.
  const itMatch = /^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{2,4})(?:\s|$|T|,)/.exec(s);
  if (itMatch) {
    const day = Number(itMatch[1]);
    const month = Number(itMatch[2]);
    const year =
      itMatch[3].length === 2 ? Number(`20${itMatch[3]}`) : Number(itMatch[3]);
    return formatValidIsoDate(year, month, day);
  }

  return '';
}

function extractEmbeddedTime(raw: unknown): string {
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    const hh = String(raw.getHours()).padStart(2, '0');
    const mm = String(raw.getMinutes()).padStart(2, '0');
    return hh === '00' && mm === '00' ? '' : `${hh}:${mm}`;
  }

  const numericVal =
    typeof raw === 'number'
      ? raw
      : typeof raw === 'string' && /^\d{5}\.\d+$/.test(raw.trim())
        ? Number(raw.trim())
        : NaN;

  if (Number.isFinite(numericVal) && numericVal > 20000 && numericVal < 90000) {
    const shifted = numericVal + 1e-6;
    const frac = shifted - Math.floor(shifted);
    if (frac > 0.0001) {
      const totalMinutes = Math.round(frac * 24 * 60);
      const hh = String(Math.floor(totalMinutes / 60) % 24).padStart(2, '0');
      const mm = String(totalMinutes % 60).padStart(2, '0');
      return `${hh}:${mm}`;
    }
    return '';
  }

  const s = String(raw ?? '')
    .replace(/\u00A0/g, ' ')
    .trim();
  const timeInStr = /(?:T|,\s*|\s)(\d{1,2})\s*[:.h]\s*(\d{2})(?:[:.]\d{2})?\s*(AM|PM)?/i.exec(s);
  if (timeInStr) {
    let hh = Number(timeInStr[1]);
    const mm = Number(timeInStr[2]);
    const ampm = timeInStr[3]?.toUpperCase();
    if (ampm === 'PM' && hh < 12) hh += 12;
    if (ampm === 'AM' && hh === 12) hh = 0;
    if (hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59) {
      return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
    }
  }

  return '';
}

export function normalizeImportTime(raw: unknown): string {
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    const hh = String(raw.getHours()).padStart(2, '0');
    const mm = String(raw.getMinutes()).padStart(2, '0');
    return `${hh}:${mm}`;
  }

  if (typeof raw === 'string') {
    const s = raw.replace(/\u00A0/g, ' ').trim();
    if (!s) return '';

    const clockMatch =
      /^(\d{1,2})\s*[:.h]\s*(\d{2})(?:\s*[:.]\s*\d{2}(?:[.,]\d+)?)?\s*(AM|PM)?(?:\s.*)?$/i.exec(
        s,
      );
    if (clockMatch) {
      let hh = Number(clockMatch[1]);
      const mm = Number(clockMatch[2]);
      const ampm = clockMatch[3]?.toUpperCase();
      if (ampm === 'PM' && hh < 12) hh += 12;
      if (ampm === 'AM' && hh === 12) hh = 0;
      if (hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59) {
        return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
      }
    }

    const serialMatch = /^(?:0|\d{5})[.,]\d+$/.test(s)
      ? Number(s.replace(',', '.'))
      : NaN;
    if (Number.isFinite(serialMatch) && serialMatch >= 0) {
      const shifted = serialMatch + 1e-6;
      const frac = shifted >= 1 ? shifted - Math.floor(shifted) : shifted;
      const totalMinutes = Math.round(frac * 24 * 60);
      const hh = String(Math.floor(totalMinutes / 60) % 24).padStart(2, '0');
      const mm = String(totalMinutes % 60).padStart(2, '0');
      return `${hh}:${mm}`;
    }

    return extractEmbeddedTime(s);
  }

  if (typeof raw === 'number' && Number.isFinite(raw) && raw >= 0) {
    const shifted = raw + 1e-6;
    const frac = raw >= 1 ? shifted - Math.floor(shifted) : raw;
    if (raw >= 1 && frac < 0.0001) {
      return '';
    }
    const totalMinutes = Math.round(frac * 24 * 60);
    const hh = String(Math.floor(totalMinutes / 60) % 24).padStart(2, '0');
    const mm = String(totalMinutes % 60).padStart(2, '0');
    return `${hh}:${mm}`;
  }

  return '';
}

function formatExcelTimeCell(raw: unknown): string {
  return normalizeImportTime(raw);
}

export function normalizeOpenTimestamp(date: unknown, entryTime?: unknown): string {
  const normDate = normalizeImportDate(date);
  const embedded = extractEmbeddedTime(date);
  const normTime = normalizeImportTime(entryTime) || embedded || '00:00';
  const hhmm = /^\d{2}:\d{2}$/.test(normTime) ? normTime : '00:00';
  return `${normDate}T${hhmm}`;
}

export function normalizeAssetKey(raw: unknown): string {
  return String(raw ?? '')
    .replace(/\u00A0/g, ' ')
    .trim()
    .replace(/\s*\/\s*/g, '/')
    .replace(/\s+/g, ' ')
    .toUpperCase();
}

export function normalizeCanonicalNumberKey(raw: unknown, decimals = 2): string {
  let num: number | null = null;
  if (typeof raw === 'number') {
    num = Number.isFinite(raw) ? raw : 0;
  } else {
    num = parseNumericRCell(raw);
  }
  const rounded = roundTo(num ?? 0, decimals);
  const safe = Object.is(rounded, -0) || rounded === 0 ? 0 : rounded;
  return Number(safe.toFixed(decimals)).toString();
}

/**
 * Bulletproof deduplication key: `${asset}_${date}_${time}_${outcome}`
 * - asset: uppercase, trimmed, alphanumeric (e.g. "CHF/JPY" -> "CHFJPY")
 * - date: strict YYYY-MM-DD
 * - time: strict HH:mm (ignores seconds; falls back to embedded time or "00:00")
 * - outcome: uppercase, trimmed (TP, SL, BE, UF)
 */
export function getTradeKey(
  trade: Pick<TradeRecord, 'asset' | 'date' | 'entryTime' | 'outcome'>,
): string {
  const asset = String(trade.asset ?? '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');

  const parsedDate = normalizeImportDate(trade.date);
  const date = /^\d{4}-\d{2}-\d{2}$/.test(parsedDate)
    ? parsedDate
    : String(trade.date ?? '').trim();

  const embeddedTime = extractEmbeddedTime(trade.date);
  const normTime = normalizeImportTime(trade.entryTime) || embeddedTime;
  const time = /^\d{2}:\d{2}$/.test(normTime) ? normTime : '00:00';

  const normOutcome = normalizeOutcome(
    String(trade.outcome ?? '').replace(/\u00A0/g, ' ').trim(),
  );
  const outcome =
    normOutcome === 'STOP LOSS'
      ? 'SL'
      : normOutcome === 'UNFILLED'
        ? 'UF'
        : normOutcome;

  return `${asset}_${date}_${time}_${outcome}`;
}

export function buildGoogleSheetTradeSignature(
  trade: Pick<
    TradeRecord,
    'asset' | 'setup' | 'strategy' | 'date' | 'entryTime' | 'outcome'
  >,
): string {
  const asset = normalizeAssetKey(trade.asset);
  const sheetName = normalizeSetupName(
    String(trade.setup || trade.strategy || 'S1')
      .replace(/\u00A0/g, ' ')
      .trim()
      .replace(/\s+/g, ' '),
  )
    .trim()
    .toUpperCase();
  const date = normalizeImportDate(trade.date);
  const normTime = normalizeImportTime(trade.entryTime);
  const time = /^\d{2}:\d{2}$/.test(normTime) ? normTime : '00:00';
  const outcome = normalizeOutcome(
    String(trade.outcome ?? '').replace(/\u00A0/g, ' ').trim(),
  );

  return `${asset}_${sheetName}_${date}_${time}_${outcome}`;
}

export function buildAssetDateTimeOutcomeKey(
  trade: Pick<TradeRecord, 'asset' | 'date' | 'entryTime' | 'outcome'>,
): string {
  const symbol = normalizeAssetKey(trade.asset);
  const openTimestamp = normalizeOpenTimestamp(trade.date, trade.entryTime);
  const outcomeKey = normalizeOutcome(
    String(trade.outcome ?? '').replace(/\u00A0/g, ' ').trim(),
  );
  return `${symbol}|${openTimestamp}|${outcomeKey}`;
}

/**
 * Core composite duplicate signature matching:
 * Normalized Asset + Strategy + Date + Time + Direction + Outcome + #R
 * Ensures formatting variations ('08/01/2025' vs '8/1/2025', '4,00' vs '4.00' vs '4',
 * case differences, and extra whitespace) never create duplicates.
 */
export function buildTradeCoreDuplicateKey(
  trade: Pick<
    TradeRecord,
    'date' | 'entryTime' | 'asset' | 'setup' | 'strategy' | 'bias' | 'outcome' | 'netR'
  >,
): string {
  const openTimestamp = normalizeOpenTimestamp(trade.date, trade.entryTime);
  const symbol = normalizeAssetKey(trade.asset);
  const setupStrategy = normalizeSetupName(
    String(trade.setup || trade.strategy || 'S1')
      .replace(/\u00A0/g, ' ')
      .trim()
      .replace(/\s+/g, ' '),
  )
    .trim()
    .toUpperCase();
  const direction =
    String(trade.bias ?? '').replace(/\u00A0/g, ' ').trim().toUpperCase() === 'SHORT'
      ? 'SHORT'
      : 'LONG';
  const outcomeKey = normalizeOutcome(
    String(trade.outcome ?? '').replace(/\u00A0/g, ' ').trim(),
  );
  const netRKey = normalizeCanonicalNumberKey(trade.netR, 2);

  return `${symbol}|${setupStrategy}|${openTimestamp}|${direction}|${outcomeKey}|${netRKey}`;
}

export function buildTradeDuplicateKey(
  trade: Pick<
    TradeRecord,
    | 'date'
    | 'entryTime'
    | 'exitTime'
    | 'asset'
    | 'setup'
    | 'strategy'
    | 'bias'
    | 'outcome'
    | 'riskPct'
    | 'entryPrice'
    | 'slPrice'
    | 'tpPrice'
    | 'netR'
    | 'netReturnPct'
  >,
): string {
  const openTimestamp = normalizeOpenTimestamp(trade.date, trade.entryTime);
  const exitTimeKey = trade.exitTime ? normalizeImportTime(trade.exitTime) : 'NONE';
  const symbol = normalizeAssetKey(trade.asset);
  const setupStrategy = normalizeSetupName(
    String(trade.setup || trade.strategy || 'S1')
      .replace(/\u00A0/g, ' ')
      .trim()
      .replace(/\s+/g, ' '),
  )
    .trim()
    .toUpperCase();
  const direction =
    String(trade.bias ?? '').replace(/\u00A0/g, ' ').trim().toUpperCase() === 'SHORT'
      ? 'SHORT'
      : 'LONG';
  const outcomeKey = normalizeOutcome(
    String(trade.outcome ?? '').replace(/\u00A0/g, ' ').trim(),
  );

  const normalizePrice = (val: unknown): string => {
    const parsed = typeof val === 'number' ? val : parseNumericRCell(val);
    return parsed !== null && Number.isFinite(parsed) && parsed > 0
      ? String(Number(parsed.toFixed(6)))
      : 'NONE';
  };
  const entryKey = normalizePrice(trade.entryPrice);
  const slKey = normalizePrice(trade.slPrice);
  const tpKey = normalizePrice(trade.tpPrice);

  const netRParsed =
    typeof trade.netR === 'number' ? trade.netR : parseNumericRCell(trade.netR);
  const netRVal = netRParsed !== null && Number.isFinite(netRParsed) ? netRParsed : 0;

  const returnPctParsed =
    typeof trade.netReturnPct === 'number'
      ? trade.netReturnPct
      : parseNumericRCell(trade.netReturnPct);
  const returnPctVal =
    returnPctParsed !== null && Number.isFinite(returnPctParsed)
      ? returnPctParsed
      : netRVal * (Number.isFinite(trade.riskPct) ? trade.riskPct : 1);

  const netRKey = normalizeCanonicalNumberKey(netRVal, 2);
  const returnPctKey = normalizeCanonicalNumberKey(returnPctVal, 2);

  return `${openTimestamp}|${exitTimeKey}|${symbol}|${setupStrategy}|${direction}|${outcomeKey}|${netRKey}|${returnPctKey}|${entryKey}|${slKey}|${tpKey}`;
}

function extractTableAssetTag(id: string | undefined): string {
  if (!id) return '';
  const m = /_t(\d+)_a(\d+)_/.exec(id);
  if (m) return `t${m[1]}_a${m[2]}`;
  return '';
}

export interface UpsertImportedTradesResult {
  addedTrades: TradeRecord[];
  updatedTrades: TradeRecord[];
  unchangedCount: number;
}

export function buildTradeDateAssetKey(
  trade: Pick<TradeRecord, 'date' | 'asset'>,
): string {
  const parsedDate = normalizeImportDate(trade.date);
  const date = /^\d{4}-\d{2}-\d{2}$/.test(parsedDate)
    ? parsedDate
    : String(trade.date ?? '').trim();
  const asset = normalizeAssetKey(trade.asset);
  return `${date}|${asset}`;
}

function buildStableExtraColumnsMap(
  extra: Record<string, string> | undefined,
): Record<string, string> {
  if (!extra) return {};
  const out: Record<string, string> = {};
  Object.keys(extra)
    .sort()
    .forEach((k) => {
      if (isProgressiveRColumnKey(k)) return;
      const val = String(extra[k] ?? '').trim();
      if (val) out[k] = val;
    });
  return out;
}

function areOptionalNumbersEqual(
  a: number | null | undefined,
  b: number | null | undefined,
  eps = 0.001,
): boolean {
  const hasA = typeof a === 'number' && Number.isFinite(a);
  const hasB = typeof b === 'number' && Number.isFinite(b);
  if (!hasA && !hasB) return true;
  if (hasA !== hasB) return false;
  return Math.abs((a as number) - (b as number)) <= eps;
}

function areTradesEquivalentForUpsert(a: TradeRecord, b: TradeRecord): boolean {
  if (a.category !== b.category) return false;
  if ((a.category === 'live' || a.category === 'missed') && (a.accountId ?? '') !== (b.accountId ?? '')) {
    return false;
  }
  if (normalizeImportDate(a.date) !== normalizeImportDate(b.date)) return false;
  if ((a.day ?? '').trim() !== (b.day ?? '').trim()) return false;
  if ((a.session ?? '').trim() !== (b.session ?? '').trim()) return false;
  if (normalizeImportTime(a.entryTime) !== normalizeImportTime(b.entryTime)) return false;
  if (normalizeImportTime(a.exitTime) !== normalizeImportTime(b.exitTime)) return false;
  if (normalizeAssetKey(a.asset) !== normalizeAssetKey(b.asset)) return false;
  if (
    normalizeSetupName(a.setup || a.strategy) !==
    normalizeSetupName(b.setup || b.strategy)
  ) {
    return false;
  }
  if (a.bias !== b.bias) return false;
  if (a.outcome !== b.outcome) return false;
  if (!areOptionalNumbersEqual(a.riskPct, b.riskPct)) return false;
  if (!areOptionalNumbersEqual(a.netR, b.netR)) return false;
  if (!areOptionalNumbersEqual(a.netReturnPct, b.netReturnPct)) return false;
  if (!areOptionalNumbersEqual(a.rrMax, b.rrMax)) return false;
  if (!areOptionalNumbersEqual(a.targetRR, b.targetRR)) return false;
  if (!areOptionalNumbersEqual(a.outperformanceDeltaR, b.outperformanceDeltaR)) return false;
  if ((a.executionClassification ?? '') !== (b.executionClassification ?? '')) return false;
  if (!areOptionalNumbersEqual(a.entryPrice, b.entryPrice, 0.000001)) return false;
  if (!areOptionalNumbersEqual(a.slPrice, b.slPrice, 0.000001)) return false;
  if (!areOptionalNumbersEqual(a.tpPrice, b.tpPrice, 0.000001)) return false;
  if ((a.missedReason ?? '').trim() !== (b.missedReason ?? '').trim()) return false;
  if ((a.notes ?? '').trim() !== (b.notes ?? '').trim()) return false;
  if ((a.tradingViewUrl ?? '').trim() !== (b.tradingViewUrl ?? '').trim()) return false;

  const extraA = buildStableExtraColumnsMap(a.extraColumns);
  const extraB = buildStableExtraColumnsMap(b.extraColumns);
  const keysA = Object.keys(extraA);
  const keysB = Object.keys(extraB);
  if (keysA.length !== keysB.length) return false;
  for (let i = 0; i < keysA.length; i++) {
    const key = keysA[i];
    if (key !== keysB[i] || extraA[key] !== extraB[key]) return false;
  }

  return true;
}

export function mergeImportedTradeWithExisting(
  existing: TradeRecord,
  incoming: TradeRecord,
): TradeRecord {
  const category = existing.category;
  const setup = normalizeSetupName(incoming.setup || incoming.strategy || 'S1');
  const nextExtra = buildStableExtraColumnsMap(incoming.extraColumns);

  const resolvedAccountId =
    category === 'live' || category === 'missed'
      ? existing.accountId
        ? normalizeExistingAccountId(existing.accountId)
        : incoming.accountId
          ? normalizeExistingAccountId(incoming.accountId)
          : ARCHIVED_ACCOUNT_ID
      : undefined;

  // PERMANENT RULE — DO NOT REMOVE OR OVERRIDE:
  // Never overwrite existing account assignments, manual Deviazione tags, or NOTE-based
  // exclusions (CONSAPEVOLE, PAUSA LAVORO, FESTIVO, execution/broker tick variance) on re-sync.
  const incomingNotes = (incoming.notes ?? '').trim();
  const existingNotes = (existing.notes ?? '').trim();
  const existingHasProtectedNote =
    existingNotes.length > 0 &&
    (isConsciousSkipTrade(existing) || isExecutionVarianceTrade(existing));
  const mergedNotes = incomingNotes
    ? existingHasProtectedNote &&
      !isConsciousSkipTrade(incoming) &&
      !isExecutionVarianceTrade(incoming)
      ? `${incomingNotes} | ${existingNotes}`
      : incomingNotes
    : existingNotes;

  const merged: TradeRecord = {
    id: existing.id,
    category,
    ...(resolvedAccountId ? { accountId: resolvedAccountId } : {}),
    date: incoming.date,
    day: incoming.day?.trim() || undefined,
    session: incoming.session?.trim() || undefined,
    entryTime: incoming.entryTime ? normalizeImportTime(incoming.entryTime) || undefined : undefined,
    exitTime: incoming.exitTime ? normalizeImportTime(incoming.exitTime) || undefined : undefined,
    asset: incoming.asset.trim().toUpperCase(),
    setup,
    strategy: setup,
    isMissed: category === 'missed',
    bias: incoming.bias === 'SHORT' ? 'SHORT' : 'LONG',
    riskPct:
      category === 'backtest'
        ? 1
        : typeof incoming.riskPct === 'number' && Number.isFinite(incoming.riskPct) && incoming.riskPct >= 0
          ? incoming.riskPct
          : 1,
    entryPrice: incoming.entryPrice ?? null,
    slPrice: incoming.slPrice ?? null,
    tpPrice: incoming.tpPrice ?? null,
    targetRR: incoming.targetRR ?? existing.targetRR ?? null,
    outcome: incoming.outcome,
    netR: Number.isFinite(incoming.netR) ? roundTo(incoming.netR, 2) : 0,
    rrMax: incoming.rrMax ?? null,
    netReturnPct: Number.isFinite(incoming.netReturnPct)
      ? roundTo(incoming.netReturnPct, 2)
      : 0,
    executionClassification:
      category === 'backtest'
        ? undefined
        : existing.executionClassification ?? incoming.executionClassification,
    outperformanceDeltaR:
      incoming.outperformanceDeltaR ?? existing.outperformanceDeltaR ?? null,
    missedReason:
      category === 'missed'
        ? incoming.missedReason?.trim() ||
          existing.missedReason ||
          (incoming.outcome === 'UNFILLED' ? 'Ordine Non Fillato' : MISSED_REASONS[0])
        : undefined,
    notes: mergedNotes,
    tradingViewUrl: (incoming.tradingViewUrl ?? '').trim() || (existing.tradingViewUrl ?? '').trim(),
    extraColumns: Object.keys(nextExtra).length > 0 ? nextExtra : undefined,
    createdAt: existing.createdAt,
  };

  return runRowCalculationEngine(merged);
}

/**
 * Full upsert planner for re-imports:
 * Matches incoming trades against existing trades by Date + Asset (prioritizing
 * exact ID / Setup / Time tie-breakers when multiple trades share the same Date + Asset),
 * overwrites all trade fields on matches, and marks genuinely new rows as additions.
 */
export function extractTradeTicketToken(trade: TradeRecord): string {
  const extra = trade.extraColumns;
  if (!extra) return '';
  const ticketKeys = ['TICKET', 'TICKET ID', 'ORDER', 'ORDER ID', 'POSITION ID', 'DEAL', 'DEAL ID'];
  for (const [k, v] of Object.entries(extra)) {
    const normK = k.trim().toUpperCase().replace(/\s+/g, ' ');
    if (ticketKeys.includes(normK)) {
      const cleaned = String(v ?? '').trim().toUpperCase();
      if (cleaned) return cleaned;
    }
  }
  return '';
}

export function upsertImportedTrades(
  existingTrades: TradeRecord[],
  incomingTrades: TradeRecord[],
): UpsertImportedTradesResult {
  const orderedIncoming = sortTradesChronologically(incomingTrades);
  const orderedExisting = sortTradesChronologically(existingTrades);

  const existingById = new Map<string, TradeRecord>();
  const existingByTicket = new Map<string, TradeRecord[]>();
  const existingByDateAsset = new Map<string, TradeRecord[]>();
  orderedExisting.forEach((tr) => {
    if (tr.id) existingById.set(tr.id, tr);
    const ticket = extractTradeTicketToken(tr);
    if (ticket) {
      const tArr = existingByTicket.get(ticket) ?? [];
      tArr.push(tr);
      existingByTicket.set(ticket, tArr);
    }
    const key = buildTradeDateAssetKey(tr);
    const arr = existingByDateAsset.get(key) ?? [];
    arr.push(tr);
    existingByDateAsset.set(key, arr);
  });

  const claimedExistingIds = new Set<string>();
  const matchedPairByIncomingIdx = new Map<number, TradeRecord>();

  const normSetupKey = (tr: TradeRecord) =>
    normalizeSetupName(tr.setup || tr.strategy || 'S1').toUpperCase();
  const normTimeKey = (tr: TradeRecord) => normalizeImportTime(tr.entryTime);
  const hasCompatibleTime = (a: TradeRecord, b: TradeRecord) => {
    const ta = normTimeKey(a);
    const tb = normTimeKey(b);
    return ta === '' || tb === '' || ta === tb;
  };

  // Pass 0: Global exact Ticket or ID match (independent of sheet row index or edited fields)
  orderedIncoming.forEach((incoming, idx) => {
    if (incoming.id) {
      const idMatch = existingById.get(incoming.id);
      if (idMatch && !claimedExistingIds.has(idMatch.id)) {
        claimedExistingIds.add(idMatch.id);
        matchedPairByIncomingIdx.set(idx, idMatch);
        return;
      }
    }
    const incTicket = extractTradeTicketToken(incoming);
    if (incTicket) {
      const ticketCandidates = existingByTicket.get(incTicket) ?? [];
      const ticketMatch = ticketCandidates.find((cand) => !claimedExistingIds.has(cand.id));
      if (ticketMatch) {
        claimedExistingIds.add(ticketMatch.id);
        matchedPairByIncomingIdx.set(idx, ticketMatch);
      }
    }
  });

  const runPass = (
    predicate: (existing: TradeRecord, incoming: TradeRecord) => boolean,
  ) => {
    orderedIncoming.forEach((incoming, idx) => {
      if (matchedPairByIncomingIdx.has(idx)) return;
      const candidates = existingByDateAsset.get(buildTradeDateAssetKey(incoming));
      if (!candidates || candidates.length === 0) return;

      const match = candidates.find(
        (cand) => !claimedExistingIds.has(cand.id) && predicate(cand, incoming),
      );
      if (match) {
        claimedExistingIds.add(match.id);
        matchedPairByIncomingIdx.set(idx, match);
      }
    });
  };

  // Pass 1: Same Setup + same EntryTime + same Direction within Date + Asset
  runPass(
    (cand, inc) =>
      normSetupKey(cand) === normSetupKey(inc) &&
      cand.bias === inc.bias &&
      normTimeKey(cand) !== '' &&
      normTimeKey(cand) === normTimeKey(inc),
  );

  // Pass 2: Fallback by Asset + Open Date/Time + Direction (Bias)
  runPass(
    (cand, inc) =>
      cand.bias === inc.bias &&
      normTimeKey(cand) !== '' &&
      normTimeKey(cand) === normTimeKey(inc),
  );

  // Pass 3: Same Setup + same EntryTime within Date + Asset
  runPass(
    (cand, inc) =>
      normSetupKey(cand) === normSetupKey(inc) &&
      normTimeKey(cand) !== '' &&
      normTimeKey(cand) === normTimeKey(inc),
  );

  // Pass 4: Same Setup + same Direction (when entryTime is missing or matches)
  runPass(
    (cand, inc) =>
      normSetupKey(cand) === normSetupKey(inc) &&
      cand.bias === inc.bias &&
      hasCompatibleTime(cand, inc),
  );

  // Pass 5: Fallback by Date + Asset + Setup/Direction with compatible time
  runPass(
    (cand, inc) =>
      normSetupKey(cand) === normSetupKey(inc) && hasCompatibleTime(cand, inc),
  );
  runPass(
    (cand, inc) =>
      cand.bias === inc.bias &&
      extractTableAssetTag(cand.id) === extractTableAssetTag(inc.id) &&
      hasCompatibleTime(cand, inc),
  );
  runPass((cand, inc) => cand.bias === inc.bias && hasCompatibleTime(cand, inc));

  const addedTrades: TradeRecord[] = [];
  const updatedTrades: TradeRecord[] = [];
  let unchangedCount = 0;

  const seenEffectiveIds = new Set<string>();
  const seenEffectiveBatchKeys = new Set<string>();

  const toBatchKey = (tr: TradeRecord): string => {
    const dupKey = buildTradeDuplicateKey(tr);
    const tableTag = extractTableAssetTag(tr.id);
    return tableTag ? `${dupKey}|${tableTag}` : dupKey;
  };

  // Seed matched/updated rows first so duplicate copies of existing/updated rows
  // with different spreadsheet row indices can never slip through as brand new trades.
  orderedIncoming.forEach((incoming, idx) => {
    const matchedExisting = matchedPairByIncomingIdx.get(idx);
    if (!matchedExisting) return;
    const merged = mergeImportedTradeWithExisting(matchedExisting, incoming);
    if (matchedExisting.id) seenEffectiveIds.add(matchedExisting.id);
    if (incoming.id) seenEffectiveIds.add(incoming.id);
    seenEffectiveBatchKeys.add(toBatchKey(incoming));
    seenEffectiveBatchKeys.add(toBatchKey(merged));
    if (areTradesEquivalentForUpsert(matchedExisting, merged)) {
      unchangedCount += 1;
    } else {
      updatedTrades.push(merged);
    }
  });

  orderedIncoming.forEach((incoming, idx) => {
    if (matchedPairByIncomingIdx.has(idx)) return;

    if (incoming.id && seenEffectiveIds.has(incoming.id)) {
      unchangedCount += 1;
      return;
    }

    const batchKey = toBatchKey(incoming);
    if (seenEffectiveBatchKeys.has(batchKey)) {
      unchangedCount += 1;
      return;
    }

    if (incoming.id) seenEffectiveIds.add(incoming.id);
    seenEffectiveBatchKeys.add(batchKey);
    addedTrades.push(incoming);
  });

  return {
    addedTrades: sortTradesChronologically(addedTrades),
    updatedTrades: sortTradesChronologically(updatedTrades),
    unchangedCount,
  };
}

export function deduplicateImportedTrades(
  existingTrades: TradeRecord[],
  incomingTrades: TradeRecord[],
  options?: { keyFn?: (trade: TradeRecord) => string },
): { addedTrades: TradeRecord[]; skippedDuplicates: number } {
  const getKey = options?.keyFn ?? buildTradeDuplicateKey;
  const incomingIds = new Set<string>();
  incomingTrades.forEach((tr) => {
    if (tr.id) incomingIds.add(tr.id);
  });

  const existingKeyCounts = new Map<string, number>();
  const existingIds = new Set<string>();
  existingTrades.forEach((tr) => {
    if (tr.id) existingIds.add(tr.id);
    if (!tr.id || !incomingIds.has(tr.id)) {
      const k = getKey(tr);
      existingKeyCounts.set(k, (existingKeyCounts.get(k) ?? 0) + 1);
    }
  });

  const seenBatchIds = new Set<string>();
  const seenBatchKeysWithTable = new Set<string>();
  const addedTrades: TradeRecord[] = [];
  let skippedDuplicates = 0;

  incomingTrades.forEach((tr) => {
    if (tr.id && (existingIds.has(tr.id) || seenBatchIds.has(tr.id))) {
      skippedDuplicates += 1;
      return;
    }

    const key = getKey(tr);
    const tableTag = extractTableAssetTag(tr.id);
    const batchKey = tableTag ? `${key}|${tableTag}` : key;

    if (seenBatchKeysWithTable.has(batchKey)) {
      skippedDuplicates += 1;
      return;
    }

    const remainingExisting = existingKeyCounts.get(key) ?? 0;
    if (remainingExisting > 0) {
      existingKeyCounts.set(key, remainingExisting - 1);
      skippedDuplicates += 1;
      return;
    }

    if (tr.id) seenBatchIds.add(tr.id);
    seenBatchKeysWithTable.add(batchKey);
    addedTrades.push(tr);
  });

  return { addedTrades, skippedDuplicates };
}

function parseCsvLine(line: string, delimiter: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function detectCsvDelimiter(lines: string[]): string {
  const sample = lines.slice(0, 10).join('\n');
  let commas = 0;
  let semis = 0;
  let inQuotes = false;
  for (let i = 0; i < sample.length; i++) {
    const ch = sample[i];
    if (ch === '"') inQuotes = !inQuotes;
    else if (!inQuotes) {
      if (ch === ',') commas++;
      else if (ch === ';') semis++;
    }
  }
  return semis > commas ? ';' : ',';
}

interface ResolvedColIndices {
  date: number;
  day: number;
  session: number;
  time: number;
  bias: number;
  overnight: number;
  notes: number;
  outcome: number;
  netR: number;
  rrMax: number;
  rProg: number;
  link: number;
  asset?: number;
  setup?: number;
  riskPct?: number;
  netReturnPct?: number;
  accountId?: number;
  targetRR?: number;
  outperformanceDeltaR?: number;
  executionClassification?: number;
  missedReason?: number;
  maxMappedCol: number;
}

const DEFAULT_COL_INDICES: ResolvedColIndices = {
  date: 0,
  day: 1,
  session: 2,
  time: 3,
  bias: 4,
  overnight: 5,
  notes: 6,
  outcome: 7,
  netR: 8,
  rrMax: 9,
  rProg: 10,
  link: 11,
  maxMappedCol: 11,
};

function resolveHeaderColumns(row: unknown[]): {
  isHeader: boolean;
  cols: ResolvedColIndices | null;
} {
  const c0Upper = String(row[0] ?? '').trim().toUpperCase();
  const normalizedCells = row.map((cell) =>
    String(cell ?? '')
      .trim()
      .toUpperCase()
      .replace(/\s+/g, ' '),
  );

  let matchedNamedCount = 0;
  const detected: Partial<ResolvedColIndices> = {};
  let maxIdx = 0;

  normalizedCells.forEach((label, idx) => {
    if (!label) return;
    if ((label === 'DATA' || label === 'DATE') && detected.date === undefined) {
      detected.date = idx;
      matchedNamedCount++;
      maxIdx = Math.max(maxIdx, idx);
    } else if ((label === 'GIORNO' || label === 'DAY') && detected.day === undefined) {
      detected.day = idx;
      matchedNamedCount++;
      maxIdx = Math.max(maxIdx, idx);
    } else if ((label === 'SESSIONE' || label === 'SESSION') && detected.session === undefined) {
      detected.session = idx;
      matchedNamedCount++;
      maxIdx = Math.max(maxIdx, idx);
    } else if (
      (label === 'ORARIO' ||
        label === 'ORA' ||
        label === 'TIME' ||
        label === 'ORARIO INGRESSO' ||
        label === 'ORA INGRESSO' ||
        label === 'ENTRY TIME' ||
        label === 'ORARIO ENTRY' ||
        label === 'ORA ENTRY' ||
        label === 'ORA APERTURA' ||
        label === 'OPEN TIME') &&
      detected.time === undefined
    ) {
      detected.time = idx;
      matchedNamedCount++;
      maxIdx = Math.max(maxIdx, idx);
    } else if ((label === 'BIAS' || label === 'DIREZIONE' || label === 'DIRECTION') && detected.bias === undefined) {
      detected.bias = idx;
      matchedNamedCount++;
      maxIdx = Math.max(maxIdx, idx);
    } else if ((label === 'OVER NIGHT' || label === 'OVERNIGHT' || label === 'OVER-NIGHT' || label === 'OVERNIGHT?') && detected.overnight === undefined) {
      detected.overnight = idx;
      matchedNamedCount++;
      maxIdx = Math.max(maxIdx, idx);
    } else if ((label === 'NOTE' || label === 'NOTES' || label === 'COMMENTO') && detected.notes === undefined) {
      detected.notes = idx;
      matchedNamedCount++;
      maxIdx = Math.max(maxIdx, idx);
    } else if ((label === 'ESITO' || label === 'OUTCOME' || label === 'RISULTATO') && detected.outcome === undefined) {
      detected.outcome = idx;
      matchedNamedCount++;
      maxIdx = Math.max(maxIdx, idx);
    } else if (
      (label === '# R' || label === '#R' || label === 'R' || label === 'NET R' || label === 'R NETTO' || label === 'R:R NETTO') &&
      detected.netR === undefined
    ) {
      detected.netR = idx;
      matchedNamedCount++;
      maxIdx = Math.max(maxIdx, idx);
    } else if ((label === 'RR MAX' || label === 'RRMAX' || label === 'MAX RR' || label === 'R:R MAX' || label === 'RR MAX.') && detected.rrMax === undefined) {
      detected.rrMax = idx;
      matchedNamedCount++;
      maxIdx = Math.max(maxIdx, idx);
    } else if (
      (label === 'R PROGRESS' ||
        label === 'R PROGRESSIVI' ||
        label === 'R PROGRESSIVO' ||
        label === 'PROGRESSIVE R' ||
        label === 'R PROGR' ||
        label === 'CUMULATIVE R' ||
        label === 'CUMULATIVE # R' ||
        label === '# R PROGRESSIVI') &&
      detected.rProg === undefined
    ) {
      detected.rProg = idx;
      matchedNamedCount++;
      maxIdx = Math.max(maxIdx, idx);
    } else if (
      (label === 'LINK' ||
        label === 'LINKS' ||
        label === 'URL' ||
        label === 'HYPERLINK' ||
        label === 'TRADINGVIEW' ||
        label === 'TRADING VIEW' ||
        label === 'TRADINGVIEW LINK' ||
        label === 'TRADINGVIEW URL' ||
        label === 'URL TRADINGVIEW' ||
        label === 'TV' ||
        label === 'GRAFICO' ||
        label === 'CHART' ||
        label === 'SCREENSHOT' ||
        label === 'IMMAGINE' ||
        label === 'LINK TV' ||
        label === 'LINK TRADINGVIEW' ||
        label === 'LINK GRAFICO' ||
        label === 'LINK CHART' ||
        label === 'LINK SCREENSHOT' ||
        label === 'LINK TRADE' ||
        label === 'LINK OPERAZIONE' ||
        label === 'TV LINK' ||
        label === 'CHART LINK' ||
        label.startsWith('LINK ') ||
        label.endsWith(' LINK') ||
        label.includes('TRADINGVIEW')) &&
      detected.link === undefined
    ) {
      detected.link = idx;
      matchedNamedCount++;
      maxIdx = Math.max(maxIdx, idx);
    } else if (
      (label === 'RISK %' || label === 'RISK%' || label === 'RISK' || label === 'RISCHIO %' || label === 'RISCHIO%') &&
      detected.riskPct === undefined
    ) {
      detected.riskPct = idx;
      matchedNamedCount++;
      maxIdx = Math.max(maxIdx, idx);
    } else if (
      (label === 'RETURN %' || label === 'RETURN%' || label === 'RENDIMENTO %' || label === 'RENDIMENTO%') &&
      detected.netReturnPct === undefined
    ) {
      detected.netReturnPct = idx;
      matchedNamedCount++;
      maxIdx = Math.max(maxIdx, idx);
    } else if (
      (label === 'ASSET' ||
        label === 'COPPIA' ||
        label === 'PAIR' ||
        label === 'SIMBOLO' ||
        label === 'SYMBOL' ||
        label === 'TICKER' ||
        label === 'STRUMENTO' ||
        label === 'MERCATO' ||
        label === 'MARKET') &&
      detected.asset === undefined
    ) {
      detected.asset = idx;
      matchedNamedCount++;
      maxIdx = Math.max(maxIdx, idx);
    } else if (
      (label === 'SETUP' ||
        label === 'STRATEGIA' ||
        label === 'STRATEGY' ||
        label === 'SCHEMATICA') &&
      detected.setup === undefined
    ) {
      detected.setup = idx;
      matchedNamedCount++;
      maxIdx = Math.max(maxIdx, idx);
    } else if (
      (label === 'ACCOUNT ID' ||
        label === 'ACCOUNT' ||
        label === 'CONTO' ||
        label === 'ACCOUNT NAME' ||
        label === 'CONTO / ACCOUNT') &&
      detected.accountId === undefined
    ) {
      detected.accountId = idx;
      matchedNamedCount++;
      maxIdx = Math.max(maxIdx, idx);
    } else if (
      (label === 'TARGET RR' || label === 'TARGET R' || label === 'RR TARGET') &&
      detected.targetRR === undefined
    ) {
      detected.targetRR = idx;
      matchedNamedCount++;
      maxIdx = Math.max(maxIdx, idx);
    } else if (
      (label === 'OUTPERFORMANCE DELTA R' ||
        label === 'SOVRAPERFORMANCE' ||
        label === 'DELTA SOVRAPERFORMANCE') &&
      detected.outperformanceDeltaR === undefined
    ) {
      detected.outperformanceDeltaR = idx;
      matchedNamedCount++;
      maxIdx = Math.max(maxIdx, idx);
    } else if (
      (label === 'CLASSIFICAZIONE ESECUZIONE' ||
        label === 'EXECUTION CLASSIFICATION' ||
        label === 'DEVIATION' ||
        label === 'DEVIAZIONE' ||
        label === 'DEVIATION TAG') &&
      detected.executionClassification === undefined
    ) {
      detected.executionClassification = idx;
      matchedNamedCount++;
      maxIdx = Math.max(maxIdx, idx);
    } else if (
      (label === 'MOTIVO MANCATO INGRESSO' || label === 'MISSED REASON') &&
      detected.missedReason === undefined
    ) {
      detected.missedReason = idx;
      matchedNamedCount++;
      maxIdx = Math.max(maxIdx, idx);
    }
  });

  if (matchedNamedCount >= 3 && (detected.date !== undefined || detected.outcome !== undefined)) {
    const baseCol = detected.date ?? 0;
    const claimedCols = new Set<number>();
    Object.values(detected).forEach((colIdx) => {
      if (typeof colIdx === 'number' && colIdx >= 0) {
        claimedCols.add(colIdx);
      }
    });
    const fallbackIfUnclaimed = (offset: number): number => {
      const candidate = baseCol + offset;
      return claimedCols.has(candidate) ? -1 : candidate;
    };

    const defaultRProgCol = baseCol + 10;
    const slotTakenByAnotherCol =
      claimedCols.has(defaultRProgCol) ||
      (detected.link !== undefined && detected.link <= defaultRProgCol);

    return {
      isHeader: true,
      cols: {
        date: detected.date ?? baseCol,
        day: detected.day ?? fallbackIfUnclaimed(1),
        session: detected.session ?? fallbackIfUnclaimed(2),
        time: detected.time ?? fallbackIfUnclaimed(3),
        bias: detected.bias ?? fallbackIfUnclaimed(4),
        overnight: detected.overnight ?? fallbackIfUnclaimed(5),
        notes: detected.notes ?? fallbackIfUnclaimed(6),
        outcome: detected.outcome ?? fallbackIfUnclaimed(7),
        netR: detected.netR ?? fallbackIfUnclaimed(8),
        rrMax: detected.rrMax ?? fallbackIfUnclaimed(9),
        rProg: detected.rProg !== undefined ? detected.rProg : slotTakenByAnotherCol ? -1 : defaultRProgCol,
        link: detected.link ?? Math.max(maxIdx + 1, baseCol + 11),
        asset: detected.asset,
        setup: detected.setup,
        riskPct: detected.riskPct,
        netReturnPct: detected.netReturnPct,
        accountId: detected.accountId,
        targetRR: detected.targetRR,
        outperformanceDeltaR: detected.outperformanceDeltaR,
        executionClassification: detected.executionClassification,
        missedReason: detected.missedReason,
        maxMappedCol: Math.max(maxIdx, baseCol + 11),
      },
    };
  }

  if (c0Upper.includes('DATA') || c0Upper.includes('COLONNA')) {
    return { isHeader: true, cols: null };
  }

  return { isHeader: false, cols: null };
}

function normalizeDetectedAssetToken(rawCell: string): string | null {
  const s = rawCell.replace(/\u00A0/g, ' ').trim().toUpperCase();
  if (!s) return null;

  const prefixed = /^(?:ASSET|COPPIA|PAIR|SIMBOLO|SYMBOL|STRUMENTO|MERCATO)\s*[:\-=]\s*(.+)$/.exec(
    s,
  );
  const candidate = (prefixed ? prefixed[1] : s).trim();
  if (!candidate || candidate.length > 24) return null;

  const slashPair = /^([A-Z]{3})\s*\/\s*([A-Z]{3})$/.exec(candidate);
  if (slashPair && slashPair[1] !== slashPair[2]) {
    return `${slashPair[1]}/${slashPair[2]}`;
  }

  const compactPair = /^(EUR|GBP|USD|CHF|JPY|AUD|NZD|CAD)(EUR|GBP|USD|CHF|JPY|AUD|NZD|CAD)$/.exec(
    candidate.replace(/[^A-Z]/g, ''),
  );
  if (compactPair && compactPair[1] !== compactPair[2]) {
    return `${compactPair[1]}/${compactPair[2]}`;
  }

  if (/^(XAU\s*\/?\s*USD|GOLD)$/.test(candidate)) return 'XAU/USD';
  if (/^(XAG\s*\/?\s*USD|SILVER)$/.test(candidate)) return 'XAG/USD';
  if (/^(BTC\s*\/?\s*USD)$/.test(candidate)) return 'BTC/USD';
  if (/^(ETH\s*\/?\s*USD)$/.test(candidate)) return 'ETH/USD';
  if (/^(SOL\s*\/?\s*USD)$/.test(candidate)) return 'SOL/USD';
  if (/^(US30|NAS100|NASDAQ|NDX|SPX500|SPX|US500|DAX|DE40|GER40|UK100)$/.test(candidate)) {
    return candidate === 'US500' ? 'SPX500' : candidate;
  }

  if (prefixed && /^[A-Z0-9/._-]{2,20}$/.test(candidate)) {
    return candidate;
  }

  return null;
}

function detectSectionTitleInfo(row: unknown[]): {
  asset: string | null;
  strategy: string | null;
} {
  const nonEmpty = row
    .map((cell) => String(cell ?? '').replace(/\u00A0/g, ' ').trim())
    .filter(Boolean);
  if (nonEmpty.length === 0 || nonEmpty.length > 4) {
    return { asset: null, strategy: null };
  }

  let foundAsset: string | null = null;
  let foundStrategy: string | null = null;

  for (const cell of nonEmpty) {
    if (!foundAsset) {
      foundAsset = normalizeDetectedAssetToken(cell);
    }
    if (!foundStrategy) {
      foundStrategy = matchKnownSheetStrategy(cell);
    }
  }

  return { asset: foundAsset, strategy: foundStrategy };
}

function normalizeImportedChartUrl(val: string): string {
  const trimmed = String(val ?? '').replace(/\u00A0/g, ' ').trim();
  if (!trimmed) return '';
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
  return '';
}

function extractHyperlinkFromFormula(formula: string): string {
  const raw = String(formula ?? '').trim();
  if (!raw || !/HYPERLINK\s*\(/i.test(raw)) return '';
  const firstArgMatch = /HYPERLINK\s*\(\s*["']([^"']+)["']/i.exec(raw);
  if (firstArgMatch?.[1]) {
    const normalized = normalizeImportedChartUrl(firstArgMatch[1]);
    if (normalized) return normalized;
  }
  const anyUrlMatch =
    /["']((?:https?:\/\/|\/\/|www\.|(?:[a-z0-9-]+\.)?tradingview\.com\/)[^"']+)["']/i.exec(
      raw,
    );
  if (anyUrlMatch?.[1]) {
    return normalizeImportedChartUrl(anyUrlMatch[1]);
  }
  return '';
}

/**
 * Header-aware + stacked-block parser supporting both:
 * 1) Exact named columns (DATA, GIORNO, SESSIONE, ORARIO, BIAS, OVER NIGHT, NOTE, ESITO, # R, RR MAX, R PROGRESS, plus URL/Link on the right)
 * 2) Classic stacked "Colonna 1" 12-column Excel blocks and multi-asset tables
 */
function rowsMatrixToParsedSheet(
  sheetName: string,
  matrix: unknown[][],
  isExcelSheet = false,
  hyperlinksByRowCol?: Map<string, string>,
): ParsedSheetData {
  const knownSheetStrategy = isExcelSheet
    ? matchKnownSheetStrategy(sheetName)
    : null;

  let blockIndex = -1;
  const blockCounts: number[] = [];
  const parsedRows: Record<string, string>[] = [];
  let activeCols: ResolvedColIndices = DEFAULT_COL_INDICES;
  let currentSectionAsset: string | null = null;
  let currentSectionStrategy: string | null = null;
  const assetTableOrder = new Map<string, number>();
  let hasPerRowAsset = false;

  for (let r = 0; r < matrix.length; r++) {
    const row = Array.isArray(matrix[r]) ? matrix[r] : [];
    const headerCheck = resolveHeaderColumns(row);

    if (headerCheck.isHeader) {
      blockIndex++;
      while (blockCounts.length <= blockIndex) blockCounts.push(0);
      if (headerCheck.cols) {
        activeCols = headerCheck.cols;
      }
      continue;
    }

    const c0Raw = activeCols.date >= 0 ? row[activeCols.date] : '';
    const c0Str = String(c0Raw ?? '').trim();
    const c0Upper = c0Str.toUpperCase();
    if (c0Upper.includes('DATA') || c0Upper.includes('COLONNA')) {
      continue;
    }

    // Check if this non-trade row declares an Asset/Strategy section title before a table
    if (!normalizeImportDate(c0Raw)) {
      const sectionInfo = detectSectionTitleInfo(row);
      if (sectionInfo.asset) {
        currentSectionAsset = sectionInfo.asset;
      }
      if (sectionInfo.strategy) {
        currentSectionStrategy = sectionInfo.strategy;
      }
      continue;
    }

    // Strict row validation: skip empty rows where DATA or ESITO is empty
    const esitoTrimmed =
      activeCols.outcome >= 0 ? String(row[activeCols.outcome] ?? '').trim() : '';
    if (!c0Str || !esitoTrimmed) {
      continue;
    }

    const effectiveBlockIndex = blockIndex >= 0 ? blockIndex : 0;
    while (blockCounts.length <= effectiveBlockIndex) blockCounts.push(0);

    const dateIso = normalizeImportDate(c0Raw);
    if (!dateIso) continue;

    const rVal = activeCols.netR >= 0 ? parseNumericRCell(row[activeCols.netR]) : null;
    const rrMaxVal =
      activeCols.rrMax >= 0 ? parseNumericRCell(row[activeCols.rrMax]) : null;

    const stackedStrategy =
      STACKED_BLOCK_SETUPS[effectiveBlockIndex] ??
      STACKED_BLOCK_SETUPS[STACKED_BLOCK_SETUPS.length - 1];

    const colSetupRaw =
      activeCols.setup !== undefined
        ? String(row[activeCols.setup] ?? '').trim()
        : '';

    // Precedence: explicit setup column > section title strategy > known sheet tab > stacked block strategy
    const assignedStrategy = colSetupRaw
      ? normalizeSetupName(colSetupRaw)
      : currentSectionStrategy
        ? currentSectionStrategy
        : knownSheetStrategy && effectiveBlockIndex === 0
          ? knownSheetStrategy
          : stackedStrategy;

    const colAssetRaw =
      activeCols.asset !== undefined
        ? String(row[activeCols.asset] ?? '').trim().toUpperCase()
        : '';
    const resolvedRowAsset = colAssetRaw || currentSectionAsset || '';
    if (resolvedRowAsset) {
      hasPerRowAsset = true;
    }

    const tableIndex = effectiveBlockIndex + 1;
    const assetOrderKey = `${tableIndex}|${resolvedRowAsset || 'DEFAULT'}`;
    let assetIndex = assetTableOrder.get(assetOrderKey);
    if (assetIndex === undefined) {
      assetIndex = assetTableOrder.size + 1;
      assetTableOrder.set(assetOrderKey, assetIndex);
    }

    const embeddedTime = extractEmbeddedTime(c0Raw);
    const parsedTime =
      (activeCols.time >= 0 ? formatExcelTimeCell(row[activeCols.time]) : '') ||
      embeddedTime;

    // Extract URL from mapped LINK column, cell hyperlink target / HYPERLINK formula, or fallback non-data columns
    let resolvedLink = '';
    const linkColText =
      activeCols.link >= 0 ? normalizeImportedChartUrl(String(row[activeCols.link] ?? '')) : '';
    const linkColHref =
      activeCols.link >= 0
        ? normalizeImportedChartUrl(hyperlinksByRowCol?.get(`${r}:${activeCols.link}`) ?? '')
        : '';
    if (linkColHref) {
      resolvedLink = linkColHref;
    } else if (linkColText) {
      resolvedLink = linkColText;
    } else {
      const nonLinkCols = new Set<number>(
        [
          activeCols.date,
          activeCols.day,
          activeCols.session,
          activeCols.time,
          activeCols.bias,
          activeCols.overnight,
          activeCols.notes,
          activeCols.outcome,
          activeCols.netR,
          activeCols.rrMax,
          activeCols.rProg,
          activeCols.asset,
          activeCols.setup,
          activeCols.riskPct,
          activeCols.netReturnPct,
          activeCols.accountId,
          activeCols.targetRR,
          activeCols.outperformanceDeltaR,
          activeCols.executionClassification,
          activeCols.missedReason,
        ].filter((n): n is number => typeof n === 'number' && n >= 0),
      );
      const scanStart = Math.max(
        activeCols.rProg >= 0 ? activeCols.rProg + 1 : 0,
        activeCols.rrMax >= 0 ? activeCols.rrMax + 1 : 0,
        activeCols.link >= 0 ? activeCols.link : 0,
      );
      for (let c = scanStart; c < row.length; c++) {
        if (nonLinkCols.has(c)) continue;
        const href = normalizeImportedChartUrl(
          hyperlinksByRowCol?.get(`${r}:${c}`) ?? '',
        );
        const cellText = normalizeImportedChartUrl(String(row[c] ?? ''));
        if (href) {
          resolvedLink = href;
          break;
        }
        if (cellText) {
          resolvedLink = cellText;
          break;
        }
      }
      if (!resolvedLink) {
        for (let c = row.length - 1; c >= 0; c--) {
          if (nonLinkCols.has(c)) continue;
          const href = normalizeImportedChartUrl(
            hyperlinksByRowCol?.get(`${r}:${c}`) ?? '',
          );
          if (href) {
            resolvedLink = href;
            break;
          }
          const cellText = normalizeImportedChartUrl(String(row[c] ?? ''));
          if (cellText) {
            resolvedLink = cellText;
            break;
          }
        }
      }
    }

    const riskColVal =
      activeCols.riskPct !== undefined && activeCols.riskPct >= 0
        ? parseNumericRCell(row[activeCols.riskPct])
        : null;
    const returnColVal =
      activeCols.netReturnPct !== undefined && activeCols.netReturnPct >= 0
        ? parseNumericRCell(row[activeCols.netReturnPct])
        : null;
    const accountIdColRaw =
      activeCols.accountId !== undefined && activeCols.accountId >= 0
        ? String(row[activeCols.accountId] ?? '').trim()
        : undefined;
    const targetRRColVal =
      activeCols.targetRR !== undefined && activeCols.targetRR >= 0
        ? parseNumericRCell(row[activeCols.targetRR])
        : null;
    const outperfDeltaColVal =
      activeCols.outperformanceDeltaR !== undefined && activeCols.outperformanceDeltaR >= 0
        ? parseNumericRCell(row[activeCols.outperformanceDeltaR])
        : null;
    const execClassColRaw =
      activeCols.executionClassification !== undefined && activeCols.executionClassification >= 0
        ? String(row[activeCols.executionClassification] ?? '').trim().toLowerCase()
        : '';
    const missedReasonColRaw =
      activeCols.missedReason !== undefined && activeCols.missedReason >= 0
        ? String(row[activeCols.missedReason] ?? '').trim()
        : '';

    const rowObj: Record<string, string> = {
      DATA: dateIso,
      GIORNO: activeCols.day >= 0 ? String(row[activeCols.day] ?? '').trim() : '',
      SESSIONE: activeCols.session >= 0 ? String(row[activeCols.session] ?? '').trim() : '',
      ORARIO: parsedTime,
      BIAS: activeCols.bias >= 0 ? String(row[activeCols.bias] ?? '').trim().toUpperCase() : '',
      OVERNIGHT: activeCols.overnight >= 0 ? String(row[activeCols.overnight] ?? '').trim() : '',
      NOTE: activeCols.notes >= 0 ? String(row[activeCols.notes] ?? '').trim() : '',
      ESITO: esitoTrimmed.toUpperCase(),
      R: String(rVal !== null ? rVal : 0),
      'RR MAX': rrMaxVal !== null ? String(rrMaxVal) : '',
      'R PROGRESSIVI': '',
      LINK: resolvedLink,
      __blockSetup: assignedStrategy,
      __rowIndex: String(r + 1),
      __tableIndex: String(tableIndex),
      __assetIndex: String(assetIndex),
      ...(resolvedRowAsset ? { ASSET: resolvedRowAsset, __rowAsset: resolvedRowAsset } : {}),
      ...(riskColVal !== null ? { 'RISK %': String(riskColVal) } : {}),
      ...(returnColVal !== null ? { 'RETURN %': String(returnColVal) } : {}),
      ...(accountIdColRaw !== undefined ? { 'ACCOUNT ID': accountIdColRaw } : {}),
      ...(targetRRColVal !== null ? { 'TARGET RR': String(targetRRColVal) } : {}),
      ...(outperfDeltaColVal !== null
        ? { 'OUTPERFORMANCE DELTA R': String(outperfDeltaColVal) }
        : {}),
      ...(execClassColRaw ? { 'CLASSIFICAZIONE ESECUZIONE': execClassColRaw } : {}),
      ...(missedReasonColRaw ? { 'MOTIVO MANCATO': missedReasonColRaw } : {}),
    };

    blockCounts[effectiveBlockIndex] = (blockCounts[effectiveBlockIndex] ?? 0) + 1;
    parsedRows.push(rowObj);
  }

  const detectedFiveBlocks = blockCounts.length >= 2;
  const headers: string[] = [...STRICT_HEADERS];
  if (hasPerRowAsset) headers.push('ASSET');
  if (parsedRows.some((r) => 'RISK %' in r)) headers.push('RISK %');
  if (parsedRows.some((r) => 'ACCOUNT ID' in r)) headers.push('ACCOUNT ID');
  if (parsedRows.some((r) => 'TARGET RR' in r)) headers.push('TARGET RR');
  if (parsedRows.some((r) => 'OUTPERFORMANCE DELTA R' in r)) {
    headers.push('OUTPERFORMANCE DELTA R');
  }
  if (parsedRows.some((r) => 'CLASSIFICAZIONE ESECUZIONE' in r)) {
    headers.push('CLASSIFICAZIONE ESECUZIONE');
  }
  if (parsedRows.some((r) => 'MOTIVO MANCATO' in r)) {
    headers.push('MOTIVO MANCATO');
  }

  return {
    sheetName: sheetName.trim(),
    headers,
    rows: parsedRows,
    detectedFiveBlocks,
    blockCounts,
    isExcelSheet,
  };
}

function extractSheetHyperlinks(
  XLSX: typeof XLSXModule,
  sheet: XLSXModule.WorkSheet,
): Map<string, string> {
  const map = new Map<string, string>();
  for (const addr of Object.keys(sheet)) {
    if (addr.startsWith('!')) continue;
    const cell = sheet[addr] as XLSXModule.CellObject | undefined;
    if (!cell) continue;
    const fromLink =
      typeof cell.l?.Target === 'string'
        ? normalizeImportedChartUrl(cell.l.Target)
        : '';
    const fromFormula =
      !fromLink && typeof cell.f === 'string'
        ? extractHyperlinkFromFormula(cell.f)
        : '';
    const target = fromLink || fromFormula;
    if (target) {
      const decoded = XLSX.utils.decode_cell(addr);
      map.set(`${decoded.r}:${decoded.c}`, target);
    }
  }
  return map;
}

export function parseExcelWorkbookBuffer(
  arrayBuffer: ArrayBuffer,
  options?: { sheetNameFilter?: (sheetName: string) => boolean },
): {
  sheets: ParsedSheetData[];
  sheetNames: string[];
} {
  if (!arrayBuffer || arrayBuffer.byteLength === 0) {
    throw new Error('La cartella di lavoro Excel è vuota.');
  }

  const XLSX = getXlsxLib();
  let workbook: XLSXModule.WorkBook;
  try {
    workbook = XLSX.read(new Uint8Array(arrayBuffer), {
      type: 'array',
      cellDates: false,
    });
  } catch (err) {
    const detail = err instanceof Error ? err.message : 'struttura non valida';
    throw new Error(`Impossibile leggere il file Excel (${detail}).`);
  }

  if (!workbook.SheetNames || workbook.SheetNames.length === 0) {
    throw new Error('La cartella di lavoro Excel non contiene alcun foglio.');
  }

  const targetSheetNames = options?.sheetNameFilter
    ? workbook.SheetNames.filter(options.sheetNameFilter)
    : workbook.SheetNames;

  const sheets = targetSheetNames.map((sheetName) => {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) return null;
    const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
      header: 1,
      defval: '',
      blankrows: true,
      raw: true,
    });
    const hyperlinks = extractSheetHyperlinks(XLSX, sheet);
    return rowsMatrixToParsedSheet(sheetName, matrix, true, hyperlinks);
  }).filter((s): s is ParsedSheetData => s !== null && s.rows.length > 0);

  return {
    sheets,
    sheetNames: workbook.SheetNames,
  };
}

export async function parseUploadedFile(file: File): Promise<ParsedSheetData[]> {
  const name = file.name.toLowerCase();

  if (name.endsWith('.csv') || file.type === 'text/csv') {
    const text = await readFileAsText(file);
    if (!text.trim()) {
      throw new Error('Il file CSV selezionato è vuoto.');
    }
    const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
    const delimiter = detectCsvDelimiter(lines);
    const matrix = lines.map((l) => parseCsvLine(l, delimiter));
    const parsed = rowsMatrixToParsedSheet(file.name, matrix, false);
    if (parsed.rows.length === 0) {
      throw new Error('Nessuna riga valida trovata nel file CSV.');
    }
    return [parsed];
  }

  if (name.endsWith('.xlsx') || name.endsWith('.xls')) {
    const arrayBuffer = await readFileAsArrayBuffer(file);
    const { sheets, sheetNames } = parseExcelWorkbookBuffer(arrayBuffer);

    if (sheets.length === 0) {
      throw new Error(
        `Nessun trade valido trovato nei fogli (${sheetNames.join(', ')}).`,
      );
    }

    return sheets;
  }

  if (name.endsWith('.pdf') || file.type === 'application/pdf') {
    const buf = await readFileAsArrayBuffer(file);
    const doc = await pdfjsLib.getDocument({ data: new Uint8Array(buf) }).promise;
    const allMatrixRows: string[][] = [];

    for (let p = 1; p <= doc.numPages; p++) {
      const page = await doc.getPage(p);
      const textContent = await page.getTextContent();
      const lineBuckets = new Map<number, { x: number; text: string }[]>();

      for (const item of textContent.items) {
        if (!('str' in item) || !item.str.trim()) continue;
        const y = Math.round(item.transform[5] / 4) * 4;
        const x = item.transform[4];
        const arr = lineBuckets.get(y) ?? [];
        arr.push({ x, text: item.str.trim() });
        lineBuckets.set(y, arr);
      }

      const sortedY = Array.from(lineBuckets.keys()).sort((a, b) => b - a);
      for (const y of sortedY) {
        const items = (lineBuckets.get(y) ?? []).sort((a, b) => a.x - b.x);
        const cells: string[] = [];
        let currentCell = '';
        let lastEnd = -Infinity;
        for (const it of items) {
          if (currentCell && it.x - lastEnd > 14) {
            cells.push(currentCell.trim());
            currentCell = it.text;
          } else {
            currentCell = currentCell ? `${currentCell} ${it.text}` : it.text;
          }
          lastEnd = it.x + it.text.length * 4;
        }
        if (currentCell.trim()) cells.push(currentCell.trim());
        if (cells.length >= 2) {
          allMatrixRows.push(cells);
        }
      }
    }

    const parsed = rowsMatrixToParsedSheet(file.name, allMatrixRows, false);
    if (parsed.rows.length === 0) {
      throw new Error(
        'Nessuna tabella di trade estratta dal PDF.',
      );
    }
    return [parsed];
  }

  throw new Error(
    `Formato file non supportato (${file.name}). Carica un file .xlsx, .xls, .csv oppure .pdf.`,
  );
}

export function autoDetectColumnMapping(headers: string[]): Record<string, MappingField> {
  const mapping: Record<string, MappingField> = {};
  const strictPositional: MappingField[] = [
    'date', // 0: DATA
    'day', // 1: GIORNO
    'session', // 2: SESSIONE
    'entryTime', // 3: ORARIO
    'bias', // 4: BIAS
    'ignore', // 5: OVERNIGHT
    'notes', // 6: NOTE
    'outcome', // 7: ESITO
    'netR', // 8: R
    'rrMax', // 9: RR MAX
    'ignore', // 10: R PROGRESSIVI
    'tradingViewUrl', // 11: LINK
  ];

  headers.forEach((h, idx) => {
    const upper = h.trim().toUpperCase();
    if (upper === 'ASSET') {
      mapping[h] = 'asset';
    } else if (upper === 'SETUP') {
      mapping[h] = 'setup';
    } else if (upper === 'RISK %' || upper === 'RISCHIO %' || upper === 'RISK') {
      mapping[h] = 'riskPct';
    } else if (
      upper === 'ACCOUNT ID' ||
      upper === 'ACCOUNT' ||
      upper === 'CONTO' ||
      upper === 'ACCOUNT NAME' ||
      upper === 'CONTO / ACCOUNT'
    ) {
      mapping[h] = 'accountId';
    } else if (upper === 'TARGET RR' || upper === 'TARGET R' || upper === 'RR TARGET') {
      mapping[h] = 'targetRR';
    } else if (upper === 'OUTPERFORMANCE DELTA R' || upper === 'SOVRAPERFORMANCE') {
      mapping[h] = 'outperformanceDeltaR';
    } else if (
      upper === 'CLASSIFICAZIONE ESECUZIONE' ||
      upper === 'EXECUTION CLASSIFICATION' ||
      upper === 'DEVIATION' ||
      upper === 'DEVIAZIONE' ||
      upper === 'DEVIATION TAG'
    ) {
      mapping[h] = 'executionClassification';
    } else if (upper === 'MOTIVO MANCATO' || upper === 'MOTIVO MANCATO INGRESSO') {
      mapping[h] = 'missedReason';
    } else {
      mapping[h] = strictPositional[idx] ?? 'ignore';
    }
  });

  return mapping;
}

export interface BuildTradeIdContext {
  asset: string;
  sheetName: string;
  tableIndex: number;
  assetIndex: number;
  rowIndex: number;
  date: string;
  entryTime: string;
  outcome: OutcomeType;
  setup: string;
  idx: number;
  category: TradeCategory;
}

function sanitizeTradeIdSegment(raw: string, fallback: string): string {
  const cleaned = String(raw ?? '')
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || fallback;
}

function hashTradeIdSuffix(input: string): string {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36).padStart(6, '0').slice(0, 6);
}

/**
 * Deterministic Firestore-safe unique ID for CSV/Excel imported trades.
 * Includes the table/asset index (`t{tableIndex}_a{assetIndex}`) so identical
 * timestamps across different asset tables in the same file never collide.
 */
export function buildImportedTradeId(ctx: BuildTradeIdContext): string {
  const prefix =
    ctx.category === 'missed' ? 'mi' : ctx.category === 'backtest' ? 'bt' : 'li';
  const safeAsset = sanitizeTradeIdSegment(ctx.asset.toUpperCase(), 'ASSET');
  const safeSetup = sanitizeTradeIdSegment(ctx.setup.toUpperCase(), 'S1');
  const safeDate = sanitizeTradeIdSegment(ctx.date, 'NODATE');
  const safeTime = sanitizeTradeIdSegment(ctx.entryTime || '00-00', '00-00');
  const safeOutcome = sanitizeTradeIdSegment(ctx.outcome.toUpperCase(), 'OUTCOME');

  const fullId = `${prefix}_${safeAsset}_${safeSetup}_t${ctx.tableIndex}_a${ctx.assetIndex}_r${ctx.rowIndex}_${safeDate}_${safeTime}_${safeOutcome}`;
  if (fullId.length <= 128) return fullId;

  const suffix = hashTradeIdSuffix(fullId);
  return `${prefix}_${safeAsset.slice(0, 20)}_t${ctx.tableIndex}_a${ctx.assetIndex}_r${ctx.rowIndex}_${safeDate}_${safeTime}_${suffix}`.slice(
    0,
    128,
  );
}

function normalizeBacktestEsito(
  rawEsito: string | undefined | null,
  netR?: number | null,
): OutcomeType {
  const s = String(rawEsito ?? '')
    .replace(/\u00A0/g, ' ')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, ' ');

  if (
    s === 'TP' ||
    s === 'WIN' ||
    s === 'W' ||
    s === 'PROFIT' ||
    s === 'TAKE PROFIT' ||
    s === 'TARGET'
  ) {
    return 'TP';
  }
  if (s === 'STOP LOSS' || s === 'SL' || s === 'LOSS' || s === 'L' || s === 'STOP') {
    return 'STOP LOSS';
  }
  if (s === 'BE' || s === 'B.E.' || s === 'BREAKEVEN' || s === 'BREAK EVEN') {
    return 'BE';
  }
  if (
    s === 'PARZIALE' ||
    s === 'PARZ' ||
    s === 'PARZ.' ||
    s === 'PARTIAL' ||
    s === 'PARZIALI' ||
    s === 'PZ'
  ) {
    return 'PARZIALE';
  }
  if (
    s === 'UNFILLED' ||
    s === 'UF' ||
    s === 'U.F.' ||
    s === 'UNFIL' ||
    s === 'NON FILLATO' ||
    s === 'NON FILLATA' ||
    s === 'NO FILL' ||
    s === 'MISSED' ||
    s === 'CANCELLED'
  ) {
    return 'UNFILLED';
  }

  return normalizeOutcome(s, netR);
}

export function buildTradesFromSheet(
  sheet: ParsedSheetData,
  mapping: Record<string, MappingField>,
  targetCategory: TradeCategory,
  setupOverride: string,
  defaultAsset = 'CHF/JPY',
  options?: {
    idBuilder?: (ctx: BuildTradeIdContext) => string;
    tableIndexOffset?: number;
    defaultAccountId?: AccountId;
    accountCutoffTimestamp?: string;
  },
): TradeRecord[] {
  const trades: TradeRecord[] = [];
  const now = Date.now();
  const fallbackAsset = defaultAsset.trim().toUpperCase() || 'CHF/JPY';
  const tableIndexOffset = options?.tableIndexOffset ?? 0;

  sheet.rows.forEach((rawRow, idx) => {
    const fieldValues: Partial<Record<MappingField, string>> = {};
    const extraColumns: Record<string, string> = {};

    sheet.headers.forEach((h) => {
      const target = mapping[h] ?? 'ignore';
      const val = (rawRow[h] ?? '').trim();
      if (target === 'ignore') {
        if (val && !isProgressiveRColumnKey(h)) extraColumns[h] = val;
      } else {
        fieldValues[target] = val;
      }
    });

    const parsedDate = normalizeImportDate(fieldValues.date ?? rawRow.DATA);
    const esitoStr = String(fieldValues.outcome ?? rawRow.ESITO ?? '').trim();
    if (!parsedDate || !esitoStr) return;

    const asset =
      (fieldValues.asset ?? rawRow.__rowAsset ?? '').trim().toUpperCase() ||
      fallbackAsset;

    const netRParsed = parseNumericRCell(fieldValues.netR ?? rawRow.R);
    const rrMaxParsed = parseNumericRCell(fieldValues.rrMax ?? rawRow['RR MAX']);
    const targetRRParsed = parseNumericRCell(fieldValues.targetRR ?? rawRow['TARGET RR']);
    const outperfDeltaParsed = parseNumericRCell(
      fieldValues.outperformanceDeltaR ?? rawRow['OUTPERFORMANCE DELTA R'],
    );
    const execClassRaw = String(
      fieldValues.executionClassification ?? rawRow['CLASSIFICAZIONE ESECUZIONE'] ?? '',
    );
    const executionClassification: ExecutionClassification | undefined =
      normalizeExecutionClassification(execClassRaw);

    const outcome =
      targetCategory === 'backtest'
        ? normalizeBacktestEsito(esitoStr, netRParsed)
        : normalizeOutcome(esitoStr, netRParsed);
    const biasRaw = String(fieldValues.bias ?? rawRow.BIAS ?? '')
      .trim()
      .toUpperCase();
    const bias =
      biasRaw === 'SHORT' || biasRaw === 'SELL' || biasRaw === 'S'
        ? 'SHORT'
        : 'LONG';

    const notesText = String(fieldValues.notes ?? rawRow.NOTE ?? '').trim();
    const finalCategory: TradeCategory = targetCategory;
    const resolvedExecutionClassification: ExecutionClassification | undefined =
      finalCategory === 'backtest'
        ? undefined
        : executionClassification ??
          (/\b(?:errore[\s_-]*umano|human[\s_-]*error)\b/i.test(notesText)
            ? 'error'
            : undefined);

    let setup = 'S1';
    if (setupOverride && setupOverride !== 'AUTO') {
      setup = normalizeSetupName(setupOverride);
    } else if (rawRow.__blockSetup) {
      setup = normalizeSetupName(rawRow.__blockSetup);
    } else if (fieldValues.setup) {
      setup = normalizeSetupName(fieldValues.setup);
    } else if (sheet.isExcelSheet) {
      setup = normalizeSetupName(sheet.sheetName);
    }

    const netR = netRParsed !== null ? roundTo(netRParsed, 2) : 0;
    const riskParsed = parseNumericRCell(fieldValues.riskPct ?? rawRow['RISK %']);
    const returnParsed = parseNumericRCell(rawRow['RETURN %']);
    const riskPct =
      finalCategory === 'backtest'
        ? 1
        : riskParsed !== null && riskParsed >= 0
          ? riskParsed
          : returnParsed !== null && Math.abs(netR) > 0.0001
            ? roundTo(Math.abs(returnParsed / netR), 2)
            : 1;
    const entryParsed = parseNumericRCell(fieldValues.entryPrice);
    const slParsed = parseNumericRCell(fieldValues.slPrice);
    const tpParsed = parseNumericRCell(fieldValues.tpPrice);
    const embeddedTimeFromDate = extractEmbeddedTime(fieldValues.date ?? rawRow.DATA);
    const normEntryTime =
      normalizeImportTime(fieldValues.entryTime ?? rawRow.ORARIO ?? '') ||
      embeddedTimeFromDate;

    const mappedReason = String(
      fieldValues.missedReason ?? rawRow['MOTIVO MANCATO'] ?? '',
    ).trim();
    const missedReason =
      finalCategory === 'missed'
        ? mappedReason ||
          (outcome === 'UNFILLED' ? 'Ordine Non Fillato' : MISSED_REASONS[0])
        : undefined;

    const explicitAccountId = parseExplicitAccountId(fieldValues.accountId);
    const resolvedAccountId: AccountId | undefined =
      finalCategory === 'live' || finalCategory === 'missed'
        ? explicitAccountId ??
          (options?.defaultAccountId === ARCHIVED_ACCOUNT_ID
            ? ARCHIVED_ACCOUNT_ID
            : options?.accountCutoffTimestamp
              ? resolveAccountIdByCutoffTimestamp(
                  parsedDate,
                  normEntryTime,
                  options.accountCutoffTimestamp,
                )
              : options?.defaultAccountId ??
                resolveAccountIdByCutoffTimestamp(
                  parsedDate,
                  normEntryTime,
                  DEFAULT_ACCOUNT_CUTOFF_TIMESTAMP,
                ))
        : undefined;

    const rowIndex = Number.parseInt(rawRow.__rowIndex ?? '', 10) || idx + 1;
    const rawTableIndex = Number.parseInt(rawRow.__tableIndex ?? '', 10) || 1;
    const rawAssetIndex = Number.parseInt(rawRow.__assetIndex ?? '', 10) || rawTableIndex;
    const tableIndex = rawTableIndex + tableIndexOffset;
    const assetIndex = rawAssetIndex + tableIndexOffset;

    const idContext: BuildTradeIdContext = {
      asset,
      sheetName: sheet.sheetName,
      tableIndex,
      assetIndex,
      rowIndex,
      date: parsedDate,
      entryTime: normEntryTime || '',
      outcome,
      setup,
      idx,
      category: finalCategory,
    };

    const tradeId = options?.idBuilder
      ? options.idBuilder(idContext)
      : buildImportedTradeId(idContext);

    const base: TradeRecord = {
      id: tradeId,
      category: finalCategory,
      ...(resolvedAccountId ? { accountId: resolvedAccountId } : {}),
      date: parsedDate,
      day: String(fieldValues.day ?? rawRow.GIORNO ?? '').trim() || undefined,
      session: String(fieldValues.session ?? rawRow.SESSIONE ?? '').trim() || undefined,
      entryTime: normEntryTime || undefined,
      asset,
      setup,
      strategy: setup,
      isMissed: finalCategory === 'missed',
      bias,
      riskPct,
      entryPrice: entryParsed,
      slPrice: slParsed,
      tpPrice: tpParsed,
      targetRR: targetRRParsed,
      outcome,
      netR,
      rrMax: rrMaxParsed,
      netReturnPct: roundTo(netR * riskPct, 2),
      executionClassification: resolvedExecutionClassification,
      outperformanceDeltaR:
        outperfDeltaParsed !== null ? roundTo(outperfDeltaParsed, 2) : null,
      missedReason,
      notes: notesText,
      tradingViewUrl: String(fieldValues.tradingViewUrl ?? rawRow.LINK ?? '').trim(),
      extraColumns: Object.keys(extraColumns).length > 0 ? extraColumns : undefined,
      createdAt: now + idx,
    };

    trades.push(runRowCalculationEngine(base));
  });

  return sortTradesChronologically(trades).map((tr, sortedIdx) => ({
    ...tr,
    createdAt: now + sortedIdx,
  }));
}

export function exportTradesCsv(trades: TradeRecord[], filenamePrefix: string): void {
  if (trades.length === 0) return;

  const headers = [
    'Data',
    'Asset',
    'Setup',
    'Direzione',
    'Stato',
    'Account ID',
    'Rischio %',
    'Entry',
    'SL',
    'TP',
    'Target RR',
    'Esito',
    'R:R Netto',
    'RR Max',
    'Rendimento %',
    'Outperformance Delta R',
    'Classificazione Esecuzione',
    'Motivo Mancato Ingresso',
    'Note',
    'TradingView Link',
  ];

  const escapeCell = (val: unknown) => {
    const s = val === null || val === undefined ? '' : String(val);
    if (s.includes(',') || s.includes(';') || s.includes('"') || s.includes('\n')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };

  const rows = trades.map((t) => [
    t.date,
    t.asset,
    t.setup,
    t.bias,
    t.category === 'backtest'
      ? 'BACKTEST'
      : t.category === 'missed'
        ? 'NON PRESO'
        : 'ESEGUITO',
    t.category === 'live' || t.category === 'missed'
      ? normalizeExistingAccountId(t.accountId)
      : '',
    t.riskPct.toFixed(2),
    t.entryPrice ?? '',
    t.slPrice ?? '',
    t.tpPrice ?? '',
    t.targetRR ?? '',
    t.outcome,
    t.netR.toFixed(2),
    t.rrMax ?? '',
    t.netReturnPct.toFixed(2),
    t.outperformanceDeltaR ?? '',
    t.executionClassification ?? '',
    t.category === 'missed' ? (t.missedReason ?? '') : '',
    t.notes ?? '',
    t.tradingViewUrl ?? '',
  ]);

  const csvContent =
    '\uFEFF' +
    [
      headers.map(escapeCell).join(','),
      ...rows.map((r) => r.map(escapeCell).join(',')),
    ].join('\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${filenamePrefix}_${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function exportBackupJson(
  backtest: TradeRecord[],
  live: TradeRecord[],
  missed: TradeRecord[],
): void {
  const payload = {
    app: 'DiarioTrade',
    version: 1,
    exportedAt: new Date().toISOString(),
    counts: {
      backtest: backtest.length,
      live: live.length,
      missed: missed.length,
    },
    backtest,
    live,
    missed,
  };

  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `diariotrade_backup_${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function normalizeRestoredTrade(
  raw: Record<string, unknown>,
  fallbackCategory: TradeCategory,
  idx: number,
): TradeRecord | null {
  const asset = String(raw.asset ?? raw.pair ?? raw.ticker ?? '').trim().toUpperCase();
  const date = normalizeImportDate(raw.date ?? raw.data);
  if (!asset || !date) return null;

  const category: TradeCategory =
    raw.category === 'backtest' || raw.category === 'live' || raw.category === 'missed'
      ? raw.category
      : fallbackCategory;
  const setup = normalizeSetupName(String(raw.setup ?? raw.strategy ?? 'S1'));
  const biasRaw = String(raw.bias ?? raw.direction ?? 'LONG').toUpperCase();
  const bias = biasRaw === 'SHORT' ? 'SHORT' : 'LONG';
  const toFiniteOrNull = (val: unknown): number | null => {
    if (val === null || val === undefined || val === '') return null;
    const n = typeof val === 'number' ? val : Number(String(val).replace(',', '.').trim());
    return Number.isFinite(n) ? n : null;
  };
  const netRNum = toFiniteOrNull(raw.netR ?? raw.rMultiple ?? raw.pnl ?? raw.result) ?? 0;
  const outcome = normalizeOutcome(String(raw.outcome ?? 'BE'), netRNum);
  const riskNum = toFiniteOrNull(raw.riskPct) ?? 1;
  const netR = roundTo(netRNum, 2);
  const riskPct = riskNum >= 0 ? riskNum : 1;

  const accountId =
    category === 'live' || category === 'missed'
      ? normalizeExistingAccountId(raw.accountId)
      : undefined;

  const outperfDelta = toFiniteOrNull(raw.outperformanceDeltaR);
  const execClass: ExecutionClassification | undefined =
    normalizeExecutionClassification(raw.executionClassification);

  return runRowCalculationEngine({
    id: typeof raw.id === 'string' && raw.id ? raw.id : generateTradeId(category.slice(0, 2)),
    category,
    ...(accountId ? { accountId } : {}),
    date,
    day: typeof raw.day === 'string' ? raw.day : undefined,
    session: typeof raw.session === 'string' ? raw.session : undefined,
    entryTime: raw.entryTime ? normalizeImportTime(raw.entryTime) : undefined,
    exitTime: raw.exitTime ? normalizeImportTime(raw.exitTime) : undefined,
    asset,
    setup,
    strategy: setup,
    isMissed: category === 'missed' || Boolean(raw.isMissed),
    bias,
    riskPct,
    entryPrice: toFiniteOrNull(raw.entryPrice),
    slPrice: toFiniteOrNull(raw.slPrice),
    tpPrice: toFiniteOrNull(raw.tpPrice),
    targetRR: toFiniteOrNull(raw.targetRR),
    outcome,
    netR,
    rrMax: toFiniteOrNull(raw.rrMax),
    netReturnPct: roundTo(netR * riskPct, 2),
    executionClassification: execClass,
    outperformanceDeltaR: outperfDelta !== null ? roundTo(outperfDelta, 2) : null,
    missedReason:
      category === 'missed'
        ? String(raw.missedReason ?? '').trim() || MISSED_REASONS[0]
        : undefined,
    notes: typeof raw.notes === 'string' ? raw.notes : '',
    tradingViewUrl: typeof raw.tradingViewUrl === 'string' ? raw.tradingViewUrl : '',
    extraColumns:
      raw.extraColumns && typeof raw.extraColumns === 'object' && !Array.isArray(raw.extraColumns)
        ? (raw.extraColumns as Record<string, string>)
        : undefined,
    createdAt: typeof raw.createdAt === 'number' ? raw.createdAt : Date.now() + idx,
  });
}

export function parseBackupJsonContent(rawText: string): {
  backtest: TradeRecord[];
  live: TradeRecord[];
  missed: TradeRecord[];
} {
  const parsed = JSON.parse(rawText) as unknown;
  const backtest: TradeRecord[] = [];
  const live: TradeRecord[] = [];
  const missed: TradeRecord[] = [];

  if (Array.isArray(parsed)) {
    parsed.forEach((item, idx) => {
      if (!item || typeof item !== 'object') return;
      const tr = normalizeRestoredTrade(item as Record<string, unknown>, 'backtest', idx);
      if (!tr) return;
      if (tr.category === 'backtest') backtest.push(tr);
      else if (tr.category === 'missed') missed.push(tr);
      else live.push(tr);
    });
    return {
      backtest: sortTradesChronologically(backtest),
      live: sortTradesChronologically(live),
      missed: sortTradesChronologically(missed),
    };
  }

  if (parsed && typeof parsed === 'object') {
    const obj = parsed as Record<string, unknown>;
    const btArr = Array.isArray(obj.backtest) ? obj.backtest : [];
    const liveArr = Array.isArray(obj.live)
      ? obj.live
      : Array.isArray(obj.trades)
        ? obj.trades
        : [];
    const missedArr = Array.isArray(obj.missed) ? obj.missed : [];

    btArr.forEach((item, idx) => {
      if (item && typeof item === 'object') {
        const tr = normalizeRestoredTrade(item as Record<string, unknown>, 'backtest', idx);
        if (tr) backtest.push(tr);
      }
    });
    liveArr.forEach((item, idx) => {
      if (item && typeof item === 'object') {
        const tr = normalizeRestoredTrade(item as Record<string, unknown>, 'live', idx);
        if (tr) live.push(tr);
      }
    });
    missedArr.forEach((item, idx) => {
      if (item && typeof item === 'object') {
        const tr = normalizeRestoredTrade(item as Record<string, unknown>, 'missed', idx);
        if (tr) missed.push(tr);
      }
    });
  }

  return {
    backtest: sortTradesChronologically(backtest),
    live: sortTradesChronologically(live),
    missed: sortTradesChronologically(missed),
  };
}
