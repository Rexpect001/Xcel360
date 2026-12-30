import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { requireAdmin } from '@/lib/auth'
import Finder from '@/components/admin/Finder'

export const metadata: Metadata = { title: 'Opportunity Finder' }

export default async function FinderPage() {
  const session = await requireAdmin('/discover').catch(() => null)
  if (!session) redirect('/admin')
  return <Finder isAdmin={session.user.role === 'ADMIN'} />
}
