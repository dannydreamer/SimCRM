"use client"

import { useEffect, useState, Suspense } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import Link from "next/link"
import { useUser } from "@/app/(app)/user-context"
import { PEDAGOGI_LABELS, TAKZIVI_LABELS } from "@/lib/shiyuch"
import { NewOrgModal, type CreatedOrg } from "@/components/NewOrgModal"
import { OrgCombobox } from "@/components/OrgCombobox"
import { CAN_CREATE_WORKSHOP, hasAny } from "@/lib/roles"

interface OrgOption {
  id:              string
  name:            string
  city:            string
  shiyuchPedagogi: string
  shiyuchTakzivi:  string
}

interface PersonOption {
  id:   string
  name: string
}

function makeTimes(fromH: number, fromM: number, toH: number, toM: number): string[] {
  const times: string[] = []
  let h = fromH, m = fromM
  while (h * 60 + m <= toH * 60 + toM) {
    times.push(`${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`)
    m += 15
    if (m >= 60) { h++; m -= 60 }
  }
  return times
}
const START_TIMES = makeTimes(6, 0,  22, 0)
const ALL_END_TIMES = makeTimes(6, 15, 22, 0)

function addMinutes(t: string, mins: number): string {
  const [h, m] = t.split(":").map(Number)
  const total = Math.min(h * 60 + m + mins, 22 * 60)
  const rh = Math.floor(total / 60), rm = total % 60
  return `${String(rh).padStart(2, "0")}:${String(rm).padStart(2, "0")}`
}

function NewWorkshopForm() {
  const user      = useUser()
  const router    = useRouter()
  const params    = useSearchParams()
  const canCreate = hasAny(user.roles, CAN_CREATE_WORKSHOP)

  const [orgs, setOrgs]               = useState<OrgOption[]>([])
  const [facilitators, setFacilitators] = useState<PersonOption[]>([])
  const [loadingOptions, setLoadingOptions] = useState(true)
  const [existingGroups, setExistingGroups] = useState<{ id: string; name: string }[]>([])

  const [orgId,             setOrgId]             = useState(params.get("orgId") ?? "")
  const [groupName,         setGroupName]         = useState("")
  const [date,              setDate]              = useState("")
  const [startTime,         setStartTime]         = useState("")
  const [endTime,           setEndTime]           = useState("")

  function handleStartTime(t: string) {
    setStartTime(t)
    if (t) {
      const auto = addMinutes(t, 180)
      setEndTime(auto > "22:00" ? "22:00" : auto)
    }
  }
  const [numRooms,          setNumRooms]          = useState("1")
  const [locationType,      setLocationType]      = useState<"CENTER" | "EXTERNAL" | "ZOOM">("CENTER")
  const [locationName,      setLocationName]      = useState("")
  const [authorId,          setAuthorId]          = useState("")
  const [directorRequested, setDirectorRequested] = useState(false)
  const [tentative,         setTentative]         = useState(false)
  const [notes,             setNotes]             = useState("")
  const [saving,            setSaving]            = useState(false)
  const [error,             setError]             = useState("")
  const [existingId,        setExistingId]        = useState<string | null>(null)
  const [showOrgModal,      setShowOrgModal]      = useState(false)

  function handleOrgCreated(org: CreatedOrg) {
    setOrgs((prev) => [...prev, org])
    setOrgId(org.id)
    setShowOrgModal(false)
  }

  useEffect(() => {
    // /api/facilitators, not /api/users — the latter is Manager-only, and a
    // Senior Tech opening this form would get a 403 body where an array was
    // expected. It already returns exactly the active facilitators, by name.
    Promise.all([
      fetch("/api/irgunnim").then((r) => r.json()),
      fetch("/api/facilitators").then((r) => r.json()),
    ]).then(([orgsData, facilitatorsData]) => {
      setOrgs(orgsData)
      setFacilitators(facilitatorsData as PersonOption[])
      setLoadingOptions(false)
    })
  }, [])

  useEffect(() => {
    if (!orgId) { setExistingGroups([]); setGroupName(""); return }
    fetch(`/api/irgunnim/${orgId}/groups`)
      .then((r) => r.json())
      .then(setExistingGroups)
    setGroupName("")
  }, [orgId])

  if (!canCreate) {
    return (
      <div className="p-8">
        <p className="text-sm text-red-500">אין הרשאה לדף זה.</p>
      </div>
    )
  }

  const selectedOrg   = orgs.find((o) => o.id === orgId)
  const matchedGroup  = existingGroups.find(
    (g) => g.name.trim().toLowerCase() === groupName.trim().toLowerCase()
  )
  const canSubmit = orgId && groupName.trim() && date && startTime && endTime && numRooms

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError("")
    setExistingId(null)
    setSaving(true)
    // A failed request must say so and give the button back. Before, a network
    // error or a non-JSON error page threw here and left the form on "שומר..."
    // for good — while the workshop may already have been saved.
    let res: Response, data: { id?: string; error?: string; existingId?: string }
    try {
      res  = await fetch("/api/sadnaot", {
        method:  "POST",
        headers: { "Content-Type": "application/json" },
        body:    JSON.stringify({
          organizationId:   orgId,
          groupId:          matchedGroup?.id ?? null,
          groupName:        matchedGroup ? undefined : groupName.trim(),
          date,
          startTime,
          endTime,
          numRooms:         parseInt(numRooms),
          locationType,
          locationName:     (locationType === "EXTERNAL" || locationType === "ZOOM") ? locationName.trim() || null : null,
          authorId:         authorId || null,
          directorRequested,
          tentative,
          notes:            notes.trim() || null,
        }),
      })
      data = await res.json()
    } catch {
      setError("השמירה לא הושלמה. לפני שמנסים שוב, כדאי לבדוק ברשימת הסדנאות שהסדנה לא נשמרה בכל זאת.")
      setSaving(false)
      return
    }
    if (!res.ok) {
      setError(data.error ?? "שגיאה בשמירה")
      setExistingId(data.existingId ?? null)
      setSaving(false)
      return
    }
    // Straight to the new workshop (§8.3) — the unmistakable confirmation.
    // Landing on the full list left a far-off date buried among the rest.
    router.push(`/sadnaot/${data.id}`)
  }

  const inputCls = "w-full border border-gray-300 rounded px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-navy/30"

  return (
    <div className="flex flex-col h-full overflow-auto">
      <div className="px-8 pt-5 pb-2 text-sm text-gray-400 shrink-0">
        <Link href="/sadnaot" className="hover:text-gray-700">סדנאות</Link>
        {" / "}
        <span className="text-gray-700">סדנה חדשה</span>
      </div>

      <div className="px-8 pb-8 max-w-2xl">
        <h1 className="text-2xl font-bold text-gray-900 mb-1">סדנה חדשה</h1>
        <p className="text-sm text-gray-400 mb-6">שדות חובה: ארגון, קבוצה, תאריך, שעות, מספר חדרים</p>

        <form onSubmit={handleSubmit} className="space-y-5">

          {/* Organization */}
          <div>
            <label className="block text-sm text-gray-700 mb-1">ארגון *</label>
            <div className="flex items-center gap-2">
              <OrgCombobox
                orgs={orgs}
                value={orgId}
                onChange={setOrgId}
                loading={loadingOptions}
              />
              <button
                type="button"
                onClick={() => setShowOrgModal(true)}
                className="text-sm text-navy hover:underline whitespace-nowrap"
              >
                ארגון חדש?
              </button>
            </div>
            {selectedOrg && (
              <p className="mt-1.5 text-xs text-gray-400">
                {PEDAGOGI_LABELS[selectedOrg.shiyuchPedagogi] ?? selectedOrg.shiyuchPedagogi}
                {" · "}
                {TAKZIVI_LABELS[selectedOrg.shiyuchTakzivi] ?? selectedOrg.shiyuchTakzivi}
              </p>
            )}
          </div>

          {/* Participant group */}
          <div>
            <label className="block text-sm text-gray-700 mb-1">קבוצה *</label>
            <input
              type="text"
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
              list="group-options"
              className={inputCls}
              placeholder={orgId ? "בחר/י קבוצה קיימת או הקלד/י שם חדש" : "בחר/י ארגון תחילה"}
              disabled={!orgId}
              required
              autoComplete="off"
            />
            <datalist id="group-options">
              {existingGroups.map((g) => <option key={g.id} value={g.name} />)}
            </datalist>
            {groupName.trim() && (
              <p className="mt-1 text-xs text-gray-400">
                {matchedGroup ? "✓ קבוצה קיימת" : "+ קבוצה חדשה תיווצר"}
              </p>
            )}
          </div>

          {/* Date + Times */}
          <div className="grid grid-cols-3 gap-4">
            <div>
              <label className="block text-sm text-gray-700 mb-1">תאריך *</label>
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={inputCls} required dir="ltr" />
            </div>
            <div>
              <label className="block text-sm text-gray-700 mb-1">שעת התחלה *</label>
              <select value={startTime} onChange={(e) => handleStartTime(e.target.value)} className={inputCls} required dir="ltr">
                <option value="">--:--</option>
                {START_TIMES.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-sm text-gray-700 mb-1">שעת סיום *</label>
              <select value={endTime} onChange={(e) => setEndTime(e.target.value)} className={inputCls} required dir="ltr">
                <option value="">--:--</option>
                {ALL_END_TIMES.filter((t) => !startTime || t > startTime).map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>
          </div>

          {/* Estimated rooms */}
          <div>
            <label className="block text-sm text-gray-700 mb-1">מספר חדרים משוער *</label>
            <div className="flex items-center gap-2 w-fit">
              <button type="button"
                onClick={() => setNumRooms((v) => String(Math.max(1, Number(v) - 1)))}
                className="w-8 h-8 rounded border border-gray-300 text-lg font-medium text-gray-600 hover:bg-gray-100 flex items-center justify-center">−</button>
              <span className="w-8 text-center text-base font-semibold text-gray-900 tabular-nums">{numRooms}</span>
              <button type="button"
                onClick={() => setNumRooms((v) => String(Math.min(10, Number(v) + 1)))}
                className="w-8 h-8 rounded border border-gray-300 text-lg font-medium text-gray-600 hover:bg-gray-100 flex items-center justify-center">+</button>
            </div>
          </div>

          {/* Location */}
          <div>
            <label className="block text-sm text-gray-700 mb-2">מיקום *</label>
            <div className="flex gap-6 mb-2">
              {(["CENTER", "EXTERNAL", "ZOOM"] as const).map((t) => (
                <label key={t} className="flex items-center gap-2 cursor-pointer">
                  <input type="radio" name="locationType" value={t} checked={locationType === t} onChange={() => { setLocationType(t); setLocationName("") }} className="accent-navy" />
                  <span className="text-sm text-gray-700">{t === "CENTER" ? "מרכז" : t === "EXTERNAL" ? "חיצוני" : "זום"}</span>
                </label>
              ))}
            </div>
            {locationType === "EXTERNAL" && (
              <input type="text" value={locationName} onChange={(e) => setLocationName(e.target.value)} className={inputCls} placeholder="כתובת / שם המקום" />
            )}
            {locationType === "ZOOM" && (
              <input type="text" value={locationName} onChange={(e) => setLocationName(e.target.value)} className={inputCls} placeholder="קישור לפגישה (אופציונלי)" />
            )}
          </div>

          {/* Author */}
          <div>
            <label className="block text-sm text-gray-700 mb-1">כותב/ת תרחיש</label>
            <select value={authorId} onChange={(e) => setAuthorId(e.target.value)} className={inputCls} disabled={loadingOptions}>
              <option value="">ללא שיוך</option>
              {facilitators.map((f) => (
                <option key={f.id} value={f.id}>{f.name}</option>
              ))}
            </select>
          </div>

          {/* Toggles */}
          <div className="flex flex-col gap-3">
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={tentative} onChange={(e) => setTentative(e.target.checked)} className="accent-navy" />
              <span className="text-sm text-gray-700">סדנה אפשרית (טנטטיבית) — לא אושרה עדיין</span>
            </label>
            {tentative && (
              <p className="-mt-1 mr-6 text-xs text-purple-700">
                אין עדיין תאריך? יש לרשום את התאריך שעד אליו צריך להחליט. שבועיים לפניו תופיע תזכורת לאשר או לבטל.
              </p>
            )}
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={directorRequested} onChange={(e) => setDirectorRequested(e.target.checked)} className="accent-navy" />
              <span className="text-sm text-gray-700">נדרש/ת במאי/ת</span>
            </label>
          </div>

          {/* Notes */}
          <div>
            <label className="block text-sm text-gray-700 mb-1">הערות</label>
            <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} className="w-full border border-gray-300 rounded px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-navy/30 resize-none" />
          </div>

          {error && (
            <p className="text-sm text-red-600">
              {error}
              {existingId && (
                <>
                  {" · "}
                  <Link href={`/sadnaot/${existingId}`} className="underline hover:text-red-800">לסדנה הקיימת</Link>
                </>
              )}
            </p>
          )}

          <div className="flex items-center gap-4 pt-2">
            <button type="submit" disabled={saving || !canSubmit} className="px-5 py-2 bg-navy text-white text-sm font-medium rounded hover:bg-navy-dark disabled:opacity-40 transition-colors">
              {saving ? "שומר..." : "יצירת סדנה"}
            </button>
            <Link href="/sadnaot" className="text-sm text-gray-500 hover:text-gray-800">ביטול</Link>
          </div>
        </form>
      </div>

      {showOrgModal && (
        <NewOrgModal onCreated={handleOrgCreated} onClose={() => setShowOrgModal(false)} />
      )}
    </div>
  )
}

export default function NewWorkshopPage() {
  return (
    <Suspense>
      <NewWorkshopForm />
    </Suspense>
  )
}