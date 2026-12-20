/**
 * "Since 2023" wrap (Dec 2026): what we started with, what the numbers say, where we
 * are going, and the ask. Keywords and big numbers, few words. Figures come from the
 * live /impact page (Admin > Impact Page); update both together.
 */
import React from 'react'
import { interpolate, Easing } from 'remotion'
import { useCurrentFrame } from './time'
import {
  TabletSmartphone, Award, BookOpenCheck, CalendarDays, FileCheck2, Globe, GraduationCap, Handshake, Mail, MessageCircle,
  Plane, Smartphone, Sparkles, Trophy, Users, CirclePlay, BadgeCheck, Ticket,
} from 'lucide-react'
import { c, display, sans } from './theme'
import { Heading, Panel, pop, rise, useIn } from './ui'
import { Outro, clamp, useLand } from './kit'
import type { Scene } from './Video'

const fmt = (n: number) => n.toLocaleString('en-US')

/** Number that counts up from 0 between two design frames. */
function useCountUp(to: number, from: number, dur = 34) {
  const frame = useCurrentFrame()
  return Math.round(to * interpolate(frame, [from, from + dur], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) }))
}

const Kicker: React.FC<{ children: React.ReactNode; dark?: boolean; style?: React.CSSProperties }> = ({ children, dark, style }) => (
  <div style={{ fontFamily: sans, fontWeight: 800, fontSize: 22, letterSpacing: '0.22em', textTransform: 'uppercase', color: dark ? c.accent200 : c.brand600, ...style }}>{children}</div>
)

/** Big counted number with an icon and a two-or-three word label. */
const Stat: React.FC<{ Icon: React.FC<{ size?: number; color?: string }>; value: number; prefix?: string; suffix?: string; label: string; at: number; tone?: string; width?: number }> = ({
  Icon, value, prefix = '', suffix = '', label, at, tone = c.brand600, width = 270,
}) => {
  const n = useCountUp(value, at + 6)
  return (
    <Panel style={{ width, padding: '26px 24px', borderRadius: 26, textAlign: 'center', ...pop(useLand(at)) }}>
      <span style={{ margin: '0 auto', width: 60, height: 60, borderRadius: 20, background: c.brand50, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon size={30} color={tone} /></span>
      <div style={{ fontFamily: display, fontWeight: 800, fontSize: 64, color: tone, lineHeight: 1.05, marginTop: 14, letterSpacing: '-0.03em' }}>{prefix}{fmt(n)}{suffix}</div>
      <div style={{ fontFamily: sans, fontWeight: 700, fontSize: 20, color: c.ink700, marginTop: 6 }}>{label}</div>
    </Panel>
  )
}

/* 1. Hook: 2023 -> 2026 */
const Hook: React.FC = () => {
  const frame = useCurrentFrame()
  const year = Math.round(interpolate(frame, [26, 70], [2023, 2026], { ...clamp, easing: Easing.inOut(Easing.cubic) }))
  const plane = interpolate(frame, [20, 80], [0, 1], { ...clamp, easing: Easing.inOut(Easing.cubic) })
  return (
    <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 22 }}>
      <Kicker dark style={rise(useIn(0), 16)}>Since 2023</Kicker>
      <div style={{ display: 'flex', alignItems: 'center', gap: 28, ...pop(useIn(6)) }}>
        <span style={{ fontFamily: display, fontWeight: 800, fontSize: 150, color: c.white, letterSpacing: '-0.04em' }}>2023</span>
        <div style={{ position: 'relative', width: 240, height: 6, background: 'rgba(255,255,255,0.18)', borderRadius: 9 }}>
          <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${plane * 100}%`, background: c.accent200, borderRadius: 9 }} />
          <Plane size={44} color={c.white} style={{ position: 'absolute', top: -20, left: `calc(${plane * 100}% - 22px)` }} />
        </div>
        <span style={{ fontFamily: display, fontWeight: 800, fontSize: 150, color: c.accent200, letterSpacing: '-0.04em' }}>{year}</span>
      </div>
      <Heading size={58} color={c.white} style={{ textAlign: 'center', maxWidth: 1050, ...rise(useLand(70), 24) }}>
        Scholarships for every student, <span style={{ color: c.accent200 }}>everywhere</span>
      </Heading>
    </div>
  )
}

/* 2. Where we started */
const Started: React.FC = () => {
  const n = useCountUp(100, 20, 30)
  return (
    <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 60 }}>
      <div style={{ ...rise(useIn(0), 20) }}>
        <Kicker>Where we started</Kicker>
        <div style={{ fontFamily: display, fontWeight: 800, fontSize: 120, color: c.ink900, letterSpacing: '-0.04em', lineHeight: 1 }}>2023</div>
        <div style={{ fontFamily: sans, fontWeight: 700, fontSize: 26, color: c.ink700, marginTop: 10 }}>One cohort. One goal.</div>
      </div>
      <Panel style={{ width: 380, padding: 34, borderRadius: 30, textAlign: 'center', ...pop(useLand(12)) }}>
        <Users size={48} color={c.brand600} />
        <div style={{ fontFamily: display, fontWeight: 800, fontSize: 110, color: c.brand600, lineHeight: 1.05, letterSpacing: '-0.04em' }}>{n}</div>
        <div style={{ fontFamily: sans, fontWeight: 700, fontSize: 24, color: c.ink700 }}>students, Cohort 1</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 22 }}>
          {[['First free webinar', CalendarDays], ['2 passports sponsored', Ticket]].map(([t, Icon], i) => {
            const I = Icon as React.FC<{ size?: number; color?: string }>
            return (
              <div key={t as string} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, background: c.surface100, borderRadius: 14, padding: '10px 14px', fontFamily: sans, fontWeight: 700, fontSize: 19, color: c.ink800, ...rise(useLand(50 + i * 10), 14) }}>
                <I size={20} color={c.brand600} />{t as string}
              </div>
            )
          })}
        </div>
      </Panel>
    </div>
  )
}

/* 3. How we grew */
const Grew: React.FC = () => (
  <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 30 }}>
    <Heading size={46} style={rise(useIn(0), 16)}>Then we kept going</Heading>
    <div style={{ display: 'flex', gap: 20 }}>
      <Stat Icon={GraduationCap} value={4} label="mentorship cohorts" at={8} />
      <Stat Icon={Users} value={250} suffix="+" label="students coached" at={18} />
      <Stat Icon={CalendarDays} value={2800} suffix="+" label="event registrations" at={28} />
      <Stat Icon={FileCheck2} value={100} suffix="+" label="CVs & SOPs reviewed" at={38} />
    </div>
  </div>
)

/* 4. Outcome: scholarships won */
const Won: React.FC = () => {
  const n = useCountUp(500000, 14, 50)
  return (
    <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 18 }}>
      <Kicker dark style={rise(useIn(0), 16)}>What it led to</Kicker>
      <div style={{ fontFamily: display, fontWeight: 800, fontSize: 190, color: c.white, letterSpacing: '-0.05em', lineHeight: 1, ...pop(useIn(6)) }}>
        ${fmt(n)}<span style={{ color: c.accent200 }}>+</span>
      </div>
      <Heading size={44} color={c.white} style={rise(useLand(50), 20)}>in scholarships won by our alumni</Heading>
      <div style={{ display: 'flex', gap: 14, ...rise(useLand(66), 14) }}>
        {['3 alumni', '2024 to 2025', 'Fully funded'].map((t) => (
          <span key={t} style={{ background: 'rgba(255,255,255,0.14)', border: '1.5px solid rgba(255,255,255,0.25)', borderRadius: 999, padding: '10px 20px', fontFamily: sans, fontWeight: 700, fontSize: 22, color: c.white }}>{t}</span>
        ))}
      </div>
    </div>
  )
}

/* 5. Talent: prizes and awards */
const Talent: React.FC = () => {
  const n = useCountUp(425000, 10, 40)
  return (
    <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 44 }}>
      <Panel style={{ width: 470, padding: 36, borderRadius: 30, textAlign: 'center', ...pop(useIn(0)) }}>
        <Trophy size={54} color={c.amber600} />
        <div style={{ fontFamily: display, fontWeight: 800, fontSize: 70, color: c.amber700, letterSpacing: '-0.04em', lineHeight: 1.1, marginTop: 8 }}>&#8358;{fmt(n)}+</div>
        <div style={{ fontFamily: sans, fontWeight: 700, fontSize: 24, color: c.ink700 }}>paid to students in prizes & awards</div>
      </Panel>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        {[
          { Icon: Sparkles, title: 'AI Poster Competition', sub: '459 students · 40 entries · 13 judges' },
          { Icon: Award, title: 'Best Graduating Student', sub: 'Cash award, 2025 and 2026' },
          { Icon: BookOpenCheck, title: 'Own Your Narrative', sub: 'Webinar series + poster presentation' },
        ].map(({ Icon, title, sub }, i) => (
          <Panel key={title} style={{ width: 480, padding: '18px 22px', borderRadius: 22, display: 'flex', alignItems: 'center', gap: 16, ...rise(useLand(24 + i * 10), 18) }}>
            <span style={{ width: 54, height: 54, borderRadius: 16, background: c.amber50, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}><Icon size={26} color={c.amber700} /></span>
            <div>
              <div style={{ fontFamily: display, fontWeight: 800, fontSize: 23, color: c.ink900 }}>{title}</div>
              <div style={{ fontFamily: sans, fontWeight: 600, fontSize: 17, color: c.ink600, marginTop: 2 }}>{sub}</div>
            </div>
          </Panel>
        ))}
      </div>
    </div>
  )
}

/* 6. Platform and apps */
const Platform: React.FC = () => {
  const ios = useLand(80)
  return (
    <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 28 }}>
      <div style={{ display: 'flex', gap: 20 }}>
        <Stat Icon={Globe} value={3600} suffix="+" label="opportunities listed" at={0} width={300} />
        <Stat Icon={Users} value={840} suffix="+" label="members" at={10} width={300} />
        <Stat Icon={BadgeCheck} value={470} suffix="+" label="certificates issued" at={20} width={300} />
      </div>
      <div style={{ display: 'flex', gap: 18 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, background: c.ink900, color: c.white, borderRadius: 20, padding: '16px 26px', ...pop(useLand(56)) }}>
          <Smartphone size={34} color={c.accent200} />
          <div>
            <div style={{ fontFamily: sans, fontWeight: 600, fontSize: 16, color: c.ink300 }}>2026</div>
            <div style={{ fontFamily: display, fontWeight: 800, fontSize: 26 }}>Android app on Google Play</div>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, background: c.white, color: c.ink900, border: `2px dashed ${c.brand200}`, borderRadius: 20, padding: '16px 26px', ...pop(ios) }}>
          <TabletSmartphone size={34} color={c.ink900} />
          <div>
            <div style={{ fontFamily: sans, fontWeight: 600, fontSize: 16, color: c.ink500 }}>Coming early 2027</div>
            <div style={{ fontFamily: display, fontWeight: 800, fontSize: 26 }}>iPhone app</div>
          </div>
        </div>
      </div>
    </div>
  )
}

/* 7. Where we're going + the ask */
const Next: React.FC = () => {
  const frame = useCurrentFrame()
  const channels: [string, React.FC<{ size?: number; color?: string }>][] = [
    ['Web', Globe], ['App', Smartphone], ['WhatsApp', MessageCircle], ['YouTube', CirclePlay], ['Email', Mail], ['Campus events', GraduationCap],
  ]
  const ask = useLand(120)
  return (
    <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 26 }}>
      <Kicker dark style={rise(useIn(0), 16)}>What's next</Kicker>
      <Heading size={62} color={c.white} style={{ textAlign: 'center', maxWidth: 1080, ...rise(useIn(8), 24) }}>
        Every student. Every location. <span style={{ color: c.accent200 }}>Every medium.</span>
      </Heading>
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', justifyContent: 'center', maxWidth: 1000 }}>
        {channels.map(([t, Icon], i) => {
          const p = interpolate(frame, [40 + i * 7, 56 + i * 7], [0, 1], { ...clamp, easing: Easing.out(Easing.back(1.8)) })
          return (
            <span key={t} style={{ display: 'inline-flex', alignItems: 'center', gap: 10, background: 'rgba(255,255,255,0.12)', border: '1.5px solid rgba(255,255,255,0.25)', borderRadius: 999, padding: '12px 22px', fontFamily: sans, fontWeight: 700, fontSize: 22, color: c.white, ...pop(p) }}>
              <Icon size={22} color={c.accent200} />{t}
            </span>
          )
        })}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 16, background: c.white, color: c.brand800, borderRadius: 22, padding: '18px 30px', marginTop: 10, ...pop(ask) }}>
        <Handshake size={36} color={c.brand600} />
        <div>
          <div style={{ fontFamily: display, fontWeight: 800, fontSize: 28 }}>&#8358;4m+ of programmes delivered so far</div>
          <div style={{ fontFamily: sans, fontWeight: 600, fontSize: 19, color: c.ink600 }}>Partners help us reach the next thousand students</div>
        </div>
      </div>
    </div>
  )
}

const End: React.FC = () => <Outro line="Partner with us. Open more doors." perks={['Sponsor a cohort', 'Fund student prizes', 'Back the app']} />

export const WRAP: Scene[] = [
  { id: 'hook', dark: true, dur: 200, Visual: Hook, text: 'Since 2023, one mission: scholarships for every student, everywhere.' },
  { id: 'started', dur: 220, Visual: Started, text: 'We started with one cohort of 100 students, a free webinar and two sponsored passports.' },
  { id: 'grew', dur: 270, Visual: Grew, text: 'Then we kept going: four mentorship cohorts, 250 students coached, 2,800 event registrations, and 100 CVs and statements reviewed.' },
  { id: 'won', dark: true, dur: 240, Visual: Won, text: 'Three of our alumni won more than 500,000 dollars in fully funded scholarships.' },
  { id: 'talent', dur: 250, Visual: Talent, text: 'We have paid 425,000 naira to students in prizes and awards, through our AI poster competition and best graduating student awards.' },
  { id: 'platform', dur: 270, Visual: Platform, text: 'Today: 3,600 opportunities, 840 members, 470 certificates, our Android app on Google Play, and iPhone early next year.' },
  { id: 'next', dark: true, dur: 300, Visual: Next, text: 'Next: every student, every location, every medium. Four million naira of programmes so far. Partners help us reach the next thousand.' },
  { id: 'end', dark: true, dur: 160, Visual: End, text: 'Partner with us at thexcel360.com.' },
]
