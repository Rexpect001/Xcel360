/** Shapes returned by /api/mobile/v1 on thexcel360.com. */

export interface SessionUser { id: string; email: string; name: string | null; role: string }
export interface Session {
  token: string
  refreshToken: string
  expiresAt: string
  refreshExpiresAt: string
  user: SessionUser
}

export type Category = 'SCHOLARSHIP' | 'JOB' | 'INTERNSHIP'

export interface ListingCard {
  id: string
  title: string
  org: string
  monogram: string
  country: string
  fundingType: string
  deadline: string | null
  programLevel: string[]
  category: Category
  featured: boolean
  remote: boolean
  jobType: string | null
  snippet: string
}

export interface ListingPage {
  data: ListingCard[]
  page: number
  pageSize: number
  total: number
  hasMore: boolean
}

export interface ListingDetail extends ListingCard {
  hostOrg: string
  company: string | null
  region: string | null
  field: string
  fieldTags: string[]
  eligibility: string
  description: string | null
  requiredDocs: string[]
  applicationLink: string
  imageUrl: string | null
  salary: string | null
  experienceLevel: string | null
  skills: string[]
  closed: boolean
  saved: boolean
  webUrl: string
  topics: { slug: string; label: string }[]
  /** Listings like this one (older servers omit it). */
  similar?: ListingCard[]
}

export interface SavedItem extends ListingCard { savedAt: string; closed: boolean }

export interface Me {
  id: string
  name: string | null
  email: string
  /** Profile picture URL (uploaded in the app, or their Google photo) */
  image: string | null
  role: string
  createdAt: string
  profileCompleteness: number
  credits: number | null
  /** Free credits waiting for the email to be confirmed (older servers leave it out) */
  waitingCredits?: number
  unreadNotifications: number
  profile: {
    level: string | null
    targetCountries: string[]
    targetFields: string[]
    courseOfStudy: string | null
    degree: string | null
    school: string | null
  } | null
}

export interface HomeData {
  firstName: string | null
  profileCompleteness: number
  matchCount: number
  matches: (ListingCard & { score: number; reasons: string[] })[]
  closingSoon: { id: string; title: string; org: string; deadline: string | null }[]
  latestNotice: { id: string; title: string; message: string; link: string | null; createdAt: string } | null
  unreadNotifications: number
  topics: { slug: string; label: string; count: number }[]
  /** Swipeable cards at the top of Home (older servers omit it). */
  highlights?: Highlight[]
  /** The next profile question to ask (null when there's nothing left). Older servers omit it. */
  question?: QuickQuestion | null
}

export interface Highlight {
  id: string
  title: string
  text: string
  icon: string
  tone: 'brand' | 'accent' | 'ok' | 'warn'
  link: string | null
}

export interface QuickQuestion {
  key: string
  title: string
  why: string
  kind: 'choice' | 'select'
  options: { value: string | number; label: string }[]
  skipped: string[]
}

export interface NotificationItem {
  id: string
  type: 'DEADLINE_REMINDER' | 'NEW_OPPORTUNITY' | 'APPLICATION_UPDATE' | 'GENERAL'
  title: string
  message: string
  link: string | null
  read: boolean
  createdAt: string
  /** Reminders the student can answer: "deadline" or "profile". */
  kind?: 'deadline' | 'profile' | null
  opportunityId?: string | null
  matchScore?: number | null
  response?: ReminderAnswer | null
}

export type ReminderAnswer = 'APPLIED' | 'GATHERING_DOCS' | 'REMIND_LATER' | 'COMPLETE_PROFILE'

export interface Profile {
  level: 'Undergrad' | 'Masters' | 'PhD' | 'Postdoc' | null
  targetCountries: string[]
  targetFields: string[]
  courseOfStudy: string | null
  degree: string | null
  school: string | null
  department: string | null
  graduationYear: number | null
  notifyEmail: boolean
  notifyInApp: boolean
  completeness: number
}

export interface Referral { code: string; link: string; appLink?: string; perFriend: number; max: number; rewards: number; credits: number; remaining: number }

export interface ToolField {
  id: string
  label: string
  type: 'text' | 'textarea' | 'select'
  display?: 'segmented'
  tracks?: ('academic' | 'job')[]
  section?: string
  help?: string
  placeholder?: string
  options?: string[]
  required?: boolean
  max?: number
}

export interface ToolSummary { id: string; name: string; tagline: string; credits: number }

export interface DraftCheck { code: string; level: 'info' | 'warn' | 'block'; message: string; items?: string[] }

export interface ToolForm {
  id: string
  name: string
  tagline: string
  outputLabel: string
  credits: number
  fields: ToolField[]
  values: Record<string, string>
  opportunity: { id: string; title: string; org: string } | null
  draft: { id: string; output: string; hasPrevious: boolean; updatedAt: string } | null
}

export interface DraftSummary { id: string; tool: string; toolName: string; title: string; updatedAt: string }

export interface LegalDoc {
  title: string
  intro: string
  lastUpdated: string
  sections: { id: string; title: string; blocks: ({ p: string } | { h: string } | { ul: string[] })[] }[]
}

export interface TopicSummary { slug: string; kind: 'level' | 'country' | 'field'; label: string; title: string; count: number }

export interface TopicDetail {
  slug: string
  kind: string
  title: string
  description: string
  intro: string[]
  tips: string[]
  related: { slug: string; label: string }[]
  stats: { total: number; fullyFunded: number; closingIn30: number; rolling: number; nextDeadline: string | null }
  listings: ListingCard[]
}

/** Application tracker (same pipeline as the website's dashboard). */
export type Stage = 'SAVED' | 'PREPARING' | 'SUBMITTED' | 'INTERVIEW' | 'RESULT'
export type ApplicationStatus = 'INTERESTED' | 'PREPARING' | 'SUBMITTED' | 'INTERVIEW' | 'RESULT'

export interface ChecklistItem { id: string; item: string; completed: boolean }

export interface TrackerItem extends ListingCard {
  applicationLink: string | null
  /** Set when people apply by email. Missing from servers before January 2027. */
  applicationEmail?: string | null
  closed: boolean
  saved: boolean
  since: string
  stage: Stage
  application: {
    id: string
    status: ApplicationStatus
    notes: string
    outcome: string | null
    updatedAt: string
    checklist: ChecklistItem[]
    done: number
    total: number
  } | null
}

/** A template or guide from Resources (same list as thexcel360.com/resources). */
export interface ResourceItem {
  id: string
  title: string
  description: string | null
  category: string
  kind: 'pdf' | 'doc' | 'text' | 'link'
  size: number | null
  ext?: string | null
  downloadPath: string
}

/** A comment (or reply) under a listing. Names are first name + initial. */
export type ReactionType = 'LIKE' | 'LOVE'
export interface Reactions { likes: number; loves: number; myReaction: ReactionType | null }
export interface ListingComment extends Partial<Reactions> {
  id: string
  body: string
  createdAt: string
  author: { name: string; image: string | null; team: boolean }
  mine: boolean
  canDelete: boolean
  replies: ListingComment[]
}
/** `id` is the block itself, not the person. */
export interface BlockedPerson { id: string; name: string; image: string | null; createdAt: string }
export interface CommentPage { comments: ListingComment[]; total: number; nextBefore: string | null }
