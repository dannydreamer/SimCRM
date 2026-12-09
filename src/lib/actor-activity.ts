// פעילות שחקנים — the actor-activity export behind the payments (§14 F-05).
//
// Pure functions only, client-safe: the dialog on /lihukim imports the period
// helpers, the export route imports the sheet builders, and
// scripts/check-actor-activity-logic.ts checks both without a database.
//
// Every date here is a plain "YYYY-MM-DD" string. Workshop.date is stored at UTC
// midnight of the day entered (§8.12), so comparing date strings is exact and no
// timezone arithmetic ever touches a calendar day.

// ─── Periods ─────────────────────────────────────────────────────────────────

/** Actors are paid per cycle from the 18th of one month to the 17th of the next. */
export const PAY_CYCLE_START_DAY = 18

export interface Period {
  from: string  // inclusive
  to:   string  // inclusive
}

const pad = (n: number) => String(n).padStart(2, "0")

/** YYYY-MM-DD from a UTC year, 1-based month and day. Month overflow rolls the year. */
function ymd(year: number, month: number, day: number): string {
  const d = new Date(Date.UTC(year, month - 1, day))
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`
}

export function isYmd(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false
  const [y, m, d] = s.split("-").map(Number)
  return ymd(y, m, d) === s  // rejects 2026-02-30
}

export function addDays(s: string, days: number): string {
  const [y, m, d] = s.split("-").map(Number)
  return ymd(y, m, d + days)
}

/** Today's date in Israel — what "the workshop has already happened" is measured against. */
export function todayInIsrael(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jerusalem", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(now)
}

/** The calendar month `month` (1-based) of `year`. */
export function monthPeriod(year: number, month: number): Period {
  return { from: ymd(year, month, 1), to: ymd(year, month + 1, 0) }
}

/** The pay cycle that ENDS on the 17th of `month` — 18.11 → 17.12 for December. */
export function payCyclePeriod(year: number, month: number): Period {
  return {
    from: ymd(year, month - 1, PAY_CYCLE_START_DAY),
    to:   ymd(year, month, PAY_CYCLE_START_DAY - 1),
  }
}

/**
 * The choices offered in the dialog, newest first: the period running today,
 * then the eleven before it. A cycle is named by the month it ends in.
 */
export function recentPeriods(kind: "month" | "cycle", today: string, count = 12): Period[] {
  const [y, month, d] = today.split("-").map(Number)
  // From the 18th on, today already belongs to the cycle ending next month.
  const m = kind === "cycle" && d >= PAY_CYCLE_START_DAY ? month + 1 : month
  const out: Period[] = []
  for (let i = 0; i < count; i++) {
    const mm = m - i
    const yy = y + Math.floor((mm - 1) / 12)
    const mo = ((mm - 1) % 12 + 12) % 12 + 1
    out.push(kind === "month" ? monthPeriod(yy, mo) : payCyclePeriod(yy, mo))
  }
  return out
}

/**
 * The dialog's starting choice: the latest period that has fully ended — that
 * is the one being paid. Index into recentPeriods(kind, today).
 */
export function defaultPeriodIndex(periods: Period[], today: string): number {
  const i = periods.findIndex((p) => p.to < today)
  return i === -1 ? 0 : i
}

/** D.M.YY, the system's date format. */
export function shortYmd(s: string): string {
  const [y, m, d] = s.split("-").map(Number)
  return `${d}.${m}.${String(y).slice(2)}`
}

export function periodLabel(p: Period): string {
  return `${shortYmd(p.from)}–${shortYmd(p.to)}`
}

/**
 * The range actually exported: the requested one, cut off at today — a workshop
 * that has not happened yet is not paid for. Null when nothing is left.
 */
export function effectiveRange(p: Period, today: string): Period | null {
  const to = p.to < today ? p.to : today
  return p.from <= to ? { from: p.from, to } : null
}

// ─── Sheets ──────────────────────────────────────────────────────────────────

export interface ActivityWorkshop {
  id:        string
  date:      string  // YYYY-MM-DD
  startTime: string
  name:      string  // "ארגון — קבוצה"
  /** Step-2 casting records on active rooms and scenarios, director included. */
  castings:  { actorId: string; actorName: string; isDirector: boolean }[]
}

export const DIRECTOR_NOTE = "בימוי"

interface WorkshopActor { id: string; name: string; director: boolean }

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, "he")

/**
 * The distinct actors of one workshop. An actor plays in several rooms of the
 * same workshop as a matter of course (§3.9) — that is still one workshop.
 */
function actorsOf(w: ActivityWorkshop): WorkshopActor[] {
  const map = new Map<string, WorkshopActor>()
  for (const c of w.castings) {
    const cur = map.get(c.actorId)
    if (cur) cur.director ||= c.isDirector
    else map.set(c.actorId, { id: c.actorId, name: c.actorName, director: c.isDirector })
  }
  return [...map.values()].sort(byName)
}

const sortWorkshops = (ws: ActivityWorkshop[]) =>
  [...ws].sort((a, b) =>
    a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime) || a.name.localeCompare(b.name, "he"))

export interface WorkshopRow { date: string; name: string; actors: string }

/** Sheet 1, סדנאות: one row per workshop, by date. */
export function workshopRows(ws: ActivityWorkshop[]): WorkshopRow[] {
  return sortWorkshops(ws).map((w) => ({
    date:   shortYmd(w.date),
    name:   w.name,
    actors: actorsOf(w)
      .map((a) => (a.director ? `${a.name} (${DIRECTOR_NOTE})` : a.name))
      .join(", "),
  }))
}

export interface ActorRow { name: string; count: number; workshops: string }

/** Sheet 2, שחקנים: one row per actor who worked at least once, by name. */
export function actorRows(ws: ActivityWorkshop[]): ActorRow[] {
  const map = new Map<string, { name: string; items: string[] }>()
  for (const w of sortWorkshops(ws)) {
    for (const a of actorsOf(w)) {
      const note  = a.director ? `, ${DIRECTOR_NOTE}` : ""
      const entry = map.get(a.id) ?? { name: a.name, items: [] }
      entry.items.push(`${w.name} (${shortYmd(w.date)}${note})`)
      map.set(a.id, entry)
    }
  }
  return [...map.values()]
    .map((e) => ({ name: e.name, count: e.items.length, workshops: e.items.join(", ") }))
    .sort(byName)
}
