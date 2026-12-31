import { useCallback } from 'react'
import { router } from '@/lib/router'
import * as Haptics from 'expo-haptics'
import { Platform } from 'react-native'
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert } from '@/components/app-alert'
import { api, apiBody, post } from '@/lib/api'
import { useAuth } from '@/providers/auth-provider'
import type {
  DraftSummary, HomeData, ResourceItem, LegalDoc, ListingDetail, ListingPage, Me, NotificationItem, Profile, Referral, ReminderAnswer, SavedItem,
  ToolForm, ToolSummary, TopicDetail, TopicSummary, TrackerItem, ApplicationStatus,
} from '@/lib/types'
import { setBadge } from '@/lib/push'

/** The app lists only unread notifications, at most this many: reading one clears it. */
export const NOTIFICATION_LIMIT = 12
type NoticeList = { data: NotificationItem[]; unread: number }

/** Drop one notification (or all) from the cached list straight away. */
function clearFromList(qc: ReturnType<typeof useQueryClient>, id: string | 'all') {
  qc.setQueryData<NoticeList>(['notifications'], (prev) => {
    if (!prev) return prev
    const data = id === 'all' ? [] : prev.data.filter((n) => n.id !== id)
    const unread = id === 'all' ? 0 : Math.max(0, prev.unread - (data.length < prev.data.length ? 1 : 0))
    return { data, unread }
  })
}

export function useNotifications() {
  const { status } = useAuth()
  return useQuery({
    queryKey: ['notifications'],
    queryFn: async () => {
      const body = await apiBody<NoticeList>('/notifications')
      // Same rule as the server, so older servers behave the same
      const data = body.data.filter((n) => !n.read).slice(0, NOTIFICATION_LIMIT)
      const unread = Math.min(body.unread, NOTIFICATION_LIMIT)
      setBadge(unread)
      return { data, unread }
    },
    enabled: status === 'authenticated',
    refetchInterval: 2 * 60_000, // pick up new notices while the app is open
  })
}

export function useMarkRead() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (arg: { id: string } | { all: true }) => api<{ unread: number }>('/notifications', { method: 'PATCH', body: JSON.stringify(arg) }),
    onMutate: (arg) => clearFromList(qc, 'all' in arg ? 'all' : arg.id),
    onSuccess: (res) => {
      const unread = Math.min(res.unread, NOTIFICATION_LIMIT)
      setBadge(unread)
      qc.setQueryData<Me>(['me'], (m) => (m ? { ...m, unreadNotifications: unread } : m))
      qc.invalidateQueries({ queryKey: ['me', 'home'] })
    },
    // Older unread ones beyond the first 12 move up into the list
    onSettled: () => qc.invalidateQueries({ queryKey: ['notifications'] }),
  })
}

/** Answer a reminder ("I have applied", "Still gathering my documents", "Remind me later"...). */
export function useAnswerReminder() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (arg: { id: string; response: ReminderAnswer }) =>
      api<{ message: string; response: ReminderAnswer }>('/notifications/respond', { method: 'POST', body: JSON.stringify(arg) }),
    onSuccess: (_res, arg) => {
      // An answered reminder counts as read, so it leaves the list
      clearFromList(qc, arg.id)
      // Answers update the application tracker and saved list on the server
      for (const k of ['me', 'home', 'saved', 'tracker', 'notifications']) qc.invalidateQueries({ queryKey: [k] })
    },
  })
}

export function useProfile() {
  const { status } = useAuth()
  return useQuery({ queryKey: ['profile'], queryFn: () => api<Profile>('/me/profile'), enabled: status === 'authenticated' })
}

export function useReferral() {
  const { status } = useAuth()
  return useQuery({ queryKey: ['referral'], queryFn: () => api<Referral>('/me/referral'), enabled: status === 'authenticated', staleTime: 10 * 60_000 })
}

export function useToolList() {
  return useQuery({ queryKey: ['tools'], queryFn: () => api<{ writing: ToolSummary[]; launchpad: ToolSummary[] }>('/tools'), staleTime: 60 * 60_000 })
}

export function useToolForm(tool: string, opts: { draft?: string; opportunity?: string }) {
  const { status } = useAuth()
  const sp = new URLSearchParams()
  if (opts.draft) sp.set('draft', opts.draft)
  if (opts.opportunity) sp.set('opportunity', opts.opportunity)
  return useQuery({
    queryKey: ['tool', tool, opts.draft ?? null, opts.opportunity ?? null],
    queryFn: () => api<ToolForm>(`/tools/${tool}${sp.size ? `?${sp}` : ''}`),
    enabled: status === 'authenticated',
    staleTime: 0,
  })
}

export function useDrafts() {
  const { status } = useAuth()
  return useQuery({ queryKey: ['drafts'], queryFn: () => api<DraftSummary[]>('/drafts'), enabled: status === 'authenticated' })
}

/** Templates and guides (public; changes rarely). */
export function useResources() {
  return useQuery({ queryKey: ['resources'], queryFn: () => api<ResourceItem[]>('/resources', {}, { auth: false }), staleTime: 30 * 60_000 })
}

export function useLegal(kind: 'terms' | 'privacy') {
  return useQuery({ queryKey: ['legal', kind], queryFn: () => api<LegalDoc>(`/legal/${kind}`, {}, { auth: false }), staleTime: 24 * 60 * 60_000 })
}

export function useHome() {
  const { status } = useAuth()
  return useQuery({ queryKey: ['me', 'home'], queryFn: () => api<HomeData>('/me/home'), enabled: status === 'authenticated' })
}

export function useMe() {
  const { status } = useAuth()
  return useQuery({ queryKey: ['me'], queryFn: () => api<Me>('/me'), enabled: status === 'authenticated' })
}

export interface ListingQuery { q?: string; level?: string; funded?: boolean; soon?: number; topic?: string; category?: string }

export function useListings(filters: ListingQuery) {
  return useInfiniteQuery({
    queryKey: ['listings', filters],
    initialPageParam: 1,
    queryFn: ({ pageParam }) => {
      const sp = new URLSearchParams({ page: String(pageParam), pageSize: '20' })
      if (filters.q?.trim()) sp.set('q', filters.q.trim())
      if (filters.level) sp.set('level', filters.level)
      if (filters.funded) sp.set('funded', '1')
      if (filters.soon) sp.set('soon', String(filters.soon))
      if (filters.topic) sp.set('topic', filters.topic)
      if (filters.category) sp.set('category', filters.category)
      return apiBody<ListingPage>(`/opportunities?${sp}`)
    },
    getNextPageParam: (last) => (last.hasMore ? last.page + 1 : undefined),
  })
}

/** How many scholarships are open right now (public; one tiny request, cached for an hour). */
export function useOpenCount() {
  return useQuery({
    queryKey: ['open-count'],
    queryFn: async () => (await apiBody<ListingPage>('/opportunities?page=1&pageSize=1')).total,
    staleTime: 60 * 60_000,
  })
}

export function useListing(id: string) {
  return useQuery({ queryKey: ['listing', id], queryFn: () => api<ListingDetail>(`/opportunities/${id}`) })
}

export function useTopics() {
  return useQuery({ queryKey: ['topics'], queryFn: () => api<TopicSummary[]>('/topics'), staleTime: 5 * 60_000 })
}

export function useTopic(slug: string) {
  return useQuery({ queryKey: ['topic', slug], queryFn: () => api<TopicDetail>(`/topics/${slug}`) })
}

export function useSaved() {
  const { status } = useAuth()
  return useQuery({ queryKey: ['saved'], queryFn: () => api<SavedItem[]>('/saved'), enabled: status === 'authenticated' })
}

/**
 * Save / unsave one listing. Updates the saved list straight away (optimistic),
 * rolls back if the server refuses, and sends guests to sign in.
 */
export function useSaveToggle(id: string) {
  const { status } = useAuth()
  const qc = useQueryClient()
  const saved = useSaved()
  const isSaved = saved.data ? saved.data.some((s) => s.id === id) : undefined

  const mutation = useMutation({
    mutationFn: (next: boolean) =>
      next ? api('/saved', post({ opportunityId: id })) : api(`/saved?opportunityId=${id}`, { method: 'DELETE' }),
    onMutate: async (next: boolean) => {
      await qc.cancelQueries({ queryKey: ['saved'] })
      const prev = qc.getQueryData<SavedItem[]>(['saved'])
      if (prev) {
        const listing = qc.getQueryData<ListingDetail>(['listing', id])
        qc.setQueryData<SavedItem[]>(['saved'], next
          ? [...prev, ...(listing ? [{ ...listing, savedAt: new Date().toISOString() }] : [])]
          : prev.filter((s) => s.id !== id))
      }
      qc.setQueryData<ListingDetail>(['listing', id], (d) => (d ? { ...d, saved: next } : d))
      return { prev }
    },
    onError: (e, next, ctx) => {
      Alert.alert(next ? 'Not saved' : 'Not removed', e instanceof Error ? e.message : 'Please try again.')
      if (ctx?.prev) qc.setQueryData(['saved'], ctx.prev)
      qc.invalidateQueries({ queryKey: ['listing', id] })
    },
    onSettled: (_r, error) => {
      qc.invalidateQueries({ queryKey: ['tracker'] })
      qc.invalidateQueries({ queryKey: ['me', 'home'] })
      const list = qc.invalidateQueries({ queryKey: ['saved'] })
      // Stay "pending" until the list shows the change, so the bookmark doesn't flicker back
      if (!error) return list
    },
  })
  const shown = mutation.isPending ? mutation.variables : isSaved

  const toggle = useCallback(() => {
    if (status !== 'authenticated') {
      router.push('/sign-in')
      return
    }
    if (Platform.OS !== 'web') Haptics.selectionAsync().catch(() => {})
    const current = shown ?? qc.getQueryData<ListingDetail>(['listing', id])?.saved ?? false
    mutation.mutate(!current)
  }, [status, shown, qc, id, mutation])

  return { saved: shown, toggle, pending: mutation.isPending, error: mutation.error }
}

// ── Application tracker ─────────────────────────────────────────────────────

export function useTracker() {
  const { status } = useAuth()
  return useQuery({ queryKey: ['tracker'], queryFn: () => api<TrackerItem[]>('/tracker'), enabled: status === 'authenticated' })
}

/** The tracker entry for one listing (undefined while loading, null when not tracked). */
export function useTrackerItem(opportunityId: string) {
  const t = useTracker()
  return { ...t, item: t.data ? t.data.find((i) => i.id === opportunityId) ?? null : undefined }
}

type TrackerAction =
  | { kind: 'stage'; status: ApplicationStatus; outcome?: string }
  | { kind: 'notes'; notes: string }
  | { kind: 'tick'; itemId: string; completed: boolean }
  | { kind: 'addDoc'; item: string }
  | { kind: 'removeDoc'; itemId: string }
  | { kind: 'stop'; unsave?: boolean }

/** Every tracker change for one listing. Ticks update the screen straight away. */
export function useTrackerAction(opportunityId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (a: TrackerAction): Promise<TrackerItem | null> => {
      const base = `/tracker/${opportunityId}`
      switch (a.kind) {
        case 'stage': {
          const exists = qc.getQueryData<TrackerItem[]>(['tracker'])?.find((i) => i.id === opportunityId)?.application
          return exists || a.outcome
            ? api<TrackerItem>(base, { method: 'PATCH', body: JSON.stringify({ status: a.status, outcome: a.outcome }) })
            : api<TrackerItem>('/tracker', post({ opportunityId, status: a.status }))
        }
        case 'notes': return api<TrackerItem>(base, { method: 'PATCH', body: JSON.stringify({ notes: a.notes }) })
        case 'tick': return api<TrackerItem>(`${base}/checklist`, { method: 'PATCH', body: JSON.stringify({ itemId: a.itemId, completed: a.completed }) })
        case 'addDoc': return api<TrackerItem>(`${base}/checklist`, post({ item: a.item }))
        case 'removeDoc': return api<TrackerItem>(`${base}/checklist?itemId=${encodeURIComponent(a.itemId)}`, { method: 'DELETE' })
        case 'stop': await api(`${base}${a.unsave ? '?unsave=1' : ''}`, { method: 'DELETE' }); return null
      }
    },
    onMutate: async (a) => {
      if (a.kind !== 'tick') return
      if (Platform.OS !== 'web') Haptics.selectionAsync().catch(() => {})
      await qc.cancelQueries({ queryKey: ['tracker'] })
      qc.setQueryData<TrackerItem[]>(['tracker'], (prev) => prev?.map((i) => {
        if (i.id !== opportunityId || !i.application) return i
        const checklist = i.application.checklist.map((d) => (d.id === a.itemId ? { ...d, completed: a.completed } : d))
        return { ...i, application: { ...i.application, checklist, done: checklist.filter((d) => d.completed).length } }
      }))
    },
    onSuccess: (item, a) => {
      qc.setQueryData<TrackerItem[]>(['tracker'], (prev) => {
        if (!prev) return prev
        if (a.kind === 'stop') return a.unsave ? prev.filter((i) => i.id !== opportunityId) : prev.map((i) => (i.id === opportunityId ? { ...i, application: null, stage: 'SAVED' } : i))
        if (!item) return prev
        return prev.some((i) => i.id === opportunityId) ? prev.map((i) => (i.id === opportunityId ? item : i)) : [...prev, item]
      })
      if (a.kind === 'stage' && a.status !== 'PREPARING' && Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {})
    },
    onError: () => { qc.invalidateQueries({ queryKey: ['tracker'] }) },
    onSettled: (_r, _e, a) => {
      if (a.kind === 'stage' || a.kind === 'stop') {
        // "Keep it saved" on something that was never saved removes it entirely: let the server decide
        if (a.kind === 'stop') qc.invalidateQueries({ queryKey: ['tracker'] })
        qc.invalidateQueries({ queryKey: ['saved'] })
        qc.invalidateQueries({ queryKey: ['me', 'home'] })
      }
    },
  })
}
