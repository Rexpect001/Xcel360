import { View } from 'react-native'
import { Text } from '@/components/ui'
import { fonts, useColors } from '@/constants/theme'
import { useOpenCount } from '@/lib/queries'

/** One quiet line at the top of Home: "● 334 scholarships open now". Hidden until the count loads. */
export function OpenNowLine() {
  const c = useColors()
  const n = useOpenCount().data
  if (!n) return null
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }} accessibilityLabel={`${n} scholarships open now`}>
      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: c.ok }} />
      <Text variant="small" muted>
        <Text variant="small" style={{ fontFamily: fonts.display }}>{n.toLocaleString()}</Text> scholarships open now
      </Text>
    </View>
  )
}
