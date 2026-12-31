import { useEffect, useRef, useState } from 'react'
import { AppState, Keyboard, KeyboardAvoidingView, Linking, Pressable, ScrollView, Share, View } from 'react-native'
import { Alert } from '@/components/app-alert'
import { Stack, useLocalSearchParams } from 'expo-router'
import { router } from '@/lib/router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import * as WebBrowser from 'expo-web-browser'
import { Ionicons } from '@expo/vector-icons'
import { Button, Card, Chip, Loading, Message, Text } from '@/components/ui'
import { fonts, radius, space, useColors } from '@/constants/theme'
import { deadlineInfo, levels, urgencyColors } from '@/lib/format'
import { useListing, useSaveToggle, useTrackerAction, useTrackerItem } from '@/lib/queries'
import { stageColors, stageMeta } from '@/lib/tracker'
import { useAuth } from '@/providers/auth-provider'
import { maybeShowInterstitial, noteListingView, prepareInterstitial, useAdConfig } from '@/lib/ads'
import { track } from '@/lib/track'
import { AdBanner } from '@/components/ad-banner'
import { Comments } from '@/components/comments'

/** Listing text is hand-written with markdown-ish bullets; show it as clean lines. */
const tidy = (s: string) => s.replace(/\*\*/g, '').replace(/^\s*[*•]\s+/gm, '• ').replace(/^#+\s*/gm, '').trim()

const CATEGORY_LABEL = { SCHOLARSHIP: 'Scholarship', JOB: 'Job', INTERNSHIP: 'Internship' } as const

const TAILOR: Record<string, { label: string; icon: keyof typeof Ionicons.glyphMap }> = {
  cv: { label: 'CV', icon: 'document-text-outline' },
  sop: { label: 'SOP', icon: 'reader-outline' },
  'cover-letter': { label: 'Cover letter', icon: 'mail-outline' },
}

export default function OpportunityScreen() {
  const { id, from } = useLocalSearchParams<{ id: string; from?: string }>()
  const c = useColors()
  const insets = useSafeAreaInsets()
  const q = useListing(id)
  const save = useSaveToggle(id)
  const { status: authStatus } = useAuth()
  const tracked = useTrackerItem(id)
  const trackAct = useTrackerAction(id)
  const ads = useAdConfig()
  const adsRef = useRef(ads.data)
  adsRef.current = ads.data
  // A natural break for a full-screen ad is leaving a scholarship page (rules in lib/ads.ts)
  useEffect(() => {
    noteListingView()
    return () => { void maybeShowInterstitial(adsRef.current) }
  }, [id])
  // Load the full-screen ad while they read, so leaving shows it at once or not at all
  useEffect(() => { prepareInterstitial(ads.data) }, [ads.data])
  // While typing a comment, hide the sticky Save/Apply bar so it can't cover the text box
  const [typing, setTyping] = useState(false)
  useEffect(() => {
    const a = Keyboard.addListener('keyboardDidShow', () => setTyping(true))
    const b = Keyboard.addListener('keyboardDidHide', () => setTyping(false))
    return () => { a.remove(); b.remove() }
  }, [])
  // Teach the recommender: opened, and how long it was read (time in the foreground only)
  useEffect(() => {
    if (!id) return
    track({ type: 'VIEW', opportunityId: id, surface: from || 'detail' })
    let since: number | null = Date.now()
    let total = 0
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') since = Date.now()
      else if (since) { total += Date.now() - since; since = null }
    })
    return () => {
      sub.remove()
      if (since) total += Date.now() - since
      if (total >= 5000) track({ type: 'DWELL', opportunityId: id, dwellMs: Math.min(total, 3 * 3600e3) })
    }
  }, [id, from])
  const o = q.data

  if (q.isPending) return <><Stack.Screen options={{ title: '' }} /><Loading variant="page" label="Opening the details" /></>
  if (!o) {
    return <Message icon="alert-circle-outline" title="Couldn't open this opportunity" text={q.error?.message} action={<Button label="Go back" onPress={() => router.back()} />} />
  }

  const dl = deadlineInfo(o.deadline)
  const tone = urgencyColors(dl.urgency, c)
  const isSaved = save.saved ?? o.saved
  // The one place the app sends people out: the official application page
  const byEmail = o.applicationLink.startsWith('mailto:')
  const apply = () => {
    track({ type: 'APPLY_CLICK', opportunityId: o.id })
    // In-app browser for web pages; anything else (mailto:, a bad link) goes to the phone
    return (byEmail ? Promise.reject() : WebBrowser.openBrowserAsync(o.applicationLink))
      .catch(() => Linking.openURL(o.applicationLink))
      .catch(() => Alert.alert(byEmail ? "Couldn't open your email app" : "Couldn't open the application page", byEmail ? `Send your application to ${o.applicationLink.slice(7)}.` : 'Please try again, or open this listing on thexcel360.com.'))
  }
  const share = () => Share.share({ message: `${o.title} (${o.org})\nDeadline: ${dl.date}\n${o.webUrl}` })
    .then((r) => { if (r.action === Share.sharedAction) track({ type: 'SHARE', opportunityId: o.id }) })
    .catch(() => {})
  const isScholarship = o.category === 'SCHOLARSHIP'
  const tailor = isScholarship ? ['cv', 'sop', 'cover-letter'] : ['cv', 'cover-letter']

  const facts: [keyof typeof Ionicons.glyphMap, string, string, string?][] = [
    ['calendar-outline', 'Deadline', dl.date],
    ['time-outline', 'Time left', o.closed ? 'Closed' : dl.label, tone.fg],
    isScholarship ? ['cash-outline', 'Funding', o.fundingType || '-'] : ['briefcase-outline', 'Type', [o.jobType, o.remote ? 'Remote' : null].filter(Boolean).join(' · ') || '-'],
    isScholarship ? ['school-outline', 'Level', levels(o.programLevel)] : ['wallet-outline', 'Salary', o.salary || 'Not stated'],
  ]

  return (
    <KeyboardAvoidingView behavior="padding" keyboardVerticalOffset={90} style={{ flex: 1, backgroundColor: c.bg }}>
      <Stack.Screen options={{ title: CATEGORY_LABEL[o.category], headerRight: () => (
        <Pressable onPress={share} accessibilityRole="button" accessibilityLabel="Share" hitSlop={10} style={{ padding: 6 }}>
          <Ionicons name="share-social-outline" size={22} color={c.text} />
        </Pressable>
      ) }} />
      <ScrollView contentContainerStyle={{ paddingBottom: (typing ? space.lg : 120) + insets.bottom }} keyboardShouldPersistTaps="handled">
        <View style={{ backgroundColor: c.hero, padding: space.lg, paddingBottom: space.xl, gap: space.sm, borderBottomLeftRadius: radius.xl, borderBottomRightRadius: radius.xl }}>
          <View style={{ alignSelf: 'flex-start', backgroundColor: 'rgba(255,255,255,0.14)', borderRadius: radius.pill, paddingHorizontal: space.md, paddingVertical: 5 }}>
            <Text variant="caption" color={c.onHero} style={{ fontFamily: fonts.display }}>{o.org}</Text>
          </View>
          <Text variant="display" color={c.onHero} accessibilityRole="header">{o.title}</Text>
          <Text variant="small" color={c.onHeroMuted}>{[isScholarship ? levels(o.programLevel) : null, o.country, isScholarship && o.fundingType !== 'Not stated' ? o.fundingType : null].filter(Boolean).join(' · ')}</Text>
        </View>

        <View style={{ padding: space.lg, gap: space.xl }}>
          <Card style={{ flexDirection: 'row', flexWrap: 'wrap', paddingVertical: space.sm, marginTop: -space.xl }}>
            {facts.map(([icon, label, value, color]) => (
              <View key={label} style={{ width: '50%', paddingVertical: space.sm, paddingRight: space.sm, flexDirection: 'row', gap: space.sm }}>
                <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: c.tint, alignItems: 'center', justifyContent: 'center' }}>
                  <Ionicons name={icon} size={16} color={c.onTint} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text variant="caption" muted>{label}</Text>
                  <Text variant="title" color={color} style={{ fontSize: 14 }}>{value}</Text>
                </View>
              </View>
            ))}
          </Card>

          {authStatus === 'authenticated' && tracked.item?.application ? (
            <TrackerPanel
              stage={tracked.item.stage}
              done={tracked.item.application.done}
              total={tracked.item.application.total}
              outcome={tracked.item.application.outcome}
              onPress={() => router.push(`/track/${o.id}`)}
            />
          ) : !o.closed && authStatus === 'authenticated' && tracked.item !== undefined ? (
            <Card style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
              <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: c.tint, alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name="albums-outline" size={20} color={c.onTint} />
              </View>
              <View style={{ flex: 1 }}>
                <Text variant="title" style={{ fontSize: 15 }}>Applying for this?</Text>
                <Text variant="caption" muted>Get a document checklist and deadline reminders.</Text>
              </View>
              <Button
                label="Track"
                kind="secondary"
                loading={trackAct.isPending}
                onPress={() => trackAct.mutate({ kind: 'stage', status: 'PREPARING' }, { onSuccess: () => router.push(`/track/${o.id}`) })}
                style={{ minHeight: 44, paddingHorizontal: space.lg }}
              />
            </Card>
          ) : null}

          {o.closed && (
            <Card style={{ backgroundColor: c.badSoft }}>
              <Text color={c.bad} style={{ fontFamily: fonts.semibold }}>Applications for this opportunity have closed.</Text>
            </Card>
          )}

          {!o.closed && (
            <View style={{ backgroundColor: c.tint, borderRadius: radius.lg, padding: space.lg, gap: space.md }}>
              <View style={{ gap: 4 }}>
                <Text variant="title" color={c.onTint}>Tailor your application</Text>
                <Text variant="small" color={c.onTint}>Get a CV, SOP or cover letter drafted for this listing. You add your own experience.</Text>
              </View>
              <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' }}>
                {tailor.map((tool) => (
                  <Chip key={tool} label={TAILOR[tool].label} icon={TAILOR[tool].icon} onPress={() => router.push(`/tool/${tool}?opportunity=${o.id}`)} />
                ))}
              </View>
            </View>
          )}

          {o.description ? (
            <View style={{ gap: space.sm }}>
              <Text variant="heading" style={{ fontSize: 18 }} accessibilityRole="header">About</Text>
              <Text selectable>{tidy(o.description)}</Text>
            </View>
          ) : null}

          <View style={{ gap: space.sm }}>
            <Text variant="heading" style={{ fontSize: 18 }} accessibilityRole="header">{isScholarship ? 'Who can apply' : 'Requirements'}</Text>
            <Text selectable>{tidy(o.eligibility)}</Text>
          </View>

          {o.requiredDocs.length > 0 && (
            <View style={{ gap: space.sm }}>
              <Text variant="heading" style={{ fontSize: 18 }} accessibilityRole="header">Documents you need</Text>
              {o.requiredDocs.map((doc) => (
                <View key={doc} style={{ flexDirection: 'row', gap: space.sm }}>
                  <Ionicons name="checkmark-circle" size={18} color={c.ok} style={{ marginTop: 2 }} />
                  <Text style={{ flex: 1 }}>{doc}</Text>
                </View>
              ))}
            </View>
          )}

          {/* One ad, after the details the student came for (never above them) */}
          {ads.data?.showAds && ads.data.placements?.detailBanner !== false ? <AdBanner unitId={ads.data.units.banner} /> : null}

          <Comments opportunityId={o.id} noun={CATEGORY_LABEL[o.category].toLowerCase()} />

          {o.similar && o.similar.length > 0 && (
            <View style={{ gap: space.sm }}>
              <Text variant="heading" style={{ fontSize: 18 }} accessibilityRole="header">{isScholarship ? 'Similar scholarships' : 'Similar openings'}</Text>
              {o.similar.slice(0, 5).map((s) => {
                const sd = deadlineInfo(s.deadline)
                return (
                  <Card key={s.id} onPress={() => router.push(`/opportunity/${s.id}?from=similar`)} accessibilityLabel={`${s.title}, ${s.org}, ${sd.label}`} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md }}>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text variant="title" numberOfLines={2} style={{ fontSize: 15 }}>{s.title}</Text>
                      <Text variant="caption" muted numberOfLines={1}>{[s.country, s.fundingType, sd.date].filter(Boolean).join(' · ')}</Text>
                    </View>
                    <Ionicons name="chevron-forward" size={18} color={c.muted} />
                  </Card>
                )
              })}
            </View>
          )}

          {o.topics.length > 0 && (
            <View style={{ gap: space.sm }}>
              <Text variant="heading" style={{ fontSize: 18 }}>Browse similar</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
                {o.topics.map((t) => <Chip key={t.slug} label={t.label} onPress={() => router.push(`/topic/${t.slug}`)} />)}
              </View>
            </View>
          )}
        </View>
      </ScrollView>

      {/* Sticky action bar, within thumb reach (hidden while the keyboard is open) */}
      {!typing && <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', gap: space.sm, padding: space.md, paddingBottom: Math.max(insets.bottom, space.md), backgroundColor: c.surface, borderTopWidth: 1, borderTopColor: c.line }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={isSaved ? 'Remove from saved' : 'Save'}
          accessibilityState={{ selected: isSaved }}
          onPress={save.toggle}
          style={{ width: 54, height: 54, borderRadius: 27, alignItems: 'center', justifyContent: 'center', backgroundColor: isSaved ? c.brand : c.surface, borderWidth: 1.5, borderColor: isSaved ? c.brand : c.line }}
        >
          <Ionicons name={isSaved ? 'bookmark' : 'bookmark-outline'} size={20} color={isSaved ? c.onBrand : c.text} />
        </Pressable>
        <Button label={o.closed ? 'Closed' : byEmail ? 'Apply by email' : 'Apply on official site'} icon={byEmail ? 'mail-outline' : 'open-outline'} onPress={apply} disabled={o.closed || !o.applicationLink} style={{ flex: 1 }} />
      </View>}
    </KeyboardAvoidingView>
  )
}

/** "Your application" summary on a tracked listing; opens the tracker screen. */
function TrackerPanel({ stage, done, total, outcome, onPress }: { stage: import('@/lib/types').Stage; done: number; total: number; outcome: string | null; onPress: () => void }) {
  const c = useColors()
  const meta = stageMeta(stage)
  const st = stageColors(stage, c)
  const detail = stage === 'RESULT' ? (outcome ? `Outcome: ${outcome}` : 'Result recorded') : stage === 'PREPARING' && total ? `${done} of ${total} documents ready` : meta.help
  return (
    <Card onPress={onPress} accessibilityLabel={`Your application: ${meta.title}. ${detail}. Open the tracker`} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
      <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: st.bg, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name={meta.icon} size={20} color={st.fg} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="caption" muted>Your application</Text>
        <Text variant="title" style={{ fontSize: 15 }}>{meta.title}</Text>
        <Text variant="caption" muted>{detail}</Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={c.muted} />
    </Card>
  )
}
