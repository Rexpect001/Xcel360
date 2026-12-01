import { useState } from 'react'
import { View } from 'react-native'
import { BannerAd, BannerAdSize } from 'react-native-google-mobile-ads'
import { Text } from '@/components/ui'
import { radius, space, useColors } from '@/constants/theme'

/** An in-feed ad card. Collapses to nothing if no ad loads. */
export function AdBanner({ unitId }: { unitId: string }) {
  const c = useColors()
  const [failed, setFailed] = useState(false)
  const [loaded, setLoaded] = useState(false)
  if (failed) return null
  return (
    <View style={{ alignItems: 'center', borderRadius: radius.lg, backgroundColor: c.surface, paddingVertical: loaded ? space.sm : 0, gap: 4, overflow: 'hidden' }}>
      {loaded && <Text variant="caption" muted style={{ alignSelf: 'flex-start', paddingHorizontal: space.md }}>Sponsored</Text>}
      <BannerAd unitId={unitId} size={BannerAdSize.MEDIUM_RECTANGLE} onAdLoaded={() => setLoaded(true)} onAdFailedToLoad={() => setFailed(true)} />
    </View>
  )
}
