import { useState } from 'react'
import { Modal, Pressable, ScrollView, View } from 'react-native'
import { Alert } from '@/components/app-alert'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Ionicons } from '@expo/vector-icons'
import { Button, Card, Loading, Message, Text } from '@/components/ui'
import { fonts, radius, space, useColors } from '@/constants/theme'
import { useAdConfig, useWatchForCredits } from '@/lib/ads'
import { startPurchase, useBilling, useRefreshAfterPurchase, type CreditPackOffer } from '@/lib/billing'

/**
 * Bottom sheet for getting more credits: buy a pack (Google Play or Paystack) or watch an ad.
 * The suggested pack and the nudge come from the server (spend rate + saved deadlines).
 */
export function CreditsSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const c = useColors()
  const insets = useSafeAreaInsets()
  const billing = useBilling()
  const ads = useAdConfig()
  const watch = useWatchForCredits()
  const refresh = useRefreshAfterPurchase()
  const [busy, setBusy] = useState<string | null>(null)
  const info = billing.data
  const rewarded = ads.data?.rewarded

  const buy = async (pack: CreditPackOffer) => {
    if (!info) return
    setBusy(pack.id)
    try {
      const r = await startPurchase(pack, info)
      if (r.done) {
        refresh()
        if (r.message) Alert.alert('Credits', r.message)
        onClose()
      }
    } catch (e) {
      Alert.alert('Payment not started', e instanceof Error ? e.message : 'Please try again.')
    } finally {
      setBusy(null)
    }
  }

  const watchAd = async () => {
    setBusy('ad')
    const r = await watch(ads.data)
    setBusy(null)
    Alert.alert(r.ok ? `+${r.credits} credits` : 'No credits this time', r.ok ? (r.pending ? 'Thanks for watching. They will be in your balance in a minute.' : 'Thanks for watching. They are in your balance now.') : r.message)
  }

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <Pressable accessibilityLabel="Close" onPress={onClose} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)' }} />
      <View style={{ backgroundColor: c.bg, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, maxHeight: '88%', paddingBottom: insets.bottom + space.md }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', padding: space.lg, paddingBottom: space.sm }}>
          <Text variant="heading" style={{ flex: 1, fontSize: 20 }}>Get more credits</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} hitSlop={12}>
            <Ionicons name="close" size={24} color={c.muted} />
          </Pressable>
        </View>
        {!info && billing.isError ? (
          <Message icon="cloud-offline-outline" title="Couldn't load credit packs" text="Check your connection and try again."
            action={<Button label="Try again" onPress={() => billing.refetch()} />} />
        ) : !info ? <Loading /> : (
          <ScrollView contentContainerStyle={{ paddingHorizontal: space.lg, gap: space.md, paddingBottom: space.lg }}>
            {info.suggestion.nudge ? (
              <Card style={{ backgroundColor: c.warnSoft, flexDirection: 'row', gap: space.sm, alignItems: 'center' }}>
                <Ionicons name="alarm-outline" size={20} color={c.warn} />
                <Text variant="small" style={{ flex: 1 }}>{info.suggestion.nudge}</Text>
              </Card>
            ) : null}

            {info.packs.map((p) => {
              const suggested = p.id === info.suggestion.packId
              return (
                <Card key={p.id} style={{ gap: space.sm, borderWidth: suggested ? 2 : 0, borderColor: c.brand }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
                    <Text variant="title" style={{ flex: 1 }}>{p.name}</Text>
                    {suggested ? (
                      <View style={{ backgroundColor: c.brand, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 3 }}>
                        <Text style={{ fontFamily: fonts.display, fontSize: 11.5 }} color="#ffffff">Best for you</Text>
                      </View>
                    ) : null}
                  </View>
                  <Text style={{ fontFamily: fonts.displayHeavy, fontSize: 24 }}>{p.credits} credits</Text>
                  {p.promo || p.bonusCredits ? (
                    <Text variant="small" color={c.ok} style={{ fontFamily: fonts.display }}>
                      {[p.promo, p.bonusCredits ? `includes ${p.bonusCredits} bonus credits` : null].filter(Boolean).join(' · ')}
                    </Text>
                  ) : null}
                  <Text variant="small" muted>About {p.drafts} drafts. {p.blurb}</Text>
                  <Button label={p.price ? `Buy for ${p.price}${p.was ? ` (was ${p.was})` : ''}` : 'Buy'} kind={suggested ? 'primary' : 'secondary'} onPress={() => buy(p)} loading={busy === p.id} disabled={!!busy && busy !== p.id} />
                </Card>
              )
            })}

            {info.packs.length === 0 ? (
              <Card style={{ gap: space.xs }}>
                <Text variant="title">Credit packs aren't available yet</Text>
                <Text variant="small" muted>You can't buy credits in the app right now. Please check back soon.</Text>
              </Card>
            ) : null}

            {rewarded?.enabled ? (
              <Card style={{ gap: space.sm }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
                  <Ionicons name="play-circle-outline" size={22} color={c.link} />
                  <Text variant="title" style={{ flex: 1 }}>Watch an ad, get {rewarded.credits} credits</Text>
                </View>
                <Text variant="small" muted>{rewarded.remainingToday > 0 ? `${rewarded.remainingToday} of ${rewarded.perDay} left today.` : 'You have used today\'s ad rewards. Come back tomorrow.'}</Text>
                <Button label="Watch a short ad" kind="secondary" icon="play-outline" onPress={watchAd} loading={busy === 'ad'} disabled={rewarded.remainingToday <= 0 || (!!busy && busy !== 'ad')} />
              </Card>
            ) : null}
          </ScrollView>
        )}
      </View>
    </Modal>
  )
}
