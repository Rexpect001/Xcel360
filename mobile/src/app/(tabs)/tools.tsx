import { useState } from 'react'
import { Alert, RefreshControl, ScrollView, View } from 'react-native'
import { CreditsSheet } from '@/components/credits-sheet'
import { router } from '@/lib/router'
import { TabScreen } from '@/components/screen'
import { SignInPrompt } from '@/components/sign-in-prompt'
import { SectionTile } from '@/components/writing'
import { Button, Text } from '@/components/ui'
import { fonts, radius, space, useColors } from '@/constants/theme'
import { useDrafts, useMe, useResources, useToolList } from '@/lib/queries'
import { useAuth } from '@/providers/auth-provider'

/**
 * Tools tab: the credit balance, then three big doors. Each opens its own page,
 * so this screen stays short and nobody misses that drafts exist.
 */
export default function Tools() {
  const c = useColors()
  const { status } = useAuth()
  const me = useMe()
  const tools = useToolList()
  const drafts = useDrafts()
  const resources = useResources()
  const [sheet, setSheet] = useState(false)

  if (status !== 'authenticated') {
    return (
      <TabScreen title="Writing tools">
        <SignInPrompt title="Write a stronger application" text="Create a free account to use the CV Builder, SOP Generator and more. You start with free AI credits." />
      </TabScreen>
    )
  }

  const credits = me.data?.credits
  const writing = tools.data?.writing ?? []
  const launchpad = tools.data?.launchpad ?? []
  const draftCount = drafts.data?.length ?? 0
  const names = (list: { name: string }[]) => list.map((t) => t.name.replace(/ (Builder|Generator|Writer)$/i, '')).join(', ')

  return (
    <>
    <CreditsSheet visible={sheet} onClose={() => setSheet(false)} />
    <TabScreen title="Writing tools">
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: space.lg, paddingBottom: space.xxl, gap: space.md }}
        refreshControl={<RefreshControl refreshing={drafts.isRefetching} onRefresh={() => { void drafts.refetch(); void me.refetch(); void tools.refetch() }} tintColor={c.brand} />}
      >
        {/* Balance in one line; buying, ads and referrals live in the sheet */}
        <View style={{ backgroundColor: c.hero, borderRadius: radius.xl, paddingVertical: space.md, paddingHorizontal: space.lg, flexDirection: 'row', alignItems: 'center', gap: space.md }}>
          <View style={{ flex: 1 }}>
            <Text variant="label" color={c.onHeroMuted}>AI credits</Text>
            <Text style={{ fontFamily: fonts.displayHeavy, fontSize: 30, lineHeight: 36 }} color={c.gold} accessibilityLabel={`${credits ?? 0} credits`}>
              {credits === undefined ? '–' : credits === null ? '∞' : credits}
            </Text>
          </View>
          {credits !== null ? (
            <Button label="Get credits" kind="light" icon="add-circle-outline" onPress={() => setSheet(true)} style={{ minHeight: 44, paddingHorizontal: space.lg }} />
          ) : null}
        </View>

        <SectionTile
          icon="school-outline"
          title="Applications"
          text={writing.length ? names(writing) : 'CV, SOP, cover letter and more'}
          badge={writing.length ? `${writing.length} tools` : undefined}
          onPress={() => router.push('/writing/applications')}
        />
        <SectionTile
          icon="rocket-outline"
          tone="hero"
          title="Launchpad"
          text="Test a startup idea in three steps"
          badge={launchpad.length ? `${launchpad.length} steps` : undefined}
          onPress={() => router.push('/writing/launchpad')}
        />
        <SectionTile
          icon="folder-open-outline"
          tone="gold"
          title="My drafts"
          text={draftCount ? 'Open, edit or export what you wrote' : 'Everything you generate is kept here for 30 days'}
          badge={drafts.isPending ? undefined : String(draftCount)}
          onPress={() => router.push('/writing/drafts')}
        />
        <SectionTile
          icon="library-outline"
          tone="hero"
          title="Resources"
          text="CV and SOP templates, guides and more"
          badge={resources.data?.length ? String(resources.data.length) : undefined}
          onPress={() => router.push('/writing/resources')}
        />
        <SectionTile
          icon="swap-vertical-outline"
          title="Transcript rescaler"
          text="Convert your CGPA to other grading scales"
          badge="Soon"
          onPress={() => Alert.alert('Coming soon', 'The transcript rescaler arrives next month. We\'ll let you know when it\'s ready.')}
        />
      </ScrollView>
    </TabScreen>
    </>
  )
}
