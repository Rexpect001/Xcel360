import { RefreshControl, ScrollView, View } from 'react-native'
import { Stack, useLocalSearchParams } from 'expo-router'
import { router } from '@/lib/router'
import { SignInPrompt } from '@/components/sign-in-prompt'
import { DraftRow, ToolRow } from '@/components/writing'
import { Button, Loading, Message, SectionHeader, Text } from '@/components/ui'
import { space, useColors } from '@/constants/theme'
import { useDrafts, useToolList } from '@/lib/queries'
import { useAuth } from '@/providers/auth-provider'

type Section = 'applications' | 'launchpad' | 'drafts'
const TITLES: Record<Section, string> = { applications: 'Applications', launchpad: 'Launchpad', drafts: 'My drafts' }

/**
 * One page per Tools section. Applications and Launchpad list their tools and,
 * underneath, the drafts made with them; My drafts lists everything.
 */
export default function WritingSection() {
  const { section: raw } = useLocalSearchParams<{ section: string }>()
  const section: Section = raw === 'launchpad' || raw === 'drafts' ? raw : 'applications'
  const c = useColors()
  const { status } = useAuth()
  const tools = useToolList()
  const drafts = useDrafts()

  if (status !== 'authenticated') {
    return (
      <>
        <Stack.Screen options={{ title: TITLES[section] }} />
        <SignInPrompt title="Write a stronger application" text="Create a free account to use the writing tools. You start with free AI credits." />
      </>
    )
  }

  const list = section === 'launchpad' ? tools.data?.launchpad ?? [] : tools.data?.writing ?? []
  const ids = new Set(list.map((t) => t.id))
  const all = drafts.data ?? []
  const shown = section === 'drafts' ? all : all.filter((d) => ids.has(d.tool))

  return (
    <>
      <Stack.Screen options={{ title: TITLES[section] }} />
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: space.lg, paddingTop: space.sm, paddingBottom: space.xxl, gap: space.md }}
        refreshControl={<RefreshControl refreshing={drafts.isRefetching} onRefresh={() => { void drafts.refetch(); void tools.refetch() }} tintColor={c.brand} />}
      >
        {section !== 'drafts' && (
          tools.isPending ? <Loading /> : tools.isError ? (
            <Message icon="cloud-offline-outline" title="Couldn't load the tools" text={tools.error.message} action={<Button label="Try again" onPress={() => { void tools.refetch() }} />} />
          ) : (
            <View style={{ gap: space.md }}>
              {section === 'launchpad' ? <Text variant="small" muted>Validate the idea, plan customer interviews, then build a 30-day roadmap.</Text> : null}
              {list.map((t, i) => <ToolRow key={t.id} tool={t} step={section === 'launchpad' ? i + 1 : undefined} />)}
            </View>
          )
        )}

        <View style={{ gap: space.md, marginTop: section === 'drafts' ? 0 : space.lg }}>
          {section !== 'drafts' && (
            <SectionHeader title="My drafts" action={all.length > shown.length ? 'See all' : undefined} onAction={() => router.push('/writing/drafts')} />
          )}
          {drafts.isPending ? <Loading /> : drafts.isError ? (
            <Message icon="cloud-offline-outline" title="Couldn't load your drafts" text={drafts.error.message} action={<Button label="Try again" onPress={() => { void drafts.refetch() }} />} />
          ) : !shown.length ? (
            section === 'drafts'
              ? <Message icon="folder-open-outline" title="No drafts yet" text="Drafts appear here after you generate one, and are kept for 30 days." action={<Button label="Start with your CV" onPress={() => router.push('/tool/cv')} />} />
              : <Text variant="small" muted>No drafts yet. What you write with these tools shows up here for 30 days.</Text>
          ) : shown.map((d) => <DraftRow key={d.id} draft={d} />)}
        </View>
      </ScrollView>
    </>
  )
}
