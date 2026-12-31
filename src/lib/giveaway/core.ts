import { z } from 'zod'

/** Giveaway rules with no database in them, shared by the page, the admin form and the tests. */
export const MAX_TRIES = 3
export const MAX_PRIZES = 6

export interface Question { q: string; options: string[]; answer: number }
export type GiveawayState = 'soon' | 'open' | 'closed'

export const stateOf = (g: { startsAt: Date; endsAt: Date }, now = new Date()): GiveawayState =>
  now < g.startsAt ? 'soon' : now >= g.endsAt ? 'closed' : 'open'

/** Gmail ignores dots and anything after a plus, so all of those are one inbox and one entry. */
export function emailKey(email: string): string {
  const [name, domain] = email.trim().toLowerCase().split('@')
  const plain = name.split('+')[0]
  return /^(gmail|googlemail)\.com$/.test(domain) ? `${plain.replace(/\./g, '')}@gmail.com` : `${plain}@${domain}`
}

/** Digits with the country code. A Nigerian number may be typed as 0803... Null when it can't be a phone number. */
export function phoneKey(phone: string): string | null {
  let d = phone.replace(/\D/g, '').replace(/^00/, '')
  if (/^0\d{10}$/.test(d)) d = `234${d.slice(1)}`
  else if (/^2340\d{10}$/.test(d)) d = `234${d.slice(4)}`
  return /^[1-9]\d{9,14}$/.test(d) ? d : null
}

export const EntryForm = z.object({
  fullName: z.string().trim().max(80).transform((s) => s.replace(/\s+/g, ' '))
    .refine((s) => /^[\p{L}\p{M}'’.\- ]+$/u.test(s) && !/\.\p{L}{2}/u.test(s) && s.split(' ').filter((w) => /\p{L}{2,}/u.test(w)).length >= 2, 'Enter your real first name and surname'),
  email: z.string().trim().max(120).email('Enter a correct email address'),
  phone: z.string().trim().max(30).refine((s) => phoneKey(s) !== null, 'Enter a correct phone number. Outside Nigeria, start with your country code.'),
  agree: z.literal(true, { errorMap: () => ({ message: 'Tick the box to agree before you continue' }) }),
})

export const grade = (questions: Question[], answers: number[]) => questions.filter((q, i) => answers[i] === q.answer).length

/** Which prize a winning spin gets: likelier the more of it are left. `roll` is from 0 up to the number left. */
export function pickPrize<P extends { quantity: number; won: number }>(prizes: P[], roll: number): P | null {
  for (const p of prizes) {
    const left = Math.max(0, p.quantity - p.won)
    if (roll < left) return p
    roll -= left
  }
  return null
}

const day = z.string().datetime({ offset: true, message: 'Choose the date and time' })
export const GiveawayForm = z.object({
  title: z.string().trim().min(3, 'Give the giveaway a name').max(80),
  intro: z.string().trim().min(3, 'Write a short introduction').max(400),
  startsAt: day, endsAt: day,
  winChance: z.number({ message: 'Enter the chance of winning' }).min(0.1, 'The chance must be at least 0.1%').max(100, 'The chance can be 100% at most'),
  passMark: z.number().int().min(1, 'People need at least 1 correct answer'),
  questions: z.array(z.object({
    q: z.string().trim().min(3, 'A question is empty').max(200),
    options: z.array(z.string().trim().min(1, 'An answer is empty').max(120)).min(2, 'Each question needs at least 2 answers').max(5),
    answer: z.number().int().min(0),
  }).refine((x) => x.answer < x.options.length, 'Choose the correct answer for each question')).min(1, 'Add at least one question').max(10),
  prizes: z.array(z.object({
    id: z.string().max(40).optional(),
    label: z.string().trim().min(2, 'Name each prize').max(28, 'Keep prize names under 28 letters so they fit on the wheel'),
    quantity: z.number({ message: 'Enter how many of each prize' }).int().min(1, 'Enter how many of each prize').max(10000),
  })).min(1, 'Add at least one prize').max(MAX_PRIZES),
}).refine((g) => new Date(g.endsAt) > new Date(g.startsAt), 'The end must be after the start')
  .refine((g) => g.passMark <= g.questions.length, 'The pass mark is higher than the number of questions')
export type GiveawayInput = z.input<typeof GiveawayForm>

export const STARTER_QUESTIONS: Question[] = [
  { q: 'What does a “fully funded” scholarship usually cover?', options: ['Only the application fee', 'Tuition and living costs', 'Only textbooks'], answer: 1 },
  { q: 'What does SOP mean in an application?', options: ['Statement of Purpose', 'School of Physics', 'Student Office Pass'], answer: 0 },
  { q: 'Someone asks you to pay money to “release” a scholarship you won. What should you do?', options: ['Pay quickly', 'Ask for a discount', 'Do not pay. It is very likely a scam'], answer: 2 },
  { q: 'Who is the best person to write your recommendation letter?', options: ['A famous person you have never met', 'A lecturer or supervisor who knows your work', 'Your best friend'], answer: 1 },
  { q: 'What should you check first before you apply?', options: ['Whether you meet the requirements', 'The colour of the website', 'How many people like it on social media'], answer: 0 },
]
