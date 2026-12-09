"use client"

import { useMemo, useState } from "react"
import {
  defaultPeriodIndex, effectiveRange, periodLabel, recentPeriods, todayInIsrael,
  monthPeriod, PAY_CYCLE_START_DAY, type Period,
} from "@/lib/actor-activity"
import { monthName } from "@/lib/months"

type Mode = "cycle" | "month" | "custom"

const MODES: { id: Mode; label: string }[] = [
  { id: "cycle",  label: "מחזור תשלום" },
  { id: "month",  label: "חודש קלנדרי" },
  { id: "custom", label: "טווח תאריכים" },
]

function monthLabel(p: Period) {
  const [y, m] = p.from.split("-").map(Number)
  return `${monthName(m)} ${y}`
}

/** A cycle is named by the month it ends in — the month it is paid for. */
function cycleLabel(p: Period) {
  return `${monthLabel(monthPeriod(Number(p.to.slice(0, 4)), Number(p.to.slice(5, 7))))} · ${periodLabel(p)}`
}

/**
 * פעילות שחקנים — export who worked which workshops, for the actors' payments.
 * Opened from /lihukim (Manager, Caster). §14 F-05.
 */
export default function ActorActivityExportDialog({ onClose }: { onClose: () => void }) {
  const today   = useMemo(() => todayInIsrael(), [])
  const cycles  = useMemo(() => recentPeriods("cycle", today), [today])
  const months  = useMemo(() => recentPeriods("month", today), [today])

  const [mode, setMode]         = useState<Mode>("cycle")
  const [cycleIdx, setCycleIdx] = useState(() => defaultPeriodIndex(cycles, today))
  const [monthIdx, setMonthIdx] = useState(() => defaultPeriodIndex(months, today))
  const [from, setFrom]         = useState(() => cycles[defaultPeriodIndex(cycles, today)].from)
  const [to, setTo]             = useState(() => cycles[defaultPeriodIndex(cycles, today)].to)
  const [busy, setBusy]         = useState(false)
  const [error, setError]       = useState("")

  const period: Period | null =
    mode === "cycle" ? cycles[cycleIdx]
    : mode === "month" ? months[monthIdx]
    : from && to ? { from, to } : null

  const invalid  = !period || period.from > period.to
  const range    = period && !invalid ? effectiveRange(period, today) : null
  const cutShort = !!range && !!period && range.to !== period.to

  async function download() {
    if (!range) return
    setBusy(true); setError("")
    try {
      const res = await fetch(`/api/lihukim/export?from=${range.from}&to=${range.to}`, { cache: "no-store" })
      if (!res.ok) {
        const body = await res.json().catch(() => null)
        setError(body?.error ?? "הייצוא נכשל")
        return
      }
      const blob = await res.blob()
      const url  = URL.createObjectURL(blob)
      const a    = document.createElement("a")
      a.href     = url
      a.download = `פעילות שחקנים ${periodLabel(range)}.xlsx`
      document.body.appendChild(a)
      a.click()
      a.remove()
      URL.revokeObjectURL(url)
      onClose()
    } catch {
      setError("הייצוא נכשל")
    } finally {
      setBusy(false)
    }
  }

  const selectCls = "w-full border border-gray-300 rounded px-3 py-2 text-sm bg-white"

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" dir="rtl">
      <div className="absolute inset-0 bg-black/30" onClick={onClose} />
      <div className="relative w-full max-w-md bg-white rounded-lg shadow-xl">
        <div className="px-6 pt-5 pb-3 border-b border-gray-100 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-gray-900">ייצוא פעילות שחקנים</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-700 text-xl leading-none">&times;</button>
        </div>

        <div className="px-6 py-5 space-y-4">
          <p className="text-xs text-gray-500">
            קובץ אקסל עם שני גיליונות: סדנאות ומי שיחק בהן, ולכל שחק/נית — מספר הסדנאות ורשימתן.
            רק סדנאות שכבר התקיימו ולא בוטלו.
          </p>

          <div className="flex gap-1.5">
            {MODES.map((m) => (
              <button key={m.id} type="button" onClick={() => setMode(m.id)}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                  mode === m.id
                    ? "bg-navy text-white border-navy"
                    : "bg-white text-gray-600 border-gray-300 hover:border-gray-400"
                }`}>
                {m.label}
              </button>
            ))}
          </div>

          {mode === "cycle" && (
            <label className="block text-sm text-gray-700">
              <span className="block mb-1">מחזור ({PAY_CYCLE_START_DAY} עד {PAY_CYCLE_START_DAY - 1} בחודש)</span>
              <select value={cycleIdx} onChange={(e) => setCycleIdx(Number(e.target.value))} className={selectCls}>
                {cycles.map((p, i) => <option key={p.from} value={i}>{cycleLabel(p)}</option>)}
              </select>
            </label>
          )}

          {mode === "month" && (
            <label className="block text-sm text-gray-700">
              <span className="block mb-1">חודש</span>
              <select value={monthIdx} onChange={(e) => setMonthIdx(Number(e.target.value))} className={selectCls}>
                {months.map((p, i) => <option key={p.from} value={i}>{monthLabel(p)}</option>)}
              </select>
            </label>
          )}

          {mode === "custom" && (
            <div className="grid grid-cols-2 gap-3">
              <label className="block text-sm text-gray-700">
                <span className="block mb-1">מתאריך</span>
                <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} dir="ltr" className={selectCls} />
              </label>
              <label className="block text-sm text-gray-700">
                <span className="block mb-1">עד תאריך (כולל)</span>
                <input type="date" value={to} onChange={(e) => setTo(e.target.value)} dir="ltr" className={selectCls} />
              </label>
            </div>
          )}

          {invalid && mode === "custom" && from && to && (
            <p className="text-xs text-red-600">תאריך ההתחלה אחרי תאריך הסיום</p>
          )}
          {!invalid && !range && (
            <p className="text-xs text-amber-700">הטווח כולו בעתיד — אין עדיין סדנאות שהתקיימו.</p>
          )}
          {range && (
            <p className="text-xs text-gray-500">
              ייוצא: <span className="font-medium text-gray-800" dir="ltr">{periodLabel(range)}</span>
              {cutShort && <span className="text-amber-700"> — עד היום, התקופה עוד לא הסתיימה</span>}
            </p>
          )}
          {error && <p className="text-xs text-red-600">{error}</p>}
        </div>

        <div className="px-6 pb-5 flex justify-start gap-2">
          <button onClick={download} disabled={!range || busy}
            className="px-4 py-2 text-sm font-semibold rounded bg-navy text-white hover:opacity-90 disabled:opacity-40">
            {busy ? "מייצא..." : "הורדת קובץ"}
          </button>
          <button onClick={onClose} className="px-4 py-2 text-sm rounded border border-gray-300 text-gray-700 hover:bg-gray-50">
            ביטול
          </button>
        </div>
      </div>
    </div>
  )
}
