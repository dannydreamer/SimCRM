// Which rooms owe a מכתב — §4.5. Shared by the closing gate in
// `checkAndAdvanceStatus()`, the מכתבים column in the workshops table and the
// closing checklist on Workshop Detail, so the three can never disagree.
//
// Only an active room **with a facilitator** owes a letter. The letter is the
// facilitator's summary, and the box cannot be ticked on an unstaffed room
// (PATCH /api/sadnaot/[id]/rooms/[rid] refuses it) — so counting such a room
// would hold the workshop in בתהליך סגירה forever. That happened when a second
// room was booked, never staffed and never cancelled.

type LetterRoom = { cancelled?: boolean; facilitatorId: string | null; letterReceived: boolean }

/** Active rooms that have a facilitator, and so are expected to send a letter. */
export function roomsOwingLetter<R extends LetterRoom>(rooms: R[]): R[] {
  return rooms.filter((r) => !r.cancelled && r.facilitatorId)
}

/**
 * Letters received vs. expected. `allIn` needs at least one staffed room: a
 * workshop that ran with nobody assigned to any room is a data problem to be
 * looked at, not something to close silently.
 */
export function letterProgress(rooms: LetterRoom[]) {
  const owing = roomsOwingLetter(rooms)
  const filled = owing.filter((r) => r.letterReceived).length
  return { filled, total: owing.length, allIn: owing.length > 0 && filled === owing.length }
}
