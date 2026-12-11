// סדנה טנטטיבית — a workshop that is not yet confirmed. §4.9
//
// `tentative` used to be a `?` badge and nothing more: the system went on treating
// the workshop as a real one, raised the readiness alert at it a week out, and
// moved it to בתהליך סגירה once its date passed, as if it had run. And nothing
// ever came back to ask whether it was going to happen at all.
//
// The rule now is **a workshop that is not confirmed is not prepared**. Its date
// is read as the date by which a decision is due — confirm or cancel — and the
// only thing the system raises about it is that decision:
//
//   - the readiness alert (§4.8) is silent for it, and so is the urgency of the
//     משימות נוספות chip on Workshop Detail;
//   - it never moves to בתהליך סגירה on the date alone (`checkAndAdvanceStatus`
//     and the date sweep in `GET /api/sadnaot`);
//   - its row is tinted purple, and from `TENTATIVE_REMINDER_DAYS` before the
//     date it says so: *לא אושרה — לאשר או לבטל*.
//
// Unticking טנטטיבית makes it an ordinary workshop again, and everything above
// comes back at once: a confirmed workshop a few days out that is not ready goes
// red on the spot, and one whose date has passed moves to בתהליך סגירה on the
// next check.

import { daysUntilWorkshop } from "./workshop-readiness"

/**
 * How far ahead the decision reminder starts. Two weeks, because the date on a
 * tentative workshop is usually the deadline for deciding rather than a real
 * booking — "if there is no date by April, it is cancelled" — and a decision
 * needs time to chase the organization before it falls due.
 */
export const TENTATIVE_REMINDER_DAYS = 14

/** The statuses in which `tentative` still means anything. */
const OPEN_STATUSES = new Set(["NEW", "SPECIFIED", "READY"])

export interface TentativeInput {
  tentative: boolean
  cancelled: boolean
  status:    string
}

/**
 * Tentative, and still open to the decision. False for a cancelled workshop (the
 * decision was made) and for anything already in בתהליך סגירה or סגור — a
 * workshop that got there before this rule existed, or was ticked tentative after
 * it ran, has nothing left to confirm.
 */
export function isOpenTentative(w: TentativeInput): boolean {
  return w.tentative && !w.cancelled && OPEN_STATUSES.has(w.status)
}

export interface TentativeReminder {
  /** 0 = today, negative = the date has passed and nobody has decided yet. */
  daysUntil: number
}

/**
 * The decision reminder, or null. Raised from `TENTATIVE_REMINDER_DAYS` before
 * the date and **kept after it** — unlike the readiness alert, which goes quiet
 * once the date passes. A tentative workshop whose date has gone by is exactly
 * the one most in need of a decision, and it no longer closes itself.
 *
 * A live condition, not an event: no dismissal, no timestamp. It clears when
 * the box is unticked or the workshop is cancelled.
 */
export function tentativeReminder(
  w: TentativeInput & { date: Date | string },
  now: Date = new Date()
): TentativeReminder | null {
  if (!isOpenTentative(w)) return null
  const daysUntil = daysUntilWorkshop(w.date, now)
  if (daysUntil > TENTATIVE_REMINDER_DAYS) return null
  return { daysUntil }
}

/** "היום" / "מחר" / "בעוד 9 ימים" / "התאריך עבר" */
export function tentativeReminderPhrase(daysUntil: number): string {
  if (daysUntil < 0)   return "התאריך עבר"
  if (daysUntil === 0) return "היום"
  if (daysUntil === 1) return "מחר"
  if (daysUntil === 2) return "בעוד יומיים"
  return `בעוד ${daysUntil} ימים`
}
