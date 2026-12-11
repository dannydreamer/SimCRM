"use client"

import { useEffect, useRef, useState, useCallback, type FocusEvent, type ReactNode } from "react"
import { useParams } from "next/navigation"
import Link from "next/link"
import { useSession } from "next-auth/react"
import { ROOM_LOCATION_LABELS, ROOM_LOCATION_VALUES, sortRoomLocations } from "@/lib/room-locations"
import { READY_CONDITION_LABEL, daysUntilPhrase, daysUntilWorkshop, readinessAlert } from "@/lib/workshop-readiness"
import {
  MINOR_TASK_LABEL, applicableMinorTasks, minorTaskProgress, minorTaskTone,
  splitAlertMinorTasks, type MinorTaskKey, type MinorTaskTone,
} from "@/lib/workshop-minor-tasks"
import { CASTING_STATE_LABEL, castingRequired, castingState } from "@/lib/casting-progress"
import { genderCount, genderFieldClass, genderTextClass, genderWord } from "@/lib/gender"
import { CAN_CANCEL_WORKSHOP, CAN_GENERATE_DECKS, hasAny } from "@/lib/roles"
import {
  actorTraining, formatTraining, trainingOffsetFor, DEFAULT_TRAINING_OFFSET,
  type TrainingInput,
} from "@/lib/actor-training"
import { celebrate } from "@/lib/celebrate"
import { pptBlockReason } from "@/lib/room-ppt"
import { letterProgress } from "@/lib/room-letters"
import { isOpenTentative, tentativeReminder, tentativeReminderPhrase } from "@/lib/tentative-workshop"

// The participants' feedback Google Form is a single standing form shared by every
// workshop — the copied מחרוזת is pasted into it as a new option, so the link sits
// next to the copy button.
const FEEDBACK_FORM_URL = "https://docs.google.com/forms/d/1TYZB-2_KwnO2DxZ8USndrrJn6zp6z4z6SXvUYPAY3QM/edit"

// ─── Types ────────────────────────────────────────────────────────────────────

interface Room {
  id: string
  roomNumber: number
  facilitatorId: string | null
  facilitatorName: string | null
  facilitatorTentative: boolean
  pptReceived: boolean
  letterReceived: boolean
  cancelled: boolean
}

interface Scenario {
  id: string
  name: string | null
  topicId: string
  topicName: string
  modelId: string | null
  modelName: string | null
  actorRequirements: string | null
  maleActorsNeeded: number
  femaleActorsNeeded: number
  written: boolean
  cancelled: boolean
  orderIndex: number
}

interface Workshop {
  id: string
  date: string
  startTime: string
  endTime: string
  numRooms: number
  locationType: string
  locationName: string | null
  directorRequested: boolean
  directorNotes: string | null
  castingMaleNeeded: number | null
  castingFemaleNeeded: number | null
  castingNotes: string | null
  /** אימון שחקנים (§3.5.1): minutes from the start. null = never set (legacy only). */
  trainingOffsetMinutes: number | null
  trainingOnZoom: boolean
  /** When the training last moved on its own — drives the Tech's banner. §3.5.1 */
  trainingChangedAt: string | null
  casting: { started: boolean; complete: boolean; required: boolean }
  status: string
  cancelled: boolean
  tentative: boolean
  postponedWarning: boolean
  roomCancelledWarning: boolean
  /** Whether the confirmed pool still covers the scenarios. Server-derived, §7.2.1. */
  castingPool: {
    blocked: boolean
    male:   { needed: number; confirmed: number; short: boolean }
    female: { needed: number; confirmed: number; short: boolean }
  }
  feedbackFormAdded: boolean
  feedbackEntered:  number
  feedbackExpected: number
  castingSentAt: string | null
  notes: string | null
  estimatedParticipants: number | null
  scenarioOrderFlexible: boolean
  roomLocations: string[]
  otherRoomNotes: string | null
  otherRoomApproved: boolean
  /** משימות נוספות — §4.3.1. Each box's own state; the x/y is derived. */
  tiktakOrdered: boolean
  whatsappGroupOpened: boolean
  namesReceived: boolean
  scheduleSent: boolean
  scenariosPrinted: boolean
  summariesPrinted: boolean
  propsPrepared: boolean
  frozen: boolean
  groupName: string
  orgId: string
  orgName: string
  orgShiyuchPedagogi: string
  authorId: string | null
  authorName: string | null
  rooms: Room[]
  scenarios: Scenario[]
  castings: CastingSlot[]
}

interface CastingSlot {
  id: string
  scenarioId: string | null
  roomId: string | null
  actorId: string
  actorName: string
  isDirector: boolean
}

interface Topic { id: string; name: string; active: boolean }
interface SimulationModel { id: string; name: string; active: boolean }
interface Facilitator { id: string; name: string }

interface HeaderDraft {
  date: string
  startTime: string
  endTime: string
  numRooms: number
  locationType: string
  locationName: string
  tentative: boolean
  directorRequested: boolean
  directorNotes: string
}

// ─── Constants ────────────────────────────────────────────────────────────────

const STATUS_LABELS: Record<string, string> = {
  NEW: "סדנה חדשה",
  SPECIFIED: "בוצע איתור צרכים",
  READY: "מוכן",
  CLOSING: "בתהליך סגירה",
  CLOSED: "סגור",
  CANCELLED: "מבוטל",
}

const STATUS_COLORS: Record<string, string> = {
  NEW: "bg-gray-100 text-gray-600",
  SPECIFIED: "bg-blue-100 text-blue-700",
  READY: "bg-green-100 text-green-700",
  CLOSING: "bg-amber-100 text-amber-700",
  CLOSED: "bg-status-navy-light text-status-navy",
  CANCELLED: "bg-red-100 text-red-600",
}

// How loudly the משימות נוספות chip shouts, per tone from minorTaskTone(). §4.3.1
const MINOR_TONE_CLASS: Record<MinorTaskTone, string> = {
  done:    "bg-green-50 border-brand-green/40 text-brand-green hover:bg-green-100",
  urgent:  "bg-red-50 border-red-400 text-red-700 hover:bg-red-100",
  warn:    "bg-amber-50 border-amber-400 text-amber-800 hover:bg-amber-100",
  neutral: "bg-gray-50 border-gray-300 text-gray-600 hover:bg-gray-100",
}

const SHIYUCH_LABELS: Record<string, string> = {
  GIL_HARACH: "גיל הרך",
  YESODI: "יסודי",
  TICHON: "תיכון",
  CHINUCH_MEYUCHAD: "חינוך מיוחד",
  SHAFACH: "שפ״ח",
  MOVILEI_TECHUM: "מובילי תחום",
  IRIYAT_YERUSHALAIM: "עיריית ירושלים",
  MANCHI: "מנח״י",
  ACHER: "אחר",
}

function makeTimes() {
  const times: string[] = []
  for (let h = 6; h <= 22; h++) {
    for (const m of [0, 15, 30, 45]) {
      if (h === 22 && m > 0) break
      times.push(`${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`)
    }
  }
  return times
}
const TIMES = makeTimes()

// ─── Helpers ─────────────────────────────────────────────────────────────────

function fmtDate(iso: string) {
  const d = new Date(iso)
  return d.toLocaleDateString("he-IL", { day: "2-digit", month: "2-digit", year: "numeric" })
}

// The moment the postponement banner was dismissed at. Date and start time both,
// since moving either one is a postponement (§4.7).
function postponedSlot(w: { date: string; startTime: string }) {
  return `${w.date}|${w.startTime}`
}

function toDateInput(iso: string) {
  return new Date(iso).toISOString().slice(0, 10)
}

/**
 * Select a number field's contents on focus, so typing replaces the value
 * instead of appending to it — tapping a "0" and typing 2 gave 20. Deferred
 * because the mouseup / touchend that follows the focus would clear an
 * immediate selection.
 */
function selectOnFocus(e: FocusEvent<HTMLInputElement>) {
  const el = e.currentTarget
  setTimeout(() => el.select(), 0)
}

function Check({ on }: { on: boolean }) {
  return on
    ? <span className="text-green-600 font-bold">✓</span>
    : <span className="text-gray-300">—</span>
}

// ─── ScenarioRow ──────────────────────────────────────────────────────────────

function ScenarioRow({
  s, workshopId, canEdit, canCancel, topics, models, onUpdate, onCancel, onReload,
}: {
  s: Scenario
  workshopId: string
  canEdit: boolean
  canCancel: boolean
  topics: Topic[]
  models: SimulationModel[]
  onUpdate: (sid: string, data: Partial<Scenario>) => void
  onCancel: (sid: string) => void
  onReload: () => void
}) {
  const [editing, setEditing] = useState(false)
  const [topicId, setTopicId] = useState(s.topicId)
  const [req, setReq] = useState(s.actorRequirements ?? "")
  const [maleCount,   setMaleCount]   = useState(String(s.maleActorsNeeded))
  const [femaleCount, setFemaleCount] = useState(String(s.femaleActorsNeeded))
  const [saving, setSaving] = useState(false)
  const [modelSaving, setModelSaving] = useState(false)
  const [writtenSaving, setWrittenSaving] = useState(false)

  async function save() {
    setSaving(true)
    const res = await fetch(`/api/sadnaot/${workshopId}/scenarios/${s.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        topicId, actorRequirements: req,
        maleActorsNeeded:   Math.max(0, Number(maleCount)   || 0),
        femaleActorsNeeded: Math.max(0, Number(femaleCount) || 0),
      }),
    })
    if (res.ok) {
      // The route re-checks the status whenever the actor counts move, and says
      // so in `workshopStatus` — which this handler used to drop on the floor,
      // spreading it into the scenario row instead. So an edit that regressed
      // מוכן left the page still showing מוכן until something reloaded it. The
      // other direction usually looked fine by luck: `noteCastingChange()`
      // refetches the whole workshop, but only once casting has been sent, so on
      // a workshop never handed over neither direction was reliable.
      const { workshopStatus, ...updated } = await res.json()
      onUpdate(s.id, updated)
      setEditing(false)
      if (workshopStatus) onReload()
    }
    setSaving(false)
  }

  async function toggleWritten(next: boolean) {
    setWrittenSaving(true)
    const res = await fetch(`/api/sadnaot/${workshopId}/scenarios/${s.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ written: next }),
    })
    if (!res.ok) { setWrittenSaving(false); return }
    const updated = await res.json()
    setWrittenSaving(false)
    // Un-marking נכתב clears pptReceived on every room server-side, and either
    // direction can move the workshop between SPECIFIED and READY. Both change
    // state this row does not own, so reload rather than patch locally.
    if (!next || updated.workshopStatus) { onReload(); return }
    onUpdate(s.id, { written: next })
  }

  // The model saves on its own, independently of the edit form — it is set later in
  // the workflow than the rest of the scenario and is a precondition for שלח לליהוק
  async function changeModel(modelId: string) {
    setModelSaving(true)
    const res = await fetch(`/api/sadnaot/${workshopId}/scenarios/${s.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ modelId: modelId || null }),
    })
    if (res.ok) {
      const updated = await res.json()
      onUpdate(s.id, { modelId: updated.modelId, modelName: updated.modelName })
    }
    setModelSaving(false)
  }

  const rowClass = s.cancelled ? "opacity-40 line-through" : ""

  // Rendered identically whether or not the row is in edit mode
  const modelCell = (
    <td className="py-2 px-3 max-md:w-full max-md:py-1">
      {canEdit && !s.cancelled ? (
        <select
          value={s.modelId ?? ""}
          onChange={(e) => changeModel(e.target.value)}
          disabled={modelSaving}
          className={`border border-gray-200 rounded px-2 py-1 text-sm w-full ${
            s.modelId ? "text-gray-800" : "text-gray-400"
          }`}
        >
          <option value="">— מודל טרם נבחר —</option>
          {s.modelId && !models.some((m) => m.id === s.modelId) && (
            <option value={s.modelId}>{s.modelName}</option>
          )}
          {models.filter((m) => m.active).map((m) => (
            <option key={m.id} value={m.id}>{m.name}</option>
          ))}
        </select>
      ) : (
        <span className={s.modelName ? "text-gray-600" : "text-gray-300"}>
          {s.modelName ?? "מודל טרם נבחר"}
        </span>
      )}
    </td>
  )

  return (
    // Below md the row stacks into a card: topic, model and requirements
    // full width, then נכתב and the actions on one line. The header row is
    // hidden there, so נכתב carries its own label.
    <tr className={`border-b border-gray-100 text-sm ${rowClass} max-md:flex max-md:flex-wrap max-md:items-center max-md:py-1`}>
      {editing ? (
        <>
          <td className="py-2 px-3 max-md:w-full max-md:py-1">
            <select value={topicId} onChange={(e) => setTopicId(e.target.value)}
              className="border border-gray-300 rounded px-2 py-1 text-sm w-full">
              {topics.filter((t) => t.active).map((t) => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </select>
          </td>
          {modelCell}
          <td className="py-2 px-3 max-md:w-full max-md:py-1">
            <textarea value={req} onChange={(e) => setReq(e.target.value)} rows={2}
              className="border border-gray-300 rounded px-2 py-1 text-sm w-full" placeholder="דרישות שחקנים" />
            <div className="flex items-center gap-3 mt-1.5">
              <label className={`flex items-center gap-1 text-xs font-medium ${genderTextClass("MALE")}`}>
                {genderWord("MALE")}
                <input type="number" inputMode="numeric" onFocus={selectOnFocus} min={0} value={maleCount}
                  onChange={(e) => setMaleCount(e.target.value)}
                  className={`border rounded px-1.5 py-0.5 text-xs w-12 text-center ${genderFieldClass("MALE")}`} />
              </label>
              <label className={`flex items-center gap-1 text-xs font-medium ${genderTextClass("FEMALE")}`}>
                {genderWord("FEMALE")}
                <input type="number" inputMode="numeric" onFocus={selectOnFocus} min={0} value={femaleCount}
                  onChange={(e) => setFemaleCount(e.target.value)}
                  className={`border rounded px-1.5 py-0.5 text-xs w-12 text-center ${genderFieldClass("FEMALE")}`} />
              </label>
            </div>
          </td>
          <td className="py-2 px-3 text-center max-md:py-1">
            <span className="md:hidden text-xs text-gray-400 ml-1.5">נכתב</span>
            <Check on={s.written} />
          </td>
          <td className="py-2 px-3 max-md:py-1 max-md:mr-auto">
            <div className="flex gap-2">
              <button onClick={save} disabled={saving}
                className="px-2 py-1 bg-navy text-white rounded text-xs disabled:opacity-50">שמור</button>
              <button onClick={() => setEditing(false)}
                className="px-2 py-1 border border-gray-300 rounded text-xs">ביטול</button>
            </div>
          </td>
        </>
      ) : (
        <>
          <td className="py-2 px-3 font-medium max-md:w-full max-md:pb-1">{s.topicName}</td>
          {modelCell}
          <td className="py-2 px-3 text-gray-600 whitespace-pre-wrap max-md:w-full max-md:py-1">
            {s.actorRequirements ?? <span className="text-gray-300">—</span>}
            {(s.maleActorsNeeded > 0 || s.femaleActorsNeeded > 0) && (
              <div className="mt-1 flex gap-3 text-xs font-medium">
                {s.maleActorsNeeded > 0 && (
                  <span className={genderTextClass("MALE")}>{genderCount("MALE", s.maleActorsNeeded)}</span>
                )}
                {s.femaleActorsNeeded > 0 && (
                  <span className={genderTextClass("FEMALE")}>{genderCount("FEMALE", s.femaleActorsNeeded)}</span>
                )}
              </div>
            )}
          </td>
          <td className="py-2 px-3 text-center max-md:py-1">
            <span className="md:hidden text-xs text-gray-400 ml-1.5 align-middle">נכתב</span>
            {canEdit && !s.cancelled ? (
              <input type="checkbox" checked={s.written}
                disabled={writtenSaving}
                onChange={(e) => toggleWritten(e.target.checked)}
                title={s.written ? "סמן כלא כתוב" : "סמן ככתוב"}
                className={`w-4 h-4 accent-navy ${writtenSaving ? "opacity-40 cursor-not-allowed" : "cursor-pointer"}`} />
            ) : <Check on={s.written} />}
          </td>
          <td className="py-2 px-3 max-md:py-1 max-md:mr-auto">
            <div className="flex gap-2">
              {canEdit && !s.cancelled && (
                <button onClick={() => setEditing(true)} className="text-xs text-navy hover:underline">עריכה</button>
              )}
              {canCancel && !s.cancelled && (
                <button onClick={() => onCancel(s.id)} className="text-xs text-red-500 hover:underline">ביטול</button>
              )}
            </div>
          </td>
        </>
      )}
    </tr>
  )
}

// ─── RoomRow ──────────────────────────────────────────────────────────────────

// ─── אימון שחקנים editor (§3.5.1) ─────────────────────────────────────────────
// Controlled: the parent owns the draft, so the header card and the send form
// can each hold their own. Stores an offset, shows a date and a time — the Tech
// thinks in "the evening before at 18:00", the database in minutes from start.

interface TrainingDraft { offset: number | null; onZoom: boolean }

function TrainingEditor({
  workshop, draft, onChange,
}: {
  workshop: Omit<TrainingInput, "trainingOffsetMinutes" | "trainingOnZoom">
  draft: TrainingDraft
  onChange: (d: TrainingDraft) => void
}) {
  const t = actorTraining({ ...workshop, trainingOffsetMinutes: draft.offset, trainingOnZoom: draft.onZoom })
  if (!t) {
    return (
      <button type="button" onClick={() => onChange({ ...draft, offset: DEFAULT_TRAINING_OFFSET })}
        className="px-3 py-1.5 border border-gray-300 rounded text-sm hover:bg-gray-50">
        קבע ברירת מחדל — שעה לפני הסדנה
      </button>
    )
  }
  const set = (date: string, time: string) =>
    onChange({ ...draft, offset: trainingOffsetFor(workshop.date, workshop.startTime, date, time) })
  // The workshop list starts at 06:00; an early workshop's default can fall before it.
  const times = TIMES.includes(t.time) ? TIMES : [t.time, ...TIMES]
  return (
    <div className="flex flex-wrap items-end gap-3">
      <div>
        <label className="block text-xs text-gray-500 mb-1">תאריך האימון</label>
        <input type="date" value={t.date} onChange={(e) => e.target.value && set(e.target.value, t.time)}
          className="border border-gray-300 rounded px-2 py-1.5 text-sm" />
      </div>
      <div>
        <label className="block text-xs text-gray-500 mb-1">שעה</label>
        <select value={t.time} onChange={(e) => set(t.date, e.target.value)}
          className="border border-gray-300 rounded px-2 py-1.5 text-sm">
          {times.map((x) => <option key={x} value={x}>{x}</option>)}
        </select>
      </div>
      <label className="flex items-center gap-1.5 text-sm pb-1.5 cursor-pointer">
        <input type="checkbox" checked={draft.onZoom || workshop.locationType === "ZOOM"}
          disabled={workshop.locationType === "ZOOM"}
          onChange={(e) => onChange({ ...draft, onZoom: e.target.checked })}
          className="w-4 h-4 accent-navy" />
        אימון בזום
      </label>
      {!t.isDefault && (
        <button type="button" onClick={() => onChange({ offset: DEFAULT_TRAINING_OFFSET, onZoom: false })}
          className="text-xs text-blue-600 hover:underline pb-2">החזר לברירת מחדל</button>
      )}
    </div>
  )
}

function RoomRow({
  r, canAssign, canCheckPptLetter, facilitators, allRooms, workshopId, workshopDate, allScenariosWritten, onUpdate, onWorkshopStatusChange,
}: {
  r: Room
  canAssign: boolean
  canCheckPptLetter: boolean
  facilitators: Facilitator[]
  allRooms: Room[]
  workshopId: string
  workshopDate: string   // ISO string
  allScenariosWritten: boolean
  onUpdate: (rid: string, data: Partial<Room>) => void
  onWorkshopStatusChange?: (status: string) => void
}) {
  async function patchRoom(data: Partial<Room>) {
    const res = await fetch(`/api/sadnaot/${workshopId}/rooms/${r.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    })
    if (res.ok) {
      const updated = await res.json()
      onUpdate(r.id, updated)
      if (updated.workshopStatus) onWorkshopStatusChange?.(updated.workshopStatus)
    }
  }

  async function changeFacilitator(facilitatorId: string | null) {
    // Auto-uncheck PPT and letter when facilitator is removed
    const patch: Partial<Room> = { facilitatorId } as Partial<Room>
    if (!facilitatorId) {
      patch.pptReceived = false
      patch.letterReceived = false
    }
    await patchRoom(patch)
  }

  // Date comparisons (date-only, no time)
  const today = new Date(); today.setHours(0, 0, 0, 0)
  const wDate = new Date(workshopDate); wDate.setHours(0, 0, 0, 0)
  const workshopFuture = today < wDate    // before workshop date

  // PPT: allowed before or on workshop date; blocked after; requires all scenarios written
  const pptBlock = pptBlockReason({ facilitatorId: r.facilitatorId, workshopDate, allScenariosWritten })
  const pptDisabled = !!pptBlock

  // Letter: allowed on or after workshop date; blocked before
  const letterBlockReason = !r.facilitatorId
    ? "יש לשבץ מתחקר/ת לפני סימון מכתב"
    : workshopFuture
    ? "לא ניתן לסמן מכתב לפני תאריך הסדנה"
    : null
  const letterDisabled = !!letterBlockReason

  return (
    <tr className={`border-b border-gray-100 text-sm ${r.cancelled ? "opacity-40" : ""}`}>
      <td className="py-2 px-3 font-medium">
        {r.cancelled
          ? <span className="line-through text-gray-400">חדר {r.roomNumber}</span>
          : `חדר ${r.roomNumber}`}
      </td>
      <td className="py-2 px-3">
        {canAssign && !r.cancelled ? (
          <select
            value={r.facilitatorId ?? ""}
            onChange={(e) => changeFacilitator(e.target.value || null)}
            className="border border-gray-200 rounded px-2 py-1 text-sm w-full"
          >
            <option value="">— לא שובץ —</option>
            {facilitators.map((f) => {
              const takenByOther = allRooms.some(
                (other) => !other.cancelled && other.id !== r.id && other.facilitatorId === f.id
              )
              return (
                <option key={f.id} value={f.id} disabled={takenByOther}>
                  {f.name}{takenByOther ? " (משובץ)" : ""}
                </option>
              )
            })}
          </select>
        ) : (
          <span className={r.facilitatorId ? "" : "text-gray-300"}>
            {r.facilitatorName ?? "—"}
            {r.facilitatorTentative && (
              <span className="mr-1 px-1 py-0.5 rounded bg-amber-100 text-amber-700 text-xs">?</span>
            )}
          </span>
        )}
      </td>
      <td className="py-2 px-3 text-center">
        {canCheckPptLetter && !r.cancelled ? (
          <span title={pptBlock ?? undefined} className="inline-block">
            <input type="checkbox" checked={r.pptReceived}
              disabled={pptDisabled}
              onChange={(e) => !pptDisabled && patchRoom({ pptReceived: e.target.checked })}
              className={`w-4 h-4 accent-navy ${pptDisabled ? "opacity-40 cursor-not-allowed" : "cursor-pointer"}`} />
          </span>
        ) : <Check on={r.pptReceived} />}
      </td>
      <td className="py-2 px-3 text-center">
        {canCheckPptLetter && !r.cancelled ? (
          <span title={letterBlockReason ?? undefined} className="inline-block">
            <input type="checkbox" checked={r.letterReceived}
              disabled={letterDisabled}
              onChange={(e) => !letterDisabled && patchRoom({ letterReceived: e.target.checked })}
              className={`w-4 h-4 accent-navy ${letterDisabled ? "opacity-40 cursor-not-allowed" : "cursor-pointer"}`} />
          </span>
        ) : <Check on={r.letterReceived} />}
      </td>
    </tr>
  )
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function WorkshopDetailPage() {
  const { id } = useParams<{ id: string }>()
  const { data: session } = useSession()

  const [w, setW] = useState<Workshop | null>(null)
  const [topics, setTopics] = useState<Topic[]>([])
  const [models, setModels] = useState<SimulationModel[]>([])
  const [facilitators, setFacilitators] = useState<Facilitator[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [headerError, setHeaderError] = useState<string | null>(null)
  // null = not being edited, so the input shows the saved value
  const [otherNotesDraft, setOtherNotesDraft] = useState<string | null>(null)
  const [participantsDraft, setParticipantsDraft] = useState<string | null>(null)

  // Header inline edit
  const [headerDraft, setHeaderDraft] = useState<HeaderDraft | null>(null)
  const [headerSaving, setHeaderSaving] = useState(false)

  // Notes edit
  const [notesEdit, setNotesEdit] = useState<string | null>(null)
  const [notesSaving, setNotesSaving] = useState(false)

  // Add scenario form
  const [showAddScenario, setShowAddScenario] = useState(false)
  const [newTopicId, setNewTopicId] = useState("")
  const [newModelId, setNewModelId] = useState("")
  const [newScenarioReq, setNewScenarioReq] = useState("")
  const [newScenarioMale, setNewScenarioMale] = useState("0")
  const [newScenarioFemale, setNewScenarioFemale] = useState("0")
  const [addingScenario, setAddingScenario] = useState(false)

  // Author saving
  const [authorSaving, setAuthorSaving] = useState(false)

  // Copy
  const [copied, setCopied] = useState(false)

  // Per-user banner dismissal (localStorage)
  const [postponedDismissed, setPostponedDismissed] = useState(false)
  const [trainingDismissed,  setTrainingDismissed]  = useState(false)

  // Casting actor summary collapsible
  const [castingOpen, setCastingOpen] = useState(false)

  // אימון שחקנים (§3.5.1) — the header card's draft, and the send form's own.
  const [trainingDraft, setTrainingDraft] = useState<TrainingDraft | null>(null)
  const [trainingSaving, setTrainingSaving] = useState(false)
  const [castingTraining, setCastingTraining] = useState<TrainingDraft>({ offset: null, onZoom: false })

  // משימות נוספות overlay (§4.3.1). `savingMinor` holds the key being written so
  // one in-flight tick disables only its own row, not the whole list.
  const [showMinorOverlay, setShowMinorOverlay] = useState(false)
  const [savingMinor, setSavingMinor] = useState<MinorTaskKey | null>(null)

  // Send to casting overlay
  const [showCastingOverlay, setShowCastingOverlay] = useState(false)
  // The re-send prompt, and whether it has already been shown this visit.
  const [showResendAsk, setShowResendAsk] = useState(false)
  const [resendAsked,   setResendAsked]   = useState(false)
  const [castingMale, setCastingMale] = useState("0")
  const [castingFemale, setCastingFemale] = useState("0")
  const [castingOverlayNotes, setCastingOverlayNotes] = useState("")
  const [castingSending, setCastingSending] = useState(false)
  const [castingError, setCastingError] = useState<string | null>(null)

  const roles = session?.user?.roles ?? []
  const isManager = roles.includes("MANAGER")
  const isTech = roles.includes("TECH")
  const canEditScenarios = isManager || isTech
  const canCheckPptLetter = isManager || isTech
  const canGenerateDecks = hasAny(roles, CAN_GENERATE_DECKS)
  const canCancelWorkshop = hasAny(roles, CAN_CANCEL_WORKSHOP)

  const load = useCallback(async () => {
    setLoading(true)
    const [wRes, tRes, mRes, fRes] = await Promise.all([
      fetch(`/api/sadnaot/${id}`, { cache: "no-store" }),
      fetch("/api/nosim"),
      fetch("/api/modelim"),
      fetch("/api/facilitators"),
    ])
    if (!wRes.ok) { setError("שגיאה בטעינה"); setLoading(false); return }
    const [wData, tData, mData, fData] = await Promise.all([wRes.json(), tRes.json(), mRes.json(), fRes.json()])
    setW(wData)
    setTopics(tData)
    setModels(mData)
    setFacilitators(fData)
    setLoading(false)
  }, [id])

  useEffect(() => { load() }, [load])

  // Confetti when the last letter closes the workshop in front of you (§6.9).
  // Keyed on id as well, so moving to an already-closed workshop doesn't fire.
  const lastStatus = useRef<string | null>(null)
  useEffect(() => {
    if (!w) return
    const key = `${w.id}:${w.status}`
    const prev = lastStatus.current
    if (prev && prev.startsWith(`${w.id}:`) && prev !== key && w.status === "CLOSED") {
      celebrate("כל המכתבים התקבלו — הסדנה נסגרה 🎉")
    }
    lastStatus.current = key
  }, [w])

  // Sync localStorage-based banner dismissal whenever w or session changes
  useEffect(() => {
    if (!w || !session?.user?.id) return
    const uid = session.user.id

    const postponedKey = `simcrm:banner:postponed:${uid}:${w.id}`
    const stored = localStorage.getItem(postponedKey)
    // Dismissed only for the date *and start time* it was dismissed at, so moving
    // either one raises the banner again. A value stored before start-time changes
    // counted (a bare date) no longer matches, which re-shows it once — harmless.
    setPostponedDismissed(stored === postponedSlot(w))
    // Keyed on the event, so the next change to the training raises it again.
    setTrainingDismissed(
      !!w.trainingChangedAt &&
      localStorage.getItem(`simcrm:banner:training:${uid}:${w.id}`) === w.trainingChangedAt)

  }, [w?.id, w?.date, w?.startTime, w?.trainingChangedAt, w?.cancelled, session?.user?.id])

  function dismissTrainingBanner() {
    if (!w?.trainingChangedAt || !session?.user?.id) return
    localStorage.setItem(`simcrm:banner:training:${session.user.id}:${w.id}`, w.trainingChangedAt)
    setTrainingDismissed(true)
  }

  function dismissPostponedBanner() {
    if (!w || !session?.user?.id) return
    localStorage.setItem(`simcrm:banner:postponed:${session.user.id}:${w.id}`, postponedSlot(w))
    setPostponedDismissed(true)
  }

  async function dismissRoomCancelledWarning() {
    if (!w) return
    setW((prev) => prev ? { ...prev, roomCancelledWarning: false } : prev)
    await fetch(`/api/sadnaot/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ roomCancelledWarning: false }),
    })
  }

  // Optimistic — the checkbox should not lag behind the click. Rolls back if the
  // PATCH is rejected, so the UI never claims a state the database refused.
  async function saveScenarioOrderFlexible(value: boolean) {
    if (!w) return
    setW((prev) => prev ? { ...prev, scenarioOrderFlexible: value } : prev)
    const res = await fetch(`/api/sadnaot/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ scenarioOrderFlexible: value }),
    })
    if (!res.ok) setW((prev) => prev ? { ...prev, scenarioOrderFlexible: !value } : prev)
  }

  // A change to the scenarios or rooms: re-read the workshop so the ליהוק state,
  // the progress and the status all reflect it.
  //
  // The prompt fires only on the transition **into** blocked — the moment the
  // Caster stops being able to finish. Everything else she can absorb by
  // re-casting, and she already has a change banner for it, so telling the Tech
  // to act would be a nag. Asked at most once per visit either way.
  async function noteCastingChange() {
    if (!w?.castingSentAt) return
    const wasBlocked = !!w.castingPool?.blocked
    const res = await fetch(`/api/sadnaot/${id}`, { cache: "no-store" })
    if (!res.ok) return
    const fresh: Workshop = await res.json()
    setW(fresh)
    if (fresh.castingPool?.blocked && !wasBlocked && !resendAsked) {
      setResendAsked(true)
      setShowResendAsk(true)
    }
  }

  // Manager and Tech both edit the workshop (§5.2). This one flag gates the header
  // form, facilitator assignment, the author dropdown and the הערות card.
  // Workshop cancellation is deliberately NOT part of it — see the ביטול סדנה button.
  const canEdit = (isManager || isTech) && w !== null && !w.frozen && !w.cancelled
  const canAddScenario = canEditScenarios && w !== null && !w.frozen && !w.cancelled && w.status !== "NEW" && !!w.authorId
  const canCancelScenario = (isManager || isTech) && w !== null && !w.frozen && !w.cancelled

  // ── Header edit ────────────────────────────────────────────────────────────

  function openHeaderEdit() {
    if (!w) return
    setHeaderDraft({
      date: toDateInput(w.date),
      startTime: w.startTime,
      endTime: w.endTime,
      numRooms: w.numRooms,
      locationType: w.locationType,
      locationName: w.locationName ?? "",
      tentative: w.tentative,
      directorRequested: w.directorRequested,
      directorNotes: w.directorNotes ?? "",
    })
  }

  async function saveHeader() {
    if (!headerDraft || !w) return

    const activeRoomCount = w.rooms.filter((r) => !r.cancelled).length
    if (headerDraft.numRooms < activeRoomCount) {
      const roomsToCancel = w.rooms
        .filter((r) => !r.cancelled)
        .slice(headerDraft.numRooms)
        .map((r) => `חדר ${r.roomNumber}`)
        .join(", ")
      const ok = confirm(`הקטנת מספר החדרים תבטל את: ${roomsToCancel}.\nהאם להמשיך?`)
      if (!ok) return
    }

    // A postponement moves the actors' training with it (§3.5.1), and the actors
    // were told the old one. Say so before saving, with the new time spelled
    // out, rather than letting it slide by silently inside the save.
    const whenChanged = headerDraft.date !== toDateInput(w.date) || headerDraft.startTime !== w.startTime
    if (whenChanged && w.trainingOffsetMinutes !== null) {
      const moved = formatTraining(actorTraining({
        date: headerDraft.date, startTime: headerDraft.startTime,
        locationType: headerDraft.locationType, locationName: headerDraft.locationName || null,
        trainingOffsetMinutes: w.trainingOffsetMinutes, trainingOnZoom: w.trainingOnZoom,
      }))
      const ok = confirm(
        `שינוי מועד הסדנה יזיז גם את אימון השחקנים:\n\n${moved}\n\n` +
        `יש לעדכן את המתחקרים${w.castingSentAt ? " ולוודא שהמלהקת מעדכנת את השחקנים" : ""} במועד האימון החדש.\n` +
        `אם האימון אינו זז עם הסדנה, יש לעדכן אותו ידנית לאחר השמירה.\n\nהאם להמשיך?`
      )
      if (!ok) return
    }

    const roomCountBefore = w.numRooms
    setHeaderSaving(true)
    setHeaderError(null)
    const res = await fetch(`/api/sadnaot/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        date: headerDraft.date,
        startTime: headerDraft.startTime,
        endTime: headerDraft.endTime,
        numRooms: headerDraft.numRooms,
        locationType: headerDraft.locationType,
        locationName: headerDraft.locationName,
        tentative: headerDraft.tentative,
        directorRequested: headerDraft.directorRequested,
        directorNotes: headerDraft.directorNotes,
      }),
    })
    if (res.ok) {
      const updated = await res.json()
      const FROZEN = ["CLOSING", "CLOSED", "CANCELLED"]
      setW((prev) => {
        if (!prev) return prev
        return {
          ...prev,
          date: new Date(headerDraft.date).toISOString(),
          startTime: headerDraft.startTime,
          endTime: headerDraft.endTime,
          numRooms: updated.numRooms ?? headerDraft.numRooms,
          locationType: headerDraft.locationType,
          locationName: headerDraft.locationName || null,
          tentative: headerDraft.tentative,
          directorRequested: headerDraft.directorRequested,
          directorNotes: headerDraft.directorNotes || null,
          postponedWarning:     updated.postponedWarning     ?? prev.postponedWarning,
          roomCancelledWarning: updated.roomCancelledWarning ?? prev.roomCancelledWarning,
          rooms: updated.rooms ?? prev.rooms,
          ...(updated.status !== undefined && {
            status: updated.status,
            frozen: FROZEN.includes(updated.status),
          }),
        }
      })
      setHeaderDraft(null)
      // Adding or removing rooms adds or removes a whole column of casting slots.
      if ((updated.numRooms ?? headerDraft.numRooms) !== roomCountBefore) void noteCastingChange()
    } else {
      const body = await res.json().catch(() => ({}))
      setHeaderError(body.error ?? `שגיאה (${res.status})`)
    }
    setHeaderSaving(false)
  }

  // ── Inline fields: physical room + estimated participants ──────────────────
  // Both are editable by Manager AND Tech, so they live outside the Manager-only
  // header form and save on change/blur rather than behind a שמור button.

  async function patchInline(payload: Record<string, unknown>) {
    if (!w) return
    const res = await fetch(`/api/sadnaot/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    })
    if (!res.ok) return
    const updated = await res.json()
    const FROZEN = ["CLOSING", "CLOSED", "CANCELLED"]
    setW((prev) => prev ? {
      ...prev,
      roomLocations:         updated.roomLocations     ?? prev.roomLocations,
      otherRoomNotes:        updated.otherRoomNotes    ?? null,
      otherRoomApproved:     updated.otherRoomApproved ?? prev.otherRoomApproved,
      estimatedParticipants: updated.estimatedParticipants ?? null,
      trainingOffsetMinutes: updated.trainingOffsetMinutes ?? null,
      trainingOnZoom:        updated.trainingOnZoom ?? prev.trainingOnZoom,
      trainingChangedAt:     updated.trainingChangedAt ?? null,
      ...(updated.status !== undefined && {
        status: updated.status,
        frozen: FROZEN.includes(updated.status),
      }),
    } : prev)
  }

  async function saveTraining() {
    if (!trainingDraft || trainingDraft.offset === null) return
    setTrainingSaving(true)
    await patchInline({ trainingOffsetMinutes: trainingDraft.offset, trainingOnZoom: trainingDraft.onZoom })
    setTrainingSaving(false)
    setTrainingDraft(null)
  }

  function toggleRoomLocation(location: string) {
    if (!w) return
    const next = w.roomLocations.includes(location)
      ? w.roomLocations.filter((l) => l !== location)
      : [...w.roomLocations, location]
    // Optimistic — the response re-sorts into canonical order
    setW((prev) => prev ? { ...prev, roomLocations: sortRoomLocations(next) } : prev)
    patchInline({ roomLocations: sortRoomLocations(next) })
  }

  // ── Author ─────────────────────────────────────────────────────────────────

  async function saveAuthor(authorId: string) {
    setAuthorSaving(true)
    setActionError(null)
    const res = await fetch(`/api/sadnaot/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ authorId: authorId || null }),
    })
    if (res.ok) {
      const fac = facilitators.find((f) => f.id === authorId)
      setW((prev) => prev ? { ...prev, authorId: authorId || null, authorName: fac?.name ?? null } : prev)
    } else {
      const body = await res.json().catch(() => ({}))
      setActionError(body.error ?? `שגיאה (${res.status})`)
    }
    setAuthorSaving(false)
  }

  // ── Scenario CRUD ──────────────────────────────────────────────────────────

  function updateScenario(sid: string, data: Partial<Scenario>) {
    // Only a change to how many actors of each gender the scenario needs breaks
    // the Caster's grid. Requirements text, model and נכתב leave it intact.
    const before = w?.scenarios.find((s) => s.id === sid)
    const countsChanged = !!before && (
      (data.maleActorsNeeded   !== undefined && data.maleActorsNeeded   !== before.maleActorsNeeded) ||
      (data.femaleActorsNeeded !== undefined && data.femaleActorsNeeded !== before.femaleActorsNeeded)
    )
    setW((prev) => prev ? { ...prev, scenarios: prev.scenarios.map((s) => s.id === sid ? { ...s, ...data } : s) } : prev)
    if (countsChanged) void noteCastingChange()
  }

  async function cancelScenario(sid: string) {
    if (!confirm("לבטל תרחיש זה?")) return
    const res = await fetch(`/api/sadnaot/${id}/scenarios/${sid}`, { method: "DELETE" })
    if (res.ok) {
      const { workshopStatus } = await res.json()
      setW((prev) => prev ? { ...prev, scenarios: prev.scenarios.map((s) => s.id === sid ? { ...s, cancelled: true } : s) } : prev)
      void noteCastingChange()
      // Cancelling the last actor-requiring scenario can carry the workshop to
      // מוכן on the spot. Reload rather than patch: the status is not this row's.
      if (workshopStatus) load()
    }
  }

  async function addScenario() {
    if (!newTopicId) return
    if (!newScenarioReq.trim()) return
    setAddingScenario(true)
    const res = await fetch(`/api/sadnaot/${id}/scenarios`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        topicId: newTopicId, modelId: newModelId, actorRequirements: newScenarioReq,
        maleActorsNeeded:   Math.max(0, Number(newScenarioMale)   || 0),
        femaleActorsNeeded: Math.max(0, Number(newScenarioFemale) || 0),
      }),
    })
    if (res.ok) {
      // workshopStatus rides along only when the add moved the status — a first
      // actor-requiring scenario regresses מוכן. It is workshop state, not part of
      // the scenario, so it is destructured out before the row is appended, and a
      // move means reloading rather than patching locally (as toggleWritten does).
      const { workshopStatus, ...s } = await res.json()
      setW((prev) => prev ? { ...prev, scenarios: [...prev.scenarios, s] } : prev)
      setShowAddScenario(false)
      setNewTopicId("")
      setNewModelId("")
      setNewScenarioReq("")
      setNewScenarioMale("0")
      setNewScenarioFemale("0")
      // A new scenario adds a slot in every room — the Caster's grid is short.
      void noteCastingChange()
      if (workshopStatus) load()
    }
    setAddingScenario(false)
  }

  // ── Room helpers ───────────────────────────────────────────────────────────

  function updateRoom(rid: string, data: Partial<Room>) {
    const before = w?.rooms.find((r) => r.id === rid)
    const wasCancelled = !!before && data.cancelled === true && !before.cancelled
    setW((prev) => prev ? { ...prev, rooms: prev.rooms.map((r) => r.id === rid ? { ...r, ...data } : r) } : prev)
    // Cancelling a room removes a whole column of slots. מצגת/מכתב ticks do not.
    if (wasCancelled) void noteCastingChange()
  }

  function applyWorkshopStatusChange(status: string) {
    setW((prev) => prev ? { ...prev, status } : prev)
  }

  // ── Workshop-level actions ─────────────────────────────────────────────────

  async function patchWorkshop(data: Record<string, unknown>) {
    setActionError(null)
    const res = await fetch(`/api/sadnaot/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    })
    if (res.ok) {
      const updated = await res.json()
      // Reload fully whenever status changed — covers both manual transitions
      // and server-side auto-advances (checkAndAdvanceStatus on any PATCH)
      if (updated.status !== w?.status) {
        await load()
      } else {
        setW((prev) => prev ? { ...prev, ...updated } : prev)
      }
    } else {
      const body = await res.json().catch(() => ({}))
      setActionError(body.error ?? `שגיאה (${res.status})`)
    }
    return res
  }

  // One משימות נוספות box. Each is an independent boolean, so it saves on the
  // tick rather than behind a שמור — but the write is awaited and the checkbox
  // stays on the server's value, because ticking the last one flips the workshop
  // to מוכן and an optimistic box would race the status change.
  async function toggleMinorTask(key: MinorTaskKey, value: boolean) {
    setSavingMinor(key)
    await patchWorkshop({ [key]: value })
    setSavingMinor(null)
  }

  async function cancelWorkshop() {
    if (!w || !confirm("לבטל סדנה זו? פעולה זו בלתי הפיכה.")) return
    await patchWorkshop({ cancelled: true })
    setW((prev) => prev ? { ...prev, cancelled: true } : prev)
  }

  async function saveNotes() {
    if (notesEdit === null) return
    setNotesSaving(true)
    await patchWorkshop({ notes: notesEdit })
    setW((prev) => prev ? { ...prev, notes: notesEdit } : prev)
    setNotesSaving(false)
    setNotesEdit(null)
  }

  async function toggleFeedbackForm() {
    if (!w) return
    const next = !w.feedbackFormAdded
    // Goes through patchWorkshop so a resulting SPECIFIED↔READY transition is
    // picked up — this is READY condition 3, and a bare fetch here discarded the
    // auto-advanced status the PATCH response carries. feedbackFormAdded itself
    // is not in that response, so it is applied locally.
    const res = await patchWorkshop({ feedbackFormAdded: next })
    if (res.ok) setW((prev) => prev ? { ...prev, feedbackFormAdded: next } : prev)
  }

  function buildFormString() {
    if (!w) return ""
    const date = fmtDate(w.date)
    const topicNames = w.scenarios.filter((s) => !s.cancelled).map((s) => s.topicName)
    const uniqueTopics = [...new Set(topicNames)]
    const shiyuch = SHIYUCH_LABELS[w.orgShiyuchPedagogi] ?? w.orgShiyuchPedagogi
    return [date, w.orgName, w.groupName, shiyuch, uniqueTopics.join(", ")].filter(Boolean).join(" - ")
  }

  async function copyFormString() {
    await navigator.clipboard.writeText(buildFormString())
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  function openCastingOverlay() {
    if (!w) return
    // Pre-fill with existing values if re-send
    setCastingMale(w.castingMaleNeeded != null ? String(w.castingMaleNeeded) : "0")
    setCastingFemale(w.castingFemaleNeeded != null ? String(w.castingFemaleNeeded) : "0")
    setCastingOverlayNotes(w.castingNotes ?? "")
    setCastingTraining({ offset: w.trainingOffsetMinutes, onZoom: w.trainingOnZoom })
    setCastingError(null)
    setShowCastingOverlay(true)
  }

  async function confirmSendToCasting() {
    if (!w) return
    setCastingSending(true)
    setCastingError(null)
    const res = await fetch(`/api/sadnaot/${id}/send-to-casting`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        castingMaleNeeded: Number(castingMale),
        castingFemaleNeeded: Number(castingFemale),
        castingNotes: castingOverlayNotes,
        // Left out while a legacy workshop's training is still empty — not a
        // precondition, and null is not a value the route will store.
        ...(castingTraining.offset !== null && {
          trainingOffsetMinutes: castingTraining.offset,
          trainingOnZoom:        castingTraining.onZoom,
        }),
      }),
    })
    if (res.ok) {
      const data = await res.json()
      setW((prev) => prev ? {
        ...prev,
        castingSentAt: data.castingSentAt,
        castingMaleNeeded: data.castingMaleNeeded,
        castingFemaleNeeded: data.castingFemaleNeeded,
        castingNotes: data.castingNotes,
      } : prev)
      setShowCastingOverlay(false)
      // A re-send prunes unconfirmed actors' Step 2 assignments, so both the
      // status and the casting progress this page renders can now be stale.
      await load()
    } else {
      const body = await res.json().catch(() => ({}))
      setCastingError(body.error ?? `שגיאה (${res.status})`)
    }
    setCastingSending(false)
  }

  // ── Render ─────────────────────────────────────────────────────────────────

  if (loading) return <div className="p-8 text-sm text-gray-400">טוען...</div>
  if (error || !w) return <div className="p-8 text-sm text-red-500">{error ?? "שגיאה"}</div>

  const hd = headerDraft

  // Computed from live page state rather than fetched, so ticking the last
  // missing condition clears the alarm on the spot. Same conditions as the
  // checklist below and as the status gate itself. §11
  const readiness = readinessAlert(w)

  // Likewise computed from live page state, not from `w.casting.required`, which
  // is a server snapshot taken at load. Editing a scenario's actor counts patches
  // `w.scenarios` locally and leaves `w.casting` untouched, so reading the
  // snapshot left שלח לליהוק greyed out after a scenario was given an actor —
  // until something happened to reload the page. Same helper the gate and the
  // send route use, so all three still answer alike. §4.3 cond. 2
  const needsCasting = castingRequired({
    directorRequested: w.directorRequested,
    scenarios:         w.scenarios,
  })

  // משימות נוספות (§4.3.1). Derived here from the same helpers the server uses,
  // so the chip, the overlay and the gate cannot disagree.
  const minorTasks    = applicableMinorTasks(w)
  const minorProgress = minorTaskProgress(w)
  // Not confirmed, not prepared (§4.9): a tentative workshop's tasks stay grey
  // however close the date — the only thing it owes is a decision.
  const minorToneRaw  = minorTaskTone(minorProgress.unmet.length, daysUntilWorkshop(w.date))
  const minorTone     = isOpenTentative(w) && minorToneRaw !== "done" ? "neutral" : minorToneRaw

  // The decision reminder (§4.9). From live page state, like `readiness` above,
  // so unticking טנטטיבית clears it on save.
  const tentative = tentativeReminder(w)

  // Ticking is Manager + Tech on a live workshop — the same gate as every other
  // preparation field. A frozen or cancelled workshop shows the list read-only.
  const canEditMinorTasks = (isManager || isTech) && !w.frozen && !w.cancelled

  return (
    <div className="flex flex-col h-full overflow-auto">
      {/* Breadcrumb */}
      <div className="px-4 md:px-8 pt-4 md:pt-5 pb-2 text-sm text-gray-400 shrink-0">
        <Link href="/sadnaot" className="hover:text-gray-700">סדנאות</Link>
        {" / "}
        <span className="text-gray-700">{w.groupName} — {fmtDate(w.date)}</span>
      </div>

      <div className="px-4 md:px-8 pb-10 flex flex-col gap-5 md:gap-6 max-w-4xl w-full">

        {/* Banners */}
        {tentative && (
          <div className="bg-purple-50 border-2 border-purple-300 rounded-lg px-5 py-4 flex flex-col gap-1">
            <p className="text-base font-bold text-purple-900">
              ❓ סדנה טנטטיבית — לא אושרה. יש לאשר או לבטל
            </p>
            <p className="text-sm text-purple-800">
              {tentative.daysUntil < 0
                ? `התאריך (${fmtDate(w.date)}) עבר ועדיין לא הוחלט. הסדנה לא תיסגר מעצמה עד שתאושר.`
                : `התאריך ${tentativeReminderPhrase(tentative.daysUntil)} (${fmtDate(w.date)}). לאישור — להסיר את הסימון ״טנטטיבית״ בעריכת הסדנה.`}
            </p>
          </div>
        )}
        {readiness && (() => {
          // The big §4.3 blockers are listed in full; the משימות נוספות are
          // capped at three and the remainder counted, so a workshop missing
          // everything still produces a banner the Tech can read at a glance.
          // Two chip styles, deliberately unalike: a missing ליהוק and an
          // unprinted תקציר must not look like the same size of problem. §4.8
          const { shown, hidden } = splitAlertMinorTasks(readiness.minorUnmet)
          return (
            <div className="bg-red-50 border-2 border-red-400 rounded-lg px-5 py-4 flex flex-col gap-2">
              <p className="text-base font-bold text-red-800">
                🚨 הסדנה {daysUntilPhrase(readiness.daysUntil)} ואינה מוכנה
              </p>
              {readiness.unmet.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm text-red-700 font-medium">חסר:</span>
                  {readiness.unmet.map((k) => (
                    <span key={k}
                      className="px-2 py-0.5 rounded bg-white border border-red-300 text-red-700 text-xs font-semibold">
                      {READY_CONDITION_LABEL[k]}
                    </span>
                  ))}
                </div>
              )}
              {readiness.minorUnmet.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs text-red-600">משימות נוספות:</span>
                  {shown.map((k) => (
                    <span key={k}
                      className="px-1.5 py-0.5 rounded bg-red-100/60 border border-red-200 text-red-700 text-xs">
                      {MINOR_TASK_LABEL[k]}
                    </span>
                  ))}
                  <button
                    onClick={() => setShowMinorOverlay(true)}
                    className="px-1.5 py-0.5 rounded border border-red-300 text-red-700 text-xs font-semibold hover:bg-red-100 transition-colors">
                    {hidden > 0 ? `+${hidden} נוספות` : "פתח"}
                  </button>
                </div>
              )}
            </div>
          )
        })()}
        {w.postponedWarning && !postponedDismissed && (
          <div className="bg-amber-100 border border-amber-400 rounded-lg px-4 py-3 text-sm text-amber-800 font-semibold flex items-center justify-between gap-3">
            <span>
              ⚠️ מועד הסדנה שונה — יש להודיע למתחקרים ולמלהקת
              {/* The training moved with it (§3.5.1); the actors were told the old one. */}
              {w.trainingOffsetMinutes !== null && (
                <span className="block mt-1 text-red-700 font-bold">
                  🎭 אימון השחקנים זז ל-{formatTraining(actorTraining(w))} — יש לוודא שהמתחקרים{w.castingSentAt ? " והשחקנים" : ""} עודכנו
                </span>
              )}
            </span>
            <button onClick={dismissPostponedBanner}
              className="text-amber-600 hover:text-amber-800 text-lg leading-none shrink-0" title="סגור">×</button>
          </div>
        )}
        {/* The training moved on its own (§3.5.1). The Caster hears through her
            change log; the מתחקרים hear only through the Tech. */}
        {w.trainingChangedAt && !trainingDismissed && !w.cancelled && (
          <div className="bg-sky-50 border border-sky-300 rounded-lg px-4 py-3 text-sm text-sky-900 font-semibold flex items-center justify-between gap-3">
            <span>
              ⚠️ אימון השחקנים שונה — יש להודיע למתחקרים
              <span className="block mt-1 font-bold">🎭 {formatTraining(actorTraining(w))}</span>
            </span>
            <button onClick={dismissTrainingBanner}
              className="text-sky-600 hover:text-sky-800 text-lg leading-none shrink-0" title="סגור">×</button>
          </div>
        )}
        {w.roomCancelledWarning && (
          <div className="bg-amber-100 border border-amber-400 rounded-lg px-4 py-3 text-sm text-amber-800 font-semibold flex items-center justify-between gap-3">
            {/* Re-sending is handled by the staleness bar below, which a room
                cancellation raises. This banner carries only the part that bar
                cannot know about — that a person has to be told. */}
            <span>⚠️ חדר בוטל — יש להודיע למתחקר/ת</span>
            <button onClick={dismissRoomCancelledWarning}
              className="text-amber-600 hover:text-amber-800 text-lg leading-none shrink-0" title="סגור">×</button>
          </div>
        )}
        {/* Casting is blocked — §7.2.1. Not dismissible: it is a statement of state,
            true until the numbers are raised, and the re-send clears it on its own.
            Only a Step 1 shortfall gets a bar. Every other change costs the Caster
            nothing but re-casting, and she has her own banner for those. */}
        {w.castingSentAt && w.castingPool?.blocked && !w.frozen && !w.cancelled && (
          <div className="bg-red-50 border-2 border-red-400 rounded-lg px-4 py-3 flex flex-wrap items-start justify-between gap-3 md:gap-4">
            <div className="min-w-0">
              <p className="text-sm font-bold text-red-800">⚠️ הליהוק חסום — אין מספיק שחקנים מאושרים</p>
              <ul className="mt-1 text-xs text-red-700 list-disc pr-4 space-y-0.5">
                {w.castingPool.male.short && (
                  <li>נדרשים {w.castingPool.male.needed} שחקנים לתרחיש, אושרו {w.castingPool.male.confirmed}</li>
                )}
                {w.castingPool.female.short && (
                  <li>נדרשות {w.castingPool.female.needed} שחקניות לתרחיש, אושרו {w.castingPool.female.confirmed}</li>
                )}
              </ul>
              <p className="mt-1.5 text-xs text-red-700">
                המלהקת לא תוכל להשלים את השיבוץ — יש לעדכן את המספרים ולשלוח מחדש לליהוק
              </p>
            </div>
            {canEditScenarios && (
              <button onClick={openCastingOverlay}
                className="shrink-0 px-3 py-1.5 bg-navy text-white text-xs font-semibold rounded-lg hover:bg-navy/90">
                עדכן ושלח לליהוק
              </button>
            )}
          </div>
        )}
        {w.cancelled && (
          <div className="bg-red-100 border-2 border-red-400 rounded-xl px-5 py-4 flex flex-col gap-1">
            <p className="text-base font-bold text-red-800">⛔ סדנה זו בוטלה — תצוגה בלבד</p>
            {(!!w.castingSentAt || w.rooms.some((r) => !r.cancelled && r.facilitatorId)) && (
              <p className="text-sm text-red-700 font-medium">יש להודיע למתחקרים ולמלהקת על הביטול</p>
            )}
          </div>
        )}

        {/* Header card */}
        <div className="bg-white border border-gray-200 rounded-xl p-4 md:p-6 shadow-sm">
          {/* Title row */}
          <div className="flex items-start justify-between gap-4 flex-wrap mb-4">
            <div>
              <h1 className="text-lg font-bold text-gray-900">
                {w.groupName}
                {(hd ? hd.tentative : w.tentative) && (
                  <span className="mr-2 px-1.5 py-0.5 rounded bg-purple-100 text-purple-700 text-xs font-semibold leading-none">? טנטטיבית</span>
                )}
              </h1>
              <Link href={`/irgunnim/${w.orgId}`} className="text-sm text-navy hover:underline">{w.orgName}</Link>
            </div>
            <div className="flex items-center gap-2">
              <span className={`px-3 py-1 rounded-full text-xs font-semibold ${STATUS_COLORS[w.status]}`}>
                {STATUS_LABELS[w.status]}
              </span>
              {canEdit && !hd && (
                <button onClick={openHeaderEdit}
                  className="text-xs text-navy hover:underline border border-gray-200 rounded px-2 py-1">
                  עריכה
                </button>
              )}
            </div>
          </div>

          {/* Fields */}
          {hd ? (
            <div className="flex flex-col gap-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-gray-500 mb-1">תאריך</label>
                  <input type="date" value={hd.date}
                    onChange={(e) => setHeaderDraft({ ...hd, date: e.target.value })}
                    className="border border-gray-300 rounded px-2 py-1.5 text-sm w-full" />
                </div>
                <div>
                  <label className="block text-xs text-gray-500 mb-1">מספר חדרים</label>
                  <input type="number" inputMode="numeric" onFocus={selectOnFocus} min={1} value={hd.numRooms}
                    onChange={(e) => setHeaderDraft({ ...hd, numRooms: Number(e.target.value) })}
                    className="border border-gray-300 rounded px-2 py-1.5 text-sm w-full" />
                </div>
                <div>
                  <label className="block text-xs text-gray-500 mb-1">שעת התחלה</label>
                  <select value={hd.startTime}
                    onChange={(e) => setHeaderDraft({ ...hd, startTime: e.target.value })}
                    className="border border-gray-300 rounded px-2 py-1.5 text-sm w-full">
                    {TIMES.map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-gray-500 mb-1">שעת סיום</label>
                  <select value={hd.endTime}
                    onChange={(e) => setHeaderDraft({ ...hd, endTime: e.target.value })}
                    className="border border-gray-300 rounded px-2 py-1.5 text-sm w-full">
                    {TIMES.filter((t) => t > hd.startTime).map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-gray-500 mb-1">מיקום</label>
                  <select value={hd.locationType}
                    onChange={(e) => setHeaderDraft({ ...hd, locationType: e.target.value, locationName: "" })}
                    className="border border-gray-300 rounded px-2 py-1.5 text-sm w-full">
                    <option value="CENTER">מרכז</option>
                    <option value="EXTERNAL">חיצוני</option>
                    <option value="ZOOM">זום</option>
                  </select>
                </div>
                {hd.locationType === "EXTERNAL" && (
                  <div>
                    <label className="block text-xs text-gray-500 mb-1">כתובת</label>
                    <input value={hd.locationName}
                      onChange={(e) => setHeaderDraft({ ...hd, locationName: e.target.value })}
                      className="border border-gray-300 rounded px-2 py-1.5 text-sm w-full" />
                  </div>
                )}
                {hd.locationType === "ZOOM" && (
                  <div>
                    <label className="block text-xs text-gray-500 mb-1">קישור לפגישה (אופציונלי)</label>
                    <input value={hd.locationName}
                      onChange={(e) => setHeaderDraft({ ...hd, locationName: e.target.value })}
                      placeholder="https://..."
                      className="border border-gray-300 rounded px-2 py-1.5 text-sm w-full" />
                  </div>
                )}
              </div>
              <div className="flex flex-wrap gap-4">
                <label className="flex items-center gap-2 text-sm cursor-pointer">
                  <input type="checkbox" checked={hd.tentative}
                    onChange={(e) => setHeaderDraft({ ...hd, tentative: e.target.checked })}
                    className="w-4 h-4 accent-navy" />
                  טנטטיבית (?) — לא אושרה עדיין
                </label>
                <label className="flex items-center gap-2 text-sm cursor-pointer">
                  <input type="checkbox" checked={hd.directorRequested}
                    onChange={(e) => setHeaderDraft({ ...hd, directorRequested: e.target.checked })}
                    className="w-4 h-4 accent-navy" />
                  במאי/ת נדרש/ת
                </label>
              </div>
              {hd.tentative && !w.tentative && (
                <p className="text-xs text-purple-700">
                  אין עדיין תאריך? יש לרשום את התאריך שעד אליו צריך להחליט. שבועיים לפניו תופיע תזכורת לאשר או לבטל.
                </p>
              )}
              {hd.directorRequested && (
                <div>
                  <label className="block text-xs text-gray-500 mb-1">הערות לבמאי/ת</label>
                  <input value={hd.directorNotes}
                    onChange={(e) => setHeaderDraft({ ...hd, directorNotes: e.target.value })}
                    className="border border-gray-300 rounded px-2 py-1.5 text-sm w-full" />
                </div>
              )}
              {headerError && (
                <p className="text-xs text-red-600 font-medium">{headerError}</p>
              )}
              <div className="flex gap-2 pt-1">
                <button onClick={saveHeader} disabled={headerSaving}
                  className="px-3 py-1.5 bg-navy text-white text-sm rounded disabled:opacity-50">שמור</button>
                <button onClick={() => { setHeaderDraft(null); setHeaderError(null) }}
                  className="px-3 py-1.5 border border-gray-300 text-sm rounded">ביטול</button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-2 text-sm">
              <div><span className="text-gray-400">תאריך:</span> <span className="font-medium">{fmtDate(w.date)}</span></div>
              <div><span className="text-gray-400">שעות:</span> <span className="font-medium">{w.startTime} — {w.endTime}</span></div>
              <div>
                <span className="text-gray-400">מיקום:</span>{" "}
                <span className="font-medium">
                  {w.locationType === "CENTER" ? "מרכז"
                    : w.locationType === "EXTERNAL" ? `חיצוני${w.locationName ? ` — ${w.locationName}` : ""}`
                    : w.locationType === "ZOOM" ? (
                      <>
                        זום{w.locationName && (
                          <> — <a href={w.locationName} target="_blank" rel="noopener noreferrer"
                            className="underline text-blue-600 hover:text-blue-800">קישור</a></>
                        )}
                      </>
                    ) : w.locationType}
                </span>
              </div>
              <div><span className="text-gray-400">חדרים:</span> <span className="font-medium">{w.numRooms}</span></div>
              {/* Manager AND Tech — saves inline, outside the Manager-only edit form */}
              <div className="flex items-center gap-2">
                <span className="text-gray-400">מספר משתתפים משוער:</span>
                {(isManager || isTech) && !w.frozen && !w.cancelled ? (
                  <input type="number" inputMode="numeric" onFocus={selectOnFocus} min={1}
                    value={participantsDraft ?? w.estimatedParticipants?.toString() ?? ""}
                    onChange={(e) => setParticipantsDraft(e.target.value)}
                    onBlur={() => {
                      if (participantsDraft !== null &&
                          participantsDraft !== (w.estimatedParticipants?.toString() ?? ""))
                        patchInline({ estimatedParticipants: participantsDraft })
                      setParticipantsDraft(null)
                    }}
                    className="border border-gray-300 rounded px-2 py-0.5 text-sm w-20" />
                ) : w.estimatedParticipants !== null ? (
                  <span className="font-medium">{w.estimatedParticipants}</span>
                ) : (
                  <span className="text-gray-300">—</span>
                )}
              </div>
              <div className="sm:col-span-2">
                {w.directorRequested ? (
                  <span>
                    <span className="px-2 py-0.5 rounded-full bg-purple-100 text-purple-700 text-xs font-medium">במאי/ת נדרש/ת</span>
                    {w.directorNotes && <span className="text-gray-500 mr-2 text-xs">{w.directorNotes}</span>}
                  </span>
                ) : (
                  <span className="text-gray-300 text-xs">אין דרישת במאי/ת</span>
                )}
              </div>
              {/* אימון שחקנים (§3.5.1). Manager and Tech, like the other inline fields. */}
              {(() => {
                const t = actorTraining(w)
                const canEditTraining = (isManager || isTech) && !w.frozen && !w.cancelled
                return (
                  <div className="sm:col-span-2">
                    {trainingDraft ? (
                      <div className="border border-sky-200 bg-sky-50/50 rounded-lg p-3 flex flex-col gap-2">
                        <span className="text-gray-500 text-xs font-semibold">אימון שחקנים</span>
                        <TrainingEditor workshop={w} draft={trainingDraft} onChange={setTrainingDraft} />
                        <div className="flex gap-2">
                          <button onClick={saveTraining} disabled={trainingSaving || trainingDraft.offset === null}
                            className="px-3 py-1 bg-navy text-white text-sm rounded disabled:opacity-50">שמור</button>
                          <button onClick={() => setTrainingDraft(null)}
                            className="px-3 py-1 border border-gray-300 text-sm rounded">ביטול</button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center gap-x-2">
                        <span className="text-gray-400">אימון שחקנים:</span>
                        <span className={t ? "font-medium" : "text-gray-400"}>{formatTraining(t)}</span>
                        {t?.isDefault && <span className="text-xs text-gray-400">(ברירת מחדל)</span>}
                        {canEditTraining && (
                          <button onClick={() => setTrainingDraft({ offset: w.trainingOffsetMinutes, onZoom: w.trainingOnZoom })}
                            className="text-xs text-blue-600 hover:underline">עריכה</button>
                        )}
                      </div>
                    )}
                  </div>
                )
              })()}
              {(w.castingMaleNeeded !== null || w.castingFemaleNeeded !== null) && (
                <div className="sm:col-span-2 text-gray-500 flex flex-wrap gap-x-4">
                  <span className={genderTextClass("MALE")}>
                    {genderWord("MALE")}: <span className="font-semibold">{w.castingMaleNeeded ?? 0}</span>
                  </span>
                  <span className={genderTextClass("FEMALE")}>
                    {genderWord("FEMALE")}: <span className="font-semibold">{w.castingFemaleNeeded ?? 0}</span>
                  </span>
                  {w.castingNotes && <span>— {w.castingNotes}</span>}
                </div>
              )}
            </div>
          )}

          {/* Physical room — Manager + Tech, independent of the header edit form.
              Only meaningful at the centre; a חיצוני or זום workshop has no room to pick. */}
          {w.locationType === "CENTER" && (() => {
            const canEditRoomLocation = (isManager || isTech) && !w.frozen && !w.cancelled
            const usesOther = w.roomLocations.includes("OTHER")
            return (
              <div className="mt-5 pt-4 border-t border-gray-100 flex flex-col gap-3">
                <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
                  <span className="text-xs font-semibold text-gray-500">חדר:</span>
                  {ROOM_LOCATION_VALUES.map((loc) => (
                    <label key={loc}
                      className={`flex items-center gap-2 text-sm ${canEditRoomLocation ? "cursor-pointer" : "cursor-default"}`}>
                      <input type="checkbox"
                        checked={w.roomLocations.includes(loc)}
                        disabled={!canEditRoomLocation}
                        onChange={() => toggleRoomLocation(loc)}
                        className="w-4 h-4 accent-navy disabled:opacity-50" />
                      {ROOM_LOCATION_LABELS[loc]}
                    </label>
                  ))}
                  {w.roomLocations.length === 0 && (
                    <span className="text-xs text-gray-300">לא נבחר חדר</span>
                  )}

                  {/* Rooms 1–3 never need approval — this only applies to חדר אחר */}
                  {usesOther && (
                    <label className={`flex items-center gap-2 text-sm font-medium mr-auto ${
                      canEditRoomLocation ? "cursor-pointer" : "cursor-default"
                    } ${w.otherRoomApproved ? "text-brand-green" : "text-amber-700"}`}>
                      <input type="checkbox"
                        checked={w.otherRoomApproved}
                        disabled={!canEditRoomLocation}
                        onChange={(e) => patchInline({ otherRoomApproved: e.target.checked })}
                        className="w-4 h-4 accent-navy disabled:opacity-50" />
                      חדר אושר
                    </label>
                  )}
                </div>

                {usesOther && (
                  <div>
                    <label className="block text-xs text-gray-500 mb-1">פרטי חדר אחר</label>
                    {canEditRoomLocation ? (
                      <textarea
                        value={otherNotesDraft ?? w.otherRoomNotes ?? ""}
                        onChange={(e) => setOtherNotesDraft(e.target.value)}
                        onBlur={() => {
                          if (otherNotesDraft !== null && otherNotesDraft !== (w.otherRoomNotes ?? ""))
                            patchInline({ otherRoomNotes: otherNotesDraft })
                          setOtherNotesDraft(null)
                        }}
                        rows={2}
                        className="border border-gray-300 rounded px-3 py-2 text-sm w-full" />
                    ) : (
                      <p className="text-sm text-gray-600 whitespace-pre-wrap">
                        {w.otherRoomNotes ?? <span className="text-gray-300">—</span>}
                      </p>
                    )}
                  </div>
                )}
              </div>
            )
          })()}

          {/* Status actions — Manager + Tech */}
          {(isManager || isTech) && !hd && (
            <div className="mt-5 pt-4 border-t border-gray-100 flex flex-col gap-3">
              {actionError && (
                <p className="text-xs text-red-600 font-medium">{actionError}</p>
              )}

              {/* Manual action buttons — only for NEW ↔ SPECIFIED */}
              <div className="flex items-start gap-3 flex-wrap">
                {w.status === "NEW" && !w.cancelled && (() => {
                  const hasAuthor = !!w.authorId
                  return (
                    <div className="flex flex-col gap-1">
                      <button
                        onClick={() => patchWorkshop({ status: "SPECIFIED" })}
                        disabled={!hasAuthor}
                        title={!hasAuthor ? "יש לבחור כותב/ת תרחיש לפני המעבר לשלב זה" : undefined}
                        className={`px-4 py-1.5 text-sm rounded-lg transition-colors ${
                          hasAuthor
                            ? "bg-navy text-white hover:bg-navy/90"
                            : "bg-gray-100 text-gray-400 cursor-not-allowed"
                        }`}>
                        סמן: בוצע איתור צרכים
                      </button>
                      {!hasAuthor && (
                        <p className="text-xs text-amber-600">יש לבחור כותב/ת תרחיש תחילה</p>
                      )}
                    </div>
                  )
                })()}
                {canCancelWorkshop && !w.cancelled && (
                  <button onClick={cancelWorkshop}
                    className="px-4 py-1.5 text-sm rounded-lg border border-red-200 text-red-600 hover:bg-red-50">
                    ביטול סדנה
                  </button>
                )}
              </div>

              {/* Readiness checklist — shown when SPECIFIED or READY */}
              {(w.status === "SPECIFIED" || w.status === "READY") && !w.cancelled && (() => {
                const activeRooms     = w.rooms.filter((r) => !r.cancelled)
                const activeScenarios = w.scenarios.filter((s) => !s.cancelled)

                // Condition 1: PPT
                const pptCount        = activeRooms.filter((r) => r.pptReceived).length
                const allPpt          = activeRooms.length > 0 && pptCount === activeRooms.length
                const allFacilitators = activeRooms.every((r) => r.facilitatorId)
                const allWritten      = activeScenarios.length > 0 && activeScenarios.every((s) => s.written)

                // Condition 2: Casting. The gate is full Step 2 completion, which
                // w.casting.complete mirrors exactly — the same value the ליהוק section
                // reads, so the two halves of this page cannot disagree. Spec §7.7.
                // `needsCasting` is false where no scenario asks for an actor and
                // no director was requested; the row then disappears, like
                // condition 5. Derived above from live state, not from w.casting.
                const castingSent     = !!w.castingSentAt
                const castingComplete = castingSent && w.casting.complete
                const castingBlocked  = castingSent && !!w.castingPool?.blocked

                // Condition 3: Feedback form
                const feedbackDone = w.feedbackFormAdded

                // Condition 4: Estimated participants set
                const participantsSet = w.estimatedParticipants !== null

                // Condition 5: חדר אחר, if used at the centre, must be approved
                const usesOtherRoom = w.locationType === "CENTER" && w.roomLocations.includes("OTHER")
                const roomApproved  = !usesOtherRoom || w.otherRoomApproved

                // Condition 6: משימות נוספות — §4.3.1. Blocks exactly as hard as
                // the five above; the list itself lives behind the overlay.
                const minorDone = minorProgress.unmet.length === 0

                const allDone = allPpt && (!needsCasting || castingComplete) && feedbackDone && participantsSet && roomApproved && minorDone

                // With the date inside a week the checklist stops being a quiet
                // progress note and becomes the to-do list for the banner above.
                const urgent    = !!readiness
                const markTodo  = urgent ? "text-red-500" : "text-gray-300"
                const labelTodo = urgent ? "text-red-700" : "text-gray-500"

                return (
                  <div className={`flex flex-col gap-2 rounded-lg px-4 py-3 ${
                    urgent ? "bg-red-50 border border-red-300" : "bg-gray-50"
                  }`}>
                    <p className={`text-xs font-semibold mb-0.5 ${urgent ? "text-red-800" : "text-gray-500"}`}>
                      {urgent
                        ? `⚠ הסדנה ${daysUntilPhrase(readiness!.daysUntil)} — נדרש למעבר ל״מוכן״:`
                        : "נדרש למעבר אוטומטי ל״מוכן״:"}
                    </p>

                    {/* Condition 1: PPT */}
                    <div className="flex items-start gap-2 text-xs">
                      <span className={`mt-px font-bold ${allPpt ? "text-brand-green" : markTodo}`}>{allPpt ? "✓" : "○"}</span>
                      <div>
                        <span className={allPpt ? "text-gray-700" : labelTodo}>
                          {`התקבלו מצגות לכל החדרים (${pptCount}/${activeRooms.length})`}
                        </span>
                        {!allPpt && !allFacilitators && (
                          <p className="text-gray-400 mt-0.5">← ממתין לשיבוץ מתחקר/ת ל-{activeRooms.filter((r) => !r.facilitatorId).length} חדרים</p>
                        )}
                        {!allPpt && allFacilitators && !allWritten && (
                          <p className="text-gray-400 mt-0.5">← ממתין לסימון כל התרחישים כנכתב</p>
                        )}
                      </div>
                    </div>

                    {/* Condition 2: Casting. Hidden, not pre-ticked, when nobody
                        needs casting — same reasoning as condition 5 below: a
                        satisfied condition is never why a workshop failed to
                        reach מוכן, so a row saying "nothing to cast here" cannot
                        help anyone diagnose one. */}
                    {needsCasting && (
                    <div className="flex items-start gap-2 text-xs">
                      <span className={`mt-px font-bold ${castingComplete && !castingBlocked ? "text-brand-green" : castingBlocked ? "text-red-600" : markTodo}`}>{castingBlocked ? "!" : castingComplete ? "✓" : "○"}</span>
                      <div>
                        {/* Blocked casting can still be "complete" by slot count — the
                            old casting fills the old slots — so the ✓ is withheld
                            explicitly. §7.7. */}
                        <span className={castingComplete && !castingBlocked ? "text-gray-700" : labelTodo}>
                          {castingBlocked ? "ליהוק חסום — חסרים שחקנים מאושרים"
                            : castingComplete ? "ליהוק הושלם"
                            : castingSent ? "הליהוק בתהליך"
                            : "ליהוק"}
                        </span>
                        {!castingComplete && !castingSent && (
                          <p className="text-gray-400 mt-0.5">← ממתין לשליחה לליהוק</p>
                        )}
                        {castingBlocked && (
                          <p className="text-red-600 mt-0.5">← יש לעדכן את המספרים ולשלוח מחדש</p>
                        )}
                      </div>
                    </div>
                    )}

                    {/* Condition 3: Feedback form */}
                    <div className="flex items-center gap-2 text-xs">
                      <span className={`font-bold ${feedbackDone ? "text-brand-green" : markTodo}`}>{feedbackDone ? "✓" : "○"}</span>
                      <span className={feedbackDone ? "text-gray-700" : labelTodo}>הועתק לגוגל פורם של המשוב</span>
                    </div>

                    {/* Condition 4: Estimated participants — mirrors the field above */}
                    <div className="flex items-center gap-2 text-xs">
                      <span className={`font-bold ${participantsSet ? "text-brand-green" : markTodo}`}>{participantsSet ? "✓" : "○"}</span>
                      <span className={participantsSet ? "text-gray-700" : labelTodo}>
                        {participantsSet ? `מספר משתתפים משוער (${w.estimatedParticipants})` : "הוזן מספר משתתפים משוער"}
                      </span>
                    </div>

                    {/* Condition 5: room approval. Shown only when חדר אחר is
                        actually selected, i.e. only when approval is something
                        that can be outstanding. Rooms 1–3, חיצוני and זום have
                        nothing to approve, and a row saying so was noise: a
                        satisfied condition is never the reason a workshop failed
                        to reach מוכן, so it cannot help anyone diagnose one.
                        Absent rather than pre-ticked, like the EXTERNAL-only
                        משימות נוספות task. */}
                    {usesOtherRoom && (
                      <div className="flex items-center gap-2 text-xs">
                        <span className={`font-bold ${roomApproved ? "text-brand-green" : markTodo}`}>{roomApproved ? "✓" : "○"}</span>
                        <span className={roomApproved ? "text-gray-700" : labelTodo}>
                          חדרים חיצוניים אושרו
                        </span>
                      </div>
                    )}

                    {/* Condition 6: משימות נוספות — the row is the button, so the
                        checklist stays the complete list of what blocks מוכן
                        without spilling seven more checkboxes onto the page. */}
                    <div className="flex items-center gap-2 text-xs">
                      <span className={`font-bold ${minorDone ? "text-brand-green" : markTodo}`}>{minorDone ? "✓" : "○"}</span>
                      <button
                        onClick={() => setShowMinorOverlay(true)}
                        className={`underline decoration-dotted underline-offset-2 hover:opacity-70 transition-opacity ${
                          minorDone ? "text-gray-700" : labelTodo
                        }`}>
                        משימות נוספות (<span className="font-mono" dir="ltr">{minorProgress.done}/{minorProgress.total}</span>)
                      </button>
                      {/* No preview of the next task here. Naming one when four
                          are outstanding read as though that were the only one
                          left; the x/y already carries how much is left, and the
                          overlay is one click away for what. */}
                    </div>

                    {allDone && (
                      <p className="text-xs text-brand-green font-medium mt-0.5">✓ כל התנאים מתקיימים — הסדנה תסומן כ״מוכן״ אוטומטית</p>
                    )}
                  </div>
                )
              })()}

              {/* משימות נוספות for the statuses with no readiness checklist —
                  סדנה חדשה, and the frozen ones where the list is read-only
                  history. Without this the Tech could not open the list until
                  איתור צרכים was marked, which is after תיקתק is booked. */}
              {w.status !== "SPECIFIED" && w.status !== "READY" && !w.cancelled && (
                <div>
                  <button
                    onClick={() => setShowMinorOverlay(true)}
                    className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors ${MINOR_TONE_CLASS[minorTone]}`}>
                    <span>{minorProgress.unmet.length === 0 ? "✓" : "○"}</span>
                    <span>משימות נוספות</span>
                    <span className="font-mono" dir="ltr">{minorProgress.done}/{minorProgress.total}</span>
                  </button>
                </div>
              )}

              {/* System-status explanations */}
              {w.status === "READY" && !w.cancelled && (
                <p className="text-xs text-gray-400 italic">הסדנה מוכנה — תועבר ל״בתהליך סגירה״ אוטומטית לאחר תאריך הסדנה</p>
              )}
              {w.status === "CLOSING" && !w.cancelled && (() => {
                const letters = letterProgress(w.rooms)
                const Item = ({ ok, label }: { ok: boolean; label: string }) => (
                  <div className="flex items-center gap-2 text-xs">
                    <span className={ok ? "text-brand-green font-bold" : "text-gray-300"}>{ok ? "✓" : "○"}</span>
                    <span className={ok ? "text-gray-600" : "text-gray-400"}>{label}</span>
                  </div>
                )
                return (
                  <div className="flex flex-col gap-1.5 bg-gray-50 rounded-lg px-4 py-3">
                    <p className="text-xs font-semibold text-gray-500 mb-1">נדרש למעבר אוטומטי ל״סגור״:</p>
                    <Item ok={letters.allIn} label={`כל המכתבים סומנו (${letters.filled}/${letters.total})`} />
                  </div>
                )
              })()}
            </div>
          )}
        </div>

        {/* Rooms */}
        <section>
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold text-gray-700 uppercase tracking-wide">חדרים</h2>
            {/* Facilitator decks — §14 F-06. Enabled once there is something to put in a deck. */}
            {canGenerateDecks && !w.cancelled && (() => {
              const reason = !w.scenarios.some((s) => !s.cancelled)
                ? "אין לסדנה תרחישים פעילים"
                : !w.rooms.some((r) => !r.cancelled && r.facilitatorId)
                ? "לא שובצו מתחקרים"
                : null
              return reason ? (
                <span title={reason} className="px-3 py-1 border border-gray-200 text-xs text-gray-300 rounded cursor-not-allowed">
                  מצגות מתחקרים
                </span>
              ) : (
                <Link href={`/matzgot?workshop=${id}`}
                  className="px-3 py-1 border border-gray-300 text-xs text-navy rounded hover:bg-gray-50">
                  מצגות מתחקרים
                </Link>
              )
            })()}
          </div>
          {w.rooms.length === 0 ? (
            <p className="text-sm text-gray-400">אין חדרים</p>
          ) : (
            <div className="border border-gray-200 rounded-lg overflow-x-auto">
              <table className="w-full text-right">
                <thead className="bg-gray-50 text-xs text-gray-500 uppercase">
                  <tr>
                    <th className="py-2 px-3 font-medium">חדר</th>
                    <th className="py-2 px-3 font-medium">מתחקר/ת</th>
                    <th className="py-2 px-3 font-medium text-center">מצגת</th>
                    <th className="py-2 px-3 font-medium text-center">מכתב</th>
                  </tr>
                </thead>
                <tbody>
                  {w.rooms.map((r) => (
                    <RoomRow
                      key={r.id}
                      r={r}
                      canAssign={canEdit}
                      canCheckPptLetter={canCheckPptLetter && !w.cancelled}
                      facilitators={facilitators}
                      allRooms={w.rooms}
                      workshopId={id}
                      workshopDate={w.date}
                      allScenariosWritten={w.scenarios.filter((s) => !s.cancelled).every((s) => s.written) && w.scenarios.some((s) => !s.cancelled)}
                      onUpdate={updateRoom}
                      onWorkshopStatusChange={applyWorkshopStatusChange}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Scenarios */}
        <section>
          <div className="flex items-center justify-between mb-2">
            <h2 className="text-sm font-semibold text-gray-700 uppercase tracking-wide">תרחישים</h2>
            {canAddScenario && (
              <button onClick={() => setShowAddScenario(true)}
                className="text-xs text-navy hover:underline">+ הוספת תרחיש</button>
            )}
          </div>
          {canEditScenarios && w.status === "NEW" && !w.frozen && !w.cancelled && (
            <p className="text-xs text-gray-400 mb-3 italic">ניתן להוסיף תרחישים לאחר ביצוע איתור צרכים</p>
          )}
          {canEditScenarios && w.status !== "NEW" && !w.frozen && !w.cancelled && !w.authorId && (
            <p className="text-xs text-gray-400 mb-3 italic">יש להגדיר כותב/ת תרחיש לפני הוספת תרחישים</p>
          )}

          {/* Author — section-level */}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mb-3 text-sm">
            <span className="text-gray-400 shrink-0">כותב/ת התרחיש:</span>
            {canEdit ? (
              <select
                value={w.authorId ?? ""}
                onChange={(e) => saveAuthor(e.target.value)}
                disabled={authorSaving}
                className="border border-gray-200 rounded px-2 py-1 text-sm"
              >
                <option value="">— לא הוגדר —</option>
                {facilitators.map((f) => (
                  <option key={f.id} value={f.id}>{f.name}</option>
                ))}
              </select>
            ) : (
              <span className={w.authorName ? "font-medium" : "text-gray-300"}>
                {w.authorName ?? "—"}
              </span>
            )}
          </div>

          {showAddScenario && (
            <div className="mb-3 border border-gray-200 rounded-lg p-4 bg-gray-50 flex flex-col gap-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-gray-500 mb-1">נושא *</label>
                  <select value={newTopicId} onChange={(e) => setNewTopicId(e.target.value)}
                    className="border border-gray-300 rounded px-2 py-1.5 text-sm w-full">
                    <option value="">— בחר נושא —</option>
                    {topics.filter((t) => t.active).map((t) => (
                      <option key={t.id} value={t.id}>{t.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-gray-500 mb-1">מודל סימולציה</label>
                  <select value={newModelId} onChange={(e) => setNewModelId(e.target.value)}
                    className="border border-gray-300 rounded px-2 py-1.5 text-sm w-full">
                    <option value="">— מודל טרם נבחר —</option>
                    {models.filter((m) => m.active).map((m) => (
                      <option key={m.id} value={m.id}>{m.name}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs text-gray-500 mb-1">
                  דרישות שחקנים <span className="text-red-500">*</span>
                </label>
                <textarea value={newScenarioReq} onChange={(e) => setNewScenarioReq(e.target.value)} rows={2}
                  className={`border rounded px-2 py-1.5 text-sm w-full ${
                    newScenarioReq.trim() ? "border-gray-300" : "border-red-300"
                  }`} />
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2 mt-1.5">
                  <label className={`flex items-center gap-1.5 text-xs font-medium ${genderTextClass("MALE")}`}>
                    {genderWord("MALE")} נדרשים לתרחיש
                    <input type="number" inputMode="numeric" onFocus={selectOnFocus} min={0} value={newScenarioMale}
                      onChange={(e) => setNewScenarioMale(e.target.value)}
                      className={`border rounded px-1.5 py-0.5 text-xs w-14 text-center ${genderFieldClass("MALE")}`} />
                  </label>
                  <label className={`flex items-center gap-1.5 text-xs font-medium ${genderTextClass("FEMALE")}`}>
                    {genderWord("FEMALE")} נדרשות לתרחיש
                    <input type="number" inputMode="numeric" onFocus={selectOnFocus} min={0} value={newScenarioFemale}
                      onChange={(e) => setNewScenarioFemale(e.target.value)}
                      className={`border rounded px-1.5 py-0.5 text-xs w-14 text-center ${genderFieldClass("FEMALE")}`} />
                  </label>
                </div>
              </div>
              <div className="flex gap-2">
                <button onClick={addScenario} disabled={!newTopicId || addingScenario}
                  className="px-3 py-1.5 bg-navy text-white text-sm rounded disabled:opacity-50">הוסף</button>
                <button onClick={() => setShowAddScenario(false)}
                  className="px-3 py-1.5 border border-gray-300 text-sm rounded">ביטול</button>
              </div>
            </div>
          )}

          {/* Order-flexibility flag. Hidden below two active scenarios — with one
              scenario the question has no meaning, so it is absent rather than
              disabled. A stale true left behind when scenarios are cancelled is
              harmless: nothing outside this card reads the field. */}
          {(() => {
            const activeScenarios = w.scenarios.filter((s) => !s.cancelled)
            if (activeScenarios.length < 2) return null
            const canEditOrderFlag = canEditScenarios && !w.frozen && !w.cancelled
            return (
              <label className={`flex items-center gap-2 text-sm mb-3 ${
                canEditOrderFlag ? "cursor-pointer" : "cursor-default"
              }`}>
                <input type="checkbox"
                  checked={w.scenarioOrderFlexible}
                  disabled={!canEditOrderFlag}
                  onChange={(e) => saveScenarioOrderFlexible(e.target.checked)}
                  className="w-4 h-4 accent-navy disabled:opacity-50" />
                אפשר לשנות את סדר התרחישים
              </label>
            )
          })()}

          {w.scenarios.length === 0 ? (
            <p className="text-sm text-gray-400">אין תרחישים</p>
          ) : (
            <div className="border border-gray-200 rounded-lg overflow-hidden">
              <table className="w-full text-right max-md:block">
                <thead className="bg-gray-50 text-xs text-gray-500 uppercase max-md:hidden">
                  <tr>
                    <th className="py-2 px-3 font-medium">נושא</th>
                    <th className="py-2 px-3 font-medium">מודל סימולציה</th>
                    <th className="py-2 px-3 font-medium">דרישות שחקנים</th>
                    <th className="py-2 px-3 font-medium text-center">נכתב</th>
                    <th className="py-2 px-3"></th>
                  </tr>
                </thead>
                <tbody className="max-md:block">
                  {w.scenarios.map((s) => (
                    <ScenarioRow
                      key={s.id}
                      s={s}
                      workshopId={id}
                      canEdit={canEditScenarios && !w.frozen && !w.cancelled}
                      canCancel={canCancelScenario}
                      topics={topics}
                      models={models}
                      onUpdate={updateScenario}
                      onCancel={cancelScenario}
                      onReload={load}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Send to casting section */}
        {(isManager || isTech) && !w.cancelled && (w.status !== "NEW") && (() => {
          const scenariosWithReq = w.scenarios.filter((s) => !s.cancelled && s.actorRequirements?.trim())
          const scenariosWithoutModel = w.scenarios.filter((s) => !s.cancelled && !s.modelId)
          // The button used to turn on for דרישות שחקנים *text* alone, which the
          // add-scenario form requires of every scenario — so a workshop needing
          // nobody offered a live שלח לליהוק with nothing in it to cast. The
          // server refuses the same case; this is only what stops it being asked.
          // `needsCasting` comes from live page state (see above), so giving a
          // scenario an actor lights the button without a reload.
          const canSend = needsCasting && scenariosWithReq.length > 0 && scenariosWithoutModel.length === 0
          const wasSent = !!w.castingSentAt

          // Casting state, computed server-side so this section and the readiness
          // checklist above can never disagree. Spec §7.7.
          const c     = w.casting
          const state = castingState({ ...c, blocked: !!w.castingPool?.blocked })

          return (
            <section id="casting" className="border border-gray-200 rounded-xl p-4 md:p-5 bg-white shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-gray-700 uppercase tracking-wide mb-0.5">ליהוק</h2>
                  {wasSent && (
                    <p className="text-xs text-brand-green">
                      נשלח לליהוק ✓ {new Date(w.castingSentAt!).toLocaleDateString("he-IL")}
                    </p>
                  )}
                  {/* No number. Expand הצג שחקנים below for the room-by-room detail,
                      which is the only casting view the Tech can act on. Spec §7.7. */}
                  {/* BLOCKED deliberately outranks COMPLETE: the old casting still
                      fills the old slots, so the count can read full while the pool
                      no longer covers the scenarios — and a green ✓ there tells the
                      one person who can fix it that there is nothing to do. */}
                  {wasSent && (
                    <p className={`text-base font-bold mt-1 ${
                      state === "COMPLETE" ? "text-brand-green"
                        : state === "BLOCKED" ? "text-red-600"
                        : "text-amber-600"
                    }`}>
                      {state === "COMPLETE" ? "✓ " : state === "BLOCKED" ? "⏳! " : "⏳ "}
                      {CASTING_STATE_LABEL[state]}
                    </p>
                  )}
                  {/* One reason, not three. The other two hints send the Tech to
                      fix a scenario, which is the wrong instruction when the
                      workshop simply needs nobody. */}
                  {!needsCasting ? (
                    <p className="text-xs text-gray-400 mt-0.5">אין צורך בליהוק — אף תרחיש אינו דורש שחקנים</p>
                  ) : <>
                    {scenariosWithReq.length === 0 && (
                      <p className="text-xs text-gray-400 mt-0.5">יש להזין דרישות שחקנים לפחות לתרחיש אחד</p>
                    )}
                    {scenariosWithoutModel.length > 0 && (
                      <p className="text-xs text-gray-400 mt-0.5">יש לבחור מודל סימולציה לכל התרחישים הפעילים</p>
                    )}
                  </>}
                </div>
                <button
                  onClick={openCastingOverlay}
                  disabled={!canSend}
                  className={`px-4 py-2 text-sm font-semibold rounded-lg transition-colors ${
                    canSend
                      ? "bg-navy text-white hover:bg-navy/90"
                      : "bg-gray-100 text-gray-400 cursor-not-allowed"
                  }`}
                >
                  {wasSent ? "עדכן ושלח לליהוק" : "שלח לליהוק"}
                </button>
              </div>

              {/* Collapsible actor summary — visible once casting is sent */}
              {wasSent && (() => {
                const activeScenarios = w.scenarios.filter((s) => !s.cancelled)
                const activeRooms     = w.rooms.filter((r) => !r.cancelled)
                const slotMap = new Map<string, string[]>()
                w.castings.forEach((c) => {
                  if (!c.isDirector && c.scenarioId && c.roomId) {
                    const key = `${c.scenarioId}:${c.roomId}`
                    const existing = slotMap.get(key) ?? []
                    slotMap.set(key, [...existing, c.actorName])
                  }
                })
                const dirCasting = w.castings.find((c) => c.isDirector)

                return (
                  <div className="mt-3 border-t border-gray-100 pt-3">
                    <button
                      onClick={() => setCastingOpen((o) => !o)}
                      className="text-xs text-navy hover:underline font-medium">
                      {castingOpen ? "הסתר ▲" : "הצג שחקנים ▼"}
                    </button>

                    {castingOpen && (
                      <div className="mt-2 space-y-1.5 text-xs text-gray-700">
                        {/* Director line */}
                        {w.directorRequested && (
                          <div>
                            <span className="font-semibold text-gray-600">במאי/ת: </span>
                            {dirCasting
                              ? <span>{dirCasting.actorName}</span>
                              : <span className="text-red-500 font-semibold">חסר</span>
                            }
                          </div>
                        )}
                        {/* Scenario lines */}
                        {activeScenarios.map((s, si) => {
                          const expected = s.maleActorsNeeded + s.femaleActorsNeeded
                          const parts = activeRooms.map((r) => {
                            const names = slotMap.get(`${s.id}:${r.id}`) ?? []
                            const missing = expected > 0 && names.length < expected
                            return (
                              <span key={r.id}>
                                <span className="text-gray-400">חדר {r.roomNumber}: </span>
                                {names.length > 0
                                  ? <span>{names.join(", ")}{missing && <span className="text-red-500 font-semibold"> + חסר</span>}</span>
                                  : <span className="text-red-500 font-semibold">חסר</span>
                                }
                              </span>
                            )
                          })
                          return (
                            <div key={s.id} className="flex flex-wrap gap-x-3 gap-y-0.5">
                              <span className="font-semibold text-gray-600 shrink-0">
                                תרחיש {si + 1}{s.name ? ` — ${s.name}` : ""}:
                              </span>
                              {parts.reduce<ReactNode[]>((acc, el, i) => {
                                if (i > 0) acc.push(<span key={`sep-${i}`} className="text-gray-300">|</span>)
                                acc.push(el)
                                return acc
                              }, [] as ReactNode[])}
                            </div>
                          )
                        })}
                      </div>
                    )}
                  </div>
                )
              })()}
            </section>
          )
        })()}

        {/* משוב משתתפים */}
        {(() => {
          const hasScenario = w.scenarios.some((s) => !s.cancelled && s.topicId)
          return (
            <section className="border border-gray-200 rounded-xl p-4 md:p-5 bg-white shadow-sm flex flex-col gap-3">
              <h2 className="text-sm font-semibold text-gray-700 uppercase tracking-wide">משוב משתתפים</h2>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xs text-gray-500">מחרוזת לטופס Google</span>
                  <div className="flex items-center gap-3">
                    {hasScenario && (
                      <button onClick={copyFormString}
                        className={`text-xs px-2 py-1 rounded border transition-colors ${copied ? "bg-green-100 border-green-300 text-green-700" : "border-gray-300 text-gray-600 hover:bg-gray-50"}`}>
                        {copied ? "הועתק ✓" : "העתק"}
                      </button>
                    )}
                    <a href={FEEDBACK_FORM_URL} target="_blank" rel="noopener noreferrer"
                      className="text-xs text-navy hover:underline">
                      לינק למשוב
                    </a>
                  </div>
                </div>
                {hasScenario ? (
                  <div className="bg-gray-50 border border-gray-200 rounded px-3 py-2 text-sm text-gray-700 font-mono select-all break-words">
                    {buildFormString()}
                  </div>
                ) : (
                  <p className="text-sm text-gray-400 italic">המחרוזת תיווצר לאחר הזנת תרחיש עם נושא</p>
                )}
              </div>

              <div className="flex items-center gap-3">
                {(isManager || isTech) ? (
                  <span title={!hasScenario ? "יש להזין תרחיש עם נושא תחילה" : undefined} className="inline-block">
                    <input type="checkbox" id="fbForm" checked={w.feedbackFormAdded}
                      disabled={!hasScenario}
                      onChange={toggleFeedbackForm}
                      className={`w-4 h-4 accent-navy ${hasScenario ? "cursor-pointer" : "opacity-40 cursor-not-allowed"}`} />
                  </span>
                ) : (
                  <input type="checkbox" checked={w.feedbackFormAdded} readOnly
                    className="w-4 h-4 accent-navy" />
                )}
                <label htmlFor="fbForm" className={`text-sm ${hasScenario ? "cursor-pointer" : "text-gray-400"}`}>
                  משוב משתתפים נוסף לטופס
                </label>
              </div>
            </section>
          )
        })()}

        {/* Notes */}
        <section className="border border-gray-200 rounded-xl p-4 md:p-5 bg-white shadow-sm">
          <div className="flex items-center justify-between mb-2">
            <h2 className="text-sm font-semibold text-gray-700 uppercase tracking-wide">הערות</h2>
            {canEdit && notesEdit === null && (
              <button onClick={() => setNotesEdit(w.notes ?? "")}
                className="text-xs text-navy hover:underline">עריכה</button>
            )}
          </div>
          {notesEdit !== null ? (
            <div className="flex flex-col gap-2">
              <textarea value={notesEdit} onChange={(e) => setNotesEdit(e.target.value)} rows={3}
                className="border border-gray-300 rounded px-3 py-2 text-sm w-full" />
              <div className="flex gap-2">
                <button onClick={saveNotes} disabled={notesSaving}
                  className="px-3 py-1.5 bg-navy text-white text-sm rounded disabled:opacity-50">שמור</button>
                <button onClick={() => setNotesEdit(null)}
                  className="px-3 py-1.5 border border-gray-300 text-sm rounded">ביטול</button>
              </div>
            </div>
          ) : (
            <p className="text-sm text-gray-600 whitespace-pre-wrap">
              {w.notes ?? <span className="text-gray-300">אין הערות</span>}
            </p>
          )}
        </section>

        {/* Feedback shortcut */}
        <div className="flex items-center gap-3 flex-wrap">
          {(w.status === "CLOSING" || w.status === "CLOSED") ? (
            <Link href={`/feedback?workshopId=${id}`}
              className="px-5 py-2.5 bg-brand-green text-white text-sm font-medium rounded-lg hover:bg-brand-green/90 transition-colors">
              הזנת פידבק לסדנה זו
            </Link>
          ) : (
            <span
              title="הזנת פידבק זמינה החל מבתהליך סגירה"
              className="px-5 py-2.5 bg-gray-200 text-gray-400 text-sm font-medium rounded-lg cursor-not-allowed select-none">
              הזנת פידבק לסדנה זו
            </span>
          )}
          {w.feedbackExpected > 0 && (
            <span className={`text-sm font-medium ${
              w.feedbackEntered === w.feedbackExpected
                ? "text-brand-green"
                : "text-gray-500"
            }`}>
              {w.feedbackEntered === w.feedbackExpected
                ? `✓ פידבק: ${w.feedbackEntered}/${w.feedbackExpected} שחקנים`
                : `פידבק: ${w.feedbackEntered}/${w.feedbackExpected} שחקנים`}
            </span>
          )}
        </div>

      </div>

      {/* Re-send prompt — fires once per visit, right after a change that
          invalidates the Caster's grid. §7.2.1. */}
      {showResendAsk && w && !showCastingOverlay && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div className="bg-white rounded-xl shadow-2xl max-w-sm w-full mx-4 p-5 sm:p-6" dir="rtl">
            <p className="text-base font-bold text-gray-900 mb-1">בוצע שינוי בהגדרות</p>
            <p className="text-sm text-gray-600 mb-5">
              כעת נדרשים שחקנים שטרם אושרו, והמלהקת לא תוכל להשלים את השיבוץ.
              האם לעדכן את המספרים ולשלוח מחדש לליהוק?
            </p>
            <div className="flex gap-2 justify-end">
              <button
                onClick={() => setShowResendAsk(false)}
                className="px-4 py-2 text-sm font-semibold text-gray-600 rounded-lg hover:bg-gray-100">
                לא עכשיו
              </button>
              <button
                onClick={() => { setShowResendAsk(false); openCastingOverlay() }}
                className="px-4 py-2 bg-navy text-white text-sm font-semibold rounded-lg hover:bg-navy/90">
                כן, פתח טופס שליחה
              </button>
            </div>
          </div>
        </div>
      )}

      {/* משימות נוספות overlay — §4.3.1. Kept off the workshop page proper and
          behind this one click: every box here blocks מוכן, but inline they
          buried the five conditions that the whole page is organised around. */}
      {showMinorOverlay && w && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div className="bg-white rounded-xl shadow-2xl max-w-md w-full mx-4 flex flex-col max-h-[90vh]" dir="rtl">

            {/* Header */}
            <div className="px-4 sm:px-6 pt-5 sm:pt-6 pb-4 border-b border-gray-100 shrink-0">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-gray-900">משימות נוספות</h2>
                  <p className="text-xs text-gray-400 mt-0.5">{w.groupName} — {fmtDate(w.date)}</p>
                </div>
                <span className={`px-2 py-0.5 rounded text-xs font-bold shrink-0 ${
                  minorProgress.unmet.length === 0
                    ? "bg-green-100 text-brand-green"
                    : minorTone === "urgent" ? "bg-red-100 text-red-700"
                    : minorTone === "warn"   ? "bg-amber-100 text-amber-800"
                    : "bg-gray-100 text-gray-600"
                }`}>
                  <span className="font-mono" dir="ltr">{minorProgress.done}/{minorProgress.total}</span>
                </span>
              </div>
              <p className="text-xs text-gray-500 mt-2">
                כל המשימות נדרשות למעבר ל״מוכן״
              </p>
            </div>

            {/* Tasks — numbered, in the order they are worked through */}
            <div className="px-4 sm:px-6 py-4 overflow-y-auto flex flex-col gap-1">
              {minorTasks.map((t, i) => {
                const done   = w[t.key]
                const saving = savingMinor === t.key
                return (
                  <label key={t.key}
                    className={`flex items-center gap-3 px-2 py-2 rounded-lg transition-colors ${
                      canEditMinorTasks ? "cursor-pointer hover:bg-gray-50" : "cursor-default"
                    } ${saving ? "opacity-50" : ""}`}>
                    <span className="text-xs text-gray-300 font-mono w-3 shrink-0" dir="ltr">{i + 1}</span>
                    <input
                      type="checkbox"
                      checked={done}
                      disabled={!canEditMinorTasks || saving}
                      onChange={(e) => toggleMinorTask(t.key, e.target.checked)}
                      className="w-4 h-4 accent-brand-green shrink-0 disabled:opacity-60"
                    />
                    <span className={`text-sm ${done ? "text-gray-700" : "text-gray-500"}`}>
                      {t.label}
                    </span>
                  </label>
                )
              })}
              {/* The EXTERNAL-only task is simply absent for a workshop at the
                  centre or on Zoom — no explanatory line. A task that does not
                  apply is not news, and the x/y already counts only what this
                  workshop owes. */}
              {!canEditMinorTasks && (
                <p className="text-xs text-amber-600 mt-2">
                  {w.cancelled ? "הסדנה מבוטלת — לצפייה בלבד"
                    : w.frozen ? "הסדנה אינה פעילה — לצפייה בלבד"
                    : "אין לך הרשאה לעדכן משימות אלו"}
                </p>
              )}
              {actionError && <p className="text-xs text-red-600 mt-2">{actionError}</p>}
            </div>

            {/* Footer */}
            <div className="px-4 sm:px-6 py-4 border-t border-gray-100 shrink-0 flex items-center justify-between gap-3">
              {minorProgress.unmet.length === 0 ? (
                <span className="text-xs text-brand-green font-medium">✓ כל המשימות הושלמו</span>
              ) : (
                <span className="text-xs text-gray-500">
                  נותרו <span className="font-mono" dir="ltr">{minorProgress.unmet.length}</span> משימות
                </span>
              )}
              <button
                onClick={() => setShowMinorOverlay(false)}
                className="px-4 py-1.5 text-sm rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50 transition-colors">
                סגור
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Send to casting overlay */}
      {showCastingOverlay && w && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div className="bg-white rounded-xl shadow-2xl max-w-lg w-full mx-4 flex flex-col max-h-[90vh]" dir="rtl">

            {/* Header */}
            <div className="px-4 sm:px-6 pt-5 sm:pt-6 pb-4 border-b border-gray-100 shrink-0">
              <h2 className="text-base font-bold text-gray-900 mb-3">שליחה לליהוק</h2>
              <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
                <span className="text-gray-500">מספר חדרים: <strong className="text-gray-800">{w.rooms.filter((r) => !r.cancelled).length}</strong></span>
                <span className="text-gray-500">מספר תרחישים: <strong className="text-gray-800">{w.scenarios.filter((s) => !s.cancelled).length}</strong></span>
              </div>
            </div>

            {/* Scrollable body */}
            <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 flex flex-col gap-5">

              {/* אימון שחקנים (§3.5.1, §7.2) — first, because the actors need it
                  before they commit, and this is the moment it leaves the Tech's hands. */}
              <div className="border-2 border-sky-300 bg-sky-50 rounded-lg p-4 flex flex-col gap-3">
                <p className="text-sm font-bold text-sky-900">
                  🎭 אימון שחקנים:{" "}
                  <span className={castingTraining.offset === null ? "font-normal text-gray-500" : ""}>
                    {formatTraining(actorTraining({ ...w, trainingOffsetMinutes: castingTraining.offset, trainingOnZoom: castingTraining.onZoom }))}
                  </span>
                </p>
                <TrainingEditor workshop={w} draft={castingTraining} onChange={setCastingTraining} />
              </div>

              {/* Scenario breakdown */}
              <div className="flex flex-col gap-3">
                {w.scenarios.filter((s) => !s.cancelled).map((s, i) => (
                  <div key={s.id} className="border border-gray-200 rounded-lg p-4">
                    {/* Scenario label */}
                    <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">
                      תרחיש {i + 1}{s.name ? ` — ${s.name}` : ""} · {s.topicName}
                      {s.modelName ? ` · מודל: ${s.modelName}` : ""}
                    </p>
                    {/* Actor counts — prominent */}
                    <div className="flex gap-6 mb-2">
                      <div className={`flex items-baseline gap-1.5 ${genderTextClass("MALE")}`}>
                        <span className="text-2xl font-bold">{s.maleActorsNeeded}</span>
                        <span className="text-sm font-medium">{genderWord("MALE", s.maleActorsNeeded)}</span>
                      </div>
                      <div className={`flex items-baseline gap-1.5 ${genderTextClass("FEMALE")}`}>
                        <span className="text-2xl font-bold">{s.femaleActorsNeeded}</span>
                        <span className="text-sm font-medium">{genderWord("FEMALE", s.femaleActorsNeeded)}</span>
                      </div>
                    </div>
                    {/* Freetext below counts */}
                    {s.actorRequirements && (
                      <p className="text-sm text-gray-600 whitespace-pre-wrap">{s.actorRequirements}</p>
                    )}
                  </div>
                ))}
              </div>

              {/* Director requested */}
              {w.directorRequested && (
                <div className="flex flex-wrap items-center gap-x-2 bg-amber-50 border border-amber-200 rounded-lg px-4 py-2 text-sm text-amber-800">
                  <span className="font-semibold whitespace-nowrap">⚠️ נדרש/ת במאי/ת</span>
                  {w.directorNotes && <span className="text-amber-700">— {w.directorNotes}</span>}
                </div>
              )}

              {/* Workshop-level totals */}
              <div>
                <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-3">סה"כ שחקנים ושחקניות שיגיעו פיזית ביום הסדנה:</p>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className={`block text-sm font-semibold mb-1 ${genderTextClass("MALE")}`}>
                      {genderWord("MALE")} <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="number" inputMode="numeric" onFocus={selectOnFocus} min={0} value={castingMale}
                      onChange={(e) => setCastingMale(e.target.value)}
                      className={`border rounded px-3 py-2 text-sm w-full ${genderFieldClass("MALE")}`}
                      placeholder="0"
                    />
                  </div>
                  <div>
                    <label className={`block text-sm font-semibold mb-1 ${genderTextClass("FEMALE")}`}>
                      {genderWord("FEMALE")} <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="number" inputMode="numeric" onFocus={selectOnFocus} min={0} value={castingFemale}
                      onChange={(e) => setCastingFemale(e.target.value)}
                      className={`border rounded px-3 py-2 text-sm w-full ${genderFieldClass("FEMALE")}`}
                      placeholder="0"
                    />
                  </div>
                </div>
              </div>

              {/* Notes */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">הערות למלהקת (אופציונלי)</label>
                <textarea
                  value={castingOverlayNotes}
                  onChange={(e) => setCastingOverlayNotes(e.target.value)}
                  rows={2}
                  className="border border-gray-300 rounded px-3 py-2 text-sm w-full"
                />
              </div>

            </div>

            {/* Footer actions */}
            <div className="px-4 sm:px-6 py-4 border-t border-gray-100 flex flex-col gap-3 items-end shrink-0">

            {castingError && (
              <p className="text-xs text-red-600 font-medium w-full text-right">{castingError}</p>
            )}

            {/* Actions */}
            <div className="flex gap-3 justify-end">
              <button
                onClick={() => setShowCastingOverlay(false)}
                className="px-4 py-2 border border-gray-300 text-sm rounded-lg hover:bg-gray-50"
              >
                ביטול
              </button>
              <button
                onClick={confirmSendToCasting}
                disabled={(Number(castingMale) <= 0 && Number(castingFemale) <= 0) || castingSending}
                className="px-4 py-2 bg-navy text-white text-sm font-semibold rounded-lg hover:bg-navy/90 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {castingSending ? "שולח..." : "אשר ושלח לליהוק"}
              </button>
            </div>
          </div>
        </div>
        </div>
      )}
    </div>
  )
}
