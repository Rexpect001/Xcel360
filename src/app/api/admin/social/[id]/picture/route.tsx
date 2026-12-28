import { ImageResponse } from 'next/og'
import { readFile } from 'fs/promises'
import path from 'path'
import { requireAdmin } from '@/lib/auth'
import prisma from '@/lib/prisma'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const THEMES = [
  { bg: '#1a4880', ink: '#ffffff', soft: '#dbeaf8', circle: '#2266b1', bar: '#ffffff', barInk: '#163b67', logo: 'xcel-white' },
  { bg: '#eef5fc', ink: '#131c2b', soft: '#3a4a61', circle: '#cfe3f7', bar: '#2266b1', barInk: '#ffffff', logo: 'xcel-blue' },
  { bg: '#2266b1', ink: '#ffffff', soft: '#eef5fc', circle: '#3b84d1', bar: '#0e2643', barInk: '#ffffff', logo: 'xcel-white' },
  { bg: '#ffffff', ink: '#163b67', soft: '#3a4a61', circle: '#dbeaf8', bar: '#163b67', barInk: '#ffffff', logo: 'xcel-blue' },
]

const file = (...p: string[]) => readFile(path.join(process.cwd(), ...p))

/** The square picture that goes with a post (1080 x 1080). */
export async function GET(_req: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  try { await requireAdmin('/social') } catch { return new Response('Forbidden', { status: 403 }) }
  const post = await prisma.socialPost.findUnique({ where: { id: params.id } })
  if (!post) return new Response('Not found', { status: 404 })
  const t = THEMES[post.slot % THEMES.length]
  const [medium, bold, logo] = await Promise.all([
    file('src/lib/social/fonts/SpaceGrotesk-500.ttf'), file('src/lib/social/fonts/SpaceGrotesk-700.ttf'), file(`public/brand/${t.logo}.png`),
  ])
  const n = post.headline.length
  const deadline = post.deadline.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })

  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', padding: 76, background: t.bg, color: t.ink, fontFamily: 'Space Grotesk', fontWeight: 500, position: 'relative' }}>
        <div style={{ position: 'absolute', right: -250, top: -250, width: 760, height: 760, borderRadius: 760, background: t.circle }} />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={`data:image/png;base64,${logo.toString('base64')}`} alt="" height={50} style={{ alignSelf: 'flex-start' }} />
        <div style={{ marginTop: 'auto', fontSize: 36, color: t.soft }}>{post.kicker}</div>
        <div style={{ marginTop: 12, fontSize: n > 60 ? 60 : n > 40 ? 72 : 86, fontWeight: 700, lineHeight: 1.06, letterSpacing: '-0.025em' }}>{post.headline}</div>
        <div style={{ marginTop: 26, fontSize: 39, lineHeight: 1.35, color: t.soft }}>{post.line}</div>
        <div style={{ marginTop: 52, display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: t.bar, color: t.barInk, borderRadius: 28, padding: '28px 38px' }}>
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <div style={{ fontSize: 31 }}>Apply by</div>
            <div style={{ fontSize: 45, fontWeight: 700, lineHeight: 1.2 }}>{deadline}</div>
          </div>
          <div style={{ fontSize: 32, fontWeight: 700 }}>thexcel360.com</div>
        </div>
      </div>
    ),
    {
      width: 1080, height: 1080,
      fonts: [{ name: 'Space Grotesk', data: medium, weight: 500 }, { name: 'Space Grotesk', data: bold, weight: 700 }],
      headers: { 'Cache-Control': 'private, max-age=86400' }, // the page adds ?v= when the post changes
    },
  )
}
