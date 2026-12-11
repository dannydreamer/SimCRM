"use client"

import { useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useUser } from "@/app/(app)/user-context"
import {
  READY_CONDITION_LABEL, daysUntilPhrase,
  type ReadyConditionKey,
} from "@/lib/workshop-readiness"
import { type MinorTaskKey } from "@/lib/workshop-minor-tasks"
import { CASTING_STATE_LABEL, type CastingState } from "@/lib/casting-progress"
import { CAN_CREATE_WORKSHOP, hasAny } from "@/lib/roles"
import { dismissalKey, pruneDismissals } from "@/lib/notification-window"
import { formatTraining, type ActorTraining } from "@/lib/actor-training"
import { isOpenTentative, tentativeReminderPhrase, type TentativeReminder } from "@/lib/tentative-workshop"

interface Facilitator { id: string; name: string }

/** Non-null only while the workshop is a week or less away and not yet מוכן. §11 */
interface Readiness {
  daysUntil: number
  unmet: ReadyConditionKey[]
  /**
   * Outstanding משימות נוספות (§4.3.1). Shown here as a count only — this banner
   * renders a row per workshop, and naming three tasks each turned it into a
   * wall. The Detail page names the next few. §8.2
   */
  minorUnmet: MinorTaskKey[]
}

interface WorkshopRow {
  id: string; date: string; startTime: string; endTime: string
  numRooms: number; status: string; tentative: boolean; cancelled: boolean
  groupName: string; orgId: string; orgName: string
  authorId: string | null; authorName: string | null
  roomFacilitators: Facilitator[]
  slottingFilled: number; slottingTotal: number; slottingTentative: boolean
  castingFilled: number; castingTotal: number
  casting: { started: boolean; complete: boolean; required: boolean }
  castingState: CastingState
  scenarioWritten: boolean
  feedbackFormAdded: boolean
  pptFilled: number; pptTotal: number
  letterFilled: number; letterTotal: number
  feedbackMissing: number
  feedbackExpected: number
  readiness: Readiness | null
  /** Non-null from two weeks before the date of an unconfirmed workshop, and after it. §4.9 */
  tentativeReminder: TentativeReminder | null
  castingSentAt: string | null
  postponedWarning: boolean
  roomCancelledWarning: boolean
  // When each warning fired, or null once it is outside the 14-day notification
  // window or predates this account. Already decided by the API — a non-null
  // value means "raise the banner", and no date maths happens here. §4.7.1
  cancelledAt: string | null
  postponedWarningAt: string | null
  roomCancelledWarningAt: string | null
  /** אימון שחקנים (§3.5.1) — null on legacy workshops never given one. */
  training: ActorTraining | null
  /** The training moved on its own — same window and dismissal rules as above. */
  trainingChangedAt: string | null
  topics: { id: string; name: string }[]
}

const STATUS_HE: Record<string, string> = {
  NEW: "סדנה חדשה", SPECIFIED: "בוצע איתור צרכים",
  READY: "מוכן", CLOSING: "בתהליך סגירה",
  CLOSED: "סגור", CANCELLED: "בוטל",
}
const STATUS_COLOR: Record<string, string> = {
  NEW: "bg-gray-100 text-gray-600", SPECIFIED: "bg-blue-50 text-blue-700",
  READY: "bg-green-50 text-green-700", CLOSING: "bg-amber-50 text-amber-700",
  CLOSED: "bg-gray-100 text-gray-500", CANCELLED: "bg-red-50 text-red-600",
}
const STATUS_ORDER = ["NEW", "SPECIFIED", "READY", "CLOSING", "CLOSED", "CANCELLED"]

type ViewFilter = "open" | "closed" | "all"
type SortCol   = "date" | "orgName" | "status"

const VIEW_BUTTONS: { key: ViewFilter; label: string }[] = [
  { key: "open",   label: "עתידיות + פתוחות" },
  { key: "closed", label: "עברו ונסגרו" },
  { key: "all",    label: "הכל" },
]

function fmtDate(iso: string) {
  const d = new Date(iso)
  return `${d.getDate()}.${d.getMonth() + 1}.${String(d.getFullYear()).slice(2)}`
}

// ── Badge helpers ──────────────────────────────────────────────────────────────

function CheckBadge({ ok, warn, href }: { ok: boolean; warn?: boolean; href?: string }) {
  if (ok)   return <span className="text-brand-green font-bold text-base">✓</span>
  if (warn) {
    const inner = <span className="inline-block px-1.5 py-0.5 rounded bg-amber-100 text-amber-700 text-xs font-semibold">⚠</span>
    return href ? <Link href={href} onClick={(e) => e.stopPropagation()}>{inner}</Link> : inner
  }
  return <span className="text-gray-300 text-xs">—</span>
}

function FractionBadge({ filled, total, href, alwaysFraction }: { filled: number; total: number; href?: string; alwaysFraction?: boolean }) {
  if (total === 0) return <span className="text-gray-300 text-xs">—</span>
  const complete = filled === total
  const showCheck = complete && !alwaysFraction
  const inner = (
    <span className={`text-xs font-medium ${complete ? "text-brand-green" : "text-amber-700"}`}>
      {showCheck ? "✓" : `${filled}/${total}`}
    </span>
  )
  if (!complete && href) return <Link href={href} className="hover:underline" onClick={(e) => e.stopPropagation()}>{inner}</Link>
  return inner
}

// Casting is four states and no number. The Tech's stake in casting is handing it
// over and knowing when it is finished; the slot counting belongs to the Caster,
// on /lihukim. Spec §7.7.
//
// BLOCKED reads ⏳! rather than a plain ⏳ — in progress, and stuck. A bare
// hourglass says "someone else is working on it", which is the wrong thing to say
// to the only person who can unstick it.
// NOT_NEEDED draws the same grey dash as NOT_SENT — there is nothing to act on in
// either case — but carries its own tooltip. A workshop that needs no actors is
// not waiting to be sent, and saying it was made the column read as an
// outstanding task that no one could ever clear.
function CastingBadge({ state, href }: { state: CastingState; href?: string }) {
  if (state === "NOT_NEEDED")
    return <span title={CASTING_STATE_LABEL.NOT_NEEDED} className="text-gray-300 text-xs">—</span>
  if (state === "NOT_SENT")
    return <span title={CASTING_STATE_LABEL.NOT_SENT} className="text-gray-300 text-xs">—</span>
  if (state === "COMPLETE")
    return <span title={CASTING_STATE_LABEL.COMPLETE} className="text-brand-green font-bold text-base">✓</span>
  const inner = state === "BLOCKED"
    ? <span title={CASTING_STATE_LABEL.BLOCKED} className="text-sm leading-none font-bold text-red-600">⏳!</span>
    : <span title={CASTING_STATE_LABEL.IN_PROGRESS} className="text-sm leading-none">⏳</span>
  return href
    ? <Link href={href} className="hover:underline" onClick={(e) => e.stopPropagation()}>{inner}</Link>
    : inner
}

// Gated on how much feedback is actually expected — the number of actors cast
// into active rooms — not on castingTotal. castingTotal is the theoretical slot
// count and is already > 0 before anyone has been cast, which turned "nobody is
// cast, so nothing is missing" into a green ✓ on workshops that had not happened.
function FeedbackBadge({ missing, expected, href }: { missing: number; expected: number; href?: string }) {
  if (expected === 0) return <span className="text-gray-300 text-xs">—</span>
  if (missing === 0) return <span className="text-brand-green font-bold text-base">✓</span>
  const inner = (
    <span className="inline-block px-1.5 py-0.5 rounded bg-amber-100 text-amber-700 text-xs font-semibold">⚠ {missing}</span>
  )
  return href ? <Link href={href} onClick={(e) => e.stopPropagation()}>{inner}</Link> : inner
}

// The row's half of the decision reminder (§4.9). Purple, like the row, and
// never beside the red badge — a tentative workshop raises no readiness alert.
function DecisionBadge({ reminder }: { reminder: TentativeReminder }) {
  return (
    <span className="inline-block mt-1 px-1.5 py-0.5 rounded bg-purple-600 text-white text-xs font-bold">
      ❓ {tentativeReminderPhrase(reminder.daysUntil)} — לא אושרה, לאשר או לבטל
    </span>
  )
}

// The row's half of the readiness alert. The banner above the table carries the
// detail; the badge's only job is to make the row impossible to scroll past.
function NotReadyBadge({ readiness }: { readiness: Readiness }) {
  const needsAssessment = readiness.unmet[0] === "needsAssessment"
  return (
    <span className="inline-block mt-1 px-1.5 py-0.5 rounded bg-red-600 text-white text-xs font-bold">
      🚨 {daysUntilPhrase(readiness.daysUntil)} — {needsAssessment ? "טרם בוצע איתור צרכים" : "לא מוכן"}
    </span>
  )
}

function SortTh({ col, label, sortCol, sortDir, onSort, className = "" }: {
  col: SortCol; label: string; sortCol: SortCol; sortDir: "asc" | "desc"
  onSort: (col: SortCol) => void; className?: string
}) {
  const active = sortCol === col
  return (
    <th className={`px-3 py-2.5 ${className}`}>
      <button
        onClick={() => onSort(col)}
        className="flex items-center gap-1 hover:text-gray-800 transition-colors"
      >
        {label}
        <span className={`text-xs ${active ? "text-gray-700" : "text-gray-300"}`}>
          {active ? (sortDir === "asc" ? "↑" : "↓") : "↕"}
        </span>
      </button>
    </th>
  )
}

// Dismissals are stored per user, per *event* — `<workshopId>:<eventAtISO>`, via
// dismissalKey() — not per workshop. Dismissing today's room cancellation must
// not silence next week's. Entries whose event has aged out of the window are
// pruned on every write, so these arrays stay small instead of growing for the
// life of the account. §4.7.1
const LS_DISMISSED_CANCELLATIONS  = (userId: string) => `simcrm:dismissed-cancellations:${userId}`
const LS_DISMISSED_POSTPONEMENTS  = (userId: string) => `simcrm:dismissed-postponements:${userId}`
const LS_DISMISSED_ROOM_CANCELLED = (userId: string) => `simcrm:dismissed-room-cancelled:${userId}`
const LS_DISMISSED_TRAINING       = (userId: string) => `simcrm:dismissed-training-changed:${userId}`

// ── Main component ─────────────────────────────────────────────────────────────

export default function SadnaotPage() {
  const router    = useRouter()
  const user      = useUser()
  const isManager = user.roles.includes("MANAGER")
  const isTech    = user.roles.includes("TECH")
  const isCaster  = user.roles.includes("CASTER")
  const canCreateWorkshop = hasAny(user.roles, CAN_CREATE_WORKSHOP)

  const [workshops, setWorkshops] = useState<WorkshopRow[]>([])
  const [loading, setLoading]     = useState(true)
  const [dismissedCancelKeys,        setDismissedCancelKeys]        = useState<Set<string>>(new Set())
  const [dismissedPostponedKeys,     setDismissedPostponedKeys]     = useState<Set<string>>(new Set())
  const [dismissedRoomCancelledKeys, setDismissedRoomCancelledKeys] = useState<Set<string>>(new Set())
  const [dismissedTrainingKeys,      setDismissedTrainingKeys]      = useState<Set<string>>(new Set())

  const [viewFilter,        setViewFilter]        = useState<ViewFilter>("open")
  const [facilitatorFilter, setFacilitatorFilter] = useState<string>("all")
  const [topicFilter,       setTopicFilter]       = useState<string>("all")
  const [dateFrom,          setDateFrom]          = useState("")
  const [dateTo,            setDateTo]            = useState("")
  const [castingPending,    setCastingPending]    = useState(false)
  const [feedbackPending,   setFeedbackPending]   = useState(false)
  const [notReadyOnly,      setNotReadyOnly]      = useState(false)
  const [tentativeOnly,     setTentativeOnly]     = useState(false)
  const [sortCol,           setSortCol]           = useState<SortCol>("date")
  const [sortDir,           setSortDir]           = useState<"asc" | "desc">("asc")

  useEffect(() => {
    fetch("/api/sadnaot", { cache: "no-store" })
      .then((r) => r.json())
      .then((data) => { setWorkshops(data); setLoading(false) })
  }, [])

  useEffect(() => {
    try {
      // Pruned on read as well as on write, so a browser that has not been back
      // in a fortnight tidies itself on the way in.
      const load = (key: string) => {
        const stored = JSON.parse(localStorage.getItem(key) ?? "[]")
        return new Set<string>(pruneDismissals(Array.isArray(stored) ? stored : []))
      }
      setDismissedCancelKeys(load(LS_DISMISSED_CANCELLATIONS(user.id)))
      setDismissedPostponedKeys(load(LS_DISMISSED_POSTPONEMENTS(user.id)))
      setDismissedRoomCancelledKeys(load(LS_DISMISSED_ROOM_CANCELLED(user.id)))
      setDismissedTrainingKeys(load(LS_DISMISSED_TRAINING(user.id)))
    } catch { /* ignore */ }
  }, [user.id])

  // A banner shows when the API sent a timestamp — meaning the event is inside
  // the 14-day window and newer than this account — and this user has not
  // dismissed that particular event. The booleans are no longer consulted here;
  // they still drive the row's own strikethrough and ⚠ marks further down.
  const newlyCancelledWorkshops = useMemo(
    () => workshops.filter((w) =>
      w.cancelledAt && !dismissedCancelKeys.has(dismissalKey(w.id, w.cancelledAt))),
    [workshops, dismissedCancelKeys]
  )
  const newlyPostponedWorkshops = useMemo(
    () => (isManager || isTech)
      ? workshops.filter((w) =>
          !w.cancelled && w.postponedWarningAt &&
          !dismissedPostponedKeys.has(dismissalKey(w.id, w.postponedWarningAt)))
      : [],
    [workshops, dismissedPostponedKeys, isManager, isTech]
  )
  const newlyRoomCancelledWorkshops = useMemo(
    () => (isManager || isTech)
      ? workshops.filter((w) =>
          !w.cancelled && w.roomCancelledWarningAt &&
          !dismissedRoomCancelledKeys.has(dismissalKey(w.id, w.roomCancelledWarningAt)))
      : [],
    [workshops, dismissedRoomCancelledKeys, isManager, isTech]
  )
  const trainingChangedWorkshops = useMemo(
    () => (isManager || isTech)
      ? workshops.filter((w) =>
          !w.cancelled && w.trainingChangedAt &&
          !dismissedTrainingKeys.has(dismissalKey(w.id, w.trainingChangedAt)))
      : [],
    [workshops, dismissedTrainingKeys, isManager, isTech]
  )

  // A live condition, not an event — it clears itself the moment the workshop
  // becomes מוכן or the date passes. So there is nothing to dismiss and no
  // localStorage key, unlike the banners above. Manager and Tech act on it. §11
  const notReadySoon = useMemo(
    () => (isManager || isTech)
      ? workshops
          .filter((w) => w.readiness)
          .sort((a, b) =>
            a.readiness!.daysUntil - b.readiness!.daysUntil ||
            a.orgName.localeCompare(b.orgName, "he"))
      : [],
    [workshops, isManager, isTech]
  )

  // Unconfirmed workshops whose decision is due or overdue — counted on the
  // טנטטיביות filter rather than given a banner of their own: the purple rows
  // are the reminder, and the count says how many are waiting. §4.9
  const decisionsDue = useMemo(
    () => workshops.filter((w) => w.tentativeReminder).length,
    [workshops]
  )

  // One dismissal path for all three banners: add this event's key, prune the
  // ones that have aged out, store. Takes the event timestamp rather than
  // reaching for it, so the caller cannot pass a workshop whose banner is not
  // actually showing.
  function dismiss(
    storageKey: string,
    current: Set<string>,
    apply: (next: Set<string>) => void,
    workshopId: string,
    eventAt: string
  ) {
    const next = new Set(pruneDismissals([...current, dismissalKey(workshopId, eventAt)]))
    apply(next)
    try { localStorage.setItem(storageKey, JSON.stringify([...next])) } catch { /* ignore */ }
  }

  const dismissCancellation = (workshopId: string, eventAt: string) =>
    dismiss(LS_DISMISSED_CANCELLATIONS(user.id), dismissedCancelKeys, setDismissedCancelKeys, workshopId, eventAt)
  const dismissPostponement = (workshopId: string, eventAt: string) =>
    dismiss(LS_DISMISSED_POSTPONEMENTS(user.id), dismissedPostponedKeys, setDismissedPostponedKeys, workshopId, eventAt)
  const dismissRoomCancelled = (workshopId: string, eventAt: string) =>
    dismiss(LS_DISMISSED_ROOM_CANCELLED(user.id), dismissedRoomCancelledKeys, setDismissedRoomCancelledKeys, workshopId, eventAt)
  const dismissTrainingChanged = (workshopId: string, eventAt: string) =>
    dismiss(LS_DISMISSED_TRAINING(user.id), dismissedTrainingKeys, setDismissedTrainingKeys, workshopId, eventAt)

  // Everything this filter matches is now סגור — feedback stopped holding a
  // workshop open (§4.5) — and the default view hides סגור, so switching it on
  // from there would silently match nothing. It moves the view to הכל instead:
  // the segmented control visibly changes, rather than the filter quietly
  // overriding it.
  function toggleFeedbackPending() {
    const next = !feedbackPending
    setFeedbackPending(next)
    if (next && viewFilter === "open") setViewFilter("all")
  }

  function handleSort(col: SortCol) {
    if (sortCol === col) setSortDir((d) => d === "asc" ? "desc" : "asc")
    else { setSortCol(col); setSortDir("asc") }
  }

  const facilitatorOptions = useMemo(() => {
    const map = new Map<string, string>()
    workshops.forEach((w) => {
      if (w.authorId && w.authorName) map.set(w.authorId, w.authorName)
      w.roomFacilitators.forEach((f) => map.set(f.id, f.name))
    })
    return Array.from(map.entries())
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name, "he"))
  }, [workshops])

  const topicOptions = useMemo(() => {
    const map = new Map<string, string>()
    workshops.forEach((w) => w.topics.forEach((t) => map.set(t.id, t.name)))
    return Array.from(map.entries())
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name, "he"))
  }, [workshops])

  const { active, cancelled } = useMemo(() => {
    const passes = (w: WorkshopRow) => {
      if (viewFilter === "open"   && (w.status === "CLOSED" || w.status === "CANCELLED")) return false
      if (viewFilter === "closed" && w.status !== "CLOSED") return false
      if (facilitatorFilter !== "all") {
        const involved = w.authorId === facilitatorFilter ||
          w.roomFacilitators.some((f) => f.id === facilitatorFilter)
        if (!involved) return false
      }
      if (topicFilter !== "all" && !w.topics.some((t) => t.id === topicFilter)) return false
      if (dateFrom && w.date < dateFrom) return false
      if (dateTo   && w.date > dateTo + "T23:59:59") return false
      if (castingPending  && !(w.castingTotal > 0 && w.castingFilled < w.castingTotal)) return false
      if (feedbackPending && w.feedbackMissing === 0) return false
      if (notReadyOnly    && !w.readiness) return false
      if (tentativeOnly   && !isOpenTentative(w)) return false
      return true
    }

    const all = workshops.filter(passes)

    const sorted = [...all].sort((a, b) => {
      let cmp = 0
      if (sortCol === "date")    cmp = new Date(a.date).getTime() - new Date(b.date).getTime()
      if (sortCol === "orgName") cmp = a.orgName.localeCompare(b.orgName, "he")
      if (sortCol === "status")  cmp = STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status)
      return sortDir === "asc" ? cmp : -cmp
    })

    return {
      active:    sorted.filter((w) => !w.cancelled),
      cancelled: viewFilter === "all" ? sorted.filter((w) => w.cancelled) : [],
    }
  }, [workshops, viewFilter, facilitatorFilter, topicFilter, dateFrom, dateTo, castingPending, feedbackPending, notReadyOnly, tentativeOnly, sortCol, sortDir])

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="px-8 pt-6 pb-3 flex items-start justify-between shrink-0">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">סדנאות</h1>
          <p className="text-sm text-gray-400 mt-0.5">
            {loading ? "טוען..." : `${active.length} סדנאות`}
          </p>
        </div>
        {canCreateWorkshop && (
          <Link href="/sadnaot/new"
            className="px-4 py-2 bg-navy text-white text-sm font-medium rounded hover:bg-navy-dark transition-colors">
            + סדנה חדשה
          </Link>
        )}
      </div>

      {/* Alert banners */}
      {!loading && notReadySoon.length > 0 && (
        <div className="mx-8 mb-1.5 bg-red-50 border-2 border-red-400 rounded-lg px-4 py-3 shrink-0">
          <p className="text-sm font-bold text-red-800 mb-2">
            🚨 {notReadySoon.length === 1
              ? "סדנה בשבוע הקרוב שאינה מוכנה"
              : `${notReadySoon.length} סדנאות בשבוע הקרוב שאינן מוכנות`}
          </p>
          <ul className="flex flex-col gap-1">
            {notReadySoon.map((w) => (
              <li key={w.id}>
                <button
                  onClick={() => router.push(`/sadnaot/${w.id}`)}
                  className="w-full text-right flex flex-wrap items-center gap-x-2 gap-y-1 rounded px-2 py-1 hover:bg-red-100 transition-colors">
                  <span className="px-1.5 py-0.5 rounded bg-red-600 text-white text-xs font-bold shrink-0">
                    {daysUntilPhrase(w.readiness!.daysUntil)}
                  </span>
                  <span className="text-sm font-semibold text-red-900">
                    {fmtDate(w.date)} · {w.orgName} — {w.groupName}
                  </span>
                  {w.readiness!.unmet.length > 0 && (
                    <span className="text-xs text-red-700">חסר:</span>
                  )}
                  {w.readiness!.unmet.map((k) => (
                    <span key={k}
                      className="px-1.5 py-0.5 rounded bg-white border border-red-300 text-red-700 text-xs font-medium">
                      {READY_CONDITION_LABEL[k]}
                    </span>
                  ))}
                  {/* Count only, never the task names — see the Readiness type. */}
                  {w.readiness!.minorUnmet.length > 0 && (
                    <span className="px-1.5 py-0.5 rounded bg-red-100/60 border border-red-200 text-red-700 text-xs">
                      ועוד <span className="font-mono" dir="ltr">{w.readiness!.minorUnmet.length}</span> משימות נוספות
                    </span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {!loading && newlyCancelledWorkshops.map((cw) => (
        <div key={cw.id} className="mx-8 mb-1 bg-red-50 border border-red-300 rounded-lg px-4 py-3 flex items-start justify-between gap-3 text-sm text-red-800 shrink-0">
          <div>
            <p className="font-semibold mb-0.5">סדנה בוטלה — יש לעדכן את כל הגורמים הרלוונטיים</p>
            <p className="text-xs text-red-700">{fmtDate(cw.date)} · {cw.groupName} ({cw.orgName})</p>
          </div>
          <button onClick={() => dismissCancellation(cw.id, cw.cancelledAt!)}
            className="text-xs font-semibold px-2.5 py-1 rounded-full shrink-0 border border-red-300 text-red-700 hover:bg-red-100 transition-colors">
            הבנתי
          </button>
        </div>
      ))}
      {!loading && newlyPostponedWorkshops.map((pw) => (
        <div key={pw.id} className="mx-8 mb-1 bg-orange-50 border border-orange-300 rounded-lg px-4 py-3 flex items-start justify-between gap-3 text-sm text-orange-800 shrink-0">
          <div>
            <p className="font-semibold mb-0.5">מועד הסדנה שונה — יש להודיע לגורמים הרלוונטיים</p>
            <p className="text-xs text-orange-700">{fmtDate(pw.date)} · {pw.groupName} ({pw.orgName})</p>
            {/* The training rode along with the workshop (§3.5.1). */}
            {pw.training && (
              <p className="text-xs text-red-700 font-semibold mt-0.5">🎭 אימון השחקנים זז ל-{formatTraining(pw.training)}</p>
            )}
          </div>
          <button onClick={() => dismissPostponement(pw.id, pw.postponedWarningAt!)}
            className="text-xs font-semibold px-2.5 py-1 rounded-full shrink-0 border border-orange-300 text-orange-700 hover:bg-orange-100 transition-colors">
            הבנתי
          </button>
        </div>
      ))}
      {!loading && newlyRoomCancelledWorkshops.map((rw) => (
        <div key={rw.id} className="mx-8 mb-1 bg-amber-50 border border-amber-300 rounded-lg px-4 py-3 flex items-start justify-between gap-3 text-sm text-amber-800 shrink-0">
          <div>
            <p className="font-semibold mb-0.5">חדר בוטל — יש להודיע למתחקר/ת</p>
            <p className="text-xs text-amber-700">{fmtDate(rw.date)} · {rw.groupName} ({rw.orgName})</p>
          </div>
          <button onClick={() => dismissRoomCancelled(rw.id, rw.roomCancelledWarningAt!)}
            className="text-xs font-semibold px-2.5 py-1 rounded-full shrink-0 border border-amber-300 text-amber-700 hover:bg-amber-100 transition-colors">
            הבנתי
          </button>
        </div>
      ))}
      {!loading && trainingChangedWorkshops.map((tw) => (
        <div key={tw.id} className="mx-8 mb-1 bg-sky-50 border border-sky-300 rounded-lg px-4 py-3 flex items-start justify-between gap-3 text-sm text-sky-900 shrink-0">
          <div>
            <p className="font-semibold mb-0.5">אימון השחקנים שונה — יש להודיע למתחקרים</p>
            <p className="text-xs text-sky-800">{fmtDate(tw.date)} · {tw.groupName} ({tw.orgName})</p>
            <p className="text-xs text-sky-900 font-semibold mt-0.5">🎭 {formatTraining(tw.training)}</p>
          </div>
          <button onClick={() => dismissTrainingChanged(tw.id, tw.trainingChangedAt!)}
            className="text-xs font-semibold px-2.5 py-1 rounded-full shrink-0 border border-sky-300 text-sky-800 hover:bg-sky-100 transition-colors">
            הבנתי
          </button>
        </div>
      ))}

      {/* Filters — row 1 */}
      <div className="px-8 pb-1.5 flex flex-wrap items-center gap-3 shrink-0">
        {/* View toggle */}
        <div className="flex items-center gap-1 bg-gray-100 rounded-lg p-0.5">
          {VIEW_BUTTONS.map(({ key, label }) => (
            <button key={key} onClick={() => setViewFilter(key)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                viewFilter === key ? "bg-white text-gray-900 shadow-sm" : "text-gray-500 hover:text-gray-700"
              }`}>
              {label}
            </button>
          ))}
        </div>

        <div className="w-px h-5 bg-gray-200" />

        {/* Facilitator */}
        <select value={facilitatorFilter} onChange={(e) => setFacilitatorFilter(e.target.value)}
          className="border border-gray-200 rounded px-2 py-1.5 text-xs text-gray-700 focus:outline-none focus:ring-2 focus:ring-navy/30">
          <option value="all">כל המתחקרים</option>
          {facilitatorOptions.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
        </select>

        {/* Topic */}
        {topicOptions.length > 0 && (
          <select value={topicFilter} onChange={(e) => setTopicFilter(e.target.value)}
            className="border border-gray-200 rounded px-2 py-1.5 text-xs text-gray-700 focus:outline-none focus:ring-2 focus:ring-navy/30">
            <option value="all">כל הנושאים</option>
            {topicOptions.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        )}

        {/* Date range */}
        <div className="flex items-center gap-1.5">
          <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)}
            className="border border-gray-200 rounded px-2 py-1.5 text-xs text-gray-700 focus:outline-none focus:ring-2 focus:ring-navy/30" dir="ltr" />
          <span className="text-xs text-gray-400">—</span>
          <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)}
            className="border border-gray-200 rounded px-2 py-1.5 text-xs text-gray-700 focus:outline-none focus:ring-2 focus:ring-navy/30" dir="ltr" />
        </div>
      </div>

      {/* Filters — row 2: pending toggles */}
      <div className="px-8 pb-3 flex items-center gap-3 shrink-0">
        <button
          onClick={() => setNotReadyOnly((v) => !v)}
          title="סדנאות שיתקיימו בשבוע הקרוב וטרם עברו למצב מוכן"
          className={`px-3 py-1.5 rounded-full text-xs font-medium transition-colors ${
            notReadyOnly ? "bg-red-600 text-white" : "bg-gray-100 text-gray-600 hover:bg-gray-200"
          }`}>
          🚨 לא מוכנות לשבוע הקרוב
        </button>
        <button
          onClick={() => setCastingPending((v) => !v)}
          className={`px-3 py-1.5 rounded-full text-xs font-medium transition-colors ${
            castingPending ? "bg-amber-500 text-white" : "bg-gray-100 text-gray-600 hover:bg-gray-200"
          }`}>
          ⏳ ממתין לליהוק לחדרים
        </button>
        <button
          onClick={toggleFeedbackPending}
          title="סדנאות שטרם הוזן להן פידבק על כל השחקנים — כולל סדנאות שכבר נסגרו"
          className={`px-3 py-1.5 rounded-full text-xs font-medium transition-colors ${
            feedbackPending ? "bg-amber-500 text-white" : "bg-gray-100 text-gray-600 hover:bg-gray-200"
          }`}>
          ⏳ פידבק חסר
        </button>
        <button
          onClick={() => setTentativeOnly((v) => !v)}
          title="סדנאות שעדיין לא אושרו. שבועיים לפני התאריך הן מסומנות לאישור או לביטול"
          className={`px-3 py-1.5 rounded-full text-xs font-medium transition-colors ${
            tentativeOnly ? "bg-purple-600 text-white" : "bg-gray-100 text-gray-600 hover:bg-gray-200"
          }`}>
          ❓ טנטטיביות
          {decisionsDue > 0 && (
            <span className={`mr-1.5 px-1.5 rounded-full text-[11px] font-bold ${
              tentativeOnly ? "bg-white text-purple-700" : "bg-purple-600 text-white"
            }`}>
              {decisionsDue} להחלטה
            </span>
          )}
        </button>
      </div>

      {/* Table */}
      <div className="flex-1 overflow-auto px-8 pb-8">
        {loading ? (
          <p className="text-sm text-gray-400 py-8 text-center">טוען סדנאות...</p>
        ) : active.length === 0 && cancelled.length === 0 ? (
          <p className="text-sm text-gray-400 py-8 text-center">אין סדנאות</p>
        ) : (
          <div className="border border-gray-200 rounded-lg overflow-hidden min-w-max">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-gray-50 border-b border-gray-200 text-right text-xs text-gray-500 font-medium whitespace-nowrap">
                  <SortTh col="date"    label="תאריך"  sortCol={sortCol} sortDir={sortDir} onSort={handleSort} />
                  <SortTh col="orgName" label="ארגון — קבוצה" sortCol={sortCol} sortDir={sortDir} onSort={handleSort} />
                  <th className="px-3 py-2.5 text-center">חד׳</th>
                  <SortTh col="status"  label="סטטוס"  sortCol={sortCol} sortDir={sortDir} onSort={handleSort} />
                  <th className="px-3 py-2.5 text-center">ליהוק</th>
                  <th className="px-3 py-2.5 text-center">שובצו מתחקרים</th>
                  <th className="px-3 py-2.5 text-center">תרחישים</th>
                  <th className="px-3 py-2.5 text-center">משוב משתתפים</th>
                  <th className="px-3 py-2.5 text-center">מצגות</th>
                  <th className="px-3 py-2.5 text-center">מכתבים</th>
                  <th className="px-3 py-2.5 text-center">הזנת פידבק</th>
                </tr>
              </thead>
              <tbody>
                {active.map((w) => (
                  <tr key={w.id}
                    onClick={() => router.push(`/sadnaot/${w.id}`)}
                    className={`border-b border-gray-100 last:border-0 cursor-pointer transition-colors ${
                      // Red and purple never meet: a tentative workshop raises no
                      // readiness alert (§4.8). Purple deepens once a decision is due.
                      w.readiness           ? "bg-red-50 hover:bg-red-100"
                      : w.tentativeReminder ? "bg-purple-100 hover:bg-purple-200"
                      : isOpenTentative(w)  ? "bg-purple-50/60 hover:bg-purple-50"
                      : "hover:bg-gray-50"
                    }`}>

                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <div className="flex items-center gap-1.5">
                        <span className="font-medium text-gray-900">{fmtDate(w.date)}</span>
                        {w.tentative && (
                          <span className="px-1.5 py-0.5 rounded bg-purple-100 text-purple-700 text-xs font-semibold leading-none">?</span>
                        )}
                      </div>
                      <span className="block text-xs text-gray-400">{w.startTime}–{w.endTime}</span>
                    </td>

                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <Link href={`/irgunnim/${w.orgId}`} className="text-navy hover:underline font-medium"
                        onClick={(e) => e.stopPropagation()}>
                        {w.orgName}
                      </Link>
                      <span className="text-gray-400"> — </span>
                      <span className="text-gray-700">{w.groupName}</span>
                    </td>

                    <td className="px-3 py-2.5 text-center text-gray-500">{w.numRooms}</td>

                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <span className={`inline-block px-2 py-0.5 rounded-full text-xs font-medium ${STATUS_COLOR[w.status] ?? "bg-gray-100 text-gray-500"}`}>
                        {STATUS_HE[w.status] ?? w.status}
                      </span>
                      {w.status === "NEW" && !w.tentativeReminder && new Date(w.date) < new Date() && (
                        <span className="block mt-0.5 px-1.5 py-0.5 rounded bg-red-100 text-red-700 text-xs font-semibold">
                          ⚠ תאריך עבר ולא בוצע איתור צרכים
                        </span>
                      )}
                      {w.readiness && <NotReadyBadge readiness={w.readiness} />}
                      {w.tentativeReminder && <DecisionBadge reminder={w.tentativeReminder} />}
                    </td>

                    <td className="px-3 py-2.5 text-center">
                      <CastingBadge
                        state={w.castingState}
                        href={(isCaster || isManager) && w.castingSentAt ? `/lihukim/${w.id}` : `/sadnaot/${w.id}#casting`}
                      />
                    </td>

                    <td className="px-3 py-2.5 text-center">
                      <div className="flex items-center justify-center gap-1">
                        <FractionBadge filled={w.slottingFilled} total={w.slottingTotal} href={`/sadnaot/${w.id}#rooms`} alwaysFraction />
                        {w.slottingTentative && (
                          <span className="px-1 py-0.5 rounded bg-amber-100 text-amber-700 text-xs font-semibold leading-none">?</span>
                        )}
                      </div>
                    </td>

                    <td className="px-3 py-2.5 text-center">
                      <CheckBadge ok={w.scenarioWritten} warn={!w.scenarioWritten && w.slottingTotal > 0} href={`/sadnaot/${w.id}#scenarios`} />
                    </td>

                    <td className="px-3 py-2.5 text-center">
                      {/* The participants' Google Form has nothing to do with casting —
                          it is owed from the moment the needs assessment is done, whether
                          or not a single actor has been cast. Warn from SPECIFIED onward;
                          a סדנה חדשה owes only its needs assessment, and a cancelled
                          workshop owes nothing. */}
                      <CheckBadge ok={w.feedbackFormAdded} warn={!w.feedbackFormAdded && !w.cancelled && w.status !== "NEW"} />
                    </td>

                    <td className="px-3 py-2.5 text-center">
                      <FractionBadge filled={w.pptFilled} total={w.pptTotal} href={`/sadnaot/${w.id}#rooms`} />
                    </td>

                    <td className="px-3 py-2.5 text-center">
                      <FractionBadge filled={w.letterFilled} total={w.letterTotal} href={`/sadnaot/${w.id}#rooms`} />
                    </td>

                    <td className="px-3 py-2.5 text-center">
                      <FeedbackBadge missing={w.feedbackMissing} expected={w.feedbackExpected} href={`/sadnaot/${w.id}#feedback`} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {cancelled.length > 0 && (
              <details className="border-t border-gray-200">
                <summary className="px-4 py-2 text-xs text-gray-400 cursor-pointer hover:text-gray-600 select-none">
                  {cancelled.length} סדנאות מבוטלות
                </summary>
                <table className="w-full text-sm">
                  <tbody>
                    {cancelled.map((w) => (
                      <tr key={w.id}
                        onClick={() => router.push(`/sadnaot/${w.id}`)}
                        className="border-b border-gray-100 last:border-0 bg-red-50/20 cursor-pointer hover:bg-red-50/40 transition-colors">
                        <td className="px-3 py-2 text-gray-400 whitespace-nowrap font-medium line-through">{fmtDate(w.date)}</td>
                        <td className="px-3 py-2 text-gray-400 line-through">{w.orgName} — {w.groupName}</td>
                        <td className="px-3 py-2 text-center" colSpan={9}>
                          <span className="inline-block px-2 py-0.5 rounded-full text-xs bg-red-100 text-red-600 font-semibold">⛔ בוטל</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </details>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
