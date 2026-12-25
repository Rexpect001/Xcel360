'use client'

import { useState } from 'react'
import Image from 'next/image'
import { Pause, Play } from 'lucide-react'
import type { TeamMember } from '@/data/team'
import { cn } from '@/lib/utils'

const TILT = ['-rotate-2', 'rotate-1', '-rotate-1', 'rotate-2']
const LIFT = ['mt-6', 'mt-0', 'mt-3', 'mt-8']
// The row repeats so it can loop without a gap, even on very wide screens
const COPIES = [0, 1, 2]
// With fewer people the loop would show the same faces side by side, so the row stays still
const MOVING_FROM = 5

/** A row of team cards: still and centred for a few people (swipe on phones), slowly moving from five. Pauses on hover and with the button; still (and scrollable) for reduced motion. */
export default function TeamSection({ team }: { team: TeamMember[] }) {
  const [paused, setPaused] = useState(false)
  const moving = team.length >= MOVING_FROM
  return (
    <section aria-labelledby="team-heading" className="pb-16 overflow-hidden">
      <div className="max-w-4xl mx-auto px-4 flex items-end justify-between gap-6">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-brand-600 mb-2">Our team</p>
          <h2 id="team-heading" className="text-2xl md:text-3xl font-bold text-gray-900">The people behind Xcel360</h2>
        </div>
        {moving && (
          <button
            type="button"
            onClick={() => setPaused((p) => !p)}
            aria-label={paused ? 'Play the moving team row' : 'Pause the moving team row'}
            className="motion-reduce:hidden shrink-0 h-10 w-10 rounded-full border border-gray-200 text-brand-700 flex items-center justify-center hover:bg-brand-50 transition-colors"
          >
            {paused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
          </button>
        )}
      </div>

      {moving ? (
        <div className="team-row mt-6">
          <div className="team-track" style={paused ? { animationPlayState: 'paused' } : undefined}>
            {COPIES.map((copy) => (
              <ul key={copy} aria-hidden={copy > 0 || undefined} className={cn('flex items-start gap-5 pr-5 shrink-0', copy > 0 && 'motion-reduce:hidden')}>
                {team.map((m, i) => <TeamCard key={m.name} member={m} index={i} />)}
              </ul>
            ))}
          </div>
        </div>
      ) : (
        <div className="mt-6 overflow-x-auto pt-3 pb-6">
          <ul className="flex items-start gap-5 w-max mx-auto px-6">
            {team.map((m, i) => <TeamCard key={m.name} member={m} index={i} />)}
          </ul>
        </div>
      )}
    </section>
  )
}

function TeamCard({ member, index }: { member: TeamMember; index: number }) {
  return (
    <li className={cn('relative w-56 h-72 sm:w-64 sm:h-80 shrink-0 rounded-3xl overflow-hidden shadow-lg shadow-brand-900/10', TILT[index % 4], LIFT[index % 4], index % 2 ? 'bg-brand-700' : 'bg-brand-600')}>
      <svg aria-hidden viewBox="0 0 256 320" preserveAspectRatio="none" className="absolute inset-0 h-full w-full text-white/15" fill="none" stroke="currentColor">
        {[40, 75, 110, 145, 180, 215, 250, 285].map((y) => <path key={y} d={`M-10 ${y} C 50 ${y - 26}, 90 ${y + 26}, 140 ${y} S 220 ${y - 26}, 270 ${y + 6}`} />)}
      </svg>
      <div className="absolute inset-x-0 bottom-0 h-[74%]">
        <Image src={member.photo} alt={`${member.name}, ${member.role}`} fill sizes="260px" className="object-contain object-bottom" />
      </div>
      <div className="relative p-5">
        <p className="font-bold text-white text-lg leading-tight">{member.name}</p>
        <p className="text-sm text-brand-100">{member.role}</p>
      </div>
    </li>
  )
}
