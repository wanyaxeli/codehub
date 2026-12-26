/**
 * CreateSlotModal.jsx - opens when the teacher clicks a free spot on the week grid.
 * Builds one slot or a repeating set, previews every slot it will create (with
 * conflict flags), then POSTs them in one request, same endpoint and payload shape
 * as the bulk Slots page: { slots: [{ date, time, utcDateTime }] }.
 *
 * props
 *   start    Date   clicked time (already snapped to 5 min)
 *   events   []     calendar events (for overlap checks)
 *   slots    []     existing slot blocks (for "already exists" / booked overlap checks)
 *   onClose  ()     close without saving
 *   onSaved  (msg)  called after a successful save
 */
import React, { useEffect, useMemo, useState } from 'react'
import axios from 'axios'
import { API } from '@/lib/api'
import { USER_TIME_ZONE, dateKey } from '@/utils/calendar_utils'
import { DateTime } from 'luxon'

const DURATIONS = [45, 60]
const SUBJECTS = [{ value: 'math', label: 'Math' }, { value: 'coding', label: 'Coding' }]
const MAX_DAYS = 90 // same cap as the bulk Slots page
const SEND_DURATION = true // set false if the bulk endpoint rejects an unknown "duration" field
const WEEKDAYS = [
  { i: 1, s: 'M', l: 'Mon' }, { i: 2, s: 'T', l: 'Tue' }, { i: 3, s: 'W', l: 'Wed' }, { i: 4, s: 'T', l: 'Thu' },
  { i: 5, s: 'F', l: 'Fri' }, { i: 6, s: 'S', l: 'Sat' }, { i: 0, s: 'S', l: 'Sun' },
]
const PRESETS = [{ label: '4 weeks', days: 28 }, { label: '8 weeks', days: 56 }, { label: '12 weeks', days: 84 }]

const pad = (n) => String(n).padStart(2, '0')
const hhmm = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x }
const parse = (date, time = '00:00') => {
  if (!date || !time) return new Date(NaN)
  const [y, m, d] = date.split('-').map(Number)
  const [h, mi] = time.split(':').map(Number)
  return new Date(y, m - 1, d, h, mi)
}

export default function CreateSlotModal({ start, events = [], slots = [], onClose, onSaved }) {
  const [subject, setSubject] = useState('coding')
  const [date, setDate] = useState(dateKey(start))
  const [time, setTime] = useState(hhmm(start))
  const [duration, setDuration] = useState(45)
  const [repeat, setRepeat] = useState(false)
  const [mode, setMode] = useState('weekly') // 'weekly' = same weekday, 'custom' = pick weekdays
  const [days, setDays] = useState([start.getDay()])
  const [endDate, setEndDate] = useState(dateKey(addDays(start, 28)))
  const [removed, setRemoved] = useState(() => new Set())
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && !saving && onClose()
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose, saving])

  const first = parse(date, time)
  const firstValid = !isNaN(first)
  const activeDays = mode === 'weekly' ? [first.getDay()] : days
  const maxEnd = dateKey(addDays(new Date(), MAX_DAYS))

  const formError = useMemo(() => {
    if (!firstValid) return 'Pick a date and start time.'
    if (!repeat) return ''
    if (!endDate) return 'Pick an end date.'
    if (parse(endDate, '23:59') < first) return 'The end date must be after the start date.'
    if (endDate > maxEnd) return `Pick an end date within ${MAX_DAYS} days.`
    if (activeDays.length === 0) return 'Pick at least one day.'
    return ''
  }, [firstValid, repeat, endDate, first, maxEnd, activeDays.length])

  // every date/time this form would create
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date, time, repeat, mode, days, endDate, formError])

  // flag each occurrence: past | already exists | overlaps a class | overlaps a booked slot
  const rows = useMemo(() => {
    const now = Date.now()
    const existing = new Set(slots.map((s) => +new Date(s.start)))
    return occurrences.map((d) => {
      const s = +d
      const e = s + duration * 60000
      let flag = ''
      if (s <= now) flag = 'In the past'
      else if (existing.has(s)) flag = 'Slot already exists'
      else {
        const hit = events.find((ev) => s < +new Date(ev.end) && e > +new Date(ev.start))
        if (hit) flag = `Overlaps ${hit.title}`
        else if (slots.some((sl) => sl.status === 'booked' && s < +new Date(sl.end) && e > +new Date(sl.start))) flag = 'Overlaps a booked slot'
      }
      return { id: s, d, flag }
    })
  }, [occurrences, duration, events, slots])

  const okRows = rows.filter((r) => !r.flag && !removed.has(r.id))
  const skipped = rows.length - okRows.length
  const endLabel = firstValid ? hhmm(new Date(+first + duration * 60000)) : '--:--'

  const toggleDay = (i) => setDays((p) => (p.includes(i) ? p.filter((x) => x !== i) : [...p, i]))
  const removeRow = (id) => setRemoved((p) => new Set(p).add(id))

  const handleSave = () => {
    setSaving(true)
    setError('')
    const payload = okRows.map(({ d }) => ({
      date: dateKey(d),
      time: hhmm(d),
      utcDateTime: d.toISOString(),
      subject,  
      ...(SEND_DURATION ? { duration } : {}),
    }))

    console.log('__<WeekView>__BulkSlots Payload...',payload)

    axios
      .post(`${API}/TeacherAvailability/bulk/`, { slots: payload }, { withCredentials: true })
      .then((res) => onSaved?.(res.data?.message || `${payload.length} ${payload.length === 1 ? 'slot' : 'slots'} created`))
      .catch((err) => { console.log(err); setError('Couldn’t save your slots. Check your connection and try again.') })
      .finally(() => setSaving(false))
  }

  const tz = `${USER_TIME_ZONE.replace('_', ' ')} · UTC${DateTime.now().toFormat('Z')}`
  const title = firstValid ? first.toLocaleDateString('en-US', { weekday: 'long', day: 'numeric', month: 'short' }) : 'Pick a date'

  return (
    <div className="wm-overlay" onClick={() => !saving && onClose()}>
      <div className="wm" role="dialog" aria-modal="true" aria-labelledby="wm-title" onClick={(e) => e.stopPropagation()}>
        <header className="wm-head">
          <div>
            <h2 id="wm-title">Add availability</h2>
            <p>{title} · {time}</p>
          </div>
          <button className="wm-x" aria-label="Close" onClick={onClose} disabled={saving}>&times;</button>
        </header>

        <div className="wm-body">
          <section>
            <div className="wm-row3">
              <div><label className="wm-label" htmlFor="wm-date">Date</label><input id="wm-date" type="date" value={date} onChange={(e) => { setDate(e.target.value); setRemoved(new Set()) }} /></div>
              <div><label className="wm-label" htmlFor="wm-time">Start</label><input id="wm-time" type="time" value={time} onChange={(e) => { setTime(e.target.value); setRemoved(new Set()) }} /></div>
              <span className="wm-tz" title="Your time zone">{tz}</span>
            </div>
            <div className="wm-pills">
              {DURATIONS.map((m) => (
                <button key={m} type="button" className={`wm-pill ${duration === m ? 'is-on' : ''}`} aria-pressed={duration === m} onClick={() => setDuration(m)}>{m} min</button>
              ))}
              <span className="wm-end">{time} → {endLabel}</span>
            </div>
            <div className="wm-pills" role="group" aria-label="Subject">
  {SUBJECTS.map((s) => (
    <button key={s.value} type="button" className={`wm-pill ${subject === s.value ? 'is-on' : ''}`} aria-pressed={subject === s.value} onClick={() => setSubject(s.value)}>{s.label}</button>
  ))}
</div>
          </section>

          <section>
            <div className="wm-switchrow">
              <span className="wm-label" style={{ margin: 0 }}>Repeat</span>
              <button type="button" className="wm-switch" role="switch" aria-checked={repeat} aria-label="Repeat" onClick={() => { setRepeat((r) => !r); setRemoved(new Set()) }} />
            </div>
            {repeat && (
              <div className="wm-panel">
                <div className="wm-seg" role="group" aria-label="Repeat type">
                  <button type="button" className={mode === 'weekly' ? 'is-on' : ''} onClick={() => setMode('weekly')}>Weekly</button>
                  <button type="button" className={mode === 'custom' ? 'is-on' : ''} onClick={() => setMode('custom')}>Custom</button>
                </div>
                {mode === 'custom' ? (
                  <div className="wm-days">
                    {WEEKDAYS.map((w) => (
                      <button key={w.i} type="button" className={days.includes(w.i) ? 'is-on' : ''} aria-label={w.l} aria-pressed={days.includes(w.i)} onClick={() => toggleDay(w.i)}>{w.s}</button>
                    ))}
                  </div>
                ) : (
                  <p className="wm-note">Every {first.toLocaleDateString('en-US', { weekday: 'long' })}</p>
                )}
                <div>
                  <label className="wm-label" htmlFor="wm-end">Ends on</label>
                  <input id="wm-end" type="date" value={endDate} min={date} max={maxEnd} onChange={(e) => { setEndDate(e.target.value); setRemoved(new Set()) }} />
                  <div className="wm-presets">
                    {PRESETS.map((p) => (
                      <button key={p.label} type="button" onClick={() => { setEndDate(dateKey(addDays(first, p.days))); setRemoved(new Set()) }}>{p.label}</button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </section>

          {formError && <p className="wm-error" role="alert">{formError}</p>}

          {rows.length > 0 && (
            <section>
              <span className="wm-label">{okRows.length} {okRows.length === 1 ? 'slot' : 'slots'} to create{skipped > 0 ? ` · ${skipped} skipped` : ''}</span>
              <ul className="wm-list">
                {rows.map((r) => {
                  const gone = removed.has(r.id)
                  return (
                    <li key={r.id} className="wm-item" data-flag={r.flag || undefined} data-gone={gone || undefined}>
                      <strong>{r.d.toLocaleDateString('en-US', { weekday: 'short', day: 'numeric', month: 'short' })}</strong>
                      <span>{hhmm(r.d)} – {hhmm(new Date(+r.d + duration * 60000))}</span>
                      {r.flag ? <em className="wm-flag">{r.flag}</em> : gone ? <em className="wm-flag">Removed</em> : (
                        <button type="button" className="wm-rm" aria-label="Remove this slot" onClick={() => removeRow(r.id)}>&times;</button>
                      )}
                    </li>
                  )
                })}
              </ul>
            </section>
          )}

          {skipped > 0 && <p className="wm-banner">Skipped dates won’t be created. Change the time or pick another day to include them.</p>}
          {error && <p className="wm-error" role="alert">{error}</p>}
        </div>

        <footer className="wm-foot">
          <button type="button" className="wm-btn" onClick={onClose} disabled={saving}>Cancel</button>
          <button type="button" className="wm-btn wm-btn--primary" onClick={handleSave} disabled={saving || okRows.length === 0 || !!formError}>
            {saving ? 'Saving…' : `Create ${okRows.length} ${okRows.length === 1 ? 'slot' : 'slots'}`}
          </button>
        </footer>
      </div>
    </div>
  )
}