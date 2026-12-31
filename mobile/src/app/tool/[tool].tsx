import { useEffect, useMemo, useRef, useState } from 'react'
import { KeyboardAvoidingView, Pressable, ScrollView, Share, TextInput, View } from 'react-native'
import { Alert } from '@/components/app-alert'
import { Stack, useLocalSearchParams, useNavigation, usePreventRemove } from 'expo-router'
import { router } from '@/lib/router'
import { ConfirmEmailCard } from '@/components/confirm-email-card'
import { CreditsSheet } from '@/components/credits-sheet'
import { OptionSheet } from '@/components/bottom-sheet'
import { shareDraftFile } from '@/lib/draft-files'
import * as Clipboard from 'expo-clipboard'
import { Ionicons } from '@expo/vector-icons'
import { useQueryClient } from '@tanstack/react-query'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Button, Card, Chip, Field, Loading, Message, Text } from '@/components/ui'
import { fonts, radius, space, useColors } from '@/constants/theme'
import { ApiError, api } from '@/lib/api'
import { newRequestId, writeDraft } from '@/lib/write-draft'
import { useToolForm } from '@/lib/queries'
import { SignInPrompt } from '@/components/sign-in-prompt'
import { useAuth } from '@/providers/auth-provider'
import type { DraftCheck, ToolField } from '@/lib/types'

/** CV only: some questions belong to the academic or the job track. */
const trackOf = (values: Record<string, string>) => (values.track === 'Job / Industry CV' ? 'job' : 'academic')
const visible = (tool: string, f: ToolField, values: Record<string, string>) => !f.tracks || tool !== 'cv' || f.tracks.includes(trackOf(values))

export default function ToolScreen() {
  const { tool, draft: draftParam, opportunity } = useLocalSearchParams<{ tool: string; draft?: string; opportunity?: string }>()
  const c = useColors()
  const insets = useSafeAreaInsets()
  const qc = useQueryClient()
  const { status } = useAuth()
  const form = useToolForm(tool, { draft: draftParam, opportunity })
  const f = form.data

  const [values, setValues] = useState<Record<string, string>>({})
  const [output, setOutput] = useState('')
  const [savedOutput, setSavedOutput] = useState('')
  const [checks, setChecks] = useState<DraftCheck[]>([])
  const [draftId, setDraftId] = useState<string | null>(null)
  const [showForm, setShowForm] = useState(true)
  const [busy, setBusy] = useState<null | 'generate' | 'fix' | 'save'>(null)
  const [error, setError] = useState('')
  const [noCredits, setNoCredits] = useState(false)
  const [sheet, setSheet] = useState(false)
  const [confirmRegenerate, setConfirmRegenerate] = useState(false)
  const [copied, setCopied] = useState(false)
  // Every hook must sit above the early returns below (loading / sign-in), or React crashes
  const [exporting, setExporting] = useState<'pdf' | 'docx' | null>(null)
  // Google Play AI-content policy: let students flag offensive or wrong AI output
  const [reportId, setReportId] = useState<string | null>(null)
  const sendDraftReport = (id: string, reason: string) => {
    api(`/drafts/${id}/report`, { method: 'POST', body: JSON.stringify({ reason }) })
      .then(() => Alert.alert('Thanks for telling us', 'Our team will review this draft. You can edit or regenerate it any time.'))
      .catch((e) => Alert.alert('Could not send the report', e instanceof Error ? e.message : 'Please try again.'))
  }
  // Checks run when a draft is generated; a reopened draft has none to show
  const [checked, setChecked] = useState(false)

  // Load the form once, from the newest copy: saved draft, or profile/listing prefill.
  // The data refreshes in the background, and that must never replace what is on the screen.
  const [ready, setReady] = useState(false)
  const settled = !form.isFetching
  useEffect(() => {
    if (!f || !settled || ready) return
    setReady(true)
    setValues(f.values)
    if (f.draft) {
      setOutput(f.draft.output); setSavedOutput(f.draft.output); setDraftId(f.draft.id); setShowForm(false)
    }
  }, [f, settled, ready])
  // Kept until a draft arrives, so asking again after a lost connection is not a second charge
  const requestId = useRef<string | null>(null)

  const fields = useMemo(() => (f ? f.fields.filter((fl) => visible(tool, fl, values)) : []), [f, tool, values])
  const missing = fields.filter((fl) => fl.required && !values[fl.id]?.trim())
  const dirty = !!draftId && output !== savedOutput
  const fixable = checks.some((ch) => ch.level === 'warn')
  // Answers typed but not generated yet (prefilled values don't count)
  const formTouched = !!f && ready && !output && Object.keys(values).some((k) => (values[k] ?? '').trim() !== (f.values[k] ?? '').trim())

  // Android back / swipe: ask before throwing away typed answers or unsaved edits.
  // Must stay above the early returns below (hooks run in the same order every render).
  const navigation = useNavigation()
  usePreventRemove((dirty || formTouched) && busy === null, ({ data }) => {
    Alert.alert(
      dirty ? 'Leave without saving?' : 'Leave this form?',
      dirty ? 'Your edits to this draft are not saved yet.' : 'The answers you typed will be lost.',
      [
        { text: 'Stay', style: 'cancel' },
        { text: 'Leave', style: 'destructive', onPress: () => navigation.dispatch(data.action) },
      ],
    )
  })

  if (status !== 'authenticated') return <SignInPrompt title="Sign in to use the writing tools" text="Your drafts are saved to your account, so you can also open them on thexcel360.com." />
  if (form.isPending || (f && !ready)) return <Loading variant="page" label="Opening the tool" />
  if (!f) return <Message icon="alert-circle-outline" title="Couldn't open this tool" text={form.error?.message} action={<Button label="Try again" onPress={() => { void form.refetch() }} />} />

  const run = async (action: 'generate' | 'fix') => {
    if (action === 'generate' && missing.length) { setError(`Please answer: ${missing.map((m) => m.label).join('; ')}`); return }
    setBusy(action); setError(''); setNoCredits(false); setConfirmRegenerate(false)
    try {
      const inputs = Object.fromEntries(fields.map((fl) => [fl.id, values[fl.id] ?? '']))
      requestId.current ??= newRequestId()
      const res = await writeDraft({
        tool, inputs, draftId, opportunityId: f.opportunity?.id, action, ...(action === 'fix' && { draft: output }),
      }, requestId.current)
      requestId.current = null
      setOutput(res.text); setSavedOutput(res.text); setChecks(res.checks ?? []); setChecked(true); setShowForm(false)
      if (res.draftId) setDraftId(res.draftId)
    } catch (e) {
      if (e instanceof ApiError && e.status === 402) setNoCredits(true)
      else setError(e instanceof Error ? e.message : 'Something went wrong. Please try again.')
    } finally {
      setBusy(null)
      // Also after a failure: the draft may have been written and saved without reaching this phone
      qc.invalidateQueries({ queryKey: ['me'] })
      qc.invalidateQueries({ queryKey: ['drafts'] })
    }
  }

  const save = async () => {
    if (!draftId) return
    setBusy('save'); setError('')
    try {
      await api(`/drafts/${draftId}`, { method: 'PATCH', body: JSON.stringify({ output }) })
      setSavedOutput(output)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save your edits.')
    } finally {
      setBusy(null)
    }
  }

  // Real Word / PDF files from the server; unsaved edits are saved first so the file matches the screen
  const exportFile = async (format: 'pdf' | 'docx') => {
    if (!draftId) return
    setExporting(format); setError('')
    try {
      if (output !== savedOutput) {
        await api(`/drafts/${draftId}`, { method: 'PATCH', body: JSON.stringify({ output }) })
        setSavedOutput(output)
      }
      await shareDraftFile(draftId, `${f.name} draft`, format)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not create the file.')
    } finally {
      setExporting(null)
    }
  }

  const copy = async () => {
    await Clipboard.setStringAsync(output)
    setCopied(true)
    setTimeout(() => setCopied(false), 1800)
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.bg }} behavior="padding" keyboardVerticalOffset={90}>
      <Stack.Screen options={{ title: '' }} />
      <CreditsSheet visible={sheet} onClose={() => setSheet(false)} />
      <OptionSheet
        visible={!!reportId}
        title="Report this draft"
        hint="What's wrong with it?"
        options={([['offensive', 'Offensive or harmful'], ['misleading', 'Wrong or misleading'], ['other', 'Other problem']] as const)
          .map(([reason, label]) => ({ label, onPress: () => { if (reportId) sendDraftReport(reportId, reason) } }))}
        onClose={() => setReportId(null)}
      />
      <ScrollView contentContainerStyle={{ padding: space.lg, paddingBottom: insets.bottom + space.xxl, gap: space.lg }} keyboardShouldPersistTaps="handled">
        <View style={{ gap: 4 }}>
          <Text variant="display" accessibilityRole="header">{f.name}</Text>
          <Text muted>{f.tagline}</Text>
        </View>

        {f.opportunity && (
          <Card style={{ backgroundColor: c.tint, flexDirection: 'row', gap: space.md, alignItems: 'center' }}>
            <Ionicons name="locate-outline" size={20} color={c.onTint} />
            <Text variant="small" color={c.onTint} style={{ flex: 1 }}>
              Tailored to <Text variant="small" color={c.onTint} style={{ fontFamily: fonts.display }}>{f.opportunity.title}</Text> ({f.opportunity.org}). We filled in what it asks for; add your own experience.
            </Text>
          </Card>
        )}

        {/* Answers */}
        {output ? (
          <Pressable accessibilityRole="button" accessibilityState={{ expanded: showForm }} onPress={() => setShowForm((s) => !s)} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44 }}>
            <Text variant="heading" style={{ fontSize: 18 }}>Your answers</Text>
            <Ionicons name={showForm ? 'chevron-up' : 'chevron-down'} size={20} color={c.muted} />
          </Pressable>
        ) : null}
        {showForm && (
          <View style={{ gap: space.lg }}>
            {fields.map((fl) => (
              <View key={fl.id} style={{ gap: space.sm }}>
                {fl.section ? <Text variant="label" color={c.link} style={{ marginTop: space.sm }}>{fl.section}</Text> : null}
                {fl.type === 'select' ? (
                  <View style={{ gap: 6 }}>
                    <Text style={{ fontFamily: fonts.display, fontSize: 13 }}>{fl.label}{fl.required ? ' *' : ''}</Text>
                    {fl.help ? <Text variant="caption" muted>{fl.help}</Text> : null}
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }} accessibilityRole="radiogroup">
                      {fl.options?.map((o) => <Chip key={o} label={o} active={(values[fl.id] ?? fl.options?.[0]) === o} onPress={() => setValues((v) => ({ ...v, [fl.id]: o }))} />)}
                    </View>
                  </View>
                ) : (
                  <Field
                    label={`${fl.label}${fl.required ? ' *' : ''}`}
                    value={values[fl.id] ?? ''}
                    onChangeText={(t) => setValues((v) => ({ ...v, [fl.id]: t }))}
                    placeholder={fl.placeholder}
                    maxLength={fl.max}
                    multiline={fl.type === 'textarea'}
                    hint={fl.help}
                  />
                )}
              </View>
            ))}
          </View>
        )}

        {error ? <Text color={c.bad} accessibilityLiveRegion="polite" style={{ fontFamily: fonts.semibold }}>{error}</Text> : null}

        {!output && <ConfirmEmailCard />}
        {noCredits && (
          <Card style={{ backgroundColor: c.warnSoft, gap: space.sm }}>
            <Text variant="title" color={c.warn}>You need more credits</Text>
            <Text variant="small">Buy a pack, watch a short ad or invite a friend to get more. Editing a draft and fixing issues are always free.</Text>
            <Button label="Get credits" onPress={() => setSheet(true)} style={{ minHeight: 46 }} />
            <Button label="Invite a friend" kind="secondary" onPress={() => router.push('/me')} style={{ minHeight: 46 }} />
          </Card>
        )}

        {(!output || showForm) && (
          confirmRegenerate ? (
            <View style={{ gap: space.sm }}>
              <Text variant="small" muted>A new version uses {f.credits} credits and replaces the text below. Your current text is kept as the previous version.</Text>
              <Button label={`Yes, write a new version (${f.credits} credits)`} onPress={() => run('generate')} loading={busy === 'generate'} />
              <Button label="Keep my draft" kind="ghost" onPress={() => setConfirmRegenerate(false)} />
            </View>
          ) : (
            <Button
              label={output ? `Write a new version · ${f.credits} credits` : `Write my draft · ${f.credits} credits`}
              icon="sparkles"
              onPress={() => (output ? setConfirmRegenerate(true) : run('generate'))}
              loading={busy === 'generate'}
            />
          )
        )}
        {busy === 'generate' && <Text variant="small" muted style={{ textAlign: 'center' }}>Writing your draft. This usually takes about 30 seconds.</Text>}

        {/* Draft */}
        {output ? (
          <View style={{ gap: space.md }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <Text variant="heading" style={{ fontSize: 18 }}>{f.outputLabel}</Text>
              <Text variant="caption" muted>{dirty ? 'Unsaved changes' : draftId ? 'Saved' : ''}</Text>
            </View>
            <TextInput
              value={output}
              onChangeText={setOutput}
              multiline
              textAlignVertical="top"
              accessibilityLabel={f.outputLabel}
              style={{ minHeight: 320, backgroundColor: c.surface, borderRadius: radius.lg, borderWidth: 1.5, borderColor: c.line, padding: space.lg, fontFamily: fonts.regular, fontSize: 15, lineHeight: 23, color: c.text }}
            />
            <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' }}>
              {dirty && <Chip label={busy === 'save' ? 'Saving…' : 'Save edits'} icon="checkmark" active onPress={save} />}
              <Chip label={copied ? 'Copied' : 'Copy'} icon="copy-outline" onPress={copy} />
              {draftId ? <Chip label={exporting === 'docx' ? 'Preparing…' : 'Word'} icon="document-text-outline" onPress={() => { if (!exporting) void exportFile('docx') }} /> : null}
              {draftId ? <Chip label={exporting === 'pdf' ? 'Preparing…' : 'PDF'} icon="document-outline" onPress={() => { if (!exporting) void exportFile('pdf') }} /> : null}
              <Chip label="Share" icon="share-outline" onPress={() => Share.share({ message: output }).catch(() => {})} />
              {draftId ? <Chip label="Report" icon="flag-outline" onPress={() => setReportId(draftId)} /> : null}
              {!showForm && <Chip label="Edit answers" icon="create-outline" onPress={() => setShowForm(true)} />}
            </View>

            {checks.length > 0 && (
              <Card style={{ gap: space.md }}>
                <Text variant="title">Draft check</Text>
                {checks.map((ch) => (
                  <View key={ch.code} style={{ flexDirection: 'row', gap: space.sm }}>
                    <Ionicons name={ch.level === 'warn' ? 'warning-outline' : 'information-circle-outline'} size={18} color={ch.level === 'warn' ? c.warn : c.link} />
                    <View style={{ flex: 1, gap: 6 }}>
                      <Text variant="small">{ch.message}</Text>
                      {ch.items?.length ? (
                        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                          {ch.items.map((it) => (
                            <View key={it} style={{ backgroundColor: c.bg, borderRadius: radius.sm, paddingHorizontal: 8, paddingVertical: 3 }}>
                              <Text variant="caption">{it}</Text>
                            </View>
                          ))}
                        </View>
                      ) : null}
                    </View>
                  </View>
                ))}
                {fixable && draftId ? <Button label="Fix these issues (free)" icon="color-wand-outline" onPress={() => run('fix')} loading={busy === 'fix'} style={{ minHeight: 46 }} /> : null}
              </Card>
            )}
            {checks.length === 0 && checked && !busy ? (
              <Text variant="small" color={c.ok}>No problems found with facts, clichés or length. Read it through before you use it.</Text>
            ) : null}
          </View>
        ) : null}
      </ScrollView>
    </KeyboardAvoidingView>
  )
}
