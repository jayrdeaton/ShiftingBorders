import { useEffect, useState } from 'react'
import { Image, Linking, StyleSheet, View } from 'react-native'
import { Text, useTheme } from 'react-native-paper'

import { type Flag as FlagPicture, loadFlags } from './territories'

const HEIGHT = 26
// A long banner is made to fit in this.
export const FLAG_WIDTH = 48

function useFlags() {
  const [flags, setFlags] = useState<readonly FlagPicture[]>([])
  useEffect(() => {
    let isHere = true
    loadFlags().then((all) => isHere && setFlags(all))
    return () => {
      isHere = false
    }
  }, [])
  return flags
}

export function Flag({ index, name }: { index: number; name: string }) {
  const { outlineVariant } = useTheme().colors
  const flags = useFlags()
  // Its room is kept while they load, so the name doesn't move.
  const [ratio, picture] = flags[index] ?? [1.5]
  const width = Math.min(FLAG_WIDTH, HEIGHT * ratio)
  return (
    <View style={[styles.flag, { borderColor: outlineVariant }]}>
      <Image source={picture ? { uri: `data:image/webp;base64,${picture}` } : undefined} accessibilityLabel={`Flag of ${name}`} style={{ width, height: width / ratio }} />
    </View>
  )
}

// Who made the picture, for the ones whose license asks for it. Nothing for the rest.
export function FlagCredit({ index }: { index: number }) {
  const { onSurfaceVariant: color } = useTheme().colors
  const credit = useFlags()[index]?.[2]
  if (!credit) return null
  const [by, license, url, file] = credit
  const link = (text: string, to: string) => (
    <Text variant='bodySmall' style={[styles.link, { color }]} accessibilityRole='link' onPress={() => Linking.openURL(to)}>
      {text}
    </Text>
  )
  return (
    <Text variant='bodySmall' style={{ color }}>
      {link('Flag', `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(file.replaceAll(' ', '_'))}`)} by {by}, {url ? link(license, url) : license}, made smaller
    </Text>
  )
}

const styles = StyleSheet.create({ flag: { borderWidth: StyleSheet.hairlineWidth }, link: { textDecorationLine: 'underline' } })
