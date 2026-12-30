#!/usr/bin/env node
// Google Play's feature graphic and 512 icon, from the app's own map, never a lookalike.
//
// - feature-graphic.png (1024 x 500): one globe split by the timeline's handle, as the icon is: 1500 on old-map paper on the left, today on
//   the right. The web app is opened at each year in headless Chrome, at a size that keeps its buttons and drawer out of the crop. No
//   words, as Play asks for none about price or rank, and the name is beside it anyway.
// - icon-512.png: the light icon, the one Android's adaptive icon matches, as a 32-bit PNG. Google rounds its corners.
//
//   npm start                       (in another terminal: the app has to be on http://localhost:8127)
//   node store/creative/build.mjs
//
// Needs Google Chrome, ffmpeg and the network (OpenFreeMap's land).
import { execFileSync, spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const ROOT = resolve(import.meta.dirname, '../..')
const OUT = join(ROOT, 'store/screenshots/google-play')
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const APP = process.env.APP ?? 'http://localhost:8127'
const PORT = 9333
const [WAS, IS] = [1500, 2020]
// The window, and the piece of it that's twice the graphic's size.
const VIEW = { width: 2048, height: 1900 }
const CROP = { width: 2048, height: 1000, top: 170 }

const wait = (ms) => new Promise((done) => setTimeout(done, ms))
const work = mkdtempSync(join(tmpdir(), 'shifting-borders-art-'))
mkdirSync(OUT, { recursive: true })

const chrome = spawn(CHROME, ['--headless=new', '--mute-audio', '--use-angle=metal', '--hide-scrollbars', `--remote-debugging-port=${PORT}`, `--user-data-dir=${join(work, 'chrome')}`, `--window-size=${VIEW.width},${VIEW.height}`, 'about:blank'], { stdio: 'ignore' })

async function page() {
  for (let tries = 0; tries < 120; tries++) {
    const list = await fetch(`http://127.0.0.1:${PORT}/json`).then((got) => got.json(), () => [])
    const found = list.find(({ type }) => type === 'page')
    if (found) return found.webSocketDebuggerUrl
    await wait(500)
  }
  throw new Error("Chrome didn't start")
}

async function connect() {
  const socket = new WebSocket(await page())
  await new Promise((done, fail) => ((socket.onopen = done), (socket.onerror = fail)))
  const waiting = new Map()
  let last = 0
  socket.onmessage = ({ data }) => {
    const { id, result, error } = JSON.parse(data)
    waiting.get(id)?.(error ? Promise.reject(new Error(error.message)) : result)
    waiting.delete(id)
  }
  return (method, params = {}) => new Promise((done) => (waiting.set(++last, done), socket.send(JSON.stringify({ id: last, method, params }))))
}

try {
  const send = await connect()
  await send('Emulation.setDeviceMetricsOverride', { ...VIEW, deviceScaleFactor: 1, mobile: false })
  for (const year of [WAS, IS]) {
    await send('Page.navigate', { url: `${APP}/?year=${year}` })
    // The land, the borders and the names each come in on their own, so it's done when two pictures in a row are the same.
    let before = ''
    for (let tries = 0; ; tries++) {
      await wait(3000)
      const { data } = await send('Page.captureScreenshot', { format: 'png' })
      if (data === before && tries > 2) break
      if (tries > 30) throw new Error(`${year} never settled`)
      before = data
    }
    writeFileSync(join(work, `${year}.png`), Buffer.from(before, 'base64'))
    console.log(year, 'drawn')
  }
} finally {
  chrome.kill()
}

// The handle is the icon's: a white line with a round grip and two arrows.
const half = CROP.width / 2
const line = `<!doctype html><style>*{margin:0}body{width:${CROP.width}px;height:${CROP.height}px;overflow:hidden;background:#000 url(${IS}.png) 0 -${CROP.top}px}
.was{position:absolute;inset:0 ${half}px 0 0;background:url(${WAS}.png) 0 -${CROP.top}px}
.line{position:absolute;left:${half - 5}px;top:0;width:10px;height:100%;background:#fff;box-shadow:0 0 24px rgba(0,0,0,.55)}
.grip{position:absolute;left:${half - 52}px;top:${CROP.height - 230}px;width:104px;height:104px;border-radius:50%;background:#fff;box-shadow:0 4px 24px rgba(0,0,0,.5)}
svg{display:block;margin:auto}</style>
<div class=was></div><div class=line></div><div class=grip><svg width=104 height=104 viewBox="0 0 104 104" fill=none stroke="#2f6fae" stroke-width=11 stroke-linecap=round stroke-linejoin=round><path d="M41 34 23 52l18 18M63 34l18 18-18 18"/></svg></div>`
writeFileSync(join(work, 'art.html'), line)
try {
  execFileSync(CHROME, ['--headless=new', '--mute-audio', '--hide-scrollbars', `--user-data-dir=${join(work, 'still')}`, `--window-size=${CROP.width},${CROP.height}`, `--screenshot=${join(work, 'art.png')}`, `file://${join(work, 'art.html')}`], { stdio: 'ignore', timeout: 120000 })
} catch {
  // Chrome can stop badly after the picture is made. Without one, ffmpeg says so next.
}
execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', join(work, 'art.png'), '-vf', 'scale=1024:500:flags=lanczos', '-pix_fmt', 'rgb24', join(OUT, 'feature-graphic.png')])
execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', join(ROOT, 'assets/images/icon-light.png'), '-vf', 'scale=512:512:flags=lanczos', '-pix_fmt', 'rgba', join(OUT, 'icon-512.png')])
rmSync(work, { recursive: true, force: true })
console.log(join(OUT, 'feature-graphic.png'), join(OUT, 'icon-512.png'))
