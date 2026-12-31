import type { NavGroup, NavItem } from '@/components/layout/AppShell'

/**
 * Single source of truth for navigation across the unified shell.
 * Both the user dashboard and the admin panel render from these lists,
 * filtered by role where applicable. Icons are serializable keys (IconKey).
 */

/** Student menu, grouped by what students are trying to do. */
const STUDENT_NAV: NavGroup[] = [
  { title: '', items: [{ href: '/dashboard', label: 'Home', icon: 'home', exact: true }] },
  {
    title: 'Find',
    items: [
      { href: '/opportunities', label: 'Scholarships', icon: 'search' },
      { href: '/jobs', label: 'Jobs', icon: 'briefcase' },
    ],
  },
  {
    title: 'Apply',
    items: [
      { href: '/dashboard/saved', label: 'Saved', icon: 'bookmark' },
      { href: '/dashboard/applications', label: 'My applications', icon: 'kanban' },
      { href: '/dashboard/deadlines', label: 'Deadlines', icon: 'calendar' },
    ],
  },
  {
    title: 'Prepare',
    items: [
      { href: '/dashboard/tools', label: 'Writing tools', icon: 'pen' },
      {
        href: '/dashboard/library', label: 'Resources', icon: 'library',
        children: [
          { href: '/dashboard/library/templates', label: 'Templates' },
          { href: '/dashboard/library/videos', label: 'Videos' },
        ],
      },
      { href: '/dashboard/launchpad', label: 'Launchpad', icon: 'rocket' },
      { href: '/dashboard/services', label: 'Advisor and services', icon: 'headset' },
    ],
  },
  {
    title: 'Account',
    pinned: true,
    items: [
      { href: '/dashboard/notifications', label: 'Notifications', icon: 'bell' },
      { href: '/dashboard/billing', label: 'Credits', icon: 'coins' },
    ],
  },
]

/** Buttons along the bottom on phones. "More" is added by the shell and opens the full menu. */
export const STUDENT_TABS: NavItem[] = [
  { href: '/dashboard', label: 'Home', icon: 'home', exact: true },
  { href: '/opportunities', label: 'Explore', icon: 'search' },
  { href: '/dashboard/applications', label: 'Applications', icon: 'kanban' },
  { href: '/dashboard/tools', label: 'Write', icon: 'pen' },
]

/** The first four of these a role can open become its phone buttons. */
const ADMIN_TABS: { section: string; label: string }[] = [
  { section: '/', label: 'Overview' },
  { section: '/opportunities', label: 'Listings' },
  { section: '/users', label: 'Users' },
  { section: '/email', label: 'Email' },
  { section: '/social', label: 'Social' },
  { section: '/events', label: 'Events' },
  { section: '/blog', label: 'News' },
  { section: '/activity', label: 'Activity' },
]

export function adminTabsForRole(allowedSections: string[]): NavItem[] {
  return ADMIN_TABS.filter((t) => allowedSections.includes(t.section)).slice(0, 4).flatMap((t) => {
    const item = ADMIN_NAV.find((n) => n.section === t.section)
    return item ? [{ href: item.href, label: t.label, icon: item.icon, exact: item.exact }] : []
  })
}

// Admin sections - `section` matches ROLE_ACCESS entries in src/lib/permissions.ts
export interface AdminNavItem extends NavItem {
  section: string
  group: 'Overview' | 'Every day' | 'Content' | 'Community' | 'Reports' | 'System'
}

export const ADMIN_NAV: AdminNavItem[] = [
  { href: '/admin',               section: '/',              group: 'Overview',  label: 'Overview',           icon: 'home', exact: true },
  { href: '/admin/opportunities', section: '/opportunities', group: 'Every day', label: 'Scholarships',       icon: 'bookMarked' },
  { href: '/admin/jobs',          section: '/jobs',          group: 'Every day', label: 'Jobs & Internships', icon: 'briefcase' },
  { href: '/admin/discover',      section: '/discover',      group: 'Every day', label: 'Opportunity Finder', icon: 'search' },
  { href: '/admin/social',        section: '/social',        group: 'Every day', label: 'Social Manager',     icon: 'megaphone' },
  { href: '/admin/blog',          section: '/blog',          group: 'Content',   label: 'News & Guides',      icon: 'bookOpen' },
  { href: '/admin/resources',     section: '/resources',     group: 'Content',   label: 'Resources',          icon: 'folder' },
  { href: '/admin/events',        section: '/events',        group: 'Community', label: 'Events',             icon: 'calendarDays' },
  { href: '/admin/giveaway',      section: '/giveaway',      group: 'Community', label: 'Giveaways',          icon: 'gift' },
  { href: '/admin/programs',      section: '/programs',      group: 'Community', label: 'Programs',           icon: 'award' },
  { href: '/admin/mentorship',    section: '/mentorship',    group: 'Community', label: 'Mentorship',         icon: 'userCheck' },
  { href: '/admin/comments',      section: '/comments',      group: 'Community', label: 'Comments',           icon: 'message' },
  { href: '/admin/certificates',  section: '/certificates',  group: 'Community', label: 'Certificates',       icon: 'badgeCheck' },
  { href: '/admin/impact',        section: '/impact',        group: 'Content',   label: 'Impact Page',        icon: 'award' },
  { href: '/admin/users',         section: '/users',         group: 'Every day', label: 'Users',              icon: 'users' },
  { href: '/admin/analytics',     section: '/analytics',     group: 'Reports',   label: 'Analytics',          icon: 'barChart' },
  { href: '/admin/credits',       section: '/credits',       group: 'Reports',   label: 'Credits',            icon: 'coins' },
  { href: '/admin/recommender',   section: '/recommender',   group: 'Reports',   label: 'Recommender',        icon: 'sparkles' },
  { href: '/admin/activity',      section: '/activity',      group: 'Reports',   label: 'Activity Log',       icon: 'activity' },
  { href: '/admin/contacts',      section: '/contacts',      group: 'System',    label: 'Contacts',           icon: 'contacts' },
  { href: '/admin/notifications', section: '/notifications', group: 'System',    label: 'Notifications',      icon: 'bell' },
  { href: '/admin/email',         section: '/email',         group: 'Every day', label: 'Email',              icon: 'mail' },
  { href: '/admin/settings',      section: '/settings',      group: 'System',    label: 'Site Settings',      icon: 'settings' },
]

/** Filter admin nav by the sections a role may access. */
export function adminNavForRole(allowedSections: string[]): NavItem[] {
  return ADMIN_NAV.filter((item) => allowedSections.includes(item.section))
}

const ADMIN_MORE: { group: AdminNavItem['group']; icon: NavItem['icon'] }[] = [
  { group: 'Content', icon: 'pen' },
  { group: 'Community', icon: 'users2' },
  { group: 'Reports', icon: 'barChart' },
  { group: 'System', icon: 'settings' },
]

/** Admin menu: daily pages always visible, the rest in groups that open. Empty groups are dropped. */
export function adminNavGroups(allowedSections: string[]): NavGroup[] {
  const inGroup = (g: AdminNavItem['group']) => ADMIN_NAV.filter((i) => i.group === g && allowedSections.includes(i.section))
  const more = ADMIN_MORE.flatMap(({ group, icon }): NavItem[] => {
    const items = inGroup(group)
    if (items.length < 2) return items
    return [{ href: items[0].href, label: group, icon, children: items.map(({ href, label }) => ({ href, label })) }]
  })
  return [
    { title: '', items: inGroup('Overview') },
    { title: 'Every day', items: inGroup('Every day') },
    { title: 'More', items: more },
  ].filter((g) => g.items.length > 0)
}

/** Build the dashboard nav groups for a role. */
export function dashboardNavGroups(allowedSections: string[]): NavGroup[] {
  const groups: NavGroup[] = [...STUDENT_NAV]
  const adminItems = adminNavForRole(allowedSections)
  if (adminItems.length > 0) {
    groups.splice(-1, 0, { title: 'Manage', items: [{ href: '/admin', label: 'Admin panel', icon: 'settings' }] })
  }
  return groups
}
