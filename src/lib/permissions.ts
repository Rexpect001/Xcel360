export type UserRole = 'USER' | 'EDITOR' | 'MODERATOR' | 'MENTOR' | 'MANAGER' | 'ADMIN'

// Which admin panel sections each role can access (path suffix after /admin)
export const ROLE_ACCESS: Record<string, string[]> = {
  ADMIN:     ['/', '/discover', '/opportunities', '/jobs', '/social', '/giveaway', '/programs', '/resources', '/blog', '/mentorship', '/events', '/certificates', '/comments', '/impact', '/users', '/analytics', '/credits', '/recommender', '/activity', '/contacts', '/notifications', '/email', '/settings'],
  MANAGER:   ['/', '/discover', '/opportunities', '/jobs', '/programs', '/resources', '/blog', '/events', '/certificates', '/comments'],
  EDITOR:    ['/', '/discover', '/opportunities', '/jobs', '/social', '/resources', '/blog', '/events'],
  MENTOR:    ['/', '/resources', '/blog', '/mentorship', '/events'],
  MODERATOR: ['/', '/events', '/comments'],
}

export function canAccess(role: string, section: string): boolean {
  return ROLE_ACCESS[role]?.includes(section) ?? false
}

export function isAdminRole(role: string): boolean {
  return ['ADMIN', 'MANAGER', 'EDITOR', 'MODERATOR', 'MENTOR'].includes(role)
}

export const ROLE_LABELS: Record<UserRole, { label: string; color: string; description: string }> = {
  USER:      { label: 'User',      color: 'bg-gray-100 text-gray-700',   description: 'Standard user  -  can browse, save, and apply to scholarships' },
  EDITOR:    { label: 'Editor',    color: 'bg-brand-100 text-brand-700', description: 'Can manage scholarships, jobs, social posts, resources, blog posts, and events' },
  MODERATOR: { label: 'Moderator', color: 'bg-brand-100 text-brand-700', description: 'Can manage events and moderate comments' },
  MENTOR:    { label: 'Mentor',    color: 'bg-brand-100 text-brand-700', description: 'Can manage resources, blog, mentorship listings, and events' },
  MANAGER:   { label: 'Manager',   color: 'bg-brand-100 text-brand-700',   description: 'Can manage scholarships, jobs, programs, resources, blog, and events' },
  ADMIN:     { label: 'Admin',     color: 'bg-red-100 text-red-700',     description: 'Super admin  -  full access including users, roles, and activity logs' },
}
