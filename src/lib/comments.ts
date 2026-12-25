/**
 * Comments on scholarship, job and internship pages.
 *
 * Signed-in users only. Comments appear at once; links and phone numbers are
 * refused (the usual shape of "pay me to process your scholarship" scams),
 * users can report a comment, and 3 reports hide it until an admin looks.
 */

export const COMMENT_MIN = 2
export const COMMENT_MAX = 1000
export const HIDE_AFTER_REPORTS = 3
/** Posting limits per user. */
export const COMMENTS_PER_10_MIN = 6
export const COMMENTS_PER_DAY = 40

/** Roles that may hide or delete anyone's comment. */
export const COMMENT_MODERATOR_ROLES = ['ADMIN', 'MANAGER', 'MODERATOR']
/** Roles shown with an "Xcel360 team" badge. */
const TEAM_ROLES = ['ADMIN', 'MANAGER', 'EDITOR', 'MODERATOR', 'MENTOR']

const LINK = /(https?:\/\/|www\.|\b[a-z0-9-]{2,}\.(com|net|org|io|ng|co|info|xyz|link|ly|me|app|site|online|biz|uk|za|ke|gh)\b|wa\.me|t\.me|bit\.ly)/i
const PHONE = /(\+?\d[\d\s().-]{8,}\d)/
const EMAIL = /[^\s@]+@[^\s@]+\.[a-z]{2,}/i

/** Null when the text can be posted, otherwise the reason it can't. */
export function commentProblem(body: string): string | null {
  const text = body.trim()
  if (text.length < COMMENT_MIN) return 'Write a little more.'
  if (text.length > COMMENT_MAX) return `Keep it under ${COMMENT_MAX} characters.`
  if (LINK.test(text)) return 'Links are not allowed in comments, to protect everyone from scams.'
  if (EMAIL.test(text)) return 'Email addresses are not allowed in comments, to protect everyone from scams.'
  if (PHONE.test(text.replace(/\b(19|20)\d{2}\b/g, ''))) return 'Phone numbers are not allowed in comments, to protect everyone from scams.'
  return null
}

/** "Adaeze Okafor" -> "Adaeze O." so full names are not published. */
export function displayName(name: string | null | undefined): string {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean)
  if (!parts.length) return 'Xcel360 member'
  return parts.length === 1 ? parts[0] : `${parts[0]} ${parts[parts.length - 1][0].toUpperCase()}.`
}

export type CommentRow = {
  id: string
  body: string
  createdAt: Date
  userId: string
  parentId: string | null
  user: { name: string | null; image: string | null; role: string }
}

export type ReactionType = 'LIKE' | 'LOVE'
export type Reactions = { likes: number; loves: number; myReaction: ReactionType | null }
export const NO_REACTIONS: Reactions = { likes: 0, loves: 0, myReaction: null }

export type PublicComment = Reactions & {
  id: string
  body: string
  createdAt: string
  author: { name: string; image: string | null; team: boolean }
  mine: boolean
  canDelete: boolean
  replies: PublicComment[]
}

export function toPublic(c: CommentRow, viewer: { id: string; role: string } | null, replies: PublicComment[] = [], reactions: Reactions = NO_REACTIONS): PublicComment {
  const mine = !!viewer && viewer.id === c.userId
  return {
    id: c.id,
    body: c.body,
    createdAt: c.createdAt.toISOString(),
    author: { name: displayName(c.user.name), image: c.user.image, team: TEAM_ROLES.includes(c.user.role) },
    mine,
    canDelete: mine || (!!viewer && COMMENT_MODERATOR_ROLES.includes(viewer.role)),
    replies,
    ...reactions,
  }
}
