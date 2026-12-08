import { useState } from 'react'
import { Alert, Pressable, TextInput, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useInfiniteQuery, useMutation, useQueryClient, type InfiniteData } from '@tanstack/react-query'
import { router } from '@/lib/router'
import { api, post } from '@/lib/api'
import { Avatar, Button, Card, Text } from '@/components/ui'
import { fonts, radius, space, useColors } from '@/constants/theme'
import { useAuth } from '@/providers/auth-provider'
import type { CommentPage, ListingComment } from '@/lib/types'

const MAX = 1000
const REASONS: [string, string][] = [
  ['SCAM', 'Scam or asks for money'], ['SPAM', 'Spam or advertising'], ['ABUSE', 'Rude or abusive'], ['WRONG_INFO', 'Wrong information'],
]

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
 * signed-in students can post, reply, delete their own and report others.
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

  const report = (item: ListingComment) => Alert.alert('Report this comment', "What's wrong with it?", [
    ...REASONS.map(([value, label]) => ({
      text: label,
      onPress: () => { api(`/comments/${item.id}/report`, post({ reason: value }))
        .then(() => Alert.alert('Thanks for telling us', 'Our team will review it.'))
        .catch((e) => Alert.alert('Could not send the report', e instanceof Error ? e.message : 'Please try again.')) },
    })),
    { text: 'Cancel', style: 'cancel' as const },
  ])

  return (
    <View style={{ gap: space.md }}>
      <View style={{ gap: 2 }}>
        <Text variant="heading" style={{ fontSize: 18 }} accessibilityRole="header">Discussion{total > 0 ? ` (${total})` : ''}</Text>
        <Text variant="small" muted>Applying for this {noun}? Ask questions and share tips with others applying.</Text>
      </View>

      {signedIn ? (
        <Composer
          placeholder={`Share a tip or ask about this ${noun}...`}
          onSubmit={(body) => send.mutateAsync({ body }).then(() => true).catch((e) => { Alert.alert('Not posted', e instanceof Error ? e.message : 'Please try again.'); return false })}
        />
      ) : (
        <Card style={{ gap: space.sm }}>
          <Text variant="small">Sign in to join the discussion.</Text>
          <Button label="Sign in to comment" kind="secondary" onPress={() => router.push('/sign-in')} />
        </Card>
      )}
      <View style={{ flexDirection: 'row', gap: 6 }}>
        <Ionicons name="shield-checkmark-outline" size={14} color={c.muted} style={{ marginTop: 1 }} />
        <Text variant="caption" muted style={{ flex: 1 }}>Be kind and helpful. Links, phone numbers and emails are blocked. Xcel360 never charges to apply.</Text>
      </View>

      {q.isPending ? (
        <Text variant="small" muted>Loading comments...</Text>
      ) : q.isError ? (
        <Text variant="small" muted>Comments could not load. Pull to refresh or try again later.</Text>
      ) : comments.length === 0 ? (
        <Text variant="small" muted>No comments yet. Be the first to ask a question or share a tip.</Text>
      ) : (
        <View style={{ gap: space.lg }}>
          {comments.map((t) => (
            <View key={t.id} style={{ gap: space.sm }}>
              <Item item={t} signedIn={signedIn} onDelete={remove} onReport={report}
                onReply={(body) => send.mutateAsync({ body, parentId: t.id }).then(() => true).catch((e) => { Alert.alert('Not posted', e instanceof Error ? e.message : 'Please try again.'); return false })} />
              {t.replies.length > 0 && (
                <View style={{ marginLeft: space.lg, paddingLeft: space.md, borderLeftWidth: 2, borderLeftColor: c.line, gap: space.md }}>
                  {t.replies.map((r) => (
                    <Item key={r.id} item={r} small signedIn={signedIn} onDelete={remove} onReport={report}
                      onReply={(body) => send.mutateAsync({ body, parentId: t.id }).then(() => true).catch((e) => { Alert.alert('Not posted', e instanceof Error ? e.message : 'Please try again.'); return false })} />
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

function Item({ item, small, signedIn, onReply, onDelete, onReport }: {
  item: ListingComment
  small?: boolean
  signedIn: boolean
  onReply: (body: string) => Promise<boolean>
  onDelete: (item: ListingComment) => void
  onReport: (item: ListingComment) => void
}) {
  const c = useColors()
  const [replying, setReplying] = useState(false)
  const action = (icon: keyof typeof Ionicons.glyphMap, label: string, onPress: () => void, color?: string) => (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} hitSlop={8} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 4 }}>
      <Ionicons name={icon} size={14} color={color ?? c.muted} />
      <Text variant="caption" color={color ?? c.muted} style={{ fontFamily: fonts.semibold }}>{label}</Text>
    </Pressable>
  )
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
        <View style={{ flexDirection: 'row', gap: space.lg }}>
          {signedIn ? action('arrow-undo-outline', 'Reply', () => setReplying((v) => !v)) : null}
          {item.canDelete ? action('trash-outline', 'Delete', () => onDelete(item)) : null}
          {signedIn && !item.mine ? action('flag-outline', 'Report', () => onReport(item)) : null}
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
