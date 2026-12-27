import { useState } from 'react'
import { AlertTriangle, CalendarX, Trash2 } from 'lucide-react'
import {API} from '@/lib/api'
import axios from 'axios'

const WARNINGS = {
  one: {
    title: 'Delete this slot?',
    text: 'This slot will be removed and students can no longer book it.',
    button: 'Yes, delete slot',
  },
  schedule: {
    title: 'Delete the whole schedule?',
    text: 'This will delete ALL unbooked slots created together with this one, including those in other weeks.',
    button: 'Yes, delete all',
  },
}

export default function DeleteSlotPopup({ slot, onClose, onDeleted }) {
  const [busy, setBusy] = useState(false) // WHY: blocks double clicks
  const [error, setError] = useState('')
  const [scope, setScope] = useState(null) // WHY: null = choosing, otherwise confirming
  
  const remove = async (scope) => {
      setBusy(true)
      setError('')
      console.log('slots..',slot)
       try {
      await axios.post(
        `${API}/slots/delete/`,
        { slot_id: slot.id, scope },
        {
          withCredentials: true,          // WHY: sends the auth cookies
          xsrfCookieName: 'csrftoken',    // WHY: Django's CSRF cookie name
          xsrfHeaderName: 'X-CSRFToken',  // WHY: the header Django checks
          withXSRFToken: true,            // WHY: localhost:3000 → :8000 is cross-origin (axios 1.6+)
        }
      )
      await onDeleted() // WHY: refetch before closing
      onClose()
    } catch (err) {
      console.log(err.response?.data) // WHY: shows the reason for a 403
      setError(err.response?.data?.detail || 'Could not delete. Try again.')
      setBusy(false)
    }
  }

  const warn = scope && WARNINGS[scope]

  return (
    <div className="del-overlay" onClick={busy ? undefined : onClose}>
      <div className="del-box" role="alertdialog" aria-modal="true" data-danger={warn ? true : undefined} onClick={(e) => e.stopPropagation()}>
        <div className="del-icon">{warn ? <AlertTriangle size={26} /> : <Trash2 size={24} />}</div>
        <h3>{warn ? warn.title : 'Delete slot'}</h3>
        {slot.date && <span className="del-chip">{slot.date} · {slot.time?.slice(0, 5)}</span>}
        <p>{warn ? warn.text : 'Choose what you want to delete.'}</p>
        {warn && <p className="del-note"><AlertTriangle size={14} /> This cannot be undone. Booked and completed classes are kept.</p>}
        {error && <p className="del-error" role="alert">{error}</p>}

        {!warn ? (
          <>
            <button className="del-btn del-btn--outline" onClick={() => setScope('one')}>
              <Trash2 size={16} /> Delete this slot only
            </button>
            <button className="del-btn del-btn--outline" onClick={() => setScope('schedule')}>
              <CalendarX size={16} /> Delete whole schedule
            </button>
            <button className="del-btn" onClick={onClose}>Cancel</button>
          </>
        ) : (
          <>
            <button className="del-btn del-btn--danger" disabled={busy} onClick={() => remove(scope)}>
              <Trash2 size={16} /> {busy ? 'Deleting…' : warn.button}
            </button>
            <button className="del-btn" disabled={busy} onClick={() => { setScope(null); setError('') }}>Go back</button>
          </>
        )}
      </div>
    </div>
  )
}