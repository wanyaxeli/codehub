/**
 * WeekView.jsx - weekly timetable (days across, 24h down).
 * Rendered inside the same .calendar-page > .calendar-area shell as MonthView.
 * Every pixel measurement lives in CSS (--hour-h, --rail-w); JS only passes
 * minutes through the custom properties --start / --dur / --lane / --lanes,
 * so responsiveness is a pure CSS job.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight } from 'lucide-react'
import { DateTime } from 'luxon'
import { USER_TIME_ZONE, dateKey,isPlainSlot } from '@/utils/calendar_utils'
import ClassPopover from './classPopover'
import DeleteSlotPopup from './DeleteSlotsPopup'
import { STATUS_LABEL, CalendarLegend } from './calendarPalette'

const WEEK_START = 1 // 0 = Sunday, 1 = Monday
const SNAP_MIN = 5
const DEFAULT_NEW_MIN = 45
const HOURS = Array.from({ length: 24 }, (_, i) => i)
// const STATUS_LABEL = { upcoming: 'Upcoming', live: 'Live now', completed: 'Completed', missed: 'Missed', past: 'Past' }
const SLOT_LABEL = { 
  open: 'Open slot', 
  booked: 'Booked slot', 
  expired: 'Expired slot'
}
// const LEGEND = [
//   ['class', 'Class'], ['live', 'Live'], ['completed', 'Completed'], ['slot', 'Slot class'],
//   ['missed', 'Missed'], ['open', 'Open slot'], ['expired', 'Expired slot'],
//   ['done', 'Assignment done'], ['pending', 'Assignment pending'], ['request', 'Reschedule request'],
// ]

const minutesOf = (iso) => { const d = new Date(iso); return d.getHours() * 60 + d.getMinutes() }
const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
const hourLabel = (h) => `${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}`
const fmtDT = (dt) => dt.toFormat('ccc d LLL · HH:mm')

function startOfWeek(date) {
  const d = new Date(date)
  d.setDate(d.getDate() - ((d.getDay() - WEEK_START + 7) % 7))
  d.setHours(0, 0, 0, 0)
  return d
}

/** Side-by-side lanes for overlapping blocks within one day. */
function layoutDay(blocks) {
  const sorted = [...blocks].sort((a, b) => new Date(a.start) - new Date(b.start))
  const out = []
  let cluster = []
  let clusterEnd = 0
  let laneEnds = []
  const flush = () => {
    const lanes = Math.max(...cluster.map((c) => c.lane)) + 1
    cluster.forEach((c) => out.push({ ...c, lanes }))
    cluster = []
    laneEnds = []
  }
  sorted.forEach((b) => {
    const s = +new Date(b.start)
    const e = +new Date(b.end)
    if (cluster.length && s >= clusterEnd) flush()
    let lane = laneEnds.findIndex((end) => end <= s)
    if (lane < 0) lane = laneEnds.length
    laneEnds[lane] = e
    clusterEnd = Math.max(clusterEnd, e)
    cluster.push({ ...b, lane })
  })
  if (cluster.length) flush()
  return out
}



export default function WeekView({ events, slots = [], toggle,onRefetchSlots, onCreateClass, focusDate, onFocusChange, onBulkSlots, ...handlers }) {
  const [weekStart, setWeekStart] = useState(() => startOfWeek(focusDate ?? new Date()))
  const [now, setNow] = useState(() => new Date())
  const [hover, setHover] = useState(null) // { day: 0-6, minutes }
  const [active, setActive] = useState(null) // { ev, rect }
  const [notice, setNotice] = useState('')
  const [toDelete, setToDelete] = useState(null) //the slot the popup is about
  const scrollRef = useRef(null)
  const closePop = useCallback(() => setActive(null), [])

  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => {
    const d = new Date(weekStart); d.setDate(d.getDate() + i); return d
  }), [weekStart])

  // classes + slots grouped by local day, lane-packed
  const blocksByDay = useMemo(() => {
    const map = {}
    ;[...events.map((e) => ({ ...e, kind: 'class' })), ...slots.map((s) => ({ ...s, kind: 'slot' }))]
      .forEach((b) => { (map[b.start.slice(0, 10)] ||= []).push(b) })
    Object.keys(map).forEach((k) => { map[k] = layoutDay(map[k]) })
    return map
  }, [events, slots]) 

  console.log('\n Blocks by day: ', blocksByDay, '\n\n')

  useEffect(() => { const t = setInterval(() => setNow(new Date()), 30000); return () => clearInterval(t) }, [])
  useEffect(() => { if (!notice) return; const t = setTimeout(() => setNotice(''), 2200); return () => clearTimeout(t) }, [notice])

  const scrollToMinute = useCallback((minute) => {
    const el = scrollRef.current
    if (el) el.scrollTop = el.scrollHeight * (minute / 1440) - el.clientHeight / 3
  }, [])

  // on load: jump to "now" (this week) or the first class of the week
  useEffect(() => {
    const inWeek = days.some((d) => dateKey(d) === dateKey(new Date()))
    const first = days.flatMap((d) => blocksByDay[dateKey(d)] ?? []).map((b) => minutesOf(b.start)).sort((a, b) => a - b)[0]
    scrollToMinute(inWeek ? new Date().getHours() * 60 + new Date().getMinutes() : first ?? 8 * 60)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [weekStart, events.length])

  const goWeek = (delta) => {
  const d = new Date(weekStart); d.setDate(d.getDate() + delta * 7)
  setWeekStart(d); onFocusChange?.(d)
}
const goToday = () => {
  setWeekStart(startOfWeek(new Date())); onFocusChange?.(new Date())
  scrollToMinute(new Date().getHours() * 60 + new Date().getMinutes())
}

  // classes and booked slots block new classes; open/expired slots do not
 const isBlocked = (key, minute) => (blocksByDay[key] ?? []).some((b) =>
  minute >= minutesOf(b.start) && minute < minutesOf(b.end))

  const minuteAt = (e) => {
    const r = e.currentTarget.getBoundingClientRect()
    return Math.max(0, Math.min(1439, Math.floor(((e.clientY - r.top) / r.height) * 1440)))
  }

  const handleColClick = (e, day) => {
    if (e.target.closest('.wk-card')) return
    const minute = Math.floor(minuteAt(e) / SNAP_MIN) * SNAP_MIN
    const start = new Date(day); start.setHours(0, minute, 0, 0)
    if (start < now) return setNotice('You can’t schedule a class in the past')
    if (isBlocked(dateKey(day), minute)) return setNotice('That time is already taken')
    onCreateClass?.(start)
  }

  const first = days[0]
  const last = days[6]
  const range = `${first.toLocaleDateString('en-US', { day: 'numeric', month: 'short' })} – ${last.toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' })}`
  const tz = `${USER_TIME_ZONE.replace('_', ' ')} · UTC${DateTime.now().toFormat('Z')}`
  const nowMin = now.getHours() * 60 + now.getMinutes()

  return (
    <div className="calendar-page">
      <section className="calendar-area wk">
        <div className="calendar-header">
          <div className="ch-title">
            <h1>Weekly Schedule</h1>
       <span className="ch-sub !ml-3 ">{range}</span>
          </div>
          <div className="calendar-controls">
  {toggle}
  <div className="ch-nav" role="group" aria-label="Week navigation">
      <button onClick={() => goWeek(-1)} className="icon-button icon-button--sm" aria-label="Previous week"><ArrowLeft size={17} /></button>
      <button onClick={goToday} className="today-button today-button--sm">Today</button>
      <button onClick={() => goWeek(1)} className="icon-button icon-button--sm" aria-label="Next week"><ArrowRight size={17} /></button>
    </div>
  
 
</div>
        </div>

        <div className="wk-scroll" ref={scrollRef}>
          <div className="wk-head">
            <div />
            {days.map((d, i) => (
              <div className="wk-day" key={i} data-today={dateKey(d) === dateKey(now) || undefined} data-hover={hover?.day === i || undefined}>
                <small>{d.toLocaleDateString('en-US', { weekday: 'short' })}</small>
                <b>{d.getDate()}</b>
              </div>
            ))}
          </div>

          <div className="wk-body">
            <div className="wk-rail" aria-hidden="true">
              {HOURS.slice(1).map((h) => <span key={h} style={{ '--start': h * 60 }}>{hourLabel(h)}</span>)}
              {hover && <span className="wk-rail__hover" style={{ '--start': hover.minutes }}>{hhmm(hover.minutes)}</span>}
            </div>

            {days.map((day, i) => {
              const key = dateKey(day)
              const isToday = key === dateKey(now)
              const snapped = hover ? Math.floor(hover.minutes / SNAP_MIN) * SNAP_MIN : 0
              const ghostOk = hover?.day === i && !isBlocked(key, snapped) && new Date(day).setHours(0, snapped) >= now
              return (
                <div
                  key={key}
                  className="wk-col"
                  data-today={isToday || undefined}
                  onMouseMove={(e) => setHover({ day: i, minutes: minuteAt(e) })}
                  onMouseLeave={() => setHover(null)}
                  onClick={(e) => handleColClick(e, day)}
                >
                  {(blocksByDay[key] ?? []).map((b) => {
  const pos = { '--start': minutesOf(b.start), '--dur': b.durationMin, '--lane': b.lane, '--lanes': b.lanes }
  const isSlot = b.kind === 'slot' || b.isSlotClass
  const plain = b.kind === 'slot' && isPlainSlot(b) // open / expired: nobody booked it
  const size = plain ? 'plain' :  'md'
  const Tag = 'button'
  return (
    <Tag
      key={b.id}
      className="wk-card cal-chip"
      data-kind={isSlot ? 'slot' : 'class'}
      data-status={b.status}
      data-size={size}
      data-plain={plain || undefined}
      data-assignment={(b.status === 'completed' && b.assignmentStatus) || undefined}
      data-request={(b.rescheduleRequest && b.status === 'upcoming') || undefined}
      style={pos}
      title={plain ? undefined : [b.title, b.subject, b.who].filter(Boolean).join(' · ')}
      onClick={(e) => setActive({ ev: b, rect: e.currentTarget.getBoundingClientRect() })}
      // onClick={!plain ? (e) => setActive({ ev: b, rect: e.currentTarget.getBoundingClientRect() }):b.raw.booked===false && b.raw.is_completed===false?(e) => { e.stopPropagation(); setToDelete(b) } :undefined}
    >
      <strong className="wk-card__title">{plain ? (b.title||`${b.subject} Slot`): b.title || `${b.subject} Slot`}</strong>
      {!plain && (b.subject || isSlot) && (
        <span className="wk-card__tags">
          {b.subject && <em className="wk-badge" data-subject={b.subject.toLowerCase()}>{b.subject}</em>}
          {isSlot && <em className="wk-badge wk-badge--slot">Slot</em>}
        </span>
      )}
      <span className="wk-card__who">
        {plain
          ? `${hhmm(minutesOf(b.start))} – ${hhmm(minutesOf(b.end))}`
          : [b.who, `${b.durationMin}m`].filter(Boolean).join(' · ')}
      </span>
    </Tag>
  )
})} 
                  {hover?.day === i && <div className="wk-cross" style={{ '--start': hover.minutes }} />}
                  {ghostOk && <div className="wk-ghost" style={{ '--start': snapped, '--dur': DEFAULT_NEW_MIN }}>New slot · {DEFAULT_NEW_MIN} min</div>}
                  {isToday && <div className="wk-now" style={{ '--start': nowMin }} />}
                </div>
              )
            })}
          </div>
        </div>

        {/* <div className="wk-legend">
          {LEGEND.map(([k, label]) => <span key={k}><i className={`wk-sw wk-sw--${k}`} />{label}</span>)}
        </div> */}
        <CalendarLegend/>

        {active && <ClassPopover
         ev={active.ev} 
         rect={active.rect}
          onClose={closePop} 
          h={{ ...handlers, onDelete: (ev) => setToDelete(ev.raw) }} // WHY: connects Delete to your popup/>}
          />}
        {notice && <div className="wk-toast" role="status">{notice}</div>}
        {toDelete && (
  <DeleteSlotPopup slot={toDelete} onClose={() => setToDelete(null)} onDeleted={onRefetchSlots} />
)}
      </section>
    </div>
  )
}