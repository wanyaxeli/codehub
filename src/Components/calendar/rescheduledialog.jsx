/**
 * RescheduleDialog.jsx - reschedule one class from inside the calendar.
 * Slot classes can also move the rest of the upcoming slot classes with the same pattern
 * (same student, same weekday, same start time) by the same shift.
 *
 * Uses your existing endpoint, one PUT per class (sent one after another):
 *   PUT ${API}/reschedulingClassToAnotherDay/{lessonId}  { student_id, date: 'YYYY-MM-DDTHH:mm' }
 *
 * props
 *   ev        the class / slot item that was clicked
 *   events    calendar events (overlap checks)
 *   slots     slot items (overlap checks + finding the "rest of the pattern")
 *   onClose   ()      close without saving
 *   onDone    (msg)   everything saved -> parent toasts + refetches
 *   onChanged ()      only some saved -> parent refetches, dialog stays open with the error
 */
import React, { useEffect, useMemo, useState } from 'react'
import { DateTime } from 'luxon'
import { USER_TIME_ZONE, rescheduleClass, classIdOf, isPlainSlot } from '@/utils/calendar_utils'

const INPUT_FMT = "yyyy-MM-dd'T'HH:mm" // same value format your old <input type="datetime-local"> sent
const OK_MESSAGE = 'Lesson rescheduled successfully'
const short = (dt) => dt.toFormat('ccc d LLL · HH:mm')

export default function RescheduleDialog({ ev, events = [], slots = [], onClose, onDone, onChanged }) {
  const orig = useMemo(() => DateTime.fromISO(ev.start), [ev.start])
  const [value, setValue] = useState(() => (orig > DateTime.now() ? orig : DateTime.now().plus({ hours: 1 }).startOf('hour')).toFormat(INPUT_FMT))
  const [withRest, setWithRest] = useState(false)
  const [removed, setRemoved] = useState(() => new Set())
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && !saving && onClose()
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose, saving])

  const next = DateTime.fromFormat(value, INPUT_FMT)
  const nextOk = next.isValid

  const [datePart = '', timePart = ''] = value.split('T')
const update = (d, t) => { setValue(`${d}T${t}`); setRemoved(new Set()) }
const base = orig > DateTime.now() ? orig : DateTime.now().plus({ hours: 1 }).startOf('hour')
const pick = (days) => { setValue(base.plus({ days }).toFormat(INPUT_FMT)); setRemoved(new Set()) }
const QUICK = [['Tomorrow', 1], ['Next week', 7]]

  // the rest of the upcoming slot classes with the same pattern
  const studentId = ev.extendedProps?.studentId ?? null
  const series = useMemo(() => {
    if (!ev.isSlotClass || studentId == null) return []
    return slots
      .filter((s) => {
        if (isPlainSlot(s) || s.status !== 'upcoming' || s.id === ev.id) return false
        if ((s.extendedProps?.studentId ?? null) !== studentId) return false
        const d = DateTime.fromISO(s.start)
        return d > orig && d.weekday === orig.weekday && d.hour === orig.hour && d.minute === orig.minute
      })
      .sort((a, b) => new Date(a.start) - new Date(b.start))
  }, [ev, slots, orig, studentId])

  const moving = useMemo(() => new Set([ev.id, ...series.map((s) => s.id)]), [ev.id, series])
  const flagFor = (start, mins) => {
    const a = +start
    const b = a + mins * 60000
    if (a <= Date.now()) return 'In the past'
    const hit = [...events, ...slots.filter((x) => !isPlainSlot(x))]
      .find((x) => !moving.has(x.id) && a < +new Date(x.end) && b > +new Date(x.start))
    return hit ? `Overlaps ${hit.title || 'a booked slot'}` : ''
  }

  const mainFlag = !nextOk ? 'Pick a date and time' : +next === +orig ? 'Pick a different time' : flagFor(next, ev.durationMin)

  const shift = nextOk ? next.diff(orig) : null
  const rows = useMemo(() => (!withRest || !shift ? [] : series.map((s) => {
    const from = DateTime.fromISO(s.start)
    const to = from.plus(shift)
    return { s, from, to, flag: flagFor(to, s.durationMin) }
  })), [withRest, shift && shift.toMillis(), series]) // eslint-disable-line react-hooks/exhaustive-deps
  const okRows = rows.filter((r) => !r.flag && !removed.has(r.s.id))
  const count = 1 + okRows.length

  const handleSave = async () => {
    setSaving(true)
    setError('')
    const jobs = [{ item: ev, to: next }, ...okRows.map((r) => ({ item: r.s, to: r.to }))]
    let done = 0
    for (const { item, to } of jobs) {
      console.log('to be rescheduled item...',item)
      const classId = classIdOf(item)
      const sid = item.extendedProps?.studentId
      if (!classId || !sid) {
        setError(`The class "${item.title || 'This class'}" has no ${!classId ? 'lesson id' : 'student id'}, so it can't be rescheduled.`)
        break
      }
      try {
        const res = await rescheduleClass(classId, sid, to.toFormat(INPUT_FMT))
        if (res.data?.message !== OK_MESSAGE) throw new Error(res.data?.message || 'Unexpected response')
        done += 1
      } catch (err) {
        console.log(err)
        setError(`${done} of ${jobs.length} rescheduled. "${item.title || 'A class'}" failed, so nothing after it was changed.`)
        break
      }
    }
    setSaving(false)
    if (done === jobs.length) onDone?.(`${done} ${done === 1 ? 'class' : 'classes'} rescheduled`)
    else if (done > 0) onChanged?.()
  }

  const tz = `${USER_TIME_ZONE.replace('_', ' ')} · UTC${DateTime.now().toFormat('Z')}`

  return (
    <div className="wm-overlay" onClick={() => !saving && onClose()}>
      <div className="wm" role="dialog" aria-modal="true" aria-labelledby="rs-title" onClick={(e) => e.stopPropagation()}>
        <header className="wm-head">
          <div>
            <h2 id="rs-title">Reschedule class</h2>
            <p>{[ev.title, ev.who].filter(Boolean).join(' · ')}</p>
          </div>
          <button className="wm-x" aria-label="Close" onClick={onClose} disabled={saving}>&times;</button>
        </header>

        <div className="wm-body">
          <section>
            <dl className="wk-compare">
              <div><dt>Current</dt><dd>{short(orig)}</dd></div>
              <div><dt>New</dt><dd>{nextOk ? short(next) : '--'}</dd></div>
            </dl>
          </section>

          <section>
  <div className="wm-row3">
    <div>
      <label className="wm-label" htmlFor="rs-date">New date</label>
      <input id="rs-date" type="date" value={datePart} onChange={(e) => update(e.target.value, timePart)} />
    </div>
    <div>
      <label className="wm-label" htmlFor="rs-time">Start</label>
      <input id="rs-time" type="time" value={timePart} onChange={(e) => update(datePart, e.target.value)} />
    </div>
    <span className="wm-tz">{tz}</span>
  </div>
  <div className="wm-presets">
    {QUICK.map(([label, days]) => (
      <button key={label} type="button" onClick={() => pick(days)}>{label}</button>
    ))}
  </div>
</section>

          {mainFlag && nextOk && <p className="wm-banner">{mainFlag}</p>}

          {series.length > 0 && (
            <section>
              <div className="wm-switchrow">
                <div>
                  <span className="wm-label" style={{ margin: 0 }}>Also move the rest of the upcoming slot classes</span>
                  <p className="wm-note">{series.length} more with {ev.who || 'this student'} on {orig.toFormat('cccc')}s at {orig.toFormat('HH:mm')}</p>
                </div>
                <button type="button" className="wm-switch" role="switch" aria-checked={withRest} aria-label="Move the rest of the pattern"
                  onClick={() => { setWithRest((v) => !v); setRemoved(new Set()) }} />
              </div>
              {withRest && nextOk && (
                <ul className="wm-list" style={{ marginTop: 10 }}>
                  {rows.map((r) => {
                    const gone = removed.has(r.s.id)
                    return (
                      <li key={r.s.id} className="wm-item" data-flag={r.flag || undefined} data-gone={gone || undefined}>
                        <strong>{r.from.toFormat('ccc d LLL HH:mm')}</strong>
                        <span>&rarr; {r.to.toFormat('ccc d LLL HH:mm')}</span>
                        {r.flag ? <em className="wm-flag">{r.flag} · skipped</em>
                          : gone ? <em className="wm-flag">Removed</em>
                          : <button type="button" className="wm-rm" aria-label="Leave this one as it is" onClick={() => setRemoved((p) => new Set(p).add(r.s.id))}>&times;</button>}
                      </li>
                    )
                  })}
                </ul>
              )}
            </section>
          )}

          {error && <p className="wm-error" role="alert">{error}</p>}
        </div>

        <footer className="wm-foot">
          <button type="button" className="wm-btn" onClick={onClose} disabled={saving}>Cancel</button>
          <button type="button" className="wm-btn wm-btn--primary" onClick={handleSave} disabled={saving || !!mainFlag}>
            {saving ? 'Saving…' : count > 1 ? `Reschedule ${count} classes` : 'Reschedule'}
          </button>
        </footer>
      </div>
    </div>
  )
}