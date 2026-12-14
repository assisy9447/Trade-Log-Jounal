import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  LayoutDashboard,
  Palette,
  RotateCcw,
  Sliders,
} from 'lucide-react';
import {
  BreakdownViewMode,
  DashboardLayoutConfig,
  DashboardSectionId,
  ThemeId,
  UiPreferences,
} from '../types';
import {
  CUSTOM_SURFACE_PRESETS,
  DEFAULT_DASHBOARD_LAYOUT,
  DEFAULT_UI_PREFS,
  normalizeHex,
  PNL_COLOR_COMBOS,
} from '../utils/themeEngine';

export interface ThemeOptionItem {
  id: ThemeId;
  name: string;
  desc: string;
  swatches: [string, string, string];
}

interface ThemeAndDashboardSettingsProps {
  uiPrefs: UiPreferences;
  setUiPrefs: React.Dispatch<React.SetStateAction<UiPreferences>>;
  themeOptions: ThemeOptionItem[];
  onSyncBreakdownView: (view: BreakdownViewMode) => void;
  onSyncChartUnit: (unit: '$' | 'R') => void;
  onOpenDashboard: () => void;
  onNotify: (msg: string) => void;
  section?: 'all' | 'themes' | 'layout';
}

const SECTION_META: Record<
  DashboardSectionId,
  { title: string; desc: string }
> = {
  gauges: {
    title: 'Top KPI Gauges Strip',
    desc: 'Wins, Day Wins, Profit Factor & Avg Win/Loss cards',
  },
  calendarEval: {
    title: 'P&L Calendar & Evaluation',
    desc: 'Monthly P&L heat calendar and account evaluation telemetry',
  },
  equityPerf: {
    title: 'Equity Curve & Daily Performance',
    desc: 'Cumulative equity area chart and daily P&L bar series',
  },
  analytics: {
    title: 'Analytics Strip',
    desc: 'Performance score radar, contract volume & drawdown curve',
  },
  tradesTable: {
    title: 'Recent Trades Table',
    desc: 'Paginated execution table with CSV export',
  },
  insights: {
    title: 'Strategy & Prop Accounts Drawer',
    desc: 'Collapsible strategy tags, sessions & quick prop account cards',
  },
};

function HexColorControl({
  label,
  sub,
  value,
  onChange,
}: {
  label: string;
  sub: string;
  value: string;
  onChange: (hex: string) => void;
}) {
  const [draft, setDraft] = useState(value);
  const [editing, setEditing] = useState(false);

  const displayed = editing ? draft : value;

  const commitDraft = (raw: string) => {
    const clean = raw.trim().replace(/^#/, '');
    if (/^[0-9a-fA-F]{6}$/.test(clean) || /^[0-9a-fA-F]{3}$/.test(clean)) {
      const normalized = normalizeHex(clean, value);
      onChange(normalized);
      setDraft(normalized);
    } else {
      setDraft(value);
    }
    setEditing(false);
  };

  return (
    <div className="p-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-card)] flex items-center justify-between gap-3">
      <div className="min-w-0">
        <div className="text-xs font-semibold text-slate-100 truncate">
          {label}
        </div>
        <div className="text-[11px] text-slate-500 truncate mt-0.5">{sub}</div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <label className="relative w-8 h-8 rounded-lg border border-[var(--border-card-hover)] overflow-hidden cursor-pointer shrink-0">
          <input
            type="color"
            aria-label={label}
            value={normalizeHex(value, '#14B8A6')}
            onChange={(e) => {
              const next = e.target.value.toUpperCase();
              setDraft(next);
              onChange(next);
            }}
            className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
          />
          <span
            className="block w-full h-full"
            style={{ backgroundColor: normalizeHex(value, '#14B8A6') }}
          />
        </label>

        <input
          type="text"
          value={displayed}
          onFocus={() => {
            setDraft(value);
            setEditing(true);
          }}
          onChange={(e) => {
            const v = e.target.value;
            setDraft(v);
            const clean = v.trim().replace(/^#/, '');
            if (/^[0-9a-fA-F]{6}$/.test(clean)) {
              onChange(`#${clean.toUpperCase()}`);
            }
          }}
          onBlur={() => commitDraft(draft)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              commitDraft(draft);
              (e.target as HTMLInputElement).blur();
            }
          }}
          maxLength={7}
          spellCheck={false}
          className="w-[84px] bg-[var(--bg-elevated)] border border-[var(--border-card)] focus:border-teal-500/60 rounded-lg px-2 py-1.5 font-mono text-xs text-slate-100 uppercase focus:outline-none"
        />
      </div>
    </div>
  );
}

function MiniToggle({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={onChange}
      className={`inline-flex items-center gap-2 px-2.5 py-1 rounded-lg border text-[11px] font-medium transition cursor-pointer ${
        checked
          ? 'bg-teal-500/12 border-teal-500/40 text-teal-300'
          : 'bg-[var(--bg-canvas)] border-[var(--border-card)] text-slate-500 hover:text-slate-300'
      }`}
    >
      <span
        className={`w-1.5 h-1.5 rounded-full ${
          checked ? 'bg-teal-400' : 'bg-slate-600'
        }`}
      />
      <span>{label}</span>
    </button>
  );
}

export function ThemeAndDashboardSettings({
  uiPrefs,
  setUiPrefs,
  themeOptions,
  onSyncBreakdownView,
  onSyncChartUnit,
  onOpenDashboard,
  onNotify,
  section = 'all',
}: ThemeAndDashboardSettingsProps) {
  const showThemes = section === 'all' || section === 'themes';
  const showLayout = section === 'all' || section === 'layout';
  const layout = uiPrefs.dashboardLayout;

  const updateLayout = (
    updater: (prev: DashboardLayoutConfig) => DashboardLayoutConfig
  ) => {
    setUiPrefs((prev) => ({
      ...prev,
      dashboardLayout: updater(prev.dashboardLayout),
    }));
  };

  const moveSection = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= layout.order.length) return;
    updateLayout((prev) => {
      const nextOrder = [...prev.order];
      const [moved] = nextOrder.splice(index, 1);
      nextOrder.splice(target, 0, moved);
      return { ...prev, order: nextOrder };
    });
  };

  const applyPnlCombo = (profit: string, loss: string, name: string) => {
    setUiPrefs((prev) => ({
      ...prev,
      profitColor: profit,
      lossColor: loss,
    }));
    onNotify(`P&L colors set to ${name} (${profit} / ${loss})`);
  };

  const applySurfacePreset = (
    bgCanvas: string,
    bgCard: string,
    accent: string,
    name: string
  ) => {
    setUiPrefs((prev) => ({
      ...prev,
      customSurfaceEnabled: true,
      customBgCanvas: bgCanvas,
      customBgCard: bgCard,
      customAccent: accent,
    }));
    onNotify(`Surface preset "${name}" applied`);
  };

  const handleResetTheme = () => {
    setUiPrefs((prev) => ({
      ...DEFAULT_UI_PREFS,
      dashboardLayout: prev.dashboardLayout,
    }));
    onSyncBreakdownView(DEFAULT_UI_PREFS.defaultBreakdownView);
    onSyncChartUnit(DEFAULT_UI_PREFS.defaultChartUnit);
    onNotify('Theme & colors reset to defaults');
  };

  const handleResetDashboardLayout = () => {
    updateLayout(() => DEFAULT_DASHBOARD_LAYOUT);
    onNotify('Dashboard layout reset to default order');
  };

  const isSectionVisible = (id: DashboardSectionId): boolean => {
    switch (id) {
      case 'gauges':
        return layout.showGauges;
      case 'calendarEval':
        return layout.showCalendar || layout.showEvaluation;
      case 'equityPerf':
        return layout.showEquityCurve || layout.showDailyPerformance;
      case 'analytics':
        return (
          layout.showPerformanceScore ||
          layout.showVolume ||
          layout.showDrawdown
        );
      case 'tradesTable':
        return layout.showTradesTable;
      case 'insights':
        return layout.showSecondaryInsights;
    }
  };

  const toggleWholeSection = (id: DashboardSectionId) => {
    const currentlyOn = isSectionVisible(id);
    const next = !currentlyOn;
    updateLayout((prev) => {
      switch (id) {
        case 'gauges':
          return { ...prev, showGauges: next };
        case 'calendarEval':
          return { ...prev, showCalendar: next, showEvaluation: next };
        case 'equityPerf':
          return {
            ...prev,
            showEquityCurve: next,
            showDailyPerformance: next,
          };
        case 'analytics':
          return {
            ...prev,
            showPerformanceScore: next,
            showVolume: next,
            showDrawdown: next,
          };
        case 'tradesTable':
          return { ...prev, showTradesTable: next };
        case 'insights':
          return { ...prev, showSecondaryInsights: next };
      }
    });
  };

  return (
    <div className="space-y-4">
      {showThemes && (
      <>
      {/* SECTION 1: PROFIT (GREEN) & LOSS (RED) COLOR STUDIO */}
      <div className="glass-card rounded-xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[var(--border-card)]">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-card)] flex items-center justify-center text-teal-400">
              <Palette className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-100">
                Profit &amp; Loss Signal Colors
              </h2>
              <p className="text-xs text-slate-400">
                Pick a preset combo (like #00BCD4 Cyan &amp; #FF9800 Orange) or choose custom colors for wins and losses across all charts, gauges, and tables.
              </p>
            </div>
          </div>

          {/* Live Preview Pill */}
          <div className="flex items-center gap-2.5 px-3 py-1.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-card)] font-mono text-xs tabular-nums">
            <span className="inline-flex items-center gap-1.5 text-teal-400 font-semibold">
              <span
                className="w-2 h-2 rounded-full"
                style={{ backgroundColor: uiPrefs.profitColor }}
              />
              +$2,450
            </span>
            <span className="text-slate-600">/</span>
            <span className="inline-flex items-center gap-1.5 text-rose-400 font-semibold">
              <span
                className="w-2 h-2 rounded-full"
                style={{ backgroundColor: uiPrefs.lossColor }}
              />
              -$640
            </span>
          </div>
        </div>

        {/* Curated P&L Combos Grid */}
        <div>
          <div className="text-[11px] font-medium uppercase tracking-[0.1em] text-slate-500 mb-2.5">
            Color Combos
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {PNL_COLOR_COMBOS.map((combo) => {
              const isSelected =
                uiPrefs.profitColor.toUpperCase() ===
                  combo.profit.toUpperCase() &&
                uiPrefs.lossColor.toUpperCase() === combo.loss.toUpperCase();
              return (
                <button
                  key={combo.id}
                  type="button"
                  onClick={() =>
                    applyPnlCombo(combo.profit, combo.loss, combo.name)
                  }
                  className={`text-left p-3.5 rounded-xl border transition cursor-pointer flex flex-col gap-2.5 ${
                    isSelected
                      ? 'bg-[var(--bg-elevated)] border-teal-500/60'
                      : 'bg-[var(--bg-canvas)] border-[var(--border-card)] hover:border-[var(--border-card-hover)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className="w-5 h-5 rounded-md border border-white/10"
                        style={{ backgroundColor: combo.profit }}
                        title={`Profit: ${combo.profit}`}
                      />
                      <span
                        className="w-5 h-5 rounded-md border border-white/10"
                        style={{ backgroundColor: combo.loss }}
                        title={`Loss: ${combo.loss}`}
                      />
                      <span className="font-mono text-[10px] text-slate-400">
                        {combo.profit} · {combo.loss}
                      </span>
                    </div>
                    {isSelected && (
                      <span className="w-5 h-5 rounded-full bg-teal-500/20 text-teal-300 flex items-center justify-center shrink-0">
                        <Check className="w-3 h-3" />
                      </span>
                    )}
                  </div>
                  <div>
                    <div className="text-xs font-semibold text-slate-100">
                      {combo.name}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                      {combo.desc}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Custom Profit & Loss Hex Pickers */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
          <HexColorControl
            label="Profit / Green Color"
            sub="Wins, longs, positive equity & target progress"
            value={uiPrefs.profitColor}
            onChange={(hex) =>
              setUiPrefs((prev) => ({ ...prev, profitColor: hex }))
            }
          />
          <HexColorControl
            label="Loss / Red Color"
            sub="Losses, shorts, drawdown & breached states"
            value={uiPrefs.lossColor}
            onChange={(hex) =>
              setUiPrefs((prev) => ({ ...prev, lossColor: hex }))
            }
          />
        </div>
      </div>

      {/* SECTION 2: THEME & CUSTOM SURFACE BUILDER */}
      <div className="glass-card rounded-xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[var(--border-card)]">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-card)] flex items-center justify-center text-slate-200">
              <Sliders className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-100">
                Theme &amp; Background Builder
              </h2>
              <p className="text-xs text-slate-400">
                Select a base preset or build your own custom background, card surface, and accent colors.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleResetTheme}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--bg-elevated)] hover:bg-zinc-800 border border-[var(--border-card)] text-xs text-slate-300 hover:text-white transition cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Theme</span>
          </button>
        </div>

        {/* Base Theme Preset Cards */}
        <div>
          <div className="text-[11px] font-medium uppercase tracking-[0.1em] text-slate-500 mb-2.5">
            Base Themes
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
            {themeOptions.map((tOpt) => {
              const isActive =
                !uiPrefs.customSurfaceEnabled && uiPrefs.theme === tOpt.id;
              return (
                <button
                  key={tOpt.id}
                  type="button"
                  onClick={() => {
                    setUiPrefs((prev) => ({
                      ...prev,
                      theme: tOpt.id,
                      customSurfaceEnabled: false,
                    }));
                    onNotify(`Theme switched to ${tOpt.name}`);
                  }}
                  className={`text-left p-3.5 rounded-xl border transition cursor-pointer flex flex-col justify-between gap-3 ${
                    isActive
                      ? 'bg-[var(--bg-elevated)] border-teal-500/60'
                      : 'bg-[var(--bg-canvas)] border-[var(--border-card)] hover:border-[var(--border-card-hover)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      {tOpt.swatches.map((hex, i) => (
                        <span
                          key={i}
                          className="w-4 h-4 rounded-full border border-white/15"
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                    </div>
                    {isActive && (
                      <span className="text-[10px] font-mono font-semibold text-teal-400">
                        Active
                      </span>
                    )}
                  </div>
                  <div>
                    <div className="text-xs font-semibold text-slate-100">
                      {tOpt.name}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                      {tOpt.desc}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Custom Background & Surface Picker Studio */}
        <div className="pt-4 border-t border-[var(--border-card)] space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-xs font-semibold text-slate-100">
                Custom Background &amp; Card Surface Builder
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                Pick exact canvas, card, and accent colors — sidebar, borders, and text contrast adapt automatically.
              </div>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={uiPrefs.customSurfaceEnabled}
              onClick={() =>
                setUiPrefs((prev) => ({
                  ...prev,
                  customSurfaceEnabled: !prev.customSurfaceEnabled,
                }))
              }
              className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-medium transition cursor-pointer ${
                uiPrefs.customSurfaceEnabled
                  ? 'bg-teal-500/12 border-teal-500/45 text-teal-300'
                  : 'bg-[var(--bg-canvas)] border-[var(--border-card)] text-slate-400 hover:text-slate-200'
              }`}
            >
              <span>
                {uiPrefs.customSurfaceEnabled
                  ? 'Custom Surface ON'
                  : 'Enable Custom Surface'}
              </span>
              <span
                className={`relative inline-flex h-4 w-7 shrink-0 items-center rounded-full transition-colors ${
                  uiPrefs.customSurfaceEnabled ? 'bg-teal-500' : 'bg-slate-700'
                }`}
              >
                <span
                  className={`inline-block h-3 w-3 rounded-full bg-white transition-transform ${
                    uiPrefs.customSurfaceEnabled
                      ? 'translate-x-3.5'
                      : 'translate-x-0.5'
                  }`}
                />
              </span>
            </button>
          </div>

          {/* Quick Surface Swatch Chips */}
          <div className="flex flex-wrap items-center gap-2">
            {CUSTOM_SURFACE_PRESETS.map((sp) => {
              const isMatch =
                uiPrefs.customSurfaceEnabled &&
                uiPrefs.customBgCanvas.toUpperCase() ===
                  sp.bgCanvas.toUpperCase() &&
                uiPrefs.customBgCard.toUpperCase() === sp.bgCard.toUpperCase();
              return (
                <button
                  key={sp.id}
                  type="button"
                  onClick={() =>
                    applySurfacePreset(sp.bgCanvas, sp.bgCard, sp.accent, sp.name)
                  }
                  className={`inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg border text-xs transition cursor-pointer ${
                    isMatch
                      ? 'bg-[var(--bg-elevated)] border-teal-500/50 text-slate-100 font-medium'
                      : 'bg-[var(--bg-canvas)] border-[var(--border-card)] hover:border-[var(--border-card-hover)] text-slate-300'
                  }`}
                >
                  <span className="inline-flex items-center -space-x-1">
                    <span
                      className="w-3.5 h-3.5 rounded-full border border-white/20"
                      style={{ backgroundColor: sp.bgCanvas }}
                    />
                    <span
                      className="w-3.5 h-3.5 rounded-full border border-white/20"
                      style={{ backgroundColor: sp.bgCard }}
                    />
                  </span>
                  <span>{sp.name}</span>
                </button>
              );
            })}
          </div>

          {/* Three Surface Pickers */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <HexColorControl
              label="App Background"
              sub="Main workspace canvas"
              value={uiPrefs.customBgCanvas}
              onChange={(hex) =>
                setUiPrefs((prev) => ({
                  ...prev,
                  customSurfaceEnabled: true,
                  customBgCanvas: hex,
                }))
              }
            />
            <HexColorControl
              label="Card Surface"
              sub="Dashboard cards & panels"
              value={uiPrefs.customBgCard}
              onChange={(hex) =>
                setUiPrefs((prev) => ({
                  ...prev,
                  customSurfaceEnabled: true,
                  customBgCard: hex,
                }))
              }
            />
            <HexColorControl
              label="Primary Accent"
              sub="Highlights & focus borders"
              value={uiPrefs.customAccent}
              onChange={(hex) =>
                setUiPrefs((prev) => ({
                  ...prev,
                  customSurfaceEnabled: true,
                  customAccent: hex,
                }))
              }
            />
          </div>
        </div>

        {/* Surface & Styling Preferences Row */}
        <div
          className={`pt-4 border-t border-[var(--border-card)] grid grid-cols-1 sm:grid-cols-2 ${
            section === 'all' ? 'lg:grid-cols-5' : 'lg:grid-cols-3'
          } gap-3 text-xs`}
        >
          <div className="flex items-center justify-between gap-2 p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-card)]">
            <div>
              <div className="font-semibold text-slate-200">Card Radius</div>
              <div className="text-[10px] text-slate-500">Corner roundness</div>
            </div>
            <select
              aria-label="Card radius"
              value={uiPrefs.cardRadius}
              onChange={(e) =>
                setUiPrefs((prev) => ({
                  ...prev,
                  cardRadius: e.target.value as UiPreferences['cardRadius'],
                }))
              }
              className="bg-[var(--bg-elevated)] border border-[var(--border-card)] rounded-lg px-2 py-1 text-slate-200 font-medium text-[11px] focus:outline-none"
            >
              <option value="sharp">Sharp</option>
              <option value="standard">Standard</option>
              <option value="rounded">Rounded</option>
            </select>
          </div>

          <div className="flex items-center justify-between gap-2 p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-card)]">
            <div>
              <div className="font-semibold text-slate-200">Grid Canvas</div>
              <div className="text-[10px] text-slate-500">Background grid</div>
            </div>
            <button
              type="button"
              onClick={() =>
                setUiPrefs((prev) => ({ ...prev, showGrid: !prev.showGrid }))
              }
              className={`px-2.5 py-1 rounded-lg border font-mono font-semibold text-[11px] transition cursor-pointer ${
                uiPrefs.showGrid
                  ? 'bg-teal-500/15 text-teal-300 border-teal-500/40'
                  : 'bg-[var(--bg-elevated)] text-slate-400 border-[var(--border-card)]'
              }`}
            >
              {uiPrefs.showGrid ? 'ON' : 'OFF'}
            </button>
          </div>

          <div className="flex items-center justify-between gap-2 p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-card)]">
            <div>
              <div className="font-semibold text-slate-200">Table Density</div>
              <div className="text-[10px] text-slate-500">Row spacing</div>
            </div>
            <button
              type="button"
              onClick={() =>
                setUiPrefs((prev) => ({
                  ...prev,
                  compactTables: !prev.compactTables,
                }))
              }
              className="px-2.5 py-1 rounded-lg bg-[var(--bg-elevated)] hover:bg-zinc-800 border border-[var(--border-card)] text-slate-200 font-medium text-[11px] transition cursor-pointer"
            >
              {uiPrefs.compactTables ? 'Compact' : 'Standard'}
            </button>
          </div>

          {section === 'all' && (
            <>
              <div className="flex items-center justify-between gap-2 p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-card)]">
                <div>
                  <div className="font-semibold text-slate-200">Breakdown View</div>
                  <div className="text-[10px] text-slate-500">Default chart</div>
                </div>
                <select
                  aria-label="Default breakdown view"
                  value={uiPrefs.defaultBreakdownView}
                  onChange={(e) => {
                    const v = e.target.value as BreakdownViewMode;
                    setUiPrefs((prev) => ({ ...prev, defaultBreakdownView: v }));
                    onSyncBreakdownView(v);
                  }}
                  className="bg-[var(--bg-elevated)] border border-[var(--border-card)] rounded-lg px-2 py-1 text-slate-200 font-medium text-[11px] focus:outline-none"
                >
                  <option value="table">Table</option>
                  <option value="bar">Bar Chart</option>
                  <option value="pie">Pie Chart</option>
                </select>
              </div>

              <div className="flex items-center justify-between gap-2 p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-card)]">
                <div>
                  <div className="font-semibold text-slate-200">Equity Scale</div>
                  <div className="text-[10px] text-slate-500">Default unit</div>
                </div>
                <select
                  aria-label="Default equity scale"
                  value={uiPrefs.defaultChartUnit}
                  onChange={(e) => {
                    const unit = e.target.value as '$' | 'R';
                    setUiPrefs((prev) => ({ ...prev, defaultChartUnit: unit }));
                    onSyncChartUnit(unit);
                  }}
                  className="bg-[var(--bg-elevated)] border border-[var(--border-card)] rounded-lg px-2 py-1 text-slate-200 font-medium text-[11px] focus:outline-none"
                >
                  <option value="$">USD ($)</option>
                  <option value="R">R-Multiple</option>
                </select>
              </div>
            </>
          )}
        </div>
      </div>
      </>
      )}

      {showLayout && (
      <>
      {/* SECTION 3: DASHBOARD LAYOUT & WIDGET EDITOR */}
      <div className="glass-card rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[var(--border-card)]">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-card)] flex items-center justify-center text-teal-400">
              <LayoutDashboard className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-100">
                Dashboard Layout &amp; Widgets Editor
              </h2>
              <p className="text-xs text-slate-400">
                Show, hide, or reorder Dashboard rows and individual cards to build your ideal workspace.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleResetDashboardLayout}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--bg-elevated)] hover:bg-zinc-800 border border-[var(--border-card)] text-xs text-slate-300 hover:text-white transition cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Layout</span>
            </button>
            <button
              type="button"
              onClick={onOpenDashboard}
              className="px-3 py-1.5 rounded-lg bg-teal-500 hover:bg-teal-400 text-slate-950 font-semibold text-xs transition cursor-pointer"
            >
              View Dashboard &rarr;
            </button>
          </div>
        </div>

        <div className="space-y-2">
          {layout.order.map((secId, idx) => {
            const meta = SECTION_META[secId];
            const visible = isSectionVisible(secId);

            return (
              <div
                key={secId}
                className={`p-3.5 rounded-xl border transition flex flex-wrap items-center justify-between gap-3 ${
                  visible
                    ? 'bg-[var(--bg-canvas)] border-[var(--border-card)]'
                    : 'bg-[var(--bg-canvas)]/45 border-[var(--border-card)] opacity-65'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  {/* Reorder Controls */}
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveSection(idx, -1)}
                      title="Move section up"
                      aria-label={`Move ${meta.title} up`}
                      className="p-1.5 rounded-md bg-[var(--bg-elevated)] border border-[var(--border-card)] text-slate-300 hover:text-white disabled:opacity-30 disabled:cursor-not-allowed transition cursor-pointer"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === layout.order.length - 1}
                      onClick={() => moveSection(idx, 1)}
                      title="Move section down"
                      aria-label={`Move ${meta.title} down`}
                      className="p-1.5 rounded-md bg-[var(--bg-elevated)] border border-[var(--border-card)] text-slate-300 hover:text-white disabled:opacity-30 disabled:cursor-not-allowed transition cursor-pointer"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-100 flex items-center gap-2">
                      <span className="font-mono text-[10px] text-slate-500">
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <span className="truncate">{meta.title}</span>
                    </div>
                    <div className="text-[11px] text-slate-500 truncate mt-0.5">
                      {meta.desc}
                    </div>
                  </div>
                </div>

                {/* Right: Sub-Widget Toggles + Master Row Switch */}
                <div className="flex flex-wrap items-center gap-2">
                  {secId === 'calendarEval' && (
                    <>
                      <MiniToggle
                        label="P&L Calendar"
                        checked={layout.showCalendar}
                        onChange={() =>
                          updateLayout((prev) => ({
                            ...prev,
                            showCalendar: !prev.showCalendar,
                          }))
                        }
                      />
                      <MiniToggle
                        label="Evaluation"
                        checked={layout.showEvaluation}
                        onChange={() =>
                          updateLayout((prev) => ({
                            ...prev,
                            showEvaluation: !prev.showEvaluation,
                          }))
                        }
                      />
                    </>
                  )}

                  {secId === 'equityPerf' && (
                    <>
                      <MiniToggle
                        label="Equity Curve"
                        checked={layout.showEquityCurve}
                        onChange={() =>
                          updateLayout((prev) => ({
                            ...prev,
                            showEquityCurve: !prev.showEquityCurve,
                          }))
                        }
                      />
                      <MiniToggle
                        label="Daily Bars"
                        checked={layout.showDailyPerformance}
                        onChange={() =>
                          updateLayout((prev) => ({
                            ...prev,
                            showDailyPerformance: !prev.showDailyPerformance,
                          }))
                        }
                      />
                    </>
                  )}

                  {secId === 'analytics' && (
                    <>
                      <MiniToggle
                        label="Score Radar"
                        checked={layout.showPerformanceScore}
                        onChange={() =>
                          updateLayout((prev) => ({
                            ...prev,
                            showPerformanceScore: !prev.showPerformanceScore,
                          }))
                        }
                      />
                      <MiniToggle
                        label="Volume"
                        checked={layout.showVolume}
                        onChange={() =>
                          updateLayout((prev) => ({
                            ...prev,
                            showVolume: !prev.showVolume,
                          }))
                        }
                      />
                      <MiniToggle
                        label="Drawdown"
                        checked={layout.showDrawdown}
                        onChange={() =>
                          updateLayout((prev) => ({
                            ...prev,
                            showDrawdown: !prev.showDrawdown,
                          }))
                        }
                      />
                    </>
                  )}

                  {secId === 'tradesTable' && (
                    <select
                      aria-label="Default trades table rows per page"
                      value={layout.defaultRowsPerPage}
                      onChange={(e) =>
                        updateLayout((prev) => ({
                          ...prev,
                          defaultRowsPerPage: Number(e.target.value) as
                            | 10
                            | 20
                            | 50,
                        }))
                      }
                      className="bg-[var(--bg-elevated)] border border-[var(--border-card)] rounded-lg px-2 py-1 text-[11px] font-mono text-slate-200 focus:outline-none"
                    >
                      <option value={10}>10 rows</option>
                      <option value={20}>20 rows</option>
                      <option value={50}>50 rows</option>
                    </select>
                  )}

                  <button
                    type="button"
                    role="switch"
                    aria-checked={visible}
                    aria-label={`Toggle ${meta.title}`}
                    onClick={() => toggleWholeSection(secId)}
                    className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer ml-1 ${
                      visible ? 'bg-teal-500' : 'bg-slate-700'
                    }`}
                  >
                    <span
                      className={`inline-block h-3.5 w-3.5 rounded-full bg-white transition-transform ${
                        visible ? 'translate-x-[18px]' : 'translate-x-0.5'
                      }`}
                    />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {section === 'layout' && (
        <div className="glass-card rounded-xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2.5 pb-3 border-b border-[var(--border-card)]">
            <div className="w-8 h-8 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-card)] flex items-center justify-center text-sky-400">
              <Sliders className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-slate-100">
                Default Views &amp; Density
              </h3>
              <p className="text-xs text-slate-400">
                Configure default chart scales, breakdown presentation, and table density.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div className="flex items-center justify-between gap-2 p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-card)]">
              <div>
                <div className="font-semibold text-slate-200">Breakdown View</div>
                <div className="text-[10px] text-slate-500">Default chart mode</div>
              </div>
              <select
                aria-label="Default breakdown view"
                value={uiPrefs.defaultBreakdownView}
                onChange={(e) => {
                  const v = e.target.value as BreakdownViewMode;
                  setUiPrefs((prev) => ({ ...prev, defaultBreakdownView: v }));
                  onSyncBreakdownView(v);
                }}
                className="bg-[var(--bg-elevated)] border border-[var(--border-card)] rounded-lg px-2 py-1 text-slate-200 font-medium text-[11px] focus:outline-none"
              >
                <option value="table">Table</option>
                <option value="bar">Bar Chart</option>
                <option value="pie">Pie Chart</option>
              </select>
            </div>

            <div className="flex items-center justify-between gap-2 p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-card)]">
              <div>
                <div className="font-semibold text-slate-200">Equity Scale</div>
                <div className="text-[10px] text-slate-500">Default chart unit</div>
              </div>
              <select
                aria-label="Default equity scale"
                value={uiPrefs.defaultChartUnit}
                onChange={(e) => {
                  const unit = e.target.value as '$' | 'R';
                  setUiPrefs((prev) => ({ ...prev, defaultChartUnit: unit }));
                  onSyncChartUnit(unit);
                }}
                className="bg-[var(--bg-elevated)] border border-[var(--border-card)] rounded-lg px-2 py-1 text-slate-200 font-medium text-[11px] focus:outline-none"
              >
                <option value="$">USD ($)</option>
                <option value="R">R-Multiple</option>
              </select>
            </div>

            <div className="flex items-center justify-between gap-2 p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-card)]">
              <div>
                <div className="font-semibold text-slate-200">Table Density</div>
                <div className="text-[10px] text-slate-500">Row spacing</div>
              </div>
              <button
                type="button"
                onClick={() =>
                  setUiPrefs((prev) => ({
                    ...prev,
                    compactTables: !prev.compactTables,
                  }))
                }
                className="px-2.5 py-1 rounded-lg bg-[var(--bg-elevated)] hover:bg-zinc-800 border border-[var(--border-card)] text-slate-200 font-medium text-[11px] transition cursor-pointer"
              >
                {uiPrefs.compactTables ? 'Compact' : 'Standard'}
              </button>
            </div>
          </div>
        </div>
      )}
      </>
      )}
    </div>
  );
}
