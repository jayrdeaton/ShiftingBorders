/**
 * Declares hardware features Google Play would otherwise read as required as not required.
 *
 * Play infers android.hardware.screen.portrait from the android:screenOrientation="portrait" that app.json's "orientation"
 * puts on the main activity, and a device without one (Chromebooks, Play Games on PC, Android XR) can't install the app.
 * The activity still asks for portrait. The fleet's plugin, as AtlasTastic has it.
 */
const { withAndroidManifest } = require('expo/config-plugins')

const OPTIONAL_FEATURES = ['android.hardware.screen.portrait']

module.exports = function withOptionalFeatures(config) {
  return withAndroidManifest(config, (mod) => {
    const manifest = mod.modResults.manifest
    const features = manifest['uses-feature'] ?? []
    for (const name of OPTIONAL_FEATURES) {
      const declared = features.find((feature) => feature.$['android:name'] === name)
      if (declared) declared.$['android:required'] = 'false'
      else features.push({ $: { 'android:name': name, 'android:required': 'false' } })
    }
    manifest['uses-feature'] = features
    return mod
  })
}
