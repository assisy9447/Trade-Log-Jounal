import { DashboardLayoutConfig, ThemeId, UiPreferences } from '../types';

export interface PnlColorCombo {
  id: string;
  name: string;
  desc: string;
  profit: string;
  loss: string;
}

export const PNL_COLOR_COMBOS: PnlColorCombo[] = [
  {
    id: 'cyan-orange',
    name: 'Cyan / Orange',
    desc: 'High-contrast cyan profit & amber-orange loss',
    profit: '#00BCD4',
    loss: '#FF9800',
  },
  {
    id: 'carbon-teal',
    name: 'Carbon Teal / Crimson',
    desc: 'Default institutional matte terminal pair',
    profit: '#14B8A6',
    loss: '#EF4444',
  },
  {
    id: 'classic-green',
    name: 'Classic Green / Rose',
    desc: 'Traditional candlestick emerald & red',
    profit: '#22C55E',
    loss: '#F43F5E',
  },
  {
    id: 'cobalt-amber',
    name: 'Cobalt / Amber',
    desc: 'Cool electric blue & warm gold-amber',
    profit: '#3B82F6',
    loss: '#F59E0B',
  },
  {
    id: 'mint-coral',
    name: 'Mint / Coral',
    desc: 'Soft neon mint & vivid coral pink',
    profit: '#10B981',
    loss: '#FB7185',
  },
  {
    id: 'sky-tangerine',
    name: 'Sky / Tangerine',
    desc: 'Colorblind-friendly bright sky & orange',
    profit: '#0EA5E9',
    loss: '#F97316',
  },
];

export interface SurfacePreset {
  id: string;
  name: string;
  bgCanvas: string;
  bgCard: string;
  accent: string;
}

export const CUSTOM_SURFACE_PRESETS: SurfacePreset[] = [
  {
    id: 'pitch-black',
    name: 'OLED Black',
    bgCanvas: '#000000',
    bgCard: '#0B0B0D',
    accent: '#00BCD4',
  },
  {
    id: 'carbon',
    name: 'Matte Carbon',
    bgCanvas: '#09090B',
    bgCard: '#111114',
    accent: '#14B8A6',
  },
  {
    id: 'midnight-navy',
    name: 'Midnight Navy',
    bgCanvas: '#070B14',
    bgCard: '#0E1525',
    accent: '#38BDF8',
  },
  {
    id: 'graphite',
    name: 'Graphite Desk',
    bgCanvas: '#111317',
    bgCard: '#1A1D24',
    accent: '#00BCD4',
  },
  {
    id: 'deep-forest',
    name: 'Deep Forest',
    bgCanvas: '#060D0A',
    bgCard: '#0D1914',
    accent: '#10B981',
  },
  {
    id: 'warm-obsidian',
    name: 'Warm Espresso',
    bgCanvas: '#0D0A08',
    bgCard: '#171310',
    accent: '#FF9800',
  },
  {
    id: 'studio-light',
    name: 'Paper Light',
    bgCanvas: '#F4F5F7',
    bgCard: '#FFFFFF',
    accent: '#0097A7',
  },
];

export const DEFAULT_DASHBOARD_LAYOUT: DashboardLayoutConfig = {
  order: [
    'gauges',
    'calendarEval',
    'equityPerf',
    'analytics',
    'tradesTable',
    'insights',
  ],
  showGauges: true,
  showCalendar: true,
  showEvaluation: true,
  showEquityCurve: true,
  showDailyPerformance: true,
  showPerformanceScore: true,
  showVolume: true,
  showDrawdown: true,
  showTradesTable: true,
  showSecondaryInsights: true,
  defaultRowsPerPage: 20,
};

export const DEFAULT_UI_PREFS: UiPreferences = {
  theme: 'obsidian',
  showGrid: false,
  compactTables: false,
  defaultBreakdownView: 'table',
  defaultChartUnit: '$',
  profitColor: '#14B8A6',
  lossColor: '#EF4444',
  customSurfaceEnabled: false,
  customBgCanvas: '#09090B',
  customBgCard: '#111114',
  customAccent: '#00BCD4',
  cardRadius: 'standard',
  dashboardLayout: DEFAULT_DASHBOARD_LAYOUT,
};

export function normalizeHex(input: string, fallback: string): string {
  const clean = String(input || '').trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    return `#${clean.toUpperCase()}`;
  }
  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    const expanded = clean
      .split('')
      .map((c) => c + c)
      .join('');
    return `#${expanded.toUpperCase()}`;
  }
  return fallback;
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = normalizeHex(hex, '#14B8A6').slice(1);
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

function mixHex(hexA: string, hexB: string, weightB: number): string {
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  const w = Math.max(0, Math.min(1, weightB));
  return rgbToHex(
    a.r + (b.r - a.r) * w,
    a.g + (b.g - a.g) * w,
    a.b + (b.b - a.b) * w
  );
}

function hexToRgba(hex: string, alpha: number): string {
  const { r, g, b } = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function isLightHex(hex: string): boolean {
  const { r, g, b } = hexToRgb(hex);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum > 0.62;
}

const SURFACE_CSS_VARS = [
  '--bg-canvas',
  '--bg-sidebar',
  '--bg-header',
  '--bg-drawer',
  '--bg-card',
  '--bg-elevated',
  '--border-card',
  '--border-card-hover',
  '--text-base',
  '--text-muted',
  '--grid-line',
  '--scroll-track',
  '--scroll-thumb',
  '--scroll-thumb-hover',
  '--chart-grid',
  '--chart-axis',
  '--chart-divider',
  '--hatch-bg',
  '--hatch-line',
  '--color-slate-950',
  '--color-slate-900',
  '--color-slate-800',
  '--color-slate-700',
  '--color-slate-600',
  '--color-slate-500',
  '--color-slate-400',
  '--color-slate-300',
  '--color-slate-200',
  '--color-slate-100',
  '--color-sky-200',
  '--color-sky-300',
  '--color-sky-400',
  '--color-sky-500',
];

export function applyUiThemePreferences(prefs: UiPreferences): void {
  const root = document.documentElement;
  root.setAttribute('data-theme', prefs.theme);
  root.setAttribute('data-radius', prefs.cardRadius || 'standard');

  // 1. Apply Profit ("Green") & Loss ("Red") semantic tokens across all Tailwind utilities & SVGs
  const profit = normalizeHex(prefs.profitColor, '#14B8A6');
  const loss = normalizeHex(prefs.lossColor, '#EF4444');
  const isLightTheme = prefs.customSurfaceEnabled
    ? isLightHex(prefs.customBgCanvas)
    : prefs.theme === 'daylight';

  if (isLightTheme) {
    root.classList.remove('dark');
  } else {
    root.classList.add('dark');
  }

  const profitBright = isLightTheme
    ? mixHex(profit, '#000000', 0.12)
    : mixHex(profit, '#FFFFFF', 0.22);
  const profitLight = isLightTheme
    ? mixHex(profit, '#000000', 0.25)
    : mixHex(profit, '#FFFFFF', 0.38);
  const profitDark = mixHex(profit, '#000000', 0.25);
  const profitDeep = mixHex(profit, '#000000', 0.72);

  const lossBright = isLightTheme
    ? mixHex(loss, '#000000', 0.1)
    : mixHex(loss, '#FFFFFF', 0.2);
  const lossLight = isLightTheme
    ? mixHex(loss, '#000000', 0.22)
    : mixHex(loss, '#FFFFFF', 0.35);
  const lossDark = mixHex(loss, '#000000', 0.26);
  const lossDeep = mixHex(loss, '#000000', 0.72);

  root.style.setProperty('--profit-color', profit);
  root.style.setProperty('--profit-color-bright', profitBright);
  root.style.setProperty('--profit-color-dark', profitDark);
  root.style.setProperty('--chart-line', profit);

  root.style.setProperty('--color-teal-300', profitLight);
  root.style.setProperty('--color-teal-400', profitBright);
  root.style.setProperty('--color-teal-500', profit);
  root.style.setProperty('--color-teal-600', profitDark);
  root.style.setProperty('--color-teal-950', profitDeep);

  root.style.setProperty('--color-emerald-300', profitLight);
  root.style.setProperty('--color-emerald-400', profitBright);
  root.style.setProperty('--color-emerald-500', profit);
  root.style.setProperty('--color-emerald-600', profitDark);
  root.style.setProperty('--color-emerald-950', profitDeep);

  root.style.setProperty('--loss-color', loss);
  root.style.setProperty('--loss-color-bright', lossBright);
  root.style.setProperty('--loss-color-dark', lossDark);
  root.style.setProperty('--chart-dd', loss);

  root.style.setProperty('--color-rose-300', lossLight);
  root.style.setProperty('--color-rose-400', lossBright);
  root.style.setProperty('--color-rose-500', loss);
  root.style.setProperty('--color-rose-600', lossDark);
  root.style.setProperty('--color-rose-700', mixHex(loss, '#000000', 0.38));
  root.style.setProperty('--color-rose-950', lossDeep);

  // 2. Apply Custom Surface Builder variables if enabled; otherwise clear them so preset CSS takes over
  if (!prefs.customSurfaceEnabled) {
    SURFACE_CSS_VARS.forEach((v) => root.style.removeProperty(v));
    return;
  }

  const bgCanvas = normalizeHex(prefs.customBgCanvas, '#09090B');
  const bgCard = normalizeHex(prefs.customBgCard, '#111114');
  const accent = normalizeHex(prefs.customAccent, '#00BCD4');
  const lightSurface = isLightHex(bgCanvas);

  const bgSidebar = lightSurface
    ? mixHex(bgCard, '#FFFFFF', 0.25)
    : mixHex(bgCanvas, bgCard, 0.35);
  const bgElevated = lightSurface
    ? mixHex(bgCard, '#0F172A', 0.04)
    : mixHex(bgCard, '#FFFFFF', 0.055);
  const bgDrawer = lightSurface
    ? bgCard
    : mixHex(bgCanvas, bgCard, 0.65);

  root.style.setProperty('--bg-canvas', bgCanvas);
  root.style.setProperty('--bg-sidebar', bgSidebar);
  root.style.setProperty('--bg-header', hexToRgba(bgCanvas, 0.94));
  root.style.setProperty('--bg-drawer', bgDrawer);
  root.style.setProperty('--bg-card', bgCard);
  root.style.setProperty('--bg-elevated', bgElevated);

  if (lightSurface) {
    root.style.setProperty('--border-card', 'rgba(15, 23, 42, 0.11)');
    root.style.setProperty('--border-card-hover', 'rgba(15, 23, 42, 0.24)');
    root.style.setProperty('--text-base', '#0F172A');
    root.style.setProperty('--text-muted', '#64748B');
    root.style.setProperty('--grid-line', 'rgba(15, 23, 42, 0.045)');
    root.style.setProperty('--scroll-track', bgCanvas);
    root.style.setProperty('--scroll-thumb', '#CBD5E1');
    root.style.setProperty('--scroll-thumb-hover', accent);
    root.style.setProperty('--chart-grid', 'rgba(15, 23, 42, 0.08)');
    root.style.setProperty('--chart-axis', '#475569');
    root.style.setProperty('--chart-divider', 'rgba(15, 23, 42, 0.1)');
    root.style.setProperty('--hatch-bg', mixHex(bgCard, '#0F172A', 0.025));
    root.style.setProperty('--hatch-line', 'rgba(15, 23, 42, 0.045)');

    root.style.setProperty('--color-slate-950', mixHex(bgCanvas, '#0F172A', 0.04));
    root.style.setProperty('--color-slate-900', bgCard);
    root.style.setProperty('--color-slate-800', '#E2E8F0');
    root.style.setProperty('--color-slate-700', '#CBD5E1');
    root.style.setProperty('--color-slate-600', '#94A3B8');
    root.style.setProperty('--color-slate-500', '#64748B');
    root.style.setProperty('--color-slate-400', '#475569');
    root.style.setProperty('--color-slate-300', '#334155');
    root.style.setProperty('--color-slate-200', '#1E293B');
    root.style.setProperty('--color-slate-100', '#0F172A');
  } else {
    root.style.setProperty('--border-card', 'rgba(255, 255, 255, 0.08)');
    root.style.setProperty('--border-card-hover', 'rgba(255, 255, 255, 0.18)');
    root.style.setProperty('--text-base', '#F4F4F5');
    root.style.setProperty('--text-muted', '#71717A');
    root.style.setProperty('--grid-line', 'rgba(255, 255, 255, 0.03)');
    root.style.setProperty('--scroll-track', bgCanvas);
    root.style.setProperty('--scroll-thumb', mixHex(bgCard, '#FFFFFF', 0.14));
    root.style.setProperty('--scroll-thumb-hover', accent);
    root.style.setProperty('--chart-grid', 'rgba(255, 255, 255, 0.06)');
    root.style.setProperty('--chart-axis', '#8B8B94');
    root.style.setProperty('--chart-divider', 'rgba(255, 255, 255, 0.09)');
    root.style.setProperty('--hatch-bg', mixHex(bgCard, '#000000', 0.12));
    root.style.setProperty('--hatch-line', 'rgba(255, 255, 255, 0.035)');

    root.style.setProperty('--color-slate-950', bgCanvas);
    root.style.setProperty('--color-slate-900', bgCard);
    root.style.setProperty('--color-slate-800', mixHex(bgCard, '#FFFFFF', 0.09));
    root.style.setProperty('--color-slate-700', mixHex(bgCard, '#FFFFFF', 0.16));
    root.style.setProperty('--color-slate-600', '#52525B');
    root.style.setProperty('--color-slate-500', '#71717A');
    root.style.setProperty('--color-slate-400', '#A1A1AA');
    root.style.setProperty('--color-slate-300', '#D4D4D8');
    root.style.setProperty('--color-slate-200', '#E4E4E7');
    root.style.setProperty('--color-slate-100', '#F4F4F5');
  }

  root.style.setProperty('--color-sky-200', mixHex(accent, '#FFFFFF', 0.48));
  root.style.setProperty('--color-sky-300', mixHex(accent, '#FFFFFF', 0.3));
  root.style.setProperty('--color-sky-400', mixHex(accent, '#FFFFFF', 0.12));
  root.style.setProperty('--color-sky-500', accent);
}

export function loadSavedUiPreferences(): UiPreferences {
  try {
    const rawV2 = localStorage.getItem('aether_ui_prefs_v2');
    const raw = rawV2 || localStorage.getItem('aether_ui_prefs_v1');
    if (raw) {
      const parsed = JSON.parse(raw);
      const validThemes: ThemeId[] = [
        'obsidian',
        'emerald',
        'amber',
        'violet',
        'daylight',
      ];
      const rawLayout =
        parsed.dashboardLayout && typeof parsed.dashboardLayout === 'object'
          ? parsed.dashboardLayout
          : {};

      const validSections = new Set(DEFAULT_DASHBOARD_LAYOUT.order);
      const parsedOrder = Array.isArray(rawLayout.order)
        ? rawLayout.order.filter((s: unknown) =>
            validSections.has(s as DashboardLayoutConfig['order'][number])
          )
        : [];
      const mergedOrder = [
        ...parsedOrder,
        ...DEFAULT_DASHBOARD_LAYOUT.order.filter(
          (s) => !parsedOrder.includes(s)
        ),
      ];

      return {
        theme: validThemes.includes(parsed.theme) ? parsed.theme : 'obsidian',
        showGrid:
          typeof parsed.showGrid === 'boolean'
            ? parsed.showGrid
            : DEFAULT_UI_PREFS.showGrid,
        compactTables:
          typeof parsed.compactTables === 'boolean'
            ? parsed.compactTables
            : DEFAULT_UI_PREFS.compactTables,
        defaultBreakdownView:
          parsed.defaultBreakdownView === 'bar' ||
          parsed.defaultBreakdownView === 'pie' ||
          parsed.defaultBreakdownView === 'table'
            ? parsed.defaultBreakdownView
            : DEFAULT_UI_PREFS.defaultBreakdownView,
        defaultChartUnit: parsed.defaultChartUnit === 'R' ? 'R' : '$',
        profitColor: normalizeHex(
          parsed.profitColor,
          DEFAULT_UI_PREFS.profitColor
        ),
        lossColor: normalizeHex(parsed.lossColor, DEFAULT_UI_PREFS.lossColor),
        customSurfaceEnabled:
          typeof parsed.customSurfaceEnabled === 'boolean'
            ? parsed.customSurfaceEnabled
            : DEFAULT_UI_PREFS.customSurfaceEnabled,
        customBgCanvas: normalizeHex(
          parsed.customBgCanvas,
          DEFAULT_UI_PREFS.customBgCanvas
        ),
        customBgCard: normalizeHex(
          parsed.customBgCard,
          DEFAULT_UI_PREFS.customBgCard
        ),
        customAccent: normalizeHex(
          parsed.customAccent,
          DEFAULT_UI_PREFS.customAccent
        ),
        cardRadius:
          parsed.cardRadius === 'sharp' ||
          parsed.cardRadius === 'rounded' ||
          parsed.cardRadius === 'standard'
            ? parsed.cardRadius
            : 'standard',
        dashboardLayout: {
          order: mergedOrder,
          showGauges:
            typeof rawLayout.showGauges === 'boolean'
              ? rawLayout.showGauges
              : true,
          showCalendar:
            typeof rawLayout.showCalendar === 'boolean'
              ? rawLayout.showCalendar
              : true,
          showEvaluation:
            typeof rawLayout.showEvaluation === 'boolean'
              ? rawLayout.showEvaluation
              : true,
          showEquityCurve:
            typeof rawLayout.showEquityCurve === 'boolean'
              ? rawLayout.showEquityCurve
              : true,
          showDailyPerformance:
            typeof rawLayout.showDailyPerformance === 'boolean'
              ? rawLayout.showDailyPerformance
              : true,
          showPerformanceScore:
            typeof rawLayout.showPerformanceScore === 'boolean'
              ? rawLayout.showPerformanceScore
              : true,
          showVolume:
            typeof rawLayout.showVolume === 'boolean'
              ? rawLayout.showVolume
              : true,
          showDrawdown:
            typeof rawLayout.showDrawdown === 'boolean'
              ? rawLayout.showDrawdown
              : true,
          showTradesTable:
            typeof rawLayout.showTradesTable === 'boolean'
              ? rawLayout.showTradesTable
              : true,
          showSecondaryInsights:
            typeof rawLayout.showSecondaryInsights === 'boolean'
              ? rawLayout.showSecondaryInsights
              : true,
          defaultRowsPerPage:
            rawLayout.defaultRowsPerPage === 10 ||
            rawLayout.defaultRowsPerPage === 50
              ? rawLayout.defaultRowsPerPage
              : 20,
        },
      };
    }
  } catch {
    // ignore storage parse error
  }
  return DEFAULT_UI_PREFS;
}
