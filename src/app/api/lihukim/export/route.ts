import { NextRequest, NextResponse } from "next/server"
import { getServerSession } from "next-auth"
import ExcelJS from "exceljs"
import { authOptions } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { CAN_EXPORT_ACTOR_ACTIVITY, hasAny } from "@/lib/roles"
import {
  addDays, effectiveRange, isYmd, periodLabel, todayInIsrael,
  actorRows, workshopRows, type ActivityWorkshop,
} from "@/lib/actor-activity"

// exceljs needs the Node runtime — it is not edge-compatible.
export const runtime = "nodejs"

const HEADER_FILL = "FFEFF2F8"
const RULE        = "FFC6CBDA"

function addSheet(
  wb: ExcelJS.Workbook,
  name: string,
  header: string[],
  rows: (string | number)[][],
  widths: number[],
) {
  const sheet = wb.addWorksheet(name, { views: [{ rightToLeft: true, state: "frozen", ySplit: 1 }] })
  sheet.columns = widths.map((width) => ({ width }))

  const head = sheet.addRow(header)
  head.font = { bold: true, size: 11 }
  head.height = 20
  head.eachCell((cell) => {
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: HEADER_FILL } }
    cell.border = { bottom: { style: "thin", color: { argb: RULE } } }
    cell.alignment = { horizontal: "right", vertical: "middle" }
  })

  for (const r of rows) {
    sheet.addRow(r).eachCell((cell) => {
      // The name lists run long; wrap them in their column rather than across the sheet.
      cell.alignment = { horizontal: "right", vertical: "top", wrapText: true }
    })
  }
  return sheet
}

/**
 * GET /api/lihukim/export?from=YYYY-MM-DD&to=YYYY-MM-DD — פעילות שחקנים (§14 F-05).
 * Both ends inclusive. Workshops after today are left out whatever range is asked.
 */
export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  if (!hasAny(session.user.roles, CAN_EXPORT_ACTOR_ACTIVITY))
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })

  const from = req.nextUrl.searchParams.get("from") ?? ""
  const to   = req.nextUrl.searchParams.get("to")   ?? ""
  if (!isYmd(from) || !isYmd(to))
    return NextResponse.json({ error: "תאריך לא תקין" }, { status: 400 })
  if (from > to)
    return NextResponse.json({ error: "תאריך ההתחלה אחרי תאריך הסיום" }, { status: 400 })

  const range = effectiveRange({ from, to }, todayInIsrael())
  if (!range)
    return NextResponse.json({ error: "הטווח כולו בעתיד — אין עדיין סדנאות שהתקיימו" }, { status: 400 })

  const workshops = await prisma.workshop.findMany({
    where: {
      // Workshop.date is UTC midnight of the day entered, so these bounds are exact.
      date:      { gte: new Date(`${range.from}T00:00:00Z`), lt: new Date(`${addDays(range.to, 1)}T00:00:00Z`) },
      cancelled: false,
      status:    { not: "CANCELLED" },
    },
    select: {
      id: true, date: true, startTime: true,
      participantGroup: { select: { name: true, organization: { select: { name: true } } } },
      // Step 2 of casting (§7): who was actually placed. The same active-room and
      // active-scenario filter as the casting pages — a room cancelled before the
      // day did not run, so nobody played in it. Directors have neither, and count.
      castings: {
        where: {
          AND: [
            { OR: [{ roomId: null },     { room:     { cancelled: false } }] },
            { OR: [{ scenarioId: null }, { scenario: { cancelled: false } }] },
          ],
        },
        select: { actorId: true, isDirector: true, actor: { select: { name: true } } },
      },
    },
  })

  const data: ActivityWorkshop[] = workshops.map((w) => ({
    id:        w.id,
    date:      w.date.toISOString().slice(0, 10),
    startTime: w.startTime,
    name:      `${w.participantGroup.organization.name} — ${w.participantGroup.name}`,
    castings:  w.castings.map((c) => ({ actorId: c.actorId, actorName: c.actor.name, isDirector: c.isDirector })),
  }))

  const wb = new ExcelJS.Workbook()
  wb.creator = "SimCRM"
  wb.created = new Date()

  addSheet(wb, "סדנאות", ["תאריך", "סדנה", "שחקנים"],
    workshopRows(data).map((r) => [r.date, r.name, r.actors]),
    [10, 40, 80])
  addSheet(wb, "שחקנים", ["שחקן/ית", "מספר סדנאות", "סדנאות"],
    actorRows(data).map((r) => [r.name, r.count, r.workshops]),
    [22, 12, 100])

  const buffer   = await wb.xlsx.writeBuffer()
  const filename = `פעילות שחקנים ${periodLabel(range)}.xlsx`
  return new NextResponse(new Uint8Array(buffer as ArrayBuffer), {
    headers: {
      "Content-Type":        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(filename)}`,
      "Cache-Control":       "no-store",
    },
  })
}
