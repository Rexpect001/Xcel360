import { useEffect } from 'react'
import { Text, View, useColorScheme } from 'react-native'
import Svg, { Circle } from 'react-native-svg'
import { Image } from 'expo-image'
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withTiming } from 'react-native-reanimated'
import { fonts, radius, space, useColors } from '@/constants/theme'

const X_BLUE = require('../../assets/x-blue.png')
const X_WHITE = require('../../assets/x-white.png')

/**
 * The one loading screen, matching the website (XcelLoader): the X mark in a turning ring.
 * page  - a whole screen is on its way: the mark over faint listing cards
 * block - part of a screen is loading
 * more  - the next page of a list, small, at its end
 * It fades in after a short pause so quick loads do not flash, and stays still for
 * people who turn animations off.
 */
export function Loading({ label = 'Loading', variant = 'block', flush }: { label?: string; variant?: 'page' | 'block' | 'more'; /** The list around it already has side padding */ flush?: boolean }) {
  const c = useColors()
  const reduce = useReducedMotion()
  const shown = useSharedValue(reduce ? 1 : 0)
  useEffect(() => {
    if (!reduce) shown.value = withDelay(150, withTiming(1, { duration: 250 }))
  }, [reduce, shown])
  const fade = useAnimatedStyle(() => ({ opacity: shown.value }))

  const a11y = { accessible: true, accessibilityRole: 'progressbar', accessibilityLabel: label } as const
  if (variant !== 'page') {
    return (
      <Animated.View {...a11y} style={[{ padding: variant === 'more' ? space.lg : space.xxl, alignItems: 'center' }, fade]}>
        <Mark size={variant === 'more' ? 36 : 60} still={reduce} />
      </Animated.View>
    )
  }
  return (
    <Animated.View {...a11y} style={[{ paddingVertical: space.lg, paddingHorizontal: flush ? 0 : space.lg }, fade]}>
      <View style={{ gap: space.md, opacity: 0.4 }}>
        <GhostCard /><GhostCard /><GhostCard />
      </View>
      <View style={{ position: 'absolute', left: 0, right: 0, top: 130, alignItems: 'center' }}>
        {/* A soft disc keeps the mark and its words clear of the cards behind */}
        <View style={{ backgroundColor: c.bg, borderRadius: radius.xl, paddingVertical: space.lg, paddingHorizontal: space.xl, alignItems: 'center', gap: space.md }}>
          <Mark size={96} still={reduce} />
          <Text style={{ fontFamily: fonts.semibold, fontSize: 14, lineHeight: 19, color: c.link }}>{label}</Text>
        </View>
      </View>
    </Animated.View>
  )
}

function Mark({ size, still }: { size: number; still: boolean }) {
  const c = useColors()
  const dark = useColorScheme() === 'dark'
  const turn = useSharedValue(0)
  const beat = useSharedValue(1)
  useEffect(() => {
    if (still) return
    turn.value = withRepeat(withTiming(1, { duration: 1000, easing: Easing.linear }), -1)
    beat.value = withRepeat(withTiming(0.88, { duration: 800, easing: Easing.inOut(Easing.ease) }), -1, true)
  }, [still, turn, beat])
  const spin = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.value * 360}deg` }] }))
  const pulse = useAnimatedStyle(() => ({ transform: [{ scale: beat.value }] }))

  const stroke = size > 80 ? 4 : 3
  const r = (size - stroke) / 2
  const round = 2 * Math.PI * r
  const arc = { cx: size / 2, cy: size / 2, r, strokeWidth: stroke, fill: 'none' } as const
  const w = size * 0.44
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View style={[{ position: 'absolute', width: size, height: size }, spin]}>
        <Svg width={size} height={size}>
          <Circle {...arc} stroke={c.line} />
          <Circle {...arc} stroke={dark ? '#8ab7e6' : '#41a5ee'} strokeLinecap="round" strokeDasharray={`${round * 0.48} ${round}`} />
          <Circle {...arc} stroke={dark ? '#41a5ee' : '#2266b1'} strokeLinecap="round" strokeDasharray={`${round * 0.24} ${round}`} />
        </Svg>
      </Animated.View>
      <Animated.View style={pulse}>
        <Image source={dark ? X_WHITE : X_BLUE} style={{ width: w, height: (w * 204) / 264 }} contentFit="contain" />
      </Animated.View>
    </View>
  )
}

function GhostCard() {
  const c = useColors()
  const bar = (width: `${number}%`, height: number, marginTop = 0) => <View style={{ width, height, marginTop, borderRadius: 6, backgroundColor: c.line }} />
  return (
    <View style={{ backgroundColor: c.surface, borderRadius: radius.md, borderWidth: 1, borderColor: c.line, padding: space.lg }}>
      <View style={{ flexDirection: 'row', gap: space.md }}>
        <View style={{ width: 40, height: 40, borderRadius: radius.sm, backgroundColor: c.line }} />
        <View style={{ flex: 1 }}>{bar('60%', 12)}{bar('34%', 14, 9)}</View>
      </View>
      {bar('92%', 14, 18)}
      {bar('58%', 14, 8)}
      <View style={{ height: 64, borderRadius: radius.sm, backgroundColor: c.bg, marginTop: space.lg }} />
    </View>
  )
}
