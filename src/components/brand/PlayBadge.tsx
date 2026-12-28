import { cn } from '@/lib/utils'

export const PLAY_LISTING = 'https://play.google.com/store/apps/details?id=com.thexcel360.app'

/** The Play listing, tagged so Play Console shows which page an install came from. */
export function playUrl(placement: string) {
  return `${PLAY_LISTING}&referrer=${encodeURIComponent(`utm_source=thexcel360.com&utm_medium=${placement}`)}`
}

/** Google's official badge. Do not recolour or redraw it (Google Play brand rules). */
export default function PlayBadge({ placement, className, imgClassName }: { placement: string; className?: string; imgClassName?: string }) {
  return (
    <a href={playUrl(placement)} target="_blank" rel="noopener noreferrer" className={cn('inline-block rounded-lg transition-opacity hover:opacity-90', className)}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/brand/google-play-badge.png" alt="Get it on Google Play" width={564} height={168} className={cn('h-14 w-auto sm:h-16', imgClassName)} />
    </a>
  )
}
