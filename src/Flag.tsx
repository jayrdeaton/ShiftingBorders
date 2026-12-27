import { useEffect, useState } from 'react'
import { Image, StyleSheet, View } from 'react-native'
import { useTheme } from 'react-native-paper'

import { type Flag as FlagPicture, loadFlags } from './territories'

const HEIGHT = 26
// A long banner is made to fit in this.
export const FLAG_WIDTH = 48

export function Flag({ index, name }: { index: number; name: string }) {
  const { outlineVariant } = useTheme().colors
  const [flags, setFlags] = useState<readonly FlagPicture[]>([])
  useEffect(() => {
    let isHere = true
    loadFlags().then((all) => isHere && setFlags(all))
    return () => {
      isHere = false
    }
  }, [])
  // Its room is kept while they load, so the name doesn't move.
  const [ratio, picture] = flags[index] ?? [1.5]
  const width = Math.min(FLAG_WIDTH, HEIGHT * ratio)
  return (
    <View style={[styles.flag, { borderColor: outlineVariant }]}>
      <Image source={picture ? { uri: `data:image/webp;base64,${picture}` } : undefined} accessibilityLabel={`Flag of ${name}`} style={{ width, height: width / ratio }} />
    </View>
  )
}

const styles = StyleSheet.create({ flag: { borderWidth: StyleSheet.hairlineWidth } })
