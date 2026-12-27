import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { requireAdmin } from '@/lib/auth'
import SocialPlan from '@/components/admin/SocialPlan'

export const metadata: Metadata = { title: 'Social Manager' }

export default async function SocialManagerPage() {
  try { await requireAdmin('/social') } catch { redirect('/admin') }
  return <SocialPlan />
}
