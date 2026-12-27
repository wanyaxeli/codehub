/**
 * Calendar.jsx - container. Fetches lessons + slots, owns the Week | Month toggle,
 * the details navigation and the create-slot modal.
 */
import React, { useState, useEffect, useMemo, useCallback,useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { API } from '../../lib/api'
import { fetchSchedule, lessonToCalendarEvent, slotToBlock,slotRowToItem, sameInstant } from '@/utils/calendar_utils'
import MonthView from '@/Components/calendar/monthview'
import WeekView from '@/Components/calendar/weekview'
import CreateSlotModal from '@/Components/calendar/createSlotsModal_weekview_'
import { DateTime } from 'luxon'
import { USER_TIME_ZONE, rescheduleClass, classIdOf } from '@/utils/calendar_utils'
import RescheduleDialog from '@/Components/calendar/rescheduledialog'



const SLOTS_URL = `${API}/Myslots/` // same endpoint the Slots page already uses

// const raw= [
//   { "id": 201, 
//     "date": "2026-11-24", 
//     "time": "10:00",
//      "datetime_utc": "2026-11-24T07:00:00Z", 
//      "duration": 60, 
//      "status": "expired", 
//      "is_booked": false, 
//      "is_completed": false, 
//      "student_id": null, 
//      "student_name": null, 
//      "lesson_title": null ,
//       "subject": "Math" },
//   { "id": 202, "date": "2026-11-25", "time": "14:00", "datetime_utc": "2026-11-25T11:00:00Z", "duration": 60, "status": "completed", "is_booked": true, "is_completed": true, "student_id": 91, "student_name": "Zawadi M.", "lesson_title": "Adding fractions" , "subject": "Math" },
//   { "id": 203, "date": "2026-11-26", "time": "16:00", "datetime_utc": "2026-11-26T13:00:00Z", "duration": 45, "status": "missed", "is_booked": true, "is_completed": false, "student_id": 77, "student_name": "Imani W.", "lesson_title": "Place value","subject": "Math" },
//   { "id": 204, "date": "2026-12-01", "time": "09:00", "datetime_utc": "2026-12-01T06:00:00Z", "duration": 60, "status": "completed", "is_booked": true, "is_completed": true, "student_id": 62, "student_name": "Noah B.", "lesson_title": "Subtraction: horizontal", "subject": "Math" },
//   { "id": 205, "date": "2026-12-03", "time": "17:00", "datetime_utc": "2026-12-03T14:00:00Z", "duration": 60, "status": "expired", "is_booked": false, "is_completed": false, "student_id": null, "student_name": null, "lesson_title": null , "subject": "Math" },
//   { "id": 206, "date": "2026-12-07", "time": "10:00", "datetime_utc": "2026-12-07T07:00:00Z", "duration": 60, "status": "open", "is_booked": false, "is_completed": false, "student_id": null, "student_name": null, "lesson_title": null ,"subject": "Math" },
//   { "id": 207, "date": "2026-12-28", "time": "14:30", "datetime_utc": "2026-12-08T11:30:00Z", "duration": 45, "status": "booked_upcoming", "is_booked": true, "is_completed": false, "student_id": 91, "student_name": "Zawadi M.", "lesson_title": "Equal groups","subject":"Math" },
//   { "id": 208, "date": "2026-12-29", "time": "16:00", "datetime_utc": "2026-12-10T13:00:00Z", "duration": 60, "status": "booked_upcoming", "is_booked": true, "is_completed": false, "student_id": 77, "student_name": "Imani W.", "lesson_title": "Number lines","subject": "Math" },
//   { "id": 209, "date": "2026-12-27", "time": "09:00", "datetime_utc": "2026-12-12T06:00:00Z", "duration": 60, "status": "open", "is_booked": false, "is_completed": false, "student_id": null, "student_name": null, "lesson_title": null ,"subject": "Math" }
// ]

export default function Calendar() {
  const [view, setView] = useState('week') // 'week' | 'month'
  const [data, setData] = useState([]) // raw lessons from the API
  const [slots, setSlots] = useState([])
  const [draft, setDraft] = useState(null) // Date clicked on the grid -> opens the modal
  const [toast, setToast] = useState('')
  const [busy, setBusy] = useState(0)
  const loading = busy > 0

  const [resched, setResched] = useState(null)
  const navigate = useNavigate()
  const [focusDate, setFocusDate] = useState(() => new Date()) // shared by both views so toggling keeps your place
  const openBulkSlots = () => console.log('open bulk slots') // TODO: wire when you tell me the flow


  const track = useCallback(async (fn) => {
  setBusy((n) => n + 1)
  try { return await fn() } finally { setBusy((n) => n - 1) }
}, [])

// block mouse AND keyboard on the views while loading
const viewsRef = useRef(null)
useEffect(() => { viewsRef.current?.toggleAttribute('inert', loading) }, [loading])

  const loadSlots = useCallback((signal) =>track(async()=> {
    const raw = await fetchSchedule(SLOTS_URL, signal)
    console.log("RAW SLOTS....",raw)
    if (!signal?.aborted) setSlots(raw.map(slotRowToItem).filter(Boolean))
  }), [track])

  const loadLessons = useCallback((signal) => track(async() => {
  const [oneOnOne, group] = await Promise.all([
    fetchSchedule(`${API}/teacherSchedule/`, signal),
    fetchSchedule(`${API}/teacherGroupClass/`, signal),
  ])
  if (signal?.aborted) return
  setData([...oneOnOne, ...group].map((item) => ({ ...item, classType: item.group_class ? 'group' : 'oneOnone' })))
}), [track])

useEffect(() => {
  const c = new AbortController()
  loadLessons(c.signal)
  loadSlots(c.signal)
  return () => c.abort()
}, [loadLessons, loadSlots])

const reloadAll = useCallback(() => { loadLessons(); loadSlots() }, [loadLessons, loadSlots])
const reloadslots=useCallback(() => { loadSlots() }, [loadSlots])

  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(''), 3000); return () => clearTimeout(t) }, [toast])
    console.log('\n___CALENDAR DATA___\n', data, '\n__SLOTS___\n', slots,'\n\n')
  const events = useMemo(() => data.map(lessonToCalendarEvent).filter((e) => e.start), [data])

  /** Opens the details page for a clicked class (unchanged logic from the old page). */
  const handleEventClick = (event) => {
    const { studentId, classType, groupClassId: groupId } = event.extendedProps
    const lessonObj = data.find((item) =>
      item.lesson?.title === event.title &&
      sameInstant(item.date_time, event.start) &&
      (item.student?.id === studentId || item.group_class?.id === groupId) &&
      item.classType === classType
    )
    if (lessonObj) navigate('/teacher/dashboard/Teacher Class Details', { state: [lessonObj] })
    else alert('unexpected error occured please try again')
  }

  const acceptRequest =  (ev) => track(async() => {
  const when = DateTime.fromISO(ev.rescheduleRequest.requested_date_time, { zone: 'utc' }).setZone(USER_TIME_ZONE).toFormat("yyyy-MM-dd'T'HH:mm")
  try {
    const res = await rescheduleClass(classIdOf(ev), ev.extendedProps.studentId, when)
    if (res.data?.message !== 'Lesson rescheduled successfully') throw new Error(res.data?.message)
    setToast('Request accepted, class rescheduled')
    reloadAll()
  } catch (err) {
    console.log(err)
    setToast('Couldn’t accept the request. Try again.')
  }
})

const actions = { onReschedule: setResched, onProposeReschedule: setResched, onAcceptReschedule: acceptRequest }

  const toggle = (
    <div className="view-toggle" role="group" aria-label="Calendar view">
      <button className={view === 'week' ? 'is-on' : ''} aria-pressed={view === 'week'} onClick={() => setView('week')}>Week</button>
      <button className={view === 'month' ? 'is-on' : ''} aria-pressed={view === 'month'} onClick={() => setView('month')}>Month</button>
    </div>
  )

  

  return (
    <>
    <div className="cal-root">
       <div className="cal-views" ref={viewsRef} aria-busy={loading}>

      {view === 'week' ? (
        <WeekView
          events={events}
          slots={slots}
          toggle={toggle}
          onRefetchSlots={()=>reloadslots()}
          focusDate={focusDate} 
          onFocusChange={setFocusDate} 
          onBulkSlots={openBulkSlots}
          onOpenDetails={handleEventClick}
          onCreateClass={setDraft}
          {...actions}
          // onJoin, onGiveAssignment, onAddResources, onReschedule,
          // onAcceptReschedule, onProposeReschedule: (event) => ...  (all optional)
        />
      ) : (
        <MonthView 
        events={events} 
        slots={slots}
        focusDate={focusDate} 
        onFocusChange={setFocusDate} 
        onBulkSlots={openBulkSlots} 
        toggle={toggle} 
        onSavedSlots={(msg) => { setToast(msg); reloadslots() }}
        onOpenDetails={handleEventClick} />
      )}
      </div>
      {loading && (
        <div className="cal-busy" role="status" aria-live="polite">
          <span className="cal-spinner" aria-hidden="true" />
          <span className="cal-busy__text">Loading your schedule…</span>
        </div>
      )}
    </div>

      {draft && (
        <CreateSlotModal
          start={draft}
          events={events}
          slots={slots}
          onClose={() => setDraft(null)}
          onSaved={(msg) => { setDraft(null); setToast(msg); reloadslots() }}
        />
      )}
      {resched && (
  <RescheduleDialog
    ev={resched}
    events={events}
    slots={slots}
    onClose={() => setResched(null)}
    onChanged={reloadAll}
    onDone={(msg) => { setResched(null); setToast(msg); reloadAll() }}
  />
)}
      {toast && <div className="wk-toast" role="status">{toast}</div>}
    </>
  )
}