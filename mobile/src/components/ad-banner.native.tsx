import { useEffect, useState } from 'react'
import { View } from 'react-native'
import { Text } from '@/components/ui'
import { radius, space, useColors } from '@/constants/theme'
import { adsLib, initAds } from '@/lib/ad-sdk'

/**
 * An in-feed ad card. Collapses to nothing if the ad SDK is unavailable, ads aren't
 * allowed yet (Google's consent message hasn't been answered), or no ad loads.
 */
export function AdBanner({ unitId }: { unitId: string }) {
  const c = useColors()
  const [failed, setFailed] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [allowed, setAllowed] = useState(false)
  useEffect(() => {
    let live = true
    initAds().then((ok) => { if (live) setAllowed(ok) }).catch(() => {})
    return () => { live = false }
  }, [])
  const ads = adsLib()
  if (failed || !ads || !allowed) return null
  const { BannerAd, BannerAdSize } = ads
  return (
    <View style={{ alignItems: 'center', borderRadius: radius.lg, backgroundColor: c.surface, paddingVertical: loaded ? space.sm : 0, gap: 4, overflow: 'hidden' }}>
      {loaded && <Text variant="caption" muted style={{ alignSelf: 'flex-start', paddingHorizontal: space.md }}>Sponsored</Text>}
      <BannerAd unitId={unitId} size={BannerAdSize.MEDIUM_RECTANGLE} onAdLoaded={() => setLoaded(true)} onAdFailedToLoad={() => setFailed(true)} />
    </View>
  )
}
