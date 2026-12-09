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
  ContactRound, Mail, BadgeCheck, LogOut, Menu, X, ArrowLeft, ShieldCheck,
  SquareKanban, PenLine, LibraryBig, Headset, Sparkles, ChevronDown, Search, Coins, MessageCircle,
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
  /** Sub-pages rendered as a collapsible tree under this item. */
  children?: NavChild[]
}

export interface NavGroup {
  title: string
  items: NavItem[]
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
  /** Optional promo card at the foot of the sidebar (e.g. Upgrade to Pro). */
  promo?: { title: string; text: string; href: string; cta: string }
  /** Bell with unread count in the mobile top bar. */
  bell?: { href: string; count?: number }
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
    <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-red-500 text-white text-[11px] font-bold leading-5 text-center tabular-nums" aria-label={`${count} unread ${label.toLowerCase()}`}>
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
      'flex items-center gap-3 px-3 py-2.5 rounded-xl text-[14px] font-medium transition-all w-full',
      active
        ? 'bg-brand-600 text-white font-semibold shadow-accent'
        : 'text-ink-600 hover:bg-surface-50 hover:text-ink-900'
    )

  if (!item.children?.length) {
    return (
      <Link href={item.href} aria-current={selfActive ? 'page' : undefined} className={rowCls(selfActive)}>
        <Icon className={cn('h-[18px] w-[18px] shrink-0', selfActive ? 'text-accent-200' : 'text-ink-400')} />
        <span className="flex-1 truncate">{item.label}</span>
        <CountPill count={item.count} label={item.label} />
        {item.badge && <Badge kind={item.badge} />}
      </Link>
    )
  }

  return (
    <div>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className={rowCls(selfActive || childActive)}>
        <Icon className={cn('h-[18px] w-[18px] shrink-0', selfActive || childActive ? 'text-accent-200' : 'text-ink-400')} />
        <span className="flex-1 truncate text-left">{item.label}</span>
        <CountPill count={item.count} label={item.label} />
        {item.badge && <Badge kind={item.badge} />}
        <ChevronDown className={cn('h-4 w-4 transition-transform', selfActive || childActive ? 'text-brand-100' : 'text-ink-400', open && 'rotate-180')} />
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

export default function AppShell({
  brandTag,
  navGroups,
  user,
  backLink,
  promo,
  bell,
  showSignOut = true,
  children,
}: AppShellProps) {
  const [mobileOpen, setMobileOpen] = useState(false)
  const pathname = usePathname()

  // Close the mobile drawer on navigation
  useEffect(() => { setMobileOpen(false) }, [pathname])

  // Lock body scroll while the drawer is open
  useEffect(() => {
    document.body.style.overflow = mobileOpen ? 'hidden' : ''
    return () => { document.body.style.overflow = '' }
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
        {navGroups.map((group, gi) => (
          <div key={group.title} className={cn(gi > 0 && 'mt-6')}>
            <p className="text-[11px] font-bold text-ink-400 uppercase tracking-[0.14em] px-3 mb-2">{group.title}</p>
            <nav className="space-y-1" aria-label={group.title}>
              {group.items.map((item) => <NavEntry key={item.href + item.label} item={item} />)}
            </nav>
          </div>
        ))}

      </div>

      {/* User + footer actions */}
      <div className="px-3 pb-3 pt-2 shrink-0 space-y-2 border-t border-surface-100">
        {promo && (
          <Link href={promo.href} className="block rounded-2xl bg-gradient-to-br from-brand-600 to-brand-800 p-3 text-white hover:to-brand-900 transition-colors">
            <p className="flex items-center gap-2 text-sm font-semibold">
              <span className="h-7 w-7 rounded-full bg-white/15 flex items-center justify-center shrink-0"><Sparkles className="h-3.5 w-3.5 text-accent-200" /></span>
              <span className="min-w-0">
                <span className="block truncate">{promo.title}</span>
                <span className="block text-[11px] font-normal text-brand-100 truncate">{promo.text}</span>
              </span>
            </p>
            <span className="mt-2.5 flex items-center justify-between rounded-xl bg-white px-3 py-1.5 text-xs font-bold text-ink-900">{promo.cta}<ChevronDown className="h-3.5 w-3.5 -rotate-90 text-ink-400" /></span>
          </Link>
        )}
        <div className="flex items-center gap-3 px-2.5 py-2 rounded-2xl bg-surface-50 ring-1 ring-surface-200">
          <div className="w-9 h-9 bg-gradient-to-br from-brand-500 to-brand-700 text-white rounded-full flex items-center justify-center font-bold text-sm shrink-0 overflow-hidden">
            {user.image ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={user.image} alt="" className="h-full w-full object-cover" />
            ) : (
              user.name?.charAt(0)?.toUpperCase() ?? 'U'
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-sm font-semibold text-ink-900 truncate">{user.name}</div>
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
    <div className="min-h-screen bg-surface-100 flex">
      {/* Desktop sidebar */}
      <aside className="hidden md:flex flex-col w-[256px] fixed top-3 bottom-3 left-3 z-30 rounded-3xl overflow-hidden ring-1 ring-surface-200 shadow-soft">
        {sidebar()}
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="md:hidden fixed inset-0 z-50 flex">
          <div className="absolute inset-0 bg-ink-950/50" onClick={() => setMobileOpen(false)} />
          <div className="relative w-[290px] max-w-[85vw] h-full flex flex-col shadow-xl">
            {sidebar(true)}
          </div>
        </div>
      )}

      {/* Main column */}
      <main className="md:ml-[268px] flex-1 flex flex-col min-h-screen min-w-0">
        {/* Mobile top bar */}
        <div className="md:hidden sticky top-0 z-20 bg-white/95 backdrop-blur border-b border-surface-200 px-4 h-14 flex items-center gap-3">
          <button
            onClick={() => setMobileOpen(true)}
            aria-label="Open menu"
            className="p-1.5 rounded-lg hover:bg-surface-100 text-ink-700 transition-colors"
          >
            <Menu className="h-5 w-5" />
          </button>
          <Logo tag={brandTag} size="h-5" />
          {bell && (
            <Link
              href={bell.href}
              aria-label={bell.count ? `Notifications, ${bell.count} unread` : 'Notifications'}
              className="ml-auto relative p-2 rounded-lg text-ink-600 hover:bg-surface-100 transition-colors"
            >
              <Bell className="h-5 w-5" />
              {!!bell.count && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-red-500 text-white text-[10px] font-bold leading-[18px] text-center tabular-nums">
                  {bell.count > 99 ? '99+' : bell.count}
                </span>
              )}
            </Link>
          )}
        </div>

        <div className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1400px] w-full">{children}</div>
      </main>
    </div>
  )
}
