import {
  AccountStatus,
  CopyRole,
  DisciplineRule,
  DrawdownType,
  FeeSchedule,
} from './types';

export const DEFAULT_FEES: FeeSchedule = {
  MNQ: 1.24,
  NQ: 4.24,
  MES: 1.24,
  ES: 4.24,
  XAUUSD: 7.0,
  EURUSD: 6.0,
};

export const DISCIPLINE_RULES: DisciplineRule[] = [
  { id: 'validSetup', label: 'Valid HTF/LTF Setup?', category: 'Setup', ideal: 'Yes' },
  { id: 'textbookTrade', label: 'Textbook A+ Model?', category: 'Setup', ideal: 'Yes' },
  { id: 'validConfirmation', label: 'Valid Displacement / Confirm?', category: 'Setup', ideal: 'Yes' },
  { id: 'validEntry', label: 'Valid Entry Trigger?', category: 'Entry', ideal: 'Yes' },
  { id: 'waitForSetup', label: 'Waited for Setup?', category: 'Entry', ideal: 'Yes' },
  { id: 'noHesitation', label: 'Entered Without Hesitation?', category: 'Entry', ideal: 'Yes' },
  { id: 'firstFvg', label: 'First FVG of Session?', category: 'Setup', ideal: 'Yes' },
  { id: 'took1stEntry', label: 'Took 1st Entry?', category: 'Entry', ideal: 'Yes' },
  { id: 'took2ndEntry', label: 'Took 2nd Entry?', category: 'Entry', ideal: 'NA' },
  { id: 'lateEntry', label: 'Late Entry / Chased?', category: 'Mistake', ideal: 'No' },
  { id: 'fomoRevenge', label: 'FOMO / Revenge Trade?', category: 'Mistake', ideal: 'No' },
  { id: 'overSize', label: 'Over-Sized Position?', category: 'Risk', ideal: 'No' },
  { id: 'overtrading', label: 'Overtrading Session?', category: 'Mistake', ideal: 'No' },
  { id: 'movedSl', label: 'Moved / Widened SL?', category: 'Risk', ideal: 'No' },
  { id: 'averagingDown', label: 'Averaging Down?', category: 'Risk', ideal: 'No' },
  { id: 'exitedEarly', label: 'Exited Early Before TP?', category: 'Management', ideal: 'No' },
];

export const PROP_FIRMS_LIST: string[] = [
  'MyFundedFutures',
  'Topstep',
  'Apex Trader Funding',
  'Tradeify',
  'FTMO',
  'FundedNext',
  'The 5ers',
  'QT Funded',
  'Personal Live',
  'Custom',
];

export const TRADING_PLATFORMS: string[] = [
  'Tradovate',
  'HyperProp',
  'ProjectX',
  'TopstepX',
  'Rithmic',
  'NinjaTrader',
  'Quantower',
  'TradingView',
  'MetaTrader 5',
  'Custom',
];

export const ACCOUNT_PHASES: string[] = [
  'Evaluation Phase 1',
  'Evaluation Phase 2',
  'Sim Funded / PA',
  'Live Funded',
  'Personal Live',
];

export const DRAWDOWN_TYPES: DrawdownType[] = ['Trailing EOD', 'Intraday Trailing', 'Static'];
export const ACCOUNT_STATUSES: AccountStatus[] = ['Running', 'Funded', 'Passed', 'Cash Out', 'Breached'];
export const COPY_ROLES: CopyRole[] = ['Leader / Master', 'Follower / Slave', 'Standalone'];

export const DEFAULT_STRATEGY_TAGS: string[] = [
  'ICT Silver Bullet',
  'FVG Continuation',
  'Liquidity Sweep',
  'ORB Breakout',
  'Trend Pullback',
  'News Fade',
];

export const TRADING_SESSIONS: string[] = [
  'NY AM',
  'NY PM',
  'London',
  'Asian',
  'Pre-Market',
  'Overlap (LDN/NY)',
];

export const LEDGER_TYPES: { label: string; defaultSign: 'INFLOW' | 'OUTFLOW' }[] = [
  { label: 'Cash Out', defaultSign: 'INFLOW' },
  { label: 'Payout', defaultSign: 'INFLOW' },
  { label: 'Profit Split', defaultSign: 'INFLOW' },
  { label: 'Deposit', defaultSign: 'INFLOW' },
  { label: 'Challenge / Eval Fee', defaultSign: 'OUTFLOW' },
  { label: 'Reset Fee', defaultSign: 'OUTFLOW' },
  { label: 'Activation Fee', defaultSign: 'OUTFLOW' },
  { label: 'Withdrawal', defaultSign: 'OUTFLOW' },
  { label: 'Adjustment', defaultSign: 'INFLOW' },
];
