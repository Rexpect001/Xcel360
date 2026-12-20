import { cn } from '@/lib/utils'

/**
 * Flat Santa cap drawn to sit on the brand marks. Position it with `className`
 * (absolute, a width, a tilt); the fur outline keeps it visible on white.
 */
export default function SantaCap({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 120 100"
      aria-hidden
      className={cn('pointer-events-none block h-auto overflow-visible', className)}
    >
      <path d="M16 78 C 20 42, 42 14, 72 11 C 92 9, 105 22, 107 42 L 99 44 C 95 32, 88 28, 81 32 C 85 48, 87 62, 88 78 Z" fill="#D7263D" />
      <path d="M60 14 C 74 10, 90 12, 99 24 C 103 30, 106 36, 107 42 L 99 44 C 95 32, 88 28, 81 32 C 85 48, 87 62, 88 78 L 72 78 C 72 56, 68 32, 60 14 Z" fill="#A81C30" />
      <rect x="6" y="70" width="92" height="22" rx="11" fill="#FFFFFF" stroke="#B8D4F1" strokeWidth="2.5" />
      <circle cx="104" cy="46" r="11" fill="#FFFFFF" stroke="#B8D4F1" strokeWidth="2.5" />
    </svg>
  )
}
