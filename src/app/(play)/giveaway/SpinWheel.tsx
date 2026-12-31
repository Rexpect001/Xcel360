'use client'

import { useEffect, useRef, useState } from 'react'

type Prize = { id: string; label: string }
const LOSE = 'Try again next time'
const SPIN_MS = 5000
const TURNS = 6
const WIN_FILL = ['#2266b1', '#163b67', '#1a4880']

/** Prizes and "try again" take turns round the wheel, at least 8 slices. */
function slicesOf(prizes: Prize[]): { id: string | null; label: string }[] {
  const once = prizes.flatMap((p) => [{ id: p.id as string | null, label: p.label }, { id: null, label: LOSE }])
  const out = [...once]
  while (out.length < 8) out.push(...once)
  return out
}

const at = (deg: number, r: number) => { const a = ((deg - 90) * Math.PI) / 180; return `${(200 + r * Math.cos(a)).toFixed(2)} ${(200 + r * Math.sin(a)).toFixed(2)}` }

/** Break a label into at most two lines so it fits on its slice. */
function lines(label: string): string[] {
  if (label.length <= 13) return [label]
  const words = label.split(' ')
  let best = [label], width = Infinity
  for (let i = 1; i < words.length; i++) {
    const pair = [words.slice(0, i).join(' '), words.slice(i).join(' ')]
    const w = Math.max(...pair.map((l) => l.length))
    if (w < width) { best = pair; width = w }
  }
  return best
}

/** Turns to the result the server decided. `result` is undefined until it is known, and null for no prize. */
export default function SpinWheel({ prizes, result, onStopped }: { prizes: Prize[]; result: string | null | undefined; onStopped: () => void }) {
  const slices = slicesOf(prizes)
  const size = 360 / slices.length
  const [turn, setTurn] = useState(0)
  const stopped = useRef(onStopped)
  stopped.current = onStopped

  useEffect(() => {
    if (result === undefined) return
    const fits = slices.flatMap((s, i) => (s.id === result ? [i] : []))
    const target = fits[Math.floor(Math.random() * fits.length)] ?? slices.findIndex((s) => s.id === null)
    // Stop anywhere inside the slice, not always in its middle
    const inside = (Math.random() - 0.5) * size * 0.6
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    setTurn((still ? 0 : TURNS * 360) - (target + 0.5) * size + inside)
    const t = setTimeout(() => stopped.current(), still ? 300 : SPIN_MS + 300)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [result])

  return (
    <div className="relative mx-auto w-full max-w-[400px]" aria-hidden="true">
      <svg viewBox="0 0 44 40" className="absolute -top-3 left-1/2 z-10 w-10 -translate-x-1/2"><path d="M22 38 6 8a5 5 0 0 1 4.5-7h23A5 5 0 0 1 38 8Z" fill="#131c2b" stroke="#fff" strokeWidth="3" /></svg>
      <svg viewBox="0 0 400 400" className="block w-full motion-safe:transition-transform" style={{ transform: `rotate(${turn}deg)`, transitionDuration: `${SPIN_MS}ms`, transitionTimingFunction: 'cubic-bezier(.12,.72,.12,1)' }}>
        <circle cx="200" cy="200" r="198" fill="#163b67" />
        {slices.map((s, i) => {
          const from = i * size, mid = from + size / 2
          const text = lines(s.label)
          const long = Math.max(...text.map((l) => l.length))
          return (
            <g key={i}>
              <path d={`M200 200 L${at(from, 186)} A186 186 0 0 1 ${at(from + size, 186)} Z`} fill={s.id ? WIN_FILL[(i / 2) % WIN_FILL.length] : '#eef5fc'} stroke="#fff" strokeWidth="2" />
              {/* Written along the slice, starting near the rim */}
              <text transform={`rotate(${mid - 90} 200 200)`} x="364" y="200" textAnchor="end" fontSize={long > 16 ? 13 : 15.5} fontWeight={s.id ? 700 : 600} fill={s.id ? '#fff' : '#253144'}>
                {text.map((l, n) => <tspan key={n} x="364" dy={n === 0 ? (text.length > 1 ? '-0.25em' : '0.35em') : '1.15em'}>{l}</tspan>)}
              </text>
            </g>
          )
        })}
        <circle cx="200" cy="200" r="34" fill="#fff" />
        <image href="/brand/x-blue.png" x="180" y="180" width="40" height="40" preserveAspectRatio="xMidYMid meet" />
      </svg>
    </div>
  )
}
