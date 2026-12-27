/**
 * ClassPopover.jsx - action panel anchored to a clicked class (week card or month agenda item).
 * Options depend on status. h = { onOpenDetails, onJoin, onGiveAssignment, onAddResources,
 * onReschedule, onAcceptReschedule, onProposeReschedule }, all optional; each gets the event.
 */
import React, { useEffect, useRef } from 'react'
import { DateTime } from 'luxon'
import { USER_TIME_ZONE } from '@/utils/calendar_utils'
import { STATUS_LABEL } from './calendarPalette'

const fmtDT = (dt) => dt.toFormat('ccc d LLL · HH:mm')

export default function ClassPopover({ ev, rect, onClose, h = {} }) {
  const ref = useRef(null)
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose()
    const onDown = (e) => ref.current && !ref.current.contains(e.target) && onClose()
    document.addEventListener('keydown', onKey)
    document.addEventListener('mousedown', onDown)
    return () => { document.removeEventListener('keydown', onKey); document.removeEventListener('mousedown', onDown) }
  }, [onClose])

  const W = 300
  const left = rect.right + W + 16 > window.innerWidth ? Math.max(12, rect.left - W - 8) : rect.right + 8
  const top = Math.max(12, Math.min(rect.top, window.innerHeight - 360))
  const req = ev.rescheduleRequest
  const reqTime = req && fmtDT(DateTime.fromISO(req.requested_date_time, { zone: 'utc' }).setZone(USER_TIME_ZONE))
  const curTime = fmtDT(DateTime.fromISO(ev.start))
  const run = (fn) => () => { fn?.(ev); onClose() }
  // open/expired slots have no student, so they get their own actions
  const plainSlot = (ev.kind === 'slot' || ev.isSlotClass) && ['open', 'expired'].includes(ev.status)

  return (
    <div className="wk-pop" ref={ref} role="dialog" aria-label={ev.title} style={{ left, top }}>
      
<div className="wk-pop__top">
  <span className="wk-pop__tag" data-status={ev.status}>{STATUS_LABEL[ev.status]}{ev.isSlotClass ? ' · Slot class' : ''}</span>
  <button type="button" className="wk-pop__close" aria-label="Close" onClick={onClose}>&times;</button>
</div>
      <div>
        <h3>{ev.title}</h3>
        <p>{[ev.subject, ev.who].filter(Boolean).join(' · ')}</p>
        <p>{curTime} · {ev.durationMin} min</p>
      </div>

      {req && ev.status === 'upcoming' && (
        <>
          <dl className="wk-compare">
            <div><dt>Current</dt><dd>{curTime}</dd></div>
            <div><dt>Requested</dt><dd>{reqTime}</dd></div>
          </dl>
          {req.reason && <p className="wk-reason">{req.reason}</p>}
          <button className="wk-btn wk-btn--primary" onClick={run(h.onAcceptReschedule)}>Accept</button>
          <button className="wk-btn" onClick={run(h.onProposeReschedule)}>Propose another time</button>
        </>
      )}
      {ev.status === 'live' && <button className="wk-btn wk-btn--primary" onClick={run(h.onJoin)}>Join class</button>}
      {ev.status === 'completed' && (
        <>
          {ev.assignmentStatus && (
            <p className="wk-assign" data-state={ev.assignmentStatus}>
              {ev.assignmentStatus === 'done' ? 'Student completed the assignment' : 'Student has not marked the assignment complete'}
            </p>
          )}
          <button className="wk-btn" onClick={run(h.onGiveAssignment)}>Give assignment</button>
          <button className="wk-btn" onClick={run(h.onAddResources)}>Add resources</button>
        </>
      )}
      {/* a missed class can be rescheduled too */}
      {(ev.status === 'missed' || (ev.status === 'upcoming' && !req)) && (
        <button className="wk-btn wk-btn--primary" onClick={run(h.onReschedule)}>Reschedule</button>
      )}
      {plainSlot && (
  <>
    {/* <button className="wk-btn wk-btn--primary" onClick={run(h.onReschedule)}>Reschedule</button> */}
    {/*  opens the popup to delete one slot or the whole schedule */}
    <button className="wk-btn wk-btn--danger" onClick={run(h.onDelete)}>Delete</button>
  </>
)}
      {/* there's no class to show for an open/expired slot */}
{!plainSlot && <button className="wk-btn" onClick={run(h.onOpenDetails)}>Go to details</button>}
    </div>
  )
}