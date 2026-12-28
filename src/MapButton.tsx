import { IconButton } from '@rific/feedback-press'
import { memo, useEffect, useRef } from 'react'
import { type StyleProp, StyleSheet, View, type ViewStyle } from 'react-native'
import { useTheme } from 'react-native-paper'
import Animated, { Easing, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated'

const PULSES = 2
const PULSE_MS = 900
// How much larger than the button its ring gets.
const RING_GROWS = 0.8
// The room Paper keeps round the disc.
const DISC_MARGIN = 6

export type MapButtonProps = {
  icon: string
  onPress: () => void
  disabled?: boolean
  // Each new number sends a couple of rings out from the button.
  pulse?: number
  accessibilityLabel: string
  style?: StyleProp<ViewStyle>
}

// A small round button over the map (How Big?'s). A solid disc in the theme's
// surface, so it reads the same over land, sea and the black space round the globe. Greyed out it keeps its
// disc and only its icon fades: Paper's own disabled button is see-through (a dark grey icon on 12% of it),
// which over black space in light mode was out of sight. Drawn again only as it changes, not with every year Play goes by.
export const MapButton = memo(function MapButton({ icon, onPress, disabled = false, pulse = 0, accessibilityLabel, style }: MapButtonProps) {
  const { surface, onSurfaceVariant } = useTheme().colors
  const out = useSharedValue(1)
  const pulsed = useRef(pulse)
  useEffect(() => {
    if (pulsed.current === pulse) return
    pulsed.current = pulse
    out.set(0)
    out.set(withRepeat(withTiming(1, { duration: PULSE_MS, easing: Easing.out(Easing.quad) }), PULSES))
  }, [pulse, out])
  const press = () => {
    out.set(1)
    onPress()
  }
  const ring = useAnimatedStyle(() => ({ opacity: 1 - out.value, transform: [{ scale: 1 + RING_GROWS * out.value }] }))
  return (
    <View style={style}>
      <Animated.View style={[styles.ring, ring]} pointerEvents='none' />
      <IconButton icon={icon} mode='contained' size={20} containerColor={surface} iconColor={onSurfaceVariant} theme={{ colors: { surfaceDisabled: surface } }} onPress={press} disabled={disabled} accessibilityLabel={accessibilityLabel} />
    </View>
  )
})

const styles = StyleSheet.create({
  ring: { borderColor: '#ffffff', borderRadius: 999, borderWidth: 3, bottom: DISC_MARGIN, left: DISC_MARGIN, position: 'absolute', right: DISC_MARGIN, top: DISC_MARGIN }
})
