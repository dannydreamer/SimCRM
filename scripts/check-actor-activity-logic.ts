// Logic checks for the actor-activity export — spec §14 F-05.
//
//   npm run check:actor-activity
//
// Pure functions only: periods, the today cut-off, and both sheets' rows.

import {
  isYmd, addDays, monthPeriod, payCyclePeriod, recentPeriods, defaultPeriodIndex,
  effectiveRange, periodLabel, workshopRows, actorRows, type ActivityWorkshop,
} from "../src/lib/actor-activity"

let failures = 0
function check(name: string, actual: unknown, expected: unknown) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected)
  if (a !== e) { failures++; console.log(`FAIL ${name}\n  expected ${e}\n  actual   ${a}`) }
  else console.log(`ok   ${name}`)
}

console.log("\n── dates ───────────────────────────────────────────────────────────")
check("valid date", isYmd("2026-02-28"), true)
check("Feb 30 rejected", isYmd("2026-02-30"), false)
check("garbage rejected", isYmd("17.1.26"), false)
check("addDays crosses the year", addDays("2026-12-31", 1), "2027-01-01")

console.log("\n── periods ─────────────────────────────────────────────────────────")
check("February 2028 is a leap month", monthPeriod(2028, 2), { from: "2028-02-01", to: "2028-02-29" })
check("cycle ending December", payCyclePeriod(2026, 12), { from: "2026-11-18", to: "2026-12-17" })
check("cycle ending January crosses the year", payCyclePeriod(2027, 1), { from: "2026-12-18", to: "2027-01-17" })
check("label", periodLabel(payCyclePeriod(2026, 2)), "18.1.26–17.2.26")

check("cycles on the 9th start with the one running now",
  recentPeriods("cycle", "2026-12-09", 2), [payCyclePeriod(2026, 12), payCyclePeriod(2026, 11)])
check("cycles on the 18th start with the next one",
  recentPeriods("cycle", "2026-12-18", 1), [payCyclePeriod(2027, 1)])
check("cycles on the 17th: still the current one",
  recentPeriods("cycle", "2026-12-17", 1), [payCyclePeriod(2026, 12)])
check("months wrap into last year",
  recentPeriods("month", "2026-01-05", 2), [monthPeriod(2026, 1), monthPeriod(2025, 12)])
check("twelve by default", recentPeriods("month", "2026-12-09").length, 12)

const cycles = recentPeriods("cycle", "2026-12-09")
check("default = latest finished cycle", cycles[defaultPeriodIndex(cycles, "2026-12-09")], payCyclePeriod(2026, 11))
const onLastDay = recentPeriods("cycle", "2026-12-17")
check("on the 17th the cycle is not finished yet",
  onLastDay[defaultPeriodIndex(onLastDay, "2026-12-17")], payCyclePeriod(2026, 11))

console.log("\n── today cut-off ───────────────────────────────────────────────────")
check("past range untouched", effectiveRange({ from: "2026-10-18", to: "2026-11-17" }, "2026-12-09"),
  { from: "2026-10-18", to: "2026-11-17" })
check("running range cut at today (today included)",
  effectiveRange({ from: "2026-11-18", to: "2026-12-17" }, "2026-12-09"), { from: "2026-11-18", to: "2026-12-09" })
check("future range is empty", effectiveRange({ from: "2026-12-18", to: "2027-01-17" }, "2026-12-09"), null)

console.log("\n── sheets ──────────────────────────────────────────────────────────")
const ws: ActivityWorkshop[] = [
  {
    id: "w2", date: "2026-11-20", startTime: "14:00", name: "עירייה — צוות ב",
    castings: [
      { actorId: "a", actorName: "רון", isDirector: false },
    ],
  },
  {
    id: "w1", date: "2026-11-20", startTime: "09:00", name: "בית ספר — שכבה ט",
    castings: [
      // Same actor in two rooms: still one workshop.
      { actorId: "a", actorName: "רון",  isDirector: false },
      { actorId: "a", actorName: "רון",  isDirector: false },
      { actorId: "b", actorName: "אורית", isDirector: false },
      { actorId: "c", actorName: "גל",   isDirector: true },
    ],
  },
  { id: "w3", date: "2026-11-25", startTime: "09:00", name: "ריקה — אין ליהוק", castings: [] },
]

check("sheet 1: by date then time, actors by name, director marked, empty kept", workshopRows(ws), [
  { date: "20.11.26", name: "בית ספר — שכבה ט", actors: "אורית, גל (בימוי), רון" },
  { date: "20.11.26", name: "עירייה — צוות ב",  actors: "רון" },
  { date: "25.11.26", name: "ריקה — אין ליהוק", actors: "" },
])

check("sheet 2: by name, counted once per workshop, director noted, zero-workshop actors absent", actorRows(ws), [
  { name: "אורית", count: 1, workshops: "בית ספר — שכבה ט (20.11.26)" },
  { name: "גל",    count: 1, workshops: "בית ספר — שכבה ט (20.11.26, בימוי)" },
  { name: "רון",   count: 2, workshops: "בית ספר — שכבה ט (20.11.26), עירייה — צוות ב (20.11.26)" },
])

console.log(failures ? `\n${failures} FAILED` : "\nall passed")
process.exit(failures ? 1 : 0)
