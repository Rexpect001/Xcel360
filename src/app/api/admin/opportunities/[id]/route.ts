export const dynamic = 'force-dynamic'
import { NextRequest, NextResponse } from 'next/server'
import { requireAdmin } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { parseDeadline } from '@/lib/utils'
import { revalidateOpportunityPages } from '@/lib/revalidate-opportunities'
import { FieldError, listingFields } from '@/lib/security/admin-fields'

export async function PATCH(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  try {
    await requireAdmin('/opportunities')
    const fields: ReturnType<typeof listingFields> & { eligibilityParsedAt?: null } = listingFields(await req.json())

    // A year-less date ("15 March") reads as 2001; give it the right year
    if (fields.deadline) {
      fields.deadline = parseDeadline(fields.deadline)
    }

    // Edited eligibility text: the daily job reads the rules again
    if ('eligibility' in fields || 'description' in fields) {
      const before = await prisma.opportunity.findUnique({ where: { id: params.id }, select: { eligibility: true, description: true } })
      if (before && (('eligibility' in fields && fields.eligibility !== before.eligibility) || ('description' in fields && fields.description !== before.description))) {
        fields.eligibilityParsedAt = null
      }
    }

    const opp = await prisma.opportunity.update({ where: { id: params.id }, data: fields })
    revalidateOpportunityPages()
    return NextResponse.json(opp)
  } catch (e: any) {
    console.error('[OPPORTUNITY PATCH ERROR]', e?.message)
    if (e?.message === 'Forbidden' || e?.message === 'Unauthorized') return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    return NextResponse.json({ error: e instanceof FieldError ? e.message : 'Failed to update' }, { status: 400 })
  }
}

export async function DELETE(_req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  try {
    await requireAdmin('/opportunities')
    await prisma.opportunity.delete({ where: { id: params.id } })
    revalidateOpportunityPages()
    return NextResponse.json({ ok: true })
  } catch {
    return NextResponse.json({ error: 'Error' }, { status: 400 })
  }
}
