import { cn } from '@/lib/utils'

/**
 * The one loading screen for signed-in pages: the X mark inside a turning ring.
 * page   - a whole page is on its way: the mark over faint listing cards
 * block  - part of a page (a table or list) is loading
 * screen - nothing is on screen yet, e.g. right after signing in
 * It fades in after a short pause, so quick loads do not flash. Styles: .xl-* in globals.css.
 */
export default function XcelLoader({ variant = 'block', label = 'Loading', className }: {
  variant?: 'page' | 'block' | 'screen'
  label?: string
  className?: string
}) {
  const mark = (
    <div className="flex flex-col items-center gap-4" role="status">
      <span className={cn('xl-ring', variant === 'block' && 'xl-ring-sm')} aria-hidden>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/x-blue.png" alt="" className="xl-mark" />
      </span>
      <span className={cn('text-sm font-semibold text-brand-700', variant === 'block' && 'sr-only')}>{label}</span>
    </div>
  )

  if (variant === 'screen') return <div className={cn('xl-in flex min-h-screen items-center justify-center bg-surface-50', className)}>{mark}</div>
  if (variant === 'block') return <div className={cn('xl-in flex justify-center py-14', className)}>{mark}</div>

  return (
    <div className={cn('xl-in relative', className)}>
      <div aria-hidden className="opacity-50">
        <div className="xl-bar h-7 w-52 max-w-[60%]" />
        <div className="xl-bar mt-3 h-3.5 w-72 max-w-[80%]" />
        <div className="mt-6 grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className={cn('rounded-2xl border border-surface-200 bg-white p-5', i > 1 && 'hidden sm:block', i > 3 && 'sm:hidden xl:block')}>
              <div className="flex gap-3">
                <div className="xl-bar h-10 w-10 !rounded-xl shrink-0" />
                <div className="flex-1"><div className="xl-bar h-3 w-3/5" /><div className="xl-bar mt-2 h-4 w-24" /></div>
              </div>
              <div className="xl-bar mt-5 h-4 w-11/12" />
              <div className="xl-bar mt-2 h-4 w-3/5" />
              <div className="mt-5 h-24 rounded-xl border border-surface-100 bg-surface-50" />
            </div>
          ))}
        </div>
      </div>
      {/* Centred in the part of the page people can see, not in the full height of the cards */}
      <div className="xl-veil absolute inset-0 flex justify-center pt-[24vh]"><div>{mark}</div></div>
    </div>
  )
}
