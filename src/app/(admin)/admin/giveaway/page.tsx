import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { requireAdmin } from '@/lib/auth'
import GiveawayManager from '@/components/admin/GiveawayManager'

export const metadata: Metadata = { title: 'Giveaways' }

export default async function GiveawayAdminPage() {
  try { await requireAdmin('/giveaway') } catch { redirect('/admin') }
  return <GiveawayManager />
}
