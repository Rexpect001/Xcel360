import type { ImportNote } from '@/lib/import-rows'

/** What the sheet leaves out, shown before anything is saved. */
export default function ImportNotes({ notes }: { notes: ImportNote[] }) {
  if (!notes.length) return null
  return (
    <section>
      <h3 className="text-sm font-bold text-ink-900">Check these</h3>
      <ul className="mt-2 max-h-56 space-y-1 overflow-y-auto rounded-xl border border-surface-200 p-2">
        {notes.map((n) => (
          <li key={n.text}>
            <details className="rounded-lg px-2 py-1.5 text-sm text-ink-800 open:bg-surface-50">
              <summary className="cursor-pointer">{n.text}: <strong>{n.titles.length}</strong></summary>
              <ul className="mt-1 space-y-0.5 pl-4 text-ink-600">
                {n.titles.slice(0, 50).map((t, i) => <li key={i} className="break-words">{t}</li>)}
                {n.titles.length > 50 && <li>and {n.titles.length - 50} more</li>}
              </ul>
            </details>
          </li>
        ))}
      </ul>
    </section>
  )
}
