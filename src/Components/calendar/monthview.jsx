  /**
   * Calendar.jsx - teacher's monthly schedule page (CodingScholar dashboard)
   *
   * WHAT IT DOES
   *   Shows a custom month grid on the left and a scrollable "daily agenda" on
   *   the right for the selected day. Clicking a class card opens the class
   *   details page.
   *
   * DATA FLOW
   *   1. Reads the auth token from localStorage ("token").
   *   2. Fetches one-on-one lessons  -> GET /teacherSchedule/
   *      and group lessons           -> GET /teacherGroupClass/
   *   3. Stores the raw lessons in `data` (used to find the full lesson object
   *      when a card is clicked) and the calendar-friendly events in
   *      `calendarEvent`.
   *   4. Lesson times arrive in UTC and are converted to the user's local time
   *      zone with luxon, so `event.start` is a local ISO string such as
   *      "2026-10-12T12:30:00.000+03:00". Its first 10 characters are therefore
   *      the LOCAL date, which is what the grid and agenda group by.
   *
   * EVENT SHAPE (calendarEvent[])
   *   { id, title, subject, start, extendedProps: { studentId, groupClassId,
   *     type, classType: 'group' | 'oneOnone' } }
   *
   * STATE
   *   today        - the real current date (recomputed on each render)
   *   viewDate     - first day of the month being displayed
   *   selected     - the day shown in the agenda (defaults to today)
   *
   * NAVIGATION
   *   Clicking an agenda card navigates to
   *   '/teacher/dashboard/Teacher Class Details' with the matching lesson
   *   passed through router `state` as a one-item array.
   *
   * STYLING
   *   Plain CSS classes (calendar-page, calendar-area, calendar-grid, agenda,
   *   event-card ...) from the calendar stylesheet, plus a few Tailwind
   *   utilities on the agenda cards.
   *
   * KEPT BUT CURRENTLY UNUSED
   *   - getTeacherGroupClassSchudule (older group-class loader)
   *   - the FullCalendar version and the "Add class" button (commented out;
   *     uncomment their imports below if you re-enable them)
   */

  import React, { useState, useEffect,useMemo,useCallback} from 'react'
  import { useNavigate } from 'react-router-dom'
  import axios from 'axios'
  import { DateTime } from 'luxon'
  import { ArrowLeft, ArrowRight, CalendarDays, ChevronRight,Plus } from 'lucide-react'
  import { API} from '../../lib/api'
  import ClassPopover from './classPopover'
  import { STATUS_LABEL, topStatus, breakdown, CalendarLegend } from './calendarPalette'
  import Slots from './bulkslots'// adjust the path to where you put Slots.jsx

// state

  // Re-add these only if you re-enable the commented-out sections:
  // import FullCalendar from '@fullcalendar/react'
  // import dayGridPlugin from '@fullcalendar/daygrid'
  // import { Plus } from 'lucide-react'


  const USER_TIME_ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone

  const weekdays = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT']
  const monthNames = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
  ]

  /** Local "YYYY-MM-DD" key for a Date. */
  function dateKey(date) {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
  }

  /** "12:30 PM" style time from an ISO string or Date. */
  function formatTime(value) {
    return new Date(value).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
  }

  /** True when two ISO strings point to the same instant (API times are UTC). */
  function sameInstant(apiDateTime, eventStart) {
    const a = DateTime.fromISO(apiDateTime, { zone: 'utc' }).toMillis()
    const b = DateTime.fromISO(eventStart).toMillis()
    return !Number.isNaN(a) && a === b
  }

  function CalendarIcon() {
    return <CalendarDays aria-hidden="true" size={28} strokeWidth={1.8} />
  }

  /** Converts one API lesson into a calendar event (start in the user's local zone). */
  function lessonToCalendarEvent(item) {
    const start = DateTime
      .fromISO(item.date_time, { zone: 'utc' })
      .setZone(USER_TIME_ZONE)
      .toISO() // null when date_time is invalid; filtered out by the caller

    const classType = item.group_class ? 'group' : 'oneOnone'

    return {
      // prefix with classType so one-on-one and group ids can never collide
      id: `${classType}-${item.id}`,
      title: item.lesson?.title || 'Class',
      // NOTE: adjust to whatever field your API uses for the subject/course name
      subject: item.lesson?.subject ?? '',
      start,
      extendedProps: {
        studentId: item.student?.id ?? null,
        groupClassId: item.group_class?.id ?? null,
        type: item.lessontype,
        classType,
      },
    }
  }

  /** GET a schedule endpoint; always resolves to an array (empty on failure). */
  async function fetchSchedule(url, signal) {
    try {
      const res = await axios.get(url, { signal })
      // console.log(`fetching url...${url}.`,res)
      return Array.isArray(res.data) ? res.data : []
    } catch (err) {
      if (axios.isCancel(err)) return []
      console.error(`Failed to fetch ${url}`, err)
      return []
    }
  }

  export default function MonthView({ events = [],slots=[], toggle, onOpenDetails, onBulkSlots, focusDate, onFocusChange,...handlers }) {
    const today = new Date() // real date, recalculated each render
    const start = focusDate ?? today

    const [viewDate, setViewDate] = useState(() => new Date(today.getFullYear(), today.getMonth(), 1))
    const [selected, setSelected] = useState(today)
    const [active, setActive] = useState(null) // { ev, rect } for the popover
    const closePop = useCallback(() => setActive(null), [])
    const calendarEvent = events
    const [showBulkSlots, setShowBulkSlots] = useState(false)


  
    // ---- calendar grid (derived from viewDate on every render) ----
    const year = viewDate.getFullYear()
    const month = viewDate.getMonth()
    const first = new Date(year, month, 1)
    const daysInMonth = new Date(year, month + 1, 0).getDate()
    const weeks = Math.ceil((first.getDay() + daysInMonth) / 7)

    const calendarDays = Array.from({ length: weeks * 7 }, (_, i) =>
      new Date(year, month, 1 - first.getDay() + i)
    
    )

    // Open the slots pop up
    const openBulkSlots = () => setShowBulkSlots(true)
    const closeBulkSlots = () => setShowBulkSlots(false)





    // const eventsByDate = (day) => calendarEvent.filter((event) => event.start.slice(0, 10) === dateKey(day))
    // const selectedEvents = eventsByDate(selected)

    // classes = normal classes; slots = slot classes + open/booked/expired slots
const dayData = useMemo(() => {
  const map = {}
  const bucket = (iso) => (map[iso.slice(0, 10)] ||= { classes: [], slots: [] })
  events.forEach((e) => bucket(e.start)[e.isSlotClass ? 'slots' : 'classes'].push(e))
  slots.forEach((s) => bucket(s.start).slots.push({ ...s, isBlock: true }))
  return map
}, [events, slots])


const dayOf = (day) => dayData[dateKey(day)] ?? { classes: [], slots: [] }

const sel = dayOf(selected)
const agenda = [...sel.classes, ...sel.slots].sort((a, b) => new Date(a.start) - new Date(b.start))


    const goMonth = (delta) => {
    const d = new Date(viewDate.getFullYear(), viewDate.getMonth() + delta, 1)
    setViewDate(d)
    onFocusChange?.(d)
  }

  const goToday = () => {
    const now = new Date()
    setViewDate(new Date(now.getFullYear(), now.getMonth(), 1))
    setSelected(now)
    onFocusChange?.(now)
  }

  

    return (
      <div className="calendar-page">
        <section className="calendar-area">
          <div className="calendar-header calendar-header--compact">
  <div className="ch-title">
    <h1>Monthly Schedule</h1>
    <span className="ch-sub">{monthNames[viewDate.getMonth()]} {viewDate.getFullYear()}</span>
  </div>
  <div className="calendar-controls">
    {toggle}
    <div className="ch-nav" role="group" aria-label="Month navigation">
      <button onClick={() => goMonth(-1)} className="icon-button icon-button--sm" aria-label="Previous month"><ArrowLeft size={17} /></button>
      <button onClick={goToday} className="today-button today-button--sm">Today</button>
      <button onClick={() => goMonth(1)} className="icon-button icon-button--sm" aria-label="Next month"><ArrowRight size={17} /></button>
    </div>
    {onBulkSlots && <button onClick={openBulkSlots} className="bulk-button"><Plus size={16} />Schedule slots</button>}
  </div>
</div>
        

          <div
            className="calendar-grid"
            role="group"
            aria-label="Monthly calendar"
            style={{ '--weeks': calendarDays.length / 7 }}
          >
            {weekdays.map((day) => <div className="weekday" key={day}>{day}</div>)}
            {calendarDays.map((day) => {
              const d=dayOf(day)
              const isToday = dateKey(day) === dateKey(today)
              const isSelected = dateKey(day) === dateKey(selected)
              const inMonth = day.getMonth() === viewDate.getMonth()
              return (
                <button
                  key={dateKey(day)}
                  onClick={() => { setSelected(day); onFocusChange?.(day) }}
                  className={`date-cell ${!inMonth ? 'outside' : ''} ${isToday ? 'is-today' : ''} ${isSelected ? 'is-selected' : ''}`}
                  aria-label={`${day.toDateString()}, ${d.classes.length} classes, ${d.slots.length} slots`}
                >
                  <span className="date-number">{day.getDate()}</span>
                  {(d.classes.length > 0 || d.slots.length > 0) && (
                    <span className="mv-counts">
                      {d.classes.length > 0 && (
            <span className="mv-count cal-chip" data-kind="class" data-status={topStatus(d.classes)} title={`Classes: ${breakdown(d.classes)}`}>+{d.classes.length}</span>
          )}
          {d.slots.length > 0 && (
            <span className="mv-count cal-chip" data-kind="slot" data-status={topStatus(d.slots)} title={`Slots: ${breakdown(d.slots)}`}>+{d.slots.length}</span>
          )}
                    </span>
                    // <span className="event-dots" aria-hidden="true">
                    //   {dayEvents.slice(0, 3).map((event) => <i key={event.id} />)}
                    // </span>
                  )}
                </button>
              )
            })}
          </div>

          {/* <div className="legend">
            <span><i className="legend-dot" />Scheduled class</span>
            <span><i className="legend-today" />Today</span>
          </div> */}
          <CalendarLegend />
        </section>

        <aside className="agenda" aria-label="Daily agenda">
          <div className="agenda-heading">
            <CalendarIcon />
            <div>
              <h2>{selected.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}</h2>
              <p>{sel.classes.length} {sel.classes.length === 1 ? 'class' : 'classes'} · {sel.slots.length} {sel.slots.length === 1 ? 'slot' : 'slots'}</p>
              {/* <p>{selectedEvents.length} {selectedEvents.length === 1 ? 'class' : 'classes'} scheduled</p> */}
            </div>
          </div>

          <div className="agenda-list">
  {agenda.length ? agenda.map((item) => {
    const isBlock = item.isBlock // plain slot (open / booked / expired), not a class
    return (
      <button
        key={item.id}
        className="event-card cal-chip"
        data-kind={isBlock || item.isSlotClass ? 'slot' : 'class'}
        data-status={item.status}
        data-request={(item.rescheduleRequest && item.status === 'upcoming') || undefined}
        disabled={isBlock}
        onClick={(e) => !isBlock && setActive({ ev: item, rect: e.currentTarget.getBoundingClientRect() })}
      >
        <span className="mv-item__top">
          <b>{formatTime(item.start)}</b>
          {item.subject && <em className="wk-badge" data-subject={item.subject.toLowerCase()}>{item.subject}</em>}
          {item.isSlotClass && <em className="wk-badge wk-badge--slot">Slot</em>}
          <span className="mv-tag">{STATUS_LABEL[item.status]}</span>
        </span>
        <strong>{isBlock ? (item.title || STATUS_LABEL[item.status]): item.title}</strong>
        { <span className="mv-item__who">{[item.who, `${item.durationMin}m`].filter(Boolean).join(' · ')}</span>}
      </button>
    )
  }) : (
    <div className="empty-state">
      <CalendarDays size={32} />
      <strong>Nothing scheduled</strong>
      <p>No classes or slots on this day.</p>
    </div>
  )}
</div>

          {/* <button className="add-class"><Plus size={22} />Add class</button> */}
        </aside>
        {showBulkSlots && (
  <Slots
    onClose={closeBulkSlots}
    onSaved={(msg) => {
      fetchCalendarSlots() // replace with whatever reloads your calendar data
      // optionally show msg in a toast
    }}
  />
)}  
        {active && <ClassPopover ev={active.ev} rect={active.rect} onClose={closePop} h={{ onOpenDetails, ...handlers }} />}
      </div>
    )
  }