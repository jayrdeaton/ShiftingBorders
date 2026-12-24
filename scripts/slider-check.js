// Paste into the page's console (dev server only, with the page in view: a background page draws one frame a second). Sweeps the year slider fast, over and over, then compares what the map has
// drawn with the year shown, and times it. `await sliderCheck()`.
window.sliderCheck = async (sweeps = 8, method = new URLSearchParams(location.search).get('method') === 'filter' ? 'filter' : 'swap') => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  const ml = [...__r.getModules()].map(([, m]) => m.isInitialized && m.publicModule?.exports).find((e) => e && e.Map && e.setWorkerUrl)
  if (!window.__map) {
    const P = ml.Map.prototype
    const jump = P.jumpTo
    P.jumpTo = function (...a) {
      window.__map = this
      return jump.apply(this, a)
    }
    const [x, y] = [innerWidth / 2, innerHeight * 0.3]
    document.elementFromPoint(x, y).dispatchEvent(new WheelEvent('wheel', { deltaY: 1, clientX: x, clientY: y, bubbles: true, cancelable: true }))
    await sleep(800)
  }
  const map = window.__map
  const slider = document.querySelector('[role=slider]')
  const point = (share) => __setYear(Math.round(1500 + share * 526))
  const wrong = () => {
    const at = Number(slider.getAttribute('aria-valuenow')) + 0.5
    const fills = map.queryRenderedFeatures({ layers: [`fill-${method}`] }).filter(({ properties: p }) => p.s > at || p.e <= at).length
    const names = map.queryRenderedFeatures({ layers: ['names'] }).filter(({ properties: p }) => p.s > at || p.e <= at).length
    return { fills, names }
  }
  const frames = []
  let last = performance.now()
  let on = true
  const frame = (now) => {
    frames.push(now - last)
    last = now
    if (on) requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)
  const settled = []
  const years = []
  const stuck = []
  for (let i = 0; i < sweeps; i++) {
    const [from, to] = i % 2 ? [0.1, 0.95 - i * 0.03] : [0.95, 0.12 + i * 0.05]
    point(from)
    for (let k = 1; k <= 30; k++) {
      point(from + ((to - from) * k) / 30)
      await sleep(16)
    }
    const let_go = performance.now()
    years.push(slider.getAttribute('aria-valuenow'))
    let state = wrong()
    while ((state.fills || state.names || !map.loaded()) && performance.now() - let_go < 2500) {
      await sleep(20)
      state = wrong()
    }
    if (state.fills || state.names) stuck.push({ year: slider.getAttribute('aria-valuenow'), ...state })
    else settled.push(Math.round(performance.now() - let_go))
  }
  on = false
  frames.sort((a, b) => a - b)
  const pick = (q) => Math.round(frames[Math.floor(frames.length * q)])
  const valid = new Set(years).size > 1 && pick(0.5) < 100 // The slider moved, and the page isn't a throttled background one.
  return { valid, years, method, sweeps, stuck, settledMs: settled, frameMs: { median: pick(0.5), p95: pick(0.95), worst: pick(0.999) } }
}
