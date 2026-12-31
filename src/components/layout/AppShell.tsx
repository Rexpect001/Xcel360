'use client'

/**
 * AppShell - the single unified shell for BOTH the user dashboard and the
 * admin panel. One sidebar (grouped, collapsible sections with PRO badges),
 * one mobile top bar, one set of interaction patterns. Parents pass
 * serializable nav descriptors (icon keys, not components) so server layouts
 * can use it too.
 */
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { signOut } from 'next-auth/react'
import {
  LayoutDashboard, Bookmark, FileText, Calendar, Bell, UserCircle,
  GraduationCap, BookOpen, Users2, CalendarDays, BookMarked, Briefcase,
  Award, UserCheck, Users, BarChart3, Activity, FolderOpen, Settings,
  ContactRound, Mail, BadgeCheck, LogOut, X, ArrowLeft, ShieldCheck,
  SquareKanban, PenLine, LibraryBig, Headset, Sparkles, ChevronDown, Search, Coins, MessageCircle, Rocket, MoreHorizontal, Home, Megaphone, Gift,
  type LucideIcon,
} from 'lucide-react'
import Logo from '@/components/brand/Logo'
import { cn } from '@/lib/utils'

// Icon registry - parents reference icons by these string keys so props stay
// serializable across the server/client boundary.
const ICONS = {
  dashboard: LayoutDashboard,
  bookmark: Bookmark,
  fileText: FileText,
  calendar: Calendar,
  bell: Bell,
  user: UserCircle,
  graduationCap: GraduationCap,
  bookOpen: BookOpen,
  users2: Users2,
  calendarDays: CalendarDays,
  bookMarked: BookMarked,
  briefcase: Briefcase,
  award: Award,
  userCheck: UserCheck,
  users: Users,
  barChart: BarChart3,
  activity: Activity,
  folder: FolderOpen,
  settings: Settings,
  contacts: ContactRound,
  mail: Mail,
  badgeCheck: BadgeCheck,
  kanban: SquareKanban,
  pen: PenLine,
  library: LibraryBig,
  headset: Headset,
  sparkles: Sparkles,
  coins: Coins,
  search: Search,
  message: MessageCircle,
  rocket: Rocket,
  home: Home,
  megaphone: Megaphone,
  gift: Gift,
} as const

export type IconKey = keyof typeof ICONS

export interface NavChild {
  href: string
  label: string
  /** Match this path only, not its sub-pages (e.g. Overview at /dashboard). */
  exact?: boolean
}

export interface NavItem {
  href: string
  label: string
  icon: IconKey
  exact?: boolean
  badge?: 'PRO' | 'NEW'
  /** Unread count shown as a pill (e.g. notifications). Hidden when 0. */
  count?: number
  /** Short text at the end of the row (e.g. the credit balance). */
  value?: string
  /** Sub-pages rendered as a collapsible tree under this item. */
  children?: NavChild[]
}

export interface NavGroup {
  title: string
  items: NavItem[]
  /** Kept at the foot of the menu, always in view. */
  pinned?: boolean
}

interface AppShellProps {
  /** Shown under the logo, e.g. "Admin". Omit for the plain dashboard. */
  brandTag?: string
  /** Nav sections rendered in order. */
  navGroups: NavGroup[]
  /** User card at the bottom of the sidebar. */
  user: {
    name: string
    email: string
    image?: string | null
    badgeLabel?: string
    badgeClass?: string
    admin?: boolean
  }
  /** Optional link rendered above the sign-out button (e.g. back to dashboard). */
  backLink?: { href: string; label: string }
  /** Main pages shown as buttons along the bottom on phones; "More" opens the full menu. */
  tabs: NavItem[]
  /** Bell with unread count in the mobile top bar. */
  bell?: { href: string; count?: number }
  /** Text link in the phone top bar (credits, or back to the student view). */
  topLink?: { href: string; label: string }
  /** Where the user's name at the foot of the menu goes. */
  profileHref?: string
  showSignOut?: boolean
  children: React.ReactNode
}

function matches(pathname: string, href: string, exact?: boolean) {
  const path = href.split('?')[0]
  return exact ? pathname === path : pathname === path || pathname.startsWith(path + '/')
}

function Badge({ kind }: { kind: 'PRO' | 'NEW' }) {
  return <span className={kind === 'PRO' ? 'pro-badge' : 'pro-badge !bg-accent-500'}>{kind}</span>
}

function CountPill({ count, label }: { count?: number; label: string }) {
  if (!count) return null
  return (
    <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-brand-600 text-white text-[11px] font-bold leading-5 text-center tabular-nums" aria-label={`${count} unread ${label.toLowerCase()}`}>
      {count > 99 ? '99+' : count}
    </span>
  )
}

function NavEntry({ item }: { item: NavItem }) {
  const pathname = usePathname()
  const Icon: LucideIcon = ICONS[item.icon]
  const childActive = item.children?.some((c) => matches(pathname, c.href, c.exact)) ?? false
  const selfActive = matches(pathname, item.href, item.exact ?? !!item.children)
  const [open, setOpen] = useState(childActive || selfActive)

  useEffect(() => { if (childActive) setOpen(true) }, [childActive])

  const rowCls = (active: boolean) =>
    cn(
      'relative flex items-center gap-3 px-3 py-2.5 md:py-2 rounded-lg text-[15px] font-medium transition-colors w-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-500',
      active
        ? "bg-brand-100 text-brand-800 font-bold before:content-[''] before:absolute before:-left-3 before:inset-y-2 before:w-1 before:rounded-r before:bg-brand-600"
        : 'text-ink-600 hover:bg-surface-50 hover:text-ink-900'
    )

  if (!item.children?.length) {
    return (
      <Link href={item.href} aria-current={selfActive ? 'page' : undefined} className={rowCls(selfActive)}>
        <Icon className={cn('h-[18px] w-[18px] shrink-0', selfActive ? 'text-brand-700' : 'text-ink-500')} />
        <span className="flex-1 truncate">{item.label}</span>
        <CountPill count={item.count} label={item.label} />
        {item.value && <span className="text-sm font-bold text-brand-700 tabular-nums">{item.value}</span>}
        {item.badge && <Badge kind={item.badge} />}
      </Link>
    )
  }

  return (
    <div>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className={rowCls(selfActive || childActive)}>
        <Icon className={cn('h-[18px] w-[18px] shrink-0', selfActive || childActive ? 'text-brand-700' : 'text-ink-500')} />
        <span className="flex-1 truncate text-left">{item.label}</span>
        <CountPill count={item.count} label={item.label} />
        {item.badge && <Badge kind={item.badge} />}
        <ChevronDown className={cn('h-4 w-4 transition-transform', selfActive || childActive ? 'text-brand-700' : 'text-ink-400', open && 'rotate-180')} />
      </button>
      {open && (
        <ul className="ml-[21px] mt-1 mb-1.5 border-l border-surface-300">
          {item.children.map((c) => {
            const active = matches(pathname, c.href, c.exact)
            return (
              <li key={c.href} className="relative">
                <span aria-hidden className="absolute left-0 top-1/2 w-3 border-t border-surface-300" />
                <Link
                  href={c.href}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'block ml-4 pl-2 pr-3 py-2 rounded-lg text-[13px] transition-colors',
                    active ? 'text-brand-700 font-semibold bg-brand-50' : 'text-ink-500 hover:text-ink-900 hover:bg-surface-50'
                  )}
                >
                  {c.label}
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

const tabCls = (active: boolean) =>
  cn(
    'flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded-lg text-xs',
    active ? 'bg-brand-100 font-bold text-brand-800' : 'text-ink-600',
  )

export default function AppShell({
  brandTag,
  navGroups,
  user,
  backLink,
  tabs,
  bell,
  topLink,
  profileHref,
  showSignOut = true,
  children,
}: AppShellProps) {
  const [mobileOpen, setMobileOpen] = useState(false)
  const pathname = usePathname()

  // Close the mobile drawer on navigation
  useEffect(() => { setMobileOpen(false) }, [pathname])

  // While the phone menu is open: no scrolling behind it, and Escape closes it
  useEffect(() => {
    if (!mobileOpen) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setMobileOpen(false) }
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', onKey)
    return () => { document.body.style.overflow = ''; window.removeEventListener('keydown', onKey) }
  }, [mobileOpen])

  const sidebar = (mobile = false) => (
    <div className="flex flex-col h-full bg-white">
      {/* Brand */}
      <div className="flex items-center gap-2 px-5 h-[68px] shrink-0">
        <Link href="/" aria-label="Xcel360 home">
          <Logo tag={brandTag} />
        </Link>
        {mobile && (
          <button
            onClick={() => setMobileOpen(false)}
            aria-label="Close menu"
            className="ml-auto p-1.5 rounded-lg text-ink-400 hover:bg-surface-100 hover:text-ink-700 transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        )}
      </div>

      {/* Nav groups */}
      <div className="flex-1 overflow-y-auto scrollbar-thin px-3 pb-4 pt-1">
        {navGroups.filter((g) => !g.pinned).map((group, gi) => (
          <div key={group.title || 'main'} className={cn(gi > 0 && 'mt-5 md:mt-4')}>
            {group.title && <p className="text-[13px] font-medium text-ink-400 px-3 mb-1">{group.title}</p>}
            <nav className="space-y-0.5" aria-label={group.title || 'Main'}>
              {group.items.map((item) => <NavEntry key={item.href + item.label} item={item} />)}
            </nav>
          </div>
        ))}

      </div>

      {/* User + footer actions */}
      <div className="px-3 pb-3 pt-2 shrink-0 border-t border-surface-200">
        {navGroups.filter((g) => g.pinned).map((group) => (
          <nav key={group.title} aria-label={group.title}>
            {group.items.map((item) => <NavEntry key={item.href} item={item} />)}
          </nav>
        ))}
        <div className="flex items-center gap-3 px-2.5 py-2">
          <div className="w-9 h-9 bg-brand-800 text-white rounded-full flex items-center justify-center font-bold text-sm shrink-0 overflow-hidden">
            {user.image ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={user.image} alt="" className="h-full w-full object-cover" />
            ) : (
              user.name?.charAt(0)?.toUpperCase() ?? 'U'
            )}
          </div>
          <div className="min-w-0 flex-1">
            {profileHref
              ? <Link href={profileHref} title="My profile" className="block truncate text-sm font-semibold text-ink-900 hover:underline">{user.name}</Link>
              : <div className="text-sm font-semibold text-ink-900 truncate">{user.name}</div>}
            {user.badgeLabel ? (
              <span className={cn('inline-flex items-center gap-1 text-[11px] font-semibold px-1.5 py-0.5 rounded mt-0.5', user.badgeClass ?? 'bg-surface-100 text-ink-600')}>
                {user.admin && <ShieldCheck className="h-3 w-3" />}
                {user.badgeLabel}
              </span>
            ) : (
              <div className="text-xs text-ink-400 truncate">{user.email}</div>
            )}
          </div>
          {showSignOut && (
            <button
              type="button"
              onClick={() => signOut({ callbackUrl: '/' })}
              aria-label="Sign out"
              title="Sign out"
              className="h-8 w-8 shrink-0 inline-flex items-center justify-center rounded-full text-ink-400 hover:bg-red-50 hover:text-red-600 transition-colors"
            >
              <LogOut className="h-4 w-4" />
            </button>
          )}
        </div>
        {backLink && (
          <Link
            href={backLink.href}
            className="flex items-center gap-3 px-3 py-2 rounded-xl text-sm text-ink-500 hover:bg-surface-50 hover:text-ink-900 transition-colors"
          >
            <ArrowLeft className="h-4 w-4" />
            {backLink.label}
          </Link>
        )}
      </div>
    </div>
  )

  return (
    <div className="min-h-screen bg-white flex">
      {/* Desktop sidebar */}
      <aside className="hidden md:flex flex-col w-[248px] fixed inset-y-0 left-0 z-30 border-r border-surface-200">
        {sidebar()}
      </aside>

      {/* Phone: the full menu slides up from the bottom */}
      {mobileOpen && (
        <div className="md:hidden fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label="Menu">
          <div className="absolute inset-0 bg-ink-950/50" onClick={() => setMobileOpen(false)} />
          <div className="absolute inset-x-0 bottom-0 h-[85vh] rounded-t-3xl overflow-hidden shadow-xl">
            {sidebar(true)}
          </div>
        </div>
      )}

      {/* Phone: main pages along the bottom */}
      <nav aria-label="Quick menu" className="md:hidden fixed inset-x-0 bottom-0 z-40 grid grid-flow-col auto-cols-fr bg-white border-t border-surface-200 px-1 pt-1.5 pb-[max(0.4rem,env(safe-area-inset-bottom))]">
        {tabs.map((t) => {
          const Icon = ICONS[t.icon]
          const active = matches(pathname, t.href, t.exact)
          return (
            <Link key={t.href} href={t.href} aria-current={active ? 'page' : undefined} className={tabCls(active)}>
              <Icon className="h-[21px] w-[21px]" /> {t.label}
            </Link>
          )
        })}
        <button type="button" onClick={() => setMobileOpen(true)} aria-expanded={mobileOpen} className={tabCls(false)}>
          <MoreHorizontal className="h-[21px] w-[21px]" /> More
        </button>
      </nav>

      {/* Main column */}
      <main className="md:ml-[248px] overflow-x-clip flex-1 flex flex-col min-h-screen min-w-0">
        {/* Mobile top bar */}
        <div className="md:hidden sticky top-0 z-20 bg-white/95 backdrop-blur border-b border-surface-200 px-4 h-14 flex items-center gap-3">
          <Logo tag={brandTag} size="h-5" />
          {topLink && <Link href={topLink.href} className="ml-auto py-2 text-sm font-bold text-brand-700">{topLink.label}</Link>}
          {bell && (
            <Link
              href={bell.href}
              aria-label={bell.count ? `Notifications, ${bell.count} unread` : 'Notifications'}
              className={cn(!topLink && 'ml-auto', 'relative p-2 rounded-lg text-ink-600 hover:bg-surface-100 transition-colors')}
            >
              <Bell className="h-5 w-5" />
              {!!bell.count && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-brand-600 text-white text-[10px] font-bold leading-[18px] text-center tabular-nums">
                  {bell.count > 99 ? '99+' : bell.count}
                </span>
              )}
            </Link>
          )}
        </div>

        <div className="flex-1 p-4 pb-28 sm:p-6 sm:pb-28 md:pb-8 lg:p-8 max-w-[1240px] w-full">{children}</div>
      </main>
    </div>
  )
}
