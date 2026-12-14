import React, { useEffect, useState } from 'react';
import { Check, Copy, Layers, ShieldCheck } from 'lucide-react';

interface BrokerConnectionsSettingsProps {
  onOpenConnectModal: (mode: 'tradovate' | 'hyperprop') => void;
  onNotify: (msg: string) => void;
}

interface EnvVarItem {
  key: string;
  label: string;
  requiredFor: string;
}

const ENV_VARS: EnvVarItem[] = [
  {
    key: 'HYPERPROP_API_KEY',
    label: 'HyperProp API Key',
    requiredFor: 'HyperProp 1-click account sync (hpp_... personal or hp_live_... org key)',
  },
  {
    key: 'TRADOVATE_CLIENT_ID',
    label: 'Tradovate OAuth Client ID',
    requiredFor: 'Tradovate OAuth 2.0 popup sign-in',
  },
  {
    key: 'TRADOVATE_CLIENT_SECRET',
    label: 'Tradovate OAuth Client Secret',
    requiredFor: 'Tradovate OAuth 2.0 popup sign-in',
  },
  {
    key: 'TRADOVATE_CID',
    label: 'Tradovate API CID (Optional)',
    requiredFor: 'Direct Tradovate login if required by your Tradovate API plan',
  },
  {
    key: 'TRADOVATE_SEC',
    label: 'Tradovate API Secret (Optional)',
    requiredFor: 'Direct Tradovate login if required by your Tradovate API plan',
  },
];

export function BrokerConnectionsSettings({
  onOpenConnectModal,
  onNotify,
}: BrokerConnectionsSettingsProps) {
  const [callbackUrl, setCallbackUrl] = useState<string>('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/brokers/config')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data?.tradovateCallbackUrl) {
          setCallbackUrl(String(data.tradovateCallbackUrl));
        }
      })
      .catch(() => {
        // Non-blocking
      });
    return () => {
      active = false;
    };
  }, []);

  const handleCopy = (id: string, value: string, label: string) => {
    navigator.clipboard?.writeText(value).then(() => {
      setCopiedKey(id);
      onNotify(`Copied ${label}`);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === id ? null : prev));
      }, 1800);
    });
  };

  return (
    <div className="glass-card rounded-2xl p-6 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-sky-400">
            Broker Connections &amp; Server Environment Variables
          </h2>
          <p className="text-xs text-slate-400 mt-1 max-w-2xl">
            For security and persistence across deployments, broker secrets are stored
            strictly on the server via <strong className="text-slate-200">AI Studio → Settings → Secrets</strong>{' '}
            and are never entered or saved inside the browser. Copy any variable name below to configure it in Secrets.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
          <button
            type="button"
            onClick={() => onOpenConnectModal('tradovate')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 cta-solid-ink font-bold transition"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            Connect Tradovate
          </button>
          <button
            type="button"
            onClick={() => onOpenConnectModal('hyperprop')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-violet-400 hover:bg-violet-300 text-slate-950 cta-solid-ink font-bold transition"
          >
            <Layers className="w-3.5 h-3.5" />
            Sync HyperProp
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 font-mono text-xs">
        {ENV_VARS.map((item) => (
          <div
            key={item.key}
            className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-950/60 border border-slate-800/90"
          >
            <div className="min-w-0">
              <div className="font-bold text-slate-100 truncate">{item.key}</div>
              <div className="text-[11px] text-slate-400 mt-0.5 truncate" title={item.requiredFor}>
                {item.requiredFor}
              </div>
            </div>
            <button
              type="button"
              onClick={() => handleCopy(item.key, item.key, item.key)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 hover:text-white text-[11px] shrink-0 transition"
            >
              {copiedKey === item.key ? (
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
        ))}

        {callbackUrl && (
          <div className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-950/60 border border-sky-500/30">
            <div className="min-w-0">
              <div className="font-bold text-sky-300">Tradovate OAuth Redirect URI</div>
              <div className="text-[11px] text-slate-400 mt-0.5 truncate" title={callbackUrl}>
                {callbackUrl}
              </div>
            </div>
            <button
              type="button"
              onClick={() =>
                handleCopy('callbackUrl', callbackUrl, 'Tradovate Redirect URI')
              }
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-sky-500/40 text-sky-300 hover:text-white text-[11px] shrink-0 transition"
            >
              {copiedKey === 'callbackUrl' ? (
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
    </div>
  );
}
