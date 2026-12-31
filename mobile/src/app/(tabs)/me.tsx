import { useEffect, useState } from 'react'
import { ActivityIndicator, KeyboardAvoidingView, Linking, Pressable, ScrollView, Share, View } from 'react-native'
import { Alert } from '@/components/app-alert'
import { router } from '@/lib/router'
import * as Clipboard from 'expo-clipboard'
import { Ionicons } from '@expo/vector-icons'
import Constants from 'expo-constants'
import { useQueryClient } from '@tanstack/react-query'
import { TabScreen } from '@/components/screen'
import { ConfirmEmailCard } from '@/components/confirm-email-card'
import { BlockedPeopleSheet } from '@/components/blocked-people'
import { SignInPrompt } from '@/components/sign-in-prompt'
import { Avatar, Button, Card, Chip, Field, Loading, Message, ProgressRing, SectionHeader, Text, Toggle } from '@/components/ui'
import { TOUCH, fonts, radius, space, useColors } from '@/constants/theme'
import { api, apiBody } from '@/lib/api'
import { useMe, useProfile, useReferral } from '@/lib/queries'
import { useAuth } from '@/providers/auth-provider'
import type { Profile } from '@/lib/types'
import { loadThemePref, saveThemePref, type ThemePref } from '@/lib/theme-pref'
import { pickAndUploadAvatar, removeAvatar } from '@/lib/avatar'
import { adPrivacyOptionsRequired, showAdPrivacyOptions } from '@/lib/ad-sdk'

const WHATSAPP = 'https://whatsapp.com/channel/0029Vb6QBzT2v1IyBT8SYn30'
const LEVELS: NonNullable<Profile['level']>[] = ['Undergrad', 'Masters', 'PhD', 'Postdoc']
const LEVEL_LABEL: Record<string, string> = { Undergrad: 'Undergraduate', Masters: "Master's", PhD: 'PhD', Postdoc: 'Postdoc' }

type IconName = keyof typeof Ionicons.glyphMap

function Row({ icon, label, onPress, last }: { icon: IconName; label: string; onPress: () => void; last?: boolean }) {
  const c = useColors()
  return (
    <Pressable accessibilityRole="button" onPress={onPress}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: TOUCH + 12, paddingHorizontal: space.lg, opacity: pressed ? 0.7 : 1, borderBottomWidth: last ? 0 : 1, borderBottomColor: c.line })}>
      <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: c.tint, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name={icon} size={18} color={c.onTint} />
      </View>
      <Text style={{ flex: 1, fontFamily: fonts.display, fontSize: 15 }}>{label}</Text>
      <Ionicons name="chevron-forward" size={18} color={c.muted} />
    </Pressable>
  )
}

function HelpCard({ signedIn }: { signedIn?: boolean }) {
  const [blocks, setBlocks] = useState(false)
  // Google requires a way to change ad consent where the consent message applies (EEA, UK, Switzerland)
  const [adChoices, setAdChoices] = useState(false)
  useEffect(() => {
    let live = true
    adPrivacyOptionsRequired().then((r) => { if (live) setAdChoices(r) }).catch(() => {})
    return () => { live = false }
  }, [])
  return (
    <Card style={{ padding: 0, overflow: 'hidden' }}>
      <Row icon="chatbubble-ellipses-outline" label="Contact us" onPress={() => router.push('/info/contact')} />
      <Row icon="shield-checkmark-outline" label="Privacy" onPress={() => router.push('/info/privacy')} />
      {adChoices && <Row icon="options-outline" label="Ad privacy choices" onPress={() => { void showAdPrivacyOptions().catch(() => {}) }} />}
      {signedIn && <Row icon="ban-outline" label="Blocked people" onPress={() => setBlocks(true)} />}
      {signedIn && <BlockedPeopleSheet visible={blocks} onClose={() => setBlocks(false)} />}
      <Row icon="document-text-outline" label="Terms" onPress={() => router.push('/info/terms')} last />
    </Card>
  )
}

/**
 * Account deletion, one step removed: a quiet "Manage account" link opens this,
 * then two confirmations. (Google Play requires deletion inside the app.)
 */
function ManageAccount() {
  const c = useColors()
  const { signOut } = useAuth()
  const [open, setOpen] = useState(false)
  // Google Play requires in-app account deletion. Two confirmations, then gone.
  const confirmDelete = () => {
    Alert.alert('Delete your account?', 'This permanently deletes your profile, saved scholarships, drafts, credits and notifications. It cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete', style: 'destructive', onPress: () => Alert.alert('Are you sure?', 'Your account and everything in it will be deleted straight away.', [
          { text: 'Keep my account', style: 'cancel' },
          {
            text: 'Yes, delete it', style: 'destructive', onPress: async () => {
              try {
                await api('/me', { method: 'DELETE', body: JSON.stringify({ confirm: 'DELETE' }) })
                await signOut()
                router.replace('/welcome')
                Alert.alert('Account deleted', 'Your Xcel360 account and data have been deleted.')
              } catch (e) {
                Alert.alert('Could not delete', e instanceof Error ? e.message : 'Please try again.')
              }
            },
          },
        ]),
      },
    ])
  }
  if (!open) {
    return (
      <Text variant="small" muted onPress={() => setOpen(true)} accessibilityRole="button" style={{ textAlign: 'center', padding: space.sm }}>
        Manage account
      </Text>
    )
  }
  return (
    <Card style={{ gap: space.sm }}>
      <Text variant="title" color={c.bad}>Delete account</Text>
      <Text variant="small" muted>Your profile, saved scholarships, drafts and credits will be permanently deleted. This cannot be undone.</Text>
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        <Button label="Cancel" kind="secondary" onPress={() => setOpen(false)} style={{ flex: 1 }} />
        <Button label="Delete" kind="danger" icon="trash-outline" onPress={confirmDelete} style={{ flex: 1 }} />
      </View>
    </Card>
  )
}

/** Light / Dark / Automatic (follows the phone). */
function AppearanceCard() {
  const c = useColors()
  const [pref, setPrefState] = useState<ThemePref>('system')
  useEffect(() => { void loadThemePref().then(setPrefState) }, [])
  const options: { id: ThemePref; label: string; icon: IconName }[] = [
    { id: 'system', label: 'Automatic', icon: 'phone-portrait-outline' },
    { id: 'light', label: 'Light', icon: 'sunny-outline' },
    { id: 'dark', label: 'Dark', icon: 'moon-outline' },
  ]
  return (
    <Card style={{ gap: space.md }}>
      <Text variant="title">Appearance</Text>
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        {options.map((o) => {
          const active = pref === o.id
          return (
            <Pressable
              key={o.id}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              onPress={() => { setPrefState(o.id); void saveThemePref(o.id) }}
              style={{ flex: 1, alignItems: 'center', gap: 6, paddingVertical: space.md, borderRadius: radius.lg, borderWidth: active ? 2 : 1, borderColor: active ? c.brand : c.line, backgroundColor: active ? c.tint : c.surface }}
            >
              <Ionicons name={o.icon} size={20} color={active ? c.link : c.muted} />
              <Text style={{ fontFamily: fonts.display, fontSize: 13 }} color={active ? c.link : c.text}>{o.label}</Text>
            </Pressable>
          )
        })}
      </View>
    </Card>
  )
}

/** Big green card: the community lives on WhatsApp. */
function WhatsAppCard() {
  const c = useColors()
  return (
    <Card onPress={() => Linking.openURL(WHATSAPP).catch(() => {})} accessibilityLabel="Join the Xcel360 WhatsApp channel"
      style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: c.hero }}>
      <View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: '#1f8f4e', alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name="logo-whatsapp" size={26} color="#ffffff" />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="title" color={c.onHero}>WhatsApp channel</Text>
        <Text variant="small" color={c.onHeroMuted}>New scholarships, the day we post them.</Text>
      </View>
      <Ionicons name="open-outline" size={18} color={c.onHeroMuted} />
    </Card>
  )
}

const split = (s: string) => s.split(',').map((x) => x.trim()).filter(Boolean).slice(0, 20)

function ProfileForm({ initialName, onDone }: { initialName: string; onDone: () => void }) {
  const c = useColors()
  const qc = useQueryClient()
  const profile = useProfile()
  const p = profile.data
  const [name, setName] = useState(initialName)
  const [level, setLevel] = useState<Profile['level']>(null)
  const [course, setCourse] = useState('')
  const [degree, setDegree] = useState('')
  const [school, setSchool] = useState('')
  const [countries, setCountries] = useState('')
  const [fields, setFields] = useState('')
  const [inApp, setInApp] = useState(true)
  const [email, setEmail] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [ready, setReady] = useState(false)

  // Fill the form once, from the newest copy. A later refresh must not undo what is being typed.
  const settled = !profile.isFetching
  useEffect(() => {
    if (!p || !settled || ready) return
    setReady(true)
    setLevel(p.level); setCourse(p.courseOfStudy ?? ''); setDegree(p.degree ?? ''); setSchool(p.school ?? '')
    setCountries(p.targetCountries.join(', ')); setFields(p.targetFields.join(', '))
    setInApp(p.notifyInApp); setEmail(p.notifyEmail)
  }, [p, settled, ready])

  if (profile.isPending || (p && !ready)) return <Loading variant="page" flush label="Opening your profile" />
  // Never show the form empty after a failed load: saving it would blank the real profile
  if (!p) {
    return (
      <Card>
        <Message icon="cloud-offline-outline" title="Couldn't load your profile" text="Check your connection and try again."
          action={<View style={{ flexDirection: 'row', gap: space.sm }}>
            <Button label="Cancel" kind="secondary" onPress={onDone} />
            <Button label="Try again" onPress={() => profile.refetch()} />
          </View>} />
      </Card>
    )
  }

  const save = async () => {
    if (!name.trim()) return setError('Please enter your name.')
    setBusy(true); setError('')
    try {
      await apiBody('/me/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          name: name.trim(), level, courseOfStudy: course.trim(), degree: degree.trim(), school: school.trim(),
          targetCountries: split(countries), targetFields: split(fields), notifyInApp: inApp, notifyEmail: email,
        }),
      })
      await Promise.all(['me', 'profile', 'home'].map((k) => qc.invalidateQueries({ queryKey: [k] })))
      onDone()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card style={{ gap: space.lg }}>
      <Text variant="heading" style={{ fontSize: 18 }}>Edit profile</Text>
      <Field label="Full name" icon="person-outline" value={name} onChangeText={setName} autoComplete="name" maxLength={100} />
      <View style={{ gap: 6 }}>
        <Text variant="caption" style={{ fontFamily: fonts.display, fontSize: 13 }}>Level you're applying for</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
          {LEVELS.map((l) => <Chip key={l} label={LEVEL_LABEL[l]} active={level === l} onPress={() => setLevel((v) => (v === l ? null : l))} />)}
        </View>
      </View>
      <Field label="Field of study" icon="school-outline" value={course} onChangeText={setCourse} placeholder="e.g. Public Health" maxLength={120} />
      <Field label="Current or last degree" icon="ribbon-outline" value={degree} onChangeText={setDegree} placeholder="e.g. BSc Microbiology" maxLength={120} />
      <Field label="School" icon="business-outline" value={school} onChangeText={setSchool} placeholder="e.g. University of Lagos" maxLength={160} />
      <Field label="Target countries" icon="globe-outline" value={countries} onChangeText={setCountries} placeholder="e.g. UK, Canada, Germany" hint="Separate with commas." />
      <Field label="Fields you want to study" icon="flask-outline" value={fields} onChangeText={setFields} placeholder="e.g. Data Science, Public Policy" hint="Separate with commas." />
      <View style={{ gap: space.xs }}>
        <Toggle label="Notifications in the app" hint="Deadline reminders, new matches and notices" value={inApp} onChange={setInApp} />
        <Toggle label="Email updates" hint="Weekly digest and reminders by email" value={email} onChange={setEmail} />
      </View>
      {error ? <Text color={c.bad} accessibilityLiveRegion="polite" style={{ fontFamily: fonts.semibold }}>{error}</Text> : null}
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        <Button label="Cancel" kind="secondary" onPress={onDone} style={{ flex: 1 }} />
        <Button label="Save" icon="checkmark" onPress={save} loading={busy} style={{ flex: 1 }} />
      </View>
    </Card>
  )
}

function InviteCard() {
  const c = useColors()
  const ref = useReferral()
  const [copied, setCopied] = useState(false)
  const r = ref.data
  if (!r) return null
  const full = r.remaining <= 0
  return (
    <Card style={{ gap: space.md }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: c.tint, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="gift-outline" size={22} color={c.onTint} />
        </View>
        <View style={{ flex: 1 }}>
          <Text variant="title">Invite a friend</Text>
          <Text variant="small" muted>{full ? `You've earned the maximum ${r.max * r.perFriend} credits. Thank you!` : `You both get ${r.perFriend} AI credits when they sign up.`}</Text>
        </View>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel={`Your invite code ${r.code}. Tap to copy.`}
        onPress={async () => { await Clipboard.setStringAsync(r.link); setCopied(true); setTimeout(() => setCopied(false), 2000) }}
        style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderRadius: radius.pill, borderWidth: 1.5, borderStyle: 'dashed', borderColor: c.line, backgroundColor: c.bg, paddingHorizontal: space.lg, minHeight: 50 }}>
        <Text style={{ fontFamily: fonts.displayHeavy, fontSize: 17, letterSpacing: 2 }}>{r.code}</Text>
        <Text style={{ fontFamily: fonts.display, fontSize: 13.5 }} color={copied ? c.ok : c.link}>{copied ? 'Link copied' : 'Copy link'}</Text>
      </Pressable>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text variant="caption" muted>{r.rewards} of {r.max} friends joined · {r.credits} credits earned</Text>
      </View>
      <Button label="Share invite" icon="share-social-outline" onPress={() => Share.share({ message: `I use Xcel360 to find fully funded scholarships. Join with my link and we both get ${r.perFriend} free AI credits: ${r.link}` }).catch(() => {})} />
      {r.appLink ? (
        <Button
          label="Share the app"
          kind="secondary"
          icon="phone-portrait-outline"
          onPress={() => Share.share({ message: `I get scholarship deadline reminders on my phone with the Xcel360 app. Sign up with my link and we both get ${r.perFriend} free AI credits: ${r.appLink} (in the app, enter invite code ${r.code} when you sign up)` }).catch(() => {})}
        />
      ) : null}
    </Card>
  )
}

/** Tap the avatar to choose or remove a profile picture (saved to the account). */
function ProfilePhoto({ name, image }: { name: string; image: string | null }) {
  const c = useColors()
  const qc = useQueryClient()
  const [busy, setBusy] = useState(false)

  const run = async (task: () => Promise<unknown>) => {
    setBusy(true)
    try {
      await task()
      await qc.invalidateQueries({ queryKey: ['me'] })
    } catch (e) {
      Alert.alert('Could not update your photo', e instanceof Error ? e.message : 'Please try again.')
    } finally {
      setBusy(false)
    }
  }
  const choose = () => run(pickAndUploadAvatar)
  const onPress = () => {
    if (busy) return
    if (!image) return void choose()
    Alert.alert('Profile picture', undefined, [
      { text: 'Choose a new photo', onPress: () => void choose() },
      { text: 'Remove photo', style: 'destructive', onPress: () => void run(removeAvatar) },
      { text: 'Cancel', style: 'cancel' },
    ])
  }

  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={image ? 'Change or remove profile picture' : 'Add a profile picture'} hitSlop={8}>
      <Avatar name={name} uri={image} size={56} inverse />
      {busy && (
        <View style={{ position: 'absolute', inset: 0, borderRadius: 28, backgroundColor: 'rgba(0,0,0,0.35)', alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator color="#ffffff" />
        </View>
      )}
      <View style={{ position: 'absolute', right: -2, bottom: -2, width: 22, height: 22, borderRadius: 11, backgroundColor: c.brand, borderWidth: 2, borderColor: c.hero, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name="camera" size={11} color="#ffffff" />
      </View>
    </Pressable>
  )
}

export default function Me() {
  const c = useColors()
  const { status, signOut } = useAuth()
  const me = useMe()
  const [editing, setEditing] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const version = Constants.expoConfig?.version ?? ''

  if (status !== 'authenticated') {
    return (
      <TabScreen title="Profile">
        <ScrollView contentContainerStyle={{ paddingHorizontal: space.lg, paddingBottom: space.xxl, gap: space.lg }}>
          <SignInPrompt title="Your Xcel360 account" text="Sign in with the same account you use on thexcel360.com, or create one for free." />
          <WhatsAppCard />
          <AppearanceCard />
          <HelpCard />
          <Text variant="caption" muted style={{ textAlign: 'center' }}>Xcel360 {version}</Text>
        </ScrollView>
      </TabScreen>
    )
  }

  const m = me.data
  const p = m?.profile
  const summary = [p?.level ? LEVEL_LABEL[p.level] ?? p.level : null, p?.courseOfStudy, p?.targetCountries?.length ? p.targetCountries.slice(0, 3).join(', ') : null].filter(Boolean).join(' · ')

  return (
    <TabScreen title="Profile" showGreeting={false}>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={{ paddingHorizontal: space.lg, paddingBottom: space.xxl, gap: space.lg }} keyboardShouldPersistTaps="handled">
        {me.isPending ? <Loading /> : m ? (
          <View style={{ backgroundColor: c.hero, borderRadius: radius.xl, padding: space.lg, gap: space.lg }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
              <ProfilePhoto name={m.name ?? m.email} image={m.image} />
              <View style={{ flex: 1 }}>
                <Text variant="heading" color={c.onHero} numberOfLines={1}>{m.name ?? 'Student'}</Text>
                <Text variant="small" color={c.onHeroMuted} numberOfLines={1}>{m.email}</Text>
              </View>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.lg }}>
              <ProgressRing value={m.profileCompleteness} size={76} stroke={8} color="#ffffff" track="rgba(255,255,255,0.22)">
                <Text style={{ fontFamily: fonts.displayHeavy, fontSize: 18 }} color="#ffffff">{m.profileCompleteness}%</Text>
              </ProgressRing>
              <View style={{ flex: 1, gap: 4 }}>
                <Text variant="title" color={c.onHero}>{m.profileCompleteness >= 80 ? 'Profile looks great' : 'Complete your profile'}</Text>
                <Text variant="small" color={c.onHeroMuted} numberOfLines={2}>{summary || 'Add your level, field and countries.'}</Text>
              </View>
            </View>
            {!editing && <Button label="Edit profile" kind="light" icon="create-outline" onPress={() => setEditing(true)} style={{ minHeight: 48 }} />}
          </View>
        ) : me.isError ? (
          <Message icon="cloud-offline-outline" title="Couldn't load your profile" text="Check your connection and try again."
            action={<Button label="Try again" onPress={() => me.refetch()} />} />
        ) : null}

        {editing && <ProfileForm initialName={m?.name ?? ''} onDone={() => setEditing(false)} />}

        <ConfirmEmailCard />
        <InviteCard />
        <WhatsAppCard />

        <View style={{ gap: space.md }}>
          <SectionHeader title="Settings" />
          <AppearanceCard />
          <HelpCard signedIn />
        </View>

        <Button label="Sign out" kind="secondary" icon="log-out-outline" loading={leaving}
          onPress={async () => { setLeaving(true); try { await signOut() } finally { setLeaving(false); router.replace('/welcome') } }} />
        <ManageAccount />
        <Text variant="caption" muted style={{ textAlign: 'center' }}>Xcel360 {version}</Text>
      </ScrollView>
      </KeyboardAvoidingView>
    </TabScreen>
  )
}
