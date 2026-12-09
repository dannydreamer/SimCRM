"use client"

import { useEffect, useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import { useUser } from "@/app/(app)/user-context"
import { dismissalKey, pruneDismissals } from "@/lib/notification-window"
import { shortDate, type ActorTraining } from "@/lib/actor-training"
import { CAN_EXPORT_ACTOR_ACTIVITY, hasAny } from "@/lib/roles"
import ActorActivityExportDialog from "@/components/ActorActivityExportDialog"

interface ChangeLog {
  id: string
  changeType: string
  detail: string
}

interface PendingWorkshop {
  id: string
  date: string
  startTime: string
  /** null on workshops sent to casting before the field existed. §3.5.1 */
  training: ActorTraining | null
  groupName: string
  orgName: string
  cancelled: boolean
  /** Non-null only while the cancellation is inside the notification window and
   *  newer than this account — the API has already decided. §4.7.1 */
  cancelledAt: string | null
  castingTotal: number
  castingFilled: number
  castingStarted: boolean
  changeLogs: ChangeLog[]
}

function fmtDate(iso: string) {
  const d = new Date(iso)
  return `${d.getDate()}.${d.getMonth() + 1}.${String(d.getFullYear()).slice(2)}`
}

// אימון שחקנים (§3.5.1): time, the date only when it is not the workshop's own
// day, and the place beneath. Its own column from sm up; inside the date cell on
// a phone, where a fourth column crushed the group names to a word per line.
function TrainingInfo({ w }: { w: PendingWorkshop }) {
  if (!w.training) return <span className="text-xs text-gray-400">טרם הוזן</span>
  return (
    <>
      <span className="text-gray-800">
        {w.training.time}
        {w.training.date !== w.date.slice(0, 10) && (
          <span className="text-gray-500"> · {shortDate(w.training.date)}</span>
        )}
      </span>
      <span className="block text-xs text-gray-400">{w.training.place}</span>
    </>
  )
}

function isComplete(w: PendingWorkshop) {
  return w.castingTotal > 0 && w.castingFilled === w.castingTotal
}

function isPending(w: PendingWorkshop) {
  return !w.cancelled && !isComplete(w)
}

// Date-only comparison, matching the workshop page. A workshop happening today
// still counts as upcoming — the Caster may be fixing its casting that morning.
function isUpcoming(w: PendingWorkshop) {
  const today = new Date(); today.setHours(0, 0, 0, 0)
  const wDate = new Date(w.date); wDate.setHours(0, 0, 0, 0)
  return wDate >= today
}

const LS_DISMISSED_CANCELLATIONS = (userId: string) =>
  `simcrm:dismissed-cancellations:${userId}`

// A separate key from the detail page, so dismissals there and here are
// independent. Scoped per user like every other key in this file — it was the one
// that was not, which meant two people sharing a browser shared their casting
// change-log dismissals: whoever clicked first silenced the banner for the other.
const LS_DISMISSED_LOGS_OVERVIEW = (userId: string) =>
  `simcrm:dismissed-logs-overview:${userId}`

// Filter pills, remembered per user — a Caster who works in ממתינות בלבד
// should not have to re-pick it on every visit.
const LS_FILTERS = (userId: string) => `simcrm:lihukim-filters:${userId}`

export default function LihukimLandingPage() {
  const router = useRouter()
  const user   = useUser()
  const [workshops, setWorkshops] = useState<PendingWorkshop[]>([])
  const [loading,   setLoading]   = useState(true)
  // Defaults for a user who has never touched the pills: every upcoming
  // workshop, cast or not. "ממתינות בלבד" used to be on by default, which hid
  // finished castings the Caster still needs to edit when a room or an actor
  // changes. A stored choice overrides both — see the load effect below.
  const [pendingOnly, setPendingOnly] = useState(false)
  const [upcomingOnly, setUpcomingOnly] = useState(true)
  // Keyed per event — `<workshopId>:<cancelledAtISO>` — not per workshop. §4.7.1
  const [dismissedCancelKeys, setDismissedCancelKeys] = useState<Set<string>>(new Set())
  // Dismissed change-log IDs — own key, independent from the detail page. These
  // stay keyed by log id: each log row is already one event with its own id, so
  // unlike the workshop warnings there was never anything to collide.
  const [dismissedLogIds, setDismissedLogIds] = useState<Set<string>>(new Set())
  const [showExport, setShowExport] = useState(false)

  useEffect(() => {
    fetch("/api/lihukim", { cache: "no-store" })
      .then((r) => r.json())
      .then((data) => {
        const list = Array.isArray(data) ? data : []
        setWorkshops(list)
        setLoading(false)
      })
  }, [])

  // Load dismissed cancellations from localStorage, dropping any whose event has
  // aged out of the window.
  useEffect(() => {
    try {
      const stored = JSON.parse(localStorage.getItem(LS_DISMISSED_CANCELLATIONS(user.id)) ?? "[]")
      setDismissedCancelKeys(new Set(pruneDismissals(Array.isArray(stored) ? stored : [])))
    } catch { /* ignore */ }
  }, [user.id])

  // Restore the filter pills. Read once on mount rather than in a lazy state
  // initialiser: localStorage does not exist during the server render, and
  // reading it at render time would make the two passes disagree.
  useEffect(() => {
    try {
      const stored = JSON.parse(localStorage.getItem(LS_FILTERS(user.id)) ?? "null")
      if (stored && typeof stored === "object") {
        if (typeof stored.pendingOnly  === "boolean") setPendingOnly(stored.pendingOnly)
        if (typeof stored.upcomingOnly === "boolean") setUpcomingOnly(stored.upcomingOnly)
      }
    } catch { /* ignore */ }
  }, [user.id])

  // Load dismissed change-log IDs (overview-specific key, independent from detail page)
  useEffect(() => {
    try {
      const stored = JSON.parse(localStorage.getItem(LS_DISMISSED_LOGS_OVERVIEW(user.id)) ?? "[]")
      setDismissedLogIds(new Set(Array.isArray(stored) ? stored : []))
    } catch { /* ignore */ }
  }, [user.id])

  const newlyCancelledWorkshops = useMemo(
    () => workshops.filter((w) =>
      w.cancelledAt && !dismissedCancelKeys.has(dismissalKey(w.id, w.cancelledAt))),
    [workshops, dismissedCancelKeys]
  )

  // Dismiss a single workshop cancellation, for this user and this cancellation
  function dismissCancellation(workshopId: string, eventAt: string) {
    const next = new Set(pruneDismissals([...dismissedCancelKeys, dismissalKey(workshopId, eventAt)]))
    setDismissedCancelKeys(next)
    try {
      localStorage.setItem(LS_DISMISSED_CANCELLATIONS(user.id), JSON.stringify([...next]))
    } catch { /* ignore */ }
  }

  // Workshops with undismissed ROOM_CANCELLED logs
  const roomCancelledWarnings = useMemo(
    () => workshops.filter((w) =>
      !w.cancelled &&
      w.changeLogs.some((l) => l.changeType === "ROOM_CANCELLED" && !dismissedLogIds.has(l.id))
    ),
    [workshops, dismissedLogIds]
  )

  // Workshops with undismissed ROOM_ADDED logs
  const roomAddedWarnings = useMemo(
    () => workshops.filter((w) =>
      !w.cancelled &&
      w.changeLogs.some((l) => l.changeType === "ROOM_ADDED" && !dismissedLogIds.has(l.id))
    ),
    [workshops, dismissedLogIds]
  )

  // Workshops with undismissed other-type change logs (not room-related)
  const otherChangeWarnings = useMemo(
    () => workshops.filter((w) =>
      !w.cancelled &&
      w.changeLogs.some((l) =>
        l.changeType !== "ROOM_CANCELLED" &&
        l.changeType !== "ROOM_ADDED" &&
        !dismissedLogIds.has(l.id)
      )
    ),
    [workshops, dismissedLogIds]
  )

  // Dismiss logs of a specific type for a workshop
  function dismissLogsForWorkshop(workshopId: string, filterFn: (l: ChangeLog) => boolean) {
    const w = workshops.find((ww) => ww.id === workshopId)
    if (!w) return
    const logIds = w.changeLogs
      .filter((l) => filterFn(l) && !dismissedLogIds.has(l.id))
      .map((l) => l.id)
    const next = new Set([...dismissedLogIds, ...logIds])
    setDismissedLogIds(next)
    try {
      localStorage.setItem(LS_DISMISSED_LOGS_OVERVIEW(user.id), JSON.stringify([...next]))
    } catch { /* ignore */ }
  }

  function dismissRoomCancellation(workshopId: string) {
    dismissLogsForWorkshop(workshopId, (l) => l.changeType === "ROOM_CANCELLED")
  }

  function dismissRoomAdded(workshopId: string) {
    dismissLogsForWorkshop(workshopId, (l) => l.changeType === "ROOM_ADDED")
  }

  function dismissOtherChanges(workshopId: string) {
    dismissLogsForWorkshop(workshopId, (l) =>
      l.changeType !== "ROOM_CANCELLED" && l.changeType !== "ROOM_ADDED"
    )
  }

  // Persist on toggle rather than in an effect watching the state: an effect
  // would also fire on mount, writing the defaults over the stored choice
  // before the restore effect had a chance to apply it.
  function saveFilters(next: { pendingOnly: boolean; upcomingOnly: boolean }) {
    setPendingOnly(next.pendingOnly)
    setUpcomingOnly(next.upcomingOnly)
    try {
      localStorage.setItem(LS_FILTERS(user.id), JSON.stringify(next))
    } catch { /* ignore */ }
  }

  function togglePendingOnly() {
    saveFilters({ pendingOnly: !pendingOnly, upcomingOnly })
  }

  function toggleUpcomingOnly() {
    saveFilters({ pendingOnly, upcomingOnly: !upcomingOnly })
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full">
        <p className="text-sm text-gray-400">טוען...</p>
      </div>
    )
  }

  const pendingCount     = workshops.filter(isPending).length
  // The two filters stack: each one only ever narrows the list.
  const displayWorkshops = workshops.filter((w) =>
    (!pendingOnly  || isPending(w)) &&
    (!upcomingOnly || isUpcoming(w))
  )

  return (
    <div className="flex flex-col h-full">

      {/* Other-change banners (RESENT / COUNTS_CHANGED / SCENARIO_REQ / SCENARIO_CANCELLED) */}
      {/* Color matches detail page: red if casting started, amber if not yet */}
      {!loading && otherChangeWarnings.map((ow) => {
        // Must exclude ROOM_ADDED as well as ROOM_CANCELLED, matching the workshop
        // filter above — both have their own banners, and listing them here too
        // reported the same room change twice.
        const logs = ow.changeLogs.filter((l) =>
          l.changeType !== "ROOM_CANCELLED" && l.changeType !== "ROOM_ADDED" && !dismissedLogIds.has(l.id))
        const isRed = ow.castingStarted
        return (
          <div key={ow.id} className={`mx-8 mt-4 rounded-lg px-4 py-3 flex items-start justify-between gap-3 text-sm shrink-0 border ${
            isRed
              ? "bg-red-50 border-red-300 text-red-800"
              : "bg-amber-50 border-amber-300 text-amber-800"
          }`}>
            <div className="min-w-0">
              <p className="font-semibold mb-0.5">עדכון בסדנה — יש לבדוק לפני ביצוע ליהוק</p>
              <p className={`text-xs ${isRed ? "text-red-700" : "text-amber-700"}`}>
                {fmtDate(ow.date)} · {ow.groupName}
              </p>
              {/* One line per change. Comma-joining them ran distinct facts together
                  into a sentence, so "a whole extra actor is now needed" carried the
                  same weight as everything else and the pool change — the only one
                  that can stop her working — read as a tail on a list. */}
              <ul className={`text-xs mt-1 list-disc pr-4 space-y-0.5 ${isRed ? "text-red-700" : "text-amber-700"}`}>
                {logs.map((l) => (
                  <li key={l.id} className={l.changeType === "COUNTS_CHANGED" ? "font-semibold" : undefined}>
                    {l.detail}
                  </li>
                ))}
              </ul>
            </div>
            <button
              onClick={() => dismissOtherChanges(ow.id)}
              className={`text-xs font-semibold px-2.5 py-1 rounded-full shrink-0 border transition-colors ${
                isRed
                  ? "border-red-300 text-red-700 hover:bg-red-100"
                  : "border-amber-300 text-amber-700 hover:bg-amber-100"
              }`}>
              הבנתי
            </button>
          </div>
        )
      })}

      {/* Room-added warning banners — one per workshop */}
      {!loading && roomAddedWarnings.map((aw) => (
        <div key={aw.id} className="mx-8 mt-4 bg-amber-50 border border-amber-300 rounded-lg px-4 py-3 flex items-start justify-between gap-3 text-sm text-amber-800 shrink-0">
          <div>
            <p className="font-semibold mb-0.5">חדר נוסף לסדנה — יש לעדכן ליהוק</p>
            <p className="text-xs text-amber-700 mt-0.5">{fmtDate(aw.date)} · {aw.groupName}</p>
          </div>
          <button
            onClick={() => dismissRoomAdded(aw.id)}
            className="text-xs font-semibold px-2.5 py-1 rounded-full shrink-0 border border-amber-300 text-amber-700 hover:bg-amber-100 transition-colors">
            הבנתי
          </button>
        </div>
      ))}

      {/* Room-cancellation warning banners — one per workshop */}
      {!loading && roomCancelledWarnings.map((rw) => (
        <div key={rw.id} className="mx-8 mt-4 bg-amber-50 border border-amber-300 rounded-lg px-4 py-3 flex items-start justify-between gap-3 text-sm text-amber-800 shrink-0">
          <div>
            <p className="font-semibold mb-0.5">
              {rw.castingStarted
                ? "חדר בוטל בסדנה שכבר לוהקה — יש לעדכן את השחקנים"
                : "חדר בוטל — יש לעדכן ליהוק"}
            </p>
            <p className="text-xs text-amber-700 mt-0.5">
              {fmtDate(rw.date)} · {rw.groupName} —{" "}
              {rw.changeLogs
                .filter((l) => l.changeType === "ROOM_CANCELLED" && !dismissedLogIds.has(l.id))
                .map((l) => l.detail)
                .join(", ")}
            </p>
          </div>
          <button
            onClick={() => dismissRoomCancellation(rw.id)}
            className="text-xs font-semibold px-2.5 py-1 rounded-full shrink-0 border border-amber-300 text-amber-700 hover:bg-amber-100 transition-colors">
            הבנתי
          </button>
        </div>
      ))}

      {/* Workshop-cancellation banners — one per workshop */}
      {!loading && newlyCancelledWorkshops.map((cw) => (
        <div key={cw.id} className="mx-8 mt-4 bg-red-50 border border-red-300 rounded-lg px-4 py-3 flex items-start justify-between gap-3 text-sm text-red-800 shrink-0">
          <div>
            <p className="font-semibold mb-0.5">סדנה בוטלה — יש לעדכן את השחקנים שלוהקו</p>
            <p className="text-xs text-red-700">{fmtDate(cw.date)} · {cw.groupName} ({cw.orgName})</p>
          </div>
          <button
            onClick={() => dismissCancellation(cw.id, cw.cancelledAt!)}
            className="text-xs font-semibold px-2.5 py-1 rounded-full shrink-0 border border-red-300 text-red-700 hover:bg-red-100 transition-colors">
            הבנתי
          </button>
        </div>
      ))}

      <div className="px-8 pt-6 pb-3 shrink-0">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">ליהוק</h1>
            <p className="text-sm text-gray-400 mt-0.5">
              {pendingCount === 0
                ? "אין סדנאות הממתינות לליהוק"
                : `${pendingCount} סדנאות ממתינות לליהוק`}
              {displayWorkshops.length !== pendingCount && (
                <span className="mr-2 text-gray-300">· {displayWorkshops.length} מוצגות</span>
              )}
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
          {workshops.length > 0 && (
            <>
              <button
                onClick={toggleUpcomingOnly}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                  upcomingOnly
                    ? "bg-navy text-white border-navy"
                    : "bg-white text-gray-600 border-gray-300 hover:border-gray-400"
                }`}>
                {upcomingOnly ? "✓ סדנאות עתידיות בלבד" : "סדנאות עתידיות בלבד"}
              </button>
              <button
                onClick={togglePendingOnly}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                  pendingOnly
                    ? "bg-navy text-white border-navy"
                    : "bg-white text-gray-600 border-gray-300 hover:border-gray-400"
                }`}>
                {pendingOnly ? "✓ ממתינות בלבד" : "ממתינות בלבד"}
              </button>
            </>
          )}
          {/* Who worked which workshops, for the actors' payments. §14 F-05 */}
          {hasAny(user.roles, CAN_EXPORT_ACTOR_ACTIVITY) && (
            <button
              onClick={() => setShowExport(true)}
              className="px-3 py-1.5 text-xs font-semibold border border-gray-300 rounded hover:bg-gray-50 text-gray-700 transition-colors">
              ייצוא פעילות שחקנים
            </button>
          )}
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-auto px-8 pb-8">
        {displayWorkshops.length === 0 ? (
          <p className="text-sm text-gray-400 py-8 text-center">
            {pendingOnly
              ? "אין סדנאות ממתינות לליהוק."
              : upcomingOnly
                ? "אין סדנאות עתידיות שנשלחו לליהוק."
                : "כשסדנאות ישלחו לליהוק הן יופיעו כאן."}
          </p>
        ) : (
          <div className="border border-gray-200 rounded-lg overflow-hidden">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-gray-50 border-b border-gray-200 text-right text-xs text-gray-500 font-medium">
                  <th className="px-4 py-2.5">תאריך</th>
                  <th className="px-4 py-2.5 hidden sm:table-cell">אימון</th>
                  <th className="px-4 py-2.5">קבוצה · ארגון</th>
                  <th className="px-4 py-2.5 text-center">שיבוץ</th>
                </tr>
              </thead>
              <tbody>
                {displayWorkshops.map((w) => {
                  const complete = isComplete(w)
                  const hasRoomWarning = !w.cancelled &&
                    w.changeLogs.some((l) =>
                      (l.changeType === "ROOM_CANCELLED" || l.changeType === "ROOM_ADDED") &&
                      !dismissedLogIds.has(l.id)
                    )
                  const hasOtherWarning = !w.cancelled &&
                    w.changeLogs.some((l) =>
                      l.changeType !== "ROOM_CANCELLED" &&
                      l.changeType !== "ROOM_ADDED" &&
                      !dismissedLogIds.has(l.id)
                    )
                  return (
                    <tr key={w.id}
                      onClick={() => router.push(`/lihukim/${w.id}`)}
                      className={`border-b border-gray-100 last:border-0 transition-colors cursor-pointer ${
                        w.cancelled ? "bg-red-50/40 opacity-70 hover:bg-red-50/60" : "hover:bg-gray-50"
                      }`}>
                      <td className="px-4 py-2.5 whitespace-nowrap font-medium text-gray-900">
                        {fmtDate(w.date)}
                        <span className="block text-xs text-gray-400 font-normal">{w.startTime}</span>
                        <span className="sm:hidden block mt-1.5 text-xs font-normal whitespace-normal">
                          <span className="text-gray-400">אימון: </span><TrainingInfo w={w} />
                        </span>
                      </td>
                      <td className="px-4 py-2.5 whitespace-nowrap hidden sm:table-cell">
                        <TrainingInfo w={w} />
                      </td>
                      <td className="px-4 py-2.5">
                        <span className="font-medium text-gray-800">{w.groupName}</span>
                        <span className="text-gray-400"> · </span>
                        <span className="text-gray-500">{w.orgName}</span>
                        {w.cancelled && (
                          <span className="mr-2 px-1.5 py-0.5 rounded text-xs font-semibold bg-red-100 text-red-600">בוטל</span>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-center">
                        {w.cancelled ? (
                          <span className="text-xs text-red-500 font-medium">בוטל</span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5">
                            <span className={`text-sm font-medium ${
                              complete ? "text-green-600"
                              : w.castingTotal === 0 ? "text-gray-400"
                              : "text-amber-600"
                            }`}>
                              {complete ? "✓ הושלם" : w.castingTotal === 0 ? "אין תרחישים פעילים" : `${w.castingFilled}/${w.castingTotal}`}
                            </span>
                            {/* A locator, not a classifier. This dot cannot appear without
                                its banner at the top of the page — same dismissal set — so
                                it says only "this is the row that banner is about". Which
                                kind of change it was is the banner's job; encoding that
                                here in glyph shapes taught nobody anything. The one
                                distinction kept is the one that changes what the Caster
                                does: red means actors are already cast, so there are
                                people to re-contact. Spec §7.6. */}
                            {(hasRoomWarning || hasOtherWarning) && (
                              <span
                                title={w.castingStarted
                                  ? "יש עדכון בסדנה שכבר לוהקה — ראו/י את ההתראה בראש העמוד"
                                  : "יש עדכון בסדנה — ראו/י את ההתראה בראש העמוד"}
                                className={`text-sm leading-none ${
                                  w.castingStarted ? "text-red-600" : "text-amber-500"
                                }`}>●</span>
                            )}
                          </span>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {showExport && <ActorActivityExportDialog onClose={() => setShowExport(false)} />}
    </div>
  )
}
