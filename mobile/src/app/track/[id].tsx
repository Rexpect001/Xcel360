import { useEffect, useState } from 'react'
import { KeyboardAvoidingView, Linking, Pressable, ScrollView, TextInput, View } from 'react-native'
import { Alert } from '@/components/app-alert'
import { Stack, useLocalSearchParams } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import * as WebBrowser from 'expo-web-browser'
import { Ionicons } from '@expo/vector-icons'
import { router } from '@/lib/router'
import { Button, Card, Chip, Loading, Message, Text } from '@/components/ui'
import { confirmSubmitted } from '@/components/tracker-card'
import { fonts, radius, space, useColors } from '@/constants/theme'
import { deadlineInfo, urgencyColors } from '@/lib/format'
import { NEXT, OUTCOMES, STAGES, stageColors } from '@/lib/tracker'
import { useTrackerAction, useTrackerItem } from '@/lib/queries'
import { track } from '@/lib/track'
import type { ApplicationStatus, Stage } from '@/lib/types'

const ORDER: Stage[] = ['SAVED', 'PREPARING', 'SUBMITTED', 'INTERVIEW', 'RESULT']

/** One tracked application: stage, document checklist, notes, result and shortcuts. */
export default function TrackScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const c = useColors()
  const insets = useSafeAreaInsets()
  const t = useTrackerItem(id)
  const act = useTrackerAction(id)
  const item = t.item
  const [notes, setNotes] = useState<string | null>(null)
  const [newDoc, setNewDoc] = useState('')
  const [choosingResult, setChoosingResult] = useState(false)

  useEffect(() => { if (item?.application && notes === null) setNotes(item.application.notes) }, [item, notes])

  // Error first: a failed load leaves item undefined, which would otherwise spin forever
  if (t.isLoadingError) return <Message icon="cloud-offline-outline" title="Couldn't load this application" text={t.error.message} action={<Button label="Try again" onPress={() => t.refetch()} />} />
  if (t.isPending || item === undefined) return <><Stack.Screen options={{ title: '' }} /><Loading variant="page" label="Opening your application" /></>
  if (!item) {
    return <Message icon="file-tray-outline" title="Not in your tracker" text="This listing is no longer in your tracker." action={<Button label="Open the listing" onPress={() => router.replace(`/opportunity/${id}`)} />} />
  }

  const app = item.application
  const dl = deadlineInfo(item.deadline)
  const tone = urgencyColors(dl.urgency, c)
  const at = ORDER.indexOf(item.stage)
  const next = NEXT[item.stage]
  const busy = act.isPending
  const notesChanged = app && notes !== null && notes.trim() !== app.notes.trim()

  const move = (status: ApplicationStatus) => {
    if (status === 'SUBMITTED' && item.stage !== 'SUBMITTED') return confirmSubmitted(item.title, () => act.mutate({ kind: 'stage', status }))
    if (status === 'RESULT') return setChoosingResult(true)
    act.mutate({ kind: 'stage', status })
  }
  const stop = () => Alert.alert('Remove from tracker?', 'Your checklist and notes for this application will be deleted.', [
    { text: 'Cancel', style: 'cancel' },
    ...(app ? [{ text: 'Keep it saved', onPress: () => act.mutate({ kind: 'stop' as const }) }] : []),
    { text: 'Remove', style: 'destructive' as const, onPress: () => act.mutate({ kind: 'stop', unsave: true }, { onSuccess: () => router.back() }) },
  ])
  const addDoc = () => {
    const v = newDoc.trim()
    if (!v) return
    act.mutate({ kind: 'addDoc', item: v }, { onSuccess: () => setNewDoc('') })
  }
  const email = item.applicationEmail
  const apply = () => {
    if (email) {
      track({ type: 'APPLY_CLICK', opportunityId: item.id })
      Linking.openURL(`mailto:${email}`).catch(() => Alert.alert("Couldn't open your email app", `Send your application to ${email}.`))
      return
    }
    if (!item.applicationLink) return
    track({ type: 'APPLY_CLICK', opportunityId: item.id })
    void WebBrowser.openBrowserAsync(item.applicationLink)
  }
  const tailor = item.category === 'SCHOLARSHIP' ? [['sop', 'SOP', 'reader-outline'], ['cv', 'CV', 'document-text-outline']] as const : [['cover-letter', 'Cover letter', 'mail-outline'], ['cv', 'CV', 'document-text-outline']] as const

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.bg }} behavior="padding">
      <Stack.Screen options={{ title: 'Application', headerRight: () => (
        <Pressable onPress={stop} accessibilityRole="button" accessibilityLabel="Remove from tracker" hitSlop={10} style={{ padding: 6 }}>
          <Ionicons name="trash-outline" size={21} color={c.text} />
        </Pressable>
      ) }} />
      <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.xl, paddingBottom: space.xxl + insets.bottom }} keyboardShouldPersistTaps="handled">
        {/* Title */}
        <Pressable onPress={() => router.push(`/opportunity/${item.id}`)} accessibilityRole="link" accessibilityHint="Opens the full listing" style={{ gap: 4 }}>
          <Text variant="caption" muted>{item.org}</Text>
          <Text variant="heading">{item.title}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: 4, flexWrap: 'wrap' }}>
            <Ionicons name="calendar-outline" size={14} color={c.muted} />
            <Text variant="caption" muted>Deadline {dl.date}</Text>
            <View style={{ backgroundColor: tone.bg, borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 2 }}>
              <Text variant="caption" color={tone.fg} style={{ fontFamily: fonts.bold }}>{dl.label}</Text>
            </View>
            <Text variant="caption" color={c.link} style={{ fontFamily: fonts.bold }}>View listing ›</Text>
          </View>
        </Pressable>

        {/* Stage stepper */}
        <Card style={{ gap: space.md }}>
          <Text variant="label" muted>Stage</Text>
          <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
            {STAGES.map((s, i) => {
              const reached = i <= at
              const current = i === at
              const st = stageColors(s.id, c)
              return (
                <Pressable
                  key={s.id}
                  accessibilityRole="button"
                  accessibilityState={{ selected: current, disabled: busy }}
                  accessibilityLabel={`${s.title}${current ? ', current stage' : ''}`}
                  disabled={busy || current || s.id === 'SAVED'}
                  onPress={() => move(s.id as ApplicationStatus)}
                  style={{ flex: 1, alignItems: 'center', gap: 6 }}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', alignSelf: 'stretch' }}>
                    <View style={{ flex: 1, height: 2, backgroundColor: i === 0 ? 'transparent' : reached ? c.brand : c.line }} />
                    <View style={{
                      width: current ? 34 : 26, height: current ? 34 : 26, borderRadius: 17, alignItems: 'center', justifyContent: 'center',
                      backgroundColor: current ? c.brand : reached ? st.bg : c.surface, borderWidth: reached ? 0 : 1.5, borderColor: c.line,
                    }}>
                      <Ionicons name={reached && !current ? 'checkmark' : s.icon} size={current ? 16 : 13} color={current ? c.onBrand : reached ? c.brand : c.muted} />
                    </View>
                    <View style={{ flex: 1, height: 2, backgroundColor: i === STAGES.length - 1 ? 'transparent' : i < at ? c.brand : c.line }} />
                  </View>
                  <Text variant="caption" color={current ? c.text : c.muted} style={{ fontFamily: current ? fonts.bold : fonts.medium, fontSize: 11 }}>{s.title}</Text>
                </Pressable>
              )
            })}
          </View>
          <Text variant="small" muted>{STAGES[at].help}{app?.outcome ? ` · Outcome: ${app.outcome}` : ''}</Text>
          {next && !choosingResult && (
            <Button label={next.label} icon={next.icon} loading={busy} onPress={() => move(next.status)} />
          )}
          {item.stage === 'SUBMITTED' && !choosingResult && (
            <Button kind="ghost" label="Skip to result (no interview)" onPress={() => setChoosingResult(true)} />
          )}
          {item.stage === 'RESULT' && !choosingResult && (
            <Button kind="secondary" label="Change result" icon="create-outline" onPress={() => setChoosingResult(true)} />
          )}
          {choosingResult && (
            <View style={{ gap: space.sm }}>
              <Text variant="title">What was the result?</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
                {OUTCOMES.map((o) => (
                  <Chip key={o.label} label={o.label} icon={o.icon} onPress={() => act.mutate({ kind: 'stage', status: 'RESULT', outcome: o.label }, { onSuccess: () => setChoosingResult(false) })} />
                ))}
              </View>
              <Button kind="ghost" label="Cancel" onPress={() => setChoosingResult(false)} />
            </View>
          )}
        </Card>

        {/* Checklist */}
        {app ? (
          <View style={{ gap: space.sm }}>
            <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' }}>
              <Text variant="heading" style={{ fontSize: 18 }} accessibilityRole="header">Documents</Text>
              <Text variant="caption" muted>{app.done} of {app.total} ready</Text>
            </View>
            <Card style={{ paddingVertical: space.xs }}>
              {app.checklist.map((d, i) => (
                <View key={d.id} style={{ flexDirection: 'row', alignItems: 'center', minHeight: 50, borderTopWidth: i ? 1 : 0, borderTopColor: c.line }}>
                  <Pressable
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: d.completed }}
                    accessibilityLabel={d.item}
                    onPress={() => act.mutate({ kind: 'tick', itemId: d.id, completed: !d.completed })}
                    style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm }}
                  >
                    <Ionicons name={d.completed ? 'checkmark-circle' : 'ellipse-outline'} size={24} color={d.completed ? c.ok : c.muted} />
                    <Text style={{ flex: 1, textDecorationLine: d.completed ? 'line-through' : 'none' }} color={d.completed ? c.muted : c.text}>{d.item}</Text>
                  </Pressable>
                  <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${d.item}`} hitSlop={8} onPress={() => act.mutate({ kind: 'removeDoc', itemId: d.id })} style={{ padding: 6 }}>
                    <Ionicons name="close" size={18} color={c.muted} />
                  </Pressable>
                </View>
              ))}
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, borderTopWidth: app.checklist.length ? 1 : 0, borderTopColor: c.line, minHeight: 50 }}>
                <Ionicons name="add" size={22} color={c.link} />
                <TextInput
                  value={newDoc}
                  onChangeText={setNewDoc}
                  placeholder="Add a document"
                  placeholderTextColor={c.placeholder}
                  accessibilityLabel="Add a document"
                  returnKeyType="done"
                  onSubmitEditing={addDoc}
                  maxLength={120}
                  style={{ flex: 1, fontFamily: fonts.regular, fontSize: 15, color: c.text, paddingVertical: space.sm }}
                />
                {newDoc.trim() ? <Button kind="ghost" label="Add" onPress={addDoc} style={{ minHeight: 40, paddingHorizontal: space.md }} /> : null}
              </View>
            </Card>
          </View>
        ) : (
          <Card style={{ backgroundColor: c.tint, gap: space.sm }}>
            <Text variant="title" color={c.onTint}>Get a document checklist</Text>
            <Text variant="small" color={c.onTint}>Tap Start preparing to get a checklist of the documents this listing asks for, plus reminders of what's left.</Text>
          </Card>
        )}

        {/* Write for this listing */}
        {!item.closed && item.stage !== 'RESULT' && (
          <View style={{ gap: space.sm }}>
            <Text variant="heading" style={{ fontSize: 18 }} accessibilityRole="header">Write for this listing</Text>
            <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' }}>
              {tailor.map(([tool, label, icon]) => (
                <Chip key={tool} label={label} icon={icon} onPress={() => router.push(`/tool/${tool}?opportunity=${item.id}`)} />
              ))}
            </View>
          </View>
        )}

        {/* Notes */}
        {app && (
          <View style={{ gap: space.sm }}>
            <Text variant="heading" style={{ fontSize: 18 }} accessibilityRole="header">Notes</Text>
            <TextInput
              value={notes ?? ''}
              onChangeText={setNotes}
              multiline
              maxLength={2700}
              placeholder="Referees, portal login hints, interview dates…"
              placeholderTextColor={c.placeholder}
              accessibilityLabel="Notes"
              textAlignVertical="top"
              style={{ minHeight: 110, borderRadius: radius.md, borderWidth: 1.5, borderColor: c.line, backgroundColor: c.surface, padding: space.md, fontFamily: fonts.regular, fontSize: 15, color: c.text }}
            />
            {notesChanged ? <Button label="Save notes" kind="secondary" loading={busy} onPress={() => act.mutate({ kind: 'notes', notes: notes ?? '' })} /> : null}
          </View>
        )}

        {act.error ? <Text variant="small" color={c.bad}>{act.error.message}</Text> : null}

        {(item.applicationLink || email) && !item.closed && (
          <Button label={email ? 'Apply by email' : 'Apply on official site'} icon={email ? 'mail-outline' : 'open-outline'} onPress={apply} />
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  )
}
