import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import type { Request, Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const PRIMARY_MODEL = 'gemini-4-hydrogen';
const FALLBACK_MODEL = 'gemini-3.1-flash-lite';

function getGenAIClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || !apiKey.trim()) return null;
  return new GoogleGenAI({
    apiKey: apiKey.trim(),
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function isTransientGeminiError(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err || '');
  const lower = raw.toLowerCase();
  return (
    lower.includes('503') ||
    lower.includes('unavailable') ||
    lower.includes('high demand') ||
    lower.includes('overloaded') ||
    lower.includes('500') ||
    lower.includes('internal') ||
    lower.includes('deadline_exceeded') ||
    lower.includes('econnreset') ||
    lower.includes('etimedout') ||
    lower.includes('fetch failed')
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function generateWithRetry(
  ai: GoogleGenAI,
  params: Omit<Parameters<GoogleGenAI['models']['generateContent']>[0], 'model'>
) {
  const attempts: Array<{ model: string; delayMs: number }> = [
    { model: PRIMARY_MODEL, delayMs: 0 },
    { model: PRIMARY_MODEL, delayMs: 750 },
    { model: FALLBACK_MODEL, delayMs: 900 },
    { model: FALLBACK_MODEL, delayMs: 1200 },
  ];

  let lastErr: unknown;
  for (const attempt of attempts) {
    if (attempt.delayMs > 0) {
      await sleep(attempt.delayMs);
    }
    try {
      return await ai.models.generateContent({
        ...params,
        model: attempt.model,
      });
    } catch (err) {
      lastErr = err;
      if (!isTransientGeminiError(err)) {
        throw err;
      }
    }
  }
  throw lastErr;
}

function classifyGeminiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err || 'Unknown Gemini error');
  const lower = raw.toLowerCase();
  if (lower.includes('403') || lower.includes('permission_denied') || lower.includes('api_key_invalid')) {
    return {
      status: 403,
      message:
        'Gemini API key was rejected. Please verify your GEMINI_API_KEY in Settings > Secrets.',
    };
  }
  if (lower.includes('429') || lower.includes('resource_exhausted') || lower.includes('quota')) {
    return {
      status: 429,
      message:
        'Gemini API quota limit reached. Please retry shortly or select a billing-enabled key in Settings > Secrets.',
    };
  }
  if (
    lower.includes('503') ||
    lower.includes('unavailable') ||
    lower.includes('high demand') ||
    lower.includes('overloaded')
  ) {
    return {
      status: 503,
      message:
        'Jarvis is experiencing a temporary high-demand spike on the AI service. Please click Retry in a moment.',
    };
  }
  if (lower.includes('404') || lower.includes('not_found')) {
    return {
      status: 404,
      message: 'Requested Gemini model could not be reached. Please try again.',
    };
  }
  return {
    status: 500,
    message: 'Jarvis encountered a temporary error while contacting Gemini. Please try again.',
  };
}

function parseJsonResponse(rawText: string) {
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  return JSON.parse(cleaned);
}

// =========================================================================
// BROKER AUTH HELPERS (TRADOVATE OAUTH / DIRECT API & HYPERPROP SYNC)
// =========================================================================
interface DiscoveredBrokerAccount {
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
  drawdownType: 'Trailing EOD' | 'Intraday Trailing' | 'Static';
  status: 'Running' | 'Funded' | 'Passed' | 'Cash Out' | 'Breached';
  active: boolean;
}

const TRADOVATE_LIVE_API = 'https://live.tradovateapi.com/v1';
const TRADOVATE_DEMO_API = 'https://demo.tradovateapi.com/v1';
const TRADOVATE_OAUTH_AUTHORIZE = 'https://trader.tradovate.com/oauth';
const HYPERPROP_API_BASE = 'https://api.hyperprop.com';

const tradovateOAuthStates = new Map<
  string,
  { env: 'demo' | 'live'; redirectUri: string; createdAt: number }
>();
const tradovateOAuthSessions = new Map<
  string,
  { env: 'demo' | 'live'; accounts: DiscoveredBrokerAccount[]; createdAt: number }
>();

function pruneBrokerAuthMaps() {
  const now = Date.now();
  for (const [k, v] of tradovateOAuthStates.entries()) {
    if (now - v.createdAt > 10 * 60 * 1000) tradovateOAuthStates.delete(k);
  }
  for (const [k, v] of tradovateOAuthSessions.entries()) {
    if (now - v.createdAt > 5 * 60 * 1000) tradovateOAuthSessions.delete(k);
  }
}

function getTradovateCallbackUrl(): string {
  const rawAppUrl = (process.env.APP_URL || `http://localhost:${PORT}`).trim();
  const base = rawAppUrl.replace(/\/+$/, '');
  return `${base}/auth/tradovate/callback`;
}

function inferPropFirmFromAccountName(name: string, fallback = 'MyFundedFutures'): string {
  const upper = String(name || '').toUpperCase();
  if (upper.includes('MFFU') || upper.includes('MFF')) return 'MyFundedFutures';
  if (upper.includes('APEX')) return 'Apex Trader Funding';
  if (upper.includes('TOPSTEP') || upper.startsWith('TS-') || upper.startsWith('TSX')) return 'Topstep';
  if (upper.includes('TDFY') || upper.includes('TRADEIFY')) return 'Tradeify';
  if (upper.includes('FTMO')) return 'FTMO';
  if (upper.includes('FUNDEDNEXT') || upper.startsWith('FN-')) return 'FundedNext';
  if (upper.includes('5ERS')) return 'The 5ers';
  if (upper.includes('QT')) return 'QT Funded';
  return fallback;
}

function inferTierFromBalanceOrName(name: string, balance: number): {
  accountSize: number;
  maxDrawdown: number;
  profitTarget: number;
  dailyLossLimit: number;
} {
  const upper = String(name || '').toUpperCase();
  const sizeHint =
    upper.includes('150K') || balance >= 125000
      ? 150000
      : upper.includes('100K') || balance >= 75000
        ? 100000
        : upper.includes('25K') || (balance > 15000 && balance < 35000)
          ? 25000
          : 50000;

  if (sizeHint === 150000) {
    return { accountSize: 150000, maxDrawdown: 4500, profitTarget: 9000, dailyLossLimit: 3000 };
  }
  if (sizeHint === 100000) {
    return { accountSize: 100000, maxDrawdown: 3000, profitTarget: 6000, dailyLossLimit: 2000 };
  }
  if (sizeHint === 25000) {
    return { accountSize: 25000, maxDrawdown: 1500, profitTarget: 1500, dailyLossLimit: 750 };
  }
  return { accountSize: 50000, maxDrawdown: 2000, profitTarget: 3000, dailyLossLimit: 1000 };
}

function inferPhaseAndStatus(
  name: string,
  env: 'demo' | 'live',
  active: boolean
): { phase: string; status: DiscoveredBrokerAccount['status'] } {
  const upper = String(name || '').toUpperCase();
  const isFunded =
    upper.includes('PA') ||
    upper.includes('SIMF') ||
    upper.includes('FUNDED') ||
    upper.includes('SFU') ||
    upper.includes('LIVE');
  if (!active) {
    return { phase: isFunded ? 'Sim Funded / PA' : 'Evaluation Phase 1', status: 'Breached' };
  }
  if (env === 'live' && !upper.includes('DEMO')) {
    return { phase: 'Live Funded', status: 'Funded' };
  }
  if (isFunded) {
    return { phase: 'Sim Funded / PA', status: 'Funded' };
  }
  return { phase: 'Evaluation Phase 1', status: 'Running' };
}

async function fetchTradovateAccountsWithToken(
  env: 'demo' | 'live',
  accessToken: string
): Promise<DiscoveredBrokerAccount[]> {
  const baseUrl = env === 'live' ? TRADOVATE_LIVE_API : TRADOVATE_DEMO_API;
  const listRes = await fetch(`${baseUrl}/account/list`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: 'application/json',
    },
  });

  if (!listRes.ok) {
    const errText = await listRes.text().catch(() => '');
    throw new Error(
      `Tradovate account/list returned HTTP ${listRes.status}${errText ? `: ${errText.slice(0, 180)}` : ''}`
    );
  }

  const rawList = (await listRes.json()) as unknown;
  if (!Array.isArray(rawList)) {
    return [];
  }

  const results: DiscoveredBrokerAccount[] = [];
  for (const item of rawList.slice(0, 30)) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const accId = rec.id !== undefined ? String(rec.id) : '';
    const name = String(rec.name || rec.nickname || `TV-${accId}`).trim();
    const active = rec.active !== false && rec.closed !== true;

    let currentBalance = 0;
    if (accId) {
      try {
        const balRes = await fetch(`${baseUrl}/cashBalance/getcashbalancesnapshot`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({ accountId: Number(accId) || accId }),
        });
        if (balRes.ok) {
          const balData = (await balRes.json()) as Record<string, unknown>;
          const cashVal = Number(
            balData.totalCashValue ?? balData.netLiq ?? balData.amount ?? 0
          );
          if (Number.isFinite(cashVal)) {
            currentBalance = cashVal;
          }
        }
      } catch {
        // Keep 0 if snapshot unavailable
      }
    }

    const tier = inferTierFromBalanceOrName(name, currentBalance);
    const { phase, status } = inferPhaseAndStatus(name, env, active);
    const firm = inferPropFirmFromAccountName(
      name,
      env === 'live' ? 'Personal Live' : 'MyFundedFutures'
    );

    results.push({
      externalId: accId || name,
      name: name.slice(0, 120),
      firm,
      platform: 'Tradovate',
      environment: env,
      phase,
      accountSize: tier.accountSize,
      startingBalance: phase.includes('Funded') ? 0 : tier.accountSize,
      currentBalance: currentBalance || tier.accountSize,
      profitTarget: phase.includes('Funded') ? 0 : tier.profitTarget,
      maxDrawdown: tier.maxDrawdown,
      dailyLossLimit: tier.dailyLossLimit,
      drawdownType: 'Trailing EOD',
      status,
      active,
    });
  }

  return results;
}

function escapeHtmlText(str: string): string {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderOAuthCallbackHtml(
  payload: Record<string, unknown>,
  heading: string,
  subtitle: string
): string {
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Tradovate Authentication</title>
    <style>
      body { margin: 0; font-family: system-ui, sans-serif; background: #0c0c0e; color: #e2e8f0; display: flex; min-height: 100vh; align-items: center; justify-content: center; }
      .box { max-width: 420px; padding: 24px; border-radius: 14px; border: 1px solid #26272b; background: #141417; text-align: center; }
      h1 { font-size: 16px; margin: 0 0 8px; }
      p { font-size: 13px; color: #94a3b8; margin: 0; line-height: 1.5; }
    </style>
  </head>
  <body>
    <div class="box">
      <h1>${escapeHtmlText(heading)}</h1>
      <p>${escapeHtmlText(subtitle)}</p>
    </div>
    <script>
      (function() {
        var msg = ${safeJson};
        if (window.opener) {
          window.opener.postMessage(msg, window.location.origin);
          setTimeout(function() { window.close(); }, 350);
        }
      })();
    </script>
  </body>
</html>`;
}

export const app = express();
app.use((_req, res, next) => {
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  next();
});
app.use(express.json({ limit: '2mb' }));

// POST /api/jarvis/summary — Structured AI Breakdown Summary grounded in real trade telemetry
  app.post('/api/jarvis/summary', async (req: Request, res: Response) => {
    try {
      const ai = getGenAIClient();
      if (!ai) {
        return res.status(503).json({
          error:
            'GEMINI_API_KEY is not configured. Please set it in Settings > Secrets to enable Jarvis.',
        });
      }

      const { accountLabel, snapshot } = req.body ?? {};
      if (!snapshot || typeof snapshot !== 'object') {
        return res.status(400).json({ error: 'Missing breakdown snapshot data.' });
      }

      const serialized = JSON.stringify(snapshot).slice(0, 28000);
      const scope = typeof accountLabel === 'string' && accountLabel.trim()
        ? accountLabel.trim()
        : 'All Accounts';

      const response = await generateWithRetry(ai, {
        contents: `Account Scope: ${scope}\n\nREAL TRADING BREAKDOWN DATA (JSON):\n${serialized}\n\nAnalyze this exact trading breakdown dataset and produce a concise institutional performance summary and concrete improvement plan.`,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          systemInstruction:
            'You are Jarvis, an elite institutional futures trading performance analyst. ' +
            'Strictly use ONLY the exact real numbers, sessions, instruments, strategy tags, entry hours, weekdays, hold durations, contract sizes, and discipline rules provided in the user JSON. ' +
            'Never invent or estimate numbers not present in the JSON. Keep every field crisp, concrete, and directly actionable so the trader can immediately improve their P&L and risk control.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              headline: {
                type: Type.STRING,
                description:
                  'One sharp executive sentence summarizing overall performance & edge.',
              },
              coreEdge: {
                type: Type.STRING,
                description:
                  '2 sentences identifying the strongest winning segments (exact strategy, session, instrument, hour, or direction with real $ and win %).',
              },
              primaryLeak: {
                type: Type.STRING,
                description:
                  '2 sentences pinpointing the biggest P&L leak, losing time/weekday/size/rule break, with exact real $ impact.',
              },
              riskNote: {
                type: Type.STRING,
                description:
                  '1-2 sentences evaluating drawdown, profit factor, avg win vs avg loss, or commission drag using real numbers.',
              },
              actionPlan: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description:
                  'Exactly 3 short, specific, data-backed rules to execute in the next session.',
              },
            },
            required: ['headline', 'coreEdge', 'primaryLeak', 'riskNote', 'actionPlan'],
          },
        },
      });

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        return res.status(502).json({ error: 'Jarvis returned an empty summary response.' });
      }

      const parsed = parseJsonResponse(rawText);
      return res.json({ summary: parsed });
    } catch (err) {
      const { status, message } = classifyGeminiError(err);
      return res.status(status).json({ error: message });
    }
  });

  // POST /api/jarvis/chat — Multi-turn Jarvis Trading Coach grounded in real Breakdown data
  app.post('/api/jarvis/chat', async (req: Request, res: Response) => {
    try {
      const ai = getGenAIClient();
      if (!ai) {
        return res.status(503).json({
          error:
            'GEMINI_API_KEY is not configured. Please set it in Settings > Secrets to enable Jarvis.',
        });
      }

      const { accountLabel, snapshot, history, message } = req.body ?? {};
      const userMessage = typeof message === 'string' ? message.trim() : '';
      if (!userMessage) {
        return res.status(400).json({ error: 'Please enter a question for Jarvis.' });
      }
      if (!snapshot || typeof snapshot !== 'object') {
        return res.status(400).json({ error: 'Missing breakdown snapshot data.' });
      }

      const serialized = JSON.stringify(snapshot).slice(0, 28000);
      const scope = typeof accountLabel === 'string' && accountLabel.trim()
        ? accountLabel.trim()
        : 'All Accounts';

      const safeHistory = Array.isArray(history)
        ? history
            .filter(
              (m: unknown): m is { role: 'user' | 'assistant'; content: string } =>
                Boolean(
                  m &&
                    typeof m === 'object' &&
                    ((m as { role?: string }).role === 'user' ||
                      (m as { role?: string }).role === 'assistant') &&
                    typeof (m as { content?: string }).content === 'string'
                )
            )
            .slice(-10)
        : [];

      const conversationContents = [
        ...safeHistory.map((m) => ({
          role: m.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: m.content.slice(0, 3000) }],
        })),
        {
          role: 'user',
          parts: [{ text: userMessage.slice(0, 2000) }],
        },
      ];

      const systemInstruction =
        `You are Jarvis, a sharp, data-obsessed institutional trading coach inside the trader's Breakdowns analytics terminal.\n` +
        `Active Account Scope: ${scope}\n` +
        `REAL TRADING DATA SNAPSHOT (JSON — single source of truth):\n${serialized}\n\n` +
        `RULES:\n` +
        `1. Ground every single claim directly in the REAL numbers from the JSON snapshot above (cite exact Net P&L $, Win %, trade counts, profit factors, entry hours, weekdays, hold durations, instruments, contract sizes, sessions, strategy tags, and discipline rule Yes/No gaps).\n` +
        `2. Never fabricate trades, dates, or figures that are not in the snapshot. If a category has 0 trades, state that clearly.\n` +
        `3. Structure your answer cleanly using short scannable bullet points and bold key numbers, ending with 1–3 concrete next-session actions the trader can apply immediately.\n` +
        `4. Keep responses concise (under ~220 words unless the user asks for a deep audit), direct, and encouraging without fluff.`;

      const response = await generateWithRetry(ai, {
        contents: conversationContents,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          systemInstruction,
        },
      });

      const reply = (response.text ?? '').trim();
      if (!reply) {
        return res.status(502).json({ error: 'Jarvis returned an empty response.' });
      }

      return res.json({ reply });
    } catch (err) {
      const { status, message } = classifyGeminiError(err);
      return res.status(status).json({ error: message });
    }
  });

  // POST /api/jarvis/review-suggestion — Built-in AI Journal Review Suggestion for Daily & Weekly Reviews
  app.post('/api/jarvis/review-suggestion', async (req: Request, res: Response) => {
    try {
      const ai = getGenAIClient();
      if (!ai) {
        return res.status(503).json({
          error:
            'GEMINI_API_KEY is not configured. Please set it in Settings > Secrets to enable Jarvis.',
        });
      }

      const { kind, periodLabel, startDate, endDate, stats, trades, currentDraft } =
        req.body ?? {};
      const reviewKind = kind === 'weekly' ? 'weekly' : 'daily';
      const label =
        typeof periodLabel === 'string' && periodLabel.trim()
          ? periodLabel.trim()
          : `${startDate || ''} ${endDate && endDate !== startDate ? `to ${endDate}` : ''}`.trim() ||
            'Selected Period';

      const payload = {
        reviewKind,
        periodLabel: label,
        startDate: typeof startDate === 'string' ? startDate : '',
        endDate: typeof endDate === 'string' ? endDate : '',
        stats: stats && typeof stats === 'object' ? stats : {},
        trades: Array.isArray(trades) ? trades.slice(0, 60) : [],
        currentDraft:
          currentDraft && typeof currentDraft === 'object' ? currentDraft : {},
      };

      const serialized = JSON.stringify(payload).slice(0, 26000);

      const response = await generateWithRetry(ai, {
        contents:
          `Generate a ready-to-use ${reviewKind} trading journal review suggestion for ${label} using this exact real execution dataset:\n\n` +
          `${serialized}`,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          systemInstruction:
            'You are Jarvis, an institutional trading performance coach helping a trader write a sharp, honest daily or weekly journal review. ' +
            'Use ONLY the exact real trade statistics, symbols, directions, sessions, hold times, P&L figures, tags, and draft notes provided in the JSON. ' +
            'Never invent trades or numbers. If there are 0 trades, write a concise reflection/preparation template for a no-trade or rest period. ' +
            'Keep the language direct, personal (first-person "I" voice so the trader can copy-paste it directly into their journal), structured, and actionable.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              suggestedTitle: {
                type: Type.STRING,
                description:
                  'A crisp 4-8 word journal headline capturing the session or week.',
              },
              suggestedGrade: {
                type: Type.STRING,
                description: 'One execution grade: A+, A, B, C, or D.',
              },
              suggestedMindset: {
                type: Type.STRING,
                description:
                  'Best-fitting mindset from: Calm & Focused, In The Zone, Cautious, Impatient, Tilted / FOMO, Exhausted.',
              },
              summary: {
                type: Type.STRING,
                description:
                  '2-3 first-person sentences summarizing real P&L, win rate, and execution quality.',
              },
              whatWentWell: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: '2-3 concise bullet points on what worked well using real trade details.',
              },
              areasToImprove: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: '2-3 concise bullet points on leaks, losses, or discipline gaps to tighten.',
              },
              nextSessionFocus: {
                type: Type.STRING,
                description: '1-2 clear, specific rules to follow in the next session or week.',
              },
              copyableReview: {
                type: Type.STRING,
                description:
                  'A clean, plain-text journal review (first-person) combining Summary, What Went Well, Areas to Improve, and Next Focus, ready to copy and paste directly into the journal.',
              },
            },
            required: [
              'suggestedTitle',
              'suggestedGrade',
              'suggestedMindset',
              'summary',
              'whatWentWell',
              'areasToImprove',
              'nextSessionFocus',
              'copyableReview',
            ],
          },
        },
      });

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        return res.status(502).json({ error: 'Jarvis returned an empty review suggestion.' });
      }

      const suggestion = parseJsonResponse(rawText);
      return res.json({ suggestion });
    } catch (err) {
      const { status, message } = classifyGeminiError(err);
      return res.status(status).json({ error: message });
    }
  });

  // =========================================================================
  // BROKER ACCOUNT CONNECTION ROUTES (TRADOVATE OAUTH / DIRECT & HYPERPROP)
  // =========================================================================

  // GET /api/brokers/config — Public capability flags (never exposes secrets)
  app.get('/api/brokers/config', (_req: Request, res: Response) => {
    return res.json({
      tradovateOAuthConfigured: Boolean(
        process.env.TRADOVATE_CLIENT_ID?.trim() &&
          process.env.TRADOVATE_CLIENT_SECRET?.trim()
      ),
      tradovateApiKeyConfigured: Boolean(
        process.env.TRADOVATE_CID?.trim() && process.env.TRADOVATE_SEC?.trim()
      ),
      hyperpropApiConfigured: Boolean(process.env.HYPERPROP_API_KEY?.trim()),
      tradovateCallbackUrl: getTradovateCallbackUrl(),
    });
  });

  // GET /api/tradovate/oauth/url — Returns Tradovate OAuth authorization URL for popup flow
  app.get('/api/tradovate/oauth/url', (req: Request, res: Response) => {
    pruneBrokerAuthMaps();
    const clientId = process.env.TRADOVATE_CLIENT_ID?.trim();
    const clientSecret = process.env.TRADOVATE_CLIENT_SECRET?.trim();
    const callbackUrl = getTradovateCallbackUrl();

    if (!clientId || !clientSecret) {
      return res.status(503).json({
        error:
          'Tradovate OAuth is not configured yet. Add TRADOVATE_CLIENT_ID and TRADOVATE_CLIENT_SECRET in Settings > Secrets, or use Direct Tradovate Login below.',
        callbackUrl,
      });
    }

    const env: 'demo' | 'live' =
      req.query.env === 'live' ? 'live' : 'demo';
    const state = crypto.randomBytes(20).toString('hex');
    tradovateOAuthStates.set(state, {
      env,
      redirectUri: callbackUrl,
      createdAt: Date.now(),
    });

    const params = new URLSearchParams({
      response_type: 'code',
      client_id: clientId,
      redirect_uri: callbackUrl,
      state,
    });

    return res.json({
      url: `${TRADOVATE_OAUTH_AUTHORIZE}?${params.toString()}`,
      callbackUrl,
      env,
    });
  });

  // GET /auth/tradovate/callback — Popup OAuth callback (handles with/without trailing slash)
  const handleTradovateOAuthCallback = async (req: Request, res: Response) => {
    pruneBrokerAuthMaps();
    const code = typeof req.query.code === 'string' ? req.query.code.trim() : '';
    const state = typeof req.query.state === 'string' ? req.query.state.trim() : '';
    const oauthErr = typeof req.query.error === 'string' ? req.query.error.trim() : '';

    if (oauthErr) {
      return res
        .status(400)
        .type('text/html')
        .send(
          renderOAuthCallbackHtml(
            { type: 'TRADOVATE_OAUTH_ERROR', error: `Tradovate denied access: ${oauthErr}` },
            'Tradovate Authorization Cancelled',
            'You can close this window and retry from the Add Account dialog.'
          )
        );
    }

    const stateRecord = state ? tradovateOAuthStates.get(state) : undefined;
    if (!code || !stateRecord) {
      return res
        .status(400)
        .type('text/html')
        .send(
          renderOAuthCallbackHtml(
            {
              type: 'TRADOVATE_OAUTH_ERROR',
              error: 'Invalid or expired Tradovate OAuth session. Please try again.',
            },
            'Authorization Session Expired',
            'Please close this window and click Sign in with Tradovate again.'
          )
        );
    }
    tradovateOAuthStates.delete(state);

    const clientId = process.env.TRADOVATE_CLIENT_ID?.trim();
    const clientSecret = process.env.TRADOVATE_CLIENT_SECRET?.trim();
    if (!clientId || !clientSecret) {
      return res
        .status(503)
        .type('text/html')
        .send(
          renderOAuthCallbackHtml(
            {
              type: 'TRADOVATE_OAUTH_ERROR',
              error: 'Tradovate OAuth credentials are missing on the server.',
            },
            'Configuration Incomplete',
            'Set TRADOVATE_CLIENT_ID and TRADOVATE_CLIENT_SECRET in Settings > Secrets.'
          )
        );
    }

    try {
      const baseUrl =
        stateRecord.env === 'live' ? TRADOVATE_LIVE_API : TRADOVATE_DEMO_API;
      const tokenBody = new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: stateRecord.redirectUri,
      });

      const tokenRes = await fetch(`${baseUrl}/auth/oauthtoken`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Accept: 'application/json',
        },
        body: tokenBody.toString(),
      });

      const tokenData = (await tokenRes.json().catch(() => ({}))) as Record<
        string,
        unknown
      >;
      const accessToken =
        typeof tokenData.access_token === 'string'
          ? tokenData.access_token
          : typeof tokenData.accessToken === 'string'
            ? tokenData.accessToken
            : '';

      if (!tokenRes.ok || !accessToken) {
        const msg =
          String(
            tokenData.error_description ||
              tokenData.errorText ||
              tokenData.error ||
              `Token exchange failed (HTTP ${tokenRes.status})`
          ).slice(0, 200);
        throw new Error(msg);
      }

      const accounts = await fetchTradovateAccountsWithToken(
        stateRecord.env,
        accessToken
      );

      const sessionCode = crypto.randomBytes(20).toString('hex');
      tradovateOAuthSessions.set(sessionCode, {
        env: stateRecord.env,
        accounts,
        createdAt: Date.now(),
      });

      return res
        .status(200)
        .type('text/html')
        .send(
          renderOAuthCallbackHtml(
            {
              type: 'TRADOVATE_OAUTH_SUCCESS',
              sessionCode,
              env: stateRecord.env,
            },
            'Tradovate Connected',
            `Found ${accounts.length} account(s). Returning to your journal…`
          )
        );
    } catch (err) {
      const errMsg =
        err instanceof Error
          ? err.message.slice(0, 220)
          : 'Failed to complete Tradovate OAuth authentication.';
      return res
        .status(502)
        .type('text/html')
        .send(
          renderOAuthCallbackHtml(
            { type: 'TRADOVATE_OAUTH_ERROR', error: errMsg },
            'Tradovate Auth Failed',
            errMsg
          )
        );
    }
  };

  app.get(
    ['/auth/tradovate/callback', '/auth/tradovate/callback/'],
    handleTradovateOAuthCallback
  );

  // POST /api/tradovate/oauth/session — One-time redemption of discovered Tradovate accounts
  app.post('/api/tradovate/oauth/session', (req: Request, res: Response) => {
    pruneBrokerAuthMaps();
    const sessionCode =
      typeof req.body?.sessionCode === 'string' ? req.body.sessionCode.trim() : '';
    if (!sessionCode) {
      return res.status(400).json({ error: 'Missing OAuth session code.' });
    }
    const session = tradovateOAuthSessions.get(sessionCode);
    if (!session) {
      return res
        .status(404)
        .json({ error: 'Tradovate OAuth session expired. Please reconnect.' });
    }
    tradovateOAuthSessions.delete(sessionCode);
    return res.json({ env: session.env, accounts: session.accounts });
  });

  // POST /api/tradovate/connect — Direct Tradovate API auth proxy (/v1/auth/accesstokenrequest)
  app.post('/api/tradovate/connect', async (req: Request, res: Response) => {
    try {
      const username =
        typeof req.body?.username === 'string' ? req.body.username.trim() : '';
      const password =
        typeof req.body?.password === 'string' ? req.body.password : '';
      const env: 'demo' | 'live' = req.body?.env === 'live' ? 'live' : 'demo';

      if (!username || !password) {
        return res.status(400).json({
          error: 'Please enter your Tradovate username and password.',
        });
      }

      const baseUrl = env === 'live' ? TRADOVATE_LIVE_API : TRADOVATE_DEMO_API;
      const authPayload: Record<string, unknown> = {
        name: username,
        password,
        appId: process.env.TRADOVATE_APP_ID?.trim() || 'AetherQuant',
        appVersion: '1.0',
        deviceId: crypto.randomUUID(),
      };

      const envCid = process.env.TRADOVATE_CID?.trim();
      const envSec = process.env.TRADOVATE_SEC?.trim();
      if (envCid && Number.isFinite(Number(envCid))) {
        authPayload.cid = Number(envCid);
      }
      if (envSec) {
        authPayload.sec = envSec;
      }

      const authRes = await fetch(`${baseUrl}/auth/accesstokenrequest`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify(authPayload),
      });

      const authData = (await authRes.json().catch(() => ({}))) as Record<
        string,
        unknown
      >;

      if (authData['p-ticket']) {
        return res.status(403).json({
          error:
            'Tradovate requested a security verification challenge (p-ticket). Please sign in via Tradovate OAuth or verify your device in Tradovate Web Trader first.',
        });
      }

      const accessToken =
        typeof authData.accessToken === 'string' ? authData.accessToken : '';
      if (!authRes.ok || !accessToken) {
        const detail = String(
          authData.errorText ||
            authData.message ||
            'Invalid credentials or API access not enabled on this Tradovate account.'
        );
        return res.status(authRes.status >= 400 ? authRes.status : 401).json({
          error: detail,
        });
      }

      const accounts = await fetchTradovateAccountsWithToken(env, accessToken);
      return res.json({ env, accounts });
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Could not reach Tradovate API right now.';
      return res.status(502).json({ error: message });
    }
  });

  // POST /api/hyperprop/accounts — Server-side HyperProp Trade & Platform API sync
  app.post('/api/hyperprop/accounts', async (_req: Request, res: Response) => {
    const apiKey = process.env.HYPERPROP_API_KEY?.trim();
    if (!apiKey) {
      return res.status(503).json({
        error:
          'HYPERPROP_API_KEY is not configured yet. Add your HyperProp Personal API key (hpp_...) or Organization key (hp_live_...) in Settings > Secrets, or add your HyperProp account below via Quick Setup / CSV.',
      });
    }

    const extractAccountRecords = (payload: unknown): Record<string, unknown>[] => {
      const toObjList = (arr: unknown): Record<string, unknown>[] =>
        Array.isArray(arr)
          ? arr.filter(
              (item): item is Record<string, unknown> =>
                Boolean(item) && typeof item === 'object'
            )
          : [];

      const looksLikeAccount = (obj: Record<string, unknown>): boolean =>
        Boolean(
          obj.id ||
            obj.account_id ||
            obj.accountId ||
            obj.account_number ||
            obj.accountNumber ||
            obj.name ||
            obj.account_name ||
            obj.accountName ||
            obj.balance !== undefined ||
            obj.current_balance !== undefined ||
            obj.currentBalance !== undefined
        );

      if (Array.isArray(payload)) return toObjList(payload);
      if (!payload || typeof payload !== 'object') return [];

      const rec = payload as Record<string, unknown>;
      for (const k of ['accounts', 'tradingAccounts', 'trading_accounts', 'items', 'results']) {
        if (Array.isArray(rec[k])) return toObjList(rec[k]);
      }

      if (rec.data !== undefined && rec.data !== null) {
        if (Array.isArray(rec.data)) return toObjList(rec.data);
        if (typeof rec.data === 'object') {
          const inner = rec.data as Record<string, unknown>;
          for (const k of ['accounts', 'tradingAccounts', 'trading_accounts', 'items', 'results']) {
            if (Array.isArray(inner[k])) return toObjList(inner[k]);
          }
          if (inner.account && typeof inner.account === 'object') {
            return [inner.account as Record<string, unknown>];
          }
          if (looksLikeAccount(inner)) return [inner];
        }
      }

      if (rec.account && typeof rec.account === 'object') {
        return [rec.account as Record<string, unknown>];
      }
      if (looksLikeAccount(rec)) return [rec];
      return [];
    };

    const pickNum = (...vals: unknown[]): number | undefined => {
      for (const v of vals) {
        if (v === undefined || v === null || v === '') continue;
        const n = Number(v);
        if (Number.isFinite(n)) return n;
      }
      return undefined;
    };

    const normalizeHyperPropAccounts = (
      records: Record<string, unknown>[]
    ): DiscoveredBrokerAccount[] => {
      const results: DiscoveredBrokerAccount[] = [];
      for (const rec of records.slice(0, 50)) {
        const plan =
          rec.plan && typeof rec.plan === 'object'
            ? (rec.plan as Record<string, unknown>)
            : {};
        const rules =
          rec.rules && typeof rec.rules === 'object'
            ? (rec.rules as Record<string, unknown>)
            : {};
        const org =
          rec.organization && typeof rec.organization === 'object'
            ? (rec.organization as Record<string, unknown>)
            : {};

        const extId = String(
          rec.id ?? rec.account_id ?? rec.accountId ?? rec.uuid ?? ''
        ).trim();
        const name = String(
          rec.name ??
            rec.account_name ??
            rec.accountName ??
            rec.display_name ??
            rec.displayName ??
            rec.account_number ??
            rec.accountNumber ??
            extId ??
            'HYPERPROP-ACC'
        ).trim();

        const currentBal = pickNum(
          rec.current_balance,
          rec.currentBalance,
          rec.balance,
          rec.equity,
          rec.cash_balance,
          rec.cashBalance
        );
        const initialBal = pickNum(
          rec.initial_balance,
          rec.initialBalance,
          rec.starting_balance,
          rec.startingBalance,
          rec.account_size,
          rec.accountSize,
          plan.account_size,
          plan.accountSize,
          plan.initial_balance,
          plan.initialBalance,
          currentBal
        );
        const tier = inferTierFromBalanceOrName(
          name,
          initialBal ?? currentBal ?? 50000
        );

        const rawStatus = String(
          rec.status ?? rec.state ?? rec.account_status ?? 'running'
        ).toLowerCase();
        const rawType = String(
          rec.account_type ??
            rec.accountType ??
            rec.phase ??
            rec.stage ??
            plan.type ??
            ''
        ).toLowerCase();

        const status: DiscoveredBrokerAccount['status'] =
          rawStatus.includes('fail') ||
          rawStatus.includes('breach') ||
          rawStatus.includes('liquidat') ||
          rawStatus.includes('expired')
            ? 'Breached'
            : rawStatus.includes('pass')
              ? 'Passed'
              : rawStatus.includes('fund') ||
                  rawType.includes('funded') ||
                  rawType.includes('live') ||
                  rawType.includes('pa')
                ? 'Funded'
                : 'Running';

        const phase =
          rawType.includes('live')
            ? 'Live Funded'
            : status === 'Funded' ||
                rawType.includes('fund') ||
                rawType.includes('sim_funded') ||
                rawType.includes('pa')
              ? 'Sim Funded / PA'
              : rawType.includes('phase 2') || rawType.includes('phase_2')
                ? 'Evaluation Phase 2'
                : 'Evaluation Phase 1';

        const accountSize =
          pickNum(
            rec.account_size,
            rec.accountSize,
            plan.account_size,
            plan.accountSize,
            initialBal
          ) ?? tier.accountSize;
        const startingBalance = phase.includes('Funded')
          ? 0
          : initialBal ?? accountSize;
        const balance = currentBal ?? startingBalance;
        const profitTarget =
          pickNum(
            rec.profit_target,
            rec.profitTarget,
            rules.profit_target,
            rules.profitTarget,
            plan.profit_target,
            plan.profitTarget
          ) ?? (phase.includes('Funded') ? 0 : tier.profitTarget);
        const maxDrawdown = Math.abs(
          pickNum(
            rec.max_drawdown,
            rec.maxDrawdown,
            rec.max_loss_limit,
            rec.maxLossLimit,
            rules.max_drawdown,
            rules.maxDrawdown,
            rules.max_loss_limit,
            rules.maxLossLimit,
            plan.max_drawdown,
            plan.maxDrawdown
          ) ?? tier.maxDrawdown
        );
        const dailyLossLimit = Math.abs(
          pickNum(
            rec.daily_loss_limit,
            rec.dailyLossLimit,
            rules.daily_loss_limit,
            rules.dailyLossLimit,
            plan.daily_loss_limit,
            plan.dailyLossLimit
          ) ?? tier.dailyLossLimit
        );

        const rawDdType = String(
          rec.drawdown_type ??
            rec.drawdownType ??
            rules.drawdown_type ??
            rules.drawdownType ??
            ''
        ).toLowerCase();
        const drawdownType: DiscoveredBrokerAccount['drawdownType'] =
          rawDdType.includes('static')
            ? 'Static'
            : rawDdType.includes('intraday') || rawDdType.includes('realtime')
              ? 'Intraday Trailing'
              : 'Trailing EOD';

        const firm = String(
          rec.firm ??
            rec.firm_name ??
            rec.firmName ??
            rec.organization_name ??
            rec.organizationName ??
            org.name ??
            inferPropFirmFromAccountName(name, 'MyFundedFutures')
        )
          .trim()
          .slice(0, 120);

        results.push({
          externalId: extId || name,
          name: name.slice(0, 120),
          firm: firm || 'MyFundedFutures',
          platform: 'HyperProp',
          environment: phase === 'Live Funded' ? 'live' : 'demo',
          phase,
          accountSize,
          startingBalance,
          currentBalance: balance,
          profitTarget,
          maxDrawdown,
          dailyLossLimit,
          drawdownType,
          status,
          active: status !== 'Breached',
        });
      }
      return results;
    };

    const tryTradePersonalApi = async (): Promise<{
      ok: boolean;
      status: number;
      error?: string;
      accounts?: DiscoveredBrokerAccount[];
    }> => {
      try {
        const sessionRes = await fetch(
          `${HYPERPROP_API_BASE}/trade/api-keys/session`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Accept: 'application/json',
            },
            body: JSON.stringify({ api_key: apiKey }),
          }
        );

        const sessionBody = (await sessionRes.json().catch(() => null)) as
          | Record<string, unknown>
          | null;

        if (!sessionRes.ok) {
          const detail = String(
            sessionBody?.error ||
              sessionBody?.message ||
              `HTTP ${sessionRes.status}`
          ).slice(0, 180);
          return {
            ok: false,
            status: sessionRes.status,
            error: `HyperProp session exchange failed (${sessionRes.status}): ${detail}`,
          };
        }

        const innerData =
          sessionBody?.data && typeof sessionBody.data === 'object'
            ? (sessionBody.data as Record<string, unknown>)
            : {};
        const jwt = String(
          innerData.token ??
            innerData.access_token ??
            innerData.accessToken ??
            innerData.jwt ??
            innerData.session_token ??
            innerData.sessionToken ??
            sessionBody?.token ??
            sessionBody?.access_token ??
            sessionBody?.accessToken ??
            sessionBody?.jwt ??
            sessionBody?.session_token ??
            sessionBody?.sessionToken ??
            ''
        ).trim();

        if (!jwt) {
          return {
            ok: false,
            status: 502,
            error: 'HyperProp session succeeded but did not return a session token.',
          };
        }

        for (const ep of ['/trade/accounts', '/trade/account']) {
          const accRes = await fetch(`${HYPERPROP_API_BASE}${ep}`, {
            method: 'GET',
            headers: {
              Authorization: `Bearer ${jwt}`,
              Accept: 'application/json',
            },
          });
          if (!accRes.ok) {
            if (ep === '/trade/account') {
              const txt = await accRes.text().catch(() => '');
              return {
                ok: false,
                status: accRes.status,
                error: `HyperProp Trade API (${ep}) responded with HTTP ${accRes.status}${txt ? `: ${txt.slice(0, 140)}` : ''}`,
              };
            }
            continue;
          }
          const payload = await accRes.json().catch(() => null);
          const records = extractAccountRecords(payload);
          if (records.length > 0 || ep === '/trade/account') {
            return {
              ok: true,
              status: 200,
              accounts: normalizeHyperPropAccounts(records),
            };
          }
        }

        return { ok: true, status: 200, accounts: [] };
      } catch (err) {
        return {
          ok: false,
          status: 502,
          error:
            err instanceof Error
              ? err.message
              : 'Network error contacting HyperProp Trade API.',
        };
      }
    };

    const tryPlatformOrgApi = async (): Promise<{
      ok: boolean;
      status: number;
      error?: string;
      accounts?: DiscoveredBrokerAccount[];
    }> => {
      try {
        const hpRes = await fetch(
          `${HYPERPROP_API_BASE}/platform/v1/organization/trading-accounts`,
          {
            method: 'GET',
            headers: {
              'X-API-Key': apiKey,
              Accept: 'application/json',
            },
          }
        );

        if (!hpRes.ok) {
          const text = await hpRes.text().catch(() => '');
          return {
            ok: false,
            status: hpRes.status,
            error: `HyperProp Platform API responded with HTTP ${hpRes.status}${text ? `: ${text.slice(0, 140)}` : ''}`,
          };
        }

        const payload = await hpRes.json().catch(() => null);
        const records = extractAccountRecords(payload);
        return {
          ok: true,
          status: 200,
          accounts: normalizeHyperPropAccounts(records),
        };
      } catch (err) {
        return {
          ok: false,
          status: 502,
          error:
            err instanceof Error
              ? err.message
              : 'Network error contacting HyperProp Platform API.',
        };
      }
    };

    const isOrgKey =
      apiKey.startsWith('hp_live_') || apiKey.startsWith('hp_test_');
    const primary = isOrgKey
      ? await tryPlatformOrgApi()
      : await tryTradePersonalApi();

    if (primary.ok) {
      return res.json({ accounts: primary.accounts ?? [] });
    }

    // Secondary fallback in case a key prefix didn't match the expected API surface
    const fallback = isOrgKey
      ? await tryTradePersonalApi()
      : await tryPlatformOrgApi();

    if (fallback.ok) {
      return res.json({ accounts: fallback.accounts ?? [] });
    }

    const finalStatus = primary.status >= 400 ? primary.status : 502;
    return res.status(finalStatus).json({
      error:
        primary.error ||
        fallback.error ||
        'Unable to retrieve accounts from HyperProp API.',
    });
  });

  // POST /api/hyperprop/trades — Server-side HyperProp Trade API historical trades sync
  app.post('/api/hyperprop/trades', async (req: Request, res: Response) => {
    const apiKey = process.env.HYPERPROP_API_KEY?.trim();
    if (!apiKey) {
      return res.status(503).json({
        error:
          'HYPERPROP_API_KEY is not configured yet. Add your HyperProp Personal API key (hpp_...) in AI Studio → Settings → Secrets.',
      });
    }

    const requestedNames: string[] = Array.isArray(req.body?.accountNames)
      ? req.body.accountNames
          .map((n: unknown) => String(n || '').trim())
          .filter(Boolean)
      : [];
    const requestedIds: string[] = Array.isArray(req.body?.accountIds)
      ? req.body.accountIds
          .map((n: unknown) => String(n || '').trim())
          .filter(Boolean)
      : [];
    const requestedLimit = Math.min(
      Math.max(Number(req.body?.limit) || 500, 10),
      2000
    );

    const pickNum = (...vals: unknown[]): number | undefined => {
      for (const v of vals) {
        if (v === undefined || v === null || v === '') continue;
        const n = Number(v);
        if (Number.isFinite(n)) return n;
      }
      return undefined;
    };

    const extractList = (
      payload: unknown,
      keys: string[]
    ): Record<string, unknown>[] => {
      const toObjs = (arr: unknown): Record<string, unknown>[] =>
        Array.isArray(arr)
          ? arr.filter(
              (x): x is Record<string, unknown> =>
                Boolean(x) && typeof x === 'object'
            )
          : [];
      if (Array.isArray(payload)) return toObjs(payload);
      if (!payload || typeof payload !== 'object') return [];
      const rec = payload as Record<string, unknown>;
      for (const k of keys) {
        if (Array.isArray(rec[k])) return toObjs(rec[k]);
      }
      if (rec.data !== undefined && rec.data !== null) {
        if (Array.isArray(rec.data)) return toObjs(rec.data);
        if (typeof rec.data === 'object') {
          const inner = rec.data as Record<string, unknown>;
          for (const k of keys) {
            if (Array.isArray(inner[k])) return toObjs(inner[k]);
          }
        }
      }
      return [];
    };

    const normalizeInstrumentSymbol = (raw: string): string => {
      const clean = raw.trim().toUpperCase().replace(/^\/+/, '');
      if (!clean) return 'MNQ';
      const stripped = clean.replace(/[FGHJKMNQUVXZ]\d{1,2}$/, '');
      if (stripped.startsWith('MNQ')) return 'MNQ';
      if (stripped.startsWith('NQ')) return 'NQ';
      if (stripped.startsWith('MES')) return 'MES';
      if (stripped.startsWith('ES')) return 'ES';
      if (stripped.startsWith('MYM')) return 'MYM';
      if (stripped.startsWith('YM')) return 'YM';
      if (stripped.startsWith('M2K')) return 'M2K';
      if (stripped.startsWith('RTY')) return 'RTY';
      if (stripped.startsWith('MGC')) return 'MGC';
      if (stripped.startsWith('GC')) return 'GC';
      if (stripped.startsWith('MCL')) return 'MCL';
      if (stripped.startsWith('CL')) return 'CL';
      return stripped || clean;
    };

    const parseIsoParts = (
      raw: unknown
    ): { date: string; time: string; epoch: number } => {
      if (typeof raw === 'number' && Number.isFinite(raw)) {
        const ms = raw > 1e12 ? raw : raw * 1000;
        const d = new Date(ms);
        if (!isNaN(d.getTime())) {
          const iso = d.toISOString();
          return {
            date: iso.slice(0, 10),
            time: iso.slice(11, 19),
            epoch: d.getTime(),
          };
        }
      }
      const s = String(raw ?? '').trim();
      if (s) {
        const d = new Date(s);
        if (!isNaN(d.getTime())) {
          const iso = d.toISOString();
          return {
            date: iso.slice(0, 10),
            time: iso.slice(11, 19),
            epoch: d.getTime(),
          };
        }
      }
      const now = new Date();
      const iso = now.toISOString();
      return { date: iso.slice(0, 10), time: iso.slice(11, 19), epoch: 0 };
    };

    const inferSessionFromUtcTime = (hhmmss: string): string => {
      const hh = Number(hhmmss.slice(0, 2));
      if (!Number.isFinite(hh)) return 'NY AM';
      // Approximate ET = UTC-4/5; standard sessions
      const et = (hh - 4 + 24) % 24;
      if (et >= 8 && et < 12) return 'NY AM';
      if (et >= 12 && et < 17) return 'NY PM';
      if (et >= 2 && et < 8) return 'London';
      return 'Asian';
    };

    try {
      // 1. Exchange Personal API key for Trade API Bearer JWT
      const sessionRes = await fetch(
        `${HYPERPROP_API_BASE}/trade/api-keys/session`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({ api_key: apiKey }),
        }
      );
      const sessionBody = (await sessionRes.json().catch(() => null)) as
        | Record<string, unknown>
        | null;

      if (!sessionRes.ok) {
        const detail = String(
          sessionBody?.error || sessionBody?.message || `HTTP ${sessionRes.status}`
        ).slice(0, 180);
        return res.status(sessionRes.status >= 400 ? sessionRes.status : 401).json({
          error: `HyperProp session exchange failed (${sessionRes.status}): ${detail}`,
        });
      }

      const innerData =
        sessionBody?.data && typeof sessionBody.data === 'object'
          ? (sessionBody.data as Record<string, unknown>)
          : {};
      const jwt = String(
        innerData.token ??
          innerData.access_token ??
          innerData.accessToken ??
          innerData.jwt ??
          innerData.session_token ??
          innerData.sessionToken ??
          sessionBody?.token ??
          sessionBody?.access_token ??
          sessionBody?.accessToken ??
          sessionBody?.jwt ??
          ''
      ).trim();

      if (!jwt) {
        return res.status(502).json({
          error: 'HyperProp session succeeded but did not return a session token.',
        });
      }

      // 2. Fetch accounts to map HyperProp account_id <-> account name
      const idToName = new Map<string, string>();
      const nameToId = new Map<string, string>();
      const accRes = await fetch(`${HYPERPROP_API_BASE}/trade/accounts`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${jwt}`,
          Accept: 'application/json',
        },
      });
      if (accRes.ok) {
        const accPayload = await accRes.json().catch(() => null);
        const accRecords = extractList(accPayload, [
          'accounts',
          'trading_accounts',
          'tradingAccounts',
          'items',
          'results',
        ]);
        for (const rec of accRecords) {
          const aid = String(
            rec.id ?? rec.account_id ?? rec.accountId ?? ''
          ).trim();
          const aname = String(
            rec.name ??
              rec.account_name ??
              rec.accountName ??
              rec.account_number ??
              rec.accountNumber ??
              aid
          ).trim();
          if (aid && aname) {
            idToName.set(aid, aname);
            nameToId.set(aname.toLowerCase(), aid);
          }
        }
      }

      // Resolve target account IDs if user filtered by specific account names/IDs
      const targetAccountIds = new Set<string>(requestedIds);
      for (const rn of requestedNames) {
        const foundId = nameToId.get(rn.toLowerCase());
        if (foundId) targetAccountIds.add(foundId);
      }

      // 3A. Try HyperProp MCP get_journal_trades (returns full historical journal trades per account)
      const rawTrades: Record<string, unknown>[] = [];
      const seenRawKeys = new Set<string>();
      let mcpJournalTradesCount = 0;

      const pushRawTrades = (
        items: Record<string, unknown>[],
        fallbackAccId?: string
      ): number => {
        let added = 0;
        for (const item of items) {
          const aid = String(
            item.account_id ??
              item.accountId ??
              item.trading_account_id ??
              item.tradingAccountId ??
              fallbackAccId ??
              ''
          ).trim();
          const rawId = String(
            item.id ??
              item.trade_id ??
              item.tradeId ??
              item.execution_id ??
              `${aid}|${item.symbol || item.contract || ''}|${item.entry_time || item.entryTime || item.opened_at || item.openedAt || item.created_at || item.timestamp || ''}|${item.exit_time || item.exitTime || item.closed_at || item.closedAt || ''}|${item.net_pnl ?? item.netPnl ?? item.realized_pnl ?? item.pnl ?? ''}`
          );
          if (seenRawKeys.has(rawId)) continue;
          seenRawKeys.add(rawId);
          rawTrades.push(aid ? { ...item, _resolvedAccountId: aid } : item);
          added += 1;
        }
        return added;
      };

      const callMcpRpc = async (
        method: string,
        params: Record<string, unknown>,
        rpcId: number,
        sessionId?: string
      ): Promise<{ json: Record<string, unknown> | null; sessionId?: string }> => {
        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
          Accept: 'application/json, text/event-stream',
          'X-API-Key': apiKey,
        };
        if (sessionId) headers['Mcp-Session-Id'] = sessionId;

        const r = await fetch(`${HYPERPROP_API_BASE}/platform/v1/mcp`, {
          method: 'POST',
          headers,
          body: JSON.stringify({ jsonrpc: '2.0', id: rpcId, method, params }),
        });
        const nextSession =
          r.headers.get('mcp-session-id') ||
          r.headers.get('Mcp-Session-Id') ||
          sessionId;
        if (!r.ok) return { json: null, sessionId: nextSession };

        const ctype = (r.headers.get('content-type') || '').toLowerCase();
        const text = await r.text();
        if (ctype.includes('text/event-stream') || text.startsWith('event:') || text.includes('\ndata:')) {
          const dataLines = text
            .split('\n')
            .filter((line) => line.startsWith('data:'))
            .map((line) => line.slice(5).trim())
            .filter(Boolean);
          for (let i = dataLines.length - 1; i >= 0; i--) {
            try {
              const parsed = JSON.parse(dataLines[i]) as Record<string, unknown>;
              return { json: parsed, sessionId: nextSession };
            } catch {
              // try previous SSE frame
            }
          }
          return { json: null, sessionId: nextSession };
        }
        try {
          return {
            json: JSON.parse(text) as Record<string, unknown>,
            sessionId: nextSession,
          };
        } catch {
          return { json: null, sessionId: nextSession };
        }
      };

      const extractMcpToolPayload = (rpcJson: Record<string, unknown> | null): unknown => {
        if (!rpcJson) return null;
        const result = rpcJson.result as Record<string, unknown> | undefined;
        if (!result) return null;
        if (result.structuredContent !== undefined) return result.structuredContent;
        const content = Array.isArray(result.content) ? result.content : [];
        for (const block of content) {
          if (
            block &&
            typeof block === 'object' &&
            typeof (block as Record<string, unknown>).text === 'string'
          ) {
            const rawText = String((block as Record<string, unknown>).text).trim();
            try {
              return JSON.parse(rawText);
            } catch {
              // not JSON
            }
          }
        }
        return result;
      };

      try {
        const initRes = await callMcpRpc(
          'initialize',
          {
            protocolVersion: '2024-11-05',
            capabilities: {},
            clientInfo: { name: 'aether-quant', version: '1.0.0' },
          },
          1
        );
        const mcpSessionId = initRes.sessionId;
        const listRes = await callMcpRpc('tools/list', {}, 2, mcpSessionId);
        const toolsArr = Array.isArray(
          (listRes.json?.result as Record<string, unknown> | undefined)?.tools
        )
          ? ((listRes.json?.result as Record<string, unknown>).tools as Array<
              Record<string, unknown>
            >)
          : [];

        const journalTool = toolsArr.find(
          (t) => String(t.name || '') === 'get_journal_trades'
        );

        if (journalTool) {
          const schemaProps =
            journalTool.inputSchema &&
            typeof journalTool.inputSchema === 'object' &&
            (journalTool.inputSchema as Record<string, unknown>).properties &&
            typeof (journalTool.inputSchema as Record<string, unknown>).properties === 'object'
              ? Object.keys(
                  (journalTool.inputSchema as Record<string, unknown>)
                    .properties as Record<string, unknown>
                )
              : [];

          const accParamKey =
            schemaProps.find((k) =>
              ['account_id', 'accountId', 'trading_account_id', 'tradingAccountId', 'account'].includes(k)
            ) || 'account_id';
          const limitParamKey =
            schemaProps.find((k) => ['limit', 'pageSize', 'page_size', 'per_page'].includes(k)) ||
            'limit';
          const offsetParamKey = schemaProps.find((k) =>
            ['offset', 'skip'].includes(k)
          );
          const pageParamKey = schemaProps.find((k) => k === 'page');

          const queryMcpJournal = async (accountId?: string) => {
            const pageSize = Math.min(requestedLimit, 200);
            const maxPages = 5;
            let rpcCounter = 10;

            for (let page = 0; page < maxPages; page++) {
              const args: Record<string, unknown> = {};
              if (accountId) args[accParamKey] = accountId;
              if (schemaProps.length === 0 || schemaProps.includes(limitParamKey)) {
                args[limitParamKey] = pageSize;
              }
              if (page > 0) {
                if (offsetParamKey) args[offsetParamKey] = page * pageSize;
                else if (pageParamKey) args[pageParamKey] = page + 1;
                else break;
              }

              const callRes = await callMcpRpc(
                'tools/call',
                { name: 'get_journal_trades', arguments: args },
                rpcCounter++,
                mcpSessionId
              );
              const payload = extractMcpToolPayload(callRes.json);
              const items = extractList(payload, [
                'trades',
                'journal_trades',
                'journalTrades',
                'closed_trades',
                'closedTrades',
                'items',
                'results',
              ]);
              const added = pushRawTrades(items, accountId);
              mcpJournalTradesCount += added;
              if (items.length < pageSize || added === 0) break;
            }
          };

          if (targetAccountIds.size > 0) {
            const idsToQuery = Array.from(targetAccountIds).slice(0, 20);
            for (const aid of idsToQuery) {
              await queryMcpJournal(aid);
            }
          } else {
            await queryMcpJournal();
            if (mcpJournalTradesCount === 0 && idToName.size > 0) {
              const idsToQuery = Array.from(idToName.keys()).slice(0, 15);
              for (const aid of idsToQuery) {
                await queryMcpJournal(aid);
              }
            }
          }
        }
      } catch {
        // Non-fatal: fall through to /trade/trades
      }

      // 3B. Also fetch from /trade/trades if MCP returned no records (or for live session fills)
      const fetchTradesPaginated = async (accountId?: string) => {
        const pageSize = Math.min(requestedLimit, 500);
        const maxPages = 4; // up to 2,000 fills per account
        let totalAdded = 0;
        let lastOk = false;

        for (let page = 0; page < maxPages; page++) {
          const q = new URLSearchParams({ limit: String(pageSize) });
          if (accountId) q.set('account_id', accountId);
          if (page > 0) q.set('offset', String(page * pageSize));

          const r = await fetch(
            `${HYPERPROP_API_BASE}/trade/trades?${q.toString()}`,
            {
              method: 'GET',
              headers: {
                Authorization: `Bearer ${jwt}`,
                Accept: 'application/json',
              },
            }
          );
          if (!r.ok) break;
          lastOk = true;
          const payload = await r.json().catch(() => null);
          const list = extractList(payload, [
            'trades',
            'fills',
            'executions',
            'history',
            'items',
            'results',
          ]);
          const added = pushRawTrades(list, accountId);
          totalAdded += added;
          if (list.length < pageSize || added === 0) break;
        }
        return { ok: lastOk, count: totalAdded };
      };

      if (mcpJournalTradesCount === 0) {
        if (targetAccountIds.size > 0) {
          const idsToQuery = Array.from(targetAccountIds).slice(0, 25);
          for (const aid of idsToQuery) {
            await fetchTradesPaginated(aid);
          }
        } else {
          const globalRes = await fetchTradesPaginated();
          if ((!globalRes.ok || globalRes.count === 0) && idToName.size > 0) {
            const idsToQuery = Array.from(idToName.keys()).slice(0, 25);
            for (const aid of idsToQuery) {
              await fetchTradesPaginated(aid);
            }
          }
        }
      }

      // 4. Separate pre-aggregated round-turns vs raw execution fills and consolidate fills
      const requestedNameSet = new Set(
        requestedNames.map((n) => n.toLowerCase())
      );

      interface FillEvent {
        id: string;
        account: string;
        rawSymbol: string;
        instrument: string;
        side: 'BUY' | 'SELL';
        qty: number;
        price: number;
        realizedPnl: number;
        fees: number;
        date: string;
        time: string;
        epoch: number;
      }

      const preAggregatedTrades: Array<Record<string, unknown>> = [];
      const fillsByGroup = new Map<string, FillEvent[]>();

      rawTrades.forEach((rec, idx) => {
        const aid = String(
          rec._resolvedAccountId ??
            rec.account_id ??
            rec.accountId ??
            rec.trading_account_id ??
            ''
        ).trim();
        const accountName = String(
          (aid && idToName.get(aid)) ||
            rec.account_name ||
            rec.accountName ||
            rec.account ||
            aid ||
            'HyperProp'
        ).trim();

        if (
          requestedNameSet.size > 0 &&
          !requestedNameSet.has(accountName.toLowerCase()) &&
          (!aid || !targetAccountIds.has(aid))
        ) {
          return;
        }

        const rawSymbol = String(
          rec.contract ??
            rec.symbol ??
            rec.instrument ??
            rec.ticker ??
            rec.product ??
            'MNQ'
        ).trim();
        const instrument = normalizeInstrumentSymbol(rawSymbol);

        const explicitEntry = pickNum(
          rec.entry_price,
          rec.entryPrice,
          rec.open_price,
          rec.openPrice
        );
        const explicitExit = pickNum(
          rec.exit_price,
          rec.exitPrice,
          rec.close_price,
          rec.closePrice
        );

        // If record already has both entry_price and exit_price, keep as round-turn
        if (explicitEntry !== undefined && explicitExit !== undefined) {
          const rawSide = String(
            rec.side ?? rec.direction ?? rec.dir ?? 'LONG'
          )
            .trim()
            .toUpperCase();
          const dir: 'LONG' | 'SHORT' =
            rawSide.includes('SHORT') ||
            rawSide === 'SELL' ||
            rawSide === 'S' ||
            rawSide === '-1'
              ? 'SHORT'
              : 'LONG';
          const qty = Math.max(
            1,
            Math.abs(pickNum(rec.quantity, rec.qty, rec.size) ?? 1)
          );
          const entryTs = parseIsoParts(
            rec.entry_time ??
              rec.entry_time_utc ??
              rec.entryTime ??
              rec.opened_at ??
              rec.created_at
          );
          const exitTs = parseIsoParts(
            rec.exit_time ??
              rec.exit_time_utc ??
              rec.exitTime ??
              rec.closed_at ??
              rec.entry_time
          );
          const holdSeconds =
            entryTs.epoch > 0 && exitTs.epoch >= entryTs.epoch
              ? Math.round((exitTs.epoch - entryTs.epoch) / 1000)
              : Math.round(
                  pickNum(rec.duration_seconds, rec.hold_seconds, rec.duration) ?? 0
                );
          const feeVal = pickNum(rec.fees, rec.fee) ?? 0;
          const commVal = pickNum(rec.commission, rec.commissions) ?? 0;
          const fees = +(Math.abs(feeVal) + Math.abs(commVal)).toFixed(2);
          const rawGross = pickNum(
            rec.gross_pnl,
            rec.grossPnl,
            rec.realized_pnl,
            rec.pnl
          );
          const rawNet = pickNum(rec.net_pnl, rec.netPnl);
          const netPnl =
            rawNet !== undefined
              ? +rawNet.toFixed(2)
              : rawGross !== undefined
                ? +(rawGross - fees).toFixed(2)
                : 0;
          const grossPnl =
            rawGross !== undefined
              ? +rawGross.toFixed(2)
              : +(netPnl + fees).toFixed(2);
          const extId = String(rec.id ?? rec.trade_id ?? idx).replace(
            /[^a-zA-Z0-9_-]/g,
            ''
          );

          preAggregatedTrades.push({
            id: `hp-${extId}`,
            date: entryTs.date,
            entryTime: entryTs.time,
            exitTime: exitTs.time,
            holdSeconds,
            session: inferSessionFromUtcTime(entryTs.time),
            tags: ['HyperProp API'],
            account: accountName,
            instrument,
            dir,
            qty,
            avgEntry: explicitEntry,
            avgExit: explicitExit,
            grossPnl,
            fees,
            netPnl,
            mae: Math.abs(pickNum(rec.mae) ?? 0),
            mfe: Math.abs(pickNum(rec.mfe) ?? 0),
            plannedSl: 0,
            plannedTp: 0,
            plannedRisk: 0,
            plannedReward: 0,
            plannedRR: 0,
            rMultiple: 0,
            rating: 0,
            rules: {},
            notes: `Synced from HyperProp API (${rawSymbol})`,
            screenshots: [],
          });
          return;
        }

        // Otherwise, this is a raw execution fill leg — group by account + symbol
        const rawSide = String(
          rec.side ?? rec.direction ?? rec.order_side ?? 'BUY'
        )
          .trim()
          .toUpperCase();
        const side: 'BUY' | 'SELL' =
          rawSide.includes('SELL') ||
          rawSide.includes('SHORT') ||
          rawSide === 'S' ||
          rawSide === '-1'
            ? 'SELL'
            : 'BUY';
        const qty = Math.max(
          1,
          Math.abs(
            pickNum(
              rec.quantity,
              rec.qty,
              rec.size,
              rec.filled_qty,
              rec.contracts
            ) ?? 1
          )
        );
        const price =
          pickNum(
            rec.price,
            rec.fill_price,
            rec.fillPrice,
            rec.execution_price,
            rec.avg_price
          ) ?? 0;
        const ts = parseIsoParts(
          rec.executed_at ??
            rec.executedAt ??
            rec.timestamp ??
            rec.created_at ??
            rec.createdAt ??
            rec.time
        );
        const feeVal = pickNum(rec.fees, rec.fee) ?? 0;
        const commVal = pickNum(rec.commission, rec.commissions) ?? 0;
        const fees = Math.abs(feeVal) + Math.abs(commVal);
        const realizedPnl =
          pickNum(
            rec.realized_pnl,
            rec.realizedPnl,
            rec.gross_pnl,
            rec.grossPnl,
            rec.pnl
          ) ?? 0;
        const fillId = String(rec.id ?? rec.trade_id ?? idx).replace(
          /[^a-zA-Z0-9_-]/g,
          ''
        );

        const groupKey = `${accountName}::${rawSymbol}`;
        const arr = fillsByGroup.get(groupKey) || [];
        arr.push({
          id: fillId,
          account: accountName,
          rawSymbol,
          instrument,
          side,
          qty,
          price,
          realizedPnl,
          fees,
          date: ts.date,
          time: ts.time,
          epoch: ts.epoch,
        });
        fillsByGroup.set(groupKey, arr);
      });

      const getPointValue = (inst: string): number => {
        if (inst === 'MNQ') return 2;
        if (inst === 'NQ') return 20;
        if (inst === 'MES') return 5;
        if (inst === 'ES') return 50;
        if (inst === 'MYM') return 0.5;
        if (inst === 'YM') return 5;
        if (inst === 'M2K') return 5;
        if (inst === 'RTY') return 50;
        if (inst === 'MGC') return 10;
        if (inst === 'GC') return 100;
        if (inst === 'MCL') return 100;
        if (inst === 'CL') return 1000;
        return 1;
      };

      const consolidatedTrades: Array<Record<string, unknown>> = [
        ...preAggregatedTrades,
      ];

      // Position-lifecycle consolidation per (account, contract)
      for (const fills of fillsByGroup.values()) {
        fills.sort((a, b) => a.epoch - b.epoch || a.id.localeCompare(b.id));

        let posSigned = 0; // >0 LONG, <0 SHORT
        let dir: 'LONG' | 'SHORT' = 'LONG';
        let entryQtyTotal = 0;
        let entryNotional = 0;
        let exitQtyTotal = 0;
        let exitNotional = 0;
        let grossPnlAccum = 0;
        let feesAccum = 0;
        let hasExplicitRealizedPnl = false;
        let firstEntryFill: FillEvent | null = null;
        let lastExitFill: FillEvent | null = null;

        const flushCompletedTrade = () => {
          if (!firstEntryFill || exitQtyTotal <= 0) return;
          const exitRef = lastExitFill || firstEntryFill;
          const avgEntry =
            entryQtyTotal > 0 ? +(entryNotional / entryQtyTotal).toFixed(4) : 0;
          const avgExit =
            exitQtyTotal > 0 ? +(exitNotional / exitQtyTotal).toFixed(4) : avgEntry;
          const totalFees = +feesAccum.toFixed(2);
          const computedGross = hasExplicitRealizedPnl
            ? +grossPnlAccum.toFixed(2)
            : +(
                (dir === 'LONG' ? avgExit - avgEntry : avgEntry - avgExit) *
                exitQtyTotal *
                getPointValue(firstEntryFill.instrument)
              ).toFixed(2);
          const netPnl = +(computedGross - totalFees).toFixed(2);
          const holdSeconds =
            firstEntryFill.epoch > 0 && exitRef.epoch >= firstEntryFill.epoch
              ? Math.round((exitRef.epoch - firstEntryFill.epoch) / 1000)
              : 0;

          const shortStartId = firstEntryFill.id.slice(0, 12);
          const shortEndId = exitRef.id.slice(0, 12);

          consolidatedTrades.push({
            id: `hp-rt-${shortStartId}-${shortEndId}`,
            date: firstEntryFill.date,
            entryTime: firstEntryFill.time,
            exitTime: exitRef.time,
            holdSeconds,
            session: inferSessionFromUtcTime(firstEntryFill.time),
            tags: ['HyperProp API'],
            account: firstEntryFill.account,
            instrument: firstEntryFill.instrument,
            dir,
            qty: exitQtyTotal,
            avgEntry,
            avgExit,
            grossPnl: computedGross,
            fees: totalFees,
            netPnl,
            mae: 0,
            mfe: 0,
            plannedSl: 0,
            plannedTp: 0,
            plannedRisk: 0,
            plannedReward: 0,
            plannedRR: 0,
            rMultiple: 0,
            rating: 0,
            rules: {},
            notes: `Synced from HyperProp API (${firstEntryFill.rawSymbol})`,
            screenshots: [],
          });

          // Reset accumulator
          entryQtyTotal = 0;
          entryNotional = 0;
          exitQtyTotal = 0;
          exitNotional = 0;
          grossPnlAccum = 0;
          feesAccum = 0;
          hasExplicitRealizedPnl = false;
          firstEntryFill = null;
          lastExitFill = null;
        };

        for (const fill of fills) {
          const signedQty = fill.side === 'BUY' ? fill.qty : -fill.qty;

          if (posSigned === 0) {
            // Opening a brand-new position
            posSigned = signedQty;
            dir = signedQty > 0 ? 'LONG' : 'SHORT';
            firstEntryFill = fill;
            entryQtyTotal = fill.qty;
            entryNotional = fill.price * fill.qty;
            feesAccum = fill.fees;
          } else if (Math.sign(posSigned) === Math.sign(signedQty)) {
            // Scaling into existing position
            posSigned += signedQty;
            entryQtyTotal += fill.qty;
            entryNotional += fill.price * fill.qty;
            feesAccum += fill.fees;
          } else {
            // Reducing, closing, or reversing existing position
            const openAbs = Math.abs(posSigned);
            const closeQty = Math.min(openAbs, fill.qty);
            const ratio = closeQty / fill.qty;
            const closeFee = fill.fees * ratio;
            const closePnl = fill.realizedPnl * ratio;

            exitQtyTotal += closeQty;
            exitNotional += fill.price * closeQty;
            feesAccum += closeFee;
            if (Math.abs(fill.realizedPnl) > 0) {
              hasExplicitRealizedPnl = true;
              grossPnlAccum += closePnl;
            }
            lastExitFill = fill;
            posSigned += signedQty;

            if (posSigned === 0) {
              flushCompletedTrade();
            } else if (Math.sign(posSigned) === Math.sign(signedQty)) {
              // Position flipped direction — flush closed trade and open reverse position
              flushCompletedTrade();
              const remQty = fill.qty - closeQty;
              if (remQty > 0) {
                dir = signedQty > 0 ? 'LONG' : 'SHORT';
                firstEntryFill = fill;
                entryQtyTotal = remQty;
                entryNotional = fill.price * remQty;
                feesAccum = fill.fees * (1 - ratio);
              }
            }
          }
        }

        // If a position was partially closed and still open at end of history, emit closed portion
        if (exitQtyTotal > 0 && firstEntryFill) {
          flushCompletedTrade();
        }
      }

      consolidatedTrades.sort((a, b) => {
        const dCmp = String(b.date || '').localeCompare(String(a.date || ''));
        if (dCmp !== 0) return dCmp;
        return String(b.entryTime || '').localeCompare(String(a.entryTime || ''));
      });

      return res.json({
        trades: consolidatedTrades,
        rawFillsCount: rawTrades.length,
        totalFetched: consolidatedTrades.length,
        accountsScanned:
          targetAccountIds.size > 0
            ? Math.min(targetAccountIds.size, 25)
            : Math.max(1, Math.min(idToName.size, 25)),
      });
    } catch (err) {
      return res.status(502).json({
        error:
          err instanceof Error
            ? err.message
            : 'Network error fetching trade history from HyperProp API.',
      });
    }
  });

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });

    // In Vite 8 middleware mode with HMR/WS disabled, /@vite/client still attempts
    // a WebSocket connection on port 24678. Serve a clean WebSocket-free shim with
    // full CSS style injection (updateStyle/removeStyle) and no-op HMR hooks.
    app.get('/@vite/client', (_req, res) => {
      res.type('application/javascript').send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  }
  style.textContent = content;
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptDeps() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    invalidate() {},
    decline() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url, queryToInject) {
  if (!url.startsWith('.') && !url.startsWith('/')) return url;
  const pathname = url.replace(/[?#].*$/, '');
  const { search, hash } = new URL(url, 'http://vite.dev');
  return pathname + '?' + queryToInject + (search ? '&' + search.slice(1) : '') + hash;
}
export class ErrorOverlay extends HTMLElement {}
`);
    });

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

if (!process.env.VERCEL) {
  void startServer();
}

export default app;
