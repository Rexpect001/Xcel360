'use client'
import { usePathname } from 'next/navigation'
import XcelLoader from '@/components/ui/XcelLoader'

export default function Loading() {
  const listings = ['/dashboard', '/dashboard/saved'].includes(usePathname())
  return <XcelLoader variant="page" label={listings ? 'Finding your scholarships' : 'Getting your page ready'} />
}
