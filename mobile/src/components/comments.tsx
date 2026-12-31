import { useRef, useState } from 'react'
import { Pressable, TextInput, View } from 'react-native'
import { Alert } from '@/components/app-alert'
import { Ionicons } from '@expo/vector-icons'
import { useInfiniteQuery, useMutation, useQueryClient, type InfiniteData } from '@tanstack/react-query'
import { router } from '@/lib/router'
import { api, post } from '@/lib/api'
import { getPref, setPref } from '@/lib/storage'
import { BottomSheet, OptionSheet } from '@/components/bottom-sheet'
import { Avatar, Button, Card, Text } from '@/components/ui'
import { fonts, radius, space, useColors } from '@/constants/theme'
import { useAuth } from '@/providers/auth-provider'
import type { CommentPage, ListingComment, Reactions, ReactionType } from '@/lib/types'

const MAX = 1000
const REASONS: [string, string][] = [
  ['SCAM', 'Scam or asks for money'], ['SPAM', 'Spam or advertising'], ['ABUSE', 'Rude or abusive'], ['WRONG_INFO', 'Wrong information'],
]

/** Short form of the comment rules in the Terms (src/content/legal.ts). */
const RULES = [
  'No scams, requests for money, or paid application offers',
  'No insults, threats, hate speech or sexual content',
  'No spam, adverts, links, phone numbers or emails',
  "No false information, and nobody else's private details",
]
const RULES_PREF = 'comment-rules-v1'

function ago(iso: string) {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000)
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)}m ago`
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`
  if (s < 30 * 86400) return `${Math.floor(s / 86400)}d ago`
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}

/**
 * Discussion under a listing (same comments as the website). Anyone can read;
 * signed-in students can react, post, reply, delete their own, and report or block others.
 */
export function Comments({ opportunityId, noun }: { opportunityId: string; noun: string }) {
  const c = useColors()
  const qc = useQueryClient()
  const { status } = useAuth()
  const signedIn = status === 'authenticated'
  const key = ['comments', opportunityId, signedIn]

  const q = useInfiniteQuery({
    queryKey: key,
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => api<CommentPage>(`/opportunities/${opportunityId}/comments${pageParam ? `?before=${encodeURIComponent(pageParam)}` : ''}`),
    getNextPageParam: (last) => last.nextBefore,
  })
  const comments = q.data?.pages.flatMap((p) => p.comments) ?? []
  const total = q.data?.pages[0]?.total ?? 0

  /** Apply a change to every loaded page (or only the newest, for a new thread) and adjust the count. */
  const patch = (fn: (list: ListingComment[]) => ListingComment[], delta: number, firstPageOnly = false) =>
    qc.setQueryData<InfiniteData<CommentPage>>(key, (d) => d && {
      ...d,
      pages: d.pages.map((p, i) => ({
        ...p,
        comments: i === 0 || !firstPageOnly ? fn(p.comments) : p.comments,
        total: p.total + (i === 0 ? delta : 0),
      })),
    })

  const send = useMutation({
    mutationFn: (v: { body: string; parentId?: string }) => api<{ comment: ListingComment; threadId: string | null }>(`/opportunities/${opportunityId}/comments`, post(v)),
    onSuccess: ({ comment, threadId }) => patch((list) => threadId
      ? list.map((t) => (t.id === threadId ? { ...t, replies: [...t.replies, comment] } : t))
      : [comment, ...list], 1, !threadId),
  })

  const remove = (item: ListingComment) => Alert.alert('Delete comment?', 'Replies to it will be deleted too.', [
    { text: 'Cancel', style: 'cancel' },
    {
      text: 'Delete', style: 'destructive',
      onPress: () => api(`/comments/${item.id}`, { method: 'DELETE' })
        .then(() => patch((list) => list.filter((t) => t.id !== item.id).map((t) => ({ ...t, replies: t.replies.filter((r) => r.id !== item.id) })), -1 - item.replies.length))
        .catch((e) => Alert.alert('Could not delete it', e instanceof Error ? e.message : 'Please try again.')),
    },
  ])

  // One sheet, three steps: what to do with a comment, then why (report) or are you sure (block)
  const [menu, setMenu] = useState<{ item: ListingComment; step: 'menu' | 'report' | 'block' } | null>(null)
  const sheet = (() => {
    if (!menu) return { title: '', options: [] }
    const { item, step } = menu
    if (step === 'report') {
      return { title: 'Report this comment', hint: "What's wrong with it?", options: REASONS.map(([value, label]) => ({ label, onPress: () => sendReport(item.id, value) })) }
    }
    if (step === 'block') {
      return { title: `Block ${item.author.name}?`, hint: "You won't see their comments, and they can't reply to yours. They won't be told.", options: [{ label: 'Block', onPress: () => block(item) }] }
    }
    return {
      title: item.mine ? 'Your comment' : `Comment by ${item.author.name}`,
      options: [
        ...(item.canDelete ? [{ label: 'Delete comment', onPress: () => remove(item) }] : []),
        ...(signedIn && !item.mine ? [{ label: 'Report comment', onPress: () => setMenu({ item, step: 'report' }) }] : []),
        ...(signedIn && !item.mine && !item.author.team ? [{ label: `Block ${item.author.name}`, onPress: () => setMenu({ item, step: 'block' }) }] : []),
      ],
    }
  })()

  const setReactions = (id: string, r: Reactions) => patch((list) => list.map((t) => (t.id === id
    ? { ...t, ...r }
    : { ...t, replies: t.replies.map((x) => (x.id === id ? { ...x, ...r } : x)) })), 0)
  const reacting = useRef(new Set<string>())
  /** Tap Like or Love: shown at once, then the server's counts replace it. Tapping the same one takes it back. */
  const react = (item: ListingComment, type: ReactionType) => {
    if (!signedIn) return router.push('/sign-in')
    if (reacting.current.has(item.id)) return
    reacting.current.add(item.id)
    const before: Reactions = { likes: item.likes ?? 0, loves: item.loves ?? 0, myReaction: item.myReaction ?? null }
    const next = before.myReaction === type ? null : type
    const change = (t: ReactionType) => (next === t ? 1 : 0) - (before.myReaction === t ? 1 : 0)
    setReactions(item.id, { likes: before.likes + change('LIKE'), loves: before.loves + change('LOVE'), myReaction: next })
    api<Reactions>(`/comments/${item.id}/react`, post({ type: next }))
      .then((r) => setReactions(item.id, r))
      .catch((e) => {
        setReactions(item.id, before)
        Alert.alert('Not saved', e instanceof Error ? e.message : 'Please try again.')
      })
      .finally(() => { reacting.current.delete(item.id) })
  }

  const sendReport = (id: string, reason: string) => {
    api(`/comments/${id}/report`, post({ reason }))
      .then(() => Alert.alert('Thanks for telling us', 'Our team will review it.'))
      .catch((e) => Alert.alert('Could not send the report', e instanceof Error ? e.message : 'Please try again.'))
  }

  const block = (item: ListingComment) => {
    api(`/comments/${item.id}/block`, { method: 'POST' })
      .then(() => {
        // Their comments on every listing, and the count, change: load them again
        void qc.invalidateQueries({ queryKey: ['comments'] })
        void qc.invalidateQueries({ queryKey: ['blocks'] })
        Alert.alert(`${item.author.name} is blocked`, 'You can unblock them any time in Profile, under Blocked people.')
      })
      .catch((e) => Alert.alert('Could not block them', e instanceof Error ? e.message : 'Please try again.'))
  }

  // Before someone's first comment on this phone they agree to the rules (asked once)
  const [askRules, setAskRules] = useState<((agreed: boolean) => void) | null>(null)
  const agreed = async () => {
    if (await getPref(RULES_PREF)) return true
    const yes = await new Promise<boolean>((resolve) => setAskRules(() => resolve))
    setAskRules(null)
    if (yes) await setPref(RULES_PREF, '1')
    return yes
  }
  const submit = async (v: { body: string; parentId?: string }) => {
    if (!(await agreed())) return false
    try {
      await send.mutateAsync(v)
      return true
    } catch (e) {
      Alert.alert('Not posted', e instanceof Error ? e.message : 'Please try again.')
      return false
    }
  }

  return (
    <View style={{ gap: space.md }}>
      <OptionSheet visible={!!menu} {...sheet} onClose={() => setMenu(null)} />
      <BottomSheet visible={!!askRules} title="Before you comment" hint="Comments are public. Please agree to these rules first." onClose={() => askRules?.(false)}>
        <View style={{ gap: space.sm }}>
          {RULES.map((r) => <Text key={r} variant="small">{`\u2022 ${r}`}</Text>)}
          <Text variant="small" muted>We remove comments and suspend accounts that break these rules. They are also in our Terms.</Text>
          <Button label="I agree, post my comment" onPress={() => askRules?.(true)} style={{ marginTop: space.sm }} />
          <Button label="Not now" kind="ghost" onPress={() => askRules?.(false)} />
        </View>
      </BottomSheet>

      <View style={{ gap: 2 }}>
        <Text variant="heading" style={{ fontSize: 18 }} accessibilityRole="header">Discussion{total > 0 ? ` (${total})` : ''}</Text>
        <Text variant="small" muted>Applying for this {noun}? Ask questions and share tips with others applying.</Text>
      </View>

      {signedIn ? (
        <Composer
          placeholder={`Share a tip or ask about this ${noun}...`}
          onSubmit={(body) => submit({ body })}
        />
      ) : (
        <Card style={{ gap: space.sm }}>
          <Text variant="small">Sign in to join the discussion.</Text>
          <Button label="Sign in to comment" kind="secondary" onPress={() => router.push('/sign-in')} />
        </Card>
      )}

      {q.isPending ? (
        <Text variant="small" muted>Loading comments...</Text>
      ) : q.isLoadingError ? (
        <Text variant="small" muted>
          Comments could not load.{' '}
          <Text variant="small" color={c.link} onPress={() => q.refetch()} accessibilityRole="button">Try again</Text>
        </Text>
      ) : comments.length === 0 ? (
        <Text variant="small" muted>No comments yet. Be the first to ask a question or share a tip.</Text>
      ) : (
        <View style={{ gap: space.lg }}>
          {comments.map((t) => (
            <View key={t.id} style={{ gap: space.sm }}>
              <Item item={t} signedIn={signedIn} onReact={react} onMenu={(item) => setMenu({ item, step: 'menu' })}
                onReply={(body) => submit({ body, parentId: t.id })} />
              {t.replies.length > 0 && (
                <View style={{ marginLeft: space.lg, paddingLeft: space.md, borderLeftWidth: 2, borderLeftColor: c.line, gap: space.md }}>
                  {t.replies.map((r) => (
                    <Item key={r.id} item={r} small signedIn={signedIn} onReact={react} onMenu={(item) => setMenu({ item, step: 'menu' })}
                      onReply={(body) => submit({ body, parentId: t.id })} />
                  ))}
                </View>
              )}
            </View>
          ))}
          {q.hasNextPage && (
            <Button label="Show older comments" kind="ghost" loading={q.isFetchingNextPage} onPress={() => q.fetchNextPage()} />
          )}
        </View>
      )}
    </View>
  )
}

function Composer({ placeholder, onSubmit, onCancel, autoFocus }: { placeholder: string; onSubmit: (body: string) => Promise<boolean>; onCancel?: () => void; autoFocus?: boolean }) {
  const c = useColors()
  const [body, setBody] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async () => {
    if (body.trim().length < 2 || busy) return
    setBusy(true)
    const done = await onSubmit(body.trim())
    setBusy(false)
    if (done) { setBody(''); onCancel?.() }
  }
  return (
    <View style={{ gap: space.sm }}>
      <TextInput
        value={body}
        onChangeText={(t) => setBody(t.slice(0, MAX))}
        placeholder={placeholder}
        placeholderTextColor={c.placeholder}
        accessibilityLabel={onCancel ? 'Your reply' : 'Your comment'}
        multiline
        autoFocus={autoFocus}
        textAlignVertical="top"
        style={{ minHeight: onCancel ? 64 : 88, borderWidth: 1.5, borderColor: c.line, borderRadius: radius.md, backgroundColor: c.surface, padding: space.md, fontFamily: fonts.regular, fontSize: 15, color: c.text }}
      />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        <Text variant="caption" muted style={{ flex: 1 }}>{body.length}/{MAX}</Text>
        {onCancel ? <Button label="Cancel" kind="ghost" onPress={onCancel} style={{ minHeight: 40, paddingHorizontal: space.md }} /> : null}
        <Button label={onCancel ? 'Reply' : 'Post'} icon="send" loading={busy} disabled={body.trim().length < 2} onPress={submit} style={{ minHeight: 40, paddingHorizontal: space.lg }} />
      </View>
    </View>
  )
}

function Item({ item, small, signedIn, onReply, onReact, onMenu }: {
  item: ListingComment
  small?: boolean
  signedIn: boolean
  onReply: (body: string) => Promise<boolean>
  onReact: (item: ListingComment, type: ReactionType) => void
  onMenu: (item: ListingComment) => void
}) {
  const c = useColors()
  const [replying, setReplying] = useState(false)
  const reaction = (type: ReactionType, label: string, icon: 'thumbs-up' | 'heart', count: number, tint: string) => {
    const on = item.myReaction === type
    return (
      <Pressable onPress={() => onReact(item, type)} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={`${label}, ${count}`} hitSlop={6}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 36 }}>
        <Ionicons name={on ? icon : `${icon}-outline`} size={16} color={on ? tint : c.muted} />
        <Text variant="caption" color={on ? tint : c.muted} style={{ fontFamily: fonts.semibold }}>{count > 0 ? `${label} ${count}` : label}</Text>
      </Pressable>
    )
  }
  return (
    <View style={{ flexDirection: 'row', gap: space.sm }}>
      <Avatar name={item.author.name} uri={item.author.image} size={small ? 28 : 36} />
      <View style={{ flex: 1, gap: 2 }}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
          <Text variant="small" style={{ fontFamily: fonts.semibold }}>{item.author.name}</Text>
          {item.author.team ? (
            <View style={{ backgroundColor: c.tint, borderRadius: 4, paddingHorizontal: 5, paddingVertical: 1 }}>
              <Text variant="caption" color={c.onTint} style={{ fontSize: 10, fontFamily: fonts.display }}>XCEL360 TEAM</Text>
            </View>
          ) : null}
          <Text variant="caption" muted>{ago(item.createdAt)}</Text>
        </View>
        <Text selectable>{item.body}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: space.lg }}>
          {reaction('LIKE', 'Like', 'thumbs-up', item.likes ?? 0, c.link)}
          {reaction('LOVE', 'Love', 'heart', item.loves ?? 0, c.bad)}
          {signedIn ? (
            <Pressable onPress={() => setReplying((v) => !v)} accessibilityRole="button" accessibilityLabel="Reply" hitSlop={6} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 36 }}>
              <Ionicons name="arrow-undo-outline" size={16} color={c.muted} />
              <Text variant="caption" color={c.muted} style={{ fontFamily: fonts.semibold }}>Reply</Text>
            </Pressable>
          ) : null}
          {signedIn ? (
            <Pressable onPress={() => onMenu(item)} accessibilityRole="button" accessibilityLabel={item.mine ? 'More: delete' : 'More: report or block'} hitSlop={10} style={{ marginLeft: 'auto', minHeight: 36, justifyContent: 'center' }}>
              <Ionicons name="ellipsis-horizontal" size={18} color={c.muted} />
            </Pressable>
          ) : null}
        </View>
        {replying ? (
          <View style={{ marginTop: space.sm }}>
            <Composer placeholder={`Reply to ${item.author.name}...`} autoFocus onSubmit={onReply} onCancel={() => setReplying(false)} />
          </View>
        ) : null}
      </View>
    </View>
  )
}
