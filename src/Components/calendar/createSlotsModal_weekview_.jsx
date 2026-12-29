/**
 * CreateSlotModal.jsx - opens when the teacher clicks a free spot on the week grid.
 * Builds slots from days + times (same pattern idea as the month view), lets every
 * previewed slot be edited / removed / restored, then POSTs them in one request:
 * { slots: [{ date, time, utcDateTime, subject, duration }] }
 *
 * props
 *   start    Date   clicked time (already snapped to 5 min)
 *   events   []     calendar events (for overlap checks)
 *   slots    []     existing slot blocks (for "already exists" / overlap checks)
 *   onClose  ()     close without saving
 *   onSaved  (msg)  called after a successful save
 */
import React, { useEffect, useMemo, useRef, useState } from 'react'
import axios from 'axios'
import { API } from '@/lib/api'
import { USER_TIME_ZONE, dateKey } from '@/utils/calendar_utils'
import { DateTime } from 'luxon'

const DURATIONS = [45, 60]
const SUBJECTS = [{ value: 'math', label: 'Math' }, { value: 'coding', label: 'Coding' }]
const MAX_DAYS = 90 // same cap as the bulk Slots page
const MAX_SLOTS = 200
const SEND_DURATION = true // set false if the bulk endpoint rejects an unknown "duration" field
const WEEKDAYS = [
  { i: 1, s: 'M', l: 'Monday' }, { i: 2, s: 'T', l: 'Tuesday' }, { i: 3, s: 'W', l: 'Wednesday' }, { i: 4, s: 'T', l: 'Thursday' },
  { i: 5, s: 'F', l: 'Friday' }, { i: 6, s: 'S', l: 'Saturday' }, { i: 0, s: 'S', l: 'Sunday' },
]
// const PRESETS = [{ label: '4 weeks', days: 28 }, { label: '8 weeks', days: 56 }, { label: '12 weeks', days: 84 }]
const RANGES = [
  { id: '7', label: '1 week', days: 7 },
  { id: '14', label: '2 weeks', days: 14 },
  { id: '30', label: '30 days', days: 30 },
  { id: '60', label: '2 months', days: 60 },
]

const pad = (n) => String(n).padStart(2, '0')
const hhmm = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x }
const parse = (date, time = '00:00') => {
  if (!date || !time) return new Date(NaN)
  const [y, m, d] = date.split('-').map(Number)
  const [h, mi] = time.split(':').map(Number)
  return new Date(y, m - 1, d, h, mi)
}
// one hour after a "HH:mm" string, capped at 23:00
const nextHour = (t) => {
  const [h, m] = t.split(':').map(Number)
  return h >= 23 ? '23:00' : `${pad(h + 1)}:${pad(m)}`
}
const endOf = (time, mins) => hhmm(new Date(+parse('2000-01-01', time) + mins * 60000))
const shortDate = (d) => d.toLocaleDateString('en-US', { day: 'numeric', month: 'short' })

export default function CreateSlotModal({ start, events = [], slots = [], onClose, onSaved }) {
  const [subject, setSubject] = useState('coding') // default for every row not changed by hand
  const [date, setDate] = useState(dateKey(start))
  // const [time, setTime] = useState(hhmm(start))
  const [pattern, setPattern] = useState(() => ({ [start.getDay()]: [hhmm(start)] })) // { weekday: ['HH:mm'] }
  const [drafts, setDrafts] = useState({})
  const [duration, setDuration] = useState(45)
  const [repeat, setRepeat] = useState(false)
  // const [mode, setMode] = useState('weekly')
  // const [days, setDays] = useState([start.getDay()])
  const [rangeId, setRangeId] = useState('30')
  const [customEnd, setCustomEnd] = useState(dateKey(addDays(start, 20)))
  // manual changes to the preview. Keys are "date T time" of the generated slot, so they survive builder changes
  const [removed, setRemoved] = useState(() => new Set())
  const [edits, setEdits] = useState({}) // { key: { date?, time?, subject? } }
  const [extras, setExtras] = useState([]) // one-off slots: [{ key, date, time, subject? }]
  const extraId = useRef(0)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const dirty = removed.size > 0 || extras.length > 0 || Object.keys(edits).length > 0

  const requestClose = () => {
    if (saving) return
    if (dirty && !window.confirm('Discard your changes to these slots?')) return
    onClose()
  }

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && requestClose()
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose, saving, dirty])

  // lock page scroll behind the modal
  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = prev }
  }, [])

  const first = parse(date)
  const firstValid = !isNaN(first)
  const dow = firstValid ? first.getDay() : start.getDay()
  const range = RANGES.find((r) => r.id === rangeId)
  // inclusive end: "1 week" from a Monday stops on Sunday
  const endDate = !repeat ? date : range && firstValid ? dateKey(addDays(first, range.days - 1)) : customEnd
  const maxEnd = dateKey(addDays(new Date(), MAX_DAYS))
  const activeDays = repeat ? WEEKDAYS.filter((w) => pattern[w.i]) : WEEKDAYS.filter((w) => w.i === dow)

  const formError = (() => {
    if (!firstValid) return 'Pick a date.'
    if (!activeDays.some((w) => pattern[w.i]?.length)) return 'Add at least one time.'
    if (!repeat) return ''
    if (!endDate) return 'Pick an end date.'
    if (endDate < date) return 'The end date must be after the start date.'
    if (endDate > maxEnd) return `Pick an end date within ${MAX_DAYS} days.`
    return ''
  })()

  /* ---------- builder ---------- */
  const changeDate = (value) => {
    const d = parse(value)
    if (!isNaN(d)) {
      // single day: times follow the date. repeat: make sure the start weekday is selected
      setPattern((p) => {
        const times = p[dow] || [hhmm(start)]
        if (!repeat) return { [d.getDay()]: times }
        return p[d.getDay()] ? p : { ...p, [d.getDay()]: times }
      })
    }
    setDate(value)
  }
  const toggleRepeat = () => {
    setPattern((p) => (p[dow]?.length ? p : { ...p, [dow]: [hhmm(start)] }))
    setRepeat((r) => !r)
  }
  const toggleDay = (i) => setPattern((p) => {
    const next = { ...p }
    if (next[i]) delete next[i]
    else next[i] = [...(p[dow] || [hhmm(start)])]
    return next
  })
  const draftFor = (i) => drafts[i] ?? nextHour(pattern[i]?.at(-1) || hhmm(start))
  const addTime = (i) => {
    const t = draftFor(i)
    if (!t) return
    setPattern((p) => ({ ...p, [i]: [...new Set([...(p[i] || []), t])].sort() }))
    setDrafts(({ [i]: _, ...rest }) => rest)
  }
  const removeTime = (i, t) => setPattern((p) => ({ ...p, [i]: p[i].filter((x) => x !== t) }))

  /* ---------- generate (replaces single-time "occurrences") ----------
  const occurrences = useMemo(() => {
    if (!firstValid) return []
    if (!repeat) return [first]
    if (formError) return []
    const last = parse(endDate, '23:59')
    const out = []
    const cur = new Date(first)
    while (cur <= last && out.length < 200) {
      if (activeDays.includes(cur.getDay())) out.push(new Date(cur))
      cur.setDate(cur.getDate() + 1)
    }
    return out
  }, [date, time, repeat, mode, days, endDate, formError])
  ------------------------------------------------------------------ */
  const { generated, capped } = useMemo(() => {
    const out = []
    if (formError) return { generated: out, capped: false }
    const last = parse(endDate)
    for (let cur = parse(date); cur <= last; cur = addDays(cur, 1)) {
      for (const time of pattern[cur.getDay()] || []) {
        if (out.length === MAX_SLOTS) return { generated: out, capped: true }
        const day = dateKey(cur)
        out.push({ key: `${day}T${time}`, date: day, time })
      }
    }
    return { generated: out, capped: false }
  }, [date, endDate, pattern, formError])

  // apply manual edits, sort, then flag each row
  const rows = useMemo(() => {
    const now = Date.now()
    const existing = new Set(slots.map((s) => +new Date(s.start)))
    const accepted = []
    return [...generated, ...extras]
      .map((r) => {
        const row = { ...r, ...edits[r.key] }
        row.subject = row.subject || subject
        return { ...row, d: parse(row.date, row.time) }
      })
      .sort((a, b) => (+a.d || Infinity) - (+b.d || Infinity))
      .map((row) => {
        const s = +row.d
        const e = s + duration * 60000
        const hits = (x) => s < +new Date(x.end) && e > +new Date(x.start)
        const gone = removed.has(row.key)
        let flag = ''
        if (isNaN(s)) flag = 'Add a date and time'
        else if (gone) flag = 'Removed'
        else if (s <= now) flag = 'In the past'
        else if (row.date > maxEnd) flag = `More than ${MAX_DAYS} days ahead`
        else if (existing.has(s)) flag = 'Slot already exists'
        else if (events.some(hits)) flag = `Overlaps ${events.find(hits).title}`
        else if (slots.some(hits)) flag = 'Overlaps an existing slot'
        else if (accepted.some(hits)) flag = 'Overlaps another new slot'
        if (!flag) accepted.push({ start: s, end: e })
        return { ...row, flag, gone }
      })
  }, [generated, extras, edits, removed, subject, duration, events, slots, maxEnd])

  const okRows = rows.filter((r) => !r.flag)
  const skipped = rows.length - okRows.length

  // rows grouped by week (Monday start), like the month view
  const weeks = []
  rows.forEach((r) => {
    const monday = isNaN(r.d) ? null : addDays(r.d, -((r.d.getDay() + 6) % 7))
    const label = monday ? `Week of ${shortDate(monday)}` : 'Needs a date'
    if (weeks.at(-1)?.label !== label) weeks.push({ label, rows: [] })
    weeks.at(-1).rows.push(r)
  })

  const TrashIcon = () => (
  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4 7h16M10 11v6M14 11v6M5 7l1 12a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2l1-12M9 7V4h6v3" />
  </svg>
)
  /* ---------- preview actions ---------- */
  const updateRow = (key, field, value) => setEdits((p) => ({ ...p, [key]: { ...p[key], [field]: value } }))
  const toggleRemoved = (key) => setRemoved((p) => {
    const next = new Set(p)
    if (!next.delete(key)) next.add(key)
    return next
  })
  const addExtra = (from) => {
    const day = from?.date || date
    const lastTime = rows.filter((r) => r.date === day && r.time).at(-1)?.time
    setExtras((p) => [...p, {
      key: `extra-${extraId.current++}`,
      date: day,
      time: lastTime ? nextHour(lastTime) : hhmm(start),
      subject: from?.subject, // undefined = follow the default subject
    }])
  }

  const handleSave = () => {
    setSaving(true)
    setError('')
    const payload = okRows.map(({ d, subject }) => ({
      date: dateKey(d),
      time: hhmm(d),
      utcDateTime: d.toISOString(),
      subject,
      ...(SEND_DURATION ? { duration } : {}),
    }))

    console.log('__<WeekView>__BulkSlots Payload...', payload)

    axios
      .post(`${API}/TeacherAvailability/bulk/`, { slots: payload }, { withCredentials: true })
      .then((res) => onSaved?.(res.data?.message || `${payload.length} ${payload.length === 1 ? 'slot' : 'slots'} created`))
      .catch((err) => { console.log(err); setError('Couldn’t save your slots. Check your connection and try again.') })
      .finally(() => setSaving(false))
  }

  const tz = `${USER_TIME_ZONE.replace('_', ' ')} · UTC${DateTime.now().toFormat('Z')}`
  const title = firstValid ? first.toLocaleDateString('en-US', { weekday: 'long', day: 'numeric', month: 'short' }) : 'Pick a date'

  return (
    <div className="wm-overlay" onClick={requestClose}>
      <div className="wm" role="dialog" aria-modal="true" aria-labelledby="wm-title" onClick={(e) => e.stopPropagation()}>
        <header className="wm-head">
          <div>
            <h2 id="wm-title">Add availability</h2>
            <p>{title}</p>
          </div>
          <button className="wm-x" aria-label="Close" onClick={requestClose} disabled={saving}>&times;</button>
        </header>

          <div className="wm-body">
            <section>
              <div className="wm-row2">
                <div><label className="wm-label" htmlFor="wm-date">{repeat ? 'Starts on' : 'Date'}</label><input id="wm-date" type="date" value={date} onChange={(e) => changeDate(e.target.value)} /></div>
                <span className="wm-tz" title="Your time zone">{tz}</span>
              </div>

              <div className="wm-options">
  <div>
    <span className="wm-label">Duration</span>
    <div className="wm-pills" role="group" aria-label="Duration">
      {DURATIONS.map((m) => (
        <button key={m} type="button" className={`wm-pill ${duration === m ? 'is-on' : ''}`} aria-pressed={duration === m} onClick={() => setDuration(m)}>{m} min</button>
      ))}
    </div>
  </div>
  <div>
    <span className="wm-label">Subject</span>
    <div className="wm-pills" role="group" aria-label="Subject">
      {SUBJECTS.map((s) => (
        <button key={s.value} type="button" className={`wm-pill ${subject === s.value ? 'is-on' : ''}`} aria-pressed={subject === s.value} onClick={() => setSubject(s.value)}>{s.label}</button>
      ))}
    </div>
  </div>
</div>
            </section>

          <section>
            <div className="wm-switchrow">
              <span className="wm-label" style={{ margin: 0 }}>Repeat</span>
              <button type="button" className="wm-switch" role="switch" aria-checked={repeat} aria-label="Repeat" onClick={toggleRepeat} />
            </div>
            {/* old Weekly / Custom toggle replaced by day buttons + per-day times
            <div className="wm-seg" role="group" aria-label="Repeat type">
              <button type="button" className={mode === 'weekly' ? 'is-on' : ''} onClick={() => setMode('weekly')}>Weekly</button>
              <button type="button" className={mode === 'custom' ? 'is-on' : ''} onClick={() => setMode('custom')}>Custom</button>
            </div>
            */}
            {repeat && (
              <div className="wm-days">
                {WEEKDAYS.map((w) => (
                  <button key={w.i} type="button" className={pattern[w.i] ? 'is-on' : ''} aria-label={w.l} aria-pressed={!!pattern[w.i]} onClick={() => toggleDay(w.i)}>{w.s}</button>
                ))}
              </div>
            )}

            {activeDays.map((w) => (
              <div key={w.i} className="wm-daycard">
                <span className="wm-label">{repeat ? `Every ${w.l}` : 'Time Slots'}</span>
                <div className="wm-chips">
                  {(pattern[w.i] || []).map((t) => (
                    <span key={t} className="wm-chip">
                      {t} – {endOf(t, duration)}
                      <button type="button" aria-label={`Remove ${t} on ${w.l}`} onClick={() => removeTime(w.i, t)}>&times;</button>
                    </span>
                  ))}
                </div>
                <div className="wm-add">
                  <input type="time" aria-label={`New time for ${w.l}`} value={draftFor(w.i)} onChange={(e) => setDrafts((p) => ({ ...p, [w.i]: e.target.value }))} />
                  <button type="button" className="wm-btn" onClick={() => addTime(w.i)}>+ Add time</button>
                </div>
              </div>
            ))}

            {repeat && (
              <div className="!mt-3">
                <span className="wm-label">How far ahead</span>
                <div className="wm-presets ">
                  {[...RANGES, { id: 'custom', label: 'Custom end date' }].map((r) => (
                    <button key={r.id} type="button" className={rangeId === r.id ? 'is-on' : ''} aria-pressed={rangeId === r.id} onClick={() => setRangeId(r.id)}>{r.label}</button>
                  ))}
                </div>
                {rangeId === 'custom' && (
                  <input className="input p-3!" type="date" aria-label="End date" value={customEnd} min={date} max={maxEnd} onChange={(e) => setCustomEnd(e.target.value)} />
                )}
              </div>
            )}
          </section>

          {formError && <p className="wm-error" role="alert">{formError}</p>}

          <section>
            <div className="wm-listhead">
              <span className="wm-label">{okRows.length} {okRows.length === 1 ? 'slot' : 'slots'} to create{skipped > 0 ? ` · ${skipped} skipped` : ''}</span>
              <button type="button" className="wm-btn" onClick={() => addExtra()}>+ Add a slot</button>
            </div>
            {capped && <p className="wm-banner">Only the first {MAX_SLOTS} repeating slots are shown. Shorten the range to include the rest.</p>}
            <div className="wm-list">
              {weeks.map((week) => (
                <div key={week.label}>
                  <p className="wm-weeklabel">{week.label}</p>
                  {week.rows.map((r) => (
                    <div key={r.key} className="wm-slot" data-flag={r.flag || undefined} data-gone={r.gone || undefined}>
                      <span className="wm-dow">{isNaN(r.d) ? '--' : r.d.toLocaleDateString('en-US', { weekday: 'short' })}</span>
                      <input type="date" aria-label="Slot date" value={r.date} disabled={r.gone} onChange={(e) => updateRow(r.key, 'date', e.target.value)} />
                      <input type="time" aria-label="Slot time" value={r.time} disabled={r.gone} onChange={(e) => updateRow(r.key, 'time', e.target.value)} />
                      <select aria-label="Slot subject" value={r.subject} disabled={r.gone} onChange={(e) => updateRow(r.key, 'subject', e.target.value)}>
                        {SUBJECTS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                      </select>
                   {/* //   <button type="button" className="wm-mini" aria-label="Add another time on this day" title="Add another time on this day" onClick={() => addExtra({ date: r.date, subject: edits[r.key]?.subject })}>+</button> */}
                      <button
  type="button"
  className="wm-mini"
  aria-label={r.gone ? 'Restore slot' : 'Delete slot'}
  title={r.gone ? 'Restore slot' : 'Delete slot'}
  onClick={() => toggleRemoved(r.key)}
>
  {r.gone ? 'Restore' : <TrashIcon />}
</button>
                      {r.flag && <em className="wm-flag">{r.flag}</em>}
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </section>

          {error && <p className="wm-error" role="alert">{error}</p>}
        </div>

        <footer className="wm-foot">
          <button type="button" className="wm-btn" onClick={requestClose} disabled={saving}>Cancel</button>
          <button type="button" className="wm-btn wm-btn--primary" onClick={handleSave} disabled={saving || okRows.length === 0 || !!formError}>
            {saving ? 'Saving…' : `Create ${okRows.length} ${okRows.length === 1 ? 'slot' : 'slots'}`}
          </button>
        </footer>
      </div>
    </div>
  )
}