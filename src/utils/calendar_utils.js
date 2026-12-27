/**
 * calendarUtils.js - shared by Calendar (container), MonthView and WeekView.
 * ALL assumptions about backend field names live in this file. Edit here only.
 */
import axios from 'axios'
import { DateTime } from 'luxon'

import { API } from '@/lib/api'



export const USER_TIME_ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone
export const DEFAULT_DURATION_MIN = 60  

/** Local "YYYY-MM-DD" key for a Date. */
export function dateKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

/** "12:30 PM" style time from an ISO string or Date. */
export function formatTime(value) {
  return new Date(value).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
}

/** True when two ISO strings point to the same instant (API times are UTC). */
export function sameInstant(apiDateTime, eventStart) {
  const a = DateTime.fromISO(apiDateTime, { zone: 'utc' }).toMillis()
  const b = DateTime.fromISO(eventStart).toMillis()
  return !Number.isNaN(a) && a === b
}

/* ------------------------------------------------------------------ */
/* ASSUMED BACKEND FIELDS  (change the right-hand side if they differ) */
/*   item.is_completed       boolean (see normalizeStatus below)        */
/*   item.duration            minutes (falls back to lesson.duration)   */
/*   item.slot / item.slot_id present when class came from a slot       */
/*   item.assignment_status   'done' | 'pending' | null (completed only)*/
/*   item.reschedule_request  { requested_date_time (UTC), reason }     */
/* ------------------------------------------------------------------ */
/**
 * Backend flag used here: item.is_completed (boolean). Everything else comes from the clock.
 *   completed -> is_completed is true
 *   missed    -> class end has passed and is_completed is false
 *   live      -> now is between start and end
 *   upcoming  -> start is in the future
 */
function normalizeStatus(item, startDT, endDT) {
  if (item.is_completed) return 'completed'
  const now = DateTime.now()
  if (now > endDT) return 'missed'
  if (now >= startDT) return 'live'
  return 'upcoming'
}


function normalizeSlotStatus(row, startDT, endDT) {
  const booked = row.booked ?? ['upcoming', 'completed', 'missed'].includes(row.status)
  const completed = row.is_completed ?? row.status === 'completed'
  const now = DateTime.now()
  if (booked) {
    if (completed) return 'completed'
    if (now < startDT) return 'upcoming'
    if (now <= endDT) return 'live'
    return 'missed'
  }
  return now < startDT ? 'open' : 'expired'
}

/** Converts one API lesson into a calendar event (start in the user's local zone). */
export function lessonToCalendarEvent(item) {
  const startDT = DateTime.fromISO(item.date_time, { zone: 'utc' }).setZone(USER_TIME_ZONE)
  const classType = item.group_class ? 'group' : 'oneOnone'
  const extendedProps = {
    studentId: item.student?.id ?? null,
    groupClassId: item.group_class?.id ?? null,
    type: item.lessontype,
    lessonId: item.id?? null,
    classType,
  }
  if (!startDT.isValid) return { id: `${classType}-${item.id}`, start: null, extendedProps }

  const durationMin = Number(item.duration ?? item.lesson?.duration) || DEFAULT_DURATION_MIN
  const endDT = startDT.plus({ minutes: durationMin })

  return {
    id: `${classType}-${item.id}`,
    title: item.lesson?.title || 'Class',
    subject: item.lessonType?? '',
    who: item.student?.user?.full_name ?? item.student?.name ?? item.student?.user?.first_name ?? item.group_class?.name ?? '',
    start: startDT.toISO(),
    end: endDT.toISO(),
    durationMin,
    status: normalizeStatus(item, startDT, endDT),
    isSlotClass: Boolean(item.slot ?? item.slot_id ?? item.is_slot_class),
    assignmentStatus: item.assignment_status ?? null,
    rescheduleRequest: item.reschedule_request ?? null,
    extendedProps,
  }
}

 

const PLAIN = ['open', 'expired']
/** open / expired = nobody booked it; every other status has a student + lesson */
export const isPlainSlot = (s) => PLAIN.includes(s.status)

/** /Myslots/ row -> one slot item (all statuses) */
export function slotRowToItem(row) {
  const startDT = DateTime.fromISO(row.datetime_utc, { zone: 'utc' }).setZone(USER_TIME_ZONE)
  if (!startDT.isValid) return null
  const durationMin = Number(row.duration) || 60
  const endDT = startDT.plus({ minutes: durationMin })
  return {
    id: `slot-${row.id}`,
    start: startDT.toISO(),
    end: endDT.toISO(),
    durationMin,
    status: normalizeSlotStatus(row, startDT, endDT),
    title: row.lesson_title || '',
    subject: row.subject ?? row.subject_type ?? '',
    who: row.student_name ?? '',
    isSlotClass: true, // lets the card/popover code show the "Slot" badge with no other changes
    assignmentStatus: row.assignment_status ?? null,
    rescheduleRequest: row.reschedule_request ?? null,
    extendedProps: { studentId: row.student_id ?? null, groupClassId: null, type: null, classType: 'oneOnone', slotId: row.id ,lessonId: row.lesson_id ?? null},
    raw: row,
  }
}

/**
 * Converts one API slot into a week-grid block. status: open | booked | expired
 * Reads datetime_utc (what /Myslots/ returns) or date_time. If the backend sends no
 * status, a slot is "open", and an open slot whose time has passed becomes "expired".
 */
export function slotToBlock(slot) {
  const startDT = DateTime.fromISO(slot.datetime_utc ?? slot.date_time, { zone: 'utc' }).setZone(USER_TIME_ZONE)
  if (!startDT.isValid) return null
  const durationMin = Number(slot.duration) || 60
  const endDT = startDT.plus({ minutes: durationMin })
  let status = slot.status ?? (slot.is_booked ? 'booked' : 'open')
  if (status === 'open' && endDT < DateTime.now()) status = 'expired'
  return {
    id: `slot-${slot.id}`,
    start: startDT.toISO(),
    end: endDT.toISO(),
    durationMin,
    status,
  }
}

/** GET a schedule endpoint; always resolves to an array (empty on failure). */
export async function fetchSchedule(url, signal) {
  try {
    const res = await axios.get(url, { signal })
    return Array.isArray(res.data) ? res.data : []
  } catch (err) {
    if (axios.isCancel(err)) return []
    console.error(`Failed to fetch ${url}`, err)
    return []
  }
}

// RESCHEDULE CLASSES____


export const rescheduleClass = (classId, studentId, date) =>
  axios.put(`${API}/reschedulingClassToAnotherDay/${classId}`, { student_id: studentId, date }, { withCredentials: true })

/** the id the reschedule endpoint expects (the lesson id, not the slot id) */
export const classIdOf = (x) => x.extendedProps?.lessonId ?? x.raw?.lesson_id ?? x.raw?.class_id ?? null