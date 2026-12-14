import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  SunMoon,
  User,
} from 'lucide-react';
import { ThemeId } from '../types';

export type AuthMode = 'login' | 'signup';

export interface AuthActionResult {
  ok: boolean;
  error?: string;
  info?: string;
}

interface ThemeChoice {
  id: ThemeId;
  name: string;
  swatches: [string, string, string];
}

interface WelcomeAuthPageProps {
  initialMode?: AuthMode;
  signingIn: boolean;
  authError: string | null;
  onClearAuthError: () => void;
  onGoogleSignIn: () => Promise<void>;
  onEmailLogin: (email: string, password: string) => Promise<AuthActionResult>;
  onEmailSignUp: (
    displayName: string,
    email: string,
    password: string
  ) => Promise<AuthActionResult>;
  onResetPassword: (email: string) => Promise<AuthActionResult>;
  onContinueLocal: () => void;
  localSummary?: {
    tradesCount: number;
    accountsCount: number;
  };
  currentTheme: ThemeId;
  themeOptions: ThemeChoice[];
  onSelectTheme: (theme: ThemeId) => void;
}

const PREVIEW_POINTS = [
  { x: 0, y: 124 },
  { x: 38, y: 118 },
  { x: 76, y: 126 },
  { x: 114, y: 108 },
  { x: 152, y: 98 },
  { x: 190, y: 104 },
  { x: 228, y: 82 },
  { x: 266, y: 74 },
  { x: 304, y: 80 },
  { x: 342, y: 60 },
  { x: 380, y: 52 },
  { x: 418, y: 58 },
  { x: 456, y: 38 },
  { x: 494, y: 28 },
  { x: 532, y: 18 },
];

const PREVIEW_LINE_PATH = PREVIEW_POINTS.map((p, idx) =>
  `${idx === 0 ? 'M' : 'L'} ${p.x} ${p.y}`
).join(' ');

const PREVIEW_AREA_PATH = `${PREVIEW_LINE_PATH} L 532 150 L 0 150 Z`;

export const WelcomeAuthPage: React.FC<WelcomeAuthPageProps> = ({
  initialMode = 'login',
  signingIn,
  authError,
  onClearAuthError,
  onGoogleSignIn,
  onEmailLogin,
  onEmailSignUp,
  onResetPassword,
  onContinueLocal,
  localSummary,
  currentTheme,
  themeOptions,
  onSelectTheme,
}) => {
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [themeMenuOpen, setThemeMenuOpen] = useState(false);

  const activeError = localError || authError;

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setLocalError(null);
    setInfoMessage(null);
    onClearAuthError();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setInfoMessage(null);
    onClearAuthError();

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setLocalError('Please enter a valid email address.');
      return;
    }

    if (mode === 'signup') {
      const trimmedName = displayName.trim();
      if (trimmedName.length < 2) {
        setLocalError('Please enter your name (at least 2 characters).');
        return;
      }
      if (password.length < 6) {
        setLocalError('Password must be at least 6 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setLocalError('Passwords do not match.');
        return;
      }

      setSubmitting(true);
      try {
        const res = await onEmailSignUp(trimmedName, trimmedEmail, password);
        if (!res.ok && res.error) {
          setLocalError(res.error);
        }
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (!password) {
      setLocalError('Please enter your password.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await onEmailLogin(trimmedEmail, password);
      if (!res.ok && res.error) {
        setLocalError(res.error);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotPassword = async () => {
    setLocalError(null);
    setInfoMessage(null);
    onClearAuthError();

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setLocalError('Enter your account email above, then click Forgot password.');
      return;
    }

    setResetting(true);
    try {
      const res = await onResetPassword(trimmedEmail);
      if (res.ok) {
        setInfoMessage(
          res.info || `Password reset link sent to ${trimmedEmail}. Check your inbox.`
        );
      } else if (res.error) {
        setLocalError(res.error);
      }
    } finally {
      setResetting(false);
    }
  };

  const busy = signingIn || submitting || resetting;
  const hasLocalData =
    (localSummary?.tradesCount || 0) > 0 || (localSummary?.accountsCount || 0) > 0;

  return (
    <div className="min-h-screen flex flex-col bg-[var(--bg-canvas)] text-[var(--text-base)]">
      {/* Slim Top Navigation Bar */}
      <header className="sticky top-0 z-30 h-14 bg-[var(--bg-header)] backdrop-blur-md border-b border-[var(--border-card)] px-5 sm:px-8 flex items-center justify-between gap-4">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-indigo-400 via-violet-500 to-indigo-600 flex items-center justify-center text-white shadow-sm shrink-0">
            <BarChart3 className="w-4 h-4" />
          </div>
          <div className="flex items-baseline gap-2 truncate">
            <span className="text-sm font-bold tracking-tight text-slate-100 whitespace-nowrap">
              AETHER QUANT
            </span>
            <span className="hidden sm:inline text-[11px] font-mono text-slate-500 whitespace-nowrap">
              Institutional Trading Journal
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {/* Theme Picker Popover */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setThemeMenuOpen((prev) => !prev)}
              aria-label="Switch workspace theme"
              className="px-2.5 py-1.5 rounded-lg bg-[var(--bg-elevated)] hover:border-[var(--border-card-hover)] border border-[var(--border-card)] text-slate-300 hover:text-slate-100 text-xs font-medium flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
            >
              <SunMoon className="w-3.5 h-3.5 text-teal-400" />
              <span className="hidden sm:inline">Theme</span>
            </button>
            {themeMenuOpen && (
              <>
                <div
                  className="fixed inset-0 z-40"
                  onClick={() => setThemeMenuOpen(false)}
                />
                <div className="absolute right-0 mt-2 w-56 rounded-xl bg-[var(--bg-card)] border border-[var(--border-card-hover)] shadow-2xl p-1.5 z-50">
                  {themeOptions.map((opt) => {
                    const selected = opt.id === currentTheme;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          onSelectTheme(opt.id);
                          setThemeMenuOpen(false);
                        }}
                        className={`w-full px-2.5 py-2 rounded-lg text-left text-xs flex items-center justify-between gap-2 transition cursor-pointer ${
                          selected
                            ? 'bg-[var(--bg-elevated)] text-slate-100 font-semibold'
                            : 'text-slate-400 hover:text-slate-100 hover:bg-[var(--bg-elevated)]/60'
                        }`}
                      >
                        <span className="truncate">{opt.name}</span>
                        <span className="flex items-center gap-1 shrink-0">
                          {opt.swatches.map((hex, idx) => (
                            <span
                              key={idx}
                              className="w-2.5 h-2.5 rounded-full border border-white/15"
                              style={{ backgroundColor: hex }}
                            />
                          ))}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={() => switchMode('login')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer whitespace-nowrap ${
              mode === 'login'
                ? 'bg-[var(--bg-elevated)] text-slate-100 border border-[var(--border-card-hover)]'
                : 'text-slate-400 hover:text-slate-100 border border-transparent'
            }`}
          >
            Log In
          </button>
          <button
            type="button"
            onClick={() => switchMode('signup')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
              mode === 'signup'
                ? 'bg-teal-500 hover:bg-teal-400 cta-solid-ink border border-teal-400/40'
                : 'bg-[var(--bg-elevated)] hover:border-[var(--border-card-hover)] text-slate-100 border border-[var(--border-card)]'
            }`}
          >
            Sign Up
          </button>
        </div>
      </header>

      {/* Main Split Content Viewport */}
      <main className="flex-1 flex items-center">
        <div className="max-w-[1280px] w-full mx-auto px-5 sm:px-8 py-10 lg:py-14">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-center">
            {/* LEFT COLUMN: Editorial Hero + Terminal Equity Preview */}
            <section className="lg:col-span-7 flex flex-col">
              <p className="text-xs font-mono font-medium uppercase tracking-[0.14em] text-teal-400 mb-3">
                Execution Journal · Prop Desk Analytics
              </p>

              <h1 className="text-3xl sm:text-4xl lg:text-[42px] font-bold tracking-tight text-slate-100 leading-[1.12] [text-wrap:balance]">
                Every execution, prop drawdown, and payout in one terminal.
              </h1>

              <p className="text-sm sm:text-[15px] text-slate-400 leading-relaxed max-w-xl mt-4">
                Connect Tradovate and HyperProp accounts, monitor funded and evaluation
                balances in real time, and audit your edge across equity curves, P&amp;L
                calendars, and discipline matrices.
              </p>

              {/* Single-Elevation Terminal Preview Surface */}
              <div className="mt-7 glass-card rounded-2xl p-5">
                <div className="flex items-center justify-between gap-3 mb-3">
                  <div>
                    <div className="text-xs font-semibold text-slate-100">
                      Cumulative Net Equity
                    </div>
                    <div className="text-[11px] font-mono text-slate-400 mt-0.5">
                      Multi-Account Portfolio · Funded + Evaluation
                    </div>
                  </div>
                  <div className="text-right font-mono tabular-nums">
                    <div className="text-sm font-bold text-teal-400">+$18,420.50</div>
                    <div className="text-[11px] text-slate-400">+18.42% · 30D</div>
                  </div>
                </div>

                {/* Clean SVG Equity Curve matching Dashboard palette */}
                <div className="w-full overflow-hidden">
                  <svg
                    viewBox="0 0 532 156"
                    className="w-full h-36 sm:h-40 block"
                    role="img"
                    aria-label="Sample cumulative equity curve"
                  >
                    <defs>
                      <linearGradient id="welcomeEquityFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="var(--profit-color)" stopOpacity="0.28" />
                        <stop offset="100%" stopColor="var(--profit-color)" stopOpacity="0.01" />
                      </linearGradient>
                    </defs>

                    {[32, 72, 112, 148].map((y) => (
                      <line
                        key={y}
                        x1="0"
                        y1={y}
                        x2="532"
                        y2={y}
                        stroke="var(--chart-grid)"
                        strokeWidth="1"
                      />
                    ))}

                    <path d={PREVIEW_AREA_PATH} fill="url(#welcomeEquityFill)" />
                    <path
                      d={PREVIEW_LINE_PATH}
                      fill="none"
                      stroke="var(--profit-color)"
                      strokeWidth="2.25"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    <circle
                      cx={532}
                      cy={18}
                      r={4}
                      fill="var(--profit-color)"
                      stroke="var(--bg-card)"
                      strokeWidth="2"
                    />
                  </svg>
                </div>

                {/* Hairline-Separated Tabular KPI Row */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-4 mt-2 border-t border-[var(--border-card)]">
                  <div>
                    <div className="text-[11px] text-slate-400">Profit Factor</div>
                    <div className="text-sm font-bold font-mono tabular-nums text-slate-100 mt-0.5">
                      2.34
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-400">Win Rate</div>
                    <div className="text-sm font-bold font-mono tabular-nums text-slate-100 mt-0.5">
                      61.8%
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-400">Expectancy / Trade</div>
                    <div className="text-sm font-bold font-mono tabular-nums text-teal-400 mt-0.5">
                      +$248.90
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-400">Max Drawdown</div>
                    <div className="text-sm font-bold font-mono tabular-nums text-rose-400 mt-0.5">
                      -$1,240.00
                    </div>
                  </div>
                </div>
              </div>

              {/* Unboxed Hairline-Divided Capability Strip */}
              <div className="mt-7 pt-6 border-t border-[var(--border-card)] grid grid-cols-1 sm:grid-cols-3 gap-5">
                <div>
                  <h2 className="text-xs font-semibold text-slate-100">
                    Broker &amp; CSV Sync
                  </h2>
                  <p className="text-xs text-slate-400 leading-relaxed mt-1">
                    Import HyperProp API history and Tradovate CSV fills with automatic fee
                    attribution.
                  </p>
                </div>
                <div>
                  <h2 className="text-xs font-semibold text-slate-100">
                    Prop Accounts &amp; Stacks
                  </h2>
                  <p className="text-xs text-slate-400 leading-relaxed mt-1">
                    Track funded, passed, and active evaluations alongside copy-trading
                    leader stacks.
                  </p>
                </div>
                <div>
                  <h2 className="text-xs font-semibold text-slate-100">
                    Cloud &amp; Local Persistence
                  </h2>
                  <p className="text-xs text-slate-400 leading-relaxed mt-1">
                    Sync securely across desks with Firebase or work privately in browser
                    local mode.
                  </p>
                </div>
              </div>
            </section>

            {/* RIGHT COLUMN: Sign Up / Log In Auth Surface */}
            <section className="lg:col-span-5">
              <div className="glass-card rounded-2xl p-6 sm:p-7">
                {/* Segmented Mode Switcher */}
                <div
                  role="tablist"
                  aria-label="Authentication mode"
                  className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-card)] mb-6"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={mode === 'login'}
                    onClick={() => switchMode('login')}
                    className={`py-2 rounded-lg text-xs font-semibold transition cursor-pointer ${
                      mode === 'login'
                        ? 'bg-[var(--bg-elevated)] text-slate-100 border border-[var(--border-card-hover)]'
                        : 'text-slate-400 hover:text-slate-200 border border-transparent'
                    }`}
                  >
                    Log In
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={mode === 'signup'}
                    onClick={() => switchMode('signup')}
                    className={`py-2 rounded-lg text-xs font-semibold transition cursor-pointer ${
                      mode === 'signup'
                        ? 'bg-[var(--bg-elevated)] text-slate-100 border border-[var(--border-card-hover)]'
                        : 'text-slate-400 hover:text-slate-200 border border-transparent'
                    }`}
                  >
                    Sign Up
                  </button>
                </div>

                {/* Auth Heading */}
                <div className="mb-5">
                  <h2 className="text-xl font-bold tracking-tight text-slate-100">
                    {mode === 'login' ? 'Welcome back' : 'Create your trading desk'}
                  </h2>
                  <p className="text-xs text-slate-400 mt-1">
                    {mode === 'login'
                      ? 'Sign in to access your synced trades, accounts, and journal reviews.'
                      : 'Set up your account to sync trades, prop accounts, and payouts in the cloud.'}
                  </p>
                </div>

                {/* Primary Google OAuth CTA */}
                <button
                  type="button"
                  onClick={() => void onGoogleSignIn()}
                  disabled={busy}
                  className="w-full py-2.5 px-4 rounded-xl bg-white hover:bg-neutral-100 disabled:opacity-60 text-neutral-900 border border-slate-300 font-semibold text-sm flex items-center justify-center gap-2.5 transition cursor-pointer"
                >
                  {signingIn ? (
                    <Loader2 className="w-4 h-4 animate-spin text-neutral-700" />
                  ) : (
                    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        fill="#4285F4"
                        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                      />
                    </svg>
                  )}
                  <span>
                    {signingIn
                      ? 'Connecting to Google...'
                      : mode === 'login'
                      ? 'Continue with Google'
                      : 'Sign up with Google'}
                  </span>
                </button>

                {/* Divider */}
                <div className="flex items-center gap-3 my-5">
                  <div className="flex-1 h-px bg-[var(--border-card)]" />
                  <span className="text-[11px] font-mono uppercase tracking-wider text-slate-500">
                    or with email
                  </span>
                  <div className="flex-1 h-px bg-[var(--border-card)]" />
                </div>

                {/* Error / Success Feedback Banners */}
                {activeError && (
                  <div
                    role="alert"
                    className="mb-4 p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-start gap-2 leading-relaxed"
                  >
                    <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                    <span>{activeError}</span>
                  </div>
                )}

                {infoMessage && (
                  <div
                    role="status"
                    className="mb-4 p-3 rounded-xl bg-teal-500/10 border border-teal-500/30 text-teal-300 text-xs flex items-start gap-2 leading-relaxed"
                  >
                    <CheckCircle2 className="w-4 h-4 text-teal-400 shrink-0 mt-0.5" />
                    <span>{infoMessage}</span>
                  </div>
                )}

                {/* Email / Password Form */}
                <form onSubmit={handleSubmit} className="space-y-3.5" noValidate>
                  {mode === 'signup' && (
                    <div>
                      <label
                        htmlFor="auth-display-name"
                        className="block text-xs font-medium text-slate-300 mb-1.5"
                      >
                        Trader Name
                      </label>
                      <div className="relative">
                        <User className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          id="auth-display-name"
                          type="text"
                          value={displayName}
                          onChange={(e) => setDisplayName(e.target.value)}
                          placeholder="e.g. Alex Mercer"
                          autoComplete="name"
                          disabled={busy}
                          className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-card)] focus:border-teal-500/60 focus:outline-none text-sm text-slate-100 placeholder:text-slate-500 transition"
                        />
                      </div>
                    </div>
                  )}

                  <div>
                    <label
                      htmlFor="auth-email"
                      className="block text-xs font-medium text-slate-300 mb-1.5"
                    >
                      Email Address
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="auth-email"
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="trader@desk.com"
                        autoComplete="email"
                        disabled={busy}
                        className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-card)] focus:border-teal-500/60 focus:outline-none text-sm text-slate-100 placeholder:text-slate-500 transition"
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <label
                        htmlFor="auth-password"
                        className="block text-xs font-medium text-slate-300"
                      >
                        Password
                      </label>
                      {mode === 'login' && (
                        <button
                          type="button"
                          onClick={() => void handleForgotPassword()}
                          disabled={busy}
                          className="text-[11px] text-teal-400 hover:text-teal-300 font-medium transition cursor-pointer disabled:opacity-50"
                        >
                          {resetting ? 'Sending...' : 'Forgot password?'}
                        </button>
                      )}
                    </div>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="auth-password"
                        type={showPassword ? 'text' : 'password'}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder={
                          mode === 'signup'
                            ? 'Create a password (min 6 chars)'
                            : 'Enter your password'
                        }
                        autoComplete={
                          mode === 'login' ? 'current-password' : 'new-password'
                        }
                        disabled={busy}
                        className="w-full pl-9 pr-10 py-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-card)] focus:border-teal-500/60 focus:outline-none text-sm text-slate-100 placeholder:text-slate-500 transition"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-500 hover:text-slate-200 transition cursor-pointer"
                      >
                        {showPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  {mode === 'signup' && (
                    <div>
                      <label
                        htmlFor="auth-confirm-password"
                        className="block text-xs font-medium text-slate-300 mb-1.5"
                      >
                        Confirm Password
                      </label>
                      <div className="relative">
                        <Lock className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          id="auth-confirm-password"
                          type={showPassword ? 'text' : 'password'}
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          placeholder="Re-enter your password"
                          autoComplete="new-password"
                          disabled={busy}
                          className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-card)] focus:border-teal-500/60 focus:outline-none text-sm text-slate-100 placeholder:text-slate-500 transition"
                        />
                      </div>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full py-2.5 px-4 rounded-xl bg-teal-500 hover:bg-teal-400 disabled:opacity-60 cta-solid-ink font-semibold text-sm flex items-center justify-center gap-2 transition cursor-pointer mt-1"
                  >
                    {submitting ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>
                          {mode === 'login' ? 'Signing in...' : 'Creating account...'}
                        </span>
                      </>
                    ) : (
                      <>
                        <span>{mode === 'login' ? 'Log In' : 'Create Account'}</span>
                        <ArrowRight className="w-4 h-4" />
                      </>
                    )}
                  </button>
                </form>

                {/* Bottom Actions: Mode Switch + Local Mode */}
                <div className="mt-5 pt-4 border-t border-[var(--border-card)] space-y-3">
                  <p className="text-center text-xs text-slate-400">
                    {mode === 'login' ? (
                      <>
                        New to Aether Quant?{' '}
                        <button
                          type="button"
                          onClick={() => switchMode('signup')}
                          className="text-teal-400 hover:text-teal-300 font-semibold cursor-pointer"
                        >
                          Create an account
                        </button>
                      </>
                    ) : (
                      <>
                        Already have an account?{' '}
                        <button
                          type="button"
                          onClick={() => switchMode('login')}
                          className="text-teal-400 hover:text-teal-300 font-semibold cursor-pointer"
                        >
                          Log in
                        </button>
                      </>
                    )}
                  </p>

                  <button
                    type="button"
                    onClick={onContinueLocal}
                    disabled={busy}
                    className="w-full py-2 px-3 rounded-xl bg-[var(--bg-elevated)] hover:border-[var(--border-card-hover)] border border-[var(--border-card)] text-slate-300 hover:text-slate-100 text-xs font-medium flex items-center justify-center gap-1.5 transition cursor-pointer"
                  >
                    <span>Continue without an account (Local Mode)</span>
                    <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
                  </button>

                  {hasLocalData && (
                    <p className="text-center text-[11px] font-mono text-slate-500">
                      {localSummary?.tradesCount || 0} local trades ·{' '}
                      {localSummary?.accountsCount || 0} accounts cached on this device
                    </p>
                  )}
                </div>
              </div>
            </section>
          </div>
        </div>
      </main>
    </div>
  );
};
