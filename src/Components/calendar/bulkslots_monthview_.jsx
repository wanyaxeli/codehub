// MONTHVIEW SLOTS
import React, { useState, useEffect, useMemo } from 'react'
import axios from 'axios'
import { useAuth } from '@/context/AuthContext'
import { API } from '@/lib/api'


/* ------------------------------------------------------------------ */
/*  Constants                                                          */
/* ------------------------------------------------------------------ */
// idx matches JS Date.getDay(): 0 = Sunday ... 6 = Saturday. Monday first in the UI.
const DAYS = [
  { idx: 1, short: 'Mon', long: 'Monday' },
  { idx: 2, short: 'Tue', long: 'Tuesday' },
  { idx: 3, short: 'Wed', long: 'Wednesday' },
  { idx: 4, short: 'Thu', long: 'Thursday' },
  { idx: 5, short: 'Fri', long: 'Friday' },
  { idx: 6, short: 'Sat', long: 'Saturday' },
  { idx: 0, short: 'Sun', long: 'Sunday' },
]
const RANGES = [
  { id: '7', label: '1 week', days: 7 },
  { id: '14', label: '2 weeks', days: 14 },
  { id: '30', label: '30 days', days: 30 },
  { id: '60', label: '2 months', days: 60 },
]
const MAX_DAYS = 90 // cap for custom end date

const SUBJECTS = [{ value: 'math', label: 'Math' }, { value: 'coding', label: 'Coding' }]
const DOW_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

/* ------------------------------------------------------------------ */
/*  Date helpers (all local time, "YYYY-MM-DD" and "HH:mm" strings)    */
/* ------------------------------------------------------------------ */
const pad = (n) => String(n).padStart(2, '0')
const toYMD = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const parseYMD = (s) => {
  if (!s) return null
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d)
}
const addDays = (d, n) => {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate())
  x.setDate(x.getDate() + n)
  return x
}
const startOfToday = () => {
  const n = new Date()
  return new Date(n.getFullYear(), n.getMonth(), n.getDate())
}
// Monday of the week the given date falls in
const weekStart = (d) => addDays(d, -((d.getDay() + 6) % 7))

const fmtDate = (ymd, withYear = true) => {
  const d = parseYMD(ymd)
  if (!d) return ''
  return d.toLocaleDateString([], {
    month: 'short',
    day: 'numeric',
    ...(withYear ? { year: 'numeric' } : {}),
  })
}
const fmt12 = (hhmm) => {
  if (!hhmm) return ''
  const [h, m] = hhmm.split(':').map(Number)
  const suffix = h >= 12 ? 'PM' : 'AM'
  return `${h % 12 || 12}:${pad(m)} ${suffix}`
}

// local date + time -> Date (or null if either is missing)
const toDateTime = (date, time) => {
  if (!date || !time) return null
  const [y, m, d] = date.split('-').map(Number)
  const [h, min] = time.split(':').map(Number)
  const dt = new Date(y, m - 1, d, h, min)
  return isNaN(dt.getTime()) ? null : dt
}
// local -> UTC ISO string
const toUTC = (date, time) => {
  const dt = toDateTime(date, time)
  return dt ? dt.toISOString() : ''
}

let uid = 0
const newId = () => `slot-${Date.now()}-${uid++}`

/* ------------------------------------------------------------------ */
/*  Slot generator (pure function: no React, easy to test)             */
/*                                                                     */
/*  pattern: { 1: ['16:00','19:00'], 3: ['17:00'] }  (key = weekday)   */
/*  endDate: last date to include (Date)                               */
/*  Returns an array of { id, date, time, utcDateTime } sorted by time */
/*  Times that have already passed today are skipped.                  */
/* ------------------------------------------------------------------ */
export function generateSlots(pattern, endDate, now = new Date()) {
  const slots = []
  const seen = new Set()
  const cursor = startOfToday()
  const last = new Date(endDate.getFullYear(), endDate.getMonth(), endDate.getDate())

  while (cursor <= last) {
    const times = pattern[cursor.getDay()] || []
    const date = toYMD(cursor)
    for (const time of times) {
      const dt = toDateTime(date, time)
      if (!dt || dt <= now) continue // skip past times
      const key = `${date}T${time}`
      if (seen.has(key)) continue // skip duplicates inside the pattern
      seen.add(key)
      slots.push({ id: newId(), date, time, utcDateTime: dt.toISOString() })
    }
    cursor.setDate(cursor.getDate() + 1)
  }
  return slots.sort((a, b) => a.utcDateTime.localeCompare(b.utcDateTime))
}

/* ------------------------------------------------------------------ */
/*  Small icon components (no extra dependency)                        */
/* ------------------------------------------------------------------ */
const TrashIcon = () => (
  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4 7h16M10 11v6M14 11v6M5 7l1 12a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2l1-12M9 7V4h6v3" />
  </svg>
)
const AlertIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 9v4M12 17h.01M10.3 3.9 2.4 17.5A2 2 0 0 0 4.1 20.5h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" />
  </svg>
)
const CloseIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="2" strokeLinecap="round" aria-hidden="true">
    <path d="M6 6l12 12M18 6L6 18" />
  </svg>
)

/* ------------------------------------------------------------------ */
/*  Modal                                                              */
/*                                                                     */
/*  Props:                                                             */
/*    onClose()      called when the modal should close                */
/*    onSaved(msg)   called after slots were saved (refresh calendar)  */
/* ------------------------------------------------------------------ */
export default function Slots({ onClose, onSaved }) {
  const { user } = useAuth()
  const userID = user.id

  const [teacherName, setTeacherName] = useState('')
  // slots the teacher already has on the server (used for the "already exists" check)
  const [existingSlots, setExistingSlots] = useState([])
  

  // pattern builder
  const [pattern, setPattern] = useState({}) // { weekdayIdx: ['HH:mm', ...] }
  const [drafts, setDrafts] = useState({}) // time being typed per day
  const [rangeId, setRangeId] = useState('30')
  const [customEnd, setCustomEnd] = useState('')

  // review list: null = not generated yet
  const [slots, setSlots] = useState(null)

  // save flow
  const [showConfirm, setShowConfirm] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState('')
  const [formError, setFormError] = useState('')

  const timeZone = useMemo(() => Intl.DateTimeFormat().resolvedOptions().timeZone, [])

  // Defaults
  
  const [subject, setSubject] = useState('coding')
  const [DEFAULT_TIME] = useState(() => {
  const now = new Date()
  return `${pad(now.getHours())}:${pad(now.getMinutes())}`
})

  /* ---------------- backend calls ---------------- */
  function getTeacherDetails() {
    if (userID) {
      const url = `${API}/getTeacher/${userID}`
      axios
        .get(url)
        .then((res) => {
          const name = `${res.data.user.first_name} ${res.data.user.last_name}`
          setTeacherName(name)
        })
        .catch((error) => console.log(error))
    }
  }

  function getMySlots() {
    const url = `${API}/Myslots/`
    axios
      .get(url)
      .then((res) => {
        setExistingSlots(res.data || [])
      })
      .catch((error) => console.log(error))
  }

  useEffect(() => {
    getMySlots()
  }, [])
  useEffect(() => {
    getTeacherDetails()
  }, [userID])

  /* ---------------- modal behaviour ---------------- */
  // closing: warn if there are unsaved generated slots
  const requestClose = () => {
    if (saving) return
    if (slots && slots.length > 0 && !window.confirm('Discard these unsaved slots?')) return
    onClose?.()
  }

  // lock page scroll behind the modal
  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prev
    }
  }, [])

  // Escape: close the confirm popup first, then the modal
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== 'Escape' || saving) return
      if (showConfirm) setShowConfirm(false)
      else requestClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [showConfirm, saving, slots])

  /* ---------------- pattern builder ---------------- */
  const today = startOfToday()
  const endDate = useMemo(() => {
    if (rangeId === 'custom') return parseYMD(customEnd)
    const r = RANGES.find((x) => x.id === rangeId)
    return addDays(startOfToday(), r.days)
  }, [rangeId, customEnd])

  const selectedDays = DAYS.filter((d) => pattern[d.idx])
  const hasTimes = selectedDays.some((d) => pattern[d.idx].length > 0)
  const maxCustom = toYMD(addDays(today, MAX_DAYS))

  const toggleDay = (idx) => {
    setPattern((prev) => {
      const next = { ...prev }
      if (next[idx]) delete next[idx]
      else next[idx] = [DEFAULT_TIME]
      return next
    })
  }
  const addTime = (idx) => {
    const t = drafts[idx] || DEFAULT_TIME
    setPattern((prev) => {
      const list = prev[idx] || []
      if (list.includes(t)) return prev
      return { ...prev, [idx]: [...list, t].sort() }
    })
  }
  const removeTime = (idx, t) => {
    setPattern((prev) => ({ ...prev, [idx]: prev[idx].filter((x) => x !== t) }))
  }

  const handleGenerate = () => {
    setFormError('')
    if (!hasTimes) return setFormError('Add at least one time to a day.')
    if (!endDate) return setFormError('Pick an end date.')
    if (endDate < today) return setFormError('The end date can’t be in the past.')
    if (endDate > addDays(today, MAX_DAYS))
      return setFormError(`Pick an end date within ${MAX_DAYS} days.`)

    const generated = generateSlots(pattern, endDate)
    if (generated.length === 0)
      return setFormError('No upcoming times fall in this range. Try a longer range.')
    setSlots(generated.map((s)=> ({ ...s, subject }))) // add subject to each slot
  }

  /* ---------------- review list ---------------- */
  const updateSlot = (id, field, value) => {
    setSlots((prev) =>
      prev.map((s) => {
        if (s.id !== id) return s
        const next = { ...s, [field]: value }
        next.utcDateTime = toUTC(next.date, next.time)
        return next
      })
    )
  }
  const removeSlot = (id) => setSlots((prev) => prev.filter((s) => s.id !== id))
  const addOneSlot = () => {
    const date = toYMD(addDays(today, 1))
    setSlots((prev) => [
      ...(prev || []),
      { id: newId(), date, time: DEFAULT_TIME, utcDateTime: toUTC(date, DEFAULT_TIME),subject },
    ])
  }

  // status of every row: ok | exists | duplicate | past | invalid
  const statusById = useMemo(() => {
    const map = {}
    if (!slots) return map
    const existing = new Set(existingSlots.map((s) => new Date(s.datetime_utc).getTime()))
    const seen = new Set()
    const now = Date.now()
    ;[...slots]
      .sort((a, b) => (a.utcDateTime || '~').localeCompare(b.utcDateTime || '~'))
      .forEach((s) => {
        const ms = s.utcDateTime ? new Date(s.utcDateTime).getTime() : NaN
        if (isNaN(ms)) map[s.id] = 'invalid'
        else if (ms <= now) map[s.id] = 'past'
        else if (existing.has(ms)) map[s.id] = 'exists'
        else if (seen.has(ms)) map[s.id] = 'duplicate'
        else {
          map[s.id] = 'ok'
          seen.add(ms)
        }
      })
    return map
  }, [slots, existingSlots])

  const okSlots = useMemo(() => (slots || []).filter((s) => statusById[s.id] === 'ok'), [slots, statusById])
  const skippedCount = (slots || []).length - okSlots.length

  // rows grouped by week (Monday start), sorted by date and time
  const weeks = useMemo(() => {
    if (!slots) return []
    const sorted = [...slots].sort((a, b) => (a.utcDateTime || '~').localeCompare(b.utcDateTime || '~'))
    const groups = []
    sorted.forEach((s) => {
      const d = parseYMD(s.date)
      const key = d ? toYMD(weekStart(d)) : 'invalid'
      let g = groups.find((x) => x.key === key)
      if (!g) {
        g = { key, rows: [] }
        groups.push(g)
      }
      g.rows.push(s)
    })
    return groups
  }, [slots])

  // text for the confirm popup: "Mondays: 4:00 PM, 7:00 PM"
  const popupBreakdown = useMemo(() => {
    const byDay = {}
    okSlots.forEach((s) => {
      const d = parseYMD(s.date).getDay()
      byDay[d] = byDay[d] || new Set()
      byDay[d].add(s.time)
    })
    return DAYS.filter((d) => byDay[d.idx]).map((d) => ({
      label: `${d.long}s`,
      times: [...byDay[d.idx]].sort().map(fmt12).join(', '),
    }))
  }, [okSlots])

  const firstDate = okSlots.length ? okSlots.reduce((a, b) => (a.utcDateTime < b.utcDateTime ? a : b)).date : ''
  const lastDate = okSlots.length ? okSlots.reduce((a, b) => (a.utcDateTime > b.utcDateTime ? a : b)).date : ''

  /* ---------------- save (one request, array of slots) ---------------- */
  const handleSave = () => {
    setSaving(true)
    setSaveError('')
    const payload = okSlots.map(({ date, time, utcDateTime,subject }) => ({ date, time, utcDateTime,subject }))
    console.log('__<MonthView>__BulkSlots Payload...',payload)

    axios
      .post(`${API}/TeacherAvailability/bulk/`, { slots: payload }, { withCredentials: true })
      .then((res) => {
        onSaved?.(res.data?.message || `${payload.length} slots saved`)
        setShowConfirm(false)
        onClose?.()
      })
      .catch((error) => {
        console.log(error)
        setSaveError('Couldn’t save your slots. Check your connection and try again.')
      })
      .finally(() => setSaving(false))
  }

  /* ---------------- render ---------------- */
  return (
    <div className="cs-slots-root">
      {/* ============ Main modal ============ */}
      <div
        className="cs-slots-overlay"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) requestClose()
        }}
      >
        <div className="cs-slots-dialog" role="dialog" aria-modal="true" aria-labelledby="cs-slots-title">
          <div className="cs-slots-header">
            <div className="cs-slots-header-text">
              <h2 id="cs-slots-title">Schedule slots</h2>
              <span className="cs-tz">Times in {timeZone.replace('_', ' ')}</span>
            </div>
            <button type="button" className="cs-slots-close" aria-label="Close" onClick={requestClose}>
              <CloseIcon />
            </button>
          </div>

          <div className="cs-slots-body slotWrapper">
            {/* ============ Step card: build the pattern ============ */}
            <section className="cs-card">
              <div className="cs-card-head">
                <div>
                  <h3 className="cs-title">Create availability</h3>
                  <p className="cs-sub">Pick the days and times you teach. We’ll fill in the dates for you.</p>
                </div>
              </div>

              <p className="cs-label">1 · Pick days you teach</p>
              <div className="cs-chips">
                {DAYS.map((d) => (
                  <button
                    key={d.idx}
                    type="button"
                    className={`cs-chip ${pattern[d.idx] ? 'active' : ''}`}
                    aria-pressed={!!pattern[d.idx]}
                    onClick={() => toggleDay(d.idx)}
                  >
                    {d.short}
                  </button>
                ))}
              </div>

              {selectedDays.length > 0 && (
                <>
                  <p className="cs-label">2 · Times for each day</p>
                  <div className="cs-daygrid">
                    {selectedDays.map((d) => (
                      <div key={d.idx} className="cs-daycard">
                        <p className="cs-dayname">{d.long}</p>
                        <div className="cs-timechips">
                          {pattern[d.idx].map((t) => (
                            <span key={t} className="cs-timechip">
                              {fmt12(t)}
                              <button
                                type="button"
                                aria-label={`Remove ${fmt12(t)} on ${d.long}`}
                                onClick={() => removeTime(d.idx, t)}
                              >
                                ×
                              </button>
                            </span>
                          ))}
                        </div>
                        <div className="cs-addtime">
                          <input
                            type="time"
                            value={drafts[d.idx] || DEFAULT_TIME}
                            onChange={(e) => setDrafts({ ...drafts, [d.idx]: e.target.value })}
                            aria-label={`New time for ${d.long}`}
                          />
                          <button type="button" className="cs-btn-outline" onClick={() => addTime(d.idx)}>
                            + Add time
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}

              <p className="cs-label">{selectedDays.length > 0 ? '3' : '2'} · How far ahead</p>
              <div className="cs-chips">
                {RANGES.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    className={`cs-chip ${rangeId === r.id ? 'active' : ''}`}
                    aria-pressed={rangeId === r.id}
                    onClick={() => setRangeId(r.id)}
                  >
                    {r.label}
                  </button>
                ))}
                <button
                  type="button"
                  className={`cs-chip ${rangeId === 'custom' ? 'active' : ''}`}
                  aria-pressed={rangeId === 'custom'}
                  onClick={() => setRangeId('custom')}
                >
                  Custom end date
                </button>
                {rangeId === 'custom' && (
                  <input
                    type="date"
                    className="cs-field cs-date-inline"
                    value={customEnd}
                    min={toYMD(today)}
                    max={maxCustom}
                    onChange={(e) => setCustomEnd(e.target.value)}
                    aria-label="Custom end date"
                  />
                )}
              </div>
              <p className="cs-label">{selectedDays.length > 0 ? '4' : '3'} · Subject</p>
<div className="cs-chips">
  {SUBJECTS.map((s) => (
    <button
      key={s.value}
      type="button"
      className={`cs-chip ${subject === s.value ? 'active' : ''}`}
      aria-pressed={subject === s.value}
      onClick={() => setSubject(s.value)}
    >
      {s.label}
    </button>
  ))}
</div>

              {formError && (
                <p className="cs-error" role="alert">
                  {formError}
                </p>
              )}

              <div className="cs-footer">
                <span className="cs-hint">
                  {endDate
                    ? `${fmtDate(toYMD(today), false)} to ${fmtDate(toYMD(endDate), false)}`
                    : 'Pick an end date'}{' '}
                  · Past times are skipped
                </span>
                <button type="button" className="cs-btn-primary" onClick={handleGenerate} disabled={!hasTimes}>
                  Create slots
                </button>
              </div>
            </section>

            {/* ============ Review card ============ */}
            {slots !== null && (
              <section className="cs-card">
                <div className="cs-card-head">
                  <h3 className="cs-title">Review your slots</h3>
                  <button type="button" className="cs-btn-outline" onClick={addOneSlot}>
                    + Add a slot
                  </button>
                </div>
                <p className="cs-sub cs-sub-spaced">
                  {okSlots.length} new {okSlots.length === 1 ? 'slot' : 'slots'}
                  {okSlots.length > 0 && ` · ${fmtDate(firstDate, false)} to ${fmtDate(lastDate, false)}`}
                  {skippedCount > 0 && ` · ${skippedCount} skipped`}
                </p>

                {slots.length === 0 && (
                  <div className="cs-empty">
                    <p>All slots removed.</p>
                    <p className="cs-sub">Add one slot, or change your pattern above and create again.</p>
                  </div>
                )}

                {weeks.map((w) => (
                  <div key={w.key} className="cs-week">
                    <p className="cs-weeklabel">
                      {w.key === 'invalid' ? 'Needs a date' : `Week of ${fmtDate(w.key, false)}`}
                    </p>
                    <div className="cs-rows">
                      {w.rows.map((s) => {
                        const status = statusById[s.id]
                        const bad = status !== 'ok'
                        const flag = {
                          exists: 'Already exists, skipped',
                          duplicate: 'Duplicate, skipped',
                          past: 'In the past, skipped',
                          invalid: 'Add a date and time',
                        }[status]
                        const d = parseYMD(s.date)
                        return (
                          <div key={s.id} className={`cs-row ${bad ? 'warn' : ''}`}>
                            <span className="cs-dow">{d ? DOW_SHORT[d.getDay()] : '--'}</span>
                            <input
                              type="date"
                              className="cs-field cs-date"
                              value={s.date}
                              onChange={(e) => updateSlot(s.id, 'date', e.target.value)}
                              aria-label="Slot date"
                            />
                            <input
                              type="time"
                              className="cs-field cs-time"
                              value={s.time}
                              onChange={(e) => updateSlot(s.id, 'time', e.target.value)}
                              aria-label="Slot time"
                            />
                            <select
                              className="cs-field cs-subject"
                              value={s.subject}
                              onChange={(e) => updateSlot(s.id, 'subject', e.target.value)}
                              aria-label="Slot subject"
                            >
                              {SUBJECTS.map((o) => (
                                <option key={o.value} value={o.value}>{o.label}</option>
                              ))}
                            </select>
                            <button
                              type="button"
                              className="cs-icon-btn"
                              aria-label="Remove slot"
                              onClick={() => removeSlot(s.id)}
                            >
                              <TrashIcon />
                            </button>
                            {bad && (
                              <span className="cs-flag">
                                <AlertIcon /> {flag}
                              </span>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  </div>
                ))}

                <div className="cs-footer">
                  <button type="button" className="cs-link" onClick={() => setSlots(null)}>
                    Start over
                  </button>
                  <button
                    type="button"
                    className="cs-btn-primary"
                    disabled={okSlots.length === 0}
                    onClick={() => {
                      setSaveError('')
                      setShowConfirm(true)
                    }}
                  >
                    Save {okSlots.length} {okSlots.length === 1 ? 'slot' : 'slots'}
                  </button>
                </div>
              </section>
            )}
          </div>
        </div>
      </div>

      {/* ============ Confirm popup (sits above the main modal) ============ */}
      {showConfirm && (
        <div className="cs-confirm-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget && !saving) setShowConfirm(false) }}>
          <div className="cs-confirm" role="dialog" aria-modal="true" aria-labelledby="cs-confirm-title">
            <h3 id="cs-confirm-title" className="cs-title">
              Save {okSlots.length} {okSlots.length === 1 ? 'slot' : 'slots'}?
            </h3>
            <p className="cs-sub">Students will be able to book these times right away.</p>
            <div className="cs-summary">
              <div>
                <span>Period</span>
                <span>
                  {fmtDate(firstDate, false)} to {fmtDate(lastDate, false)}
                </span>
              </div>
              {popupBreakdown.map((b) => (
                <div key={b.label}>
                  <span>{b.label}</span>
                  <span>{b.times}</span>
                </div>
              ))}
              {skippedCount > 0 && (
                <div>
                  <span>Skipped</span>
                  <span>{skippedCount}</span>
                </div>
              )}
            </div>
            {saveError && (
              <p className="cs-error" role="alert">
                {saveError}
              </p>
            )}
            <div className="cs-confirm-actions">
              <button type="button" className="cs-btn-outline" onClick={() => setShowConfirm(false)} disabled={saving}>
                Go back
              </button>
              <button type="button" className="cs-btn-primary" onClick={handleSave} disabled={saving}>
                {saving ? 'Saving…' : 'Confirm and save'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}