import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'
import { format, formatDistanceToNow } from 'date-fns'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function formatDate(date: Date | string | null | undefined): string {
  if (!date) return 'No deadline'
  return format(new Date(date), 'MMM d, yyyy')
}

export function formatRelativeDate(date: Date | string): string {
  return formatDistanceToNow(new Date(date), { addSuffix: true })
}

export function truncate(str: string, length: number): string {
  if (str.length <= length) return str
  return str.slice(0, length) + '...'
}

export function slugify(str: string): string {
  return str
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
}

/**
 * Parse a deadline string safely. V8 fills in 2001 when a date string has no
 * year ("15 January" -> 2001-01-15), which is how stale 2001 deadlines got
 * into the database. Year-less or pre-2005 results are re-anchored to the next
 * occurrence of that day/month. Returns null for empty or unparseable input.
 */
export function parseDeadline(input: unknown): Date | null {
  if (input === null || input === undefined || input === '') return null
  const d = input instanceof Date ? new Date(input.getTime()) : new Date(String(input))
  if (isNaN(d.getTime())) return null
  if (d.getFullYear() < 2005) {
    const now = new Date()
    d.setFullYear(now.getFullYear())
    if (d.getTime() < now.getTime() - 24 * 60 * 60 * 1000) d.setFullYear(now.getFullYear() + 1)
  }
  return d
}
