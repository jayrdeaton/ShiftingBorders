// Long work done a little at a time, so that a phone's taps and drawing get their turn: a budget Android phone took 1.9 seconds to
// unpack the borders in one go (2026-12-27). The work is a generator that yields every few milliseconds. Each job is done once,
// however many wait for it.
export type Steps<T> = Generator<void, T>
export type Job<T> = { steps: Steps<T>; done?: { made: T } }

export const jobOf = <T>(steps: Steps<T>): Job<T> => ({ steps })

// How long it goes on at once, in milliseconds: for something not needed yet, and for something waited for.
const QUIET_MS = 8
const WANTED_MS = 60
// The next go. What isn't needed yet waits until there's nothing else to do, which on a phone also comes round sooner than a timer
// (the borders were ready in 4 seconds, not 13). With Play on there's always something, so what's waited for has a timer.
const later = (go: () => void, isQuiet: boolean) => (isQuiet && typeof requestIdleCallback === 'function' ? requestIdleCallback(go) : setTimeout(go, 0))

// Whether it's done.
function goOn<T>(job: Job<T>, ms: number): boolean {
  const until = performance.now() + ms
  while (!job.done) {
    const { done, value } = job.steps.next()
    if (done) job.done = { made: value }
    else if (performance.now() >= until) return false
  }
  return true
}

// All that's left of it now, for what can't wait.
export function finish<T>(job: Job<T>): T {
  goOn(job, Infinity)
  return job.done!.made
}

function inSteps<T>(job: Job<T>, isWanted: () => boolean, isQuiet: boolean): Promise<T> {
  return new Promise((resolve, reject) => {
    const step = () => {
      if (!isWanted()) return
      try {
        if (goOn(job, isQuiet ? QUIET_MS : WANTED_MS)) resolve(job.done!.made)
        else later(step, isQuiet)
      } catch (reason) {
        reject(reason)
      }
    }
    step()
  })
}

// Its result, made ready for later.
export const quietly = <T>(job: Job<T>) => inSteps(job, () => true, true)
// Its result as soon as may be, or never, once it's no longer wanted.
export const soon = <T>(job: Job<T>, isWanted = () => true) => inSteps(job, isWanted, false)
