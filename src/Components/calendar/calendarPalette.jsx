/**
 * calendarPalette.jsx - shared by WeekView and MonthView.
 * Colors themselves live in calendar-week.css (.cal-chip tokens); this file only holds
 * labels, the "most urgent status" helpers used by the month count pills, and the legend.
 */
import React from 'react'

export const STATUS_LABEL = {
  upcoming: 'Upcoming', live: 'Live now', completed: 'Completed', missed: 'Missed',
  open: 'Open slot', booked: 'Booked slot', expired: 'Expired slot',
}

// most urgent first: decides the color of a month-cell count pill
const PRIORITY = ['live', 'missed', 'upcoming', 'open', 'booked', 'expired', 'completed']
export const topStatus = (items) => PRIORITY.find((s) => items.some((i) => i.status === s))

/** "2 completed · 1 missed" (used for the pill tooltip) */
export const breakdown = (items) =>
  Object.entries(items.reduce((a, i) => ({ ...a, [i.status]: (a[i.status] || 0) + 1 }), {}))
    .map(([s, n]) => `${n} ${(STATUS_LABEL[s] ?? s).toLowerCase()}`)
    .join(' · ')

const LEGEND = [
  ['class', 'upcoming', 'Class'], ['class', 'live', 'Live'], ['class', 'completed', 'Completed'], ['class', 'missed', 'Missed'],
  ['slot', 'upcoming', 'Slot class'], ['slot', 'completed', 'Slot completed'], ['slot', 'missed', 'Slot missed'],
  ['slot', 'open', 'Open slot'], ['slot', 'expired', 'Expired slot'],
]

export function CalendarLegend() {
  return (
    <div className="cal-legend">
      {LEGEND.map(([kind, status, label]) => (
        <span key={label}><i className="cal-sw cal-chip" data-kind={kind} data-status={status} />{label}</span>
      ))}
      <span><i className="wk-sw wk-sw--done" />Assignment done</span>
      <span><i className="wk-sw wk-sw--pending" />Assignment pending</span>
      <span><i className="wk-sw wk-sw--request" />Reschedule request</span>
    </div>
  )
}