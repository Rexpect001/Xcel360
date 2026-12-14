// Event registration question types, shared by the admin form builder, the
// public registration form and the register API.
//
// A question's `type` is a plain string column, so new types need no schema
// change. `options` carries the type-specific settings:
//   select / radio / checkbox  -> the choices; a choice named "Other" lets the
//                                 registrant type their own answer
//   scale                      -> [min, max, lowLabel, highLabel]
// Answers are stored as readable text: a checkbox answer joins the picked
// choices with "; ", an "Other" answer is saved as "Other: <their text>".

export const QUESTION_TYPES = [
  { value: 'text', label: 'Short answer' },
  { value: 'textarea', label: 'Paragraph' },
  { value: 'radio', label: 'Multiple choice' },
  { value: 'checkbox', label: 'Checkboxes' },
  { value: 'select', label: 'Dropdown' },
  { value: 'scale', label: 'Linear scale (e.g. 1-5)' },
] as const

export const CHOICE_TYPES = ['select', 'radio', 'checkbox']
export const OTHER_OPTION = 'Other'
export const MULTI_SEPARATOR = '; '

export interface ScaleConfig {
  min: number
  max: number
  lowLabel: string
  highLabel: string
}

export function parseScale(options: string[] | null | undefined): ScaleConfig {
  const min = Number.parseInt(options?.[0] ?? '', 10)
  const max = Number.parseInt(options?.[1] ?? '', 10)
  const safeMin = min === 0 || min === 1 ? min : 1
  const safeMax = Number.isFinite(max) && max > safeMin && max <= 10 ? max : 5
  return {
    min: safeMin,
    max: safeMax,
    lowLabel: options?.[2]?.trim() ?? '',
    highLabel: options?.[3]?.trim() ?? '',
  }
}

export function scaleToOptions(s: ScaleConfig): string[] {
  return [String(s.min), String(s.max), s.lowLabel.trim(), s.highLabel.trim()]
}

/** Normalise what an admin saved, so a question can never hold unusable settings. */
export function cleanQuestionOptions(type: string, options: unknown): string[] {
  const list = Array.isArray(options) ? options.map((o) => String(o ?? '')) : []
  if (type === 'scale') return scaleToOptions(parseScale(list))
  if (CHOICE_TYPES.includes(type)) {
    // A checkbox answer joins choices with "; ", so a choice may not contain one.
    const tidy = (o: string) => (type === 'checkbox' ? o.replace(/;\s*/g, ', ') : o).trim()
    return Array.from(new Set(list.map(tidy).filter(Boolean)))
  }
  return []
}

const isOther = (choice: string) => choice === OTHER_OPTION || choice.startsWith(`${OTHER_OPTION}: `)

/**
 * Checks one answer against its question. Returns an error message, or null
 * when the answer is acceptable. An empty answer is only checked for `required`.
 */
export function validateAnswer(
  q: { label: string; type: string; options: string[]; required: boolean },
  raw: unknown
): string | null {
  const answer = typeof raw === 'string' ? raw.trim() : ''
  if (!answer) return q.required ? `"${q.label}" is required` : null
  if (answer.length > 5000) return `"${q.label}" is too long`

  const allowsOther = q.options.includes(OTHER_OPTION)
  const validChoice = (c: string) =>
    isOther(c) ? allowsOther && c !== OTHER_OPTION : q.options.includes(c)

  if (q.type === 'scale') {
    const { min, max } = parseScale(q.options)
    const n = Number(answer)
    if (!Number.isInteger(n) || n < min || n > max) return `Pick a number from ${min} to ${max} for "${q.label}"`
  } else if (q.type === 'select' || q.type === 'radio') {
    if (!validChoice(answer)) return `Pick one of the listed answers for "${q.label}"`
  } else if (q.type === 'checkbox') {
    const picked = answer.split(MULTI_SEPARATOR).map((c) => c.trim()).filter(Boolean)
    if (!picked.length || !picked.every(validChoice)) return `Pick from the listed answers for "${q.label}"`
  }
  return null
}
