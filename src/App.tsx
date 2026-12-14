import { useEffect, useMemo, useRef, useState } from 'react';
import {
  browserPopupRedirectResolver,
  createUserWithEmailAndPassword,
  getRedirectResult,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  updateProfile,
} from 'firebase/auth';
import { auth, googleProvider } from './firebase';
import {
  DEFAULT_FEES,
  DEFAULT_STRATEGY_TAGS,
  DISCIPLINE_RULES,
  TRADING_PLATFORMS,
  TRADING_SESSIONS,
} from './constants';
import {
  AccountStatus,
  AuthUserProfile,
  BreakdownMetric,
  BreakdownViewMode,
  CopyStack,
  CsvImportQueue,
  FeeSchedule,
  FinalizeCsvOptions,
  JournalReview,
  LedgerEntry,
  LoadedFileRecord,
  PropAccount,
  SummaryRow,
  ThemeId,
  Trade,
  UiPreferences,
} from './types';
import {
  computeMetrics,
  formatCurrency,
  formatDuration,
  getAccountLiveStats,
  summarizeGroup,
} from './utils/analytics';
import { parseStatementText } from './utils/csvParser';
import {
  batchCreateLedgerDocs,
  batchDeleteLedgerDocs,
  batchDeleteTradeDocs,
  clearAllUserWorkspaceData,
  createAccountDoc,
  createLedgerDoc,
  createReviewDoc,
  createStackDoc,
  createTradeDoc,
  deleteAccountDoc,
  deleteLedgerDoc,
  deleteReviewDoc,
  deleteStackDoc,
  deleteTradeDoc,
  ensureUserWorkspaceDoc,
  sanitizeDocId,
  subscribeToUserWorkspace,
  updateAccountDoc,
  updateLedgerDoc,
  updateReviewDoc,
  updateStackDoc,
  updateTradeJournalDoc,
  updateWorkspaceSettingsDoc,
} from './services/firestoreSync';
import {
  BarChart3,
  BookOpen,
  Briefcase,
  ChevronsUpDown,
  Database,
  GitFork,
  LayoutDashboard,
  List,
  LogOut,
  Palette,
  PieChart,
  Plug,
  Plus,
  Settings,
  Wallet,
} from 'lucide-react';
import {
  MetricRow,
  SummaryTable,
  TabErrorBoundary,
} from './components/CommonUI';
import { BreakdownVisualizer } from './components/BreakdownVisualizer';
import { DashboardWorkspace } from './components/DashboardWorkspace';
import { AccountSelectorDropdown } from './components/AccountSelectorDropdown';
import {
  ACCOUNT_VIEW_PREFS_KEY,
  AccountViewPrefs,
  isAccountHiddenWithPrefs,
  loadAccountViewPrefs,
  PropFirmsWorkspace,
} from './components/PropFirmsWorkspace';
import { CopyTradingWorkspace } from './components/CopyTradingWorkspace';
import { LedgerTab } from './components/LedgerTab';
import { TradeInspectorDrawer } from './components/TradeInspectorDrawer';
import { LogTradeModal } from './components/LogTradeModal';
import { AccountFormModal } from './components/AccountFormModal';
import { StackFormModal } from './components/StackFormModal';
import { AccountShowcaseModal } from './components/AccountShowcaseModal';
import { ClearAccountDataOptions } from './components/ClearAccountDataModal';
import { CsvAccountPromptModal } from './components/CsvAccountPromptModal';
import {
  WithdrawPayoutModal,
  WithdrawPayoutPayload,
} from './components/WithdrawPayoutModal';
import { hasReviewContent, ReviewWorkspace } from './components/ReviewWorkspace';
import { ThemeAndDashboardSettings } from './components/ThemeAndDashboardSettings';
import {
  applyUiThemePreferences,
  loadSavedUiPreferences,
} from './utils/themeEngine';
import { JarvisBreakdownAssistant } from './components/JarvisBreakdownAssistant';
import { BrokerConnectionsSettings } from './components/BrokerConnectionsSettings';
import {
  AuthActionResult,
  AuthMode,
  WelcomeAuthPage,
} from './components/WelcomeAuthPage';

const TABS = [
  'Dashboard',
  'Trades',
  'Journal',
  'Copy Trading',
  'Trading Accounts',
  'Breakdowns',
  'Ledger',
  'Settings',
] as const;

type TabName = (typeof TABS)[number];
type SortKey = 'date' | 'account' | 'instrument' | 'qty' | 'netPnl';

const NAV_ICON_MAP: Record<TabName, typeof LayoutDashboard> = {
  Dashboard: LayoutDashboard,
  Trades: List,
  Journal: BookOpen,
  'Copy Trading': GitFork,
  'Trading Accounts': Briefcase,
  Breakdowns: PieChart,
  Ledger: Wallet,
  Settings: Settings,
};

const THEME_OPTIONS: {
  id: ThemeId;
  name: string;
  desc: string;
  swatches: [string, string, string];
}[] = [
  {
    id: 'obsidian',
    name: 'Carbon Terminal',
    desc: 'Matte carbon canvas with clean zinc borders',
    swatches: ['#09090B', '#111114', '#14B8A6'],
  },
  {
    id: 'emerald',
    name: 'Quant Matrix',
    desc: 'Dark forest obsidian with emerald accents',
    swatches: ['#050B09', '#0A1511', '#10B981'],
  },
  {
    id: 'amber',
    name: 'Bloomberg Amber',
    desc: 'Carbon trading desk palette with warm gold accents',
    swatches: ['#0C0A08', '#16120F', '#F59E0B'],
  },
  {
    id: 'violet',
    name: 'Midnight Violet',
    desc: 'Deep indigo slate with soft violet accents',
    swatches: ['#090812', '#121022', '#A78BFA'],
  },
  {
    id: 'daylight',
    name: 'Daylight Institutional',
    desc: 'High-contrast light workspace for daytime desks',
    swatches: ['#F3F6FA', '#FFFFFF', '#0284C7'],
  },
];

function loadInitialWorkspace() {
  try {
    const raw = localStorage.getItem('aether_workspace_v25');
    if (raw) {
      const ws = JSON.parse(raw);
      return {
        trades: Array.isArray(ws.trades) ? (ws.trades as Trade[]) : [],
        accounts: Array.isArray(ws.accounts) ? (ws.accounts as PropAccount[]) : [],
        stacks: Array.isArray(ws.stacks) ? (ws.stacks as CopyStack[]) : [],
        ledger: Array.isArray(ws.ledger) ? (ws.ledger as LedgerEntry[]) : [],
        reviews: Array.isArray(ws.reviews) ? (ws.reviews as JournalReview[]) : [],
        feeSchedule:
          ws.feeSchedule && typeof ws.feeSchedule === 'object'
            ? (ws.feeSchedule as FeeSchedule)
            : DEFAULT_FEES,
        strategyTags:
          Array.isArray(ws.strategyTags) && ws.strategyTags.length > 0
            ? (ws.strategyTags as string[])
            : DEFAULT_STRATEGY_TAGS,
      };
    }
  } catch {
    // ignore invalid localStorage cache
  }
  return {
    trades: [] as Trade[],
    accounts: [] as PropAccount[],
    stacks: [] as CopyStack[],
    ledger: [] as LedgerEntry[],
    reviews: [] as JournalReview[],
    feeSchedule: DEFAULT_FEES,
    strategyTags: DEFAULT_STRATEGY_TAGS,
  };
}

export default function App() {
  const initialWs = useMemo(() => loadInitialWorkspace(), []);

  const [trades, setTrades] = useState<Trade[]>(initialWs.trades);
  const [accounts, setAccounts] = useState<PropAccount[]>(initialWs.accounts);
  const [stacks, setStacks] = useState<CopyStack[]>(initialWs.stacks);
  const [ledger, setLedger] = useState<LedgerEntry[]>(initialWs.ledger);
  const [reviews, setReviews] = useState<JournalReview[]>(initialWs.reviews);
  const [feeSchedule, setFeeSchedule] = useState<FeeSchedule>(initialWs.feeSchedule);
  const [strategyTags, setStrategyTags] = useState<string[]>(initialWs.strategyTags);
  const [accountViewPrefs, setAccountViewPrefs] = useState<AccountViewPrefs>(() =>
    loadAccountViewPrefs()
  );
  const [showHiddenInDropdown, setShowHiddenInDropdown] = useState(false);
  const [showEndedInDropdown, setShowEndedInDropdown] = useState(false);
  const [selectedAccounts, setSelectedAccounts] = useState<string[]>([]);

  useEffect(() => {
    try {
      localStorage.setItem(ACCOUNT_VIEW_PREFS_KEY, JSON.stringify(accountViewPrefs));
    } catch {
      // ignore storage quota errors
    }
  }, [accountViewPrefs]);

  // Firebase Auth & Cloud Sync State
  const [authUser, setAuthUser] = useState<AuthUserProfile | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [localGuestMode, setLocalGuestMode] = useState(false);
  const [welcomeInitialMode, setWelcomeInitialMode] = useState<AuthMode>('login');

  // Refs to access latest local state during first-time cloud migration
  const localSnapshotRef = useRef({
    trades,
    accounts,
    stacks,
    ledger,
    reviews,
    feeSchedule,
    strategyTags,
  });
  localSnapshotRef.current = {
    trades,
    accounts,
    stacks,
    ledger,
    reviews,
    feeSchedule,
    strategyTags,
  };

  // Persist workspace to localStorage continuously for instant local cache
  useEffect(() => {
    try {
      localStorage.setItem(
        'aether_workspace_v25',
        JSON.stringify({
          trades,
          accounts,
          stacks,
          ledger,
          reviews,
          feeSchedule,
          strategyTags,
        })
      );
    } catch {
      // ignore quota errors
    }
  }, [trades, accounts, stacks, ledger, reviews, feeSchedule, strategyTags]);

  // Listen to Firebase Auth state changes & complete any standalone redirect sign-in
  useEffect(() => {
    if (!auth) {
      setAuthLoading(false);
      return;
    }

    void getRedirectResult(auth)
      .then((res) => {
        if (res?.user) {
          notify(
            `Signed in with Google as ${res.user.displayName || res.user.email || 'Trader'}`
          );
        }
      })
      .catch((err: unknown) => {
        const code =
          typeof err === 'object' && err && 'code' in err
            ? String((err as { code?: unknown }).code || '')
            : '';
        if (code && code !== 'auth/no-auth-event') {
          console.error('[Google Sign-In Redirect]', code, err);
        }
      });

    const unsubscribe = onAuthStateChanged(auth, (user) => {
      if (user) {
        setAuthUser({
          uid: user.uid,
          email: user.email || '',
          displayName: user.displayName || user.email || 'Google Trader',
          photoURL: user.photoURL || '',
        });
      } else {
        setAuthUser(null);
      }
      setAuthLoading(false);
    });
    return () => unsubscribe();
  }, []);

  // Subscribe to Cloud Firestore subcollections when authenticated
  useEffect(() => {
    if (!authUser?.uid) return;
    let active = true;
    let unsubscribeWorkspace: (() => void) | null = null;

    const uid = authUser.uid;
    const initCloud = async () => {
      try {
        const snap = localSnapshotRef.current;
        const wasCreated = await ensureUserWorkspaceDoc(uid, {
          displayName: authUser.displayName,
          feeSchedule: snap.feeSchedule,
          strategyTags: snap.strategyTags,
        });

        // If this is a brand-new cloud workspace and local items exist, upload them in dependency order
        if (wasCreated && active) {
          for (const acc of snap.accounts) {
            await createAccountDoc(uid, acc);
          }
          const validAccIds = new Set(snap.accounts.map((a) => sanitizeDocId(a.id)));
          for (const stk of snap.stacks) {
            if (validAccIds.has(sanitizeDocId(stk.leaderAccountId))) {
              await createStackDoc(uid, stk);
            }
          }
          for (const trd of snap.trades) {
            await createTradeDoc(uid, trd);
          }
          for (const led of snap.ledger) {
            await createLedgerDoc(uid, led);
          }
          for (const rev of snap.reviews) {
            if (hasReviewContent(rev)) {
              await createReviewDoc(uid, rev);
            }
          }
        }

        if (!active) return;

        unsubscribeWorkspace = subscribeToUserWorkspace(uid, {
          onSettings: (settings) => {
            if (settings.feeSchedule) setFeeSchedule(settings.feeSchedule);
            if (settings.strategyTags && settings.strategyTags.length > 0) {
              setStrategyTags(settings.strategyTags);
            }
          },
          onTrades: (cloudTrades) => setTrades(cloudTrades),
          onAccounts: (cloudAccounts) => setAccounts(cloudAccounts),
          onStacks: (cloudStacks) => setStacks(cloudStacks),
          onLedger: (cloudLedger) => setLedger(cloudLedger),
          onReviews: (cloudReviews) => setReviews(cloudReviews),
          onError: () => {
            // structured error already logged in firestoreSync
          },
        });
      } catch (err) {
        console.error('Failed to initialize cloud workspace:', err);
      }
    };

    void initCloud();

    return () => {
      active = false;
      if (unsubscribeWorkspace) unsubscribeWorkspace();
    };
  }, [authUser]);

  // Theme & UI Preferences
  const initialUiPrefs = useMemo(() => loadSavedUiPreferences(), []);
  const [uiPrefs, setUiPrefs] = useState<UiPreferences>(initialUiPrefs);

  useEffect(() => {
    applyUiThemePreferences(uiPrefs);
    if (uiPrefs.showGrid) {
      document.body.classList.add('grid-bg');
      document.body.classList.remove('grid-bg-off');
    } else {
      document.body.classList.remove('grid-bg');
      document.body.classList.add('grid-bg-off');
    }
    try {
      localStorage.setItem('aether_ui_prefs_v2', JSON.stringify(uiPrefs));
    } catch {
      // ignore quota errors
    }
  }, [uiPrefs]);

  // Navigation & Automatic Dashboard Filters
  const [activeTab, setActiveTab] = useState<TabName>('Dashboard');
  const [settingsSubTab, setSettingsSubTab] = useState<
    'themes' | 'layout' | 'api' | 'backup'
  >('themes');
  const [filters, setFilters] = useState({
    startDate: '',
    endDate: '',
    account: 'ALL',
    instrument: 'ALL',
    session: 'ALL',
    tag: 'ALL',
  });

  const [chartMode, setChartMode] = useState<'$' | 'R'>(initialUiPrefs.defaultChartUnit);
  const [breakdownView, setBreakdownView] = useState<BreakdownViewMode>(
    initialUiPrefs.defaultBreakdownView
  );
  const [breakdownMetric, setBreakdownMetric] = useState<BreakdownMetric>('netPnl');
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [clearingData, setClearingData] = useState(false);

  const [selectedTradeId, setSelectedTradeId] = useState<string | null>(null);
  const [lightboxImg, setLightboxImg] = useState<string | null>(null);
  const [showLogModal, setShowLogModal] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  // Prop Firms Modals
  const [editingAccount, setEditingAccount] = useState<null | 'NEW' | PropAccount>(
    null
  );
  const [accountModalAddMode, setAccountModalAddMode] = useState<
    'tradovate' | 'hyperprop' | 'manual'
  >('tradovate');
  const [syncingHyperPropAccount, setSyncingHyperPropAccount] = useState<
    string | null
  >(null);
  const [editingStack, setEditingStack] = useState<null | 'NEW' | CopyStack>(null);
  const [inspectingAccountId, setInspectingAccountId] = useState<string | null>(null);
  const [withdrawModalTarget, setWithdrawModalTarget] = useState<
    undefined | null | PropAccount
  >(undefined);

  // Table Sorting, Search & CSV Account Routing
  const [sortConfig, setSortConfig] = useState<{ key: SortKey; dir: 'asc' | 'desc' }>(
    { key: 'date', dir: 'desc' }
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [journalSubTab, setJournalSubTab] = useState<'board' | 'daily' | 'weekly'>('board');
  const [journalAccountFilter, setJournalAccountFilter] = useState('ALL');
  const [journalAccountQuery, setJournalAccountQuery] = useState('');
  const [periodGroup, setPeriodGroup] = useState<
    'Daily' | 'Weekly' | 'Monthly' | 'Yearly'
  >('Monthly');
  const [csvImportQueue, setCsvImportQueue] = useState<CsvImportQueue | null>(null);
  const [csvUploadPlatform, setCsvUploadPlatform] = useState<string>('Auto');
  const [loadedFiles, setLoadedFiles] = useState<LoadedFileRecord[]>([]);

  const notify = (msg: string, durationMs = 3500) => {
    setToastMsg(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMsg(null), durationMs);
  };

  const mapEmailAuthError = (err: unknown): string => {
    const code =
      typeof err === 'object' && err && 'code' in err
        ? String((err as { code?: unknown }).code || '')
        : '';
    switch (code) {
      case 'auth/invalid-credential':
      case 'auth/wrong-password':
      case 'auth/user-not-found':
        return 'Incorrect email or password. Please check your credentials and try again.';
      case 'auth/email-already-in-use':
        return 'An account with this email already exists. Switch to Log In or reset your password.';
      case 'auth/weak-password':
        return 'Password is too weak. Please choose at least 6 characters.';
      case 'auth/invalid-email':
        return 'Please enter a valid email address.';
      case 'auth/too-many-requests':
        return 'Too many attempts. Please wait a moment before trying again.';
      case 'auth/operation-not-allowed':
        return 'Email/Password sign-in is not yet enabled in Firebase Console (Authentication → Sign-in method → Email/Password). You can use Continue with Google in the meantime.';
      case 'auth/unauthorized-domain': {
        const host = window.location.hostname || 'this domain';
        return `Domain "${host}" is not authorized in Firebase Console → Authentication → Settings → Authorized domains.`;
      }
      case 'auth/network-request-failed':
        return 'Network error while connecting to authentication servers. Please check your connection.';
      default:
        return code
          ? `Authentication failed (${code}). Please try again.`
          : 'Unable to complete authentication. Please try again.';
    }
  };

  const handleGoogleSignIn = async () => {
    if (signingIn) return;
    if (!auth || !googleProvider) {
      const msg =
        'Cloud sign-in is not configured on this deployment yet. Add the VITE_FIREBASE_* variables in Vercel Environment Variables and redeploy, or use Local Mode below.';
      setAuthError(msg);
      notify(msg, 7500);
      return;
    }
    setSigningIn(true);
    setAuthError(null);
    try {
      const res = await signInWithPopup(
        auth,
        googleProvider,
        browserPopupRedirectResolver
      );
      setLocalGuestMode(false);
      notify(
        `Signed in with Google as ${res.user.displayName || res.user.email || 'Trader'}`
      );
    } catch (err: unknown) {
      const code =
        typeof err === 'object' && err && 'code' in err
          ? String((err as { code?: unknown }).code || '')
          : '';
      const rawMsg = err instanceof Error ? err.message : String(err || '');
      if (
        code === 'auth/popup-closed-by-user' ||
        code === 'auth/cancelled-popup-request'
      ) {
        return;
      }

      console.error('[Google Sign-In]', code, err);

      if (code === 'auth/unauthorized-domain' || rawMsg.includes('unauthorized-domain')) {
        const host = window.location.hostname || 'this domain';
        const msg = `Google Sign-In blocked: add "${host}" in Firebase Console → Authentication → Settings → Authorized domains.`;
        setAuthError(msg);
        notify(msg, 9000);
        return;
      }

      if (
        code === 'auth/popup-blocked' ||
        code === 'auth/operation-not-supported-in-this-environment'
      ) {
        const isEmbeddedIframe = (() => {
          try {
            return window.self !== window.top;
          } catch {
            return true;
          }
        })();

        if (!isEmbeddedIframe) {
          try {
            await signInWithRedirect(auth, googleProvider);
            return;
          } catch (redirectErr) {
            console.error('[Google Sign-In Redirect Fallback]', redirectErr);
          }
        }
        const msg =
          'Browser blocked the Google sign-in popup. Please allow popups for this site and click Continue with Google again.';
        setAuthError(msg);
        notify(msg, 6500);
        return;
      }

      if (code === 'auth/operation-not-allowed') {
        const msg =
          'Google Sign-In is disabled in Firebase Authentication. Enable Google under Sign-in method in Firebase Console.';
        setAuthError(msg);
        notify(msg, 8000);
        return;
      }

      const msg = code
        ? `Google sign-in failed (${code}). Please try again.`
        : 'Unable to complete Google sign-in. Please allow popups and try again.';
      setAuthError(msg);
      notify(msg, 6000);
    } finally {
      setSigningIn(false);
    }
  };

  const handleEmailLogin = async (
    email: string,
    password: string
  ): Promise<AuthActionResult> => {
    setAuthError(null);
    if (!auth) {
      const msg =
        'Cloud sign-in is not configured on this deployment yet. Add the VITE_FIREBASE_* variables in Vercel Environment Variables and redeploy, or use Local Mode.';
      setAuthError(msg);
      return { ok: false, error: msg };
    }
    try {
      const cred = await signInWithEmailAndPassword(auth, email, password);
      setLocalGuestMode(false);
      notify(
        `Welcome back, ${cred.user.displayName || cred.user.email || 'Trader'}`
      );
      return { ok: true };
    } catch (err: unknown) {
      const message = mapEmailAuthError(err);
      setAuthError(message);
      return { ok: false, error: message };
    }
  };

  const handleEmailSignUp = async (
    displayName: string,
    email: string,
    password: string
  ): Promise<AuthActionResult> => {
    setAuthError(null);
    if (!auth) {
      const msg =
        'Cloud sign-up is not configured on this deployment yet. Add the VITE_FIREBASE_* variables in Vercel Environment Variables and redeploy, or use Local Mode.';
      setAuthError(msg);
      return { ok: false, error: msg };
    }
    try {
      const cred = await createUserWithEmailAndPassword(auth, email, password);
      if (displayName.trim()) {
        try {
          await updateProfile(cred.user, { displayName: displayName.trim() });
        } catch {
          // profile update is non-blocking
        }
      }
      setAuthUser({
        uid: cred.user.uid,
        email: cred.user.email || email,
        displayName: displayName.trim() || cred.user.email || 'Trader',
        photoURL: cred.user.photoURL || '',
      });
      setLocalGuestMode(false);
      notify(`Account created — welcome, ${displayName.trim() || email}`);
      return { ok: true };
    } catch (err: unknown) {
      const message = mapEmailAuthError(err);
      setAuthError(message);
      return { ok: false, error: message };
    }
  };

  const handlePasswordReset = async (email: string): Promise<AuthActionResult> => {
    setAuthError(null);
    if (!auth) {
      const msg =
        'Password reset requires Firebase configuration (VITE_FIREBASE_* environment variables).';
      setAuthError(msg);
      return { ok: false, error: msg };
    }
    try {
      await sendPasswordResetEmail(auth, email);
      return {
        ok: true,
        info: `Password reset email sent to ${email}. Check your inbox and spam folder.`,
      };
    } catch (err: unknown) {
      const message = mapEmailAuthError(err);
      setAuthError(message);
      return { ok: false, error: message };
    }
  };

  const handleSignOut = async () => {
    try {
      if (auth) {
        await signOut(auth);
      }
      setLocalGuestMode(false);
      setWelcomeInitialMode('login');
      notify('Signed out — workspace remains cached locally.');
    } catch {
      notify('Error signing out');
    }
  };

  const handleCreateTag = (tagName: string) => {
    const clean = String(tagName || '').trim();
    if (!clean) return;
    setStrategyTags((prev) => {
      if (prev.includes(clean)) return prev;
      const next = [...prev, clean].slice(0, 50);
      if (authUser?.uid) {
        void updateWorkspaceSettingsDoc(authUser.uid, { strategyTags: next });
      }
      return next;
    });
  };

  const handleUpdateFeeSchedule = (next: FeeSchedule) => {
    setFeeSchedule(next);
    if (authUser?.uid) {
      void updateWorkspaceSettingsDoc(authUser.uid, { feeSchedule: next });
    }
    notify('Fee schedule updated');
  };

  const uniqueAccounts = useMemo(() => {
    const set = new Set(accounts.map((a) => a.name));
    trades.forEach((t) => {
      if (t.account) set.add(t.account);
    });
    return Array.from(set);
  }, [accounts, trades]);

  // Visible vs hidden account sets for Dashboard & Breakdowns dropdowns
  const { visibleAccountNames, hiddenAccountNameSet, hiddenAccountCount } =
    useMemo(() => {
      const visible: string[] = [];
      const hiddenSet = new Set<string>();
      let hiddenCount = 0;

      uniqueAccounts.forEach((accName) => {
        const key = accName.trim().toLowerCase();
        const matching = accounts.filter(
          (a) => a.name.trim().toLowerCase() === key
        );
        const isHidden =
          matching.length > 0 &&
          matching.every((a) => isAccountHiddenWithPrefs(a, accountViewPrefs));
        if (isHidden) {
          hiddenSet.add(key);
          hiddenCount += 1;
        } else {
          visible.push(accName);
        }
      });

      return {
        visibleAccountNames: visible,
        hiddenAccountNameSet: hiddenSet,
        hiddenAccountCount: hiddenCount,
      };
    }, [uniqueAccounts, accounts, accountViewPrefs]);

  // Accounts shown in Dashboard & Breakdowns dropdowns (visible first, plus hidden when toggled on)
  const dropdownAccountNames = useMemo(() => {
    if (!showHiddenInDropdown) return visibleAccountNames;
    const hiddenList = uniqueAccounts.filter((accName) =>
      hiddenAccountNameSet.has(accName.trim().toLowerCase())
    );
    return [...visibleAccountNames, ...hiddenList];
  }, [
    showHiddenInDropdown,
    visibleAccountNames,
    uniqueAccounts,
    hiddenAccountNameSet,
  ]);

  // Prune any selected account names that were deleted from the workspace
  useEffect(() => {
    setSelectedAccounts((prev) => {
      if (prev.length === 0) return prev;
      const valid = prev.filter((name) => uniqueAccounts.includes(name));
      return valid.length === prev.length ? prev : valid;
    });
  }, [uniqueAccounts]);

  const handleChangeSelectedAccounts = (next: string[]) => {
    setSelectedAccounts(next);
    setFilters((prev) => ({
      ...prev,
      account: next.length === 1 ? next[0] : 'ALL',
    }));
  };

  const uniqueInstruments = useMemo(() => {
    const set = new Set(Object.keys(feeSchedule));
    trades.forEach((t) => {
      if (t.instrument) set.add(t.instrument);
    });
    return Array.from(set);
  }, [feeSchedule, trades]);

  const filteredTrades = useMemo(() => {
    const selectedSet =
      selectedAccounts.length > 0 ? new Set(selectedAccounts) : null;
    return trades.filter((t) => {
      if (filters.startDate && t.date < filters.startDate) return false;
      if (filters.endDate && t.date > filters.endDate) return false;
      if (selectedSet && !selectedSet.has(t.account)) return false;
      if (!selectedSet && filters.account !== 'ALL' && t.account !== filters.account)
        return false;
      if (
        filters.instrument !== 'ALL' &&
        t.instrument !== filters.instrument
      )
        return false;
      if (
        filters.session !== 'ALL' &&
        (t.session || 'NY AM') !== filters.session
      )
        return false;
      if (
        filters.tag !== 'ALL' &&
        !(Array.isArray(t.tags) && t.tags.includes(filters.tag))
      )
        return false;
      return true;
    });
  }, [trades, filters, selectedAccounts]);

  const activeExtraFilterCount = useMemo(() => {
    let count = 0;
    if (filters.startDate) count++;
    if (filters.endDate) count++;
    if (filters.instrument !== 'ALL') count++;
    if (filters.session !== 'ALL') count++;
    if (filters.tag !== 'ALL') count++;
    return count;
  }, [filters]);

  const hasAnyActiveFilter =
    selectedAccounts.length > 0 ||
    filters.account !== 'ALL' ||
    activeExtraFilterCount > 0;

  const selectedAccountCapital = useMemo(() => {
    if (selectedAccounts.length > 0) {
      const nameSet = new Set(selectedAccounts);
      const matched = accounts.filter((a) => nameSet.has(a.name));
      if (matched.length > 0) {
        const sum = matched.reduce(
          (s, a) =>
            s + (a.startingBalance !== undefined ? Number(a.startingBalance) : 50000),
          0
        );
        return sum > 0 ? sum : 50000;
      }
    }
    const sum = accounts.reduce((s, a) => s + Number(a.startingBalance || 0), 0);
    return sum > 0 ? sum : 50000;
  }, [selectedAccounts, accounts]);

  const metrics = useMemo(
    () => computeMetrics(filteredTrades, selectedAccountCapital),
    [filteredTrades, selectedAccountCapital]
  );

  const handleClearFilters = () => {
    setSelectedAccounts([]);
    setFilters({
      startDate: '',
      endDate: '',
      account: 'ALL',
      instrument: 'ALL',
      session: 'ALL',
      tag: 'ALL',
    });
    notify('All filters cleared');
  };

  const handleClearAllData = async () => {
    setClearingData(true);
    try {
      if (authUser?.uid) {
        await clearAllUserWorkspaceData(authUser.uid, {
          feeSchedule: DEFAULT_FEES,
          strategyTags: DEFAULT_STRATEGY_TAGS,
        });
      }
      setTrades([]);
      setAccounts([]);
      setStacks([]);
      setLedger([]);
      setReviews([]);
      setFeeSchedule(DEFAULT_FEES);
      setStrategyTags(DEFAULT_STRATEGY_TAGS);
      setLoadedFiles([]);
      setSelectedTradeId(null);
      setInspectingAccountId(null);
      setSelectedAccounts([]);
      setFilters({
        startDate: '',
        endDate: '',
        account: 'ALL',
        instrument: 'ALL',
        session: 'ALL',
        tag: 'ALL',
      });
      setJournalAccountFilter('ALL');
      setJournalAccountQuery('');
      try {
        localStorage.removeItem('aether_workspace_v25');
      } catch {
        // ignore storage errors
      }
      setConfirmClearAll(false);
      notify(
        authUser?.uid
          ? 'All local and cloud workspace data cleared'
          : 'All local workspace data cleared'
      );
    } catch {
      notify('Unable to clear cloud data. Please try again.');
    } finally {
      setClearingData(false);
    }
  };

  const handleSaveReview = (review: JournalReview, isNew: boolean) => {
    setReviews((prev) => {
      const exists = prev.some((r) => r.id === review.id);
      if (exists) {
        return prev.map((r) => (r.id === review.id ? review : r));
      }
      return [review, ...prev];
    });
    if (authUser?.uid) {
      if (isNew) {
        void createReviewDoc(authUser.uid, review);
      } else {
        void updateReviewDoc(authUser.uid, review.id, review);
      }
    }
    notify(
      review.kind === 'weekly'
        ? 'Weekly review saved'
        : 'Daily review saved'
    );
  };

  const handleSaveCalendarNote = (
    kind: 'daily' | 'weekly',
    startDate: string,
    endDate: string,
    text: string
  ) => {
    const existing =
      kind === 'daily'
        ? reviews.find((r) => r.kind === 'daily' && r.startDate === startDate)
        : reviews.find(
            (r) =>
              r.kind === 'weekly' &&
              r.startDate === startDate &&
              r.endDate === endDate
          ) ||
          reviews.find(
            (r) =>
              r.kind === 'weekly' &&
              r.startDate <= endDate &&
              (r.endDate || r.startDate) >= startDate
          );

    const todayIso = new Date().toISOString().slice(0, 10);

    if (existing) {
      const existingBlocks = Array.isArray(existing.blocks)
        ? [...existing.blocks]
        : [];
      const textIdx = existingBlocks.findIndex((b) => b.type === 'text');
      if (textIdx >= 0) {
        existingBlocks[textIdx] = { ...existingBlocks[textIdx], content: text };
      } else {
        existingBlocks.unshift({
          id: `blk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          type: 'text',
          content: text,
        });
      }
      const updated: JournalReview = {
        ...existing,
        blocks: existingBlocks,
        updatedDate: todayIso,
      };
      setReviews((prev) =>
        prev.map((r) => (r.id === updated.id ? updated : r))
      );
      if (authUser?.uid) {
        void updateReviewDoc(authUser.uid, updated.id, updated);
      }
      return;
    }

    if (!text.trim()) return;
    const created: JournalReview = {
      id: `rev_${kind}_${startDate}_${Date.now()}`,
      kind,
      startDate,
      endDate,
      title: '',
      mindset: '',
      grade: '',
      tags: [],
      blocks: [
        {
          id: `blk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          type: 'text',
          content: text,
        },
      ],
      updatedDate: todayIso,
    };
    setReviews((prev) => [created, ...prev]);
    if (authUser?.uid) {
      void createReviewDoc(authUser.uid, created);
    }
  };

  const handleDeleteReview = (reviewId: string) => {
    setReviews((prev) => prev.filter((r) => r.id !== reviewId));
    if (authUser?.uid) {
      void deleteReviewDoc(authUser.uid, reviewId);
    }
    notify('Review deleted');
  };

  const handleSaveAccount = (accData: Omit<PropAccount, 'id'> & { id?: string }) => {
    if (accData.id) {
      const id = accData.id;
      setAccounts((prev) =>
        prev.map((a) => (a.id === id ? { ...a, ...accData, id } : a))
      );
      if (authUser?.uid) {
        const { id: _ignore, ...patch } = accData;
        void updateAccountDoc(authUser.uid, id, patch);
      }
      notify(`Updated account ${accData.name}`);
    } else {
      const newAcc: PropAccount = {
        ...accData,
        id: `acc-${Date.now()}`,
      };
      setAccounts((prev) => [...prev, newAcc]);
      if (authUser?.uid) {
        void createAccountDoc(authUser.uid, newAcc);
      }
      notify(`Added running account ${newAcc.name}`);
    }
    setEditingAccount(null);
  };

  const handleSaveAccountsBatch = (items: Array<Omit<PropAccount, 'id'>>) => {
    if (!items || items.length === 0) return;
    const existingLower = new Set(
      accounts.map((a) => a.name.trim().toLowerCase())
    );
    const baseTs = Date.now();
    const toAdd: PropAccount[] = [];
    let skipped = 0;

    items.forEach((item, idx) => {
      const normalized = item.name.trim().toLowerCase();
      if (!normalized || existingLower.has(normalized)) {
        skipped += 1;
        return;
      }
      existingLower.add(normalized);
      toAdd.push({
        ...item,
        id: `acc-${baseTs}-${idx}`,
      });
    });

    if (toAdd.length > 0) {
      setAccounts((prev) => [...prev, ...toAdd]);
      if (authUser?.uid) {
        toAdd.forEach((acc) => {
          void createAccountDoc(authUser.uid, acc);
        });
      }
    }

    if (toAdd.length > 0 && skipped > 0) {
      notify(
        `Imported ${toAdd.length} account${toAdd.length === 1 ? '' : 's'} (${skipped} duplicate${skipped === 1 ? '' : 's'} skipped)`
      );
    } else if (toAdd.length > 0) {
      notify(
        `Imported ${toAdd.length} ${toAdd[0].platform || 'broker'} account${toAdd.length === 1 ? '' : 's'}`
      );
    } else {
      notify('Selected accounts already exist in your portfolio');
    }

    setEditingAccount(null);
  };

  const handleSyncHyperPropTrades = async (accountNames?: string[]) => {
    const targetNames = (accountNames || [])
      .map((n) => n.trim())
      .filter(Boolean);
    const label = targetNames.length === 1 ? targetNames[0] : 'ALL';
    setSyncingHyperPropAccount(label);
    notify(
      targetNames.length === 1
        ? `Syncing HyperProp trade history for ${targetNames[0]}...`
        : `Syncing HyperProp trade history across ${targetNames.length || 'all'} account${targetNames.length === 1 ? '' : 's'}...`
    );

    try {
      const res = await fetch('/api/hyperprop/trades', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          targetNames.length > 0 ? { accountNames: targetNames } : {}
        ),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(
          data?.error || 'Could not sync HyperProp trade history.'
        );
      }

      const fetched: Trade[] = Array.isArray(data.trades) ? data.trades : [];
      if (fetched.length === 0) {
        notify(
          targetNames.length === 1
            ? `No historical trades returned by HyperProp for ${targetNames[0]}`
            : 'No historical trades returned by HyperProp for the selected accounts'
        );
        return;
      }

      const makeSig = (t: Trade) =>
        `${t.account.trim().toLowerCase()}|${t.date}|${t.entryTime}|${t.instrument}|${t.dir}|${t.qty}|${Number(t.avgEntry).toFixed(2)}|${Number(t.netPnl).toFixed(2)}`;

      const existingIds = new Set(trades.map((t) => t.id));
      const existingSigs = new Set(trades.map(makeSig));
      const priorCountByAccount = new Map<string, number>();
      trades.forEach((t) => {
        const key = t.account.trim().toLowerCase();
        priorCountByAccount.set(key, (priorCountByAccount.get(key) || 0) + 1);
      });

      const newTrades: Trade[] = [];
      let skippedDups = 0;

      for (const tr of fetched) {
        const sig = makeSig(tr);
        if (existingIds.has(tr.id) || existingSigs.has(sig)) {
          skippedDups += 1;
          continue;
        }
        existingIds.add(tr.id);
        existingSigs.add(sig);
        newTrades.push(tr);
      }

      if (newTrades.length > 0) {
        setTrades((prev) => [...newTrades, ...prev]);

        // Reconcile manualBalanceOffset for accounts that had 0 trades before this sync
        // so live equity doesn't double-count newly imported historical trade PnL
        const addedPnlByAccount = new Map<string, number>();
        for (const t of newTrades) {
          const key = t.account.trim().toLowerCase();
          addedPnlByAccount.set(
            key,
            (addedPnlByAccount.get(key) || 0) + Number(t.netPnl || 0)
          );
        }

        const offsetPatches: Array<{ id: string; nextOffset: number }> = [];
        setAccounts((prev) =>
          prev.map((acc) => {
            const key = acc.name.trim().toLowerCase();
            const hadNoTrades = (priorCountByAccount.get(key) || 0) === 0;
            const syncedPnl = addedPnlByAccount.get(key);
            if (
              hadNoTrades &&
              syncedPnl !== undefined &&
              Math.abs(acc.manualBalanceOffset || 0) > 0.005
            ) {
              const adjusted = +(
                (acc.manualBalanceOffset || 0) - syncedPnl
              ).toFixed(2);
              const nextOffset = Math.abs(adjusted) < 0.05 ? 0 : adjusted;
              offsetPatches.push({ id: acc.id, nextOffset });
              return { ...acc, manualBalanceOffset: nextOffset };
            }
            return acc;
          })
        );

        if (authUser?.uid) {
          const uid = authUser.uid;
          void (async () => {
            for (const trd of newTrades) {
              await createTradeDoc(uid, trd, { skipIfExists: true });
            }
            for (const p of offsetPatches) {
              await updateAccountDoc(uid, p.id, {
                manualBalanceOffset: p.nextOffset,
              });
            }
          })();
        }
      }

      if (newTrades.length > 0 && skippedDups > 0) {
        notify(
          `Synced ${newTrades.length} HyperProp trade${newTrades.length === 1 ? '' : 's'} (${skippedDups} duplicate${skippedDups === 1 ? '' : 's'} skipped)`
        );
      } else if (newTrades.length > 0) {
        notify(
          `Synced ${newTrades.length} historical HyperProp trade${newTrades.length === 1 ? '' : 's'}`
        );
      } else {
        notify(
          `All ${skippedDups} HyperProp trade${skippedDups === 1 ? '' : 's'} already synced`
        );
      }
    } catch (err) {
      notify(
        err instanceof Error
          ? err.message
          : 'Failed to sync HyperProp trade history'
      );
    } finally {
      setSyncingHyperPropAccount(null);
    }
  };

  const handleQuickStatusChange = (accId: string, newStatus: AccountStatus) => {
    setAccounts((prev) =>
      prev.map((a) => (a.id === accId ? { ...a, status: newStatus } : a))
    );
    if (authUser?.uid) {
      void updateAccountDoc(authUser.uid, accId, { status: newStatus });
    }
    if (newStatus === 'Passed' || newStatus === 'Breached') {
      notify(
        `Account marked ${newStatus === 'Breached' ? 'Failed / Breached' : newStatus} — moved to Hidden (all trade data preserved)`
      );
    } else {
      notify(`Account status updated to ${newStatus}`);
    }
  };

  const handleQuickPlatformChange = (accId: string, newPlatform: string) => {
    setAccounts((prev) =>
      prev.map((a) => (a.id === accId ? { ...a, platform: newPlatform } : a))
    );
    if (authUser?.uid) {
      void updateAccountDoc(authUser.uid, accId, { platform: newPlatform });
    }
    notify(`Account platform set to ${newPlatform}`);
  };

  const handleDeleteAccount = (accId: string) => {
    const affectedStacks = stacks.filter(
      (s) =>
        s.leaderAccountId === accId ||
        s.followers.some((f) => f.accountId === accId)
    );
    setAccounts((prev) => prev.filter((a) => a.id !== accId));
    setStacks((prev) =>
      prev
        .filter((s) => s.leaderAccountId !== accId)
        .map((s) => ({
          ...s,
          followers: s.followers.filter((f) => f.accountId !== accId),
        }))
    );

    if (authUser?.uid) {
      const uid = authUser.uid;
      void (async () => {
        for (const stk of affectedStacks) {
          if (stk.leaderAccountId === accId) {
            await deleteStackDoc(uid, stk.id);
          } else {
            await updateStackDoc(uid, stk.id, {
              followers: stk.followers.filter((f) => f.accountId !== accId),
            });
          }
        }
        await deleteAccountDoc(uid, accId);
      })();
    }
    notify('Prop account removed');
  };

  const handleClearAccountData = (
    acc: PropAccount,
    options: ClearAccountDataOptions
  ) => {
    const tradeIdsToDelete = options.clearTrades
      ? trades.filter((t) => t.account === acc.name).map((t) => t.id)
      : [];
    const ledgerIdsToDelete = options.clearLedgerEntries
      ? ledger.filter((l) => l.account === acc.name).map((l) => l.id)
      : [];

    if (tradeIdsToDelete.length > 0) {
      const idSet = new Set(tradeIdsToDelete);
      setTrades((prev) => prev.filter((t) => !idSet.has(t.id)));
      if (selectedTradeId && idSet.has(selectedTradeId)) {
        setSelectedTradeId(null);
      }
    }

    if (ledgerIdsToDelete.length > 0) {
      const idSet = new Set(ledgerIdsToDelete);
      setLedger((prev) => prev.filter((l) => !idSet.has(l.id)));
    }

    const accountPatch: Partial<Omit<PropAccount, 'id'>> = {};
    if (options.resetBalanceOffset) {
      accountPatch.manualBalanceOffset = 0;
    }
    if (options.clearLedgerEntries) {
      accountPatch.payoutsTotal = 0;
    }
    if (Object.keys(accountPatch).length > 0) {
      setAccounts((prev) =>
        prev.map((a) => (a.id === acc.id ? { ...a, ...accountPatch } : a))
      );
    }

    if (authUser?.uid) {
      const uid = authUser.uid;
      void (async () => {
        if (tradeIdsToDelete.length > 0) {
          await batchDeleteTradeDocs(uid, tradeIdsToDelete);
        }
        if (ledgerIdsToDelete.length > 0) {
          await batchDeleteLedgerDocs(uid, ledgerIdsToDelete);
        }
        if (Object.keys(accountPatch).length > 0) {
          await updateAccountDoc(uid, acc.id, accountPatch);
        }
      })();
    }

    const parts: string[] = [];
    if (tradeIdsToDelete.length > 0) {
      parts.push(
        `${tradeIdsToDelete.length} ${tradeIdsToDelete.length === 1 ? 'trade' : 'trades'}`
      );
    }
    if (options.resetBalanceOffset) {
      parts.push('balance offset');
    }
    if (options.clearLedgerEntries) {
      parts.push(
        ledgerIdsToDelete.length > 0
          ? `${ledgerIdsToDelete.length} ledger ${ledgerIdsToDelete.length === 1 ? 'entry' : 'entries'} & payouts`
          : 'payout total'
      );
    }
    notify(
      parts.length > 0
        ? `Cleared ${parts.join(', ')} for ${acc.name}`
        : `No data needed clearing for ${acc.name}`
    );
  };

  const handleSaveStack = (
    stackData: Omit<CopyStack, 'id' | 'createdAt'> & { id?: string; createdAt?: string }
  ) => {
    if (stackData.id) {
      const id = stackData.id;
      setStacks((prev) =>
        prev.map((s) =>
          s.id === id ? { ...s, ...stackData, id, createdAt: s.createdAt } : s
        )
      );
      if (authUser?.uid) {
        void updateStackDoc(authUser.uid, id, {
          name: stackData.name,
          description: stackData.description,
          leaderAccountId: stackData.leaderAccountId,
          followers: stackData.followers,
        });
      }
      notify(`Updated copy-trade stack "${stackData.name}"`);
    } else {
      const newStack: CopyStack = {
        name: stackData.name,
        description: stackData.description,
        leaderAccountId: stackData.leaderAccountId,
        followers: stackData.followers,
        id: `stk-${Date.now()}`,
        createdAt: new Date().toISOString().slice(0, 10),
      };
      setStacks((prev) => [...prev, newStack]);
      if (authUser?.uid) {
        void createStackDoc(authUser.uid, newStack);
      }
      notify(`Created copy-trade stack "${newStack.name}"`);
    }
    setEditingStack(null);
  };

  const handleDeleteStack = (stackId: string) => {
    setStacks((prev) => prev.filter((s) => s.id !== stackId));
    if (authUser?.uid) {
      void deleteStackDoc(authUser.uid, stackId);
    }
    notify('Copy-trade stack deleted');
  };

  const toggleStackFollowerActive = (stackId: string, followerAccId: string) => {
    setStacks((prev) =>
      prev.map((s) => {
        if (s.id !== stackId) return s;
        const nextFollowers = s.followers.map((f) =>
          f.accountId === followerAccId ? { ...f, active: !f.active } : f
        );
        if (authUser?.uid) {
          void updateStackDoc(authUser.uid, stackId, { followers: nextFollowers });
        }
        return { ...s, followers: nextFollowers };
      })
    );
  };

  const updateStackFollowerMultiplier = (
    stackId: string,
    followerAccId: string,
    newMult: number
  ) => {
    setStacks((prev) =>
      prev.map((s) => {
        if (s.id !== stackId) return s;
        const nextFollowers = s.followers.map((f) =>
          f.accountId === followerAccId ? { ...f, multiplier: newMult } : f
        );
        if (authUser?.uid) {
          void updateStackDoc(authUser.uid, stackId, { followers: nextFollowers });
        }
        return { ...s, followers: nextFollowers };
      })
    );
  };

  const ledgerSpendTotals = useMemo(() => {
    let totalGrossSpends = 0;
    let totalCashOuts = 0;
    ledger.forEach((item) => {
      const t = (item.type || '').toLowerCase();
      if (
        item.amount > 0 &&
        (t === 'cash out' || t === 'payout' || t === 'profit split')
      ) {
        totalCashOuts += item.amount;
      } else if (item.amount < 0) {
        totalGrossSpends += Math.abs(item.amount);
      }
    });
    return { totalGrossSpends, totalCashOuts };
  }, [ledger]);

  const syncAccountPayoutsFromLedger = (updatedLedger: LedgerEntry[]) => {
    setAccounts((prev) =>
      prev.map((acc) => {
        const payoutSum = updatedLedger
          .filter((item) => {
            const t = (item.type || '').toLowerCase();
            return (
              item.account === acc.name &&
              item.amount > 0 &&
              (t === 'cash out' || t === 'payout' || t === 'profit split')
            );
          })
          .reduce((sum, item) => sum + item.amount, 0);
        if (payoutSum !== acc.payoutsTotal && authUser?.uid) {
          void updateAccountDoc(authUser.uid, acc.id, { payoutsTotal: payoutSum });
        }
        return { ...acc, payoutsTotal: payoutSum };
      })
    );
  };

  const handleSaveLedgerEntry = (
    entryData: Omit<LedgerEntry, 'id'> & { id?: string }
  ) => {
    let updated: LedgerEntry[];
    if (entryData.id) {
      const id = entryData.id;
      updated = ledger.map((item) =>
        item.id === id ? { ...item, ...entryData, id } : item
      );
      if (authUser?.uid) {
        const { id: _ignore, ...patch } = entryData;
        void updateLedgerDoc(authUser.uid, id, patch);
      }
      notify('Cash flow ledger entry updated');
    } else {
      const newEntry: LedgerEntry = {
        ...entryData,
        id: `led-${Date.now()}`,
      };
      updated = [...ledger, newEntry];
      if (authUser?.uid) {
        void createLedgerDoc(authUser.uid, newEntry);
      }
      notify('Cash flow ledger entry added');
    }
    setLedger(updated);
    syncAccountPayoutsFromLedger(updated);
  };

  const handleBatchImportLedger = (entries: Omit<LedgerEntry, 'id'>[]) => {
    if (!entries.length) return;
    const baseTs = Date.now();
    const created: LedgerEntry[] = entries.map((e, idx) => ({
      ...e,
      id: `led-xlsx-${baseTs}-${idx}`,
    }));
    const updated = [...ledger, ...created];
    setLedger(updated);
    syncAccountPayoutsFromLedger(updated);
    if (authUser?.uid) {
      void batchCreateLedgerDocs(authUser.uid, created);
    }
    const spendTotal = created
      .filter((c) => c.amount < 0)
      .reduce((s, c) => s + Math.abs(c.amount), 0);
    const cashOutTotal = created
      .filter((c) => c.amount > 0)
      .reduce((s, c) => s + c.amount, 0);
    const parts: string[] = [];
    if (spendTotal > 0) parts.push(`Spends ${formatCurrency(-spendTotal)}`);
    if (cashOutTotal > 0) parts.push(`Cash Out +${formatCurrency(cashOutTotal)}`);
    notify(
      `Imported ${created.length} ledger rows${parts.length ? ` (${parts.join(' · ')})` : ''}`
    );
  };

  const handleConfirmWithdrawPayout = (payload: WithdrawPayoutPayload) => {
    const ts = Date.now();
    const payoutAmount = +Math.abs(payload.amount).toFixed(2);

    if (payload.mode === 'NEW_OLD' && payload.newAccount) {
      const existingByName = accounts.find(
        (a) => a.name.toLowerCase() === payload.newAccount!.name.toLowerCase()
      );
      const targetAcc: PropAccount = existingByName
        ? {
            ...existingByName,
            payoutsTotal: +(Number(existingByName.payoutsTotal || 0) + payoutAmount).toFixed(2),
            status: payload.markCashOut ? 'Cash Out' : existingByName.status,
          }
        : {
            id: `acc-${ts}`,
            name: payload.newAccount.name,
            firm: payload.newAccount.firm,
            platform: payload.newAccount.platform || 'Tradovate',
            phase: payload.newAccount.phase || 'Sim Funded / PA',
            accountSize: Number(payload.newAccount.accountSize) || 50000,
            startingBalance: 0,
            manualBalanceOffset: 0,
            profitTarget: 0,
            maxDrawdown: 2000,
            drawdownType: 'Trailing EOD',
            dailyLossLimit: 1000,
            status: payload.markCashOut ? 'Cash Out' : 'Passed',
            copyRole: 'Standalone',
            payoutsTotal: payoutAmount,
          };

      const newEntry: LedgerEntry = {
        id: `led-payout-${ts}`,
        date: payload.date,
        account: targetAcc.name,
        platform: targetAcc.platform || payload.newAccount.platform || 'Tradovate',
        type: 'Cash Out',
        amount: payoutAmount,
        note: payload.note || `Cash Out Payout · ${targetAcc.firm}`,
      };

      setAccounts((prev) =>
        existingByName
          ? prev.map((a) => (a.id === targetAcc.id ? targetAcc : a))
          : [...prev, targetAcc]
      );
      setLedger((prev) => [...prev, newEntry]);

      if (authUser?.uid) {
        const uid = authUser.uid;
        void (async () => {
          if (existingByName) {
            await updateAccountDoc(
              uid,
              targetAcc.id,
              payload.markCashOut
                ? { payoutsTotal: targetAcc.payoutsTotal, status: 'Cash Out' }
                : { payoutsTotal: targetAcc.payoutsTotal }
            );
          } else {
            await createAccountDoc(uid, targetAcc);
          }
          await createLedgerDoc(uid, newEntry);
        })();
      }

      setWithdrawModalTarget(undefined);
      notify(
        `${existingByName ? 'Updated' : 'Added old account'} "${targetAcc.name}" · Cash Out +${formatCurrency(payoutAmount)} deducted from spends`
      );
      return;
    }

    // Existing loaded account withdrawal
    const target = accounts.find((a) => a.id === payload.existingAccountId);
    if (!target) {
      notify('Selected account was not found');
      return;
    }

    const newEntry: LedgerEntry = {
      id: `led-payout-${ts}`,
      date: payload.date,
      account: target.name,
      platform: target.platform || 'Tradovate',
      type: 'Cash Out',
      amount: payoutAmount,
      note: payload.note || `Cash Out Payout · ${target.firm}`,
    };

    const updatedLedger = [...ledger, newEntry];
    const nextPayoutTotal = updatedLedger
      .filter((item) => {
        const t = (item.type || '').toLowerCase();
        return (
          item.account === target.name &&
          item.amount > 0 &&
          (t === 'cash out' || t === 'payout' || t === 'profit split')
        );
      })
      .reduce((sum, item) => sum + item.amount, 0);

    setLedger(updatedLedger);
    setAccounts((prev) =>
      prev.map((acc) =>
        acc.id === target.id
          ? {
              ...acc,
              payoutsTotal: +nextPayoutTotal.toFixed(2),
              status: payload.markCashOut ? 'Cash Out' : acc.status,
            }
          : acc
      )
    );

    if (authUser?.uid) {
      const uid = authUser.uid;
      void (async () => {
        await createLedgerDoc(uid, newEntry);
        await updateAccountDoc(
          uid,
          target.id,
          payload.markCashOut
            ? { payoutsTotal: +nextPayoutTotal.toFixed(2), status: 'Cash Out' }
            : { payoutsTotal: +nextPayoutTotal.toFixed(2) }
        );
      })();
    }

    setWithdrawModalTarget(undefined);
    notify(
      `Cash Out +${formatCurrency(payoutAmount)} recorded on ${target.name} & deducted from spends`
    );
  };

  const handleRemoveLedgerEntry = (id: string) => {
    const updated = ledger.filter((item) => item.id !== id);
    setLedger(updated);
    syncAccountPayoutsFromLedger(updated);
    if (authUser?.uid) {
      void deleteLedgerDoc(authUser.uid, id);
    }
    notify('Cash flow entry removed');
  };

  const ensurePropAccountExists = (
    accountName: string,
    firmOverride = 'MyFundedFutures',
    sizeOverride = 50000,
    platformOverride = 'Tradovate'
  ) => {
    const cleanName = (accountName || '').trim();
    if (!cleanName) return;
    if (accounts.some((a) => a.name.toLowerCase() === cleanName.toLowerCase())) {
      return;
    }
    const newAcc: PropAccount = {
      id: `acc-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      name: cleanName,
      firm: firmOverride || 'MyFundedFutures',
      platform: platformOverride || 'Tradovate',
      phase: 'Sim Funded / PA',
      accountSize: Number(sizeOverride) || 50000,
      startingBalance: 0,
      manualBalanceOffset: 0,
      profitTarget: 0,
      maxDrawdown: 2000,
      drawdownType: 'Trailing EOD',
      dailyLossLimit: 1000,
      status: 'Funded',
      copyRole: 'Standalone',
      payoutsTotal: 0,
    };
    setAccounts((prev) =>
      prev.some((a) => a.name.toLowerCase() === cleanName.toLowerCase())
        ? prev
        : [...prev, newAcc]
    );
    if (authUser?.uid) {
      void createAccountDoc(authUser.uid, newAcc);
    }
  };

  const finalizeCsvImport = ({
    fileName,
    parsedRows,
    targetAccountMode,
    selectedAccount,
    newAccountName,
    newAccountFirm,
    newAccountPlatform = 'Tradovate',
    newAccountSize,
    skipExactSameAccountDups = true,
  }: FinalizeCsvOptions) => {
    let resolvedSingleAccount = selectedAccount;
    if (targetAccountMode === 'NEW') {
      resolvedSingleAccount = (
        newAccountName || `PROP-${accounts.length + 1}`
      ).trim();
      ensurePropAccountExists(
        resolvedSingleAccount,
        newAccountFirm,
        newAccountSize,
        newAccountPlatform
      );
    } else if (targetAccountMode === 'EXISTING' && selectedAccount) {
      ensurePropAccountExists(
        selectedAccount,
        'MyFundedFutures',
        50000,
        newAccountPlatform
      );
    }

    const newTrades: Trade[] = [];
    let skippedSameAccountDups = 0;
    const autoCreatedNames = new Set<string>();

    parsedRows.forEach((rowItem, idx) => {
      const targetAcc =
        targetAccountMode === 'CSV'
          ? rowItem.csvAccount || resolvedSingleAccount || 'IMPORTED-ACC'
          : resolvedSingleAccount;

      if (!accounts.some((a) => a.name.toLowerCase() === targetAcc.toLowerCase())) {
        autoCreatedNames.add(targetAcc);
      }

      if (skipExactSameAccountDups) {
        const exactSameAccDup = trades.some(
          (t) =>
            t.account === targetAcc &&
            t.date === rowItem.date &&
            t.entryTime === rowItem.entryTime &&
            t.instrument === rowItem.instrument &&
            t.qty === rowItem.qty
        );
        if (exactSameAccDup) {
          skippedSameAccountDups++;
          return;
        }
      }

      newTrades.push({
        ...rowItem.tradeObj,
        id: `IMP-${Date.now()}-${idx}`,
        account: targetAcc,
      });
    });

    autoCreatedNames.forEach((accName) => {
      ensurePropAccountExists(
        accName,
        newAccountFirm || 'MyFundedFutures',
        newAccountSize || 50000,
        newAccountPlatform || 'Tradovate'
      );
    });

    if (newTrades.length > 0) {
      setTrades((prev) => [...newTrades, ...prev]);
      if (authUser?.uid) {
        const uid = authUser.uid;
        void (async () => {
          for (const trd of newTrades) {
            await createTradeDoc(uid, trd);
          }
        })();
      }
    }

    setLoadedFiles((prev) => [
      {
        id: Date.now(),
        name: fileName,
        timestamp: new Date().toLocaleString(),
        added: newTrades.length,
        duplicates: skippedSameAccountDups,
        account:
          targetAccountMode === 'CSV'
            ? Array.from(new Set(newTrades.map((t) => t.account))).join(', ')
            : resolvedSingleAccount,
      },
      ...prev,
    ]);

    setCsvImportQueue(null);
    const createdSuffix =
      autoCreatedNames.size > 0
        ? ` • Registered ${autoCreatedNames.size} prop account(s)`
        : '';
    notify(
      `Imported ${newTrades.length} trades${
        skippedSameAccountDups > 0
          ? ` (${skippedSameAccountDups} exact duplicates skipped)`
          : ''
      }${createdSuffix}`
    );
  };

  const handleCsvUpload = (
    file: File,
    forcedAccountName: string | null = null,
    platformHint: string | null = null
  ) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (e) => {
      const text = String(e.target?.result || '');
      const effectiveHint =
        platformHint && platformHint !== 'Auto'
          ? platformHint
          : forcedAccountName
            ? accounts.find((a) => a.name === forcedAccountName)?.platform || null
            : null;
      const { parsedRows, crossAccountDupCount, detectedCsvAccounts, detectedPlatform } =
        parseStatementText(text, trades, feeSchedule, forcedAccountName, effectiveHint);

      if (parsedRows.length === 0) {
        notify('No valid trade rows found in statement');
        return;
      }

      const resolvedPlat =
        detectedPlatform && detectedPlatform !== 'Generic CSV' && detectedPlatform !== 'Unknown'
          ? detectedPlatform
          : effectiveHint || 'Tradovate';

      if (forcedAccountName) {
        finalizeCsvImport({
          fileName: file.name,
          parsedRows,
          targetAccountMode: 'EXISTING',
          selectedAccount: forcedAccountName,
          newAccountName: '',
          newAccountFirm: '',
          newAccountPlatform: resolvedPlat,
          newAccountSize: 50000,
          skipExactSameAccountDups: true,
        });
        return;
      }

      const hasMissingAccountColumn = detectedCsvAccounts.length === 0;

      if (
        crossAccountDupCount > 0 ||
        hasMissingAccountColumn ||
        accounts.length === 0
      ) {
        setCsvImportQueue({
          fileName: file.name,
          parsedRows,
          crossAccountDupCount,
          detectedCsvAccounts,
          detectedPlatform: resolvedPlat,
        });
      } else {
        finalizeCsvImport({
          fileName: file.name,
          parsedRows,
          targetAccountMode: 'CSV',
          selectedAccount: detectedCsvAccounts[0],
          newAccountName: '',
          newAccountFirm: 'MyFundedFutures',
          newAccountPlatform: resolvedPlat,
          newAccountSize: 50000,
          skipExactSameAccountDups: true,
        });
      }
    };
    reader.readAsText(file);
  };

  const exportJsonBackup = () => {
    const blob = new Blob(
      [
        JSON.stringify(
          { trades, accounts, stacks, ledger, reviews, feeSchedule, strategyTags },
          null,
          2
        ),
      ],
      { type: 'application/json' }
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `aether-quant-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    notify('Exported full JSON database');
  };

  const importJsonBackup = (file: File) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = JSON.parse(String(e.target?.result || '{}'));
        const nextTrades: Trade[] = Array.isArray(data.trades) ? data.trades : trades;
        const nextAccounts: PropAccount[] = Array.isArray(data.accounts)
          ? data.accounts
          : accounts;
        const nextStacks: CopyStack[] = Array.isArray(data.stacks)
          ? data.stacks
          : stacks;
        const nextLedger: LedgerEntry[] = Array.isArray(data.ledger)
          ? data.ledger
          : ledger;
        const nextReviews: JournalReview[] = Array.isArray(data.reviews)
          ? data.reviews
          : reviews;
        const nextFees: FeeSchedule =
          data.feeSchedule && typeof data.feeSchedule === 'object'
            ? data.feeSchedule
            : feeSchedule;
        const nextTags: string[] = Array.isArray(data.strategyTags)
          ? data.strategyTags
          : strategyTags;

        setTrades(nextTrades);
        setAccounts(nextAccounts);
        setStacks(nextStacks);
        setLedger(nextLedger);
        setReviews(nextReviews);
        setFeeSchedule(nextFees);
        setStrategyTags(nextTags);

        if (authUser?.uid) {
          const uid = authUser.uid;
          void (async () => {
            await updateWorkspaceSettingsDoc(uid, {
              feeSchedule: nextFees,
              strategyTags: nextTags,
            });
            const validAccIds = new Set<string>();
            for (const acc of nextAccounts) {
              const safeAcc = { ...acc, id: sanitizeDocId(acc.id) };
              validAccIds.add(safeAcc.id);
              await createAccountDoc(uid, safeAcc);
            }
            for (const stk of nextStacks) {
              const safeLeader = sanitizeDocId(stk.leaderAccountId);
              if (validAccIds.has(safeLeader)) {
                await createStackDoc(uid, {
                  ...stk,
                  id: sanitizeDocId(stk.id),
                  leaderAccountId: safeLeader,
                });
              }
            }
            for (const trd of nextTrades) {
              await createTradeDoc(uid, { ...trd, id: sanitizeDocId(trd.id) });
            }
            for (const led of nextLedger) {
              await createLedgerDoc(uid, { ...led, id: sanitizeDocId(led.id) });
            }
            for (const rev of nextReviews) {
              if (hasReviewContent(rev)) {
                await createReviewDoc(uid, { ...rev, id: sanitizeDocId(rev.id) });
              }
            }
          })();
        }

        notify('Restored full JSON backup');
      } catch {
        notify('Invalid JSON backup file');
      }
    };
    reader.readAsText(file);
  };

  const exportTradesCsv = () => {
    const headers = [
      'Date',
      'Account',
      'Session',
      'Tags',
      'Instrument',
      'Dir',
      'EntryTime',
      'ExitTime',
      'Qty',
      'AvgEntry',
      'AvgExit',
      'GrossPnL',
      'Fees',
      'NetPnL',
      'R',
      'Rating',
      'Notes',
    ];
    const rows = filteredTrades.map((t) =>
      [
        t.date,
        t.account,
        t.session || '',
        (t.tags || []).join(';'),
        t.instrument,
        t.dir,
        t.entryTime,
        t.exitTime,
        t.qty,
        t.avgEntry,
        t.avgExit,
        t.grossPnl,
        t.fees,
        t.netPnl,
        t.rMultiple,
        t.rating,
        `"${(t.notes || '').replace(/"/g, '""')}"`,
      ].join(',')
    );
    const blob = new Blob([[headers.join(','), ...rows].join('\n')], {
      type: 'text/csv',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `aether-trades-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    notify('Exported filtered trades to CSV');
  };

  const handleSaveNewTrades = (newBatch: Trade[], msg: string) => {
    setTrades((prev) => [...newBatch, ...prev]);
    setShowLogModal(false);
    if (authUser?.uid) {
      const uid = authUser.uid;
      void (async () => {
        for (const trd of newBatch) {
          await createTradeDoc(uid, trd);
        }
      })();
    }
    notify(msg);
  };

  const updateTrade = (updated: Trade) => {
    setTrades((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
    if (authUser?.uid) {
      void updateTradeJournalDoc(authUser.uid, updated.id, updated);
    }
  };

  const deleteTrade = (id: string) => {
    setTrades((prev) => prev.filter((t) => t.id !== id));
    if (selectedTradeId === id) setSelectedTradeId(null);
    if (authUser?.uid) {
      void deleteTradeDoc(authUser.uid, id);
    }
    notify('Trade deleted');
  };

  const sortedTrades = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    const searched = q
      ? filteredTrades.filter(
          (t) =>
            t.instrument.toLowerCase().includes(q) ||
            t.account.toLowerCase().includes(q) ||
            t.dir.toLowerCase().includes(q) ||
            (t.session || '').toLowerCase().includes(q) ||
            (t.tags || []).some((tg) => tg.toLowerCase().includes(q)) ||
            (t.notes || '').toLowerCase().includes(q) ||
            t.date.includes(q)
        )
      : filteredTrades;

    return [...searched].sort((a, b) => {
      const valA = a[sortConfig.key];
      const valB = b[sortConfig.key];
      if (typeof valA === 'number' && typeof valB === 'number') {
        return sortConfig.dir === 'asc' ? valA - valB : valB - valA;
      }
      return sortConfig.dir === 'asc'
        ? String(valA || '').localeCompare(String(valB || ''))
        : String(valB || '').localeCompare(String(valA || ''));
    });
  }, [filteredTrades, searchQuery, sortConfig]);

  const journalAccountCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    trades.forEach((t) => {
      if (t.account) {
        counts[t.account] = (counts[t.account] || 0) + 1;
      }
    });
    return counts;
  }, [trades]);

  const journalTrades = useMemo(() => {
    const accQ = journalAccountQuery.toLowerCase().trim();
    const list = trades.filter((t) => {
      if (journalAccountFilter !== 'ALL' && t.account !== journalAccountFilter) {
        return false;
      }
      if (accQ && !(t.account || '').toLowerCase().includes(accQ)) {
        return false;
      }
      return true;
    });

    return [...list].sort(
      (a, b) =>
        b.date.localeCompare(a.date) || b.entryTime.localeCompare(a.entryTime)
    );
  }, [trades, journalAccountFilter, journalAccountQuery]);

  const journalNetPnl = useMemo(
    () => journalTrades.reduce((sum, t) => sum + (t.netPnl || 0), 0),
    [journalTrades]
  );

  const toggleSort = (key: SortKey) => {
    setSortConfig((prev) =>
      prev.key === key
        ? { key, dir: prev.dir === 'asc' ? 'desc' : 'asc' }
        : { key, dir: 'desc' }
    );
  };

  const periodRows = useMemo<SummaryRow[]>(() => {
    const groups: Record<string, Trade[]> = {};
    filteredTrades.forEach((t) => {
      let key = t.date;
      if (periodGroup === 'Weekly') {
        const d = new Date(t.date + 'T00:00:00');
        const day = d.getDay();
        const diff = d.getDate() - day + (day === 0 ? -6 : 1);
        const mon = new Date(d.setDate(diff));
        key = `Wk of ${mon.toISOString().slice(0, 10)}`;
      } else if (periodGroup === 'Monthly') {
        key = t.date.slice(0, 7);
      } else if (periodGroup === 'Yearly') {
        key = t.date.slice(0, 4);
      }
      if (!groups[key]) groups[key] = [];
      groups[key].push(t);
    });
    return Object.entries(groups)
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([period, list]) => ({ label: period, ...summarizeGroup(list) }));
  }, [filteredTrades, periodGroup]);

  const breakdownData = useMemo(() => {
    const byHour: Record<string, Trade[]> = {};
    for (let h = 0; h < 24; h++) byHour[`${String(h).padStart(2, '0')}:00`] = [];
    filteredTrades.forEach((t) => {
      const h = t.entryTime.slice(0, 2) + ':00';
      if (byHour[h]) byHour[h].push(t);
    });

    const days = [
      'Sunday',
      'Monday',
      'Tuesday',
      'Wednesday',
      'Thursday',
      'Friday',
      'Saturday',
    ];
    const byWeekday: Record<string, Trade[]> = {
      Monday: [],
      Tuesday: [],
      Wednesday: [],
      Thursday: [],
      Friday: [],
    };
    filteredTrades.forEach((t) => {
      const dName = days[new Date(t.date + 'T00:00:00').getDay()];
      if (byWeekday[dName]) byWeekday[dName].push(t);
    });

    const byHold: Record<string, Trade[]> = {
      '< 1m': [],
      '1m – 5m': [],
      '5m – 15m': [],
      '15m – 60m': [],
      '> 1h': [],
    };
    filteredTrades.forEach((t) => {
      const s = t.holdSeconds || 0;
      if (s < 60) byHold['< 1m'].push(t);
      else if (s < 300) byHold['1m – 5m'].push(t);
      else if (s < 900) byHold['5m – 15m'].push(t);
      else if (s < 3600) byHold['15m – 60m'].push(t);
      else byHold['> 1h'].push(t);
    });

    const bySize: Record<string, Trade[]> = {};
    filteredTrades.forEach((t) => {
      const k = `${t.qty}x`;
      if (!bySize[k]) bySize[k] = [];
      bySize[k].push(t);
    });

    const byDir: Record<string, Trade[]> = { LONG: [], SHORT: [] };
    filteredTrades.forEach((t) => {
      if (byDir[t.dir]) byDir[t.dir].push(t);
    });

    const byInst: Record<string, Trade[]> = {};
    filteredTrades.forEach((t) => {
      if (!byInst[t.instrument]) byInst[t.instrument] = [];
      byInst[t.instrument].push(t);
    });

    const bySession: Record<string, Trade[]> = {};
    TRADING_SESSIONS.forEach((s) => {
      bySession[s] = [];
    });
    filteredTrades.forEach((t) => {
      const s = t.session || 'NY AM';
      if (!bySession[s]) bySession[s] = [];
      bySession[s].push(t);
    });

    const byTag: Record<string, Trade[]> = {};
    strategyTags.forEach((tg) => {
      byTag[`#${tg}`] = [];
    });
    filteredTrades.forEach((t) => {
      const tList = Array.isArray(t.tags) ? t.tags : [];
      if (tList.length === 0) {
        if (!byTag['Untagged']) byTag['Untagged'] = [];
        byTag['Untagged'].push(t);
      } else {
        tList.forEach((tg) => {
          const key = `#${tg}`;
          if (!byTag[key]) byTag[key] = [];
          byTag[key].push(t);
        });
      }
    });

    const ruleMatrix = DISCIPLINE_RULES.map((rule) => {
      const yesTrades = filteredTrades.filter((t) => t.rules?.[rule.id] === 'Yes');
      const noTrades = filteredTrades.filter((t) => t.rules?.[rule.id] === 'No');
      return {
        rule,
        yesStats: summarizeGroup(yesTrades),
        noStats: summarizeGroup(noTrades),
      };
    });

    const toRows = (obj: Record<string, Trade[]>): SummaryRow[] =>
      Object.entries(obj)
        .filter(([, list]) => list.length > 0)
        .map(([label, list]) => ({ label, ...summarizeGroup(list) }));

    return {
      hourRows: toRows(byHour),
      weekdayRows: toRows(byWeekday),
      holdRows: toRows(byHold),
      sizeRows: toRows(bySize),
      dirRows: toRows(byDir),
      instRows: toRows(byInst),
      sessionRows: toRows(bySession),
      tagRows: toRows(byTag),
      ruleMatrix,
    };
  }, [filteredTrades, strategyTags]);

  const selectedTrade = useMemo(
    () => trades.find((t) => t.id === selectedTradeId) || null,
    [trades, selectedTradeId]
  );

  const inspectingAccount = useMemo(
    () =>
      inspectingAccountId
        ? accounts.find((a) => a.id === inspectingAccountId) || null
        : null,
    [accounts, inspectingAccountId]
  );

  if (authLoading && !localGuestMode) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[var(--bg-canvas)] text-[var(--text-base)] gap-3">
        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-400 via-violet-500 to-indigo-600 flex items-center justify-center text-white shadow-sm">
          <BarChart3 className="w-5 h-5" />
        </div>
        <p className="text-xs font-mono text-slate-400 tracking-wide">
          Loading Aether Quant...
        </p>
      </div>
    );
  }

  if (!authUser && !localGuestMode) {
    return (
      <>
        {toastMsg && (
          <div className="fixed bottom-5 right-5 z-50 bg-[var(--bg-card)] border border-teal-500/40 text-slate-100 px-4 py-2.5 rounded-xl shadow-2xl font-mono text-xs flex items-center gap-2">
            <span className="w-1.5 h-1.5 rounded-full bg-teal-400" />
            <span>{toastMsg}</span>
          </div>
        )}
        <WelcomeAuthPage
          initialMode={welcomeInitialMode}
          signingIn={signingIn}
          authError={authError}
          onClearAuthError={() => setAuthError(null)}
          onGoogleSignIn={handleGoogleSignIn}
          onEmailLogin={handleEmailLogin}
          onEmailSignUp={handleEmailSignUp}
          onResetPassword={handlePasswordReset}
          onContinueLocal={() => setLocalGuestMode(true)}
          localSummary={{
            tradesCount: trades.length,
            accountsCount: accounts.length,
          }}
          currentTheme={uiPrefs.theme}
          themeOptions={THEME_OPTIONS}
          onSelectTheme={(theme) => setUiPrefs((prev) => ({ ...prev, theme }))}
        />
      </>
    );
  }

  return (
    <div className="min-h-screen flex bg-[var(--bg-canvas)] text-[var(--text-base)]">
      {/* Toast Notification */}
      {toastMsg && (
        <div className="fixed bottom-5 right-5 z-50 bg-[var(--bg-card)] border border-teal-500/40 text-slate-100 px-4 py-2.5 rounded-xl shadow-2xl font-mono text-xs flex items-center gap-2">
          <span className="w-1.5 h-1.5 rounded-full bg-teal-400" />
          <span>{toastMsg}</span>
        </div>
      )}

      {/* Compact Left Icon Rail Sidebar (Desktop) */}
      <aside className="hidden md:flex flex-col items-center justify-between w-14 shrink-0 sticky top-0 h-screen bg-[var(--bg-sidebar)] border-r border-[var(--border-card)] py-2.5 z-40">
        <div className="flex flex-col items-center gap-4 w-full">
          {/* Brand Emblem */}
          <button
            type="button"
            onClick={() => setActiveTab('Dashboard')}
            title="Aether Quant — Dashboard"
            className="w-8 h-8 rounded-lg bg-gradient-to-br from-indigo-400 via-violet-500 to-indigo-600 flex items-center justify-center text-white font-bold text-xs shadow-sm hover:opacity-90 transition"
          >
            <BarChart3 className="w-4 h-4" />
          </button>

          {/* Primary Navigation Icons */}
          <nav
            aria-label="Primary Navigation"
            className="flex flex-col items-center gap-1 w-full px-2"
          >
            {TABS.filter((tab) => tab !== 'Settings').map((tab) => {
              const Icon = NAV_ICON_MAP[tab];
              const isActive = activeTab === tab;
              return (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setActiveTab(tab)}
                  title={tab}
                  aria-label={tab}
                  className={`group relative w-9 h-9 rounded-lg flex items-center justify-center transition ${
                    isActive
                      ? 'bg-[var(--bg-elevated)] text-slate-100 border border-[var(--border-card-hover)]'
                      : 'text-slate-500 hover:text-slate-200 hover:bg-[var(--bg-elevated)]/60 border border-transparent'
                  }`}
                >
                  <Icon className="w-[17px] h-[17px]" />
                  <span className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-150 absolute left-full ml-2.5 px-2.5 py-1 rounded-md bg-[var(--bg-elevated)] border border-[var(--border-card-hover)] text-[11px] font-medium text-slate-100 whitespace-nowrap z-50 shadow-lg">
                    {tab}
                  </span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bottom Rail Actions */}
        <div className="flex flex-col items-center gap-1.5 w-full px-2">
          <button
            type="button"
            onClick={() => setShowLogModal(true)}
            title="Log Trade"
            aria-label="Log Trade"
            className="group relative w-9 h-9 rounded-lg flex items-center justify-center text-slate-400 hover:text-teal-400 hover:bg-[var(--bg-elevated)]/60 transition"
          >
            <Plus className="w-[17px] h-[17px]" />
            <span className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-150 absolute left-full ml-2.5 px-2.5 py-1 rounded-md bg-[var(--bg-elevated)] border border-[var(--border-card-hover)] text-[11px] font-medium text-slate-100 whitespace-nowrap z-50 shadow-lg">
              Log Trade
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('Settings')}
            title="Settings"
            aria-label="Settings"
            className={`group relative w-9 h-9 rounded-lg flex items-center justify-center transition ${
              activeTab === 'Settings'
                ? 'bg-[var(--bg-elevated)] text-slate-100 border border-[var(--border-card-hover)]'
                : 'text-slate-500 hover:text-slate-200 hover:bg-[var(--bg-elevated)]/60 border border-transparent'
            }`}
          >
            <Settings className="w-[17px] h-[17px]" />
            <span className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-150 absolute left-full ml-2.5 px-2.5 py-1 rounded-md bg-[var(--bg-elevated)] border border-[var(--border-card-hover)] text-[11px] font-medium text-slate-100 whitespace-nowrap z-50 shadow-lg">
              Settings
            </span>
          </button>
        </div>
      </aside>

      {/* Right Column: Slim Top Header + Main Content Viewport */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-12 bg-[var(--bg-header)] backdrop-blur-md border-b border-[var(--border-card)] px-4 md:px-6 flex items-center justify-between gap-4">
          {/* Left Breadcrumb */}
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setActiveTab('Dashboard')}
              className="md:hidden w-7 h-7 rounded-md bg-gradient-to-br from-indigo-400 via-violet-500 to-indigo-600 flex items-center justify-center text-white shrink-0"
              aria-label="Dashboard"
            >
              <BarChart3 className="w-3.5 h-3.5" />
            </button>
            <span className="text-slate-600 text-sm select-none">/</span>
            <span className="text-sm font-semibold text-slate-100 whitespace-nowrap truncate">
              {activeTab}
            </span>
          </div>

          {/* Right Actions: Log Trade + User Profile / Google Sign In */}
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setShowLogModal(true)}
              className="px-3 py-1.5 rounded-lg bg-[var(--bg-elevated)] hover:bg-slate-800 border border-[var(--border-card)] hover:border-[var(--border-card-hover)] text-slate-100 font-medium text-xs flex items-center gap-1.5 transition whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5 text-teal-400" />
              <span>Log Trade</span>
            </button>

            {authUser ? (
              <div className="flex items-center gap-2 pl-1.5 pr-1.5 py-1 rounded-lg bg-[var(--bg-card)] border border-[var(--border-card)]">
                {authUser.photoURL ? (
                  <img
                    src={authUser.photoURL}
                    alt={authUser.displayName || 'Profile'}
                    referrerPolicy="no-referrer"
                    className="w-6 h-6 rounded-full border border-[var(--border-card-hover)] object-cover"
                  />
                ) : (
                  <span className="w-6 h-6 rounded-full bg-indigo-500/20 text-indigo-300 flex items-center justify-center font-semibold text-[11px]">
                    {(authUser.displayName || authUser.email || 'T')[0].toUpperCase()}
                  </span>
                )}
                <span className="hidden lg:inline text-xs text-slate-300 font-medium truncate max-w-[120px]">
                  {authUser.displayName || authUser.email}
                </span>
                <button
                  type="button"
                  onClick={handleSignOut}
                  title="Sign out"
                  aria-label="Sign out"
                  className="p-1 rounded text-slate-400 hover:text-rose-400 hover:bg-[var(--bg-elevated)] transition"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setWelcomeInitialMode('login');
                    setAuthError(null);
                    setLocalGuestMode(false);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-[var(--bg-elevated)] hover:border-[var(--border-card-hover)] border border-[var(--border-card)] text-slate-200 hover:text-slate-100 font-medium text-xs transition whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Log In
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setWelcomeInitialMode('signup');
                    setAuthError(null);
                    setLocalGuestMode(false);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-teal-500 hover:bg-teal-400 cta-solid-ink font-semibold text-xs transition whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Sign Up
                </button>
              </div>
            )}
          </div>
        </header>

        {/* Mobile Navigation Strip */}
        <nav className="md:hidden flex flex-wrap items-center gap-1 px-3 py-2 border-b border-[var(--border-card)] bg-[var(--bg-sidebar)]">
          {TABS.map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setActiveTab(tab)}
              className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap transition ${
                activeTab === tab
                  ? 'bg-[var(--bg-elevated)] text-slate-100 border border-[var(--border-card-hover)]'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {tab}
            </button>
          ))}
        </nav>

        {/* Main Workspace Area */}
        <main className="flex-1 max-w-[1600px] w-full mx-auto px-4 md:px-6 py-5">
          <TabErrorBoundary tabKey={activeTab}>
            {/* TAB 1: DASHBOARD */}
            {activeTab === 'Dashboard' && (
              <DashboardWorkspace
                trades={trades}
                filteredTrades={filteredTrades}
                accounts={accounts}
                reviews={reviews}
                metrics={metrics}
                filters={filters}
                setFilters={setFilters}
                uniqueAccounts={uniqueAccounts}
                selectedAccounts={selectedAccounts}
                onChangeSelectedAccounts={handleChangeSelectedAccounts}
                accountViewPrefs={accountViewPrefs}
                showHiddenAccounts={showHiddenInDropdown}
                onToggleShowHiddenAccounts={() =>
                  setShowHiddenInDropdown((v) => !v)
                }
                showEndedAccounts={showEndedInDropdown}
                onToggleShowEndedAccounts={() =>
                  setShowEndedInDropdown((v) => !v)
                }
                hiddenAccountCount={hiddenAccountCount}
                hiddenAccountNameSet={hiddenAccountNameSet}
                uniqueInstruments={uniqueInstruments}
                strategyTags={strategyTags}
                activeExtraFilterCount={activeExtraFilterCount}
                hasAnyActiveFilter={hasAnyActiveFilter}
                onClearFilters={handleClearFilters}
                chartMode={chartMode}
                setChartMode={setChartMode}
                compactTables={uiPrefs.compactTables}
                layoutConfig={uiPrefs.dashboardLayout}
                tagRows={breakdownData.tagRows}
                sessionRows={breakdownData.sessionRows}
                onSelectTrade={(tradeId) => setSelectedTradeId(tradeId)}
                onSelectCalendarDay={(dateKey) => {
                  setFilters((prev) => ({
                    ...prev,
                    startDate: dateKey,
                    endDate: dateKey,
                  }));
                  setActiveTab('Trades');
                }}
                onSaveCalendarNote={handleSaveCalendarNote}
                onNotify={notify}
                onExportCsv={exportTradesCsv}
                onOpenJournal={() => setActiveTab('Journal')}
                onOpenPropFirms={() => setActiveTab('Trading Accounts')}
                onInspectAccount={(accountId) => setInspectingAccountId(accountId)}
                onOpenLogTrade={() => setShowLogModal(true)}
              />
            )}

          {/* TAB 2: TRADES DATA GRID */}
          {activeTab === 'Trades' && (
            <div className="glass-card rounded-2xl p-5">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 mb-4 border-b border-slate-800">
                <div>
                  <h2 className="text-base font-bold text-slate-100">
                    Master Execution Log ({sortedTrades.length})
                  </h2>
                  <p className="text-xs text-slate-400">
                    Click any execution row to inspect discipline rules, strategy
                    tags, and chart screenshots.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
                  {hasAnyActiveFilter && (
                    <button
                      type="button"
                      onClick={handleClearFilters}
                      className="px-2.5 py-1.5 rounded-lg bg-sky-500/10 hover:bg-sky-500/20 border border-sky-500/30 text-sky-300 transition"
                    >
                      Clear Dashboard Filter
                    </button>
                  )}
                  <input
                    type="text"
                    placeholder="Search symbol, account, tag, note..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-slate-100 w-60 focus:outline-none focus:border-sky-500"
                  />
                  <button
                    type="button"
                    onClick={exportTradesCsv}
                    className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-sky-300"
                  >
                    Export CSV
                  </button>
                </div>
              </div>

              {sortedTrades.length === 0 ? (
                <div className="p-10 rounded-xl border border-dashed border-slate-800 text-center font-mono text-xs text-slate-500">
                  No executions match your current view. Click{' '}
                  <strong className="text-sky-400">+ Log Trade</strong> or import
                  a statement in Settings.
                </div>
              ) : (
                <div className="w-full overflow-hidden">
                  <table className="w-full table-fixed text-left font-mono text-[11px] tabular-nums">
                    <colgroup>
                      <col className="w-[6%]" />
                      <col className="w-[14%]" />
                      <col className="w-[14%]" />
                      <col className="w-[7%]" />
                      <col className="w-[6%]" />
                      <col className="w-[5%]" />
                      <col className="w-[13%]" />
                      <col className="w-[11%]" />
                      <col className="w-[9%]" />
                      <col className="w-[10%]" />
                      <col className="w-[5%]" />
                    </colgroup>
                    <thead>
                      <tr className="text-slate-400 border-b border-slate-800 bg-slate-950/60">
                        <th className="py-2.5 px-1.5 truncate">Result</th>
                        <th
                          onClick={() => toggleSort('date')}
                          className="py-2.5 px-1.5 cursor-pointer hover:text-sky-300 truncate"
                        >
                          Date / Hold
                        </th>
                        <th
                          onClick={() => toggleSort('account')}
                          className="py-2.5 px-1.5 cursor-pointer hover:text-sky-300 truncate"
                        >
                          Account / Sess
                        </th>
                        <th
                          onClick={() => toggleSort('instrument')}
                          className="py-2.5 px-1.5 cursor-pointer hover:text-sky-300 truncate"
                        >
                          Symbol
                        </th>
                        <th className="py-2.5 px-1.5 truncate">Side</th>
                        <th
                          onClick={() => toggleSort('qty')}
                          className="py-2.5 px-1 text-right cursor-pointer hover:text-sky-300 truncate"
                        >
                          Qty
                        </th>
                        <th className="py-2.5 px-1.5 truncate">Avg In → Out</th>
                        <th className="py-2.5 px-1.5 text-right truncate">Gross / Fees</th>
                        <th
                          onClick={() => toggleSort('netPnl')}
                          className="py-2.5 px-1.5 text-right cursor-pointer hover:text-sky-300 truncate"
                        >
                          Net PnL
                        </th>
                        <th className="py-2.5 px-1.5 truncate">Tags</th>
                        <th className="py-2.5 px-1 text-right truncate">Rate</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/50">
                      {sortedTrades.map((t) => {
                        const status =
                          t.netPnl > 2 ? 'WIN' : t.netPnl < -2 ? 'LOSS' : 'BE';
                        const statusCls =
                          status === 'WIN'
                            ? 'text-emerald-400'
                            : status === 'LOSS'
                              ? 'text-rose-400'
                              : 'text-amber-400';
                        const rowPy = uiPrefs.compactTables ? 'py-1.5' : 'py-2';
                        return (
                          <tr
                            key={t.id}
                            onClick={() => setSelectedTradeId(t.id)}
                            className="hover:bg-slate-900/70 cursor-pointer transition"
                          >
                            <td className={`${rowPy} px-1.5 font-bold ${statusCls}`}>
                              {status}
                            </td>
                            <td className={`${rowPy} px-1.5 truncate`}>
                              <div className="text-slate-200 truncate">{t.date}</div>
                              <div className="text-[10px] text-slate-500 truncate">
                                {t.entryTime.slice(0, 5)}–{t.exitTime.slice(0, 5)} · {formatDuration(t.holdSeconds)}
                              </div>
                            </td>
                            <td className={`${rowPy} px-1.5 truncate`} title={`${t.account} (${t.session || 'NY AM'})`}>
                              <div className="text-slate-200 font-semibold truncate">
                                {t.account}
                              </div>
                              <div className="text-[10px] text-sky-300 truncate">
                                {t.session || 'NY AM'}
                              </div>
                            </td>
                            <td className={`${rowPy} px-1.5 font-bold text-slate-100 truncate`}>
                              {t.instrument}
                            </td>
                            <td
                              className={`${rowPy} px-1.5 font-bold ${
                                t.dir === 'LONG'
                                  ? 'text-emerald-400'
                                  : 'text-rose-400'
                              }`}
                            >
                              {t.dir}
                            </td>
                            <td className={`${rowPy} px-1 text-right text-slate-200`}>
                              {t.qty}
                            </td>
                            <td
                              className={`${rowPy} px-1.5 text-slate-400 truncate`}
                              title={`Entry: ${t.avgEntry || '—'} / Exit: ${t.avgExit || '—'}`}
                            >
                              {t.avgEntry || '—'} → {t.avgExit || '—'}
                            </td>
                            <td className={`${rowPy} px-1.5 text-right truncate`}>
                              <div
                                className={
                                  t.grossPnl >= 0
                                    ? 'text-emerald-400'
                                    : 'text-rose-400'
                                }
                              >
                                {formatCurrency(t.grossPnl)}
                              </div>
                              <div className="text-[10px] text-slate-500">
                                -${(t.fees || 0).toFixed(2)}
                              </div>
                            </td>
                            <td
                              className={`${rowPy} px-1.5 text-right font-bold truncate ${
                                t.netPnl >= 0
                                  ? 'text-emerald-400'
                                  : 'text-rose-400'
                              }`}
                            >
                              {formatCurrency(t.netPnl)}
                            </td>
                            <td
                              className={`${rowPy} px-1.5 text-purple-300 text-[10px] truncate`}
                              title={(t.tags || []).map((tg) => `#${tg}`).join(' ')}
                            >
                              {(t.tags || []).length > 0
                                ? (t.tags || []).map((tg) => `#${tg}`).join(' ')
                                : '—'}
                            </td>
                            <td className={`${rowPy} px-1 text-right text-amber-400 truncate`}>
                              {t.rating ? `${t.rating}★` : '—'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: JOURNAL (TRADE BOARD + DAILY REVIEW + WEEKLY REVIEW) */}
          {activeTab === 'Journal' && (
            <div className="space-y-4">
              {/* Journal Sub-Tab Navigation */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 pb-3">
                <div className="flex flex-wrap items-center bg-slate-950 p-1 rounded-xl border border-slate-800 font-mono text-xs gap-1">
                  <button
                    type="button"
                    onClick={() => setJournalSubTab('board')}
                    className={`px-3.5 py-1.5 rounded-lg transition ${
                      journalSubTab === 'board'
                        ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40 font-semibold'
                        : 'text-slate-400 hover:text-slate-200 border border-transparent'
                    }`}
                  >
                    Trade Board ({journalTrades.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setJournalSubTab('daily')}
                    className={`px-3.5 py-1.5 rounded-lg transition ${
                      journalSubTab === 'daily'
                        ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40 font-semibold'
                        : 'text-slate-400 hover:text-slate-200 border border-transparent'
                    }`}
                  >
                    Daily Review (
                    {
                      reviews.filter(
                        (r) => r.kind === 'daily' && hasReviewContent(r)
                      ).length
                    }
                    )
                  </button>
                  <button
                    type="button"
                    onClick={() => setJournalSubTab('weekly')}
                    className={`px-3.5 py-1.5 rounded-lg transition ${
                      journalSubTab === 'weekly'
                        ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40 font-semibold'
                        : 'text-slate-400 hover:text-slate-200 border border-transparent'
                    }`}
                  >
                    Weekly Review (
                    {
                      reviews.filter(
                        (r) => r.kind === 'weekly' && hasReviewContent(r)
                      ).length
                    }
                    )
                  </button>
                </div>

                {journalSubTab === 'board' && (
                  /* Automatic Account Number Filter */
                  <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
                    <select
                      aria-label="Filter journal by account number"
                      value={journalAccountFilter}
                      onChange={(e) => setJournalAccountFilter(e.target.value)}
                      className="bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100 focus:outline-none focus:border-sky-500 max-w-[230px]"
                    >
                      <option value="ALL">
                        All Account Numbers ({trades.length})
                      </option>
                      {uniqueAccounts.map((accName) => (
                        <option key={accName} value={accName}>
                          {accName} ({journalAccountCounts[accName] || 0})
                        </option>
                      ))}
                    </select>

                    <input
                      type="text"
                      aria-label="Search by account number"
                      placeholder="Account # search..."
                      value={journalAccountQuery}
                      onChange={(e) => setJournalAccountQuery(e.target.value)}
                      className="bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-slate-100 w-44 focus:outline-none focus:border-sky-500"
                    />

                    {(journalAccountFilter !== 'ALL' ||
                      journalAccountQuery.trim() !== '') && (
                      <button
                        type="button"
                        onClick={() => {
                          setJournalAccountFilter('ALL');
                          setJournalAccountQuery('');
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-sky-300 transition whitespace-nowrap"
                      >
                        Reset
                      </button>
                    )}
                  </div>
                )}
              </div>

              {journalSubTab === 'board' && (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="text-base font-bold text-slate-100">
                        Visual Execution Board ({journalTrades.length} Cards)
                      </h2>
                      <p className="text-xs text-slate-400">
                        6-column horizontal matrix displaying setups, chart snapshots,
                        strategy tags, and notes.
                        {journalTrades.length > 0 && (
                          <span className="ml-2 font-mono tabular-nums">
                            · Net PnL{' '}
                            <span
                              className={
                                journalNetPnl >= 0
                                  ? 'text-emerald-400 font-semibold'
                                  : 'text-rose-400 font-semibold'
                              }
                            >
                              {formatCurrency(journalNetPnl)}
                            </span>
                          </span>
                        )}
                      </p>
                    </div>
                  </div>

                  {journalTrades.length === 0 ? (
                    <div className="glass-card rounded-2xl p-10 text-center font-mono text-xs text-slate-500">
                      {journalAccountFilter !== 'ALL' ||
                      journalAccountQuery.trim() !== ''
                        ? 'No journal cards match this account number. Clear the filter or select another account.'
                        : 'No journal cards yet. Log or import trades to populate the 6-column visual board.'}
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3.5">
                      {journalTrades.map((t) => (
                        <div
                          key={t.id}
                          onClick={() => setSelectedTradeId(t.id)}
                          className="glass-card glass-card-hover rounded-xl p-3 flex flex-col justify-between cursor-pointer transition"
                        >
                          <div>
                            <div className="flex items-center justify-between gap-1 mb-1.5 font-mono text-[11px]">
                              <span className="font-bold text-slate-100">
                                {t.instrument}
                              </span>
                              <span
                                className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${
                                  t.dir === 'LONG'
                                    ? 'bg-emerald-500/20 text-emerald-300'
                                    : 'bg-rose-500/20 text-rose-300'
                                }`}
                              >
                                {t.dir}
                              </span>
                            </div>

                            <div
                              className={`font-mono text-sm font-bold mb-2 tabular-nums ${
                                t.netPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
                              }`}
                            >
                              {formatCurrency(t.netPnl)}
                            </div>

                            {t.screenshots && t.screenshots.length > 0 ? (
                              <img
                                src={t.screenshots[0]}
                                alt="Chart"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setLightboxImg(t.screenshots[0]);
                                }}
                                className="w-full h-24 object-cover rounded-lg border border-slate-800 mb-2 hover:opacity-90"
                              />
                            ) : (
                              <div className="w-full h-20 rounded-lg bg-slate-950/80 border border-dashed border-slate-800 flex items-center justify-center font-mono text-[10px] text-slate-600 mb-2">
                                + Paste Chart
                              </div>
                            )}

                            <div className="flex items-center justify-between font-mono text-[10px] text-slate-400 mb-2">
                              <span>
                                {t.qty}x • {formatDuration(t.holdSeconds)}
                              </span>
                              <span className="text-sky-300">
                                {t.session || 'NY AM'}
                              </span>
                            </div>

                            <p className="text-[11px] text-slate-300 line-clamp-3 mb-2">
                              {t.notes || 'No notes recorded.'}
                            </p>
                          </div>

                          <div>
                            {(t.tags || []).length > 0 && (
                              <div className="flex flex-wrap gap-1 mb-2">
                                {t.tags.slice(0, 2).map((tg) => (
                                  <span
                                    key={tg}
                                    className="px-1.5 py-0.5 rounded bg-purple-500/15 text-purple-300 border border-purple-500/30 font-mono text-[9px]"
                                  >
                                    #{tg}
                                  </span>
                                ))}
                              </div>
                            )}
                            <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between gap-1 font-mono text-[10px] text-slate-500">
                              <span
                                className="truncate max-w-[110px] text-slate-300 font-semibold"
                                title={t.account}
                              >
                                {t.account}
                              </span>
                              <span className="shrink-0">{t.date}</span>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}

              {journalSubTab === 'daily' && (
                <ReviewWorkspace
                  key="daily"
                  kind="daily"
                  reviews={reviews}
                  trades={trades}
                  strategyTags={strategyTags}
                  onSaveReview={handleSaveReview}
                  onDeleteReview={handleDeleteReview}
                  onInspectTrade={(tradeId) => setSelectedTradeId(tradeId)}
                  onZoomImage={(src) => setLightboxImg(src)}
                  onNotify={notify}
                />
              )}

              {journalSubTab === 'weekly' && (
                <ReviewWorkspace
                  key="weekly"
                  kind="weekly"
                  reviews={reviews}
                  trades={trades}
                  strategyTags={strategyTags}
                  onSaveReview={handleSaveReview}
                  onDeleteReview={handleDeleteReview}
                  onInspectTrade={(tradeId) => setSelectedTradeId(tradeId)}
                  onZoomImage={(src) => setLightboxImg(src)}
                  onNotify={notify}
                />
              )}
            </div>
          )}

          {/* TAB: BREAKDOWNS (Metrics -> Periods -> Breakdowns) */}
          {activeTab === 'Breakdowns' && (
            <div className="space-y-4">
              {/* TOP CONTROL BAR: Account Switcher */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2.5">
                  <AccountSelectorDropdown
                    accounts={accounts}
                    uniqueAccounts={uniqueAccounts}
                    selectedAccounts={selectedAccounts}
                    onChangeSelectedAccounts={handleChangeSelectedAccounts}
                    accountViewPrefs={accountViewPrefs}
                    showHiddenAccounts={showHiddenInDropdown}
                    onToggleShowHiddenAccounts={() =>
                      setShowHiddenInDropdown((v) => !v)
                    }
                    showEndedAccounts={showEndedInDropdown}
                    onToggleShowEndedAccounts={() =>
                      setShowEndedInDropdown((v) => !v)
                    }
                    onOpenTradingAccounts={() => setActiveTab('Trading Accounts')}
                    ariaLabel="Filter Breakdowns by Account"
                  />

                  {hasAnyActiveFilter && (
                    <button
                      type="button"
                      onClick={handleClearFilters}
                      className="text-xs text-slate-400 hover:text-teal-400 transition whitespace-nowrap"
                    >
                      Reset
                    </button>
                  )}
                </div>

                <div className="text-xs font-mono tabular-nums text-slate-400">
                  {filteredTrades.length}{' '}
                  {filteredTrades.length === 1 ? 'trade' : 'trades'}
                </div>
              </div>

              {/* 0. JARVIS AI SUMMARY + FLOATING CORNER-TO-CENTER ASSISTANT */}
              <JarvisBreakdownAssistant
                accountLabel={
                  selectedAccounts.length === 0
                    ? 'All Accounts'
                    : selectedAccounts.length === 1
                      ? selectedAccounts[0]
                      : `${selectedAccounts.length} Accounts`
                }
                metrics={metrics}
                periodGroup={periodGroup}
                periodRows={periodRows}
                breakdownData={breakdownData}
                totalTrades={filteredTrades.length}
              />

              {/* 1. METRICS */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="glass-card rounded-xl p-5">
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <h3 className="text-sm font-semibold text-slate-100">
                      Performance &amp; Edge Telemetry
                    </h3>
                    <span className="text-[10px] font-medium uppercase tracking-[0.12em] text-slate-500">
                      Execution &amp; Edge
                    </span>
                  </div>
                  <div className="divide-y divide-[var(--border-card)]">
                    <MetricRow
                      label="Total Executions"
                      value={metrics.totalTrades}
                    />
                    <MetricRow
                      label="Winning / Losing / BE"
                      value={`${metrics.wins} / ${metrics.losses} / ${metrics.breakeven}`}
                    />
                    <MetricRow
                      label="Win Rate %"
                      value={`${metrics.winRate.toFixed(2)}%`}
                      tone={metrics.winRate >= 50 ? 'emerald' : 'default'}
                    />
                    <MetricRow
                      label="Gross P&L"
                      value={formatCurrency(metrics.grossPnl)}
                      tone={metrics.grossPnl >= 0 ? 'emerald' : 'crimson'}
                    />
                    <MetricRow
                      label="Total / Avg / Max Commission"
                      value={`${formatCurrency(-metrics.totalFees)} / ${formatCurrency(-metrics.avgFee)} / ${formatCurrency(-metrics.maxFee)}`}
                    />
                    <MetricRow
                      label="Net P&L"
                      value={formatCurrency(metrics.netPnl)}
                      tone={metrics.netPnl >= 0 ? 'emerald' : 'crimson'}
                    />
                    <MetricRow
                      label="Gross Win / Gross Loss"
                      value={`${formatCurrency(metrics.grossWin)} / ${formatCurrency(-metrics.grossLoss)}`}
                    />
                    <MetricRow
                      label="Average Win / Average Loss"
                      value={`${formatCurrency(metrics.avgWin)} / ${formatCurrency(-metrics.avgLoss)}`}
                    />
                    <MetricRow
                      label="Win / Loss Ratio"
                      value={metrics.winLossRatio.toFixed(2)}
                    />
                    <MetricRow
                      label="Profit Factor"
                      value={
                        metrics.profitFactor >= 99
                          ? '∞'
                          : metrics.profitFactor.toFixed(2)
                      }
                      tone={metrics.profitFactor >= 1.5 ? 'emerald' : 'amber'}
                    />
                    <MetricRow
                      label="Expectancy ($ / R)"
                      value={`${formatCurrency(metrics.expectancyDollar)} / ${metrics.expectancyR.toFixed(2)}R`}
                      tone={metrics.expectancyDollar >= 0 ? 'emerald' : 'crimson'}
                    />
                    <MetricRow
                      label="Largest Win / Largest Loss"
                      value={`${formatCurrency(metrics.largestWin)} / ${formatCurrency(metrics.largestLoss)}`}
                    />
                    <MetricRow
                      label="Avg Hold Time (Wins vs Losses)"
                      value={`${formatDuration(metrics.avgHoldWin)} vs ${formatDuration(metrics.avgHoldLoss)}`}
                    />
                    <MetricRow
                      label="Max Consecutive Wins / Losses"
                      value={`${metrics.maxConsecWins}W / ${metrics.maxConsecLosses}L`}
                    />
                  </div>
                </div>

                <div className="glass-card rounded-xl p-5">
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <h3 className="text-sm font-semibold text-slate-100">
                      Risk, Drawdown &amp; Institutional Ratios
                    </h3>
                    <span className="text-[10px] font-medium uppercase tracking-[0.12em] text-slate-500">
                      Risk &amp; Distribution
                    </span>
                  </div>
                  <div className="divide-y divide-[var(--border-card)]">
                    <MetricRow
                      label="Max Drawdown ($ / %)"
                      value={`${formatCurrency(-metrics.maxDrawdownDollar)} (${metrics.maxDrawdownPct.toFixed(2)}%)`}
                      tone="crimson"
                    />
                    <MetricRow
                      label="Current Drawdown"
                      value={formatCurrency(-metrics.currentDrawdownDollar)}
                      tone={metrics.currentDrawdownDollar > 0 ? 'amber' : 'emerald'}
                    />
                    <MetricRow
                      label="Average Drawdown"
                      value={formatCurrency(-metrics.avgDrawdownDollar)}
                    />
                    <MetricRow
                      label="Longest Drawdown Streak"
                      value={`${metrics.longestDdTrades} trades`}
                    />
                    <MetricRow
                      label="Sharpe Ratio (Annualized)"
                      value={metrics.sharpeRatio.toFixed(2)}
                      tone={metrics.sharpeRatio >= 1 ? 'emerald' : 'amber'}
                    />
                    <MetricRow
                      label="Sortino Ratio (Annualized)"
                      value={metrics.sortinoRatio.toFixed(2)}
                      tone={metrics.sortinoRatio >= 1.5 ? 'emerald' : 'amber'}
                    />
                    <MetricRow
                      label="Calmar Ratio"
                      value={metrics.calmarRatio.toFixed(2)}
                    />
                    <MetricRow
                      label="Recovery Factor"
                      value={metrics.recoveryFactor.toFixed(2)}
                    />
                    <MetricRow
                      label="Kelly Criterion %"
                      value={`${metrics.kellyPct.toFixed(2)}%`}
                    />
                    <MetricRow
                      label="Estimated Risk of Ruin"
                      value={`${metrics.riskOfRuinPct.toFixed(2)}%`}
                      tone={metrics.riskOfRuinPct < 5 ? 'emerald' : 'crimson'}
                    />
                    <MetricRow
                      label="Return Standard Deviation"
                      value={formatCurrency(metrics.stdDev)}
                    />
                    <MetricRow
                      label="Skewness / Kurtosis"
                      value={`${metrics.skewness.toFixed(2)} / ${metrics.kurtosis.toFixed(2)}`}
                    />
                    <MetricRow
                      label="Value at Risk (VaR 95%)"
                      value={formatCurrency(metrics.var95)}
                      tone="crimson"
                    />
                    <MetricRow
                      label="Conditional VaR (CVaR 95%)"
                      value={formatCurrency(metrics.cvar95)}
                      tone="crimson"
                    />
                  </div>
                </div>
              </div>

              {/* 2. PERIODS */}
              <SummaryTable
                title={`${periodGroup} Performance`}
                rows={periodRows}
                compact={uiPrefs.compactTables}
                headerRight={
                  <div className="flex items-center bg-[var(--bg-canvas)] p-0.5 rounded-lg border border-[var(--border-card)] text-xs">
                    {(['Daily', 'Weekly', 'Monthly', 'Yearly'] as const).map((p) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => setPeriodGroup(p)}
                        className={`px-2.5 py-1 rounded-md transition whitespace-nowrap ${
                          periodGroup === p
                            ? 'bg-[var(--bg-elevated)] text-slate-100 font-medium'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {p}
                      </button>
                    ))}
                  </div>
                }
              />

              {/* 3. BREAKDOWNS */}
              <div className="glass-card rounded-xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-slate-100">
                    Segmented Edge &amp; Attribution Breakdowns
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Switch all breakdowns or individual cards between Table, Bar Chart, and Pie Chart views.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="text-slate-500 text-[11px]">Chart Metric</span>
                    <div className="flex items-center bg-[var(--bg-canvas)] p-0.5 rounded-lg border border-[var(--border-card)]">
                      {(
                        [
                          { id: 'netPnl', label: 'Net P&L ($)' },
                          { id: 'trades', label: 'Trades' },
                          { id: 'winRate', label: 'Win %' },
                        ] as { id: BreakdownMetric; label: string }[]
                      ).map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => setBreakdownMetric(m.id)}
                          className={`px-2.5 py-1 rounded-md transition whitespace-nowrap ${
                            breakdownMetric === m.id
                              ? 'bg-[var(--bg-elevated)] text-slate-100 font-medium'
                              : 'text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="text-slate-500 text-[11px]">View</span>
                    <div className="flex items-center bg-[var(--bg-canvas)] p-0.5 rounded-lg border border-[var(--border-card)]">
                      {(
                        [
                          { id: 'table', label: 'Table' },
                          { id: 'bar', label: 'Bar Chart' },
                          { id: 'pie', label: 'Pie Chart' },
                        ] as { id: BreakdownViewMode; label: string }[]
                      ).map((v) => (
                        <button
                          key={v.id}
                          type="button"
                          onClick={() => setBreakdownView(v.id)}
                          className={`px-2.5 py-1 rounded-md transition whitespace-nowrap ${
                            breakdownView === v.id
                              ? 'bg-[var(--bg-elevated)] text-slate-100 font-medium'
                              : 'text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          {v.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <BreakdownVisualizer
                  title="By Strategy Tag"
                  rows={breakdownData.tagRows}
                  globalMode={breakdownView}
                  metric={breakdownMetric}
                  compact={uiPrefs.compactTables}
                />
                <BreakdownVisualizer
                  title="By Trading Session"
                  rows={breakdownData.sessionRows}
                  globalMode={breakdownView}
                  metric={breakdownMetric}
                  compact={uiPrefs.compactTables}
                />
                <BreakdownVisualizer
                  title="By Instrument"
                  rows={breakdownData.instRows}
                  globalMode={breakdownView}
                  metric={breakdownMetric}
                  compact={uiPrefs.compactTables}
                />
                <BreakdownVisualizer
                  title="By Direction (Long vs Short)"
                  rows={breakdownData.dirRows}
                  globalMode={breakdownView}
                  metric={breakdownMetric}
                  compact={uiPrefs.compactTables}
                />
                <BreakdownVisualizer
                  title="By Entry Hour"
                  rows={breakdownData.hourRows}
                  globalMode={breakdownView}
                  metric={breakdownMetric}
                  compact={uiPrefs.compactTables}
                />
                <BreakdownVisualizer
                  title="By Weekday"
                  rows={breakdownData.weekdayRows}
                  globalMode={breakdownView}
                  metric={breakdownMetric}
                  compact={uiPrefs.compactTables}
                />
                <BreakdownVisualizer
                  title="By Holding Duration"
                  rows={breakdownData.holdRows}
                  globalMode={breakdownView}
                  metric={breakdownMetric}
                  compact={uiPrefs.compactTables}
                />
                <BreakdownVisualizer
                  title="By Contract Size"
                  rows={breakdownData.sizeRows}
                  globalMode={breakdownView}
                  metric={breakdownMetric}
                  compact={uiPrefs.compactTables}
                />
              </div>

              {/* Discipline Rules Edge Matrix */}
              <div className="glass-card rounded-xl p-5">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                  <h3 className="text-sm font-semibold text-slate-100">
                    Discipline Rules Impact Matrix
                  </h3>
                  <span className="text-[11px] text-slate-500">
                    Yes vs No edge attribution
                  </span>
                </div>
                <div className="w-full overflow-hidden">
                  <table className="w-full table-fixed text-left text-xs tabular-nums">
                    <colgroup>
                      <col className="w-[30%]" />
                      <col className="w-[14%]" />
                      <col className="w-[7%]" />
                      <col className="w-[9%]" />
                      <col className="w-[12%]" />
                      <col className="w-[7%]" />
                      <col className="w-[9%]" />
                      <col className="w-[12%]" />
                    </colgroup>
                    <thead>
                      <tr className="text-[11px] font-medium text-slate-400 border-b border-[var(--border-card)]">
                        <th className="py-2.5 px-2 truncate">Discipline Rule</th>
                        <th className="py-2.5 px-2 truncate">Category</th>
                        <th className="py-2.5 px-2 text-right truncate">Yes #</th>
                        <th className="py-2.5 px-2 text-right truncate">Yes Win%</th>
                        <th className="py-2.5 px-2 text-right truncate">Yes P&amp;L</th>
                        <th className="py-2.5 px-2 text-right truncate">No #</th>
                        <th className="py-2.5 px-2 text-right truncate">No Win%</th>
                        <th className="py-2.5 px-2 text-right truncate">No P&amp;L</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-card)]">
                      {breakdownData.ruleMatrix.map(
                        ({ rule, yesStats, noStats }) => (
                          <tr
                            key={rule.id}
                            className="hover:bg-[var(--bg-elevated)]/70 transition-colors"
                          >
                            <td
                              className="py-2.5 px-2 font-semibold text-slate-100 truncate"
                              title={rule.label}
                            >
                              {rule.label}
                            </td>
                            <td className="py-2.5 px-2 text-slate-400 truncate">
                              {rule.category}
                            </td>
                            <td className="py-2.5 px-2 text-right font-mono text-slate-300">
                              {yesStats.trades}
                            </td>
                            <td className="py-2.5 px-2 text-right font-mono text-slate-200">
                              {yesStats.winRate.toFixed(1)}%
                            </td>
                            <td
                              className={`py-2.5 px-2 text-right font-mono font-semibold truncate ${
                                yesStats.netPnl >= 0
                                  ? 'text-teal-400'
                                  : 'text-rose-400'
                              }`}
                            >
                              {formatCurrency(yesStats.netPnl)}
                            </td>
                            <td className="py-2.5 px-2 text-right font-mono text-slate-300">
                              {noStats.trades}
                            </td>
                            <td className="py-2.5 px-2 text-right font-mono text-slate-200">
                              {noStats.winRate.toFixed(1)}%
                            </td>
                            <td
                              className={`py-2.5 px-2 text-right font-mono font-semibold truncate ${
                                noStats.netPnl >= 0
                                  ? 'text-teal-400'
                                  : 'text-rose-400'
                              }`}
                            >
                              {formatCurrency(noStats.netPnl)}
                            </td>
                          </tr>
                        )
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* TAB: TRADING ACCOUNTS */}
          {activeTab === 'Trading Accounts' && (
            <PropFirmsWorkspace
              accounts={accounts}
              trades={trades}
              ledger={ledger}
              totalGrossSpends={ledgerSpendTotals.totalGrossSpends}
              totalCashOuts={ledgerSpendTotals.totalCashOuts}
              feeSchedule={feeSchedule}
              viewPrefs={accountViewPrefs}
              setViewPrefs={setAccountViewPrefs}
              onUpdateFeeSchedule={handleUpdateFeeSchedule}
              onOpenNewAccount={() => setEditingAccount('NEW')}
              onOpenWithdrawPayout={(acc) => setWithdrawModalTarget(acc ?? null)}
              onInspectAccount={(acc) => setInspectingAccountId(acc.id)}
              onImportTradovateForAccount={(acc, file) =>
                handleCsvUpload(file, acc.name, acc.platform || null)
              }
              onEditAccount={(acc) => setEditingAccount(acc)}
              onClearAccountData={handleClearAccountData}
              onDeleteAccount={handleDeleteAccount}
              onQuickStatusChange={handleQuickStatusChange}
              onQuickPlatformChange={handleQuickPlatformChange}
              onSyncHyperPropHistory={handleSyncHyperPropTrades}
              syncingHyperPropAccount={syncingHyperPropAccount}
            />
          )}

          {/* TAB: COPY TRADING */}
          {activeTab === 'Copy Trading' && (
            <CopyTradingWorkspace
              accounts={accounts}
              stacks={stacks}
              trades={trades}
              onOpenNewStack={() => setEditingStack('NEW')}
              onEditStack={(stk) => setEditingStack(stk)}
              onDeleteStack={handleDeleteStack}
              onToggleFollowerActive={toggleStackFollowerActive}
              onUpdateFollowerMult={updateStackFollowerMultiplier}
              onLogTradeToStack={() => setShowLogModal(true)}
              onInspectAccount={(acc) => setInspectingAccountId(acc.id)}
              onOpenNewAccount={() => setEditingAccount('NEW')}
            />
          )}

          {/* TAB 8: CASH FLOW LEDGER */}
          {activeTab === 'Ledger' && (
            <LedgerTab
              ledger={ledger}
              accounts={accounts}
              onSaveLedgerEntry={handleSaveLedgerEntry}
              onBatchImportLedger={handleBatchImportLedger}
              onRemoveLedgerEntry={handleRemoveLedgerEntry}
              onOpenWithdrawPayout={() => setWithdrawModalTarget(null)}
              notify={notify}
            />
          )}

          {/* TAB 9: SETTINGS (HORIZONTAL SUB-TABS MATCHING ACCOUNTS: THEMES / ACCENT · LAYOUT · API · BACKUP) */}
          {activeTab === 'Settings' && (
            <div className="space-y-5">
              {/* TOP HORIZONTAL SUB-TABS STRIP: Themes / Accent | Layout | API | Backup */}
              <div className="-mx-4 md:-mx-6 -mt-5 px-4 md:px-6 border-b border-[var(--border-card)] flex flex-wrap items-center justify-between gap-3 bg-[var(--bg-canvas)]">
                <nav
                  aria-label="Settings sections"
                  className="flex flex-wrap items-center gap-1 py-2"
                >
                  {(
                    [
                      {
                        id: 'themes' as const,
                        label: 'Themes / Accent',
                        icon: Palette,
                      },
                      {
                        id: 'layout' as const,
                        label: 'Layout',
                        icon: LayoutDashboard,
                      },
                      {
                        id: 'api' as const,
                        label: 'API',
                        icon: Plug,
                      },
                      {
                        id: 'backup' as const,
                        label: 'Backup',
                        icon: Database,
                      },
                    ]
                  ).map((item) => {
                    const Icon = item.icon;
                    const active = settingsSubTab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setSettingsSubTab(item.id)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-2 transition whitespace-nowrap cursor-pointer ${
                          active
                            ? 'bg-[var(--bg-elevated)] text-slate-100 border border-[var(--border-card-hover)]'
                            : 'text-slate-400 hover:text-slate-200 border border-transparent'
                        }`}
                      >
                        <Icon
                          className={`w-3.5 h-3.5 ${
                            active ? 'text-teal-400' : ''
                          }`}
                        />
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
                </nav>
              </div>

              {/* Active Settings Tab Content */}
              <div className="space-y-5">
                {settingsSubTab === 'themes' && (
                  <ThemeAndDashboardSettings
                    section="themes"
                    uiPrefs={uiPrefs}
                    setUiPrefs={setUiPrefs}
                    themeOptions={THEME_OPTIONS}
                    onSyncBreakdownView={(v) => setBreakdownView(v)}
                    onSyncChartUnit={(u) => setChartMode(u)}
                    onOpenDashboard={() => setActiveTab('Dashboard')}
                    onNotify={notify}
                  />
                )}

                {settingsSubTab === 'layout' && (
                  <ThemeAndDashboardSettings
                    section="layout"
                    uiPrefs={uiPrefs}
                    setUiPrefs={setUiPrefs}
                    themeOptions={THEME_OPTIONS}
                    onSyncBreakdownView={(v) => setBreakdownView(v)}
                    onSyncChartUnit={(u) => setChartMode(u)}
                    onOpenDashboard={() => setActiveTab('Dashboard')}
                    onNotify={notify}
                  />
                )}

                {settingsSubTab === 'api' && (
                  <>
                    <BrokerConnectionsSettings
                      onOpenConnectModal={(mode) => {
                        setAccountModalAddMode(mode);
                        setEditingAccount('NEW');
                      }}
                      onNotify={notify}
                    />

                    {/* Multi-Platform Broker Statement Importer */}
                    <div className="glass-card rounded-2xl p-6">
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                        <h2 className="text-base font-bold text-sky-400">
                          Smart Platform &amp; Broker Statement Importer
                        </h2>
                        <div className="flex items-center gap-1.5 font-mono text-xs">
                          <span className="text-slate-400 text-[11px]">Platform:</span>
                          <select
                            aria-label="Statement import platform"
                            value={csvUploadPlatform}
                            onChange={(e) => setCsvUploadPlatform(e.target.value)}
                            className="bg-slate-900 border border-sky-500/40 rounded-lg px-2.5 py-1 text-sky-300 font-semibold text-xs focus:outline-none focus:border-sky-400"
                          >
                            <option value="Auto">Auto-Detect (HyperProp / Tradovate)</option>
                            {TRADING_PLATFORMS.filter((p) => p !== 'Custom').map((pl) => (
                              <option key={pl} value={pl}>
                                {pl}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                      <p className="text-xs text-slate-400 mb-4">
                        {csvUploadPlatform === 'HyperProp' ? (
                          <>
                            Parsing <strong className="text-sky-300">HyperProp</strong> format:{' '}
                            <code className="text-sky-300">
                              entry_time, exit_time, account, contract, side, quantity, entry_price,
                              exit_price, duration, gross_pnl, fees, commission, net_pnl, pnl_ticks,
                              entry_time_utc, exit_time_utc
                            </code>
                            . Fees &amp; commissions are combined and net PnL is preserved.
                          </>
                        ) : (
                          <>
                            Supports <strong className="text-sky-300">HyperProp</strong> (
                            <code className="text-sky-300">
                              entry_time, exit_time, account, contract, side, quantity, entry_price,
                              exit_price, duration, gross_pnl, fees, commission, net_pnl, pnl_ticks
                            </code>
                            ) and <strong className="text-sky-300">Tradovate</strong> Performance exports
                            in CSV or TSV format. Split fills are automatically consolidated.
                          </>
                        )}
                      </p>

                      <label className="block w-full p-8 rounded-2xl border-2 border-dashed border-sky-500/40 hover:border-sky-400 bg-slate-950/70 text-center cursor-pointer transition">
                        <div className="text-2xl mb-2">↑</div>
                        <div className="font-mono text-sm font-bold text-slate-100">
                          Drop{' '}
                          {csvUploadPlatform === 'Auto'
                            ? 'HyperProp / Tradovate'
                            : csvUploadPlatform}{' '}
                          CSV / TSV Statement Here or Click to Browse
                        </div>
                        <div className="font-mono text-xs text-slate-500 mt-1">
                          Parses according to the selected platform · Auto-registers Prop
                          Accounts &amp; detects duplicates
                        </div>
                        <input
                          type="file"
                          accept=".csv,.tsv,.txt"
                          className="hidden"
                          onChange={(e) => {
                            if (e.target.files?.[0]) {
                              handleCsvUpload(e.target.files[0], null, csvUploadPlatform);
                              e.target.value = '';
                            }
                          }}
                        />
                      </label>
                    </div>

                    {/* Loaded Files History */}
                    <div className="glass-card rounded-2xl p-5">
                      <h3 className="text-xs uppercase tracking-wider text-slate-400 font-mono font-bold mb-3">
                        Imported Statement History
                      </h3>
                      {loadedFiles.length === 0 ? (
                        <div className="text-xs font-mono text-slate-500">
                          No CSV/TSV files imported in this session yet.
                        </div>
                      ) : (
                        <div className="w-full overflow-hidden">
                          <table className="w-full table-fixed text-left font-mono text-xs tabular-nums">
                            <colgroup>
                              <col className="w-[30%]" />
                              <col className="w-[22%]" />
                              <col className="w-[22%]" />
                              <col className="w-[14%]" />
                              <col className="w-[12%]" />
                            </colgroup>
                            <thead>
                              <tr className="text-slate-400 border-b border-slate-800">
                                <th className="py-2 px-2 truncate">File Name</th>
                                <th className="py-2 px-2 truncate">Imported At</th>
                                <th className="py-2 px-2 truncate">Target Account(s)</th>
                                <th className="py-2 px-2 text-right truncate">Trades Added</th>
                                <th className="py-2 px-2 text-right truncate">Duplicates</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-800/50">
                              {loadedFiles.map((f) => (
                                <tr key={f.id}>
                                  <td className="py-2 px-2 text-slate-200 font-semibold truncate" title={f.name}>
                                    {f.name}
                                  </td>
                                  <td className="py-2 px-2 text-slate-400 truncate">
                                    {f.timestamp}
                                  </td>
                                  <td className="py-2 px-2 text-sky-300 truncate" title={f.account}>
                                    {f.account}
                                  </td>
                                  <td className="py-2 px-2 text-right text-emerald-400 font-bold">
                                    +{f.added}
                                  </td>
                                  <td className="py-2 px-2 text-right text-slate-500">
                                    {f.duplicates}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  </>
                )}

                {settingsSubTab === 'backup' && (
                  <>
                    {/* Full Workspace Backup & Restore */}
                    <div className="glass-card rounded-2xl p-6 flex flex-col justify-between">
                      <div>
                        <h2 className="text-base font-bold text-purple-300 mb-1">
                          Local &amp; Cloud Database Backup
                        </h2>
                        <p className="text-xs text-slate-400 mb-4">
                          Export your entire workspace (trades, prop accounts,
                          copy-trading stacks, strategy tags, screenshots, and cash
                          flow ledger) as a portable JSON snapshot, or restore from an
                          earlier backup.
                        </p>
                        <div className="flex flex-wrap gap-3 font-mono text-xs">
                          <button
                            type="button"
                            onClick={exportJsonBackup}
                            className="px-4 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 cta-solid-ink font-bold transition cursor-pointer"
                          >
                            ↓ Export Full JSON Backup
                          </button>
                          <label className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 cursor-pointer transition">
                            ↑ Restore JSON Backup
                            <input
                              type="file"
                              accept=".json"
                              className="hidden"
                              onChange={(e) => {
                                if (e.target.files?.[0]) {
                                  importJsonBackup(e.target.files[0]);
                                  e.target.value = '';
                                }
                              }}
                            />
                          </label>
                        </div>
                      </div>

                      <div className="pt-4 mt-5 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2 font-mono text-xs">
                        <span className="text-slate-400">
                          {authUser
                            ? `Cloud Workspace synced to ${authUser.email || authUser.displayName}`
                            : 'Sign in with Google to sync your workspace across devices.'}
                        </span>
                        {!authUser && (
                          <button
                            type="button"
                            onClick={handleGoogleSignIn}
                            className="px-3 py-1 rounded bg-slate-900 border border-slate-700 text-sky-300 hover:border-sky-500/40 cursor-pointer"
                          >
                            Sign in with Google
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Danger Zone: Clear All Data */}
                    <div className="glass-card rounded-2xl p-6 border border-rose-500/35">
                      <div className="flex flex-wrap items-center justify-between gap-4">
                        <div>
                          <h3 className="text-sm font-bold text-rose-400">
                            Clear All Workspace Data
                          </h3>
                          <p className="text-xs text-slate-400 mt-0.5 max-w-2xl">
                            Permanently erase all logged trades ({trades.length}), prop firm accounts ({accounts.length}), copy-trading stacks ({stacks.length}), cash flow ledger entries ({ledger.length}), and reset fees and tags to defaults{authUser ? ' across both this browser and your linked Cloud Firestore workspace' : ' in local storage'}.
                          </p>
                        </div>

                        <div className="flex items-center gap-2 font-mono text-xs shrink-0">
                          {!confirmClearAll ? (
                            <button
                              type="button"
                              onClick={() => setConfirmClearAll(true)}
                              disabled={clearingData}
                              className="px-4 py-2 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/45 text-rose-400 font-bold transition whitespace-nowrap cursor-pointer"
                            >
                              Clear All Data
                            </button>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => setConfirmClearAll(false)}
                                disabled={clearingData}
                                className="px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 transition whitespace-nowrap cursor-pointer"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleClearAllData()}
                                disabled={clearingData}
                                className="px-4 py-2 rounded-lg bg-rose-500 hover:bg-rose-400 disabled:opacity-60 text-slate-950 cta-solid-ink font-bold transition whitespace-nowrap cursor-pointer"
                              >
                                {clearingData ? 'Clearing Data...' : 'Confirm Wipe Everything'}
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  </>
                )}
              </div>
            </div>
          )}
          </TabErrorBoundary>
        </main>
      </div>

      {/* SLIDE-OVER INSPECTORS & MODALS */}
      {selectedTrade && (
        <TradeInspectorDrawer
          trade={selectedTrade}
          strategyTags={strategyTags}
          onCreateTag={handleCreateTag}
          onClose={() => setSelectedTradeId(null)}
          onUpdate={updateTrade}
          onDelete={deleteTrade}
          onZoomImage={(src) => setLightboxImg(src)}
        />
      )}

      {showLogModal && (
        <LogTradeModal
          accounts={accounts}
          stacks={stacks}
          feeSchedule={feeSchedule}
          strategyTags={strategyTags}
          onCreateTag={handleCreateTag}
          onClose={() => setShowLogModal(false)}
          onSave={handleSaveNewTrades}
        />
      )}

      {editingAccount && (
        <AccountFormModal
          initialAccount={editingAccount === 'NEW' ? null : editingAccount}
          initialAddMode={accountModalAddMode}
          existingAccountNames={accounts.map((a) => a.name)}
          onClose={() => {
            setEditingAccount(null);
            setAccountModalAddMode('tradovate');
          }}
          onSave={handleSaveAccount}
          onSaveMultiple={handleSaveAccountsBatch}
          onImportHyperPropCsv={(accountName, file) =>
            handleCsvUpload(file, accountName, 'HyperProp')
          }
          onSyncHyperPropTrades={handleSyncHyperPropTrades}
        />
      )}

      {editingStack && (
        <StackFormModal
          initialStack={editingStack === 'NEW' ? null : editingStack}
          accounts={accounts}
          onClose={() => setEditingStack(null)}
          onSave={handleSaveStack}
        />
      )}

      {inspectingAccount && (
        <AccountShowcaseModal
          account={inspectingAccount}
          trades={trades}
          ledger={ledger}
          reviews={reviews}
          strategyTags={strategyTags}
          compactTables={uiPrefs.compactTables}
          layoutConfig={uiPrefs.dashboardLayout}
          defaultChartMode={chartMode}
          onSaveCalendarNote={handleSaveCalendarNote}
          onNotify={notify}
          onOpenJournal={() => {
            setInspectingAccountId(null);
            setActiveTab('Journal');
          }}
          onOpenLogTrade={() => {
            setInspectingAccountId(null);
            setShowLogModal(true);
          }}
          onClose={() => setInspectingAccountId(null)}
          onImportTradovate={(file) =>
            handleCsvUpload(
              file,
              inspectingAccount.name,
              inspectingAccount.platform || null
            )
          }
          onSyncHyperPropHistory={() =>
            handleSyncHyperPropTrades([inspectingAccount.name])
          }
          syncingHyperProp={
            syncingHyperPropAccount === inspectingAccount.name ||
            syncingHyperPropAccount === 'ALL'
          }
          onInspectTrade={(trdId) => {
            setInspectingAccountId(null);
            setSelectedTradeId(trdId);
          }}
          onEditAccount={() => {
            setInspectingAccountId(null);
            setEditingAccount(inspectingAccount);
          }}
          onWithdrawPayout={() => {
            const target = inspectingAccount;
            setInspectingAccountId(null);
            setWithdrawModalTarget(target);
          }}
          onClearAccountData={handleClearAccountData}
        />
      )}

      {withdrawModalTarget !== undefined && (
        <WithdrawPayoutModal
          accounts={accounts}
          initialAccountId={withdrawModalTarget?.id || null}
          totalGrossSpends={ledgerSpendTotals.totalGrossSpends}
          totalCashOuts={ledgerSpendTotals.totalCashOuts}
          onClose={() => setWithdrawModalTarget(undefined)}
          onConfirm={handleConfirmWithdrawPayout}
        />
      )}

      {csvImportQueue && (
        <CsvAccountPromptModal
          queue={csvImportQueue}
          accounts={accounts}
          onClose={() => setCsvImportQueue(null)}
          onConfirm={finalizeCsvImport}
        />
      )}

      {lightboxImg && (
        <div
          onClick={() => setLightboxImg(null)}
          className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-4 cursor-zoom-out"
        >
          <img
            src={lightboxImg}
            alt="Zoomed chart"
            className="max-w-full max-h-full rounded-xl border border-sky-500/40"
          />
        </div>
      )}
    </div>
  );
}
