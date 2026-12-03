import { useMemo, useState } from 'react'
import { ScrollView, View } from 'react-native'
import { useQueryClient } from '@tanstack/react-query'
import { Ionicons } from '@expo/vector-icons'
import { Card, Chip, Field, Text } from '@/components/ui'
import { fonts, space, useColors } from '@/constants/theme'
import { apiBody } from '@/lib/api'
import type { QuickQuestion as Question } from '@/lib/types'

/**
 * One profile question at a time on Home ("Which country are you a citizen of?").
 * The question comes from the server, so new questions need no app update.
 * Answering or skipping saves straight away and refreshes the matches.
 */
export function QuickQuestion({ question }: { question: Question }) {
  const c = useColors()
  const qc = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [filter, setFilter] = useState('')
  const [error, setError] = useState('')
  const long = question.options.length > 30

  const shown = useMemo(() => {
    if (!long) return question.options
    const f = filter.trim().toLowerCase()
    return (f ? question.options.filter((o) => o.label.toLowerCase().includes(f)) : question.options).slice(0, 8)
  }, [question.options, filter, long])

  const save = async (body: Record<string, unknown>) => {
    setBusy(true); setError('')
    try {
      await apiBody('/me/profile', { method: 'PATCH', body: JSON.stringify(body) })
      await Promise.all(['me', 'profile'].map((k) => qc.invalidateQueries({ queryKey: [k] })))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card style={{ gap: space.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        <Ionicons name="help-circle" size={18} color={c.link} />
        <Text variant="label" color={c.link} style={{ flex: 1 }}>QUICK QUESTION</Text>
        <Text variant="small" color={c.muted} onPress={busy ? undefined : () => save({ skippedQuestions: [...question.skipped, question.key] })} accessibilityRole="button" style={{ fontFamily: fonts.semibold, padding: 4 }}>
          Skip
        </Text>
      </View>
      <Text variant="title" accessibilityRole="header">{question.title}</Text>
      <Text variant="small" muted>{question.why}</Text>
      {long && (
        <Field label="Search" icon="search" value={filter} onChangeText={setFilter} placeholder="Type to search" autoCorrect={false} />
      )}
      <ScrollView horizontal={!long} showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm, flexWrap: long ? 'wrap' : 'nowrap', flexDirection: 'row' }}>
        {shown.map((o) => (
          <Chip key={String(o.value)} label={o.label} onPress={busy ? undefined : () => save({ [question.key]: o.value })} />
        ))}
      </ScrollView>
      {error ? <Text variant="small" color={c.bad}>{error}</Text> : null}
    </Card>
  )
}
