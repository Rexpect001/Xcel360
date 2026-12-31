'use client'
import { useCallback, useEffect, useState } from 'react'
import { usePathname } from 'next/navigation'
import { useSession } from 'next-auth/react'
import { redirect } from 'next/navigation'
import SessionProvider from '@/components/providers/SessionProvider'
import AppShell from '@/components/layout/AppShell'
import ConfirmEmailNotice from '@/components/dashboard/ConfirmEmailNotice'
import XcelLoader from '@/components/ui/XcelLoader'
import { ROLE_ACCESS, ROLE_LABELS, type UserRole } from '@/lib/permissions'
import { dashboardNavGroups, STUDENT_TABS } from '@/lib/nav'
import { useUnreadNotifications } from '@/components/dashboard/useUnreadNotifications'

/** Fired by the writing tools with the new balance right after a draft. */
const CREDITS_EVENT = 'xcel:credits'

/** Live credit balance for the sidebar: loaded on each page change, updated after drafts. */
function useCreditBalance(enabled: boolean) {
  const pathname = usePathname()
  const [credits, setCredits] = useState<number | null | undefined>(undefined)
  const [waiting, setWaiting] = useState(0)
  const load = useCallback(() => fetch('/api/me/credits')
    .then((r) => (r.ok ? r.json() : null))
    .then((d) => { if (d && 'credits' in d) { setCredits(d.credits); setWaiting(d.waiting ?? 0) } })
    .catch(() => {}), [])
  useEffect(() => {
    if (enabled) void load()
  }, [enabled, pathname, load])
  useEffect(() => {
    const onChange = (e: Event) => {
      const n = (e as CustomEvent<number>).detail
      if (typeof n === 'number') setCredits(n)
    }
    window.addEventListener(CREDITS_EVENT, onChange)
    return () => window.removeEventListener(CREDITS_EVENT, onChange)
  }, [])
  return { credits, waiting, load }
}

function DashboardLayoutInner({ children }: { children: React.ReactNode }) {
  const { data: session, status } = useSession()
  const { credits, waiting, load } = useCreditBalance(status === 'authenticated')
  const unread = useUnreadNotifications(status === 'authenticated')

  if (status === 'loading') {
    return <XcelLoader variant="screen" label="Opening your dashboard" />
  }

  if (!session) {
    redirect('/signin?callbackUrl=/dashboard')
  }

  const role = (session.user?.role ?? 'USER') as UserRole
  const roleInfo = ROLE_LABELS[role]
  const allowedSections = ROLE_ACCESS[role] ?? []
  const isPrivileged = allowedSections.length > 0

  return (
    <AppShell
      navGroups={withUnreadCount(withCreditLabel(dashboardNavGroups(allowedSections), credits), unread)}
      tabs={STUDENT_TABS}
      topLink={credits === undefined ? undefined : { href: '/dashboard/billing', label: credits === null ? 'Unlimited credits' : `${credits.toLocaleString('en')} credits` }}
      profileHref="/dashboard/profile"
      bell={{ href: '/dashboard/notifications', count: unread }}
      user={{
        name: session.user?.name ?? 'User',
        email: session.user?.email ?? '',
        image: session.user?.image ?? null,
        badgeLabel: isPrivileged ? roleInfo?.label ?? role : undefined,
        badgeClass: roleInfo?.color,
        admin: isPrivileged,
      }}
      showSignOut
    >
      {waiting > 0 && <ConfirmEmailNotice credits={waiting} email={session.user?.email ?? 'your email'} onCheck={load} />}
      {children}
    </AppShell>
  )
}

function withCreditLabel(groups: ReturnType<typeof dashboardNavGroups>, credits: number | null | undefined) {
  if (credits === undefined) return groups
  const value = credits === null ? 'Unlimited' : credits.toLocaleString('en')
  return groups.map((g) => ({ ...g, items: g.items.map((i) => (i.href === '/dashboard/billing' ? { ...i, value } : i)) }))
}

function withUnreadCount(groups: ReturnType<typeof dashboardNavGroups>, count: number | undefined) {
  if (!count) return groups
  return groups.map((g) => ({ ...g, items: g.items.map((i) => (i.href === '/dashboard/notifications' ? { ...i, count } : i)) }))
}

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <SessionProvider>
      <DashboardLayoutInner>{children}</DashboardLayoutInner>
    </SessionProvider>
  )
}
