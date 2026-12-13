import { Timestamp } from 'firebase/firestore';

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Millis of the end of a due day (YYYY-MM-DD, UTC). The renew rule and the notices share this definition. */
export function dueDayEndMs(dueAt: string): number {
  if (!DAY_RE.test(dueAt)) throw new Error(`bad due day: ${dueAt}`);
  return Date.parse(`${dueAt}T23:59:59Z`);
}

/** `dueAtTs` field value written next to `dueAt` (a loan is renewable until this instant). */
export function dueAtTimestamp(dueAt: string): Timestamp {
  return Timestamp.fromMillis(dueDayEndMs(dueAt));
}
