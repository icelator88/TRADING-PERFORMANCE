import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronRight,
  Cloud,
  Download,
  Eraser,
  FileJson,
  FileSpreadsheet,
  LogOut,
  Plus,
  RotateCcw,
  Sparkles,
  Upload,
} from 'lucide-react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { AccountSelector } from './components/AccountSelector';
import { AiDisciplineCoachCard } from './components/AiDisciplineCoachCard';
import { AkinatorCard } from './components/AkinatorCard';
import {
  type BacktestCompareMode,
  type BacktestDatePreset,
  BacktestDateRangeBar,
  computeSpanCalendarWeeks,
  isValidIsoDate,
  resolveBacktestCompareRange,
  resolveBacktestPrimaryRange,
} from './components/BacktestDateRangeBar';
import { BacktestLiveComparisonStrip } from './components/BacktestLiveComparisonStrip';
import { ConfirmModal } from './components/ConfirmModal';
import { DrawdownChart } from './components/DrawdownChart';
import { EquityChart } from './components/EquityChart';
import { FixedTargetSimulationCard } from './components/FixedTargetSimulationCard';
import { GeminiModal } from './components/GeminiModal';
import {
  type AssetSyncOutcome,
  GoogleSheetsSyncModal,
} from './components/GoogleSheetsSyncModal';
import { ImportModal } from './components/ImportModal';
import { InfoTooltip } from './components/InfoTooltip';
import {
  formatPeriodLabels,
  InstitutionalMetricsPanel,
} from './components/InstitutionalMetricsPanel';
import { LastWeeksLastKeySection } from './components/LastWeeksLastKeySection';
import { LoginScreen } from './components/LoginScreen';
import { NewAssetModal } from './components/NewAssetModal';
import { PeriodDiscrepancyPanel } from './components/PeriodDiscrepancyPanel';
import { ProjectionSection } from './components/ProjectionSection';
import { SetupFilterBar } from './components/SetupFilterBar';
import { TradeModal } from './components/TradeModal';
import { TradeTable } from './components/TradeTable';
import { WeekdayBreakdownCard } from './components/WeekdayBreakdownCard';
import { auth, signOutFirebase } from './firebase';
import { TRANSLATIONS } from './i18n/translations';
import {
  type AccountId,
  type ActiveTab,
  ARCHIVED_ACCOUNT_ID,
  DEFAULT_ACCOUNT_CUTOFF_TIMESTAMP,
  DEFAULT_ACTIVE_ACCOUNT_ID,
  type ExecutionClassification,
  type GoogleSheetSource,
  type Language,
  MISSED_REASONS,
  normalizeAccountCutoffTimestamp,
  normalizeExistingAccountId,
  normalizeSelectedAccountId,
  type PnlDistributionMode,
  resolveAccountIdByCutoffTimestamp,
  type SelectedAccountId,
  type TradeCategory,
  type TradeRecord,
  TRADING_ACCOUNTS,
} from './types/trading';
import {
  calculateLastWeeksAndLastKey,
  calculateMissedStats,
  calculatePerformanceStats,
  countMonFriCalendarWeeks,
  evaluateLiveOutperformanceMap,
  formatDisplayDate,
  formatPct,
  formatR,
  roundTo,
  sortTradesChronologically,
} from './utils/calculations';
import {
  batchCreateMissedTradesInFirestore,
  batchCreateTradesInFirestore,
  batchDeleteMissedTradesInFirestore,
  batchDeleteTradesInFirestore,
  batchUpdateMissedTradesInFirestore,
  batchUpdateTradesInFirestore,
  type CloudUserSettings,
  deleteGoogleSheetSourceInFirestore,
  deleteMissedTradeInFirestore,
  deleteTradeInFirestore,
  ensureUserProfile,
  fetchExistingFirestoreTradesAndIds,
  fetchUserMissedTradesFromFirestore,
  fetchUserTradesFromFirestore,
  migrateLegacyMissedTradesFromTradesCollection,
  saveGoogleSheetSourceInFirestore,
  saveUserSettingsInFirestore,
  subscribeUserGoogleSheets,
  subscribeUserMissedTrades,
  subscribeUserSettings,
  subscribeUserTrades,
  updateGoogleSheetSyncStatusInFirestore,
  upsertMissedTradeInFirestore,
  upsertTradeInFirestore,
} from './utils/firestoreSync';
import {
  computeDisciplineMetrics,
  extractWorkPauseComparison,
  isPausaLavoroTrade,
  type LastMistakeInfo,
} from './utils/aiDisciplineCoach';
import { analizzaTradeConGemini, buildGeminiReviewPrompt } from './utils/geminiReview';
import {
  fetchAndParseGoogleSheetTrades,
  generateGoogleSheetSourceId,
  parseGoogleSheetUrl,
} from './utils/googleSheets';
import {
  buildTradeCoreDuplicateKey,
  deduplicateImportedTrades,
  exportBackupJson,
  exportTradesCsv,
  parseBackupJsonContent,
  upsertImportedTrades,
} from './utils/importer';
import {
  deleteGoogleSheetAccountPairing,
  loadAccountCutoffTimestampPreference,
  loadActivePortfolioAssetsPreference,
  loadBacktestHighlightConfig,
  loadGoogleSheetAccountPairings,
  loadLanguagePreference,
  loadSelectedAccountIdPreference,
  saveAccountCutoffTimestampPreference,
  saveActivePortfolioAssetsPreference,
  saveBacktestHighlightConfig,
  saveGoogleSheetAccountPairing,
  saveLanguagePreference,
  saveSelectedAccountIdPreference,
} from './utils/storage';

export function App() {
  const [lang, setLang] = useState<Language>(() => loadLanguagePreference());
  const [selectedAccountId, setSelectedAccountId] = useState<SelectedAccountId>(
    () => loadSelectedAccountIdPreference(),
  );
  const [accountCutoffTimestamp, setAccountCutoffTimestamp] = useState<string>(
    () => loadAccountCutoffTimestampPreference(),
  );
  const [googleSheetAccountPairings, setGoogleSheetAccountPairings] = useState<
    Record<string, AccountId>
  >(() => loadGoogleSheetAccountPairings());
  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');
  const [selectedSetup, setSelectedSetup] = useState<string>('ALL');
  const [assetFilter, setAssetFilter] = useState<string>('ALL');
  const [activePortfolioAssets, setActivePortfolioAssets] = useState<string[] | null>(
    () => loadActivePortfolioAssetsPreference(),
  );
  const [panchinaExpanded, setPanchinaExpanded] = useState(false);
  const [portfolioFilterMode, setPortfolioFilterMode] = useState<
    'active_only' | 'all'
  >('active_only');
  const [customAssets, setCustomAssets] = useState<string[]>([]);

  const [backtestTrades, setBacktestTrades] = useState<TradeRecord[]>([]);
  const [liveTrades, setLiveTrades] = useState<TradeRecord[]>([]);
  const [missedTrades, setMissedTrades] = useState<TradeRecord[]>([]);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [outcomeFilter, setOutcomeFilter] = useState('ALL');
  const [reasonFilter, setReasonFilter] = useState('ALL');
  const [dashboardRangeMode, setDashboardRangeMode] = useState<
    'live_period' | 'all_backtest'
  >('live_period');
  const [dashboardPnlMode, setDashboardPnlMode] = useState<PnlDistributionMode>('monthly');
  const [selectedPnlPeriod, setSelectedPnlPeriod] = useState<string | null>(null);
  const [focusedMistakeFilter, setFocusedMistakeFilter] =
    useState<LastMistakeInfo | null>(null);

  // Backtest tab ("Database Backtest") date range & historical period comparison state
  const [btDatePreset, setBtDatePreset] = useState<BacktestDatePreset>('ALL');
  const [btCustomFrom, setBtCustomFrom] = useState<string>('');
  const [btCustomTo, setBtCustomTo] = useState<string>('');
  const [btCompareEnabled, setBtCompareEnabled] = useState<boolean>(false);
  const [btCompareMode, setBtCompareMode] = useState<BacktestCompareMode>('auto');
  const [btCompareFrom, setBtCompareFrom] = useState<string>('');
  const [btCompareTo, setBtCompareTo] = useState<string>('');
  const [btHighlightFromEnabled, setBtHighlightFromEnabled] = useState<boolean>(
    () => loadBacktestHighlightConfig().enabled,
  );
  const [btHighlightFromDate, setBtHighlightFromDate] = useState<string>(
    () => loadBacktestHighlightConfig().date,
  );

  useEffect(() => {
    saveBacktestHighlightConfig({
      enabled: btHighlightFromEnabled,
      date: btHighlightFromDate,
    });
  }, [btHighlightFromEnabled, btHighlightFromDate]);

  // Modals
  const [tradeModalOpen, setTradeModalOpen] = useState(false);
  const [tradeModalCategory, setTradeModalCategory] =
    useState<TradeCategory>('live');
  const [editingTrade, setEditingTrade] = useState<TradeRecord | null>(null);

  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importCategory, setImportCategory] =
    useState<TradeCategory>('backtest');

  const [googleSheets, setGoogleSheets] = useState<GoogleSheetSource[]>([]);
  const [googleSheetsModalOpen, setGoogleSheetsModalOpen] = useState(false);
  const [newAssetModalOpen, setNewAssetModalOpen] = useState(false);
  const [newAssetInitialSymbol, setNewAssetInitialSymbol] = useState('');
  const [cleaningDuplicates, setCleaningDuplicates] = useState(false);
  const [lastSyncedTrades, setLastSyncedTrades] = useState<TradeRecord[]>([]);
  const [showLastSyncedOnly, setShowLastSyncedOnly] = useState(false);
  const [lastSyncStats, setLastSyncStats] = useState<{
    added: number;
    updated?: number;
    skipped: number;
    label: string;
  } | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<TradeRecord | null>(null);
  const [deletingSingle, setDeletingSingle] = useState(false);
  const [accountUpdatingId, setAccountUpdatingId] = useState<string | null>(null);
  const [executionClassificationUpdatingId, setExecutionClassificationUpdatingId] =
    useState<string | null>(null);
  const [move100kTargetCategory, setMove100kTargetCategory] = useState<'live' | 'missed' | null>(null);
  const [moving100kBusy, setMoving100kBusy] = useState(false);
  const [resetSectionTarget, setResetSectionTarget] = useState<TradeCategory | null>(null);
  const [resetConfirmStep, setResetConfirmStep] = useState<1 | 2>(1);
  const [resettingSection, setResettingSection] = useState(false);

  const [geminiState, setGeminiState] = useState({
    isOpen: false,
    loading: false,
    serverSuccess: false,
    responseText: '',
    promptText: '',
  });

  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  // Firebase Auth & Firestore Cloud Sync
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [cloudSyncStatus, setCloudSyncStatus] = useState<'idle' | 'syncing' | 'synced'>('idle');
  const [fatalError, setFatalError] = useState<Error | null>(null);

  const cloudIdsRef = useRef<Set<string>>(new Set());
  const missedCloudIdsRef = useRef<Set<string>>(new Set());
  const activeTabRef = useRef<ActiveTab>(activeTab);
  const settingsRef = useRef<CloudUserSettings>({
    language: lang,
    activeTab: 'dashboard',
    selectedSetup,
    assetFilter,
    selectedAccountId,
    activePortfolioAssets,
    customAssets,
  });

  useEffect(() => {
    activeTabRef.current = activeTab;
    settingsRef.current = {
      language: lang,
      activeTab:
        activeTab === 'projection' ? settingsRef.current.activeTab : activeTab,
      selectedSetup,
      assetFilter,
      selectedAccountId,
      activePortfolioAssets,
      customAssets,
    };
  }, [lang, activeTab, selectedSetup, assetFilter, selectedAccountId, activePortfolioAssets, customAssets]);

  if (fatalError) {
    throw fatalError;
  }

  const t = TRANSLATIONS[lang];

  const syncSettingsPatch = (patch: Partial<CloudUserSettings>) => {
    const nextSettings: CloudUserSettings = {
      ...settingsRef.current,
      ...patch,
    };
    settingsRef.current = nextSettings;
    if (firebaseUser) {
      void saveUserSettingsInFirestore(firebaseUser.uid, nextSettings).catch((err) => {
        setFatalError(err instanceof Error ? err : new Error(String(err)));
      });
    }
  };

  const handleLanguageChange = (nextLang: Language) => {
    setLang(nextLang);
    saveLanguagePreference(nextLang);
    syncSettingsPatch({ language: nextLang });
  };

  const handleSelectedAccountChange = (nextAccountId: SelectedAccountId) => {
    const normalized = normalizeSelectedAccountId(nextAccountId);
    setSelectedAccountId(normalized);
    setFocusedMistakeFilter(null);
    saveSelectedAccountIdPreference(normalized);
    syncSettingsPatch({ selectedAccountId: normalized });
  };

  const handleAccountCutoffChange = (nextRaw: string) => {
    if (!nextRaw.trim()) return;
    const normalized = normalizeAccountCutoffTimestamp(nextRaw);
    setAccountCutoffTimestamp(normalized);
    saveAccountCutoffTimestampPreference(normalized);
  };

  const handleTabChange = (nextTab: ActiveTab) => {
    setFocusedMistakeFilter(null);
    if (nextTab !== 'backtest' && outcomeFilter === 'PARZIALE') {
      setOutcomeFilter('ALL');
    }
    setActiveTab(nextTab);
    if (nextTab !== 'projection') {
      syncSettingsPatch({ activeTab: nextTab });
    }
  };

  const handleLastMistakeClick = (mistake: LastMistakeInfo) => {
    setSearchQuery('');
    setOutcomeFilter('ALL');
    setReasonFilter('ALL');
    setFocusedMistakeFilter(mistake);
    setActiveTab(mistake.category);
    syncSettingsPatch({ activeTab: mistake.category });
  };

  const handleSetupChange = (nextSetup: string) => {
    setSelectedSetup(nextSetup);
    syncSettingsPatch({ selectedSetup: nextSetup });
  };

  const handleAssetFilterChange = (nextAsset: string) => {
    setAssetFilter(nextAsset);
    syncSettingsPatch({ assetFilter: nextAsset });
  };

  const handleTogglePortfolioAsset = (asset: string, allBacktestAssets: string[]) => {
    setPortfolioFilterMode('active_only');
    const normAsset = asset.trim().toUpperCase();
    const currentList =
      activePortfolioAssets === null ? allBacktestAssets : activePortfolioAssets;
    const currentSet = new Set(currentList.map((a) => a.trim().toUpperCase()));
    if (currentSet.has(normAsset)) {
      currentSet.delete(normAsset);
    } else {
      currentSet.add(normAsset);
    }
    const nextList = Array.from(currentSet).sort();
    setActivePortfolioAssets(nextList);
    saveActivePortfolioAssetsPreference(nextList);
    syncSettingsPatch({ activePortfolioAssets: nextList });
  };

  const handleSelectAllPortfolioAssets = () => {
    setPortfolioFilterMode('active_only');
    setActivePortfolioAssets(null);
    saveActivePortfolioAssetsPreference(null);
    syncSettingsPatch({ activePortfolioAssets: null });
  };

  const handleClearPortfolioAssets = () => {
    setPortfolioFilterMode('active_only');
    setActivePortfolioAssets([]);
    saveActivePortfolioAssetsPreference([]);
    syncSettingsPatch({ activePortfolioAssets: [] });
  };

  const registerCustomAssets = (
    rawAssets: string[],
    activateInPortfolio = false,
  ): string[] => {
    const normalizedIncoming = Array.from(
      new Set(
        rawAssets
          .map((a) => a.trim().toUpperCase().slice(0, 32))
          .filter(Boolean),
      ),
    );
    if (normalizedIncoming.length === 0) {
      return settingsRef.current.customAssets ?? [];
    }

    const currentCustom = settingsRef.current.customAssets ?? [];
    const customSet = new Set(currentCustom.map((a) => a.trim().toUpperCase()));
    let customChanged = false;
    normalizedIncoming.forEach((asset) => {
      if (!customSet.has(asset)) {
        customSet.add(asset);
        customChanged = true;
      }
    });

    const nextCustom = Array.from(customSet).sort().slice(0, 100);
    const patch: Partial<CloudUserSettings> = {};
    if (customChanged) {
      patch.customAssets = nextCustom;
      setCustomAssets(nextCustom);
    }

    if (
      activateInPortfolio &&
      Array.isArray(settingsRef.current.activePortfolioAssets)
    ) {
      const portfolioSet = new Set(
        settingsRef.current.activePortfolioAssets.map((a) =>
          a.trim().toUpperCase(),
        ),
      );
      let portfolioChanged = false;
      normalizedIncoming.forEach((asset) => {
        if (!portfolioSet.has(asset)) {
          portfolioSet.add(asset);
          portfolioChanged = true;
        }
      });
      if (portfolioChanged) {
        const nextPortfolio = Array.from(portfolioSet).sort().slice(0, 100);
        patch.activePortfolioAssets = nextPortfolio;
        setActivePortfolioAssets(nextPortfolio);
        saveActivePortfolioAssetsPreference(nextPortfolio);
      }
    }

    if (Object.keys(patch).length > 0) {
      syncSettingsPatch(patch);
    }
    return nextCustom;
  };

  const handleSaveNewAsset = async (payload: {
    asset: string;
    sheetUrl?: string;
    category: TradeCategory;
  }) => {
    if (!firebaseUser) {
      throw new Error('Devi essere autenticato per salvare un asset su Firebase.');
    }
    const cleanAsset = payload.asset.trim().toUpperCase().slice(0, 32);
    if (!cleanAsset) {
      throw new Error('Simbolo Asset non valido.');
    }

    if (payload.sheetUrl) {
      const parsedLink = parseGoogleSheetUrl(payload.sheetUrl);
      const duplicateSource = googleSheets.find(
        (s) =>
          s.spreadsheetId === parsedLink.spreadsheetId &&
          s.asset.trim().toUpperCase() === cleanAsset &&
          s.category === payload.category,
      );
      if (duplicateSource) {
        throw new Error(
          `Questo foglio Google è già collegato a ${cleanAsset}.`,
        );
      }
      const newSource: GoogleSheetSource = {
        id: generateGoogleSheetSourceId(),
        asset: cleanAsset,
        sheetUrl: parsedLink.canonicalUrl,
        spreadsheetId: parsedLink.spreadsheetId,
        category: payload.category,
        createdAt: Date.now(),
      };
      await saveGoogleSheetSourceInFirestore(firebaseUser.uid, newSource);
    }

    registerCustomAssets([cleanAsset], true);
    showToast(
      payload.sheetUrl
        ? `Asset ${cleanAsset} e collegamento Google Sheets salvati su Firebase.`
        : `Asset ${cleanAsset} registrato e salvato su Firebase.`,
    );
  };

  const showToast = (msg: string, duration = 4500) => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToast(msg);
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, duration);
  };

  const splitTradesByCategory = (all: TradeRecord[]) => {
    const bt: TradeRecord[] = [];
    const lv: TradeRecord[] = [];
    all.forEach((tr) => {
      if (tr.category === 'backtest') bt.push(tr);
      else if (tr.category === 'live') lv.push(tr);
    });
    return { bt, lv };
  };

  useEffect(() => {
    let active = true;
    let unsubTrades: (() => void) | null = null;
    let unsubMissedTrades: (() => void) | null = null;
    let unsubSettings: (() => void) | null = null;
    let unsubSheets: (() => void) | null = null;

    const unsubAuth = onAuthStateChanged(auth, async (user) => {
      unsubTrades?.();
      unsubTrades = null;
      unsubMissedTrades?.();
      unsubMissedTrades = null;
      unsubSettings?.();
      unsubSettings = null;
      unsubSheets?.();
      unsubSheets = null;

      if (!active) return;

      if (!user) {
        cloudIdsRef.current.clear();
        missedCloudIdsRef.current.clear();
        setBacktestTrades([]);
        setLiveTrades([]);
        setMissedTrades([]);
        setGoogleSheets([]);
        setActivePortfolioAssets(null);
        setCustomAssets([]);
        setFirebaseUser(null);
        setCloudSyncStatus('idle');
        setAuthReady(true);
        return;
      }

      setFirebaseUser(user);
      setAuthReady(true);
      setCloudSyncStatus('syncing');

      try {
        await ensureUserProfile(user);
        await migrateLegacyMissedTradesFromTradesCollection(user.uid);
      } catch (err) {
        if (active) {
          setFatalError(err instanceof Error ? err : new Error(String(err)));
        }
        return;
      }

      if (!active) return;

      let settingsInitialized = false;
      unsubSettings = subscribeUserSettings(
        user.uid,
        async (cloudSettings) => {
          if (!active) return;
          if (!cloudSettings) {
            if (!settingsInitialized) {
              settingsInitialized = true;
              try {
                await saveUserSettingsInFirestore(user.uid, settingsRef.current);
              } catch (err) {
                if (active) {
                  setFatalError(err instanceof Error ? err : new Error(String(err)));
                }
              }
            }
            return;
          }
          settingsInitialized = true;
          settingsRef.current = cloudSettings;
          setLang(cloudSettings.language);
          saveLanguagePreference(cloudSettings.language);
          if (activeTabRef.current !== 'projection') {
            setActiveTab(cloudSettings.activeTab);
          }
          setSelectedSetup(cloudSettings.selectedSetup);
          setAssetFilter(cloudSettings.assetFilter);
          if (cloudSettings.selectedAccountId) {
            const normalizedAcc = normalizeSelectedAccountId(cloudSettings.selectedAccountId);
            setSelectedAccountId(normalizedAcc);
            saveSelectedAccountIdPreference(normalizedAcc);
          }
          const syncedPortfolio = cloudSettings.activePortfolioAssets ?? null;
          setActivePortfolioAssets(syncedPortfolio);
          saveActivePortfolioAssetsPreference(syncedPortfolio);
          setCustomAssets(cloudSettings.customAssets ?? []);
        },
        (err) => {
          if (active) setFatalError(err);
        },
      );

      unsubTrades = subscribeUserTrades(
        user.uid,
        (cloudTrades) => {
          if (!active) return;

          cloudIdsRef.current = new Set(cloudTrades.map((tr) => tr.id));
          const { bt, lv } = splitTradesByCategory(cloudTrades);

          setBacktestTrades(sortTradesChronologically(bt));
          setLiveTrades(sortTradesChronologically(lv));
          setCloudSyncStatus('synced');
        },
        (err) => {
          if (active) setFatalError(err);
        },
      );
      unsubMissedTrades = subscribeUserMissedTrades(
        user.uid,
        (cloudMissed) => {
          if (!active) return;
          missedCloudIdsRef.current = new Set(cloudMissed.map((tr) => tr.id));
          setMissedTrades(sortTradesChronologically(cloudMissed));
          setCloudSyncStatus('synced');
        },
        (err) => {
          if (active) setFatalError(err);
        },
      );
      unsubSheets = subscribeUserGoogleSheets(
        user.uid,
        (sources) => {
          if (active) setGoogleSheets(sources);
        },
        (err) => {
          if (active) setFatalError(err);
        },
      );
    });

    return () => {
      active = false;
      unsubTrades?.();
      unsubMissedTrades?.();
      unsubSettings?.();
      unsubSheets?.();
      unsubAuth();
    };
  }, []);

  const handleLogout = async () => {
    setAuthBusy(true);
    try {
      await signOutFirebase();
      setTradeModalOpen(false);
      setImportModalOpen(false);
      setGoogleSheetsModalOpen(false);
      setDeleteTarget(null);
      setResetSectionTarget(null);
      setGeminiState((prev) => ({ ...prev, isOpen: false }));
    } catch {
      showToast(
        lang === 'en' ? 'Logout failed.' : 'Errore durante il logout.',
      );
    } finally {
      setAuthBusy(false);
    }
  };

  // Strict 5-strategy whitelist across all tabs and filters
  const customSetups = useMemo(() => {
    return ['S1', 'SSA', 'MUT', 'SBIL DOMINANCE REALE', 'SBIL INTRADOMINANCE'];
  }, []);

  const accountScopedLiveTrades = useMemo(() => {
    const validLive = liveTrades.filter((tr) => tr.category === 'live');
    if (selectedAccountId === 'all') return validLive;
    return validLive.filter(
      (tr) => normalizeExistingAccountId(tr.accountId) === selectedAccountId,
    );
  }, [liveTrades, selectedAccountId]);

  const accountScopedMissedTrades = useMemo(() => {
    const validMissed = missedTrades.filter((tr) => tr.category === 'missed');
    if (selectedAccountId === 'all') return validMissed;
    return validMissed.filter(
      (tr) => normalizeExistingAccountId(tr.accountId) === selectedAccountId,
    );
  }, [missedTrades, selectedAccountId]);

  const liveTradesEligibleFor100kMove = useMemo(
    () =>
      liveTrades.filter(
        (tr) =>
          tr.category === 'live' &&
          resolveAccountIdByCutoffTimestamp(
            tr.date,
            tr.entryTime,
            accountCutoffTimestamp,
          ) === DEFAULT_ACTIVE_ACCOUNT_ID &&
          normalizeExistingAccountId(tr.accountId) !== 'prop-100k-phase1',
      ),
    [liveTrades, accountCutoffTimestamp],
  );

  const missedTradesEligibleFor100kMove = useMemo(
    () =>
      missedTrades.filter(
        (tr) =>
          tr.category === 'missed' &&
          resolveAccountIdByCutoffTimestamp(
            tr.date,
            tr.entryTime,
            accountCutoffTimestamp,
          ) === DEFAULT_ACTIVE_ACCOUNT_ID &&
          normalizeExistingAccountId(tr.accountId) !== 'prop-100k-phase1',
      ),
    [missedTrades, accountCutoffTimestamp],
  );

  const liveOutperformanceMap = useMemo(
    () => evaluateLiveOutperformanceMap(liveTrades, backtestTrades),
    [liveTrades, backtestTrades],
  );

  const availableAssets = useMemo(() => {
    const sourcePool =
      activeTab === 'missed'
        ? accountScopedMissedTrades
        : [...backtestTrades, ...accountScopedLiveTrades];
    return Array.from(
      new Set([
        ...sourcePool.map((tr) => tr.asset.trim().toUpperCase()).filter(Boolean),
        ...customAssets.map((a) => a.trim().toUpperCase()).filter(Boolean),
        ...googleSheets
          .map((s) => s.asset.trim().toUpperCase())
          .filter(Boolean),
      ]),
    ).sort();
  }, [activeTab, backtestTrades, accountScopedLiveTrades, accountScopedMissedTrades, customAssets, googleSheets]);

  const filterBySetupAndAsset = (list: TradeRecord[]) => {
    return list.filter((tr) => {
      if (selectedSetup !== 'ALL') {
        const targetLower = selectedSetup.trim().toLowerCase();
        const s = (tr.setup || tr.strategy || '').trim().toLowerCase();
        if (s !== targetLower) return false;
      }
      if (assetFilter !== 'ALL') {
        if (tr.asset.trim().toUpperCase() !== assetFilter) return false;
      }
      return true;
    });
  };

  const filteredBacktest = useMemo(
    () =>
      filterBySetupAndAsset(backtestTrades).filter(
        (tr) => tr.category === 'backtest',
      ),
    [backtestTrades, selectedSetup, assetFilter],
  );
  const filteredLive = useMemo(
    () => filterBySetupAndAsset(accountScopedLiveTrades),
    [accountScopedLiveTrades, selectedSetup, assetFilter],
  );
  const filteredMissed = useMemo(
    () => filterBySetupAndAsset(accountScopedMissedTrades),
    [accountScopedMissedTrades, selectedSetup, assetFilter],
  );

  // Trade Non Presi is 100% standalone and never reads from Journal Reale or Backtest
  const missedStats = useMemo(
    () => calculateMissedStats(filteredMissed),
    [filteredMissed],
  );

  // Shared Active Portfolio Assets across Dashboard, Backtest, and Journal Reale (persisted in Firebase)
  const backtestPortfolioAssets = useMemo(
    () =>
      Array.from(
        new Set([
          ...backtestTrades
            .filter((tr) => tr.category === 'backtest')
            .map((tr) => tr.asset.trim().toUpperCase())
            .filter(Boolean),
          ...liveTrades
            .filter((tr) => tr.category === 'live')
            .map((tr) => tr.asset.trim().toUpperCase())
            .filter(Boolean),
          ...customAssets.map((a) => a.trim().toUpperCase()).filter(Boolean),
        ]),
      ).sort(),
    [backtestTrades, liveTrades, customAssets],
  );

  const backtestOnlyAssets = useMemo(
    () =>
      Array.from(
        new Set(
          backtestTrades
            .filter((tr) => tr.category === 'backtest')
            .map((tr) => tr.asset.trim().toUpperCase())
            .filter(Boolean),
        ),
      ).sort(),
    [backtestTrades],
  );

  const activePortfolioAssetSet = useMemo(
    () =>
      new Set(
        activePortfolioAssets === null
          ? backtestPortfolioAssets
          : activePortfolioAssets.map((a) => a.trim().toUpperCase()),
      ),
    [activePortfolioAssets, backtestPortfolioAssets],
  );

  const titolariAssets = useMemo(
    () => backtestPortfolioAssets.filter((a) => activePortfolioAssetSet.has(a)),
    [backtestPortfolioAssets, activePortfolioAssetSet],
  );

  const panchinaAssets = useMemo(
    () => backtestPortfolioAssets.filter((a) => !activePortfolioAssetSet.has(a)),
    [backtestPortfolioAssets, activePortfolioAssetSet],
  );

  const dashboardPortfolioBacktest = useMemo(() => {
    if (portfolioFilterMode === 'all') {
      return filteredBacktest;
    }
    return filteredBacktest.filter((tr) =>
      activePortfolioAssetSet.has(tr.asset.trim().toUpperCase()),
    );
  }, [filteredBacktest, activePortfolioAssetSet, portfolioFilterMode]);

  const dashboardPortfolioLive = useMemo(() => {
    if (
      portfolioFilterMode === 'all' ||
      (backtestPortfolioAssets.length === 0 && activePortfolioAssets === null)
    ) {
      return filteredLive;
    }
    return filteredLive.filter((tr) =>
      activePortfolioAssetSet.has(tr.asset.trim().toUpperCase()),
    );
  }, [
    filteredLive,
    activePortfolioAssetSet,
    backtestPortfolioAssets.length,
    activePortfolioAssets,
    portfolioFilterMode,
  ]);

  const dashboardPortfolioMissed = useMemo(() => {
    if (
      portfolioFilterMode === 'all' ||
      (backtestPortfolioAssets.length === 0 && activePortfolioAssets === null)
    ) {
      return filteredMissed;
    }
    return filteredMissed.filter((tr) =>
      activePortfolioAssetSet.has(tr.asset.trim().toUpperCase()),
    );
  }, [
    filteredMissed,
    activePortfolioAssetSet,
    backtestPortfolioAssets.length,
    activePortfolioAssets,
    portfolioFilterMode,
  ]);

  // Synchronized stats for Backtest & Journal Reale tabs honoring the shared Active Portfolio Assets bar
  const backtestStats = useMemo(
    () => calculatePerformanceStats(dashboardPortfolioBacktest),
    [dashboardPortfolioBacktest],
  );

  // Pure Backtest-only stats for Projection "Lettura Dashboard" mode (never includes Journal Reale or Trade Non Presi)
  const projectionBacktestStats = useMemo(
    () =>
      calculatePerformanceStats(
        backtestTrades.filter((tr) => tr.category === 'backtest'),
      ),
    [backtestTrades],
  );

  const liveTradesForStats = useMemo(
    () => dashboardPortfolioLive.filter((tr) => !isPausaLavoroTrade(tr)),
    [dashboardPortfolioLive],
  );

  const excludedTabLiveWorkPauseCount =
    dashboardPortfolioLive.length - liveTradesForStats.length;

  const liveStats = useMemo(
    () => calculatePerformanceStats(liveTradesForStats),
    [liveTradesForStats],
  );

  const lastSyncedIdSet = useMemo(
    () => new Set(lastSyncedTrades.map((tr) => tr.id)),
    [lastSyncedTrades],
  );

  const isLastSyncedFilterActive =
    showLastSyncedOnly && lastSyncedTrades.length > 0;

  const prop100kCutoffDate = useMemo(() => {
    const cutoffDatePart = accountCutoffTimestamp.slice(0, 10);
    if (selectedAccountId !== 'prop-100k-phase1') {
      return cutoffDatePart;
    }
    const validDates = accountScopedLiveTrades
      .map((tr) => tr.date)
      .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d));
    if (validDates.length === 0) {
      return cutoffDatePart;
    }
    return validDates.reduce((min, d) => (d < min ? d : min), validDates[0]);
  }, [accountScopedLiveTrades, selectedAccountId, accountCutoffTimestamp]);

  // Account-aware live start date per asset (YYYY-MM-DD) for aligned Dashboard comparison
  const liveStartDateByAsset = useMemo(() => {
    const earliestByAsset = new Map<string, string>();
    if (selectedAccountId === 'prop-100k-phase1') {
      backtestPortfolioAssets.forEach((asset) => {
        const assetKey = asset.trim().toUpperCase();
        if (assetKey) earliestByAsset.set(assetKey, prop100kCutoffDate);
      });
      if (assetFilter !== 'ALL') {
        const filterKey = assetFilter.trim().toUpperCase();
        if (filterKey) earliestByAsset.set(filterKey, prop100kCutoffDate);
      }
      accountScopedLiveTrades.forEach((tr) => {
        const assetKey = tr.asset.trim().toUpperCase();
        if (assetKey) earliestByAsset.set(assetKey, prop100kCutoffDate);
      });
      return earliestByAsset;
    }

    accountScopedLiveTrades.forEach((tr) => {
      const assetKey = tr.asset.trim().toUpperCase();
      if (!assetKey || !/^\d{4}-\d{2}-\d{2}$/.test(tr.date)) return;
      const currentEarliest = earliestByAsset.get(assetKey);
      if (!currentEarliest || tr.date < currentEarliest) {
        earliestByAsset.set(assetKey, tr.date);
      }
    });
    return earliestByAsset;
  }, [
    selectedAccountId,
    prop100kCutoffDate,
    backtestPortfolioAssets,
    assetFilter,
    accountScopedLiveTrades,
  ]);

  // Earliest visible live trade date (YYYY-MM-DD) among active portfolio assets for shared EquityChart timeline & header badge
  const liveStartDate = useMemo(() => {
    if (selectedAccountId === 'prop-100k-phase1') {
      return prop100kCutoffDate;
    }
    const validFilteredDates = dashboardPortfolioLive
      .map((tr) => tr.date)
      .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d));
    if (validFilteredDates.length > 0) {
      return validFilteredDates.reduce(
        (min, d) => (d < min ? d : min),
        validFilteredDates[0],
      );
    }
    return null;
  }, [selectedAccountId, prop100kCutoffDate, dashboardPortfolioLive]);

  const isLiveAligned = dashboardRangeMode === 'live_period';

  const dashboardBacktestTrades = useMemo(() => {
    if (!isLiveAligned) return dashboardPortfolioBacktest;
    if (selectedAccountId === 'prop-100k-phase1') {
      return dashboardPortfolioBacktest.filter(
        (tr) => /^\d{4}-\d{2}-\d{2}$/.test(tr.date) && tr.date >= prop100kCutoffDate,
      );
    }
    return dashboardPortfolioBacktest.filter((tr) => {
      const assetKey = tr.asset.trim().toUpperCase();
      const assetLiveStart = liveStartDateByAsset.get(assetKey);
      return assetLiveStart !== undefined && tr.date >= assetLiveStart;
    });
  }, [
    dashboardPortfolioBacktest,
    isLiveAligned,
    selectedAccountId,
    prop100kCutoffDate,
    liveStartDateByAsset,
  ]);

  const visibleDashboardBacktestTrades = useMemo(() => {
    if (isLastSyncedFilterActive) {
      return backtestTrades.filter(
        (tr) => tr.category === 'backtest' && lastSyncedIdSet.has(tr.id),
      );
    }
    return dashboardBacktestTrades;
  }, [
    isLastSyncedFilterActive,
    backtestTrades,
    lastSyncedIdSet,
    dashboardBacktestTrades,
  ]);

  const allAssetsDashboardBacktestTrades = useMemo(() => {
    if (isLastSyncedFilterActive) {
      return backtestTrades.filter(
        (tr) => tr.category === 'backtest' && lastSyncedIdSet.has(tr.id),
      );
    }
    return backtestTrades.filter((tr) => {
      if (tr.category !== 'backtest') return false;
      if (selectedSetup !== 'ALL') {
        const targetLower = selectedSetup.trim().toLowerCase();
        const s = (tr.setup || tr.strategy || '').trim().toLowerCase();
        if (s !== targetLower) return false;
      }
      const assetKey = tr.asset.trim().toUpperCase();
      if (portfolioFilterMode !== 'all' && !activePortfolioAssetSet.has(assetKey)) {
        return false;
      }
      if (isLiveAligned) {
        if (selectedAccountId === 'prop-100k-phase1') {
          return /^\d{4}-\d{2}-\d{2}$/.test(tr.date) && tr.date >= prop100kCutoffDate;
        }
        const assetLiveStart = liveStartDateByAsset.get(assetKey);
        if (assetLiveStart === undefined || tr.date < assetLiveStart) {
          return false;
        }
      }
      return true;
    });
  }, [
    isLastSyncedFilterActive,
    backtestTrades,
    lastSyncedIdSet,
    selectedSetup,
    portfolioFilterMode,
    activePortfolioAssetSet,
    isLiveAligned,
    selectedAccountId,
    prop100kCutoffDate,
    liveStartDateByAsset,
  ]);

  const visibleDashboardLiveTrades = useMemo(() => {
    if (isLastSyncedFilterActive) {
      return accountScopedLiveTrades.filter((tr) => lastSyncedIdSet.has(tr.id));
    }
    if (isLiveAligned && selectedAccountId === 'prop-100k-phase1') {
      return dashboardPortfolioLive.filter(
        (tr) => /^\d{4}-\d{2}-\d{2}$/.test(tr.date) && tr.date >= prop100kCutoffDate,
      );
    }
    return dashboardPortfolioLive;
  }, [
    isLastSyncedFilterActive,
    accountScopedLiveTrades,
    lastSyncedIdSet,
    isLiveAligned,
    selectedAccountId,
    prop100kCutoffDate,
    dashboardPortfolioLive,
  ]);

  // AKINATOR & PROP KEY METHOD: strictly Backtest-only across ALL assets (Titolari + Panchina).
  // Never restrict Akinator to active assets (Titolari); honor strategy/setup filter only.
  const akinatorBacktestTrades = useMemo(() => {
    return backtestTrades.filter((tr) => {
      if (tr.category !== 'backtest') return false;
      if (selectedSetup !== 'ALL') {
        const targetLower = selectedSetup.trim().toLowerCase();
        const s = (tr.setup || tr.strategy || '').trim().toLowerCase();
        if (s !== targetLower) return false;
      }
      return true;
    });
  }, [backtestTrades, selectedSetup]);

  const titolariBacktestTradesForLastWeeks = useMemo(() => {
    return akinatorBacktestTrades.filter((tr) =>
      activePortfolioAssetSet.has(tr.asset.trim().toUpperCase()),
    );
  }, [akinatorBacktestTrades, activePortfolioAssetSet]);

  const activePortfolioLiveTradesForLastWeeks = useMemo(() => {
    return accountScopedLiveTrades.filter((tr) => {
      if (isPausaLavoroTrade(tr)) return false;
      if (selectedSetup !== 'ALL') {
        const targetLower = selectedSetup.trim().toLowerCase();
        const s = (tr.setup || tr.strategy || '').trim().toLowerCase();
        if (s !== targetLower) return false;
      }
      const assetKey = tr.asset.trim().toUpperCase();
      if (!activePortfolioAssetSet.has(assetKey)) {
        return false;
      }
      return true;
    });
  }, [accountScopedLiveTrades, selectedSetup, activePortfolioAssetSet]);

  const dashboardLastWeeksAndLastKey = useMemo(
    () =>
      calculateLastWeeksAndLastKey(
        titolariBacktestTradesForLastWeeks,
        activePortfolioLiveTradesForLastWeeks,
      ),
    [titolariBacktestTradesForLastWeeks, activePortfolioLiveTradesForLastWeeks],
  );

  const dashboardBacktestStats = useMemo(
    () => calculatePerformanceStats(visibleDashboardBacktestTrades),
    [visibleDashboardBacktestTrades],
  );

  const visibleDashboardLiveTradesForStats = useMemo(
    () => visibleDashboardLiveTrades.filter((tr) => !isPausaLavoroTrade(tr)),
    [visibleDashboardLiveTrades],
  );

  const dashboardLiveStats = useMemo(
    () => calculatePerformanceStats(visibleDashboardLiveTradesForStats),
    [visibleDashboardLiveTradesForStats],
  );

  const liveAlignedBacktestTrades = useMemo(() => {
    if (isLastSyncedFilterActive) {
      return backtestTrades.filter(
        (tr) => tr.category === 'backtest' && lastSyncedIdSet.has(tr.id),
      );
    }
    if (selectedAccountId === 'prop-100k-phase1') {
      return dashboardPortfolioBacktest.filter(
        (tr) => /^\d{4}-\d{2}-\d{2}$/.test(tr.date) && tr.date >= prop100kCutoffDate,
      );
    }
    if (liveStartDateByAsset.size === 0) return [];
    return dashboardPortfolioBacktest.filter((tr) => {
      const assetKey = tr.asset.trim().toUpperCase();
      const assetLiveStart = liveStartDateByAsset.get(assetKey);
      return assetLiveStart !== undefined && tr.date >= assetLiveStart;
    });
  }, [
    isLastSyncedFilterActive,
    backtestTrades,
    lastSyncedIdSet,
    selectedAccountId,
    prop100kCutoffDate,
    dashboardPortfolioBacktest,
    liveStartDateByAsset,
  ]);

  const liveAlignedBacktestStats = useMemo(
    () => calculatePerformanceStats(liveAlignedBacktestTrades),
    [liveAlignedBacktestTrades],
  );

  const effectiveLiveComparisonStartDate = useMemo(() => {
    if (selectedAccountId === 'prop-100k-phase1') {
      return prop100kCutoffDate;
    }
    if (assetFilter !== 'ALL') {
      return liveStartDateByAsset.get(assetFilter.trim().toUpperCase()) ?? liveStartDate;
    }
    return liveStartDate;
  }, [selectedAccountId, prop100kCutoffDate, assetFilter, liveStartDateByAsset, liveStartDate]);

  const visibleDashboardCombinedTrades = useMemo(
    () => [...visibleDashboardBacktestTrades, ...visibleDashboardLiveTradesForStats],
    [visibleDashboardBacktestTrades, visibleDashboardLiveTradesForStats],
  );

  const liveAlignedMissedTrades = useMemo(() => {
    if (isLastSyncedFilterActive) {
      return accountScopedMissedTrades.filter((tr) => lastSyncedIdSet.has(tr.id));
    }
    if (selectedAccountId === 'prop-100k-phase1') {
      return dashboardPortfolioMissed.filter(
        (tr) => /^\d{4}-\d{2}-\d{2}$/.test(tr.date) && tr.date >= prop100kCutoffDate,
      );
    }
    if (!effectiveLiveComparisonStartDate) return [];
    return dashboardPortfolioMissed.filter((tr) => {
      const assetStart =
        liveStartDateByAsset.get(tr.asset.trim().toUpperCase()) ??
        effectiveLiveComparisonStartDate;
      return tr.date >= assetStart;
    });
  }, [
    isLastSyncedFilterActive,
    accountScopedMissedTrades,
    lastSyncedIdSet,
    selectedAccountId,
    prop100kCutoffDate,
    effectiveLiveComparisonStartDate,
    dashboardPortfolioMissed,
    liveStartDateByAsset,
  ]);

  const dashboardDisciplineMetrics = useMemo(
    () =>
      computeDisciplineMetrics({
        liveTrades: visibleDashboardLiveTrades,
        backtestTrades: liveAlignedBacktestTrades,
        missedTrades: liveAlignedMissedTrades,
        liveStats: dashboardLiveStats,
        backtestStats:
          liveStartDateByAsset.size > 0
            ? liveAlignedBacktestStats
            : dashboardBacktestStats,
        liveStartDateByAsset,
      }),
    [
      visibleDashboardLiveTrades,
      liveAlignedBacktestTrades,
      liveAlignedMissedTrades,
      dashboardLiveStats,
      liveStartDateByAsset,
      liveAlignedBacktestStats,
      dashboardBacktestStats,
    ],
  );

  useEffect(() => {
    if (!focusedMistakeFilter) return;
    const nextMistake = dashboardDisciplineMetrics.lastMistake;
    if (
      !nextMistake ||
      nextMistake.date !== focusedMistakeFilter.date ||
      nextMistake.category !== focusedMistakeFilter.category
    ) {
      setFocusedMistakeFilter(null);
      return;
    }
    const prevIds = focusedMistakeFilter.tradeIds;
    const nextIds = nextMistake.tradeIds;
    const idsChanged =
      prevIds.length !== nextIds.length ||
      prevIds.some((id, idx) => id !== nextIds[idx]);
    if (
      idsChanged ||
      nextMistake.primaryTradeId !== focusedMistakeFilter.primaryTradeId
    ) {
      setFocusedMistakeFilter(nextMistake);
    }
  }, [focusedMistakeFilter, dashboardDisciplineMetrics]);

  const dashboardWorkPauseComparison = useMemo(() => {
    const missedScope = isLiveAligned
      ? liveAlignedMissedTrades
      : dashboardPortfolioMissed;
    return extractWorkPauseComparison({
      backtestTrades: visibleDashboardBacktestTrades,
      liveTrades: visibleDashboardLiveTrades,
      missedTrades: missedScope,
    });
  }, [
    isLiveAligned,
    liveAlignedMissedTrades,
    dashboardPortfolioMissed,
    visibleDashboardBacktestTrades,
    visibleDashboardLiveTrades,
  ]);

  const dashboardWorkPauseStats = useMemo(
    () => calculatePerformanceStats(dashboardWorkPauseComparison.workPauseTrades),
    [dashboardWorkPauseComparison.workPauseTrades],
  );

  // Dedicated apples-to-apples alignment for "Matrice di Confronto Performance" and
  // its 3 paired InstitutionalMetricsPanel comparison sub-cards directly below it.
  // Does NOT alter Akinator or the main Backtest tab full-history dataset.
  const matrixLiveStartDate = useMemo(() => {
    const validDates = visibleDashboardLiveTrades
      .map((tr) => tr.date)
      .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d));
    if (validDates.length === 0) return null;
    return validDates.reduce((min, d) => (d < min ? d : min), validDates[0]);
  }, [visibleDashboardLiveTrades]);

  const matrixBacktestTrades = useMemo(() => {
    if (isLastSyncedFilterActive) {
      return backtestTrades.filter(
        (tr) => tr.category === 'backtest' && lastSyncedIdSet.has(tr.id),
      );
    }
    if (!matrixLiveStartDate) return [];
    return dashboardPortfolioBacktest.filter(
      (tr) =>
        /^\d{4}-\d{2}-\d{2}$/.test(tr.date) && tr.date >= matrixLiveStartDate,
    );
  }, [
    isLastSyncedFilterActive,
    backtestTrades,
    lastSyncedIdSet,
    matrixLiveStartDate,
    dashboardPortfolioBacktest,
  ]);

  const matrixBacktestStats = useMemo(
    () => calculatePerformanceStats(matrixBacktestTrades),
    [matrixBacktestTrades],
  );

  const matrixMissedTrades = useMemo(() => {
    if (isLastSyncedFilterActive) {
      return accountScopedMissedTrades.filter((tr) => lastSyncedIdSet.has(tr.id));
    }
    if (!matrixLiveStartDate) return [];
    return dashboardPortfolioMissed.filter(
      (tr) =>
        /^\d{4}-\d{2}-\d{2}$/.test(tr.date) && tr.date >= matrixLiveStartDate,
    );
  }, [
    isLastSyncedFilterActive,
    accountScopedMissedTrades,
    lastSyncedIdSet,
    matrixLiveStartDate,
    dashboardPortfolioMissed,
  ]);

  const matrixWorkPauseComparison = useMemo(
    () =>
      extractWorkPauseComparison({
        backtestTrades: matrixBacktestTrades,
        liveTrades: visibleDashboardLiveTrades,
        missedTrades: matrixMissedTrades,
      }),
    [matrixBacktestTrades, visibleDashboardLiveTrades, matrixMissedTrades],
  );

  const matrixWorkPauseStats = useMemo(
    () => calculatePerformanceStats(matrixWorkPauseComparison.workPauseTrades),
    [matrixWorkPauseComparison.workPauseTrades],
  );

  const { matrixWindowEndDate, matrixWindowWeeks } = useMemo(() => {
    if (!matrixLiveStartDate) {
      return { matrixWindowEndDate: null as string | null, matrixWindowWeeks: 0 };
    }
    let maxDate = matrixLiveStartDate;
    const considerDate = (d: string) => {
      if (/^\d{4}-\d{2}-\d{2}$/.test(d) && d > maxDate) {
        maxDate = d;
      }
    };
    matrixBacktestTrades.forEach((tr) => considerDate(tr.date));
    visibleDashboardLiveTrades.forEach((tr) => considerDate(tr.date));
    matrixWorkPauseComparison.workPauseTrades.forEach((tr) => considerDate(tr.date));
    return {
      matrixWindowEndDate: maxDate,
      matrixWindowWeeks: countMonFriCalendarWeeks(matrixLiveStartDate, maxDate),
    };
  }, [
    matrixLiveStartDate,
    matrixBacktestTrades,
    visibleDashboardLiveTrades,
    matrixWorkPauseComparison.workPauseTrades,
  ]);

  const effectiveSelectedPnlPeriod = useMemo(() => {
    const btSource =
      liveStartDateByAsset.size > 0
        ? liveAlignedBacktestStats
        : dashboardBacktestStats;
    const btBuckets =
      dashboardPnlMode === 'monthly'
        ? btSource.monthlyBuckets
        : dashboardPnlMode === 'weekly'
          ? btSource.weeklyBuckets
          : btSource.dailyBuckets;
    const liveBuckets =
      dashboardPnlMode === 'monthly'
        ? dashboardLiveStats.monthlyBuckets
        : dashboardPnlMode === 'weekly'
          ? dashboardLiveStats.weeklyBuckets
          : dashboardLiveStats.dailyBuckets;
    const allPeriods = Array.from(
      new Set([...btBuckets.map((b) => b.period), ...liveBuckets.map((b) => b.period)]),
    ).sort((a, b) => a.localeCompare(b));
    const visiblePeriods =
      dashboardPnlMode === 'daily' ? allPeriods.slice(-45) : allPeriods;
    if (selectedPnlPeriod && visiblePeriods.includes(selectedPnlPeriod)) {
      return selectedPnlPeriod;
    }
    return visiblePeriods[visiblePeriods.length - 1] ?? null;
  }, [
    dashboardPnlMode,
    liveStartDateByAsset.size,
    liveAlignedBacktestStats,
    dashboardBacktestStats,
    dashboardLiveStats.monthlyBuckets,
    dashboardLiveStats.weeklyBuckets,
    dashboardLiveStats.dailyBuckets,
    selectedPnlPeriod,
  ]);

  const effectiveSelectedPnlPeriodLabel = useMemo(() => {
    if (!effectiveSelectedPnlPeriod) return null;
    return formatPeriodLabels(effectiveSelectedPnlPeriod, dashboardPnlMode, lang).full;
  }, [effectiveSelectedPnlPeriod, dashboardPnlMode, lang]);

  // Portfolio Rotation Alert: monitor unselected Backtest assets over the last 30 days
  const portfolioRotationAlert = useMemo(() => {
    if (backtestOnlyAssets.length === 0) return null;

    let latestDate = '';
    for (const tr of backtestTrades) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(tr.date) && tr.date > latestDate) {
        latestDate = tr.date;
      }
    }
    for (const tr of liveTrades) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(tr.date) && tr.date > latestDate) {
        latestDate = tr.date;
      }
    }
    if (!latestDate) return null;

    const refMs = Date.parse(`${latestDate}T00:00:00Z`);
    if (!Number.isFinite(refMs)) return null;
    const windowStart = new Date(refMs - 30 * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);

    const netRByAsset = new Map<string, number>();
    for (const asset of backtestOnlyAssets) {
      netRByAsset.set(asset, 0);
    }

    for (const tr of backtestTrades) {
      if (tr.category !== 'backtest') continue;
      if (
        selectedSetup !== 'ALL' &&
        (tr.setup || tr.strategy || '').trim().toLowerCase() !==
          selectedSetup.trim().toLowerCase()
      ) {
        continue;
      }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(tr.date)) continue;
      if (tr.date < windowStart || tr.date > latestDate) continue;

      const assetKey = tr.asset.trim().toUpperCase();
      if (!assetKey) continue;
      const delta = Number.isFinite(tr.netR) ? tr.netR : 0;
      netRByAsset.set(assetKey, (netRByAsset.get(assetKey) ?? 0) + delta);
    }

    const selectedAssets = backtestOnlyAssets
      .filter((asset) => activePortfolioAssetSet.has(asset))
      .map((asset) => ({ asset, netR: roundTo(netRByAsset.get(asset) ?? 0, 2) }));

    const unselectedAssets = backtestOnlyAssets
      .filter((asset) => !activePortfolioAssetSet.has(asset))
      .map((asset) => ({ asset, netR: roundTo(netRByAsset.get(asset) ?? 0, 2) }));

    if (selectedAssets.length === 0 || unselectedAssets.length === 0) return null;

    const weakestSelected = selectedAssets.reduce((min, cur) =>
      cur.netR < min.netR ? cur : min,
    );

    const qualifying = unselectedAssets
      .filter((item) => item.netR > 5 && item.netR > weakestSelected.netR)
      .sort((a, b) => b.netR - a.netR)
      .map((item) => ({
        asset: item.asset,
        netR: item.netR,
        comparedAsset: weakestSelected.asset,
        comparedNetR: weakestSelected.netR,
      }));

    if (qualifying.length === 0) return null;

    return {
      windowStart,
      latestDate,
      opportunities: qualifying,
    };
  }, [
    backtestOnlyAssets,
    backtestTrades,
    liveTrades,
    selectedSetup,
    activePortfolioAssetSet,
  ]);

  const applySearchAndSubFilters = useCallback(
    (list: TradeRecord[], mode: 'backtest' | 'live' | 'missed') => {
      const q = searchQuery.trim().toLowerCase();
      return list.filter((tr) => {
        if (
          mode !== 'missed' &&
          outcomeFilter !== 'ALL' &&
          tr.outcome !== outcomeFilter
        ) {
          return false;
        }
        if (
          mode === 'missed' &&
          reasonFilter !== 'ALL' &&
          tr.missedReason !== reasonFilter
        ) {
          return false;
        }
        if (q) {
          const hay = `${tr.asset} ${tr.setup} ${tr.notes ?? ''} ${tr.missedReason ?? ''} ${tr.bias}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
    },
    [searchQuery, outcomeFilter, reasonFilter],
  );

  // Permanent Firebase Cloud persistence handlers
  const handleSaveTrade = async (
    saved: TradeRecord,
    previousCategory?: TradeCategory,
  ) => {
    if (!firebaseUser) {
      throw new Error('Devi essere autenticato per salvare su Firebase.');
    }

    let nextBt = backtestTrades;
    let nextLive = liveTrades;
    let nextMissed = missedTrades;

    if (previousCategory && previousCategory !== saved.category) {
      if (previousCategory === 'backtest') {
        nextBt = backtestTrades.filter((x) => x.id !== saved.id);
      } else if (previousCategory === 'live') {
        nextLive = liveTrades.filter((x) => x.id !== saved.id);
      } else {
        nextMissed = missedTrades.filter((x) => x.id !== saved.id);
      }
    }

    const upsert = (arr: TradeRecord[]) => {
      const exists = arr.some((x) => x.id === saved.id);
      return exists ? arr.map((x) => (x.id === saved.id ? saved : x)) : [...arr, saved];
    };

    if (saved.category === 'backtest') {
      nextBt = upsert(nextBt);
    } else if (saved.category === 'live') {
      nextLive = upsert(nextLive);
    } else {
      nextMissed = upsert(nextMissed);
    }

    if (saved.category === 'missed') {
      const isExistingMissed = missedCloudIdsRef.current.has(saved.id);
      await upsertMissedTradeInFirestore(firebaseUser.uid, saved, isExistingMissed);
      missedCloudIdsRef.current.add(saved.id);
      if (
        previousCategory &&
        previousCategory !== 'missed' &&
        cloudIdsRef.current.has(saved.id)
      ) {
        await deleteTradeInFirestore(firebaseUser.uid, saved.id);
        cloudIdsRef.current.delete(saved.id);
      }
    } else {
      const isExistingInCloud = cloudIdsRef.current.has(saved.id);
      await upsertTradeInFirestore(firebaseUser.uid, saved, isExistingInCloud);
      cloudIdsRef.current.add(saved.id);
      if (previousCategory === 'missed' && missedCloudIdsRef.current.has(saved.id)) {
        await deleteMissedTradeInFirestore(firebaseUser.uid, saved.id);
        missedCloudIdsRef.current.delete(saved.id);
      }
    }

    setBacktestTrades(nextBt);
    setLiveTrades(nextLive);
    setMissedTrades(nextMissed);

    showToast(`${saved.asset} (${saved.setup}) — ${formatR(saved.netR)}`);
  };

  const handleQuickChangeTradeAccount = async (
    trade: TradeRecord,
    nextAccountId: AccountId,
  ) => {
    if (!firebaseUser) {
      showToast(
        lang === 'en'
          ? 'You must be signed in to update Firebase.'
          : 'Devi essere autenticato per aggiornare Firebase.',
      );
      return;
    }
    const updatedTrade: TradeRecord = {
      ...trade,
      accountId: nextAccountId,
    };
    setAccountUpdatingId(trade.id);
    try {
      if (trade.category === 'missed') {
        const isExisting = missedCloudIdsRef.current.has(trade.id);
        await upsertMissedTradeInFirestore(firebaseUser.uid, updatedTrade, isExisting);
        missedCloudIdsRef.current.add(trade.id);
        setMissedTrades((prev) =>
          prev.map((x) => (x.id === trade.id ? updatedTrade : x)),
        );
      } else {
        const isExisting = cloudIdsRef.current.has(trade.id);
        await upsertTradeInFirestore(firebaseUser.uid, updatedTrade, isExisting);
        cloudIdsRef.current.add(trade.id);
        setLiveTrades((prev) =>
          prev.map((x) => (x.id === trade.id ? updatedTrade : x)),
        );
      }
      const accLabel =
        TRADING_ACCOUNTS.find((a) => a.id === nextAccountId)?.label ?? nextAccountId;
      showToast(`${trade.asset} (${formatDisplayDate(trade.date)}) → ${accLabel}`);
    } catch (err) {
      setFatalError(err instanceof Error ? err : new Error(String(err)));
    } finally {
      setAccountUpdatingId(null);
    }
  };

  const handleQuickChangeExecutionClassification = async (
    trade: TradeRecord,
    nextClassification: ExecutionClassification,
  ) => {
    if (trade.category === 'backtest') return;
    if (!firebaseUser) {
      showToast(
        lang === 'en'
          ? 'You must be signed in to update Firebase.'
          : 'Devi essere autenticato per aggiornare Firebase.',
      );
      return;
    }
    const updatedTrade: TradeRecord = {
      ...trade,
      executionClassification: nextClassification,
    };
    setExecutionClassificationUpdatingId(trade.id);
    try {
      if (trade.category === 'missed') {
        const isExisting = missedCloudIdsRef.current.has(trade.id);
        await upsertMissedTradeInFirestore(firebaseUser.uid, updatedTrade, isExisting);
        missedCloudIdsRef.current.add(trade.id);
        setMissedTrades((prev) =>
          prev.map((x) => (x.id === trade.id ? updatedTrade : x)),
        );
      } else {
        const isExisting = cloudIdsRef.current.has(trade.id);
        await upsertTradeInFirestore(firebaseUser.uid, updatedTrade, isExisting);
        cloudIdsRef.current.add(trade.id);
        setLiveTrades((prev) =>
          prev.map((x) => (x.id === trade.id ? updatedTrade : x)),
        );
      }
      const classLabel =
        nextClassification === 'feed_variance'
          ? 'Broker Tick / Spread Variance'
          : nextClassification === 'error'
            ? 'Human Error'
            : nextClassification === 'outperformance'
              ? 'Outperformance (+R)'
              : 'None / Exact Match';
      showToast(`${trade.asset} (${formatDisplayDate(trade.date)}) → ${classLabel}`);
    } catch (err) {
      setFatalError(err instanceof Error ? err : new Error(String(err)));
    } finally {
      setExecutionClassificationUpdatingId(null);
    }
  };

  const handleConfirmMovePostCutoffTo100k = async () => {
    if (!move100kTargetCategory || moving100kBusy || !firebaseUser) return;
    const targetList =
      move100kTargetCategory === 'missed'
        ? missedTradesEligibleFor100kMove
        : liveTradesEligibleFor100kMove;
    if (targetList.length === 0) {
      setMove100kTargetCategory(null);
      return;
    }

    setMoving100kBusy(true);
    try {
      const updatedRecords = targetList.map((tr) => ({
        ...tr,
        accountId: DEFAULT_ACTIVE_ACCOUNT_ID,
      }));
      const updatedById = new Map(updatedRecords.map((tr) => [tr.id, tr]));

      if (move100kTargetCategory === 'missed') {
        const toUpdate = updatedRecords.filter((tr) =>
          missedCloudIdsRef.current.has(tr.id),
        );
        const toCreate = updatedRecords.filter(
          (tr) => !missedCloudIdsRef.current.has(tr.id),
        );
        if (toUpdate.length > 0) {
          await batchUpdateMissedTradesInFirestore(firebaseUser.uid, toUpdate);
        }
        if (toCreate.length > 0) {
          await batchCreateMissedTradesInFirestore(firebaseUser.uid, toCreate);
          toCreate.forEach((tr) => missedCloudIdsRef.current.add(tr.id));
        }
        setMissedTrades((prev) => prev.map((tr) => updatedById.get(tr.id) ?? tr));
      } else {
        const toUpdate = updatedRecords.filter((tr) => cloudIdsRef.current.has(tr.id));
        const toCreate = updatedRecords.filter((tr) => !cloudIdsRef.current.has(tr.id));
        if (toUpdate.length > 0) {
          await batchUpdateTradesInFirestore(firebaseUser.uid, toUpdate);
        }
        if (toCreate.length > 0) {
          await batchCreateTradesInFirestore(firebaseUser.uid, toCreate);
          toCreate.forEach((tr) => cloudIdsRef.current.add(tr.id));
        }
        setLiveTrades((prev) => prev.map((tr) => updatedById.get(tr.id) ?? tr));
      }

      const count = updatedRecords.length;
      const cutoffDateFormatted = formatDisplayDate(accountCutoffTimestamp.slice(0, 10));
      const cutoffTimePart = accountCutoffTimestamp.slice(11, 16);
      const cutoffDisplay =
        cutoffTimePart && cutoffTimePart !== '00:00'
          ? `${cutoffDateFormatted} ${cutoffTimePart}`
          : cutoffDateFormatted;
      setMove100kTargetCategory(null);
      showToast(
        lang === 'en'
          ? `${count} trade${count === 1 ? '' : 's'} (>= ${cutoffDisplay}) moved to 100k - Phase 1.`
          : `${count} trade (>= ${cutoffDisplay}) spostati su 100k - Phase 1.`,
      );
    } catch (err) {
      setFatalError(err instanceof Error ? err : new Error(String(err)));
    } finally {
      setMoving100kBusy(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deletingSingle || !firebaseUser) return;
    const targetToDelete = deleteTarget;
    setDeletingSingle(true);
    try {
      if (targetToDelete.category === 'missed') {
        await deleteMissedTradeInFirestore(firebaseUser.uid, targetToDelete.id);
        missedCloudIdsRef.current.delete(targetToDelete.id);
        setMissedTrades((prev) => prev.filter((x) => x.id !== targetToDelete.id));
      } else {
        await deleteTradeInFirestore(firebaseUser.uid, targetToDelete.id);
        cloudIdsRef.current.delete(targetToDelete.id);

        if (targetToDelete.category === 'backtest') {
          setBacktestTrades((prev) => prev.filter((x) => x.id !== targetToDelete.id));
        } else {
          setLiveTrades((prev) => prev.filter((x) => x.id !== targetToDelete.id));
        }
      }
      setDeleteTarget(null);
    } catch (err) {
      setFatalError(err instanceof Error ? err : new Error(String(err)));
    } finally {
      setDeletingSingle(false);
    }
  };

  const mergeUpsertedTrades = (
    prev: TradeRecord[],
    added: TradeRecord[],
    updated: TradeRecord[],
  ): TradeRecord[] => {
    if (added.length === 0 && updated.length === 0) {
      return sortTradesChronologically(prev);
    }
    const updatedById = new Map(updated.map((tr) => [tr.id, tr]));
    const byId = new Map<string, TradeRecord>();
    for (const tr of prev) {
      byId.set(tr.id, updatedById.get(tr.id) ?? tr);
    }
    for (const tr of updated) {
      if (!byId.has(tr.id)) byId.set(tr.id, tr);
    }
    for (const tr of added) {
      if (!byId.has(tr.id)) byId.set(tr.id, tr);
    }
    return sortTradesChronologically(Array.from(byId.values()));
  };

  const normalizeImportedCategory = (
    trades: TradeRecord[],
    category: TradeCategory,
    fallbackAccountId?: AccountId,
  ): TradeRecord[] =>
    trades.map((t) => {
      if (category === 'missed') {
        return {
          ...t,
          category: 'missed' as const,
          accountId: t.accountId
            ? normalizeExistingAccountId(t.accountId)
            : fallbackAccountId === ARCHIVED_ACCOUNT_ID
              ? ARCHIVED_ACCOUNT_ID
              : resolveAccountIdByCutoffTimestamp(
                  t.date,
                  t.entryTime,
                  accountCutoffTimestamp,
                ),
          isMissed: true,
        };
      }
      if (category === 'backtest') {
        return {
          ...t,
          category: 'backtest' as const,
          accountId: undefined,
          executionClassification: undefined,
          isMissed: false,
          missedReason: undefined,
        };
      }
      return {
        ...t,
        category: 'live' as const,
        accountId: t.accountId
          ? normalizeExistingAccountId(t.accountId)
          : fallbackAccountId === ARCHIVED_ACCOUNT_ID
            ? ARCHIVED_ACCOUNT_ID
            : resolveAccountIdByCutoffTimestamp(
                t.date,
                t.entryTime,
                accountCutoffTimestamp,
              ),
        isMissed: false,
        missedReason: undefined,
      };
    });

  const handleImportTrades = async (imported: TradeRecord[]) => {
    if (!firebaseUser) {
      showToast('Errore: effettua il login per importare su Firebase.');
      return;
    }

    let existingPool: TradeRecord[] = [];
    try {
      if (importCategory === 'missed') {
        existingPool = await fetchUserMissedTradesFromFirestore(firebaseUser.uid);
      } else {
        const dbTrades = await fetchUserTradesFromFirestore(firebaseUser.uid);
        existingPool = dbTrades.filter((tr) => tr.category === importCategory);
      }
    } catch (err) {
      setFatalError(err instanceof Error ? err : new Error(String(err)));
      return;
    }

    const {
      addedTrades,
      updatedTrades,
      unchangedCount,
    } = upsertImportedTrades(existingPool, imported);

    const addedToSync = normalizeImportedCategory(addedTrades, importCategory);
    const updatedToSync = normalizeImportedCategory(updatedTrades, importCategory);

    if (addedToSync.length > 0 || updatedToSync.length > 0) {
      try {
        if (importCategory === 'missed') {
          if (addedToSync.length > 0) {
            await batchCreateMissedTradesInFirestore(firebaseUser.uid, addedToSync);
            addedToSync.forEach((tr) => missedCloudIdsRef.current.add(tr.id));
          }
          if (updatedToSync.length > 0) {
            await batchUpdateMissedTradesInFirestore(firebaseUser.uid, updatedToSync);
            updatedToSync.forEach((tr) => missedCloudIdsRef.current.add(tr.id));
          }
        } else {
          if (addedToSync.length > 0) {
            await batchCreateTradesInFirestore(firebaseUser.uid, addedToSync);
            addedToSync.forEach((tr) => cloudIdsRef.current.add(tr.id));
          }
          if (updatedToSync.length > 0) {
            await batchUpdateTradesInFirestore(firebaseUser.uid, updatedToSync);
            updatedToSync.forEach((tr) => cloudIdsRef.current.add(tr.id));
          }
        }
      } catch (err) {
        setFatalError(err instanceof Error ? err : new Error(String(err)));
        return;
      }

      if (importCategory === 'missed') {
        setMissedTrades((prev) =>
          mergeUpsertedTrades(prev, addedToSync, updatedToSync),
        );
      } else if (importCategory === 'backtest') {
        setBacktestTrades((prev) =>
          mergeUpsertedTrades(prev, addedToSync, updatedToSync),
        );
      } else {
        setLiveTrades((prev) =>
          mergeUpsertedTrades(prev, addedToSync, updatedToSync),
        );
      }
    }

    const syncedBatch = [...addedToSync, ...updatedToSync];
    if (syncedBatch.length > 0) {
      setLastSyncedTrades(syncedBatch);
      setLastSyncStats({
        added: addedToSync.length,
        updated: updatedToSync.length,
        skipped: unchangedCount,
        label:
          importCategory === 'backtest'
            ? 'Backtest (File)'
            : importCategory === 'missed'
              ? 'Trade Non Presi (File)'
              : 'Journal Reale (File)',
      });
    }

    const perStrategy: Record<string, number> = {};
    let totalNetR = 0;
    syncedBatch.forEach((tr) => {
      const key = tr.setup || tr.strategy || 'S1';
      perStrategy[key] = (perStrategy[key] ?? 0) + 1;
      totalNetR += Number.isFinite(tr.netR) ? tr.netR : 0;
    });
    const breakdown = Object.entries(perStrategy)
      .map(([strategy, count]) => `${strategy} (${count})`)
      .join(', ');

    const roundedR = roundTo(totalNetR, 2);
    const formattedTotalR = `${roundedR > 0 ? '+' : ''}${Number.isInteger(roundedR) ? roundedR : roundedR.toFixed(2)} R`;

    const baseSummary =
      lang === 'en'
        ? `Import complete: ${addedToSync.length} new, ${updatedToSync.length} updated, ${unchangedCount} unchanged`
        : lang === 'es'
          ? `Importación completada: ${addedToSync.length} nuevas, ${updatedToSync.length} actualizadas, ${unchangedCount} sin cambios`
          : `Importazione completata: ${addedToSync.length} nuove, ${updatedToSync.length} aggiornate, ${unchangedCount} invariate`;

    const details =
      syncedBatch.length > 0
        ? ` | Totale: ${formattedTotalR} (${breakdown})`
        : '';

    // Auto-detect and register any new asset names from imported CSV/Excel trades
    const knownAssetsBefore = new Set(
      [...backtestTrades, ...liveTrades]
        .map((tr) => tr.asset.trim().toUpperCase())
        .filter(Boolean),
    );
    const detectedImportAssets = Array.from(
      new Set(imported.map((tr) => tr.asset.trim().toUpperCase()).filter(Boolean)),
    );
    if (detectedImportAssets.length > 0) {
      const newToActivate =
        importCategory === 'missed'
          ? []
          : detectedImportAssets.filter((a) => !knownAssetsBefore.has(a));
      const keepInactive = detectedImportAssets.filter(
        (a) => !newToActivate.includes(a),
      );
      if (newToActivate.length > 0) {
        registerCustomAssets(newToActivate, true);
      }
      if (keepInactive.length > 0) {
        registerCustomAssets(keepInactive, false);
      }
    }

    showToast(`${baseSummary}${details}`, 9000);
  };

  const handleAddGoogleSheetSource = async (
    source: GoogleSheetSource,
    targetAccountId: AccountId = DEFAULT_ACTIVE_ACCOUNT_ID,
  ) => {
    if (!firebaseUser) return;
    await saveGoogleSheetSourceInFirestore(firebaseUser.uid, source);
    if (source.category !== 'backtest') {
      setGoogleSheetAccountPairings(
        saveGoogleSheetAccountPairing(source.id, targetAccountId),
      );
    }
    registerCustomAssets([source.asset], true);
    showToast(`Collegamento ${source.asset} salvato su Firebase.`);
  };

  const handleDeleteGoogleSheetSource = async (source: GoogleSheetSource) => {
    if (!firebaseUser) return;
    await deleteGoogleSheetSourceInFirestore(firebaseUser.uid, source.id);
    setGoogleSheetAccountPairings(deleteGoogleSheetAccountPairing(source.id));
    showToast(`Collegamento ${source.asset} rimosso.`);
  };

  const buildCategoryPoolMap = (
    tradesList: TradeRecord[],
  ): Record<TradeCategory, TradeRecord[]> => {
    const map: Record<TradeCategory, TradeRecord[]> = {
      backtest: [],
      live: [],
      missed: [],
    };
    tradesList.forEach((tr) => {
      map[tr.category].push(tr);
    });
    return map;
  };

  const runGoogleSheetSyncForSource = async (
    source: GoogleSheetSource,
    existingPoolByCategory: Record<TradeCategory, TradeRecord[]>,
    skipFirestoreQuery = false,
    targetAccountId: AccountId = DEFAULT_ACTIVE_ACCOUNT_ID,
  ): Promise<{
    outcome: AssetSyncOutcome;
    addedBt: TradeRecord[];
    updatedBt: TradeRecord[];
    addedLive: TradeRecord[];
    updatedLive: TradeRecord[];
    addedMissed: TradeRecord[];
    updatedMissed: TradeRecord[];
  }> => {
    const fetched = await fetchAndParseGoogleSheetTrades(source, {
      accountCutoffTimestamp,
      defaultAccountId: targetAccountId,
    });
    const targetCollection =
      source.category === 'missed' ? 'missedTrades' : 'trades';

    if (firebaseUser && !skipFirestoreQuery) {
      const snapshot = await fetchExistingFirestoreTradesAndIds(
        firebaseUser.uid,
        targetCollection,
      );
      if (targetCollection === 'missedTrades') {
        existingPoolByCategory.missed = snapshot.trades.filter(
          (tr) => tr.category === 'missed',
        );
      } else {
        existingPoolByCategory.backtest = snapshot.trades.filter(
          (tr) => tr.category === 'backtest',
        );
        existingPoolByCategory.live = snapshot.trades.filter(
          (tr) => tr.category === 'live',
        );
      }
    }

    const incomingNormalized = normalizeImportedCategory(
      fetched.trades,
      source.category,
      targetAccountId,
    );
    const {
      addedTrades,
      updatedTrades,
      unchangedCount,
    } = upsertImportedTrades(
      existingPoolByCategory[source.category],
      incomingNormalized,
    );

    const addedNormalized = normalizeImportedCategory(
      addedTrades,
      source.category,
      targetAccountId,
    );
    const updatedNormalized = normalizeImportedCategory(
      updatedTrades,
      source.category,
      targetAccountId,
    );

    existingPoolByCategory[source.category] = mergeUpsertedTrades(
      existingPoolByCategory[source.category],
      addedNormalized,
      updatedNormalized,
    );

    const addedBt = source.category === 'backtest' ? addedNormalized : [];
    const updatedBt = source.category === 'backtest' ? updatedNormalized : [];
    const addedLive = source.category === 'live' ? addedNormalized : [];
    const updatedLive = source.category === 'live' ? updatedNormalized : [];
    const addedMissed = source.category === 'missed' ? addedNormalized : [];
    const updatedMissed = source.category === 'missed' ? updatedNormalized : [];

    const newMainTradesForCloud = [...addedBt, ...addedLive];
    const updatedMainTradesForCloud = [...updatedBt, ...updatedLive];

    if (firebaseUser && newMainTradesForCloud.length > 0) {
      newMainTradesForCloud.forEach((tr) => cloudIdsRef.current.add(tr.id));
      await batchCreateTradesInFirestore(firebaseUser.uid, newMainTradesForCloud);
    }
    if (firebaseUser && updatedMainTradesForCloud.length > 0) {
      updatedMainTradesForCloud.forEach((tr) => cloudIdsRef.current.add(tr.id));
      await batchUpdateTradesInFirestore(
        firebaseUser.uid,
        updatedMainTradesForCloud,
      );
    }
    if (firebaseUser && addedMissed.length > 0) {
      addedMissed.forEach((tr) => missedCloudIdsRef.current.add(tr.id));
      await batchCreateMissedTradesInFirestore(firebaseUser.uid, addedMissed);
    }
    if (firebaseUser && updatedMissed.length > 0) {
      updatedMissed.forEach((tr) => missedCloudIdsRef.current.add(tr.id));
      await batchUpdateMissedTradesInFirestore(firebaseUser.uid, updatedMissed);
    }

    const newCount = addedNormalized.length;
    const updatedCount = updatedNormalized.length;
    const shortStatus = `${unchangedCount} inv. + ${updatedCount} agg. + ${newCount} nuovi`;
    const summaryMsg = `Sync (${source.asset}): ${shortStatus}`;
    if (firebaseUser) {
      await updateGoogleSheetSyncStatusInFirestore(
        firebaseUser.uid,
        source.id,
        Date.now(),
        shortStatus,
      );
    }

    const tabsScanned =
      fetched.matchedTabs.length > 0
        ? fetched.matchedTabs.map((m) => `${m.strategy} (${m.rowCount})`)
        : fetched.sheetNames;

    return {
      outcome: {
        sourceId: source.id,
        asset: source.asset,
        status: 'success',
        added: newCount,
        updated: updatedCount,
        skipped: unchangedCount,
        tabsScanned,
        message: summaryMsg,
      },
      addedBt,
      updatedBt,
      addedLive,
      updatedLive,
      addedMissed,
      updatedMissed,
    };
  };

  const handleSyncSingleGoogleSheet = async (
    source: GoogleSheetSource,
    targetAccountId: AccountId = DEFAULT_ACTIVE_ACCOUNT_ID,
  ): Promise<AssetSyncOutcome> => {
    const knownBacktestAssetsBefore = new Set(
      backtestTrades.map((tr) => tr.asset.trim().toUpperCase()).filter(Boolean),
    );
    const knownLiveAssetsBefore = new Set(
      liveTrades.map((tr) => tr.asset.trim().toUpperCase()).filter(Boolean),
    );
    const existingPoolByCategory = buildCategoryPoolMap(
      firebaseUser ? [] : [...backtestTrades, ...liveTrades, ...missedTrades],
    );

    try {
      const {
        outcome,
        addedBt,
        updatedBt,
        addedLive,
        updatedLive,
        addedMissed,
        updatedMissed,
      } = await runGoogleSheetSyncForSource(
        source,
        existingPoolByCategory,
        false,
        targetAccountId,
      );

      if (source.category === 'backtest' && (addedBt.length > 0 || updatedBt.length > 0 || firebaseUser)) {
        setBacktestTrades([...existingPoolByCategory.backtest]);
      }
      if (source.category === 'live' && (addedLive.length > 0 || updatedLive.length > 0 || firebaseUser)) {
        setLiveTrades([...existingPoolByCategory.live]);
      }
      if (addedMissed.length > 0 || updatedMissed.length > 0) {
        setMissedTrades((prev) =>
          mergeUpsertedTrades(prev, addedMissed, updatedMissed),
        );
      }

      const newlyActiveAssets = new Set<string>();
      [...addedBt, ...updatedBt].forEach((tr) => {
        const assetKey = tr.asset.trim().toUpperCase();
        if (assetKey && !knownBacktestAssetsBefore.has(assetKey)) {
          newlyActiveAssets.add(assetKey);
        }
      });
      [...addedLive, ...updatedLive].forEach((tr) => {
        const assetKey = tr.asset.trim().toUpperCase();
        if (assetKey && !knownLiveAssetsBefore.has(assetKey)) {
          newlyActiveAssets.add(assetKey);
        }
      });
      if (
        source.category === 'live' &&
        !knownLiveAssetsBefore.has(source.asset.trim().toUpperCase())
      ) {
        newlyActiveAssets.add(source.asset.trim().toUpperCase());
      } else if (
        source.category === 'backtest' &&
        !knownBacktestAssetsBefore.has(source.asset.trim().toUpperCase())
      ) {
        newlyActiveAssets.add(source.asset.trim().toUpperCase());
      }
      if (newlyActiveAssets.size > 0) {
        registerCustomAssets(Array.from(newlyActiveAssets), true);
      }

      const newlyAdded = [...addedBt, ...addedLive, ...addedMissed];
      const syncedBatch = [
        ...newlyAdded,
        ...updatedBt,
        ...updatedLive,
        ...updatedMissed,
      ];
      if (syncedBatch.length > 0) {
        setFocusedMistakeFilter(null);
      }
      setLastSyncedTrades(syncedBatch);
      setLastSyncStats({
        added: outcome.added,
        updated: outcome.updated ?? 0,
        skipped: outcome.skipped,
        label: source.asset,
      });
      setShowLastSyncedOnly(newlyAdded.length > 0);

      showToast(outcome.message, 8000);
      return outcome;
    } catch (err) {
      const message =
        err instanceof Error ? err.message : `Errore durante il sync di ${source.asset}.`;
      showToast(message, 8000);
      return {
        sourceId: source.id,
        asset: source.asset,
        status: 'error',
        added: 0,
        updated: 0,
        skipped: 0,
        tabsScanned: [],
        message,
      };
    }
  };

  const handleSyncAllGoogleSheets = async (
    onProgress?: (currentIndex: number, total: number, asset: string) => void,
    targetAccountId: AccountId = DEFAULT_ACTIVE_ACCOUNT_ID,
  ): Promise<AssetSyncOutcome[]> => {
    const knownBacktestAssetsBefore = new Set(
      backtestTrades.map((tr) => tr.asset.trim().toUpperCase()).filter(Boolean),
    );
    const knownLiveAssetsBefore = new Set(
      liveTrades.map((tr) => tr.asset.trim().toUpperCase()).filter(Boolean),
    );
    const existingPoolByCategory = buildCategoryPoolMap(
      firebaseUser ? [] : [...backtestTrades, ...liveTrades, ...missedTrades],
    );

    if (firebaseUser) {
      try {
        const [mainSnap, missedSnap] = await Promise.all([
          fetchExistingFirestoreTradesAndIds(firebaseUser.uid, 'trades'),
          fetchExistingFirestoreTradesAndIds(firebaseUser.uid, 'missedTrades'),
        ]);
        existingPoolByCategory.backtest = mainSnap.trades.filter(
          (tr) => tr.category === 'backtest',
        );
        existingPoolByCategory.live = mainSnap.trades.filter(
          (tr) => tr.category === 'live',
        );
        existingPoolByCategory.missed = missedSnap.trades.filter(
          (tr) => tr.category === 'missed',
        );
      } catch (err) {
        setFatalError(err instanceof Error ? err : new Error(String(err)));
        return [];
      }
    }

    const outcomes: AssetSyncOutcome[] = [];
    const allAddedBt: TradeRecord[] = [];
    const allUpdatedBt: TradeRecord[] = [];
    const allAddedLive: TradeRecord[] = [];
    const allUpdatedLive: TradeRecord[] = [];
    const allAddedMissed: TradeRecord[] = [];
    const allUpdatedMissed: TradeRecord[] = [];

    for (let i = 0; i < googleSheets.length; i++) {
      const src = googleSheets[i];
      onProgress?.(i + 1, googleSheets.length, src.asset);
      try {
        const res = await runGoogleSheetSyncForSource(
          src,
          existingPoolByCategory,
          Boolean(firebaseUser),
          targetAccountId,
        );
        outcomes.push(res.outcome);
        allAddedBt.push(...res.addedBt);
        allUpdatedBt.push(...res.updatedBt);
        allAddedLive.push(...res.addedLive);
        allUpdatedLive.push(...res.updatedLive);
        allAddedMissed.push(...res.addedMissed);
        allUpdatedMissed.push(...res.updatedMissed);
      } catch (err) {
        outcomes.push({
          sourceId: src.id,
          asset: src.asset,
          status: 'error',
          added: 0,
          updated: 0,
          skipped: 0,
          tabsScanned: [],
          message:
            err instanceof Error
              ? err.message
              : `Errore durante la sincronizzazione di ${src.asset}.`,
        });
      }
    }

    const hasBtSource = googleSheets.some((s) => s.category === 'backtest');
    const hasLiveSource = googleSheets.some((s) => s.category === 'live');
    if (allAddedBt.length > 0 || allUpdatedBt.length > 0 || (firebaseUser && hasBtSource)) {
      setBacktestTrades([...existingPoolByCategory.backtest]);
    }
    if (allAddedLive.length > 0 || allUpdatedLive.length > 0 || (firebaseUser && hasLiveSource)) {
      setLiveTrades([...existingPoolByCategory.live]);
    }
    if (allAddedMissed.length > 0 || allUpdatedMissed.length > 0) {
      setMissedTrades((prev) =>
        mergeUpsertedTrades(prev, allAddedMissed, allUpdatedMissed),
      );
    }

    const newlyActiveAssets = new Set<string>();
    [...allAddedBt, ...allUpdatedBt].forEach((tr) => {
      const assetKey = tr.asset.trim().toUpperCase();
      if (assetKey && !knownBacktestAssetsBefore.has(assetKey)) {
        newlyActiveAssets.add(assetKey);
      }
    });
    [...allAddedLive, ...allUpdatedLive].forEach((tr) => {
      const assetKey = tr.asset.trim().toUpperCase();
      if (assetKey && !knownLiveAssetsBefore.has(assetKey)) {
        newlyActiveAssets.add(assetKey);
      }
    });
    if (newlyActiveAssets.size > 0) {
      registerCustomAssets(Array.from(newlyActiveAssets), true);
    }

    const totalAdded = outcomes.reduce((s, o) => s + o.added, 0);
    const totalUpdated = outcomes.reduce((s, o) => s + (o.updated ?? 0), 0);
    const totalSkipped = outcomes.reduce((s, o) => s + o.skipped, 0);
    const errorCount = outcomes.filter((o) => o.status === 'error').length;

    const newlyAdded = [...allAddedBt, ...allAddedLive, ...allAddedMissed];
    const syncedBatch = [
      ...newlyAdded,
      ...allUpdatedBt,
      ...allUpdatedLive,
      ...allUpdatedMissed,
    ];
    if (syncedBatch.length > 0) {
      setFocusedMistakeFilter(null);
    }
    setLastSyncedTrades(syncedBatch);
    setLastSyncStats({
      added: totalAdded,
      updated: totalUpdated,
      skipped: totalSkipped,
      label: lang === 'en' ? 'All Assets' : 'Tutti gli Asset',
    });
    setShowLastSyncedOnly(newlyAdded.length > 0);

    const baseAllMsg = `Sincronizzazione completata: ${totalSkipped} inv. + ${totalUpdated} agg. + ${totalAdded} nuovi`;

    showToast(
      errorCount > 0 ? `${baseAllMsg} (${errorCount} asset con errore)` : baseAllMsg,
      9000,
    );

    return outcomes;
  };

  const handleRemoveDuplicates = async () => {
    if (cleaningDuplicates) return;
    setCleaningDuplicates(true);

    const targetCategories: TradeCategory[] =
      activeTab === 'backtest'
        ? ['backtest']
        : activeTab === 'live'
          ? ['live']
          : activeTab === 'missed'
            ? ['missed']
            : ['backtest', 'live'];

    const sectionLabel =
      activeTab === 'backtest'
        ? 'Backtest'
        : activeTab === 'live'
          ? 'Journal Reale'
          : activeTab === 'missed'
            ? 'Trade Non Presi'
            : 'Dashboard (Backtest & Journal Reale)';

    try {
      let sourceMainTrades: TradeRecord[] = [...backtestTrades, ...liveTrades];
      let sourceMissedTrades: TradeRecord[] = [...missedTrades];

      if (firebaseUser) {
        if (targetCategories.includes('missed')) {
          sourceMissedTrades = await fetchUserMissedTradesFromFirestore(firebaseUser.uid);
        }
        if (targetCategories.includes('backtest') || targetCategories.includes('live')) {
          sourceMainTrades = await fetchUserTradesFromFirestore(firebaseUser.uid);
        }
      }

      const mainDuplicateIds: string[] = [];
      const missedDuplicateIds: string[] = [];
      const keptByCategory: Record<TradeCategory, TradeRecord[]> = {
        backtest: [...backtestTrades],
        live: [...liveTrades],
        missed: [...missedTrades],
      };

      targetCategories.forEach((cat) => {
        const pool = cat === 'missed' ? sourceMissedTrades : sourceMainTrades;
        const catTrades = pool
          .filter((tr) => tr.category === cat)
          .sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));

        const seen = new Set<string>();
        const unique: TradeRecord[] = [];
        catTrades.forEach((tr) => {
          const baseSig = buildTradeCoreDuplicateKey(tr);
          const sig =
            cat === 'live' || cat === 'missed'
              ? `${baseSig}|${normalizeExistingAccountId(tr.accountId)}`
              : baseSig;
          if (seen.has(sig)) {
            if (cat === 'missed') {
              missedDuplicateIds.push(tr.id);
            } else {
              mainDuplicateIds.push(tr.id);
            }
          } else {
            seen.add(sig);
            unique.push(tr);
          }
        });
        keptByCategory[cat] = sortTradesChronologically(unique);
      });

      const totalDuplicates = mainDuplicateIds.length + missedDuplicateIds.length;
      if (totalDuplicates === 0) {
        showToast(
          lang === 'en'
            ? `No duplicates found in ${sectionLabel}.`
            : lang === 'es'
              ? `No se encontraron duplicados en ${sectionLabel}.`
              : `Nessun duplicato trovato in Firebase (${sectionLabel}).`,
          6000,
        );
        return;
      }

      if (firebaseUser) {
        if (mainDuplicateIds.length > 0) {
          await batchDeleteTradesInFirestore(firebaseUser.uid, mainDuplicateIds);
          mainDuplicateIds.forEach((id) => cloudIdsRef.current.delete(id));
        }
        if (missedDuplicateIds.length > 0) {
          await batchDeleteMissedTradesInFirestore(firebaseUser.uid, missedDuplicateIds);
          missedDuplicateIds.forEach((id) => missedCloudIdsRef.current.delete(id));
        }
      }

      if (targetCategories.includes('backtest')) {
        setBacktestTrades(keptByCategory.backtest);
      }
      if (targetCategories.includes('live')) {
        setLiveTrades(keptByCategory.live);
      }
      if (targetCategories.includes('missed')) {
        setMissedTrades(keptByCategory.missed);
      }

      const remainingCount = targetCategories.reduce(
        (sum, cat) => sum + keptByCategory[cat].length,
        0,
      );

      showToast(
        lang === 'en'
          ? `Cleanup complete (${sectionLabel}): ${totalDuplicates} duplicates removed from Firebase (${remainingCount} unique trades kept)`
          : lang === 'es'
            ? `Limpieza completada (${sectionLabel}): ${totalDuplicates} duplicados eliminados de Firebase (${remainingCount} trades únicos conservados)`
            : `Pulizia completata (${sectionLabel}): ${totalDuplicates} duplicati rimossi da Firebase (${remainingCount} trade unici mantenuti)`,
        9000,
      );
    } catch (err) {
      setFatalError(err instanceof Error ? err : new Error(String(err)));
    } finally {
      setCleaningDuplicates(false);
    }
  };

  const getSectionDisplayName = (cat: TradeCategory) =>
    cat === 'backtest' ? t.nav.backtest : cat === 'live' ? t.nav.live : t.nav.missed;

  const handleConfirmResetSection = async () => {
    if (!resetSectionTarget || resettingSection || !firebaseUser) return;
    const targetCategory = resetSectionTarget;
    const targetAsset = assetFilter.trim().toUpperCase();
    const isAllAssets = targetAsset === 'ALL';
    const sectionLabel = getSectionDisplayName(targetCategory);
    setResettingSection(true);

    try {
      const localSectionTrades =
        targetCategory === 'backtest'
          ? backtestTrades
          : targetCategory === 'live'
            ? liveTrades
            : missedTrades;

      const matchesResetScope = (tr: TradeRecord) => {
        if (!isAllAssets && tr.asset.trim().toUpperCase() !== targetAsset) {
          return false;
        }
        if (
          (targetCategory === 'live' || targetCategory === 'missed') &&
          selectedAccountId !== 'all'
        ) {
          return normalizeExistingAccountId(tr.accountId) === selectedAccountId;
        }
        return true;
      };

      const idsSet = new Set<string>(
        localSectionTrades.filter(matchesResetScope).map((tr) => tr.id),
      );

      if (targetCategory === 'missed') {
        const dbMissed = await fetchUserMissedTradesFromFirestore(firebaseUser.uid);
        dbMissed.forEach((tr) => {
          if (matchesResetScope(tr)) {
            idsSet.add(tr.id);
          }
        });
      } else {
        const dbTrades = await fetchUserTradesFromFirestore(firebaseUser.uid);
        dbTrades.forEach((tr) => {
          if (tr.category === targetCategory && matchesResetScope(tr)) {
            idsSet.add(tr.id);
          }
        });
      }

      const idsToDelete = Array.from(idsSet);

      if (idsToDelete.length > 0) {
        if (targetCategory === 'missed') {
          await batchDeleteMissedTradesInFirestore(firebaseUser.uid, idsToDelete);
          idsToDelete.forEach((id) => missedCloudIdsRef.current.delete(id));
        } else {
          await batchDeleteTradesInFirestore(firebaseUser.uid, idsToDelete);
          idsToDelete.forEach((id) => cloudIdsRef.current.delete(id));
        }
      }

      if (targetCategory === 'backtest') {
        setBacktestTrades((prev) => prev.filter((tr) => !idsSet.has(tr.id)));
      } else if (targetCategory === 'live') {
        setLiveTrades((prev) => prev.filter((tr) => !idsSet.has(tr.id)));
      } else {
        setMissedTrades((prev) => prev.filter((tr) => !idsSet.has(tr.id)));
      }

      setResetSectionTarget(null);
      setResetConfirmStep(1);

      const scopeLabel = isAllAssets
        ? sectionLabel
        : `${sectionLabel} · ${targetAsset}`;

      if (idsToDelete.length === 0) {
        showToast(
          lang === 'en'
            ? `No trades to reset in ${scopeLabel}.`
            : lang === 'es'
              ? `No hay operaciones para restablecer en ${scopeLabel}.`
              : `Nessun trade presente da eliminare in ${scopeLabel}.`,
          5000,
        );
      } else {
        showToast(
          lang === 'en'
            ? `Reset complete (${scopeLabel}): ${idsToDelete.length} trades permanently deleted from Firebase.`
            : lang === 'es'
              ? `Restablecimiento completado (${scopeLabel}): ${idsToDelete.length} operaciones eliminadas permanentemente de Firebase.`
              : `Reset completato (${scopeLabel}): ${idsToDelete.length} trade eliminati definitivamente da Firebase.`,
          7000,
        );
      }
    } catch (err) {
      setFatalError(err instanceof Error ? err : new Error(String(err)));
    } finally {
      setResettingSection(false);
    }
  };

  const handleOpenGeminiReview = async () => {
    const payload = buildGeminiReviewPrompt(liveStats, liveTradesForStats);
    setGeminiState({
      isOpen: true,
      loading: true,
      serverSuccess: false,
      responseText: '',
      promptText: payload.prompt,
    });
    const res = await analizzaTradeConGemini(payload);
    setGeminiState((prev) => ({
      ...prev,
      loading: false,
      serverSuccess: res.ok,
      responseText: res.text,
    }));
  };

  const dashboardExecutionDeltaR = roundTo(
    dashboardLiveStats.netR - dashboardBacktestStats.netR,
    2,
  );

  const dashboardGapRecovery = useMemo(() => {
    const btScope = isLiveAligned
      ? visibleDashboardBacktestTrades
      : liveAlignedBacktestTrades.length > 0
        ? liveAlignedBacktestTrades
        : visibleDashboardBacktestTrades;
    const liveScope = visibleDashboardLiveTradesForStats;

    if (btScope.length === 0 || liveScope.length === 0) {
      return {
        hasComparison: false,
        worstGapR: 0,
        currentGapR: 0,
        recoveredR: 0,
        recoveryPct: 0,
        status: 'none' as const,
      };
    }

    const dailyBt = new Map<string, number>();
    btScope.forEach((tr) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(tr.date)) return;
      dailyBt.set(tr.date, (dailyBt.get(tr.date) ?? 0) + (Number.isFinite(tr.netR) ? tr.netR : 0));
    });

    const dailyLive = new Map<string, number>();
    liveScope.forEach((tr) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(tr.date)) return;
      dailyLive.set(tr.date, (dailyLive.get(tr.date) ?? 0) + (Number.isFinite(tr.netR) ? tr.netR : 0));
    });

    const allDates = Array.from(new Set([...dailyBt.keys(), ...dailyLive.keys()])).sort();
    let cumBt = 0;
    let cumLive = 0;
    let worstGapR = 0;
    let currentGapR = 0;

    allDates.forEach((d) => {
      cumBt += dailyBt.get(d) ?? 0;
      cumLive += dailyLive.get(d) ?? 0;
      currentGapR = roundTo(cumLive - cumBt, 2);
      if (currentGapR < worstGapR) {
        worstGapR = currentGapR;
      }
    });

    const hadNegativeGap = worstGapR < -0.05;
    if (hadNegativeGap && currentGapR >= 0) {
      return {
        hasComparison: true,
        worstGapR,
        currentGapR,
        recoveredR: roundTo(Math.abs(worstGapR), 2),
        recoveryPct: 100,
        status: 'recovered' as const,
      };
    }
    if (hadNegativeGap && currentGapR < 0 && currentGapR > worstGapR + 0.05) {
      const recoveredR = roundTo(currentGapR - worstGapR, 2);
      const recoveryPct = Math.min(99, Math.max(1, Math.round((recoveredR / Math.abs(worstGapR)) * 100)));
      return {
        hasComparison: true,
        worstGapR,
        currentGapR,
        recoveredR,
        recoveryPct,
        status: 'partial' as const,
      };
    }
    if (currentGapR >= 0) {
      return {
        hasComparison: true,
        worstGapR,
        currentGapR,
        recoveredR: 0,
        recoveryPct: 100,
        status: 'ahead' as const,
      };
    }
    return {
      hasComparison: true,
      worstGapR,
      currentGapR,
      recoveredR: 0,
      recoveryPct: 0,
      status: 'open' as const,
    };
  }, [isLiveAligned, visibleDashboardBacktestTrades, liveAlignedBacktestTrades, visibleDashboardLiveTradesForStats]);

  const cutoffButtonLabel = useMemo(() => {
    const datePart = formatDisplayDate(accountCutoffTimestamp.slice(0, 10));
    const timePart = accountCutoffTimestamp.slice(11, 16);
    return timePart && timePart !== '00:00' ? `${datePart} ${timePart}` : datePart;
  }, [accountCutoffTimestamp]);

  // Backtest tab date range bounds & filtered datasets (isolated from Dashboard/Akinator/Journal Reale)
  const { btDatasetMinDate, btDatasetMaxDate } = useMemo(() => {
    let minDate: string | null = null;
    let maxDate: string | null = null;
    for (const tr of dashboardPortfolioBacktest) {
      if (!isValidIsoDate(tr.date)) continue;
      if (minDate === null || tr.date < minDate) minDate = tr.date;
      if (maxDate === null || tr.date > maxDate) maxDate = tr.date;
    }
    return { btDatasetMinDate: minDate, btDatasetMaxDate: maxDate };
  }, [dashboardPortfolioBacktest]);

  const btPrimaryRange = useMemo(
    () =>
      resolveBacktestPrimaryRange({
        preset: btDatePreset,
        customFrom: btCustomFrom,
        customTo: btCustomTo,
        datasetMinDate: btDatasetMinDate,
        datasetMaxDate: btDatasetMaxDate,
        lang,
      }),
    [btDatePreset, btCustomFrom, btCustomTo, btDatasetMinDate, btDatasetMaxDate, lang],
  );

  const btDateFilteredTrades = useMemo(() => {
    if (btDatePreset === 'ALL') return dashboardPortfolioBacktest;
    if (!btPrimaryRange.isValid) return [];
    const from = btPrimaryRange.from;
    const to = btPrimaryRange.to;
    return dashboardPortfolioBacktest.filter((tr) => {
      if (!isValidIsoDate(tr.date)) return false;
      if (from && tr.date < from) return false;
      if (to && tr.date > to) return false;
      return true;
    });
  }, [btDatePreset, btPrimaryRange, dashboardPortfolioBacktest]);

  const btDateFilteredStats = useMemo(
    () => calculatePerformanceStats(btDateFilteredTrades),
    [btDateFilteredTrades],
  );

  const btPrimaryWeeks = useMemo(() => {
    if (btDatePreset === 'ALL') return btDateFilteredStats.calendarWeeksCount;
    if (!btPrimaryRange.isValid) return 0;
    const spanWeeks = computeSpanCalendarWeeks(btPrimaryRange.from, btPrimaryRange.to);
    return spanWeeks > 0 ? spanWeeks : btDateFilteredStats.calendarWeeksCount;
  }, [btDatePreset, btPrimaryRange, btDateFilteredStats.calendarWeeksCount]);

  const btPrimaryAvgExecPerWk =
    btPrimaryWeeks > 0
      ? roundTo(btDateFilteredStats.executedTradesCount / btPrimaryWeeks, 2)
      : 0;
  const btPrimaryAvgTotalPerWk =
    btPrimaryWeeks > 0
      ? roundTo(btDateFilteredStats.totalTrades / btPrimaryWeeks, 2)
      : 0;

  const btCompareRange = useMemo(
    () =>
      resolveBacktestCompareRange({
        enabled: btCompareEnabled,
        mode: btCompareMode,
        primaryPreset: btDatePreset,
        primaryRange: btPrimaryRange,
        customFrom: btCompareFrom,
        customTo: btCompareTo,
        lang,
      }),
    [
      btCompareEnabled,
      btCompareMode,
      btDatePreset,
      btPrimaryRange,
      btCompareFrom,
      btCompareTo,
      lang,
    ],
  );

  const btCompareTrades = useMemo(() => {
    if (!btCompareEnabled || !btCompareRange?.isValid) return [];
    const from = btCompareRange.from;
    const to = btCompareRange.to;
    return dashboardPortfolioBacktest.filter((tr) => {
      if (!isValidIsoDate(tr.date)) return false;
      if (from && tr.date < from) return false;
      if (to && tr.date > to) return false;
      return true;
    });
  }, [btCompareEnabled, btCompareRange, dashboardPortfolioBacktest]);

  const btCompareStats = useMemo(
    () => calculatePerformanceStats(btCompareTrades),
    [btCompareTrades],
  );

  const btCompareWeeks = useMemo(() => {
    if (!btCompareEnabled || !btCompareRange?.isValid) return 0;
    const spanWeeks = computeSpanCalendarWeeks(btCompareRange.from, btCompareRange.to);
    return spanWeeks > 0 ? spanWeeks : btCompareStats.calendarWeeksCount;
  }, [btCompareEnabled, btCompareRange, btCompareStats.calendarWeeksCount]);

  const btCompareAvgExecPerWk =
    btCompareWeeks > 0
      ? roundTo(btCompareStats.executedTradesCount / btCompareWeeks, 2)
      : 0;

  const btCompareReady = Boolean(btCompareEnabled && btCompareRange?.isValid);

  const backtestTableTrades = useMemo(() => {
    const base = applySearchAndSubFilters(btDateFilteredTrades, 'backtest');
    if (focusedMistakeFilter?.category !== 'backtest') return base;
    const byDateInPortfolio = base.filter(
      (tr) => tr.date === focusedMistakeFilter.date,
    );
    if (byDateInPortfolio.length > 0) return byDateInPortfolio;
    return backtestTrades.filter(
      (tr) => tr.category === 'backtest' && tr.date === focusedMistakeFilter.date,
    );
  }, [
    applySearchAndSubFilters,
    btDateFilteredTrades,
    focusedMistakeFilter,
    backtestTrades,
  ]);

  const btActiveHighlightFromDate =
    btHighlightFromEnabled && isValidIsoDate(btHighlightFromDate)
      ? btHighlightFromDate
      : null;

  const btHighlightedFromDateCount = useMemo(() => {
    if (!btActiveHighlightFromDate) return 0;
    return backtestTableTrades.reduce(
      (count, tr) =>
        isValidIsoDate(tr.date) && tr.date >= btActiveHighlightFromDate
          ? count + 1
          : count,
      0,
    );
  }, [backtestTableTrades, btActiveHighlightFromDate]);

  const liveTableTrades = useMemo(() => {
    const base = applySearchAndSubFilters(dashboardPortfolioLive, 'live');
    if (focusedMistakeFilter?.category !== 'live') return base;
    const byDateInPortfolio = base.filter(
      (tr) => tr.date === focusedMistakeFilter.date,
    );
    if (byDateInPortfolio.length > 0) return byDateInPortfolio;
    return liveTrades.filter(
      (tr) => tr.category === 'live' && tr.date === focusedMistakeFilter.date,
    );
  }, [
    applySearchAndSubFilters,
    dashboardPortfolioLive,
    focusedMistakeFilter,
    liveTrades,
  ]);

  const missedTableTrades = useMemo(() => {
    const base = applySearchAndSubFilters(filteredMissed, 'missed');
    if (focusedMistakeFilter?.category !== 'missed') return base;
    const byDateInFiltered = base.filter(
      (tr) => tr.date === focusedMistakeFilter.date,
    );
    if (byDateInFiltered.length > 0) return byDateInFiltered;
    return missedTrades.filter(
      (tr) => tr.category === 'missed' && tr.date === focusedMistakeFilter.date,
    );
  }, [
    applySearchAndSubFilters,
    filteredMissed,
    focusedMistakeFilter,
    missedTrades,
  ]);

  const handleAddFirstBacktest = useCallback(() => {
    setEditingTrade(null);
    setTradeModalCategory('backtest');
    setTradeModalOpen(true);
  }, []);

  const handleAddFirstLive = useCallback(() => {
    setEditingTrade(null);
    setTradeModalCategory('live');
    setTradeModalOpen(true);
  }, []);

  const handleAddFirstMissed = useCallback(() => {
    setEditingTrade(null);
    setTradeModalCategory('missed');
    setTradeModalOpen(true);
  }, []);

  const handleEditTrade = useCallback((tr: TradeRecord) => {
    setEditingTrade(tr);
    setTradeModalOpen(true);
  }, []);

  const handleDeleteTrade = useCallback((tr: TradeRecord) => {
    setDeleteTarget(tr);
  }, []);

  if (!authReady) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0B0E14] text-slate-300">
        <div className="flex items-center gap-3 rounded-lg border border-[#1E2634] bg-[#121721] px-5 py-3 text-xs font-medium">
          <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-sky-400 border-t-transparent" />
          <span>
            {lang === 'en'
              ? 'Verifying authentication...'
              : 'Verifica sessione in corso...'}
          </span>
        </div>
      </div>
    );
  }

  if (!firebaseUser) {
    return (
      <LoginScreen lang={lang} onLanguageChange={handleLanguageChange} />
    );
  }

  return (
    <div className="min-h-screen bg-[#0B0E14] text-slate-100 flex flex-col">
      {/* Sticky Top Bar (3-Zone Contract, 2-row responsive on mobile) */}
      <header className="sticky top-0 z-30 border-b border-[#1E2634] bg-[#0B0E14]/95 backdrop-blur-xs">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-x-3 gap-y-2.5 px-3 py-3 sm:px-6 lg:flex-nowrap lg:gap-8 lg:py-3.5">
          <a
            href="#dashboard"
            onClick={(e) => {
              e.preventDefault();
              handleTabChange('dashboard');
            }}
            className="order-1 text-base font-bold tracking-tight text-slate-100 whitespace-nowrap shrink-0 sm:text-lg"
          >
            Performance
          </a>

          <nav
            aria-label="Primary navigation"
            className="order-3 flex w-full items-center gap-5 overflow-x-auto border-t border-[#1E2634]/80 pt-2 pb-0.5 lg:order-2 lg:w-auto lg:gap-6 lg:border-t-0 lg:pt-0 lg:pb-0"
          >
            {(
              [
                ['dashboard', t.nav.dashboard],
                ['backtest', t.nav.backtest],
                ['live', t.nav.live],
                ['missed', t.nav.missed],
                ['projection', t.nav.projection],
              ] as [ActiveTab, string][]
            ).map(([tabId, label]) => {
              const active = activeTab === tabId;
              return (
                <button
                  key={tabId}
                  type="button"
                  onClick={() => handleTabChange(tabId)}
                  className={`border-b-2 py-1.5 text-xs transition-colors whitespace-nowrap shrink-0 sm:text-sm ${
                    active
                      ? 'border-sky-400 font-semibold text-slate-100'
                      : 'border-transparent font-medium text-slate-400 hover:text-slate-100'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </nav>

          <div className="order-2 flex items-center gap-1.5 shrink-0 sm:gap-2.5 lg:order-3">
            <div className="flex items-center gap-1.5 rounded-md border border-[#1E2634] bg-[#121721] px-2 py-1 text-xs sm:gap-2 sm:px-2.5 sm:py-1.5">
              <Cloud
                className={`h-3.5 w-3.5 shrink-0 ${
                  cloudSyncStatus === 'syncing'
                    ? 'animate-pulse text-amber-400'
                    : 'text-emerald-400'
                }`}
              />
              <span
                title={firebaseUser.email || firebaseUser.displayName || ''}
                className="hidden max-w-[160px] truncate font-medium text-slate-200 md:inline"
              >
                {firebaseUser.email || firebaseUser.displayName || 'Cloud'}
              </span>
              <button
                type="button"
                disabled={authBusy}
                onClick={() => void handleLogout()}
                title="Logout"
                aria-label="Logout"
                className="inline-flex items-center gap-1 rounded border border-rose-500/30 bg-rose-500/10 px-1.5 py-0.5 text-[11px] font-semibold text-rose-300 transition-colors hover:bg-rose-500/20 disabled:opacity-50 sm:gap-1.5 sm:px-2 sm:py-1"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Logout</span>
              </button>
            </div>

            <div
              role="group"
              aria-label="Language switcher"
              className="flex items-center rounded-md border border-[#1E2634] bg-[#121721] p-0.5 text-[11px] font-semibold"
            >
              {(['it', 'en'] as Language[]).map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => handleLanguageChange(code)}
                  className={`rounded px-1.5 py-1 uppercase transition-colors whitespace-nowrap shrink-0 sm:px-2 ${
                    lang === code
                      ? 'bg-sky-600 text-white'
                      : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  {code.toUpperCase()}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => {
                setEditingTrade(null);
                setTradeModalCategory(
                  activeTab === 'backtest'
                    ? 'backtest'
                    : activeTab === 'missed'
                      ? 'missed'
                      : 'live',
                );
                setTradeModalOpen(true);
              }}
              className="rounded-md bg-sky-600 px-2.5 py-1.5 text-[11px] font-semibold text-white transition-colors hover:bg-sky-500 whitespace-nowrap shrink-0 sm:px-4 sm:py-2 sm:text-xs"
            >
              {t.nav.newTrade}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1440px] flex-1 space-y-6 px-4 py-6 sm:px-6">
        {/* Global Interactive Strategy + Asset Filter Bar */}
        {activeTab !== 'projection' ? (
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#1E2634] pb-4">
          <div className="flex flex-wrap items-center gap-3">
            <SetupFilterBar
              selectedSetup={selectedSetup}
              onSelectSetup={handleSetupChange}
              availableCustomSetups={customSetups}
              label={t.common.filterBySetup}
            />

            <select
              aria-label="Filtro Asset"
              value={assetFilter}
              onChange={(e) => handleAssetFilterChange(e.target.value)}
              className="rounded-lg border border-[#1E2634] bg-[#0B0E14] px-3 py-2 font-mono text-xs font-medium text-slate-200 transition-colors hover:border-sky-500/50"
            >
              <option value="ALL">{t.journal.assetFilterAll}</option>
              {availableAssets.map((asset) => (
                <option key={asset} value={asset}>
                  {asset}
                </option>
              ))}
            </select>

            <AccountSelector
              selectedAccountId={selectedAccountId}
              onChange={handleSelectedAccountChange}
              lang={lang}
            />

            <button
              type="button"
              onClick={() => {
                setNewAssetInitialSymbol('');
                setNewAssetModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/10 px-3 py-2 text-xs font-semibold text-sky-300 transition-colors hover:bg-sky-500/20 whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Nuovo Asset</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {activeTab === 'dashboard' ||
            activeTab === 'backtest' ||
            activeTab === 'live' ||
            activeTab === 'missed' ? (
              <button
                type="button"
                onClick={() => setGoogleSheetsModalOpen(true)}
                className="inline-flex items-center gap-2 rounded-md border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2 text-xs font-semibold text-emerald-300 transition-colors hover:bg-emerald-500/20 whitespace-nowrap shrink-0"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                <span>Sync Google Sheets</span>
                {googleSheets.length > 0 ? (
                  <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 font-mono text-[10px] text-emerald-200">
                    {googleSheets.length}
                  </span>
                ) : null}
              </button>
            ) : null}

            {activeTab === 'backtest' ||
            activeTab === 'live' ||
            activeTab === 'missed' ? (
              <button
                type="button"
                onClick={() => {
                  setImportCategory(
                    activeTab === 'backtest'
                      ? 'backtest'
                      : activeTab === 'missed'
                        ? 'missed'
                        : 'live',
                  );
                  setImportModalOpen(true);
                }}
                className="inline-flex items-center gap-2 rounded-md border border-sky-500/40 bg-sky-500/10 px-3.5 py-2 text-xs font-semibold text-sky-300 transition-colors hover:bg-sky-500/20 whitespace-nowrap shrink-0"
              >
                <Upload className="h-3.5 w-3.5" />
                {t.journal.importFile}
              </button>
            ) : null}

            <button
              type="button"
              onClick={() => void handleRemoveDuplicates()}
              disabled={cleaningDuplicates}
              className="inline-flex items-center gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 px-3.5 py-2 text-xs font-semibold text-amber-300 transition-colors hover:bg-amber-500/20 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Eraser className={`h-3.5 w-3.5 ${cleaningDuplicates ? 'animate-pulse' : ''}`} />
              <span>
                {cleaningDuplicates ? 'Pulizia in corso...' : 'Rimuovi Duplicati'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                const exportSet =
                  activeTab === 'backtest'
                    ? filteredBacktest
                    : activeTab === 'live'
                      ? filteredLive
                      : activeTab === 'missed'
                        ? filteredMissed
                        : [...filteredBacktest, ...filteredLive];
                if (exportSet.length === 0) {
                  showToast('Nessun trade da esportare in CSV.');
                  return;
                }
                exportTradesCsv(exportSet, `diariotrade_${activeTab}`);
              }}
              className="inline-flex items-center gap-2 rounded-md border border-[#263042] bg-[#121721] px-3.5 py-2 text-xs font-medium text-slate-200 transition-colors hover:border-sky-500/50 whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5" />
              {t.journal.exportCsv}
            </button>

            <button
              type="button"
              onClick={() => {
                if (
                  backtestTrades.length === 0 &&
                  liveTrades.length === 0 &&
                  missedTrades.length === 0
                ) {
                  showToast('Nessun dato presente da esportare in JSON.');
                  return;
                }
                exportBackupJson(backtestTrades, liveTrades, missedTrades);
                showToast('Backup JSON scaricato.');
              }}
              className="inline-flex items-center gap-2 rounded-md border border-[#263042] bg-[#121721] px-3.5 py-2 text-xs font-medium text-slate-200 transition-colors hover:border-sky-500/50 whitespace-nowrap shrink-0"
            >
              <FileJson className="h-3.5 w-3.5 text-emerald-400" />
              {t.journal.exportJson}
            </button>

            <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-[#263042] bg-[#121721] px-3.5 py-2 text-xs font-medium text-slate-200 transition-colors hover:border-sky-500/50 whitespace-nowrap shrink-0">
              <Upload className="h-3.5 w-3.5 text-emerald-400" />
              <span>{t.journal.importJson}</span>
              <input
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (!file) return;
                  try {
                    const text = await file.text();
                    const restored = parseBackupJsonContent(text);
                    const total =
                      restored.backtest.length +
                      restored.live.length +
                      restored.missed.length;
                    if (total === 0) {
                      showToast('Nessuna operazione valida trovata nel file JSON.');
                      return;
                    }
                    const mergeUniqueById = (
                      a: TradeRecord[],
                      b: TradeRecord[],
                    ) => {
                      const map = new Map<string, TradeRecord>();
                      a.forEach((tr) => map.set(tr.id, tr));
                      b.forEach((tr) => map.set(tr.id, tr));
                      return Array.from(map.values());
                    };

                    let existingBtPool = [...backtestTrades];
                    let existingLivePool = [...liveTrades];
                    let existingMissedPool = [...missedTrades];

                    if (firebaseUser) {
                      try {
                        const [dbTrades, dbMissed] = await Promise.all([
                          fetchUserTradesFromFirestore(firebaseUser.uid),
                          fetchUserMissedTradesFromFirestore(firebaseUser.uid),
                        ]);
                        existingBtPool = mergeUniqueById(
                          dbTrades.filter((tr) => tr.category === 'backtest'),
                          existingBtPool,
                        );
                        existingLivePool = mergeUniqueById(
                          dbTrades.filter((tr) => tr.category === 'live'),
                          existingLivePool,
                        );
                        existingMissedPool = mergeUniqueById(
                          dbMissed,
                          existingMissedPool,
                        );
                      } catch (err) {
                        setFatalError(
                          err instanceof Error ? err : new Error(String(err)),
                        );
                        return;
                      }
                    }

                    const btDedup = deduplicateImportedTrades(
                      existingBtPool,
                      restored.backtest,
                    );
                    const liveDedup = deduplicateImportedTrades(
                      existingLivePool,
                      restored.live,
                    );
                    const missedDedup = deduplicateImportedTrades(
                      existingMissedPool,
                      restored.missed,
                    );

                    const addedBt = btDedup.addedTrades;
                    const addedLive = liveDedup.addedTrades;
                    const addedMissed = missedDedup.addedTrades.map((tr) => ({
                      ...tr,
                      category: 'missed' as const,
                      isMissed: true,
                    }));
                    const totalAdded =
                      addedBt.length + addedLive.length + addedMissed.length;
                    const totalSkipped =
                      btDedup.skippedDuplicates +
                      liveDedup.skippedDuplicates +
                      missedDedup.skippedDuplicates;

                    if (!firebaseUser) {
                      showToast('Devi essere autenticato per importare su Firebase.');
                      return;
                    }

                    const mainNewToCloud = [...addedBt, ...addedLive];
                    if (mainNewToCloud.length > 0 || addedMissed.length > 0) {
                      try {
                        if (mainNewToCloud.length > 0) {
                          await batchCreateTradesInFirestore(
                            firebaseUser.uid,
                            mainNewToCloud,
                          );
                          mainNewToCloud.forEach((tr) => cloudIdsRef.current.add(tr.id));
                        }
                        if (addedMissed.length > 0) {
                          await batchCreateMissedTradesInFirestore(
                            firebaseUser.uid,
                            addedMissed,
                          );
                          addedMissed.forEach((tr) => missedCloudIdsRef.current.add(tr.id));
                        }
                      } catch (err) {
                        setFatalError(
                          err instanceof Error ? err : new Error(String(err)),
                        );
                        return;
                      }
                    }

                    if (addedBt.length > 0) {
                      setBacktestTrades((prev) =>
                        sortTradesChronologically([...prev, ...addedBt]),
                      );
                    }
                    if (addedLive.length > 0) {
                      setLiveTrades((prev) =>
                        sortTradesChronologically([...prev, ...addedLive]),
                      );
                    }
                    if (addedMissed.length > 0) {
                      setMissedTrades((prev) =>
                        sortTradesChronologically([...prev, ...addedMissed]),
                      );
                    }

                    showToast(
                      lang === 'en'
                        ? `Import complete: ${totalAdded} new trades added, ${totalSkipped} existing trades ignored`
                        : lang === 'es'
                          ? `Importación completada: ${totalAdded} nuevas operaciones añadidas, ${totalSkipped} operaciones existentes omitidas`
                          : `Importazione completata: ${totalAdded} nuove operazioni aggiunte, ${totalSkipped} operazioni già esistenti ignorate`,
                      9000,
                    );
                  } catch {
                    showToast('File JSON non valido o corrotto.');
                  }
                }}
              />
            </label>

            <button
              type="button"
              onClick={() => void handleOpenGeminiReview()}
              className="inline-flex items-center gap-2 rounded-md border border-[#263042] bg-[#121721] px-3.5 py-2 text-xs font-medium text-slate-200 transition-colors hover:border-sky-500/50 whitespace-nowrap shrink-0"
            >
              <Sparkles className="h-3.5 w-3.5 text-sky-400" />
              {t.journal.geminiReview}
            </button>

            {activeTab === 'backtest' || activeTab === 'live' || activeTab === 'missed' ? (
              <button
                type="button"
                disabled={resettingSection}
                onClick={() => {
                  setResetConfirmStep(1);
                  setResetSectionTarget(activeTab);
                }}
                className="inline-flex items-center gap-2 rounded-md border border-rose-500/35 bg-rose-500/10 px-3.5 py-2 text-xs font-medium text-rose-300 transition-colors hover:bg-rose-500/20 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                {t.journal.resetData}
              </button>
            ) : null}
          </div>
        </div>
        ) : null}

        {/* Shared Multi-Select Active Portfolio Assets Bar across Dashboard, Backtest, and Journal Reale (Persisted in Firestore & localStorage; Trade Non Presi excluded) */}
        {(activeTab === 'dashboard' ||
          activeTab === 'backtest' ||
          activeTab === 'live') &&
        backtestPortfolioAssets.length > 0 ? (
          <section
            aria-label="Active Portfolio Assets"
            className="rounded-lg border border-[#1E2634] bg-[#121721] px-4 py-3.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="text-xs font-semibold text-slate-200">
                  Active Portfolio Assets
                </span>
                <span className="rounded border border-[#263042] bg-[#0B0E14] px-2 py-0.5 font-mono text-[11px] text-sky-300 tabular-nums">
                  {portfolioFilterMode === 'all'
                    ? `${backtestPortfolioAssets.length}/${backtestPortfolioAssets.length}`
                    : `${titolariAssets.length}/${backtestPortfolioAssets.length}`}
                </span>

                <div
                  role="group"
                  aria-label="Modalità filtro portafoglio"
                  className="inline-flex items-center rounded-md border border-[#263042] bg-[#0B0E14] p-0.5 text-[11px]"
                >
                  <button
                    type="button"
                    onClick={() => setPortfolioFilterMode('active_only')}
                    className={`rounded px-2.5 py-0.5 font-semibold transition-colors whitespace-nowrap ${
                      portfolioFilterMode === 'active_only'
                        ? 'bg-sky-600 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Solo Attivi
                  </button>
                  <button
                    type="button"
                    onClick={() => setPortfolioFilterMode('all')}
                    className={`rounded px-2.5 py-0.5 font-semibold transition-colors whitespace-nowrap ${
                      portfolioFilterMode === 'all'
                        ? 'bg-emerald-600 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Tutti
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-2 text-[11px]">
                <button
                  type="button"
                  onClick={handleSelectAllPortfolioAssets}
                  className="rounded border border-[#263042] bg-[#0B0E14] px-2.5 py-1 font-medium text-slate-300 transition-colors hover:border-sky-500/50 hover:text-white"
                >
                  {lang === 'en' ? 'All to Titolari' : 'Tutti in Titolari'}
                </button>
                <button
                  type="button"
                  onClick={handleClearPortfolioAssets}
                  className="rounded border border-[#263042] bg-[#0B0E14] px-2.5 py-1 font-medium text-slate-400 transition-colors hover:border-rose-500/40 hover:text-rose-300"
                >
                  {lang === 'en' ? 'Bench all' : 'Tutti in Panchina'}
                </button>
              </div>
            </div>

            {/* Group 1: Titolari (always visible, checked/included by default) */}
            <div className="mt-3">
              <div className="mb-2 flex items-center gap-2">
                <span className="text-[11px] font-semibold tracking-wide text-emerald-300 uppercase">
                  Titolari
                </span>
                <span className="rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-300 tabular-nums">
                  {titolariAssets.length}
                </span>
                {portfolioFilterMode === 'all' ? (
                  <span className="text-[11px] text-emerald-400/80">
                    (inclusi nei calcoli · modalità Tutti attiva)
                  </span>
                ) : null}
              </div>

              {titolariAssets.length === 0 ? (
                <div className="rounded-md border border-dashed border-[#263042] bg-[#0B0E14]/60 px-3 py-2 text-xs text-slate-400">
                  Nessun asset nei Titolari. Apri "Panchina" qui sotto per promuovere almeno un asset.
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  {titolariAssets.map((asset) => (
                    <div
                      key={asset}
                      className={`inline-flex items-center overflow-hidden rounded-md border font-mono text-xs font-medium transition-colors whitespace-nowrap ${
                        portfolioFilterMode === 'all'
                          ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-200'
                          : 'border-sky-500/60 bg-sky-500/15 text-sky-200'
                      }`}
                    >
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={true}
                        onClick={() =>
                          handleTogglePortfolioAsset(asset, backtestPortfolioAssets)
                        }
                        className="inline-flex items-center gap-2 px-2.5 py-1.5 transition-colors hover:bg-white/5"
                      >
                        <span className="flex h-3.5 w-3.5 items-center justify-center rounded-xs border border-sky-400 bg-sky-500 text-[#0B0E14]">
                          <Check className="h-2.5 w-2.5 stroke-[3]" />
                        </span>
                        <span>{asset}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleTogglePortfolioAsset(asset, backtestPortfolioAssets)
                        }
                        title={`Sposta ${asset} in Panchina`}
                        aria-label={`Sposta ${asset} in Panchina`}
                        className="inline-flex items-center gap-1 border-l border-sky-500/30 bg-[#0B0E14]/50 px-2 py-1.5 text-[10px] font-sans font-semibold text-slate-300 transition-colors hover:bg-amber-500/20 hover:text-amber-200"
                      >
                        <ArrowDownRight className="h-3 w-3" />
                        <span>Panchina</span>
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Group 2: Panchina (collapsible accordion hidden by default, containing benched/excluded assets) */}
            <div className="mt-3 border-t border-[#1E2634] pt-2.5">
              <button
                type="button"
                aria-expanded={panchinaExpanded}
                onClick={() => setPanchinaExpanded((prev) => !prev)}
                className="inline-flex items-center gap-2 rounded-md px-1.5 py-1 text-left transition-colors hover:bg-[#0B0E14]"
              >
                {panchinaExpanded ? (
                  <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                )}
                <span className="text-[11px] font-semibold tracking-wide text-slate-400 uppercase">
                  Panchina
                </span>
                <span
                  className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums ${
                    panchinaAssets.length > 0
                      ? 'border-amber-500/35 bg-amber-500/10 text-amber-300'
                      : 'border-[#263042] bg-[#0B0E14] text-slate-500'
                  }`}
                >
                  {panchinaAssets.length}
                </span>
                {portfolioFilterMode === 'all' && panchinaAssets.length > 0 ? (
                  <span className="text-[11px] text-emerald-400/80">
                    (inclusi temporaneamente in modalità Tutti)
                  </span>
                ) : null}
              </button>

              {panchinaExpanded ? (
                <div className="mt-2">
                  {panchinaAssets.length === 0 ? (
                    <div className="rounded-md border border-dashed border-[#263042] bg-[#0B0E14]/50 px-3 py-2 text-xs text-slate-500">
                      Nessun asset in panchina. Usa il pulsante &quot;Panchina&quot; su qualsiasi Titolare per metterlo in panchina.
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2">
                      {panchinaAssets.map((asset) => {
                        const visualChecked = portfolioFilterMode === 'all';
                        return (
                          <div
                            key={asset}
                            className={`inline-flex items-center overflow-hidden rounded-md border font-mono text-xs font-medium transition-colors whitespace-nowrap ${
                              visualChecked
                                ? 'border-emerald-500/40 bg-emerald-500/5 text-slate-300'
                                : 'border-[#1E2634] bg-[#0B0E14] text-slate-400'
                            }`}
                          >
                            <button
                              type="button"
                              role="checkbox"
                              aria-checked={false}
                              onClick={() =>
                                handleTogglePortfolioAsset(asset, backtestPortfolioAssets)
                              }
                              className="inline-flex items-center gap-2 px-2.5 py-1.5 transition-colors hover:bg-white/5 hover:text-slate-200"
                            >
                              <span
                                className={`flex h-3.5 w-3.5 items-center justify-center rounded-xs border ${
                                  visualChecked
                                    ? 'border-emerald-500/50 bg-emerald-500/20 text-emerald-300'
                                    : 'border-slate-600 bg-transparent'
                                }`}
                              >
                                {visualChecked ? (
                                  <Check className="h-2.5 w-2.5 stroke-[3]" />
                                ) : null}
                              </span>
                              <span>{asset}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handleTogglePortfolioAsset(asset, backtestPortfolioAssets)
                              }
                              title={`Promuovi ${asset} nei Titolari`}
                              aria-label={`Promuovi ${asset} nei Titolari`}
                              className="inline-flex items-center gap-1 border-l border-[#263042] bg-[#121721] px-2 py-1.5 text-[10px] font-sans font-semibold text-emerald-300 transition-colors hover:bg-emerald-500/20 hover:text-emerald-200"
                            >
                              <ArrowUpRight className="h-3 w-3" />
                              <span>Titolare</span>
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              ) : null}
            </div>
          </section>
        ) : null}

        {/* TAB 1: DASHBOARD & COMPARISON */}
        {activeTab === 'dashboard' ? (
          <div className="space-y-8">
            {/* Google Sheets Last Sync Summary & "Show Last Synced (X)" Filter Toggle */}
            {lastSyncStats || lastSyncedTrades.length > 0 ? (
              <section
                aria-label="Last Synced Filter"
                className={`rounded-lg border px-4 py-3.5 ${
                  isLastSyncedFilterActive
                    ? 'border-sky-500/50 bg-sky-500/10'
                    : 'border-[#1E2634] bg-[#121721]'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2.5 text-xs">
                    <FileSpreadsheet className="h-4 w-4 shrink-0 text-emerald-400" />
                    {lastSyncStats ? (
                      <span className="font-medium text-slate-200">
                        Sync {lastSyncStats.label}:{' '}
                        <span className="font-mono text-slate-300">
                          {lastSyncStats.skipped} invariati
                        </span>{' '}
                        <span className="text-slate-500">·</span>{' '}
                        <span className="font-mono font-semibold text-amber-400">
                          {lastSyncStats.updated ?? 0} aggiornati
                        </span>{' '}
                        <span className="text-slate-500">·</span>{' '}
                        <span className="font-mono font-semibold text-emerald-400">
                          {lastSyncStats.added} nuovi
                        </span>
                      </span>
                    ) : null}

                    {isLastSyncedFilterActive ? (
                      <span className="rounded border border-sky-400/40 bg-sky-500/15 px-2 py-0.5 font-mono text-[11px] font-semibold text-sky-200">
                        {lang === 'en'
                          ? 'Dashboard filtered to newly synced trades'
                          : 'Dashboard filtrata sui nuovi trade sincronizzati'}
                      </span>
                    ) : null}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {lastSyncedTrades.length > 0 ? (
                      <button
                        type="button"
                        onClick={() => setShowLastSyncedOnly((prev) => !prev)}
                        aria-pressed={showLastSyncedOnly}
                        className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 font-mono text-xs font-semibold transition-colors whitespace-nowrap ${
                          showLastSyncedOnly
                            ? 'border-sky-400 bg-sky-600 text-white shadow-xs'
                            : 'border-sky-500/40 bg-sky-500/10 text-sky-300 hover:bg-sky-500/20'
                        }`}
                      >
                        <span>Show Last Synced ({lastSyncedTrades.length})</span>
                      </button>
                    ) : null}

                    {showLastSyncedOnly ? (
                      <button
                        type="button"
                        onClick={() => setShowLastSyncedOnly(false)}
                        className="inline-flex items-center gap-1.5 rounded-md border border-[#263042] bg-[#0B0E14] px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-slate-500 hover:text-white whitespace-nowrap"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        <span>
                          {lang === 'en' ? 'Show All Trades' : 'Mostra Tutti'}
                        </span>
                      </button>
                    ) : null}
                  </div>
                </div>

                {isLastSyncedFilterActive ? (
                  <div className="mt-3 overflow-x-auto rounded-md border border-[#1E2634] bg-[#0B0E14]">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b border-[#1E2634] text-[11px] text-slate-400">
                          <th className="px-3 py-2">Data</th>
                          <th className="px-3 py-2">Sezione</th>
                          <th className="px-3 py-2">Asset</th>
                          <th className="px-3 py-2">Setup</th>
                          <th className="px-3 py-2">Esito</th>
                          <th className="px-3 py-2 text-right"># R</th>
                          <th className="px-3 py-2">Note</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#1E2634] font-mono text-[11px] tabular-nums">
                        {lastSyncedTrades.map((tr) => (
                          <tr key={tr.id} className="hover:bg-[#121721]">
                            <td className="px-3 py-2 text-slate-300">
                              {formatDisplayDate(tr.date)}
                              {tr.entryTime ? ` · ${tr.entryTime}` : ''}
                            </td>
                            <td className="px-3 py-2 font-sans">
                              <span
                                className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                                  tr.category === 'live'
                                    ? 'border-sky-500/40 bg-sky-500/10 text-sky-300'
                                    : tr.category === 'missed'
                                      ? 'border-amber-500/40 bg-amber-500/10 text-amber-300'
                                      : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                                }`}
                              >
                                {tr.category === 'live'
                                  ? 'Journal Reale'
                                  : tr.category === 'missed'
                                    ? 'Trade Non Presi'
                                    : 'Backtest'}
                              </span>
                            </td>
                            <td className="px-3 py-2 font-semibold text-slate-100">
                              {tr.asset}
                            </td>
                            <td className="px-3 py-2 text-slate-300">{tr.setup}</td>
                            <td className="px-3 py-2">
                              <span
                                className={
                                  tr.outcome === 'TP'
                                    ? 'text-emerald-400'
                                    : tr.outcome === 'PARZIALE'
                                      ? 'text-cyan-300'
                                      : tr.outcome === 'STOP LOSS'
                                        ? 'text-rose-400'
                                        : 'text-slate-300'
                                }
                              >
                                {tr.outcome}
                              </span>
                            </td>
                            <td
                              className={`px-3 py-2 text-right font-semibold ${
                                tr.netR >= 0 ? 'text-emerald-400' : 'text-rose-400'
                              }`}
                            >
                              {formatR(tr.netR)}
                            </td>
                            <td className="max-w-xs truncate px-3 py-2 font-sans text-slate-400">
                              {tr.notes || '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : null}
              </section>
            ) : null}

            {/* Portfolio Rotation Alert Banner (Last 30 Days vs Latest DB Trade Date) */}
            {portfolioRotationAlert ? (
              <section
                role="status"
                aria-label="Portfolio Rotation Alert"
                className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3.5"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-amber-200">
                        🚀 Opportunità Rotazione: {portfolioRotationAlert.opportunities[0].asset} (
                        {formatR(portfolioRotationAlert.opportunities[0].netR)} negli ultimi 30gg) sta
                        sovraperformando {portfolioRotationAlert.opportunities[0].comparedAsset} (
                        {formatR(portfolioRotationAlert.opportunities[0].comparedNetR)})
                      </span>
                      <span className="rounded border border-amber-500/30 bg-[#0B0E14]/70 px-2 py-0.5 font-mono text-[10px] text-amber-300/90 tabular-nums">
                        {formatDisplayDate(portfolioRotationAlert.windowStart)} →{' '}
                        {formatDisplayDate(portfolioRotationAlert.latestDate)}
                      </span>
                    </div>

                    {portfolioRotationAlert.opportunities.length > 1 ? (
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-amber-100/85">
                        {portfolioRotationAlert.opportunities.slice(1).map((opp) => (
                          <span key={opp.asset} className="font-mono">
                            • {opp.asset} ({formatR(opp.netR)}) &gt; {opp.comparedAsset} (
                            {formatR(opp.comparedNetR)})
                          </span>
                        ))}
                      </div>
                    ) : null}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {portfolioRotationAlert.opportunities.map((opp) => (
                      <button
                        key={opp.asset}
                        type="button"
                        onClick={() =>
                          handleTogglePortfolioAsset(opp.asset, backtestPortfolioAssets)
                        }
                        className="rounded border border-amber-400/40 bg-[#0B0E14]/80 px-2.5 py-1 font-mono text-[11px] font-medium text-amber-200 transition-colors hover:border-amber-300 hover:bg-amber-500/20 whitespace-nowrap"
                      >
                        + Attiva {opp.asset}
                      </button>
                    ))}
                  </div>
                </div>
              </section>
            ) : null}

            {/* Prominent Dedicated Akinator Backtest-Only Module (All Assets: Titolari + Panchina) */}
            <AkinatorCard
              backtestTrades={akinatorBacktestTrades}
              titolariAssetSet={activePortfolioAssetSet}
              assetFilter={assetFilter}
              lang={lang}
              t={t}
              onTogglePortfolioAsset={(asset) =>
                handleTogglePortfolioAsset(asset, backtestPortfolioAssets)
              }
            />

            {/* LAST WEEKS & LAST KEY */}
            <LastWeeksLastKeySection
              data={dashboardLastWeeksAndLastKey}
              lang={lang}
            />

            {/* Comparison KPI Strip */}
            <section className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h1 className="text-lg font-semibold text-slate-100">
                    {t.dashboard.heading}
                  </h1>
                  <p className="mt-0.5 text-xs text-slate-400">
                    {t.dashboard.subheading}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <div
                    role="group"
                    aria-label="Periodo confronto Dashboard"
                    className="inline-flex flex-wrap items-center rounded-lg border border-[#1E2634] bg-[#0B0E14] p-1 text-xs"
                  >
                    <button
                      type="button"
                      onClick={() => setDashboardRangeMode('live_period')}
                      className={`rounded-md px-3 py-1.5 font-medium transition-colors whitespace-nowrap ${
                        dashboardRangeMode === 'live_period'
                          ? 'bg-sky-600 text-white shadow-xs'
                          : 'text-slate-400 hover:text-slate-100'
                      }`}
                    >
                      {lang === 'en'
                        ? 'Live Period (from first live trade)'
                        : lang === 'es'
                          ? 'Período Live (desde primer trade real)'
                          : 'Periodo Live (dal primo trade reale)'}
                      {liveStartDate ? (
                        <span
                          className={`ml-1.5 font-mono text-[11px] ${
                            dashboardRangeMode === 'live_period'
                              ? 'text-sky-100'
                              : 'text-slate-500'
                          }`}
                        >
                          · {formatDisplayDate(liveStartDate)}
                        </span>
                      ) : null}
                    </button>
                    <button
                      type="button"
                      onClick={() => setDashboardRangeMode('all_backtest')}
                      className={`rounded-md px-3 py-1.5 font-medium transition-colors whitespace-nowrap ${
                        dashboardRangeMode === 'all_backtest'
                          ? 'bg-sky-600 text-white shadow-xs'
                          : 'text-slate-400 hover:text-slate-100'
                      }`}
                    >
                      {lang === 'en'
                        ? 'Full Backtest History'
                        : lang === 'es'
                          ? 'Todo el Histórico Backtest'
                          : 'Tutto lo Storico Backtest'}
                    </button>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <div className="rounded-lg border border-[#1E2634] bg-[#121721] p-5 shadow-sm">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-slate-400">
                      {t.dashboard.backtestNetR}
                    </span>
                    {isLiveAligned && liveStartDate ? (
                      <span className="rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[10px] text-emerald-300">
                        ≥ {formatDisplayDate(liveStartDate)}
                      </span>
                    ) : null}
                  </div>
                  <div
                    className={`mt-2 font-mono text-2xl font-bold tabular-nums ${
                      dashboardBacktestStats.netR >= 0 ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {formatR(dashboardBacktestStats.netR)}
                  </div>
                  <div className="mt-1.5 font-mono text-xs text-slate-400 tabular-nums">
                    {dashboardBacktestStats.totalTrades} trades ·{' '}
                    {dashboardBacktestStats.winRatePct.toFixed(1)}% WR ·{' '}
                    <span>
                      {lang === 'en' ? 'Avg R:R' : 'RR Medio'}:{' '}
                      <span className="font-semibold text-slate-200">
                        {dashboardBacktestStats.payoffRatio === null
                          ? 'Max'
                          : `${dashboardBacktestStats.payoffRatio.toFixed(2)} : 1`}
                      </span>
                    </span>
                  </div>
                  <div className="mt-1 font-mono text-[11px] text-slate-400 tabular-nums">
                    {dashboardBacktestStats.wins} TP
                    {dashboardBacktestStats.partials > 0 ? (
                      <>
                        {' · '}
                        <span className="text-cyan-300">
                          {dashboardBacktestStats.partials} PARZ
                        </span>
                      </>
                    ) : null}{' '}
                    · {dashboardBacktestStats.losses} SL ·{' '}
                    {dashboardBacktestStats.breakevens} BE · {dashboardBacktestStats.unfilled} UF
                  </div>
                </div>

                <div className="rounded-lg border border-[#1E2634] bg-[#121721] p-5 shadow-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-medium text-slate-400">
                      {t.dashboard.liveNetR}
                    </span>
                    {dashboardWorkPauseComparison.excludedLiveCount > 0 ? (
                      <span className="font-mono text-[10px] text-amber-300/90">
                        {lang === 'en'
                          ? `Excl. ${dashboardWorkPauseComparison.excludedLiveCount} PAUSA LAVORO`
                          : lang === 'es'
                            ? `Sin ${dashboardWorkPauseComparison.excludedLiveCount} PAUSA LAVORO`
                            : `Escl. ${dashboardWorkPauseComparison.excludedLiveCount} PAUSA LAVORO`}
                      </span>
                    ) : null}
                  </div>
                  <div
                    className={`mt-2 font-mono text-2xl font-bold tabular-nums ${
                      dashboardLiveStats.netR >= 0 ? 'text-sky-400' : 'text-rose-400'
                    }`}
                  >
                    {formatR(dashboardLiveStats.netR)}
                  </div>
                  <div className="mt-1.5 font-mono text-xs text-slate-400 tabular-nums">
                    {dashboardLiveStats.totalTrades} trades ·{' '}
                    {dashboardLiveStats.winRatePct.toFixed(1)}% WR ·{' '}
                    <span>
                      {lang === 'en' ? 'Avg R:R' : 'RR Medio'}:{' '}
                      <span className="font-semibold text-slate-200">
                        {dashboardLiveStats.payoffRatio === null
                          ? 'Max'
                          : `${dashboardLiveStats.payoffRatio.toFixed(2)} : 1`}
                      </span>
                    </span>
                  </div>
                  <div className="mt-1 font-mono text-[11px] text-slate-400 tabular-nums">
                    {dashboardLiveStats.wins} TP
                    {dashboardLiveStats.partials > 0 ? (
                      <>
                        {' · '}
                        <span className="text-cyan-300">
                          {dashboardLiveStats.partials} PARZ
                        </span>
                      </>
                    ) : null}{' '}
                    · {dashboardLiveStats.losses} SL ·{' '}
                    {dashboardLiveStats.breakevens} BE · {dashboardLiveStats.unfilled} UF
                  </div>
                </div>

                <div className="rounded-lg border border-[#1E2634] bg-[#121721] p-5 shadow-sm">
                  <div className="flex items-center gap-1.5 text-xs font-medium text-slate-400">
                    <span>{t.dashboard.executionGap}</span>
                    <InfoTooltip
                      align="center"
                      text={
                        lang === 'en'
                          ? 'Real Net R (excluding PAUSA LAVORO) minus Backtest Net R for the selected period, paired with Real vs Backtest Avg R:R variance.'
                          : lang === 'es'
                            ? 'R Neto Real (sin PAUSA LAVORO) menos R Neto Backtest del período seleccionado, junto con la diferencia de RR medio.'
                            : 'R Netto Reale (esclusa PAUSA LAVORO) meno R Netto Backtest nel periodo selezionato, con scostamento sul RR medio.'
                      }
                    />
                  </div>
                  <div
                    className={`mt-2 font-mono text-2xl font-bold tabular-nums ${
                      dashboardExecutionDeltaR >= 0 ? 'text-emerald-400' : 'text-amber-400'
                    }`}
                  >
                    {formatR(dashboardExecutionDeltaR)}
                  </div>
                  <div className="mt-1.5 font-mono text-xs text-slate-400 tabular-nums">
                    {t.dashboard.liveSeries}: {formatR(dashboardLiveStats.netR)} · {t.dashboard.backtestSeries}:{' '}
                    {formatR(dashboardBacktestStats.netR)}
                  </div>
                  {(() => {
                    const liveRR = dashboardLiveStats.payoffRatio;
                    const btRR = dashboardBacktestStats.payoffRatio;
                    const hasBothTrades =
                      dashboardLiveStats.totalTrades > 0 &&
                      dashboardBacktestStats.totalTrades > 0;
                    if (!hasBothTrades || liveRR === null || btRR === null) {
                      return (
                        <div className="mt-1 font-mono text-[11px] text-slate-400 tabular-nums">
                          {lang === 'en'
                            ? 'R:R Variance:'
                            : lang === 'es'
                              ? 'Diferencia R:R:'
                              : 'Scostamento RR Medio:'}{' '}
                          {hasBothTrades
                            ? `${liveRR === null ? 'Max' : `${liveRR.toFixed(2)}:1`} vs ${btRR === null ? 'Max' : `${btRR.toFixed(2)}:1`}`
                            : 'N/D'}
                        </div>
                      );
                    }
                    const rrDelta = roundTo(liveRR - btRR, 2);
                    const rrSign = rrDelta > 0 ? '+' : '';
                    return (
                      <div className="mt-1 font-mono text-[11px] text-slate-400 tabular-nums">
                        {lang === 'en'
                          ? 'R:R Variance:'
                          : lang === 'es'
                            ? 'Diferencia R:R:'
                            : 'Scostamento RR Medio:'}{' '}
                        <span
                          className={`font-semibold ${
                            rrDelta >= 0 ? 'text-emerald-400' : 'text-amber-400'
                          }`}
                        >
                          {rrSign}
                          {rrDelta.toFixed(2)}
                        </span>{' '}
                        <span className="text-slate-400">
                          ({liveRR.toFixed(2)} vs {btRR.toFixed(2)})
                        </span>
                      </div>
                    );
                  })()}
                  {dashboardLiveStats.totalTrades > 0 && dashboardBacktestStats.totalTrades > 0 ? (
                    (() => {
                      const wrDelta = roundTo(
                        dashboardLiveStats.winRatePct - dashboardBacktestStats.winRatePct,
                        1,
                      );
                      const wrSign = wrDelta > 0 ? '+' : '';
                      return (
                        <div className="mt-1 space-y-1 font-mono text-[11px] text-slate-400 tabular-nums">
                          <div>
                            {lang === 'en'
                              ? 'Win Rate Delta:'
                              : lang === 'es'
                                ? 'Diferencia WR:'
                                : 'Scostamento WR:'}{' '}
                            <span
                              className={`font-semibold ${
                                wrDelta >= 0 ? 'text-emerald-400' : 'text-amber-400'
                              }`}
                            >
                              {wrSign}
                              {wrDelta.toFixed(1)}%
                            </span>{' '}
                            <span>
                              ({dashboardLiveStats.winRatePct.toFixed(1)}% vs{' '}
                              {dashboardBacktestStats.winRatePct.toFixed(1)}%)
                            </span>
                          </div>
                          {dashboardGapRecovery.hasComparison ? (
                            <div>
                              {dashboardGapRecovery.status === 'recovered' ? (
                                <span className="text-emerald-400">
                                  {lang === 'en'
                                    ? `Prior gap (${formatR(dashboardGapRecovery.worstGapR)}) recovered`
                                    : lang === 'es'
                                      ? `Gap previo (${formatR(dashboardGapRecovery.worstGapR)}) recuperado`
                                      : `Gap prec. (${formatR(dashboardGapRecovery.worstGapR)}) recuperato`}
                                </span>
                              ) : dashboardGapRecovery.status === 'partial' ? (
                                <span className="text-sky-300">
                                  {lang === 'en'
                                    ? `Gap recovery: +${dashboardGapRecovery.recoveredR.toFixed(2)} R of ${Math.abs(dashboardGapRecovery.worstGapR).toFixed(2)} R (${dashboardGapRecovery.recoveryPct}%)`
                                    : lang === 'es'
                                      ? `Recuperación gap: +${dashboardGapRecovery.recoveredR.toFixed(2)} R de ${Math.abs(dashboardGapRecovery.worstGapR).toFixed(2)} R (${dashboardGapRecovery.recoveryPct}%)`
                                      : `Recupero gap: +${dashboardGapRecovery.recoveredR.toFixed(2)} R su ${Math.abs(dashboardGapRecovery.worstGapR).toFixed(2)} R (${dashboardGapRecovery.recoveryPct}%)`}
                                </span>
                              ) : dashboardGapRecovery.status === 'ahead' ? (
                                <span className="text-emerald-400">
                                  {lang === 'en'
                                    ? 'Aligned / ahead of Backtest'
                                    : lang === 'es'
                                      ? 'Alineado / sobre Backtest'
                                      : 'Allineato / sopra Backtest'}
                                </span>
                              ) : (
                                <span className="text-amber-400">
                                  {lang === 'en'
                                    ? `Open gap vs BT: ${formatR(dashboardGapRecovery.currentGapR)}`
                                    : lang === 'es'
                                      ? `Gap abierto vs BT: ${formatR(dashboardGapRecovery.currentGapR)}`
                                      : `Gap aperto vs BT: ${formatR(dashboardGapRecovery.currentGapR)}`}
                                </span>
                              )}
                            </div>
                          ) : null}
                          {dashboardDisciplineMetrics.brokerVarianceCount > 0 ||
                          dashboardDisciplineMetrics.unforcedErrorsCount > 0 ? (
                            <div className="text-slate-400">
                              Tick/Spread Var:{' '}
                              <span className="font-semibold text-cyan-300">
                                {dashboardDisciplineMetrics.brokerVarianceCount} (
                                {formatR(dashboardDisciplineMetrics.brokerVarianceNetR)})
                              </span>{' '}
                              · Human Error:{' '}
                              <span
                                className={`font-semibold ${
                                  dashboardDisciplineMetrics.unforcedErrorsCount > 0
                                    ? 'text-rose-300'
                                    : 'text-emerald-400'
                                }`}
                              >
                                {dashboardDisciplineMetrics.unforcedErrorsCount}
                              </span>
                            </div>
                          ) : null}
                        </div>
                      );
                    })()
                  ) : null}
                </div>

                {(() => {
                  const btExecuted = dashboardBacktestStats.executedTradesCount;
                  const btNetExpectancy = dashboardBacktestStats.avgRExcludingUf;
                  const btWinPct = dashboardBacktestStats.winRatePct;
                  const btLossPct =
                    btExecuted > 0
                      ? roundTo(
                          ((dashboardBacktestStats.losses +
                            dashboardBacktestStats.losingPartials) /
                            btExecuted) *
                            100,
                          1,
                        )
                      : 0;
                  const btAvgWinR = dashboardBacktestStats.avgWinR;
                  const btAvgLossR = dashboardBacktestStats.avgLossR;
                  const btPfText = dashboardBacktestStats.profitFactorInfinite
                    ? 'Max'
                    : dashboardBacktestStats.profitFactor.toFixed(2);

                  const realExecuted = dashboardLiveStats.executedTradesCount;
                  const realNetExpectancy = dashboardLiveStats.avgRExcludingUf;
                  const realWinPct = dashboardLiveStats.winRatePct;
                  const realLossPct =
                    realExecuted > 0
                      ? roundTo(
                          ((dashboardLiveStats.losses +
                            dashboardLiveStats.losingPartials) /
                            realExecuted) *
                            100,
                          1,
                        )
                      : 0;
                  const realAvgWinR = dashboardLiveStats.avgWinR;
                  const realAvgLossR = dashboardLiveStats.avgLossR;

                  return (
                    <div className="rounded-lg border border-sky-500/45 bg-gradient-to-b from-sky-500/[0.08] to-[#121721] p-5 shadow-sm">
                      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-300">
                          <span>
                            {lang === 'en'
                              ? 'Math Expectancy · Backtest Only'
                              : lang === 'es'
                                ? 'Esperanza Matemática · Solo Backtest'
                                : 'Expectancy Matematica · Solo Backtest'}
                          </span>
                          <InfoTooltip
                            align="right"
                            text={
                              lang === 'en'
                                ? 'Expectancy = (Win% × Avg Win) − (Loss% × Avg Loss) = Net R ÷ Executed Trades (excl. UNFILLED). Positive PARZIALE counts as win, negative as loss.'
                                : lang === 'es'
                                  ? 'Esperanza = (Win% × Avg Win) − (Loss% × Avg Loss) = R Neto ÷ Trades Ejecutados (sin UNFILLED).'
                                  : 'Expectancy = (Win% × Avg Win) − (Loss% × Avg Loss) = R Netto ÷ Trade Eseguiti (escl. UNFILLED). I PARZIALE seguono il segno di # R.'
                            }
                          />
                        </span>
                        <span className="rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[10px] font-medium text-emerald-300 whitespace-nowrap">
                          {lang === 'en'
                            ? 'Backtest Only (Benchmark)'
                            : lang === 'es'
                              ? 'Solo Backtest (Benchmark)'
                              : 'Solo Backtest (Benchmark)'}
                        </span>
                      </div>
                      <div className="mt-2 flex items-baseline gap-1.5">
                        <span
                          className={`font-mono text-2xl font-bold tabular-nums ${
                            btNetExpectancy > 0
                              ? 'text-emerald-400'
                              : btNetExpectancy < 0
                                ? 'text-rose-400'
                                : 'text-slate-100'
                          }`}
                        >
                          {formatR(btNetExpectancy)}
                        </span>
                        <span className="font-mono text-[11px] text-slate-400">
                          {lang === 'en'
                            ? '/ exec. trade'
                            : lang === 'es'
                              ? '/ trade ejec.'
                              : '/ trade eseg.'}
                        </span>
                      </div>
                      <div className="mt-1.5 font-mono text-[11px] text-slate-300 tabular-nums">
                        <span className="text-emerald-300">
                          ({btWinPct.toFixed(1)}% × +{btAvgWinR.toFixed(2)}R)
                        </span>{' '}
                        <span className="text-slate-500">−</span>{' '}
                        <span className="text-rose-300">
                          ({btLossPct.toFixed(1)}% × {btAvgLossR.toFixed(2)}R)
                        </span>
                      </div>
                      <div className="mt-1 font-mono text-[11px] text-slate-400 tabular-nums">
                        {btExecuted}{' '}
                        {lang === 'en'
                          ? 'exec.'
                          : lang === 'es'
                            ? 'ejec.'
                            : 'eseg.'}{' '}
                        {lang === 'en'
                          ? '(excl. UF)'
                          : lang === 'es'
                            ? '(sin UF)'
                            : '(escl. UF)'}{' '}
                        · WR {btWinPct.toFixed(1)}% · PF{' '}
                        <span className="font-semibold text-slate-200">{btPfText}</span>
                      </div>
                      <div className="mt-2 border-t border-[#1E2634]/80 pt-2 font-mono text-[10px] leading-relaxed text-slate-400 tabular-nums">
                        <span className="text-slate-500">
                          {lang === 'en'
                            ? 'Journal Reale (ref.):'
                            : lang === 'es'
                              ? 'Journal Reale (ref.):'
                              : 'Journal Reale (rif.):'}
                        </span>{' '}
                        <span className="text-slate-300">{formatR(realNetExpectancy)}</span> /{' '}
                        {lang === 'en'
                          ? 'exec. trade'
                          : lang === 'es'
                            ? 'trade ejec.'
                            : 'trade eseg.'}{' '}
                        · ({realWinPct.toFixed(1)}% × +{realAvgWinR.toFixed(2)}R) - (
                        {realLossPct.toFixed(1)}% × {realAvgLossR.toFixed(2)}R) · {realExecuted}{' '}
                        {lang === 'en'
                          ? 'exec.'
                          : lang === 'es'
                            ? 'ejec.'
                            : 'eseg.'}
                      </div>
                    </div>
                  );
                })()}
              </div>

              {/* Separate Work Hours Tracking: Missed R during PAUSA LAVORO alongside Full Backtest Benchmark */}
              <div className="rounded-lg border border-amber-500/35 bg-[#121721] px-5 py-4 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-300">
                      <span>
                        {lang === 'en'
                          ? 'Missed R During Work Hours (PAUSA LAVORO)'
                          : lang === 'es'
                            ? 'R Perdidos en Horario Laboral (PAUSA LAVORO)'
                            : 'R Mancati in Orario Lavorativo (PAUSA LAVORO)'}
                      </span>
                      <InfoTooltip
                        align="left"
                        text={
                          lang === 'en'
                            ? 'Execution Delta (Excl. Work) = Real Live Net R − (Full Backtest Net R − PAUSA LAVORO Net R). Measures performance strictly on reachable non-work opportunities.'
                            : lang === 'es'
                              ? 'Delta Neto (Sin Trabajo) = R Neto Real − (R Neto Backtest − R PAUSA LAVORO).'
                              : 'Scostamento Netto (Escl. Lavoro) = R Netto Reale − (R Netto Backtest − R PAUSA LAVORO). Isola la qualità di esecuzione fuori orario lavorativo.'
                        }
                      />
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-400">
                      {lang === 'en'
                        ? 'Excluded from Real Win Rate, Real Net R, and operational errors · tracked alongside full Backtest benchmark.'
                        : lang === 'es'
                          ? 'Excluidos de Win Rate Real, R Neto Real y errores operativos · comparados con el benchmark completo de Backtest.'
                          : 'Esclusi da Win Rate Reale, R Netto Reale ed errori operativi · tracciati separatamente accanto al benchmark Backtest completo.'}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-6 font-mono tabular-nums">
                    <div>
                      <div className="text-[10px] text-slate-400">
                        {lang === 'en'
                          ? 'Missed R (Work Hours)'
                          : lang === 'es'
                            ? 'R Perdidos (Trabajo)'
                            : 'R Mancati (Pausa Lavoro)'}
                      </div>
                      <div
                        className={`text-base font-bold ${
                          dashboardWorkPauseStats.totalTrades === 0
                            ? 'text-slate-400'
                            : dashboardWorkPauseStats.netR > 0
                              ? 'text-amber-300'
                              : dashboardWorkPauseStats.netR < 0
                                ? 'text-emerald-400'
                                : 'text-slate-200'
                        }`}
                      >
                        {formatR(dashboardWorkPauseStats.netR)}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        {dashboardWorkPauseStats.totalTrades} trade ({dashboardWorkPauseStats.wins} TP
                        {dashboardWorkPauseStats.partials > 0 ? (
                          <>
                            {' · '}
                            <span className="text-cyan-300">
                              {dashboardWorkPauseStats.partials} PARZ
                            </span>
                          </>
                        ) : null}{' '}
                        · {dashboardWorkPauseStats.losses} SL · {dashboardWorkPauseStats.breakevens} BE)
                      </div>
                    </div>

                    <div className="hidden h-8 w-px bg-[#1E2634] sm:block" />

                    <div>
                      <div className="text-[10px] text-slate-400">
                        {lang === 'en' ? 'Full Backtest' : 'Backtest Completo'}
                      </div>
                      <div className="text-sm font-semibold text-emerald-400">
                        {formatR(dashboardBacktestStats.netR)}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        WR {dashboardBacktestStats.winRatePct.toFixed(1)}%
                      </div>
                    </div>

                    <div>
                      <div className="text-[10px] text-slate-400">
                        {lang === 'en' ? 'Real Live (Clean)' : 'Reale (Escl. Lavoro)'}
                      </div>
                      <div className="text-sm font-semibold text-sky-400">
                        {formatR(dashboardLiveStats.netR)}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        WR {dashboardLiveStats.winRatePct.toFixed(1)}%
                      </div>
                    </div>

                    <div>
                      <div className="text-[10px] text-slate-400">
                        {lang === 'en'
                          ? 'Execution Delta (Excl. Work)'
                          : lang === 'es'
                            ? 'Delta Neto (Sin Trabajo)'
                            : 'Scostamento Netto (Escl. Lavoro)'}
                      </div>
                      {(() => {
                        const netExclWork = roundTo(
                          dashboardLiveStats.netR -
                            (dashboardBacktestStats.netR - dashboardWorkPauseStats.netR),
                          2,
                        );
                        return (
                          <div
                            className={`text-sm font-semibold ${
                              netExclWork >= 0 ? 'text-emerald-400' : 'text-rose-400'
                            }`}
                          >
                            {formatR(netExclWork)}
                          </div>
                        );
                      })()}
                      <div className="text-[10px] text-slate-400">
                        {lang === 'en' ? 'vs reachable BT' : 'vs BT raggiungibile'}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </section>

            {/* AI Discipline & Execution Coach (Dashboard-only Gemini diagnostic) */}
            <AiDisciplineCoachCard
              lang={lang}
              assetFilter={assetFilter}
              selectedSetup={selectedSetup}
              rangeMode={dashboardRangeMode}
              liveStartDate={effectiveLiveComparisonStartDate}
              liveStartDateByAsset={liveStartDateByAsset}
              liveStats={dashboardLiveStats}
              backtestStats={
                liveStartDateByAsset.size > 0
                  ? liveAlignedBacktestStats
                  : dashboardBacktestStats
              }
              liveTrades={visibleDashboardLiveTrades}
              backtestTrades={liveAlignedBacktestTrades}
              missedTrades={liveAlignedMissedTrades}
              onLastMistakeClick={handleLastMistakeClick}
            />

            {/* Dual Date-Aligned Equity Curve */}
            <EquityChart
              title={t.dashboard.equityTitle}
              subtitle={
                isLiveAligned && liveStartDate
                  ? `${t.dashboard.equitySubtitle} · Timeline allineata dal ${formatDisplayDate(liveStartDate)}`
                  : `${t.dashboard.equitySubtitle} · Timeline cronologica condivisa`
              }
              emptyMessage={t.dashboard.noEquityData}
              xAxisMode="date"
              dateRangeStart={isLiveAligned && liveStartDate ? liveStartDate : undefined}
              primarySeries={{
                label: t.dashboard.backtestSeries,
                color: '#10B981',
                stats: dashboardBacktestStats,
              }}
              secondarySeries={{
                label: t.dashboard.liveSeries,
                color: '#38BDF8',
                stats: dashboardLiveStats,
              }}
            />

            {/* Compact Mon-Fri Breakdown (Combined Backtest + Live Data) */}
            <WeekdayBreakdownCard
              trades={visibleDashboardCombinedTrades}
              lang={lang}
              subtitle={
                lang === 'en'
                  ? 'Combined Backtest + Live Journaling performance by trading day (Avg R & Win Rate exclude UF).'
                  : lang === 'es'
                    ? 'Rendimiento combinado Backtest + Live por día operativo (Avg R y Win Rate excluyen UF).'
                    : 'Performance combinata Backtest + Journal Reale per giorno operativo (Avg R e Win Rate escludono UF).'
              }
              emptyMessage={t.dashboard.noEquityData}
            />

            {/* Comparison Matrix Table (Strictly Aligned to Journal Reale Start Date) */}
            <section className="overflow-hidden rounded-lg border border-[#1E2634] bg-[#121721] shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1E2634] px-5 py-3.5">
                <h3 className="text-sm font-semibold text-slate-100">
                  {t.dashboard.comparisonTableTitle}
                </h3>
                {matrixLiveStartDate ? (
                  <span
                    title={
                      matrixWindowEndDate
                        ? `${formatDisplayDate(matrixLiveStartDate)} → ${formatDisplayDate(matrixWindowEndDate)}`
                        : formatDisplayDate(matrixLiveStartDate)
                    }
                    className="rounded border border-emerald-500/35 bg-emerald-500/10 px-2 py-0.5 font-mono text-[11px] text-emerald-300/90 tabular-nums"
                  >
                    {lang === 'en'
                      ? `Aligned from ${formatDisplayDate(matrixLiveStartDate)}`
                      : lang === 'es'
                        ? `Alineado desde ${formatDisplayDate(matrixLiveStartDate)}`
                        : `Allineato dal ${formatDisplayDate(matrixLiveStartDate)}`}
                  </span>
                ) : (
                  <span className="rounded border border-amber-500/35 bg-amber-500/10 px-2 py-0.5 font-mono text-[11px] text-amber-300/90">
                    {lang === 'en'
                      ? 'No Real Journal trades yet'
                      : lang === 'es'
                        ? 'Sin trades en Journal Reale'
                        : 'Nessun trade in Journal Reale'}
                  </span>
                )}
              </div>
              {!matrixLiveStartDate ? (
                <div className="border-b border-[#1E2634] bg-amber-500/[0.06] px-5 py-2.5 text-xs text-amber-200/90">
                  {lang === 'en'
                    ? 'Record or import at least one Journal Reale trade under the active filters to align Backtest performance from the live trading start date.'
                    : lang === 'es'
                      ? 'Registra o importa al menos un trade en Journal Reale con los filtros activos para alinear el Backtest desde la fecha de inicio real.'
                      : 'Registra o importa almeno un trade in Journal Reale con i filtri attivi per allineare automaticamente il Backtest dalla data di inizio operatività reale.'}
                </div>
              ) : null}
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#1E2634] bg-[#0B0E14] text-slate-400">
                      <th className="px-5 py-3">{t.dashboard.metricCol}</th>
                      <th className="px-5 py-3 text-right">{t.nav.backtest}</th>
                      <th className="px-5 py-3 text-right">
                        <div>{t.nav.live}</div>
                        {matrixWorkPauseComparison.excludedLiveCount > 0 ? (
                          <div className="font-mono text-[10px] font-normal text-slate-400">
                            {lang === 'en' ? 'excl. PAUSA LAVORO' : 'escl. PAUSA LAVORO'}
                          </div>
                        ) : null}
                      </th>
                      <th className="px-5 py-3 text-right text-amber-300">
                        <div>
                          {lang === 'en' ? 'Work Hours (Missed)' : 'Pausa Lavoro (R Mancati)'}
                        </div>
                        <div className="font-mono text-[10px] font-normal text-slate-400">
                          PAUSA LAVORO
                        </div>
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1E2634] font-mono tabular-nums">
                    <tr>
                      <td className="px-5 py-3 font-sans text-slate-300">
                        {t.dashboard.tradesCount}
                      </td>
                      <td className="px-5 py-3 text-right text-slate-100">
                        <div>{matrixBacktestStats.totalTrades}</div>
                        {matrixBacktestStats.totalTrades > 0 ? (
                          <div className="mt-0.5 text-[10px] text-slate-400">
                            {matrixBacktestStats.wins} TP
                            {matrixBacktestStats.partials > 0 ? (
                              <>
                                {' · '}
                                <span className="text-cyan-300">
                                  {matrixBacktestStats.partials} PARZ
                                </span>
                              </>
                            ) : null}{' '}
                            · {matrixBacktestStats.losses} SL ·{' '}
                            {matrixBacktestStats.breakevens} BE · {matrixBacktestStats.unfilled} UF
                          </div>
                        ) : null}
                      </td>
                      <td className="px-5 py-3 text-right text-slate-100">
                        <div>{dashboardLiveStats.totalTrades}</div>
                        {dashboardLiveStats.totalTrades > 0 ? (
                          <div className="mt-0.5 text-[10px] text-slate-400">
                            {dashboardLiveStats.wins} TP
                            {dashboardLiveStats.partials > 0 ? (
                              <>
                                {' · '}
                                <span className="text-cyan-300">
                                  {dashboardLiveStats.partials} PARZ
                                </span>
                              </>
                            ) : null}{' '}
                            · {dashboardLiveStats.losses} SL ·{' '}
                            {dashboardLiveStats.breakevens} BE · {dashboardLiveStats.unfilled} UF
                          </div>
                        ) : null}
                      </td>
                      <td className="px-5 py-3 text-right text-amber-200">
                        <div>{matrixWorkPauseStats.totalTrades}</div>
                        {matrixWorkPauseStats.totalTrades > 0 ? (
                          <div className="mt-0.5 text-[10px] text-slate-400">
                            {matrixWorkPauseStats.wins} TP
                            {matrixWorkPauseStats.partials > 0 ? (
                              <>
                                {' · '}
                                <span className="text-cyan-300">
                                  {matrixWorkPauseStats.partials} PARZ
                                </span>
                              </>
                            ) : null}{' '}
                            · {matrixWorkPauseStats.losses} SL ·{' '}
                            {matrixWorkPauseStats.breakevens} BE · {matrixWorkPauseStats.unfilled} UF
                          </div>
                        ) : null}
                      </td>
                    </tr>
                    <tr>
                      <td className="px-5 py-3 font-sans text-slate-300">
                        {lang === 'en'
                          ? 'Trades per Week'
                          : lang === 'es'
                            ? 'Trades por Semana'
                            : 'Trade a Settimana'}
                      </td>
                      {(() => {
                        const unit =
                          lang === 'en' ? '/ wk' : lang === 'es' ? '/ sem' : '/ sett';
                        const weekSub =
                          matrixWindowWeeks > 0
                            ? lang === 'en'
                              ? `over ${matrixWindowWeeks} ${matrixWindowWeeks === 1 ? 'wk' : 'wks'}`
                              : lang === 'es'
                                ? `en ${matrixWindowWeeks} sem`
                                : `su ${matrixWindowWeeks} sett`
                            : '—';
                        const fmtPerWk = (count: number) =>
                          matrixWindowWeeks > 0 && Number.isFinite(count / matrixWindowWeeks)
                            ? `${(count / matrixWindowWeeks).toFixed(1)} ${unit}`
                            : '—';
                        return (
                          <>
                            <td className="px-5 py-3 text-right text-slate-100">
                              <div>{fmtPerWk(matrixBacktestStats.totalTrades)}</div>
                              <div className="mt-0.5 text-[10px] text-slate-400">
                                {weekSub}
                              </div>
                            </td>
                            <td className="px-5 py-3 text-right text-slate-100">
                              <div>{fmtPerWk(dashboardLiveStats.totalTrades)}</div>
                              <div className="mt-0.5 text-[10px] text-slate-400">
                                {weekSub}
                              </div>
                            </td>
                            <td className="px-5 py-3 text-right text-amber-200">
                              <div>{fmtPerWk(matrixWorkPauseStats.totalTrades)}</div>
                              <div className="mt-0.5 text-[10px] text-slate-400">
                                {weekSub}
                              </div>
                            </td>
                          </>
                        );
                      })()}
                    </tr>
                    <tr>
                      <td className="px-5 py-3 font-sans text-slate-300">
                        {t.dashboard.winRate}
                      </td>
                      <td className="px-5 py-3 text-right text-slate-100">
                        {matrixBacktestStats.totalTrades > 0
                          ? `${matrixBacktestStats.winRatePct.toFixed(1)}%`
                          : '—'}
                      </td>
                      <td className="px-5 py-3 text-right text-slate-100">
                        {dashboardLiveStats.totalTrades > 0
                          ? `${dashboardLiveStats.winRatePct.toFixed(1)}%`
                          : '—'}
                      </td>
                      <td className="px-5 py-3 text-right text-amber-200">
                        {matrixWorkPauseStats.totalTrades > 0
                          ? `${matrixWorkPauseStats.winRatePct.toFixed(1)}%`
                          : '—'}
                      </td>
                    </tr>
                    <tr>
                      <td className="px-5 py-3 font-sans text-slate-300">
                        {t.journal.netRR}
                      </td>
                      <td className="px-5 py-3 text-right font-semibold text-emerald-400">
                        {matrixBacktestStats.totalTrades > 0
                          ? formatR(matrixBacktestStats.netR)
                          : '—'}
                      </td>
                      <td className="px-5 py-3 text-right font-semibold text-sky-400">
                        {dashboardLiveStats.totalTrades > 0
                          ? formatR(dashboardLiveStats.netR)
                          : '—'}
                      </td>
                      <td className="px-5 py-3 text-right font-semibold text-amber-300">
                        {matrixWorkPauseStats.totalTrades > 0
                          ? formatR(matrixWorkPauseStats.netR)
                          : '—'}
                      </td>
                    </tr>
                    <tr>
                      <td className="px-5 py-3 font-sans text-slate-300">
                        {t.dashboard.expectancy}
                      </td>
                      <td className="px-5 py-3 text-right text-slate-100">
                        {matrixBacktestStats.totalTrades > 0
                          ? formatR(matrixBacktestStats.expectancyR)
                          : '—'}
                      </td>
                      <td className="px-5 py-3 text-right text-slate-100">
                        {dashboardLiveStats.totalTrades > 0
                          ? formatR(dashboardLiveStats.expectancyR)
                          : '—'}
                      </td>
                      <td className="px-5 py-3 text-right text-slate-300">
                        {matrixWorkPauseStats.totalTrades > 0
                          ? formatR(matrixWorkPauseStats.expectancyR)
                          : '—'}
                      </td>
                    </tr>
                    <tr>
                      <td className="px-5 py-3 font-sans text-slate-300">
                        {t.dashboard.maxDrawdown}
                      </td>
                      <td className="px-5 py-3 text-right text-rose-400">
                        {matrixBacktestStats.totalTrades > 0
                          ? `-${matrixBacktestStats.maxDrawdownR.toFixed(2)} R`
                          : '—'}
                      </td>
                      <td className="px-5 py-3 text-right text-rose-400">
                        {dashboardLiveStats.totalTrades > 0
                          ? `-${dashboardLiveStats.maxDrawdownR.toFixed(2)} R`
                          : '—'}
                      </td>
                      <td className="px-5 py-3 text-right text-rose-300">
                        {matrixWorkPauseStats.totalTrades > 0
                          ? `-${matrixWorkPauseStats.maxDrawdownR.toFixed(2)} R`
                          : '—'}
                      </td>
                    </tr>
                    <tr>
                      <td className="px-5 py-3 font-sans text-slate-300">
                        {t.dashboard.profitFactor}
                      </td>
                      <td className="px-5 py-3 text-right text-slate-100">
                        {matrixBacktestStats.totalTrades === 0
                          ? '—'
                          : matrixBacktestStats.profitFactorInfinite
                            ? 'Max'
                            : matrixBacktestStats.profitFactor.toFixed(2)}
                      </td>
                      <td className="px-5 py-3 text-right text-slate-100">
                        {dashboardLiveStats.totalTrades === 0
                          ? '—'
                          : dashboardLiveStats.profitFactorInfinite
                            ? 'Max'
                            : dashboardLiveStats.profitFactor.toFixed(2)}
                      </td>
                      <td className="px-5 py-3 text-right text-slate-300">
                        {matrixWorkPauseStats.totalTrades === 0
                          ? '—'
                          : matrixWorkPauseStats.profitFactorInfinite
                            ? 'Max'
                            : matrixWorkPauseStats.profitFactor.toFixed(2)}
                      </td>
                    </tr>
                    <tr>
                      <td className="px-5 py-3 font-sans text-slate-300">
                        Payoff Ratio (R:R)
                      </td>
                      <td className="px-5 py-3 text-right text-slate-100">
                        {matrixBacktestStats.totalTrades === 0
                          ? '—'
                          : matrixBacktestStats.payoffRatio === null
                            ? 'Max'
                            : `${matrixBacktestStats.payoffRatio.toFixed(2)} : 1`}
                      </td>
                      <td className="px-5 py-3 text-right text-slate-100">
                        {dashboardLiveStats.totalTrades === 0
                          ? '—'
                          : dashboardLiveStats.payoffRatio === null
                            ? 'Max'
                            : `${dashboardLiveStats.payoffRatio.toFixed(2)} : 1`}
                      </td>
                      <td className="px-5 py-3 text-right text-slate-300">
                        {matrixWorkPauseStats.totalTrades === 0
                          ? '—'
                          : matrixWorkPauseStats.payoffRatio === null
                            ? 'Max'
                            : `${matrixWorkPauseStats.payoffRatio.toFixed(2)} : 1`}
                      </td>
                    </tr>
                    <tr>
                      <td className="px-5 py-3 font-sans text-slate-300">
                        Sharpe Ratio / Sortino Ratio
                      </td>
                      <td className="px-5 py-3 text-right text-slate-100">
                        {matrixBacktestStats.totalTrades === 0
                          ? '—'
                          : `${
                              matrixBacktestStats.sharpeRatio !== null
                                ? matrixBacktestStats.sharpeRatio.toFixed(2)
                                : '0.00'
                            } / ${
                              matrixBacktestStats.sortinoInfinite
                                ? 'Max'
                                : matrixBacktestStats.sortinoRatio !== null
                                  ? matrixBacktestStats.sortinoRatio.toFixed(2)
                                  : '0.00'
                            }`}
                      </td>
                      <td className="px-5 py-3 text-right text-slate-100">
                        {dashboardLiveStats.totalTrades === 0
                          ? '—'
                          : `${
                              dashboardLiveStats.sharpeRatio !== null
                                ? dashboardLiveStats.sharpeRatio.toFixed(2)
                                : '0.00'
                            } / ${
                              dashboardLiveStats.sortinoInfinite
                                ? 'Max'
                                : dashboardLiveStats.sortinoRatio !== null
                                  ? dashboardLiveStats.sortinoRatio.toFixed(2)
                                  : '0.00'
                            }`}
                      </td>
                      <td className="px-5 py-3 text-right text-slate-300">
                        {matrixWorkPauseStats.totalTrades === 0
                          ? '—'
                          : `${
                              matrixWorkPauseStats.sharpeRatio !== null
                                ? matrixWorkPauseStats.sharpeRatio.toFixed(2)
                                : '0.00'
                            } / ${
                              matrixWorkPauseStats.sortinoInfinite
                                ? 'Max'
                                : matrixWorkPauseStats.sortinoRatio !== null
                                  ? matrixWorkPauseStats.sortinoRatio.toFixed(2)
                                  : '0.00'
                            }`}
                      </td>
                    </tr>
                    <tr>
                      <td className="px-5 py-3 font-sans text-slate-300">
                        Calmar / Recovery Factor
                      </td>
                      <td className="px-5 py-3 text-right text-slate-100">
                        {matrixBacktestStats.totalTrades === 0
                          ? '—'
                          : `${
                              matrixBacktestStats.calmarRatio !== null
                                ? matrixBacktestStats.calmarRatio.toFixed(2)
                                : matrixBacktestStats.cagrPct !== null &&
                                    matrixBacktestStats.cagrPct > 0 &&
                                    matrixBacktestStats.maxDrawdownPct === 0
                                  ? 'Max'
                                  : 'N/A'
                            } / ${
                              matrixBacktestStats.recoveryFactor !== null
                                ? matrixBacktestStats.recoveryFactor.toFixed(2)
                                : matrixBacktestStats.netR > 0
                                  ? 'Max'
                                  : '0.00'
                            }`}
                      </td>
                      <td className="px-5 py-3 text-right text-slate-100">
                        {dashboardLiveStats.totalTrades === 0
                          ? '—'
                          : `${
                              dashboardLiveStats.calmarRatio !== null
                                ? dashboardLiveStats.calmarRatio.toFixed(2)
                                : dashboardLiveStats.cagrPct !== null &&
                                    dashboardLiveStats.cagrPct > 0 &&
                                    dashboardLiveStats.maxDrawdownPct === 0
                                  ? 'Max'
                                  : 'N/A'
                            } / ${
                              dashboardLiveStats.recoveryFactor !== null
                                ? dashboardLiveStats.recoveryFactor.toFixed(2)
                                : dashboardLiveStats.netR > 0
                                  ? 'Max'
                                  : '0.00'
                            }`}
                      </td>
                      <td className="px-5 py-3 text-right text-slate-300">
                        {matrixWorkPauseStats.totalTrades === 0
                          ? '—'
                          : `${
                              matrixWorkPauseStats.calmarRatio !== null
                                ? matrixWorkPauseStats.calmarRatio.toFixed(2)
                                : matrixWorkPauseStats.cagrPct !== null &&
                                    matrixWorkPauseStats.cagrPct > 0 &&
                                    matrixWorkPauseStats.maxDrawdownPct === 0
                                  ? 'Max'
                                  : 'N/A'
                            } / ${
                              matrixWorkPauseStats.recoveryFactor !== null
                                ? matrixWorkPauseStats.recoveryFactor.toFixed(2)
                                : matrixWorkPauseStats.netR > 0
                                  ? 'Max'
                                  : '0.00'
                            }`}
                      </td>
                    </tr>
                    <tr>
                      <td className="px-5 py-3 font-sans text-slate-300">
                        Risk of Ruin (20R)
                      </td>
                      <td className="px-5 py-3 text-right text-emerald-400">
                        {matrixBacktestStats.totalTrades > 0
                          ? `${matrixBacktestStats.riskOfRuinPct.toFixed(2)}%`
                          : '—'}
                      </td>
                      <td className="px-5 py-3 text-right text-sky-400">
                        {dashboardLiveStats.totalTrades > 0
                          ? `${dashboardLiveStats.riskOfRuinPct.toFixed(2)}%`
                          : '—'}
                      </td>
                      <td className="px-5 py-3 text-right text-amber-300">
                        {matrixWorkPauseStats.totalTrades > 0
                          ? `${matrixWorkPauseStats.riskOfRuinPct.toFixed(2)}%`
                          : '—'}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </section>

            {/* Institutional Analytics Summary: Backtest vs. Journal Reale (Aligned to matrixLiveStartDate) */}
            <InstitutionalMetricsPanel
              stats={matrixBacktestStats}
              pnlPrimaryStats={matrixLiveStartDate ? matrixBacktestStats : undefined}
              comparisonStats={dashboardLiveStats}
              liveStartDate={matrixLiveStartDate}
              primaryLabel={t.nav.backtest}
              comparisonLabel={t.nav.live}
              lang={lang}
              pnlMode={dashboardPnlMode}
              onPnlModeChange={(nextMode) => {
                setDashboardPnlMode(nextMode);
                setSelectedPnlPeriod(null);
              }}
              selectedPeriod={effectiveSelectedPnlPeriod}
              onSelectPeriod={(period) => setSelectedPnlPeriod(period)}
            />

            {/* Interactive Period Detail & Execution Discrepancy Inspector */}
            <PeriodDiscrepancyPanel
              lang={lang}
              pnlMode={dashboardPnlMode}
              selectedPeriod={effectiveSelectedPnlPeriod}
              periodLabel={effectiveSelectedPnlPeriodLabel}
              defaultAccountId={
                selectedAccountId === 'prop-25k-fundednext-archived'
                  ? 'prop-25k-fundednext-archived'
                  : DEFAULT_ACTIVE_ACCOUNT_ID
              }
              forceCutoffDate={
                selectedAccountId === 'prop-100k-phase1' ? prop100kCutoffDate : null
              }
              liveStartDateByAsset={liveStartDateByAsset}
              backtestTrades={liveAlignedBacktestTrades}
              liveTrades={visibleDashboardLiveTrades}
              missedTrades={liveAlignedMissedTrades}
              onSaveTrade={handleSaveTrade}
            />

            {/* Collapsible Fixed R Target Simulation (Based on RR Max, Backtest-only) */}
            <FixedTargetSimulationCard
              lang={lang}
              assetFilter={assetFilter}
              allAssetsBacktestTrades={allAssetsDashboardBacktestTrades}
              selectedAssetBacktestTrades={visibleDashboardBacktestTrades}
            />
          </div>
        ) : null}

        {/* TAB 2: BACKTEST */}
        {activeTab === 'backtest' ? (
          <div className="space-y-6">
            <BacktestLiveComparisonStrip
              backtestTrades={dashboardPortfolioBacktest}
              liveTrades={dashboardPortfolioLive}
              lang={lang}
              selectedSetup={selectedSetup}
              assetFilter={assetFilter}
            />

            <div>
              <h1 className="text-lg font-semibold text-slate-100">
                {t.journal.backtestHeading}
              </h1>
              <p className="mt-0.5 text-xs text-slate-400">
                {t.journal.backtestSubtitle}
              </p>
            </div>

            <BacktestDateRangeBar
              lang={lang}
              preset={btDatePreset}
              onPresetChange={(next) => {
                setBtDatePreset(next);
                if (next === 'CUSTOM' && !btCustomFrom && btDatasetMinDate) {
                  setBtCustomFrom(btDatasetMinDate);
                }
                if (next === 'CUSTOM' && !btCustomTo && btDatasetMaxDate) {
                  setBtCustomTo(btDatasetMaxDate);
                }
              }}
              customFrom={btCustomFrom}
              customTo={btCustomTo}
              onCustomFromChange={setBtCustomFrom}
              onCustomToChange={setBtCustomTo}
              primaryRange={btPrimaryRange}
              primaryWeeks={btPrimaryWeeks}
              compareEnabled={btCompareEnabled}
              onToggleCompare={() => {
                setBtCompareEnabled((prev) => {
                  const next = !prev;
                  if (next && btDatePreset === 'ALL') {
                    setBtCompareMode('custom');
                  }
                  return next;
                });
              }}
              compareMode={btCompareMode}
              onCompareModeChange={setBtCompareMode}
              compareFrom={btCompareFrom}
              compareTo={btCompareTo}
              onCompareFromChange={setBtCompareFrom}
              onCompareToChange={setBtCompareTo}
              compareRange={btCompareRange}
              compareWeeks={btCompareWeeks}
              datasetMaxDate={btDatasetMaxDate}
              highlightFromEnabled={btHighlightFromEnabled}
              onToggleHighlightFrom={() =>
                setBtHighlightFromEnabled((prev) => !prev)
              }
              highlightFromDate={btHighlightFromDate}
              onHighlightFromDateChange={setBtHighlightFromDate}
              highlightedCount={btHighlightedFromDateCount}
            />

            {btCompareReady && btPrimaryRange.isValid && btCompareRange ? (
              <div className="flex flex-wrap items-center justify-between gap-2 px-0.5 font-mono text-[11px] tabular-nums">
                <span className="inline-flex items-center gap-1.5 text-sky-300">
                  <span className="h-2 w-2 rounded-full bg-sky-400" />
                  <span>
                    {lang === 'en' ? 'Period A' : lang === 'es' ? 'Periodo A' : 'Periodo A'}:{' '}
                    {btPrimaryRange.from ?? '—'} → {btPrimaryRange.to ?? '—'} (
                    {btDateFilteredStats.totalTrades}{' '}
                    {lang === 'en' ? 'trades' : 'trade'})
                  </span>
                </span>
                <span className="inline-flex items-center gap-1.5 text-amber-300">
                  <span className="h-2 w-2 rounded-full bg-amber-400" />
                  <span>
                    {lang === 'en' ? 'Period B' : lang === 'es' ? 'Periodo B' : 'Periodo B'}:{' '}
                    {btCompareRange.from ?? '—'} → {btCompareRange.to ?? '—'} (
                    {btCompareStats.totalTrades}{' '}
                    {lang === 'en' ? 'trades' : 'trade'})
                  </span>
                </span>
              </div>
            ) : null}

            <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
              {/* 1. Trade Totali */}
              <div className="rounded-lg border border-[#1E2634] bg-[#121721] p-4 shadow-sm">
                <div className="flex items-center gap-1.5 text-xs font-medium text-slate-400">
                  <span>{t.journal.totalTrades}</span>
                  <InfoTooltip
                    align="left"
                    text={
                      lang === 'en'
                        ? 'Total Backtest signals in the active filter, split into Take Profit (TP), Partials (PARZ), Stop Loss (SL), Breakeven (BE), and Unfilled (UF).'
                        : lang === 'es'
                          ? 'Total de señales Backtest en el filtro activo, divididas en Take Profit (TP), Parciales (PARZ), Stop Loss (SL), Breakeven (BE) y Unfilled (UF).'
                          : 'Totale segnali Backtest nel filtro attivo, suddivisi in Take Profit (TP), Parziali (PARZ), Stop Loss (SL), Breakeven (BE) e Unfilled (UF).'
                    }
                  />
                </div>
                <div className="mt-2 font-mono text-xl font-bold text-slate-100 tabular-nums xl:text-2xl">
                  {btDateFilteredStats.totalTrades}
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 font-mono text-[11px] text-slate-400 tabular-nums">
                  <span>{btDateFilteredStats.wins} TP</span>
                  <span>·</span>
                  <span className="text-cyan-300">{btDateFilteredStats.partials} PARZ</span>
                  <span>·</span>
                  <span>{btDateFilteredStats.losses} SL</span>
                  <span>·</span>
                  <span>{btDateFilteredStats.breakevens} BE</span>
                  <span>·</span>
                  <span className="rounded bg-slate-800/80 px-1.5 py-0.5 text-slate-300">
                    {btDateFilteredStats.unfilled} UF
                  </span>
                </div>
                {btCompareReady ? (() => {
                  const delta = btDateFilteredStats.totalTrades - btCompareStats.totalTrades;
                  return (
                    <div className="mt-2 flex items-center justify-between gap-1 border-t border-[#1E2634] pt-1.5 font-mono text-[11px] tabular-nums">
                      <span className="text-amber-300/90">B: {btCompareStats.totalTrades}</span>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                          delta > 0
                            ? 'bg-emerald-500/15 text-emerald-400'
                            : delta < 0
                              ? 'bg-rose-500/15 text-rose-400'
                              : 'bg-slate-800 text-slate-400'
                        }`}
                      >
                        Δ {delta > 0 ? `+${delta}` : delta}
                      </span>
                    </div>
                  );
                })() : null}
              </div>

              {/* 2. Win Rate % */}
              <div className="rounded-lg border border-[#1E2634] bg-[#121721] p-4 shadow-sm">
                <div className="flex items-center gap-1.5 text-xs font-medium text-slate-400">
                  <span>{t.journal.winRate}</span>
                  <InfoTooltip
                    align="center"
                    text={
                      lang === 'en'
                        ? 'Percentage of winning trades (TP + positive partials) out of executed trades only (excluding UNFILLED).'
                        : lang === 'es'
                          ? 'Porcentaje de trades ganadores (TP + parciales positivos) sobre trades ejecutados (excluyendo UNFILLED).'
                          : 'Percentuale di trade vincenti (TP + parziali positivi) sui soli trade eseguiti (esclusi UNFILLED).'
                    }
                  />
                </div>
                <div className="mt-2 font-mono text-xl font-bold text-emerald-400 tabular-nums xl:text-2xl">
                  {btDateFilteredStats.executedTradesCount > 0
                    ? `${btDateFilteredStats.winRatePct.toFixed(1)}%`
                    : '—'}
                </div>
                <div className="mt-1.5 font-mono text-[11px] text-slate-400 tabular-nums">
                  {btDateFilteredStats.wins + btDateFilteredStats.winningPartials} /{' '}
                  {btDateFilteredStats.executedTradesCount}{' '}
                  {lang === 'en' ? 'exec.' : lang === 'es' ? 'ejec.' : 'eseg.'}
                </div>
                {btCompareReady ? (() => {
                  const hasA = btDateFilteredStats.executedTradesCount > 0;
                  const hasB = btCompareStats.executedTradesCount > 0;
                  const delta =
                    hasA && hasB
                      ? roundTo(btDateFilteredStats.winRatePct - btCompareStats.winRatePct, 1)
                      : null;
                  return (
                    <div className="mt-2 flex items-center justify-between gap-1 border-t border-[#1E2634] pt-1.5 font-mono text-[11px] tabular-nums">
                      <span className="text-amber-300/90">
                        B: {hasB ? `${btCompareStats.winRatePct.toFixed(1)}%` : '—'}
                      </span>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                          delta === null || delta === 0
                            ? 'bg-slate-800 text-slate-400'
                            : delta > 0
                              ? 'bg-emerald-500/15 text-emerald-400'
                              : 'bg-rose-500/15 text-rose-400'
                        }`}
                      >
                        Δ {delta === null ? '—' : `${delta > 0 ? '+' : ''}${delta.toFixed(1)}%`}
                      </span>
                    </div>
                  );
                })() : null}
              </div>

              {/* 3. R:R Medio */}
              <div className="rounded-lg border border-[#1E2634] bg-[#121721] p-4 shadow-sm">
                <div className="flex items-center gap-1.5 text-xs font-medium text-slate-400">
                  <span>{lang === 'en' ? 'Avg R:R' : 'R:R Medio'}</span>
                  <InfoTooltip
                    align="center"
                    text={
                      lang === 'en'
                        ? 'Average Risk:Reward ratio on executed trades: Avg Win R ÷ Avg Loss R (vs 1 R). Net R and % return are shown below.'
                        : lang === 'es'
                          ? 'Ratio medio Risk:Reward en trades ejecutados: Ganancia Media R ÷ Pérdida Media R (vs 1 R). Abajo se muestra el R:R Neto total.'
                          : 'Rapporto medio Risk:Reward sui trade eseguiti: Guadagno Medio R ÷ Perdita Media R (vs 1 R). Sotto è indicato il R:R Netto totale e la resa %.'
                    }
                  />
                </div>
                <div
                  className={`mt-2 font-mono text-xl font-bold tabular-nums xl:text-2xl ${
                    btDateFilteredStats.executedTradesCount === 0
                      ? 'text-slate-400'
                      : btDateFilteredStats.payoffRatio === null ||
                          btDateFilteredStats.payoffRatio >= 1
                        ? 'text-emerald-400'
                        : btDateFilteredStats.payoffRatio > 0
                          ? 'text-amber-300'
                          : 'text-slate-100'
                  }`}
                >
                  {btDateFilteredStats.executedTradesCount === 0
                    ? '—'
                    : btDateFilteredStats.payoffRatio === null
                      ? 'Max'
                      : `${btDateFilteredStats.payoffRatio.toFixed(2)} : 1`}
                </div>
                <div className="mt-1.5 font-mono text-[11px] text-slate-400 tabular-nums">
                  {t.journal.netRR}:{' '}
                  <span
                    className={
                      btDateFilteredStats.netR >= 0 ? 'text-emerald-400' : 'text-rose-400'
                    }
                  >
                    {formatR(btDateFilteredStats.netR)}
                  </span>{' '}
                  · {formatPct(btDateFilteredStats.netReturnPct)}
                </div>
                {btCompareReady ? (() => {
                  const aVal =
                    btDateFilteredStats.executedTradesCount > 0
                      ? btDateFilteredStats.payoffRatio
                      : 0;
                  const bVal =
                    btCompareStats.executedTradesCount > 0
                      ? btCompareStats.payoffRatio
                      : 0;
                  const canDiff =
                    btDateFilteredStats.executedTradesCount > 0 &&
                    btCompareStats.executedTradesCount > 0 &&
                    aVal !== null &&
                    bVal !== null;
                  const delta = canDiff ? roundTo(aVal - bVal, 2) : null;
                  return (
                    <div className="mt-2 flex items-center justify-between gap-1 border-t border-[#1E2634] pt-1.5 font-mono text-[11px] tabular-nums">
                      <span className="text-amber-300/90">
                        B:{' '}
                        {btCompareStats.executedTradesCount === 0
                          ? '—'
                          : btCompareStats.payoffRatio === null
                            ? 'Max'
                            : `${btCompareStats.payoffRatio.toFixed(2)}`}
                      </span>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                          delta === null || delta === 0
                            ? 'bg-slate-800 text-slate-400'
                            : delta > 0
                              ? 'bg-emerald-500/15 text-emerald-400'
                              : 'bg-rose-500/15 text-rose-400'
                        }`}
                      >
                        Δ {delta === null ? '—' : `${delta > 0 ? '+' : ''}${delta.toFixed(2)}`}
                      </span>
                    </div>
                  );
                })() : null}
              </div>

              {/* 4. Profit Factor */}
              <div className="rounded-lg border border-[#1E2634] bg-[#121721] p-4 shadow-sm">
                <div className="flex items-center gap-1.5 text-xs font-medium text-slate-400">
                  <span>Profit Factor</span>
                  <InfoTooltip
                    align="center"
                    text={
                      lang === 'en'
                        ? 'Sum of positive R ÷ absolute sum of negative R on executed trades (> 1.00 = positive statistical edge).'
                        : lang === 'es'
                          ? 'Suma de R positivos ÷ valor absoluto de R negativos en trades ejecutados (> 1.00 = ventaja estadística positiva).'
                          : 'Somma degli R positivi ÷ valore assoluto degli R negativi sui soli trade eseguiti (> 1.00 = vantaggio statistico positivo).'
                    }
                  />
                </div>
                <div
                  className={`mt-2 font-mono text-xl font-bold tabular-nums xl:text-2xl ${
                    btDateFilteredStats.executedTradesCount === 0
                      ? 'text-slate-400'
                      : btDateFilteredStats.profitFactorInfinite ||
                          btDateFilteredStats.profitFactor >= 1.5
                        ? 'text-emerald-400'
                        : btDateFilteredStats.profitFactor >= 1
                          ? 'text-slate-100'
                          : 'text-rose-400'
                  }`}
                >
                  {btDateFilteredStats.executedTradesCount === 0
                    ? '—'
                    : btDateFilteredStats.profitFactorInfinite
                      ? 'Max'
                      : btDateFilteredStats.profitFactor.toFixed(2)}
                </div>
                <div className="mt-1.5 font-mono text-[11px] text-slate-400 tabular-nums">
                  +{btDateFilteredStats.grossWinR.toFixed(2)} R / -
                  {btDateFilteredStats.grossLossR.toFixed(2)} R
                </div>
                {btCompareReady ? (() => {
                  const canDiff =
                    btDateFilteredStats.executedTradesCount > 0 &&
                    btCompareStats.executedTradesCount > 0 &&
                    !btDateFilteredStats.profitFactorInfinite &&
                    !btCompareStats.profitFactorInfinite;
                  const delta = canDiff
                    ? roundTo(btDateFilteredStats.profitFactor - btCompareStats.profitFactor, 2)
                    : null;
                  return (
                    <div className="mt-2 flex items-center justify-between gap-1 border-t border-[#1E2634] pt-1.5 font-mono text-[11px] tabular-nums">
                      <span className="text-amber-300/90">
                        B:{' '}
                        {btCompareStats.executedTradesCount === 0
                          ? '—'
                          : btCompareStats.profitFactorInfinite
                            ? 'Max'
                            : btCompareStats.profitFactor.toFixed(2)}
                      </span>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                          delta === null || delta === 0
                            ? 'bg-slate-800 text-slate-400'
                            : delta > 0
                              ? 'bg-emerald-500/15 text-emerald-400'
                              : 'bg-rose-500/15 text-rose-400'
                        }`}
                      >
                        Δ {delta === null ? '—' : `${delta > 0 ? '+' : ''}${delta.toFixed(2)}`}
                      </span>
                    </div>
                  );
                })() : null}
              </div>

              {/* 5. Expectancy (Avg R) */}
              <div className="rounded-lg border border-emerald-500/45 bg-gradient-to-b from-emerald-500/[0.08] to-[#121721] p-4 shadow-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
                    <span>Expectancy (Avg R)</span>
                    <InfoTooltip
                      align="center"
                      text={
                        lang === 'en'
                          ? 'Avg R (excl. UF): Net R ÷ Executed Trades (excluding UNFILLED). "Incl. UF" divides Net R by all trades. Max Drawdown is shown below.'
                          : lang === 'es'
                            ? 'Avg R (sin UF): R Neto ÷ Trades Ejecutados (excluyendo UNFILLED). "Incl. UF" divide entre todos los trades. Abajo se muestra el Max Drawdown.'
                            : 'Avg R (escl. UF): R Netto ÷ Trade Eseguiti (esclusi UNFILLED). "Incl. UF" divide invece per il totale dei trade. Sotto è mostrato il Max Drawdown.'
                      }
                    />
                  </span>
                  <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                    {btDateFilteredStats.executedTradesCount}{' '}
                    {lang === 'en' ? 'exec.' : lang === 'es' ? 'ejec.' : 'eseg.'}
                  </span>
                </div>
                <div
                  className={`mt-2 font-mono text-xl font-bold tabular-nums xl:text-2xl ${
                    btDateFilteredStats.executedTradesCount === 0
                      ? 'text-slate-400'
                      : btDateFilteredStats.avgRExcludingUf > 0
                        ? 'text-emerald-400'
                        : btDateFilteredStats.avgRExcludingUf < 0
                          ? 'text-rose-400'
                          : 'text-slate-100'
                  }`}
                >
                  {btDateFilteredStats.executedTradesCount > 0
                    ? formatR(btDateFilteredStats.avgRExcludingUf)
                    : '—'}
                </div>
                <div className="mt-1.5 font-mono text-[11px] text-slate-300 tabular-nums">
                  {lang === 'en'
                    ? `Incl. UF: ${formatR(btDateFilteredStats.expectancyR)} · ${btDateFilteredStats.unfilled} UF excl.`
                    : lang === 'es'
                      ? `Incl. UF: ${formatR(btDateFilteredStats.expectancyR)} · ${btDateFilteredStats.unfilled} UF excl.`
                      : `Incl. UF: ${formatR(btDateFilteredStats.expectancyR)} · ${btDateFilteredStats.unfilled} UF escl.`}
                </div>
                <div className="mt-1 font-mono text-[11px] text-rose-400 tabular-nums">
                  Max DD: -{btDateFilteredStats.maxDrawdownR.toFixed(2)} R
                </div>
                {btCompareReady ? (() => {
                  const hasA = btDateFilteredStats.executedTradesCount > 0;
                  const hasB = btCompareStats.executedTradesCount > 0;
                  const delta =
                    hasA && hasB
                      ? roundTo(
                          btDateFilteredStats.avgRExcludingUf - btCompareStats.avgRExcludingUf,
                          2,
                        )
                      : null;
                  return (
                    <div className="mt-2 flex items-center justify-between gap-1 border-t border-emerald-500/20 pt-1.5 font-mono text-[11px] tabular-nums">
                      <span className="text-amber-300/90">
                        B: {hasB ? formatR(btCompareStats.avgRExcludingUf) : '—'}
                      </span>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                          delta === null || delta === 0
                            ? 'bg-slate-800 text-slate-400'
                            : delta > 0
                              ? 'bg-emerald-500/15 text-emerald-400'
                              : 'bg-rose-500/15 text-rose-400'
                        }`}
                      >
                        Δ {delta === null ? '—' : formatR(delta)}
                      </span>
                    </div>
                  );
                })() : null}
              </div>

              {/* 6. Trade / Settimana */}
              <div className="rounded-lg border border-[#1E2634] bg-[#121721] p-4 shadow-sm">
                <div className="flex items-center gap-1.5 text-xs font-medium text-slate-400">
                  <span>
                    {lang === 'en'
                      ? 'Trades / Week'
                      : lang === 'es'
                        ? 'Trades / Semana'
                        : 'Trade / Settimana'}
                  </span>
                  <InfoTooltip
                    align="right"
                    text={
                      lang === 'en'
                        ? 'Average executed trades per calendar week (Mon–Sun) across the selected period span (minimum 1 week). "Incl. UF" includes unfilled orders.'
                        : lang === 'es'
                          ? 'Promedio de trades ejecutados por semana calendario (Lun–Dom) en el periodo seleccionado (mínimo 1 sem.).'
                          : 'Media di trade eseguiti per settimana di calendario (Lun–Dom) sull’arco del periodo selezionato (minimo 1 sett.). "Incl. UF" include i non fillati.'
                    }
                  />
                </div>
                <div className="mt-2 font-mono text-xl font-bold text-slate-100 tabular-nums xl:text-2xl">
                  {btPrimaryWeeks > 0
                    ? `${btPrimaryAvgExecPerWk.toFixed(2)} / ${lang === 'en' ? 'wk' : lang === 'es' ? 'sem.' : 'sett.'}`
                    : '—'}
                </div>
                <div className="mt-1.5 font-mono text-[11px] text-slate-400 tabular-nums">
                  Incl. UF: {btPrimaryAvgTotalPerWk.toFixed(2)} · {btPrimaryWeeks}{' '}
                  {lang === 'en' ? 'wks' : lang === 'es' ? 'sem.' : 'sett.'}
                </div>
                {btCompareReady ? (() => {
                  const hasBoth = btPrimaryWeeks > 0 && btCompareWeeks > 0;
                  const delta = hasBoth
                    ? roundTo(btPrimaryAvgExecPerWk - btCompareAvgExecPerWk, 2)
                    : null;
                  return (
                    <div className="mt-2 flex items-center justify-between gap-1 border-t border-[#1E2634] pt-1.5 font-mono text-[11px] tabular-nums">
                      <span className="text-amber-300/90">
                        B: {btCompareWeeks > 0 ? btCompareAvgExecPerWk.toFixed(2) : '—'}
                      </span>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                          delta === null || delta === 0
                            ? 'bg-slate-800 text-slate-400'
                            : delta > 0
                              ? 'bg-emerald-500/15 text-emerald-400'
                              : 'bg-rose-500/15 text-rose-400'
                        }`}
                      >
                        Δ {delta === null ? '—' : `${delta > 0 ? '+' : ''}${delta.toFixed(2)}`}
                      </span>
                    </div>
                  );
                })() : null}
              </div>
            </div>

            <EquityChart
              title={`Backtest — ${selectedSetup}`}
              subtitle={t.journal.backtestSubtitle}
              emptyMessage={t.journal.emptyBacktest}
              primarySeries={{
                label: t.nav.backtest,
                color: '#10B981',
                stats: btDateFilteredStats,
              }}
            />

            <WeekdayBreakdownCard
              trades={btDateFilteredTrades}
              lang={lang}
              subtitle={
                lang === 'en'
                  ? `Backtest performance by trading day (${selectedSetup}${assetFilter !== 'ALL' ? ` · ${assetFilter}` : ''} · Avg R & Win Rate exclude UF).`
                  : lang === 'es'
                    ? `Rendimiento Backtest por día operativo (${selectedSetup}${assetFilter !== 'ALL' ? ` · ${assetFilter}` : ''} · Avg R y Win Rate excluyen UF).`
                    : `Performance Backtest per giorno operativo (${selectedSetup}${assetFilter !== 'ALL' ? ` · ${assetFilter}` : ''} · Avg R e Win Rate escludono UF).`
              }
              emptyMessage={t.journal.emptyBacktest}
            />

            <DrawdownChart
              subtitle={`Andamento sincronizzato dei ribassi dal picco di equity (Backtest — ${selectedSetup}${assetFilter !== 'ALL' ? ` · ${assetFilter}` : ''}).`}
              emptyMessage={t.journal.emptyBacktest}
              stats={btDateFilteredStats}
            />

            <InstitutionalMetricsPanel stats={btDateFilteredStats} lang={lang} />

            <div className="space-y-3 rounded-lg border border-[#1E2634] bg-[#121721]/60 p-3.5">
              <SetupFilterBar
                selectedSetup={selectedSetup}
                onSelectSetup={handleSetupChange}
                availableCustomSetups={customSetups}
                label={t.common.filterBySetup}
              />
              <div className="flex flex-wrap items-center justify-between gap-3">
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t.journal.searchPlaceholder}
                  className="w-full max-w-xs rounded-md border border-[#263042] bg-[#0B0E14] px-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-500"
                />
                <select
                  value={outcomeFilter}
                  onChange={(e) => setOutcomeFilter(e.target.value)}
                  className="rounded-md border border-[#263042] bg-[#0B0E14] px-3 py-1.5 text-xs text-slate-200"
                >
                  <option value="ALL">{t.journal.outcomeFilterAll}</option>
                  <option value="TP">TP</option>
                  <option value="PARZIALE">PARZIALE</option>
                  <option value="STOP LOSS">STOP LOSS</option>
                  <option value="BE">BE</option>
                  <option value="UNFILLED">UNFILLED</option>
                </select>
              </div>
            </div>

            {focusedMistakeFilter && focusedMistakeFilter.category === 'backtest' ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-xs">
                <div className="flex flex-wrap items-center gap-2 text-rose-200">
                  <span className="font-semibold">
                    {lang === 'en'
                      ? `Filtered by last mistake date: ${formatDisplayDate(focusedMistakeFilter.date)}`
                      : lang === 'es'
                        ? `Filtrado por fecha del último error: ${formatDisplayDate(focusedMistakeFilter.date)}`
                        : `Filtro attivo su ultimo errore: ${formatDisplayDate(focusedMistakeFilter.date)}`}
                  </span>
                  <span className="text-rose-300/80">
                    ({focusedMistakeFilter.tradeIds.length}{' '}
                    {focusedMistakeFilter.tradeIds.length === 1
                      ? lang === 'en'
                        ? 'entry highlighted'
                        : 'voce evidenziata'
                      : lang === 'en'
                        ? 'entries highlighted'
                        : 'voci evidenziate'}
                    )
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setFocusedMistakeFilter(null)}
                  className="rounded border border-rose-400/40 bg-[#0B0E14] px-2.5 py-1 font-medium text-rose-200 transition-colors hover:border-rose-300 hover:text-white"
                >
                  {lang === 'en'
                    ? 'Show all trades'
                    : lang === 'es'
                      ? 'Mostrar todas las operaciones'
                      : 'Mostra tutti i trade'}
                </button>
              </div>
            ) : null}

            <TradeTable
              trades={backtestTableTrades}
              category="backtest"
              t={t}
              emptyMessage={t.journal.emptyBacktest}
              showProgressiveR={assetFilter !== 'ALL'}
              highlightedTradeIds={
                focusedMistakeFilter?.category === 'backtest'
                  ? focusedMistakeFilter.tradeIds
                  : undefined
              }
              highlightDate={
                focusedMistakeFilter?.category === 'backtest'
                  ? focusedMistakeFilter.date
                  : null
              }
              highlightFromDate={btActiveHighlightFromDate}
              onAddFirst={handleAddFirstBacktest}
              onEdit={handleEditTrade}
              onDelete={handleDeleteTrade}
            />
          </div>
        ) : null}

        {/* TAB 3: LIVE JOURNALING (Strictly Executed Trades — Excludes Missed Trades) */}
        {activeTab === 'live' ? (
          <div className="space-y-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h1 className="text-lg font-semibold text-slate-100">
                  {t.journal.liveHeading}
                </h1>
                <p className="mt-0.5 text-xs text-slate-400">
                  {t.journal.liveSubtitle}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-1.5 rounded-lg border border-[#263042] bg-[#0B0E14] px-2.5 py-1 text-[11px] font-medium text-slate-300">
                  <span className="text-slate-400">Cut-off:</span>
                  <input
                    type="datetime-local"
                    step="1"
                    aria-label="Account cut-off timestamp"
                    value={accountCutoffTimestamp}
                    onChange={(e) => handleAccountCutoffChange(e.target.value)}
                    className="bg-transparent font-mono text-[11px] text-slate-100 focus:outline-none [color-scheme:dark]"
                  />
                </label>
                {accountCutoffTimestamp !== DEFAULT_ACCOUNT_CUTOFF_TIMESTAMP ? (
                  <button
                    type="button"
                    onClick={() => handleAccountCutoffChange(DEFAULT_ACCOUNT_CUTOFF_TIMESTAMP)}
                    title="Ripristina cut-off predefinito (16/12/2026 00:00:00)"
                    className="rounded-lg border border-[#263042] bg-[#0B0E14] px-2 py-1.5 font-mono text-[10px] text-slate-400 transition-colors hover:border-slate-500 hover:text-slate-200"
                  >
                    Reset
                  </button>
                ) : null}
                <button
                  type="button"
                  disabled={liveTradesEligibleFor100kMove.length === 0 || moving100kBusy}
                  onClick={() => setMove100kTargetCategory('live')}
                  className="inline-flex items-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 text-xs font-semibold text-emerald-200 transition-colors hover:border-emerald-400 hover:bg-emerald-500/20 disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap"
                >
                  <span>Move &gt;= {cutoffButtonLabel} trades to 100k - Phase 1</span>
                  <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 font-mono text-[10px] text-emerald-100">
                    {liveTradesEligibleFor100kMove.length}
                  </span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
              {/* 1. Trade Totali */}
              <div className="rounded-lg border border-[#1E2634] bg-[#121721] p-4 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400">
                    <span>{t.journal.totalTrades}</span>
                    <InfoTooltip
                      align="left"
                      text={
                        lang === 'en'
                          ? 'Total Real Journal trades in the selected account/filter (excluding PAUSA LAVORO), split into TP, PARZ, SL, BE, and UF.'
                          : lang === 'es'
                            ? 'Total de trades reales en la cuenta/filtro seleccionado (excluyendo PAUSA LAVORO), divididos en TP, PARZ, SL, BE y UF.'
                            : 'Totale trade del Journal Reale nell’account/filtro selezionato (esclusi PAUSA LAVORO), suddivisi in TP, PARZ, SL, BE e UF.'
                      }
                    />
                  </span>
                  {excludedTabLiveWorkPauseCount > 0 ? (
                    <span className="font-mono text-[10px] text-amber-300/90">
                      {lang === 'en'
                        ? `Excl. ${excludedTabLiveWorkPauseCount} PAUSA LAVORO`
                        : `Escl. ${excludedTabLiveWorkPauseCount} PAUSA LAVORO`}
                    </span>
                  ) : null}
                </div>
                <div className="mt-2 font-mono text-xl font-bold text-slate-100 tabular-nums xl:text-2xl">
                  {liveStats.totalTrades}
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 font-mono text-[11px] text-slate-400 tabular-nums">
                  <span>{liveStats.wins} TP</span>
                  <span>·</span>
                  <span className="text-cyan-300">{liveStats.partials} PARZ</span>
                  <span>·</span>
                  <span>{liveStats.losses} SL</span>
                  <span>·</span>
                  <span>{liveStats.breakevens} BE</span>
                  <span>·</span>
                  <span className="rounded bg-slate-800/80 px-1.5 py-0.5 text-slate-300">
                    {liveStats.unfilled} UF
                  </span>
                </div>
              </div>

              {/* 2. Win Rate % */}
              <div className="rounded-lg border border-[#1E2634] bg-[#121721] p-4 shadow-sm">
                <div className="flex items-center gap-1.5 text-xs font-medium text-slate-400">
                  <span>{t.journal.winRate}</span>
                  <InfoTooltip
                    align="center"
                    text={
                      lang === 'en'
                        ? 'Percentage of winning trades (TP + positive partials) out of executed trades only (excluding UNFILLED).'
                        : lang === 'es'
                          ? 'Porcentaje de trades ganadores (TP + parciales positivos) sobre trades ejecutados (excluyendo UNFILLED).'
                          : 'Percentuale di trade vincenti (TP + parziali positivi) sui soli trade eseguiti (esclusi UNFILLED).'
                    }
                  />
                </div>
                <div className="mt-2 font-mono text-xl font-bold text-sky-400 tabular-nums xl:text-2xl">
                  {liveStats.winRatePct.toFixed(1)}%
                </div>
                <div className="mt-1.5 font-mono text-[11px] text-slate-400 tabular-nums">
                  {liveStats.wins + liveStats.winningPartials} /{' '}
                  {liveStats.executedTradesCount}{' '}
                  {lang === 'en' ? 'exec.' : lang === 'es' ? 'ejec.' : 'eseg.'}
                </div>
              </div>

              {/* 3. R:R Medio */}
              <div className="rounded-lg border border-[#1E2634] bg-[#121721] p-4 shadow-sm">
                <div className="flex items-center gap-1.5 text-xs font-medium text-slate-400">
                  <span>{lang === 'en' ? 'Avg R:R' : 'R:R Medio'}</span>
                  <InfoTooltip
                    align="center"
                    text={
                      lang === 'en'
                        ? 'Average Risk:Reward ratio on executed trades: Avg Win R ÷ Avg Loss R (vs 1 R). Net R and % return are shown below.'
                        : lang === 'es'
                          ? 'Ratio medio Risk:Reward en trades ejecutados: Ganancia Media R ÷ Pérdida Media R (vs 1 R). Abajo se muestra el R:R Neto total.'
                          : 'Rapporto medio Risk:Reward sui trade eseguiti: Guadagno Medio R ÷ Perdita Media R (vs 1 R). Sotto è indicato il R:R Netto totale e la resa %.'
                    }
                  />
                </div>
                <div
                  className={`mt-2 font-mono text-xl font-bold tabular-nums xl:text-2xl ${
                    liveStats.payoffRatio === null || liveStats.payoffRatio >= 1
                      ? 'text-emerald-400'
                      : liveStats.payoffRatio > 0
                        ? 'text-amber-300'
                        : 'text-slate-100'
                  }`}
                >
                  {liveStats.payoffRatio === null
                    ? 'Max'
                    : `${liveStats.payoffRatio.toFixed(2)} : 1`}
                </div>
                <div className="mt-1.5 font-mono text-[11px] text-slate-400 tabular-nums">
                  {t.journal.netRR}:{' '}
                  <span
                    className={
                      liveStats.netR >= 0 ? 'text-emerald-400' : 'text-rose-400'
                    }
                  >
                    {formatR(liveStats.netR)}
                  </span>{' '}
                  · {formatPct(liveStats.netReturnPct)}
                </div>
              </div>

              {/* 4. Profit Factor */}
              <div className="rounded-lg border border-[#1E2634] bg-[#121721] p-4 shadow-sm">
                <div className="flex items-center gap-1.5 text-xs font-medium text-slate-400">
                  <span>Profit Factor</span>
                  <InfoTooltip
                    align="center"
                    text={
                      lang === 'en'
                        ? 'Sum of positive R ÷ absolute sum of negative R on executed trades (> 1.00 = positive statistical edge).'
                        : lang === 'es'
                          ? 'Suma de R positivos ÷ valor absoluto de R negativos en trades ejecutados (> 1.00 = ventaja estadística positiva).'
                          : 'Somma degli R positivi ÷ valore assoluto degli R negativi sui soli trade eseguiti (> 1.00 = vantaggio statistico positivo).'
                    }
                  />
                </div>
                <div
                  className={`mt-2 font-mono text-xl font-bold tabular-nums xl:text-2xl ${
                    liveStats.profitFactorInfinite || liveStats.profitFactor >= 1.5
                      ? 'text-emerald-400'
                      : liveStats.profitFactor >= 1
                        ? 'text-slate-100'
                        : liveStats.executedTradesCount > 0
                          ? 'text-rose-400'
                          : 'text-slate-100'
                  }`}
                >
                  {liveStats.profitFactorInfinite
                    ? 'Max'
                    : liveStats.profitFactor.toFixed(2)}
                </div>
                <div className="mt-1.5 font-mono text-[11px] text-slate-400 tabular-nums">
                  +{liveStats.grossWinR.toFixed(2)} R / -{liveStats.grossLossR.toFixed(2)} R
                </div>
              </div>

              {/* 5. Expectancy (Avg R) */}
              <div className="rounded-lg border border-[#1E2634] bg-[#121721] p-4 shadow-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-300">
                    <span>Expectancy (Avg R)</span>
                    <InfoTooltip
                      align="center"
                      text={
                        lang === 'en'
                          ? 'Avg R (excl. UF): Net R ÷ Executed Real Trades (excluding UNFILLED & PAUSA LAVORO). "Incl. UF" divides Net R by all real trades. Max Drawdown below.'
                          : lang === 'es'
                            ? 'Avg R (sin UF): R Neto ÷ Trades Reales Ejecutados (excluyendo UNFILLED y PAUSA LAVORO). "Incl. UF" incluye órdenes sin ejecutar.'
                            : 'Avg R (escl. UF): R Netto ÷ Trade Eseguiti Reali (esclusi UNFILLED e PAUSA LAVORO). "Incl. UF" divide per tutti i trade reali. Sotto il Max Drawdown.'
                      }
                    />
                  </span>
                  <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                    {liveStats.executedTradesCount}{' '}
                    {lang === 'en' ? 'exec.' : lang === 'es' ? 'ejec.' : 'eseg.'}
                  </span>
                </div>
                <div
                  className={`mt-2 font-mono text-xl font-bold tabular-nums xl:text-2xl ${
                    liveStats.avgRExcludingUf > 0
                      ? 'text-emerald-400'
                      : liveStats.avgRExcludingUf < 0
                        ? 'text-rose-400'
                        : 'text-slate-100'
                  }`}
                >
                  {formatR(liveStats.avgRExcludingUf)}
                </div>
                <div className="mt-1.5 font-mono text-[11px] text-slate-300 tabular-nums">
                  {lang === 'en'
                    ? `Incl. UF: ${formatR(liveStats.expectancyR)} · ${liveStats.unfilled} UF excl.`
                    : lang === 'es'
                      ? `Incl. UF: ${formatR(liveStats.expectancyR)} · ${liveStats.unfilled} UF excl.`
                      : `Incl. UF: ${formatR(liveStats.expectancyR)} · ${liveStats.unfilled} UF escl.`}
                </div>
                <div className="mt-1 font-mono text-[11px] text-rose-400 tabular-nums">
                  Max DD: -{liveStats.maxDrawdownR.toFixed(2)} R
                </div>
              </div>

              {/* 6. Trade / Settimana */}
              <div className="rounded-lg border border-[#1E2634] bg-[#121721] p-4 shadow-sm">
                <div className="flex items-center gap-1.5 text-xs font-medium text-slate-400">
                  <span>
                    {lang === 'en'
                      ? 'Trades / Week'
                      : lang === 'es'
                        ? 'Trades / Semana'
                        : 'Trade / Settimana'}
                  </span>
                  <InfoTooltip
                    align="right"
                    text={
                      lang === 'en'
                        ? 'Average executed trades per calendar week (Mon–Sun) from earliest to latest date in the filtered dataset (minimum 1 week). "Incl. UF" includes unfilled orders.'
                        : lang === 'es'
                          ? 'Promedio de trades ejecutados por semana calendario (Lun–Dom) desde la primera hasta la última fecha filtrada (mínimo 1 sem.).'
                          : 'Media di trade eseguiti per settimana di calendario (Lun–Dom) dalla prima all’ultima data del dataset filtrato (minimo 1 sett.). "Incl. UF" include i non fillati.'
                    }
                  />
                </div>
                <div className="mt-2 font-mono text-xl font-bold text-slate-100 tabular-nums xl:text-2xl">
                  {liveStats.avgExecutedTradesPerWeek.toFixed(2)} /{' '}
                  {lang === 'en' ? 'wk' : lang === 'es' ? 'sem.' : 'sett.'}
                </div>
                <div className="mt-1.5 font-mono text-[11px] text-slate-400 tabular-nums">
                  Incl. UF: {liveStats.avgTotalTradesPerWeek.toFixed(2)} ·{' '}
                  {liveStats.calendarWeeksCount}{' '}
                  {lang === 'en' ? 'wks' : lang === 'es' ? 'sem.' : 'sett.'}
                </div>
              </div>
            </div>

            <EquityChart
              title={`${t.nav.live} — ${selectedSetup}`}
              subtitle={t.journal.liveSubtitle}
              emptyMessage={t.journal.emptyLive}
              primarySeries={{
                label: t.nav.live,
                color: '#38BDF8',
                stats: liveStats,
              }}
            />

            <DrawdownChart
              subtitle={`Andamento sincronizzato dei ribassi dal picco reale eseguito (esclusi Trade Non Presi — ${selectedSetup}${assetFilter !== 'ALL' ? ` · ${assetFilter}` : ''}).`}
              emptyMessage={t.journal.emptyLive}
              stats={liveStats}
            />

            <InstitutionalMetricsPanel stats={liveStats} lang={lang} />

            <div className="space-y-3 rounded-lg border border-[#1E2634] bg-[#121721]/60 p-3.5">
              <SetupFilterBar
                selectedSetup={selectedSetup}
                onSelectSetup={handleSetupChange}
                availableCustomSetups={customSetups}
                label={t.common.filterBySetup}
              />
              <div className="flex flex-wrap items-center justify-between gap-3">
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t.journal.searchPlaceholder}
                  className="w-full max-w-xs rounded-md border border-[#263042] bg-[#0B0E14] px-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-500"
                />
                <select
                  value={outcomeFilter}
                  onChange={(e) => setOutcomeFilter(e.target.value)}
                  className="rounded-md border border-[#263042] bg-[#0B0E14] px-3 py-1.5 text-xs text-slate-200"
                >
                  <option value="ALL">{t.journal.outcomeFilterAll}</option>
                  <option value="TP">TP</option>
                  <option value="STOP LOSS">STOP LOSS</option>
                  <option value="BE">BE</option>
                  <option value="UNFILLED">UNFILLED</option>
                </select>
              </div>
            </div>

            {focusedMistakeFilter && focusedMistakeFilter.category === 'live' ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-xs">
                <div className="flex flex-wrap items-center gap-2 text-rose-200">
                  <span className="font-semibold">
                    {lang === 'en'
                      ? `Filtered by last mistake date: ${formatDisplayDate(focusedMistakeFilter.date)}`
                      : lang === 'es'
                        ? `Filtrado por fecha del último error: ${formatDisplayDate(focusedMistakeFilter.date)}`
                        : `Filtro attivo su ultimo errore: ${formatDisplayDate(focusedMistakeFilter.date)}`}
                  </span>
                  <span className="text-rose-300/80">
                    ({focusedMistakeFilter.tradeIds.length}{' '}
                    {focusedMistakeFilter.tradeIds.length === 1
                      ? lang === 'en'
                        ? 'entry highlighted'
                        : 'voce evidenziata'
                      : lang === 'en'
                        ? 'entries highlighted'
                        : 'voci evidenziate'}
                    )
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setFocusedMistakeFilter(null)}
                  className="rounded border border-rose-400/40 bg-[#0B0E14] px-2.5 py-1 font-medium text-rose-200 transition-colors hover:border-rose-300 hover:text-white"
                >
                  {lang === 'en'
                    ? 'Show all trades'
                    : lang === 'es'
                      ? 'Mostrar todas las operaciones'
                      : 'Mostra tutti i trade'}
                </button>
              </div>
            ) : null}

            <TradeTable
              trades={liveTableTrades}
              category="live"
              t={t}
              emptyMessage={t.journal.emptyLive}
              showProgressiveR={assetFilter !== 'ALL'}
              showAccountBadge={selectedAccountId === 'all'}
              outperformanceMap={liveOutperformanceMap}
              accountUpdatingId={accountUpdatingId}
              executionClassificationUpdatingId={executionClassificationUpdatingId}
              highlightedTradeIds={
                focusedMistakeFilter?.category === 'live'
                  ? focusedMistakeFilter.tradeIds
                  : undefined
              }
              highlightDate={
                focusedMistakeFilter?.category === 'live'
                  ? focusedMistakeFilter.date
                  : null
              }
              onAddFirst={handleAddFirstLive}
              onEdit={handleEditTrade}
              onDelete={handleDeleteTrade}
              onAccountChange={handleQuickChangeTradeAccount}
              onExecutionClassificationChange={handleQuickChangeExecutionClassification}
            />
          </div>
        ) : null}

        {/* TAB 4: TRADE NON PRESI / MISSED TRADES (100% Standalone Log) */}
        {activeTab === 'missed' ? (
          <div className="space-y-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h1 className="text-lg font-semibold text-slate-100">
                  {t.journal.missedHeading}
                </h1>
                <p className="mt-0.5 text-xs text-slate-400">
                  {t.journal.missedSubtitle}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-1.5 rounded-lg border border-[#263042] bg-[#0B0E14] px-2.5 py-1 text-[11px] font-medium text-slate-300">
                  <span className="text-slate-400">Cut-off:</span>
                  <input
                    type="datetime-local"
                    step="1"
                    aria-label="Account cut-off timestamp"
                    value={accountCutoffTimestamp}
                    onChange={(e) => handleAccountCutoffChange(e.target.value)}
                    className="bg-transparent font-mono text-[11px] text-slate-100 focus:outline-none [color-scheme:dark]"
                  />
                </label>
                {accountCutoffTimestamp !== DEFAULT_ACCOUNT_CUTOFF_TIMESTAMP ? (
                  <button
                    type="button"
                    onClick={() => handleAccountCutoffChange(DEFAULT_ACCOUNT_CUTOFF_TIMESTAMP)}
                    title="Ripristina cut-off predefinito (16/12/2026 00:00:00)"
                    className="rounded-lg border border-[#263042] bg-[#0B0E14] px-2 py-1.5 font-mono text-[10px] text-slate-400 transition-colors hover:border-slate-500 hover:text-slate-200"
                  >
                    Reset
                  </button>
                ) : null}
                <button
                  type="button"
                  disabled={missedTradesEligibleFor100kMove.length === 0 || moving100kBusy}
                  onClick={() => setMove100kTargetCategory('missed')}
                  className="inline-flex items-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 text-xs font-semibold text-emerald-200 transition-colors hover:border-emerald-400 hover:bg-emerald-500/20 disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap"
                >
                  <span>Move &gt;= {cutoffButtonLabel} trades to 100k - Phase 1</span>
                  <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 font-mono text-[10px] text-emerald-100">
                    {missedTradesEligibleFor100kMove.length}
                  </span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="rounded-lg border border-[#1E2634] bg-[#121721] p-5 shadow-sm">
                <div className="text-xs font-medium text-slate-400">
                  {t.journal.missedTotal}
                </div>
                <div className="mt-2 font-mono text-2xl font-bold text-amber-400 tabular-nums">
                  {missedStats.totalMissed}
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 font-mono text-xs text-slate-400 tabular-nums">
                  <span>{missedStats.theoreticalWins} TP</span>
                  <span>·</span>
                  <span>{missedStats.avoidedLosses} SL</span>
                  <span>·</span>
                  <span>{missedStats.theoreticalBE} BE</span>
                  <span>·</span>
                  <span className="rounded bg-slate-800/80 px-1.5 py-0.5 text-slate-300">
                    {missedStats.theoreticalUnfilled} UF
                  </span>
                </div>
              </div>

              <div className="rounded-lg border border-[#1E2634] bg-[#121721] p-5 shadow-sm">
                <div className="text-xs font-medium text-slate-400">
                  {t.journal.theoreticalLostRR}
                </div>
                <div
                  className={`mt-2 font-mono text-2xl font-bold tabular-nums ${
                    missedStats.theoreticalNetR > 0
                      ? 'text-amber-400'
                      : missedStats.theoreticalNetR < 0
                        ? 'text-emerald-400'
                        : 'text-slate-100'
                  }`}
                >
                  {formatR(missedStats.theoreticalNetR)}
                </div>
                <div className="mt-1.5 font-mono text-xs text-slate-400 tabular-nums">
                  TP: {formatR(missedStats.missedWinR)} · SL: {formatR(missedStats.avoidedLossR)}
                </div>
              </div>
            </div>

            {/* Breakdown by Reason */}
            <div className="rounded-lg border border-[#1E2634] bg-[#121721] p-5 shadow-sm">
              <h3 className="text-sm font-semibold text-slate-100">
                {t.journal.reasonBreakdownTitle}
              </h3>
              <p className="mt-0.5 text-xs text-slate-400">
                {t.journal.reasonBreakdownSub}
              </p>

              <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-5">
                {missedStats.reasonBreakdown.map((item) => {
                  const maxCount = Math.max(
                    1,
                    ...missedStats.reasonBreakdown.map((r) => r.count),
                  );
                  const pct = Math.round((item.count / maxCount) * 100);
                  return (
                    <div
                      key={item.reason}
                      className="rounded-md border border-[#1E2634] bg-[#0B0E14] p-3.5"
                    >
                      <div className="text-xs font-medium text-slate-200">
                        {item.reason}
                      </div>
                      <div className="mt-2 flex items-baseline justify-between font-mono tabular-nums">
                        <span className="text-lg font-bold text-slate-100">
                          {item.count}
                        </span>
                        <span
                          className={`text-xs font-semibold ${
                            item.impactR > 0
                              ? 'text-amber-400'
                              : item.impactR < 0
                                ? 'text-emerald-400'
                                : 'text-slate-400'
                          }`}
                        >
                          {formatR(item.impactR)}
                        </span>
                      </div>
                      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#1E2634]">
                        <div
                          className="h-full bg-amber-400"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="space-y-3 rounded-lg border border-[#1E2634] bg-[#121721]/60 p-3.5">
              <SetupFilterBar
                selectedSetup={selectedSetup}
                onSelectSetup={handleSetupChange}
                availableCustomSetups={customSetups}
                label={t.common.filterBySetup}
              />
              <div className="flex flex-wrap items-center justify-between gap-3">
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t.journal.searchPlaceholder}
                  className="w-full max-w-xs rounded-md border border-[#263042] bg-[#0B0E14] px-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-500"
                />
                <select
                  value={reasonFilter}
                  onChange={(e) => setReasonFilter(e.target.value)}
                  className="rounded-md border border-[#263042] bg-[#0B0E14] px-3 py-1.5 text-xs text-slate-200"
                >
                  <option value="ALL">{t.journal.reasonFilterAll}</option>
                  {MISSED_REASONS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {focusedMistakeFilter && focusedMistakeFilter.category === 'missed' ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-xs">
                <div className="flex flex-wrap items-center gap-2 text-rose-200">
                  <span className="font-semibold">
                    {lang === 'en'
                      ? `Filtered by last mistake date: ${formatDisplayDate(focusedMistakeFilter.date)}`
                      : lang === 'es'
                        ? `Filtrado por fecha del último error: ${formatDisplayDate(focusedMistakeFilter.date)}`
                        : `Filtro attivo su ultimo errore: ${formatDisplayDate(focusedMistakeFilter.date)}`}
                  </span>
                  <span className="text-rose-300/80">
                    ({focusedMistakeFilter.tradeIds.length}{' '}
                    {focusedMistakeFilter.tradeIds.length === 1
                      ? lang === 'en'
                        ? 'entry highlighted'
                        : 'voce evidenziata'
                      : lang === 'en'
                        ? 'entries highlighted'
                        : 'voci evidenziate'}
                    )
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setFocusedMistakeFilter(null)}
                  className="rounded border border-rose-400/40 bg-[#0B0E14] px-2.5 py-1 font-medium text-rose-200 transition-colors hover:border-rose-300 hover:text-white"
                >
                  {lang === 'en'
                    ? 'Show all entries'
                    : lang === 'es'
                      ? 'Mostrar todos los registros'
                      : 'Mostra tutti i trade'}
                </button>
              </div>
            ) : null}

            <TradeTable
              trades={missedTableTrades}
              category="missed"
              t={t}
              emptyMessage={t.journal.emptyMissed}
              showProgressiveR={assetFilter !== 'ALL'}
              showAccountBadge={selectedAccountId === 'all'}
              accountUpdatingId={accountUpdatingId}
              executionClassificationUpdatingId={executionClassificationUpdatingId}
              highlightedTradeIds={
                focusedMistakeFilter?.category === 'missed'
                  ? focusedMistakeFilter.tradeIds
                  : undefined
              }
              highlightDate={
                focusedMistakeFilter?.category === 'missed'
                  ? focusedMistakeFilter.date
                  : null
              }
              onAddFirst={handleAddFirstMissed}
              onEdit={handleEditTrade}
              onDelete={handleDeleteTrade}
              onAccountChange={handleQuickChangeTradeAccount}
              onExecutionClassificationChange={handleQuickChangeExecutionClassification}
            />
          </div>
        ) : null}

        {activeTab === 'projection' ? (
          <ProjectionSection lang={lang} dashboardStats={projectionBacktestStats} />
        ) : null}
      </main>

      {toast ? (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none fixed right-4 bottom-4 left-4 z-50 rounded-md border border-emerald-500/40 bg-[#161D2B] px-4 py-3 text-xs font-medium text-emerald-200 shadow-xl sm:left-auto sm:right-5 sm:bottom-5 sm:max-w-lg"
        >
          {toast}
        </div>
      ) : null}

      <TradeModal
        isOpen={tradeModalOpen}
        initialCategory={tradeModalCategory}
        defaultAccountId={DEFAULT_ACTIVE_ACCOUNT_ID}
        editingTrade={editingTrade}
        customSetups={customSetups}
        knownAssets={availableAssets}
        t={t}
        onClose={() => {
          setTradeModalOpen(false);
          setEditingTrade(null);
        }}
        onSave={handleSaveTrade}
      />

      <ImportModal
        isOpen={importModalOpen}
        targetCategory={importCategory}
        defaultAccountId={DEFAULT_ACTIVE_ACCOUNT_ID}
        existingTrades={
          importCategory === 'backtest'
            ? backtestTrades
            : importCategory === 'missed'
              ? missedTrades
              : liveTrades
        }
        t={t}
        onClose={() => setImportModalOpen(false)}
        onImport={handleImportTrades}
      />

      <GoogleSheetsSyncModal
        isOpen={googleSheetsModalOpen}
        lang={lang}
        defaultCategory={
          activeTab === 'live'
            ? 'live'
            : activeTab === 'missed'
              ? 'missed'
              : 'backtest'
        }
        sources={googleSheets}
        knownAssets={availableAssets}
        customAssets={customAssets}
        accountCutoffTimestamp={accountCutoffTimestamp}
        pairedAccountsBySourceId={googleSheetAccountPairings}
        onClose={() => setGoogleSheetsModalOpen(false)}
        onAddSource={handleAddGoogleSheetSource}
        onDeleteSource={handleDeleteGoogleSheetSource}
        onSyncSingle={handleSyncSingleGoogleSheet}
        onSyncAll={handleSyncAllGoogleSheets}
        onOpenNewAssetModal={(prefillAsset) => {
          setNewAssetInitialSymbol(prefillAsset ?? '');
          setNewAssetModalOpen(true);
        }}
      />

      <NewAssetModal
        isOpen={newAssetModalOpen}
        lang={lang}
        defaultCategory={
          activeTab === 'live'
            ? 'live'
            : activeTab === 'missed'
              ? 'missed'
              : 'backtest'
        }
        initialAsset={newAssetInitialSymbol}
        onClose={() => {
          setNewAssetModalOpen(false);
          setNewAssetInitialSymbol('');
        }}
        onSave={handleSaveNewAsset}
      />

      <ConfirmModal
        isOpen={deleteTarget !== null}
        message={t.confirm.deleteMessage}
        isBusy={deletingSingle}
        t={t}
        onCancel={() => {
          if (!deletingSingle) setDeleteTarget(null);
        }}
        onConfirm={() => void handleConfirmDelete()}
      />

      <ConfirmModal
        isOpen={resetSectionTarget !== null}
        title={(() => {
          if (!resetSectionTarget) return t.confirm.deleteTitle;
          const sectionName = getSectionDisplayName(resetSectionTarget);
          const targetAsset = assetFilter.trim().toUpperCase();
          if (targetAsset === 'ALL') {
            if (lang === 'en') {
              return `Reset ${sectionName} (Step ${resetConfirmStep}/2)`;
            }
            if (lang === 'es') {
              return `Restablecer ${sectionName} (Paso ${resetConfirmStep}/2)`;
            }
            return `Resetta ${sectionName} (Conferma ${resetConfirmStep}/2)`;
          }
          if (lang === 'en') return `Reset ${sectionName} · ${targetAsset}`;
          if (lang === 'es') return `Restablecer ${sectionName} · ${targetAsset}`;
          return `Resetta ${sectionName} · ${targetAsset}`;
        })()}
        message={(() => {
          if (!resetSectionTarget) return '';
          const sectionName = getSectionDisplayName(resetSectionTarget);
          const targetAsset = assetFilter.trim().toUpperCase();
          const isAllAssets = targetAsset === 'ALL';
          const sectionList =
            resetSectionTarget === 'backtest'
              ? backtestTrades
              : resetSectionTarget === 'live'
                ? accountScopedLiveTrades
                : accountScopedMissedTrades;
          const accountNote =
            (resetSectionTarget === 'live' || resetSectionTarget === 'missed') &&
            selectedAccountId !== 'all'
              ? ` (${TRADING_ACCOUNTS.find((a) => a.id === selectedAccountId)?.label ?? selectedAccountId})`
              : '';
          const scopedSectionName = `${sectionName}${accountNote}`;
          const count = isAllAssets
            ? sectionList.length
            : sectionList.filter(
                (tr) => tr.asset.trim().toUpperCase() === targetAsset,
              ).length;

          if (!isAllAssets) {
            if (lang === 'en') {
              return `Are you sure you want to permanently delete all ${count} trades for "${targetAsset}" in "${scopedSectionName}" from Firebase? Trades for other assets and other sections will NOT be modified.`;
            }
            if (lang === 'es') {
              return `¿Seguro que quieres eliminar permanentemente las ${count} operaciones de "${targetAsset}" en "${scopedSectionName}" de Firebase? Los demás activos y secciones NO se modificarán.`;
            }
            return `Vuoi eliminare definitivamente tutti i ${count} trade di "${targetAsset}" nella sezione "${scopedSectionName}" da Firebase? Gli altri asset e le altre sezioni non verranno modificati.`;
          }

          if (resetConfirmStep === 1) {
            if (lang === 'en') {
              return `Warning (1 of 2): ALL assets is selected. You are about to permanently delete ${count} trades in "${scopedSectionName}" from Firebase. Other sections will NOT be modified. Continue to final confirmation?`;
            }
            if (lang === 'es') {
              return `Atención (1 de 2): TODOS los activos está seleccionado. Estás a punto de eliminar permanentemente ${count} operaciones de "${scopedSectionName}" de Firebase. Las demás secciones NO se modificarán. ¿Continuar a la confirmación final?`;
            }
            return `Attenzione (Conferma 1 di 2): è selezionato "Tutti gli Asset". Stai per eliminare definitivamente ${count} trade dalla sezione "${scopedSectionName}" da Firebase. Le altre sezioni non verranno modificate. Vuoi procedere alla conferma finale?`;
          }

          if (lang === 'en') {
            return `Final Confirmation (2 of 2): Confirm permanent deletion of all ${count} trades in "${scopedSectionName}" across ALL assets? This action cannot be undone.`;
          }
          if (lang === 'es') {
            return `Confirmación Final (2 de 2): ¿confirmas la eliminación permanente de las ${count} operaciones en "${scopedSectionName}" de TODOS los activos? Esta acción no se puede deshacer.`;
          }
          return `Conferma Finale (2 di 2): confermi l'eliminazione definitiva di tutti i ${count} trade nella sezione "${scopedSectionName}" (Tutti gli Asset)? Questa operazione è irreversibile.`;
        })()}
        confirmLabel={(() => {
          if (resettingSection) {
            return lang === 'en'
              ? 'Deleting...'
              : lang === 'es'
                ? 'Eliminando...'
                : 'Eliminazione...';
          }
          const targetAsset = assetFilter.trim().toUpperCase();
          if (targetAsset === 'ALL' && resetConfirmStep === 1) {
            return lang === 'en'
              ? 'Continue (1/2)'
              : lang === 'es'
                ? 'Continuar (1/2)'
                : 'Continua (1/2)';
          }
          return lang === 'en'
            ? 'Delete Permanently'
            : lang === 'es'
              ? 'Eliminar Definitivamente'
              : 'Elimina Definitivamente';
        })()}
        isBusy={resettingSection}
        t={t}
        onCancel={() => {
          if (!resettingSection) {
            setResetSectionTarget(null);
            setResetConfirmStep(1);
          }
        }}
        onConfirm={() => {
          if (assetFilter.trim().toUpperCase() === 'ALL' && resetConfirmStep === 1) {
            setResetConfirmStep(2);
            return;
          }
          void handleConfirmResetSection();
        }}
      />

      <ConfirmModal
        isOpen={move100kTargetCategory !== null}
        title={`Move >= ${cutoffButtonLabel} trades to 100k - Phase 1`}
        message={(() => {
          const list =
            move100kTargetCategory === 'missed'
              ? missedTradesEligibleFor100kMove
              : liveTradesEligibleFor100kMove;
          const sectionLabel =
            move100kTargetCategory === 'missed' ? 'Trade Non Presi' : 'Journal Reale';
          return lang === 'en'
            ? `Reassign ${list.length} trade${list.length === 1 ? '' : 's'} at or after ${cutoffButtonLabel} in "${sectionLabel}" from Prop 25k FundedNext (Archived) to "100k - Phase 1"?`
            : `Vuoi riassegnare ${list.length} trade con data/ora >= ${cutoffButtonLabel} in "${sectionLabel}" da Prop 25k FundedNext (Archived) a "100k - Phase 1"?`;
        })()}
        confirmLabel={
          moving100kBusy
            ? lang === 'en'
              ? 'Moving...'
              : 'Spostamento...'
            : lang === 'en'
              ? 'Move to 100k - Phase 1'
              : 'Sposta su 100k - Phase 1'
        }
        isBusy={moving100kBusy}
        t={t}
        onCancel={() => {
          if (!moving100kBusy) setMove100kTargetCategory(null);
        }}
        onConfirm={() => void handleConfirmMovePostCutoffTo100k()}
      />

      <GeminiModal
        isOpen={geminiState.isOpen}
        loading={geminiState.loading}
        serverSuccess={geminiState.serverSuccess}
        responseText={geminiState.responseText}
        promptText={geminiState.promptText}
        t={t}
        onClose={() => setGeminiState((prev) => ({ ...prev, isOpen: false }))}
      />
    </div>
  );
}

export default App;
