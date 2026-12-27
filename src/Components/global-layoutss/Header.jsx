import React, { useState, useContext } from 'react'
import { Menu, X, LogOut } from 'lucide-react'
import pic from '@/assets/codingscholarlogo00v2.png'
import { context } from '../../App'
import { useNavigate, useLocation } from 'react-router-dom'
import Sidebar from '../sideBar'
import { useAuth } from '@/context/AuthContext'

// Turns "Amani" + "Kamau" into "AK". Exported so the dashboard drawer can reuse it.
export function getInitials(fname, sname) {
  fname = fname?.trim()
  sname = sname?.trim()

  if (fname && sname) return (fname[0] + sname[0]).toUpperCase()
  if (fname) return fname.slice(0, 2).toUpperCase()
  if (sname) return sname.slice(0, 2).toUpperCase()
  return ''
}

/**
 * Header has two modes:
 *  1. Dashboard mode  -> when a page passes `onMenuClick` (StudentDashboard does).
 *     Renders ONE responsive header with a hamburger button on phones/tablets.
 *  2. Public mode     -> no props. Renders the original public-site header
 *     (desktop + small-device versions), unchanged in behaviour.
 */
export default function Header({ onMenuClick, menuOpen = false }) {
  const [toggleSideBar, setToggleSideBar] = useState(false)
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const { teacher, student, proPic } = useContext(context)
  const { logout } = useAuth()

  const firstname = teacher ? teacher.user?.first_name : student?.user?.first_name
  const lastname = teacher ? teacher.user?.last_name : student?.user?.last_name
  const nameInitials = getInitials(firstname, lastname)

  // The class is now simply derived from the open/closed state
  // (before, two effects flipped it back and forth).
  const toggleSideBarClass = toggleSideBar ? 'sideBarWrapperOpenner' : 'sideBarWrapper'

  const handleHome = () => navigate('/')
  const handleToggleSideBar = () => setToggleSideBar((open) => !open)

  const handleLogout = async () => {
    await logout()
    localStorage.removeItem('refpopup_open')
    navigate('/')
  }

  /* ---------------- Dashboard mode ---------------- */
  if (onMenuClick) {
    return (
      <header className='ds-header'>
        <div className='ds-header-left'>
          <button
            type='button'
            id='ds-menu-btn'
            className='ds-menu-btn'
            onClick={onMenuClick}
            aria-label={menuOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={menuOpen}
            aria-controls='ds-drawer'
          >
            {menuOpen ? <X size={24} aria-hidden='true' /> : <Menu size={24} aria-hidden='true' />}
          </button>

          <button type='button' className='ds-brand' onClick={handleHome} aria-label='CodingScholar home'>
            <img loading='lazy' src={pic} alt='' className='ds-logo' />
            <span className='ds-wordmark'>
              <span className='ds-wordmark-name'>
                Coding<span>Scholar</span>
              </span>
              <span className='ds-wordmark-rule' />
            </span>
          </button>
        </div>

        <div className='ds-header-right'>
          <div className='ds-avatar' aria-hidden='true'>
            {proPic ? (
              <img src={`https://res.cloudinary.com/dbxsncq5r/${proPic}`} alt='' />
            ) : (
              nameInitials || 'U'
            )}
          </div>

          {/* Visible on laptops only. On phones, Logout lives inside the drawer. */}
          <button type='button' className='ds-logout' onClick={handleLogout}>
            <LogOut size={18} aria-hidden='true' />
            <span>Logout</span>
          </button>
        </div>
      </header>
    )
  }

  /* ---------------- Public mode (original markup) ---------------- */
  return (
    <div className='headerWrapper'>
      {/* Desktop Header */}
      <div className='headerContainer'>
        <div onClick={handleHome} className='flex items-center cursor-pointer hover:opacity-80 transition-opacity'>
          <div className='w-16 h-16 flex items-center justify-center'>
            <img loading='lazy' src={pic} className='object-contain h-22 w-22 scale-120' />
          </div>
          <div className='flex flex-col'>
            <span className='text-[var(--primary)] font-bold text-xl tracking-wide leading-tight'>
              Coding<span className='text-[var(--primarysec)]'>Scholar</span>
            </span>
            <div className='flex items-center gap-1 mt-0.5'>
              <div className='h-[2px] w-16 bg-[var(--accentsec)]' />
              <div className='w-1.5 h-1.5 rounded-full bg-[var(--accentsec)]' />
              <div className='h-[2px] w-16 bg-[var(--accentsec)]' />
            </div>
          </div>
        </div>

        <div className='flex items-center gap-4'>
          <div className='dpholder'>
            {proPic ? (
              <img src={`https://res.cloudinary.com/dbxsncq5r/${proPic}`} alt='profile' className='w-full h-full object-cover' />
            ) : (
              <div className='w-full h-full bg-[var(--primarysec)] flex items-center justify-center text-white font-bold text-sm'>
                {nameInitials}
              </div>
            )}
          </div>

          {pathname !== '/' && (
            <div
              onClick={handleLogout}
              className='flex items-center gap-2 cursor-pointer text-[var(--headingsec)] hover:text-red-500 transition-colors'
            >
              <i className='fa fa-sign-out text-lg' aria-hidden='true' />
              <span className='text-sm font-medium'>Logout</span>
            </div>
          )}
        </div>
      </div>

      {/* Mobile Header */}
      <div className='HeaderForSmallDevices'>
        <div onClick={handleHome} className='flex items-center cursor-pointer'>
          <div className='w-12 h-12 flex items-center justify-center'>
            <img loading='lazy' src={pic} className='object-contain h-16 w-16 scale-120' />
          </div>
          <div className='flex flex-col'>
            <span className='text-[var(--primary)] font-bold text-base tracking-wide leading-tight'>
              Coding<span className='text-[var(--primarysec)]'>Scholar</span>
            </span>
            <div className='flex items-center gap-1 mt-0.5'>
              <div className='h-[1.5px] w-10 bg-[var(--accentsec)]' />
              <div className='w-1 h-1 rounded-full bg-[var(--accentsec)]' />
              <div className='h-[1.5px] w-11 bg-[var(--accentsec)]' />
            </div>
          </div>
        </div>

        <div className='flex items-center gap-3'>
          <div className='relative cursor-pointer'>
            <i className='fa fa-bell text-[var(--headingsec)] text-lg' aria-hidden='true' />
            <span className='absolute -top-1 -right-1 w-3.5 h-3.5 bg-red-500 text-white text-[9px] font-bold rounded-full flex items-center justify-center'>
              3
            </span>
          </div>

          <div className='w-8 h-8 rounded-full overflow-hidden cursor-pointer ring-2 ring-[var(--accentsec)]'>
            <div className='w-full h-full bg-[var(--primarysec)] flex items-center justify-center text-white font-bold text-xs'>
              U
            </div>
          </div>

          {pathname !== '/' && (
            <div
              onClick={handleLogout}
              className='flex items-center gap-1.5 cursor-pointer text-[var(--headingsec)] hover:text-red-500 transition-colors'
            >
              <i className='fa fa-sign-out text-lg' aria-hidden='true' />
              <span className='text-xs font-medium'>Logout</span>
            </div>
          )}

          <div className='cursor-pointer text-[var(--headingsec)]'>
            {toggleSideBar ? (
              <i onClick={handleToggleSideBar} className='fa fa-times text-xl' aria-hidden='true' />
            ) : (
              <i onClick={handleToggleSideBar} className='fa fa-bars text-xl' aria-hidden='true' />
            )}
          </div>
        </div>

        <Sidebar toggleSideBarClass={toggleSideBarClass} />
      </div>
    </div>
  )
}