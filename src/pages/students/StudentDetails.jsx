import React, { useState, useEffect, useContext, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import axios from 'axios'
import {
  Award,
  CalendarDays,
  ChevronRight,
  Clock3,
  Code2,
  Calculator,
  GraduationCap,
  WalletCards,
  AlertTriangle,
  ClipboardList,
  UserRound,
  X,
} from 'lucide-react'
import { context } from '../../App'
import ReferralPopup from '@/Components/global-layoutss/referral-popup'
import { API } from '@/lib/api'
import { useAuth } from '@/context/AuthContext'


/* ------------------------------------------------------------------ */
/* Config                                                              */
/* ------------------------------------------------------------------ */
const DEFAULT_DURATION_MIN = 60 // classes default to one hour
const ENDED_GRACE_MIN = 15 // NEW: a class only counts as "ended" this long after its end time, so a class that runs over can still be joined. Set to 0 to disable.
const FEATURE_WINDOW_MIN = 60 // NEW: an upcoming class starting within this many minutes gets the highlighted card
const MAX_VISIBLE_CLASSES = 3
const LOW_TOKEN_THRESHOLD = 2 // TODO: not in original code - confirm when "low tokens" should start
const FEE_ROUTE = '/Fee Payment' // from the original fee gate
const CALENDAR_ROUTE = '/student/dashboard/Calendar' // TODO: fix real calendar route
const ASSIGNMENTS_ROUTE = '/student/dashboard/Assignments' // TODO: fix real assignments route
const REFERRAL_SHOWN_KEY = 'refpopup_last_shown' // local date the referral popup last appeared

// TODO: backend sends these codes, confirm the exact codes and tweak the wording.
const RESCHEDULE_ERRORS = {
  class_completed: 'This class has already been held with your teacher, so it can no longer be rescheduled.',
  class_in_progress: 'This class is in progress and can no longer be rescheduled.',
  class_attended: 'Someone has already joined this class, so it can no longer be rescheduled.',
  class_starting_soon: 'This class starts in less than 30 minutes, so it can no longer be rescheduled.',
}

const STATUS_LABEL = {
  upcoming: 'Upcoming',
  live: 'Live now',
  missed: 'Missed',
  completed: 'Completed',
}

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */
const localDateKey = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

const fmtTime = (d) => d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
const fmtLongDate = (d) => d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })

function fmtDuration(mins) {
  if (mins < 60) return `${mins} min`
  const h = Math.floor(mins / 60)
  const m = mins % 60
  return m ? `${h} hr ${m} min` : `${h} hr`
}

function dayLabel(d, now) {
  const startOfDay = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime()
  const diff = Math.round((startOfDay(d) - startOfDay(now)) / 86400000)
  if (diff === 0) return 'Today'
  if (diff === 1) return 'Tomorrow'
  return d.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })
}

// banner dismissals are remembered for the rest of the day
const dismissKey = (name) => `sd_dismissed_${name}`
function wasDismissedToday(name) {
  try {
    return localStorage.getItem(dismissKey(name)) === localDateKey()
  } catch (e) {
    return false
  }
}
function rememberDismiss(name) {
  try {
    localStorage.setItem(dismissKey(name), localDateKey())
  } catch (e) {
    /* storage unavailable */
  }
}

// subject pill comes from lesson.lessonType
function subjectMeta(lessonType) {
  const t = (lessonType || '').toString().toLowerCase()
  const isMath = t.includes('math')
  return {
    label: lessonType || 'Coding',
    tone: isMath ? 'violet' : 'teal',
    Icon: isMath ? Calculator : Code2,
  }
}

// TODO: backend does not send the teacher yet. Adjust the field names once it does.
function getTeacherName(raw) {
  const t = raw.teacher || raw.lesson?.teacher || raw.group_class?.teacher
  const u = t?.user || t
  const name = [u?.first_name, u?.last_name].filter(Boolean).join(' ')
  return name || null
}

function buildClass(raw, now) {
  const start = new Date(raw.date_time)
  // TODO: add duration_minutes to the lesson; falls back to one hour until then
  const duration = Number(raw.duration_minutes) || Number(raw.lesson?.duration_minutes) || DEFAULT_DURATION_MIN
  const end = new Date(start.getTime() + duration * 60000)
  const endedAt = new Date(end.getTime() + ENDED_GRACE_MIN * 60000)
  // same rule as the original: only is_completed === false is "not completed"
  const completed = raw.is_completed !== false
  let status = 'upcoming'
  if (completed) status = 'completed'
  else if (now >= endedAt) status = 'missed' // not completed and ended
  else if (now >= start) status = 'live'

  return {
    key: `${raw.group_class ? 'g' : 'o'}-${raw.id}`,
    raw,
    start,
    end,
    status,
    completed,
    minsToStart: Math.max(1, Math.ceil((start - now) / 60000)),
    minsLeft: Math.max(0, Math.ceil((end - now) / 60000)),
    isGroup: !!raw.group_class,
    subject: subjectMeta(raw.lesson?.lessonType),
  }
}

// 3 or fewer: show all. More: hide finished/missed, show current + 2 nearest upcoming
// (or the 3 nearest upcoming when nothing is live).
function pickVisible(all) {
  if (all.length <= MAX_VISIBLE_CLASSES) return all
  const live = all.filter((c) => c.status === 'live')
  const upcoming = all.filter((c) => c.status === 'upcoming')
  const picked = live.length
    ? [live[0], ...upcoming.slice(0, MAX_VISIBLE_CLASSES - 1)]
    : upcoming.slice(0, MAX_VISIBLE_CLASSES)
  return picked.length ? picked : all.slice(-MAX_VISIBLE_CLASSES)
}

/* ------------------------------------------------------------------ */
/* Component                                                           */
/* ------------------------------------------------------------------ */
export default function StudentDetails() {
  const navigate = useNavigate()
  const { student } = useContext(context)
  const { user } = useAuth()
  const studentId = user.id

  const [lessons, setLessons] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)
  const [badgeCount, setBadgeCount] = useState(0)
  const [now, setNow] = useState(() => new Date())
  const [isreferralpop, setIsReferralpop] = useState(false)
  const [showTokenWarning, setShowTokenWarning] = useState(() => !wasDismissedToday('tokens'))
  const [showAssignmentWarning, setShowAssignmentWarning] = useState(() => !wasDismissedToday('assignments'))
  // TODO: not in original code - needs an endpoint returning pending assignments that award tokens
  const [pendingAssignments] = useState({ count: 0, tokens: 0 })

  // details / reschedule modal
  const [selected, setSelected] = useState(null)
  const [view, setView] = useState('details') // 'details' | 'reschedule'
  const [form, setForm] = useState({ date: '', time: '', letTeacherChoose: false, reason: '' })
  const [submitting, setSubmitting] = useState(false)
  const [formError, setFormError] = useState('')
  const [formSuccess, setFormSuccess] = useState('')

  const studentReferralCode = student?.share_token

  /* ---------- original join-class logic (unchanged) ---------- */
  const handleToJoinClass = (les, Lessonid, time, title) => {
    if (les.group_class) {
      const group = les.group_students
      const student = group.filter((std) => std.user.id === studentId)
      if (student.length > 0) {
        student.map((item) => {
          const studentUserId = item.user.id
          const id = `${les.group_class.group_name}-${Lessonid}`
          navigate(`/class/${id}`, { state: { id, typeOfClass: 'group', classType: 'NormalClass', time, title, studentUserId } })
        })
      }
    } else {
      const studentUserId = les.student.user.id
      const id = Lessonid
      const navID = `${les.student.id}${id}`
      navigate(`/class/${navID}`, { state: { id, typeOfClass: 'oneOnone', classType: 'NormalClass', time, title, studentUserId } })
    }
  }

  const joinFromCard = (c) =>
    handleToJoinClass(c.raw, c.raw.lesson.lessonId, c.raw.date_time, c.raw.lesson.title)

  /* ---------- data: lessons (one-on-one + group, fetched together) ---------- */
  useEffect(() => {
    if (!studentId) return
    let cancelled = false
    setLoading(true)
    setLoadError(false)

    // returns null when the request fails so we can tell "no lessons" from "could not load"
    const safeGet = (url) =>
      axios
        .get(url)
        .then((res) => (Array.isArray(res.data) ? res.data : []))
        .catch((error) => {
          console.log(error)
          return null
        })

    Promise.all([
      safeGet(`${API}/getstudentLessons/${studentId}`),
      safeGet(`${API}/studentGroupLesson/${studentId}`),
    ]).then(([oneOnOne, group]) => {
      if (cancelled) return
      if (oneOnOne === null && group === null) {
        setLoadError(true)
      } else {
        setLessons([...(oneOnOne || []), ...(group || [])])
      }
      setLoading(false)
    })
    return () => {
      cancelled = true
    }
  }, [studentId, reloadKey])

  /* ---------- data: badge count (list itself moves to My Profile) ---------- */
  useEffect(() => {
    if (!student?.id) return
    // NOTE: kept exactly as the original (no slash after API). Verify this URL.
    axios
      .get(`${API}getbadge/${student.id}`)
      .then((res) => setBadgeCount(Array.isArray(res.data) ? res.data.length : 0))
      .catch((error) => console.log(error))
  }, [student?.id])

  /* ---------- original fee gate ---------- */
  useEffect(() => {
    if (student) {
      if (student.tokens === -2 || student.fees === false) {
        navigate(FEE_ROUTE)
      }
    }
  }, [student])

  /* ---------- referral popup: first visit of each day ---------- */
  const hasStudent = !!student
  useEffect(() => {
    if (!hasStudent) return
    try {
      const today = localDateKey()
      if (localStorage.getItem(REFERRAL_SHOWN_KEY) !== today) {
        localStorage.setItem(REFERRAL_SHOWN_KEY, today)
        setIsReferralpop(true)
      }
    } catch (e) {
      /* storage unavailable: skip popup */
    }
  }, [hasStudent])

  /* ---------- keep status (live / missed) and countdowns fresh ---------- */
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60000)
    return () => clearInterval(t)
  }, [])

  /* ---------- close modal with Escape ---------- */
  useEffect(() => {
    if (!selected) return
    const onKey = (e) => e.key === 'Escape' && closeModal()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [selected])

  /* ---------- today's classes ---------- */
  const todayAll = useMemo(() => {
    const todayStr = now.toDateString()
    return lessons
      .filter((l) => new Date(l.date_time).toDateString() === todayStr)
      .map((l) => buildClass(l, now))
      .sort((a, b) => a.start - b.start)
  }, [lessons, now])

  const visible = useMemo(() => pickVisible(todayAll), [todayAll])

  // highlighted card: the live class, else the next one starting within the window
  const featured = useMemo(
    () =>
      visible.find(
        (c) => c.status === 'live' || (c.status === 'upcoming' && c.minsToStart <= FEATURE_WINDOW_MIN)
      ) || null,
    [visible]
  )
  const rest = useMemo(() => visible.filter((c) => c !== featured), [visible, featured])
  const hiddenCount = todayAll.length - visible.length

  // next not-completed class from any day (used by the empty state)
  const nextClass = useMemo(() => {
    const future = lessons
      .filter((l) => l.is_completed === false && new Date(l.date_time) > now)
      .map((l) => buildClass(l, now))
      .sort((a, b) => a.start - b.start)
    return future[0] || null
  }, [lessons, now])

  /* ---------- modal actions ---------- */
  const openDetails = (c, startView = 'details') => {
    setSelected(c)
    setView(startView)
    setForm({ date: '', time: '', letTeacherChoose: false, reason: '' })
    setFormError('')
    setFormSuccess('')
  }
  const closeModal = () => setSelected(null)

  const submitReschedule = async (e) => {
    e.preventDefault()
    setFormError('')
    if (!form.reason.trim()) {
      setFormError('Please tell us briefly why you need to reschedule.')
      return
    }
    if (form.time && !form.date) {
      setFormError('Pick a date to go with the time, or tick "Let the teacher choose the time".')
      return
    }
    setSubmitting(true)
    try {
      // TODO: endpoint and payload are not in the original code - confirm with backend
      const res = await axios.post(`${API}/rescheduleRequest/`, {
        scheduled_lesson_id: selected.raw.id,
        lesson_id: selected.raw.lesson?.lessonId,
        is_group: selected.isGroup,
        requested_date: form.date || null,
        requested_time: form.letTeacherChoose ? null : form.time || null,
        let_teacher_choose: form.letTeacherChoose,
        reason: form.reason.trim(),
      })
      setFormSuccess(res?.data?.message || 'Reschedule request sent. Your teacher will get back to you.')
    } catch (error) {
      const data = error?.response?.data
      const code = data?.code || data?.error || data?.detail
      setFormError(
        RESCHEDULE_ERRORS[code] || data?.message || 'We could not send your request. Please try again.'
      )
    } finally {
      setSubmitting(false)
    }
  }

  /* ---------- derived display values ---------- */
  const firstName = student?.user?.first_name || user?.first_name || ''
  const hour = now.getHours()
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'
  const todayLabel = fmtLongDate(now)
  const tokens = student?.tokens
  const lowTokens = typeof tokens === 'number' && tokens >= 0 && tokens <= LOW_TOKEN_THRESHOLD
  const showAssignments = pendingAssignments.count > 0

  const teacherName = selected ? getTeacherName(selected.raw) : null
  // TODO: backend does not send description / prerequisites yet
  const description = selected?.raw.lesson?.description
  const prerequisites = selected?.raw.lesson?.prerequisites

  const canJoin = (c) => c.status === 'live' || c.status === 'upcoming'
  const canReschedule = (c) => c.status === 'missed' // not completed and ended

  const whenLabel = (c) => {
    if (c.status === 'live') return c.minsLeft > 0 ? `Live now - ${fmtDuration(c.minsLeft)} left` : 'Live now'
    return `Starts in ${fmtDuration(c.minsToStart)}`
  }

  const dismissTokens = () => {
    rememberDismiss('tokens')
    setShowTokenWarning(false)
  }
  const dismissAssignments = () => {
    rememberDismiss('assignments')
    setShowAssignmentWarning(false)
  }

  /* ---------- one class card (used for the featured card and the grid) ---------- */
  const renderCard = (c, isFeatured = false) => {
    const { Icon } = c.subject
    return (
      <article
        className={`sd-class-card sd-card-${c.subject.tone} ${isFeatured ? 'sd-featured' : ''}`}
        key={c.key}
      >
        <div className="sd-class-body">
          <div className="sd-class-top">
            <span className={`sd-pill ${c.subject.tone}`}><Icon size={14} />{c.subject.label}</span>
            <span className={`sd-status ${c.status}`}>{STATUS_LABEL[c.status]}</span>
          </div>
          {isFeatured && <div className="sd-when">{whenLabel(c)}</div>}
          <h3 className="sd-class-title">{c.raw.lesson?.title}</h3>
          <div className="sd-class-topic">
            {c.isGroup ? c.raw.group_class?.group_name || 'Group class' : 'One-on-one class'}
          </div>
          <div className="sd-class-time">
            <Clock3 size={16} />{fmtTime(c.start)} - {fmtTime(c.end)}
          </div>
        </div>
        <div className="sd-class-actions">
          {canJoin(c) && (
            <button className="sd-btn sd-btn-primary" onClick={() => joinFromCard(c)}>
              Join class <ChevronRight size={16} />
            </button>
          )}
          {canReschedule(c) && (
            <button className="sd-btn sd-btn-primary" onClick={() => openDetails(c, 'reschedule')}>
              Request reschedule
            </button>
          )}
          <button className="sd-btn sd-btn-secondary" onClick={() => openDetails(c)}>
            View details
          </button>
        </div>
      </article>
    )
  }

  return (
    <div className="sd-root">
      {/* referral popup: first time each day */}
      {isreferralpop && (
        <ReferralPopup refCode={studentReferralCode} onClose={() => setIsReferralpop(false)} />
      )}

      <div className="sd-wrap">
        {/* ---------------- welcome + stats ---------------- */}
        <section className="sd-welcome">
          <div className="sd-welcome-copy">
            <p className="sd-eyebrow">{todayLabel}</p>
            <h1>
              {greeting}
              {firstName ? `, ${firstName}!` : '!'}
            </h1>
            <p>Ready to learn something new today?</p>
          </div>
          {student && (
            <div className="sd-stats">
              <div className="sd-stat">
                <div className="sd-stat-icon yellow"><Award size={18} /></div>
                <div><strong>{student.Marks ?? 0}</strong><span>Points</span></div>
              </div>
              <div className="sd-stat">
                <div className="sd-stat-icon purple"><GraduationCap size={18} /></div>
                <div><strong>{badgeCount}</strong><span>Badges</span></div>
              </div>
              <div className="sd-stat">
                <div className="sd-stat-icon teal"><WalletCards size={18} /></div>
                <div>
                  <strong>
                    {student.tokens ?? 0}
                    {lowTokens && <em className="sd-stat-flag">Low</em>}
                  </strong>
                  <span>Tokens left</span>
                </div>
              </div>
            </div>
          )}
        </section>

        {/* ---------------- banners: tokens first, then assignments ---------------- */}
        {lowTokens && showTokenWarning && (
          <div className="sd-banner sd-banner-warning" role="alert">
            <div className="sd-banner-icon"><AlertTriangle size={18} /></div>
            <div className="sd-banner-copy">
              <strong>Your class tokens are running low</strong>
              <p>
                {tokens} {tokens === 1 ? 'token' : 'tokens'} left. Top up to keep your classes scheduled.
              </p>
            </div>
            <button className="sd-banner-action" onClick={() => navigate(FEE_ROUTE)}>Top up tokens</button>
            <button className="sd-banner-close" onClick={dismissTokens} aria-label="Dismiss warning">
              <X size={18} />
            </button>
          </div>
        )}

        {showAssignments && showAssignmentWarning && (
          <div className="sd-banner sd-banner-info" role="status">
            <div className="sd-banner-icon"><ClipboardList size={18} /></div>
            <div className="sd-banner-copy">
              <strong>
                {pendingAssignments.count} {pendingAssignments.count === 1 ? 'assignment' : 'assignments'} waiting
              </strong>
              <p>
                {pendingAssignments.tokens > 0
                  ? `Complete them to earn ${pendingAssignments.tokens} tokens.`
                  : 'Complete your assignments to earn tokens.'}
              </p>
            </div>
            <button className="sd-banner-action" onClick={() => navigate(ASSIGNMENTS_ROUTE)}>View assignments</button>
            <button className="sd-banner-close" onClick={dismissAssignments} aria-label="Dismiss notice">
              <X size={18} />
            </button>
          </div>
        )}

        {/* ---------------- today's classes ---------------- */}
        <section className="sd-section" aria-busy={loading}>
          <div className="sd-section-heading">
            <h2>Today&apos;s classes</h2>
            <span>
              {loading
                ? 'Loading your classes'
                : loadError
                ? 'Could not load classes'
                : `${now.toLocaleDateString('en-US', { weekday: 'long' })} - ${todayAll.length} ${
                    todayAll.length === 1 ? 'class' : 'classes'
                  } scheduled${hiddenCount > 0 ? `, showing ${visible.length}` : ''}`}
            </span>
          </div>

          {loading && (
            <div className="sd-class-grid" aria-hidden="true">
              {[0, 1, 2].map((i) => (
                <div className="sd-class-card sd-skeleton" key={i}>
                  <span className="sd-sk sd-sk-pill" />
                  <span className="sd-sk sd-sk-title" />
                  <span className="sd-sk sd-sk-line" />
                  <span className="sd-sk sd-sk-btn" />
                </div>
              ))}
            </div>
          )}

          {!loading && loadError && (
            <div className="sd-empty" role="alert">
              <strong>We could not load your classes</strong>
              <p>Check your connection and try again.</p>
              <button className="sd-btn sd-btn-secondary sd-btn-inline" onClick={() => setReloadKey((k) => k + 1)}>
                Try again
              </button>
            </div>
          )}

          {!loading && !loadError && visible.length > 0 && (
            <>
              {featured && renderCard(featured, true)}
              {rest.length > 0 && (
                <div className={`sd-class-grid ${featured ? 'sd-class-grid-rest' : ''}`}>
                  {rest.map((c) => renderCard(c))}
                </div>
              )}
            </>
          )}

          {!loading && !loadError && visible.length === 0 && (
            <div className="sd-empty">
              <strong>You do not have a class today</strong>
              <p>
                {nextClass
                  ? `Your next class is ${nextClass.raw.lesson?.title}, ${dayLabel(nextClass.start, now)} at ${fmtTime(nextClass.start)}.`
                  : 'Nothing is scheduled yet. Check your calendar for upcoming classes.'}
              </p>
            </div>
          )}

          <button className="sd-calendar-button" onClick={() => navigate(CALENDAR_ROUTE)}>
            <CalendarDays size={18} />
            {hiddenCount > 0 ? `See all ${todayAll.length} classes in calendar` : 'Go to My Calendar'}
            <ChevronRight size={16} />
          </button>
        </section>

        {/*
          TODO: "Needs your attention" and "Continue learning" are commented out for now.
          Bring them back from the design code when their data exists.

          TODO: the "Have you attempted today's questions?" banner (handleQuiz ->
          '/student/dashboard/Questions') is not in the new design. Decide where it goes.
        */}
      </div>

      {/* ---------------- details / reschedule modal ---------------- */}
      {selected && (
        <div className="sd-modal-overlay" onClick={closeModal}>
          <div
            className="sd-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="sd-modal-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sd-modal-head">
              <div className="sd-class-top">
                <span className={`sd-pill ${selected.subject.tone}`}>
                  <selected.subject.Icon size={14} />{selected.subject.label}
                </span>
                <span className={`sd-status ${selected.status}`}>{STATUS_LABEL[selected.status]}</span>
              </div>
              <button className="sd-modal-close" onClick={closeModal} aria-label="Close"><X size={20} /></button>
            </div>

            <h3 id="sd-modal-title" className="sd-modal-title">{selected.raw.lesson?.title}</h3>

            {view === 'details' && (
              <>
                {canReschedule(selected) && (
                  <p className="sd-note">
                    This class has ended without being completed. You can ask your teacher to reschedule it.
                  </p>
                )}

                <ul className="sd-meta">
                  <li>
                    <CalendarDays size={16} />
                    <span>{fmtLongDate(selected.start)}</span>
                  </li>
                  <li>
                    <Clock3 size={16} />
                    <span>{fmtTime(selected.start)} - {fmtTime(selected.end)}</span>
                  </li>
                  <li>
                    <UserRound size={16} />
                    {/* TODO: teacher name needs to come from the backend */}
                    <span>{teacherName || 'Teacher to be confirmed'}</span>
                  </li>
                </ul>

                <div className="sd-block">
                  <h4>What to expect</h4>
                  {/* TODO: description comes from the backend once added */}
                  <p>{description || 'Details for this class will be added soon.'}</p>
                </div>

                <div className="sd-block">
                  <h4>Before you join</h4>
                  {/* TODO: prerequisites come from the backend once added */}
                  {Array.isArray(prerequisites) && prerequisites.length > 0 ? (
                    <ul className="sd-list">
                      {prerequisites.map((p, i) => <li key={i}>{p}</li>)}
                    </ul>
                  ) : (
                    <p>{prerequisites || 'No prerequisites for this class.'}</p>
                  )}
                </div>

                {!selected.completed && (
                  <div className="sd-modal-actions">
                    {canJoin(selected) && (
                      <button
                        className="sd-btn sd-btn-primary"
                        onClick={() => { closeModal(); joinFromCard(selected) }}
                      >
                        Join class <ChevronRight size={16} />
                      </button>
                    )}
                    <button
                      className={`sd-btn ${canJoin(selected) ? 'sd-btn-secondary' : 'sd-btn-primary'}`}
                      onClick={() => setView('reschedule')}
                    >
                      Request reschedule
                    </button>
                  </div>
                )}
              </>
            )}

            {view === 'reschedule' && (
              formSuccess ? (
                <div className="sd-success">
                  <p>{formSuccess}</p>
                  <button className="sd-btn sd-btn-primary" onClick={closeModal}>Done</button>
                </div>
              ) : (
                <form className="sd-form" onSubmit={submitReschedule} noValidate>
                  <p className="sd-form-intro">
                    {fmtLongDate(selected.start)}, {fmtTime(selected.start)} - {fmtTime(selected.end)}
                  </p>

                  <div className="sd-field-row">
                    <label className="sd-field">
                      <span>New date (optional)</span>
                      <input
                        type="date"
                        min={localDateKey()}
                        value={form.date}
                        onChange={(e) => setForm({ ...form, date: e.target.value })}
                      />
                    </label>
                    <label className="sd-field">
                      <span>New time (optional)</span>
                      <input
                        type="time"
                        value={form.letTeacherChoose ? '' : form.time}
                        disabled={form.letTeacherChoose}
                        onChange={(e) => setForm({ ...form, time: e.target.value })}
                      />
                    </label>
                  </div>

                  <label className="sd-check">
                    <input
                      type="checkbox"
                      checked={form.letTeacherChoose}
                      onChange={(e) => setForm({ ...form, letTeacherChoose: e.target.checked, time: '' })}
                    />
                    <span>Let the teacher choose the time</span>
                  </label>

                  <label className="sd-field">
                    <span>Reason (required)</span>
                    <textarea
                      rows={3}
                      placeholder="Briefly tell us why this class needs to move"
                      value={form.reason}
                      onChange={(e) => setForm({ ...form, reason: e.target.value })}
                    />
                  </label>

                  {formError && <div className="sd-form-error" role="alert">{formError}</div>}

                  <div className="sd-modal-actions">
                    <button type="submit" className="sd-btn sd-btn-primary" disabled={submitting}>
                      {submitting ? 'Sending...' : 'Send request'}
                    </button>
                    <button type="button" className="sd-btn sd-btn-secondary" onClick={() => { setView('details'); setFormError('') }}>
                      Back
                    </button>
                  </div>
                </form>
              )
            )}
          </div>
        </div>
      )}
    </div>
  )
}