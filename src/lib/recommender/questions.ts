import { PICKER_COUNTRIES } from './countries'

/**
 * Phase 2: the facts that decide eligibility, asked one at a time on the dashboard
 * (and in the app) instead of a long form. Ordered by how many listings each one rules
 * in or out. A student can skip any question; skipped ones aren't asked again.
 */

export type QuestionKey =
  | 'nationality' | 'degreeClass' | 'birthYear' | 'fundingNeed' | 'englishProof' | 'workYears' | 'startYear' | 'residenceCountry' | 'gender'
  | 'jobSeeking'

export interface QuickQuestionDef {
  key: QuestionKey
  title: string
  why: string
  kind: 'choice' | 'select'
  options: { value: string | number; label: string }[]
  /** For long lists: the common answers as one-tap buttons above the dropdown. */
  quickPicks?: string[]
}

/** Most Xcel360 students are from these countries (every nationality answered by Dec 2026 was Nigeria). */
const COMMON_COUNTRIES = ['Nigeria', 'Ghana', 'Kenya', 'South Africa']

const YEAR = new Date().getFullYear()

export const QUESTIONS: QuickQuestionDef[] = [
  {
    key: 'nationality', title: 'Which country are you a citizen of?', kind: 'select',
    why: 'Most scholarships are only open to some nationalities. This hides the ones you can’t apply for.',
    options: PICKER_COUNTRIES.map((c) => ({ value: c, label: c })),
    quickPicks: COMMON_COUNTRIES,
  },
  {
    key: 'degreeClass', title: 'What class of degree do you have (or expect)?', kind: 'choice',
    why: 'Many scholarships ask for at least a Second Class Upper.',
    options: [
      { value: 'FIRST', label: 'First Class' }, { value: 'SECOND_UPPER', label: '2:1 (Second Upper)' },
      { value: 'SECOND_LOWER', label: '2:2 (Second Lower)' }, { value: 'THIRD', label: 'Third Class' }, { value: 'PASS', label: 'Pass' },
    ],
  },
  {
    key: 'birthYear', title: 'What year were you born?', kind: 'select',
    why: 'Some scholarships have age limits (for example, under 35).',
    options: Array.from({ length: 50 }, (_, i) => YEAR - 15 - i).map((y) => ({ value: y, label: String(y) })),
  },
  {
    key: 'fundingNeed', title: 'Do you need full funding?', kind: 'choice',
    why: 'We’ll put fully funded awards first if you need them.',
    options: [{ value: 'FULL', label: 'Yes, fully funded only' }, { value: 'PARTIAL_OK', label: 'Partial funding is fine' }],
  },
  {
    key: 'englishProof', title: 'How can you prove your English?', kind: 'choice',
    why: 'Some awards need IELTS or TOEFL; many accept a degree taught in English.',
    options: [
      { value: 'ENGLISH_MEDIUM', label: 'My degree was taught in English' }, { value: 'IELTS', label: 'IELTS' },
      { value: 'TOEFL', label: 'TOEFL' }, { value: 'DUOLINGO', label: 'Duolingo' }, { value: 'NONE', label: 'Not yet' },
    ],
  },
  {
    key: 'workYears', title: 'How many years of work experience do you have?', kind: 'choice',
    why: 'Awards like Chevening ask for at least 2 years.',
    options: [0, 1, 2, 3, 5, 8].map((n) => ({ value: n, label: n === 0 ? 'None yet' : n === 8 ? '8 or more' : n === 5 ? '5 to 7' : `${n} year${n === 1 ? '' : 's'}` })),
  },
  {
    key: 'startYear', title: 'When do you want to start?', kind: 'choice',
    why: 'So we show intakes that fit your plans.',
    options: [YEAR, YEAR + 1, YEAR + 2].map((y) => ({ value: y, label: String(y) })).concat([{ value: YEAR + 3, label: 'Later' }]),
  },
  {
    key: 'residenceCountry', title: 'Which country do you live in now?', kind: 'select',
    why: 'Some awards are for people living in a country, not citizens of it.',
    options: PICKER_COUNTRIES.map((c) => ({ value: c, label: c })),
    quickPicks: COMMON_COUNTRIES,
  },
  {
    key: 'jobSeeking', title: 'Are you also looking for work?', kind: 'choice',
    why: 'We’ll match jobs and internships to your profile too, and remind you before they close.',
    options: [
      { value: 'JOB', label: 'Yes, a job' }, { value: 'INTERNSHIP', label: 'Yes, an internship' },
      { value: 'BOTH', label: 'Either' }, { value: 'NOT_LOOKING', label: 'Not right now' },
    ],
  },
  {
    key: 'gender', title: 'Would you like to see awards for women?', kind: 'choice',
    why: 'Optional. Some scholarships are for women only.',
    options: [{ value: 'FEMALE', label: 'Yes, I’m a woman' }, { value: 'MALE', label: 'No, I’m a man' }, { value: 'PREFER_NOT', label: 'Prefer not to say' }],
  },
]

type Answerable = Partial<Record<QuestionKey, unknown>> & { skippedQuestions?: string[] | null; cgpa?: number | null }

/** The next unanswered, unskipped question, or null when there's nothing left to ask. */
export function nextQuestion(profile: Answerable | null | undefined): QuickQuestionDef | null {
  if (!profile) return null
  const skipped = new Set(profile.skippedQuestions ?? [])
  return QUESTIONS.find((q) => {
    if (skipped.has(q.key)) return false
    if (q.key === 'degreeClass' && profile.cgpa != null) return false
    const v = profile[q.key]
    return v === null || v === undefined || v === ''
  }) ?? null
}
