import { doc, runTransaction, serverTimestamp } from 'firebase/firestore';
import { ApiError, apiFetch } from './apiClient';
import { db, auth } from '../config/firebase';
import { isFree } from '../config/edition';
import { dueAtTimestamp } from '../utils/loanTime';
import { RenewError, istToday, planRenewal, rulesFromDoc } from '../utils/renewal';

export interface RenewResult {
  dueAt: string;
  dueDate: string;
  renewals: number;
}

const MESSAGES: Record<string, string> = {
  already_renewed: 'This book was already renewed once.',
  overdue: 'Overdue books cannot be renewed. Please return it.',
  requested_by_other: 'Another student has requested this book, so it cannot be renewed.',
  not_active: 'Only books you are currently reading can be renewed.',
  not_your_loan: 'This loan is not yours.',
  not_found: 'Loan not found.',
  no_due_date: 'This loan has no due date to extend.',
  ask_desk: 'This loan cannot be renewed in the app. Please ask the library desk.'
};

export function renewMessage(err: unknown): string {
  if (err instanceof RenewError) return MESSAGES[err.code] ?? 'Could not renew right now. Try again later.';
  if (err instanceof ApiError) return MESSAGES[err.code] ?? 'Could not renew right now. Try again later.';
  return 'Could not reach the server. Try again later.';
}

/**
 * Full edition: renews through the backend (the server enforces every rule).
 * Free edition: one client transaction reads the loan, config/rules and the book's borrow lock, applies the same plan as the
 * server (utils/renewal.ts, parity-tested) and writes dueAt/dueAtTs/renewals; the security rules re-check every bound.
 */
export function renewLoan(loanId: string, nowMs: number = Date.now()): Promise<RenewResult> {
  if (!isFree()) return apiFetch<RenewResult>(`/v1/loans/${encodeURIComponent(loanId)}/renew`, { method: 'POST' });
  return renewOnDevice(loanId, nowMs);
}

async function renewOnDevice(loanId: string, nowMs: number): Promise<RenewResult> {
  try {
    return await renewTransaction(loanId, nowMs);
  } catch (e) {
    // A concurrent renewal can make the rules refuse a write built from a stale read. Run once more: the fresh read then gives the
    // real reason (already renewed, ...). A second denial is a rule refusal the app cannot explain, so it goes to the desk.
    if ((e as { code?: string })?.code !== 'permission-denied') throw e;
    try {
      return await renewTransaction(loanId, nowMs);
    } catch (e2) {
      if ((e2 as { code?: string })?.code === 'permission-denied') throw new RenewError('ask_desk');
      throw e2;
    }
  }
}

async function renewTransaction(loanId: string, nowMs: number): Promise<RenewResult> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new RenewError('not_your_loan');
  const loanRef = doc(db, 'loans', loanId);
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(loanRef);
    if (!snap.exists()) throw new RenewError('not_found');
    const loan = snap.data() as Record<string, any>;
    // Loans written before the free edition have no dueAtTs; the rules cannot bound them, so the desk renews those.
    if (loan.studentUid === uid && loan.status === 'active' && !loan.dueAtTs) throw new RenewError('ask_desk');
    const rulesSnap = await tx.get(doc(db, 'config', 'rules'));
    const rules = rulesFromDoc(rulesSnap.exists() ? (rulesSnap.data() as Record<string, unknown>) : null);
    const lockSnap = await tx.get(doc(db, 'borrowLocks', String(loan.bookId)));
    const plan = planRenewal(loan as any, uid, istToday(nowMs), rules, lockSnap.exists());
    tx.update(loanRef, {
      dueAt: plan.dueAt,
      dueAtTs: dueAtTimestamp(plan.dueAt),
      renewals: plan.renewals,
      updatedAt: serverTimestamp()
    });
    return plan;
  });
}
