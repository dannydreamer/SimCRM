// Logic checks for unconfirmed workshops (סדנה טנטטיבית) — spec §4.9.
//
//   npm run check:tentative
//
// Pure functions only: no database, no session. The rule being guarded is
// "a workshop that is not confirmed is not prepared":
//
//   1. The readiness alert is silent for a tentative workshop, however close the
//      date and however much is missing — and comes back the moment it is
//      confirmed. If this breaks, a held date goes red a week out and the Tech
//      is told to prepare a workshop nobody has agreed to.
//   2. The decision reminder starts two weeks out and does NOT stop at the date.
//      A tentative workshop whose date has passed is exactly the one that most
//      needs a decision, and it no longer closes itself.
//   3. Cancelled, CLOSING and CLOSED workshops raise nothing, so ticking
//      tentative on an old row cannot resurrect it.
//
// The date-based hold on CLOSING lives in checkAndAdvanceStatus() and the
// sweep in GET /api/sadnaot, which touch the database; they are not covered
// here.

import {
  TENTATIVE_REMINDER_DAYS, isOpenTentative, tentativeReminder, tentativeReminderPhrase,
} from "../src/lib/tentative-workshop"
import { readinessAlert, type ReadinessInput } from "../src/lib/workshop-readiness"
import { type MinorTaskInput } from "../src/lib/workshop-minor-tasks"

let failures = 0
function check(name: string, actual: unknown, expected: unknown) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected)
  if (a !== e) { failures++; console.log(`FAIL ${name}\n  expected ${e}\n  actual   ${a}`) }
  else console.log(`ok   ${name}`)
}

// 11:00 in Israel on 10 Dec 2026. Workshop dates are UTC midnight of the day.
const NOW = new Date("2026-12-10T09:00:00Z")

function reminder(status: string, date: string, over: { tentative?: boolean; cancelled?: boolean } = {}) {
  return tentativeReminder(
    { tentative: over.tentative ?? true, cancelled: over.cancelled ?? false, status, date: `${date}T00:00:00.000Z` },
    NOW
  )
}

console.log("── isOpenTentative ───────────────────────────────────────────────")

check("NEW, tentative → open",       isOpenTentative({ tentative: true,  cancelled: false, status: "NEW" }), true)
check("SPECIFIED, tentative → open", isOpenTentative({ tentative: true,  cancelled: false, status: "SPECIFIED" }), true)
check("READY, tentative → open",     isOpenTentative({ tentative: true,  cancelled: false, status: "READY" }), true)
check("not tentative → not open",    isOpenTentative({ tentative: false, cancelled: false, status: "NEW" }), false)
check("cancelled → decided, not open", isOpenTentative({ tentative: true, cancelled: true, status: "NEW" }), false)
check("CLOSING → nothing to confirm", isOpenTentative({ tentative: true, cancelled: false, status: "CLOSING" }), false)
check("CLOSED → nothing to confirm",  isOpenTentative({ tentative: true, cancelled: false, status: "CLOSED" }), false)

console.log("\n── tentativeReminder: when it is raised ──────────────────────────")

check("window is two weeks", TENTATIVE_REMINDER_DAYS, 14)
check("four months out (the April deadline) → quiet", reminder("NEW", "2027-04-01"), null)
check("15 days out → quiet",              reminder("NEW", "2026-12-25"), null)
check("exactly 14 days out → raised",     reminder("NEW", "2026-12-24"), { daysUntil: 14 })
check("tomorrow → raised",                reminder("SPECIFIED", "2026-12-11"), { daysUntil: 1 })
check("today → raised",                   reminder("NEW", "2026-12-10"), { daysUntil: 0 })
check("date passed → STILL raised — the decision is overdue",
  reminder("NEW", "2026-12-01"), { daysUntil: -9 })
check("long past and still SPECIFIED → still raised (it never closed itself)",
  reminder("SPECIFIED", "2026-10-01"), { daysUntil: -70 })

console.log("\n── tentativeReminder: what it never raises ───────────────────────")

check("confirmed → nothing",  reminder("NEW", "2026-12-11", { tentative: false }), null)
check("cancelled → nothing",  reminder("NEW", "2026-12-11", { cancelled: true }), null)
check("CLOSING → nothing",    reminder("CLOSING", "2026-12-01"), null)
check("CLOSED → nothing",     reminder("CLOSED", "2026-11-01"), null)

console.log("\n── phrase ────────────────────────────────────────────────────────")

check("past",     tentativeReminderPhrase(-3), "התאריך עבר")
check("today",    tentativeReminderPhrase(0),  "היום")
check("tomorrow", tentativeReminderPhrase(1),  "מחר")
check("two days", tentativeReminderPhrase(2),  "בעוד יומיים")
check("nine",     tentativeReminderPhrase(9),  "בעוד 9 ימים")

console.log("\n── readinessAlert: not confirmed, not prepared ───────────────────")

/** Nothing done at all — the loudest possible readiness alert. */
function nothingDone(): ReadinessInput & MinorTaskInput {
  return {
    castingSentAt:         null,
    directorRequested:     false,
    feedbackFormAdded:     false,
    estimatedParticipants: null,
    locationType:          "CENTER",
    otherRoomApproved:     false,
    roomLocations:         [],
    rooms:     [{ id: "r1", cancelled: false, pptReceived: false }],
    scenarios: [{ cancelled: false, maleActorsNeeded: 1, femaleActorsNeeded: 0 }],
    castings:  [],
    tiktakOrdered: false, whatsappGroupOpened: false, namesReceived: false,
    scheduleSent: false, scenariosPrinted: false, summariesPrinted: false, propsPrepared: false,
  }
}
const tomorrow = "2026-12-11T00:00:00.000Z"

check("tentative SPECIFIED tomorrow, nothing done → no red",
  readinessAlert({ ...nothingDone(), status: "SPECIFIED", cancelled: false, tentative: true, date: tomorrow }, NOW),
  null)
check("tentative NEW tomorrow → no red",
  readinessAlert({ ...nothingDone(), status: "NEW", cancelled: false, tentative: true, date: tomorrow }, NOW),
  null)
check("…and it gets the purple reminder instead",
  reminder("SPECIFIED", "2026-12-11"), { daysUntil: 1 })
check("confirmed, same workshop → red comes back at once",
  readinessAlert({ ...nothingDone(), status: "SPECIFIED", cancelled: false, tentative: false, date: tomorrow }, NOW)?.daysUntil,
  1)
check("confirmed NEW tomorrow → red, needs assessment",
  readinessAlert({ ...nothingDone(), status: "NEW", cancelled: false, tentative: false, date: tomorrow }, NOW)?.unmet,
  ["needsAssessment"])

console.log(
  failures === 0
    ? "\n✓ all checks passed\n"
    : `\n✗ ${failures} check(s) failed\n`
)
process.exit(failures === 0 ? 0 : 1)
