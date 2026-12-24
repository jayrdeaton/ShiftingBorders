import { IconButton } from '@rific/feedback-press'
import type { StyleProp, ViewStyle } from 'react-native'
import { useTheme } from 'react-native-paper'

export type MapButtonProps = {
  icon: string
  onPress: () => void
  disabled?: boolean
  accessibilityLabel: string
  style?: StyleProp<ViewStyle>
}

// A small round button over the map (How Big?'s). A solid disc in the theme's
// surface, so it reads the same over land, sea and the black space round the globe. Greyed out it keeps its
// disc and only its icon fades: Paper's own disabled button is see-through (a dark grey icon on 12% of it),
// which over black space in light mode was out of sight.
export function MapButton({ icon, onPress, disabled = false, accessibilityLabel, style }: MapButtonProps) {
  const { surface, onSurfaceVariant } = useTheme().colors
  return <IconButton icon={icon} mode='contained' size={20} containerColor={surface} iconColor={onSurfaceVariant} theme={{ colors: { surfaceDisabled: surface } }} style={style} onPress={onPress} disabled={disabled} accessibilityLabel={accessibilityLabel} />
}
