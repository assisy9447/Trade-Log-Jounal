export type RuleValue = 'Yes' | 'No' | 'NA';

export interface DisciplineRule {
  id: string;
  label: string;
  category: string;
  ideal: RuleValue;
}

export interface Trade {
  id: string;
  date: string;
  entryTime: string;
  exitTime: string;
  holdSeconds: number;
  session: string;
  tags: string[];
  account: string;
  stackName?: string;
  copyMultiplier?: number;
  instrument: string;
  dir: 'LONG' | 'SHORT';
  qty: number;
  avgEntry: number;
  avgExit: number;
  grossPnl: number;
  fees: number;
  netPnl: number;
  mae: number;
  mfe: number;
  plannedSl: number;
  plannedTp: number;
  plannedRisk: number;
  plannedReward: number;
  plannedRR: number;
  rMultiple: number;
  rating: number;
  rules: Record<string, RuleValue>;
  notes: string;
  screenshots: string[];
}

export type DrawdownType = 'Trailing EOD' | 'Intraday Trailing' | 'Static';
export type AccountStatus = 'Running' | 'Funded' | 'Passed' | 'Cash Out' | 'Breached';
export type CopyRole = 'Leader / Master' | 'Follower / Slave' | 'Standalone';

export interface PropAccount {
  id: string;
  name: string;
  firm: string;
  platform?: string;
  phase: string;
  accountSize: number;
  startingBalance: number;
  manualBalanceOffset: number;
  profitTarget: number;
  maxDrawdown: number;
  drawdownType: DrawdownType;
  dailyLossLimit: number;
  status: AccountStatus;
  copyRole: CopyRole;
  payoutsTotal: number;
}

export interface StackFollower {
  accountId: string;
  multiplier: number;
  active: boolean;
}

export interface CopyStack {
  id: string;
  name: string;
  description: string;
  leaderAccountId: string;
  followers: StackFollower[];
  createdAt: string;
}

export interface LedgerEntry {
  id: string;
  date: string;
  account: string;
  platform?: string;
  type: string;
  amount: number;
  note: string;
}

export type FeeSchedule = Record<string, number>;

export interface EquityPoint {
  label: string;
  equity: number;
  cumR: number;
  drawdown: number;
}

export interface GroupSummary {
  trades: number;
  wins: number;
  losses: number;
  winRate: number;
  grossPnl: number;
  commission: number;
  netPnl: number;
  avgWin: number;
  avgLoss: number;
  avgRR: number;
  expectancy: number;
  profitFactor: number;
  maxDD: number;
}

export interface SummaryRow extends GroupSummary {
  label: string;
}

export interface Metrics {
  totalTrades: number;
  wins: number;
  losses: number;
  breakeven: number;
  winRate: number;
  grossPnl: number;
  totalFees: number;
  avgFee: number;
  maxFee: number;
  netPnl: number;
  grossWin: number;
  grossLoss: number;
  avgWin: number;
  avgLoss: number;
  winLossRatio: number;
  profitFactor: number;
  expectancyDollar: number;
  expectancyR: number;
  avgR: number;
  largestWin: number;
  largestLoss: number;
  avgHoldWin: number;
  avgHoldLoss: number;
  maxConsecWins: number;
  maxConsecLosses: number;
  currentStreak: number;
  maxDrawdownDollar: number;
  maxDrawdownPct: number;
  currentDrawdownDollar: number;
  avgDrawdownDollar: number;
  longestDdTrades: number;
  sharpeRatio: number;
  sortinoRatio: number;
  calmarRatio: number;
  recoveryFactor: number;
  kellyPct: number;
  riskOfRuinPct: number;
  stdDev: number;
  skewness: number;
  kurtosis: number;
  var95: number;
  cvar95: number;
  equityCurve: EquityPoint[];
}

export interface AccountLiveStats {
  accTradesCount: number;
  startBal: number;
  floor: number;
  totalPnl: number;
  currentBalance: number;
  ddRemaining: number;
  ddUsedPct: number;
  distanceToTarget: number;
  targetProgressPct: number;
  winRate: number;
}

export interface ParsedCsvRow {
  csvAccount: string;
  date: string;
  entryTime: string;
  instrument: string;
  qty: number;
  avgEntry: number;
  tradeObj: Omit<Trade, 'id' | 'account'>;
}

export interface CsvImportQueue {
  fileName: string;
  parsedRows: ParsedCsvRow[];
  crossAccountDupCount: number;
  detectedCsvAccounts: string[];
  detectedPlatform?: string;
}

export interface FinalizeCsvOptions {
  fileName: string;
  parsedRows: ParsedCsvRow[];
  targetAccountMode: 'EXISTING' | 'NEW' | 'CSV';
  selectedAccount: string;
  newAccountName: string;
  newAccountFirm: string;
  newAccountPlatform?: string;
  newAccountSize: number;
  skipExactSameAccountDups?: boolean;
}

export interface LoadedFileRecord {
  id: number;
  name: string;
  timestamp: string;
  added: number;
  duplicates: number;
  account: string;
}

export interface AuthUserProfile {
  uid: string;
  email: string;
  displayName: string;
  photoURL: string;
}

export type ThemeId = 'obsidian' | 'emerald' | 'amber' | 'violet' | 'daylight';
export type BreakdownViewMode = 'table' | 'bar' | 'pie';
export type BreakdownMetric = 'netPnl' | 'trades' | 'winRate';
export type DashboardSectionId =
  | 'gauges'
  | 'calendarEval'
  | 'equityPerf'
  | 'analytics'
  | 'tradesTable'
  | 'insights';

export interface DashboardLayoutConfig {
  order: DashboardSectionId[];
  showGauges: boolean;
  showCalendar: boolean;
  showEvaluation: boolean;
  showEquityCurve: boolean;
  showDailyPerformance: boolean;
  showPerformanceScore: boolean;
  showVolume: boolean;
  showDrawdown: boolean;
  showTradesTable: boolean;
  showSecondaryInsights: boolean;
  defaultRowsPerPage: 10 | 20 | 50;
}

export interface UiPreferences {
  theme: ThemeId;
  showGrid: boolean;
  compactTables: boolean;
  defaultBreakdownView: BreakdownViewMode;
  defaultChartUnit: '$' | 'R';
  profitColor: string;
  lossColor: string;
  customSurfaceEnabled: boolean;
  customBgCanvas: string;
  customBgCard: string;
  customAccent: string;
  cardRadius: 'sharp' | 'standard' | 'rounded';
  dashboardLayout: DashboardLayoutConfig;
}

export type ReviewKind = 'daily' | 'weekly';

export type ReviewBlockType =
  | 'text'
  | 'h1'
  | 'h2'
  | 'h3'
  | 'todo'
  | 'bullet'
  | 'numbered'
  | 'callout'
  | 'toggle'
  | 'quote'
  | 'image'
  | 'experiment'
  | 'divider';

export type CalloutTone = 'cyan' | 'emerald' | 'amber' | 'rose';
export type ExperimentStatus = 'Testing' | 'Validated' | 'Rejected';

export interface ReviewBlock {
  id: string;
  type: ReviewBlockType;
  content: string;
  checked?: boolean;
  tone?: CalloutTone;
  details?: string;
  caption?: string;
  imageData?: string;
  status?: ExperimentStatus;
  open?: boolean;
}

export interface JournalReview {
  id: string;
  kind: ReviewKind;
  startDate: string;
  endDate: string;
  title: string;
  mindset: string;
  grade: string;
  tags: string[];
  blocks: ReviewBlock[];
  updatedDate: string;
}


