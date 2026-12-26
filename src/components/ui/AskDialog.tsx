'use client'
import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore } from 'react'
import { cn } from '@/lib/utils'

interface AskOptions {
  /** Smaller text under the title: what happens next. Line breaks are kept. */
  details?: string
  /** Label of the button that goes ahead, e.g. "Delete". */
  yes?: string
  no?: string
  /** Red button, and Cancel gets the focus so Enter can't delete by accident. */
  danger?: boolean
}
interface Ask extends AskOptions {
  id: number
  title: string
  input?: { initial: string; placeholder?: string }
  done: (answer: string | null) => void
}

// Kept outside React so any click handler can ask. Questions show one at a time.
const NONE: Ask[] = []
let queue: Ask[] = NONE
let nextId = 1
const listeners = new Set<() => void>()
const set = (q: Ask[]) => { queue = q; listeners.forEach((l) => l()) }
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }

/** Xcel360-styled replacement for window.confirm: `if (!(await askConfirm('Delete this post?'))) return`. */
export function askConfirm(title: string, options: AskOptions = {}): Promise<boolean> {
  return new Promise((resolve) => set([...queue, { ...options, id: nextId++, title, done: (a) => resolve(a !== null) }]))
}

/** Xcel360-styled replacement for window.prompt. Resolves to null when cancelled. */
export function askText(title: string, { initial = '', placeholder, ...options }: AskOptions & { initial?: string; placeholder?: string } = {}): Promise<string | null> {
  return new Promise((resolve) => set([...queue, { ...options, id: nextId++, title, input: { initial, placeholder }, done: resolve }]))
}

/** Draws the current question. Mounted once, in the root layout. */
export default function AskDialog() {
  const ask = useSyncExternalStore(subscribe, () => queue, () => NONE)[0]
  return ask ? <Panel key={ask.id} ask={ask} /> : null
}

function Panel({ ask }: { ask: Ask }) {
  const id = useId()
  const [text, setText] = useState(ask.input?.initial ?? '')
  const box = useRef<HTMLFormElement>(null)
  const first = useRef<HTMLElement | null>(null)

  const close = useCallback((answer: string | null) => {
    if (queue[0]?.id !== ask.id) return
    set(queue.slice(1))
    ask.done(answer)
  }, [ask])

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    first.current?.focus()
    // Capture phase: Escape must close this question only, not a pop-up open behind it
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); close(null) }
      if (e.key !== 'Tab' || !box.current) return
      const items = Array.from(box.current.querySelectorAll<HTMLElement>('input, button'))
      const end = e.shiftKey ? items[0] : items[items.length - 1]
      if (document.activeElement === end || !box.current.contains(document.activeElement)) {
        e.preventDefault()
        ;(e.shiftKey ? items[items.length - 1] : items[0]).focus()
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      document.body.style.overflow = overflow
      before?.focus?.()
    }
  }, [close])

  const button = 'inline-flex min-h-[44px] items-center justify-center rounded-xl px-5 text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2'
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-ink-950/40 backdrop-blur-[2px] animate-fade-in" onClick={() => close(null)} />
      <form
        ref={box}
        role={ask.input ? 'dialog' : 'alertdialog'}
        aria-modal="true"
        aria-labelledby={`${id}t`}
        aria-describedby={ask.details ? `${id}d` : undefined}
        onSubmit={(e) => { e.preventDefault(); e.stopPropagation(); close(text) }}
        className="relative w-full max-w-md max-h-[90vh] overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl ring-1 ring-ink-900/5 animate-pop-in"
      >
        <h2 id={`${id}t`} className="text-xl font-bold text-ink-900 break-words">{ask.title}</h2>
        {ask.details && <p id={`${id}d`} className="mt-2 whitespace-pre-line break-words text-sm leading-relaxed text-ink-500">{ask.details}</p>}
        {ask.input && (
          <input
            ref={(el) => { first.current = el }}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={ask.input.placeholder}
            aria-labelledby={`${id}t`}
            className="mt-4 w-full rounded-xl border border-surface-200 bg-white px-4 py-3 text-sm text-ink-900 placeholder:text-ink-400 focus:border-transparent focus:outline-none focus:ring-2 focus:ring-brand-500"
          />
        )}
        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" ref={(el) => { if (ask.danger && !ask.input) first.current = el }} onClick={() => close(null)}
            className={cn(button, 'bg-surface-50 text-ink-700 ring-1 ring-surface-200 hover:bg-surface-100')}>
            {ask.no ?? 'Cancel'}
          </button>
          <button type="submit" ref={(el) => { if (!ask.danger && !ask.input) first.current = el }}
            className={cn(button, ask.danger ? 'bg-danger-600 text-white hover:bg-danger-700' : 'bg-brand-600 text-white hover:bg-brand-700')}>
            {ask.yes ?? 'OK'}
          </button>
        </div>
      </form>
    </div>
  )
}
