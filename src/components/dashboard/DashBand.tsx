import { cn } from '@/lib/utils'

/** Light blue band across the top of the student and admin home pages: message on the left, a card on the right. */
export default function DashBand({ top, children, aside }: { top?: React.ReactNode; children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <div className="relative isolate -mt-4 sm:-mt-6 lg:-mt-8 mb-7 py-6 lg:py-8 before:absolute before:inset-y-0 before:left-[-50vw] before:w-[200vw] before:-z-10 before:bg-brand-50">
      {top}
      <div className={cn('grid gap-6 items-center', aside && 'xl:grid-cols-[minmax(0,1fr)_440px] xl:gap-10')}>
        <div className="min-w-0">{children}</div>
        {aside}
      </div>
    </div>
  )
}
