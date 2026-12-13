import { prisma } from "./prisma"
import { WorkshopStatus } from "@prisma/client"
import { unmetReadyConditions } from "./workshop-readiness"
import { unmetMinorTasks } from "./workshop-minor-tasks"
import { letterProgress } from "./room-letters"

/**
 * Has the workshop finished? Built from `date` + `endTime` ("HH:MM"), with a
 * missing or unparseable end time treated as end of day.
 *
 * Shared by `checkAndAdvanceStatus` below and the date-based sweep in
 * `GET /api/sadnaot`, so a workshop can never read as "over" in the workshops
 * table and "still running" on its own page.
 */
export function workshopHasEnded(
  date: Date | string,
  endTime: string | null,
  now: Date = new Date()
): boolean {
  // Matched rather than split on ":": `"".split(":")` parses as hour 0, which
  // would close a workshop at midnight on its own day rather than after it.
  const hhmm = /^(\d{1,2}):(\d{2})$/.exec(endTime ?? "")
  const h = hhmm ? Number(hhmm[1]) : NaN
  const m = hhmm ? Number(hhmm[2]) : NaN
  const valid = h <= 23 && m <= 59 // false for NaN, so bad data ends the day

  const end = new Date(date)
  end.setHours(valid ? h : 23, valid ? m : 59, 0, 0)
  return now >= end
}

/**
 * Checks whether the workshop should auto-advance or regress in status
 * and performs the update if so. READY, CLOSING, and CLOSED are
 * system-triggered only — no user action can set them directly.
 *
 * Transitions / regressions:
 *  SPECIFIED → READY    : all PPT received + casting fully complete + feedback form added
 *                         + estimated participants set + physical room approved
 *                         + every applicable משימות נוספות task ticked (§4.3.1)
 *  READY     → SPECIFIED: any READY condition becomes unmet (before date), from
 *                         either half of the gate
 *  READY     → CLOSING  : workshop date has passed
 *                         (SPECIFIED/READY → CLOSING is held while the workshop
 *                         is tentative — it may never have run. §4.9)
 *  CLOSING   → CLOSED   : every staffed room has letterReceived (room-letters.ts)
 *  CLOSED    → CLOSING  : any staffed room loses letterReceived
 *
 * Once a workshop is in CLOSING or CLOSED, any active room still without a
 * facilitator is soft-cancelled here — see `cancelUnstaffedRooms` below.
 *
 * Actor feedback is deliberately **not** a closing condition. It is documented
 * when the documenter gets to it, which is often long after the Tech has nothing
 * left to do, and holding the workshop open for it left rows sitting in
 * בתהליך סגירה indefinitely. Feedback entry stays available in CLOSED. §4.5
 *
 * Returns the new status string if a change occurred, otherwise null.
 */
export async function checkAndAdvanceStatus(workshopId: string): Promise<string | null> {
  const w = await prisma.workshop.findUnique({
    where: { id: workshopId },
    select: {
      status: true,
      cancelled: true,
      tentative: true,
      date: true,
      endTime: true,
      castingSentAt: true,
      directorRequested: true,
      feedbackFormAdded: true,
      estimatedParticipants: true,
      locationType: true,
      otherRoomApproved: true,
      // משימות נוספות — the second half of the READY gate (§4.3.1).
      tiktakOrdered: true,
      whatsappGroupOpened: true,
      namesReceived: true,
      scheduleSent: true,
      scenariosPrinted: true,
      summariesPrinted: true,
      propsPrepared: true,
      roomLocations: { select: { location: true } },
      rooms: {
        where: { cancelled: false },
        select: { id: true, facilitatorId: true, pptReceived: true, letterReceived: true },
      },
      scenarios: {
        where: { cancelled: false },
        select: { maleActorsNeeded: true, femaleActorsNeeded: true },
      },
      castings: {
        where: {
          OR: [
            { roomId: null },
            { room: { cancelled: false } },
          ],
        },
        select: { isDirector: true, roomId: true },
      },
    },
  })

  if (!w || w.cancelled) return null

  const now = new Date()
  const hasEnded = workshopHasEnded(w.date, w.endTime, now)

  // ── Helper: evaluate every READY condition, both halves ──────────────────
  // The conditions themselves live in workshop-readiness.ts (the five big ones,
  // §4.3) and workshop-minor-tasks.ts (משימות נוספות, §4.3.1), which the workshop
  // table's readiness alert and the Detail page checklist also read — so the
  // gate and the screens that explain it can never drift apart.
  //
  // Both halves block identically. The split exists only so the banners can list
  // every big blocker while naming just the next few minor tasks.
  function readyConditionsMet(): boolean {
    const bigUnmet = unmetReadyConditions({
      castingSentAt:         w!.castingSentAt,
      directorRequested:     w!.directorRequested,
      feedbackFormAdded:     w!.feedbackFormAdded,
      estimatedParticipants: w!.estimatedParticipants,
      locationType:          w!.locationType,
      otherRoomApproved:     w!.otherRoomApproved,
      roomLocations:         w!.roomLocations.map((l) => l.location),
      // Rooms and scenarios are already filtered to the active ones by the query.
      rooms:     w!.rooms,
      scenarios: w!.scenarios,
      castings:  w!.castings,
    })
    if (bigUnmet.length > 0) return false

    return unmetMinorTasks({
      locationType:     w!.locationType,
      tiktakOrdered:    w!.tiktakOrdered,
      whatsappGroupOpened: w!.whatsappGroupOpened,
      namesReceived:    w!.namesReceived,
      scheduleSent:     w!.scheduleSent,
      scenariosPrinted: w!.scenariosPrinted,
      summariesPrinted: w!.summariesPrinted,
      propsPrepared:    w!.propsPrepared,
    }).length === 0
  }

  let newStatus: string | null = null

  // A tentative workshop whose date has passed is waiting for someone to decide
  // whether it happened, not for its letters: it holds where it is, and nothing
  // else is evaluated once it is over. Unticking טנטטיבית is a PATCH, which calls
  // this again and closes it then. §4.9
  const closesOnDate = !w.tentative

  if (w.status === "SPECIFIED") {
    if (hasEnded) {
      if (closesOnDate) newStatus = "CLOSING"
    } else if (readyConditionsMet()) {
      newStatus = "READY"
    }

  } else if (w.status === "READY") {
    if (hasEnded) {
      if (closesOnDate) newStatus = "CLOSING"
    } else if (!readyConditionsMet()) {
      // Regression: a condition was unmet before the end time passed
      newStatus = "SPECIFIED"
    }

  } else if (w.status === "CLOSING") {
    // Only staffed rooms owe a letter — an unstaffed room can't have one ticked.
    if (letterProgress(w.rooms).allIn) newStatus = "CLOSED"

  } else if (w.status === "CLOSED") {
    // Regression: a letter was unchecked
    if (!letterProgress(w.rooms).allIn) newStatus = "CLOSING"
  }

  // A room that reached the end of its workshop with nobody assigned never ran.
  // Facilitator assignment is frozen from CLOSING on, so it never will.
  const effective = newStatus ?? w.status
  if ((effective === "CLOSING" || effective === "CLOSED") && w.rooms.some((r) => !r.facilitatorId)) {
    await cancelUnstaffedRooms([workshopId])
  }

  if (newStatus) {
    await prisma.workshop.update({ where: { id: workshopId }, data: { status: newStatus as WorkshopStatus } })
    return newStatus
  }

  return null
}

/**
 * Soft-cancels every active room with no facilitator in the given workshops —
 * a room booked, never staffed and never cancelled, once its workshop is over.
 * Spec §4.4.
 *
 * Called on the way into CLOSING (here, and from the date sweep in
 * `GET /api/sadnaot`) and on any later evaluation, which catches workshops that
 * were already past their date when this rule arrived.
 *
 * Deliberately quieter than a manual cancellation (§4.7): no room-cancelled
 * banner and no `ROOM_CANCELLED` log for the Caster, because the workshop has
 * already happened and there is nothing for anyone to act on. Step 2 castings
 * in the room are kept — every query already ignores castings in a cancelled
 * room, so they drop out of the counts without losing the record.
 */
export async function cancelUnstaffedRooms(workshopIds: string[]): Promise<void> {
  if (workshopIds.length === 0) return
  await prisma.room.updateMany({
    where: { workshopId: { in: workshopIds }, cancelled: false, facilitatorId: null },
    data:  { cancelled: true },
  })
}
