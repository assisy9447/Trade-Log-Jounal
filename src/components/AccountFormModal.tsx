import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  FileSpreadsheet,
  KeyRound,
  Layers,
  Loader2,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  Upload,
  X,
  Zap,
} from 'lucide-react';
import {
  ACCOUNT_PHASES,
  ACCOUNT_STATUSES,
  COPY_ROLES,
  DRAWDOWN_TYPES,
  PROP_FIRMS_LIST,
  TRADING_PLATFORMS,
} from '../constants';
import { AccountStatus, CopyRole, DrawdownType, PropAccount } from '../types';

export interface DiscoveredBrokerAccount {
  externalId: string;
  name: string;
  firm: string;
  platform: 'Tradovate' | 'HyperProp';
  environment: 'demo' | 'live';
  phase: string;
  accountSize: number;
  startingBalance: number;
  currentBalance: number;
  profitTarget: number;
  maxDrawdown: number;
  dailyLossLimit: number;
  drawdownType: DrawdownType;
  status: AccountStatus;
  active: boolean;
}

interface BrokerConfig {
  tradovateOAuthConfigured: boolean;
  tradovateApiKeyConfigured: boolean;
  hyperpropApiConfigured: boolean;
  tradovateCallbackUrl: string;
}

interface AccountFormModalProps {
  initialAccount: PropAccount | null;
  initialAddMode?: AddMode;
  existingAccountNames?: string[];
  onClose: () => void;
  onSave: (accData: Omit<PropAccount, 'id'> & { id?: string }) => void;
  onSaveMultiple?: (accounts: Array<Omit<PropAccount, 'id'>>) => void;
  onImportHyperPropCsv?: (accountName: string, file: File) => void;
  onSyncHyperPropTrades?: (accountNames: string[]) => Promise<void> | void;
}

type AddMode = 'tradovate' | 'hyperprop' | 'manual';

interface HyperPropTierPreset {
  label: string;
  size: number;
  target: number;
  maxDD: number;
  dailyLoss: number;
}

const HYPERPROP_TIERS: HyperPropTierPreset[] = [
  { label: '$25K', size: 25000, target: 1500, maxDD: 1500, dailyLoss: 500 },
  { label: '$50K', size: 50000, target: 3000, maxDD: 2000, dailyLoss: 1000 },
  { label: '$100K', size: 100000, target: 6000, maxDD: 3000, dailyLoss: 2000 },
  { label: '$150K', size: 150000, target: 9000, maxDD: 4500, dailyLoss: 3000 },
];

function isTrustedMessageOrigin(
  origin: string,
  allowedCallbackUrl?: string
): boolean {
  if (!origin) return false;
  if (origin === window.location.origin) return true;
  if (allowedCallbackUrl) {
    try {
      return origin === new URL(allowedCallbackUrl).origin;
    } catch {
      return false;
    }
  }
  return false;
}

export function AccountFormModal({
  initialAccount,
  initialAddMode = 'tradovate',
  existingAccountNames = [],
  onClose,
  onSave,
  onSaveMultiple,
  onImportHyperPropCsv,
  onSyncHyperPropTrades,
}: AccountFormModalProps) {
  const isEditing = Boolean(initialAccount);
  const [addMode, setAddMode] = useState<AddMode>(
    isEditing ? 'manual' : initialAddMode
  );

  // Normalized set of existing names for duplicate checks
  const existingNameSet = useMemo(
    () => new Set(existingAccountNames.map((n) => n.trim().toLowerCase())),
    [existingAccountNames]
  );

  // Server broker capability flags
  const [brokerConfig, setBrokerConfig] = useState<BrokerConfig | null>(null);
  const [copiedCallback, setCopiedCallback] = useState(false);

  // Tradovate Auth state
  const [tradovateEnv, setTradovateEnv] = useState<'demo' | 'live'>('demo');
  const [oauthLoading, setOauthLoading] = useState(false);
  const [showDirectLogin, setShowDirectLogin] = useState(false);
  const [tvUsername, setTvUsername] = useState('');
  const [tvPassword, setTvPassword] = useState('');
  const [directLoading, setDirectLoading] = useState(false);
  const [tvError, setTvError] = useState<string | null>(null);
  const [tvNotice, setTvNotice] = useState<string | null>(null);
  const [discoveredTvAccounts, setDiscoveredTvAccounts] = useState<
    DiscoveredBrokerAccount[]
  >([]);
  const [selectedTvIds, setSelectedTvIds] = useState<Set<string>>(new Set());
  const [tvCopyRole, setTvCopyRole] = useState<CopyRole>('Follower / Slave');

  // HyperProp state
  const [hpSyncLoading, setHpSyncLoading] = useState(false);
  const [hpError, setHpError] = useState<string | null>(null);
  const [hpNotice, setHpNotice] = useState<string | null>(null);
  const [discoveredHpAccounts, setDiscoveredHpAccounts] = useState<
    DiscoveredBrokerAccount[]
  >([]);
  const [selectedHpIds, setSelectedHpIds] = useState<Set<string>>(new Set());
  const [hpCopyRole, setHpCopyRole] = useState<CopyRole>('Follower / Slave');
  const [hpIncludeHistory, setHpIncludeHistory] = useState(true);
  const [hpCsvFile, setHpCsvFile] = useState<File | null>(null);
  const hpFileInputRef = useRef<HTMLInputElement | null>(null);

  const [hpForm, setHpForm] = useState({
    name: 'HP-50K-01',
    firmSelect: 'MyFundedFutures',
    customFirm: '',
    phase: 'Evaluation Phase 1',
    accountSize: '50000',
    startingBalance: '50000',
    profitTarget: '3000',
    maxDrawdown: '2000',
    dailyLossLimit: '1000',
    drawdownType: 'Trailing EOD' as DrawdownType,
    status: 'Running' as AccountStatus,
    copyRole: 'Follower / Slave' as CopyRole,
  });

  // Manual (Backup) form state — exact existing form preserved
  const [form, setForm] = useState(() => {
    if (initialAccount) {
      const existingPlat = initialAccount.platform || 'Tradovate';
      const isPresetPlat = TRADING_PLATFORMS.includes(existingPlat);
      return {
        name: initialAccount.name,
        phase: initialAccount.phase,
        drawdownType: initialAccount.drawdownType,
        status: initialAccount.status,
        copyRole: initialAccount.copyRole,
        startingBalance:
          initialAccount.startingBalance !== undefined &&
          initialAccount.startingBalance !== null
            ? String(initialAccount.startingBalance)
            : '0',
        accountSize: String(initialAccount.accountSize ?? 50000),
        manualBalanceOffset: String(initialAccount.manualBalanceOffset ?? 0),
        profitTarget: String(initialAccount.profitTarget ?? 0),
        maxDrawdown: String(initialAccount.maxDrawdown ?? 2000),
        dailyLossLimit: String(initialAccount.dailyLossLimit ?? 0),
        payoutsTotal: String(initialAccount.payoutsTotal ?? 0),
        customFirm: PROP_FIRMS_LIST.includes(initialAccount.firm)
          ? ''
          : initialAccount.firm,
        firmSelect: PROP_FIRMS_LIST.includes(initialAccount.firm)
          ? initialAccount.firm
          : 'Custom',
        platformSelect: isPresetPlat ? existingPlat : 'Custom',
        customPlatform: isPresetPlat ? '' : existingPlat,
      };
    }
    return {
      name: 'MFF-50K-03',
      firmSelect: 'MyFundedFutures',
      customFirm: '',
      platformSelect: 'Tradovate',
      customPlatform: '',
      phase: 'Evaluation Phase 1',
      accountSize: '50000',
      startingBalance: '50000',
      manualBalanceOffset: '0',
      profitTarget: '3000',
      maxDrawdown: '2000',
      drawdownType: 'Trailing EOD' as DrawdownType,
      dailyLossLimit: '1000',
      status: 'Running' as AccountStatus,
      copyRole: 'Follower / Slave' as CopyRole,
      payoutsTotal: '0',
    };
  });

  // Close on Escape
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  // Fetch public broker config flags on mount (new account mode)
  useEffect(() => {
    if (isEditing) return;
    let active = true;
    fetch('/api/brokers/config')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: BrokerConfig | null) => {
        if (!active || !data) return;
        setBrokerConfig(data);
        if (!data.tradovateOAuthConfigured) {
          setShowDirectLogin(true);
        }
      })
      .catch(() => {
        // Non-blocking fallback
      });
    return () => {
      active = false;
    };
  }, [isEditing]);

  // Listen for Tradovate OAuth popup postMessage
  useEffect(() => {
    if (isEditing) return;
    const handleMessage = async (event: MessageEvent) => {
      if (!isTrustedMessageOrigin(event.origin, brokerConfig?.tradovateCallbackUrl)) return;
      const payload = event.data;
      if (!payload || typeof payload !== 'object') return;

      if (payload.type === 'TRADOVATE_OAUTH_ERROR') {
        setOauthLoading(false);
        setTvError(
          typeof payload.error === 'string' && payload.error
            ? payload.error
            : 'Tradovate authorization failed.'
        );
        return;
      }

      if (
        payload.type === 'TRADOVATE_OAUTH_SUCCESS' &&
        typeof payload.sessionCode === 'string'
      ) {
        try {
          const res = await fetch('/api/tradovate/oauth/session', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ sessionCode: payload.sessionCode }),
          });
          const data = await res.json();
          if (!res.ok) {
            throw new Error(
              data?.error || 'Could not load authorized Tradovate accounts.'
            );
          }
          const accounts: DiscoveredBrokerAccount[] = Array.isArray(
            data.accounts
          )
            ? data.accounts
            : [];
          setDiscoveredTvAccounts(accounts);
          const preselected = new Set<string>();
          for (const acc of accounts) {
            if (!existingNameSet.has(acc.name.trim().toLowerCase())) {
              preselected.add(acc.externalId);
            }
          }
          setSelectedTvIds(preselected);
          setTvError(null);
          setTvNotice(
            accounts.length > 0
              ? `Connected to Tradovate (${(data.env || tradovateEnv).toUpperCase()}). Found ${accounts.length} account${accounts.length === 1 ? '' : 's'}.`
              : 'Connected to Tradovate, but no accounts were returned for this environment. Try switching Demo / Live.'
          );
        } catch (err) {
          setTvError(
            err instanceof Error
              ? err.message
              : 'Failed to load Tradovate accounts.'
          );
        } finally {
          setOauthLoading(false);
        }
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [isEditing, existingNameSet, tradovateEnv, brokerConfig?.tradovateCallbackUrl]);

  // --- Tradovate OAuth Popup ---
  const handleTradovateOAuth = async () => {
    setTvError(null);
    setTvNotice(null);
    setOauthLoading(true);
    try {
      const res = await fetch(
        `/api/tradovate/oauth/url?env=${encodeURIComponent(tradovateEnv)}`
      );
      const data = await res.json();
      if (!res.ok) {
        setOauthLoading(false);
        setShowDirectLogin(true);
        setTvError(
          data?.error ||
            'Tradovate OAuth is not configured on this server yet.'
        );
        return;
      }

      const width = 560;
      const height = 700;
      const left = Math.max(0, Math.round(window.screenX + (window.outerWidth - width) / 2));
      const top = Math.max(0, Math.round(window.screenY + (window.outerHeight - height) / 2));
      const popup = window.open(
        data.url,
        'tradovate_oauth_popup',
        `width=${width},height=${height},left=${left},top=${top},resizable=yes,scrollbars=yes`
      );

      if (!popup) {
        setOauthLoading(false);
        setTvError(
          'Popup window was blocked by your browser. Please allow popups for this site and click Sign in with Tradovate again.'
        );
        return;
      }

      // Reset loading if user closes popup without completing auth
      const pollTimer = window.setInterval(() => {
        if (popup.closed) {
          window.clearInterval(pollTimer);
          setOauthLoading(false);
        }
      }, 600);
    } catch (err) {
      setOauthLoading(false);
      setTvError(
        err instanceof Error
          ? err.message
          : 'Could not start Tradovate OAuth flow.'
      );
    }
  };

  // --- Tradovate Direct Login ---
  const handleTradovateDirectLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tvUsername.trim() || !tvPassword) {
      setTvError('Enter your Tradovate username and password.');
      return;
    }
    setTvError(null);
    setTvNotice(null);
    setDirectLoading(true);
    try {
      const res = await fetch('/api/tradovate/connect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: tvUsername.trim(),
          password: tvPassword,
          env: tradovateEnv,
        }),
      });
      const data = await res.json();
      // Immediately clear password from client memory after submission
      setTvPassword('');
      if (!res.ok) {
        throw new Error(data?.error || 'Tradovate authentication failed.');
      }
      const accounts: DiscoveredBrokerAccount[] = Array.isArray(data.accounts)
        ? data.accounts
        : [];
      setDiscoveredTvAccounts(accounts);
      const preselected = new Set<string>();
      for (const acc of accounts) {
        if (!existingNameSet.has(acc.name.trim().toLowerCase())) {
          preselected.add(acc.externalId);
        }
      }
      setSelectedTvIds(preselected);
      setTvNotice(
        accounts.length > 0
          ? `Authenticated on Tradovate (${(data.env || tradovateEnv).toUpperCase()}). Found ${accounts.length} account${accounts.length === 1 ? '' : 's'}.`
          : 'Authenticated on Tradovate, but no accounts were found in this environment. Try switching Demo / Live.'
      );
    } catch (err) {
      setTvError(
        err instanceof Error
          ? err.message
          : 'Could not connect to Tradovate.'
      );
    } finally {
      setDirectLoading(false);
    }
  };

  // --- HyperProp API Sync ---
  const handleHyperPropSync = async () => {
    setHpError(null);
    setHpNotice(null);
    setHpSyncLoading(true);
    try {
      const res = await fetch('/api/hyperprop/accounts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(
          data?.error || 'Could not sync accounts from HyperProp.'
        );
      }
      const accounts: DiscoveredBrokerAccount[] = Array.isArray(data.accounts)
        ? data.accounts
        : [];
      setDiscoveredHpAccounts(accounts);
      const preselected = new Set<string>();
      for (const acc of accounts) {
        if (!existingNameSet.has(acc.name.trim().toLowerCase())) {
          preselected.add(acc.externalId);
        }
      }
      setSelectedHpIds(preselected);
      setHpNotice(
        accounts.length > 0
          ? `Synced ${accounts.length} HyperProp account${accounts.length === 1 ? '' : 's'}. Select the accounts to import below.`
          : 'Connected to HyperProp, but no active accounts were returned.'
      );
    } catch (err) {
      setHpError(
        err instanceof Error ? err.message : 'HyperProp sync failed.'
      );
    } finally {
      setHpSyncLoading(false);
    }
  };

  // --- Convert Discovered Accounts to PropAccount payloads ---
  const toPropAccountPayload = (
    acc: DiscoveredBrokerAccount,
    copyRole: CopyRole
  ): Omit<PropAccount, 'id'> => {
    const manualBalanceOffset =
      Number.isFinite(acc.currentBalance) &&
      Number.isFinite(acc.startingBalance)
        ? Math.round((acc.currentBalance - acc.startingBalance) * 100) / 100
        : 0;
    return {
      name: acc.name,
      firm: acc.firm,
      platform: acc.platform,
      phase: acc.phase,
      accountSize: acc.accountSize,
      startingBalance: acc.startingBalance,
      manualBalanceOffset,
      profitTarget: acc.profitTarget,
      maxDrawdown: acc.maxDrawdown,
      drawdownType: acc.drawdownType,
      dailyLossLimit: acc.dailyLossLimit,
      status: acc.status,
      copyRole,
      payoutsTotal: 0,
    };
  };

  const handleImportDiscovered = (
    list: DiscoveredBrokerAccount[],
    selectedIds: Set<string>,
    copyRole: CopyRole,
    isHyperProp = false
  ) => {
    const selectedRaw = list.filter((a) => selectedIds.has(a.externalId));
    const chosen = selectedRaw.map((a) => toPropAccountPayload(a, copyRole));
    if (chosen.length === 0) return;

    if (onSaveMultiple) {
      onSaveMultiple(chosen);
    } else {
      chosen.forEach((acc) => onSave(acc));
    }

    if (isHyperProp && hpIncludeHistory && onSyncHyperPropTrades) {
      const names = selectedRaw.map((a) => a.name);
      void onSyncHyperPropTrades(names);
    }
  };

  // --- HyperProp Quick Setup Handlers ---
  const applyHyperPropTier = (tier: HyperPropTierPreset) => {
    const isZeroStartFunded =
      hpForm.phase === 'Sim Funded / PA' || hpForm.phase === 'Live Funded';
    setHpForm((prev) => ({
      ...prev,
      name:
        prev.name.startsWith('HP-') || !prev.name.trim()
          ? `HP-${tier.label.replace('$', '')}-01`
          : prev.name,
      accountSize: String(tier.size),
      startingBalance: isZeroStartFunded ? '0' : String(tier.size),
      profitTarget: isZeroStartFunded ? '0' : String(tier.target),
      maxDrawdown: String(tier.maxDD),
      dailyLossLimit: String(tier.dailyLoss),
    }));
  };

  const handleHyperPropPhaseChange = (newPhase: string) => {
    const isZeroStartFunded =
      newPhase === 'Sim Funded / PA' || newPhase === 'Live Funded';
    setHpForm((prev) => ({
      ...prev,
      phase: newPhase,
      status: isZeroStartFunded ? 'Funded' : 'Running',
      startingBalance: isZeroStartFunded
        ? '0'
        : prev.startingBalance === '0'
          ? prev.accountSize
          : prev.startingBalance,
      profitTarget: isZeroStartFunded ? '0' : prev.profitTarget,
    }));
  };

  const handleHyperPropQuickSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = hpForm.name.trim();
    if (!cleanName) return;
    const finalFirm =
      hpForm.firmSelect === 'Custom'
        ? hpForm.customFirm.trim() || 'Custom Prop Firm'
        : hpForm.firmSelect;
    const parsedSize = Number(hpForm.accountSize) || 50000;
    const parsedStart =
      hpForm.startingBalance === '' ? 0 : Number(hpForm.startingBalance);
    const parsedTarget =
      hpForm.profitTarget === '' ? 0 : Number(hpForm.profitTarget);
    const parsedDD = Math.abs(
      hpForm.maxDrawdown === '' ? 0 : Number(hpForm.maxDrawdown)
    );
    const parsedDaily = Math.abs(
      hpForm.dailyLossLimit === '' ? 0 : Number(hpForm.dailyLossLimit)
    );

    const attachedFile = hpCsvFile;

    onSave({
      name: cleanName,
      firm: finalFirm,
      platform: 'HyperProp',
      phase: hpForm.phase,
      accountSize: Number.isFinite(parsedSize) ? parsedSize : 50000,
      startingBalance: Number.isFinite(parsedStart) ? parsedStart : 0,
      manualBalanceOffset: 0,
      profitTarget: Number.isFinite(parsedTarget) ? parsedTarget : 0,
      maxDrawdown: Number.isFinite(parsedDD) ? parsedDD : 0,
      drawdownType: hpForm.drawdownType,
      dailyLossLimit: Number.isFinite(parsedDaily) ? parsedDaily : 0,
      status: hpForm.status,
      copyRole: hpForm.copyRole,
      payoutsTotal: 0,
    });

    if (attachedFile && onImportHyperPropCsv) {
      onImportHyperPropCsv(cleanName, attachedFile);
    }
  };

  // --- Manual (Backup) Form Handlers (Preserved Intact) ---
  const handlePhaseChange = (newPhase: string) => {
    const isZeroStartFunded =
      newPhase === 'Sim Funded / PA' || newPhase === 'Live Funded';
    setForm((prev) => ({
      ...prev,
      phase: newPhase,
      status: isZeroStartFunded ? 'Funded' : prev.status,
      startingBalance: isZeroStartFunded
        ? '0'
        : prev.startingBalance === '0'
          ? prev.accountSize
          : prev.startingBalance,
      profitTarget: isZeroStartFunded ? '0' : prev.profitTarget,
    }));
  };

  const applyZeroStartPreset = () => {
    setForm((prev) => ({
      ...prev,
      phase:
        prev.phase.includes('Funded') || prev.phase.includes('PA')
          ? prev.phase
          : 'Sim Funded / PA',
      status: 'Funded',
      startingBalance: '0',
      profitTarget: '0',
      maxDrawdown:
        prev.maxDrawdown && Number(prev.maxDrawdown) > 0
          ? prev.maxDrawdown
          : '2000',
    }));
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const finalFirm =
      form.firmSelect === 'Custom'
        ? form.customFirm.trim() || 'Custom Prop Firm'
        : form.firmSelect;
    const finalPlatform =
      form.platformSelect === 'Custom'
        ? form.customPlatform.trim() || 'Custom'
        : form.platformSelect;
    const parsedSize = form.accountSize === '' ? 50000 : Number(form.accountSize);
    const parsedStart =
      form.startingBalance === '' ? 0 : Number(form.startingBalance);
    const parsedOffset =
      form.manualBalanceOffset === '' ? 0 : Number(form.manualBalanceOffset);
    const parsedTarget = form.profitTarget === '' ? 0 : Number(form.profitTarget);
    const parsedDD = Math.abs(
      form.maxDrawdown === '' ? 0 : Number(form.maxDrawdown)
    );
    const parsedDailyLimit = Math.abs(
      form.dailyLossLimit === '' ? 0 : Number(form.dailyLossLimit)
    );
    const parsedPayouts =
      form.payoutsTotal === '' ? 0 : Number(form.payoutsTotal);

    onSave({
      ...(initialAccount ? { id: initialAccount.id } : {}),
      name: form.name.trim(),
      firm: finalFirm,
      platform: finalPlatform,
      phase: form.phase,
      accountSize: isNaN(parsedSize) ? 50000 : parsedSize,
      startingBalance: isNaN(parsedStart) ? 0 : parsedStart,
      manualBalanceOffset: isNaN(parsedOffset) ? 0 : parsedOffset,
      profitTarget: isNaN(parsedTarget) ? 0 : parsedTarget,
      maxDrawdown: isNaN(parsedDD) ? 0 : parsedDD,
      drawdownType: form.drawdownType,
      dailyLossLimit: isNaN(parsedDailyLimit) ? 0 : parsedDailyLimit,
      status: form.status,
      copyRole: form.copyRole,
      payoutsTotal: isNaN(parsedPayouts) ? 0 : parsedPayouts,
    });
  };

  const copyCallbackUrl = () => {
    if (!brokerConfig?.tradovateCallbackUrl) return;
    navigator.clipboard?.writeText(brokerConfig.tradovateCallbackUrl).then(() => {
      setCopiedCallback(true);
      window.setTimeout(() => setCopiedCallback(false), 1800);
    });
  };

  const toggleSelection = (
    id: string,
    setter: React.Dispatch<React.SetStateAction<Set<string>>>
  ) => {
    setter((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const renderDiscoveredList = (
    accounts: DiscoveredBrokerAccount[],
    selectedIds: Set<string>,
    setSelectedIds: React.Dispatch<React.SetStateAction<Set<string>>>,
    copyRole: CopyRole,
    setCopyRole: React.Dispatch<React.SetStateAction<CopyRole>>,
    accent: 'sky' | 'violet'
  ) => {
    const selectedCount = accounts.filter((a) =>
      selectedIds.has(a.externalId)
    ).length;

    return (
      <div className="mt-4 rounded-xl border border-slate-800 bg-slate-950/70 p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 mb-2.5 border-b border-slate-800/80">
          <div className="flex items-center gap-2 font-mono text-xs">
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
            <span className="font-bold text-slate-100">
              Discovered Accounts ({accounts.length})
            </span>
          </div>
          <div className="flex items-center gap-2 font-mono text-[11px]">
            <button
              type="button"
              onClick={() =>
                setSelectedIds(new Set(accounts.map((a) => a.externalId)))
              }
              className="text-sky-400 hover:text-sky-300 transition"
            >
              Select All
            </button>
            <span className="text-slate-700">|</span>
            <button
              type="button"
              onClick={() => setSelectedIds(new Set())}
              className="text-slate-400 hover:text-slate-200 transition"
            >
              Clear
            </button>
          </div>
        </div>

        <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
          {accounts.map((acc) => {
            const checked = selectedIds.has(acc.externalId);
            const alreadyExists = existingNameSet.has(
              acc.name.trim().toLowerCase()
            );
            return (
              <label
                key={acc.externalId}
                className={`flex items-center justify-between gap-3 p-2.5 rounded-lg border cursor-pointer transition font-mono text-xs ${
                  checked
                    ? accent === 'sky'
                      ? 'bg-sky-500/10 border-sky-500/50 text-slate-100'
                      : 'bg-violet-500/10 border-violet-500/50 text-slate-100'
                    : 'bg-slate-900/70 border-slate-800 text-slate-300 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() =>
                      toggleSelection(acc.externalId, setSelectedIds)
                    }
                    className="accent-sky-500 w-4 h-4 rounded shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-bold text-slate-100 truncate">
                        {acc.name}
                      </span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">
                        {acc.firm}
                      </span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800/80 text-sky-300 uppercase">
                        {acc.environment}
                      </span>
                      {alreadyExists && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30">
                          Already Added
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      {acc.phase} · Size ${acc.accountSize.toLocaleString()} ·
                      DD ${acc.maxDrawdown.toLocaleString()}
                    </div>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="font-bold text-emerald-400">
                    $
                    {acc.currentBalance.toLocaleString(undefined, {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}
                  </div>
                  <div
                    className={`text-[10px] ${
                      acc.status === 'Breached'
                        ? 'text-rose-400'
                        : acc.status === 'Funded'
                          ? 'text-emerald-300'
                          : 'text-slate-400'
                    }`}
                  >
                    {acc.status}
                  </div>
                </div>
              </label>
            );
          })}
        </div>

        {accent === 'violet' && onSyncHyperPropTrades && (
          <label className="mt-3 flex items-center gap-2 p-2.5 rounded-lg bg-violet-500/10 border border-violet-500/30 font-mono text-[11px] text-violet-200 cursor-pointer">
            <input
              type="checkbox"
              checked={hpIncludeHistory}
              onChange={(e) => setHpIncludeHistory(e.target.checked)}
              className="accent-violet-400 w-3.5 h-3.5 rounded shrink-0"
            />
            <span>
              Also import historical trade history for selected HyperProp accounts
            </span>
          </label>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 mt-3 border-t border-slate-800/80">
          <div className="flex items-center gap-2 font-mono text-[11px]">
            <span className="text-slate-400">Copy Role:</span>
            <select
              value={copyRole}
              onChange={(e) => setCopyRole(e.target.value as CopyRole)}
              className="bg-slate-900 border border-slate-700 rounded px-2 py-1 text-slate-100 text-[11px]"
            >
              {COPY_ROLES.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            disabled={selectedCount === 0}
            onClick={() =>
              handleImportDiscovered(
                accounts,
                selectedIds,
                copyRole,
                accent === 'violet'
              )
            }
            className={`px-4 py-1.5 rounded font-mono font-bold text-xs transition disabled:opacity-40 disabled:cursor-not-allowed cta-solid-ink ${
              accent === 'sky'
                ? 'bg-sky-500 hover:bg-sky-400 text-slate-950'
                : 'bg-violet-400 hover:bg-violet-300 text-slate-950'
            }`}
          >
            {accent === 'violet' && hpIncludeHistory
              ? `Import Accounts & History (${selectedCount})`
              : `Import Selected (${selectedCount})`}
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 overflow-y-auto">
      <div className="w-full max-w-2xl glass-card rounded-2xl p-6 border border-sky-500/40 my-auto">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-4 border-b border-slate-800">
          <h3 className="font-mono font-bold text-sm uppercase tracking-wider text-sky-400">
            {isEditing
              ? `Edit Account // ${initialAccount?.name}`
              : '+ Add Trading Account'}
          </h3>
          <div className="flex items-center gap-2">
            {(isEditing || addMode === 'manual') && (
              <button
                type="button"
                onClick={applyZeroStartPreset}
                className="px-2.5 py-1 rounded bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-300 font-mono text-[10px] font-bold transition"
              >
                ⚡ $0-Start Funded Preset (-$2k DD)
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close modal"
              className="p-1 rounded text-slate-400 hover:text-white hover:bg-slate-800/70 transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* 3-Option Mode Selector (New Account Only) */}
        {!isEditing && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 mb-5">
            <button
              type="button"
              onClick={() => setAddMode('tradovate')}
              className={`flex items-start gap-2.5 p-3 rounded-xl border text-left transition ${
                addMode === 'tradovate'
                  ? 'bg-sky-500/15 border-sky-400/70 shadow-sm shadow-sky-500/10'
                  : 'bg-slate-900/60 border-slate-800 hover:border-slate-700'
              }`}
            >
              <div
                className={`p-1.5 rounded-lg shrink-0 ${
                  addMode === 'tradovate'
                    ? 'bg-sky-500/20 text-sky-300'
                    : 'bg-slate-800 text-slate-400'
                }`}
              >
                <ShieldCheck className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="font-mono font-bold text-xs text-slate-100">
                  Tradovate Auth
                </div>
                <div className="font-mono text-[10px] text-slate-400 mt-0.5">
                  OAuth popup & direct login
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setAddMode('hyperprop')}
              className={`flex items-start gap-2.5 p-3 rounded-xl border text-left transition ${
                addMode === 'hyperprop'
                  ? 'bg-violet-500/15 border-violet-400/70 shadow-sm shadow-violet-500/10'
                  : 'bg-slate-900/60 border-slate-800 hover:border-slate-700'
              }`}
            >
              <div
                className={`p-1.5 rounded-lg shrink-0 ${
                  addMode === 'hyperprop'
                    ? 'bg-violet-500/20 text-violet-300'
                    : 'bg-slate-800 text-slate-400'
                }`}
              >
                <Layers className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="font-mono font-bold text-xs text-slate-100">
                  HyperProp
                </div>
                <div className="font-mono text-[10px] text-slate-400 mt-0.5">
                  Sync, quick setup & CSV
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setAddMode('manual')}
              className={`flex items-start gap-2.5 p-3 rounded-xl border text-left transition ${
                addMode === 'manual'
                  ? 'bg-emerald-500/15 border-emerald-400/70 shadow-sm shadow-emerald-500/10'
                  : 'bg-slate-900/60 border-slate-800 hover:border-slate-700'
              }`}
            >
              <div
                className={`p-1.5 rounded-lg shrink-0 ${
                  addMode === 'manual'
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : 'bg-slate-800 text-slate-400'
                }`}
              >
                <SlidersHorizontal className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="font-mono font-bold text-xs text-slate-100">
                  Manual Setup
                </div>
                <div className="font-mono text-[10px] text-slate-400 mt-0.5">
                  Backup / classic form
                </div>
              </div>
            </button>
          </div>
        )}

        {/* ============================================================
            OPTION 1: TRADOVATE AUTH
           ============================================================ */}
        {!isEditing && addMode === 'tradovate' && (
          <div className="space-y-4">
            {/* Environment Selector */}
            <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-slate-900/70 border border-slate-800 font-mono text-xs">
              <div>
                <div className="font-bold text-slate-200">
                  Tradovate Environment
                </div>
                <div className="text-[11px] text-slate-400">
                  Most prop firm evaluations &amp; PA accounts run on Demo.
                </div>
              </div>
              <div className="inline-flex rounded-lg bg-slate-950 p-1 border border-slate-800">
                <button
                  type="button"
                  onClick={() => setTradovateEnv('demo')}
                  className={`px-3 py-1 rounded-md text-[11px] font-bold transition ${
                    tradovateEnv === 'demo'
                      ? 'bg-sky-500 text-slate-950 cta-solid-ink'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Demo / Prop
                </button>
                <button
                  type="button"
                  onClick={() => setTradovateEnv('live')}
                  className={`px-3 py-1 rounded-md text-[11px] font-bold transition ${
                    tradovateEnv === 'live'
                      ? 'bg-emerald-400 text-slate-950 cta-solid-ink'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Live
                </button>
              </div>
            </div>

            {/* OAuth Popup Sign-in */}
            <div className="rounded-xl border border-sky-500/30 bg-sky-950/20 p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 font-mono text-xs font-bold text-sky-300">
                    <ShieldCheck className="w-4 h-4" />
                    Tradovate OAuth 2.0 Sign-In
                  </div>
                  <p className="font-mono text-[11px] text-slate-400 mt-1">
                    Authorize in a secure Tradovate popup to automatically fetch
                    your active accounts and live balances.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={oauthLoading}
                  onClick={handleTradovateOAuth}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 disabled:opacity-60 text-slate-950 cta-solid-ink font-mono font-bold text-xs transition shrink-0"
                >
                  {oauthLoading ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      Waiting for Tradovate...
                    </>
                  ) : (
                    <>
                      <ExternalLink className="w-3.5 h-3.5" />
                      Sign in with Tradovate
                    </>
                  )}
                </button>
              </div>

              {brokerConfig && !brokerConfig.tradovateOAuthConfigured && (
                <div className="mt-3 pt-3 border-t border-sky-500/20 font-mono text-[11px] text-slate-400 space-y-1.5">
                  <div className="text-amber-300/90">
                    OAuth client secrets are not set yet. Add{' '}
                    <span className="text-slate-200">TRADOVATE_CLIENT_ID</span>{' '}
                    &amp;{' '}
                    <span className="text-slate-200">
                      TRADOVATE_CLIENT_SECRET
                    </span>{' '}
                    in Settings → Secrets, or use Direct Tradovate Login below.
                  </div>
                  {brokerConfig.tradovateCallbackUrl && (
                    <div className="flex items-center gap-2 bg-slate-950/80 border border-slate-800 rounded px-2.5 py-1.5">
                      <span className="text-slate-500 shrink-0">
                        Redirect URI:
                      </span>
                      <code className="text-sky-300 truncate flex-1 text-[10px]">
                        {brokerConfig.tradovateCallbackUrl}
                      </code>
                      <button
                        type="button"
                        onClick={copyCallbackUrl}
                        className="inline-flex items-center gap-1 text-[10px] text-slate-300 hover:text-white shrink-0"
                      >
                        {copiedCallback ? (
                          <>
                            <Check className="w-3 h-3 text-emerald-400" />
                            Copied
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            Copy
                          </>
                        )}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Direct Tradovate Credentials Login */}
            <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4">
              <button
                type="button"
                onClick={() => setShowDirectLogin((v) => !v)}
                className="w-full flex items-center justify-between font-mono text-xs font-bold text-slate-200"
              >
                <span className="flex items-center gap-2">
                  <KeyRound className="w-3.5 h-3.5 text-slate-400" />
                  Direct Tradovate Login ({tradovateEnv.toUpperCase()})
                </span>
                <span className="text-[10px] text-sky-400">
                  {showDirectLogin ? 'Hide' : 'Expand'}
                </span>
              </button>

              {showDirectLogin && (
                <form
                  onSubmit={handleTradovateDirectLogin}
                  className="mt-3 pt-3 border-t border-slate-800/80 space-y-3 font-mono text-xs"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-slate-400 mb-1">
                        Tradovate Username / Email
                      </label>
                      <input
                        type="text"
                        autoComplete="username"
                        value={tvUsername}
                        onChange={(e) => setTvUsername(e.target.value)}
                        placeholder="e.g. trader@example.com"
                        className="w-full bg-slate-950 border border-slate-700 rounded px-2.5 py-1.5 text-slate-100"
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-slate-400 mb-1">
                        Tradovate Password
                      </label>
                      <input
                        type="password"
                        autoComplete="current-password"
                        value={tvPassword}
                        onChange={(e) => setTvPassword(e.target.value)}
                        placeholder="••••••••••••"
                        className="w-full bg-slate-950 border border-slate-700 rounded px-2.5 py-1.5 text-slate-100"
                        required
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[10px] text-slate-500">
                      Credentials are sent once over HTTPS to Tradovate and
                      never stored.
                    </span>
                    <button
                      type="submit"
                      disabled={directLoading}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-sky-500/40 text-sky-300 font-bold text-xs transition disabled:opacity-60"
                    >
                      {directLoading ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          Connecting...
                        </>
                      ) : (
                        <>
                          <RefreshCw className="w-3.5 h-3.5" />
                          Connect &amp; Fetch Accounts
                        </>
                      )}
                    </button>
                  </div>
                </form>
              )}
            </div>

            {tvError && (
              <div className="flex items-start gap-2 p-3 rounded-lg bg-rose-500/10 border border-rose-500/40 text-rose-300 font-mono text-xs">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{tvError}</span>
              </div>
            )}

            {tvNotice && (
              <div className="flex items-start gap-2 p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/40 text-emerald-300 font-mono text-xs">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{tvNotice}</span>
              </div>
            )}

            {discoveredTvAccounts.length > 0 &&
              renderDiscoveredList(
                discoveredTvAccounts,
                selectedTvIds,
                setSelectedTvIds,
                tvCopyRole,
                setTvCopyRole,
                'sky'
              )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-800 font-mono text-xs">
              <button
                type="button"
                onClick={() => setAddMode('manual')}
                className="text-slate-400 hover:text-emerald-300 transition text-[11px]"
              >
                Prefer manual entry? Switch to Manual Setup (Backup) →
              </button>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-1.5 rounded bg-slate-900 text-slate-300 hover:text-white transition"
              >
                Close
              </button>
            </div>
          </div>
        )}

        {/* ============================================================
            OPTION 2: HYPERPROP ACCOUNT ADD
           ============================================================ */}
        {!isEditing && addMode === 'hyperprop' && (
          <div className="space-y-4">
            {/* HyperProp API Sync Card */}
            <div className="rounded-xl border border-violet-500/35 bg-violet-950/20 p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 font-mono text-xs font-bold text-violet-300">
                    <Zap className="w-4 h-4" />
                    HyperProp Platform Sync
                  </div>
                  <p className="font-mono text-[11px] text-slate-400 mt-1">
                    Pull active HyperProp accounts directly from your configured
                    workspace key, or use HyperProp Quick Setup below.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={hpSyncLoading}
                  onClick={handleHyperPropSync}
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-violet-400 hover:bg-violet-300 disabled:opacity-60 text-slate-950 cta-solid-ink font-mono font-bold text-xs transition shrink-0"
                >
                  {hpSyncLoading ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      Syncing...
                    </>
                  ) : (
                    <>
                      <RefreshCw className="w-3.5 h-3.5" />
                      Sync HyperProp Accounts
                    </>
                  )}
                </button>
              </div>
              {brokerConfig && !brokerConfig.hyperpropApiConfigured && (
                <div className="mt-2.5 pt-2.5 border-t border-violet-500/20 font-mono text-[10px] text-slate-400">
                  Tip: Set{' '}
                  <span className="text-slate-200">HYPERPROP_API_KEY</span> in
                  Settings → Secrets for 1-click API sync, or add your HyperProp
                  account instantly below.
                </div>
              )}
            </div>

            {hpError && (
              <div className="flex items-start gap-2 p-3 rounded-lg bg-rose-500/10 border border-rose-500/40 text-rose-300 font-mono text-xs">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{hpError}</span>
              </div>
            )}

            {hpNotice && (
              <div className="flex items-start gap-2 p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/40 text-emerald-300 font-mono text-xs">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{hpNotice}</span>
              </div>
            )}

            {discoveredHpAccounts.length > 0 &&
              renderDiscoveredList(
                discoveredHpAccounts,
                selectedHpIds,
                setSelectedHpIds,
                hpCopyRole,
                setHpCopyRole,
                'violet'
              )}

            {/* HyperProp Quick Setup + Optional CSV Import */}
            <form
              onSubmit={handleHyperPropQuickSubmit}
              className="rounded-xl border border-slate-800 bg-slate-900/50 p-4 space-y-3.5 font-mono text-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-bold text-slate-100">
                  HyperProp Quick Account Setup
                </div>
                <div className="flex items-center gap-1.5">
                  {HYPERPROP_TIERS.map((tier) => {
                    const active = Number(hpForm.accountSize) === tier.size;
                    return (
                      <button
                        key={tier.label}
                        type="button"
                        onClick={() => applyHyperPropTier(tier)}
                        className={`px-2 py-0.5 rounded text-[10px] font-bold border transition ${
                          active
                            ? 'bg-violet-500/25 border-violet-400 text-violet-200'
                            : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {tier.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-slate-400 mb-1">
                    HyperProp Account ID *
                  </label>
                  <input
                    type="text"
                    value={hpForm.name}
                    onChange={(e) =>
                      setHpForm({ ...hpForm, name: e.target.value })
                    }
                    placeholder="e.g. HP-50K-01"
                    className="w-full bg-slate-950 border border-slate-700 rounded px-2.5 py-1.5 text-slate-100"
                    required
                  />
                </div>

                <div>
                  <label className="block text-slate-400 mb-1">Prop Firm</label>
                  <select
                    value={hpForm.firmSelect}
                    onChange={(e) =>
                      setHpForm({ ...hpForm, firmSelect: e.target.value })
                    }
                    className="w-full bg-slate-950 border border-slate-700 rounded px-2.5 py-1.5 text-slate-100"
                  >
                    {PROP_FIRMS_LIST.map((f) => (
                      <option key={f} value={f}>
                        {f}
                      </option>
                    ))}
                  </select>
                </div>

                {hpForm.firmSelect === 'Custom' ? (
                  <div>
                    <label className="block text-slate-400 mb-1">
                      Custom Prop Firm *
                    </label>
                    <input
                      type="text"
                      value={hpForm.customFirm}
                      onChange={(e) =>
                        setHpForm({ ...hpForm, customFirm: e.target.value })
                      }
                      placeholder="Firm name..."
                      className="w-full bg-slate-950 border border-violet-500/50 rounded px-2.5 py-1.5 text-slate-100"
                      required
                    />
                  </div>
                ) : (
                  <div>
                    <label className="block text-slate-400 mb-1">Phase</label>
                    <select
                      value={hpForm.phase}
                      onChange={(e) =>
                        handleHyperPropPhaseChange(e.target.value)
                      }
                      className="w-full bg-slate-950 border border-slate-700 rounded px-2.5 py-1.5 text-slate-100"
                    >
                      {ACCOUNT_PHASES.map((p) => (
                        <option key={p} value={p}>
                          {p}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {hpForm.firmSelect === 'Custom' && (
                  <div>
                    <label className="block text-slate-400 mb-1">Phase</label>
                    <select
                      value={hpForm.phase}
                      onChange={(e) =>
                        handleHyperPropPhaseChange(e.target.value)
                      }
                      className="w-full bg-slate-950 border border-slate-700 rounded px-2.5 py-1.5 text-slate-100"
                    >
                      {ACCOUNT_PHASES.map((p) => (
                        <option key={p} value={p}>
                          {p}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label className="block text-slate-400 mb-1">
                    Starting Balance ($)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={hpForm.startingBalance}
                    onChange={(e) =>
                      setHpForm({ ...hpForm, startingBalance: e.target.value })
                    }
                    className="w-full bg-slate-950 border border-slate-700 rounded px-2.5 py-1.5 text-slate-100"
                  />
                </div>

                <div>
                  <label className="block text-slate-400 mb-1">
                    Profit Target ($)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={hpForm.profitTarget}
                    onChange={(e) =>
                      setHpForm({ ...hpForm, profitTarget: e.target.value })
                    }
                    className="w-full bg-slate-950 border border-slate-700 rounded px-2.5 py-1.5 text-slate-100"
                  />
                </div>

                <div>
                  <label className="block text-slate-400 mb-1">
                    Max Drawdown ($)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={hpForm.maxDrawdown}
                    onChange={(e) =>
                      setHpForm({ ...hpForm, maxDrawdown: e.target.value })
                    }
                    className="w-full bg-slate-950 border border-slate-700 rounded px-2.5 py-1.5 text-slate-100"
                  />
                </div>

                <div>
                  <label className="block text-slate-400 mb-1">
                    Daily Loss Limit ($)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={hpForm.dailyLossLimit}
                    onChange={(e) =>
                      setHpForm({ ...hpForm, dailyLossLimit: e.target.value })
                    }
                    className="w-full bg-slate-950 border border-slate-700 rounded px-2.5 py-1.5 text-slate-100"
                  />
                </div>

                <div>
                  <label className="block text-slate-400 mb-1">
                    Drawdown Type
                  </label>
                  <select
                    value={hpForm.drawdownType}
                    onChange={(e) =>
                      setHpForm({
                        ...hpForm,
                        drawdownType: e.target.value as DrawdownType,
                      })
                    }
                    className="w-full bg-slate-950 border border-slate-700 rounded px-2.5 py-1.5 text-slate-100"
                  >
                    {DRAWDOWN_TYPES.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-slate-400 mb-1">
                    Copy-Trading Role
                  </label>
                  <select
                    value={hpForm.copyRole}
                    onChange={(e) =>
                      setHpForm({
                        ...hpForm,
                        copyRole: e.target.value as CopyRole,
                      })
                    }
                    className="w-full bg-slate-950 border border-slate-700 rounded px-2.5 py-1.5 text-slate-100"
                  >
                    {COPY_ROLES.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Optional HyperProp CSV Import */}
              {onImportHyperPropCsv && (
                <div className="pt-2 border-t border-slate-800/80">
                  <input
                    ref={hpFileInputRef}
                    type="file"
                    accept=".csv,.tsv,.txt"
                    className="hidden"
                    onChange={(e) =>
                      setHpCsvFile(e.target.files?.[0] ?? null)
                    }
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg bg-slate-950/70 border border-dashed border-slate-700">
                    <div className="flex items-center gap-2 min-w-0">
                      <FileSpreadsheet className="w-4 h-4 text-violet-400 shrink-0" />
                      <div className="min-w-0">
                        <div className="text-[11px] text-slate-200 truncate">
                          {hpCsvFile
                            ? hpCsvFile.name
                            : 'Optional: Attach HyperProp Trade History CSV'}
                        </div>
                        <div className="text-[10px] text-slate-500">
                          {hpCsvFile
                            ? 'Trades will auto-import right after account creation.'
                            : 'Creates the account and imports your HyperProp executions in one step.'}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {hpCsvFile && (
                        <button
                          type="button"
                          onClick={() => {
                            setHpCsvFile(null);
                            if (hpFileInputRef.current) {
                              hpFileInputRef.current.value = '';
                            }
                          }}
                          className="px-2 py-1 rounded bg-slate-800 text-slate-300 hover:text-white text-[10px]"
                        >
                          Remove
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => hpFileInputRef.current?.click()}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-violet-500/40 text-violet-300 text-[10px] font-bold transition"
                      >
                        <Upload className="w-3 h-3" />
                        {hpCsvFile ? 'Change CSV' : 'Select CSV'}
                      </button>
                    </div>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setAddMode('manual')}
                  className="text-slate-400 hover:text-emerald-300 transition text-[11px]"
                >
                  Switch to Manual Setup (Backup) →
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-4 py-1.5 rounded bg-slate-900 text-slate-300 text-xs"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-1.5 rounded bg-violet-400 hover:bg-violet-300 text-slate-950 cta-solid-ink font-bold text-xs transition"
                  >
                    {hpCsvFile
                      ? 'Add HyperProp & Import CSV'
                      : 'Add HyperProp Account'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        )}

        {/* ============================================================
            OPTION 3: MANUAL SETUP (BACKUP) & EDIT MODE
           ============================================================ */}
        {(isEditing || addMode === 'manual') && (
          <form onSubmit={handleManualSubmit}>
            {!isEditing && (
              <div className="mb-3 px-3 py-2 rounded-lg bg-emerald-500/10 border border-emerald-500/25 font-mono text-[11px] text-emerald-300/90 flex items-center justify-between gap-2">
                <span>
                  Classic Manual Setup (Backup) — full control over every
                  account rule, platform, and prior balance offset.
                </span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 font-mono text-xs mb-5">
              <div>
                <label className="block text-slate-400 mb-1">
                  Account Name / ID *
                </label>
                <input
                  type="text"
                  placeholder="e.g. MFF-50K-01"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-slate-100"
                  required
                />
              </div>

              <div>
                <label className="block text-slate-400 mb-1">
                  Prop Firm Name *
                </label>
                <select
                  value={form.firmSelect}
                  onChange={(e) =>
                    setForm({ ...form, firmSelect: e.target.value })
                  }
                  className="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-slate-100"
                >
                  {PROP_FIRMS_LIST.map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>
              </div>

              {form.firmSelect === 'Custom' ? (
                <div>
                  <label className="block text-slate-400 mb-1">
                    Custom Prop Firm *
                  </label>
                  <input
                    type="text"
                    placeholder="Enter firm name..."
                    value={form.customFirm}
                    onChange={(e) =>
                      setForm({ ...form, customFirm: e.target.value })
                    }
                    className="w-full bg-slate-900 border border-sky-500/50 rounded px-2.5 py-1.5 text-slate-100"
                    required
                  />
                </div>
              ) : (
                <div>
                  <label className="block text-slate-400 mb-1">
                    Account Phase
                  </label>
                  <select
                    value={form.phase}
                    onChange={(e) => handlePhaseChange(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-slate-100"
                  >
                    {ACCOUNT_PHASES.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {form.firmSelect === 'Custom' && (
                <div>
                  <label className="block text-slate-400 mb-1">
                    Account Phase
                  </label>
                  <select
                    value={form.phase}
                    onChange={(e) => handlePhaseChange(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-slate-100"
                  >
                    {ACCOUNT_PHASES.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-slate-400 mb-1">
                  Trading Platform *
                </label>
                <select
                  value={form.platformSelect}
                  onChange={(e) =>
                    setForm({ ...form, platformSelect: e.target.value })
                  }
                  className="w-full bg-slate-900 border border-sky-500/40 rounded px-2.5 py-1.5 text-slate-100"
                >
                  {TRADING_PLATFORMS.map((pl) => (
                    <option key={pl} value={pl}>
                      {pl}
                    </option>
                  ))}
                </select>
              </div>

              {form.platformSelect === 'Custom' && (
                <div>
                  <label className="block text-slate-400 mb-1">
                    Custom Platform *
                  </label>
                  <input
                    type="text"
                    placeholder="Enter platform name..."
                    value={form.customPlatform}
                    onChange={(e) =>
                      setForm({ ...form, customPlatform: e.target.value })
                    }
                    className="w-full bg-slate-900 border border-sky-500/50 rounded px-2.5 py-1.5 text-slate-100"
                    required
                  />
                </div>
              )}

              <div>
                <label className="block text-slate-400 mb-1">
                  Account Size / Tier ($)
                </label>
                <input
                  type="number"
                  value={form.accountSize}
                  onChange={(e) =>
                    setForm({ ...form, accountSize: e.target.value })
                  }
                  className="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-slate-100"
                  required
                />
              </div>

              <div>
                <label className="block text-slate-400 mb-1">
                  Starting Balance ($){' '}
                  <span className="text-sky-400">[0 for Funded]</span>
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={form.startingBalance}
                  onChange={(e) =>
                    setForm({ ...form, startingBalance: e.target.value })
                  }
                  placeholder="0 or 50000"
                  className="w-full bg-slate-900 border border-sky-500/40 rounded px-2.5 py-1.5 text-slate-100"
                  required
                />
              </div>

              <div>
                <label className="block text-slate-400 mb-1">
                  Prior Balance Offset ($)
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={form.manualBalanceOffset}
                  onChange={(e) =>
                    setForm({ ...form, manualBalanceOffset: e.target.value })
                  }
                  title="Optional PnL carried over before logging trades here"
                  className="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-slate-100"
                />
              </div>

              <div>
                <label className="block text-slate-400 mb-1">
                  Profit Target ($){' '}
                  <span className="text-slate-500">[0 = None]</span>
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={form.profitTarget}
                  onChange={(e) =>
                    setForm({ ...form, profitTarget: e.target.value })
                  }
                  className="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-slate-100"
                />
              </div>

              <div>
                <label className="block text-slate-400 mb-1">
                  Max Drawdown Buffer ($)
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={form.maxDrawdown}
                  onChange={(e) =>
                    setForm({ ...form, maxDrawdown: e.target.value })
                  }
                  placeholder="e.g. 2000"
                  className="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-slate-100"
                />
              </div>

              <div>
                <label className="block text-slate-400 mb-1">
                  Drawdown Type
                </label>
                <select
                  value={form.drawdownType}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      drawdownType: e.target.value as DrawdownType,
                    })
                  }
                  className="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-slate-100"
                >
                  {DRAWDOWN_TYPES.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-slate-400 mb-1">
                  Daily Loss Limit ($)
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={form.dailyLossLimit}
                  onChange={(e) =>
                    setForm({ ...form, dailyLossLimit: e.target.value })
                  }
                  className="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-slate-100"
                />
              </div>

              <div>
                <label className="block text-slate-400 mb-1">
                  Account Status
                </label>
                <select
                  value={form.status}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      status: e.target.value as AccountStatus,
                    })
                  }
                  className="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-slate-100"
                >
                  {ACCOUNT_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-slate-400 mb-1">
                  Copy-Trading Role
                </label>
                <select
                  value={form.copyRole}
                  onChange={(e) =>
                    setForm({ ...form, copyRole: e.target.value as CopyRole })
                  }
                  className="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-slate-100"
                >
                  {COPY_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-slate-400 mb-1">
                  Total Payouts Taken ($)
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={form.payoutsTotal}
                  onChange={(e) =>
                    setForm({ ...form, payoutsTotal: e.target.value })
                  }
                  className="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-slate-100"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-800">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-1.5 rounded bg-slate-900 text-slate-300 font-mono text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded bg-sky-500 hover:bg-sky-400 text-slate-950 cta-solid-ink font-mono font-bold text-xs"
              >
                {initialAccount ? 'Update Account' : 'Save Running Account'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
