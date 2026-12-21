export const dynamic = 'force-dynamic'
import { NextResponse } from 'next/server'
import prisma from '@/lib/prisma'

/**
 * Deploy health check (the workflow calls it after each deploy and rolls back on failure).
 * Reads one row from core tables with every column, so it fails not only when the database
 * is unreachable but also when the code expects a column the database doesn't have - the
 * "deployed before db push" outage. The old check (/api/auth/providers) never touched the DB.
 * Gives no details on failure; the server log has them.
 */
export async function GET() {
  try {
    await Promise.all([
      prisma.user.findFirst(),
      prisma.profile.findFirst(),
      prisma.opportunity.findFirst(),
      prisma.notification.findFirst(),
      prisma.creditEntry.findFirst(),
    ])
    return NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    console.error('[health] database check failed', error)
    return NextResponse.json({ ok: false }, { status: 503, headers: { 'Cache-Control': 'no-store' } })
  }
}
