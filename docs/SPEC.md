# SimCenter CRM (SimCRM) — Consolidated Product Specification

**Version 2.0 | August 2026**
**Status: As-built + forward-looking. This is the single source of truth.**

---

## 0. About This Document

### 0.1 Purpose

This document consolidates every prior specification, design session, and implementation decision for the SimCenter CRM into one authoritative spec. It replaces all earlier documents and is the baseline for future versions.

### 0.2 Sources merged into this document

| Source | Date | What it contributed |
|---|---|---|
| `SimCenter_CRM_Spec.docx` (v1.0–1.3) | April 2026 | Original full product spec — data model, status flow, permissions, build sessions, rollout phasing |
| `simcenter_crm_design_spec.md` (v0.1) | May 2026 | UI/UX design spec — brand, layout, screen-by-screen visual design, corrections to the original |
| `docs/decisions.md` | May 2026 | Pre-build decisions log — 15 resolved ambiguities. Found in the repo; see §0.6 |
| Claude.ai conversation #1 | ~Aug 2026 | Pre-launch checklist and rollout advice (now Appendix A) |
| Claude.ai conversation #2 | ~Aug 2026 | Full backup system specification |
| Claude Code session "SimCRM" | to Aug 2026 | Sessions 18–19, rollout, and post-rollout changes |
| *Future Features* loose notes | Aug 2026 | V2 roadmap — now §14, which replaces that file |
| **Source code** — `dannydreamer/SimCRM` | Aug 2026 | **Ground truth.** 168 commits, Prisma schema, business logic |

### 0.3 Precedence rule

Where sources conflict, this document resolves the conflict inline and states the resolution. **Where this document describes behaviour marked `[code]`, the source code is authoritative** — it reflects what is actually running in production.

### 0.4 Verification legend

Every substantive claim in this document carries a marker:

- **`[code]`** — Verified directly against the source code. This is what the system actually does.
- **`[spec]`** — Specified in a prior document and not contradicted by code, but not independently verified. Treat as intent.
- **`[gap]`** — Specified but **not** implemented, or implemented differently than specified. Flagged for decision.
- **`[?]`** — Uncertain or unrecoverable. Needs the user's confirmation.

### 0.5 Known limitation of this consolidation

The Claude Code sessions that built **Sessions 1–17** are no longer recoverable — their transcripts were cleaned up from local history.

To compensate, this document was reconstructed from the **source code and git history**, which is a more reliable record of what was built than any transcript would have been. However, *reasons* for decisions made in those lost sessions are not recoverable — only outcomes. Sections reconstructed this way are marked `[code]`.

---

### 0.6 Decisions that were later reversed

`docs/decisions.md` (May 2026) resolved 15 ambiguities before the build. Most were implemented and are folded into the body of this document. **Three were not**, and are recorded here so they are not mistaken for current behaviour:

| Decision (May 2026) | What actually happened |
|---|---|
| **"Facilitator role — no system login."** Facilitators exist only for assignment; no Facilitator-facing screens. | **Reversed.** Facilitators *can* log in. `LOGIN_ROLES` includes FACILITATOR, and they have nav access to סדנאות (own workshops only) and לוח שנה. `[code]` |
| **"Org Detail shows a flat chronological list of workshops — no grouping by participant group."** | **Reversed.** The org detail page has a **קבוצות משתתפות** section with one expandable card per group, each listing that group's workshops. `[code]` |
| **"חד׳ column shows the count of active (non-cancelled) rooms, not the `num_rooms` estimate."** | **Not implemented.** See §13 item 1. `[gap]` |

Its stack and backup sections (items 13–15: SQLite, Railway/Render, 2 AM backup, 30-day retention) are superseded by §2 and §9 of this document.

---

## 1. System Overview

SimCenter CRM ("SimCRM") is an internal web application for the כיתקטיקה simulation center. It replaces a fragmented set of Google Sheets, WhatsApp groups, and paper records.

It manages the full lifecycle of a simulation workshop: initial booking of a client group → needs assessment and scenario specification → actor casting → facilitator assignment → the workshop itself → post-workshop feedback and closure.

- **Users:** ~6 internal staff. Not public-facing. `[spec]`
- **Language:** 100% Hebrew UI, RTL throughout, no exceptions. `[code]`
- **Status:** Live in production since ~August 2026. `[code]`

### 1.1 Core user roles

| Role | Hebrew | Primary responsibility |
|---|---|---|
| Manager | מנהלת | Full system access. Books workshops, assigns facilitators, oversees all operations. |
| Tech | מפעילה טכנית | Enters workshop data, runs needs assessment, tracks checklists, marks PPT and letters received, sends to casting. |
| Senior Tech | מפעילה טכנית בכירה | Everything a Tech does, plus opening organizations and workshops and cancelling a workshop. A rank, not a separate job — see §5.4. |
| Caster | מלהקת | Confirms actor attendance and assigns actors/directors to scenarios. Manages actor pool. |
| Feedback Documenter | מתעד/ת פידבק | Enters post-workshop actor feedback. Maintains actor development log. |
| Facilitator | מתחקר/ת | Runs workshops. Authors scenarios. Sends PPT and summary letter. Minimal CRM access. |
| Actor | שחקן/ית | Performs in simulations. **Not a system user** — no login. |

A person may hold multiple roles simultaneously. `[code]` — `PersonRole` is a many-to-many join.

---

## 2. Technology & Deployment (As Built)

> ⚠ **This section supersedes Section 10 of the original spec entirely.** The original specified SQLite and Railway/Render/Hetzner hosting. Neither was used.

| Concern | As built | Original spec said |
|---|---|---|
| Framework | Next.js 16.2.4 (App Router), React 19.2.4 | Node.js + Express + React/Vite |
| Database | **PostgreSQL via Supabase** | SQLite or PostgreSQL |
| ORM | Prisma 7.8 with `@prisma/adapter-pg` | Prisma |
| Auth | NextAuth 4.24 + bcryptjs | JWT + bcrypt |
| Hosting | **Vercel** (Pro — needed for Cron + 300s functions) | Railway / Render / Hetzner VPS |
| Repo | `github.com/dannydreamer/SimCRM` | — |
| Styling | Tailwind CSS | Tailwind + Shadcn/ui |

`[code]` — all rows verified against `package.json`, `prisma/schema.prisma`, `vercel.json`.

### 2.1 Branching model

`main` (production, auto-deploys via Vercel) ← `develop` ← `session-N-*` feature branches. `[code]`

### 2.1.1 Environments — what runs where

| | Runs the code | Holds the data |
|---|---|---|
| **Production** — `main` | Vercel, Production environment | Supabase project `sim-crm` |
| **Preview** — any other branch | Vercel, Preview environment | Supabase project `sim_crm_testing` |

Vercel and Supabase are separate services doing separate jobs: Vercel executes the app, Supabase stores everything that persists. The only link between them is `DATABASE_URL`.

**Vercel scopes environment variables by environment, not by branch.** One `DATABASE_URL` under Preview therefore serves *every* preview deployment from *every* branch. It is a one-time setup, not a per-branch chore. `[code]`

> Until August 2026 there was **no separate test database** — Preview and Production both pointed at the live Supabase project, so any preview deployment read and wrote real data. `sim_crm_testing` was created to end that. Never point Preview back at production.

**Supabase's own GitHub integration is not used.** There is no `supabase/` directory in this repo; schema is owned by Prisma migrations. Do not connect test projects to GitHub — it would compete with Prisma for control of the schema. `[code]`

### 2.1.2 Release procedure — migrations are never automatic

**Nothing applies migrations on your behalf.** The Vercel build command is `prisma generate && next build` (see `package.json`) — there is no `migrate` step. Deploying code therefore **never** changes the database. This is deliberate: it stops a code deploy from silently reshaping live data. It also means the migration is a conscious act, against each database separately. `[code]`

The failure mode this prevents, and the one it creates, are both worth naming: code deployed against a database that hasn't been migrated will error on exactly the pages using the new field, while the rest of the app looks fine.

**Order of operations for a change that includes a migration:**

1. Apply the migration to `sim_crm_testing`, push the branch, test on the preview URL.
2. When satisfied, apply the migration to **production**.
3. *Then* merge to `main` and let it deploy.

Step 2 precedes step 3 for **additive** migrations — a new table, or a new nullable column. Production's currently-running code does not know the new field exists and is unaffected, so there is no anxious window. A **destructive** migration (dropping or renaming a column) inverts this and needs a deploy-first, migrate-after sequence with a compatibility window; none has been needed to date.

`prisma migrate deploy` is idempotent — it compares `prisma/migrations/` against the `_prisma_migrations` table and applies only what is missing. Running it twice is a no-op. It is always safe to run when unsure which state a database is in.

**Rebuilding the test database.** Migrations only move forward, so a test database used across several branches can accumulate columns from branches since abandoned — harmless in isolation, but two branches with conflicting schema changes can leave it matching neither. The remedy is to rebuild rather than repair: `prisma migrate reset` against the test database, then restore the latest Google Drive backup (§9). Do this as routine hygiene when starting a new feature, not only when something looks wrong — it also refreshes the test data from production.

> ⚠ `prisma migrate reset` erases everything in the database it is pointed at. Keep the production connection string off local machines; the only `.env` on a developer machine should hold `sim_crm_testing`.

### 2.2 Environment variables

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | Supabase Postgres connection string (transaction pooler, port 6543) — runtime |
| `DIRECT_URL` | Supabase direct/session connection (port 5432) — **migrations only.** Set in both Vercel environments; also required in a local `.env` to run `prisma migrate deploy` |
| `NEXTAUTH_SECRET` | NextAuth session signing |
| `NEXTAUTH_URL` | Deployment URL |
| `GOOGLE_CLIENT_ID` | Google Drive OAuth (backup) |
| `GOOGLE_CLIENT_SECRET` | Google Drive OAuth (backup) |
| `CRON_SECRET` | Auto-managed by Vercel; authenticates the nightly cron request |

`[code]`

> ⚠ **Known operational constraint:** the Supabase transaction pooler rejects Prisma's prepared statements for DDL. Schema migrations that add enum values cannot be applied via `prisma migrate deploy` from a local machine — they must be applied as direct SQL and then recorded manually in `_prisma_migrations`. `[code]` — this was hit and worked around when adding the `ZOOM` location type.

### 2.3 Security

- HTTPS only. `[spec]`
- Passwords stored bcrypt-hashed, never plaintext. Minimum 8 characters, no complexity rules. `[code]`
- Sessions expire after 8 hours of inactivity or on browser close. `[spec]`

#### 2.3.1 The Supabase Data API is disabled — and must stay disabled `[code]`

**Disabled on production (`uremusqbcnnfwuafirhz`) on 20 August 2026.** The dashboard now reads *"No schemas can be queried"*, and `/rest/v1/` returns errors.

This is a **standing security control, not a preference.** The reasoning, so nobody re-enables it casually:

- Supabase configures the `public` schema with `ALTER DEFAULT PRIVILEGES ... GRANT ALL ON TABLES TO anon, authenticated, service_role` for the `postgres` role.
- Prisma connects **as `postgres`**, so **every table it creates automatically inherits full `anon` privileges** — `SELECT, INSERT, UPDATE, DELETE, TRUNCATE`, not read-only. Verified on `sim_crm_testing`: all 21 tables, including `Person`, `Actor`, `Feedback`, `Organization`.
- **No table has RLS** (0 of 21; no migration contains `ENABLE ROW LEVEL SECURITY`). Permissions live in route handlers (§5.2), which the Data API bypasses entirely.
- Therefore, while the Data API was enabled with `public` exposed, anyone holding the project's anon key had full read **and write** access to the whole database, outside every permission check in the application.

The earlier assumption — recorded in §13 until now — that Prisma-created tables *do not* receive anon grants was **wrong**. They do, by default, silently, at creation.

> ⚠ **This recurs with every new table.** Grants and RLS were deliberately *not* changed; the disabled Data API is the only thing making those grants unreachable. Any future Prisma migration will hand the same privileges to `anon`. **Do not re-enable the Data API** without first revoking grants and fixing the default privileges:
>
> ```sql
> REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated;
> ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon, authenticated;
> ```

**Nothing in the application uses the Data API** — verified three ways: no `@supabase/supabase-js` in `package.json` or the lockfile; no `createClient` or `rest/v1` anywhere in `src/`; and **no anon or service-role key exists in any Vercel environment variable** (§2.2), so the running app holds no credential for it. The nightly backup (§9) uses `pg` directly plus the Google Drive API, not PostgREST.

> **If a bug appears after this change:** the only symptom this can cause is an error from a `/rest/v1/` endpoint. Nothing in the CRM calls one, so a CRM fault is almost certainly unrelated — check elsewhere first. Should you need to rule it out, **re-enabling is a single dashboard toggle and takes effect immediately** (Settings → Data API → Enable Data API). Re-enable to diagnose if you must, then turn it back off.

`sim_crm_testing` (`dcnisxtwszzomimmzdar`) carries the **same anon grants and the same absence of RLS**. It was believed to have been created with the Data API disabled; that was never verified. Confirm it, or apply the REVOKE above there too.

---

## 3. Data Model

> Authoritative source: `prisma/schema.prisma`. All of Section 3 is `[code]`.

### 3.1 Enums

| Enum | Values |
|---|---|
| `Role` | MANAGER, TECH, SENIOR_TECH, CASTER, FEEDBACK_DOCUMENTER, FACILITATOR |
| `ShiyuchPedagogi` | GIL_HARACH, YESODI, TICHON, CHINUCH_MEYUCHAD, SHAFACH, MOVILEI_TECHUM, IRIYAT_YERUSHALAIM, MANCHI, ACHER |
| `ShiyuchTakzivi` | OVDEI_HORAA, MANCHI, IRIYAT_YERUSHALAIM_TASHLUM, CHUTZNIIOT_TASHLUM |
| `WorkshopStatus` | NEW, SPECIFIED, READY, CLOSING, CLOSED, CANCELLED |
| `LocationType` | CENTER, EXTERNAL, **ZOOM** |
| `RagColor` | GREEN, YELLOW, RED |
| `Gender` | MALE, FEMALE |
| `BackupType` | AUTO, MANUAL |
| `BackupStatus` | RUNNING, SUCCESS, FAILED |

**Hebrew labels** (`src/lib/shiyuch.ts`, `src/lib/roles.ts`):

- שיוך פדגוגי: גיל הרך · בי"ס יסודי · חטיבות ותיכונים · חינוך מיוחד · שפ"ח · מובילי תחום מדריכות ומפקחים · עיריית ירושלים · מנח"י · אחר
- שיוך תקציבי: עובדי הוראה · מנח"י · עיריית ירושלים בתשלום · סדנאות חיצוניות בתשלום
- Statuses: סדנה חדשה · בוצע איתור צרכים · מוכן · בתהליך סגירה · סגור · בוטל

### 3.2 Person / PersonRole

| Field | Type | Notes |
|---|---|---|
| id | uuid | PK |
| name | String | |
| email | String @unique | Login identifier |
| passwordHash | String | bcrypt |
| mustChangePassword | Boolean | Default **true** — forces password change on first login |
| active | Boolean | Soft delete |
| createdAt | DateTime | |

`PersonRole` is a separate table: `(personId, role)` unique. A person can hold any combination of roles.

### 3.3 Organization

| Field | Type | Notes |
|---|---|---|
| id | uuid | PK |
| name | String | |
| city | String | Required |
| **shiyuchPedagogi** | ShiyuchPedagogi | **Mandatory** |
| **shiyuchTakzivi** | ShiyuchTakzivi | **Mandatory** |
| pocName / pocPhone / pocEmail | String? | Point of contact |
| notes | String? | Free text |
| createdAt | DateTime | |

> **Resolved conflict:** The original spec (§2.1) had a single `shiyuch` field with 9 values. The v1.2 changelog split it into two mandatory fields. **The split is correct and is what was built.**

**Deletion is a hard delete, and only possible once the organization is empty.** An organization with no participant groups is removed outright. One that has groups holds history that cannot be discarded, so it can only be deleted by naming the organization that inherits it — the groups move across, and the emptied record is then deleted. Nothing but `ParticipantGroup.organizationId` references an organization, so past and future workshops alike travel with their group and nothing else has to be rewritten. Manager only. See §8.9. `[code]`

### 3.4 ParticipantGroup

| Field | Type | Notes |
|---|---|---|
| id | uuid | PK |
| organizationId | FK → Organization | |
| name | String | e.g. מורים, יועצות, מנהלים |
| notes | String? | |

Multiple groups with the same name under one organization are permitted — no deduplication warning.

**The one exception is a merge.** When an organization is deleted into another (§3.3, §8.9), groups whose names match under `orgSearchKey` are folded into one: the arriving group's workshops move to the group already carrying that name, and the emptied group is deleted. Otherwise the delete would hand the survivor the very duplication it was meant to resolve. Where several candidates share the name, the one with the most workshops receives. This is the only path that deletes a participant group. `[code]`

### 3.5 Workshop

| Field | Type | Notes |
|---|---|---|
| id | uuid | PK |
| participantGroupId | FK | |
| date | DateTime | |
| startTime / endTime | String | "HH:MM" |
| numRooms | Int | Estimate at creation, editable later |
| locationType | LocationType | CENTER / EXTERNAL / ZOOM |
| locationName | String? | Address if EXTERNAL, **meeting link if ZOOM** |
| authorId | FK → Person? | Scenario author (Facilitator role) |
| directorRequested | Boolean | Default false |
| directorNotes | String? | |
| status | WorkshopStatus | Default NEW |
| cancelled | Boolean | Default false |
| tentative | Boolean | Not yet confirmed. Shows a purple `?` badge; while set, the readiness alert is silent and the date does not move the workshop to CLOSING, and a decision reminder is raised instead — §4.9 |
| postponedWarning | Boolean | Set when the date **or start time** changes (§4.7) |
| **roomCancelledWarning** | Boolean | Caster alert flag |
| **roomAddedWarning** | Boolean | **Retired** — superseded by derived casting staleness (§7.2.1). Neither read nor written; existing `true` values are inert. Column kept to avoid a migration |
| **cancelledAt** | DateTime? | When `cancelled` last went false → true. Drives the 14-day notification window (§4.7.1) — the booleans say whether a warning stands, these say when it was raised. Null on every pre-existing row, which is what cleared the historical banner backlog |
| **postponedWarningAt** | DateTime? | When `postponedWarning` was last raised |
| **roomCancelledWarningAt** | DateTime? | When `roomCancelledWarning` was last raised. Restamped on each fresh room cancellation, so a second one is heard even by someone who dismissed the first |
| feedbackFormAdded | Boolean | משוב משתתפים — Tech confirms the Google Form string was added |
| **castingMaleNeeded** | Int? | Total male actors required (set by Tech at send-to-casting) |
| **castingFemaleNeeded** | Int? | Total female actors required |
| **castingNotes** | String? | Tech's free-text brief to the Caster |
| **castingSentAt** | DateTime? | Timestamp of send-to-casting. Null = not yet sent |
| **estimatedParticipants** | Int? | מספר משתתפים משוער. Nullable in the database so existing rows need no backfill, but **required by the business rules** — a precondition for READY (§4.3) |
| **otherRoomNotes** | String? | Free text, only meaningful while `OTHER` is among the selected room locations |
| **otherRoomApproved** | Boolean | Default false. Only consulted when `OTHER` is selected |
| **tiktakOrdered** | Boolean | משימות נוספות 1 — הוזמן בתיקתק. Default false. All seven here are blocking READY conditions; see §4.3.1 |
| **whatsappGroupOpened** | Boolean | משימות נוספות 2 — נפתחה קבוצת וואטסאפ. Added after the other six; existing rows were backfilled (§4.3.1) |
| **namesReceived** | Boolean | משימות נוספות 3 — שמות התקבלו |
| **scheduleSent** | Boolean | משימות נוספות 4 — לוח זמנים + נשלח בקבוצה |
| **scenariosPrinted** | Boolean | משימות נוספות 5 — תרחישים הודפסו + נשלחו בקבוצה |
| **summariesPrinted** | Boolean | משימות נוספות 6 — תקצירים הודפסו |
| **propsPrepared** | Boolean | משימות נוספות 7 — הוכנו תיקיות ואביזרי תפאורה. **Only consulted when `locationType = EXTERNAL`** |
| **scenarioOrderFlexible** | Boolean | Default false. Ticked = the scenarios may be run in any order; unticked = they run in `orderIndex` order. Tech-facing bookkeeping only — see §8.4 |
| **pivotNotes** | String? | Free text on the טבלאות פיבוט row (§8.12). Manager + Tech. Deliberately separate from `notes` — the two are read by different people for different reasons |
| **countedRoomsOverride** | Int? | חדרים לספירה override (§8.12). Null = use the computed default. A set value wins **everywhere** capacity is measured against the annual allocation |
| **trainingOffsetMinutes** | Int? | אימון שחקנים — minutes relative to `date` + `startTime`. Default **-60**. Null = never set; see §3.5.1 |
| **trainingOnZoom** | Boolean | Default false. Moves the אימון שחקנים to Zoom whatever the workshop's location (§3.5.1) |
| **trainingChangedAt** | DateTime? | When the אימון שחקנים last moved **on its own** — not by riding a postponement. Drives the Tech's banner (§3.5.1, §4.7.1). No boolean beside it: nothing but the banners reads it |
| notes | String? | |
| createdAt / createdById | | |

Bolded fields are **not in either prior spec** — they were added during implementation.

### 3.5.1 אימון שחקנים — the actors' pre-workshop training `[code]`

> Source: `src/lib/actor-training.ts`. Covered by `npm run check:training`.

Before every workshop the actors have a training session. It is normally **an hour before the start, at the workshop's own place**, and occasionally at another time or moved to Zoom. The Caster needs it most: the actors must know when and where before they commit, so it is shown to her from the moment the workshop is sent to casting (§7.2).

**Stored as an offset, never as a time.** `trainingOffsetMinutes` is minutes relative to the workshop's start, so a postponement carries the training with it and nothing is rewritten; the evening before at 18:00 is simply -900 on a 09:00 workshop. Bounded to a week either way.

**The place is derived.** מרכז → *במרכז* · חיצוני → the workshop's address (`locationName`, or *מחוץ למרכז* when there is none) · זום → *בזום*. `trainingOnZoom` overrides it to *בזום* — the one exception that happens in practice. There is no link; a Zoom training reads just *בזום*.

**Every workshop is born with the default** (-60, not on Zoom), so there is nothing for the Tech to enter and nothing to forget. **Null means "never set", not "the default".** The migration gave every existing workshop the default *except those already sent to casting*, which were left empty: their actors were told a time the system never recorded, and printing a guessed one beside them would read as fact. Those show `אימון שחקנים: טרם הוזן` in grey, and the Tech may fill one in by hand. Nothing clears the field, so null can only ever be one of those legacy rows. It is **not** a precondition for שלח לליהוק and not a READY condition.

**One computation.** `actorTraining()` turns the stored pair into date · time · place, and `formatTraining()` into the line every screen shows — *7.5.26 · 08:00 · במרכז*. Workshop Detail, the send form, the Caster's page and table, and the change-log text all call it.

**When it moves, both the Tech and the Caster hear.** The Caster passes it to the actors; the Tech passes it to the מתחקרים, who need it too and whom nothing in the system tells directly.

- **It rides a postponement.** A date or start-time change (§4.7) moves the training with it. The Tech's postponement banner — on Workshop Detail and on the workshop table — carries a bold red second line, *🎭 אימון השחקנים זז ל-…*, and saving the change first asks for confirmation spelling out the training's new date, time and place. On a workshop already sent to casting, the new value is appended to the Caster's `DATE_CHANGED` entry — *"שעת הסדנה שונתה ל-10:00. אימון השחקנים: 7.5.26 · 09:00 · במרכז"*.
- **It moves on its own** — a direct edit, Zoom ↔ in person, the send form adjusting it, or its place following a change of the workshop's location. Any change to the formatted line stamps `trainingChangedAt`, raising a blue banner for **Manager and Tech**: *אימון השחקנים שונה — יש להודיע למתחקרים*, with the new line. On Workshop Detail it is dismissible per user and comes back on the next change; on the workshop table it is the fourth event banner, under the same 14-day window and per-event dismissal as the other three (§4.7.1). On a workshop already sent to casting, `TRAINING_CHANGED` is also written for the Caster: *"אימון השחקנים עודכן: …"*.

Both alerts fire whether or not casting has been sent, like the postponement banner — the מתחקרים need the training either way. A postponement raises only its own banner, never the training one as well: one event, one alert.

> **Not F-01.** הכשרות שחקנים (§14, F-01) are pool-wide training sessions logged for the actor roster. This is the per-workshop warm-up before a run. They share a word in English and nothing else.

### 3.6 Room

| Field | Type | Notes |
|---|---|---|
| id | uuid | PK |
| workshopId | FK | |
| **roomNumber** | Int | **Integer, not a text label.** Unique per workshop |
| facilitatorId | FK → Person? | |
| pptReceived | Boolean | |
| facilitatorTentative | Boolean | Shows `?` next to facilitator name |
| cancelled | Boolean | Soft cancel |
| letterReceived | Boolean | |

> **Changed from spec:** the original specified `room_label` as free text ("Room 1", "Blue Room"). Implementation uses an integer `roomNumber` with a `@@unique([workshopId, roomNumber])` constraint. `[code]`

### 3.6.1 WorkshopRoomLocation — the physical room

**Not to be confused with `Room` above.** `Room` is a simulation track — a facilitator slot with its own PPT, letter and casting. `WorkshopRoomLocation` is the *physical space the workshop occupies*. Both are labelled **חדר** in the UI; the distinction exists only in the schema. `[code]`

| Field | Type | Notes |
|---|---|---|
| id | uuid | PK |
| workshopId | FK | Cascade delete |
| location | RoomLocation | `ROOM_1` · `ROOM_2` · `ROOM_3` · `OTHER` |

`@@unique([workshopId, location])`. Any combination may be selected, including none. Selection is **Manager and Tech**, and is disabled once the workshop is frozen (CLOSING/CLOSED/CANCELLED).

**The whole feature applies only when `locationType = CENTER`.** The rooms are the simulation centre's own; a חיצוני or זום workshop has none. The picker is hidden on those workshops, their calendar blocks carry no room label, and READY condition 5 is satisfied automatically. Rows are *not* deleted when the location changes — a workshop switched away from מרכז and back keeps its selection.

Stored as one row per selected room rather than as flags on `Workshop`, so a future room-column or timeline view is a pure rendering change rather than a data migration.

Selecting `OTHER` reveals two `Workshop` fields: `otherRoomNotes` (free-running text, same character as `castingNotes`) and `otherRoomApproved` (**חדר אושר**). Rooms 1–3 never require approval.

### 3.7 Scenario

| Field | Type | Notes |
|---|---|---|
| id | uuid | PK |
| workshopId | FK | |
| name | String? | **Retained in the schema but no longer settable or displayed in the UI.** The name is never known at specification time — it only exists once the scenario is written — so every field was left blank in practice. Kept for the planned Scenario Library (F-03), which will populate it from uploaded scenario documents. Existing values still render in the change-log labels. |
| topicId | FK → Topic | **Required** |
| **modelId** | FK? → SimulationModel | **Nullable** — מודל סימולציה. Not required to create or write a scenario; becomes a hard precondition at שלח לליהוק (§7.2) |
| actorRequirements | String? | Free text brief for the Caster |
| **maleActorsNeeded** | Int | Default 0 — per-scenario slot count |
| **femaleActorsNeeded** | Int | Default 0 — per-scenario slot count |
| written | Boolean | |
| cancelled | Boolean | Soft cancel |
| **orderIndex** | Int | Display ordering |

> **Note:** `author_id` on Scenario (in the original spec) was **not** implemented — authorship is tracked at the Workshop level only. `[gap]`

### 3.8 Actor

| Field | Type | Notes |
|---|---|---|
| id | uuid | PK |
| name | String | |
| **gender** | Gender | **Mandatory** — drives the gendered casting pool |
| phone / email / languages | String? | |
| specialties | String? | Free text |
| canDirect | Boolean | Eligible for director slot |
| createdAt | DateTime | |

> `lastActive` is **not** a stored column — it is derived from Casting records at query time. `[code]`

### 3.9 Casting

| Field | Type | Notes |
|---|---|---|
| id | uuid | PK |
| workshopId | FK | |
| scenarioId | FK? | Null for director records |
| roomId | FK? | Null for director records |
| actorId | FK → Actor | |
| isDirector | Boolean | |
| **slotGender** | String? | "MALE" / "FEMALE" / null for director |
| **slotIndex** | Int | Position within the gendered slot group |

A Casting record links an actor to a specific scenario **in a specific room**. Director records carry `scenarioId = null, roomId = null, isDirector = true`.

**Uniqueness rule:** the same actor may not be assigned twice to the same *scenario + room* combination, but **may** appear across multiple scenarios and rooms — that is intentional and expected (actor reuse). `[code]`

### 3.10 ActorWorkshopAvailability

| Field | Type | Notes |
|---|---|---|
| actorId + workshopId | unique | |
| available | Boolean | Default false |

The Caster's per-workshop availability scratch pad. Marking an actor available does **not** assign them — it makes them selectable in Step 1.

### 3.11 WorkshopConfirmedActor — *Step 1 of casting*

| Field | Type | Notes |
|---|---|---|
| workshopId | FK | Cascade delete |
| actorId | FK | |
| gender | String | "MALE" / "FEMALE" |
| slotIndex | Int | 0-based within gender |

Unique on `(workshopId, gender, slotIndex)`.

> **This model does not exist in either prior spec.** It implements the two-stage casting flow described in §7. `[code]`

### 3.12 CastingChangeLog

| Field | Type | Notes |
|---|---|---|
| workshopId | FK | |
| changeType | String | SENT, RESENT, SCENARIO_REQ, SCENARIO_ACTORS_CHANGED, SCENARIO_ADDED, SCENARIO_CANCELLED, ROOM_CANCELLED, ROOM_ADDED, COUNTS_CHANGED, MODEL_CHANGED, DATE_CHANGED, TRAINING_CHANGED |
| detail | String | Hebrew description, e.g. "תרחיש 2 בוטל" |
| dismissed | Boolean | |
| createdAt | DateTime | |

Drives the Caster's change-alert banners. Hebrew labels:

| Type | Label |
|---|---|
| SENT | נשלח לליהוק |
| RESENT | עדכון ושליחה חוזרת לליהוק |
| SCENARIO_REQ | דרישות שחקנים עודכנו |
| SCENARIO_ACTORS_CHANGED | מספר השחקנים בתרחיש שונה |
| SCENARIO_ADDED | תרחיש נוסף לסדנה |
| SCENARIO_CANCELLED | תרחיש בוטל |
| ROOM_CANCELLED | חדר בוטל |
| ROOM_ADDED | חדר נוסף לסדנה |
| COUNTS_CHANGED | מספרים כמותיים עודכנו |
| MODEL_CHANGED | מודל סימולציה עודכן |
| DATE_CHANGED | מועד הסדנה שונה |
| TRAINING_CHANGED | אימון השחקנים עודכן |

`COUNTS_CHANGED` is written by **`send-to-casting`**, which is the only route that ever sets the pool numbers. It used to be written solely by the workshop PATCH route, which nothing calls with those fields — so the one change the Caster most needed to hear about, the size of her Step 1 pool, was the one change she was never told about.

Every type is written **only** on a workshop where `castingSentAt` is already set. Before casting is sent, all of this is ordinary Tech workflow and writes nothing. (`SCENARIO_ACTORS_CHANGED` additionally carries the new counts in its detail: *"דרישות השחקנים של תרחיש 2 שונו — שחקנים: 2, שחקניות: 0"*.)

Dismissal is tracked **per user in localStorage** (key `simcrm:dismissed-logs`, and `simcrm:dismissed-logs-overview:<userId>` on the landing page) in addition to the DB flag. Keyed by log id, which is already one id per event, so these needed none of the re-keying the workshop warnings did (§4.7.1). `[code]`

The vocabulary — the caster-alert list, the invalidating subset (§7.2.1) and the Hebrew labels — lives in `src/lib/casting-change-log.ts`. It was previously an inline literal in the two `/api/lihukim` routes and again in the Caster's page; because both route filters are allowlists, a type missing from one was dropped silently rather than erroring. Add a type there, not in the routes.

Where a detail describes the change in the same words as its label, the Caster's banner prints the label alone. The details have to be self-describing because the Tech's staleness bar shows them without a label. `[code]`

### 3.13 Feedback

| Field | Type | Notes |
|---|---|---|
| actorId | FK | |
| workshopId | FK | |
| **roomId** | FK? | **Nullable — null for director feedback** |
| aspect1PrepColor / Text | RagColor / String? | התכוננות לסדנה |
| aspect2SimColor / Text | RagColor / String? | השחקן כסימולטור |
| aspect3ReflectionColor / Text | RagColor / String? | שיקוף |
| aspect4ProfessionalColor / Text | RagColor / String? | התנהלות מקצועית |
| enteredById | FK → Person | |
| enteredAt | DateTime | |

Feedback is scoped to **Actor × Workshop × Room**, so two facilitators who worked with the same actor give independent feedback.

### 3.14 Remaining models

- **Topic** — `id, name, active, createdAt`. Soft-delete via `active`.
- **SimulationModel** — `id, name, active, orderIndex, createdAt`. Mirrors Topic apart from `orderIndex`, including soft-delete via `active`. Backs `Scenario.modelId`; managed from רשימות מערכת (§8.10). `orderIndex` is the manual display order — see §8.10. Seeded with six values: קלאסי · 2*7 · כיסא חם · סימולציה בראש אחר · אייכה · סימולציה בתנועה. Historical scenarios were **not** backfilled — their `modelId` stays null.
- **ActorDevelopmentLog** — `actorId, date, note, enteredById, createdAt`.
- **AnnualGoal** — `year, shiyuchTakzivi, allocation`. Unique on `(year, shiyuchTakzivi)`.
- **AppSettings** — singleton (`id = 1`): `driveFolderId`, `googleAccessToken`, `googleRefreshToken`, `googleTokenExpiry`.
- **BackupLog** — `type, status, filePath, fileSize, errorMsg, createdAt`.
- **DeckFile** — `kind` (`TEMPLATE`/`DECK`), `facilitatorId` (whose template or deck), `generatedById` (deck only: who generated it), `templateId` (deck only: the template it came from; nulled if that template goes), `workshopId` (deck only), `label` (template only, optional name — unused until a facilitator may hold several), `tokens` (template only: JSON array of the tokens found in it), `fileName, size, chunkCount, complete, createdAt`. Facilitators' templates and the decks generated from them, §14 F-06.
- **WorkshopDeckContent** — one per workshop, keyed by `workshopId` (cascades with it): `organization`, `groupName` (the cover's names; `""` = the CRM's), `schedule` (JSON `[{activity, time}]`), `scheduleFileName`, `scenarios` (JSON `[{scenarioId, title, body, fileName}]`), `updatedAt`, `updatedById`. The text every facilitator deck for the workshop is made from, §14 F-06. JSON is stored as TEXT so the backup dump writes it as a plain string.
- **DeckFileChunk** — `fileId, index, data` (bytes). Primary key `(fileId, index)`; cascades with its file.

---

## 4. Workshop Status & Workflow Logic

> Authoritative source: `src/lib/workshop-status.ts`. All of Section 4 is `[code]` unless marked otherwise.

### 4.1 The six statuses

| Status | Hebrew | Set by |
|---|---|---|
| NEW | סדנה חדשה | Manager, at creation |
| SPECIFIED | בוצע איתור צרכים | Tech, manual declaration |
| READY | מוכן | **System only** |
| CLOSING | בתהליך סגירה | **System only** |
| CLOSED | סגור | **System only** |
| CANCELLED | בוטל | Manager, manual |

**READY, CLOSING, and CLOSED are system-triggered exclusively.** No user action sets them directly.

### 4.2 Transition rules

```
NEW ──(Tech marks needs assessment)──▶ SPECIFIED
                                          │
        ┌─────────────────────────────────┤
        │                                 │
   (date passes)                  (3 conditions met)
        │                                 │
        ▼                                 ▼
     CLOSING ◀───(date passes)───────── READY
        │                                 │
        │                    (any condition unmet, before date)
        │                                 │
        │                                 ▼
        │                            SPECIFIED
        │
  (all letters ✓)
        │
        ▼
      CLOSED ──(letter unchecked)──▶ CLOSING
```

### 4.3 The five big READY conditions

READY has two halves. The five conditions below are the big ones — each is a
substantial piece of work, and every screen that reports readiness names all five.
The second half is the משימות נוספות checklist in §4.3.1, which blocks just as
hard but is reported in summary. **A workshop reaches READY only when both halves
are satisfied.**

A workshop clears this half only when **all five** hold:

1. **All active (non-cancelled) rooms have `pptReceived = true`** — and there is at least one room.
2. **Casting is fully complete** — `castingSentAt` is set, and filled slots equal total slots, where
   `total = (Σ per-scenario male+female needed across active scenarios) × (number of active rooms) + (1 if directorRequested)`
   This is the **Step 2** measure and it is the only thing that gates READY. The Tech's screens never display it as a fraction — they show five states, not numbers (§7.7) — but their ✓ is this same test, so nothing on the workshop page can disagree with this condition.
   **Unless nobody has to be cast.** `castingProgress().required` is false when no active scenario asks for an actor and no director was requested — a workshop its מתחקרים run on their own. Condition 2 is then skipped outright, like condition 5 when there is no חדר אחר to approve, and the checklist row disappears rather than showing a pre-ticked ✓. It comes straight back, regressing `מוכן → בוצע איתור צרכים`, the moment an active scenario declares an actor or **במאי/ת נדרש/ת** is ticked. `[code]`
   > Unlike `complete`, `required` is deliberately **not** gated on active rooms. A workshop that declares actors before any room exists still needs casting; ticking condition 2 on the strength of a missing room would hide it behind condition 1, whose job that is.
   > **`שלח לליהוק` is disabled when nobody needs casting**, and `POST /api/sadnaot/[id]/send-to-casting` refuses it with `אין צורך בליהוק — אף תרחיש אינו דורש שחקנים`. The button used to enable on דרישות שחקנים *text*, which the add-scenario form requires of every scenario, so a workshop needing nobody still offered a live hand-over with nothing in it. The predicate is `castingRequired()` in `casting-progress.ts`, exported for exactly this — the button, the route and the gate must not each decide it. **Workshop Detail calls it on live page state, not on `w.casting.required`**, which is a snapshot taken at load: editing a scenario's actor counts patches `w.scenarios` and leaves `w.casting` untouched, so reading the snapshot leaves the button greyed out after a scenario is given an actor, until something reloads the page. `[code]`
3. **`feedbackFormAdded = true`** — the משוב משתתפים checkbox.
4. **`estimatedParticipants` is set (non-null)** — מספר משתתפים משוער. Note this gates READY, **not** send-to-casting.
5. **The physical room is approved** — if the workshop is at the centre (`locationType = CENTER`) **and** `OTHER` is among the selected room locations, `otherRoomApproved` must be true. Otherwise the condition is automatically satisfied: rooms 1–3 never need approval, and a חיצוני or זום workshop has no centre room to approve at all.

> **Selecting a room is never itself required.** Only *approval* of חדר אחר is. A מרכז workshop with no room selected still reaches READY.

> **Condition 5 is the one condition the checklist hides when it does not apply** `[code]` — the row appears only when `OTHER` is selected, i.e. only when approval is something that can actually be outstanding. It used to render `חדר אינו טעון אישור` for rooms 1–3 and `הסדנה אינה במרכז — אין חדר לאישור` for חיצוני/זום; both are gone. A satisfied condition is never the reason a workshop failed to reach מוכן, so a row saying "nothing to do here" cannot help anyone diagnose one — and showing it while the EXTERNAL-only משימות נוספות task (§4.3.1) is hidden outright was inconsistent. The **gate** is unchanged: the condition is still evaluated for every workshop, and still auto-satisfied where it does not apply.

All five regress identically: if any becomes unmet before the date passes, READY → SPECIFIED.

**One implementation owns all five.** `src/lib/workshop-readiness.ts` exports `unmetReadyConditions()`, which returns the conditions a workshop fails, in checklist order. The status gate (`checkAndAdvanceStatus`), the readiness alert (§4.8), and the Workshop Detail checklist all read it, so no screen can name a different set of blockers than the one actually holding READY back. `[code]`

> **Resolved conflict:** the original spec (§3.1 stage 5) said READY = "casting complete AND all rooms have PPT ✓" — two conditions. The design spec added the משוב עודכן blocker as a third. Conditions 4 and 5 were added later, with the physical-room feature.

### 4.3.1 משימות נוספות — the Tech's pre-workshop checklist `[code]`

The five conditions above are the big pieces of work. Alongside them the Techs run
a longer list of small logistical jobs, none of which the system knew about — so a
workshop could sit in `מוכן` with no participant names in, no תקצירים printed and
nothing booked in תיקתק. These are now **blocking READY conditions in their own
right**, in this order:

| # | Task | Applies to |
|---|---|---|
| 1 | הוזמן בתיקתק | every workshop |
| 2 | נפתחה קבוצת וואטסאפ | every workshop |
| 3 | שמות התקבלו | every workshop |
| 4 | לוח זמנים + נשלח בקבוצה | every workshop |
| 5 | תרחישים הודפסו + נשלחו בקבוצה | every workshop |
| 6 | תקצירים הודפסו | every workshop |
| 7 | הוכנו תיקיות ואביזרי תפאורה | **`locationType = EXTERNAL` only** |

תיקתק is the building's own external booking system, outside this CRM.

**Task 7 is absent, not merely satisfied, for a workshop at the centre or on Zoom** — it is hidden from the overlay and excluded from the `x/y` count, so such a workshop shows `x/6` and an חיצוני one shows `x/7`. Its stored boolean is never cleared when the location changes, so moving EXTERNAL → CENTER → EXTERNAL does not lose the tick. Changing a `מוכן` workshop's location to חיצוני adds an unticked task and therefore **regresses it to `בוצע איתור צרכים`** — correct, and already wired, since the workshop PATCH route calls `checkAndAdvanceStatus()`.

**The order is load-bearing.** It is the order the Techs work through, and the readiness alert (§4.8) names only the *first few* outstanding tasks — so "the next thing to do" and "the first unticked box" have to be the same thing.

**All seven block today, but `blocking` is a per-task flag.** `MINOR_TASKS` in `src/lib/workshop-minor-tasks.ts` carries `{ key, label, blocking, scope }` for each. Demoting a task to advisory is flipping `blocking` to false: it stays visible in the overlay and drops out of the gate. Adding a task means a column, a catalogue row, and the column added to the handful of places that pass the flags through by name (the `checkAndAdvanceStatus()` select, both `/api/sadnaot` responses, the page's `Workshop` type) — the compiler finds each one, because `MinorTaskInput` requires every key. The PATCH route needs nothing: it saves whatever the catalogue lists.

**They are live from the moment the workshop exists**, not from `בוצע איתור צרכים`. תיקתק is booked and names are chased while the workshop is still `סדנה חדשה`, so the overlay is reachable at every status (§8.4) and the readiness alert lists these tasks for a `סדנה חדשה` too — unlike the four big conditions downstream of the needs assessment, which it suppresses (§4.8).

**Why they are not on the workshop page.** Seven checkboxes inline buried the five conditions the page is organised around. They live behind a single `משימות נוספות` chip that opens an overlay; where they surface is §8.4.

**Where the gate lives.** `unmetMinorTasks()` is the counterpart to `unmetReadyConditions()`, and `checkAndAdvanceStatus()` requires **both** to be empty. Regression is identical: unticking any applicable blocking task before the date takes READY → SPECIFIED.

**No backfill was needed for this feature, and none was done.** The obvious fear is that six `false` columns regress every historical `מוכן` workshop. They cannot: the `CLOSING` and `CLOSED` branches of `checkAndAdvanceStatus()` never evaluate the READY conditions at all, and `readinessAlert()` returns null for any status other than NEW/SPECIFIED and for any past date. Future-dated workshops *are* affected, deliberately — that is the feature. `npm run check:minor-tasks` asserts both halves of this.

**Task 2 (נפתחה קבוצת וואטסאפ) was added later, and *was* backfilled** (migration `20261028120000_add_whatsapp_group_task`). New workshops start unticked. An existing workshop was ticked if it had task 4 or task 5 ticked — both say something was sent *to the group*, so the group demonstrably exists — or if it was already past or in `בתהליך סגירה` / `סגור`. Every `מוכן` workshop had both ticked, so **none regressed**. That mattered: status is re-evaluated only when a workshop is opened or edited, and the readiness alert is silent for `מוכן`, so a regression would have sat behind a stale `מוכן` badge on the table until someone happened to open the workshop.

### 4.4 Critical rules

**NEW never auto-advances.** A workshop still in סדנה חדשה after its date has passed stays there. Instead the workshop table shows a red inline badge under the status pill:

> ⚠ תאריך עבר ולא בוצע איתור צרכים

This is deliberate — it surfaces forgotten workshops rather than silently pushing them through the flow.

**SPECIFIED always advances to CLOSING once the date passes**, regardless of checklist completeness — **unless the workshop is tentative**, in which case it holds until someone confirms or cancels it (§4.9). Incomplete PPT, incomplete casting, or missing anything else does **not** block it. Incomplete items remain visible as warnings.

**An unstaffed room is cancelled when the workshop ends.** Once a workshop is in CLOSING (or CLOSED), every active room that still has **no facilitator** is soft-cancelled by the system — it never ran, and facilitator assignment is frozen from CLOSING on, so it never will. This catches the room that was booked, never staffed and never cancelled. Before the date nothing new is needed: such a room already keeps the workshop out of מוכן, because its מצגת box cannot be ticked without a facilitator (§4.6) and the readiness alert (§4.8) reports מצגות as missing. `cancelUnstaffedRooms()` in `src/lib/workshop-status.ts`, called by `checkAndAdvanceStatus()` and by the date sweep in `GET /api/sadnaot`. `[code]`

- **Quieter than a manual cancellation (§4.7):** no room-cancelled banner and no `ROOM_CANCELLED` log for the Caster — the workshop has happened, so there is nothing to act on. Step 2 castings in the room are kept rather than deleted; every query already ignores castings in a cancelled room.
- **It counts in the statistics.** חדרים בפועל and the default חדרים לספירה (§8.12) drop by the cancelled room, which is correct — it was not used. `countedRoomsOverride` still overrides.
- **There is no un-cancel.** If a room did run and its facilitator was simply never entered, the room cannot be restored from the UI; enter the facilitator before the date.

The date check is `workshopHasEnded(date, endTime)`, exported from `src/lib/workshop-status.ts`: the workshop is over once the clock passes its `date` at its `endTime`. A workshop dated in the past transitions immediately; a workshop dated *today* waits for its end time. A missing or malformed `endTime` falls back to 23:59, so bad data can never close a workshop early. `[code]`

**When the date check runs.** `checkAndAdvanceStatus()` is pull-based — it fires on a mutation, or when a workshop's own page is opened (`GET /api/sadnaot/[id]`). Nothing runs it on a clock, so a finished workshop that nobody opens or edits would keep showing its old status. To close that hole, **`GET /api/sadnaot` — the workshops table — sweeps the date-based leg for every row before responding**: any non-cancelled, **non-tentative** (§4.9) workshop in SPECIFIED or READY whose end time has passed is moved to CLOSING in a single `updateMany`, and the new status is served in that same response. This is the only transition that can be settled in bulk, because it depends on the date alone; READY, CLOSED and both regressions need per-workshop evaluation and stay with `checkAndAdvanceStatus()`. Both callers share `workshopHasEnded()`, so the table and the workshop page can never disagree about whether a workshop is over. `[code]`

**READY can regress to SPECIFIED** if any READY condition becomes unmet before the date passes, from either half of the gate — e.g. an actor is removed from Step 1 casting, a scenario is un-written (which auto-unchecks PPT on all active rooms), מספר משתתפים משוער is cleared, חדר אחר is selected on a workshop where it has not been approved, a משימות נוספות box is unticked (§4.3.1), or the location is changed to חיצוני, which adds task 6 unticked.

**CLOSED can regress to CLOSING** if a letter is unchecked — the only condition, so the only way back. Entering, editing or **deleting** a feedback record (§8.7) does not move the status in either direction. `[code]`

### 4.5 Feedback completeness

**Actor feedback is not a closing condition.** `CLOSING → CLOSED` is gated on the מכתבים alone: every active room has `letterReceived`. A workshop closes the moment the last one is ticked, whether or not any feedback has been written. `[code]`

**Only staffed rooms owe a letter.** The gate counts active rooms **with a facilitator assigned**; an active room with nobody in it is skipped. Since such rooms are now cancelled when the workshop ends (§4.4) this is a backstop, but it keeps the gate correct on its own. The letter is the facilitator's summary, and the מכתב box cannot be ticked on an unstaffed room (§8.4), so counting one held the workshop in בתהליך סגירה with no action anyone could take — the case of a second room booked, never staffed and never cancelled. A workshop with **no** staffed room at all does not close: that is a data problem to look at, not something to close silently. The same count drives the מכתבים column (§8.2) and the closing checklist on Workshop Detail, via `letterProgress()` in `src/lib/room-letters.ts`. `[code]`

It used to be a condition. The documenter works on their own schedule, often long after the Tech has nothing left to do, so workshops sat in בתהליך סגירה for weeks with no outstanding action by anyone who was looking at them — and the Workshop Detail checklist had already drifted to listing only the מכתבים. Feedback is now **optional**: wanted, tracked, never blocking.

What this does **not** change:

- **Feedback entry stays open in CLOSED.** The הזנת פידבק button is enabled for both בתהליך סגירה and סגור, and `POST /api/feedback` has no status guard. Closing a workshop never closes the door on documenting it. `[code]`
- **Completeness is still measured and shown.** A record counts as complete only when **at least one aspect has free text**; a record left at default green with no text does not count. Expected feedback = one record per `(roomId, actorId)` for every active casting, **including the director** (whose `roomId` is null). This drives the הזנת פידבק column (§8.2), the `⏳ פידבק חסר` filter, and the counter on Workshop Detail (§8.4). `[code]`

Because closed workshops are hidden from the default עתידיות + פתוחות view, the `⏳ פידבק חסר` filter **switches the view to הכל** when it is turned on from there — otherwise it would match only rows the view was already hiding. The segmented control visibly moves, rather than the filter silently overriding it. `[code]`

### 4.6 PPT prerequisites

`pptReceived` can only be checked when the room has a facilitator assigned **and** all scenarios are written — **except** once the workshop has run (CLOSING **or** CLOSED), where both restrictions are lifted so late data entry is possible. CLOSED is included because a workshop now closes as soon as the last מכתב is ticked (§4.5), so the late entry can land after the close. `[code]`

> Note the API is more permissive here than the screen: `pptBlockReason` on Workshop Detail disables the מצגת checkbox for **any** past-dated workshop, on the date alone, without consulting the status. The lifted window is therefore reachable through the UI only on the workshop's own day, after its end time. `[code]`

Un-writing a scenario auto-unchecks `pptReceived` on all active rooms in that workshop. `[code]`

### 4.7 Cancellation & postponement

- A workshop may be cancelled at **any** status, **including CLOSING and CLOSED**. `[code]` — this was added post-rollout for the real case of a group cancelling at the last moment and needing to be excluded from statistics.
- Cancelled workshops remain in the system, shown with strikethrough, and are accessible read-only to all roles.
- Changing the date **or the start time** sets `postponedWarning`, showing an amber banner on Workshop Detail: **⚠️ מועד הסדנה שונה — יש להודיע למתחקרים ולמלהקת**. If casting was sent, a `DATE_CHANGED` entry is written to the casting change log so the Caster is alerted — one entry per save, naming what moved: *"תאריך הסדנה שונה ל-7.5.26"*, *"שעת הסדנה שונתה ל-10:00"*, or both in one line. `[code]`
  - **A start-time change is a postponement.** It used to raise nothing at all — no banner, no Caster alert — though the מתחקרים and the actors had been told a time that was no longer true. A save that leaves the time as it was raises nothing.
  - The Workshop Detail banner's per-user dismissal is keyed on date **and** start time, so moving either one brings it back. The end time is not a postponement.
  - **The actors' training moves with it** (§3.5.1). Saving a new date or start time first asks for confirmation, spelling out the training's new date, time and place; the banner then carries a bold red second line, *🎭 אימון השחקנים זז ל-…*, and on a workshop already sent to casting the `DATE_CHANGED` entry ends with the new training. Not shown on a legacy workshop whose training was never set.
- Rooms and scenarios use **soft cancellation** — crossed out, never deleted, excluded from all checklists and casting requirements. Manager only.

### 4.7.1 The notification window — 14 days, and never older than the account `[code]`

The dismissible banners on the workshop table — סדנה בוטלה, מועד הסדנה שונה, חדר בוטל, and since October אימון השחקנים שונה (§3.5.1) — are **events**: something happened once, somebody needs to hear about it, and then it is over. They used to have no end. Each showed for every matching workshop the system had ever held, forever, until each user personally clicked הבנתי on it in their own browser. So the banner list grew monotonically for the life of the installation, and a new account opened on its first morning to the entire history of the centre — which is how a test workshop cancelled on day one was still raising a red banner two months later.

A banner now shows only when **both** hold:

- the event is **less than 14 days old** (`NOTIFICATION_WINDOW_DAYS`)
- the event is **newer than the viewer's own account** (`Person.createdAt`)

Both floors live in `src/lib/notification-window.ts` and are applied **server-side**, in `/api/sadnaot` and `/api/lihukim`. Those routes send `cancelledAt` / `postponedWarningAt` / `roomCancelledWarningAt` when the event qualifies and `null` when it does not; the client renders a banner exactly when the field is non-null and undismissed, and does no date arithmetic of its own — the same division of labour the readiness alert uses (§4.8).

**Why the booleans were not enough.** `cancelled`, `postponedWarning` and `roomCancelledWarning` record *whether* a warning stands, never *when* it was raised, and a workshop dated March can be cancelled in September — so the workshop's own date is not the event date. Each boolean therefore gained a matching `*At` column, written in the same statement as the flag it belongs to. **They must never drift apart:** a flag true with a null timestamp is a warning nobody can ever see.

**The migration kept the alerts that were still live and retired the rest.** NULL reads as "no event recorded" and shows nothing, so leaving every existing row NULL would have cleared the backlog in one step — but it would also have silenced a workshop cancelled five minutes earlier, and there is no way to raise that banner again: cancellation is irreversible and a cancelled workshop is view-only. Nor can the real times be recovered. **`Workshop` has no `updatedAt`, and cancelling a workshop writes no `CastingChangeLog` row** — the moment of a cancellation is recorded nowhere, which is part of why the original bug went unnoticed for so long.

So "still live" was judged by proxy — a workshop date in the future — and those rows were stamped `now()`, giving them a full 14 days:

```sql
UPDATE "Workshop" SET "cancelledAt" = now() WHERE "cancelled" AND "date" >= now();
```

…and the same for the two warning flags. On production, 10 Oct 2026, that carried 11 alerts forward (8 cancellations, 3 postponements) and retired 6 historical cancellations. Some of the 11 had certainly been dealt with already, which costs a click; the alternative risks a group arriving for a workshop that was called off. Past-dated rows stayed NULL.

The booleans are untouched by any of this: `cancelled` still strikes the row through on the workshop table, and `postponedWarning` / `roomCancelledWarning` still raise their **permanent banners on Workshop Detail**. The workshop table itself now reads only the timestamps.

**Re-saving does not restart the clock.** `cancelledAt` is stamped only on the false → true transition, so saving a workshop that is already cancelled cannot re-raise a banner the team has already dealt with. `roomCancelledWarningAt`, by contrast, *is* restamped on every fresh room cancellation — a second room going down next week is its own news.

**Dismissal is keyed per user *and per event*** — `<workshopId>:<eventAtISO>` in `localStorage`, via `dismissalKey()`. It used to be keyed by workshop id alone, which meant dismissing one room cancellation silently swallowed every later one on that workshop. Stored keys are pruned on every read and write once their event ages out, so the arrays stay small instead of growing for the life of the account. Casting change-log dismissals keep their existing per-log-id keying (§7.6) — each log row is already one event with its own id — and gain the same 14-day and account floors.

**A deliberate silence.** A manager who joins three days after a workshop was cancelled is never told about it by the system. For a handover that is the intent: the outgoing manager owned that conversation. It is a decision, not an oversight — asserted in `npm run check:notifications` so it is not "fixed" by accident.

**Not windowed:** the banners on Workshop Detail. Those describe the state of the workshop in front of you, not a new event, and stay permanent (§4.7). Likewise the Caster's change-log banners on `/lihukim/[id]`, where she is working the workshop and needs the full picture regardless of age.

### 4.8 Readiness alert — a week out and not מוכן `[code]`

Nothing in the system used to warn *before* a date; every flag fired only once the date had passed, by which point the workshop had already run unprepared. A workshop raises the readiness alert when **all** of these hold:

- status is `סדנה חדשה` or `בוצע איתור צרכים` — anything already `מוכן` is by definition fine, and `בתהליך סגירה` / `סגור` have their own flags
- not cancelled
- **not tentative** — a workshop that is not confirmed is not prepared; it raises the decision reminder instead (§4.9)
- the date is **today or up to 7 days away** (`READINESS_ALERT_DAYS`) — past dates raise nothing here

The alert carries the day count and **both** halves of the gate: the unmet conditions from §4.3 and the outstanding משימות נוספות from §4.3.1, as two separate lists. A `סדנה חדשה` reports **only איתור צרכים** out of the big five: everything downstream is genuinely unmet too, but none of it can be done before the needs assessment is, so listing the rest is noise.

**Its משימות נוספות, however, are reported in full.** That reasoning does not extend to them — תיקתק is booked and names are chased while the workshop is still `סדנה חדשה`, so they are outstanding work rather than work blocked behind something else. A `סדנה חדשה` therefore shows `חסר: איתור צרכים` above its minor-task row.

**The two lists are shown differently, on purpose.** Every big blocker is named; the minor tasks are capped at **three** (`MINOR_TASKS_SHOWN_IN_ALERT`), taken from the front of the catalogue order so they are the next three to do, with the remainder shown as `+N נוספות` — a button that opens the overlay. A missing ליהוק and an unprinted תקציר must not read as the same size of problem, so the two chip styles are deliberately unalike. On the workshops table the minor tasks are reduced further, to a count alone (§8.2): that banner renders a row per workshop, and three named tasks each turned it into a wall of chips.

**Minor tasks alone are enough to raise the alert.** A workshop whose five big conditions all pass but which still has boxes unticked is genuinely not `מוכן`, and says so.

A workshop still `בוצע איתור צרכים` with **nothing** outstanding raises no alert. Its conditions are met and only the re-check is pending — `checkAndAdvanceStatus()` runs after mutations, not on a clock — so it advances to `מוכן` at the next one. Alerting there would show an empty חסר list.

**Days are counted on Israel's calendar**, not the server's or the browser's. Workshop dates are stored as UTC midnight of the intended day, so `daysUntilWorkshop()` compares calendar dates via `Asia/Jerusalem` — otherwise Vercel's UTC clock reads a day early every Israeli evening, and the boundary would shift twice a year with DST.

**The alert is a live condition, not an event.** It has no dismiss button and no `localStorage` key, unlike the cancellation and postponement banners (§4.7). It clears itself the moment the last condition is met or the date passes. Where it appears: §8.2 and §8.4.

### 4.9 Tentative workshops — not confirmed, not prepared `[code]`

`tentative` used to be a `?` badge and nothing else. The system treated the workshop as a real one: it raised the readiness alert a week out, and moved it to `בתהליך סגירה` once the date passed, as if it had run. Nothing ever came back to ask whether it was going to happen.

The case that prompted the change (Dec 2026): a batch of December workshops lost their dates and have to be rescheduled, or else cancelled. There is no new date yet, only a deadline — *if nothing is agreed by April, they are cancelled*. The Manager needs to be reminded to make that call.

**There is no separate נדחה status and no undated workshop.** `date` stays required. A tentative workshop's date is read as **the date by which a decision is due**: the Manager enters the deadline and ticks טנטטיבית. The rule is **a workshop that is not confirmed is not prepared**, and the only thing the system raises about it is the decision:

- **No readiness alert** (§4.8), however close the date and however much is missing. The משימות נוספות chip on Workshop Detail (§8.4) stays grey too. There is nothing to rank against the decision reminder, because the two can never apply together.
- **No date-based CLOSING.** A tentative workshop in SPECIFIED or READY whose date has passed holds its status, in `checkAndAdvanceStatus()` and in the date sweep in `GET /api/sadnaot` (§4.4). Nobody has said it ran. READY↔SPECIFIED and the other transitions behave as before up to the date.
- **The decision reminder**, from **14 days** before the date (`TENTATIVE_REMINDER_DAYS`). It **does not stop at the date**: a tentative workshop whose date has passed is the one that most needs a decision, and it no longer closes itself. On the workshop table the row turns a deeper purple and carries `❓ בעוד N ימים — לא אושרה, לאשר או לבטל` (`התאריך עבר` once past). On Workshop Detail a purple banner reads *סדנה טנטטיבית — לא אושרה. יש לאשר או לבטל*. It replaces the `⚠ תאריך עבר ולא בוצע איתור צרכים` badge on a past סדנה חדשה, since that one asks for preparation. Like the readiness alert it is a live condition: no dismiss button, no timestamp, no notification window.
- **Purple everywhere.** An open tentative workshop is lightly tinted purple on the workshop table and drawn purple and dashed on the calendar, whatever its status. Purple was the one colour not already in use. Red is the readiness alert, amber/orange the event banners and בתהליך סגירה, green מוכן. The workshop's `?` badge is purple to match. The facilitator-level `?` (`facilitatorTentative`) is a different thing and stays amber.

**Resolving it.** Unticking טנטטיבית makes it an ordinary workshop again, and everything above comes back at once. The save calls `checkAndAdvanceStatus()`, so a confirmed workshop whose date has passed moves to בתהליך סגירה. A confirmed workshop a few days out that is not ready goes red immediately. Moving the date to the real one is the usual postponement (§4.7), with its banner and Caster log. Cancelling is the usual cancellation; a workshop cancelled after איתור צרכים still counts one room (§8.12).

**What "open" means.** The reminder and the tint apply only to a non-cancelled workshop in NEW, SPECIFIED or READY (`isOpenTentative()`). One already in CLOSING or CLOSED has nothing left to confirm, so ticking the box on an old row raises nothing.

**Not changed: statistics.** The goals grid (§8.12) buckets by `date` and does not read `tentative`. A workshop moved to an April deadline counts in April, and in the next year if the deadline is.

The rule lives in `src/lib/tentative-workshop.ts`, checked by `npm run check:tentative`.

---

## 5. Permissions

> Source: `src/lib/roles.ts` for navigation; individual API route guards for actions. `[code]`

### 5.1 Navigation visibility

| Nav item | Path | Visible to |
|---|---|---|
| סדנאות | `/sadnaot` | Manager, Tech, Feedback Doc, Facilitator |
| ארגונים | `/irgunnim` | Manager, Tech |
| לוח שנה | `/luach` | **All roles** |
| ליהוק | `/lihukim` | Manager, Caster |
| שחקנים | `/shakhanim` | Manager, Tech, Caster, Feedback Doc |
| עומס מתחקרים | `/omas` | Manager |
| רשימות מערכת | `/nosim` | Manager, Tech |
| טבלאות פיבוט | `/yaadot` | Manager, Tech |
| ניהול משתמשים | `/users` | Manager |
| הגדרות | `/settings` | Manager |

> **Changed from spec:** the Caster does **not** see סדנאות in navigation — she works from the ליהוק landing page. The calendar is open to **all** roles (the original spec said Manager only; the design spec said Manager + Tech).

> **Senior Tech is absent from this table on purpose.** She sees exactly what a Tech sees, because the role implies TECH and navigation is driven by the expanded role list (§5.4). Nothing in `NAV_ITEMS` names SENIOR_TECH.

### 5.2 Action permissions

| Action | Manager | Tech | Senior Tech | Caster | Feedback Doc | Facilitator |
|---|---|---|---|---|---|---|
| Organizations — view | ✓ | ✓ | ✓ | — | — | — |
| Organizations — **create/edit** | ✓ | — | ✓ | — | — | — |
| Organizations — **add participant group** | ✓ | — | ✓ | — | — | — |
| Organizations — **delete / merge** | ✓ | — | — | — | — | — |
| Workshops — view | ✓ | ✓ | ✓ | via ליהוק | ✓ | Own only |
| Workshops — **create** | ✓ | — | ✓ | — | — | — |
| Workshops — edit | ✓ | ✓ | ✓ | — | — | — |
| Workshops — **cancel** | ✓ | — | ✓ | — | — | — |
| Workshops — tick **משימות נוספות** (§4.3.1) | ✓ | ✓ | ✓ | — | — | — |
| Workshops — edit **אימון שחקנים** (§3.5.1) | ✓ | ✓ | ✓ | read-only | — | — |
| Rooms — assign facilitator | ✓ | ✓ | ✓ | — | — | — |
| Rooms — mark PPT / letter | ✓ | ✓ | ✓ | — | — | — |
| Scenarios — create/edit | ✓ | ✓ | ✓ | — | — | — |
| Scenarios — mark written | ✓ | ✓ | ✓ | — | — | — |
| **Send to casting** | ✓ | ✓ | ✓ | — | — | — |
| Casting — view | ✓ | — | — | ✓ | — | — |
| Casting — availability, Step 1, Step 2 | ✓ | — | — | ✓ | — | — |
| Casting — **export פעילות שחקנים** (§14 F-05) | ✓ | — | — | ✓ | — | — |
| Actors — view | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| Actors — **create** | ✓ | ✓ | ✓ | ✓ | — | — |
| Actors — **edit** | ✓ | ✓ | ✓ | ✓ | — | — |
| Actor feedback history & dev log — view | ✓ | — | — | — | ✓ | — |
| Feedback — enter/edit | ✓ | — | — | — | ✓ | — |
| Feedback — **delete** | ✓ | — | — | — | — | — |
| Feedback — export | ✓ | — | — | — | ✓ | — |
| Dev log — write | ✓ | — | — | — | ✓ | — |
| Topics — view | ✓ | ✓ | ✓ | — | — | — |
| Topics — edit | ✓ | — | — | — | — | — |
| Simulation models — view | ✓ | ✓ | ✓ | — | — | — |
| Simulation models — edit | ✓ | — | — | — | — | — |
| Scenario simulation model — set/change | ✓ | ✓ | ✓ | — | — | — |
| Soft-cancel room/scenario | ✓ | ✓ | ✓ | — | — | — |
| טבלאות פיבוט — view | ✓ | ✓ | ✓ | — | — | — |
| Pivot — edit חדרים לספירה / הערות | ✓ | ✓ | ✓ | — | — | — |
| Pivot — edit **יעד שנתי** | ✓ | — | — | — | — | — |
| Pivot — export | ✓ | ✓ | ✓ | — | — | — |
| Facilitator decks — enter text, generate, download (§14 F-06) | ✓ | ✓ | ✓ | — | — | — |
| Facilitator deck **templates** — upload, replace, remove | ✓ | — | — | — | — | — |
| Facilitator Load, Goals, Users, Settings | ✓ | — | — | — | — | — |

> The Senior Tech column differs from the Tech column in exactly four rows, all bolded above. Everywhere else the two are identical **by construction, not by coincidence** — no code grants those rows to SENIOR_TECH by name (§5.4).

> **Organizations — delete / merge is deliberately narrower than create/edit.** A Senior Tech creates organizations, and is therefore the person who creates the duplicates, but deleting one rewrites which organization past workshops belong to and can move already-counted rooms between budget categories (§8.9). It stays with the Manager, as the softer room and scenario cancellations do (§4.7). `CAN_DELETE_ORG` in `src/lib/roles.ts`, checked by `npm run check:roles`.

> **Rooms are cancelled only by lowering מספר חדרים** — there is no per-room cancel control on the Workshop Detail page. Lowering the count cancels the highest-numbered active rooms, deletes their Step 2 casting assignments, and logs `ROOM_CANCELLED` for the Caster if casting was already sent. Workshop **cancellation** remains Manager-only and is a separate action from anything in the edit form. `[code]`

### 5.3 Post-rollout permission changes `[code]`

Five changes were made after go-live, in this order:

1. **Manager granted full casting access** (`c7eb4f3`) — previously Manager could view casting but not assign. The original spec made assignment Caster-exclusive. **That restriction was removed** — Manager now has full availability, Step 1, and Step 2 access.
2. **Tech granted "add actor"** (`427fb3d`).
3. **Tech granted "edit actor"** (`b223f7f`) — basic profile fields only.
4. **Tech's workshop-edit rights made real** (branch `tech_editing_workshop`). The table above had always granted Tech "Workshops — edit", but the code locked her out of the header form entirely. Tech now edits the same basic-info form as Manager, assigns facilitators, sets the author, edits הערות, and soft-cancels rooms and scenarios. Workshop **creation** and workshop **cancellation** stay Manager-only.

5. **Senior Tech introduced** (branch `senior_tech`). A new `SENIOR_TECH` role, granted alongside nothing else, that adds organization create/edit, participant-group creation, and workshop creation and cancellation to the ordinary Tech job. **Corrected in the same pass:** the §5.2 table had claimed since v1.0 that Tech could create and edit organizations. The code has never allowed it — `POST` and `PATCH /api/irgunnim` were Manager-only from the first commit — and the table now matches. That right went to Senior Tech, not to every Tech.

> ⚠ **Confirmed boundary:** Tech has **no access to feedback or development logs anywhere** — not viewing, not entering. The actor-edit permission covers profile fields (name, gender, phone, specialties, canDirect) only. `[code]` **This is unchanged for the Senior Tech** — seniority buys organizations and workshops, nothing on the feedback side.

### 5.4 Role implication — how Senior Tech works `[code]`

> Source: `expandRoles()` in `src/lib/roles.ts`, applied in `authorize()` in `src/lib/auth.ts`. Guarded by `npm run check:roles`.

`SENIOR_TECH` **implies** `TECH`. The implication is expanded exactly once, at the login boundary: `authorize()` runs the stored roles through `expandRoles()` before they reach the NextAuth token, so a person stored as `SENIOR_TECH` arrives at every downstream check already holding `TECH` as well.

**Why it is built this way.** Roles are tested as raw strings in roughly thirty route handlers, plus the middleware and a dozen page-level gates. Teaching each of them a second role name would work until the first one was missed, and a missed check does not fail loudly — it silently removes a right the Senior Tech uses every day. Expanding once means the failure mode cannot arise: there is one place to get right, and `check:roles` asserts it.

**Rules that follow from it:**

- **Store `SENIOR_TECH` alone.** Do not also tick מפעילה טכנית. The users screen shows that checkbox ticked and locked to make the implication visible; the database row is not written.
- **A guard that names `TECH` already admits her.** Do not add `SENIOR_TECH` beside an existing `TECH` test. Only a right a plain Tech must *not* have names the senior role, and it does so through a capability list — `CAN_MANAGE_ORGS`, `CAN_CREATE_WORKSHOP`, `CAN_CANCEL_WORKSHOP` — rather than a bare string.
- **The header badge names the rank only.** `displayRoles()` drops a role held by implication, so she reads as מפעילה טכנית בכירה rather than as both.
- ⚠ **The expansion does not reach the database.** A Prisma query filtering on the role column, such as `roles: { some: { role: "TECH" } }`, matches only people whose stored role is literally `TECH` and will not find a Senior Tech. Today only the facilitator lookups filter that way, so nothing is affected — but any future query on `TECH` must name both values itself.
- **A role change needs a fresh login.** Roles live in the JWT, minted at sign-in and valid for `SESSION_MAX_AGE`. Ticking the box for someone already signed in changes nothing until she signs out and back in. This is not new to this role; it has always been true of every role change.

---

## 6. Design System

> Source: `simcenter_crm_design_spec.md`, corroborated by the implemented Tailwind theme. `[spec]` unless noted.

### 6.1 Brand

- Product: כיתקטיקה simulation center internal CRM
- Palette:
  - Navy `#2C4B9A` · Teal `#0B8390` · Green `#31AA59` · Mint `#86C9BB` · Blush `#F9CFCC`
- **Dominant background: white (`#FFFFFF`)**
- No decorative brand motifs. Brand present through colour and logo only. The one exception is the opt-in header background a user can choose for themselves (§6.9) — off by default, and never behind working content.
- Feel: clean, calm, functional. This is a work tool, not a showcase.

### 6.2 Language & layout

- **100% Hebrew.** Every label, button, placeholder, error, and tooltip.
- **RTL throughout.** Built RTL-first — not LTR flipped with `direction: rtl`.
- Date format: **DD.MM.YY** (e.g. `7.5.26`). `[code]`
- Negative numbers must render as `-9`, not `9-` — apply `dir="ltr"` on numeric cells. `[code]`
- **Phone and tablet cover one path, not the whole CRM.** The route a Tech takes when asked about a workshop away from her desk — calendar → workshop detail → שליחה לליהוק — works at phone width. Everything on those screens stays available there; nothing is hidden to save space. The app shell (header and nav) fits a phone: the nav scrolls sideways and the role badge is hidden below `md`. Other screens remain desktop-first. See §8.4 and §8.6. `[code]`

### 6.3 Typography

Heebo or Rubik (Google Fonts). Body 14px · table cells 13–14px · section headers 16px semi-bold · page titles 20–22px bold.

### 6.4 Status colours

| Status | Colour | Treatment |
|---|---|---|
| סדנה חדשה | Gray | Muted pill |
| בוצע איתור צרכים | Navy `#2C4B9A` | Colored pill |
| מוכן | Green `#31AA59` | Colored pill |
| בתהליך סגירה | Amber | Colored pill |
| סגור | Dark gray | Muted pill |
| בוטל | Red + row strikethrough | Muted pill |

### 6.5 RAG colours (feedback)

| Value | Label | Background |
|---|---|---|
| GREEN | תקין | `#D4EDDA` |
| YELLOW | במעקב | `#FFF3CD` |
| RED | חמור | `#F8D7DA` |

> **Changed from spec:** the original labels were ירוק / צהוב / אדום ("טוב / לשיפור / בעיה"). Implementation uses **תקין / במעקב / חמור**, displayed in the order **RED → YELLOW → GREEN**. `[code]`

> **Changed from spec:** the original spec was emphatic that the selected colour becomes the **background of the entire text block**. Implementation applies the colour as a **border colour on the textarea** instead — a background tint proved to hurt readability. `[code]`

### 6.6 Interaction defaults

- Clicking a workshop row → Workshop Detail.
- Clicking an org name **anywhere** → Org Detail.
- Clicking a warning badge → Workshop Detail, scrolled to the relevant section.
- No modal-heavy flows — prefer inline editing and dedicated pages.
- Warning badges are informational, never blocking, never modal triggers.

### 6.7 מגדר שחקנים — word first, colour second `[code]`

Gender appears on every casting-facing screen. It is shown as a **Hebrew word**, reinforced by **colour**: כחול for שחקנים, ורוד for שחקניות.

- **The ♂ / ♀ glyphs are not used anywhere in the UI.** They were the original treatment and Techs misread them under time pressure — a lone symbol beside a picker carries no word to check it against.
- **Never colour without the word.** Colour is the fast scan; the word is what carries the meaning, and roughly one man in twelve cannot separate the two hues.
- **One vocabulary: שחקנים / שחקניות.** The casting filter used to read זכר / נקבה and the שלח לליהוק form read *שחקנים (זכר)*; both are gone. Singular/plural always agrees with the number, so `1 שחקניות` cannot render.
- Words, colours and the field tints live in `src/lib/gender.ts`; `GenderTag` renders the pill form. Nothing here touches the stored `MALE` / `FEMALE` values.
- Where a tag per slot would widen a row — the Step 2 room grid (§7.3 item 4) — the word is printed once per group and each picker carries the tint.

### 6.8 Global chrome `[code]`

- **Header** (56px, white, bottom border): right side = logo (a hidden trigger, below) + "מערכת ניהול"; left side = greeting with the user's first name (§6.9; the full name until the page hydrates, and as its tooltip) + role pill(s) + "יציאה" logout.
- **Nav**: horizontal row below header, role-filtered, active item highlighted.
- **Footer**: version number, small gray text.
- **Backup warning banner**: amber, non-dismissible, Manager only, shown when backup env vars are missing.
- **🎨 מראה אישי**: a button left of יציאה opening the personal-appearance popover (§6.9).
- **The logo** is a hidden trigger: five quick clicks open the party-effects menu (§6.9).

### 6.9 Personal appearance `[code]`

Cosmetic only, and per person: each user can make the CRM a little more their own without changing what anyone else sees. **Under trial** — the pieces below were built to be tried, and the ones that don't earn their place will be removed.

**Colour themes (ערכת צבעים).** Seven presets: **כיתקטיקה** (the default, unchanged from §6.1), **ים**, **שקיעה**, **יער**, **לבנדר**, **לילה** (a dark theme), and **נועם אסרף** (below). Each is a set of `html[data-theme]` overrides in `globals.css`. The four light themes replace the navy family (`navy`, `navy-dark`, `navy-light`) and `sim-teal`, and tint the app's surfaces: the page canvas, the header bar, the nav strip and `gray-50` (table headers, hover rows) take a pale wash of the theme colour, while cards stay white and lift off it. The surfaces are the `app-canvas`, `app-header` and `app-nav` classes in `AppShell`.

**לילה** turns Tailwind's white and gray scale around — every utility reads its colour from a variable, so one block darkens nearly every screen. White *text* stays white (it sits on navy buttons), the logo gets a white disc, and the amber, green, red and blue pastels used for banners and chips are dimmed. Status pills drawn from the RAG tokens stay light.

**נועם אסרף** is pink and fabulous, and asks before it applies: choosing it opens *האם את נועם אסרף?* with **כן / לא**. **לא** answers *חבל 💔* and leaves the theme as it was. **כן** applies it with pink confetti and the closing fanfare, while her cartoon portrait (`public/noam.jpg`, 420 px wide) pops up in a card captioned *יא מלכה נועם! 👑💖* for about four seconds — a click dismisses it. The portrait appears nowhere else, and like every file outside the login page it is served only to signed-in users. The theme: hot-pink actions with a gradient, a pink canvas with soft, well-spaced hearts and gold sparkles (tables sit on solid white over them, so rows stay easy to scan), a header in a slowly shimmering pink-to-violet gradient, a hot-pink active tab, gradient page titles, and the gray scale turned pink-to-plum so text stays dark and readable. Once chosen it is remembered like any theme, and doesn't ask again on reload.

Deliberately fixed in every light theme:
- **Green** — it means *done* (✓ marks, the מוכן pill).
- **Status and RAG colours** (§6.4, §6.5). The two status pills that used navy — בוצע איתור צרכים in the table, סגור on Workshop Detail — use the fixed `status-navy` tokens instead.

**Header background (רקע לכותרת).** An optional pattern behind the header strip, and behind the login page — never behind tables, forms or the nav. Built in, no uploads: **ללא** (default), **לפי העונה**, **אבן ירושלמית**, **ענפי זית**, **גלים**, **רימונים**, **פריחה**, **גיאומטרי**. Each is an SVG mask over a layer filled with the theme's navy at low opacity, so it follows the colour theme; אבן ירושלמית alone is drawn in sand. **לפי העונה** follows the Hebrew month (`seasonalPattern()`): Elul–Tishri רימונים, Heshvan–Tevet גלים, Shevat–Nisan פריחה, Iyar–Av ענפי זית.

**Greeting.** The header greets the user by first name, by Israel time (`greetingFor()` in `src/lib/greeting.ts`): בוקר טוב ☀️ 05–12, צהריים טובים 🌤️ 12–17, ערב טוב 🌙 17–21, לילה טוב 🌙 otherwise; שבת שלום 🕯️ from Friday 12:00 to Saturday 18:00, then שבוע טוב ✨. Holidays override all of these: שנה טובה (1–10 Tishri), חג שמח (Sukkot, Pesach), חנוכה שמח, פורים שמח. It is rendered only on the client, since server and viewer may disagree about the hour, and rechecked each minute. Not a setting.

**Closing celebration.** When a workshop becomes סגור while its Workshop Detail page is open — that is, the user just ticked its last letter (§4.2) — confetti bursts from the bottom corners for about three seconds with the message *כל המכתבים התקבלו — הסדנה נסגרה 🎉*. Only on that transition, in that tab: opening an already-closed workshop never fires it. A short trumpet fanfare always plays with it — the one sound in the app that doesn't wait for the sound toggle. Display-only — `celebrate()` in `src/lib/celebrate.ts` draws on a throwaway canvas and never touches status. With *reduce motion* set, the message shows without the confetti.

**Party effects — behind the logo.** Five quick clicks on the header logo open a menu of effects. Each click on the way answers: the logo wobbles, harder each time; a ring around it fills by a fifth; and a small hint counts down under it (*עוד 4… / עוד 3… / עוד 2… / עוד אחת!*). A pause of 1.6 s resets the count. The fifth click opens the menu, headed *🎉 מצאת את ההפתעה*: a few seconds of play, chosen by name or at random (**🎲 אקראי** — never the same one twice running), plus the sound toggle. The effects' code starts loading at the first click. `LogoParty` in `src/components/`.

| Effect | What happens |
|---|---|
| **ריקוד הולה** | Up to sixteen visible rows fly out and become a woman dancing hula: torso, head, arms and legs made of rows, and long hair made of rows too, painted dark brown and falling from the crown and sides of the head behind it (no fringe). A smiling face, rosy cheeks, a grass skirt, a lei and a hibiscus are drawn on; the figure is full rather than thin. Hips sway; both arms ripple to one side, then the other. ~10 s. |
| **ציפור וקן** | A bird flies in and builds a nest on one of the rows, twig by twig over four trips. A chick pops up; the bird fetches a worm and feeds it; hearts; the two fly off together. ~14½ s. |
| **מטריקס** | The page's letters drip into green digital rain (katakana, Hebrew letters and digits), the screen types *Hello [first name]… / Follow the white rabbit. / Knock, knock, [first name].* — the signed-in user's own first name, with two knocks on a door as the words type — then Morpheus's hands offer two pills as real buttons. **Blue**: the rain stops and the page returns. **Red**: the rain forms a spoon, decoding row by row, which then slowly bends over, and *There is no spoon.* types beneath. No choice in 16 s counts as blue. The film's lines stay in English, typed left to right; the choice itself is in Hebrew. ~18 s. |
| **מגן דוד** | Every letter flies to the centre and forms a Star of David — two triangles, each a band of letters — which turns slowly and glows blue, then flies home. **During Hanukkah** (25 Kislev – 2 Tevet) the letters build a gold menorah instead and its nine flames light one by one, shamash first. ~9 s. |
| **פקמן** | Pac-Man eats the page along up to four lanes — the first right to left, as Hebrew reads — at an unhurried 300 px/s, drawing the letters above and below his lane into his mouth as he passes, with the four ghosts on his tail. They catch him; he folds away, and the eaten letters pop back. |
| **אקווריום** | Water rises from the bottom with a moving surface and light rays. Rows, headings and cards float and sway; fish (a clownfish among them), bubbles and seaweed on sand. Then it drains. ~10 s. |
| **נדידת ציפורים** | The page turns to sky — blue, with soft sunrays from the upper left and drifting white clouds. Its letters rise and gather into thirteen birds that flap slowly in a V, its point aimed up and away, then fly off calmly into the distance, shrinking and fading. To the flute opening of Grieg's *Morning Mood* (public domain) over soft strings. ~14 s. |
| **ארנב אוריגמי** | The whole page becomes a sheet of paper: it shrinks to a square on a table, folds corner to corner, folds in half again — in 3D, with the paper's plain back showing — and is shaped into a faceted origami bunny that still carries the page faintly printed on it. The table turns into a forest clearing; the bunny blinks, settles, and hops away to the left. ~11 s. |

An effect that finds too little on the page (fewer than six usable elements for the dancer, almost no text for the letter effects) declines before changing anything, and another effect plays in its place; ציפור וקן, אקווריום, מטריקס and ארנב אוריגמי can always run.

The page is never restructured: effects set classes on `<html>`, paint on canvases while the real text goes transparent, move *copies* of elements and hide the originals, or set inline style on an element React leaves unstyled — and every change is undone when the effect ends. A transparent shield covers the page while one runs, so nothing underneath can be clicked by accident; a click or Esc ends it at once. With *reduce motion* set, every choice becomes a brief, gentle colour shift (`fx-gentle`). Code under `src/lib/fx/`, one module per effect, loaded only once someone starts clicking the logo.

**Sound.** Synthesized in the browser (Web Audio, no audio files) and **off by default** — the menu's 🔇/🔊 row toggles it per browser (`simcrm:fx-sound`). Kept quiet: one master gain at 0.16. Each effect has its own: a ukulele strum (הולה), birdsong and cheeping (ציפור), a low hum, rain blips, typing clicks and knocks on a door (מטריקס), the opening phrase of התקווה or bells as the candles light (מגן דוד), waka-waka and the death warble (פקמן), bubbles and a drain gurgle (אקווריום), *Morning Mood* (נדידת ציפורים), paper crinkles, a twinkle, birdsong and soft hops (ארנב אוריגמי).

**Storage.** Theme and background together in `localStorage`, keyed per user (`simcrm:appearance:<userId>`), so two people sharing a browser keep their own; nothing reaches the database, and the choice does not follow a person to another device. `simcrm:appearance:last` mirrors the latest choice in that browser so the login page carries the same theme and background. An inline script applies the stored choice before first paint (`appearanceInitScript()` in `src/lib/appearance.ts`), so a themed page never flashes navy.

---

## 7. Casting — Two-Stage Flow

> **This is the single largest divergence from both prior specs.** Neither described this flow. Source: `src/app/(app)/lihukim/[id]/page.tsx`, `send-to-casting/route.ts`. All `[code]`.

### 7.1 Why it changed

The original three-panel design (requirements → pool → assignment grid) assumed the Caster assigns actors directly to scenario/room slots. In practice the Caster must first secure *physical attendance commitments* from a pool of freelancers, and only then decide who plays what. The implemented flow separates these two concerns.

### 7.2 Tech's handoff — שלח לליהוק

Before the Caster can work, Tech (or Manager) sends the workshop to casting.

**Preconditions:**
- Workshop status must be at least SPECIFIED (not NEW, not CANCELLED) — else: *"יש לבצע איתור צרכים לפני שליחה לליהוק"*
- At least one active scenario must have non-empty `actorRequirements` — else: *"יש להזין דרישות שחקנים לפחות לתרחיש אחד"*
- **Every** active (non-cancelled) scenario must have `modelId` set — else: *"יש לבחור מודל סימולציה לכל התרחישים הפעילים"*
- `castingMaleNeeded` and `castingFemaleNeeded` must both be supplied.

All preconditions are re-checked on **every** call — first send and re-send alike. `modelId` remains freely editable after casting has been sent; it is not locked.

**אימון שחקנים is shown, not checked.** The send form opens with a boxed **🎭 אימון שחקנים** block — the formatted line and the editor (date · time · אימון בזום · החזר לברירת מחדל) — above everything else, so the Tech cannot send without seeing it. It is already filled on every workshop (§3.5.1), which is what makes it a condition of the handoff without being a precondition: there is nothing to block on. A legacy workshop still at *טרם הוזן* offers *קבע ברירת מחדל* and is sent either way. Whatever the form holds is saved with the send; a re-send that changed it writes `TRAINING_CHANGED`.

**On send:**
- Sets `castingMaleNeeded`, `castingFemaleNeeded`, `castingNotes`, `castingSentAt`.
- Saves the אימון שחקנים from the form, when one is set.
- Writes a `SENT` (or `RESENT` if already sent) change-log entry.
- **On re-send with reduced counts:** confirmed actors whose `slotIndex >= newCount` are deleted, and their Step 2 assignments are cleared, keeping Step 1 consistent.
- Triggers a status re-evaluation.
- Writes a `COUNTS_CHANGED` entry carrying the new numbers whenever they actually moved, and naming anyone the trim just removed: *"מספר השחקנים הנדרשים עודכן — שחקנים: 3, שחקניות: 2. הוסרו מאישור ההגעה: רונית, מיכל"*. The bare `RESENT` is written only when it is the whole story — no `COUNTS_CHANGED` and no `TRAINING_CHANGED` beside it — so the Caster never gets a line that says nothing beside one that says something.
- Clears the blocked state implicitly, when the new numbers cover the scenarios (§7.2.1).

### 7.2.1 When the Tech has to send again `[code]`

> Source: `src/lib/casting-pool.ts`. Covered by `npm run check:casting` — 21 pure-function checks, no database.

**Nothing is "sent" in the sense of copied.** The Caster reads the scenarios live and gets a change banner (§7.6) the moment anything moves, so she always sees current requirements whether or not the Tech sends again. What שלח לליהוק actually carries is `castingMaleNeeded` / `castingFemaleNeeded` — the size of the Step 1 pool — and those are set nowhere else.

That splits every post-handoff change in two:

- **Step 2 changes cost her nothing but re-casting.** A room added, a scenario added or cancelled, actor counts moved within what the pool can cover. She has the people; the grid just changed shape. Her banner tells her, and the Tech has nothing to do. **No bar, no prompt, plain ⏳.**
- **A Step 1 shortfall stops her dead.** Step 2's pickers draw only from the actors confirmed in Step 1, and Step 1 has exactly the pool's slots. Flip a scenario to need a שחקנית on a workshop where no שחקניות were confirmed and her dropdown is simply empty, with nothing on screen to say why. Only the Tech can raise the numbers.

**The test is current state, not history.** `castingPool()` asks whether the pool covers the scenarios *now* — no change log, no comparison against `castingSentAt`, no epoch constant to keep old rows from raising false alarms. An earlier draft derived this from the change log and needed all three; this replaced it.

Blocked when, for either gender, the pool is smaller than the deepest single scenario:

```
castingFemaleNeeded < max(femaleActorsNeeded over active scenarios)
```

**The deepest scenario, not the sum.** An actor may be cast in several scenarios and several rooms; she may not appear twice in the same scenario + room (§7.4). So the pool has to cover the largest single cell, and adding rooms — which multiplies cells without deepening any of them — can never block.

**How it surfaces on Workshop Detail:**
- A red **bar**, not dismissible, naming the shortfall: *"נדרשות 2 שחקניות לתרחיש, אושרו 0"*, with the `עדכן ושלח לליהוק` button in it. It is a statement of state, true until the numbers are raised, and the re-send clears it with no bookkeeping. Its ancestor `roomAddedWarning` could be X'd away, and was never cleared by the re-send it asked for.
- A **prompt** on the transition *into* blocked: *"בוצע שינוי בהגדרות — כעת נדרשים שחקנים שטרם אושרו… האם לעדכן את המספרים ולשלוח מחדש לליהוק?"*, answering כן opens the send form. Shown **at most once per visit** — a Tech editing four things in a row should not answer four dialogs, and the bar carries it afterwards.
- The ליהוק state reads **BLOCKED** (§7.7) on both the workshop table and this page.

> **Why not flag every change to the Tech.** The first draft did, on the theory that the Caster had to be re-sent the requirements. She does not — she already has them. Prompting her colleague for changes that need no action is the fastest way to teach him to dismiss the prompt that does.

**`roomAddedWarning` is retired** by this. The column remains in the schema, unread and unwritten; existing `true` values are inert.

### 7.3 Page layout — four sections, in order

The casting page renders in this sequence (`7ff3bfa` fixed the ordering):

**1. 📋 דרישות הסדנה (עיון)** — read-only requirements panel, **expanded by default** (it was collapsed until August 2026; the Caster needs it on every visit). Per-scenario line reads `תרחיש N · <נושא> · מודל: <מודל>` followed by slot counts, then the requirements text. Shows a `🎬 דרוש/ה במאי/ת` pill when a director is requested.

> Topic and model render as plain text in one line, not as coloured pills — the model is the same class of information as the topic and should not be styled as though it were different.

**2. זמינות — availability.** Full actor list with a per-workshop availability toggle. Marking an actor available makes them *selectable* in Step 1; it does not commit them.

**3. שלב 1 — אישור הגעה פיזית.** The Caster fills exactly `castingMaleNeeded` male slots and `castingFemaleNeeded` female slots from available actors, plus the director slot if requested.
- The director slot lives in **Step 1**, not Step 2 (`28ca642`).
- The director picker draws from the **full available pool**, and **excludes actors already confirmed in Step 1** (`14b8fe8`).
- `step1Complete` requires targets set, all gendered slots filled, and the director resolved.

**4. שלב 2 — שיבוץ לתרחישים.** Disabled and dimmed until Step 1 is complete (*"יש להשלים את שלב 1 לפני שיבוץ לתרחישים"*). Dropdowns draw **only from Step 1 confirmed actors**. Slots are organised per scenario × room, gendered per `maleActorsNeeded` / `femaleActorsNeeded`. Within a room cell the male and female pickers form two labelled groups — one coloured word each, and every picker tinted to its gender (§6.7).

`castingComplete = step1Complete && step2Complete`

### 7.4 Edge cases

- **All scenarios cancelled after casting was sent:** Step 2 shows *"אין תרחישים פעילים"* in gray rather than `X/0` in amber, and `step2Complete` returns **false** — 0/0 is explicitly not complete.
- **Some scenarios cancelled:** Step 2 slots update to reflect only active scenarios; ליהוק reverts to incomplete until the remaining slots are filled.
- Castings for cancelled scenarios are excluded from the filled count so orphaned slots don't inflate progress.
- **Scenario actor counts changed after casting was sent:** the castings whose slot no longer exists — `slotGender` MALE with `slotIndex >= maleActorsNeeded`, and the female mirror — are **deleted**, and the workshop's status is re-evaluated. A slot is identified by (scenario, room, `slotGender`, `slotIndex`), and the Step 2 grid renders slots from the *current* counts only, so a row left behind by a change was unreachable from the UI while still counting toward `castingProgress`: flipping a scenario from one שחקן to one שחקנית left the workshop reading ליהוק הושלם and sitting at מוכן while the Caster saw an empty slot. Before this, a counts-only edit did not re-evaluate status at all.
- The same actor may not appear twice in the same scenario + room, but may appear across different scenarios and rooms.

### 7.5 Live and reversible

No draft state, no confirmation step. Changes save immediately. Removing an actor reverts casting status, and — because that can regress READY → SPECIFIED — the client calls `router.refresh()` to invalidate the Next.js router cache so the workshop table doesn't show stale data. `[code]`

### 7.6 Caster change alerts

Banners on the ליהוק landing and detail pages, driven by `CastingChangeLog` (see §3.12). Amber for informational, red for cancellations. Dismissal is per-user via localStorage plus the DB flag.

On the **landing page** these carry the same two floors as every other event banner — nothing older than 14 days, nothing older than the viewer's account (§4.7.1), applied in the `/api/lihukim` query. On **`/lihukim/[id]`** they do not: there the Caster is working that workshop and needs its full history of changes, whatever their age.

**The banner is the message; the table shows only a locator.** The ליהוק column on the landing page carries a single coloured dot — **red** when actors are already confirmed or cast (`castingStarted`, so there are people to re-contact), **amber** otherwise. It cannot appear without a matching undismissed banner above it, since both read the same dismissal set, so it says nothing more than *"this is the row that banner is about"*. `[code]`

> **Do not encode the change type in the marker.** The column previously carried three marks — an amber `⚠` for room added/cancelled, and an amber or red `!` for everything else — so glyph shape meant *kind of change* and colour meant *urgency*, with no labels and no tooltips. Nobody could read it, and all of it duplicated a banner already on screen. One dot replaced the lot.

### 7.7 Casting state outside the Casting page

> Source: `src/lib/casting-progress.ts` — one computation, used by both the workshop table (§8.2) and Workshop Detail (§8.4). Covered by `npm run check:casting`. `[code]`

**The Tech's screens report five states and no number.**

| State | Condition | Workshop table | Workshop Detail |
|---|---|---|---|
| **Not needed** | no active scenario asks for an actor and no director requested | `—` gray, tooltip **אין צורך בליהוק** | *(nothing — and no condition-2 row in the readiness checklist, §4.3)* |
| Not started | `castingSentAt` empty | `—` gray | *(nothing — the שלח לליהוק button is the state)* |
| **Blocked** | the confirmed pool no longer covers the scenarios (§7.2.1) | **⏳! red** | **⏳! הליהוק חסום — חסרים שחקנים מאושרים** red |
| In progress | sent, not complete | ⏳ amber | **⏳ הליהוק בתהליך** |
| Complete | every Step 2 slot filled | ✓ green | **✓ הליהוק הושלם** |

**Not needed outranks everything, `started` included.** A workshop whose actor counts were later zeroed out keeps its `castingSentAt`, and a send it no longer needs must not leave it reading as in progress forever. The badge draws the same grey dash as *not started* — there is nothing to act on in either case — but carries its own tooltip, because they are different facts: `טרם נשלח לליהוק` on a workshop that will never be sent is exactly the sentence that made this read as an outstanding task nobody could clear.

**Blocked outranks complete, deliberately.** The old casting still fills the old slots, so the count can read full while the pool no longer covers the current scenarios. A green ✓ there tells the one person who can fix it that there is nothing left to do. The ⏳ carries an `!` rather than being replaced: the casting genuinely is in progress, *and* it is stuck. A bare hourglass reads as "someone else has this", which is the one thing it must not say to the person who has to unstick it.

`complete` mirrors READY condition 2 (§4.3) exactly, and the readiness checklist reads the same value, so the two halves of Workshop Detail cannot disagree. The checklist's condition-2 line carries the same states in words: `ליהוק` (with the existing *← ממתין לשליחה לליהוק* hint) · `הליהוק בתהליך` · `ליהוק הושלם` · `ליהוק חסום — חסרים שחקנים מאושרים` with a red `!` mark and a *← יש לעדכן את המספרים ולשלוח מחדש* hint.

> **Being blocked is not itself a READY condition.** It changes what the screens *say*, not whether the workshop qualifies for מוכן. In nearly every case it does not need to be: the change that blocks the pool also empties a slot, and condition 2 fails on its own. The narrow gap — blocked but still slot-complete — is left open on purpose rather than quietly widening the gate on live workshops. Revisit if it shows up in practice.

The state is one function, `castingState()` in `src/lib/casting-progress.ts`, called by the workshop list route and Workshop Detail, so the table and the page cannot drift apart.

**When the Tech wants detail she expands it.** The ליהוק section's הצג שחקנים panel already shows the real thing, room by room — `חדר 1: Joe, Mary | חדר 2: Joe + חסר`, with `חסר` in red and a `במאי/ת:` line above. That is the only casting view on this page she can act on, and it needs no summary number in front of it.

> **Do not put a fraction on these screens.** Three attempts failed, each for a different reason, and the reasons are structural:
>
> - **The Caster's slot count** (per-scenario needed × active rooms) reads `0/6` for a workshop needing two actors across three rooms. Correct for the Caster, meaningless to everyone else.
> - **Step 1 confirmations** (`COUNT(WorkshopConfirmedActor)` over the requested count) showed a green *"all actors confirmed"* on a workshop where nobody had been assigned to a room yet — casting plainly unfinished, the page saying it was done.
> - **The requested actor count as a denominator** produced people who cannot be cast. `castingMaleNeeded` / `castingFemaleNeeded` are typed by hand at שלח לליהוק and never reconciled against per-scenario needs — legitimately so, since actor availability can mean three bodies are needed to fill four slots. A Tech asking for 3 where the scenario needs 2 made the third person uncastable, and excusing them as already-done displayed **1/3 the instant casting was sent**.
>
> Slots, confirmations, and requested bodies are three different cardinalities over the same workshop, and no single fraction reconciles them. The Tech does not need one: she needs to know whether casting is done, and if not, who is missing from which room.

---

## 8. Screens

### 8.1 Login — `/login`

Email + password. No self-service registration; accounts are Manager-created. No "forgot password" in v1 — users contact the Manager. Generic error on failure ("incorrect email or password") without revealing which field was wrong. On first login with a temporary password, forced redirect to `/change-password` before any other screen. `[code]`

**Landing page is role-aware.** `homePathFor()` in `src/lib/roles.ts` decides where a user starts: **Caster → `/lihukim`**, every other role → `/sadnaot`. A user holding several roles lands on the first match in that order, so a Manager who also casts still starts on the workshop table. The login screen, `/change-password`, and the root `/` redirect all read the same function; an explicit `?callbackUrl=` still wins over it. `[code]`

### 8.2 Workshop Table — `/sadnaot`

Primary landing page for Manager, Tech, Feedback Documenter, and Facilitator.

**View filter — three pills, one active:** `עתידיות + פתוחות` (default) · `עברו ונסגרו` · `הכל`

**Columns as built** (right to left): `[code]`

| # | Header | Notes |
|---|---|---|
| 1 | תאריך | DD.MM.YY, sortable |
| 2 | ארגון — קבוצה | Sortable. Org name is a clickable link. (The tentative `?` badge sits beside the date in column 1, purple — §4.9) |
| 3 | חד׳ | Room count |
| 4 | סטטוס | Colored pill, sortable |
| 5 | ליהוק | X/Y — **Step 1 numbers** (see below), plus a 🎬 marker when a director is requested |
| 6 | שובצו מתחקרים | X/Y |
| 7 | תרחישים | Written state |
| 8 | משוב משתתפים | ✓ / ⚠ / `—` — see below |
| 9 | מצגות | X/Y |
| 10 | מכתבים | X/Y — staffed active rooms only (§4.5) |
| 11 | הזנת פידבק | ✓ / ✗ |

> **Resolved conflict — important.** The original spec and the design spec each specified a *different* column list, and **the built table matches neither**. Notably there is **no כותבת (author) column** and **no separate איתור צרכים column** — needs-assessment state is conveyed by the status pill itself. The list above is what exists and is authoritative.

**The ליהוק column carries no number** — `—` before casting is sent, ⏳ while it is under way, ✓ when every Step 2 slot is filled. See **§7.7**, including why a fraction does not belong here. `[code]`

**The משוב משתתפים and הזנת פידבק columns are unrelated to each other, and only one of them is about casting.** `[code]`

- **משוב משתתפים** is the participants' Google Form — ✓ once `feedbackFormAdded` is ticked, ⚠ while it is outstanding, `—` only where nothing is owed: a **סדנה חדשה**, which owes only its needs assessment, and a cancelled workshop. **It has nothing to do with casting** and must never be gated on it — the form is owed from the moment the needs assessment is done, whether or not a single actor has been cast.
- **הזנת פידבק** is the feedback the documenter writes *about the actors*, so it is gated on casting — but on actors **actually cast into active rooms** (plus the director, if one was cast), never on the theoretical slot count from scenarios × rooms. `—` when no one is cast, ✓ when every expected record has text in at least one aspect, `⚠ N` otherwise. Matches the `feedbackExpected` the Workshop Detail page shows (§8.4).

**Badges:** `⏳ ממתין לליהוק לחדרים` · `⏳ פידבק חסר` · `⚠ תאריך עבר ולא בוצע איתור צרכים` (red, under the status pill).

**Readiness alert (§4.8).** A workshop a week or less away and not yet מוכן gets three marks on this page, each impossible to miss: `[code]`

1. **A red panel above the table**, listing every such workshop — day count (`היום` / `מחר` / `בעוד יומיים` / `בעוד N ימים`), date, org — group, and a white chip per unmet condition (`מצגות`, `ליהוק`, `טופס משוב`, `מספר משתתפים`, `אישור חדר חיצוני`, or `איתור צרכים` for a סדנה חדשה). Outstanding משימות נוספות (§4.3.1) are added as a **single count chip** — `ועוד N משימות נוספות` — never as individual task names: this panel renders a row per workshop, and three named tasks per row turned it into a wall of chips. The Workshop Detail banner is where the next few are named (§8.4). Each row clicks through to the workshop. Sorted most urgent first. **Manager and Tech only** — they are the ones who can act. The panel ignores the view/date filters: it is an alarm, not a view of the table.
2. **The row itself is tinted red**, and carries a solid-red badge under the status pill: `🚨 בעוד N ימים — לא מוכן` (`— טרם בוצע איתור צרכים` for a סדנה חדשה). Shown to **all roles**, since it is a property of the row rather than a call to action.
3. **A filter pill**, `🚨 לא מוכנות לשבוע הקרוב`, narrowing the table to exactly that set. Not persisted between visits.

**Tentative workshops (§4.9).** An open tentative workshop's row is tinted light purple. From 14 days before its date, and after it, the tint deepens and a solid-purple badge under the status pill reads `❓ בעוד N ימים — לא אושרה, לאשר או לבטל` (`התאריך עבר` once past). A **`❓ טנטטיביות`** filter pill narrows the table to open tentative workshops. When any decision is due, the pill carries a count, `N להחלטה`. That count is the roll-up: there is no panel above the table, because the purple rows are the reminder. Shown to **all roles**, like the red row. Red and purple never meet on one row, because a tentative workshop raises no readiness alert. `[code]`

The first badge filters on **Step 2** completeness (`castingFilled < castingTotal`) — deliberately a different measure from the column beside it, hence the explicit לחדרים in the label. Without it the filter would appear to contradict the badge: a row can be returned as "pending" while its ליהוק column reads `2/2`.

The **`⏳ פידבק חסר`** toggle narrows the table to workshops with at least one expected feedback record still unwritten. Since feedback stopped holding a workshop open (§4.5) that set is mostly `סגור`, which the default view hides — so turning the toggle on from `עתידיות + פתוחות` moves the view to `הכל`. `[code]`

> A fourth toggle, `הסתר סדנאות שממתינות רק לפידבק`, was removed with that change. It hid rows in `בתהליך סגירה` whose מכתבים were all in and whose feedback was outstanding — a state that no longer exists, because such a workshop is now `סגור`. Its `localStorage` key `simcrm:hide-feedback-only:<userId>` is dead and may still sit in users' browsers; nothing reads it.

Cancelled workshops: strikethrough, dimmed, collapsed at the bottom, visible only under `הכל`. Sort and filter controls added in session 18. `[code]`

### 8.3 New Workshop — `/sadnaot/new`

**Manager only** — Tech cannot create workshops despite holding workshop edit rights.

Fields: organization (searchable picker + inline "ארגון חדש?" link) · participant group (free text, creates the group on save) · date* · start time* · end time* · מספר חדרים משוער* · location type (מרכז / חיצוני / **זום**) · author (Facilitator-role dropdown) · tentative toggle · director-requested toggle · notes.

- **Ticking טנטטיבית shows a hint**: with no date yet, enter the date by which a decision is due, and a reminder to confirm or cancel appears two weeks before it (§4.9). The same hint appears in Workshop Detail's edit form when the box is newly ticked. `[code]`

- **The organization field is a combobox, not a `<select>`** — `src/components/OrgCombobox.tsx`. The list is **alphabetical by Hebrew collation** (`localeCompare(…, "he")`, city as tie-break), sorted client-side: `GET /api/irgunnim` orders by most recent workshop, which is the right default for the organizations table and the wrong one for a picker. Typing filters by **substring, not prefix** — `אב` keeps every org containing `אב` anywhere in its name or city, so `מכללת אבן ספיר` is reachable without knowing it starts with `מ`. Quotes, gershayim and hyphens are ignored on both sides of the comparison, so `ביס` finds `בי"ס`. The matched run is highlighted, the list caps at 100 rendered rows with a "type to narrow" footer, and arrow keys / Enter / Escape work. The pure ordering and matching live in `src/lib/org-search.ts`, checked by `npm run check:orgsearch`. The field is not a native `required` control any more; submission is gated by the button's own `canSubmit`, which already demands an organization. `[code]`
- **חיצוני** reveals an address field; **זום** reveals an optional meeting-link field. Switching type clears the previous value. `[code]`
- Saves with status `סדנה חדשה` and navigates to Workshop Detail. `[code]`
- **An exact duplicate is refused** — same participant group, same date, same start time, and the existing workshop not cancelled. `POST /api/sadnaot` answers `409` with the existing workshop's id, and the form shows the error with a `לסדנה הקיימת` link. **Deliberately this narrow:** two different groups from one school at the same hour (teachers and administrators, say) are a legitimate booking and go through. A cancelled workshop does not block its replacement. `[code]`
- **A failed save says so and re-enables the button.** A network error or non-JSON error page shows a message that also warns the workshop may have been saved anyway — before, it left the form on `שומר...` indefinitely. `[code]`
- A live preview panel mirrors the form as it is filled. `[spec]`

### 8.4 Workshop Detail — `/sadnaot/[id]`

Two-column layout: right (~65%) content sections, left (~35%) checklist sidebar.

> **Resolved conflict:** the original spec explicitly said *"No sidebar panel for background details."* The design spec overrode this with a two-column layout. **The two-column layout is what was built.**

**On a phone** (below `md`) the page keeps every section and every control, stacked: the header card's details drop to one column, the scenarios table turns into one card per scenario (topic, model and requirements full width, then נכתב and the actions on one line), and the שליחה לליהוק overlay narrows its padding. Editing works there, including a scenario's actor counts, but it is not optimised for touch — the page is mainly read on a phone. `[code]`

**Readiness alert (§4.8).** When the workshop is a week or less away and not yet מוכן, a red banner sits at the **top of the banner stack**, above the postponement, room-cancelled and room-added banners: `[code]`

> 🚨 הסדנה בעוד N ימים ואינה מוכנה
> חסר: `מצגות` `ליהוק`
> משימות נוספות: `הוזמן בתיקתק` `נפתחה קבוצת וואטסאפ` `שמות התקבלו` `+3 נוספות`

Visible to **everyone who can open the workshop**, Manager and Tech included — like every other banner on this page, it is not role-gated. It has no × button (§4.8). The two rows are independent: either may be absent when that half of the gate is satisfied. The minor-task row names at most three, in catalogue order, and the trailing `+N נוספות` (or `פתח` when nothing is hidden) opens the משימות נוספות overlay. The **readiness checklist** in the header card turns red to match, so the banner's chips and the checklist's `○` items are the same list read two ways. Both are computed from live page state, so ticking the last missing condition clears the alarm immediately, without a reload.

**משימות נוספות overlay (§4.3.1).** `[code]` The checklist's sixth line is `משימות נוספות (x/y)` and nothing else — **no preview of the next task.** Naming one while four were outstanding read as though that were the only one left; the `x/y` already says how much remains and the overlay is one click away for what. The line is a button; so is a standalone chip shown for the statuses that have no checklist (`סדנה חדשה`, `בתהליך סגירה`, `סגור`) — a Tech books תיקתק long before איתור צרכים is marked, so the list must not be reachable only from `בוצע איתור צרכים` / `מוכן`.

Inside the overlay, a task that does not apply is **absent with no explanation** — a מרכז or זום workshop shows five rows and no line about תיקיות ואביזרי תפאורה. A task that does not apply is not news.

The chip's colour is **graduated by date**, not flat red: green when complete, red inside 7 days (the same `READINESS_ALERT_DAYS` boundary as the alert, so the chip reddens exactly when the banner appears), amber from 8 to 14 days, and grey beyond that or once the date has passed. Every task here blocks READY, but a workshop three months out with nothing ticked is normal, and colouring that red teaches the Tech to ignore red. A past-dated workshop therefore shows a quiet grey `0/6` rather than a permanent alarm. A **tentative** workshop's chip stays grey at any date (§4.9).

**Decision reminder (§4.9).** A tentative workshop within 14 days of its date, or past it, shows a purple banner at the top of the banner stack: *❓ סדנה טנטטיבית — לא אושרה. יש לאשר או לבטל*. The line under it gives the date and how far away it is. Once the date has passed it says the workshop will not close by itself until it is confirmed. The header's `?` badge reads `? טנטטיבית`, in purple. `[code]`

The overlay lists the applicable tasks numbered in catalogue order with a checkbox each. **Each box saves on the tick** — no שמור — but the write is awaited and the checkbox renders the server's value, because ticking the last one flips the workshop to `מוכן` and an optimistic box would race the status change. Manager and Tech may tick; a frozen or cancelled workshop shows the list read-only with the reason. For a non-EXTERNAL workshop the EXTERNAL-only task is simply absent (see above).

**Right column:**
- **תרחישים** — columns: נושא · **מודל סימולציה** · דרישות שחקנים (with per-scenario male/female counts) · נכתב · actions. Actor requirements are **required** when adding a scenario (`7b59553`). An author must be set before scenarios can be added (`b628323`).
  - **No scenario-name column or field**, on the table, the add form or the row edit form. See §3.7 — the name is unknown at specification time, so it was always empty.
  - The **מודל סימולציה** selector is editable by Manager and Tech under the existing "Scenarios — create/edit" permission, and saves on change independently of the row's edit form. Empty state is a neutral placeholder — *"מודל טרם נבחר"*, not an error. It is enforced only at שלח לליהוק (§7.2), never at the card level, and never locked.
  - **אפשר לשנות את סדר התרחישים** — a checkbox above the table, `scenarioOrderFlexible` (§3.5). Unticked (the default) means the scenarios run in the order listed; ticking it is the deliberate act that permits varying that order. Editable by Manager and Tech under the same "Scenarios — create/edit" permission, saving on change. **Rendered only when the workshop has two or more non-cancelled scenarios** — with one scenario the question is meaningless, so the checkbox is absent rather than disabled. Cancelling scenarios back down to one hides it without clearing the stored value, which is harmless because nothing else reads the field. **Purely internal bookkeeping: it does not propagate to the casting panel, the calendar, Facilitator-facing views, or any generated document, and it does not affect the READY conditions.**
- **חדרים ושיבוץ מתחקרים** — one card per room: room number, facilitator (or red *"לא שובצ/ה"*), `?` badge if tentative, ✓ מצגת, ✓ מכתב, soft-cancel link. PPT checkbox disabled until facilitator assigned **and** all scenarios written (lifted in CLOSING).
  - **מצגות מתחקרים** — a button beside the card's heading, **Manager and Tech**, opening the facilitator-deck screen for this workshop (`/matzgot?workshop=<id>`, §14 F-06). Disabled, with the reason on hover, while the workshop has no active scenarios or no assigned facilitator; absent once it is cancelled. `[code]`
- **ליהוק** — one state line and the collapsible actor list. Once casting has been sent: **⏳ הליהוק בתהליך** or **✓ הליהוק הושלם** (§7.7), beneath the existing `נשלח לליהוק ✓ <date>`. No fraction, and no separate director line — the director is inside `complete` and appears in the expanded list. הצג שחקנים expands to the room-by-room detail, which is where the Tech actually reads what is missing.
- **משוב משתתפים** — the auto-generated Google Form string with a copy button, a **לינק למשוב** link, and the confirmation checkbox. The link opens the participants' feedback form in a new tab, so the copied string can be pasted straight in. It is a **single standing form shared by every workshop**, so the URL is a hard-coded constant in the page, not a per-workshop field; it is shown to every role and is not gated on the string existing.
- **חדר** — the physical-room multi-select (חדר 1 · חדר 2 · חדר 3 · חדר אחר), in the header card below the workshop fields, **shown only when the location is מרכז**. Any combination allowed, **Manager and Tech**, saving on each change rather than behind a שמור button. Selecting **חדר אחר** reveals the free-text `otherRoomNotes` area and the **חדר אושר** checkbox beside the picker. See §3.6.1.

**אימון שחקנים** (§3.5.1) is a full-width line in the header's read grid: *אימון שחקנים: 7.5.26 · 08:00 · במרכז*, a grey *(ברירת מחדל)* when nothing is overridden, and *טרם הוזן* in grey on a legacy workshop. **Manager and Tech** get an עריכה link opening the editor in place — date, time, *אימון בזום* (ticked and locked on a זום workshop), *החזר לברירת מחדל* — saved by its own שמור, outside the header form. Read-only once frozen or cancelled. `[code]`

**מספר משתתפים משוער** sits beside חדרים in the header's read grid as an inline input that saves on blur rather than behind the header form's שמור button. It is **Manager and Tech**. Empty renders as `—` for read-only viewers, not an error; it is enforced only at the READY check (§4.3).

**Left sidebar:** רשימת תיוג split into **ידני** (real checkboxes) and **אוטומטי** (status lines, no checkboxes) · הערות · פרטי רקע · a full-width **"הזנת פידבק לסדנה זו"** button.

**Editability:** all top-level fields editable by **Manager and Tech** before CLOSING; frozen after. The header form (עריכה on the header card) covers date · מספר חדרים · start/end time · location type and its conditional address / meeting-link field · טנטטיב · במאי/ת נדרש/ת and its conditional הערות לבמאי/ת — one form, one שמור, identical for both roles. Workshop **cancellation** is a separate Manager-only action and remains available at every status.

**Auto-generated Google Form string:**
`[date] - [group name] - [org שיוך פדגוגי] - [topic1, topic2, ...]`
Example: `6.5.2026 - מתנדבים באים לטוב - מנח"י - שיחה מורכבת`
The third element is the org's **שיוך פדגוגי**, not the org name. `[spec]` — corrected in v1.3 changelog.

### 8.5 Casting — `/lihukim` and `/lihukim/[id]`

See §7. The landing page lists workshops sent to casting, with change-alert banners and a room-cancellation warning badge. It is the **Caster's landing page after login** (§8.1).

**אימון שחקנים (§3.5.1).** The landing table has an **אימון** column beside תאריך — the training's time, its date only when it is not the workshop's own day, and its place beneath; *טרם הוזן* in grey on a legacy workshop. On a phone the column is dropped and the same lines sit inside the date cell, under the start time — a fourth column crushed the group names to a word per line. On `/lihukim/[id]` it is a highlighted line directly under the 📋 דרישות הסדנה header, **outside** the collapsible body so it stays on screen with the requirements folded away. `[code]`

**Two independent filter pills, both toggleable:** `סדנאות עתידיות בלבד` (**on** by default; date-only comparison, a workshop happening today still counts as upcoming) and `ממתינות בלבד` (**off** by default). They stack — each only narrows the list. **Both choices persist per user in `localStorage`** (`simcrm:lihukim-filters:<userId>`), so the defaults apply only until the user first touches a pill; the same idiom as the workshop table's feedback-only toggle (§8.2). The default therefore shows every upcoming workshop *including ones already fully cast*, because a finished casting is not a closed one: rooms get added, actors drop out, and the Caster edits it. `ממתינות בלבד` was the sole filter and defaulted on, which hid exactly those workshops. `[code]`

**ייצוא פעילות שחקנים** — a button beside the filter pills, **Manager and Caster** (`CAN_EXPORT_ACTOR_ACTIVITY`, enforced in `GET /api/lihukim/export`). It opens a dialog to choose the period and downloads one Excel file; see §14 F-05 for what it contains. `[code]`

### 8.6 Calendar — `/luach`

Open to **all roles**. Views: שבוע / שבועיים / חודש (default חודש). Prev/next navigation with a "היום" button; the anchor date persists in localStorage. `[code]`

Each block shows org — group, room count, the selected **physical room(s)**, and facilitator first names (*"לא שובץ"* in red if unassigned), with a left border in the status colour. Cancelled blocks have distinct styling. **Open tentative workshops are purple with a dashed border**, whatever their status, so a date held for a decision is not mistaken for a booking (§4.9). Clicking a block opens Workshop Detail. Clicking an empty day cell opens the new-workshop form with the date pre-filled. `[spec]`

Within a day cell, blocks are stacked in **start-time order**. This is ordering only — the calendar has no hour grid and blocks are not positioned or sized by time. `[code]`

**Room clash marking.** When two workshops on the same day book the **same numbered room** (חדר 1/2/3) at overlapping times, both blocks get a red `!` badge, a red ring, and the offending room label turns red with a `⚠` — tooltip *"חדר בהתנגשות לו״ז"*. Only the colliding room is marked, so a workshop booking חדר 1 + חדר 2 that clashes on חדר 1 alone shows חדר 2 normally.

- **חדר אחר never clashes** — it is free text, so two of them are not necessarily the same place.
- Overlap is half-open: a workshop ending 18:30 and one starting 18:30 do **not** clash.
- Cancelled workshops are excluded. Non-מרכז workshops carry no rooms at all, so they cannot clash.
- Clashes are computed over **all** workshops, not just those passing the facilitator filter — a clash with a hidden workshop is still a clash.
- This is **advisory only.** It does not block saving and is not a READY condition; a double-booking is a real scheduling fact to surface, not something to refuse to record. `[code]`

**The physical-room line** is omitted when nothing is selected or the workshop is not at מרכז. Rooms 1–3 render as their labels; **חדר אחר renders its `otherRoomNotes` free text** when there is any, falling back to the plain label when the text is empty — on the calendar the actual location is the useful detail. The line truncates to one line, with the full text on hover.

**Below `lg` (phones and portrait tablets) the grid becomes a list.** The same range — שבוע, שבועיים or חודש, with the same navigation and facilitator filter — renders as a list of days, each a `יום D.M.YY` heading with its blocks underneath at full width (two per row on a tablet). **Every day in the range is listed**, in order — a day with no workshops is a single muted line, `יום D.M.YY  אין סדנאות`. Skipping empty days was rejected: the next heading then reads as the following day. Today's heading carries a `היום` tag. Seven columns at that width cut the group and facilitator names short, which is the information the list exists to show. Block content, clash marking and click-through are unchanged. `[code]`

> A timezone date-offset bug was fixed in `96568d9`; arrow directions were corrected for RTL in `56d0597`. `[code]`

### 8.7 Actors — `/shakhanim`, `/shakhanim/[id]`, `/shakhanim/new`

**List:** name search, gender filter, sortable columns. Gender and specialties columns are **hidden on mobile** (`48ca0ea`). The language filter was **removed** in session 18 (`ec88539`). `[code]`

**Profile:** two-initial avatar, name, contact details, languages, specialties, canDirect, last-active date. Feedback history table with a **תפקיד** column (distinguishing room feedback from director feedback) and per-aspect RAG dots, expandable to reveal free text. Development log below. CSV export button.

Feedback history and the development log render **only for Manager and Feedback Documenter** — Tech and Caster do not see these sections at all.

**Feedback delete is Manager-only** (§5.2). A 🗑 control sits at the end of each feedback row and renders for Manager alone — the Feedback Documenter sees the same table without that column. It is a **hard delete**: `DELETE /api/feedback/[id]` removes the row, there is no soft-delete flag and no undo, so a confirmation dialog naming the date and organisation is shown first. The route then calls `checkAndAdvanceStatus()` on the record's workshop, which can regress it CLOSED → CLOSING (§4.4). Permission is enforced in the route, not only by hiding the control. `[code]`

> **Deliberately excluded:** the design spec's left-column "סיכום היבטים" aggregate RAG bars. The per-feedback dots above are the intended level of detail — **no statistical aggregation over an actor's feedback is to be built.** See §12.

### 8.8 Feedback Entry — `/feedback`

Accessed from the Workshop Detail sidebar button, or from an actor profile. Enabled for workshops in CLOSING and CLOSED. A closed workshop is still fully open to feedback entry — closing has never gated it, and since §4.5 it is the normal case rather than the exception. `[code]`

Sequential dependent selection: **סדנה** → **מתחקר/ת** → **שחקן**. The room is always presented as the **facilitator's name**, never the room label — the room is an implementation detail.

Four aspect cards, in fixed order, each with a three-button RAG selector (חמור / במעקב / תקין) and a free-text area whose **border** reflects the selection:

1. **התכוננות לסדנה** — האם קרא/ה את התרחיש? שלח/ה שאלות מוקדמות? ציין/ה פרטי תלבושת חסרים מספיק זמן מראש? הגיע/ה לאימון מוכן?
2. **השחקן כסימולטור** — האם הגיב/ה באמינות? קידם/ה את המתאמן לעבר נקודות התחקיר? נצמד לרפליקות? ידע מתי לרכך ומתי לאתגר?
3. **שיקוף** — עמד/ה במסגרת הזמן? דיבר/ה מתוך הדמות בלבד? ניסח/ה חוויה רגשית? נמנע/ה מהמלצות?
4. **התנהלות מקצועית** — הגיע/ה בזמן? תלבושת מלאה? זמין/ה לאורך הסדנה? נשאר/ה עד שחרור רשמי?

> **Changed from spec:** the subtitles above are the implemented wording — shorter than the original spec's. The original also specified 5-minute and 48-hour specifics that were trimmed. `[code]`

**Director feedback** is supported: a director record carries `roomId = null` and appears in the flow alongside room-based actors. `[code]`

A feedback card counts as complete only when at least one aspect has text.

### 8.9 Organizations — `/irgunnim`, `/irgunnim/[id]`, `/irgunnim/new`

**List:** search, שיוך פדגוגי filter, שיוך תקציבי filter, sort. Org cards show name, both שיוך pills, POC + city, workshop count, last workshop date, and clickable group pills. No AI-generated notes. `[spec]`

**The list is alphabetical by default** — Hebrew collation on the name, city as the tie-break. סדנה אחרונה and מספר סדנאות remain as alternative sorts and fall back to the same alphabetical order for ties. Group pills within a card are alphabetical too. `[code]`

**Duplicate organization names are warned about, never blocked.** Two schools really can share a name in two cities, so the check is advisory at every point: `[code]`
- While the name is typed — on `/irgunnim/new`, in the inline new-org drawer, and in the detail page's edit form — an amber panel names the organizations already on file that it matches, each a link, and suggests adding a group to the existing one instead.
- `POST /api/irgunnim` and `PATCH /api/irgunnim/[id]` refuse an **exact** match once with `409`; the form resends with `allowDuplicate: true` and the button reads *יצירה בכל זאת* / *שמירה בכל זאת*. Typing a different name clears the confirmation.
- Organizations that share a name carry a **שם כפול** badge on the list, computed across all organizations rather than the filtered page, so a search that hides one copy does not hide the badge.

Matching folds away the punctuation staff type inconsistently (`ביס` = `בי"ס`), and has two tiers: `exact` (the names differ only in that punctuation) and `contains` (one name's whole words sit inside the other — `אורט חולון` against `בי"ס אורט חולון`). Only `exact` triggers the `409`. `findDuplicateOrgs()` in `src/lib/org-search.ts`, checked by `npm run check:orgsearch`.

**Detail:** breadcrumb, both שיוך pills, edit button, "+ סדנה חדשה", details row (POC / city / both שיוך), plain notes field, total rooms summary, and one expandable section per participant group listing that group's workshops.

> **Cancelled workshops are excluded everywhere on these pages** — the list card's workshop count and last date, the detail page's room totals (סה"כ חדרים שבוצעו / חדרים מתוכננים), and each group row's count and last date. A cancelled workshop keeps its rooms, so without this an organization whose only workshop was cancelled reported a room done. Group rows' last date also skips future workshops (`0746270`); the list card's does not. `[code]`

**New Organization:** name*, city*, both שיוך fields* (mandatory), POC name/phone/email, notes. Reachable inline from the new-workshop form without losing entered data.

#### Deleting an organization — `DELETE /api/irgunnim/[id]`

**There is one action, מחיקת ארגון, and merging is what it does when the organization is not empty.** `[code]` Manager only (§5.2). The control sits at the foot of the detail page, away from עריכה — it is rare and irreversible, and the buttons at the top are pressed daily.

- **No participant groups** → a confirmation dialog naming the organization and city, then the record is deleted.
- **Has groups** → the request is refused with `409` and `needsMergeTarget`, carrying the group count, the live workshop count and the group names. The dialog then requires a destination organization, picked with the same `OrgCombobox` the new-workshop form uses, and re-sends with `mergeIntoId`. This is the same 409-then-resend shape as the duplicate-name warning above.

The merge runs in one transaction (`mergeOrganizationInto` in `src/lib/org-merge-tx.ts`), which re-reads both organizations inside the transaction so a group added meanwhile is not stranded:

1. Groups whose names match one on the destination are folded into it (§3.4); the emptied group is deleted.
2. The remaining groups have their `organizationId` repointed.
3. A trace is appended to the destination's notes — date, the deleted organization's name and city, and who did it — along with its notes and any point of contact the destination lacks. **There is no audit log, so this line is the only record that the deleted organization existed**, and the POC is otherwise the one field a merge would destroy outright.
4. The emptied organization is deleted. Both FKs are `ON DELETE RESTRICT`, so a group missed by steps 1–2 rolls the whole transaction back rather than stranding history.

> **The destination's שיוך תקציבי governs every workshop that moves**, including ones already delivered, so rooms can change column in טבלאות פיבוט (§8.12). The dialog names both values and says which wins when they differ. The annual **grand total** never changes — rows are per-workshop and a merge creates or destroys none.

Fold rules are pure functions in `src/lib/org-merge.ts`, checked by `npm run check:orgmerge`; the whole path is exercised against the test database by `npx tsx --env-file=.env scripts/verify-org-merge-e2e.ts`, which refuses to run against production and removes what it creates.

### 8.10 System Lists — `/nosim`

Titled **רשימות מערכת**. Two managed-list sections on one page, both following the same pattern: **נושאים** and **מודלי סימולציה**.

Manager edits; Tech views — Tech needs read access because both lists feed the scenario dropdowns. Add, rename inline, deactivate. **No hard delete.** Deactivated values stay on historical records but disappear from new dropdowns. Each value shows its scenario count. `[code]`

**The scenario count excludes what never ran** — cancelled scenarios, and scenarios belonging to a cancelled workshop, are not counted in either section. Scenarios in future workshops *are* counted: the number answers "is this value in use", not "how many times has it run". `[code]`

> The route stays `/nosim` — it predates the second section. `[code]`

**מודלי סימולציה is manually ordered.** Each active model has ↑/↓ arrows (Manager only) that move it one place; the resulting order is `SimulationModel.orderIndex` and is the order the model dropdowns on Workshop Detail use, so heavily-used models can be kept at the top and rare ones pushed down. A new model is appended at the bottom. Inactive models are not reorderable. Arrows rather than drag-and-drop, deliberately — the list is reordered rarely, and arrows cost nothing to maintain. `[code]`

> **נושאים is still alphabetical.** The ordering is opt-in per section (`reorderable` on `ManagedListSection`); only models asked for it. `[code]`

### 8.11 Facilitator Load — `/omas`

Manager only. Four time-window pills: שבוע / 2 שבועות / 3 שבועות / 4 שבועות.

Columns: מתחקר/ת | **תחקור** | **כתיבת תרחישים** | סה"כ | expand toggle. `[code]` — column names were renamed in `7b4ae2c`.

**No colour coding** — plain black numbers only. The original spec's Green/Yellow/Red thresholds were explicitly removed. Sorted by total descending; only active facilitators shown. Expanding a row lists that facilitator's workshops in the period, each clickable.

### 8.12 טבלאות פיבוט — `/yaadot`

Manager and Tech. Two views over one row set, switched by a month strip: a **סיכום**
grid for the year, and a **monthly** table with one row per workshop. `[code]`

The route is still `/yaadot` — only the label changed. It was *יעדי סדנאות* until
August 2026, and the four-row allocation table it showed is superseded by the
grid below.

Year selector starts at **2026–2028**, with a `+` button that adds the next year behind a confirmation (`87d2724`). `[code]`

#### חדרים לספירה — the capacity figure

The number that answers *how much capacity did this workshop use*. **Every
measurement of room usage against the annual allocation uses it — never a raw
room count.** `countedRoomsOverride ?? default`, where the default is:

| Workshop state | Default | Why |
|---|---|---|
| Not cancelled | count of active (non-soft-cancelled) `Room` records | — |
| Cancelled, `status == NEW` | **0** | cancelled before איתור צרכים; no work had been done |
| Cancelled, `status != NEW` | **1** | cancelled after איתור צרכים; scenarios were written and casting had begun, so a slot was consumed regardless of how many rooms were booked |

The rule lives in `src/lib/counted-rooms.ts` and is read from there by the grid,
the monthly table and the export, so the three cannot drift. `[code]`

> **Why there is no `preCancellationStatus` column.** Cancelling writes
> `cancelled = true` and never touches `status`; `checkAndAdvanceStatus()` returns
> early for a cancelled workshop (§4.3); and there is no un-cancel path — the only
> control declares *"פעולה זו בלתי הפיכה"*. `status` is therefore frozen at the
> instant of cancellation, permanently, **including on rows that predate this
> feature** — which is why the migration needed no backfill.

#### The ביטול column

Computed live from `cancelled` + `status`. Never stored as text, never editable,
and not something a Tech can blur by rewriting — which is why it is a column of
its own rather than a convention inside הערות.

| Condition | Label |
|---|---|
| `cancelled && status == NEW` | **מבוטל** |
| `cancelled && status != NEW` | **בוטל לאחר איתור צרכים** |
| not cancelled | *(empty)* |

`pivotNotes` renders alongside it, never merged into it. The §4.7 strikethrough
applies to the whole row.

> Cancelling from **CLOSING** stays permitted and is routine, not an anomaly: a
> workshop auto-advances to CLOSING the moment its date passes, so a group that
> cancels on the morning of the event produces one every time. §4.7 records that
> this capability was added for exactly that case. Such a row counts 1 and reads
> *בוטל לאחר איתור צרכים*, which is correct. CLOSED is the genuinely odd case; it
> is left permitted, and the override handles it if it ever appears.

#### Annual view — סיכום

**12 month rows × 4 שיוך תקציבי columns**, then סה"כ, יעד שנתי and נותרו.
Modelled on the centre's own Excel workbook, which staff already read.

- Each cell sums **חדרים לספירה** for that month and category.
- Column headers use the **full** `TAKZIVI_LABELS` — עובדי הוראה, not עו"ה. The
  centre's own workbook abbreviates; the CRM deliberately does not, since the
  export goes to readers outside the centre who do not know the short forms.
- Months still ahead render dimmed. Beneath the table: **סה"כ נכון ל‑DD.MM**, counting
  only workshops that have already happened.
- **נותרו** = יעד שנתי − סה"כ. Red when negative, rendered `-9` not `9-`.
- Editing **יעד שנתי** requires the explicit confirmation flow; the pen sits on the
  row label. **Manager only** — enforced in the route handler, not just hidden in
  the UI. All years default to 0.
- Clicking a month row opens that month.

#### Monthly view

Columns: תאריך | שם הקבוצה | מודל | חדרים בפועל | חדרים לספירה | שיוך תקציבי | ביטול | הערות

- **שם הקבוצה** — `Organization.name - ParticipantGroup.name`.
- **מודל** — distinct `SimulationModel` names across active scenarios, in
  `orderIndex` order, comma-separated. A scenario with no model set contributes
  nothing.
- **חדרים בפועל** — active room count. Informational and read-only; a workshop
  cancelled after איתור צרכים shows בפועל 3 / לספירה 1, and the ביטול column says why.
- **חדרים לספירה** and **הערות** (`pivotNotes`) — Manager and Tech, edited inline,
  saved on blur, no confirmation. Clearing חדרים לספירה drops the override and
  returns the row to its computed default; an overridden cell is styled distinctly.
- **שיוך תקציבי** — from the organization, read-only.
- Every workshop dated in the month appears, any status, cancelled included, sorted
  by date then group name.
- Totals: a row summing חדרים לספירה, with the four per-category subtotals beneath.
- **No שחקנים, no השתלמות.**

A postponed workshop moves with its date and leaves no trace in the original
month — deliberate, and a difference from the Excel workbook, which kept the row
in place at 0.

#### Export

Annual only, a real **`.xlsx`** with RTL sheets — not CSV, which opens badly in
Excel in Hebrew and carries no column widths or totals formatting. Scope is chosen
at export time:

| Scope | Contents |
|---|---|
| **סיכום בלבד** | one sheet — the annual grid. Filename `טבלאות פיבוט סיכום <year>.xlsx` |
| **מלא** | סיכום + 12 monthly sheets. Filename `טבלאות פיבוט כולל חודשים <year>.xlsx` |

Monthly sheets carry תאריך · שם הקבוצה · חדרים לספירה · שיוך תקציבי · ביטול · הערות —
no חדרים בפועל, no מודל. Cancelled rows are struck through there too. Manager and
Tech. Built with `exceljs`. A monthly-only export was considered and deliberately
left out.

> **Resolved conflict:** the original spec said to display `—` when allocation is 0. The design spec said display `0` and show the real negative number. **The design spec's version is correct.**

### 8.13 Users — `/users`

Manager only. Table of all users: name, email, roles, active status. New-user form with name, email, roles (multi-select), temporary password. Row click to edit, deactivate, or reset password. Deactivated users shown dimmed at the bottom, excluded from assignment dropdowns, but retained on historical records. `[spec]`

### 8.14 Settings — `/settings`

Manager only. Google Drive connection, backup status display, and manual backup. See §9.

**תבניות מצגת** — every active facilitator, with their deck template: upload (*העלאה*), replace (*החלפה*), download and remove (*הסרה*). Under each template, the tokens found in it; in red, tokens the engine does not know (usually a typo — they come out empty); in amber, expected tokens it lacks (fine when deliberate). Removing a template leaves the decks already made from it. §14 F-06. `[code]`

---

## 9. Backup System

> Sources: Claude.ai conversation #2 (the spec) and `src/lib/backup.ts` + `vercel.json` (the implementation). **These diverge in several places** — divergences are flagged.

### 9.1 Authentication — OAuth 2.0

> ⚠ **Changed from spec.** The conversation specified a **Google service account** with a JSON key stored as `GOOGLE_SERVICE_ACCOUNT_KEY`. The implementation replaced this with **OAuth 2.0** (`6158df0`), using `GOOGLE_CLIENT_ID` + `GOOGLE_CLIENT_SECRET`, with tokens stored in the `AppSettings` singleton. **All service-account instructions in the earlier spec are obsolete.** `[code]`

The Manager connects Google Drive from the Settings page via an OAuth consent flow (`/api/drive/connect` → `/api/drive/callback`).

> ⚠ **The Google Cloud OAuth app must stay in `In production` publishing status, never `Testing`.** Google expires refresh tokens after **7 days** for apps in Testing, which kills every backup path at once — manual, opportunistic and cron all share one token refresh. This broke backups in production until August 2026 and produced no visible diagnosis, because `getDriveConnectionStatus()` reports "connected" whenever tokens exist in `AppSettings` — it never validates them. Publishing requires no verification review: the only scope requested is `drive.file`, which is neither sensitive nor restricted. `[code]`

### 9.2 Storage

Root folder **`SimCRM Files`** — created automatically on first backup, its ID saved to `AppSettings.driveFolderId`. Subfolders `daily/` and `manual/` are auto-created.

> ⚠ **Changed from spec:** the specified folder name was `SimCRM Backups/`. The implementation uses `SimCRM Files`. `[code]`

### 9.3 Format

PostgreSQL SQL dump. Tables are dumped in FK-safe order, wrapped in `SET session_replication_role = replica` so foreign-key checks are disabled during restore, and written as `INSERT ... ON CONFLICT DO NOTHING`.

Table order: Person, PersonRole, Organization, ParticipantGroup, Workshop, Room, Topic, SimulationModel, Scenario, Actor, Casting, ActorWorkshopAvailability, WorkshopConfirmedActor, CastingChangeLog, Feedback, ActorDevelopmentLog, AnnualGoal, AppSettings, BackupLog, WorkshopDeckContent. `[code]`

> Any new table must be added to `TABLE_ORDER` in `src/lib/backup.ts` **before** the tables that reference it, or it is silently omitted from every backup.

**Deliberately omitted:** `DeckFile` and `DeckFileChunk` (§14 F-06). They hold files, not records — the Manager keeps the original templates and a deck can be regenerated — and the dump's text escaping would not carry binary data anyway. `WorkshopDeckContent` **is** backed up: it is small text a Tech approved by hand.

### 9.4 Nightly automatic backup

Vercel Cron, `"schedule": "0 1 * * *"` — **01:00 UTC**. `[code]`

> ⚠ **Changed from spec:** the conversation specified 03:00 Israel time; the original spec §9 said 02:00. The implementation runs at 01:00 UTC (03:00 Israel in summer / 02:00 in winter — it does not track DST). `[gap]` — confirm whether this matters.

The cron route authenticates via `Bearer ${CRON_SECRET}`, refuses to run if env vars are missing, and **writes a `RUNNING` log entry before starting** so that timeouts remain visible in the UI (`461f75f`). On success the entry is updated to `SUCCESS` with the file size; on failure to `FAILED` with the error message. `maxDuration = 300` (Vercel Pro limit).

### 9.5 Manual backup

Settings page, Manager only, button **"צור גיבוי עכשיו"**. Writes to `manual/`. Inline spinner → success or failure message.

### 9.6 Opportunistic backup

If the last successful backup is more than **3 days** old, a backup is triggered automatically when a Manager loads a page (`29ec9f9`). `[code]` — this is **not** in any prior spec; it was added as a safety net against silent cron failure.

Triggered via `after()` from `next/server` in `src/app/(app)/layout.tsx`, which keeps the serverless invocation alive until the work finishes. It was previously a bare `void maybeAutoBackup()`, which Vercel killed the moment the page finished rendering — every attempt died mid-dump, leaving a `RUNNING` row that was never resolved. **Never fire background work from a layout or route without `after()`.**

Guards, all added after that failure:
- A `RUNNING` entry younger than 10 minutes means one is genuinely in flight — skip.
- A `RUNNING` entry older than 10 minutes is dead — mark it `FAILED` and continue.
- After a `FAILED` attempt, wait 1 hour before retrying. Without this the trigger fired on **every page load**, because the interval check only consulted the last *successful* backup.

### 9.7 Startup environment check

If `GOOGLE_CLIENT_ID` or `GOOGLE_CLIENT_SECRET` is missing, a persistent non-dismissible amber banner shows for the Manager on every page:

> ⚠ משתני הסביבה לגיבוי חסרים — הגיבוי האוטומטי אינו פעיל. יש להגדיר `GOOGLE_CLIENT_ID` ו-`GOOGLE_CLIENT_SECRET` ב-Vercel.

No backup attempts are made while env vars are missing — silent failure is explicitly not acceptable. `[code]`

### 9.8 Settings page display

Last successful backup (date, time, size) · last status · total backups stored — **counting only `SUCCESS` entries** (`2ce4867`). `[code]`

`RUNNING` renders distinctly (amber, ⏳, *"לא הסתיים"*) rather than as a bare ✗. The stored `errorMsg` is shown whenever one exists — it was previously gated on status being `FAILED`, so a stuck `RUNNING` entry displayed a failure with no explanation. Manual backup surfaces the server's actual error text instead of *"נסה שוב"*. An undiagnosable failure message costs more than it saves.

### 9.9 Retention — managed manually

**There is no automatic retention or deletion.** Backups accumulate in Drive indefinitely until a human removes them. This is a deliberate decision.

Earlier documents (original spec §9, and the backup conversation) called for keeping the last 30 daily backups with automatic deletion of older ones. **That policy is withdrawn** — it was never implemented, and automatic deletion of backups is not wanted.

The Manager deletes old backups directly from Google Drive as needed, from both `daily/` and `manual/`.

> Operational note: at roughly one dump per day plus occasional manual backups, this needs attention perhaps once or twice a year. Worth a periodic glance at the folder size rather than a calendar reminder.

### 9.10 Restore

No in-app restore UI. Manual developer operation: download the `.sql` from Drive, apply migrations to a fresh PostgreSQL instance, run the file, repoint `DATABASE_URL`. Should be documented in the project README. `[spec]`

---

## 10. Reporting

The system answers the following without a custom report builder. `[spec]`

| # | Question | Answered by |
|---|---|---|
| 1 | Which groups haven't visited in X months? | Org list — sort by last workshop date |
| 2 | What topic did a group last work on? | Org detail — expand group history |
| 3 | How many times have we worked on Topic X? | Topic Management — workshop count per topic |
| 4 | How many rooms/workshops in a period? | Workshop table — date filter; Goals dashboard |
| 5 | How many times did Facilitator X work in period Y? | Facilitator Load Dashboard |
| 6 | Which actor hasn't worked in X months? | Actor list — sort by last active |
| 7 | Which actor got negative feedback on Aspect X? | Actor profile feedback history |
| 8 | How does actor feedback differ by group type? | Feedback CSV export + external analysis |
| 9 | How many group types visit us? | Org list — filter by both שיוך dimensions |
| 10 | Which workshops are missing feedback? | Workshop table — `⏳ פידבק חסר` badge |
| 11 | Which workshops are missing letters? | Workshop table — מכתבים column |
| 12 | Is Facilitator X overloaded? | Facilitator Load Dashboard |

### 10.1 Exports `[code]`

- **Single actor feedback** → CSV, from Actor Profile (`/api/shakhanim/[id]/export`)
- **All actors feedback** → CSV, from Actor List (`/api/shakhanim/export`)

Columns: date, workshop, facilitator, and all four aspect colour + text pairs. Colours export as text values.

> `[gap]` The design spec called for CSV/Excel export buttons on the **Workshop Table** and the **Organizations list**. Neither exists.

---

## 11. Notifications

Phase 1 notifications are **in-system visual flags only** — badges, banners, highlighted rows. No email or WhatsApp integration. `[spec]`

**Events expire; conditions do not.** Every **dismissible** banner below is an event, and stops showing 14 days after it fired — or sooner, if the viewer's account turns out to be newer than the event. §4.7.1 has the rule and why it exists. Everything else here is a live condition: the readiness panel, the date-passed badges, the feedback column, the backup banner. Those carry no timestamp and cannot be dismissed, because they clear themselves the moment the thing they describe stops being true. Windowing one of them would hide a problem that is still real.

| Trigger | Who sees it | How |
|---|---|---|
| **≤ 7 days to the date, still not מוכן** | Manager, Tech (roll-up) · all roles (row + detail banner) | Red panel above the workshop table listing every unmet condition plus a `ועוד N משימות נוספות` count, red-tinted row with a `🚨 בעוד N ימים — לא מוכן` badge, a `🚨 לא מוכנות לשבוע הקרוב` filter pill, and a red banner on Workshop Detail naming every big blocker and the next three משימות נוספות. **The only alert that fires before the date.** Live condition — no dismiss. §4.8, §4.3.1 |
| **Tentative workshop ≤ 14 days to its date, or past it** | all roles | Deeper-purple row with `❓ … — לא אושרה, לאשר או לבטל`, a count on the `❓ טנטטיביות` filter pill, and a purple banner on Workshop Detail. Live condition — no dismiss, and it does not stop at the date. Replaces the readiness alert for that workshop. §4.9 |
| Workshop sent to casting | Caster | Pending count + change banner on ליהוק |
| Scenario/room/counts changed after send | Caster | Change-log banner (amber / red) |
| **Workshop cancelled** | all roles | Red dismissible banner on the workshop table and on ליהוק, for 14 days (§4.7.1). The row's own strikethrough is permanent and unaffected |
| Workshop date or start time changed | Manager, Tech, Caster | Amber banner + `DATE_CHANGED` log (when casting was sent), carrying the moved אימון שחקנים. Dismissible, 14-day window |
| אימון שחקנים changed on its own (§3.5.1) | Manager, Tech | Blue banner on Workshop Detail and the workshop table. Dismissible, 14-day window on the table |
| אימון שחקנים changed after casting was sent | Caster | `TRAINING_CHANGED` log (§3.5.1) |
| Room cancelled | Manager, Tech | Amber banner on Workshop Detail. Always asks that the מתחקר/ת be told; adds *"ולשלוח מחדש לליהוק"* only once `castingSentAt` is set. The workshop-table banner is dismissible and windowed; the Detail one is permanent |
| Room added | Manager, Tech | Blue banner — *"יש לשלוח מחדש לליהוק"*, raised only once `castingSentAt` is set |
| Date passed, still סדנה חדשה | Manager, Tech | Red badge in workshop table |
| Date passed, casting incomplete | Manager, Tech | `⏳ ממתין לליהוק` |
| Date passed, feedback missing | Feedback Doc, Manager | `⏳ פידבק חסר` — a filter and a column, never a block: the workshop closes without it (§4.5) |
| Backup env vars missing | Manager | Persistent amber banner |

---

## 12. Out of Scope (v1)

Explicitly excluded: `[spec]`

- Actor or facilitator self-service portal / login
- WhatsApp or email integration, automated external notifications
- Payment or billing tracking — *revisited for v2, see F-05*
- Props and costume management
- Standalone actor availability calendar (availability is a per-workshop scratch note only)
- Participant-facing group feedback forms
- Facilitator commitments outside the simulation center
- Tracking which room an actor moves between mid-workshop
- Scenario library / reuse across workshops (all scenarios are one-time)
- Document storage for scenario files (written = checkbox only)
- In-app backup restore
- **Aggregate / statistical RAG summary on the actor profile** — the "סיכום היבטים" distribution bars from the design spec. Per-feedback RAG dots in the history table are the intended level of detail. This is excluded by decision, not deferred.

---

## 13. Known Gaps & Open Questions

Carried forward for V2 planning. Each needs a decision.

| # | Item | Type | Detail |
|---|---|---|---|
| 1 | **חד׳ column counts cancelled rooms** | `[gap]` | The workshop table renders the stored `numRooms` estimate; `decisions.md` §10 specified the **active** room count. Cancelling a room does not decrement `numRooms`. **Display-only — verified not to affect statistics:** the Goals dashboard counts active `Room` records (`rooms: { where: { cancelled: false } }`), not `numRooms`, so allocation tracking is correct. Low priority. |
| 2 | Workshop Table CSV export | `[gap]` | Specified in design spec §23 and `decisions.md` §12, not built. |
| 3 | Organizations CSV export | `[gap]` | Specified in design spec §23 and `decisions.md` §12, not built. |
| 4 | Scenario-level author | `[gap]` | Original spec had `Scenario.author_id`; only Workshop-level author exists. |
| 5 | Cron timezone | `[gap]` | Runs 01:00 UTC; does not track Israel DST. Confirm acceptable. |
| 6 | Supabase pooler blocks DDL | `[code]` | Enum migrations need manual SQL + manual `_prisma_migrations` entry. Document in README. |
| 7 | Mobile spec | `[gap]` | Casting, the calendar and workshop detail are mobile-responsive (§6.2) and the actor table hides columns on mobile, but no comprehensive mobile spec exists. |
| 8 | **`castingProgress` counts slots, it does not match them** | `[gap]` | `src/lib/casting-progress.ts` compares `slotFilled === slotTotal`, so a casting sitting in a slot that no longer exists still counts as filled. The route that caused that now deletes such rows (§7.4), so no *new* drift is created, but pre-existing rows would still read as complete. Making it slot-aware is the real fix; it was left out because any workshop already holding such a row would flip out of מוכן the next time anything touched it. **`docs/audit-casting-slot-drift.sql` is the read-only query that finds them** — run it against production first; zero rows means the change is safe. Deliberately not run in Sep 2026: too few live workshops to be worth it. |
| 9 | Cancelling a scenario does not re-evaluate status | `[gap]` | `DELETE /api/sadnaot/[id]/scenarios/[sid]` never calls `checkAndAdvanceStatus()`. On a workshop already sent to casting this is masked — the client re-reads the workshop, and that GET re-evaluates — but on one never sent to casting, cancelling the scenario that was holding מוכן back leaves the status stale until something else touches it. Pre-existing; noticed Sep 2026 while working on §7.2.1. |

Three items previously listed here are now **resolved**:

- **Supabase Data API exposure** — **investigated and closed, 20 Aug 2026. It was exposed.** The Data API was enabled on production with `public` exposed, and the tables did carry full `anon` privileges — the opposite of what this row assumed. Disabled on production; see **§2.3.1**, which also records why it must stay disabled.
- **Backup retention** — see §9.9. Managed manually by design; the 30-day auto-delete policy is withdrawn.
- **Aggregate RAG summary on the actor profile** — **not wanted.** Moved to §12 (out of scope). The per-feedback RAG dots that already exist are sufficient; no statistical aggregation over feedback is to be built.

---

---

## 14. V2 Roadmap — Planned Features

> **This section is deliberately separate from §13.** The two are different in kind:
>
> - **§13 Known Gaps** — things specified in the past, never built, and **not expected to be built.** Recorded so they stop resurfacing as surprises.
> - **§14 V2 Roadmap (this section)** — concrete, intended future work.
>
> These are directional, not implementation-ready. Each will need a proper spec pass before development. Consolidated here from the standalone *Future Features* notes, which this section replaces.

### 14.0 Cross-cutting: the Admin role

Several V2 features (F-02, F-07) assume a new **Admin** role sitting **above** Manager — everything Manager can do, plus exclusive access to the audit log and backup management.

> ⚠ **This does not exist today.** The current system has exactly five roles (§1.1), with Manager as the highest. Introducing Admin means a schema enum change, a permissions-matrix revision, and a decision on who holds it. **Treat this as its own work item, a prerequisite for F-02 and F-07.**

---

### F-01 · Actor Training Log (הכשרות שחקנים)

A record of training sessions the SimCenter runs for its actor pool. Each session is a standalone event.

**Data per session:** date · topic/title (free text, ad hoc — no predefined list) · attendees (actors from the pool) · optional notes.

**Where it appears:**

1. **Dedicated הכשרות page** — log of all sessions, newest first. Each shows date, topic, attendee count. Expandable to the full attendee list; actor names link to their profile. "+ הכשרה חדשה" button.
2. **Actor profile** — a section listing sessions that actor attended (date + topic). Read-only here; editing happens on the הכשרות page.

**Permissions:**

| Action | Manager | Feedback Doc | Caster |
|---|---|---|---|
| View הכשרות page | ✓ | ✓ | — |
| Create / edit session | ✓ | ✓ | — |
| View section on actor profile | ✓ | ✓ | ✓ (read-only) |

**Deferred:** whether to record who *ran* the session (facilitator or external trainer). Navigation placement — under actors, or standalone.

---

### F-02 · Audit Log (יומן פעילות)

**Access:** Admin only (see §14.0).

**Logged automatically, two categories:**

- **Auth events** — login, logout, failed login attempt.
- **Action events** — any create / edit / delete / cancel by any user, in plain Hebrew referencing the entity by name. Examples: `ערך שחקן — דני לוי` · `ביטל סדנה — בית ספר עמק, מורים, 12.5.26` · `יצר ארגון — עיריית תל אביב`.

Navigation and page views are **not** logged.

**Entry format:** `[timestamp] | [user full name] | [action text]` — plain-text feel, no heavy UI.

**Display:** reverse-chronological feed, filterable by user and date range. Not visible in nav to any other role.

---

### F-03 · Scenario Library (ספריית תרחישים)

A searchable archive of written scenarios — reference and download only. No "attach to workshop" action.

**Upload flow:** from the Workshop Detail page, per scenario card. Tech clicks **"העלה לספרייה"**, attaches the Word file, confirms. All metadata (org, group, date, author, topic) auto-populates from the existing records — nothing to fill in manually. Scenarios upload independently, one per card.

**Search & browse:** standalone library page, filterable by ארגון · קבוצה · נושא · מחבר/ת. Each result shows org, group, topic, author, date, and a download button.

Full-text search inside document content is **out of scope**.

**Permissions:**

| Action | Admin | Manager | Tech | Facilitator | Caster | Feedback Doc |
|---|---|---|---|---|---|---|
| View & search library | ✓ | ✓ | ✓ | ✓ | — | — |
| Upload to library | ✓ | ✓ | ✓ | — | — | — |

The library filters on **מודל סימולציה**, but does not own that field — it is a separate feature in its own right, and it **has already shipped**. See §3.7 and §8.10.

**Deferred:** whether uploaded scenarios can be removed from the library, and by whom.

---

### F-04 · WhatsApp Message Generator

After scenarios are written, the system generates a ready-to-copy WhatsApp message summarising actor assignments. Tech copies it manually and posts it to the shared actors group (all actors are in one group). **No WhatsApp integration** — manual send.

**Content:** one message per workshop. Workshop context (org, group, date, auto-populated) plus per-scenario assignments with rooms — e.g. `בילי ורחל — תרחיש 1, חדר 1 | ג'ו וג'יל — תרחיש 1, חדר 2`.

**UX:** a **"העתק הודעת וואטסאפ"** button on the workshop detail page once the message is ready; clicking copies formatted text to clipboard.

**Deferred:** exact message format and logistics fields (call time, location). Trigger point — one scenario written, or all. What happens if casting changes after the message was already sent.

---

### F-05 · Actor Activity & Payments Dashboard

**Access:** Manager only for the dashboard. Items 1–2 are **built as an Excel export** open to the Manager **and the Caster** — the Caster books the actors, the Manager pays them.

Combines actor work activity with payment-order tracking, built on data already in the system.

1. **Workshop activity summary** — workshops that took place, each showing which actors played. Auto-populated from casting records. **Built as an export** — see below. `[code]`
2. **Per-actor activity** — how many workshops each actor worked in a given period. **Built as an export** — see below. `[code]`
3. **Payment order tracking** — a manual ✓ per actor indicating they sent their payment order. Orders arrive via WhatsApp; Manager or Tech marks it. No actor-facing interaction is planned.
4. **Payment reminder** *(possibly)* — a passive flag for actors who worked but haven't sent an order. Not an automated message.

#### ייצוא פעילות שחקנים — items 1 and 2 `[code]`

A **ייצוא פעילות שחקנים** button on the ליהוק landing page (§8.5) opens a dialog with three ways to choose the period:

- **מחזור תשלום** *(default)* — actors are paid per cycle from the **18th** of one month to the **17th** of the next. Named by the month it ends in (*דצמבר 2026 · 18.11.26–17.12.26*). The last twelve are offered; the default is the latest cycle that has **fully ended**.
- **חודש קלנדרי** — the last twelve months; the default is the latest finished month.
- **טווח תאריכים** — any from–to, both ends inclusive.

It downloads `פעילות שחקנים <from>–<to>.xlsx`, right-to-left, with two sheets:

| Sheet | Columns | One row per | Order |
|---|---|---|---|
| **סדנאות** | תאריך · סדנה · שחקנים | workshop | date, then start time |
| **שחקנים** | שחקן/ית · מספר סדנאות · סדנאות | actor who worked at least once | name |

- **סדנה** is `ארגון — קבוצה`. The actor list is comma-separated, by name. On the שחקנים sheet each workshop reads `ארגון — קבוצה (7.5.26)`.
- **Who counts is Step 2 of casting** (§7) — the actors placed in a scenario × room, not the Step-1 confirmations. Placements in a cancelled room or scenario do not count: that room did not run. An actor in several rooms of one workshop counts **once**.
- **Directors count**, marked `(בימוי)` after the name on the סדנאות sheet and inside the parentheses on the שחקנים sheet (`… (7.5.26, בימוי)`).
- **Only workshops that have happened:** the range is cut at **today** (Israel time, today included), whatever is asked — the dialog says so when the chosen period is still running. A wholly future range is refused.
- **Cancelled workshops are left out.** A past workshop with nobody cast still gets its row on the סדנאות sheet, with the actors cell empty — it points at a casting that was never entered.
- Actors with no workshops in the period are not listed.

`src/lib/actor-activity.ts` holds the periods and both sheets' rows as pure functions; `npm run check:actor-activity`. No schema change.

**Not yet built:** items 3–4, the dashboard itself.

**Deferred:** whether the ✓ is per workshop or per month. Whether Tech can mark it or Manager only. Whether the reminder is a passive dashboard flag or an active notification.

> ⚠ **Supersedes an out-of-scope entry.** §12 lists "Payment or billing tracking" as excluded from v1. That exclusion stands **for v1**; F-05 is the v2 plan that revisits it.

---

### F-06 · Facilitator PPT Generation

> **Note:** this feature was unlabelled in the source notes — it appeared without a heading, nested inside the backup section. Assigned F-06 here, which was otherwise unused.

The CRM generates a facilitator's presentation for a workshop: it fills a template PPTX with that workshop's data — cover details, schedule, topics, and one slide per scenario. Design settled with Daniel in October 2026.

**Status:** live for Managers and Techs. Engine and DOCX parsers in `src/lib/deck/` (`npm run check:deck`); screen `/matzgot`, reached from Workshop Detail (§8.4); templates in `/settings` (§8.14); routes under `/api/matzgot`; tables `DeckFile`, `DeckFileChunk` and `WorkshopDeckContent` (§3.14). Widened from a Daniel-only pilot on 9 Nov 2026.

**Engine:** JavaScript, inside the CRM — not a separate Python service. A PPTX (and a DOCX) is a zip of XML; the engine edits it directly. It needs only three operations: replace tokens, duplicate a slide, duplicate a table row. `python-pptx` was considered and rejected — it cannot duplicate slides either, so its advantage did not survive, and it would have put a second language and runtime into the deploy.

#### Template anatomy

The template is an ordinary deck the facilitator styles freely. Two kinds of anchor:

- **Tokens** — `{{name}}` typed into slide text where the value goes. The value inherits the formatting of the run the token starts in. A token alone in its paragraph may take several lines — the paragraph is repeated once per line — and an empty value removes the paragraph (the last paragraph of a text box is emptied instead, since PowerPoint requires one). **Any token may be empty, and then it is empty in the deck** — a value nobody filled, and a token the engine does not know, alike. Typos are caught earlier instead, when the template is uploaded (below).
- **Each template uses its own subset of tokens.** The engine fills only what a template contains, so a deck without an icebreaker slide simply has no `{{icebreaker_question}}`. A new *kind* of token (e.g. `{{zoom_link}}`) is a code change, and is then available to every template.
- **No scenarios** — the scenario slide is removed from the deck entirely.
- **Slides are identified by the tokens they contain**, not by name or position. (PowerPoint's Selection Pane names shapes, not slides, so slide names are not usable.) A slide holding `{{scenario.*}}` is the scenario slide; a table row holding `{{row.*}}` is the schedule row.

The engine must tolerate a token split across several XML runs — PowerPoint splits text after spell-check or partial formatting.

#### Token inventory

Agreed slide by slide on a test deck, then reviewed against Daniel's own 13-slide deck, which is the template for the pilot. Every slide not listed is static.

| Slide | Token | Source | Repeats |
|---|---|---|---|
| Cover | `{{organization}} – {{group}}` | `Organization.name` and `ParticipantGroup.name`, prefilled and **editable in the preview** (CRM names are not always written as they should appear on a slide; editing does not change the CRM). On one line under `סדנת סימולציה`, shrunk to stay on one line (below) | — |
| Cover | `{{date}}` | `Workshop.date`, Gregorian only, `D.M.YY` (e.g. `27.8.26`) | — |
| שבירת קרח | `{{icebreaker_question}}` | **Always empty** — the Techs cannot write a facilitator's question, and a Tech-run deck must need no input from them. The question paragraph is removed; the slide and its title stay. A facilitator who wants their own question adds it to the deck by hand. | — |
| לוחות זמנים | `{{row.activity}}` · `{{row.time}}` | The workshop's schedule DOCX (below) | **Table row**, once per schedule line; header row untouched; the table is then stretched to its frame (below) |
| לשם מה התכנסנו כאן היום? | `{{topics}}` | Distinct `Topic.name` of the workshop's active scenarios, one per line, under the question | — |
| Scenario (תקציר) | `תקציר {{scenario.number}} למשתתפים: {{scenario.title}}` · `{{scenario.body}}` | `number` is the scenario's position in scenario order (1, 2 …); the rest from that scenario's DOCX (below) | **Slide**, once per active scenario, in scenario order |

**The debriefer is not a token.** Each facilitator's template carries their own name as static text (`מתחקר: דניאל פראג`), so the generator needs neither the Room's facilitator nor anyone's gender. The cover's manager line (`מירב מלול`) and technical-operator line (`נועם אסרף, תהל צביק, עפרי אמויאל, רעות דגו`), the simulation-model slide and the feedback QR code are also static, edited by hand in the template when they change.

**Text sizing.** PowerPoint re-fits text only when it is edited, not when a file opens — so the generator sizes text itself, from a rough glyph-width estimate and the template's own box sizes and spacing:

- **Scenario slide.** The goal line (`מטרת הסימולציה`/`מטרת השיחה`) and the minutes line (`לרשותך`…) are centred; the rest of the body keeps the template's alignment. The title line is a step larger than the body and bold; the body takes the largest of 40 → 16pt that fits the box, so a short scenario fills the slide and a long one shrinks.
- **Cover line** (`{{organization}} – {{group}}`). Kept on one line: at the template's 106pt about **22 characters** fit (spaces and the dash included); a longer line shrinks to fit, never below half the template's size, past which it wraps. Fixed line spacing shrinks with it.
- **Schedule table.** One text size for the whole table, the largest of 40 → 14pt at which every row fits the frame's height and every line its column; rows then share the frame's height in proportion to their lines, so the table fills the frame.

The template sets where each box and the table frame sit; the generator only fills them. Thresholds are tuned on real scenario files and refined only if real decks need it. The editable preview is of the text, not a rendering of the slide, so a generated deck is still worth a glance in PowerPoint.

#### Input parsing — schedule and scenario DOCX

Both files are read, never written. Each parse feeds an **editable preview**: the user sees what was extracted, corrects, deletes or adds, and only then generates. The preview is what makes imperfect parsing acceptable.

- **Schedule DOCX** — a table of `פעילות | זמן`, read row by row rather than by header, because some days split into parallel groups and the same table then has rows of two and three cells. A row is kept only if one of its cells is a time range (`9:30-10:00`); this drops the internal logistics row (actor training and debriefer arrival carry single times). Its activity is the simulation track's cell — the column an earlier row marks with `סימולציה` (`קבוצה א' / מרכז סימולציה`) for rows of that width — or else the non-empty cell beside the time. **A bare `התכנסות` is dropped**; an opening that merely starts with it (`התכנסות ופתיחה של הקבוצה`) stays. Activity names are copied exactly as written.
- **Scenario DOCX** — one scenario per file: a header block (`תרחיש N`, `נושא האימון`, `אוכלוסיית מתאמנים/ות`, `שם התרחיש`, sometimes `הדמות`), the participants' section, then a 6-row facilitator table (`מטרת תרחיש`, `נקודות לתחקיר`, `זמן ומשתתפים`, `הקשר`, `הדמות/ות`, `דגשים לתפעול`).
  - `{{scenario.title}}` ← `שם התרחיש`, exactly as written, quotes included.
  - `{{scenario.body}}` ← everything after the `תקציר למשתתפים/ות` line down to the table: the brief, `מטרת הסימולציה`/`מטרת השיחה`, `הערה` when present, and the `לרשותך`/`לרשותכן N דקות` line, in file order. Plain text — source bold is not kept. `*****` separator lines are dropped. In the preview, `*text*` makes it bold and `_text_` underlined on the slide (title and body; the two may nest); a lone `*` or `_` with no partner later on the line stays as written.
  - The header block and the facilitator table never reach the slide.
  - Label wording varies between files (gendered endings, a goal line stated twice); the parser must allow for it rather than expect one exact form.

**Shared with F-03.** The scenario parser yields a full structured record (topic, population, name, character, brief, goal, time, debrief points, context, staging notes). The Scenario Library should store that record on upload, so a scenario already in the library needs no file attached here.

#### The screen — `/matzgot`

For **Managers and Techs** (`CAN_GENERATE_DECKS`, §5.2). Not in the nav: reached from the **מצגות מתחקרים** button on Workshop Detail's rooms card (§8.4), which opens it on that workshop (`?workshop=<id>`). Opened without one, it offers a picker of live workshops from 30 days back, each with how many of its facilitators have a deck. A cancelled workshop, or one with no active scenarios or no assigned facilitator, shows the reason and nothing else.

Two parts on one page:

1. **תוכן** — the text every deck for the workshop is made from, **entered once and saved on the workshop** (`WorkshopDeckContent`): the cover's organization and group (prefilled from the CRM as placeholders, editable without changing the CRM), the schedule, and one title and body per active scenario, in scenario order. The schedule `.docx` and each scenario's `.docx` are **parsed in the browser and never uploaded**; everything lands in editable fields — schedule rows (add, delete, edit), each scenario's title and body (one line per paragraph) — with any parser warnings, and a schedule that yielded no rows, flagged in place. The date and the topics are shown as the CRM has them. There is one scenario slot per active CRM scenario and no way to add another here: a missing scenario is added to the workshop in the CRM.
   - **Only the fields some template uses are shown** — the union over the templates of the workshop's facilitators, so a field one facilitator's template uses shows even if another's does not. No template at all → nothing to fill, and a Manager is pointed to the templates in /settings.
   - Saved by *שמירת התוכן*, and automatically before generating. Unsaved changes are marked, and leaving the page asks first. On a later visit the saved text is there to correct. It lives **inside the deck screen only**; Workshop Detail does not show it. This saved scenario text is also the start of F-03.
2. **מצגות** — one row per active room with a facilitator, `?` beside a tentative one: room, facilitator, the deck's state — *אין תבנית* / *טרם נוצרה* / *נוצרה D.M.YY · <who generated it>* — *צור* (or *צור מחדש*), *הורדה*, and the room's **מצגת** box. **צור לכל מי שיש לו תבנית** generates every facilitator with a template, one after another (one request per deck, for Vercel's limits).
   - **Generating is blocked exactly as the מצגת box is** (`generateBlockReason` beside `pptBlockReason` in `src/lib/room-ppt.ts`, one rule set): every active scenario marked נכתב, and the workshop date not yet passed. Until then *צור* and *צור לכל…* are disabled and the reason shows above the table; the server refuses too. The text can be entered meanwhile, and decks already made can still be downloaded.
   - **Empty fields warn, never block.** Before generating, the fields the target templates use that are still empty — the schedule, a scenario's title or body — are listed in a confirm (*השדות הבאים ריקים, ויופיעו ריקים במצגת*), and the Tech generates anyway or goes back. The server generates whatever is saved.
   - **The מצגת box is the same box as on the rooms card** (`Room.pptReceived`, §4.3, §8.4), under the same rules and through the same route, which re-runs the status check. **Generating never ticks it**: a generated deck may still look wrong, and then the Tech asks the facilitator for one. She ticks it once she has checked the deck.

Generation reads everything from the server: the template, the saved text, and the date and topics from the CRM; the cover's names fall back to the CRM's when empty. **Generating again replaces that facilitator's deck for the workshop** — there is no version history. A facilitator can have only one deck per workshop, because the rooms card will not slot one person into two rooms.

#### Templates — `/settings`

**Manager only** (`CAN_MANAGE_DECK_TEMPLATES`). Setting a template's tokens up is skilled work — each facilitator's own deck, prepared by Daniel together with that facilitator, Claude adding the tokens — so it is not a Tech task. The *תבניות מצגת* section of /settings (§8.14) lists every active facilitator with their template: upload, replace, download, remove. **On upload** the system reads the template's tokens and stores them, and lists the tokens found, in red any it does not know (usually a typo — they would come out empty), and in amber the expected ones it lacks (fine when deliberate). One template per facilitator today; a new upload replaces the previous one. Some facilitators build a new deck for every workshop: for them the template is their latest deck, tokenized, or they stay outside the tool — found out facilitator by facilitator.

#### Storage

Files live in Postgres: `DeckFile` (metadata) and `DeckFileChunk` (bytes, ≤ 3 MB per row). Chunked because a Vercel function accepts and returns at most 4.5 MB and a template alone is about 4 MB, so the browser uploads and downloads in pieces. A file is served only once `complete`. One template per facilitator and one deck per facilitator per workshop are kept; a replacement deletes its predecessor. **Not in the nightly backup** (§9.3): the Manager holds the original templates, and a deck can be generated again. `WorkshopDeckContent` is text, and is backed up. The migrations revoke `anon`/`authenticated` privileges on all three tables (§2.3.1).

#### Access

- **Generate, download, enter text:** Manager and Tech — `CAN_GENERATE_DECKS` in `src/lib/roles.ts`, Senior Tech included by implication (§5.4). **Every Tech sees every deck**; there is no sharing step. Enforced on the server in every `/api/matzgot` route (403); the page answers 404 to anyone else.
- **Templates:** Manager only — `CAN_MANAGE_DECK_TEMPLATES`. A Tech can neither upload nor download a template.
- Checked by `npm run check:roles`.

#### Several templates per facilitator — later `[spec]`

**Not to be built now.** Recorded so that the data model built for the Techs (9 Nov 2026) leaves room for it.

**The need.** A facilitator who runs two recurring kinds of simulation with different decks (e.g. negotiation and parent meetings) wants a template for each, not one deck stretched over both.

**Already in place.** A template belongs to a facilitator, and the database does not limit them to one. Each template has an optional name (`label`). Each deck records the template it was made from. Today the screens allow one template per facilitator, and uploading a new one replaces the old. Going wide means changing the screens, not running a migration.

**Templates (`/settings`, Manager).** Each facilitator gets a list instead of a single template. Templates can be added, renamed, replaced and deleted. One is marked **ברירת מחדל**. Deleting a template leaves the decks made from it in place.

**Deck screen (Tech).** A facilitator with one template looks exactly as today. A facilitator with several gets a template picker on their row, showing the default. Generating uses the chosen template. Regenerating keeps the template that deck was last made from, unless the Tech changes it. *צור לכל מי שיש לו תבנית* uses each facilitator's chosen template, or else their default. The fields shown are still every field used by any template in play.

**Possibly, choosing by topic.** A template may list the topics it is for. If a workshop's topics match exactly one of the facilitator's templates, that template is chosen in advance. It is a preselection the Tech sees and can change, never a silent choice.

**Open:** whether the Tech may choose at all or only gets the default; what counts as a topic match when a workshop has several topics; whether a template can be shared by several facilitators.

#### Later still `[spec]`

Facilitators downloading their own decks; a deck marked *לא מעודכנת* when the date, scenarios or schedule change after it was made; automatic deletion of decks some weeks after the workshop, since at 2–4 MB each they would otherwise grow the database without end; topic-specific content slides chosen automatically by topic.

---

### F-07 · Backup Management

> **Note:** this feature appeared **twice** in the source notes with slightly different wording. Merged here into one entry.

**Access:** Admin only (see §14.0).

A read-only view of database backups in Google Drive, giving visibility into what's accumulating so old files can be cleaned up manually.

- List of backup files currently in the Drive folder
- Per file: filename, date, size
- **No delete action in the CRM.** Deletion happens directly in Drive.

This is the natural companion to the manual-retention decision in §9.9 — it makes "managed manually" practical by showing what's there without opening Drive.

**Deferred:** whether the view links directly to the Drive folder (probably yes). Any sorting beyond date (likely unnecessary).

---

### F-08 · מודל סימולציה (Simulation Model field) — **SHIPPED**

Built as the first V2 item, on branch `sim_model`. It is now as-built behaviour and documented in place: data model §3.7 and §3.14, send-to-casting precondition §7.2, casting requirements panel §7.3, change alert §3.12 (`MODEL_CHANGED`), scenario card §8.4, managed list §8.10.

**Not built in that pass, still open:**
- No backfill of `modelId` on historical scenarios — left null, per the original deferred item.
- No surfacing in group history / org detail views yet. This was the "why it matters" case in the original note — seeing not just *what topic* a group covered but *in what format* — and remains worth building.
- Scenario Library filtering on the field depends on F-03, which does not exist.

---

### 14.1 Roadmap summary

| ID | Feature | Access | Depends on |
|---|---|---|---|
| F-01 | Actor Training Log | Manager, Feedback Doc | — |
| F-02 | Audit Log | **Admin** | Admin role (§14.0) |
| F-03 | Scenario Library | Manager, Tech, Facilitator | — |
| F-04 | WhatsApp Message Generator | Tech | — |
| F-05 | Actor Activity & Payments | Manager | — |
| F-06 | Facilitator PPT Generation | **Live:** Manager, Tech generate; templates Manager only | Shares scenario parser with F-03 |
| F-07 | Backup Management | **Admin** | Admin role (§14.0) |
| ~~F-08~~ | ~~מודל סימולציה field~~ | — | **Shipped** — remaining scope is group-history surfacing |

---

## Appendix A — Pre-Launch Checklist

Retained from Claude.ai conversation #1. Completed for the August 2026 rollout; kept for reference and for any future environment setup. `[spec]`

1. **Database reset** — wipe all test data, keep schema and topic lookup.
2. **Topics** — enter all real topics as Manager.
3. **Users** — one account per team member, correct roles, temporary passwords communicated out-of-band (WhatsApp), each user logs in once before launch.
4. **Actors** — enter all active actors (name, gender, specialty, languages, canDirect). Do this with the Caster. `פעילות אחרונה` populates naturally.
5. **Organizations** — enter active orgs with both שיוך fields, city, POC.
6. **Verify environment** — nightly backup ran at least once; all roles can log in on the live URL from their own devices; mobile works for the Caster; Google Form string generates correctly.
7. **Smoke test on clean DB** — run one real upcoming workshop end to end as a team.

### Rollout guidance

- Start in slow months.
- Be physically present for the first 2–3 weeks.
- Roll out **by role**: Manager + Tech first (one week) → Caster → Feedback Documenter → Facilitator.
- **Do not migrate historical data.** Start fresh from today.
- Keep the old sheets running in parallel for the first month, then retire them.
- Identify one champion per role.
- One-page cheat sheet per role — the 3–4 most frequent actions only.
- Expect the first real workshop to surface 2–3 issues. That is normal.

---

## Appendix B — Build Session History

Sessions 1–19 as built. Branch naming `session-N-*`, merged to `develop` then `main`. `[code]`

| Session | Scope |
|---|---|
| 1 | Database schema + authentication |
| 2 | User management + roles + role-based navigation |
| 3 | Organizations + participant groups |
| 4 | Topic lookup table |
| 5 | Actor list + actor profile shell |
| 6 | New workshop form |
| 7 | Workshop table |
| 8 | Workshop detail + specification + שלח לליהוק |
| 9 | Status flow + checklists (system-triggered READY/CLOSING/CLOSED) |
| 10 | Calendar view |
| 11 | Casting interface (later redesigned to Step 1 / Step 2) |
| 12 | Feedback entry + actor feedback history |
| 13 | Feedback CSV export |
| 14 | Facilitator load dashboard |
| 15 | Organization detail + group history |
| 16 | Goals dashboard (יעדי סדנאות) |
| 17a | **Migration SQLite → PostgreSQL (Supabase)** |
| 17b | Backup system (Google Drive + Vercel Cron) |
| 18 | Permissions hardening, sort/filter controls, nav ordering |
| 19 | Status transition fixes, casting display fixes, stale-cache fixes |
| post | Rollout, DB reset, ZOOM location, TECH permissions, cancel-when-closed |

---

## Appendix C — Changelog

| Date | Version | Change |
|---|---|---|
| April 2026 | 1.0 | Initial specification |
| April 2026 | 1.1 | New workshop flow: group created inline; org dropdown, group free text |
| April 2026 | 1.2 | שיוך split into two mandatory fields; יעדי סדנאות added; date format DD.MM.YY; org name clickable everywhere |
| April 2026 | 1.3 | Workshop Table as default landing; feedback shortcut on workshop detail; casting clarified live and reversible; goals totals row; Google Form string uses שיוך פדגוגי; topic workshop counts |
| May 2026 | design 0.1 | UI/UX design spec — brand, layout, per-screen design; overrode several v1.3 decisions |
| Aug 2026 | — | Backup system specified (service account — later superseded) |
| Aug 2026 | — | **Backups fixed — they had never succeeded since the rollout reset.** Three causes: the Google OAuth app sat in `Testing`, expiring refresh tokens every 7 days (§9.1); the opportunistic trigger used a bare `void` call that Vercel killed mid-dump (§9.6); the Settings page hid the error text unless status was exactly `FAILED` (§9.8). Also added: retry guards on the opportunistic trigger, and the dump now skips tables absent from the database instead of aborting (§9.3). |
| Aug 2026 | — | **Separate test environment + release procedure recorded** (§2.1.1, §2.1.2). Preview deployments previously shared the production database; Supabase project `sim_crm_testing` now backs all previews. Documents that migrations are never automatic, the migrate-then-deploy order for additive changes, and how to rebuild the test database. `DIRECT_URL` added to §2.2 — it was in use but undocumented. |
| Aug 2026 | — | Post-review UI corrections to F-08: דרישות הסדנה expanded by default (§7.3); model rendered as plain text beside the topic rather than a coloured pill; workshop header casting line reads `שחקנים: N  שחקניות: N` instead of `ליהוק: N גברים`; scenario **name** removed from the table, add form and edit form, kept in the schema for F-03 (§3.7). |
| Aug 2026 | — | **F-08 מודל סימולציה shipped** (branch `sim_model`). New `SimulationModel` managed list; nullable `Scenario.modelId`; hard precondition at שלח לליהוק; `MODEL_CHANGED` change alert; scenario-card selector; נושאים page becomes **רשימות מערכת** with a second section. No historical backfill; group-history surfacing deferred. |
| **Aug 2026** | **2.0** | **Consolidation.** All sources merged and reconciled against source code. Documents as-built reality: PostgreSQL/Supabase + Vercel + Next.js 16; two-stage casting flow; three-condition READY with regressions; ZOOM location type; OAuth backup; revised permissions; RAG relabel to תקין/במעקב/חמור. Backup retention policy withdrawn — manual by design (§9.9). Unbuilt gaps catalogued in §13; V2 roadmap absorbed as §14. |
| Aug 2026 | — | Fix: `roomAddedWarning` was raised whenever a room was added, so the "חדר נוסף — יש לשלוח מחדש לליהוק" banner appeared on workshops that had never been sent to casting. Now gated on `castingSentAt`, matching the rule already applied to the `ROOM_ADDED` change log and to `MODEL_CHANGED` (§3.12). |
| Aug 2026 | — | **מספר משתתפים משוער + חדר פיזי added** (branch `sim_location_room_numbers`). New nullable `Workshop.estimatedParticipants`; new `WorkshopRoomLocation` model and `RoomLocation` enum (§3.6.1) with `otherRoomNotes` / `otherRoomApproved`. **§4.3 grows from three READY conditions to five** — participants must be set, and חדר אחר must be approved when selected; both regress READY → SPECIFIED like the others. Selecting a room is never itself required, and the whole room feature applies only to מרכז workshops. Room labels now appear on calendar blocks (§8.6). No backfill: existing workshops have no participant count, so **anything currently in מוכן regresses to בוצע איתור צרכים until the count is entered.** Both fields are Manager **and** Tech. |

| Aug 2026 | — | **סדר תרחישים flag added** (branch `scenario_order_flexible`). New `Workshop.scenarioOrderFlexible`, default false, surfaced as the **אפשר לשנות את סדר התרחישים** checkbox above the scenario table (§8.4). Unticked is the real-world default — a workshop is born with its scenarios in a fixed order — so permitting a change is the deliberate act. Shown only with 2+ non-cancelled scenarios. Deliberately inert: no propagation to casting, calendar, Facilitator views, generated documents, or the READY conditions. Same permission as scenario edit (Manager and Tech). |

| Aug 2026 | — | **Tech workshop-editing gap closed** (branch `tech_editing_workshop`). §5.2 had always granted Tech "Workshops — edit"; the code allowed her nothing on the Workshop Detail header. Tech now gets the identical basic-info form Manager has, plus facilitator assignment, the author dropdown, the הערות card, and soft-cancel of rooms and scenarios (§5.3 item 4). Creation and cancellation of a workshop stay Manager-only. Two bugs fixed alongside: the משוב משתתפים checkbox was offered to Tech but silently ignored by the API, and the room-cancelled banner never mentioned re-sending to casting (§11). |

| Aug 2026 | — | **Casting progress reported in people, not slots** (branch `casting_step1_badge`, new §7.7). The ליהוק badge on the workshop table (§8.2) and the ליהוק section on Workshop Detail (§8.4) previously used the Step 2 slot formula, rendering a workshop needing 2 actors across 3 rooms as `0/6` — a number only the Caster can act on. Both now read `people cast / people needed`, with the director inside the fraction. A person counts only when **fully deployed** in Step 2; Step 1 confirmation alone counts zero, and a new intermediate state (*⏳ שחקנים אושרו, טרם לוהקו לחדרים*) makes that visible. **The ✓ is gated on full Step 2 completion, never on the fraction** — mirroring READY condition 2 (§4.3), which is unchanged — so the casting section and the readiness checklist on the same page can no longer contradict each other. The readiness checklist adopts the same fraction. One shared computation in `src/lib/casting-progress.ts` replaces the formula that had been duplicated across four files. The `ממתין לליהוק` filter still measures raw Step 2 slots and was renamed **ממתין לליהוק לחדרים**. |

| Aug 2026 | — | **מודלי סימולציה manually ordered** (branch `model_order`, §8.10). New `SimulationModel.orderIndex`, backfilled to the alphabetical order the list already showed, so nothing moved on release. Manager-only ↑/↓ arrows on the active rows write the whole list back through `PATCH /api/modelim/reorder`; `GET /api/modelim` orders by `orderIndex` then name, which carries the order into the scenario model dropdowns on Workshop Detail — the actual point of the feature, since a handful of models are used constantly and the rest almost never. נושאים deliberately left alphabetical. |

| Aug 2026 | — | **Caster change markers collapsed to one dot** (§7.6). The ליהוק column on `/lihukim` carried three unlabelled marks — amber `⚠` for a room added or cancelled, amber or red `!` for every other change — encoding change-type in the glyph and urgency in the colour, with no tooltips on either. Each fired only when its own banner was already on screen, so none of them carried information the banner did not. Replaced by a single dot whose only job is pointing at the row, red when actors are already cast. Fixed alongside: the other-change banner listed `ROOM_ADDED` details as well as its own, reporting a room addition twice. |

| Aug 2026 | — | **Casting reduced to three states on the Tech's screens** (§7.7, branch `casting_three_state`). The ליהוק column (§8.2) and the ליהוק section on Workshop Detail (§8.4) now show `—` / ⏳ / ✓ and no number at all; the readiness checklist carries the same three states in words. Three successive attempts at a fraction each failed structurally — the Caster's slot count reads `0/6` for two actors across three rooms; Step 1 confirmations showed a green "all actors confirmed" on a workshop nobody had been assigned to; and the hand-typed request as a denominator created uncastable people, displaying `1/3` the moment casting was sent. Slots, confirmations and requested bodies are three different cardinalities and no fraction reconciles them. The Tech reads detail by expanding הצג שחקנים, which already lists every room with `חסר` where an actor is missing. `castingProgress()` collapses to two booleans; `filled` / `total` / `allConfirmed`, the person-line model and the 🎬 chip are all deleted. READY condition 2 and the Caster's own `X/Y` are untouched. |

| Aug 2026 | — | **Feedback delete added, Manager only** (branch `feedback_delete`, §8.7). A 🗑 control per row in the actor profile's היסטוריית פידבק table, behind a confirmation dialog; the Feedback Documenter keeps enter/edit/export and does not see the column (§5.2). Hard delete — no soft-delete flag, no undo — via a new `DELETE /api/feedback/[id]` guarded on MANAGER in the route itself. The route calls `checkAndAdvanceStatus()` on the workshop explicitly, the same way removing a Step 1 confirmed actor triggers the READY → SPECIFIED check, so a workshop that loses its last complete record regresses CLOSED → CLOSING (§4.4). No schema change, no migration. |

| Aug 2026 | — | **Three small Tech-facing fixes** (branch `tech_view_fixes`, §8.2, §8.10). (1) READY condition 3 on Workshop Detail now reads *הועתק לגוגל פורם של המשוב* instead of the misleading *טופס פידבק הועבר* — nothing was ever "passed on"; the Tech copies a generated string into the Google Form. (2) New `הסתר סדנאות שממתינות רק לפידבק` toggle on the workshop table, persisted per user in `localStorage`. (3) The scenario counts on רשימות מערכת counted cancelled scenarios and scenarios of cancelled workshops; both `GET /api/nosim` and `GET /api/modelim` now filter them out. No schema change, no migration. |

| **20 Aug 2026** | — | **Supabase Data API disabled on production — security fix, no code change** (new §2.3.1). §13 item 8 asked whether the Data API exposed the tables and assumed it did not. It did. The API was enabled with `public` exposed, and **all 21 Prisma-created tables carried full `anon` privileges — `SELECT, INSERT, UPDATE, DELETE, TRUNCATE`, not read-only — with RLS on none of them.** Cause: Supabase's default privileges on `public` grant everything to `anon`/`authenticated` for tables created by the `postgres` role, which is the role Prisma connects as; tables inherit those grants silently at creation. Anyone holding the project's anon key therefore had full read/write on `Person` (staff emails, bcrypt hashes), `Actor`, `Feedback` and `Organization`, bypassing every route-handler permission check (§5.2). Mitigating factor: the anon key is not published anywhere — the app ships no Supabase client and holds no anon key in any environment variable. **Fixed by disabling the Data API in the dashboard**, verified safe three ways (no `@supabase/supabase-js` in the lockfile; no `createClient`/`rest/v1` in `src/`; no anon or service-role key in any Vercel env var; the nightly backup uses `pg` + Google Drive). Grants and RLS deliberately left as they are — **the disabled API is the only control, so it must stay disabled; every future table will inherit the same grants.** Revoke SQL and the re-enable/rollback note are in §2.3.1. `sim_crm_testing` has identical grants and its Data API state is still unverified. |

| **22 Aug 2026** | — | **טבלאות פיבוט** (branch `pivot_tables`, §8.12 rewritten, §5.1, §5.2, §3.5). `/yaadot` renamed from *יעדי סדנאות* — route unchanged — and opened to **Tech**, who may edit rows but not the יעד שנתי. The four-row allocation table is replaced by a **12 month × 4 שיוך תקציבי** grid modelled on the centre's own Excel workbook, plus a new month-level view with one row per workshop. New **חדרים לספירה** (`src/lib/counted-rooms.ts`) replaces the raw room count in *all* allocation math: a live workshop counts its active rooms, one cancelled at NEW counts 0, one cancelled after איתור צרכים counts **1** regardless of rooms booked, and `countedRoomsOverride` beats any of them. **Cancelled workshops now enter the annual rollup**, which they never did before — the 2026 figures move as a result. A computed, uneditable **ביטול** column reads *מבוטל* or *בוטל לאחר איתור צרכים*; it is derived live and kept separate from the new free-text `pivotNotes` so a Tech cannot blur the distinction. `.xlsx` export via `exceljs`, סיכום-only or full. Two nullable columns (`20260822120000_add_pivot_fields`); **no backfill needed** — cancelling never writes `status`, so `status` is already frozen at the moment of cancellation on every historical row, which is also why no `preCancellationStatus` snapshot column exists. |


| **25 Aug 2026** | — | **Caster lands on ליהוק, and sees cast workshops there** (§8.1, §8.5). Login redirected everyone to `/sadnaot` — a page not in the Caster's navigation and of no use to her — because the destination was hardcoded in three places (`/login`, `/change-password`, and the `/` redirect, which picked the first *nav* item a role could reach and sent the Caster to the calendar). All three now call one `homePathFor()` in `src/lib/roles.ts`. On the ליהוק landing page, `ממתינות בלבד` was the only filter and defaulted on, hiding every completed casting; it now defaults **off** beside a new `סדנאות עתידיות בלבד` pill that defaults **on**, so the Caster opens on all upcoming workshops and can reopen a finished casting to edit it. The counter beside the heading reports rows displayed rather than an unfiltered total. No schema change and no permission change: `/sadnaot` is still reachable by direct URL for the Caster, since `/luach` — which is open to her — links workshop blocks straight into workshop detail. Blocking the route would have to come with a Caster-specific target for those clicks. |

| **29 Aug 2026** | — | **Readiness alert — a week out and not מוכן** (branch `readiness_alert`, new §4.8, §4.3, §8.2, §8.4, §11). Every flag in the system fired *after* the date had passed; nothing warned that a workshop three days away still had no presentations and half a casting. A workshop now raises an alert while it is `סדנה חדשה` or `בוצע איתור צרכים`, uncancelled, and **0–7 days out**: a red roll-up panel above the workshop table for Manager and Tech naming each unmet condition as a chip, a red-tinted row with a `🚨 בעוד N ימים — לא מוכן` badge for every role, a `🚨 לא מוכנות לשבוע הקרוב` filter pill, and a red banner at the top of the Workshop Detail banner stack that turns the readiness checklist red to match. A `סדנה חדשה` reports only `איתור צרכים`, since nothing downstream can be done before it. **A live condition, not an event — no dismiss button and no `localStorage` key**, unlike the cancellation and postponement banners; it clears itself when the last condition is met or the date passes. New `src/lib/workshop-readiness.ts` now owns the five READY conditions, and `checkAndAdvanceStatus()` calls into it instead of testing them inline — the gate, the alert and the checklist read one implementation, and its casting test delegates to `castingProgress()` (§7.7). Days are counted on Israel's calendar via `Asia/Jerusalem`, not the server's UTC clock, which would read a day early every Israeli evening. **No schema change, no migration.** Also removed: the unused `daysUntil` / `scenarioUrgency` fields on `GET /api/workshops`, dead since no screen ever fetched that route — a red-at-7-days rule that had been computed and thrown away. |

| **1 Sep 2026** | — | **The two feedback columns on the workshop table were both gated on casting slots** (branch `fix_feedback_badge`, §8.2). Both read `castingTotal` — the theoretical Step 2 count of scenarios × rooms + director — which is already > 0 the moment a scenario declares an actor requirement, long before anyone is cast. **הזנת פידבק** consequently rendered a green ✓ meaning "all feedback in" on workshops that had not yet happened: with no castings there were no missing records to count. Found on a workshop due the next morning. It is now gated on a new `feedbackExpected` — actors genuinely cast into active rooms, plus the director if one was cast, counted the same way the missing total is so missing can never exceed expected — which is what the Workshop Detail page had always used. **משוב משתתפים** was wrong in principle rather than in arithmetic: the participants' Google Form has nothing to do with casting, yet a workshop whose scenarios happened to require no actors was never asked for it at all. It now shows ⚠ whenever the form is outstanding from **בוצע איתור צרכים** onward, and `—` only where nothing is owed — a `סדנה חדשה`, which owes only its needs assessment, or a cancelled workshop. `castingTotal` survives for the ליהוק filter, which is genuinely about slots. **No schema change, no migration.** |

| **3 Sep 2026** | — | **Two Tech-facing UI fixes on Workshop Detail** (branch `tech_ui_fixes`, §8.4). (1) The **נכתב** control in the scenario table was a bare `✓ / ○` glyph button — attractive, but the techs did not read it as something to click. It is now a real `<input type="checkbox">`, matching the מצגת and מכתב checkboxes in the rooms table directly below it. Behaviour is unchanged apart from a short disabled state while the PATCH is in flight, which matters because un-ticking cascades server-side (clearing `pptReceived` on every room) and then reloads. Read-only viewers, cancelled scenarios and rows in edit mode keep the existing indicator. (2) A **לינק למשוב** link now sits beside the העתק button in the משוב משתתפים card, opening the participants' feedback form in a new tab so the copied string can be pasted straight in. One standing form serves every workshop, so the URL is a constant in the page rather than a field. **No schema change, no migration, no permission change.** |

| **6 Sep 2026** | — | **מגדר shown in words and colour, ♂ / ♀ retired** (branch `gender_color_labels`, new §6.7). The glyphs were confusing Techs, worst in the Step 2 room grid where a bare ♂ or ♀ sat beside each picker with no word anywhere near it. Every gender in the UI is now a Hebrew word — שחקנים כחול, שחקניות ורוד — across the casting page (filter, actor pool, both step headers, slot labels, scenario counts, requirements panel), Workshop Detail (scenario count inputs and read-outs, the add-scenario form, the שלח לליהוק form and summary, the casting overlay), and the actor screens (list filter and rows, profile header, both gender radio groups). Colour never stands alone — the word carries the meaning and the colour is the fast scan. One vocabulary throughout: the casting filter's זכר / נקבה and the *שחקנים (זכר)* labels are gone. Words, colours and tints live in one place, `src/lib/gender.ts` plus the `GenderTag` component, and singular/plural agrees with the number. Display layer only: no schema change, no migration, `MALE` / `FEMALE` untouched. |

| **8 Sep 2026** | — | **Finished workshops now reach בתהליך סגירה on their own** (branch `closing_sweep`, §4.4 revised). A workshop that ran the previous day was still showing מוכן the next morning, and only moved when someone opened it. The cause was not the transition rule but the fact that nothing ever evaluated it: `checkAndAdvanceStatus()` runs on a mutation or on `GET /api/sadnaot/[id]`, the workshops table reads `status` straight from the database, and the only cron in the project is the nightly backup. So the one status a workshop reaches by doing nothing was the one status that required someone to act. `GET /api/sadnaot` now sweeps the date-based leg for the whole table before responding — one `updateMany` moving every non-cancelled SPECIFIED/READY workshop whose end time has passed to CLOSING, reflected in that same response so the table never serves a status it has just superseded. Only that leg is swept; it is the only transition that depends on the date alone. NEW is untouched, as always (§4.4). The date test itself is extracted as `workshopHasEnded()` and shared with `checkAndAdvanceStatus()`, so the table and the workshop page cannot drift, and it now falls back to 23:59 on a missing or malformed `endTime` — the previous inline parse turned bad data into an Invalid Date, which compares false against every clock and would have left such a workshop unable to close at all. No schema change, no migration. |
| **8 Sep 2026** | — | **Casting: the invalidated-slot bug, and asking the Tech to act only when she has to** (branch `casting_staleness`, new §7.2.1, §7.7 revised). **The bug.** Changing a scenario's actor counts after the handoff was silent and worse than silent: a slot is identified by (scenario, room, `slotGender`, `slotIndex`) and the Step 2 grid renders slots from the *current* counts, so flipping one שחקן to one שחקנית left the male casting row in the database, unreachable from the UI but still counted by `castingProgress`, which compares totals. The workshop read ליהוק הושלם and sat at מוכן while the Caster saw an empty slot, and a counts-only edit never re-evaluated status at all. Those castings are now deleted and the status re-checked (§7.4). **Notification.** `SCENARIO_ACTORS_CHANGED` and `SCENARIO_ADDED` were silent and now reach the Caster; the change-log vocabulary moves to `src/lib/casting-change-log.ts`, having been an inline literal in three places, two of them allowlists that dropped a missing type silently. **`COUNTS_CHANGED` had never fired in the real workflow** — written only by the workshop PATCH route, which nothing calls with the pool numbers, while the send form posts to `send-to-casting`, which wrote a bare `RESENT`. So the Caster was never told her Step 1 pool had changed, nor that a reduction had **silently deleted confirmed actors and their Step 2 assignments**. It now carries the numbers and the removed actors' names, and the empty `RESENT` beside it is suppressed. Her landing-page banner lists changes one per line instead of comma-joining them into a sentence. **Asking the Tech.** A first draft flagged every post-handoff change, on the theory that requirements had to be re-sent. Testing showed the premise was false — the Caster reads scenarios live and is banner-notified — so the bar and prompt now fire **only** when the confirmed pool can no longer cover the deepest scenario, which empties her Step 2 picker and is the one thing only the Tech can fix. That made the test current-state rather than change-log-derived, deleting an entire module, both change-log queries, and an epoch constant that existed only to stop historical rows raising bars on live workshops. ליהוק gains a fourth state, **BLOCKED**, reading ⏳! in red on the workshop table and Workshop Detail; it outranks COMPLETE, because the old casting still fills the old slots. Being blocked is deliberately **not** a READY condition (§7.7). `roomAddedWarning` is retired (§3.5). Also `npm run check:casting` — 21 pure-function checks, the repo's first automated tests. |


| **9 Sep 2026** | — | **מפעילה טכנית בכירה — a senior Tech rank** (branch `senior_tech`, new §5.4, §1.1, §5.2, §5.3 item 5). One of the techs needed to open organizations and workshops without becoming a Manager. Implemented as a sixth `Role` enum value, `SENIOR_TECH`, that **implies** `TECH` rather than replacing or duplicating it: `expandRoles()` runs the stored roles through the implication once, inside `authorize()`, so the token carries both and all ~30 existing `TECH` string tests keep working untouched. The alternative — teaching every guard a second role name — fails silently the first time one is missed, and a missed guard removes a right she uses daily rather than raising an error. Only the four rights that separate her from a Tech name the new role, and they do it through capability lists (`CAN_MANAGE_ORGS`, `CAN_CREATE_WORKSHOP`, `CAN_CANCEL_WORKSHOP`) rather than bare literals: organization create/edit, participant-group creation, workshop creation, workshop cancellation. Cancellation carries the postponement-warning dismissal with it, since she is now the one whose date change raises it. **Two corrections made in passing.** §5.2 had claimed since v1.0 that Tech could create and edit organizations; the code never allowed it, and the table now matches reality — that right went to Senior Tech, not to every Tech. And the new-workshop form fetched its facilitator list from `GET /api/users`, which is Manager-only, so a Senior Tech would have received a 403 body where an array was expected and crashed the form; it now uses `GET /api/facilitators`, which is open to any signed-in user and returns the same people. Also: `/irgunnim/new` gains a middleware rule, `displayRoles()` keeps the header badge from reading both labels, the users screen shows the implied מפעילה טכנית checkbox ticked and locked, and `npm run check:roles` adds 31 pure-function checks over the implication and the capability lists. **Migration `20260909120000_add_senior_tech_role` is one `ALTER TYPE` and is additive** — no backfill, nobody holds the role until the Manager grants it. **A role change takes effect only at her next login**, roles being baked into the JWT; true of every role change, worth saying out loud here. |

| **10 Sep 2026** | — | **The organization field on the new-workshop form is searchable** (branch `org_search`, §8.3). The plain `<select>` listed every organization in the order `GET /api/irgunnim` happens to return — most recent workshop first — which is right for the organizations table and useless in a picker: with the list about to grow past what fits on a screen, finding an org meant scrolling an order nobody can predict. It is now a combobox (`src/components/OrgCombobox.tsx`), **alphabetical by Hebrew collation** and filtered by **substring rather than prefix** — typing `אב` keeps `מכללת אבן ספיר` as readily as `אבן גבירול`, because staff know an organization by a word in its name, not by its first letter. Name and city are both searched, punctuation is folded away on both sides so `ביס` finds `בי"ס`, the matched run is highlighted, and the list caps at 100 rendered rows. The ordering and matching are pure functions in `src/lib/org-search.ts` with 16 checks behind `npm run check:orgsearch`, kept out of the component so they can be verified without a browser. The field loses its native `required` attribute — the submit button's existing `canSubmit` already demands an organization, so the form cannot be submitted without one. **No schema change, no migration, no API change.** |

| **15 Sep 2026** | — | **Actor feedback is no longer a closing condition** (branch `feedback_not_required`, §4.5, §4.4, §4.6, §8.2, §8.8, §11). `CLOSING → CLOSED` is now gated on the מכתבים alone, and `CLOSED → CLOSING` on a letter being unchecked; entering, editing or deleting feedback no longer moves the status, and the two `checkAndAdvanceStatus()` calls in the feedback routes were removed with the conditions they served. Feedback stays fully editable in `סגור`, and the הזנת פידבק column, the counter on Workshop Detail and the `⏳ פידבק חסר` filter still measure completeness exactly as before — it is tracked, just never blocking. Since the workshops it matches are now `סגור` and the default view hides those, `⏳ פידבק חסר` switches the view to `הכל` when turned on; the `הסתר סדנאות שממתינות רק לפידבק` toggle was removed, its state having become unreachable. The Workshop Detail closing checklist needed no change — it had listed only the מכתבים for some time, so the gate now matches what the screen already said. The PPT late-entry exception (§4.6) was widened from CLOSING to CLOSED, since workshops now close while that entry is still plausible. No schema change, no migration. Existing rows in `בתהליך סגירה` that already meet the new condition close on their next visit — `GET /api/sadnaot/[id]` re-evaluates on load. |
| **15 Sep 2026** | — | **Organizations list alphabetical, and duplicate names warned about** (branch `org_dedupe`, §8.9). The list defaulted to סדנה אחרונה — an order nobody can predict when looking for a known organization — and nothing stopped the same organization being entered twice, which a new Manager promptly did. `/irgunnim` now defaults to **א״ב**; alphabetical is also the stable tie-break under the other two sorts, and the group pills inside a card are sorted too. On the name field of all three organization forms, a new `DuplicateOrgWarning` panel names the matches already on file while the name is still being typed, and `POST /api/irgunnim` / `PATCH /api/irgunnim/[id]` refuse an exact match once with `409` before accepting the resend with `allowDuplicate: true`. **Advisory, not a uniqueness constraint** — two schools can legitimately share a name in two cities, so no unique index was added and nothing existing had to be cleaned up first; organizations already sharing a name instead show a **שם כפול** badge on the list, computed across every organization so a filter cannot hide it. Matching reuses `orgSearchKey()` from the `org_search` work — `ביס` matches `בי"ס` — and adds a softer `contains` tier on whole words, which warns in the forms but never triggers the `409`. New `findDuplicateOrgs()` in `src/lib/org-search.ts`, with 15 further checks under `npm run check:orgsearch`. **No schema change, no migration.** |

| **15 Sep 2026** | — | **An organization can be deleted, and a duplicate merged away** (branch `org_delete`, §3.3, §3.4, §5.2, §8.9). The `org_dedupe` work a day earlier added detection but no cleanup, so the duplicates it flags sat in the data permanently. Hiding one would not have helped: a duplicate's workshops stay attached to it, which splits the school's per-organization room counts in half, prints it twice under two spellings in the pivot export, and — the real damage — lets the two copies carry **different שיוך תקציבי**, so one school's rooms count against two budget lines with nothing on screen to show it. Note that יעדים totals were never wrong; `getPivotRows()` emits one row per workshop and `buildAnnualGrid()` buckets by שיוך, so nothing was ever double-counted. There is now **one action, מחיקת ארגון, and merging is what it does when the organization is not empty** — an empty organization is deleted outright, one with groups is refused with `409` until a destination is named, mirroring the `ON DELETE RESTRICT` the database already enforces. Structurally this is cheap: nothing but `ParticipantGroup.organizationId` references an organization, so repointing one column carries every workshop, room, casting and feedback with it, past and future alike, and no date logic is needed. Groups whose names match under `orgSearchKey` fold into one rather than arriving as twins, the destination's notes gain the only surviving record that the deleted organization existed, and a point of contact held only by the deleted copy is carried over — otherwise the single field a merge would destroy. **The destination's שיוך תקציבי then governs every moved workshop, including delivered ones, so the dialog warns when the two differ**; the annual grand total cannot move, and the end-to-end check asserts exactly that. Manager only via a new `CAN_DELETE_ORG`, deliberately narrower than `CAN_MANAGE_ORGS` — a Senior Tech creates the duplicates but does not resolve them. New `src/lib/org-merge.ts` (pure, 23 checks under `npm run check:orgmerge`), `src/lib/org-merge-tx.ts` (the transaction, shared by the route and the test), `src/components/DeleteOrgDialog.tsx`, and `scripts/verify-org-merge-e2e.ts`, which runs the shipped merge against the test database and refuses to run anywhere else. **No schema change, no migration.** |
| **15 Sep 2026** | — | **משימות נוספות — the Tech's pre-workshop checklist now blocks מוכן** (branch `minor_tasks`, new §4.3.1, §3.5, §4.3, §4.4, §4.8, §8.2, §8.4, §11). The five READY conditions covered the big pieces of work and nothing else, so a workshop could sit in `מוכן` with nothing booked in תיקתק, no names in, no תקצירים printed. Six further tasks are now blocking conditions in their own right — הוזמן בתיקתק · שמות התקבלו · לוח זמנים + נשלח בקבוצה · תרחישים הודפסו + נשלחו בקבוצה · תקצירים הודפסו, plus **הוכנו תיקיות ואביזרי תפאורה for `EXTERNAL` workshops only**, which is absent rather than pre-satisfied elsewhere, so a workshop shows `x/5` or `x/6`. Changing a `מוכן` workshop's location to חיצוני therefore regresses it, which the existing `checkAndAdvanceStatus()` call on the workshop PATCH route already handles. **They are deliberately not on the workshop page**: seven checkboxes inline buried the five conditions the page is built around, so they live behind one `משימות נוספות (x/y)` chip that opens an overlay, reachable from the readiness checklist and — for the statuses without one — from a standalone chip, since תיקתק is booked long before איתור צרכים is marked. The chip's colour is **graduated by date** (green complete · red inside 7 days, sharing `READINESS_ALERT_DAYS` with the alert · amber to 14 days · grey beyond, and grey once past), because every task blocks but a workshop three months out with nothing ticked is normal and red there teaches people to ignore red. In the §4.8 alert the two halves are reported separately and styled unalike: every big blocker named, at most **three** minor tasks named from the front of the catalogue order with the rest as `+N נוספות`, and on the workshops table a **count only** — that banner is one row per workshop and three named tasks each made a wall of chips. **A `סדנה חדשה` lists its minor tasks too**, unlike the four big conditions downstream of איתור צרכים which the alert suppresses: תיקתק is booked and names are chased before the needs assessment is marked, so those are outstanding work, not work blocked behind something else. `MINOR_TASKS` in new `src/lib/workshop-minor-tasks.ts` carries `{ key, label, blocking, scope }` per task and is the only place the list, its order and its applicability are decided; the PATCH route saves whatever it lists, so adding a task is a column and a catalogue row. `blocking` is per-task by design — the Techs may yet demote one, and flipping that flag keeps it in the overlay while dropping it from the gate. 45 checks under `npm run check:minor-tasks`. **Migration `20260915120000_add_minor_tasks` adds six `BOOLEAN NOT NULL DEFAULT false` columns — and needs no backfill**, which is worth stating because the obvious fear is that it regresses every historical `מוכן` workshop: it cannot, since the `CLOSING`/`CLOSED` branches of `checkAndAdvanceStatus()` never evaluate the READY conditions and `readinessAlert()` is silent for any past date or non-NEW/SPECIFIED status. Future-dated workshops *are* affected, deliberately — so the Techs meet a batch of unticked boxes on near-term workshops the first time they open them after the deploy. |
| **16 Sep 2026** | — | **Three pieces of checklist noise removed** (branch `minor_tasks`, §4.3, §4.3.1, §8.4). (1) The `משימות נוספות` checklist line no longer previews the next outstanding task: naming one while four were outstanding read as though that were the only one left, and the `x/y` already carries how much remains. (2) The overlay no longer explains itself to מרכז/זום workshops — the EXTERNAL-only תיקיות ואביזרי תפאורה task is simply absent, because a task that does not apply is not news. (3) **READY condition 5's checklist row is now hidden unless `OTHER` is selected**, dropping `חדר אינו טעון אישור` and `הסדנה אינה במרכז — אין חדר לאישור`. A satisfied condition is never the reason a workshop failed to reach מוכן, so a "nothing to do here" row cannot help anyone diagnose one — and showing it while the EXTERNAL-only minor task is hidden outright was inconsistent. All three are display-only: the gate in `unmetReadyConditions()` / `unmetMinorTasks()` is untouched, and the 45 checks pass unchanged. |
| **17 Sep 2026** | — | **A workshop needing no actors can reach מוכן** (branch `casting_not_needed`, §4.3 cond. 2, §7.7). READY condition 2 was unmeetable for a workshop whose active scenarios ask for no actors and which wants no director: `שלח לליהוק` refuses it for want of דרישות שחקנים, and `castingProgress().complete` requires `slotTotal > 0`, which such a workshop can never reach. There was no action available to any role that would move it out of `בוצע איתור צרכים` — and inside a week it raised a readiness alert naming `ליהוק` as missing, with nothing anyone could do about it. `castingProgress()` now also returns **`required`** — true when any active scenario asks for an actor or a director was requested — and condition 2 is skipped when it is false, exactly as condition 5 is skipped when there is no חדר אחר to approve; the checklist row is hidden rather than pre-ticked, for the same reason condition 5's is. `required` is **not** gated on active rooms, unlike `complete`: a workshop that declares actors before any room exists still needs casting, and saying otherwise would hide condition 2 behind condition 1. The gate switches back on at the first actor-requiring scenario or director request, regressing `מוכן → בוצע איתור צרכים` — so `POST /api/sadnaot/[id]/scenarios` now calls `checkAndAdvanceStatus()` and returns `workshopStatus`, which it was alone among the scenario mutations in not doing; the regression used to wait for whatever mutation or page load came next. `castingState()` gains a fifth state, **NOT_NEEDED**, outranking `started` so a stale `castingSentAt` left behind by zeroed counts cannot read as in progress; it draws the same grey dash as *not started* in the workshops table but carries its own `אין צורך בליהוק` tooltip. 9 further checks under `npm run check:casting`. **No schema change, no migration.** |
| **17 Sep 2026** | — | **Three follow-ups from testing `casting_not_needed`** (same branch, §4.3 cond. 2, §7.7). (1) **`שלח לליהוק` lit up for a workshop needing nobody.** The button enabled on דרישות שחקנים *text*, and the add-scenario form requires that text of every scenario — so a 0/0 workshop offered a live hand-over with nothing in it to cast. `castingRequired()` is now its own export from `casting-progress.ts`, and the button, `POST …/send-to-casting` (`400`, `אין צורך בליהוק — אף תרחיש אינו דורש שחקנים`) and the READY gate all ask it rather than each deciding for itself; the route checks it **before** the דרישות שחקנים and מודל סימולציה guards, whose messages would otherwise send the Tech to fix a scenario that is not the problem, and the section shows that one reason in place of the other two. (2) **Cancelling the last actor-requiring scenario needed a page refresh to show `מוכן`.** `DELETE /api/sadnaot/[id]/scenarios/[sid]` never called `checkAndAdvanceStatus()` — a gap that predates this work, since cancelling a scenario also removes slots and can complete casting — and now does, returning `workshopStatus` like its sibling routes. (3) A **`במאי/ת נדרש/ת`** workshop with no actors regresses correctly but still cannot be sent to casting, since the send needs a scenario carrying דרישות שחקנים. Left as is: a במאי/ת with nobody to direct is not a real workshop, and the Techs confirm it does not occur. **No schema change, no migration.** |
| **24 Sep 2026** | — | **Cancelled workshops no longer counted on the organization pages** (branch `fix/org-cancelled-counts`, §8.9). An organization whose only workshop had been cancelled showed `סה"כ חדרים שבוצעו: 1` on its detail page and `1 סדנאות · אחרונה: <date>` on its `/irgunnim` card. The per-group rows already skipped cancelled workshops, but the list endpoint and the detail page's room totals did not — and cancelling a workshop leaves its rooms uncancelled, so they still counted. `GET /api/irgunnim` now fetches only live workshops; `GET /api/irgunnim/[id]` drops cancelled ones before summing rooms. The §8.9 note, which already claimed this, now says precisely what each figure excludes. **No schema change, no migration.** |
| **29 Sep 2026** | — | **A workshop created twice from the organization page** (branch `fix/duplicate-workshop`, §8.3). A Manager created one workshop and then, 2½ minutes later, the same one again — same group, date and times. The second was a fresh submission, not a network retry: it reused the group the first had just made. The first save had worked, but nothing said so convincingly. The form sent the Manager to the full workshop list, where a date three weeks out sat well down the page, contrary to §8.3, which always said Workshop Detail; and a network error or non-JSON error page threw inside the submit handler, leaving the button on `שומר...` with no message. Three fixes: the form now opens the new workshop's page; a failed save shows an error and re-enables the button; and `POST /api/sadnaot` refuses an exact duplicate (same group, date and start time, existing one not cancelled) with a `409` and a link to the existing workshop. Kept that narrow on purpose, so two groups from one school at the same hour still book. **No schema change, no migration.** |
| **29 Sep 2026** | — | **Calendar and workshop detail work on a phone and tablet** (branch `claude/workshop-calendar-mobile-98g8x7`, §6.2, §8.4, §8.6). A Tech asked about a workshop away from her desk needs the calendar, the facilitators, the author, the room count, the notes and the casting state. Below `lg` the calendar renders its range as a list of every day, empty days as one muted line, instead of the seven-column grid; below `md` the workshop page stacks (scenarios become cards, header details one column) and the app shell's nav scrolls sideways. No control is removed at any width. The rest of the CRM, including the workshop table, stays desktop-first. No schema, route or permission change. |

| **30 Sep 2026** | — | **The notification window — dismissed banners stopped coming back, and the backlog ended** (branch `notification_window`, new §4.7.1, §3.5, §7.6, §11). A Manager reported seeing banners he had dismissed weeks earlier, including a test workshop cancelled on the system's first day. Nothing had resurrected them: the three event banners (סדנה בוטלה, הסדנה נדחתה, חדר בוטל) had **no end condition at all** — each showed for every matching workshop the system had ever held, forever, until each user personally clicked הבנתי in their own browser — and dismissal lived only in `localStorage`, so a different browser, or a new account, started from an empty set and was shown the entire history of the centre. What made it visible was a new Manager logging in for the first time. A banner now shows only while the event is **under 14 days old** (`NOTIFICATION_WINDOW_DAYS`) **and newer than the viewer's own account** (`Person.createdAt`), both applied server-side in `/api/sadnaot` and `/api/lihukim` via new `src/lib/notification-window.ts`; the client renders a banner exactly when the API sent a timestamp, and does no date maths. Three nullable columns (`20260930120000_add_notification_timestamps`) carry the event times, because the booleans record *whether* a warning stands and never *when* — a workshop dated March can be cancelled in September. **Backfilled by proxy:** warnings on *future-dated* workshops were stamped `now()` and kept their banners for 14 more days; past-dated ones were left NULL and went silent. The real times were unrecoverable — `Workshop` has no `updatedAt` and cancelling one writes no change-log row — and leaving everything NULL would have silenced a cancellation made minutes before the migration, which no one could then raise again. On production this carried 11 alerts forward and retired 6. The booleans are untouched, so `cancelled` still strikes the row through and the two warning flags still raise their permanent Workshop Detail banners. Two bugs fixed alongside. Dismissal is now keyed per **event** (`<workshopId>:<eventAtISO>`) rather than per workshop, so dismissing one room cancellation no longer silently swallows every later one on that workshop; and `simcrm:dismissed-logs-overview` gained the `:<userId>` suffix every other key in that file already had, so two people sharing a browser no longer share their casting change-log dismissals. Stored keys are pruned once their event ages out, bounding arrays that previously grew for the life of the account. **Deliberate consequence, asserted in `npm run check:notifications`:** a manager who joins three days after a cancellation is never told about it — on a handover the outgoing manager owned that conversation. Not windowed: the Workshop Detail banners and the Caster's `/lihukim/[id]` change logs, which describe the workshop in front of you rather than announcing news. |
| **10 Oct 2026** | — | **A start-time change is a postponement** (§4.7, §3.5, §3.12, §11). Moving a workshop from 09:00 to 13:00 raised nothing — no banner for the Tech, no alert for the Caster — though everyone involved had been told 09:00. It now sets `postponedWarning` exactly as a date change does, and writes the same `DATE_CHANGED` log entry, naming the new time; a save that moves both writes one entry carrying both. The banners and the change-log label now read *מועד הסדנה שונה* rather than *הסדנה נדחתה*, which was wrong for a workshop brought forward. The Workshop Detail banner's dismissal is keyed on date and start time. |
| **10 Oct 2026** | — | **אימון שחקנים — the actors' pre-workshop training** (new §3.5.1, §3.5, §3.12, §4.7, §5.2, §7.2, §8.4, §8.5, §11). The Caster had nowhere to read when and where the actors train, though they need it before they commit. Stored as an offset from the workshop's start (default -60) plus an *אימון בזום* override; the place follows the workshop. Preset on every new workshop, so it is never missing and is not a send precondition — it opens the send form instead. Workshops already sent to casting were left **empty** by the migration rather than given a guessed time. A date or start-time change moves it, with a confirmation, a red banner line and the new training in the Caster's `DATE_CHANGED` entry; other changes write the new `TRAINING_CHANGED`. Migration `20261010120000_add_actor_training`; `npm run check:training`. |
| **11 Oct 2026** | — | **The Tech is told when the אימון שחקנים changes** (§3.5, §3.5.1, §4.7, §4.7.1, §11). Only the Caster was: a training moved to Zoom reached her change log and nobody else, though the מתחקרים need it too and hear only through the Tech. A change to the training on its own now stamps `trainingChangedAt` and raises a blue banner for Manager and Tech on Workshop Detail and the workshop table, under the §4.7.1 window. A postponement keeps its own banner, which now carries the moved training on the table too. The postponement confirmation and its training line no longer wait for casting to have been sent. Migration `20261011120000_add_training_changed_at`. |
| **12 Oct 2026** | — | **Personal colour themes** (new §6.9, §6.8). A 🎨 button in the header lets each user pick one of five palettes — כיתקטיקה, ים, שקיעה, יער, לבנדר. Only the navy family and teal change; green, status and RAG colours are fixed, and the two navy status pills moved to fixed `status-navy` tokens so a theme can't recolour a status. Stored per user in `localStorage`. Under trial. **No schema change, no migration.** |
| **12 Oct 2026** | — | **Personal header background** (§6.9, §6.1). The 🎨 popover gains *רקע לכותרת*: a faint built-in pattern behind the header and the login page — אבן ירושלמית, ענפי זית, גלים, רימונים, פריחה, גיאומטרי, or לפי העונה, which follows the Hebrew month. Tinted by the colour theme. Off by default; stored with the theme. Under trial. **No schema change, no migration.** |
| **12 Oct 2026** | — | **Greeting and closing celebration** (§6.9, §6.8). The header greets the user by first name and Israel time — בוקר טוב, צהריים טובים, ערב טוב, לילה טוב, שבת שלום / שבוע טוב, and a few holiday greetings. When the last letter closes a workshop on its Workshop Detail page, a short burst of confetti and a message mark it. Display-only; status logic untouched. Under trial. **No schema change, no migration.** |
| **12 Oct 2026** | — | **🎭 Party effects** (§6.9, §6.8). A 🎭 button in the header plays a few seconds of nonsense: פסיכדלי (rows bounce in rainbow colours), כוח משיכה (every letter falls into a pile, then flies back), ריקוד (rows form a dancing figure), or אקראי. Nothing can be clicked while one runs; a click or Esc ends it. Visible for the trial, to be hidden behind the logo later. **No schema change, no migration.** |
| **12 Oct 2026** | — | **Themes tint the page, and a dark theme** (§6.9). Testers found the themes barely visible, since only buttons and links changed. Each light theme now also washes the page canvas, header bar, nav strip and table headers in its colour, with cards left white. New **לילה** theme: Tailwind's white and gray scale inverted, pastel banners dimmed. Under trial. **No schema change, no migration.** |
| **12 Oct 2026** | — | **Party effects, round two** (§6.9). Psychedelic gains a melting, turning kaleidoscope made from live copies of the page. The dancer is now a woman dancing hula, in a grass skirt and lei. Optional synthesized sound, off by default, toggled from the 🎭 menu. Effects moved to `src/lib/fx/` and load only when the menu opens. Under trial. **No schema change, no migration.** |
| **12 Oct 2026** | — | **Eleven more party effects** (§6.9): ציפור וקן, מטריקס (with the two pills), מגן דוד (a menorah during Hanukkah), ההצגה מתחילה, פקמן, חור שחור, דומינו, מטוס נייר, אקווריום, זיקוקים, רעידת אדמה — fourteen in all for 🎲 אקראי, each with its own sound. Under trial. **No schema change, no migration.** |
| **12 Oct 2026** | — | **Party effects trimmed after testing** (§6.9). Dropped פסיכדלי, ההצגה מתחילה, חור שחור (choppy) and דומינו, leaving ten. An effect that can't run on a page now hands over to another at random, rather than to פסיכדלי. מטוס נייר works on pages without a table, where it used to give up. פקמן runs slower. **No schema change, no migration.** |
| **13 Oct 2026** | — | **Party effects, round three** (§6.9). Dropped כוח משיכה, מטוס נייר, זיקוקים and רעידת אדמה. New: **נדידת ציפורים** (letters become birds flying off in a V across a sunny sky, to *Morning Mood*) and **ארנב אוריגמי** (the page folds into an origami bunny that hops away through a forest). The hula dancer has hair made of rows, a smile and a fuller figure. The Matrix greets the signed-in user by first name, drops *The Matrix has you*, knocks on the door, and the red pill now bends a spoon. Pac-Man runs at a fixed, slower pace along up to four lanes. Eight effects in all. **No schema change, no migration.** |
| **14 Oct 2026** | — | **Trumpets for a closed workshop** (§6.9). The closing confetti now comes with a short synthesized trumpet fanfare, when sound is on in the 🎭 menu. **No schema change, no migration.** |
| **14 Oct 2026** | — | **Effects move behind the logo; the fanfare always plays** (§6.8, §6.9). The 🎭 header button is gone: five quick clicks on the logo open the effects menu, with a wobble, a filling ring and a countdown hint on the way. The closing-workshop trumpets now play regardless of the sound toggle. **No schema change, no migration.** |
| **14 Oct 2026** | — | **F-06 Facilitator PPT Generation designed** (§14 F-06, §14.1). Spec only — nothing built. Replaces the earlier outline, which assumed a separate generation project: the engine is now JavaScript inside the CRM. Records the token inventory agreed slide by slide, how slides are found by their tokens rather than by name, how the schedule and scenario DOCX files are parsed into an editable preview, and a pilot visible to Daniel's account only, enforced server-side. The scenario parser is to be shared with F-03. |
| **20 Oct 2026** | — | **The נועם אסרף theme** (§6.9). A seventh, much pinker theme that first asks *האם את נועם אסרף?* — no leaves things as they were, yes brings pink confetti and trumpets. **No schema change, no migration.** |
| **21 Oct 2026** | — | **Noam's portrait, and stronger hearts** (§6.9). Answering כן to *האם את נועם אסרף?* now brings up her cartoon portrait for a few seconds; the theme's background hearts and sparkles are now clearly visible. **No schema change, no migration.** |
| **21 Oct 2026** | — | **Evening greeting emoji** (§6.9). *ערב טוב* now carries 🌙 instead of 🌆 (a city at dusk), which read as a stray red icon of buildings. **No schema change, no migration.** |
| **21 Oct 2026** | — | **Softer hearts in the נועם אסרף theme** (§6.9). At full strength they made the page hard to work on; now about half the opacity and more widely spaced. **No schema change, no migration.** |
| **21 Oct 2026** | — | **Solid tables in the נועם אסרף theme** (§6.9). The workshop table had no background of its own, so the hearts showed through the rows; in this theme every table now sits on white. **No schema change, no migration.** |
| **22 Oct 2026** | — | **The name is נועם** (§6.9). The theme, its question and its caption spelled her name נעם; now נועם throughout. The theme's internal id stays `noam`, so anyone already on it keeps it. **No schema change, no migration.** |
| **28 Oct 2026** | — | **F-06 reviewed against Daniel's own deck** (§14 F-06). Spec only. The debriefer is static text in each facilitator's template, so `{{debriefer}}` and its gender exception are gone; organization and group share one cover line; the topics sit on the `לשם מה התכנסנו` slide; the scenario slide opens with `תקציר {{scenario.number}} למשתתפים: {{scenario.title}}` and its body now ends with the minutes line, replacing `{{scenario.time}}`. The generator sizes the scenario text itself, starting with a fixed larger title and a stepped body size. |
| **28 Oct 2026** | — | **F-06 engine and parsers built** (§14 F-06). `src/lib/deck/`: reads the schedule and scenario DOCX files, fills a template PPTX — tokens, the schedule row, one slide per scenario — and sizes the scenario text from the template's own spacing. Not wired to any route or screen yet. New dependencies `jszip` and `@xmldom/xmldom`; `npm run check:deck`. **No schema change, no migration.** |
| **28 Oct 2026** | — | **F-06 pilot: the `/matzgot` screen and sharing with the Techs** (§14 F-06, §3.14, §9.3). A hidden screen, Daniel's account only and enforced on every route: upload the template, pick a workshop, read the schedule and scenario Word files into an editable preview in the browser, generate, download. A deck can be shared with the Techs, who then find it behind a faint ⋯ at the foot of Workshop Detail. Files are stored in Postgres in chunks to stay under Vercel's 4.5 MB request and response limit. Migration `20261028120000_add_deck_files` (two new tables, `anon`/`authenticated` privileges revoked on both); both tables are left out of the nightly backup. |
| **28 Oct 2026** | — | **F-06: schedules for a day split into groups** (§14 F-06). A schedule whose table splits into a column per group for part of the day (`קבוצה א' / מרכז סימולציה` beside `קבוצה ב' / חדר 1.7`) yielded no rows: the reader trusted the two-column header. Rows are now read one by one — the time is whichever cell holds a range, the activity the simulation track's cell or else the one beside the time. Only a bare `התכנסות` is dropped now, so `התכנסות ופתיחה של הקבוצה` stays. |
| **28 Oct 2026** | — | **F-06: the schedule's error in its place** (§14 F-06). A schedule file yielding no rows reported it at the foot of the form, below the scenarios; it now shows under the schedule. |
| **28 Oct 2026** | — | **F-06: decks that fill their slides** (§14 F-06). A long organization name wrapped into the date: the cover line now shrinks to stay on one line. The schedule table was small and cramped: it now takes one size for the whole table and stretches to its frame, which the template makes much larger. Short scenarios now grow to 40pt, and the scenario text starts lower on its slide (template). The cover's organization and group are editable in the preview, since CRM names are not always slide-ready. Needs the revised template uploaded. |
| **28 Oct 2026** | — | **A seventh משימה נוספת: נפתחה קבוצת וואטסאפ** (§4.3.1, §3.5, §8.4). Inserted as task 2, straight after הוזמן בתיקתק, so the rest shift down one and the counts become `x/6` (centre/Zoom) and `x/7` (חיצוני). It blocks מוכן like the others. Migration `20261028120000_add_whatsapp_group_task` adds `whatsappGroupOpened BOOLEAN NOT NULL DEFAULT false` and — **unlike the original six — backfills it**: true wherever לוח זמנים + נשלח בקבוצה or תרחישים הודפסו + נשלחו בקבוצה is already ticked (both were sent *to the group*, so the group exists), and on every past or בתהליך סגירה / סגור workshop. Every מוכן workshop has both group tasks ticked, so none regresses — which matters because status is re-checked only when a workshop is opened or edited, and the readiness alert is silent for מוכן, so a regression would have hidden behind a stale badge. New workshops start unticked. Also corrected two stale lines in §8.4 (the overlay no longer shows a grey note for the EXTERNAL-only task) and the §4.3.1 claim that a new task is only a column and a catalogue row. |
| **28 Oct 2026** | — | **F-06: goal and minutes centred** (§14 F-06). On the scenario slide, the `מטרת…` and `לרשות…` lines are now centred; the brief keeps its alignment. |
| **28 Oct 2026** | — | **F-06: bold and underline in scenario text** (§14 F-06). In the preview, `*…*` becomes bold and `_…_` underlined on the scenario slide; a marker with no partner on its line stays as written. A hint above the scenarios says so. |
| **8 Nov 2026** | — | **F-06: decisions for widening to the Techs** (§14 F-06). Spec only — nothing built, and whether to build is still open. One template per facilitator, each using its own subset of tokens; a "צור מצגת" per Room's facilitator on Workshop Detail, opening the same screen prefilled; all Techs see every deck, replacing the share toggle; approved text saved per workshop and reused for every facilitator's deck, kept inside the deck screen. |
| **9 Nov 2026** | — | **F-06 widened to the Techs** (§14 F-06, §3.14, §5.2, §8.4, §8.14, §9.3). Branch `decks_for_techs`. Managers and Techs (`CAN_GENERATE_DECKS`) open the deck screen from a **מצגות מתחקרים** button on the rooms card; the Daniel-only email check, the share toggle and the ⋯ link are gone, and every Tech sees every deck. One template per facilitator, uploaded by the Manager in /settings (`CAN_MANAGE_DECK_TEMPLATES`), which reports the tokens found, unknown and missing. The text is entered once and saved per workshop, and the screen shows only the fields some template uses. One row per facilitator: generate (or all at once), download, and the room's existing מצגת box, which generating never ticks. Generating is blocked by the same rules as the מצגת box — every scenario written, the date not passed. Any empty token now comes out empty instead of staying visible; empty fields warn before generating instead of blocking; the icebreaker is never filled. Migration `20261109120000_decks_for_techs`: `DeckFile.ownerId` → `facilitatorId` (Daniel's template and decks stay his), plus `generatedById`, `templateId`, `label`, `tokens`, minus `sharedAt`; new table `WorkshopDeckContent`, in the nightly backup, `anon`/`authenticated` revoked. Several templates per facilitator recorded as later. |
| **15 Nov 2026** | — | **Unstaffed rooms no longer block closing** (branch `fix/letters_unstaffed_rooms`, §4.4, §4.5, §8.2). A workshop with a second room that was never staffed and never cancelled sat in `בתהליך סגירה` forever, waiting for a מכתב that could not be ticked — the box requires a facilitator. Two changes. (1) Once a workshop is in `בתהליך סגירה` or `סגור`, every active room still without a facilitator is **soft-cancelled by the system** (§4.4, `cancelUnstaffedRooms()`), from `checkAndAdvanceStatus()` and from the date sweep in `GET /api/sadnaot` — quietly, with no banner or Caster log, and keeping the room's castings; חדרים בפועל drops accordingly. (2) As a backstop, `CLOSING → CLOSED` (and the `CLOSED → CLOSING` regression) count only active rooms with a facilitator, as do the מכתבים column and the Workshop Detail closing checklist, through new `src/lib/room-letters.ts`. Nothing new blocks מוכן — an unstaffed room already did, through its מצגת. No schema change, no migration; stuck workshops are fixed and close on their next visit. |
| **9 Dec 2026** | — | **F-05 items 1–2: ייצוא פעילות שחקנים** (branch `actor_activity_export`, §14 F-05, §5.2, §8.5). A button on the ליהוק landing page, Manager and Caster (`CAN_EXPORT_ACTOR_ACTIVITY`), downloads an Excel file for a pay cycle (18th–17th), a calendar month or a custom range: sheet סדנאות (date, workshop, actors) and sheet שחקנים (actor, number of workshops, the workshops with dates). Step-2 castings on active rooms and scenarios, directors included and marked; past, non-cancelled workshops only. F-05's access widened from Manager-only for this export. `npm run check:actor-activity`. No schema change, no migration. |
| **10 Dec 2026** | — | **Tentative workshops: not confirmed, not prepared** (branch `tentative_reminder`, §4.9, §3, §4.4, §4.8, §8.2, §8.3, §8.4, §8.6, §11). Workshops postponed with no new date are entered with a decision deadline as their date and ticked טנטטיבית; no נדחה status, `date` stays required. While tentative, a workshop raises no readiness alert and does not move to בתהליך סגירה when its date passes. Instead, from 14 days before the date and for as long as it stays undecided, it shows a decision reminder: *לא אושרה — לאשר או לבטל*. Open tentative workshops are purple on the table and the calendar; new `❓ טנטטיביות` filter with a count of decisions due. `npm run check:tentative`. No schema change, no migration. |

---

*End of Specification — Version 2.0*
