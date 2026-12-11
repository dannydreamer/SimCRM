"use client"

import { useEffect, useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import { ROOM_LOCATION_LABELS, ROOM_LOCATION_VALUES } from "@/lib/room-locations"
import { isOpenTentative } from "@/lib/tentative-workshop"

// ─── Types ────────────────────────────────────────────────────────────────────

interface WorkshopBlock {
  id: string
  date: string
  startTime: string
  endTime: string
  numRooms: number
  status: string
  tentative: boolean
  cancelled: boolean
  groupName: string
  orgName: string
  facilitators: string[]
  roomLocations: string[]
  otherRoomNotes: string | null
}

// ─── Constants ────────────────────────────────────────────────────────────────

type RangeType = "week" | "twoWeeks" | "month"

const RANGE_LABELS: Record<RangeType, string> = {
  week:     "שבוע",
  twoWeeks: "שבועיים",
  month:    "חודש",
}

const STATUS_COLORS: Record<string, string> = {
  NEW:       "bg-gray-100 border-gray-300 text-gray-700",
  SPECIFIED: "bg-blue-50 border-blue-300 text-blue-800",
  READY:     "bg-green-50 border-green-300 text-green-800",
  CLOSING:   "bg-amber-50 border-amber-300 text-amber-800",
  CLOSED:    "bg-gray-100 border-gray-300 text-gray-500",
  CANCELLED: "bg-red-50 border-red-200 text-red-500",
}

// An unconfirmed workshop reads as one on the calendar too, whatever its status:
// purple and dashed, so a date held for a decision is not mistaken for a booking.
// §4.9
const TENTATIVE_COLOR = "bg-purple-50 border-purple-300 border-dashed text-purple-900"

const DAY_NAMES = ["ראשון", "שני", "שלישי", "רביעי", "חמישי", "שישי", "שבת"]

/** Numbered rooms only — חדר אחר is free text, so two of those are not a clash. */
const NUMBERED_ROOMS = ROOM_LOCATION_VALUES.filter((v) => v !== "OTHER")

const CLASH_TITLE = 'חדר בהתנגשות לו"ז'

// ─── Helpers ──────────────────────────────────────────────────────────────────

function startOfDay(d: Date) {
  const out = new Date(d); out.setHours(0, 0, 0, 0); return out
}

function addDays(d: Date, n: number) {
  const out = new Date(d); out.setDate(out.getDate() + n); return out
}

function startOfWeek(d: Date) {
  const out = startOfDay(d); out.setDate(out.getDate() - out.getDay()); return out
}

/** Half-open overlap. "HH:MM" is zero-padded, so string compare is time compare. */
function timesOverlap(a: WorkshopBlock, b: WorkshopBlock) {
  return a.startTime < b.endTime && b.startTime < a.endTime
}

/**
 * workshopId → set of numbered rooms double-booked at an overlapping time on the
 * same day. Computed over every workshop, not just the filtered ones — a clash
 * with a workshop hidden by the facilitator filter is still a clash.
 */
function findRoomClashes(workshops: WorkshopBlock[]): Map<string, Set<string>> {
  const byDay = new Map<string, WorkshopBlock[]>()
  workshops.filter((w) => !w.cancelled).forEach((w) => {
    const key = localDateKey(new Date(w.date))
    if (!byDay.has(key)) byDay.set(key, [])
    byDay.get(key)!.push(w)
  })

  const clashes = new Map<string, Set<string>>()
  const mark = (id: string, room: string) => {
    if (!clashes.has(id)) clashes.set(id, new Set())
    clashes.get(id)!.add(room)
  }

  byDay.forEach((list) => {
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i], b = list[j]
        if (!timesOverlap(a, b)) continue
        NUMBERED_ROOMS.forEach((room) => {
          if (a.roomLocations.includes(room) && b.roomLocations.includes(room)) {
            mark(a.id, room)
            mark(b.id, room)
          }
        })
      }
    }
  })
  return clashes
}

function isSameDay(a: Date, b: Date) {
  return a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
}

/** YYYY-MM-DD using LOCAL date components — avoids UTC-offset mismatches */
function localDateKey(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
}

/** D.M.YY — the house date format */
function fmtShortDate(d: Date) {
  return `${d.getDate()}.${d.getMonth() + 1}.${String(d.getFullYear()).slice(2)}`
}

function fmtMonthYear(d: Date) {
  return d.toLocaleDateString("he-IL", { month: "long", year: "numeric" })
}

function getRangeDays(anchor: Date, range: RangeType): Date[] {
  const days: Date[] = []
  if (range === "week") {
    const start = startOfWeek(anchor)
    for (let i = 0; i < 7; i++) days.push(addDays(start, i))
  } else if (range === "twoWeeks") {
    const start = startOfWeek(anchor)
    for (let i = 0; i < 14; i++) days.push(addDays(start, i))
  } else {
    const start = new Date(anchor.getFullYear(), anchor.getMonth(), 1)
    const count = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0).getDate()
    for (let i = 0; i < count; i++) days.push(addDays(start, i))
  }
  return days
}

function navigateAnchor(anchor: Date, range: RangeType, dir: -1 | 1): Date {
  if (range === "week")     return addDays(anchor, dir * 7)
  if (range === "twoWeeks") return addDays(anchor, dir * 14)
  const d = new Date(anchor.getFullYear(), anchor.getMonth() + dir, 1)
  return d
}

// ─── Block component ──────────────────────────────────────────────────────────

function Block({ w, onClick, clashingRooms }: {
  w: WorkshopBlock
  onClick: () => void
  clashingRooms?: Set<string>
}) {
  const color = w.cancelled          ? STATUS_COLORS.CANCELLED
              : isOpenTentative(w)   ? TENTATIVE_COLOR
              : (STATUS_COLORS[w.status] ?? STATUS_COLORS.NEW)
  const hasClash = !!clashingRooms?.size
  return (
    <button onClick={onClick}
      className={`w-full text-right border rounded px-2 py-1 mb-1 last:mb-0 text-xs leading-snug hover:brightness-95 transition-all ${color} ${
        hasClash ? "ring-1 ring-red-500" : ""
      }`}>
      <div className="flex items-center gap-1 font-semibold truncate">
        {hasClash && (
          <span title={CLASH_TITLE}
            className="shrink-0 px-1 rounded bg-red-100 text-red-700 font-bold text-xs">!</span>
        )}
        {w.tentative && (
          <span className="shrink-0 px-1 rounded bg-purple-100 text-purple-700 font-bold text-xs">?</span>
        )}
        <span className={`truncate ${w.cancelled ? "line-through" : ""}`}>{w.groupName}</span>
        {w.cancelled && (
          <span className="shrink-0 px-1 rounded bg-red-100 text-red-500 font-medium text-xs">בוטל</span>
        )}
      </div>
      <div className="truncate text-gray-500">{w.orgName}</div>
      <div className="text-gray-400">{w.startTime}–{w.endTime} · {w.numRooms} חד׳</div>
      {w.roomLocations.length > 0 && (
        // חדר אחר shows its free text when there is any — that detail is the
        // point of the room on the calendar. Falls back to the plain label.
        // A double-booked numbered room is called out in red on that room alone.
        <div className="truncate">
          {w.roomLocations.map((l, i) => {
            const text = l === "OTHER"
              ? (w.otherRoomNotes?.trim() || ROOM_LOCATION_LABELS[l])
              : ROOM_LOCATION_LABELS[l]
            const clashing = clashingRooms?.has(l)
            return (
              <span key={l}>
                {i > 0 && <span className="text-gray-400"> · </span>}
                <span title={clashing ? CLASH_TITLE : text}
                  className={clashing ? "text-red-600 font-bold" : "text-gray-500"}>
                  {clashing ? `⚠ ${text}` : text}
                </span>
              </span>
            )
          })}
        </div>
      )}
      <div className="truncate text-gray-400">
        {w.facilitators.length > 0 ? w.facilitators.join(", ") : "לא שובצו מתחקרים"}
      </div>
    </button>
  )
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function LuachPage() {
  const router = useRouter()

  const [workshops, setWorkshops] = useState<WorkshopBlock[]>([])
  const [loading, setLoading]     = useState(true)
  const [range, setRange]         = useState<RangeType>(() => {
    if (typeof window === "undefined") return "week"
    const s = localStorage.getItem("simcrm:calendar:range")
    return (s === "week" || s === "twoWeeks" || s === "month") ? s : "week"
  })
  const [anchor, setAnchor]       = useState<Date>(() => {
    if (typeof window === "undefined") return new Date()
    const s = localStorage.getItem("simcrm:calendar:anchor")
    if (s) { const d = new Date(s); if (!isNaN(d.getTime())) return d }
    return new Date()
  })
  const [facilitatorFilter, setFacilitatorFilter] = useState<string>("all")

  function changeRange(r: RangeType) {
    localStorage.setItem("simcrm:calendar:range", r)
    setRange(r)
  }

  function changeAnchor(d: Date) {
    localStorage.setItem("simcrm:calendar:anchor", d.toISOString())
    setAnchor(d)
  }

  useEffect(() => {
    fetch("/api/luach", { cache: "no-store" })
      .then((r) => r.json())
      .then((data) => { setWorkshops(data); setLoading(false) })
  }, [])

  const facilitatorOptions = useMemo(() => {
    const names = new Set<string>()
    workshops.forEach((w) => w.facilitators.forEach((f) => names.add(f)))
    return Array.from(names).sort((a, b) => a.localeCompare(b, "he"))
  }, [workshops])

  const days = useMemo(() => getRangeDays(anchor, range), [anchor, range])

  const roomClashes = useMemo(() => findRoomClashes(workshops), [workshops])

  const workshopsByDay = useMemo(() => {
    const filtered = facilitatorFilter === "all"
      ? workshops
      : workshops.filter((w) => w.facilitators.includes(facilitatorFilter))
    const map = new Map<string, WorkshopBlock[]>()
    filtered.forEach((w) => {
      // Parse the UTC ISO date into local components to avoid day-offset issues
      const key = localDateKey(new Date(w.date))
      if (!map.has(key)) map.set(key, [])
      map.get(key)!.push(w)
    })
    // Stack each day's blocks by start time, so the column reads chronologically.
    // "HH:MM" is zero-padded, so a string compare is a time compare.
    map.forEach((list) => list.sort((a, b) => a.startTime.localeCompare(b.startTime)))
    return map
  }, [workshops, facilitatorFilter])

  const rangeLabel = useMemo(() => {
    if (days.length === 0) return ""
    if (range === "month") return fmtMonthYear(days[0])
    return `${fmtShortDate(days[0])} – ${fmtShortDate(days[days.length - 1])}`
  }, [days, range])

  const today = startOfDay(new Date())

  // For month view: pad days array to start on Sunday and end on Saturday
  const gridCells = useMemo<(Date | null)[]>(() => {
    if (range !== "month") return days
    const pre  = days[0].getDay()
    const post = 6 - days[days.length - 1].getDay()
    return [
      ...Array.from({ length: pre },  () => null),
      ...days,
      ...Array.from({ length: post }, () => null),
    ]
  }, [days, range])

  // Split cells into weeks
  const weeks = useMemo<(Date | null)[][]>(() => {
    const rows: (Date | null)[][] = []
    for (let i = 0; i < gridCells.length; i += 7) rows.push(gridCells.slice(i, i + 7))
    // Pad last row to 7 if needed (week/twoWeeks views)
    if (rows.length > 0) {
      const last = rows[rows.length - 1]
      while (last.length < 7) last.push(null)
    }
    return rows
  }, [gridCells])

  return (
    <div className="flex flex-col h-full">

      {/* Toolbar */}
      <div className="px-4 md:px-8 pt-4 md:pt-6 pb-3 flex items-center justify-between gap-3 md:gap-4 shrink-0 flex-wrap">
        <h1 className="text-xl md:text-2xl font-bold text-gray-900">לוח שנה</h1>

        <div className="flex items-center gap-3 flex-wrap">
          {/* Range selector */}
          <div className="flex items-center gap-1 bg-gray-100 rounded-lg p-0.5">
            {(["week", "twoWeeks", "month"] as RangeType[]).map((key) => (
              <button key={key} onClick={() => changeRange(key as RangeType)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                  range === key ? "bg-white text-gray-900 shadow-sm" : "text-gray-500 hover:text-gray-700"
                }`}>
                {RANGE_LABELS[key as RangeType]}
              </button>
            ))}
          </div>

          {/* "היום" — standalone */}
          <button onClick={() => changeAnchor(new Date())}
            className="px-3 h-8 rounded border border-gray-200 text-xs hover:bg-gray-50 text-gray-600">
            היום
          </button>

          {/* Navigation arrows flanking the date label (RTL: right button = prev, left button = next) */}
          <div className="flex items-center gap-1">
            <button onClick={() => changeAnchor(navigateAnchor(anchor, range, -1))}
              className="w-8 h-8 flex items-center justify-center rounded border border-gray-200 hover:bg-gray-50 text-gray-600 text-base">
              &lsaquo;
            </button>
            <span className="text-sm font-semibold text-gray-700 min-w-[140px] text-center">{rangeLabel}</span>
            <button onClick={() => changeAnchor(navigateAnchor(anchor, range, 1))}
              className="w-8 h-8 flex items-center justify-center rounded border border-gray-200 hover:bg-gray-50 text-gray-600 text-base">
              &rsaquo;
            </button>
          </div>

          {/* Facilitator filter */}
          {facilitatorOptions.length > 0 && (
            <select value={facilitatorFilter} onChange={(e) => setFacilitatorFilter(e.target.value)}
              className="border border-gray-200 rounded px-2 py-1.5 text-xs text-gray-700 focus:outline-none focus:ring-2 focus:ring-navy/30">
              <option value="all">כל המתחקרים</option>
              {facilitatorOptions.map((f) => <option key={f} value={f}>{f}</option>)}
            </select>
          )}
        </div>
      </div>

      {/* Grid */}
      <div className="flex-1 overflow-auto px-4 md:px-8 pb-8">
        {loading ? (
          <p className="text-sm text-gray-400 py-8 text-center">טוען...</p>
        ) : (<>
          {/* Phone and portrait tablet: the same range as a list of days.
              Below lg, seven columns cut the group and facilitator names
              short. Every day is listed, empty ones as one muted line — a
              skipped day reads as though the next heading were the day after.
              Spec §8.6 */}
          <div className="lg:hidden flex flex-col divide-y divide-gray-100">
            {days.map((day) => {
              const blocks  = workshopsByDay.get(localDateKey(day)) ?? []
              const isToday = isSameDay(day, today)
              return (
                <div key={localDateKey(day)} className={blocks.length ? "py-3" : "py-1.5"}>
                  <div className={`flex items-center gap-2 text-sm ${
                    isToday ? "text-navy font-semibold" : blocks.length ? "text-gray-700 font-semibold" : "text-gray-400"
                  }`}>
                    <span>{DAY_NAMES[day.getDay()]} {fmtShortDate(day)}</span>
                    {isToday && <span className="px-1.5 py-0.5 rounded bg-navy text-white text-xs font-medium">היום</span>}
                    {blocks.length === 0 && <span className="text-xs text-gray-300 font-normal">אין סדנאות</span>}
                  </div>
                  {blocks.length > 0 && (
                    <div className="mt-1.5 grid grid-cols-1 sm:grid-cols-2 gap-x-2">
                      {blocks.map((w) => (
                        <Block key={w.id} w={w} clashingRooms={roomClashes.get(w.id)}
                          onClick={() => router.push(`/sadnaot/${w.id}`)} />
                      ))}
                    </div>
                  )}
                </div>
              )
            })}
          </div>

          <div className="hidden lg:block border border-gray-200 rounded-lg overflow-hidden">
            {/* Day-name header row */}
            <div className="grid grid-cols-7 bg-gray-50 border-b border-gray-200">
              {DAY_NAMES.map((name) => (
                <div key={name}
                  className="py-2 text-center text-xs font-medium text-gray-500 border-l border-gray-200 first:border-l-0">
                  {name}
                </div>
              ))}
            </div>

            {/* Week rows */}
            {weeks.map((week, wi) => (
              <div key={wi} className="grid grid-cols-7 border-b border-gray-200 last:border-b-0">
                {week.map((day, di) => {
                  const isToday = day ? isSameDay(day, today) : false
                  const key     = day ? localDateKey(day) : `empty-${wi}-${di}`
                  const blocks  = day ? (workshopsByDay.get(localDateKey(day)) ?? []) : []
                  return (
                    <div key={key}
                      className={`border-l border-gray-200 first:border-l-0 p-1.5 min-h-[96px] align-top ${!day ? "bg-gray-50/50" : ""}`}>
                      {day && (
                        <div className={`text-xs font-medium mb-1 w-6 h-6 flex items-center justify-center rounded-full ${
                          isToday ? "bg-navy text-white" : "text-gray-500"
                        }`}>
                          {day.getDate()}
                        </div>
                      )}
                      {blocks.map((w) => (
                        <Block key={w.id} w={w} clashingRooms={roomClashes.get(w.id)}
                          onClick={() => router.push(`/sadnaot/${w.id}`)} />
                      ))}
                    </div>
                  )
                })}
              </div>
            ))}
          </div>
        </>)}
      </div>
    </div>
  )
}
