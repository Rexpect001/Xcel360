import type { Ionicons } from '@expo/vector-icons'
import type { Palette } from '@/constants/theme'
import type { ApplicationStatus, Stage, TrackerItem } from '@/lib/types'

/** The website's pipeline stages, in order, with what each one asks of the student. */
export const STAGES: { id: Stage; title: string; help: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { id: 'SAVED', title: 'Saved', help: 'Decide what to pursue', icon: 'bookmark-outline' },
  { id: 'PREPARING', title: 'Preparing', help: 'Gather your documents', icon: 'construct-outline' },
  { id: 'SUBMITTED', title: 'Submitted', help: 'Waiting to hear back', icon: 'paper-plane-outline' },
  { id: 'INTERVIEW', title: 'Interview', help: 'Prepare for the next step', icon: 'people-outline' },
  { id: 'RESULT', title: 'Result', help: 'Keep a record', icon: 'trophy-outline' },
]

export const stageMeta = (s: Stage) => STAGES.find((x) => x.id === s) ?? STAGES[0]

/** The one next step each stage offers. */
export const NEXT: Partial<Record<Stage, { status: ApplicationStatus; label: string; icon: keyof typeof Ionicons.glyphMap }>> = {
  SAVED: { status: 'PREPARING', label: 'Start preparing', icon: 'construct-outline' },
  PREPARING: { status: 'SUBMITTED', label: 'Mark submitted', icon: 'paper-plane-outline' },
  SUBMITTED: { status: 'INTERVIEW', label: 'Got an interview', icon: 'people-outline' },
  INTERVIEW: { status: 'RESULT', label: 'Record result', icon: 'trophy-outline' },
}

export const OUTCOMES: { label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { label: 'Accepted', icon: 'trophy-outline' },
  { label: 'Waitlisted', icon: 'hourglass-outline' },
  { label: 'Not selected', icon: 'close-circle-outline' },
  { label: 'Withdrawn', icon: 'exit-outline' },
]

export function stageColors(s: Stage, c: Palette) {
  switch (s) {
    case 'PREPARING': return { fg: c.warn, bg: c.warnSoft }
    case 'SUBMITTED': return { fg: c.link, bg: c.tint }
    case 'INTERVIEW': return { fg: c.onTint, bg: c.tint }
    case 'RESULT': return { fg: c.ok, bg: c.okSoft }
    default: return { fg: c.muted, bg: c.bg }
  }
}

export function countByStage(items: TrackerItem[]) {
  const out = { SAVED: 0, PREPARING: 0, SUBMITTED: 0, INTERVIEW: 0, RESULT: 0 } as Record<Stage, number>
  for (const i of items) out[i.stage]++
  return out
}
