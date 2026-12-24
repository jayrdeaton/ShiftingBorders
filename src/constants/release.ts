// Which OTA update this is. `jrd ship update` bumps it and commits (`jrd ship bump-ota`) before it publishes, so don't change it
// by hand. 0 is the bundle a build came with, before any update.
export const release = {
  otaVersion: 0
}
