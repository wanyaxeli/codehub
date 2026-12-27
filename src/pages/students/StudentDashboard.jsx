import React, { useState, useEffect, useContext, useRef, useCallback } from 'react'
import { context } from '../../App'
import Header, { getInitials } from '../../Components/global-layoutss/Header'
import { Outlet, useNavigate, useLocation } from 'react-router-dom'
import axios from 'axios'
import { LayoutDashboard, BookOpen, FolderKanban, ListChecks, Gift, LogOut } from 'lucide-react'
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion'
import { useAuth } from '@/context/AuthContext'
import { API } from '@/lib/api'

// Paths that should highlight each menu item (kept from your original logic).
const dashboardLinks = [
  '/student/dashboard',
  '/student/dashboard/Details',
  '/student/dashboard/Questions',
  '/student/dashboard/Questions/attempted-questions',
  '/student/dashboard/Questions/questionPage',
  '/student/dashboard/Today%20Questions',
  '/student/dashboard/display-questions',
]
const quizLinks = [
  '/student/dashboard/My%20quizzes',
  '/student/dashboard/My%20quizzes/Attemptedquizzes',
  '/student/dashboard/My%20quizzes/quizzes',
  '/student/dashboard/My%20%20quizzes',
  '/student/dashboard/Quiz',
]
const lessonLinks = [
  '/student/dashboard/My%20lessons',
  '/student/dashboard/My%20%20lessons',
  '/student/dashboard/StudentNotes/',
]

export default function StudentDashboard() {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const { user, logout } = useAuth()
  const { setStudent, student, proPic } = useContext(context)
  const user_id = user?.id

  const [menuOpen, setMenuOpen] = useState(false) // is the phone drawer open?
  const drawerRef = useRef(null)
  const reduceMotion = useReducedMotion() // respects "reduce motion" device setting

  const closeMenu = useCallback(() => setMenuOpen(false), [])
  const toggleMenu = useCallback(() => setMenuOpen((open) => !open), [])

  // ---- One list drives BOTH the laptop sidebar and the phone drawer ----
  const navItems = [
    { label: 'dashboard', icon: LayoutDashboard, to: 'Details', active: dashboardLinks.includes(pathname) },
    { label: 'my lessons', icon: BookOpen, to: 'My lessons', active: lessonLinks.includes(pathname) },
    { label: 'my classwork projects', icon: FolderKanban, to: 'My projects', active: pathname === '/student/dashboard/My%20projects' },
    { label: 'my quizzes', icon: ListChecks, to: 'My quizzes', active: quizLinks.includes(pathname) },
    { label: 'refer and earn', icon: Gift, to: 'Referrals', active: pathname === '/student/dashboard/Referrals' },
  ]

  const firstname = student?.user?.first_name
  const lastname = student?.user?.last_name
  const fullName = [firstname, lastname].filter(Boolean).join(' ')

  const handleLogout = async () => {
    await logout()
    localStorage.removeItem('refpopup_open')
    navigate('/')
  }

  // Load the student record (same request as before, with safer dependencies).
  useEffect(() => {
    if (!user_id) return
    axios
      .get(`${API}/getstudent/${user_id}`)
      .then((res) => setStudent(res.data))
      .catch((error) => console.log(error))
  }, [user_id])

  // Close the drawer whenever the page changes.
  useEffect(() => {
    setMenuOpen(false)
  }, [pathname])

  // While the drawer is open: Escape closes it, the page behind can't scroll,
  // and keyboard focus moves into the drawer.
  useEffect(() => {
    if (!menuOpen) return
    const onKey = (e) => {
      if (e.key === 'Escape') setMenuOpen(false)
    }
    document.addEventListener('keydown', onKey)
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    drawerRef.current?.focus()
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = previousOverflow
    }
  }, [menuOpen])

  // If the screen grows to laptop size (e.g. rotating a tablet), close the drawer.
  useEffect(() => {
    const query = window.matchMedia('(min-width: 1024px)')
    const onChange = (e) => {
      if (e.matches) setMenuOpen(false)
    }
    query.addEventListener('change', onChange)
    return () => query.removeEventListener('change', onChange)
  }, [])

  const renderNav = () => (
    <ul className='ds-nav'>
      {navItems.map(({ label, icon: Icon, active, to }) => (
        <li key={label}>
          <button
            type='button'
            className={`ds-nav-item${active ? ' active' : ''}`}
            aria-current={active ? 'page' : undefined}
            onClick={() => {
              navigate(to)
              setMenuOpen(false)
            }}
          >
            <Icon size={18} strokeWidth={2} aria-hidden='true' />
            <span>{label}</span>
          </button>
        </li>
      ))}
    </ul>
  )

  return (
    <div className='StudentDashboardWrapper'>
      <Header menuOpen={menuOpen} onMenuClick={toggleMenu} />

      <div className='ds-body'>
        {/* Laptop sidebar (hidden below 1024px by CSS) */}
        <aside className='ds-sidebar' aria-label='Dashboard navigation'>
          <nav>{renderNav()}</nav>
        </aside>

        <main className='ds-main'>
          <div className='mainInnerWrapper'>
            <Outlet />
          </div>
        </main>
      </div>

      {/* Phone / tablet drawer */}
      <AnimatePresence>
        {menuOpen && (
          <motion.div
            key='scrim'
            className='ds-scrim'
            onClick={closeMenu}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reduceMotion ? 0 : 0.2 }}
          />
        )}
        {menuOpen && (
          <motion.aside
            key='drawer'
            id='ds-drawer'
            ref={drawerRef}
            className='ds-drawer'
            role='dialog'
            aria-modal='true'
            aria-label='Dashboard menu'
            tabIndex={-1}
            initial={{ x: '-100%' }}
            animate={{ x: 0 }}
            exit={{ x: '-100%' }}
            transition={reduceMotion ? { duration: 0 } : { type: 'tween', duration: 0.25, ease: 'easeOut' }}
          >
            <div className='ds-drawer-profile'>
              <div className='ds-avatar' aria-hidden='true'>
                {proPic ? (
                  <img src={`https://res.cloudinary.com/dbxsncq5r/${proPic}`} alt='' />
                ) : (
                  getInitials(firstname, lastname) || 'U'
                )}
              </div>
              <div>
                <p className='ds-drawer-name'>{fullName || 'Student'}</p>
                <p className='ds-drawer-role'>Student</p>
              </div>
            </div>

            <nav>{renderNav()}</nav>

            <div className='ds-drawer-footer'>
              <button type='button' className='ds-nav-item ds-nav-item--logout' onClick={handleLogout}>
                <LogOut size={18} strokeWidth={2} aria-hidden='true' />
                <span>logout</span>
              </button>
            </div>
          </motion.aside>
        )}
      </AnimatePresence>
    </div>
  )
}