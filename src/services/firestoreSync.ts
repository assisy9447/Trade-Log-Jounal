import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  Unsubscribe,
} from 'firebase/firestore';
import { handleFirestoreError, OperationType, requireDb } from '../firebase';
import {
  CopyStack,
  FeeSchedule,
  JournalReview,
  LedgerEntry,
  PropAccount,
  ReviewBlock,
  Trade,
} from '../types';

export function sanitizeDocId(rawId: string): string {
  const cleaned = String(rawId || '')
    .replace(/[^a-zA-Z0-9_\-]/g, '-')
    .slice(0, 120);
  return cleaned || `doc-${Date.now()}`;
}

export async function ensureUserWorkspaceDoc(
  userId: string,
  defaults: {
    displayName: string;
    feeSchedule: FeeSchedule;
    strategyTags: string[];
  }
): Promise<boolean> {
  const path = `users/${userId}`;
  const userRef = doc(requireDb(), 'users', userId);
  try {
    const snap = await getDoc(userRef);
    if (!snap.exists()) {
      await setDoc(userRef, {
        ownerId: userId,
        displayName: (defaults.displayName || 'Trader').slice(0, 120),
        feeSchedule: defaults.feeSchedule,
        strategyTags: defaults.strategyTags.slice(0, 50),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return true; // newly created
    }
    return false;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateWorkspaceSettingsDoc(
  userId: string,
  patch: {
    displayName?: string;
    feeSchedule?: FeeSchedule;
    strategyTags?: string[];
  }
): Promise<void> {
  const path = `users/${userId}`;
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (patch.displayName !== undefined) payload.displayName = patch.displayName.slice(0, 120);
  if (patch.feeSchedule !== undefined) payload.feeSchedule = patch.feeSchedule;
  if (patch.strategyTags !== undefined) payload.strategyTags = patch.strategyTags.slice(0, 50);

  try {
    await updateDoc(doc(requireDb(), 'users', userId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function createTradeDoc(
  userId: string,
  trade: Trade,
  options?: { skipIfExists?: boolean }
): Promise<void> {
  const safeId = sanitizeDocId(trade.id);
  const path = `users/${userId}/trades/${safeId}`;
  const tradeRef = doc(requireDb(), 'users', userId, 'trades', safeId);
  const safeScreenshots = Array.isArray(trade.screenshots)
    ? trade.screenshots.slice(0, 2).filter((s) => typeof s === 'string' && s.length <= 350000)
    : [];

  const safeDate =
    String(trade.date || '')
      .trim()
      .slice(0, 20) || new Date().toISOString().slice(0, 10);
  const safeEntryTime =
    String(trade.entryTime || '')
      .trim()
      .slice(0, 20) || '09:30:00';
  const safeExitTime =
    String(trade.exitTime || '')
      .trim()
      .slice(0, 20) || '09:30:00';
  const safeAccount =
    String(trade.account || '')
      .trim()
      .slice(0, 120) || 'DEFAULT-ACCOUNT';
  const safeInstrument =
    String(trade.instrument || '')
      .trim()
      .slice(0, 30) || 'MNQ';
  const rawQty = Number(trade.qty);
  const safeQty = Number.isFinite(rawQty)
    ? Math.min(1000000000, Math.max(0.0001, rawQty))
    : 1;
  const rawHold = Number(trade.holdSeconds);
  const safeHoldSeconds = Number.isFinite(rawHold)
    ? Math.min(31536000, Math.max(0, Math.round(rawHold)))
    : 0;
  const safeRules: Record<string, boolean> = {};
  if (trade.rules && typeof trade.rules === 'object') {
    for (const [k, v] of Object.entries(trade.rules).slice(0, 32)) {
      safeRules[String(k).slice(0, 64)] = Boolean(v);
    }
  }
  const safeNum = (val: unknown): number => {
    const n = Number(val ?? 0);
    return Number.isFinite(n) ? n : 0;
  };

  const docData: Record<string, unknown> = {
    ownerId: userId,
    date: safeDate,
    entryTime: safeEntryTime,
    exitTime: safeExitTime,
    holdSeconds: safeHoldSeconds,
    session: String(trade.session || 'NY AM').slice(0, 40),
    tags: Array.isArray(trade.tags) ? trade.tags.slice(0, 20).map((t) => String(t).slice(0, 100)) : [],
    account: safeAccount,
    instrument: safeInstrument,
    dir: trade.dir === 'SHORT' ? 'SHORT' : 'LONG',
    qty: safeQty,
    avgEntry: safeNum(trade.avgEntry),
    avgExit: safeNum(trade.avgExit),
    grossPnl: safeNum(trade.grossPnl),
    fees: safeNum(trade.fees),
    netPnl: safeNum(trade.netPnl),
    mae: safeNum(trade.mae),
    mfe: safeNum(trade.mfe),
    plannedSl: safeNum(trade.plannedSl),
    plannedTp: safeNum(trade.plannedTp),
    plannedRisk: safeNum(trade.plannedRisk),
    plannedReward: safeNum(trade.plannedReward),
    plannedRR: safeNum(trade.plannedRR),
    rMultiple: safeNum(trade.rMultiple),
    rating: Math.min(5, Math.max(0, safeNum(trade.rating))),
    rules: safeRules,
    notes: String(trade.notes || '').slice(0, 5000),
    screenshots: safeScreenshots,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (trade.stackName) {
    docData.stackName = String(trade.stackName).slice(0, 120);
  }
  if (trade.copyMultiplier && Number(trade.copyMultiplier) > 0) {
    docData.copyMultiplier = Math.min(100, Math.max(0.01, Number(trade.copyMultiplier)));
  }

  try {
    if (options?.skipIfExists) {
      const existing = await getDoc(tradeRef);
      if (existing.exists()) return;
    }
    await setDoc(tradeRef, docData);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateTradeJournalDoc(
  userId: string,
  tradeId: string,
  trade: Trade
): Promise<void> {
  const safeId = sanitizeDocId(tradeId);
  const path = `users/${userId}/trades/${safeId}`;
  const safeScreenshots = Array.isArray(trade.screenshots)
    ? trade.screenshots.slice(0, 2).filter((s) => typeof s === 'string' && s.length <= 350000)
    : [];

  try {
    await updateDoc(doc(requireDb(), 'users', userId, 'trades', safeId), {
      notes: String(trade.notes || '').slice(0, 5000),
      rating: Math.min(5, Math.max(0, Number(trade.rating || 0))),
      session: String(trade.session || 'NY AM').slice(0, 40),
      tags: Array.isArray(trade.tags) ? trade.tags.slice(0, 20).map((t) => String(t).slice(0, 100)) : [],
      rules: trade.rules && typeof trade.rules === 'object' ? trade.rules : {},
      screenshots: safeScreenshots,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteTradeDoc(userId: string, tradeId: string): Promise<void> {
  const safeId = sanitizeDocId(tradeId);
  const path = `users/${userId}/trades/${safeId}`;
  try {
    await deleteDoc(doc(requireDb(), 'users', userId, 'trades', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function batchDeleteTradeDocs(
  userId: string,
  tradeIds: string[]
): Promise<void> {
  if (!tradeIds.length) return;
  const colPath = `users/${userId}/trades`;
  try {
    for (let i = 0; i < tradeIds.length; i += 400) {
      const chunk = tradeIds.slice(i, i + 400);
      const batch = writeBatch(requireDb());
      chunk.forEach((id) => {
        const safeId = sanitizeDocId(id);
        batch.delete(doc(requireDb(), 'users', userId, 'trades', safeId));
      });
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, colPath);
  }
}

export async function batchDeleteLedgerDocs(
  userId: string,
  ledgerIds: string[]
): Promise<void> {
  if (!ledgerIds.length) return;
  const colPath = `users/${userId}/ledger`;
  try {
    for (let i = 0; i < ledgerIds.length; i += 400) {
      const chunk = ledgerIds.slice(i, i + 400);
      const batch = writeBatch(requireDb());
      chunk.forEach((id) => {
        const safeId = sanitizeDocId(id);
        batch.delete(doc(requireDb(), 'users', userId, 'ledger', safeId));
      });
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, colPath);
  }
}

export async function createAccountDoc(userId: string, acc: PropAccount): Promise<void> {
  const safeId = sanitizeDocId(acc.id);
  const path = `users/${userId}/accounts/${safeId}`;
  try {
    await setDoc(doc(requireDb(), 'users', userId, 'accounts', safeId), {
      ownerId: userId,
      name: String(acc.name || 'PROP-ACC').slice(0, 120),
      firm: String(acc.firm || 'MyFundedFutures').slice(0, 120),
      platform: String(acc.platform || 'Tradovate').slice(0, 60),
      phase: String(acc.phase || 'Sim Funded / PA').slice(0, 80),
      accountSize: Math.max(0, Number(acc.accountSize || 0)),
      startingBalance: Number(acc.startingBalance || 0),
      manualBalanceOffset: Number(acc.manualBalanceOffset || 0),
      profitTarget: Math.max(0, Number(acc.profitTarget || 0)),
      maxDrawdown: Math.max(0, Number(acc.maxDrawdown || 0)),
      drawdownType: acc.drawdownType || 'Trailing EOD',
      dailyLossLimit: Math.max(0, Number(acc.dailyLossLimit || 0)),
      status: acc.status || 'Running',
      copyRole: acc.copyRole || 'Standalone',
      payoutsTotal: Math.max(0, Number(acc.payoutsTotal || 0)),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateAccountDoc(
  userId: string,
  accountId: string,
  patch: Partial<Omit<PropAccount, 'id'>>
): Promise<void> {
  const safeId = sanitizeDocId(accountId);
  const path = `users/${userId}/accounts/${safeId}`;
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (patch.name !== undefined) payload.name = String(patch.name).slice(0, 120);
  if (patch.firm !== undefined) payload.firm = String(patch.firm).slice(0, 120);
  if (patch.platform !== undefined) payload.platform = String(patch.platform).slice(0, 60);
  if (patch.phase !== undefined) payload.phase = String(patch.phase).slice(0, 80);
  if (patch.accountSize !== undefined) payload.accountSize = Math.max(0, Number(patch.accountSize));
  if (patch.startingBalance !== undefined) payload.startingBalance = Number(patch.startingBalance);
  if (patch.manualBalanceOffset !== undefined) payload.manualBalanceOffset = Number(patch.manualBalanceOffset);
  if (patch.profitTarget !== undefined) payload.profitTarget = Math.max(0, Number(patch.profitTarget));
  if (patch.maxDrawdown !== undefined) payload.maxDrawdown = Math.max(0, Number(patch.maxDrawdown));
  if (patch.drawdownType !== undefined) payload.drawdownType = patch.drawdownType;
  if (patch.dailyLossLimit !== undefined) payload.dailyLossLimit = Math.max(0, Number(patch.dailyLossLimit));
  if (patch.status !== undefined) payload.status = patch.status;
  if (patch.copyRole !== undefined) payload.copyRole = patch.copyRole;
  if (patch.payoutsTotal !== undefined) payload.payoutsTotal = Math.max(0, Number(patch.payoutsTotal));

  try {
    await updateDoc(doc(requireDb(), 'users', userId, 'accounts', safeId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteAccountDoc(userId: string, accountId: string): Promise<void> {
  const safeId = sanitizeDocId(accountId);
  const path = `users/${userId}/accounts/${safeId}`;
  try {
    await deleteDoc(doc(requireDb(), 'users', userId, 'accounts', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createStackDoc(userId: string, stk: CopyStack): Promise<void> {
  const safeId = sanitizeDocId(stk.id);
  const path = `users/${userId}/stacks/${safeId}`;
  const safeFollowers = (stk.followers || []).slice(0, 30).map((f) => ({
    accountId: sanitizeDocId(f.accountId),
    multiplier: Math.max(0.05, Math.min(100, Number(f.multiplier || 1))),
    active: Boolean(f.active),
  }));

  try {
    await setDoc(doc(requireDb(), 'users', userId, 'stacks', safeId), {
      ownerId: userId,
      name: String(stk.name || 'Copy Stack').slice(0, 120),
      description: String(stk.description || '').slice(0, 500),
      leaderAccountId: sanitizeDocId(stk.leaderAccountId),
      followers: safeFollowers,
      createdDate: String(stk.createdAt || new Date().toISOString().slice(0, 10)).slice(0, 20),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateStackDoc(
  userId: string,
  stackId: string,
  patch: Partial<Omit<CopyStack, 'id' | 'createdAt'>>
): Promise<void> {
  const safeId = sanitizeDocId(stackId);
  const path = `users/${userId}/stacks/${safeId}`;
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (patch.name !== undefined) payload.name = String(patch.name).slice(0, 120);
  if (patch.description !== undefined) payload.description = String(patch.description).slice(0, 500);
  if (patch.leaderAccountId !== undefined) payload.leaderAccountId = sanitizeDocId(patch.leaderAccountId);
  if (patch.followers !== undefined) {
    payload.followers = patch.followers.slice(0, 30).map((f) => ({
      accountId: sanitizeDocId(f.accountId),
      multiplier: Math.max(0.05, Math.min(100, Number(f.multiplier || 1))),
      active: Boolean(f.active),
    }));
  }

  try {
    await updateDoc(doc(requireDb(), 'users', userId, 'stacks', safeId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteStackDoc(userId: string, stackId: string): Promise<void> {
  const safeId = sanitizeDocId(stackId);
  const path = `users/${userId}/stacks/${safeId}`;
  try {
    await deleteDoc(doc(requireDb(), 'users', userId, 'stacks', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createLedgerDoc(userId: string, entry: LedgerEntry): Promise<void> {
  const safeId = sanitizeDocId(entry.id);
  const path = `users/${userId}/ledger/${safeId}`;
  try {
    await setDoc(doc(requireDb(), 'users', userId, 'ledger', safeId), {
      ownerId: userId,
      date: String(entry.date || '').slice(0, 20),
      account: String(entry.account || 'DEFAULT').slice(0, 120),
      ...(entry.platform ? { platform: String(entry.platform).slice(0, 60) } : {}),
      type: String(entry.type || 'Payout').slice(0, 60),
      amount: Number(entry.amount || 0),
      note: String(entry.note || '').slice(0, 500),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateLedgerDoc(
  userId: string,
  entryId: string,
  patch: Partial<Omit<LedgerEntry, 'id'>>
): Promise<void> {
  const safeId = sanitizeDocId(entryId);
  const path = `users/${userId}/ledger/${safeId}`;
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (patch.date !== undefined) payload.date = String(patch.date).slice(0, 20);
  if (patch.account !== undefined) payload.account = String(patch.account).slice(0, 120);
  if (patch.platform !== undefined) payload.platform = String(patch.platform).slice(0, 60);
  if (patch.type !== undefined) payload.type = String(patch.type).slice(0, 60);
  if (patch.amount !== undefined) payload.amount = Number(patch.amount);
  if (patch.note !== undefined) payload.note = String(patch.note).slice(0, 500);

  try {
    await updateDoc(doc(requireDb(), 'users', userId, 'ledger', safeId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteLedgerDoc(userId: string, entryId: string): Promise<void> {
  const safeId = sanitizeDocId(entryId);
  const path = `users/${userId}/ledger/${safeId}`;
  try {
    await deleteDoc(doc(requireDb(), 'users', userId, 'ledger', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function batchCreateLedgerDocs(
  userId: string,
  entries: LedgerEntry[]
): Promise<void> {
  if (!entries.length) return;
  const colPath = `users/${userId}/ledger`;
  try {
    for (let i = 0; i < entries.length; i += 400) {
      const chunk = entries.slice(i, i + 400);
      const batch = writeBatch(requireDb());
      chunk.forEach((entry) => {
        const safeId = sanitizeDocId(entry.id);
        batch.set(doc(requireDb(), 'users', userId, 'ledger', safeId), {
          ownerId: userId,
          date: String(entry.date || new Date().toISOString().slice(0, 10)).slice(0, 20),
          account: String(entry.account || 'Prop Firm').slice(0, 120),
          ...(entry.platform ? { platform: String(entry.platform).slice(0, 60) } : {}),
          type: String(entry.type || 'Challenge / Eval Fee').slice(0, 60),
          amount: Number(entry.amount || 0),
          note: String(entry.note || '').slice(0, 500),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, colPath);
  }
}

function sanitizeReviewBlocks(blocks: ReviewBlock[]): Record<string, unknown>[] {
  if (!Array.isArray(blocks)) return [];
  let imageBytesBudget = 680000;
  return blocks.slice(0, 120).map((b, idx) => {
    const clean: Record<string, unknown> = {
      id: String(b.id || `blk-${idx}`).slice(0, 80),
      type: String(b.type || 'text').slice(0, 20),
      content: String(b.content || '').slice(0, 5000),
    };
    if (typeof b.checked === 'boolean') clean.checked = b.checked;
    if (b.tone) clean.tone = b.tone;
    if (b.details !== undefined) clean.details = String(b.details).slice(0, 5000);
    if (b.caption !== undefined) clean.caption = String(b.caption).slice(0, 300);
    if (b.status) clean.status = b.status;
    if (typeof b.open === 'boolean') clean.open = b.open;
    if (typeof b.imageData === 'string' && b.imageData.length > 0 && b.imageData.length <= 250000) {
      if (imageBytesBudget - b.imageData.length >= 0) {
        clean.imageData = b.imageData;
        imageBytesBudget -= b.imageData.length;
      }
    }
    return clean;
  });
}

export async function createReviewDoc(
  userId: string,
  review: JournalReview
): Promise<void> {
  const safeId = sanitizeDocId(review.id);
  const path = `users/${userId}/reviews/${safeId}`;
  try {
    await setDoc(doc(requireDb(), 'users', userId, 'reviews', safeId), {
      ownerId: userId,
      kind: review.kind === 'weekly' ? 'weekly' : 'daily',
      startDate: String(review.startDate || '').slice(0, 20),
      endDate: String(review.endDate || review.startDate || '').slice(0, 20),
      title: String(review.title || '').slice(0, 200),
      mindset: String(review.mindset || '').slice(0, 80),
      grade: String(review.grade || '').slice(0, 10),
      tags: Array.isArray(review.tags)
        ? review.tags.slice(0, 20).map((t) => String(t).slice(0, 100))
        : [],
      blocks: sanitizeReviewBlocks(review.blocks),
      updatedDate: String(review.updatedDate || new Date().toISOString().slice(0, 16)).slice(0, 40),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateReviewDoc(
  userId: string,
  reviewId: string,
  review: JournalReview
): Promise<void> {
  const safeId = sanitizeDocId(reviewId);
  const path = `users/${userId}/reviews/${safeId}`;
  try {
    await updateDoc(doc(requireDb(), 'users', userId, 'reviews', safeId), {
      startDate: String(review.startDate || '').slice(0, 20),
      endDate: String(review.endDate || review.startDate || '').slice(0, 20),
      title: String(review.title || '').slice(0, 200),
      mindset: String(review.mindset || '').slice(0, 80),
      grade: String(review.grade || '').slice(0, 10),
      tags: Array.isArray(review.tags)
        ? review.tags.slice(0, 20).map((t) => String(t).slice(0, 100))
        : [],
      blocks: sanitizeReviewBlocks(review.blocks),
      updatedDate: String(review.updatedDate || new Date().toISOString().slice(0, 16)).slice(0, 40),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteReviewDoc(userId: string, reviewId: string): Promise<void> {
  const safeId = sanitizeDocId(reviewId);
  const path = `users/${userId}/reviews/${safeId}`;
  try {
    await deleteDoc(doc(requireDb(), 'users', userId, 'reviews', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function clearAllUserWorkspaceData(
  userId: string,
  defaults: {
    feeSchedule: FeeSchedule;
    strategyTags: string[];
  }
): Promise<void> {
  // Delete stacks before accounts to maintain relational integrity
  const subcollections = ['stacks', 'trades', 'ledger', 'reviews', 'accounts'] as const;

  for (const sub of subcollections) {
    const colPath = `users/${userId}/${sub}`;
    try {
      const q = query(collection(requireDb(), 'users', userId, sub), where('ownerId', '==', userId));
      const snap = await getDocs(q);
      const docs = snap.docs;
      for (let i = 0; i < docs.length; i += 400) {
        const chunk = docs.slice(i, i + 400);
        const batch = writeBatch(requireDb());
        chunk.forEach((d) => batch.delete(d.ref));
        await batch.commit();
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, colPath);
    }
  }

  await updateWorkspaceSettingsDoc(userId, {
    feeSchedule: defaults.feeSchedule,
    strategyTags: defaults.strategyTags,
  });
}

export interface WorkspaceSubscriptionHandlers {
  onSettings: (settings: { feeSchedule?: FeeSchedule; strategyTags?: string[] }) => void;
  onTrades: (trades: Trade[]) => void;
  onAccounts: (accounts: PropAccount[]) => void;
  onStacks: (stacks: CopyStack[]) => void;
  onLedger: (ledger: LedgerEntry[]) => void;
  onReviews: (reviews: JournalReview[]) => void;
  onError: (err: unknown) => void;
}

export function subscribeToUserWorkspace(
  userId: string,
  handlers: WorkspaceSubscriptionHandlers
): Unsubscribe {
  const unsubs: Unsubscribe[] = [];

  const userPath = `users/${userId}`;
  unsubs.push(
    onSnapshot(
      doc(requireDb(), 'users', userId),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data();
          handlers.onSettings({
            feeSchedule: data.feeSchedule && typeof data.feeSchedule === 'object' ? data.feeSchedule : undefined,
            strategyTags: Array.isArray(data.strategyTags) ? data.strategyTags : undefined,
          });
        }
      },
      (err) => {
        handlers.onError(err);
        try {
          handleFirestoreError(err, OperationType.GET, userPath);
        } catch {
          // logged by handleFirestoreError
        }
      }
    )
  );

  const tradesPath = `users/${userId}/trades`;
  unsubs.push(
    onSnapshot(
      query(collection(requireDb(), 'users', userId, 'trades'), where('ownerId', '==', userId)),
      (snap) => {
        const list: Trade[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            date: data.date || '',
            entryTime: data.entryTime || '09:30:00',
            exitTime: data.exitTime || '09:30:00',
            holdSeconds: Number(data.holdSeconds || 0),
            session: data.session || 'NY AM',
            tags: Array.isArray(data.tags) ? data.tags : [],
            account: data.account || '',
            stackName: data.stackName,
            copyMultiplier: data.copyMultiplier,
            instrument: data.instrument || 'MNQ',
            dir: data.dir === 'SHORT' ? 'SHORT' : 'LONG',
            qty: Number(data.qty || 1),
            avgEntry: Number(data.avgEntry || 0),
            avgExit: Number(data.avgExit || 0),
            grossPnl: Number(data.grossPnl || 0),
            fees: Number(data.fees || 0),
            netPnl: Number(data.netPnl || 0),
            mae: Number(data.mae || 0),
            mfe: Number(data.mfe || 0),
            plannedSl: Number(data.plannedSl || 0),
            plannedTp: Number(data.plannedTp || 0),
            plannedRisk: Number(data.plannedRisk || 0),
            plannedReward: Number(data.plannedReward || 0),
            plannedRR: Number(data.plannedRR || 0),
            rMultiple: Number(data.rMultiple || 0),
            rating: Number(data.rating || 0),
            rules: data.rules && typeof data.rules === 'object' ? data.rules : {},
            notes: data.notes || '',
            screenshots: Array.isArray(data.screenshots) ? data.screenshots : [],
          };
        });
        handlers.onTrades(list);
      },
      (err) => {
        handlers.onError(err);
        try {
          handleFirestoreError(err, OperationType.LIST, tradesPath);
        } catch {
          // logged by handleFirestoreError
        }
      }
    )
  );

  const accountsPath = `users/${userId}/accounts`;
  unsubs.push(
    onSnapshot(
      query(collection(requireDb(), 'users', userId, 'accounts'), where('ownerId', '==', userId)),
      (snap) => {
        const list: PropAccount[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            name: data.name || '',
            firm: data.firm || 'MyFundedFutures',
            platform: data.platform || 'Tradovate',
            phase: data.phase || 'Sim Funded / PA',
            accountSize: Number(data.accountSize || 0),
            startingBalance: Number(data.startingBalance || 0),
            manualBalanceOffset: Number(data.manualBalanceOffset || 0),
            profitTarget: Number(data.profitTarget || 0),
            maxDrawdown: Number(data.maxDrawdown || 0),
            drawdownType: data.drawdownType || 'Trailing EOD',
            dailyLossLimit: Number(data.dailyLossLimit || 0),
            status: data.status || 'Running',
            copyRole: data.copyRole || 'Standalone',
            payoutsTotal: Number(data.payoutsTotal || 0),
          };
        });
        handlers.onAccounts(list);
      },
      (err) => {
        handlers.onError(err);
        try {
          handleFirestoreError(err, OperationType.LIST, accountsPath);
        } catch {
          // logged by handleFirestoreError
        }
      }
    )
  );

  const stacksPath = `users/${userId}/stacks`;
  unsubs.push(
    onSnapshot(
      query(collection(requireDb(), 'users', userId, 'stacks'), where('ownerId', '==', userId)),
      (snap) => {
        const list: CopyStack[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            name: data.name || '',
            description: data.description || '',
            leaderAccountId: data.leaderAccountId || '',
            followers: Array.isArray(data.followers) ? data.followers : [],
            createdAt: data.createdDate || new Date().toISOString().slice(0, 10),
          };
        });
        handlers.onStacks(list);
      },
      (err) => {
        handlers.onError(err);
        try {
          handleFirestoreError(err, OperationType.LIST, stacksPath);
        } catch {
          // logged by handleFirestoreError
        }
      }
    )
  );

  const ledgerPath = `users/${userId}/ledger`;
  unsubs.push(
    onSnapshot(
      query(collection(requireDb(), 'users', userId, 'ledger'), where('ownerId', '==', userId)),
      (snap) => {
        const list: LedgerEntry[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            date: data.date || '',
            account: data.account || '',
            platform: data.platform || '',
            type: data.type || 'Payout',
            amount: Number(data.amount || 0),
            note: data.note || '',
          };
        });
        handlers.onLedger(list);
      },
      (err) => {
        handlers.onError(err);
        try {
          handleFirestoreError(err, OperationType.LIST, ledgerPath);
        } catch {
          // logged by handleFirestoreError
        }
      }
    )
  );

  const reviewsPath = `users/${userId}/reviews`;
  unsubs.push(
    onSnapshot(
      query(collection(requireDb(), 'users', userId, 'reviews'), where('ownerId', '==', userId)),
      (snap) => {
        const list: JournalReview[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            kind: data.kind === 'weekly' ? 'weekly' : 'daily',
            startDate: data.startDate || '',
            endDate: data.endDate || data.startDate || '',
            title: data.title || '',
            mindset: data.mindset || '',
            grade: data.grade || '',
            tags: Array.isArray(data.tags) ? data.tags : [],
            blocks: Array.isArray(data.blocks) ? (data.blocks as ReviewBlock[]) : [],
            updatedDate: data.updatedDate || '',
          };
        });
        handlers.onReviews(list);
      },
      (err) => {
        handlers.onError(err);
        try {
          handleFirestoreError(err, OperationType.LIST, reviewsPath);
        } catch {
          // logged by handleFirestoreError
        }
      }
    )
  );

  return () => {
    unsubs.forEach((u) => u());
  };
}
